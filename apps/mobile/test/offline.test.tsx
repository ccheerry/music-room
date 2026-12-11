import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Track } from '@music-room/shared';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react-native';
import { File } from 'expo-file-system';

import { QueryStatus } from '@/components/query-status';
import {
	clearDownloads,
	downloadTracks,
	isDownloaded,
	localPreview,
	useDownloads,
} from '@/features/offline/downloads';
import { useOutbox } from '@/features/offline/outbox';
import {
	MAX_BYTES,
	persistCache,
	restoreCache,
	SAVE_DELAY_MS,
	saveCache,
} from '@/features/offline/persist-cache';
import { loadFresh, usePlayer } from '@/features/player/player';
import { ago, ConnectionBanner, OFFLINE_GRACE_MS } from '@/realtime/connection-banner';
import { useSocketStatus } from '@/realtime/socket';
import { useSession } from '@/stores/session';
import { wipeOnSignOut } from '@/stores/wipe-on-sign-out';
import { reply } from './fixtures';

const track = (id: number, previewUrl: string | null = `https://cdn/${id}.mp3`): Track => ({
	id,
	title: `T${id}`,
	artist: 'A',
	album: 'B',
	coverUrl: null,
	previewUrl,
	durationSec: 30,
});

beforeEach(async () => {
	await AsyncStorage.clear();
	clearDownloads();
	await useSession.getState().signIn({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 });
});

describe('stored query cache', () => {
	// Garbage-collection timers would hold Jest open, even after a failed test.
	const clients: QueryClient[] = [];
	const client = () => {
		const c = new QueryClient();
		clients.push(c);
		return c;
	};
	afterEach(() => clients.splice(0).forEach((c) => c.clear()));
	const cacheWrites = () =>
		jest
			.mocked(AsyncStorage.setItem)
			.mock.calls.filter(([key]) => key === 'query-cache-v1')
			.map(([, value]) => value);

	it('keeps event and playlist lists and details, never the profile', async () => {
		jest.useFakeTimers();
		const before = client();
		const stop = persistCache(before);
		before.setQueryData(['events', 'list', 'all', ''], { items: [], hasMore: false });
		before.setQueryData(['playlists', 'p1'], { name: 'P' });
		before.setQueryData(['me'], { email: 'a@b.co' });
		jest.advanceTimersByTime(1000);
		expect(await AsyncStorage.getItem('query-cache-v1')).toBeNull();
		jest.advanceTimersByTime(SAVE_DELAY_MS);
		jest.useRealTimers();
		stop();
		await new Promise((r) => setTimeout(r, 0));

		const after = client();
		await restoreCache(after);
		expect(after.getQueryData(['playlists', 'p1'])).toEqual({ name: 'P' });
		expect(after.getQueryData(['events', 'list', 'all', ''])).toBeDefined();
		expect(after.getQueryData(['me'])).toBeUndefined();
	});

	it('stores a live state only while a screen shows it', async () => {
		const before = client();
		before.setQueryData(['playlists', 'p1', 'entries'], { version: 2 });
		before.setQueryData(['events', 'e1', 'state'], { version: 5 });
		const observer = new QueryObserver(before, {
			queryKey: ['events', 'e1', 'state'],
			enabled: false,
		});
		const unsubscribe = observer.subscribe(() => undefined);
		await saveCache(before);
		unsubscribe();

		const after = client();
		await restoreCache(after);
		expect(after.getQueryData(['events', 'e1', 'state'])).toEqual({ version: 5 });
		expect(after.getQueryData(['playlists', 'p1', 'entries'])).toBeUndefined();
	});

	it('drops the least recent half and retries when the storage refuses the write', async () => {
		const before = client();
		for (let i = 0; i < 4; i++) before.setQueryData(['playlists', `p${i}`], { n: i });
		const setItem = jest.mocked(AsyncStorage.setItem);
		setItem.mockClear().mockRejectedValueOnce(new Error('Row too big'));
		await saveCache(before);
		expect(cacheWrites()).toHaveLength(2);

		const after = client();
		await restoreCache(after);
		const kept = [0, 1, 2, 3].filter((i) => after.getQueryData(['playlists', `p${i}`]));
		expect(kept.length).toBeGreaterThan(0);
		expect(kept.length).toBeLessThan(4);
	});

	it('never tries to write a cache past the size limit', async () => {
		const before = client();
		before.setQueryData(['playlists', 'big'], { blob: 'x'.repeat(MAX_BYTES) });
		before.setQueryData(['playlists', 'small'], { n: 1 });
		jest.mocked(AsyncStorage.setItem).mockClear();
		await saveCache(before);
		expect(cacheWrites()).toHaveLength(1);
		expect(cacheWrites()[0]!.length).toBeLessThan(MAX_BYTES);
		const after = client();
		await restoreCache(after);
		expect(after.getQueryData(['playlists', 'small'])).toEqual({ n: 1 });
		expect(after.getQueryData(['playlists', 'big'])).toBeUndefined();
	});

	it('ignores a cache older than a week', async () => {
		const old = client();
		old.setQueryData(['events', 'e1'], { name: 'Old' });
		const { dehydrate } = jest.requireActual('@tanstack/react-query');
		await AsyncStorage.setItem(
			'query-cache-v1',
			JSON.stringify({ savedAt: Date.now() - 8 * 24 * 3600 * 1000, state: dehydrate(old) }),
		);
		const after = client();
		await restoreCache(after);
		expect(after.getQueryData(['events', 'e1'])).toBeUndefined();
	});
});

