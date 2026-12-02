import {
	Beacon,
	CreateEventBody,
	type Coords,
	type VoteLicense,
	VoteZone,
} from '@music-room/shared';

import { MAX_HOURS } from '@/features/events/zone-presets';

export type EventDraft = {
	name: string;
	genre: string;
	license: VoteLicense;
	place: Coords | null;
	radiusM: number;
	hours: number;
	// The event's own window, sent back unchanged: its length is not checked again.
	keepsWindow?: boolean;
	beaconOn: boolean;
	uuid: string;
	major: string;
	minor: string;
};

export type EventField =
	'name' | 'genre' | 'place' | 'radius' | 'hours' | 'uuid' | 'major' | 'minor';
export type EventErrors = Partial<Record<EventField, string>>;

const BEACON_PART = 'A whole number from 0 to 65535';

const firstIssue = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
	result.success ? undefined : result.error?.issues[0]?.message;

const beaconPart = (text: string) =>
	text.trim() === '' || !Beacon.shape.major.safeParse(Number(text)).success
		? BEACON_PART
		: undefined;

// Field errors of the draft, from the shared limits; an empty object means it can be sent.
export function checkEventForm(draft: EventDraft): EventErrors {
	const location = draft.license === 'LOCATION';
	const errors: EventErrors = {
		name: firstIssue(CreateEventBody.shape.name.safeParse(draft.name)),
		genre: firstIssue(CreateEventBody.shape.genre.safeParse(draft.genre)),
		place: location && !draft.place ? 'Set the place first' : undefined,
		radius:
			location && !VoteZone.shape.radiusM.safeParse(draft.radiusM).success
				? 'Between 10 m and 50 km'
				: undefined,
		hours:
			location && !draft.keepsWindow && !(draft.hours > 0 && draft.hours <= MAX_HOURS)
				? `Between 0 and ${MAX_HOURS} hours`
				: undefined,
		uuid:
			draft.beaconOn && !Beacon.shape.uuid.safeParse(draft.uuid.trim().toLowerCase()).success
				? 'A UUID such as 2f234454-cf6d-4a0f-adf2-f4911ba9ffa6'
				: undefined,
		major: draft.beaconOn ? beaconPart(draft.major) : undefined,
		minor: draft.beaconOn ? beaconPart(draft.minor) : undefined,
	};
	return Object.fromEntries(
		Object.entries(errors).filter(([, message]) => message !== undefined),
	) as EventErrors;
}
