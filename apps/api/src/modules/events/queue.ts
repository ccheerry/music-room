import {
	type Coords,
	EventErrorCode,
	type EventState,
	type EventStateForUser,
	PREVIEW_SEC,
} from '@music-room/shared';
import type { PrismaClient } from '../../db.js';
import { listFull, QUEUE_CAP } from '../../lib/limits.js';
import { httpError } from '../../plugins/errors.js';
import type { CatalogService } from '../catalog/service.js';
import { isStale } from '../catalog/service.js';
import type { Realtime } from '../realtime/server.js';
import {
	eventNotFound,
	loadSkippable,
	loadViewer,
	notFoundIfGone,
	voteRefusalFor,
} from './access.js';
import { readState, topEntry } from './ranking.js';

const BROADCAST_EVERY_MS = 200;
const RETRY_MS = 1000;

type QueueDeps = {
	prisma: PrismaClient;
	catalog: CatalogService;
	realtime: Realtime;
	previewMs?: number;
};
type LiveCheck = { playedAt: Date | null } | undefined;

function assertLive(entry: LiveCheck): void {
	if (!entry) throw httpError(404, 'NOT_FOUND', 'Track not in this event');
	if (entry.playedAt) throw httpError(409, EventErrorCode.Stale, 'This track already played');
}

