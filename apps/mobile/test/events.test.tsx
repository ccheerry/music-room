import { type EventState, PREVIEW_SEC, type QueueEntry, type Track } from '@music-room/shared';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';

import { request } from '@/api/client';
import { ApiError } from '@/api/errors';
import { eventKeys, unvote, vote } from '@/api/events';
import { queryClient } from '@/api/query-client';
import * as trackRow from '@/features/catalog/track-row';
import { EventQueue } from '@/features/events/event-queue';
import { NowPlaying } from '@/features/events/now-playing';
import { useEventPlayback } from '@/features/events/use-event-playback';
import { usePlayer } from '@/features/player/player';

const track = (id: number, title: string): Track => ({
	id,
	title,
	artist: 'Artist',
	album: 'Album',
	coverUrl: null,
	previewUrl: `https://cdn.test/${id}.mp3`,
	durationSec: 200,
});
const user = { id: '00000000-0000-4000-8000-000000000001', displayName: 'Ana' };
const entry = (id: string, title: string, votes: number): QueueEntry => ({
	id,
	track: track(votes + 1, title),
	votes,
	suggestedBy: user,
});
const QUEUE = [entry('e1', 'Top', 3), entry('e2', 'Second', 1)];

jest.mock('@/api/client', () => ({ request: jest.fn() }));

describe('vote replies', () => {
	const ID = 'ev';
	const reply = (version: number, myVotes: string[]) => ({
		eventId: ID,
		version,
		current: null,
		queue: [],
		myVotes,
	});
	const answer = (body: ReturnType<typeof reply>) =>
		jest.mocked(request).mockResolvedValueOnce(body as never);

	afterEach(() => queryClient.clear());

	it('keeps my votes from the newest reply when replies arrive out of order', async () => {
		answer(reply(7, []));
		await unvote(ID, 'e1');
		answer(reply(6, ['e1']));
		await vote(ID, 'e1');
		expect(queryClient.getQueryData(eventKeys.votes(ID))).toEqual([]);
	});

	it('takes my votes from a reply older than a broadcast state', async () => {
		queryClient.setQueryData(eventKeys.state(ID), { ...reply(9, []), myVotes: undefined });
		answer(reply(8, ['e1']));
		await vote(ID, 'e1');
		expect(queryClient.getQueryData(eventKeys.votes(ID))).toEqual(['e1']);
		expect(queryClient.getQueryData(eventKeys.state(ID))).toMatchObject({ version: 9 });
	});
});

describe('EventQueue', () => {
	const resolved = () => jest.fn(async () => undefined);

	it('renders the server order with ranks, artists and a vote column', async () => {
		await render(<EventQueue queue={QUEUE} myVotes={[]} canVote onVote={resolved()} />);
		expect(screen.getByLabelText('Number 1, plays next')).toBeOnTheScreen();
		expect(screen.getByLabelText('Number 2')).toBeOnTheScreen();
		expect(screen.getAllByText('Artist')).toHaveLength(2);
		expect(screen.getByLabelText('3 votes')).toHaveTextContent('3');
		expect(screen.getByLabelText('1 vote')).toHaveTextContent('1');
	});

	it('shows which entries I voted and toggles on press', async () => {
		const onVote = resolved();
		await render(<EventQueue queue={QUEUE} myVotes={['e2']} canVote onVote={onVote} />);
		await fireEvent.press(screen.getByText('Voted'));
		expect(onVote).toHaveBeenCalledWith(QUEUE[1], true);
		await fireEvent.press(screen.getByText('Vote'));
		expect(onVote).toHaveBeenCalledWith(QUEUE[0], false);
	});

	it('disables the row being voted until the server answers', async () => {
		let finish = () => {};
		const onVote = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
		await render(<EventQueue queue={QUEUE} myVotes={[]} canVote onVote={onVote} />);
		const buttons = () => screen.getAllByRole('button', { name: 'Vote' });
		const first = buttons()[0]!;
		await fireEvent.press(first);
		await fireEvent.press(first);
		expect(buttons()[0]).toBeDisabled();
		expect(onVote).toHaveBeenCalledTimes(1);
		expect(buttons()[1]).toBeEnabled();
		await act(async () => finish());
		await waitFor(() => expect(buttons()[0]).toBeEnabled());
	});

	it('shows a vote error under its row and announces it', async () => {
		const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
		const onVote = jest.fn(async () => {
			throw new ApiError(403, 'OUTSIDE_WINDOW', 'closed');
		});
		await render(<EventQueue queue={QUEUE} myVotes={[]} canVote onVote={onVote} />);
		await fireEvent.press(screen.getAllByRole('button', { name: 'Vote' })[1]!);
		const error = await screen.findByText('Voting is closed right now');
		expect(error.props.accessibilityLiveRegion).toBe('polite');
		expect(announce).toHaveBeenCalledWith('Voting is closed right now');
		expect(screen.getAllByText('Voting is closed right now')).toHaveLength(1);
		announce.mockRestore();
	});

	it('hides vote buttons without the right to vote', async () => {
		await render(<EventQueue queue={QUEUE} myVotes={[]} canVote={false} onVote={resolved()} />);
		expect(screen.queryByText('Vote')).toBeNull();
		expect(screen.getByLabelText('3 votes')).toBeOnTheScreen();
	});

	it('re-renders only the rows whose entry changed on a new broadcast', async () => {
		const onVote = resolved();
		const rows = jest.spyOn(trackRow, 'TrackRow');
		const view = await render(
			<EventQueue queue={QUEUE} myVotes={[]} canVote onVote={onVote} />,
		);
		rows.mockClear();
		const next = [entry('e1', 'Top', 4), { ...QUEUE[1]!, track: { ...QUEUE[1]!.track } }];
		await view.rerender(<EventQueue queue={next} myVotes={[]} canVote onVote={onVote} />);
		expect(rows).toHaveBeenCalledTimes(1);
		expect(screen.getByLabelText('4 votes')).toBeOnTheScreen();
		rows.mockRestore();
	});

	it('invites to suggest when empty', async () => {
		await render(<EventQueue queue={[]} myVotes={[]} canVote onVote={resolved()} />);
		expect(screen.getByText('The queue is empty. Suggest a track!')).toBeOnTheScreen();
	});
});

