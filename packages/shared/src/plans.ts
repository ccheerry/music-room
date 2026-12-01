import { z } from 'zod';

export const Plan = z.enum(['FREE', 'PREMIUM']);
export type Plan = z.infer<typeof Plan>;

// One offer as the server applies it; the app only renders it.
export const PlanOffer = z.object({
	plan: Plan,
	name: z.string(),
	price: z.string(),
	features: z.array(z.string()),
});
export type PlanOffer = z.infer<typeof PlanOffer>;

export const PlanList = z.object({ current: Plan, offers: z.array(PlanOffer) });
export type PlanList = z.infer<typeof PlanList>;

// Demo checkout: the switch takes effect at once and nothing is charged.
export const ChangePlanBody = z.strictObject({ plan: Plan });
export type ChangePlanBody = z.infer<typeof ChangePlanBody>;

export const PlanErrorCode = { PremiumRequired: 'PREMIUM_REQUIRED' } as const;
