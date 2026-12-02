import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

type SettingsState = {
	apiUrl: string;
	// Scan for event beacons while the app is open (off until the user turns it on).
	nearbyEvents: boolean;
	setApiUrl: (apiUrl: string) => void;
	resetApiUrl: () => void;
	setNearbyEvents: (on: boolean) => void;
};

export const useSettings = create<SettingsState>()(
	persist(
		(set) => ({
			apiUrl: DEFAULT_API_URL,
			nearbyEvents: false,
			setApiUrl: (apiUrl) => set({ apiUrl }),
			resetApiUrl: () => set({ apiUrl: DEFAULT_API_URL }),
			setNearbyEvents: (nearbyEvents) => set({ nearbyEvents }),
		}),
		{ name: 'settings', storage: createJSONStorage(() => AsyncStorage) },
	),
);
