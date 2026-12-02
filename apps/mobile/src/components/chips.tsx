import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// 40 visible + 4 slop on each side reaches 48 (Android) and 44 (iOS); slops meet in the gap.
const CHIP_HEIGHT = 40;
const CHIP_SLOP = 4;

type ChipsProps = {
	values: string[];
	// Tapping a chip calls this; without it the chips are read-only.
	onPress?: (value: string) => void;
	selected?: (value: string) => boolean;
	hint?: string;
};

export function Chips({ values, onPress, selected, hint }: ChipsProps) {
	const theme = useTheme();
	return (
		<View style={styles.wrap}>
			{values.map((value) => {
				const on = selected?.(value) ?? false;
				return (
					<Pressable
						key={value}
						accessibilityRole={onPress ? 'button' : undefined}
						accessibilityHint={hint}
						accessibilityState={{ selected: on }}
						disabled={!onPress}
						hitSlop={onPress ? CHIP_SLOP : undefined}
						onPress={() => onPress?.(value)}
						style={({ pressed }) => [
							styles.chip,
							{ backgroundColor: on ? theme.accentFill : theme.backgroundSelected },
							pressed && styles.pressed,
						]}
					>
						<ThemedText
							type="smallBold"
							style={{ color: on ? theme.onAccent : theme.text }}
						>
							{value}
						</ThemedText>
					</Pressable>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
	chip: {
		borderRadius: Radius.pill,
		justifyContent: 'center',
		minHeight: CHIP_HEIGHT,
		paddingHorizontal: 14,
	},
	pressed: { opacity: 0.7 },
});
