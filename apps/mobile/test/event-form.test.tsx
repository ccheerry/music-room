import type { EventDetail } from '@music-room/shared';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { checkEventForm, type EventDraft } from '@/features/events/event-form-checks';
import { EventForm } from '@/features/events/event-form';
import {
	formatHours,
	formatRadius,
	HOURS_PRESETS,
	RADIUS_PRESETS,
	withCurrent,
} from '@/features/events/zone-presets';

const PLACE = { latitude: 48.8966, longitude: 2.3185 };
const HOUR = 3600 * 1000;

const draft = (over: Partial<EventDraft> = {}): EventDraft => ({
	name: 'Party',
	genre: '',
	license: 'EVERYONE',
	place: null,
	radiusM: 200,
	hours: 4,
	beaconOn: false,
	uuid: '',
	major: '',
	minor: '',
	...over,
});

// A window relative to now, in hours: [from, to].
const windowOf = (from: number, to: number) => ({
	startsAt: new Date(Date.now() + from * HOUR).toISOString(),
	endsAt: new Date(Date.now() + to * HOUR).toISOString(),
});
const OPEN = windowOf(-1, 2);

const existing = (over: Partial<EventDetail> = {}): EventDetail =>
	({
		id: 'ev',
		name: 'Party',
		visibility: 'PUBLIC',
		voteLicense: 'LOCATION',
		genre: null,
		beacon: null,
		zone: {
			lat: 48.8966,
			lng: 2.3185,
			radiusM: 350,
			...OPEN,
		},
		...over,
	}) as EventDetail;

const selected = (label: string) => screen.getByRole('radio', { name: label });

describe('zone presets', () => {
	it('formats radius and window lengths', () => {
		expect(formatRadius(200)).toBe('200 m');
		expect(formatRadius(1000)).toBe('1 km');
		expect(formatRadius(2500)).toBe('2.5 km');
		expect(formatHours(4)).toBe('4 h');
		expect(formatHours(1.5)).toBe('1.5 h');
	});

	it('keeps a current value that is not a preset, in order', () => {
		expect(withCurrent(RADIUS_PRESETS, 200)).toEqual(RADIUS_PRESETS);
		expect(withCurrent(RADIUS_PRESETS, 350)).toEqual([50, 100, 200, 350, 500, 1000]);
		expect(withCurrent(HOURS_PRESETS, 3)).toEqual([2, 3, 4, 8, 12, 24]);
	});
});

describe('checkEventForm', () => {
	it('accepts a complete draft', () => {
		expect(checkEventForm(draft())).toEqual({});
	});

	it('uses the shared limits for name and kind of music', () => {
		expect(checkEventForm(draft({ name: '  ' })).name).toBe('Enter a name');
		expect(checkEventForm(draft({ genre: 'x'.repeat(41) })).genre).toBe(
			'At most 40 characters',
		);
	});

	it('needs a place, a radius and a window for a location vote', () => {
		const errors = checkEventForm(draft({ license: 'LOCATION', radiusM: 5, hours: 100 }));
		expect(errors.place).toBeDefined();
		expect(errors.radius).toBeDefined();
		expect(errors.hours).toBeDefined();
		expect(checkEventForm(draft({ license: 'LOCATION', place: { lat: 1, lng: 2 } }))).toEqual(
			{},
		);
	});

	it('ignores the zone when the vote is not by location', () => {
		expect(checkEventForm(draft({ radiusM: 5, hours: 100 }))).toEqual({});
	});

	it('checks each part of the beacon identity', () => {
		const errors = checkEventForm(
			draft({ beaconOn: true, uuid: 'nope', major: '70000', minor: '' }),
		);
		expect(Object.keys(errors).sort()).toEqual(['major', 'minor', 'uuid']);
		expect(
			checkEventForm(
				draft({
					beaconOn: true,
					uuid: '2F234454-CF6D-4A0F-ADF2-F4911BA9FFA6',
					major: '1',
					minor: '42',
				}),
			),
		).toEqual({});
	});
});

