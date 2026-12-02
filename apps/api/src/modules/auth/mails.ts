import type { Mail } from '../../mail/mailer.js';

// Templates only hold fixed text, digits and URL-safe tokens: nothing to escape.
const link = (base: string, path: 'reset', token: string) =>
	`${base}${path}?token=${encodeURIComponent(token)}`;

const html = (text: string, url?: string) =>
	`<p>${text}</p>${url ? `<p><a href="${url}">${url}</a></p>` : ''}`;

export function verifyMail(to: string, code: string): Mail {
	const text =
		'Enter this code in Music Room to confirm your email. It expires in 1 hour. If you did not create an account, ignore this mail.';
	return {
		to,
		subject: `Your Music Room code: ${code}`,
		text: `${text}\n\n${code}\n`,
		html: `<p>${text}</p><p style="font-size:28px;letter-spacing:6px"><strong>${code}</strong></p>`,
	};
}

export function resetMail(to: string, token: string, linkBase: string): Mail {
	const url = link(linkBase, 'reset', token);
	const text =
		'Open this link to choose a new password. It expires in 1 hour. If you did not ask for it, ignore this mail.';
	return {
		to,
		subject: 'Reset your Music Room password',
		text: `${text}\n\n${url}\n`,
		html: html(text, url),
	};
}

export function alreadyRegisteredMail(to: string): Mail {
	const text =
		'Someone tried to create a Music Room account with this email, which already has one. If it was you, log in or use "Forgot password". Otherwise, ignore this mail.';
	return { to, subject: 'Your Music Room account', text: `${text}\n`, html: html(text) };
}
