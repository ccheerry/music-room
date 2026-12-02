import type { EventState, QueueEntry, Track } from '@music-room/shared';
import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { EventForm } from '@/features/events/event-form';
import { EventQueue } from '@/features/events/event-queue';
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

describe('EventQueue', () => {
	it('renders the server order with ranks and counts', async () => {
		await render(<EventQueue queue={QUEUE} myVotes={[]} canVote onVote={jest.fn()} />);
		const text = (pattern: RegExp) =>
			screen.getAllByText(pattern).map((node) => String(node.props.children));
		expect(text(/^\d$/)).toEqual(['1', '2']);
		expect(text(/^Artist · \d+ votes?$/)).toEqual(['Artist · 3 votes', 'Artist · 1 vote']);
	});

	it('shows which entries I voted and toggles on press', async () => {
		const onVote = jest.fn();
		await render(<EventQueue queue={QUEUE} myVotes={['e2']} canVote onVote={onVote} />);
		await fireEvent.press(screen.getByText('Voted'));
		expect(onVote).toHaveBeenCalledWith(QUEUE[1], true);
		await fireEvent.press(screen.getByText('Vote'));
		expect(onVote).toHaveBeenCalledWith(QUEUE[0], false);
	});

	it('hides vote buttons without the right to vote', async () => {
		await render(<EventQueue queue={QUEUE} myVotes={[]} canVote={false} onVote={jest.fn()} />);
		expect(screen.queryByText('Vote')).toBeNull();
	});

	it('invites to suggest when empty', async () => {
		await render(<EventQueue queue={[]} myVotes={[]} canVote onVote={jest.fn()} />);
		expect(screen.getByText('The queue is empty. Suggest a track!')).toBeOnTheScreen();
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

describe('EventForm', () => {
	it('asks for a place before creating a location event', async () => {
		const onSubmit = jest.fn();
		await render(<EventForm submitLabel="Create event" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Party');
		await fireEvent.press(screen.getByText('People at the place, during a time window'));
		await fireEvent.press(screen.getByText('Create event'));
		expect(screen.getByText('Set the place first')).toBeOnTheScreen();
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it('submits the chosen visibility and license', async () => {
		const onSubmit = jest.fn(async () => undefined);
		await render(<EventForm submitLabel="Create event" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), ' Party ');
		await fireEvent.press(screen.getByText('Private: invited people only'));
		await fireEvent.press(screen.getByText('Only invited people vote'));
		await fireEvent.press(screen.getByText('Create event'));
		expect(onSubmit).toHaveBeenCalledWith({
			name: 'Party',
			visibility: 'PRIVATE',
			voteLicense: 'INVITED',
			zone: null,
			genre: '',
			beacon: null,
		});
	});

	it('sends the kind of music and a generated beacon identity', async () => {
		const onSubmit = jest.fn(async () => undefined);
		await render(<EventForm submitLabel="Create event" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Beach');
		await fireEvent.changeText(screen.getByLabelText('Kind of music'), ' Reggae ');
		await fireEvent.press(screen.getByText('Announce it with a beacon nearby'));
		expect(screen.getByLabelText('Beacon UUID').props.value).toMatch(/^[0-9a-f-]{36}$/);
		await fireEvent.changeText(screen.getByLabelText('Beacon major'), '1');
		await fireEvent.changeText(screen.getByLabelText('Beacon minor'), '42');
		await fireEvent.press(screen.getByText('Create event'));
		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				genre: 'Reggae',
				beacon: expect.objectContaining({ major: 1, minor: 42 }),
			}),
		);
	});

	it('refuses an invalid beacon', async () => {
		const onSubmit = jest.fn();
		await render(<EventForm submitLabel="Create event" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Beach');
		await fireEvent.press(screen.getByText('Announce it with a beacon nearby'));
		await fireEvent.changeText(screen.getByLabelText('Beacon major'), '70000');
		await fireEvent.press(screen.getByText('Create event'));
		expect(
			screen.getByText('Beacon: a UUID, and major and minor between 0 and 65535'),
		).toBeOnTheScreen();
		expect(onSubmit).not.toHaveBeenCalled();
	});
});
