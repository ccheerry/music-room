import { PlanErrorCode } from '@music-room/shared';
import type { Db } from '../../db.js';
import { httpError } from '../../plugins/errors.js';

// The only place that decides what the paid offer unlocks.

// Events a free account can own at the same time.
export const FREE_EVENT_LIMIT = 3;

export type PremiumFeature = 'playlists' | 'location' | 'events';

const REFUSALS: Record<PremiumFeature, string> = {
	playlists: 'Creating playlists needs Premium',
	location: 'Location and time voting needs Premium',
	events: `A free account can own up to ${FREE_EVENT_LIMIT} events`,
};

export async function requirePremium(
	db: Db,
	userId: string,
	feature: PremiumFeature,
): Promise<void> {
	const user = await db.user.findUnique({ where: { id: userId }, select: { plan: true } });
	if (user?.plan === 'PREMIUM') return;
	if (
		feature === 'events' &&
		(await db.event.count({ where: { ownerId: userId } })) < FREE_EVENT_LIMIT
	) {
		return;
	}
	throw httpError(403, PlanErrorCode.PremiumRequired, REFUSALS[feature]);
}
