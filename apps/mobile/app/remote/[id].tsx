import type { Ack, DeviceAction, DeviceStatus } from '@music-room/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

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

export default function RemoteScreen() {
	const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
	const [status, setStatus] = useState<DeviceStatus | null>(null);
	const [error, setError] = useState<string | null>(null);

	useRoom({
		kind: 'remote',
		id,
		on: {
			'device:status': (s: DeviceStatus) => s.deviceId === id && setStatus(s),
			'device:revoked': (p: { deviceId: string }) => p.deviceId === id && router.back(),
		},
	});

	const send = (action: DeviceAction, value?: number) => {
		setError(null);
		const socket = getSocket();
		if (!socket) return setError('Not connected');
		socket.emit(
			'device:command',
			{ deviceId: id, action, trackId: status?.track?.id ?? null, value },
			(ack: Ack) => {
				if (!ack.ok) setError(ack.error.message);
			},
		);
	};

	const theme = useTheme();
	const volume = status?.volume ?? 1;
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
				<IconButton icon="prev" label="Prev" size={30} onPress={() => send('prev')} />
				<IconButton
					icon={status?.playing ? 'pause' : 'play'}
					label={status?.playing ? 'Pause' : 'Play'}
					filled
					size={32}
					onPress={() => send(status?.playing ? 'pause' : 'play')}
				/>
				<IconButton icon="next" label="Next" size={30} onPress={() => send('next')} />
			</View>
			<View style={[styles.volume, { backgroundColor: theme.backgroundElement }]}>
				<IconButton
					icon="volumeDown"
					label="Volume -"
					onPress={() => send('volume', Math.max(0, volume - VOLUME_STEP))}
				/>
				<View style={[styles.level, { backgroundColor: theme.backgroundSelected }]}>
					<View
						style={[
							styles.fill,
							{ width: `${volume * 100}%`, backgroundColor: theme.accent },
						]}
					/>
				</View>
				<ThemedText type="smallBold" style={[styles.percent, tabular]}>
					{Math.round(volume * 100)}%
				</ThemedText>
				<IconButton
					icon="volumeUp"
					label="Volume +"
					onPress={() => send('volume', Math.min(1, volume + VOLUME_STEP))}
				/>
			</View>
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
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
