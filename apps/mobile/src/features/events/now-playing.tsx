import type { NowPlaying as Playing } from '@music-room/shared';
import { PREVIEW_SEC } from '@music-room/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, tabular } from '@/constants/theme';
import { Cover } from '@/features/catalog/track-row';
import { useTheme } from '@/hooks/use-theme';

// Large enough to read from arm's length, small enough to leave "Up next" in view.
const COVER_MAX = 280;

const clock = (sec: number) =>
	`${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

type NowPlayingProps = {
	current: Playing | null;
	// What starts the music, shown while nothing plays.
	idleHint: string;
	// A control at the right of the title, e.g. skip for the owner.
	action?: ReactNode;
};

// Progress comes from the server clock (startedAt); it is not driven by local audio.
export function NowPlaying({ current, idleHint, action }: NowPlayingProps) {
	const theme = useTheme();
	const { width } = useWindowDimensions();
	const [now, setNow] = useState(() => Date.now());
	const startedAt = current ? Date.parse(current.startedAt) : null;
	// Ticks only while a preview is running.
	useEffect(() => {
		if (startedAt === null) return;
		const endsAt = startedAt + PREVIEW_SEC * 1000;
		if (Date.now() >= endsAt) return;
		const timer = setInterval(() => {
			const t = Date.now();
			setNow(t);
			if (t >= endsAt) clearInterval(timer);
		}, 1000);
		return () => clearInterval(timer);
	}, [startedAt]);

	if (!current) {
		return (
			<View style={[styles.idle, { backgroundColor: theme.backgroundElement }]}>
				<Cover uri={null} size={64} />
				<View style={styles.idleText}>
					<ThemedText type="headline">Nothing is playing</ThemedText>
					<ThemedText type="small" themeColor="textSecondary">
						{idleHint}
					</ThemedText>
				</View>
			</View>
		);
	}
	const elapsed = Math.min(
		PREVIEW_SEC,
		Math.max(0, (now - Date.parse(current.startedAt)) / 1000),
	);
	const progress = elapsed / PREVIEW_SEC;
	// Fills the phone column; the page padding is Spacing.three on each side.
	const size = Math.min(COVER_MAX, width - Spacing.three * 2);

	return (
		<View style={[styles.hero, { width: size }]}>
			<Cover uri={current.track.coverUrl} size={size} />
			<View style={styles.titleRow}>
				<View style={styles.text}>
					<ThemedText type="subtitle" numberOfLines={2}>
						{current.track.title}
					</ThemedText>
					<ThemedText themeColor="textSecondary" numberOfLines={1}>
						{current.track.artist}
					</ThemedText>
				</View>
				{action}
			</View>
			<View
				accessible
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
	);
}

const styles = StyleSheet.create({
	hero: { alignSelf: 'center', gap: Spacing.two },
	titleRow: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.two,
		marginTop: Spacing.two,
	},
	text: { flex: 1, gap: 2 },
	track: { borderRadius: 2, height: 4, marginTop: Spacing.one, overflow: 'hidden' },
	fill: { height: 4 },
	times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -Spacing.one },
	idle: {
		alignItems: 'center',
		borderRadius: Radius.large,
		flexDirection: 'row',
		gap: Spacing.three,
		padding: Spacing.three - 4,
	},
	idleText: { flex: 1, gap: 2 },
});
