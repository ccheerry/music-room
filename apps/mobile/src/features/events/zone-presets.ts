import type { VoteZone } from '@music-room/shared';

// Common choices for a location vote; an edited event keeps its own value too.
export const RADIUS_PRESETS: readonly number[] = [50, 100, 200, 500, 1000];
export const HOURS_PRESETS: readonly number[] = [2, 4, 8, 12, 24];
export const DEFAULT_RADIUS = 200;
export const DEFAULT_HOURS = 4;
export const MAX_HOURS = 72;

const HOUR_MS = 3600 * 1000;

export const formatRadius = (metres: number): string =>
	metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;

export const formatHours = (hours: number): string => `${hours} h`;

// Length of the voting window, in hours.
export const hoursOf = (zone: VoteZone): number =>
	Math.round(((Date.parse(zone.endsAt) - Date.parse(zone.startsAt)) / HOUR_MS) * 100) / 100;

export const endOf = (startsAt: string, hours: number): string =>
	new Date(Date.parse(startsAt) + hours * HOUR_MS).toISOString();

// The presets, plus the current value in its sorted place when it is not one of them.
export function withCurrent(presets: readonly number[], current: number): readonly number[] {
	if (presets.includes(current)) return presets;
	return [...presets, current].sort((a, b) => a - b);
}
