import { randomInt, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import type { FastifyBaseLogger } from 'fastify';
import {
	AuthErrorCode,
	type LoginBody,
	type RegisterBody,
	type TokenPair,
	VERIFY_CODE_LENGTH,
	type VerifyBody,
} from '@music-room/shared';
import type { PrismaClient } from '../../db.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { Mail, Mailer } from '../../mail/mailer.js';
import { createLru } from '../../lib/lru.js';
import { hashToken, randomToken } from '../../lib/tokens.js';
import { httpError } from '../../plugins/errors.js';
import { ACCESS_TTL_SEC, type AccessClaims, type Actor } from '../../plugins/auth.js';
import type { ClientInfo } from '../../plugins/action-log.js';
import { alreadyRegisteredMail, resetMail, verifyMail } from './mails.js';

const HOUR_MS = 60 * 60 * 1000;
const VERIFY_TTL_MS = HOUR_MS;
// A code has 10^6 values: past this many wrong guesses it stops working.
const MAX_CODE_ATTEMPTS = 5;
const RESET_TTL_MS = HOUR_MS;
const REFRESH_TTL_MS = 30 * 24 * HOUR_MS;

// Checked when the email is unknown, so both login paths cost one argon2 run.
const DUMMY_HASH = await argon2.hash(randomToken());

// Login backoff: after this many failures in a row an email is locked, twice longer each time.
const FREE_FAILURES = 5;
const FIRST_LOCK_MS = 30 * 1000;
const MAX_LOCK_MS = 15 * 60 * 1000;

export type Session = { actor: Actor; tokens: TokenPair };

const invalidCredentials = () =>
	httpError(401, AuthErrorCode.InvalidCredentials, 'Wrong email or password');
const invalidToken = (status: 400 | 401) =>
	httpError(status, AuthErrorCode.InvalidToken, 'Invalid or expired token');

export const isUniqueViolation = (err: unknown) =>
	err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

export type AuthDeps = {
	prisma: PrismaClient;
	mailer: Mailer;
	log: FastifyBaseLogger;
	signAccess: (claims: AccessClaims) => string;
	linkBase: string;
};

export function createAuthService({ prisma, mailer, log, signAccess, linkBase }: AuthDeps) {
	// Not awaited: a lost mail can be resent, and the answer must take the same time
	// whether or not the address has an account.
	const send = (mail: Mail): void => {
		mailer.send(mail).catch((err: unknown) => log.error({ err }, 'mail send failed'));
	};

	async function issueResetToken(userId: string): Promise<string> {
		const token = randomToken();
		await prisma.emailToken.create({
			data: {
				userId,
				kind: 'RESET',
				tokenHash: hashToken(token),
				expiresAt: new Date(Date.now() + RESET_TTL_MS),
			},
		});
		return token;
	}

	// Codes are short, so the hash is salted with the account: it only matches there.
	const codeHash = (userId: string, code: string) => hashToken(`${userId}:${code}`);

	// Only the latest code works: a new one replaces the earlier ones.
	async function sendVerifyCode(userId: string, email: string): Promise<void> {
		const code = String(randomInt(10 ** VERIFY_CODE_LENGTH)).padStart(VERIFY_CODE_LENGTH, '0');
		await prisma.$transaction([
			prisma.emailToken.deleteMany({ where: { userId, kind: 'VERIFY' } }),
			prisma.emailToken.create({
				data: {
					userId,
					kind: 'VERIFY',
					tokenHash: codeHash(userId, code),
					expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
				},
			}),
		]);
		send(verifyMail(email, code));
	}

	// Single use: the conditional update makes two concurrent uses impossible.
	async function consumeResetToken(token: string): Promise<string> {
		const row = await prisma.emailToken.findUnique({ where: { tokenHash: hashToken(token) } });
		if (!row || row.kind !== 'RESET' || row.usedAt || row.expiresAt < new Date()) {
			throw invalidToken(400);
		}
		const { count } = await prisma.emailToken.updateMany({
			where: { id: row.id, usedAt: null },
			data: { usedAt: new Date() },
		});
		if (count === 0) throw invalidToken(400);
		return row.userId;
	}

	async function issueSession(
		userId: string,
		deviceId: string | null,
		familyId: string,
		id = randomUUID(),
	) {
		const refreshToken = randomToken();
		await prisma.refreshToken.create({
			data: {
				id,
				userId,
				deviceId,
				familyId,
				tokenHash: hashToken(refreshToken),
				expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
			},
		});
		const tokens = {
			accessToken: signAccess({ sub: userId, deviceId }),
			refreshToken,
			expiresIn: ACCESS_TTL_SEC,
		};
		return { actor: { userId, deviceId }, tokens };
	}

	const revokeFamily = (familyId: string) =>
		prisma.refreshToken.updateMany({
			where: { familyId, revokedAt: null },
			data: { revokedAt: new Date() },
		});

	// Same answer whether the email is new or taken: the owner learns about it by mail.
	async function register({ email, password, displayName }: RegisterBody): Promise<void> {
		const passwordHash = await argon2.hash(password);
		const existing = await prisma.user.findUnique({ where: { email } });
		if (existing) {
			if (existing.emailVerifiedAt) return send(alreadyRegisteredMail(email));
			// Nobody proved this address yet: the latest sign-up replaces the earlier one, so
			// whoever confirms the mail gets the password they chose themselves.
			await prisma.user.update({
				where: { id: existing.id },
				data: { passwordHash, displayName },
			});
			return sendVerifyCode(existing.id, email);
		}
		try {
			const user = await prisma.user.create({ data: { email, passwordHash, displayName } });
			await sendVerifyCode(user.id, email);
		} catch (err) {
			if (!isUniqueViolation(err)) throw err;
		}
	}

	async function resendVerification(email: string): Promise<void> {
		const user = await prisma.user.findUnique({ where: { email } });
		if (!user || user.emailVerifiedAt) return;
		await sendVerifyCode(user.id, email);
	}

	// Unknown address, wrong, spent or expired code: one answer. Both updates are
	// conditional, so parallel guesses cannot pass the attempt limit.
	async function verifyEmail({ email, code }: VerifyBody): Promise<void> {
		const user = await prisma.user.findUnique({ where: { email } });
		if (!user) throw invalidToken(400);
		const live = {
			userId: user.id,
			kind: 'VERIFY' as const,
			usedAt: null,
			expiresAt: { gt: new Date() },
			attempts: { lt: MAX_CODE_ATTEMPTS },
		};
		const { count } = await prisma.emailToken.updateMany({
			where: { ...live, tokenHash: codeHash(user.id, code) },
			data: { usedAt: new Date() },
		});
		if (count === 0) {
			await prisma.emailToken.updateMany({
				where: live,
				data: { attempts: { increment: 1 } },
			});
			throw invalidToken(400);
		}
		await prisma.user.updateMany({
			where: { id: user.id, emailVerifiedAt: null },
			data: { emailVerifiedAt: new Date() },
		});
	}

	// shortcut: per-instance memory, move to Redis when running several API instances.
	const failures = createLru<{ count: number; lockedUntil: number }>(10_000, HOUR_MS);

	// Same behaviour for unknown emails, so a lock says nothing about an account existing.
	function assertNotLocked(email: string): void {
		const waitMs = (failures.get(email)?.lockedUntil ?? 0) - Date.now();
		if (waitMs <= 0) return;
		const seconds = Math.ceil(waitMs / 1000);
		throw httpError(
			429,
			'RATE_LIMITED',
			`Too many failed attempts, retry in ${seconds} seconds`,
			undefined,
			{ 'retry-after': String(seconds) },
		);
	}

	function recordFailure(email: string): void {
		const count = (failures.get(email)?.count ?? 0) + 1;
		const lockMs =
			count < FREE_FAILURES
				? 0
				: Math.min(FIRST_LOCK_MS * 2 ** (count - FREE_FAILURES), MAX_LOCK_MS);
		failures.set(email, { count, lockedUntil: Date.now() + lockMs });
	}

	async function login({ email, password }: LoginBody, client: ClientInfo): Promise<Session> {
		assertNotLocked(email);
		const user = await prisma.user.findUnique({ where: { email } });
		const ok = await argon2.verify(user?.passwordHash ?? DUMMY_HASH, password);
		if (!user?.passwordHash || !ok) {
			recordFailure(email);
			throw invalidCredentials();
		}
		failures.delete(email);
		if (!user.emailVerifiedAt) {
			throw httpError(403, AuthErrorCode.EmailNotVerified, 'Confirm your email first');
		}
		return startSession(user.id, client);
	}

	// New session family on the calling device (registered from the client headers).
	async function startSession(userId: string, client: ClientInfo): Promise<Session> {
		const device = await prisma.device.upsert({
			where: {
				userId_platform_model: { userId, platform: client.platform, model: client.device },
			},
			update: { appVersion: client.appVersion, lastSeenAt: new Date() },
			create: {
				userId,
				platform: client.platform,
				model: client.device,
				appVersion: client.appVersion,
				name: client.device,
			},
		});
		return issueSession(userId, device.id, randomUUID());
	}

	// Rotation with reuse detection: presenting a replaced token revokes the whole family.
	async function refresh(token: string): Promise<Session> {
		const row = await prisma.refreshToken.findUnique({
			where: { tokenHash: hashToken(token) },
		});
		if (!row) throw invalidToken(401);
		if (row.expiresAt < new Date()) throw invalidToken(401);

		const nextId = randomUUID();
		const { count } = await prisma.refreshToken.updateMany({
			where: { id: row.id, revokedAt: null, replacedById: null },
			data: { replacedById: nextId },
		});
		if (count === 0) {
			await revokeFamily(row.familyId);
			throw invalidToken(401);
		}
		return issueSession(row.userId, row.deviceId, row.familyId, nextId);
	}

	async function logout(token: string): Promise<Actor | null> {
		const row = await prisma.refreshToken.findUnique({
			where: { tokenHash: hashToken(token) },
		});
		if (!row) return null;
		await revokeFamily(row.familyId);
		return { userId: row.userId, deviceId: row.deviceId };
	}

	async function forgotPassword(email: string): Promise<void> {
		const user = await prisma.user.findUnique({ where: { email } });
		if (!user) return;
		send(resetMail(email, await issueResetToken(user.id), linkBase));
	}

	// Proves ownership of the email, so it also marks it verified.
	async function resetPassword(token: string, password: string): Promise<void> {
		const passwordHash = await argon2.hash(password);
		const userId = await consumeResetToken(token);
		const now = new Date();
		const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
		await prisma.$transaction([
			prisma.user.update({
				where: { id: userId },
				data: { passwordHash, emailVerifiedAt: user.emailVerifiedAt ?? now },
			}),
			prisma.refreshToken.updateMany({
				where: { userId, revokedAt: null },
				data: { revokedAt: now },
			}),
			// Other reset links still in the mailbox stop working too.
			prisma.emailToken.deleteMany({ where: { userId, kind: 'RESET' } }),
		]);
	}

	// Every other device is logged out; the one making the change keeps its session.
	async function changePassword(
		{ userId, deviceId }: Actor,
		current: string,
		next: string,
	): Promise<void> {
		const user = await prisma.user.findUnique({ where: { id: userId } });
		if (!user?.passwordHash || !(await argon2.verify(user.passwordHash, current))) {
			throw httpError(403, AuthErrorCode.InvalidCredentials, 'Current password is wrong');
		}
		await prisma.$transaction([
			prisma.user.update({
				where: { id: userId },
				data: { passwordHash: await argon2.hash(next) },
			}),
			prisma.refreshToken.updateMany({
				where: { userId, revokedAt: null, NOT: { deviceId } },
				data: { revokedAt: new Date() },
			}),
		]);
	}

	return {
		register,
		resendVerification,
		verifyEmail,
		login,
		startSession,
		refresh,
		logout,
		forgotPassword,
		resetPassword,
		changePassword,
	};
}

export type AuthService = ReturnType<typeof createAuthService>;
