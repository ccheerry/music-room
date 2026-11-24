import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ListRowProps = {
	title: string;
	subtitle?: string;
	onPress?: () => void;
	// A leading symbol in a tinted tile, or a custom leading node (avatar, cover).
	icon?: IconName;
	leading?: ReactNode;
	// Buttons or badges on the right.
	children?: ReactNode;
	destructive?: boolean;
};

export function ListRow({
	title,
	subtitle,
	onPress,
	icon,
	leading,
	children,
	destructive,
}: ListRowProps) {
	const theme = useTheme();
	const chevron = onPress && !children && !destructive;
	// Children (buttons) sit next to the pressable area, never inside it.
	return (
		<View style={styles.row}>
			<Pressable
				accessibilityRole={onPress ? 'button' : undefined}
				disabled={!onPress}
				onPress={onPress}
				style={({ pressed }) => [styles.main, pressed && styles.pressed]}
			>
				{icon ? (
					<View
						style={[
							styles.tile,
							{
								backgroundColor: theme.backgroundSelected,
							},
						]}
					>
						<Icon
							name={icon}
							size={18}
							color={destructive ? theme.danger : theme.textSecondary}
						/>
					</View>
				) : (
					leading
				)}
				<View style={styles.text}>
					<ThemedText
						type="defaultBold"
						numberOfLines={1}
						themeColor={destructive ? 'danger' : undefined}
					>
						{title}
					</ThemedText>
					{subtitle ? (
						<ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
							{subtitle}
						</ThemedText>
					) : null}
				</View>
				{chevron && <Icon name="chevron" size={16} color={theme.textTertiary} />}
			</Pressable>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	row: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two, minHeight: 56 },
	main: {
		alignItems: 'center',
		flex: 1,
		flexDirection: 'row',
		gap: Spacing.three - 4,
		paddingVertical: 10,
	},
	tile: {
		alignItems: 'center',
		borderRadius: Radius.small,
		height: 32,
		justifyContent: 'center',
		width: 32,
	},
	text: { flex: 1, gap: 1 },
	pressed: { opacity: 0.6 },
});
