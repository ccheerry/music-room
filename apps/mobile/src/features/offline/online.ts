import { onlineManager } from '@tanstack/react-query';

import { useSocketStatus } from '@/realtime/socket';
import { useSession } from '@/stores/session';

// Signed in, the server counts as reachable while the realtime connection is up. Signed out
// there is no socket: requests go out and fail on their own.
export const isOnline = () =>
	useSession.getState().status !== 'signedIn' || useSocketStatus.getState().status === 'online';

export function useOnline(): boolean {
	const signedIn = useSession((s) => s.status === 'signedIn');
	const connected = useSocketStatus((s) => s.status === 'online');
	return !signedIn || connected;
}

// Offline, queries pause instead of failing and resume (refetch) on reconnect.
export function trackOnline(): void {
	onlineManager.setEventListener((setOnline) => {
		const update = () => setOnline(isOnline());
		const stopSocket = useSocketStatus.subscribe(update);
		const stopSession = useSession.subscribe(update);
		update();
		return () => {
			stopSocket();
			stopSession();
		};
	});
}
