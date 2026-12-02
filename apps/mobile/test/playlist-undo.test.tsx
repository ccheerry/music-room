import type { PlaylistEntry, PlaylistState, Track } from '@music-room/shared';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';

import { ApiError } from '@/api/errors';
import { editPlaylist, playlistKeys, unqueueRemove } from '@/api/playlists';
import { queryClient } from '@/api/query-client';
import { anchorsAbove, restoreAnchor } from '@/features/playlists/apply-op';
import { EditNotice } from '@/features/playlists/edit-notice';
import { usePlaylistEdits } from '@/features/playlists/use-playlist-edits';

jest.mock('@/api/playlists', () => ({
	...jest.requireActual('@/api/playlists'),
	editPlaylist: jest.fn(),
	unqueueRemove: jest.fn(() => false),
}));
jest.mock('@/api/auth', () => ({
	getMe: jest.fn(async () => ({ id: 'me', displayName: 'Ana' })),
}));

const PLAYLIST = '00000000-0000-4000-8000-0000000000aa';
const by = { id: '00000000-0000-4000-8000-000000000001', displayName: 'Ana' };
const track = (n: number): Track => ({
	id: n,
	title: `T${n}`,
	artist: 'A',
	album: 'B',
	coverUrl: null,
	previewUrl: null,
	durationSec: 1,
});
const entry = (id: string, n: number): PlaylistEntry => ({
	id,
	track: track(n),
	position: `a${n}`,
	addedBy: by,
});
const [A, B, C] = [entry('a', 1), entry('b', 2), entry('c', 3)];
const state = (entries: PlaylistEntry[]): PlaylistState => ({
	playlistId: PLAYLIST,
	version: 3,
	entries,
});
const edit = editPlaylist as jest.Mock;
const unqueue = unqueueRemove as jest.Mock;
const key = playlistKeys.entries(PLAYLIST);

beforeEach(() => {
	edit.mockReset();
	unqueue.mockReset().mockReturnValue(false);
	queryClient.clear();
});

describe('undo anchors', () => {
	it('keeps the real entries above, nearest last', () => {
		const pending = entry('pending-1', 9);
		expect(anchorsAbove([A, pending, B, C], 'c')).toEqual(['a', 'b']);
		expect(anchorsAbove([A, B], 'a')).toEqual([]);
	});

	it('restores after the closest neighbour still there, else first', () => {
		expect(restoreAnchor(['a', 'b'], [A, B, C])).toBe('b');
		expect(restoreAnchor(['a', 'b'], [A, C])).toBe('a');
		expect(restoreAnchor(['a', 'b'], [C])).toBeNull();
		expect(restoreAnchor([], [A, B])).toBeNull();
	});
});

