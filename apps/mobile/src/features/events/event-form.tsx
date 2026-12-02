import type { Beacon, EventDetail, VoteLicense, Visibility, VoteZone } from '@music-room/shared';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { Options } from '@/components/options';
import { Input } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { BeaconIdentity, type BeaconText } from '@/features/events/beacon-identity';
import { checkEventForm } from '@/features/events/event-form-checks';
import { LICENSE_LABELS, VISIBILITY_LABELS } from '@/features/events/labels';
import { currentCoords } from '@/features/events/location';
import { PresetRow } from '@/features/events/preset-row';
import { mapAvailable, ZoneMap } from '@/features/events/zone-map';
import {
	DEFAULT_HOURS,
	DEFAULT_RADIUS,
	endOf,
	formatHours,
	formatRadius,
	HOURS_PRESETS,
	hoursOf,
	RADIUS_PRESETS,
	withCurrent,
} from '@/features/events/zone-presets';
import { openPaywall } from '@/features/plans/paywall';

export type EventFormValues = {
	name: string;
	visibility: Visibility;
	voteLicense: VoteLicense;
	zone: VoteZone | null;
	genre: string;
	beacon: Beacon | null;
};

const BEACON_CHOICES = { OFF: 'No beacon', ON: 'Announce it with a beacon nearby' };
const randomPart = () => String(Math.floor(Math.random() * 65536));
const isOver = (zone: VoteZone) => Date.parse(zone.endsAt) <= Date.now();

type EventFormProps = {
	initial?: EventDetail;
	submitLabel: string;
	onSubmit: (values: EventFormValues) => Promise<void>;
};

function FieldError({ message }: { message?: string }) {
	if (!message) return null;
	return (
		<ThemedText type="small" themeColor="danger">
			{message}
		</ThemedText>
	);
}

