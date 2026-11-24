import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

// Initials on a disc: there are no profile pictures. Only your own avatar wears the accent.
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
					borderRadius: size / 2,
					backgroundColor: self ? theme.accentSoft : theme.backgroundSelected,
				},
			]}
		>
			<ThemedText
				type={size >= 56 ? 'subtitle' : 'smallBold'}
				themeColor={self ? 'accent' : 'textSecondary'}
				allowFontScaling={false}
			>
				{initials || '?'}
			</ThemedText>
		</View>
	);
}

const styles = StyleSheet.create({ disc: { alignItems: 'center', justifyContent: 'center' } });
