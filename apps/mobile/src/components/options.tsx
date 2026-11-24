import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type OptionsProps<T extends string> = {
	label: string;
	value: T;
	options: Record<T, string>;
	onChange: (value: T) => void;
};

// Single choice as a grouped list of radio rows, the chosen one checked.
export function Options<T extends string>({ label, value, options, onChange }: OptionsProps<T>) {
	const theme = useTheme();
	return (
		<View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
			<ThemedText type="smallBold" themeColor="textSecondary">
				{label}
			</ThemedText>
			<View style={[styles.list, { backgroundColor: theme.backgroundElement }]}>
				{(Object.keys(options) as T[]).map((key, i) => {
					const selected = key === value;
					return (
						<Fragment key={key}>
							{i > 0 && (
								<View
									style={[styles.hairline, { backgroundColor: theme.separator }]}
								/>
							)}
							<Pressable
								accessibilityRole="radio"
								accessibilityState={{ selected }}
								onPress={() => onChange(key)}
								style={({ pressed }) => [styles.option, pressed && styles.pressed]}
							>
								<ThemedText
									type={selected ? 'defaultBold' : 'default'}
									style={styles.label}
								>
									{options[key]}
								</ThemedText>
								{selected && <Icon name="check" size={18} color={theme.accent} />}
							</Pressable>
						</Fragment>
					);
				})}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	group: { gap: Spacing.two - 2 },
	list: { borderRadius: Radius.large, overflow: 'hidden', paddingHorizontal: Spacing.three },
	option: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.two,
		minHeight: 50,
		paddingVertical: Spacing.two,
	},
	label: { flex: 1 },
	hairline: { height: StyleSheet.hairlineWidth },
	pressed: { opacity: 0.6 },
});
