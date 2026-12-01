import type { MeResponse, Plan, PlanList, PlanOffer } from '@music-room/shared';
import type { PrismaClient } from '../../db.js';
import type { UsersService } from '../users/service.js';
import { FREE_EVENT_LIMIT } from './access.js';

const OFFERS: PlanOffer[] = [
	{
		plan: 'FREE',
		name: 'Free',
		price: '0 €',
		features: [
			'Vote and suggest tracks in events',
			`Up to ${FREE_EVENT_LIMIT} events of your own, open or invited voting`,
			'Edit the playlists other people share',
			'Control delegation on your devices',
		],
	},
	{
		plan: 'PREMIUM',
		name: 'Premium',
		price: '4.99 € / month',
		features: [
			'Everything in Free',
			'Create your own playlists with the Playlist Editor',
			'Location and time voting in your events',
			'As many events as you want',
		],
	},
];

export function createPlansService({
	prisma,
	users,
}: {
	prisma: PrismaClient;
	users: UsersService;
}) {
	async function list(userId: string): Promise<PlanList> {
		const user = await prisma.user.findUniqueOrThrow({
			where: { id: userId },
			select: { plan: true },
		});
		return { current: user.plan, offers: OFFERS };
	}

	// Demo checkout: no payment provider, the switch is immediate. Downgrading keeps what
	// already exists (playlists, location events); only new uses are refused.
	async function change(userId: string, plan: Plan): Promise<MeResponse> {
		await prisma.user.update({ where: { id: userId }, data: { plan } });
		return users.me(userId);
	}

	return { list, change };
}

export type PlansService = ReturnType<typeof createPlansService>;
