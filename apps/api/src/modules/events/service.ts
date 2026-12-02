import {
	type Beacon,
	type BeaconQuery,
	type CreateEventBody,
	type NearbyEvent,
	type EventDetail,
	type EventList,
	type EventListQuery,
	type EventSummary,
	type UpdateEventBody,
	type UserSummary,
	type VoteZone,
	CreateEventBody as CreateSchema,
	EventErrorCode,
} from '@music-room/shared';
import type { Db, PrismaClient } from '../../db.js';
import { LIST_CAP } from '../../lib/limits.js';
import type { Event, Prisma } from '../../generated/prisma/client.js';
import { httpError } from '../../plugins/errors.js';
import { isUniqueViolation } from '../auth/service.js';
import { requirePremium } from '../plans/access.js';
import { toTrack } from '../catalog/service.js';
import {
	canSkip,
	canView,
	isInvited,
	loadOwned,
	loadVisible,
	notFoundIfGone,
	restrictedToInvited,
	voteRefusal,
} from './access.js';
import { coversOf } from './ranking.js';

const owner = { select: { id: true, displayName: true } } as const;
type EventWithOwner = Event & { owner: UserSummary };

const zoneOf = (e: Event): VoteZone | null =>
	e.lat === null || e.lng === null || !e.radiusM || !e.voteStartsAt || !e.voteEndsAt
		? null
		: {
				lat: e.lat,
				lng: e.lng,
				radiusM: e.radiusM,
				startsAt: e.voteStartsAt.toISOString(),
				endsAt: e.voteEndsAt.toISOString(),
			};

const zoneColumns = (zone: VoteZone | null | undefined) =>
	zone === undefined
		? {}
		: {
				lat: zone?.lat ?? null,
				lng: zone?.lng ?? null,
				radiusM: zone?.radiusM ?? null,
				voteStartsAt: zone ? new Date(zone.startsAt) : null,
				voteEndsAt: zone ? new Date(zone.endsAt) : null,
			};

const beaconOf = (e: Event): Beacon | null =>
	e.beaconUuid === null || e.beaconMajor === null || e.beaconMinor === null
		? null
		: { uuid: e.beaconUuid, major: e.beaconMajor, minor: e.beaconMinor };

// Genre and beacon columns of a body; fields left out are kept as they are.
const extraColumns = ({ genre, beacon }: { genre?: string | null; beacon?: Beacon | null }) => ({
	...(genre !== undefined && { genre: genre || null }),
	...(beacon !== undefined && {
		beaconUuid: beacon?.uuid ?? null,
		beaconMajor: beacon?.major ?? null,
		beaconMinor: beacon?.minor ?? null,
	}),
});

// The only unique column a user sets on an event is its beacon.
const beaconTaken = (err: unknown): never => {
	if (isUniqueViolation(err)) {
		throw httpError(409, EventErrorCode.BeaconTaken, 'Another event already uses this beacon');
	}
	throw err;
};

export type EventHooks = {
	// After an event is deleted or a user loses access to it.
	onDeleted: (eventId: string) => void;
	onAccessLost: (eventId: string, userId: string) => Promise<void>;
	// After a public event became private: some of its viewers may no longer see it.
	onRestricted: (eventId: string) => Promise<void>;
	// After a change of the queue made outside the queue module (votes withdrawn).
	onChanged?: (eventId: string) => void;
};

// Votes on waiting tracks of users who may no longer vote: everyone but the owner and the
// invited (all of them when `userId` is given). Tracks they suggested stay in the queue: a
// track is not a vote, it just keeps the votes others gave it.
async function dropRefusedVotes(db: Db, event: Event, userId?: string): Promise<number> {
	const { count } = await db.vote.deleteMany({
		where: {
			entry: { eventId: event.id, playedAt: null },
			userId: userId ?? { not: event.ownerId },
			user: { eventInvites: { none: { eventId: event.id } } },
		},
	});
	return count;
}

