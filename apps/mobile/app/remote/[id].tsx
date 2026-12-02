import type { Ack, DeviceAction, DeviceStatus } from '@music-room/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
	type AccessibilityActionEvent,
	AccessibilityInfo,
	Platform,
	StyleSheet,
	View,
} from 'react-native';

import { IconButton } from '@/components/icon-button';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, tabular } from '@/constants/theme';
import { Cover } from '@/features/catalog/track-row';
import { useTheme } from '@/hooks/use-theme';
import { VOLUME_STEP } from '@/features/devices/command-handler';
import { ConnectionBanner } from '@/realtime/connection-banner';
import { getSocket } from '@/realtime/socket';
import { useRoom } from '@/realtime/use-room';

// A command not acknowledged by then is given up.
const ANSWER_MS = 5000;

const VOLUME_ACTIONS = [
	{ name: 'increment', label: 'Raise volume' },
	{ name: 'decrement', label: 'Lower volume' },
];

export default function RemoteScreen() {
	const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
	const [status, setStatus] = useState<DeviceStatus | null>(null);
	const [error, setError] = useState<string | null>(null);
	// The command waiting for its answer; its control stays disabled meanwhile.
	const [pending, setPending] = useState<DeviceAction | null>(null);
	// Only the answer to the latest command may settle it.
	const seq = useRef(0);

	// Android and web read the live region; iOS needs an explicit announcement.
	useEffect(() => {
		if (error && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
	}, [error]);

	useRoom({
		kind: 'remote',
		id,
		on: {
			'device:status': (s: DeviceStatus) => s.deviceId === id && setStatus(s),
			'device:revoked': (p: { deviceId: string }) => p.deviceId === id && router.back(),
		},
	});

	const send = (action: DeviceAction, value?: number) => {
		const socket = getSocket();
		// A buffered command would run late, after the user moved on.
		if (!socket?.connected) return setError('Not connected');
		const mine = ++seq.current;
		setError(null);
		setPending(action);
		socket
			.timeout(ANSWER_MS)
			.emit(
				'device:command',
				{ deviceId: id, action, trackId: status?.track?.id ?? null, value },
				(err: Error | null, ack?: Ack) => {
					if (seq.current !== mine) return;
					setPending(null);
					if (err || !ack) return setError('No answer from the device');
					setError(ack.ok ? null : ack.error.message);
				},
			);
	};

	const theme = useTheme();
	const volume = status?.volume ?? 1;
	const lower = () => send('volume', Math.max(0, volume - VOLUME_STEP));
	const raise = () => send('volume', Math.min(1, volume + VOLUME_STEP));
	const onVolumeAction = ({ nativeEvent }: AccessibilityActionEvent) => {
		if (pending) return;
		if (nativeEvent.actionName === 'increment') raise();
		if (nativeEvent.actionName === 'decrement') lower();
	};
	const play = status?.playing ? 'pause' : 'play';
	return (
		<Screen>
			<Stack.Screen options={{ title: name ?? 'Remote' }} />
			<ConnectionBanner />
			<View style={styles.stage}>
				<Cover uri={status?.track?.coverUrl ?? null} size={240} />
				{status?.track ? (
					<View style={styles.meta}>
						<ThemedText type="subtitle" numberOfLines={2} style={styles.center}>
							{status.track.title}
						</ThemedText>
						<ThemedText themeColor="textSecondary" style={styles.center}>
							{`${status.track.artist} · ${status.playing ? 'playing' : 'paused'}`}
						</ThemedText>
					</View>
				) : (
					<ThemedText themeColor="textSecondary" style={styles.center}>
						{status
							? 'Nothing is playing on this device'
							: 'Waiting for the device… it must be online with the app open.'}
					</ThemedText>
				)}
			</View>
			<View style={styles.row}>
				<IconButton
					icon="prev"
					label="Previous track"
					size={30}
					disabled={pending === 'prev'}
					onPress={() => send('prev')}
				/>
				<IconButton
					icon={play}
					label={status?.playing ? 'Pause' : 'Play'}
					filled
					size={32}
					disabled={pending === 'play' || pending === 'pause'}
					onPress={() => send(play)}
				/>
				<IconButton
					icon="next"
					label="Next track"
					size={30}
					disabled={pending === 'next'}
					onPress={() => send('next')}
				/>
			</View>
			<View style={[styles.volume, { backgroundColor: theme.backgroundElement }]}>
				<IconButton
					icon="volumeDown"
					label="Lower volume"
					disabled={pending === 'volume'}
					onPress={lower}
				/>
				<View
					accessible
					accessibilityRole="adjustable"
					accessibilityLabel="Volume"
					accessibilityValue={{ min: 0, max: 100, now: Math.round(volume * 100) }}
					accessibilityActions={VOLUME_ACTIONS}
					onAccessibilityAction={onVolumeAction}
					style={[styles.level, { backgroundColor: theme.backgroundSelected }]}
				>
					<View
						style={[
							styles.fill,
							{ width: `${volume * 100}%`, backgroundColor: theme.accent },
						]}
					/>
				</View>
				<ThemedText
					type="smallBold"
					// Read as the adjustable's value instead.
					importantForAccessibility="no"
					accessibilityElementsHidden
					style={[styles.percent, tabular]}
				>
					{Math.round(volume * 100)}%
				</ThemedText>
				<IconButton
					icon="volumeUp"
					label="Raise volume"
					disabled={pending === 'volume'}
					onPress={raise}
				/>
			</View>
			<View accessibilityLiveRegion="polite">
				{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			</View>
		</Screen>
	);
}

const styles = StyleSheet.create({
	stage: { alignItems: 'center', gap: Spacing.three, paddingTop: Spacing.three },
	meta: { alignItems: 'center', gap: Spacing.one },
	center: { textAlign: 'center' },
	row: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.five,
		justifyContent: 'center',
		paddingVertical: Spacing.two,
	},
	volume: {
		alignItems: 'center',
		borderRadius: Radius.large,
		flexDirection: 'row',
		gap: Spacing.two,
		paddingHorizontal: Spacing.two,
		paddingVertical: Spacing.one,
	},
	level: { borderRadius: 2, flex: 1, height: 4, overflow: 'hidden' },
	fill: { height: 4 },
	percent: { minWidth: 40, textAlign: 'right' },
});
