import { describe, expect, it } from 'vitest';
import {
	ChangePasswordBody,
	EmailBody,
	LoginBody,
	MeResponse,
	Password,
	PASSWORD_MAX,
	RefreshBody,
	RegisterBody,
	ResetBody,
	TokenPair,
	VerifyBody,
} from '../src/index.js';

describe('Password policy', () => {
	it.each(['abcdef12', 'Passw0rd!', 'ñandú2026'])('accepts %s', (pw) => {
		expect(Password.safeParse(pw).success).toBe(true);
	});

	it.each([
		['too short', 'abc123'],
		['digits only', '12345678'],
		['no digit', 'abcdefgh'],
		['too long', `a1${'x'.repeat(PASSWORD_MAX)}`],
	])('rejects %s', (_label, pw) => {
		expect(Password.safeParse(pw).success).toBe(false);
	});
});

describe('RegisterBody', () => {
	const valid = { email: 'Ana@Example.COM ', password: 'abcdef12', displayName: ' Ana ' };

	it('normalises email and display name', () => {
		expect(RegisterBody.parse(valid)).toEqual({
			email: 'ana@example.com',
			password: 'abcdef12',
			displayName: 'Ana',
		});
	});

	it('rejects an invalid email', () => {
		expect(RegisterBody.safeParse({ ...valid, email: 'not-an-email' }).success).toBe(false);
	});

	it('rejects a blank display name', () => {
		expect(RegisterBody.safeParse({ ...valid, displayName: '   ' }).success).toBe(false);
	});

	it('rejects a weak password', () => {
		expect(RegisterBody.safeParse({ ...valid, password: '12345678' }).success).toBe(false);
	});

	it('rejects unknown keys', () => {
		expect(RegisterBody.safeParse({ ...valid, admin: true }).success).toBe(false);
	});
});

describe('LoginBody', () => {
	it('does not apply the password policy (old passwords still log in)', () => {
		expect(LoginBody.safeParse({ email: 'a@b.co', password: 'x' }).success).toBe(true);
	});

	it('rejects an empty password', () => {
		expect(LoginBody.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
	});
});

describe('token bodies', () => {
	it('RefreshBody needs a non-empty token', () => {
		expect(RefreshBody.safeParse({ refreshToken: '' }).success).toBe(false);
		expect(RefreshBody.safeParse({ refreshToken: 'abc' }).success).toBe(true);
	});

	it('VerifyBody takes an email and a 6-digit code', () => {
		const email = 'a@b.co';
		expect(VerifyBody.parse({ email, code: ' 012345 ' }).code).toBe('012345');
		for (const code of ['', '12345', '1234567', '12345a', '12 345']) {
			expect(VerifyBody.safeParse({ email, code }).success).toBe(false);
		}
		expect(VerifyBody.safeParse({ code: '123456' }).success).toBe(false);
	});

	it('ResetBody applies the password policy', () => {
		const base = { email: 'a@b.co', code: '123456' };
		expect(ResetBody.safeParse({ ...base, password: '12345678' }).success).toBe(false);
		expect(ResetBody.safeParse({ ...base, password: 'abcdef12' }).success).toBe(true);
	});

	it('ResetBody needs the 6-digit code, not a link token', () => {
		const body = { email: 'a@b.co', password: 'abcdef12' };
		expect(ResetBody.safeParse({ ...body, code: '12345' }).success).toBe(false);
		expect(ResetBody.safeParse({ ...body, token: 't', code: '123456' }).success).toBe(false);
	});

	it('ChangePasswordBody applies the policy to the new password only', () => {
		expect(
			ChangePasswordBody.safeParse({ currentPassword: 'x', newPassword: 'abcdef12' }).success,
		).toBe(true);
		expect(
			ChangePasswordBody.safeParse({ currentPassword: 'x', newPassword: 'short' }).success,
		).toBe(false);
	});

	it('EmailBody normalises the email', () => {
		expect(EmailBody.parse({ email: ' A@B.CO' })).toEqual({ email: 'a@b.co' });
	});
});

describe('responses', () => {
	it('TokenPair', () => {
		expect(
			TokenPair.safeParse({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 }).success,
		).toBe(true);
	});

	it('MeResponse', () => {
		const me = {
			id: '0b7c6f1e-2f4a-4c1a-9d5e-3a1b2c3d4e5f',
			email: 'a@b.co',
			displayName: 'Ana',
			relation: 'self',
			publicInfo: {},
			friendsInfo: {},
			privateInfo: {},
			musicPrefs: [],
			hasPassword: false,
			providers: ['google'],
			plan: 'FREE',
		};
		expect(MeResponse.safeParse(me).success).toBe(true);
		expect(MeResponse.safeParse({ ...me, id: 'nope' }).success).toBe(false);
		expect(MeResponse.safeParse({ ...me, providers: ['twitter'] }).success).toBe(false);
	});
});

describe('messages shown in the app', () => {
	const issues = (r: { error?: { issues: { message: string }[] } }) =>
		r.error?.issues.map((i) => i.message);

	it('explains what is wrong', () => {
		expect(issues(LoginBody.safeParse({ email: 'nope', password: '' }))).toEqual([
			'Enter a valid email',
			'Enter your password',
		]);
		expect(issues(Password.safeParse('12345678'))).toEqual(['At least one letter']);
	});
});
