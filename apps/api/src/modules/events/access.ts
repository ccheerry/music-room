import { type Coords, EventErrorCode } from '@music-room/shared';
import type { Db, PrismaClient } from '../../db.js';
import { type Event, Prisma } from '../../generated/prisma/client.js';
import { distanceM } from '../../lib/geo.js';
import { httpError } from '../../plugins/errors.js';

// The only place that decides who sees, votes in and manages an event.

export const eventNotFound = () => httpError(404, 'NOT_FOUND', 'Event not found');

export async function isInvited(prisma: Db, eventId: string, userId: string) {
	const invite = await prisma.eventInvite.findUnique({
		where: { eventId_userId: { eventId, userId } },
	});
	return invite !== null;
}

// Pure checks take whether the user is invited; the async ones look it up when needed.
export const viewable = (event: Event, userId: string, invited: boolean) =>
	event.visibility === 'PUBLIC' || event.ownerId === userId || invited;

export async function canView(prisma: Db, event: Event, userId: string) {
	return viewable(event, userId, false) || isInvited(prisma, event.id, userId);
}

// Private or invite-only: only the owner and the invited may vote.
export const restrictedToInvited = (event: Pick<Event, 'visibility' | 'voteLicense'>) =>
	event.visibility === 'PRIVATE' || event.voteLicense === 'INVITED';

type Refusal = { code: string; message: string } | null;

// License part only; returns the reason when refused.
export function voteRefusalFor(
	event: Event,
	userId: string,
	invited: boolean,
	coords: Coords | undefined,
	now = new Date(),
): Refusal {
	if (event.ownerId === userId) return null;
	if (event.voteLicense === 'EVERYONE') return null;
	if (event.voteLicense === 'INVITED') {
		return invited
			? null
			: { code: EventErrorCode.CannotVote, message: 'Only invited people can vote' };
	}
	if (!event.voteStartsAt || !event.voteEndsAt || event.lat === null || event.lng === null) {
		return { code: EventErrorCode.CannotVote, message: 'Voting is not set up' };
	}
	if (now < event.voteStartsAt || now > event.voteEndsAt) {
		return { code: EventErrorCode.OutsideWindow, message: 'Voting is closed right now' };
	}
	if (!coords) {
		return { code: EventErrorCode.NeedsLocation, message: 'Share your location to vote' };
	}
	if (distanceM(coords, { lat: event.lat, lng: event.lng }) > (event.radiusM ?? 0)) {
		return { code: EventErrorCode.OutsideZone, message: 'You are too far from the event' };
	}
	return null;
}

export async function voteRefusal(
	prisma: Db,
	event: Event,
	userId: string,
	coords: Coords | undefined,
	now = new Date(),
): Promise<Refusal> {
	const needsInvite = event.voteLicense === 'INVITED' && event.ownerId !== userId;
	const invited = needsInvite && (await isInvited(prisma, event.id, userId));
	return voteRefusalFor(event, userId, invited, coords, now);
}

export type Viewer = { event: Event; invited: boolean; entry?: { playedAt: Date | null } };

// One read: the event, whether the user is invited and, if asked, one of its entries.
// Strangers get the same 404 as a missing event.
export async function loadViewer(
	prisma: Db,
	eventId: string,
	userId: string,
	entryId?: string,
): Promise<Viewer> {
	const row = await prisma.event.findUnique({
		where: { id: eventId },
		include: {
			invites: { where: { userId }, select: { userId: true } },
			entries: {
				where: entryId ? { id: entryId } : { id: { in: [] } },
				select: { playedAt: true },
			},
		},
	});
	if (!row) throw eventNotFound();
	const { invites, entries, ...event } = row;
	const invited = invites.length > 0;
	if (!viewable(event, userId, invited)) throw eventNotFound();
	return { event, invited, entry: entries[0] };
}

export async function loadVisible(prisma: Db, eventId: string, userId: string) {
	return (await loadViewer(prisma, eventId, userId)).event;
}

// Foreign key or missing row, from the query engine or from raw SQL.
const GONE = new Set(['P2003', 'P2025']);
export const isGone = (err: unknown) =>
	err instanceof Prisma.PrismaClientKnownRequestError &&
	(GONE.has(err.code) || (err.code === 'P2010' && /23503|foreign key/i.test(err.message)));

// The event or one of its rows vanished under a running request (deleted meanwhile).
export function notFoundIfGone(err: unknown): never {
	throw isGone(err) ? eventNotFound() : err;
}

// Skipping a track is part of controlling the owner's music, so it follows device grants.
export async function canSkip(prisma: PrismaClient, event: Event, userId: string) {
	if (event.ownerId === userId) return true;
	const grant = await prisma.controlGrant.findFirst({
		where: {
			granteeId: userId,
			device: { userId: event.ownerId },
			OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
		},
	});
	return grant !== null;
}

export async function loadSkippable(prisma: PrismaClient, eventId: string, userId: string) {
	const event = await loadVisible(prisma, eventId, userId);
	if (!(await canSkip(prisma, event, userId))) {
		throw httpError(403, 'FORBIDDEN', 'Only the owner and their delegates can skip');
	}
	return event;
}

export async function loadOwned(prisma: PrismaClient, eventId: string, userId: string) {
	const event = await loadVisible(prisma, eventId, userId);
	if (event.ownerId !== userId) {
		throw httpError(403, 'FORBIDDEN', 'Only the owner can do this');
	}
	return event;
}
