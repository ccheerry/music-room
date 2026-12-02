import type { RoomRef } from '@music-room/shared';

// Only playlist screens show who is there; other rooms get no presence at all.
const PRESENCE_KINDS = new Set<RoomRef['kind']>(['playlist']);
const PRESENCE_INTERVAL_MS = 1000;

// At most one presence message per room and per second: the first goes out at once,
// the ones that follow within the second are merged into a single trailing message.
export function createPresence(send: (ref: RoomRef) => void) {
	const lastSent = new Map<string, number>();
	const pending = new Map<string, NodeJS.Timeout>();

	function flush(key: string, ref: RoomRef): void {
		pending.delete(key);
		lastSent.set(key, Date.now());
		send(ref);
	}

	function notify(ref: RoomRef): void {
		if (!PRESENCE_KINDS.has(ref.kind)) return;
		const key = `${ref.kind}:${ref.id}`;
		if (pending.has(key)) return;
		const wait = (lastSent.get(key) ?? 0) + PRESENCE_INTERVAL_MS - Date.now();
		if (wait <= 0) return flush(key, ref);
		const timer = setTimeout(() => flush(key, ref), wait);
		timer.unref();
		pending.set(key, timer);
	}

	// Forgets rooms quiet for over a second, so the map does not grow forever.
	const sweep = setInterval(() => {
		const old = Date.now() - PRESENCE_INTERVAL_MS;
		for (const [key, at] of lastSent) if (at < old && !pending.has(key)) lastSent.delete(key);
	}, 60_000);
	sweep.unref();

	function stop(): void {
		clearInterval(sweep);
		for (const timer of pending.values()) clearTimeout(timer);
		pending.clear();
	}

	return { notify, stop };
}
