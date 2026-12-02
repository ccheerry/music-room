import type { NearbyEvent } from '@music-room/shared';
import { Platform } from 'react-native';
import { create } from 'zustand';

// iOS hides iBeacon advertisements from Bluetooth scans (they need Core Location region
// monitoring) and browsers cannot scan: scanning runs on Android.
export const beaconScanAvailable = Platform.OS === 'android';

type NearbyState = {
	// Latest event announced by a beacon in range, until dismissed.
	event: NearbyEvent | null;
	dismissed: string[];
	// Why scanning is not running (permission refused, Bluetooth off).
	problem: string | null;
	show: (event: NearbyEvent) => void;
	dismiss: () => void;
};

export const useNearby = create<NearbyState>()((set) => ({
	event: null,
	dismissed: [],
	problem: null,
	show: (event) => set((s) => (s.dismissed.includes(event.id) ? s : { event, problem: null })),
	dismiss: () =>
		set((s) => ({
			event: null,
			dismissed: s.event ? [...s.dismissed, s.event.id] : s.dismissed,
		})),
}));
