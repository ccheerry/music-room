import type { EventStateForUser, QueueEntry, Track } from '@music-room/shared';
import type { Db, PrismaClient } from '../../db.js';
import { Prisma } from '../../generated/prisma/client.js';
import { eventNotFound } from './access.js';

// Raw reads of the ranked queue. Votes are counted for the waiting entries of one event only,
// so a read never scans the votes of other events.

type TrackColumns = {
	trackId: bigint;
	title: string;
	artist: string;
	album: string;
	coverUrl: string | null;
	previewUrl: string | null;
	durationSec: number;
};
type QueueRow = TrackColumns & {
	id: string;
	suggesterId: string;
	suggesterName: string;
	votes: number;
	mine: boolean;
};
type CurrentRow = TrackColumns & { id: string; startedAt: Date };

const trackOf = (r: TrackColumns): Track => ({
	// Stored as bigint; Deezer ids stay far below 2^53, so a number is exact.
	id: Number(r.trackId),
	title: r.title,
	artist: r.artist,
	album: r.album,
	coverUrl: r.coverUrl,
	previewUrl: r.previewUrl,
	durationSec: r.durationSec,
});

// Rank: votes desc, then oldest suggestion first, then id for a stable order.
const queueQuery = (db: Db, eventId: string, userId: string | null) =>
	db.$queryRaw<QueueRow[]>`
		SELECT et.id, et."trackId", t.title, t.artist, t.album, t."coverUrl", t."previewUrl",
			t."durationSec", u.id AS "suggesterId", u."displayName" AS "suggesterName",
			COUNT(v."userId")::int AS votes,
			COALESCE(BOOL_OR(v."userId" = ${userId}::uuid), false) AS mine
		FROM "EventTrack" et
		JOIN "Track" t ON t."deezerId" = et."trackId"
		JOIN "User" u ON u.id = et."suggestedById"
		LEFT JOIN "Vote" v ON v."eventTrackId" = et.id
		WHERE et."eventId" = ${eventId}::uuid AND et."playedAt" IS NULL
		GROUP BY et.id, t."deezerId", u.id
		ORDER BY votes DESC, et."createdAt" ASC, et.id ASC`;

const currentQuery = (db: Db, eventId: string) =>
	db.$queryRaw<CurrentRow[]>`
		SELECT et.id, et."trackId", t.title, t.artist, t.album, t."coverUrl", t."previewUrl",
			t."durationSec", e."currentStartedAt" AS "startedAt"
		FROM "Event" e
		JOIN "EventTrack" et ON et.id = e."currentEntryId"
		JOIN "Track" t ON t."deezerId" = et."trackId"
		WHERE e.id = ${eventId}::uuid AND e."currentStartedAt" IS NOT NULL`;

// Event, playing track and queue from one snapshot; myVotes only when a user is given.
export async function readState(
	prisma: PrismaClient,
	eventId: string,
	userId: string | null,
): Promise<EventStateForUser> {
	const [event, current, queue] = await prisma.$transaction(
		[
			prisma.event.findUnique({ where: { id: eventId }, select: { version: true } }),
			currentQuery(prisma, eventId),
			queueQuery(prisma, eventId, userId),
		],
		{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
	);
	if (!event) throw eventNotFound();
	const playing = current[0];
	const entries: QueueEntry[] = queue.map((r) => ({
		id: r.id,
		track: trackOf(r),
		votes: r.votes,
		suggestedBy: { id: r.suggesterId, displayName: r.suggesterName },
	}));
	return {
		eventId,
		version: event.version,
		current: playing
			? {
					entryId: playing.id,
					track: trackOf(playing),
					startedAt: playing.startedAt.toISOString(),
				}
			: null,
		queue: entries,
		myVotes: queue.filter((r) => r.mine).map((r) => r.id),
	};
}

// Top of the queue, with when its track snapshot was last refreshed.
export async function topEntry(db: Db, eventId: string) {
	const rows = await db.$queryRaw<{ id: string; trackId: bigint; updatedAt: Date }[]>`
		SELECT et.id, et."trackId", t."updatedAt"
		FROM "EventTrack" et
		JOIN "Track" t ON t."deezerId" = et."trackId"
		LEFT JOIN "Vote" v ON v."eventTrackId" = et.id
		WHERE et."eventId" = ${eventId}::uuid AND et."playedAt" IS NULL
		GROUP BY et.id, t."deezerId"
		ORDER BY COUNT(v."userId") DESC, et."createdAt" ASC, et.id ASC
		LIMIT 1`;
	return rows[0] ?? null;
}

// Cover of each event: its playing track, else the top of its queue.
export async function coversOf(db: Db, eventIds: string[]): Promise<Map<string, string | null>> {
	if (eventIds.length === 0) return new Map();
	const rows = await db.$queryRaw<{ id: string; coverUrl: string | null }[]>`
		SELECT e.id, COALESCE(playing."coverUrl", top."coverUrl") AS "coverUrl"
		FROM "Event" e
		LEFT JOIN "EventTrack" cur ON cur.id = e."currentEntryId"
		LEFT JOIN "Track" playing ON playing."deezerId" = cur."trackId"
		LEFT JOIN LATERAL (
			SELECT t."coverUrl"
			FROM "EventTrack" et
			JOIN "Track" t ON t."deezerId" = et."trackId"
			LEFT JOIN "Vote" v ON v."eventTrackId" = et.id
			WHERE et."eventId" = e.id AND et."playedAt" IS NULL
			GROUP BY et.id, t."deezerId"
			ORDER BY COUNT(v."userId") DESC, et."createdAt" ASC, et.id ASC
			LIMIT 1
		) top ON true
		WHERE e.id = ANY(${eventIds}::uuid[])`;
	return new Map(rows.map((r) => [r.id, r.coverUrl]));
}
