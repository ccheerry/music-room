import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

// Initials on a square plate: there are no profile pictures. Only your own wears the signal.
export function Avatar({ name, size = 36, self }: { name: string; size?: number; self?: boolean }) {
	const theme = useTheme();
	const initials = name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]!.toUpperCase())
		.join('');
	return (
		<View
			style={[
				styles.disc,
				{
					width: size,
					height: size,
					backgroundColor: theme.backgroundSelected,
				},
			]}
		>
			<ThemedText
				type={size >= 56 ? 'subtitle' : 'smallBold'}
				themeColor={self ? 'signal' : 'textSecondary'}
				allowFontScaling={false}
			>
				{initials || '?'}
			</ThemedText>
		</View>
	);
}

const styles = StyleSheet.create({ disc: { alignItems: 'center', justifyContent: 'center' } });
