import type { EventDetail, EventStateForUser } from '@music-room/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { EventView, idleHint, votingNote } from '../app/event/[id]/index';
import { ApiError } from '@/api/errors';
import { eventKeys, getEvent, getEventState, skipTrack } from '@/api/events';

jest.mock('expo-router', () => ({
	router: { push: jest.fn(), dismissTo: jest.fn() },
	Stack: { Screen: () => null },
	useLocalSearchParams: jest.fn(),
}));
jest.mock('@/realtime/use-room', () => ({ useRoom: jest.fn() }));
jest.mock('@/api/events', () => ({
	...jest.requireActual('@/api/events'),
	getEvent: jest.fn(),
	getEventState: jest.fn(),
	skipTrack: jest.fn(),
}));

const ID = '00000000-0000-4000-8000-0000000000e1';
const owner = { id: '00000000-0000-4000-8000-000000000001', displayName: 'Ana' };
const detail = (patch: Partial<EventDetail> = {}): EventDetail => ({
	id: ID,
	name: 'Party',
	owner,
	visibility: 'PUBLIC',
	voteLicense: 'EVERYONE',
	isOwner: false,
	invited: false,
	zone: null,
	canVote: true,
	canSkip: false,
	genre: null,
	beacon: null,
	...patch,
});
const zone = {
	lat: 48.9,
	lng: 2.3,
	radiusM: 200,
	startsAt: '2026-12-02T20:00:00.000Z',
	endsAt: '2026-12-03T02:00:00.000Z',
};

describe('votingNote', () => {
	it('says nothing when anyone may vote', () => {
		expect(votingNote(detail())).toBeNull();
	});

	it('tells guests of an invite-only event why they cannot vote', () => {
		expect(votingNote(detail({ voteLicense: 'INVITED', canVote: false }))).toBe(
			'Only people the host invited can vote. You can still follow the queue.',
		);
	});

	it('tells when location voting opens and when it ended', () => {
		const event = detail({ voteLicense: 'LOCATION', canVote: false, zone });
		expect(votingNote(event, Date.parse('2026-12-02T18:00:00Z'))).toMatch(
			/^Voting opens .+ for people at the place\.$/,
		);
		expect(votingNote(event, Date.parse('2026-12-03T05:00:00Z'))).toMatch(
			/^Voting ended .+ You can still follow the queue\.$/,
		);
	});

	it('warns voters of a location event that their location is checked', () => {
		const event = detail({ voteLicense: 'LOCATION', zone });
		expect(votingNote(event)).toBe('Your location is checked when you vote.');
		expect(votingNote({ ...event, isOwner: true })).toBeNull();
	});
});

describe('idleHint', () => {
	it('tells the owner their phone starts the first suggestion', () => {
		expect(idleHint(detail({ isOwner: true }))).toMatch(/starts right away on this phone/);
	});

	it("tells guests the music plays on the host's phone", () => {
		expect(idleHint(detail())).toMatch(/starts right away on the host's phone/);
		expect(idleHint(detail({ canVote: false }))).toMatch(/^When someone suggests a track/);
	});
});

// One client for the file; no garbage-collection timer can then keep Jest running.
const queryClient = new QueryClient({
	defaultOptions: { queries: { retry: false, gcTime: Infinity } },
});

describe('EventView', () => {
	const ENTRY = '00000000-0000-4000-8000-0000000000b1';
	const state = (playing: boolean): EventStateForUser => ({
		eventId: ID,
		version: 1,
		current: playing
			? {
					entryId: '00000000-0000-4000-8000-0000000000a1',
					track: {
						id: 1,
						title: 'Now',
						artist: 'Artist',
						album: 'Album',
						coverUrl: null,
						previewUrl: 'https://cdn.test/1.mp3',
						durationSec: 200,
					},
					startedAt: new Date().toISOString(),
				}
			: null,
		queue: [
			{
				id: ENTRY,
				track: {
					id: 2,
					title: 'Next up',
					artist: 'Artist',
					album: 'Album',
					coverUrl: null,
					previewUrl: 'https://cdn.test/2.mp3',
					durationSec: 200,
				},
				votes: 1,
				suggestedBy: owner,
			},
		],
		myVotes: [ENTRY],
	});
	const show = (event: EventDetail, playing = false) => {
		jest.mocked(getEvent).mockResolvedValue(event);
		// As the real call does, my votes go to their own cache entry.
		jest.mocked(getEventState).mockImplementation(async () => {
			const { myVotes, ...shared } = state(playing);
			queryClient.setQueryData(eventKeys.votes(ID), myVotes);
			return shared;
		});
		return render(
			<QueryClientProvider client={queryClient}>
				<EventView id={ID} />
			</QueryClientProvider>,
		);
	};

	afterEach(() => queryClient.clear());

	it('keeps my votes when every event query is refreshed', async () => {
		await show(detail());
		expect(await screen.findByRole('button', { name: 'Voted' })).toBeOnTheScreen();
		await act(() => queryClient.invalidateQueries({ queryKey: eventKeys.all }));
		expect(screen.getByRole('button', { name: 'Voted' })).toBeOnTheScreen();
		expect(getEventState).toHaveBeenCalledTimes(2);
	});

	it('offers to suggest a track from the bottom bar', async () => {
		await show(detail());
		await fireEvent.press(await screen.findByText('Suggest a track'));
		expect(router.push).toHaveBeenCalledWith({
			pathname: '/event/[id]/suggest',
			params: { id: ID },
		});
	});

	it('tells the owner their phone plays the music, on its own line', async () => {
		await show(detail({ isOwner: true, canSkip: true }));
		expect(
			await screen.findByText('This phone plays the music. Keep this event open.'),
		).toBeOnTheScreen();
		expect(screen.getByText(/^Your event · /)).not.toHaveTextContent(/phone/);
	});

	it('explains why a guest cannot vote', async () => {
		await show(detail({ voteLicense: 'INVITED', canVote: false }));
		expect(
			await screen.findByText(
				'Only people the host invited can vote. You can still follow the queue.',
			),
		).toBeOnTheScreen();
		expect(screen.queryByText('Suggest a track')).toBeNull();
	});

	it('shows a skip error next to the skip control', async () => {
		jest.mocked(skipTrack).mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'no'));
		await show(detail({ isOwner: true, canSkip: true }), true);
		await fireEvent.press(await screen.findByLabelText('Skip track'));
		expect(await screen.findByText('You are not allowed to do this')).toBeOnTheScreen();
	});
});
