import type { PlanList } from '@music-room/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';

import PlanScreen from '../app/plan';
import NewPlaylistScreen from '../app/playlist/new';
import { queryClient } from '@/api/query-client';
import { useSession } from '@/stores/session';
import { ME, reply } from './fixtures';

const params: { reason?: string } = {};
jest.mock('expo-router', () => ({
	router: { replace: jest.fn(), push: jest.fn() },
	useLocalSearchParams: () => params,
}));

const PLANS = (current: 'FREE' | 'PREMIUM'): PlanList => ({
	current,
	offers: [
		{ plan: 'FREE', name: 'Free', price: '0 €', features: ['Vote in events'] },
		{ plan: 'PREMIUM', name: 'Premium', price: '4.99 €', features: ['Create playlists'] },
	],
});

const withQuery = (ui: ReactElement) =>
	render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);

beforeEach(async () => {
	jest.clearAllMocks();
	queryClient.clear();
	delete params.reason;
	await useSession.getState().signIn({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 });
});

describe('PlanScreen', () => {
	it('shows the offers from the server and the current one', async () => {
		globalThis.fetch = jest.fn(async () => reply(200, PLANS('FREE'))) as never;
		await withQuery(<PlanScreen />);
		expect(await screen.findByLabelText('Free offer, current')).toBeOnTheScreen();
		expect(screen.getByText('Create playlists')).toBeOnTheScreen();
		expect(screen.getByText('Switch to Premium')).toBeOnTheScreen();
	});

	it('switches plan and updates the profile cache', async () => {
		let current: 'FREE' | 'PREMIUM' = 'FREE';
		const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
			if (init?.method === 'PUT') {
				current = 'PREMIUM';
				return reply(200, { ...ME, plan: 'PREMIUM' });
			}
			return reply(200, PLANS(current));
		});
		globalThis.fetch = fetchMock as never;
		await withQuery(<PlanScreen />);

		await fireEvent.press(await screen.findByText('Switch to Premium'));

		expect(await screen.findByLabelText('Premium offer, current')).toBeOnTheScreen();
		const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
		expect(put?.[0]).toMatch(/\/me\/plan$/);
		expect(JSON.parse(put?.[1]?.body as string)).toEqual({ plan: 'PREMIUM' });
		expect(queryClient.getQueryData(['me'])).toMatchObject({ plan: 'PREMIUM' });
	});

	it('explains why it opened as a paywall', async () => {
		params.reason = 'Creating playlists needs Premium';
		globalThis.fetch = jest.fn(async () => reply(200, PLANS('FREE'))) as never;
		await withQuery(<PlanScreen />);
		expect(await screen.findByText('Creating playlists needs Premium')).toBeOnTheScreen();
	});
});

describe('paywall', () => {
	it('opens the offers when the server asks for Premium', async () => {
		globalThis.fetch = jest.fn(async () =>
			reply(403, {
				error: { code: 'PREMIUM_REQUIRED', message: 'Creating playlists needs Premium' },
			}),
		) as never;
		await withQuery(<NewPlaylistScreen />);

		await fireEvent.changeText(screen.getByLabelText('Playlist name'), 'Mine');
		await fireEvent.press(screen.getByText('Create playlist'));

		await screen.findByText('Create playlist');
		expect(router.push).toHaveBeenCalledWith({
			pathname: '/plan',
			params: { reason: 'Creating playlists needs Premium' },
		});
		expect(screen.queryByText('Creating playlists needs Premium')).toBeNull();
	});
});
