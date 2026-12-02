import { z } from 'zod';
import { DeezerId, Track } from './catalog.js';
import { UserSummary } from './users.js';

export const Visibility = z.enum(['PUBLIC', 'PRIVATE']);
export type Visibility = z.infer<typeof Visibility>;

export const VoteLicense = z.enum(['EVERYONE', 'INVITED', 'LOCATION']);
export type VoteLicense = z.infer<typeof VoteLicense>;

export const Coords = z.strictObject({
	lat: z.number().min(-90).max(90),
	lng: z.number().min(-180).max(180),
});
export type Coords = z.infer<typeof Coords>;

// Where and when a LOCATION event accepts votes.
export const VoteZone = Coords.extend({
	radiusM: z.number().int().min(10).max(50000),
	startsAt: z.iso.datetime(),
	endsAt: z.iso.datetime(),
}).refine((w) => Date.parse(w.startsAt) < Date.parse(w.endsAt), {
	message: 'The end must be after the start',
	path: ['endsAt'],
});
export type VoteZone = z.infer<typeof VoteZone>;

const Name = z.string().trim().min(1, 'Enter a name').max(80, 'At most 80 characters');
// Kind of music, shown to people nearby; empty clears it.
const Genre = z.string().trim().max(40, 'At most 40 characters');

const BeaconPart = z.number().int().min(0).max(65535);
// iBeacon identity announcing the event: phones that see it are told about the event.
export const Beacon = z.strictObject({ uuid: z.uuid(), major: BeaconPart, minor: BeaconPart });
export type Beacon = z.infer<typeof Beacon>;

const zoneRequired = (v: { voteLicense?: VoteLicense; zone?: VoteZone | null }) =>
	v.voteLicense !== 'LOCATION' || !!v.zone;
const zoneMessage = { message: 'A location vote needs a place and a time window', path: ['zone'] };

export const CreateEventBody = z
	.strictObject({
		name: Name,
		visibility: Visibility.default('PUBLIC'),
		voteLicense: VoteLicense.default('EVERYONE'),
		zone: VoteZone.nullable().optional(),
		genre: Genre.nullable().optional(),
		beacon: Beacon.nullable().optional(),
	})
	.refine(zoneRequired, zoneMessage);
export type CreateEventBody = z.input<typeof CreateEventBody>;

// The merged result is checked again by the server (license and zone may change separately).
export const UpdateEventBody = z.strictObject({
	name: Name.optional(),
	visibility: Visibility.optional(),
	voteLicense: VoteLicense.optional(),
	zone: VoteZone.nullable().optional(),
	genre: Genre.nullable().optional(),
	beacon: Beacon.nullable().optional(),
});
export type UpdateEventBody = z.infer<typeof UpdateEventBody>;

export const EventScope = z.enum(['all', 'discover', 'invited', 'mine']);
export type EventScope = z.infer<typeof EventScope>;

export const EventListQuery = z.strictObject({
	scope: EventScope.default('all'),
	q: z.string().trim().max(80).optional(),
	limit: z.coerce.number().int().min(1).max(50).default(20),
	offset: z.coerce.number().int().min(0).default(0),
});
export type EventListQuery = z.infer<typeof EventListQuery>;

export const EventSummary = z.object({
	id: z.uuid(),
	name: z.string(),
	owner: UserSummary,
	visibility: Visibility,
	voteLicense: VoteLicense,
	isOwner: z.boolean(),
	invited: z.boolean(),
});
export type EventSummary = z.infer<typeof EventSummary>;

// Cover of the playing track, else of the top of the queue; null with no tracks.
export const EventListItem = EventSummary.extend({ coverUrl: z.url().nullable() });
export type EventListItem = z.infer<typeof EventListItem>;

export const EventList = z.object({ items: z.array(EventListItem), hasMore: z.boolean() });
export type EventList = z.infer<typeof EventList>;

export const EventDetail = EventSummary.extend({
	zone: VoteZone.nullable(),
	// License check without the location part; LOCATION events still need coordinates.
	canVote: z.boolean(),
	// Owner, or a friend allowed to control one of the owner's devices.
	canSkip: z.boolean(),
	genre: z.string().nullable(),
	// Shown to the owner only.
	beacon: Beacon.nullable(),
});
export type EventDetail = z.infer<typeof EventDetail>;

export const QueueEntry = z.object({
	id: z.uuid(),
	track: Track,
	votes: z.number().int().nonnegative(),
	suggestedBy: UserSummary,
});
export type QueueEntry = z.infer<typeof QueueEntry>;

export const NowPlaying = z.object({
	entryId: z.uuid(),
	track: Track,
	startedAt: z.iso.datetime(),
});
export type NowPlaying = z.infer<typeof NowPlaying>;

// Broadcast to event:<id> after every change. The queue is ranked by the server.
export const EventState = z.object({
	eventId: z.uuid(),
	version: z.number().int(),
	current: NowPlaying.nullable(),
	queue: z.array(QueueEntry),
});
export type EventState = z.infer<typeof EventState>;

// REST answer: the shared state plus the entries the caller voted for.
export const EventStateForUser = EventState.extend({ myVotes: z.array(z.uuid()) });
export type EventStateForUser = z.infer<typeof EventStateForUser>;

export const EventIdParams = z.strictObject({ id: z.uuid() });
export const EntryParams = z.strictObject({ id: z.uuid(), entryId: z.uuid() });
export const InviteeParams = z.strictObject({ id: z.uuid(), userId: z.uuid() });

export const SuggestBody = z.strictObject({ deezerId: DeezerId, coords: Coords.optional() });
export type SuggestBody = z.infer<typeof SuggestBody>;

export const VoteBody = z.strictObject({ coords: Coords.optional() });
export type VoteBody = z.infer<typeof VoteBody>;

export const InviteBody = z.strictObject({ userId: z.uuid() });
export type InviteBody = z.infer<typeof InviteBody>;

export const InviteList = z.array(UserSummary);

// "Next" names the entry the caller saw playing: two simultaneous requests skip one track.
export const NextBody = z.strictObject({ currentEntryId: z.uuid().nullable() });
export type NextBody = z.infer<typeof NextBody>;

// A beacon seen by a phone.
export const BeaconQuery = z.strictObject({
	uuid: z.uuid(),
	major: z.coerce.number().pipe(BeaconPart),
	minor: z.coerce.number().pipe(BeaconPart),
});
export type BeaconQuery = z.infer<typeof BeaconQuery>;

// What a phone near the event is told: the event, what plays, how many tracks wait.
export const NearbyEvent = EventDetail.extend({
	nowPlaying: Track.nullable(),
	queued: z.number().int().nonnegative(),
});
export type NearbyEvent = z.infer<typeof NearbyEvent>;

export const EventErrorCode = {
	CannotVote: 'CANNOT_VOTE',
	OutsideZone: 'OUTSIDE_ZONE',
	OutsideWindow: 'OUTSIDE_WINDOW',
	NeedsLocation: 'LOCATION_REQUIRED',
	NoPreview: 'NO_PREVIEW',
	Stale: 'STALE',
	BeaconTaken: 'BEACON_TAKEN',
} as const;
