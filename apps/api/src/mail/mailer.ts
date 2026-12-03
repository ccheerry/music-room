import nodemailer from 'nodemailer';
import type { Env } from '../config/env.js';

export type Mail = { to: string; subject: string; text: string; html: string };
export type Mailer = { send(mail: Mail): Promise<void> };

export function createSmtpMailer(env: Env): Mailer {
	const transport = nodemailer.createTransport({
		host: env.SMTP_HOST,
		port: env.SMTP_PORT,
		// Port 465 is TLS from the start; others upgrade with STARTTLS when offered.
		secure: env.SMTP_PORT === 465,
		...(env.SMTP_USER && { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }),
	});
	return {
		send: async (mail) => {
			await transport.sendMail({ from: env.MAIL_FROM, ...mail });
		},
	};
}
