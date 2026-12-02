import type { NowPlaying as Playing } from '@music-room/shared';
import { PREVIEW_SEC } from '@music-room/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, tabular } from '@/constants/theme';
import { Cover } from '@/features/catalog/track-row';
import { useTheme } from '@/hooks/use-theme';

// Large enough to read from arm's length, small enough to leave "Up next" in view.
const COVER_MAX = 160;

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
			<View style={styles.idle}>
				<ThemedText type="defaultBold">Nothing is playing</ThemedText>
				<ThemedText type="small" themeColor="textSecondary">
					{idleHint}
				</ThemedText>
			</View>
		);
	}
	const elapsed = Math.min(
		PREVIEW_SEC,
		Math.max(0, (now - Date.parse(current.startedAt)) / 1000),
	);
	const progress = elapsed / PREVIEW_SEC;
	// Grows with the column, never past the point where "Up next" leaves the screen.
	const size = Math.min(COVER_MAX, Math.round(width * 0.3));

	return (
		<View style={styles.block}>
			<View style={styles.row}>
				<Cover uri={current.track.coverUrl} size={size} />
				<View style={styles.text}>
					<View style={styles.live}>
						<View style={[styles.dot, { backgroundColor: theme.signal }]} />
						<ThemedText type="caption" themeColor="textSecondary" style={tabular}>
							{clock(elapsed)} / {clock(PREVIEW_SEC)}
						</ThemedText>
					</View>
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
				style={[styles.track, { backgroundColor: theme.separator }]}
			>
				<View
					style={[
						styles.fill,
						{ width: `${progress * 100}%`, backgroundColor: theme.signal },
					]}
				/>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	block: { gap: Spacing.three, paddingTop: Spacing.two },
	row: { alignItems: 'center', flexDirection: 'row', gap: Spacing.three },
	text: { flex: 1, gap: 2 },
	live: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two, marginBottom: 2 },
	dot: { borderRadius: Radius.pill, height: 7, width: 7 },
	track: { height: 2 },
	fill: { height: 2 },
	idle: { gap: 2, paddingVertical: Spacing.three },
});
