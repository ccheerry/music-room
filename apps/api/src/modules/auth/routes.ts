import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
	EmailBody,
	ErrorBody,
	LoginBody,
	RefreshBody,
	RegisterBody,
	ResetBody,
	TokenPair,
	VerifyBody,
} from '@music-room/shared';
import { clientInfo } from '../../plugins/action-log.js';
import { httpError } from '../../plugins/errors.js';
import type { AuthService } from './service.js';

const tags = ['auth'];
const NoContent = z.null().describe('Done');
const WINDOW = '15 minutes';

export const authRoutes =
	(auth: AuthService, maxPerAddress: number): FastifyPluginAsyncZod =>
	async (app) => {
		// Guessable routes: a budget per address, whatever the email tried (shared settings
		// with the social sign-in routes).
		const perAddress = { rateLimit: { ...app.authLimit.rateLimit, max: maxPerAddress } };
		// Mail-sending routes: also 5 per mailbox, checked once the email is validated.
		const mailbox = app.createRateLimit({
			max: 5,
			timeWindow: WINDOW,
			keyGenerator: (req) => `mail:${(req.body as { email: string }).email}`,
		});
		const perMailbox = async (req: FastifyRequest) => {
			const limit = await mailbox(req);
			if (limit.isAllowed || !limit.isExceeded) return;
			throw httpError(
				429,
				'RATE_LIMITED',
				`Too many requests, retry in ${limit.ttlInSeconds} seconds`,
				undefined,
				{ 'retry-after': String(limit.ttlInSeconds) },
			);
		};
		app.post(
			'/auth/register',
			{
				config: perAddress,
				preHandler: perMailbox,
				schema: {
					summary: 'Create an account and send the verification mail',
					description:
						'Always 204, also when the email is taken (the owner gets a mail instead). An address waiting for confirmation is never changed by a new sign-up: no new password, no new code.',
					tags,
					body: RegisterBody,
					response: { 204: NoContent, 400: ErrorBody, 429: ErrorBody },
				},
			},
			async (req, reply) => {
				await auth.register(req.body);
				return reply.code(204).send(null);
			},
		);

		app.post(
			'/auth/verify-email',
			{
				config: perAddress,
				schema: {
					summary: 'Confirm an email with the 6-digit code from the verification mail',
					description:
						'The code is single use, valid for 1 hour and only for the address it was sent to; a new one replaces it. After 5 tries it stops working and a new one must be requested. 400 INVALID_TOKEN also for an unknown address.',
					tags,
					body: VerifyBody,
					response: { 204: NoContent, 400: ErrorBody, 429: ErrorBody },
				},
			},
			async (req, reply) => {
				await auth.verifyEmail(req.body);
				return reply.code(204).send(null);
			},
		);

		app.post(
			'/auth/resend-verification',
			{
				config: perAddress,
				preHandler: perMailbox,
				schema: {
					summary: 'Send a new verification code',
					description:
						'Always 204, whether or not the account exists. The previous code stops working.',
					tags,
					body: EmailBody,
					response: { 204: NoContent, 400: ErrorBody, 429: ErrorBody },
				},
			},
			async (req, reply) => {
				await auth.resendVerification(req.body.email);
				return reply.code(204).send(null);
			},
		);

		app.post(
			'/auth/login',
			{
				config: perAddress,
				schema: {
					summary: 'Log in with email and password',
					description:
						'Registers the calling device from the X-Platform, X-Device and X-App-Version headers.',
					tags,
					body: LoginBody,
					response: {
						200: TokenPair,
						400: ErrorBody,
						401: ErrorBody,
						403: ErrorBody,
						429: ErrorBody.describe(
							'Too many attempts from this address, or too many failures for this email from this address',
						),
					},
				},
			},
			async (req) => {
				const session = await auth.login(req.body, clientInfo(req), req.ip);
				req.actor = session.actor;
				return session.tokens;
			},
		);

		app.post(
			'/auth/refresh',
			{
				schema: {
					summary: 'Exchange a refresh token for a new token pair',
					description:
						'The presented token is spent. Reusing a spent token revokes every token of that session.',
					tags,
					body: RefreshBody,
					response: { 200: TokenPair, 400: ErrorBody, 401: ErrorBody },
				},
			},
			async (req) => {
				const session = await auth.refresh(req.body.refreshToken);
				req.actor = session.actor;
				return session.tokens;
			},
		);

		app.post(
			'/auth/logout',
			{
				schema: {
					summary: 'Revoke the session of a refresh token',
					description:
						'Ends that session and closes the sockets of its device. Always 204, also for an unknown token.',
					tags,
					body: RefreshBody,
					response: { 204: NoContent, 400: ErrorBody },
				},
			},
			async (req, reply) => {
				req.actor = await auth.logout(req.body.refreshToken);
				return reply.code(204).send(null);
			},
		);

		app.post(
			'/auth/forgot-password',
			{
				config: perAddress,
				preHandler: perMailbox,
				schema: {
					summary: 'Send a password reset code',
					description:
						'Always 204, whether or not the account exists. Mails a 6-digit code, valid for 1 hour; a new one replaces the previous one.',
					tags,
					body: EmailBody,
					response: { 204: NoContent, 400: ErrorBody, 429: ErrorBody },
				},
			},
			async (req, reply) => {
				await auth.forgotPassword(req.body.email);
				return reply.code(204).send(null);
			},
		);

		app.post(
			'/auth/reset-password',
			{
				config: perAddress,
				schema: {
					summary: 'Set a new password with the 6-digit code from the reset mail',
					description:
						'The code is single use, valid for 1 hour and only for the address it was sent to. After 5 tries it stops working and a new one must be requested. 400 INVALID_TOKEN also for an unknown address. Confirms the email, logs every session of the account out, closes its sockets and lifts the login lock.',
					tags,
					body: ResetBody,
					response: {
						204: NoContent,
						400: ErrorBody,
						429: ErrorBody.describe('Too many attempts from this address'),
					},
				},
			},
			async (req, reply) => {
				await auth.resetPassword(req.body);
				return reply.code(204).send(null);
			},
		);
	};
