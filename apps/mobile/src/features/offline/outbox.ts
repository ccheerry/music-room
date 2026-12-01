import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { PlaylistOp } from '@/features/playlists/apply-op';

// A playlist edit made without a connection (or whose answer was lost). opId is sent as the
// idempotency key: the server applies it once however many times it is replayed.
export type QueuedOp = { opId: string; playlistId: string; op: PlaylistOp };

type OutboxState = {
	ops: QueuedOp[];
	// Edits the server refused on replay, until the user dismisses the notice.
	failed: number;
	enqueue: (op: QueuedOp) => void;
	remove: (opId: string) => void;
	reportFailed: (count: number) => void;
	dismiss: () => void;
	clear: () => void;
};

export const newOpId = () => randomUUID();

export const useOutbox = create<OutboxState>()(
	persist(
		(set) => ({
			ops: [],
			failed: 0,
			enqueue: (op) => set((s) => ({ ops: [...s.ops, op] })),
			remove: (opId) => set((s) => ({ ops: s.ops.filter((o) => o.opId !== opId) })),
			reportFailed: (count) => set((s) => ({ failed: s.failed + count })),
			dismiss: () => set({ failed: 0 }),
			clear: () => set({ ops: [], failed: 0 }),
		}),
		{
			name: 'outbox',
			storage: createJSONStorage(() => AsyncStorage),
			partialize: (s) => ({ ops: s.ops }),
		},
	),
);
