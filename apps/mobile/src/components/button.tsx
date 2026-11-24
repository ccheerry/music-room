import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ButtonProps = {
	label: string;
	onPress: () => void;
	disabled?: boolean;
	variant?: 'primary' | 'secondary' | 'plain' | 'danger';
	// compact: a pill for actions inside a row.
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
	const { bg, fg } = {
		primary: { bg: theme.accentFill, fg: theme.onAccent },
		secondary: { bg: theme.backgroundSelected, fg: theme.text },
		plain: { bg: 'transparent', fg: theme.accent },
		danger: { bg: theme.backgroundSelected, fg: theme.danger },
	}[variant];

	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ disabled }}
			disabled={disabled}
			hitSlop={compact ? 7 : undefined}
			onPress={onPress}
			style={({ pressed }) => [
				styles.base,
				compact ? styles.compact : styles.regular,
				{ backgroundColor: bg },
				pressed && styles.pressed,
				disabled && styles.disabled,
			]}
		>
			{leading ?? (icon && <Icon name={icon} size={compact ? 15 : 19} color={fg} />)}
			<ThemedText
				type={compact ? 'smallBold' : 'headline'}
				numberOfLines={1}
				style={[styles.label, { color: fg }]}
			>
				{label}
			</ThemedText>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	base: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.two,
		justifyContent: 'center',
	},
	regular: { borderRadius: Radius.medium + 2, minHeight: 50, paddingHorizontal: 16 },
	compact: { borderRadius: Radius.pill, minHeight: 34, paddingHorizontal: 14 },
	label: { flexShrink: 1 },
	pressed: { opacity: 0.7 },
	disabled: { opacity: 0.4 },
});
