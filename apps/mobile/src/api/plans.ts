import { MeResponse, type Plan, PlanList } from '@music-room/shared';

import { request } from '@/api/client';
import { queryClient } from '@/api/query-client';

export const getPlans = () => request('/plans', { auth: true }, PlanList);

export async function changePlan(plan: Plan) {
	const me = await request('/me/plan', { method: 'PUT', body: { plan }, auth: true }, MeResponse);
	queryClient.setQueryData(['me'], me);
	await queryClient.invalidateQueries({ queryKey: ['plans'] });
	return me;
}
