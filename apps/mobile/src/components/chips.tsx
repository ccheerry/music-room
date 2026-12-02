import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// 36 visible + 6 slop on each side reaches 48 (Android) and 44 (iOS); slops meet in the gap.
const CHIP_HEIGHT = 36;
const CHIP_SLOP = 6;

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
							{
								backgroundColor: on ? theme.accentFill : 'transparent',
								borderColor: on ? theme.accentFill : theme.separator,
							},
							pressed && styles.pressed,
						]}
					>
						<ThemedText
							type="label"
							style={{ color: on ? theme.onAccent : theme.textSecondary }}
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
		borderWidth: Rule,
		justifyContent: 'center',
		minHeight: CHIP_HEIGHT,
		paddingHorizontal: 14,
	},
	pressed: { opacity: 0.7 },
});
