import { PlanErrorCode } from '@music-room/shared';
import { router } from 'expo-router';

import { ApiError } from '@/api/errors';

// The server refused a paid feature: show the offers instead of an error. True when handled.
export function openPaywall(err: unknown): boolean {
	if (!(err instanceof ApiError) || err.code !== PlanErrorCode.PremiumRequired) return false;
	router.push({ pathname: '/plan', params: { reason: err.message } });
	return true;
}
