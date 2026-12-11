import { type Provider, TokenPair } from '@music-room/shared';

import { request } from '@/api/client';
import { queryClient } from '@/api/query-client';
import { useSession } from '@/stores/session';

export async function socialLogIn(provider: Provider, token: string): Promise<void> {
	const tokens = await request(
		`/auth/${provider}`,
		{ method: 'POST', body: { idToken: token } },
		TokenPair,
	);
	await useSession.getState().signIn(tokens);
}

export async function linkProvider(provider: Provider, token: string): Promise<void> {
	await request(`/me/link/${provider}`, {
		method: 'POST',
		body: { idToken: token },
		auth: true,
	});
	await queryClient.invalidateQueries({ queryKey: ['me'] });
}

export async function unlinkProvider(provider: Provider): Promise<void> {
	await request(`/me/link/${provider}`, { method: 'DELETE', auth: true });
	await queryClient.invalidateQueries({ queryKey: ['me'] });
}
