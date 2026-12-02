import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { checkHealth, type HealthStatus, switchServer } from '@/api/client';
import { Button } from '@/components/button';
import { HealthBadge } from '@/components/health-badge';
import { Screen } from '@/components/screen';
import { Input } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { beaconScanAvailable, useNearby } from '@/features/beacons/nearby';
import { useTheme } from '@/hooks/use-theme';
import { useSession } from '@/stores/session';
import { DEFAULT_API_URL, isExposedHttp, useSettings } from '@/stores/settings';

const URL_PATTERN = /^https?:\/\/[^\s/]+(\/\S*)?$/i;

const normalize = (url: string) => url.trim().replace(/\/+$/, '');

export default function SettingsScreen() {
	const { apiUrl, nearbyEvents, setNearbyEvents } = useSettings();
	const signedIn = useSession((s) => s.status === 'signedIn');
	const problem = useNearby((s) => s.problem);
	const theme = useTheme();
	const [draft, setDraft] = useState(apiUrl);
	const [health, setHealth] = useState<HealthStatus | 'checking' | null>(null);
	const [message, setMessage] = useState<string | null>(null);

	const url = normalize(draft);
	const valid = URL_PATTERN.test(url);

	const test = async () => {
		setHealth('checking');
		setHealth(await checkHealth(url));
	};

	// Another server means another session: saving signs out.
	const endsSession = (next: string) => next !== apiUrl && signedIn;
	const signedOutNote = (next: string) => (endsSession(next) ? ', signed out' : '');

	const save = async () => {
		const note = signedOutNote(url);
		await switchServer(url);
		setDraft(url);
		setMessage(`Saved${note}`);
	};

	const reset = async () => {
		const note = signedOutNote(DEFAULT_API_URL);
		await switchServer(DEFAULT_API_URL);
		setDraft(DEFAULT_API_URL);
		setHealth(null);
		setMessage(`Back to the default address${note}`);
	};

	return (
		<Screen>
			<ThemedText type="smallBold" themeColor="textSecondary">
				Backend address
			</ThemedText>
			<Input
				accessibilityLabel="Backend address"
				inputMode="url"
				onChangeText={(text) => {
					setDraft(text);
					setHealth(null);
					setMessage(null);
				}}
				placeholder="http://192.168.1.10:3000"
				value={draft}
			/>
			{!valid && (
				<ThemedText type="small" themeColor="danger">
					Enter an http:// or https:// address
				</ThemedText>
			)}
			{valid && isExposedHttp(url) && (
				<ThemedText type="small" themeColor="danger">
					Not encrypted: your password and session would cross the internet readable. Use
					https:// outside your local network.
				</ThemedText>
			)}
			{valid && endsSession(url) && (
				<ThemedText type="small" themeColor="textSecondary">
					Saving a new address signs you out of this one.
				</ThemedText>
			)}
			<View style={styles.row}>
				<Button label="Test" onPress={test} disabled={!valid || health === 'checking'} />
				<Button label="Save" onPress={save} disabled={!valid} />
				<Button label="Reset" onPress={reset} variant="plain" />
			</View>
			{health && <HealthBadge status={health} />}
			{message && (
				<ThemedText type="small" themeColor="textSecondary">
					{message}
				</ThemedText>
			)}
			<View style={styles.switchRow}>
				<View style={styles.flex}>
					<ThemedText type="smallBold">Find events nearby</ThemedText>
					<ThemedText type="small" themeColor="textSecondary">
						{beaconScanAvailable
							? 'While the app is open, Bluetooth picks up the beacon of an event close to you and shows what it plays and how to join.'
							: 'Needs the Android app: iPhones and browsers cannot scan for event beacons.'}
					</ThemedText>
				</View>
				<Switch
					accessibilityLabel="Find events nearby"
					value={nearbyEvents && beaconScanAvailable}
					onValueChange={setNearbyEvents}
					disabled={!beaconScanAvailable}
					trackColor={{ true: theme.accent }}
				/>
			</View>
			{nearbyEvents && problem && (
				<ThemedText type="small" themeColor="danger">
					{problem}
				</ThemedText>
			)}
		</Screen>
	);
}

const styles = StyleSheet.create({
	row: { flexDirection: 'row', gap: Spacing.two },
	switchRow: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.three,
		paddingTop: Spacing.four,
	},
	flex: { flex: 1 },
});
