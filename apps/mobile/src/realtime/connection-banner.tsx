import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useSocketStatus } from '@/realtime/socket';
import { useTheme } from '@/hooks/use-theme';

// Shown in live screens while the realtime connection is down.
export function ConnectionBanner() {
	const theme = useTheme();
	const status = useSocketStatus((s) => s.status);
	if (status === 'online') return null;
	return (
		<View
			accessibilityLiveRegion="polite"
			style={[styles.banner, { backgroundColor: theme.backgroundSelected }]}
		>
			<Icon name="offline" size={18} color={theme.warning} />
			<ThemedText type="small" style={styles.text}>
				{status === 'connecting'
					? 'Reconnecting… changes appear when back online'
					: 'Offline'}
			</ThemedText>
		</View>
	);
}

const styles = StyleSheet.create({
	banner: {
		alignItems: 'center',
		borderRadius: Radius.medium,
		flexDirection: 'row',
		gap: Spacing.two,
		paddingHorizontal: Spacing.three - 4,
		paddingVertical: Spacing.two + 2,
	},
	text: { flex: 1 },
});
