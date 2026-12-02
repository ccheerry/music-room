import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing } from '@/constants/theme';
import { Cover } from '@/features/catalog/track-row';
import { usePlayer } from '@/features/player/player';
import { useTheme } from '@/hooks/use-theme';

// Now-playing strip ruled above the tabs; hidden while nothing is loaded.
export function MiniPlayer() {
	const theme = useTheme();
	const { track, playing, positionMs, durationMs, play, pause, stop } = usePlayer();
	if (!track) return null;
	const progress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

	return (
		<View style={[styles.wrap, { backgroundColor: theme.background }]}>
			<View style={[styles.bar, { borderColor: theme.separator }]}>
				<View style={styles.row}>
					<Cover uri={track.coverUrl} size={40} />
					<View style={styles.text}>
						<ThemedText type="smallBold" numberOfLines={1}>
							{track.title}
						</ThemedText>
						<ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
							{track.previewUrl ? track.artist : `${track.artist} · no preview`}
						</ThemedText>
					</View>
					<IconButton
						icon={playing ? 'pause' : 'play'}
						label={playing ? 'Pause' : 'Play'}
						onPress={playing ? pause : play}
						size={24}
					/>
					<IconButton
						icon="close"
						label="Close player"
						onPress={stop}
						size={18}
						color={theme.textSecondary}
					/>
				</View>
			</View>
			<View style={[styles.track, { backgroundColor: theme.separator }]}>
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
	wrap: {},
	bar: { borderTopWidth: Rule },
	row: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.three - 4,
		paddingLeft: Spacing.three,
		paddingRight: Spacing.one,
		paddingVertical: Spacing.two,
	},
	text: { flex: 1 },
	track: { height: 2 },
	fill: { height: 2 },
});
