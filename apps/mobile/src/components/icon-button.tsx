import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type IconButtonProps = {
	icon: IconName;
	// Read by screen readers and matched by UI tests.
	label: string;
	onPress: () => void;
	disabled?: boolean;
	// filled: the round accent button of a transport control.
	filled?: boolean;
	size?: number;
	color?: string;
};

export function IconButton({
	icon,
	label,
	onPress,
	disabled,
	filled,
	size = 22,
	color,
}: IconButtonProps) {
	const theme = useTheme();
	const box = filled ? size * 2.6 : 44;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled }}
			disabled={disabled}
			hitSlop={filled ? undefined : 4}
			onPress={onPress}
			style={({ pressed }) => [
				styles.base,
				{ width: box, height: box },
				filled && { backgroundColor: theme.accentFill },
				pressed && styles.pressed,
				disabled && styles.disabled,
			]}
		>
			<Icon name={icon} size={size} color={filled ? theme.onAccent : (color ?? theme.text)} />
		</Pressable>
	);
}

const styles = StyleSheet.create({
	base: { alignItems: 'center', borderRadius: Radius.pill, justifyContent: 'center' },
	pressed: { opacity: 0.6 },
	disabled: { opacity: 0.35 },
});
