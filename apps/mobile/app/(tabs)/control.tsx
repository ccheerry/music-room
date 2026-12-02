import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { deviceKeys, getControllable } from '@/api/devices';
import { Icon } from '@/components/icon';
import { ListRow } from '@/components/list-row';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { SettingsButton } from '@/components/settings-button';
import { ThemedText } from '@/components/themed-text';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
const DATE_TIME: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', ...TIME };

// End of a shared remote: the time alone today, a short date and time otherwise.
export function untilLabel(expiresAt: string, now = new Date()) {
	const end = new Date(expiresAt);
	return end.toDateString() === now.toDateString()
		? `until ${end.toLocaleTimeString(undefined, TIME)}`
		: `until ${end.toLocaleString(undefined, DATE_TIME)}`;
}

// Device tile with a presence dot; the row subtitle still says online or offline.
function DeviceTile({ online }: { online: boolean }) {
	const theme = useTheme();
	return (
		<View style={[styles.tile, { backgroundColor: theme.backgroundSelected }]}>
			<Icon name="device" size={18} color={theme.textSecondary} />
			<View
				testID="presence-dot"
				accessibilityElementsHidden
				importantForAccessibility="no-hide-descendants"
				style={[
					styles.dot,
					{ borderColor: theme.background },
					{ backgroundColor: online ? theme.success : theme.textTertiary },
				]}
			/>
		</View>
	);
}

export default function ControlScreen() {
	const devices = useQuery({ queryKey: deviceKeys.controllable, queryFn: getControllable });
	const { refetch } = devices;
	// Online state changes all the time: refresh when the tab is opened.
	useFocusEffect(
		useCallback(() => {
			void refetch();
		}, [refetch]),
	);

	return (
		<Screen title="Control" action={<SettingsButton />}>
			<ThemedText themeColor="textSecondary">
				Devices you can control: yours and those your friends shared with you.
			</ThemedText>
			<QueryStatus
				query={devices}
				isEmpty={devices.data?.length === 0}
				emptyText="Your devices appear here once you open the app on them; friends can share theirs from My devices."
				emptyAction={{ label: 'My devices', onPress: () => router.push('/devices') }}
			/>
			<Section grouped>
				{devices.data?.map((d) => (
					<ListRow
						key={d.id}
						leading={<DeviceTile online={d.online} />}
						title={d.name}
						subtitle={`${d.owner.displayName} · ${d.online ? 'online' : 'offline'}${d.expiresAt ? ` · ${untilLabel(d.expiresAt)}` : ''}`}
						onPress={() =>
							router.push({
								pathname: '/remote/[id]',
								params: { id: d.id, name: d.name },
							})
						}
					/>
				))}
			</Section>
		</Screen>
	);
}

const styles = StyleSheet.create({
	tile: {
		alignItems: 'center',
		borderRadius: Radius.small,
		height: 32,
		justifyContent: 'center',
		width: 32,
	},
	dot: {
		borderRadius: Radius.pill,
		borderWidth: 2,
		bottom: -3,
		height: 12,
		position: 'absolute',
		right: -3,
		width: 12,
	},
});
