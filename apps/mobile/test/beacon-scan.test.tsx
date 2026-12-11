import { act, renderHook } from '@testing-library/react-native';
import { AppState, PermissionsAndroid } from 'react-native';
import { BleManager } from 'react-native-ble-plx';

import { useBeaconScan } from '@/features/beacons/use-beacon-scan';
import { useSettings } from '@/stores/settings';

jest.mock('@/features/beacons/nearby', () => ({
	...jest.requireActual('@/features/beacons/nearby'),
	beaconScanAvailable: true,
}));

const manager = {
	onStateChange: jest.fn((cb: (s: string) => void) => {
		cb('PoweredOn');
		return { remove: jest.fn() };
	}),
	startDeviceScan: jest.fn(async () => undefined),
	stopDeviceScan: jest.fn(async () => undefined),
	destroy: jest.fn(async () => undefined),
};

beforeEach(() => {
	jest.clearAllMocks();
	(BleManager as unknown as jest.Mock).mockImplementation(() => manager);
	jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue(
		new Proxy({}, { get: () => PermissionsAndroid.RESULTS.GRANTED }) as Awaited<
			ReturnType<typeof PermissionsAndroid.requestMultiple>
		>,
	);
	useSettings.setState({ nearbyEvents: true });
	Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
});

describe('useBeaconScan', () => {
	// The library's manager is a singleton: destroying it while a new scan starts kills that scan.
	it('keeps one manager across remounts and only stops the scan', async () => {
		const first = await renderHook(() => useBeaconScan());
		await act(async () => undefined);
		await first.unmount();
		await renderHook(() => useBeaconScan());
		await act(async () => undefined);

		expect(BleManager).toHaveBeenCalledTimes(1);
		expect(manager.destroy).not.toHaveBeenCalled();
		expect(manager.stopDeviceScan).toHaveBeenCalledTimes(1);
		expect(manager.startDeviceScan).toHaveBeenCalledTimes(2);
	});
});
