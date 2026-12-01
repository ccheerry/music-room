import { describe, expect, it } from 'vitest';
import { ChangePlanBody, MeResponse } from '../src/index.js';

describe('plans', () => {
	it('accepts only the two offers', () => {
		expect(ChangePlanBody.safeParse({ plan: 'PREMIUM' }).success).toBe(true);
		expect(ChangePlanBody.safeParse({ plan: 'GOLD' }).success).toBe(false);
		expect(ChangePlanBody.safeParse({ plan: 'FREE', extra: 1 }).success).toBe(false);
	});

	it('tells the owner their plan', () => {
		expect(MeResponse.shape.plan.options).toEqual(['FREE', 'PREMIUM']);
	});
});
