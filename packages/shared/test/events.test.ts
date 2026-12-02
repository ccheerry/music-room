import { describe, expect, it } from 'vitest';
import { Beacon, BeaconQuery, CreateEventBody, UpdateEventBody } from '../src/index.js';

const zone = {
	lat: 40.4,
	lng: -3.7,
	radiusM: 200,
	startsAt: '2026-11-13T20:00:00.000Z',
	endsAt: '2026-11-14T02:00:00.000Z',
};

describe('event schemas', () => {
	it('defaults to a public event anyone can vote in', () => {
		expect(CreateEventBody.parse({ name: 'Party' })).toEqual({
			name: 'Party',
			visibility: 'PUBLIC',
			voteLicense: 'EVERYONE',
		});
	});

	it('needs a zone for a LOCATION license', () => {
		expect(CreateEventBody.safeParse({ name: 'P', voteLicense: 'LOCATION' }).success).toBe(
			false,
		);
		expect(
			CreateEventBody.safeParse({ name: 'P', voteLicense: 'LOCATION', zone }).success,
		).toBe(true);
	});

	it('rejects a window that ends before it starts', () => {
		const bad = { ...zone, endsAt: zone.startsAt, startsAt: zone.endsAt };
		expect(UpdateEventBody.safeParse({ zone: bad }).success).toBe(false);
	});

	it('compares window bounds as instants, whatever their precision', () => {
		const at = (startsAt: string, endsAt: string) =>
			UpdateEventBody.safeParse({ zone: { ...zone, startsAt, endsAt } }).success;
		expect(at('2026-11-13T20:00:00.500Z', '2026-11-13T20:00:00Z')).toBe(false);
		expect(at('2026-11-13T20:00:00Z', '2026-11-13T20:00:00.500Z')).toBe(true);
		expect(at('2026-11-13T20:00Z', '2026-11-13T20:00:00Z')).toBe(false);
	});
});

describe('beacons', () => {
	const uuid = 'f7826da6-4fa2-4e98-8024-bc5b71e0893e';

	it('accepts an iBeacon identity and refuses out-of-range parts', () => {
		expect(Beacon.safeParse({ uuid, major: 0, minor: 65535 }).success).toBe(true);
		expect(Beacon.safeParse({ uuid, major: 65536, minor: 1 }).success).toBe(false);
		expect(Beacon.safeParse({ uuid: 'nope', major: 1, minor: 1 }).success).toBe(false);
	});

	it('reads a beacon from the query string', () => {
		expect(BeaconQuery.parse({ uuid, major: '1', minor: '42' })).toEqual({
			uuid,
			major: 1,
			minor: 42,
		});
		expect(BeaconQuery.safeParse({ uuid, major: '1.5', minor: '1' }).success).toBe(false);
	});
});
