import { useEffect } from 'react';
import { AccessibilityInfo, Platform, type StyleProp, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';

// Error of an action, shown next to the control that caused it and read out by screen
// readers: Android follows the live region, iOS and the web are told explicitly.
export function ActionError({
	message,
	style,
}: {
	message: string | null;
	style?: StyleProp<TextStyle>;
}) {
	useEffect(() => {
		if (message && Platform.OS !== 'android') {
			AccessibilityInfo.announceForAccessibility(message);
		}
	}, [message]);

	if (!message) return null;
	return (
		<ThemedText type="small" themeColor="danger" accessibilityLiveRegion="polite" style={style}>
			{message}
		</ThemedText>
	);
}