describe('EventForm', () => {
	it('places the voting zone where the map is tapped and sends the chosen presets', async () => {
		const onSubmit = jest.fn(async () => undefined);
		await render(<EventForm submitLabel="Create" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Party');
		await fireEvent.press(screen.getByText('People at the place, during a time window'));
		await fireEvent(screen.getByTestId('zone-map'), 'press', {
			nativeEvent: { coordinate: PLACE },
		});
		expect(screen.getByText('Place: 48.89660, 2.31850')).toBeOnTheScreen();
		expect(selected('200 m')).toBeSelected();
		await fireEvent.press(selected('500 m'));
		await fireEvent.press(selected('8 h'));
		await fireEvent.press(screen.getByText('Create'));
		const { zone } = (onSubmit.mock.calls[0] as unknown as [{ zone: EventDetail['zone'] }])[0];
		expect(zone).toMatchObject({ lat: 48.8966, lng: 2.3185, radiusM: 500 });
		expect(Date.parse(zone!.endsAt) - Date.parse(zone!.startsAt)).toBe(8 * HOUR);
	});

	it('keeps an existing radius and window that are not presets', async () => {
		const onSubmit = jest.fn(async () => undefined);
		await render(<EventForm initial={existing()} submitLabel="Save" onSubmit={onSubmit} />);
		expect(selected('350 m')).toBeSelected();
		expect(selected('3 h')).toBeSelected();
		await fireEvent.press(screen.getByText('Save'));
		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				zone: { lat: 48.8966, lng: 2.3185, radiusM: 350, ...OPEN },
			}),
		);
	});

	const sentZone = (onSubmit: jest.Mock) =>
		(onSubmit.mock.calls[0] as [{ zone: NonNullable<EventDetail['zone']> }])[0].zone;

	it('saves an open window longer than the presets allow when it is left as it is', async () => {
		const onSubmit = jest.fn(async () => undefined);
		const zone = { ...existing().zone!, ...windowOf(-1, 99) };
		await render(
			<EventForm initial={existing({ zone })} submitLabel="Save" onSubmit={onSubmit} />,
		);
		expect(screen.queryByText('Between 0 and 72 hours')).toBeNull();
		await fireEvent.press(screen.getByText('Save'));
		expect(sentZone(onSubmit)).toEqual(zone);
	});

	it('opens an ended window again from now, for the same length', async () => {
		const onSubmit = jest.fn(async () => undefined);
		const zone = { ...existing().zone!, ...windowOf(-30, -27) };
		await render(
			<EventForm initial={existing({ zone })} submitLabel="Save" onSubmit={onSubmit} />,
		);
		const before = Date.now();
		await fireEvent.press(screen.getByText('Save'));
		const sent = sentZone(onSubmit);
		expect(Date.parse(sent.startsAt)).toBeGreaterThanOrEqual(before);
		expect(Date.parse(sent.endsAt) - Date.parse(sent.startsAt)).toBe(3 * HOUR);
	});

	it('counts a new length from now for a window already open', async () => {
		const onSubmit = jest.fn(async () => undefined);
		await render(<EventForm initial={existing()} submitLabel="Save" onSubmit={onSubmit} />);
		const before = Date.now();
		await fireEvent.press(selected('8 h'));
		await fireEvent.press(screen.getByText('Save'));
		const sent = sentZone(onSubmit);
		expect(Date.parse(sent.startsAt)).toBeGreaterThanOrEqual(before);
		expect(Date.parse(sent.endsAt) - Date.parse(sent.startsAt)).toBe(8 * HOUR);
	});

	it('keeps the start of an upcoming window when its length changes', async () => {
		const onSubmit = jest.fn(async () => undefined);
		const zone = { ...existing().zone!, ...windowOf(5, 8) };
		await render(
			<EventForm initial={existing({ zone })} submitLabel="Save" onSubmit={onSubmit} />,
		);
		await fireEvent.press(selected('8 h'));
		await fireEvent.press(screen.getByText('Save'));
		expect(sentZone(onSubmit).startsAt).toBe(zone.startsAt);
	});

	it('flags an ended window too long to open again and blocks saving', async () => {
		const zone = { ...existing().zone!, ...windowOf(-200, -100) };
		await render(
			<EventForm initial={existing({ zone })} submitLabel="Save" onSubmit={jest.fn()} />,
		);
		expect(screen.getByText('Between 0 and 72 hours')).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
	});

	it('flags the name inline once touched and keeps submit disabled', async () => {
		await render(<EventForm submitLabel="Create" onSubmit={jest.fn()} />);
		expect(screen.queryByText('Enter a name')).toBeNull();
		expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'P');
		await fireEvent.changeText(screen.getByLabelText('Event name'), '');
		expect(screen.getByText('Enter a name')).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
	});

	it('waits for a place before a location event can be created', async () => {
		await render(<EventForm submitLabel="Create" onSubmit={jest.fn()} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Party');
		await fireEvent.press(screen.getByText('People at the place, during a time window'));
		expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
	});

	it('generates the beacon identity and keeps it behind a disclosure', async () => {
		const onSubmit = jest.fn(async () => undefined);
		await render(<EventForm submitLabel="Create" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Beach');
		await fireEvent.press(screen.getByText('Announce it with a beacon nearby'));
		expect(screen.getByText(/Phones running Music Room near the beacon/)).toBeOnTheScreen();
		expect(screen.queryByLabelText('Beacon UUID')).toBeNull();
		await fireEvent.press(screen.getByRole('button', { name: 'Beacon identity (advanced)' }));
		expect(screen.getByLabelText('Beacon UUID').props.value).toMatch(/^[0-9a-f-]{36}$/);
		await fireEvent.changeText(screen.getByLabelText('Beacon major'), '1');
		await fireEvent.changeText(screen.getByLabelText('Beacon minor'), '42');
		await fireEvent.press(screen.getByText('Create'));
		expect(onSubmit).toHaveBeenCalledWith(
			expect.objectContaining({
				beacon: expect.objectContaining({ major: 1, minor: 42 }),
			}),
		);
	});

	it('shows a bad beacon value next to its field', async () => {
		await render(<EventForm submitLabel="Create" onSubmit={jest.fn()} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Beach');
		await fireEvent.press(screen.getByText('Announce it with a beacon nearby'));
		await fireEvent.press(screen.getByRole('button', { name: 'Beacon identity (advanced)' }));
		await fireEvent.changeText(screen.getByLabelText('Beacon major'), '70000');
		expect(screen.getByText('A whole number from 0 to 65535')).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
	});
});

describe('EventForm submit', () => {
	it('sends a single request for a quick double tap', async () => {
		let finish = () => {};
		const onSubmit = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
		await render(<EventForm submitLabel="Create event" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), 'Party');
		const button = screen.getByText('Create event');
		await fireEvent.press(button);
		await fireEvent.press(button);
		expect(onSubmit).toHaveBeenCalledTimes(1);
		await act(async () => finish());
	});

	it('submits the chosen visibility and license', async () => {
		const onSubmit = jest.fn(async () => undefined);
		await render(<EventForm submitLabel="Create event" onSubmit={onSubmit} />);
		await fireEvent.changeText(screen.getByLabelText('Event name'), ' Party ');
		await fireEvent.press(screen.getByText('Private: invited people only'));
		await fireEvent.press(screen.getByText('Only invited people vote'));
		await fireEvent.press(screen.getByText('Create event'));
		expect(onSubmit).toHaveBeenCalledWith({
			name: 'Party',
			visibility: 'PRIVATE',
			voteLicense: 'INVITED',
			zone: null,
			genre: '',
			beacon: null,
		});
	});
});