describe('usePlaylistEdits', () => {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
	);
	const setup = () => renderHook(() => usePlaylistEdits(PLAYLIST), { wrapper });

	it('removes at once and offers to undo', async () => {
		edit.mockResolvedValue('ok');
		const { result } = await setup();
		await act(async () => result.current.remove(B));
		expect(edit).toHaveBeenCalledWith(PLAYLIST, { kind: 'remove', entryId: 'b' });
		expect(result.current.notice?.text).toBe('Removed “T2”');
		expect(result.current.notice?.undo).toBeDefined();
	});

	it('puts an undone track back after its previous neighbour', async () => {
		edit.mockResolvedValue('ok');
		queryClient.setQueryData(key, state([A, B, C]));
		const { result } = await setup();
		await act(async () => result.current.remove(B));
		queryClient.setQueryData(key, state([A, C]));
		await act(async () => result.current.notice?.undo?.());
		expect(edit).toHaveBeenLastCalledWith(PLAYLIST, {
			kind: 'add',
			track: B.track,
			afterEntryId: 'a',
			by: expect.objectContaining({ displayName: expect.any(String) }),
		});
		expect(result.current.notice).toBeNull();
	});

	it('places it again against the fresh order when the list changed meanwhile', async () => {
		queryClient.setQueryData(key, state([A, B, C]));
		edit.mockResolvedValueOnce('ok')
			.mockImplementationOnce(async () => {
				// The STALE answer brought an order where A is gone.
				queryClient.setQueryData(key, state([C]));
				return 'stale';
			})
			.mockResolvedValue('ok');
		const { result } = await setup();
		await act(async () => result.current.remove(B));
		queryClient.setQueryData(key, state([A, C]));
		await act(async () => result.current.notice?.undo?.());
		expect(edit).toHaveBeenCalledTimes(3);
		expect(edit.mock.calls[1]![1]).toMatchObject({ kind: 'add', afterEntryId: 'a' });
		// No neighbour above is left: first place.
		expect(edit.mock.calls[2]![1]).toMatchObject({ kind: 'add', afterEntryId: null });
		expect(result.current.notice).toBeNull();
	});

	it('falls back to the end when the list keeps changing', async () => {
		queryClient.setQueryData(key, state([A, B, C]));
		edit.mockResolvedValueOnce('ok')
			.mockResolvedValueOnce('stale')
			.mockResolvedValueOnce('stale')
			.mockResolvedValue('ok');
		const { result } = await setup();
		await act(async () => result.current.remove(B));
		await act(async () => result.current.notice?.undo?.());
		expect(edit).toHaveBeenCalledTimes(4);
		expect(edit.mock.calls[3]![1]).toEqual({
			kind: 'add',
			track: B.track,
			by: expect.anything(),
		});
	});

	it('restores only once when Undo is pressed twice quickly', async () => {
		edit.mockResolvedValue('ok');
		queryClient.setQueryData(key, state([A, B, C]));
		const { result } = await setup();
		await act(async () => result.current.remove(B));
		const undo = result.current.notice!.undo!;
		await act(async () => {
			undo();
			undo();
		});
		expect(edit.mock.calls.filter(([, op]) => op.kind === 'add')).toHaveLength(1);
	});

	it('keeps the undo offer when the removal waits offline', async () => {
		edit.mockResolvedValue('queued');
		const { result } = await setup();
		await act(async () => result.current.remove(A));
		expect(result.current.notice?.undo).toBeDefined();
	});

	it('takes back a removal still queued instead of adding the track again', async () => {
		edit.mockResolvedValue('queued');
		unqueue.mockReturnValue(true);
		queryClient.setQueryData(key, state([A, B, C]));
		const { result } = await setup();
		await act(async () => result.current.remove(B));
		queryClient.setQueryData(key, state([A, C]));
		await act(async () => result.current.notice?.undo?.());
		expect(unqueue).toHaveBeenCalledWith(PLAYLIST, B, 'a');
		expect(edit).toHaveBeenCalledTimes(1);
		expect(result.current.notice).toBeNull();
	});

	it('replaces the bar with the error when an edit is refused', async () => {
		edit.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'No'));
		const { result } = await setup();
		await act(async () => result.current.remove(A));
		await waitFor(() => expect(result.current.notice?.error).toBe(true));
		expect(result.current.notice?.undo).toBeUndefined();
	});

	it('tells when the playlist changed under a move', async () => {
		edit.mockResolvedValue('stale');
		const { result } = await setup();
		await act(async () =>
			result.current.edit({ kind: 'move', entryId: 'a', afterEntryId: 'b' }),
		);
		expect(result.current.notice).toEqual({ text: 'Playlist changed, updated' });
	});
});

describe('EditNotice', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('shows the notice with its undo action, then hides it after a few seconds', async () => {
		const undo = jest.fn();
		const onHide = jest.fn();
		await render(<EditNotice notice={{ text: 'Removed “T2”', undo }} onHide={onHide} />);
		expect(screen.getByText('Removed “T2”')).toBeOnTheScreen();
		await fireEvent.press(screen.getByRole('button', { name: 'Undo' }));
		expect(undo).toHaveBeenCalled();
		await act(async () => jest.advanceTimersByTime(5000));
		expect(onHide).toHaveBeenCalled();
	});

	it('can be dismissed and is read out', async () => {
		const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
		const onHide = jest.fn();
		await render(<EditNotice notice={{ text: 'Saved', error: false }} onHide={onHide} />);
		expect(screen.getByTestId('edit-notice')).toHaveProp('accessibilityLiveRegion', 'polite');
		await fireEvent.press(screen.getByRole('button', { name: 'Dismiss' }));
		expect(onHide).toHaveBeenCalled();
		announce.mockRestore();
	});

	it('renders nothing without a notice', async () => {
		await render(<EditNotice notice={null} onHide={jest.fn()} />);
		expect(screen.queryByTestId('edit-notice')).toBeNull();
	});
});
