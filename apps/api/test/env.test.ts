import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const DATABASE_URL = 'postgresql://u:p@localhost:5432/db';
// Shaped like the output of: openssl rand -base64 48
const SECRET = 'q8Yk3vR0nL2xW9pTz7cH4mJ1sF6bD5gA0eN8uK3iO2rV7tQ9wX1yZ4lM6jP5hS';
const base = { DATABASE_URL, JWT_SECRET: SECRET };

describe('loadEnv', () => {
	it('throws when DATABASE_URL is missing', () => {
		expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
	});

	it('throws when JWT_SECRET is missing or too short', () => {
		expect(() => loadEnv({ DATABASE_URL })).toThrow(/JWT_SECRET/);
		expect(() => loadEnv({ DATABASE_URL, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
		expect(() => loadEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
	});

	it('refuses the old example placeholder and repetitive secrets', () => {
		const weak = [
			'dev-only-secret-replace-me-with-openssl-rand',
			'x'.repeat(32),
			'abc'.repeat(16),
			'0123456'.repeat(6),
		];
		for (const JWT_SECRET of weak) {
			expect(() => loadEnv({ ...base, JWT_SECRET })).toThrow(/JWT_SECRET/);
		}
	});

	it('accepts a generated secret', () => {
		expect(loadEnv(base).JWT_SECRET).toBe(SECRET);
		expect(
			loadEnv({ ...base, JWT_SECRET: 'ci-only-secret-not-used-anywhere-else' }),
		).toBeTruthy();
	});

	it('keeps action logs 90 days unless configured', () => {
		expect(loadEnv(base).ACTION_LOG_RETENTION_DAYS).toBe(90);
		expect(
			loadEnv({ ...base, ACTION_LOG_RETENTION_DAYS: '30' }).ACTION_LOG_RETENTION_DAYS,
		).toBe(30);
		expect(() => loadEnv({ ...base, ACTION_LOG_RETENTION_DAYS: '0' })).toThrow(
			/ACTION_LOG_RETENTION_DAYS/,
		);
	});

	it('accepts a scheme or Expo Go link base, nothing else', () => {
		expect(loadEnv(base).APP_LINK_URL).toBe('musicroom://');
		expect(loadEnv({ ...base, APP_LINK_URL: '' }).APP_LINK_URL).toBe('musicroom://');
		expect(loadEnv({ ...base, APP_LINK_URL: 'exp://10.0.0.5:8081/--/' }).APP_LINK_URL).toBe(
			'exp://10.0.0.5:8081/--/',
		);
		expect(() => loadEnv({ ...base, APP_LINK_URL: 'exp://10.0.0.5:8081/--' })).toThrow(
			/APP_LINK_URL/,
		);
	});
});
