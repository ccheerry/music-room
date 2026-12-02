import type { Track } from '@music-room/shared';
import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type TrackRowProps = {
	track: Track;
	onPress?: () => void;
	subtitle?: string;
	// Before the cover, e.g. the queue rank.
	leading?: ReactNode;
	// Without the cover: a dense list read by title, like the event queue.
	bare?: boolean;
	children?: ReactNode;
};

export function TrackRow({ track, onPress, subtitle, leading, bare, children }: TrackRowProps) {
	// Actions sit next to the pressable area, never inside it (no nested buttons).
	return (
		<View style={styles.row}>
			<Pressable
				accessibilityRole={onPress ? 'button' : undefined}
				accessibilityLabel={`${track.title} by ${track.artist}`}
				disabled={!onPress}
				onPress={onPress}
				style={({ pressed }) => [styles.main, pressed && styles.pressed]}
			>
				{leading}
				{!bare && <Cover uri={track.coverUrl} size={48} />}
				<View style={styles.text}>
					<ThemedText type="defaultBold" numberOfLines={1}>
						{track.title}
					</ThemedText>
					<ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
						{subtitle ?? track.artist}
					</ThemedText>
				</View>
			</Pressable>
			{children}
		</View>
	);
}

// Album art, or a quiet placeholder (a note, or the given glyph) when there is none.
export function Cover({
	uri,
	size,
	icon = 'note',
}: {
	uri: string | null;
	size: number;
	icon?: IconName;
}) {
	const theme = useTheme();
	const box = { width: size, height: size };
	if (uri) return <Image source={uri} style={box} accessibilityIgnoresInvertColors />;
	return (
		<View style={[box, styles.placeholder, { borderColor: theme.separator }]}>
			<Icon name={icon} size={size * 0.36} color={theme.textTertiary} />
		</View>
	);
}

const styles = StyleSheet.create({
	row: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two },
	main: {
		alignItems: 'center',
		flex: 1,
		flexDirection: 'row',
		gap: Spacing.three - 4,
		paddingVertical: 8,
	},
	text: { flex: 1, gap: 1 },
	placeholder: { alignItems: 'center', borderWidth: 1, justifyContent: 'center' },
	pressed: { opacity: 0.6 },
});
