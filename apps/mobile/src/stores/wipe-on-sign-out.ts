import { queryClient } from '@/api/query-client';
import { clearDownloads } from '@/features/offline/downloads';
import { useOutbox } from '@/features/offline/outbox';
import { forgetCache } from '@/features/offline/persist-cache';
import { usePlayer } from '@/features/player/player';
import { useSession } from '@/stores/session';

// However the session ends (log out, expired refresh token, password reset), nothing
// of the previous user stays in memory or on the device for the next one.
export function wipeOnSignOut(): () => void {
	return useSession.subscribe((state, previous) => {
		if (previous.status !== 'signedIn' || state.status !== 'signedOut') return;
		queryClient.clear();
		usePlayer.getState().stop();
		useOutbox.getState().clear();
		clearDownloads();
		void forgetCache();
	});
}
