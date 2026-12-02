import AsyncStorage from '@react-native-async-storage/async-storage';
import {
	dehydrate,
	type DehydratedState,
	hydrate,
	type Query,
	type QueryClient,
} from '@tanstack/react-query';
import { AppState } from 'react-native';

const KEY = 'query-cache-v1';
export const CACHE_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
// A live event changes every second or so: writes are spaced out, and flushed when the app
// leaves the foreground.
export const SAVE_DELAY_MS = 30_000;
// Android refuses an AsyncStorage value past about 2 MB.
export const MAX_BYTES = 1_500_000;
// Events and playlists stay readable offline. The profile (private tier) and searches are
// never written to the device.
const KEPT = new Set(['events', 'playlists']);

// Lists (['playlists', 'list', …]) and details (['playlists', id]) are kept; a live state
// (entries, queue, votes…) only while a screen shows it.
function shouldKeep(q: Query): boolean {
	if (q.state.status !== 'success' || !KEPT.has(String(q.queryKey[0]))) return false;
	if (q.queryKey[1] === 'list' || q.queryKey.length <= 2) return true;
	return q.getObserversCount() > 0;
}

// Most worth keeping first: what is on screen, then the most recently updated.
const byImportance = (a: Query, b: Query) =>
	Number(b.getObserversCount() > 0) - Number(a.getObserversCount() > 0) ||
	b.state.dataUpdatedAt - a.state.dataUpdatedAt;

type Stored = DehydratedState['queries'][number];

// The most important queries whose total size fits the budget.
function within(queries: Stored[], budget: number): { queries: Stored[]; size: number } {
	let size = 0;
	const kept: Stored[] = [];
	for (const q of queries) {
		const bytes = JSON.stringify(q).length;
		if (size + bytes > budget) continue;
		size += bytes;
		kept.push(q);
	}
	return { queries: kept, size };
}

const write = (queries: Stored[]) =>
	AsyncStorage.setItem(
		KEY,
		JSON.stringify({ savedAt: Date.now(), state: { mutations: [], queries } }),
	).then(
		() => true,
		() => false,
	);

// Kept under the size limit, least important first out. Refused by the storage anyway: tried
// once more with half of it; a second failure leaves the previous copy on the device.
export async function saveCache(client: QueryClient): Promise<void> {
	const rank = new Map(
		client
			.getQueryCache()
			.getAll()
			.filter(shouldKeep)
			.sort(byImportance)
			.map((q, i) => [q.queryHash, i]),
	);
	const ranked = [...dehydrate(client, { shouldDehydrateQuery: shouldKeep }).queries].sort(
		(a, b) => rank.get(a.queryHash)! - rank.get(b.queryHash)!,
	);
	const first = within(ranked, MAX_BYTES);
	if (await write(first.queries)) return;
	await write(within(first.queries, first.size / 2).queries);
}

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

// Writes the kept queries some time after a change, batched, and at once in the background.
export function persistCache(client: QueryClient): () => void {
	let timer: ReturnType<typeof setTimeout> | null = null;
	const flush = () => {
		if (timer) clearTimeout(timer);
		timer = null;
		void saveCache(client);
	};
	const stopCache = client.getQueryCache().subscribe(() => {
		timer ??= setTimeout(flush, SAVE_DELAY_MS);
	});
	const appState = AppState.addEventListener('change', (next) => {
		if (next !== 'active' && timer) flush();
	});
	return () => {
		stopCache();
		appState.remove();
		if (timer) clearTimeout(timer);
	};
}

export const forgetCache = () => AsyncStorage.removeItem(KEY).catch(() => undefined);
