import { onlineManager } from '@tanstack/react-query';

import { replayOutbox } from '@/api/playlists';
import { queryClient } from '@/api/query-client';
import { trackOnline } from '@/features/offline/online';
import { persistCache, restoreCache } from '@/features/offline/persist-cache';

// Restores the stored cache (then calls onReady), keeps it saved, and replays queued edits on
// every reconnect.
export function startOffline(onReady: () => void): () => void {
	let stopPersist = () => {};
	let stopped = false;
	trackOnline();
	void restoreCache(queryClient).finally(() => {
		if (stopped) return;
		stopPersist = persistCache(queryClient);
		onReady();
	});
	const stopReplay = onlineManager.subscribe((online) => {
		if (online) void replayOutbox();
	});
	return () => {
		stopped = true;
		stopPersist();
		stopReplay();
	};
}