export function EventForm({ initial, submitLabel, onSubmit }: EventFormProps) {
	const [name, setName] = useState(initial?.name ?? '');
	const [nameTouched, setNameTouched] = useState(false);
	const [visibility, setVisibility] = useState<Visibility>(initial?.visibility ?? 'PUBLIC');
	const [license, setLicense] = useState<VoteLicense>(initial?.voteLicense ?? 'EVERYONE');
	const [place, setPlace] = useState(
		initial?.zone ? { lat: initial.zone.lat, lng: initial.zone.lng } : null,
	);
	const [radiusM, setRadiusM] = useState(initial?.zone?.radiusM ?? DEFAULT_RADIUS);
	const [hours, setHours] = useState(initial?.zone ? hoursOf(initial.zone) : DEFAULT_HOURS);
	const [genre, setGenre] = useState(initial?.genre ?? '');
	const [beaconOn, setBeaconOn] = useState<'ON' | 'OFF'>(initial?.beacon ? 'ON' : 'OFF');
	const [beacon, setBeacon] = useState<BeaconText>({
		uuid: initial?.beacon?.uuid ?? '',
		major: String(initial?.beacon?.major ?? ''),
		minor: String(initial?.beacon?.minor ?? ''),
	});
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	// The state update lands after a second quick tap; the ref does not.
	const inFlight = useRef(false);

	// Choices offered stay those of the loaded event, so picking a preset keeps its own value listed.
	const [radiusChoices] = useState(() => withCurrent(RADIUS_PRESETS, radiusM));
	const [hoursChoices] = useState(() => withCurrent(HOURS_PRESETS, hours));

	// An open or upcoming window whose length is untouched is sent back as it is.
	const keepsWindow = !!initial?.zone && hours === hoursOf(initial.zone) && !isOver(initial.zone);
	const errors = checkEventForm({
		name,
		genre,
		license,
		place,
		radiusM,
		hours,
		keepsWindow,
		beaconOn: beaconOn === 'ON',
		...beacon,
	});
	const valid = Object.keys(errors).length === 0;

	const newBeacon = () =>
		setBeacon({ uuid: randomUUID(), major: randomPart(), minor: randomPart() });

	const locate = async () => {
		setError(null);
		try {
			setPlace(await currentCoords());
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	const zoneOf = (): VoteZone | null => {
		if (license !== 'LOCATION' || !place) return null;
		if (keepsWindow && initial?.zone) {
			const { startsAt, endsAt } = initial.zone;
			return { ...place, radiusM, startsAt, endsAt };
		}
		// A new length, or an ended window opened again: an upcoming start is kept, else now.
		const start = initial?.zone?.startsAt;
		const startsAt = start && Date.parse(start) > Date.now() ? start : new Date().toISOString();
		return { ...place, radiusM, startsAt, endsAt: endOf(startsAt, hours) };
	};

	const submit = async () => {
		if (!valid || inFlight.current) return;
		inFlight.current = true;
		setError(null);
		setBusy(true);
		try {
			await onSubmit({
				name: name.trim(),
				visibility,
				voteLicense: license,
				zone: zoneOf(),
				genre: genre.trim(),
				beacon:
					beaconOn === 'ON'
						? {
								uuid: beacon.uuid.trim().toLowerCase(),
								major: Number(beacon.major),
								minor: Number(beacon.minor),
							}
						: null,
			});
		} catch (err) {
			if (!openPaywall(err)) setError(errorMessage(err));
		} finally {
			inFlight.current = false;
			setBusy(false);
		}
	};

	return (
		<>
			<View style={styles.group}>
				<ThemedText type="smallBold" themeColor="textSecondary">
					Name
				</ThemedText>
				<Input
					accessibilityLabel="Event name"
					value={name}
					onChangeText={(text) => {
						setName(text);
						setNameTouched(true);
					}}
					onBlur={() => setNameTouched(true)}
					autoCapitalize="sentences"
				/>
				<FieldError message={nameTouched ? errors.name : undefined} />
			</View>
			<Options
				label="Who can see it"
				value={visibility}
				options={VISIBILITY_LABELS}
				onChange={setVisibility}
			/>
			<Options
				label="Who can vote"
				value={license}
				options={LICENSE_LABELS}
				onChange={setLicense}
			/>
			{license === 'LOCATION' && (
				<View style={styles.zone}>
					<View style={styles.group}>
						<ThemedText type="small" themeColor="textSecondary">
							{place
								? `Place: ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`
								: mapAvailable
									? 'Tap the map to place the venue, or use your position.'
									: 'Stand at the venue and set the place from your position.'}
						</ThemedText>
						{mapAvailable && (
							<ZoneMap place={place} radiusM={radiusM} onChange={setPlace} />
						)}
						<Button
							label="Use my current position"
							variant="secondary"
							onPress={locate}
						/>
					</View>
					<PresetRow
						label="Vote radius"
						value={radiusM}
						choices={radiusChoices}
						format={formatRadius}
						onChange={setRadiusM}
						error={errors.radius}
					/>
					<PresetRow
						label="Voting open for"
						value={hours}
						choices={hoursChoices}
						format={formatHours}
						onChange={setHours}
						error={errors.hours}
					/>
				</View>
			)}
			<View style={styles.group}>
				<ThemedText type="smallBold" themeColor="textSecondary">
					Kind of music
				</ThemedText>
				<Input
					accessibilityLabel="Kind of music"
					value={genre}
					onChangeText={setGenre}
					placeholder="Electro, jazz, reggae…"
					autoCapitalize="sentences"
				/>
				<FieldError message={errors.genre} />
			</View>
			<Options
				label="Beacon"
				value={beaconOn}
				options={BEACON_CHOICES}
				onChange={(value) => {
					setBeaconOn(value);
					if (value === 'ON' && !beacon.uuid) newBeacon();
				}}
			/>
			{beaconOn === 'ON' && (
				<View style={styles.group}>
					<ThemedText type="small" themeColor="textSecondary">
						Phones running Music Room near the beacon are told about the event. Set an
						iBeacon, or a beacon app on a spare phone, to the identity below.
					</ThemedText>
					<BeaconIdentity
						value={beacon}
						errors={errors}
						onChange={setBeacon}
						onRenew={newBeacon}
					/>
				</View>
			)}
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			<Button label={submitLabel} onPress={() => void submit()} disabled={busy || !valid} />
		</>
	);
}

const styles = StyleSheet.create({
	group: { gap: Spacing.one },
	zone: { gap: Spacing.three },
});
