import type { Beacon } from '@music-room/shared';

const APPLE = [0x4c, 0x00];
const IBEACON = [0x02, 0x15];
const LENGTH = 25;

const hex = (bytes: Uint8Array) =>
	Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

// Reads the manufacturer data of an advertisement (base64, as BLE scanners give it):
// Apple company id, iBeacon type and length, 16-byte UUID, major, minor, TX power.
export function parseIBeacon(manufacturerData: string): Beacon | null {
	let bytes: Uint8Array;
	try {
		bytes = Uint8Array.from(atob(manufacturerData), (c) => c.charCodeAt(0));
	} catch {
		return null;
	}
	if (bytes.length < LENGTH) return null;
	if (bytes[0] !== APPLE[0] || bytes[1] !== APPLE[1]) return null;
	if (bytes[2] !== IBEACON[0] || bytes[3] !== IBEACON[1]) return null;
	const u = hex(bytes.slice(4, 20));
	return {
		uuid: `${u.slice(0, 8)}-${u.slice(8, 12)}-${u.slice(12, 16)}-${u.slice(16, 20)}-${u.slice(20)}`,
		major: (bytes[20]! << 8) | bytes[21]!,
		minor: (bytes[22]! << 8) | bytes[23]!,
	};
}

export const beaconKey = (b: Beacon) => `${b.uuid}:${b.major}:${b.minor}`;
