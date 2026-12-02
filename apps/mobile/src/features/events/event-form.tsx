import {
	Beacon,
	type EventDetail,
	type VoteLicense,
	type Visibility,
	type VoteZone,
} from '@music-room/shared';
import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { Options } from '@/components/options';
import { Input } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { LICENSE_LABELS, VISIBILITY_LABELS } from '@/features/events/labels';
import { currentCoords } from '@/features/events/location';
import { mapAvailable, ZoneMap } from '@/features/events/zone-map';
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
const randomPart = () => Math.floor(Math.random() * 65536);

type EventFormProps = {
	initial?: EventDetail;
	submitLabel: string;
	onSubmit: (values: EventFormValues) => Promise<void>;
};

// Length of the voting window, in hours.
const hoursOf = (zone: VoteZone) =>
	Math.round(((Date.parse(zone.endsAt) - Date.parse(zone.startsAt)) / 3600000) * 100) / 100;

export function EventForm({ initial, submitLabel, onSubmit }: EventFormProps) {
	const [name, setName] = useState(initial?.name ?? '');
	const [visibility, setVisibility] = useState<Visibility>(initial?.visibility ?? 'PUBLIC');
	const [license, setLicense] = useState<VoteLicense>(initial?.voteLicense ?? 'EVERYONE');
	const [place, setPlace] = useState(
		initial?.zone ? { lat: initial.zone.lat, lng: initial.zone.lng } : null,
	);
	const [radius, setRadius] = useState(String(initial?.zone?.radiusM ?? 200));
	const [hours, setHours] = useState(initial?.zone ? String(hoursOf(initial.zone)) : '4');
	const [genre, setGenre] = useState(initial?.genre ?? '');
	const [beaconOn, setBeaconOn] = useState<'ON' | 'OFF'>(initial?.beacon ? 'ON' : 'OFF');
	const [uuid, setUuid] = useState(initial?.beacon?.uuid ?? '');
	const [major, setMajor] = useState(String(initial?.beacon?.major ?? ''));
	const [minor, setMinor] = useState(String(initial?.beacon?.minor ?? ''));
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const newBeacon = () => {
		setUuid(randomUUID());
		setMajor(String(randomPart()));
		setMinor(String(randomPart()));
	};

	const locate = async () => {
		setError(null);
		try {
			setPlace(await currentCoords());
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	const submit = async () => {
		setError(null);
		let zone: VoteZone | null = null;
		if (license === 'LOCATION') {
			const radiusM = Number(radius);
			const duration = Number(hours);
			if (!place) return setError('Set the place first');
			if (!Number.isInteger(radiusM) || radiusM < 10 || radiusM > 50000) {
				return setError('Radius: a whole number of metres between 10 and 50000');
			}
			if (!(duration > 0 && duration <= 72))
				return setError('Duration: between 0 and 72 hours');
			const start = initial?.zone?.startsAt ?? new Date().toISOString();
			const end = new Date(Date.parse(start) + duration * 3600 * 1000).toISOString();
			zone = { ...place, radiusM, startsAt: start, endsAt: end };
		}
		let beacon: Beacon | null = null;
		if (beaconOn === 'ON') {
			const parsed = Beacon.safeParse({
				uuid: uuid.trim().toLowerCase(),
				major: Number(major),
				minor: Number(minor),
			});
			if (!parsed.success || major === '' || minor === '') {
				return setError('Beacon: a UUID, and major and minor between 0 and 65535');
			}
			beacon = parsed.data;
		}
		setBusy(true);
		try {
			await onSubmit({
				name: name.trim(),
				visibility,
				voteLicense: license,
				zone,
				genre: genre.trim(),
				beacon,
			});
		} catch (err) {
			if (!openPaywall(err)) setError(errorMessage(err));
		} finally {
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
					onChangeText={setName}
					autoCapitalize="sentences"
				/>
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
				<View style={styles.group}>
					<ThemedText type="small" themeColor="textSecondary">
						{place
							? `Place: ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`
							: mapAvailable
								? 'Tap the map to place the venue, or use your position.'
								: 'Stand at the venue and set the place from your position.'}
					</ThemedText>
					{mapAvailable && (
						<ZoneMap
							place={place}
							radiusM={Math.max(0, Number(radius) || 0)}
							onChange={setPlace}
						/>
					)}
					<Button label="Use my current position" variant="secondary" onPress={locate} />
					<ThemedText type="smallBold" themeColor="textSecondary">
						Radius (metres)
					</ThemedText>
					<Input
						accessibilityLabel="Radius in metres"
						value={radius}
						onChangeText={setRadius}
						inputMode="numeric"
					/>
					<ThemedText type="smallBold" themeColor="textSecondary">
						Voting open for (hours)
					</ThemedText>
					<Input
						accessibilityLabel="Voting hours"
						value={hours}
						onChangeText={setHours}
						inputMode="decimal"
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
			</View>
			<Options
				label="Beacon"
				value={beaconOn}
				options={BEACON_CHOICES}
				onChange={(value) => {
					setBeaconOn(value);
					if (value === 'ON' && !uuid) newBeacon();
				}}
			/>
			{beaconOn === 'ON' && (
				<View style={styles.group}>
					<ThemedText type="small" themeColor="textSecondary">
						Phones running Music Room near the beacon are told about the event. Set an
						iBeacon, or a beacon app on a spare phone, to these values.
					</ThemedText>
					<ThemedText type="smallBold" themeColor="textSecondary">
						UUID
					</ThemedText>
					<Input
						accessibilityLabel="Beacon UUID"
						value={uuid}
						onChangeText={setUuid}
						autoCapitalize="none"
					/>
					<View style={styles.pair}>
						<View style={styles.flex}>
							<ThemedText type="smallBold" themeColor="textSecondary">
								Major
							</ThemedText>
							<Input
								accessibilityLabel="Beacon major"
								value={major}
								onChangeText={setMajor}
								inputMode="numeric"
							/>
						</View>
						<View style={styles.flex}>
							<ThemedText type="smallBold" themeColor="textSecondary">
								Minor
							</ThemedText>
							<Input
								accessibilityLabel="Beacon minor"
								value={minor}
								onChangeText={setMinor}
								inputMode="numeric"
							/>
						</View>
					</View>
					<Button label="New beacon identity" variant="secondary" onPress={newBeacon} />
				</View>
			)}
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			<Button
				label={submitLabel}
				onPress={submit}
				disabled={busy || name.trim().length === 0}
			/>
		</>
	);
}

const styles = StyleSheet.create({
	group: { gap: Spacing.one },
	pair: { flexDirection: 'row', gap: Spacing.two },
	flex: { flex: 1 },
});
