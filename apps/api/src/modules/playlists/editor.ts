import { createHash } from 'node:crypto';
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { PlaylistErrorCode, type PlaylistState } from '@music-room/shared';
import type { PrismaClient, Tx } from '../../db.js';
import { listFull, PLAYLIST_CAP } from '../../lib/limits.js';
import { httpError } from '../../plugins/errors.js';
import type { CatalogService } from '../catalog/service.js';
import { toTrack } from '../catalog/service.js';
import { loadEditable, loadVisible, playlistNotFound } from './access.js';

const KEY_TTL_MS = 7 * 24 * 3600 * 1000;
const PURGE_EVERY_MS = 3600 * 1000;
const BROADCAST_EVERY_MS = 200;
// Past this length the positions of the playlist are rewritten short again.
const MAX_POSITION_LENGTH = 64;
// Stands for "no entry" in queries that take an entry id.
const NO_ENTRY = '00000000-0000-0000-0000-000000000000';

// An idempotency key, its sender and a hash of the operation it was sent with.
type OpKey = { userId: string; key: string; opHash: string };

function opKey(userId: string, key: string | undefined, op: unknown[]): OpKey | undefined {
	if (!key) return undefined;
	const opHash = createHash('sha256').update(JSON.stringify(op)).digest('base64url');
	return { userId, key, opHash };
}

const keyReused = () =>
	httpError(
		422,
		PlaylistErrorCode.IdempotencyKeyReused,
		'This idempotency key was already used for another operation',
	);

export async function purgeAppliedOps(prisma: PrismaClient): Promise<void> {
	await prisma.appliedOp.deleteMany({
		where: { createdAt: { lt: new Date(Date.now() - KEY_TTL_MS) } },
	});
}

// What the new place of an entry depends on, read in one query.
type Around = {
	count: number;
	present: boolean;
	anchor: string | null;
	last: string | null;
	next: string | null;
};

type EditorDeps = {
	prisma: PrismaClient;
	catalog: CatalogService;
	emit: (state: PlaylistState) => void;
};

