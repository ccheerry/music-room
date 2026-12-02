import type { FastifyInstance, FastifyRequest } from 'fastify';
import jwt from '@fastify/jwt';
import type { RateLimitOptions } from '@fastify/rate-limit';
import { AuthErrorCode } from '@music-room/shared';
import type { Env } from '../config/env.js';
import { httpError } from './errors.js';

export const ACCESS_TTL_SEC = 15 * 60;
const AUTH_LIMIT_WINDOW = '15 minutes';

// sid: the refresh-token family (session) the token was issued for.
export type AccessClaims = { sub: string; deviceId: string | null; sid?: string };
// Who made the request, read by the action log.
export type Actor = { userId: string; deviceId: string | null };

declare module '@fastify/jwt' {
	interface FastifyJWT {
		payload: AccessClaims;
		user: AccessClaims;
	}
}

declare module 'fastify' {
	interface FastifyRequest {
		actor: Actor | null;
	}
	interface FastifyInstance {
		authenticate: (req: FastifyRequest) => Promise<void>;
		// Route config for guessable auth routes: a budget per address, whatever the email.
		authLimit: { rateLimit: RateLimitOptions };
	}
}

export async function registerAuth(app: FastifyInstance, env: Env): Promise<void> {
	await app.register(jwt, {
		secret: env.JWT_SECRET,
		sign: { algorithm: 'HS256', expiresIn: ACCESS_TTL_SEC },
		verify: { algorithms: ['HS256'] },
	});
	app.decorateRequest('actor', null);
	app.decorate('authLimit', {
		rateLimit: {
			max: env.AUTH_RATE_LIMIT_MAX,
			timeWindow: AUTH_LIMIT_WINDOW,
			keyGenerator: (req: FastifyRequest) => `auth:${req.ip}`,
		},
	});
	// onRequest hook of every route that needs a logged-in user: nothing is parsed before it.
	app.decorate('authenticate', async (req: FastifyRequest) => {
		try {
			await req.jwtVerify();
		} catch {
			throw httpError(401, AuthErrorCode.Unauthorized, 'Invalid or expired access token');
		}
		req.actor = { userId: req.user.sub, deviceId: req.user.deviceId };
	});
}
