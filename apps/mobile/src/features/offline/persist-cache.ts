import AsyncStorage from '@react-native-async-storage/async-storage';
import { dehydrate, hydrate, type QueryClient } from '@tanstack/react-query';

const KEY = 'query-cache-v1';
export const CACHE_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const SAVE_DELAY_MS = 1000;
// Events and playlists stay readable offline. The profile (private tier) and searches are
// never written to the device.
const KEPT = new Set(['events', 'playlists']);

// Before the first screen mounts: hydrate never replaces data newer than the stored one.
export async function restoreCache(client: QueryClient): Promise<void> {
	const raw = await AsyncStorage.getItem(KEY).catch(() => null);
	if (!raw) return;
	try {
		const { savedAt, state } = JSON.parse(raw);
		if (Date.now() - savedAt < CACHE_MAX_AGE_MS) hydrate(client, state);
	} catch {
		await forgetCache();
	}
}

// Writes the kept queries a moment after any change, batched.
export function persistCache(client: QueryClient): () => void {
	let timer: ReturnType<typeof setTimeout> | null = null;
	const save = () => {
		timer = null;
		const state = dehydrate(client, {
			shouldDehydrateQuery: (q) =>
				q.state.status === 'success' && KEPT.has(String(q.queryKey[0])),
		});
		void AsyncStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), state })).catch(
			() => undefined,
		);
	};
	const stop = client.getQueryCache().subscribe(() => {
		timer ??= setTimeout(save, SAVE_DELAY_MS);
	});
	return () => {
		stop();
		if (timer) clearTimeout(timer);
	};
}

export const forgetCache = () => AsyncStorage.removeItem(KEY).catch(() => undefined);
