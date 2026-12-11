import { type ReactNode, useContext } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ScrollViewContainer } from 'react-native-reorderable-list';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useGutter } from '@/hooks/use-gutter';
import { useTheme } from '@/hooks/use-theme';

type ScreenProps = {
	children: ReactNode;
	// Hosts a NestedReorderableList: dragging an item scrolls the page.
	reorderable?: boolean;
	// Large title of a top-level screen that has no navigation header.
	title?: string;
	// Buttons at the right of the large title.
	action?: ReactNode;
};

// Scrollable page. Under a header, automatic insets keep the content below the translucent iOS
// bar; with a large title there is no header, so the page pads itself below the status bar.
export function Screen({ children, reorderable, title, action }: ScreenProps) {
	const theme = useTheme();
	const gutter = useGutter();
	// Read from context: unit tests render screens without a provider.
	const topInset = useContext(SafeAreaInsetsContext)?.top ?? 0;
	const Scroll = reorderable ? ScrollViewContainer : ScrollView;
	return (
		<Scroll
			contentInsetAdjustmentBehavior={title ? 'never' : 'automatic'}
			keyboardShouldPersistTaps="handled"
			// iOS: inset the page by the keyboard and scroll the focused field into view.
			automaticallyAdjustKeyboardInsets
			style={{ backgroundColor: theme.background }}
			contentContainerStyle={[
				styles.container,
				{ paddingHorizontal: gutter },
				title ? { paddingTop: topInset } : null,
			]}
		>
			{title ? (
				<View style={styles.titleRow}>
					<ThemedText type="largeTitle" accessibilityRole="header" style={styles.title}>
						{title}
					</ThemedText>
					<View style={styles.actions}>{action}</View>
				</View>
			) : null}
			{children}
		</Scroll>
	);
}

const styles = StyleSheet.create({
	// Readable column on tablets; full width on phones.
	container: {
		alignSelf: 'center',
		gap: Spacing.four,
		maxWidth: 720,
		width: '100%',
		paddingBottom: Spacing.five,
		paddingTop: Spacing.two,
	},
	titleRow: {
		alignItems: 'center',
		flexDirection: 'row',
		justifyContent: 'space-between',
		paddingBottom: Spacing.one,
		paddingTop: Spacing.four,
	},
	title: { flex: 1 },
	actions: { flexDirection: 'row', marginRight: -Spacing.two },
});
