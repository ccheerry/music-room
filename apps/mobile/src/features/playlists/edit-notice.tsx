import { useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { IconButton } from '@/components/icon-button';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import type { Notice } from '@/features/playlists/use-playlist-edits';
import { useTheme } from '@/hooks/use-theme';

const SHOWN_MS = 5000;
const ERROR_MS = 8000;

type EditNoticeProps = { notice: Notice | null; onHide: () => void };

// Screen readers need time to reach the Undo button: no timeout while one is running.
function useScreenReader() {
	const [on, setOn] = useState(false);
	useEffect(() => {
		AccessibilityInfo.isScreenReaderEnabled()
			.then(setOn)
			.catch(() => undefined);
		const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
		return () => sub.remove();
	}, []);
	return on;
}

// Transient bar at the bottom of the screen (a snackbar), for the outcome of an edit.
export function EditNotice({ notice, onHide }: EditNoticeProps) {
	const theme = useTheme();
	const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
	const screenReader = useScreenReader();

	useEffect(() => {
		if (!notice) return;
		// Android and web read the live region; iOS needs an explicit announcement.
		if (Platform.OS === 'ios')
			AccessibilityInfo.announceForAccessibility(
				notice.undo ? `${notice.text}. Undo available` : notice.text,
			);
		if (screenReader) return;
		const timer = setTimeout(onHide, notice.error ? ERROR_MS : SHOWN_MS);
		return () => clearTimeout(timer);
	}, [notice, onHide, screenReader]);

	if (!notice) return null;
	return (
		<View pointerEvents="box-none" style={[styles.dock, { bottom: bottom + Spacing.three }]}>
			<View
				testID="edit-notice"
				accessibilityLiveRegion="polite"
				style={[
					styles.bar,
					{ backgroundColor: theme.backgroundSelected, borderColor: theme.separator },
				]}
			>
				<ThemedText
					type="small"
					themeColor={notice.error ? 'danger' : 'text'}
					style={styles.text}
				>
					{notice.text}
				</ThemedText>
				{notice.undo && (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel="Undo"
						hitSlop={Spacing.two}
						onPress={notice.undo}
						style={({ pressed }) => [styles.undo, pressed && styles.pressed]}
					>
						<ThemedText type="smallBold" themeColor="accent">
							Undo
						</ThemedText>
					</Pressable>
				)}
				<IconButton icon="close" label="Dismiss" size={18} onPress={onHide} />
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	dock: {
		alignItems: 'center',
		left: Spacing.three,
		position: 'absolute',
		right: Spacing.three,
	},
	bar: {
		alignItems: 'center',
		borderRadius: Radius.medium,
		borderWidth: StyleSheet.hairlineWidth,
		elevation: 6,
		flexDirection: 'row',
		gap: Spacing.two,
		maxWidth: 720,
		minHeight: 48,
		paddingLeft: Spacing.three,
		paddingRight: Spacing.one,
		paddingVertical: Spacing.one,
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 4 },
		shadowOpacity: 0.2,
		shadowRadius: 12,
		width: '100%',
	},
	text: { flex: 1 },
	undo: {
		justifyContent: 'center',
		minHeight: 44,
		paddingHorizontal: Spacing.two,
	},
	pressed: { opacity: 0.6 },
});
