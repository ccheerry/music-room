import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, tabular } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type PresetRowProps = {
	label: string;
	value: number;
	choices: readonly number[];
	format: (value: number) => string;
	onChange: (value: number) => void;
	error?: string;
};

// Single numeric choice as a segmented row, the chosen segment filled.
export function PresetRow({ label, value, choices, format, onChange, error }: PresetRowProps) {
	const theme = useTheme();
	return (
		<View style={styles.field}>
			<ThemedText type="smallBold" themeColor="textSecondary">
				{label}
			</ThemedText>
			<View
				accessibilityRole="radiogroup"
				accessibilityLabel={label}
				style={[styles.row, { backgroundColor: theme.backgroundElement }]}
			>
				{choices.map((choice) => {
					const selected = choice === value;
					return (
						<Pressable
							key={choice}
							accessibilityRole="radio"
							accessibilityState={{ selected }}
							onPress={() => onChange(choice)}
							style={({ pressed }) => [
								styles.segment,
								selected && { backgroundColor: theme.accentFill },
								pressed && styles.pressed,
							]}
						>
							<ThemedText
								type="smallBold"
								numberOfLines={1}
								adjustsFontSizeToFit
								style={[tabular, { color: selected ? theme.onAccent : theme.text }]}
							>
								{format(choice)}
							</ThemedText>
						</Pressable>
					);
				})}
			</View>
			{error && (
				<ThemedText type="small" themeColor="danger">
					{error}
				</ThemedText>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	field: { gap: Spacing.two - 2 },
	row: {
		borderRadius: Radius.medium,
		flexDirection: 'row',
		gap: Spacing.half,
		padding: Spacing.half,
	},
	segment: {
		alignItems: 'center',
		borderRadius: Radius.medium - Spacing.half,
		flex: 1,
		justifyContent: 'center',
		minHeight: 48,
		paddingHorizontal: Spacing.one,
	},
	pressed: { opacity: 0.6 },
});
