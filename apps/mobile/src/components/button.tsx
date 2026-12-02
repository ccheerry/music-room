import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ButtonProps = {
	label: string;
	onPress: () => void;
	disabled?: boolean;
	// primary: solid ink. secondary: ink outline. plain: underlined ink caps.
	// signal: your own mark (e.g. a vote you cast). danger: outlined in red, kept apart.
	variant?: 'primary' | 'secondary' | 'plain' | 'signal' | 'danger';
	// compact: a small button inside a row.
	size?: 'regular' | 'compact';
	icon?: IconName;
	// A custom mark before the label, e.g. a provider logo; wins over icon.
	leading?: ReactNode;
};

export function Button({
	label,
	onPress,
	disabled,
	variant = 'primary',
	size = 'regular',
	icon,
	leading,
}: ButtonProps) {
	const theme = useTheme();
	const compact = size === 'compact';
	const { bg, fg, border } = {
		primary: { bg: theme.accentFill, fg: theme.onAccent, border: theme.accentFill },
		secondary: { bg: 'transparent', fg: theme.text, border: theme.text },
		plain: { bg: 'transparent', fg: theme.text, border: 'transparent' },
		signal: { bg: 'transparent', fg: theme.signal, border: theme.signal },
		danger: { bg: 'transparent', fg: theme.danger, border: theme.danger },
	}[variant];

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ disabled }}
			disabled={disabled}
			hitSlop={compact ? 6 : undefined}
			onPress={onPress}
			style={({ pressed }) => [
				styles.base,
				compact ? styles.compact : styles.regular,
				variant === 'plain' && styles.plain,
				{ backgroundColor: bg, borderColor: border },
				pressed && styles.pressed,
				disabled && styles.disabled,
			]}
		>
			{leading ?? (icon && <Icon name={icon} size={compact ? 14 : 17} color={fg} />)}
			<ThemedText
				type="label"
				numberOfLines={1}
				style={[
					styles.label,
					{ color: fg },
					variant === 'plain' && [styles.underline, { textDecorationColor: fg }],
				]}
			>
				{label}
			</ThemedText>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	base: {
		alignItems: 'center',
		borderWidth: Rule,
		flexDirection: 'row',
		gap: Spacing.two,
		justifyContent: 'center',
	},
	regular: { minHeight: 50, paddingHorizontal: 20 },
	compact: { minHeight: 36, paddingHorizontal: 12 },
	plain: { paddingHorizontal: Spacing.one },
	label: { flexShrink: 1 },
	underline: { textDecorationLine: 'underline' },
	pressed: { opacity: 0.6 },
	disabled: { opacity: 0.35 },
});