describe('downloaded previews', () => {
	it('downloads fresh preview links and plays the file without asking the server', async () => {
		const fetchMock = jest.fn(async (url: string) =>
			reply(
				200,
				track(Number(url.split('/').pop()), `https://fresh/${url.split('/').pop()}`),
			),
		);
		globalThis.fetch = fetchMock as never;

		const failed = await downloadTracks([track(1), track(2), track(3, null)]);

		expect(failed).toBe(0);
		expect(File.downloadFileAsync).toHaveBeenCalledWith(
			'https://fresh/1',
			expect.objectContaining({ uri: 'file:///documents/previews/1.mp3' }),
			{ idempotent: true },
		);
		expect(localPreview(1)).toBe('file:///documents/previews/1.mp3');
		expect(
			isDownloaded([track(1), track(2), track(3, null)], useDownloads.getState().files),
		).toBe(true);

		fetchMock.mockClear();
		await loadFresh(track(2));
		expect(fetchMock).not.toHaveBeenCalled();
		expect(usePlayer.getState().track?.previewUrl).toBe('file:///documents/previews/2.mp3');
		usePlayer.getState().stop();
	});

	it('counts the previews it could not download', async () => {
		globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('offline')) as never;
		expect(await downloadTracks([track(5)])).toBe(1);
		expect(localPreview(5)).toBeNull();
	});
});

describe('sign out', () => {
	it('leaves no queued edit and no download for the next user', async () => {
		const stop = wipeOnSignOut();
		useOutbox.getState().enqueue({
			opId: 'k',
			playlistId: 'p',
			op: { kind: 'remove', entryId: 'e' },
		});
		useDownloads.setState({ files: { 1: 'file:///documents/previews/1.mp3' } });
		await useSession.getState().signOut();
		stop();
		expect(useOutbox.getState().ops).toEqual([]);
		expect(useDownloads.getState().files).toEqual({});
	});
});

describe('offline states', () => {
	it('says when a screen was never loaded on this device', async () => {
		await render(
			<QueryStatus
				query={{
					isLoading: false,
					isError: false,
					error: null,
					isPaused: true,
					isPending: true,
				}}
			/>,
		);
		expect(
			screen.getByText(/Offline\. This was not loaded on this device yet/),
		).toBeOnTheScreen();
	});

	it('tells how long ago the data was synced', () => {
		const now = Date.parse('2026-12-01T12:00:00Z');
		expect(ago(now - 20_000, now)).toBe('just now');
		expect(ago(now - 5 * 60_000, now)).toBe('5 min ago');
		expect(ago(now - 3 * 3600_000, now)).toBe('3 h ago');
		expect(ago(now - 2 * 24 * 3600_000, now)).toBe('2 days ago');
	});

	it('waits before saying the connection is down, so the first connect does not flash it', async () => {
		jest.useFakeTimers();
		useSocketStatus.setState({ status: 'connecting' });
		await render(<ConnectionBanner />);
		expect(screen.queryByText(/Reconnecting/)).toBeNull();
		await act(async () => jest.advanceTimersByTime(OFFLINE_GRACE_MS));
		expect(screen.getByText(/Reconnecting/)).toBeOnTheScreen();
		await act(async () => useSocketStatus.setState({ status: 'online' }));
		expect(screen.queryByText(/Reconnecting/)).toBeNull();
		jest.useRealTimers();
	});
});
