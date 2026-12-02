import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type SwipeHintState = {
	// The user has removed a track once: the hint has done its job.
	seen: boolean;
	markSeen: () => void;
};

export const useSwipeHint = create<SwipeHintState>()(
	persist(
		(set) => ({
			seen: false,
			markSeen: () => set({ seen: true }),
		}),
		{
			name: 'swipe-hint',
			storage: createJSONStorage(() => AsyncStorage),
			partialize: ({ seen }) => ({ seen }),
		},
	),
);
