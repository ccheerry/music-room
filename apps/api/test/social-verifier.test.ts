import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { createSocialVerifier } from '../src/lib/social.js';

const env = (extra: Record<string, string> = {}) =>
	loadEnv({ ...process.env, GOOGLE_CLIENT_IDS: '', ...extra });

describe('social verifier', () => {
	it('answers 503 when Google is not configured', async () => {
		const verifier = createSocialVerifier(env());
		await expect(verifier.google('t')).rejects.toMatchObject({ statusCode: 503 });
	});

	it('refuses a Google token that does not verify', async () => {
		const verifier = createSocialVerifier(env({ GOOGLE_CLIENT_IDS: 'id.apps' }));
		await expect(verifier.google('not-a-jwt')).rejects.toMatchObject({ statusCode: 401 });
	});
});
