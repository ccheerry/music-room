import type { Track } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { eventKeys, getEvent, suggestTrack } from '@/api/events';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { TrackSearch } from '@/features/catalog/track-search';
import { ActionError } from '@/features/events/action-error';
import { currentCoords } from '@/features/events/location';
import { useTheme } from '@/hooks/use-theme';

export default function SuggestScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const event = useQuery({ queryKey: eventKeys.detail(id), queryFn: () => getEvent(id) });
	const theme = useTheme();
	const [error, setError] = useState<string | null>(null);
	// Title of the track being sent, shown while the server answers.
	const [sending, setSending] = useState<string | null>(null);
	const navigation = useNavigation();
	const busy = useRef(false);

	const pick = async (track: Track) => {
		// One suggestion per visit: a second tap while the first is in flight would pop twice.
		if (busy.current) return;
		busy.current = true;
		setError(null);
		setSending(track.title);
		try {
			const coords =
				event.data?.voteLicense === 'LOCATION' && !event.data.isOwner
					? await currentCoords()
					: undefined;
			await suggestTrack(id, track.id, coords);
			// The user may have left already (header back) or opened this screen without history.
			if (navigation.isFocused() && router.canGoBack()) router.back();
		} catch (err) {
			setError(`${track.title}: ${errorMessage(err)}`);
		} finally {
			busy.current = false;
			setSending(null);
		}
	};

	return (
		<Screen>
			{sending && (
				<View accessibilityLiveRegion="polite" style={styles.status}>
					<ActivityIndicator size="small" color={theme.textSecondary} />
					<ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
						Suggesting {sending}…
					</ThemedText>
				</View>
			)}
			<ActionError message={error} />
			<TrackSearch onPick={pick} actionLabel="Suggest" />
		</Screen>
	);
}

const styles = StyleSheet.create({
	status: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two },
});
