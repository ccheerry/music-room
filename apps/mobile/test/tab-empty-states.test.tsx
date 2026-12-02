import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';

import { queryClient } from '@/api/query-client';
import { Colors } from '@/constants/theme';
import { useSession } from '@/stores/session';
import ControlScreen, { untilLabel } from '../app/(tabs)/control';
import EventsScreen from '../app/(tabs)/index';
import PlaylistsScreen from '../app/(tabs)/playlists';
import { reply } from './fixtures';

jest.mock('expo-router', () => {
	const { useEffect } = jest.requireActual('react');
	return {
		router: { push: jest.fn() },
		useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
	};
});

const withQuery = (ui: ReactElement) =>
	render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);

const respond = (body: unknown) => {
	globalThis.fetch = jest.fn(async () => reply(200, body)) as never;
};

beforeEach(async () => {
	queryClient.clear();
	jest.mocked(router.push).mockClear();
	await useSession.getState().signIn({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 });
});

describe('Events tab empty states', () => {
	beforeEach(() => respond({ items: [], hasMore: false }));

	it('offers to create an event when there is none', async () => {
		await withQuery(<EventsScreen />);
		expect(await screen.findByText('No events yet.')).toBeOnTheScreen();
		await fireEvent.press(screen.getByRole('button', { name: 'Create an event' }));
		expect(router.push).toHaveBeenCalledWith('/event/new');
	});

	it('says nobody invited you on the Invited scope, without an action', async () => {
		await withQuery(<EventsScreen />);
		await screen.findByText('No events yet.');
		await fireEvent.press(screen.getByText('Invited'));
		expect(
			await screen.findByText('Nobody has invited you to an event yet.'),
		).toBeOnTheScreen();
		expect(screen.queryByText('Create an event')).toBeNull();
	});

	it('names the search that matched nothing', async () => {
		await withQuery(<EventsScreen />);
		await fireEvent.changeText(screen.getByLabelText('Search events'), ' jazz ');
		expect(await screen.findByText('No events match “jazz”')).toBeOnTheScreen();
	});
});

describe('Playlists tab empty states', () => {
	beforeEach(() => respond({ items: [], hasMore: false }));

	it('offers to create a playlist when there is none', async () => {
		await withQuery(<PlaylistsScreen />);
		expect(await screen.findByText('No playlists yet.')).toBeOnTheScreen();
		await fireEvent.press(screen.getByRole('button', { name: 'Create a playlist' }));
		expect(router.push).toHaveBeenCalledWith('/playlist/new');
	});

	it('says nobody shared one on the Shared scope, without an action', async () => {
		await withQuery(<PlaylistsScreen />);
		await screen.findByText('No playlists yet.');
		await fireEvent.press(screen.getByText('Shared'));
		expect(
			await screen.findByText('Nobody has shared a playlist with you yet.'),
		).toBeOnTheScreen();
		expect(screen.queryByText('Create a playlist')).toBeNull();
	});

	it('names the search that matched nothing', async () => {
		await withQuery(<PlaylistsScreen />);
		await fireEvent.changeText(screen.getByLabelText('Search playlists'), 'road trip');
		expect(await screen.findByText('No playlists match “road trip”')).toBeOnTheScreen();
	});
});

describe('Control tab', () => {
	const owner = { id: '00000000-0000-4000-8000-000000000001', displayName: 'Ana' };
	const device = (id: string, online: boolean) => ({
		id,
		name: `Phone ${id.slice(-1)}`,
		platform: 'android',
		owner,
		online,
		expiresAt: null,
	});

	it('explains where devices come from and links to My devices', async () => {
		respond([]);
		await withQuery(<ControlScreen />);
		expect(
			await screen.findByText(
				'Your devices appear here once you open the app on them; friends can share theirs from My devices.',
			),
		).toBeOnTheScreen();
		await fireEvent.press(screen.getByRole('button', { name: 'My devices' }));
		expect(router.push).toHaveBeenCalledWith('/devices');
	});

	it('shows online and offline as text and as a coloured dot', async () => {
		respond([
			device('00000000-0000-4000-8000-0000000000a1', true),
			device('00000000-0000-4000-8000-0000000000a2', false),
		]);
		await withQuery(<ControlScreen />);
		expect(await screen.findByText('Ana · online')).toBeOnTheScreen();
		expect(screen.getByText('Ana · offline')).toBeOnTheScreen();
		const [on, off] = screen.getAllByTestId('presence-dot', {
			includeHiddenElements: true,
		});
		const palette = [Colors.light, Colors.dark];
		expect(palette.map((c) => c.success)).toContain(on!.props.style.at(-1).backgroundColor);
		expect(palette.map((c) => c.textTertiary)).toContain(
			off!.props.style.at(-1).backgroundColor,
		);
	});
});

describe('untilLabel', () => {
	const now = new Date(2026, 11, 2, 18, 0);

	it('shows only the time when the grant ends today', () => {
		const label = untilLabel(new Date(2026, 11, 2, 23, 45).toISOString(), now);
		expect(label).toMatch(/^until \S+/);
		expect(label).toContain(':45');
		expect(label).not.toContain('2026');
		expect(label).not.toMatch(/Dec/);
	});

	it('adds a short date when the grant ends another day', () => {
		const label = untilLabel(new Date(2026, 11, 5, 9, 30).toISOString(), now);
		expect(label).toMatch(/^until /);
		expect(label).toContain('5');
		expect(label).toContain('30');
		expect(label).not.toContain('2026');
	});
});
