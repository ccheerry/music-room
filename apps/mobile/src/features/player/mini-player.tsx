import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { Cover } from '@/features/catalog/track-row';
import { usePlayer } from '@/features/player/player';
import { useTheme } from '@/hooks/use-theme';

// Now-playing bar floating above the tabs; hidden while nothing is loaded.
export function MiniPlayer() {
	const theme = useTheme();
	const { track, playing, positionMs, durationMs, play, pause, stop } = usePlayer();
	if (!track) return null;
	const progress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

	return (
		<View style={[styles.wrap, { backgroundColor: theme.background }]}>
			<View
				style={[
					styles.bar,
					{ backgroundColor: theme.backgroundElement, borderColor: theme.separator },
				]}
			>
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
				<View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
					<View
						style={[
							styles.fill,
							{ width: `${progress * 100}%`, backgroundColor: theme.accent },
						]}
					/>
				</View>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	wrap: { paddingHorizontal: Spacing.two, paddingTop: Spacing.two },
	bar: {
		borderRadius: Radius.large,
		borderWidth: StyleSheet.hairlineWidth,
		elevation: 6,
		overflow: 'hidden',
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.18,
		shadowRadius: 12,
	},
	row: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.two,
		paddingLeft: Spacing.two,
		paddingRight: Spacing.one,
		paddingVertical: Spacing.two,
	},
	text: { flex: 1 },
	track: { height: 2 },
	fill: { height: 2 },
});
