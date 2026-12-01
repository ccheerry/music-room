import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { ChangePlanBody, ErrorBody, MeResponse, PlanList } from '@music-room/shared';
import type { PlansService } from './service.js';

const tags = ['plans'];
const security = [{ bearerAuth: [] }];

export const plansRoutes =
	(plans: PlansService): FastifyPluginAsyncZod =>
	async (app) => {
		app.addHook('onRequest', app.authenticate);

		app.get(
			'/plans',
			{
				schema: {
					summary: 'The two offers and the current one',
					description:
						'Free and Premium with what each includes, as the server applies it. Premium unlocks playlist creation, location voting and unlimited events.',
					tags,
					security,
					response: { 200: PlanList, 401: ErrorBody },
				},
			},
			async (req) => plans.list(req.user.sub),
		);

		app.put(
			'/me/plan',
			{
				schema: {
					summary: 'Switch offer (demo checkout)',
					description:
						'Takes effect at once and charges nothing. Downgrading keeps existing playlists and location events; only new uses need Premium again.',
					tags,
					security,
					body: ChangePlanBody,
					response: { 200: MeResponse, 400: ErrorBody, 401: ErrorBody },
				},
			},
			async (req) => plans.change(req.user.sub, req.body.plan),
		);
	};
