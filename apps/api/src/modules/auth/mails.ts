import type { Mail } from '../../mail/mailer.js';

// Only fixed text, digits and encoded query values reach the templates: nothing to escape.
const resetLink = (base: string, email: string, code: string) =>
	`${base}reset?email=${encodeURIComponent(email)}&code=${code}`;

const html = (text: string, url?: string) =>
	`<p>${text}</p>${url ? `<p><a href="${url}">${url}</a></p>` : ''}`;

const codeHtml = (code: string) =>
	`<p style="font-size:28px;letter-spacing:6px"><strong>${code}</strong></p>`;

export function verifyMail(to: string, code: string): Mail {
	const text =
		'Enter this code in Music Room to confirm your email. It expires in 1 hour. If you did not create an account, ignore this mail.';
	return {
		to,
		subject: `Your Music Room code: ${code}`,
		text: `${text}\n\n${code}\n`,
		html: `<p>${text}</p>${codeHtml(code)}`,
	};
}

// The code works on any device; the link only opens the app on a phone that has it.
export function resetMail(to: string, code: string, linkBase: string): Mail {
	const url = resetLink(linkBase, to, code);
	const text =
		'Enter this code in Music Room to choose a new password. It expires in 1 hour. If you did not ask for it, ignore this mail.';
	const onPhone = 'On a phone with Music Room installed, you can also open this link:';
	return {
		to,
		subject: 'Reset your Music Room password',
		text: `${text}\n\n${code}\n\n${onPhone}\n${url}\n`,
		html: `<p>${text}</p>${codeHtml(code)}${html(onPhone, url)}`,
	};
}

export function alreadyRegisteredMail(to: string): Mail {
	const text =
		'Someone tried to create a Music Room account with this email, which already has one. If it was you, log in or use "Forgot password". Otherwise, ignore this mail.';
	return { to, subject: 'Your Music Room account', text: `${text}\n`, html: html(text) };
}

export function pendingSignUpMail(to: string): Mail {
	const text =
		'Someone signed up again for Music Room with this email, which is waiting for confirmation. Nothing was changed: the code from the first mail still works with the first password. If you did not choose that password, use "Forgot password" to set your own. Otherwise, ignore this mail.';
	return { to, subject: 'Your Music Room sign-up', text: `${text}\n`, html: html(text) };
}