export function createEventQueue({
	prisma,
	catalog,
	realtime,
	previewMs = PREVIEW_SEC * 1000,
}: QueueDeps) {
	const timers = new Map<string, NodeJS.Timeout>();
	const lastSent = new Map<string, number>();
	const pending = new Map<string, NodeJS.Timeout>();

	// Ranked queue, never stored: votes desc, then oldest suggestion first.
	async function state(eventId: string): Promise<EventState> {
		const { version, current, queue } = await readState(prisma, eventId, null);
		return { eventId, version, current, queue };
	}

	const stateFor = (userId: string, eventId: string): Promise<EventStateForUser> =>
		readState(prisma, eventId, userId);

	// Send times only matter inside one window; older ones are dropped.
	function prune(now: number): void {
		for (const [id, at] of lastSent) if (now - at >= BROADCAST_EVERY_MS) lastSent.delete(id);
	}

	// At most one broadcast per event every 200 ms; the last change is always sent.
	function broadcast(eventId: string): void {
		prune(Date.now());
		if (pending.has(eventId)) return;
		const wait = Math.max(0, (lastSent.get(eventId) ?? 0) + BROADCAST_EVERY_MS - Date.now());
		pending.set(
			eventId,
			setTimeout(async () => {
				pending.delete(eventId);
				lastSent.set(eventId, Date.now());
				try {
					realtime.emitTo(`event:${eventId}`, 'event:state', await state(eventId));
				} catch {
					// Event deleted meanwhile.
				}
			}, wait),
		);
	}

	// "Started" time that makes the timer fire again in RETRY_MS.
	const retryAt = () => new Date(Date.now() + RETRY_MS - previewMs);

	function schedule(eventId: string, entryId: string, startedAt: Date): void {
		clearTimeout(timers.get(eventId));
		const delay = Math.max(0, startedAt.getTime() + previewMs - Date.now());
		timers.set(
			eventId,
			setTimeout(() => {
				timers.delete(eventId);
				// A failed advance (database busy) is tried again: the event must not stall.
				advance(eventId, entryId).catch(() => schedule(eventId, entryId, retryAt()));
			}, delay),
		);
	}

	// The stored preview link may have expired while the track waited: fetched again after
	// the broadcast, then sent once more. A failure keeps the old link.
	function refreshPreview(eventId: string, trackId: bigint): void {
		catalog
			.getTrack(Number(trackId))
			.then(() => broadcast(eventId))
			.catch(() => undefined);
	}

	// Moves to the top of the queue, only if `expected` is still playing (optimistic lock).
	async function advance(eventId: string, expected: string | null): Promise<boolean> {
		const now = new Date();
		const next = await prisma.$transaction(async (tx) => {
			// Claimed first: the row lock makes a concurrent advance wait, so the queue read
			// below cannot miss a track suggested meanwhile.
			const { count } = await tx.event.updateMany({
				where: { id: eventId, currentEntryId: expected },
				data: { version: { increment: 1 } },
			});
			if (count === 0) return undefined;
			const top = await topEntry(tx, eventId);
			await tx.event.update({
				where: { id: eventId },
				data: { currentEntryId: top?.id ?? null, currentStartedAt: top ? now : null },
			});
			if (top) await tx.eventTrack.update({ where: { id: top.id }, data: { playedAt: now } });
			return top;
		});
		if (next === undefined) return false;
		if (next) {
			schedule(eventId, next.id, now);
			if (isStale(next.updatedAt)) refreshPreview(eventId, next.trackId);
		} else clearTimeout(timers.get(eventId));
		broadcast(eventId);
		return true;
	}

	// Visibility, then license, from one read; also returns the entry when one is named.
	async function assertCanVote(
		userId: string,
		eventId: string,
		coords?: Coords,
		entryId?: string,
	) {
		const viewer = await loadViewer(prisma, eventId, userId, entryId);
		const refusal = voteRefusalFor(viewer.event, userId, viewer.invited, coords);
		if (refusal) throw httpError(403, refusal.code, refusal.message);
		return viewer;
	}

	// Vote and version bump in one statement: both happen or neither does.
	async function castVote(eventId: string, entryId: string, userId: string) {
		const rows = await prisma.$queryRaw<unknown[]>`
			WITH cast_vote AS (
				INSERT INTO "Vote" ("eventTrackId", "userId")
				SELECT et.id, ${userId}::uuid FROM "EventTrack" et
				WHERE et.id = ${entryId}::uuid AND et."eventId" = ${eventId}::uuid
					AND et."playedAt" IS NULL
				ON CONFLICT DO NOTHING
				RETURNING 1
			)
			UPDATE "Event" SET version = version + 1
			WHERE id = ${eventId}::uuid AND EXISTS (SELECT 1 FROM cast_vote)
			RETURNING version`;
		return rows.length > 0;
	}

	async function dropVote(eventId: string, entryId: string, userId: string) {
		const rows = await prisma.$queryRaw<unknown[]>`
			WITH dropped AS (
				DELETE FROM "Vote"
				WHERE "eventTrackId" = ${entryId}::uuid AND "userId" = ${userId}::uuid
				RETURNING 1
			)
			UPDATE "Event" SET version = version + 1
			WHERE id = ${eventId}::uuid AND EXISTS (SELECT 1 FROM dropped)
			RETURNING version`;
		return rows.length > 0;
	}

	// Serialised per event by the row lock, so the cap holds under concurrent suggestions.
	// A track already waiting only gets the vote, so it is never refused.
	async function enqueue(userId: string, eventId: string, trackId: number): Promise<void> {
		await prisma.$transaction(async (tx) => {
			const locked = await tx.$queryRaw<unknown[]>`
				SELECT 1 FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
			if (locked.length === 0) throw eventNotFound();
			let entry = await tx.eventTrack.findFirst({
				where: { eventId, trackId, playedAt: null },
				select: { id: true },
			});
			if (!entry) {
				const waiting = await tx.eventTrack.count({ where: { eventId, playedAt: null } });
				if (waiting >= QUEUE_CAP) throw listFull('The queue', QUEUE_CAP);
				entry = await tx.eventTrack.create({
					data: { eventId, trackId, suggestedById: userId },
					select: { id: true },
				});
			}
			await tx.vote.createMany({
				data: [{ eventTrackId: entry.id, userId }],
				skipDuplicates: true,
			});
			await tx.event.update({ where: { id: eventId }, data: { version: { increment: 1 } } });
		});
	}

	// A suggestion counts as the suggester's vote; an already queued track just gets the vote.
	async function suggest(userId: string, eventId: string, deezerId: number, coords?: Coords) {
		await assertCanVote(userId, eventId, coords);
		const track = await catalog.getTrack(deezerId);
		if (!track.previewUrl) {
			throw httpError(422, EventErrorCode.NoPreview, 'This track has no preview to play');
		}
		await enqueue(userId, eventId, track.id).catch(notFoundIfGone);
		// No-op while something plays; asked again here since the event may have gone idle.
		await advance(eventId, null);
		broadcast(eventId);
		return stateFor(userId, eventId);
	}

	// Idempotent: the primary key turns a double vote into a no-op.
	async function vote(userId: string, eventId: string, entryId: string, coords?: Coords) {
		const { entry } = await assertCanVote(userId, eventId, coords, entryId);
		assertLive(entry);
		if (await castVote(eventId, entryId, userId).catch(notFoundIfGone)) broadcast(eventId);
		return stateFor(userId, eventId);
	}

	// Seeing the event is enough: a vote can always be taken back.
	async function unvote(userId: string, eventId: string, entryId: string) {
		const { entry } = await loadViewer(prisma, eventId, userId, entryId);
		assertLive(entry);
		if (await dropVote(eventId, entryId, userId)) broadcast(eventId);
		return stateFor(userId, eventId);
	}

	async function next(userId: string, eventId: string, currentEntryId: string | null) {
		await loadSkippable(prisma, eventId, userId);
		if (!(await advance(eventId, currentEntryId))) {
			throw httpError(409, EventErrorCode.Stale, 'The track already changed');
		}
		return stateFor(userId, eventId);
	}

	// Restarts the playback clocks after a restart of the API.
	async function resume(): Promise<void> {
		const playing = await prisma.event.findMany({
			where: { currentEntryId: { not: null }, currentStartedAt: { not: null } },
			select: { id: true, currentEntryId: true, currentStartedAt: true },
		});
		for (const e of playing) schedule(e.id, e.currentEntryId!, e.currentStartedAt!);
	}

	function forget(eventId: string): void {
		clearTimeout(timers.get(eventId));
		clearTimeout(pending.get(eventId));
		timers.delete(eventId);
		pending.delete(eventId);
		lastSent.delete(eventId);
	}

	function stop(): void {
		for (const timer of [...timers.values(), ...pending.values()]) clearTimeout(timer);
		timers.clear();
		pending.clear();
		lastSent.clear();
	}

	// Events whose last broadcast is still inside the throttle window.
	const throttled = () => lastSent.size;

	return {
		state,
		stateFor,
		broadcast,
		suggest,
		vote,
		unvote,
		next,
		advance,
		resume,
		forget,
		stop,
		throttled,
	};
}

export type EventQueue = ReturnType<typeof createEventQueue>;
