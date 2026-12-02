import { describe, expect, it } from 'vitest';
import { HealthQuery } from '../src/health.js';

describe('HealthQuery', () => {
	it('turns the verbose flag into a boolean', () => {
		expect(HealthQuery.parse({}).verbose).toBe(false);
		for (const v of ['true', '1', ''])
			expect(HealthQuery.parse({ verbose: v }).verbose).toBe(true);
		for (const v of ['false', '0'])
			expect(HealthQuery.parse({ verbose: v }).verbose).toBe(false);
	});

	it('refuses other values', () => {
		expect(HealthQuery.safeParse({ verbose: 'yes' }).success).toBe(false);
	});
});
