import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// From here a list and the item picked in it sit side by side (desktop browsers, landscape
// tablets); narrower screens push the item over the list.
const SPLIT_MIN_WIDTH = 1024;
const LIST_WIDTH = 420;

export const useSplit = () => useWindowDimensions().width >= SPLIT_MIN_WIDTH;

export function SplitView({
	list,
	detail,
	placeholder,
}: {
	list: ReactNode;
	detail: ReactNode | null;
	placeholder: string;
}) {
	const theme = useTheme();
	return (
		<View style={styles.row}>
			<View style={styles.list}>{list}</View>
			<View style={[styles.detail, { borderLeftColor: theme.separator }]}>
				{detail ?? (
					<ThemedText themeColor="textSecondary" style={styles.placeholder}>
						{placeholder}
					</ThemedText>
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	row: { flex: 1, flexDirection: 'row' },
	list: { width: LIST_WIDTH },
	detail: { flex: 1, borderLeftWidth: StyleSheet.hairlineWidth },
	placeholder: { padding: Spacing.five, textAlign: 'center' },
});