export function createEventsService({
	prisma,
	hooks,
}: {
	prisma: PrismaClient;
	hooks: EventHooks;
}) {
	const summary = (e: EventWithOwner, userId: string, invited: boolean): EventSummary => ({
		id: e.id,
		name: e.name,
		owner: e.owner,
		visibility: e.visibility,
		voteLicense: e.voteLicense,
		isOwner: e.ownerId === userId,
		invited,
	});

	async function list(
		userId: string,
		{ scope, q, limit, offset }: EventListQuery,
	): Promise<EventList> {
		const reachable: Prisma.EventWhereInput[] = [
			{ visibility: 'PUBLIC' },
			{ ownerId: userId },
			{ invites: { some: { userId } } },
		];
		const scoped: Record<typeof scope, Prisma.EventWhereInput> = {
			all: { OR: reachable },
			discover: { visibility: 'PUBLIC', ownerId: { not: userId } },
			invited: { invites: { some: { userId } } },
			mine: { ownerId: userId },
		};
		const rows = await prisma.event.findMany({
			where: { ...scoped[scope], ...(q && { name: { contains: q, mode: 'insensitive' } }) },
			include: {
				owner,
				invites: { where: { userId }, select: { userId: true } },
			},
			orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
			skip: offset,
			take: limit + 1,
		});
		const items = rows.slice(0, limit);
		const covers = await coversOf(
			prisma,
			items.map((e) => e.id),
		);
		return {
			items: items.map((e) => ({
				...summary(e, userId, e.invites.length > 0),
				coverUrl: covers.get(e.id) ?? null,
			})),
			hasMore: rows.length > limit,
		};
	}

	async function detail(userId: string, eventId: string): Promise<EventDetail> {
		const event = await loadVisible(prisma, eventId, userId);
		const withOwner = await prisma.event.findUniqueOrThrow({
			where: { id: eventId },
			include: { owner },
		});
		const refusal = await voteRefusal(prisma, event, userId, undefined);
		const locationOnly = refusal?.code === EventErrorCode.NeedsLocation;
		return {
			...summary(withOwner, userId, await isInvited(prisma, eventId, userId)),
			zone: zoneOf(event),
			canVote: refusal === null || locationOnly,
			canSkip: await canSkip(prisma, event, userId),
			genre: event.genre,
			beacon: event.ownerId === userId ? beaconOf(event) : null,
		};
	}

	// A phone saw this beacon: the event it announces, if the user may see it.
	async function nearby(userId: string, b: BeaconQuery): Promise<NearbyEvent> {
		const event = await prisma.event.findUnique({
			where: {
				beaconUuid_beaconMajor_beaconMinor: {
					beaconUuid: b.uuid,
					beaconMajor: b.major,
					beaconMinor: b.minor,
				},
			},
		});
		if (!event || !(await canView(prisma, event, userId))) {
			throw httpError(404, 'NOT_FOUND', 'No event is announced by this beacon');
		}
		const current = event.currentEntryId
			? await prisma.eventTrack.findUnique({
					where: { id: event.currentEntryId },
					include: { track: true },
				})
			: null;
		const queued = await prisma.eventTrack.count({
			where: { eventId: event.id, playedAt: null },
		});
		return {
			...(await detail(userId, event.id)),
			nowPlaying: current ? toTrack(current.track) : null,
			queued,
		};
	}

	async function create(userId: string, body: CreateEventBody): Promise<EventDetail> {
		const { zone, genre, beacon, ...rest } = CreateSchema.parse(body);
		const event = await prisma
			.$transaction(async (tx) => {
				// One creation at a time per owner: parallel calls cannot overrun the free quota.
				await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
				await requirePremium(tx, userId, 'events');
				if (rest.voteLicense === 'LOCATION') await requirePremium(tx, userId, 'location');
				return tx.event.create({
					data: {
						...rest,
						ownerId: userId,
						...zoneColumns(zone ?? null),
						...extraColumns({ genre, beacon }),
					},
				});
			})
			.catch(beaconTaken);
		return detail(userId, event.id);
	}

	async function update(
		userId: string,
		eventId: string,
		body: UpdateEventBody,
	): Promise<EventDetail> {
		const event = await loadOwned(prisma, eventId, userId);
		const { zone, genre, beacon, ...rest } = body;
		const license = rest.voteLicense ?? event.voteLicense;
		const nextZone = zone === undefined ? zoneOf(event) : zone;
		if (license === 'LOCATION' && !nextZone) {
			throw httpError(
				400,
				'VALIDATION_ERROR',
				'A location vote needs a place and a time window',
			);
		}
		if (license === 'LOCATION' && event.voteLicense !== 'LOCATION') {
			await requirePremium(prisma, userId, 'location');
		}
		const dropped = await prisma
			.$transaction(async (tx) => {
				const updated = await tx.event.update({
					where: { id: eventId },
					data: {
						...rest,
						...zoneColumns(zone),
						...extraColumns({ genre, beacon }),
						version: { increment: 1 },
					},
				});
				const narrowed = restrictedToInvited(updated) && !restrictedToInvited(event);
				return narrowed ? dropRefusedVotes(tx, updated) : 0;
			})
			.catch(beaconTaken);
		if (dropped > 0) hooks.onChanged?.(eventId);
		if (event.visibility === 'PUBLIC' && rest.visibility === 'PRIVATE') {
			await hooks.onRestricted(eventId);
		}
		return detail(userId, eventId);
	}

	async function remove(userId: string, eventId: string): Promise<void> {
		await loadOwned(prisma, eventId, userId);
		await prisma.event.delete({ where: { id: eventId } }).catch(notFoundIfGone);
		hooks.onDeleted(eventId);
	}

	async function invite(userId: string, eventId: string, inviteeId: string): Promise<void> {
		await loadOwned(prisma, eventId, userId);
		if (!(await prisma.user.findUnique({ where: { id: inviteeId } }))) {
			throw httpError(404, 'NOT_FOUND', 'User not found');
		}
		try {
			await prisma.eventInvite.create({ data: { eventId, userId: inviteeId } });
		} catch (err) {
			if (!isUniqueViolation(err)) throw err;
		}
	}

	async function uninvite(userId: string, eventId: string, inviteeId: string): Promise<void> {
		const event = await loadOwned(prisma, eventId, userId);
		// Invitation and the votes it allowed go together; the version moves only if votes did.
		const dropped = await prisma.$transaction(async (tx) => {
			await tx.eventInvite.deleteMany({ where: { eventId, userId: inviteeId } });
			if (!restrictedToInvited(event) || inviteeId === event.ownerId) return 0;
			const count = await dropRefusedVotes(tx, event, inviteeId);
			if (count > 0) {
				await tx.event.update({
					where: { id: eventId },
					data: { version: { increment: 1 } },
				});
			}
			return count;
		});
		if (dropped > 0) hooks.onChanged?.(eventId);
		if (event.visibility === 'PRIVATE') await hooks.onAccessLost(eventId, inviteeId);
	}

	async function invites(userId: string, eventId: string): Promise<UserSummary[]> {
		await loadOwned(prisma, eventId, userId);
		const rows = await prisma.eventInvite.findMany({
			where: { eventId },
			include: { user: owner },
			take: LIST_CAP,
			orderBy: { createdAt: 'asc' },
		});
		return rows.map((r) => r.user);
	}

	return { list, detail, nearby, create, update, remove, invite, uninvite, invites };
}

export type EventsService = ReturnType<typeof createEventsService>;
