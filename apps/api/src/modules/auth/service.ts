import { randomInt, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import type { FastifyBaseLogger } from 'fastify';
import {
	AuthErrorCode,
	type LoginBody,
	type RegisterBody,
	type ResetBody,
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
import { alreadyRegisteredMail, pendingSignUpMail, resetMail, verifyMail } from './mails.js';

const HOUR_MS = 60 * 60 * 1000;
const CODE_TTL_MS = HOUR_MS;
// A code has 10^6 values: past this many tries it stops working.
const MAX_CODE_ATTEMPTS = 5;
const REFRESH_TTL_MS = 30 * 24 * HOUR_MS;

// Checked when the email is unknown, so both login paths cost one argon2 run.
const DUMMY_HASH = await argon2.hash(randomToken());

// Login backoff: after this many failures in a row from one address, the email is locked
// for that address, twice longer each time.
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
	// Closes the sockets in a room (but not those also in `except`).
	endSockets?: (room: string, except?: string) => void;
};

// The session making the request; sid is missing from tokens issued before it existed.
export type SessionActor = Actor & { sid?: string | null };

type CodeKind = 'VERIFY' | 'RESET';

export function createAuthService({
	prisma,
	mailer,
	log,
	signAccess,
	linkBase,
	endSockets = () => undefined,
}: AuthDeps) {
	// Not awaited: a lost mail can be resent, and the answer must take the same time
	// whether or not the address has an account.
	const send = (mail: Mail): void => {
		mailer.send(mail).catch((err: unknown) => log.error({ err }, 'mail send failed'));
	};

	// Codes are short, so the hash is salted with the account: it only matches there.
	const codeHash = (userId: string, code: string) => hashToken(`${userId}:${code}`);

	// Only the latest code of a kind works: a new one replaces the earlier ones.
	async function issueCode(kind: CodeKind, userId: string): Promise<string> {
		const code = String(randomInt(10 ** VERIFY_CODE_LENGTH)).padStart(VERIFY_CODE_LENGTH, '0');
		await prisma.$transaction([
			prisma.emailToken.deleteMany({ where: { userId, kind } }),
			prisma.emailToken.create({
				data: {
					userId,
					kind,
					tokenHash: codeHash(userId, code),
					expiresAt: new Date(Date.now() + CODE_TTL_MS),
				},
			}),
		]);
		return code;
	}

	async function sendVerifyCode(userId: string, email: string): Promise<void> {
		send(verifyMail(email, await issueCode('VERIFY', userId)));
	}

	// Unknown address, wrong, spent or expired code: one answer. Every try first spends an
	// attempt in one conditional update, so parallel guesses cannot pass the limit; only
	// then is the code compared, and the second update makes it single use.
	async function consumeCode(kind: CodeKind, email: string, code: string): Promise<string> {
		const user = await prisma.user.findUnique({ where: { email } });
		if (!user) throw invalidToken(400);
		const now = new Date();
		const live = { userId: user.id, kind, usedAt: null };
		const tried = await prisma.emailToken.updateMany({
			where: { ...live, expiresAt: { gt: now }, attempts: { lt: MAX_CODE_ATTEMPTS } },
			data: { attempts: { increment: 1 } },
		});
		if (tried.count === 0) throw invalidToken(400);
		const used = await prisma.emailToken.updateMany({
			where: { ...live, expiresAt: { gt: now }, tokenHash: codeHash(user.id, code) },
			data: { usedAt: now },
		});
		if (used.count === 0) throw invalidToken(400);
		return user.id;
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
			accessToken: signAccess({ sub: userId, deviceId, sid: familyId }),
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
			// Never overwritten before the address is proved: the first sign-up keeps its
			// password and code; a mailbox owner who did not choose it uses "Forgot password".
			return send(
				existing.emailVerifiedAt ? alreadyRegisteredMail(email) : pendingSignUpMail(email),
			);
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

	async function verifyEmail({ email, code }: VerifyBody): Promise<void> {
		const userId = await consumeCode('VERIFY', email, code);
		await prisma.user.updateMany({
			where: { id: userId, emailVerifiedAt: null },
			data: { emailVerifiedAt: new Date() },
		});
	}

	// shortcut: per-instance memory, move to Redis when running several API instances.
	type Failures = { count: number; lockedUntil: number; since: number };
	const failures = createLru<Failures>(10_000, HOUR_MS);
	// Email -> time of its last password reset: older failures no longer count.
	const cleared = createLru<number>(10_000, HOUR_MS);
	// Keyed by address too: failures from elsewhere cannot lock the owner out.
	const failureKey = (email: string, ip: string) => `${email} ${ip}`;

	function failuresOf(email: string, ip: string): Failures | undefined {
		const entry = failures.get(failureKey(email, ip));
		return entry && entry.since > (cleared.get(email) ?? 0) ? entry : undefined;
	}

	// Same behaviour for unknown emails, so a lock says nothing about an account existing.
	function assertNotLocked(email: string, ip: string): void {
		const waitMs = (failuresOf(email, ip)?.lockedUntil ?? 0) - Date.now();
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

	function recordFailure(email: string, ip: string): void {
		const previous = failuresOf(email, ip);
		const count = (previous?.count ?? 0) + 1;
		const lockMs =
			count < FREE_FAILURES
				? 0
				: Math.min(FIRST_LOCK_MS * 2 ** (count - FREE_FAILURES), MAX_LOCK_MS);
		failures.set(failureKey(email, ip), {
			count,
			lockedUntil: Date.now() + lockMs,
			since: previous?.since ?? Date.now(),
		});
	}

	async function login(
		{ email, password }: LoginBody,
		client: ClientInfo,
		ip: string,
	): Promise<Session> {
		assertNotLocked(email, ip);
		const user = await prisma.user.findUnique({ where: { email } });
		const ok = await argon2.verify(user?.passwordHash ?? DUMMY_HASH, password);
		if (!user?.passwordHash || !ok) {
			recordFailure(email, ip);
			throw invalidCredentials();
		}
		failures.delete(failureKey(email, ip));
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
		if (row.deviceId) endSockets(`device:${row.deviceId}`);
		return { userId: row.userId, deviceId: row.deviceId };
	}

	async function forgotPassword(email: string): Promise<void> {
		const user = await prisma.user.findUnique({ where: { email } });
		if (!user) return;
		send(resetMail(email, await issueCode('RESET', user.id), linkBase));
	}

	// Proves ownership of the email, so it also marks it verified. The code is checked
	// before the password is hashed: a wrong guess costs no argon2 run.
	async function resetPassword({ email, code, password }: ResetBody): Promise<void> {
		const userId = await consumeCode('RESET', email, code);
		const passwordHash = await argon2.hash(password);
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
			prisma.emailToken.deleteMany({ where: { userId, kind: 'RESET' } }),
		]);
		cleared.set(email, Date.now());
		endSockets(`user:${userId}`);
	}

	// Every other session is logged out; the one making the change keeps going. Without a
	// session id (older token) the sessions of the calling device are kept.
	async function changePassword(
		{ userId, deviceId, sid }: SessionActor,
		current: string,
		next: string,
	): Promise<void> {
		const user = await prisma.user.findUnique({ where: { id: userId } });
		if (!user?.passwordHash || !(await argon2.verify(user.passwordHash, current))) {
			throw httpError(403, AuthErrorCode.InvalidCredentials, 'Current password is wrong');
		}
		const others = sid ? { NOT: { familyId: sid } } : { NOT: { deviceId } };
		await prisma.$transaction([
			prisma.user.update({
				where: { id: userId },
				data: { passwordHash: await argon2.hash(next) },
			}),
			prisma.refreshToken.updateMany({
				where: { userId, revokedAt: null, ...others },
				data: { revokedAt: new Date() },
			}),
		]);
		endSockets(`user:${userId}`, deviceId ? `device:${deviceId}` : undefined);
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
