import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, tabular } from '@/constants/theme';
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
			<ThemedText type="label" themeColor="textSecondary">
				{label}
			</ThemedText>
			<View
				accessibilityRole="radiogroup"
				accessibilityLabel={label}
				style={[styles.row, { borderColor: theme.separator }]}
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
								type="label"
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
		borderWidth: 1,
		flexDirection: 'row',
		gap: Spacing.half,
		padding: Spacing.half,
	},
	segment: {
		alignItems: 'center',
		flex: 1,
		justifyContent: 'center',
		minHeight: 48,
		paddingHorizontal: Spacing.one,
	},
	pressed: { opacity: 0.6 },
});