export function createPlaylistEditor({ prisma, catalog, emit }: EditorDeps) {
	async function state(playlistId: string): Promise<PlaylistState> {
		// Version first: the entries read next are at least as new, and a newer broadcast follows.
		const p = await prisma.playlist.findUniqueOrThrow({
			where: { id: playlistId },
			select: { version: true },
		});
		const entries = await prisma.playlistEntry.findMany({
			where: { playlistId },
			include: { track: true, addedBy: { select: { id: true, displayName: true } } },
			orderBy: { position: 'asc' },
		});
		return {
			playlistId,
			version: p.version,
			entries: entries.map((e) => ({
				id: e.id,
				track: toTrack(e.track),
				position: e.position,
				addedBy: e.addedBy,
			})),
		};
	}

	// The client gets the current order to replace its own.
	async function stale(playlistId: string, message: string): Promise<never> {
		throw httpError(409, PlaylistErrorCode.Stale, message, { state: await state(playlistId) });
	}

	// At most one playlist:state per playlist every 200 ms; the last change is always sent.
	const cooling = new Map<string, { dirty: boolean; timer: NodeJS.Timeout }>();
	function send(playlistId: string): void {
		const slot = {
			dirty: false,
			timer: setTimeout(() => {
				cooling.delete(playlistId);
				if (slot.dirty) send(playlistId);
			}, BROADCAST_EVERY_MS),
		};
		cooling.set(playlistId, slot);
		// Deleted meanwhile: playlist:deleted was sent instead.
		state(playlistId).then(emit, () => undefined);
	}
	function changed(playlistId: string): void {
		const slot = cooling.get(playlistId);
		if (slot) slot.dirty = true;
		else send(playlistId);
	}

	// Expired keys are dropped in the background, not inside the lock. A failed run is
	// simply retried at the next one.
	const purge = setInterval(
		() => void purgeAppliedOps(prisma).catch(() => undefined),
		PURGE_EVERY_MS,
	);
	purge.unref();

	function stop(): void {
		clearInterval(purge);
		cooling.forEach((slot) => clearTimeout(slot.timer));
		cooling.clear();
	}

	// One operation at a time per playlist inside this process, so the ones waiting do not
	// each hold a database connection. The row lock below still orders several instances.
	const tails = new Map<string, Promise<unknown>>();
	function inTurn<T>(playlistId: string, run: () => Promise<T>): Promise<T> {
		const result = (tails.get(playlistId) ?? Promise.resolve()).then(run);
		const tail = result.catch(() => undefined);
		tails.set(playlistId, tail);
		void tail.then(() => {
			if (tails.get(playlistId) === tail) tails.delete(playlistId);
		});
		return result;
	}

	// Serialises operations on one playlist: row lock, then the change, then version++.
	const locked = (playlistId: string, op: (tx: Tx) => Promise<void>, key?: OpKey) =>
		inTurn(playlistId, () => lockedInDb(playlistId, op, key));

	async function lockedInDb(
		playlistId: string,
		op: (tx: Tx) => Promise<void>,
		key?: OpKey,
	): Promise<PlaylistState> {
		const missing: { message?: string } = {};
		const applied = await prisma.$transaction(async (tx) => {
			// The lock, and the key if it was already used. The row lock orders two copies
			// of one key on this playlist, so the check cannot race.
			const rows = await tx.$queryRaw<{ playlistId: string | null; opHash: string | null }[]>`
				SELECT a."playlistId", a."opHash" FROM "Playlist" p
				LEFT JOIN "AppliedOp" a
					ON a."userId" = ${key?.userId ?? NO_ENTRY}::uuid AND a.key = ${key?.key ?? NO_ENTRY}::uuid
				WHERE p.id = ${playlistId}::uuid
				FOR UPDATE OF p`;
			// Deleted while this operation waited for its turn.
			if (rows.length === 0) throw playlistNotFound();
			const known = rows[0]!;
			if (key && known.playlistId) {
				if (known.playlistId !== playlistId || known.opHash !== key.opHash)
					throw keyReused();
				// A replay of an operation already applied: change nothing.
				return false;
			}
			try {
				await op(tx);
			} catch (err) {
				if (err instanceof StaleEntry) {
					missing.message = err.message;
					return null;
				}
				throw err;
			}
			await commitVersion(tx, playlistId, key);
			return true;
		});
		if (applied === null) return stale(playlistId, missing.message ?? 'The playlist changed');
		if (applied) changed(playlistId);
		// Read after the commit: clients take any newer version.
		return state(playlistId);
	}

	// version++ and the key record in one statement.
	async function commitVersion(tx: Tx, playlistId: string, key?: OpKey) {
		if (!key) {
			await tx.$executeRaw`UPDATE "Playlist" SET version = version + 1 WHERE id = ${playlistId}::uuid`;
			return;
		}
		// The same key used at once on another playlist: the first to commit keeps it.
		const stored = await tx.$queryRaw<unknown[]>`
			WITH bumped AS (
				UPDATE "Playlist" SET version = version + 1 WHERE id = ${playlistId}::uuid RETURNING id
			)
			INSERT INTO "AppliedOp" ("userId", key, "playlistId", "opHash")
			SELECT ${key.userId}::uuid, ${key.key}::uuid, id, ${key.opHash} FROM bumped
			ON CONFLICT DO NOTHING
			RETURNING key`;
		if (stored.length === 0) throw keyReused();
	}

	// Entry count, the anchor and the neighbours of the new place, in one round trip.
	// `moving` is left out of the neighbours.
	async function around(
		tx: Tx,
		playlistId: string,
		afterId: string | null | undefined,
		moving = NO_ENTRY,
	): Promise<Around> {
		const anchorId = afterId ?? NO_ENTRY;
		const [row] = await tx.$queryRaw<Around[]>`
			SELECT
				(SELECT count(*)::int FROM "PlaylistEntry" WHERE "playlistId" = ${playlistId}::uuid) AS count,
				EXISTS (
					SELECT 1 FROM "PlaylistEntry"
					WHERE id = ${moving}::uuid AND "playlistId" = ${playlistId}::uuid
				) AS present,
				a.position AS anchor,
				(SELECT max(position) FROM "PlaylistEntry"
					WHERE "playlistId" = ${playlistId}::uuid AND id <> ${moving}::uuid) AS last,
				(SELECT min(position) FROM "PlaylistEntry"
					WHERE "playlistId" = ${playlistId}::uuid AND id <> ${moving}::uuid
						AND (a.position IS NULL OR position > a.position)) AS next
			FROM (SELECT 1) one
			LEFT JOIN "PlaylistEntry" a ON a.id = ${anchorId}::uuid AND a."playlistId" = ${playlistId}::uuid`;
		return row!;
	}

	// Position right after `afterId` (null = first, undefined = last).
	function place(at: Around, afterId: string | null | undefined): string {
		if (afterId === undefined) return generateKeyBetween(at.last, null);
		if (afterId === null) return generateKeyBetween(null, at.next);
		if (at.anchor === null) throw new StaleEntry('That place no longer exists');
		return generateKeyBetween(at.anchor, at.next);
	}

	// Rewrites every position of the playlist short, same order. Rare: keys grow by about
	// one character every few moves to the same place.
	async function rebalance(tx: Tx, playlistId: string) {
		const rows = await tx.$queryRaw<{ id: string }[]>`
			SELECT id FROM "PlaylistEntry" WHERE "playlistId" = ${playlistId}::uuid ORDER BY position`;
		const ids = rows.map((r) => r.id);
		const keys = generateNKeysBetween(null, null, ids.length);
		// Out of the way first: the unique (playlistId, position) is checked row by row.
		// "~" never appears in a fractional key.
		await tx.$executeRaw`
			UPDATE "PlaylistEntry" SET position = '~' || id::text WHERE "playlistId" = ${playlistId}::uuid`;
		await tx.$executeRaw`
			UPDATE "PlaylistEntry" e SET position = v.position
			FROM unnest(${ids}::uuid[], ${keys}::text[]) AS v(id, position)
			WHERE e.id = v.id`;
	}

	const settle = async (tx: Tx, playlistId: string, position: string) => {
		if (position.length > MAX_POSITION_LENGTH) await rebalance(tx, playlistId);
	};

	async function add(
		userId: string,
		playlistId: string,
		deezerId: number,
		afterId?: string | null,
		key?: string,
	) {
		await loadEditable(prisma, playlistId, userId);
		const track = await catalog.getTrack(deezerId);
		return locked(
			playlistId,
			async (tx) => {
				const at = await around(tx, playlistId, afterId);
				if (at.count >= PLAYLIST_CAP) throw listFull('The playlist', PLAYLIST_CAP);
				const position = place(at, afterId);
				await tx.playlistEntry.create({
					data: { playlistId, trackId: track.id, position, addedById: userId },
				});
				await settle(tx, playlistId, position);
			},
			opKey(userId, key, ['add', null, { deezerId, afterEntryId: afterId }]),
		);
	}

	async function move(
		userId: string,
		playlistId: string,
		entryId: string,
		afterId: string | null,
		key?: string,
	) {
		await loadEditable(prisma, playlistId, userId);
		if (afterId === entryId)
			throw httpError(400, 'VALIDATION_ERROR', 'An entry cannot follow itself');
		return locked(
			playlistId,
			async (tx) => {
				const at = await around(tx, playlistId, afterId, entryId);
				if (!at.present) throw new StaleEntry('That track was removed meanwhile');
				const position = place(at, afterId);
				await tx.playlistEntry.update({ where: { id: entryId }, data: { position } });
				await settle(tx, playlistId, position);
			},
			opKey(userId, key, ['move', entryId, { afterEntryId: afterId }]),
		);
	}

	async function remove(userId: string, playlistId: string, entryId: string, key?: string) {
		await loadEditable(prisma, playlistId, userId);
		return locked(
			playlistId,
			async (tx) => {
				const gone = await tx.playlistEntry.deleteMany({
					where: { id: entryId, playlistId },
				});
				if (gone.count === 0) throw new StaleEntry('That track was removed meanwhile');
			},
			opKey(userId, key, ['remove', entryId, {}]),
		);
	}

	async function read(userId: string, playlistId: string) {
		await loadVisible(prisma, playlistId, userId);
		return state(playlistId);
	}

	return { state, read, add, move, remove, changed, stop };
}

class StaleEntry extends Error {}

export type PlaylistEditor = ReturnType<typeof createPlaylistEditor>;
