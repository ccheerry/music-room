import { OAuth2Client } from 'google-auth-library';
import { type Provider, SocialErrorCode } from '@music-room/shared';
import type { Env } from '../config/env.js';
import { httpError } from '../plugins/errors.js';

// Identity confirmed by the provider; email is null when the provider has none.
export type SocialProfile = { providerId: string; email: string | null; name: string };
export type SocialVerifier = Record<Provider, (token: string) => Promise<SocialProfile>>;

export const invalidSocialToken = () =>
	httpError(401, SocialErrorCode.InvalidSocialToken, 'The provider refused this sign-in');
const disabled = (provider: Provider) =>
	httpError(503, SocialErrorCode.SocialDisabled, `${provider} sign-in is not configured`);

export function createSocialVerifier(env: Env): SocialVerifier {
	const google = new OAuth2Client();

	return {
		google: async (idToken) => {
			if (env.GOOGLE_CLIENT_IDS.length === 0) throw disabled('google');
			const payload = await google
				.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_IDS })
				.then((ticket) => ticket.getPayload())
				.catch(() => undefined);
			if (!payload?.sub || !payload.email || !payload.email_verified) {
				throw invalidSocialToken();
			}
			return {
				providerId: payload.sub,
				email: payload.email.toLowerCase(),
				name: payload.name ?? payload.email.split('@')[0] ?? 'User',
			};
		},
	};
}
