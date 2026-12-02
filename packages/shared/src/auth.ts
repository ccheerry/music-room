import { z } from 'zod';
import { Plan } from './plans.js';
import { Provider } from './social.js';
import { SelfUser } from './users.js';

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;

export const Email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email'));

export const Password = z
	.string()
	.min(PASSWORD_MIN, `At least ${PASSWORD_MIN} characters`)
	.max(PASSWORD_MAX, `At most ${PASSWORD_MAX} characters`)
	.regex(/\p{L}/u, 'At least one letter')
	.regex(/\d/, 'At least one digit');

const Token = z.string().min(1).max(256);

export const RegisterBody = z.strictObject({
	email: Email,
	password: Password,
	displayName: z.string().trim().min(1, 'Enter a name').max(50, 'At most 50 characters'),
});
export type RegisterBody = z.infer<typeof RegisterBody>;

// No policy here: accounts created under an older policy must still log in.
export const LoginBody = z.strictObject({
	email: Email,
	password: z.string().min(1, 'Enter your password').max(PASSWORD_MAX),
});
export type LoginBody = z.infer<typeof LoginBody>;

// Forgot password and resend verification.
export const EmailBody = z.strictObject({ email: Email });
export type EmailBody = z.infer<typeof EmailBody>;

export const VERIFY_CODE_LENGTH = 6;
export const VerifyCode = z
	.string()
	.trim()
	.regex(
		new RegExp(`^\\d{${VERIFY_CODE_LENGTH}}$`),
		`Enter the ${VERIFY_CODE_LENGTH}-digit code`,
	);

// The code from the confirmation mail only counts for the address it was sent to.
export const VerifyBody = z.strictObject({ email: Email, code: VerifyCode });
export type VerifyBody = z.infer<typeof VerifyBody>;

// Reset works like verification: a 6-digit code mailed to the address, typed on any device.
export const ResetBody = z.strictObject({ email: Email, code: VerifyCode, password: Password });
export type ResetBody = z.infer<typeof ResetBody>;

// Refresh and logout.
export const RefreshBody = z.strictObject({ refreshToken: Token });
export type RefreshBody = z.infer<typeof RefreshBody>;

export const ChangePasswordBody = z.strictObject({
	currentPassword: z.string().min(1, 'Enter your current password').max(PASSWORD_MAX),
	newPassword: Password,
});
export type ChangePasswordBody = z.infer<typeof ChangePasswordBody>;

export const TokenPair = z.object({
	accessToken: z.string(),
	refreshToken: z.string(),
	expiresIn: z.number().int().positive(),
});
export type TokenPair = z.infer<typeof TokenPair>;

// The owner's full profile plus how they can log in.
export const MeResponse = SelfUser.extend({
	hasPassword: z.boolean(),
	providers: z.array(Provider),
	plan: Plan,
});
export type MeResponse = z.infer<typeof MeResponse>;

export const AuthErrorCode = {
	InvalidCredentials: 'INVALID_CREDENTIALS',
	EmailNotVerified: 'EMAIL_NOT_VERIFIED',
	InvalidToken: 'INVALID_TOKEN',
	Unauthorized: 'UNAUTHORIZED',
} as const;
