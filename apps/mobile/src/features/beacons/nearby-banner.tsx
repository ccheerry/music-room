import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useNearby } from '@/features/beacons/nearby';
import { LICENSE_LABELS } from '@/features/events/labels';
import { useTheme } from '@/hooks/use-theme';

// The event announced by a beacon in range: what it is, its music, how to join.
export function NearbyBanner() {
	const theme = useTheme();
	const event = useNearby((s) => s.event);
	const dismiss = useNearby((s) => s.dismiss);
	if (!event) return null;
	const details = [
		event.genre,
		event.nowPlaying && `Now playing ${event.nowPlaying.title} · ${event.nowPlaying.artist}`,
		`${event.queued} track${event.queued === 1 ? '' : 's'} waiting`,
		event.canVote ? LICENSE_LABELS[event.voteLicense] : 'You can follow it but not vote',
	].filter(Boolean);
	return (
		<View
			accessibilityLiveRegion="polite"
			style={[styles.card, { backgroundColor: theme.accentSoft }]}
		>
			<View style={styles.head}>
				<Icon name="beacon" size={20} color={theme.accent} />
				<ThemedText type="smallBold" style={styles.flex}>
					Event nearby: {event.name}
				</ThemedText>
				<IconButton icon="close" label="Hide this event" onPress={dismiss} />
			</View>
			<ThemedText type="small" themeColor="textSecondary">
				By {event.owner.displayName} · {details.join(' · ')}
			</ThemedText>
			<Button
				label="Join the event"
				onPress={() => {
					dismiss();
					router.push({ pathname: '/event/[id]', params: { id: event.id } });
				}}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	card: { borderRadius: Radius.large, gap: Spacing.two, padding: Spacing.three },
	head: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two },
	flex: { flex: 1 },
});
