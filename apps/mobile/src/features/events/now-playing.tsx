import type { NowPlaying } from '@music-room/shared';
import { PREVIEW_SEC } from '@music-room/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, tabular } from '@/constants/theme';
import { Cover } from '@/features/catalog/track-row';
import { useTheme } from '@/hooks/use-theme';

const clock = (sec: number) =>
	`${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// Progress comes from the server clock (startedAt); it is not driven by local audio.
// action: a control at the right of the card, e.g. skip for the owner.
export function NowPlayingCard({
	current,
	action,
}: {
	current: NowPlaying | null;
	action?: ReactNode;
}) {
	const theme = useTheme();
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);

	if (!current) {
		return (
			<View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
				<Cover uri={null} size={64} />
				<ThemedText themeColor="textSecondary" style={styles.text}>
					Nothing is playing
				</ThemedText>
			</View>
		);
	}
	const elapsed = Math.min(
		PREVIEW_SEC,
		Math.max(0, (now - Date.parse(current.startedAt)) / 1000),
	);
	const progress = elapsed / PREVIEW_SEC;

	return (
		<View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
			<Cover uri={current.track.coverUrl} size={112} />
			<View style={styles.text}>
				<ThemedText type="headline" numberOfLines={2}>
					{current.track.title}
				</ThemedText>
				<ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
					{current.track.artist}
				</ThemedText>
				<View
					accessibilityRole="progressbar"
					accessibilityValue={{ min: 0, max: PREVIEW_SEC, now: Math.round(elapsed) }}
					style={[styles.track, { backgroundColor: theme.backgroundSelected }]}
				>
					<View
						style={[
							styles.fill,
							{ width: `${progress * 100}%`, backgroundColor: theme.accent },
						]}
					/>
				</View>
				<View style={styles.times}>
					<ThemedText type="caption" themeColor="textSecondary" style={tabular}>
						{clock(elapsed)}
					</ThemedText>
					<ThemedText type="caption" themeColor="textSecondary" style={tabular}>
						{clock(PREVIEW_SEC)}
					</ThemedText>
				</View>
			</View>
			{action}
		</View>
	);
}

const styles = StyleSheet.create({
	card: {
		alignItems: 'center',
		borderRadius: Radius.large,
		flexDirection: 'row',
		gap: Spacing.three,
		padding: Spacing.three - 4,
	},
	text: { flex: 1, gap: 2 },
	track: { borderRadius: 2, height: 4, marginTop: Spacing.two, overflow: 'hidden' },
	fill: { height: 4 },
	times: { flexDirection: 'row', justifyContent: 'space-between' },
});
