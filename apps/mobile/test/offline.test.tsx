import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Track } from '@music-room/shared';
import { QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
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
import { persistCache, restoreCache } from '@/features/offline/persist-cache';
import { loadFresh, usePlayer } from '@/features/player/player';
import { ago } from '@/realtime/connection-banner';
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
	it('keeps events and playlists, never the profile', async () => {
		jest.useFakeTimers();
		const before = new QueryClient();
		const stop = persistCache(before);
		before.setQueryData(['events', 'list', 'all', ''], { items: [], hasMore: false });
		before.setQueryData(['playlists', 'p1', 'entries'], { version: 2 });
		before.setQueryData(['me'], { email: 'a@b.co' });
		jest.advanceTimersByTime(1500);
		jest.useRealTimers();
		stop();
		await new Promise((r) => setTimeout(r, 0));

		const after = new QueryClient();
		await restoreCache(after);
		expect(after.getQueryData(['playlists', 'p1', 'entries'])).toEqual({ version: 2 });
		expect(after.getQueryData(['events', 'list', 'all', ''])).toBeDefined();
		expect(after.getQueryData(['me'])).toBeUndefined();
		// Garbage-collection timers would hold Jest open.
		before.clear();
		after.clear();
	});

	it('ignores a cache older than a week', async () => {
		const old = new QueryClient();
		old.setQueryData(['events', 'e1'], { name: 'Old' });
		const { dehydrate } = jest.requireActual('@tanstack/react-query');
		await AsyncStorage.setItem(
			'query-cache-v1',
			JSON.stringify({ savedAt: Date.now() - 8 * 24 * 3600 * 1000, state: dehydrate(old) }),
		);
		const after = new QueryClient();
		await restoreCache(after);
		expect(after.getQueryData(['events', 'e1'])).toBeUndefined();
		old.clear();
		after.clear();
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
});
