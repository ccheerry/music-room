import type { NearbyEvent } from '@music-room/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { parseIBeacon } from '@/features/beacons/ibeacon';
import { useNearby } from '@/features/beacons/nearby';
import { NearbyBanner } from '@/features/beacons/nearby-banner';
import { beaconHandler } from '@/features/beacons/use-beacon-scan';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const UUID = 'f7826da6-4fa2-4e98-8024-bc5b71e0893e';

// Manufacturer data of an iBeacon advertisement, base64 as a BLE scanner reports it.
function advertisement(major: number, minor: number, prefix = [0x4c, 0x00, 0x02, 0x15]) {
	const uuid = UUID.replace(/-/g, '')
		.match(/../g)!
		.map((h) => parseInt(h, 16));
	const bytes = [...prefix, ...uuid, major >> 8, major & 255, minor >> 8, minor & 255, 0xc5];
	return btoa(String.fromCharCode(...bytes));
}

const EVENT: NearbyEvent = {
	id: '7bae8d33-fb98-466a-aa16-476866475b06',
	name: 'Beach party',
	owner: { id: '2f29243a-774a-44f0-bb2b-c653b61e7bf1', displayName: 'Alice' },
	visibility: 'PUBLIC',
	voteLicense: 'EVERYONE',
	isOwner: false,
	invited: false,
	zone: null,
	canVote: true,
	canSkip: false,
	genre: 'Reggae',
	beacon: null,
	nowPlaying: {
		id: 1,
		title: 'Is This Love',
		artist: 'Bob Marley',
		album: 'Kaya',
		coverUrl: null,
		previewUrl: null,
		durationSec: 30,
	},
	queued: 4,
};

beforeEach(() => {
	jest.clearAllMocks();
	useNearby.setState({ event: null, dismissed: [], problem: null });
});

describe('parseIBeacon', () => {
	it('reads uuid, major and minor', () => {
		expect(parseIBeacon(advertisement(1, 42))).toEqual({ uuid: UUID, major: 1, minor: 42 });
		expect(parseIBeacon(advertisement(65535, 256))).toMatchObject({ major: 65535, minor: 256 });
	});

	it('ignores other advertisements and garbage', () => {
		expect(parseIBeacon(advertisement(1, 1, [0x06, 0x00, 0x02, 0x15]))).toBeNull();
		expect(parseIBeacon(advertisement(1, 1, [0x4c, 0x00, 0x10, 0x05]))).toBeNull();
		expect(parseIBeacon(btoa('short'))).toBeNull();
		expect(parseIBeacon('%%%')).toBeNull();
	});
});

describe('beacon lookups', () => {
	it('asks the server once per beacon in a while and shows the event', async () => {
		let now = 0;
		const lookup = jest.fn(async () => EVENT);
		const onAdvertisement = beaconHandler(lookup, () => now);

		onAdvertisement(advertisement(1, 42));
		onAdvertisement(advertisement(1, 42));
		onAdvertisement(null);
		await Promise.resolve();
		expect(lookup).toHaveBeenCalledTimes(1);
		expect(lookup).toHaveBeenCalledWith({ uuid: UUID, major: 1, minor: 42 });
		expect(useNearby.getState().event?.id).toBe(EVENT.id);

		now = 11 * 60 * 1000;
		onAdvertisement(advertisement(1, 42));
		expect(lookup).toHaveBeenCalledTimes(2);
	});

	it('does not show again an event the user hid', () => {
		useNearby.getState().show(EVENT);
		useNearby.getState().dismiss();
		useNearby.getState().show(EVENT);
		expect(useNearby.getState().event).toBeNull();
	});
});

describe('NearbyBanner', () => {
	it('tells what the event is, its music and how to join', async () => {
		useNearby.getState().show(EVENT);
		await render(<NearbyBanner />);
		expect(screen.getByText('Event nearby: Beach party')).toBeOnTheScreen();
		expect(
			screen.getByText(/Reggae · Now playing Is This Love · Bob Marley/),
		).toBeOnTheScreen();
		expect(
			screen.getByText(/4 tracks waiting · Everyone who can see it votes/),
		).toBeOnTheScreen();

		await fireEvent.press(screen.getByText('Join the event'));
		expect(router.push).toHaveBeenCalledWith({
			pathname: '/event/[id]',
			params: { id: EVENT.id },
		});
	});
});