describe('NowPlaying', () => {
	const playing = {
		entryId: '00000000-0000-4000-8000-000000000009',
		track: track(9, 'Now'),
		startedAt: new Date(Date.now() - 10_000).toISOString(),
	};

	it('shows the playing track with its progress and the given control', async () => {
		await render(<NowPlaying current={playing} idleHint="unused" action={<Text>Skip</Text>} />);
		expect(screen.getByText('Now')).toBeOnTheScreen();
		expect(screen.getByRole('progressbar')).toBeOnTheScreen();
		expect(screen.getByText('Skip')).toBeOnTheScreen();
		expect(screen.queryByText('unused')).toBeNull();
	});

	describe('clock', () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => {
			jest.restoreAllMocks();
			jest.useRealTimers();
		});

		// Only the clock uses an interval here.
		const ticking = () => jest.mocked(setInterval).mock.calls.length;

		it('ticks only while the preview runs', async () => {
			jest.spyOn(globalThis, 'setInterval');
			const clear = jest.spyOn(globalThis, 'clearInterval');
			const view = await render(<NowPlaying current={null} idleHint="idle" />);
			expect(ticking()).toBe(0);
			await view.rerender(<NowPlaying current={playing} idleHint="idle" />);
			expect(ticking()).toBe(1);
			await act(async () => jest.advanceTimersByTime(PREVIEW_SEC * 1000));
			expect(clear).toHaveBeenCalled();
			expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ now: PREVIEW_SEC });
		});

		it('does not tick for a preview already over', async () => {
			jest.spyOn(globalThis, 'setInterval');
			const over = { ...playing, startedAt: new Date(Date.now() - 3_600_000).toISOString() };
			await render(<NowPlaying current={over} idleHint="idle" />);
			expect(ticking()).toBe(0);
		});
	});

	it('explains how playback starts when nothing plays', async () => {
		await render(<NowPlaying current={null} idleHint="Suggest a track to start" />);
		expect(screen.getByText('Nothing is playing')).toBeOnTheScreen();
		expect(screen.getByText('Suggest a track to start')).toBeOnTheScreen();
	});
});

describe('useEventPlayback', () => {
	const state = (entryId: string | null): EventState => ({
		eventId: 'ev',
		version: 1,
		current: entryId
			? {
					entryId,
					track: track(9, 'Now'),
					startedAt: new Date(Date.now() - 10_000).toISOString(),
				}
			: null,
		queue: [],
	});

	beforeEach(() => usePlayer.getState().stop());

	it('plays the current track at the server position on the owner phone', async () => {
		const load = jest.spyOn(usePlayer.getState(), 'load');
		await renderHook(() => useEventPlayback('ev', state('x'), true));
		const [loaded, options] = load.mock.calls[0]!;
		expect(loaded.title).toBe('Now');
		expect(options?.startMs).toBeGreaterThanOrEqual(10_000);
		expect(options?.source).toBe('event:ev');
		load.mockRestore();
	});

	it('does nothing on a guest phone', async () => {
		await renderHook(() => useEventPlayback('ev', state('x'), false));
		expect(usePlayer.getState().track).toBeNull();
	});
});
