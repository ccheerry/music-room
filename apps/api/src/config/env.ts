import { z } from 'zod';

// The old .env.example value: a copied example must not sign real tokens.
const PLACEHOLDER_SECRETS = new Set(['dev-only-secret-replace-me-with-openssl-rand']);
const SECRET_MIN_LENGTH = 32;
// Rejects repeated or patterned values such as "x" * 32 or "abcabc...".
const SECRET_MIN_DISTINCT_CHARS = 10;

const JwtSecret = z
	.string()
	.min(SECRET_MIN_LENGTH)
	.refine((v) => !PLACEHOLDER_SECRETS.has(v), 'placeholder secret, generate one')
	.refine(
		(v) => new Set(v).size >= SECRET_MIN_DISTINCT_CHARS,
		'weak secret, generate one: openssl rand -base64 48',
	);

const EnvSchema = z.object({
	NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
	HOST: z.string().default('0.0.0.0'),
	PORT: z.coerce.number().int().positive().default(3000),
	LOG_LEVEL: z
		.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
		.default('info'),
	DATABASE_URL: z.url(),
	// Only read by the test runner; defaults to DATABASE_URL's database + "_test".
	TEST_DATABASE_URL: z.url().optional(),
	JWT_SECRET: JwtSecret,
	SMTP_HOST: z.preprocess((v) => v || undefined, z.string().default('localhost')),
	SMTP_PORT: z.coerce.number().int().positive().default(1025),
	// Login for a real SMTP server (Gmail: an app password); empty for Mailpit.
	SMTP_USER: z.preprocess((v) => v || undefined, z.string().optional()),
	SMTP_PASS: z.preprocess((v) => v || undefined, z.string().optional()),
	MAIL_FROM: z.string().default('Music Room <no-reply@musicroom.local>'),
	// Base of the password reset links; Expo Go needs exp://<lan-ip>:<port>/--/ (empty = default)
	APP_LINK_URL: z.preprocess(
		(v) => v || undefined,
		z
			.string()
			.regex(/^[a-z][a-z0-9+.-]*:\/\/(.*\/)?$/i, 'scheme:// URL ending with /')
			.default('musicroom://'),
	),
	// Browser origins allowed to call the API (Expo Web). Native apps send no Origin.
	CORS_ORIGINS: z
		.string()
		.default('http://localhost:8081')
		.transform((v) =>
			v
				.split(',')
				.map((o) => o.trim())
				.filter(Boolean),
		),
	// Set to true behind a reverse proxy, so limits and logs use the real client address.
	TRUST_PROXY: z
		.enum(['true', 'false'])
		.default('false')
		.transform((v) => v === 'true'),
	// Lets GET /health?verbose answer process metrics; only for load tests, they are public.
	HEALTH_VERBOSE: z
		.enum(['true', 'false'])
		.default('false')
		.transform((v) => v === 'true'),
	// Requests per minute for one user (or one address when logged out).
	RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
	// Per address and per route (login, sign-up, resend, forgot password), every 15 minutes.
	AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
	// Social login is off until these are set. Google: every OAuth client id, comma-separated.
	GOOGLE_CLIENT_IDS: z
		.string()
		.optional()
		.transform((v) =>
			v
				? v
						.split(',')
						.map((id) => id.trim())
						.filter(Boolean)
				: [],
		),
	FACEBOOK_APP_ID: z.string().optional(),
	FACEBOOK_APP_SECRET: z.string().optional(),
	// ActionLog rows older than this are deleted by a background job.
	ACTION_LOG_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
});
export type Env = z.infer<typeof EnvSchema>;

// Crashes at startup when a required variable is missing or malformed.
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
	const parsed = EnvSchema.safeParse(source);
	if (!parsed.success) {
		const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
		throw new Error(`Invalid environment: ${fields}`);
	}
	return parsed.data;
}
