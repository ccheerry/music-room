import { useEffect, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { BleManager } from 'react-native-ble-plx';

import { getNearbyEvent } from '@/api/events';
import { beaconKey, parseIBeacon } from '@/features/beacons/ibeacon';
import { beaconScanAvailable, useNearby } from '@/features/beacons/nearby';
import { useSettings } from '@/stores/settings';

// The same beacon is looked up again at most this often.
const LOOKUP_EVERY_MS = 10 * 60 * 1000;
const BLUETOOTH_OFF = 'Turn Bluetooth on to find events nearby';

// Looks each beacon up at most once per LOOKUP_EVERY_MS and shows the event it announces.
export function beaconHandler(lookup = getNearbyEvent, now = Date.now) {
	const lookedUp = new Map<string, number>();
	return (manufacturerData: string | null | undefined) => {
		const beacon = manufacturerData ? parseIBeacon(manufacturerData) : null;
		if (!beacon) return;
		const key = beaconKey(beacon);
		if (now() - (lookedUp.get(key) ?? -Infinity) < LOOKUP_EVERY_MS) return;
		lookedUp.set(key, now());
		lookup(beacon)
			.then((event) => useNearby.getState().show(event))
			.catch(() => undefined);
	};
}

// The library keeps one native client: destroying it while a new scan starts kills that
// scan silently, so the app creates it once and only stops scanning.
let shared: BleManager | null = null;
const bleManager = () => (shared ??= new BleManager());

async function askPermissions(): Promise<boolean> {
	const P = PermissionsAndroid.PERMISSIONS;
	// iBeacons reveal a position: Android only reports them with the location permission.
	const wanted =
		Number(Platform.Version) >= 31
			? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT, P.ACCESS_FINE_LOCATION]
			: [P.ACCESS_FINE_LOCATION];
	const result = await PermissionsAndroid.requestMultiple(wanted);
	return wanted.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}

function useAppActive(): boolean {
	const [active, setActive] = useState(AppState.currentState === 'active');
	useEffect(() => {
		const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
		return () => sub.remove();
	}, []);
	return active;
}

// Scans while the app is in the foreground and the setting is on (no background scanning).
export function useBeaconScan(): void {
	const enabled = useSettings((s) => s.nearbyEvents) && beaconScanAvailable;
	const active = useAppActive();

	useEffect(() => {
		if (!enabled || !active) return;
		const manager = bleManager();
		const onAdvertisement = beaconHandler();
		const problem = (text: string | null) => useNearby.setState({ problem: text });
		let stopped = false;
		let stateSub: { remove: () => void } | null = null;

		const scan = () =>
			manager
				.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
					if (error) problem(BLUETOOTH_OFF);
					else onAdvertisement(device?.manufacturerData);
				})
				.catch(() => problem(BLUETOOTH_OFF));

		void askPermissions().then((granted) => {
			if (stopped) return;
			if (!granted) return problem('Bluetooth and location permissions were refused');
			stateSub = manager.onStateChange((state) => {
				if (state === 'PoweredOn') {
					problem(null);
					void scan();
				} else if (state === 'PoweredOff') {
					problem(BLUETOOTH_OFF);
				}
			}, true);
		});

		return () => {
			stopped = true;
			stateSub?.remove();
			void manager.stopDeviceScan();
		};
	}, [enabled, active]);
}
