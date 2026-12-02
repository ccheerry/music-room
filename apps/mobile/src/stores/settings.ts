import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

const API_PORT = 3000;

type ApiUrlSources = {
	envUrl: string | undefined;
	// host:port of the dev server that served the bundle (Expo Go, development build).
	hostUri: string | undefined;
	webHost: string | undefined;
};

// The API runs on the machine serving the app, so its address follows that machine's IP.
export function defaultApiUrl({ envUrl, hostUri, webHost }: ApiUrlSources): string {
	if (envUrl) return envUrl;
	const host = webHost || hostUri?.split(':')[0];
	return `http://${host || 'localhost'}:${API_PORT}`;
}

export const DEFAULT_API_URL = defaultApiUrl({
	envUrl: process.env.EXPO_PUBLIC_API_URL,
	hostUri: Constants.expoConfig?.hostUri,
	webHost: Platform.OS === 'web' ? globalThis.location?.hostname : undefined,
});

// Loopback, private ranges (RFC 1918), link-local, the Android emulator's host, .local names.
const PRIVATE_HOST =
	/^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[::1\]|[\w-]+\.local)$/i;

// Plain http to a host outside the local network: passwords and tokens travel readable.
export function isExposedHttp(url: string): boolean {
	const match = /^http:\/\/(\[[^\]]+\]|[^/:?#]+)/i.exec(url.trim());
	return !!match && !PRIVATE_HOST.test(match[1]!);
}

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
		{
			name: 'settings',
			storage: createJSONStorage(() => AsyncStorage),
			// Only a manual override is kept, so the default follows the network.
			partialize: ({ apiUrl, nearbyEvents }) => ({
				nearbyEvents,
				...(apiUrl !== DEFAULT_API_URL && { apiUrl }),
			}),
			version: 1,
			// Version 0 saved the default address too: drop it, it may be a stale IP.
			migrate: (persisted, version) => {
				const { apiUrl, ...rest } = persisted as Partial<SettingsState>;
				return version > 0 ? { ...rest, apiUrl } : rest;
			},
		},
	),
);
