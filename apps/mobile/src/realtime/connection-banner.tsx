import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing } from '@/constants/theme';
import { useOutbox } from '@/features/offline/outbox';
import { useSocketStatus } from '@/realtime/socket';
import { useTheme } from '@/hooks/use-theme';

// "5 min ago" for the last time a screen's data came from the server.
export function ago(at: number, now = Date.now()): string {
	const min = Math.floor((now - at) / 60000);
	if (min < 1) return 'just now';
	if (min < 60) return `${min} min ago`;
	const hours = Math.floor(min / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.floor(hours / 24);
	return `${days} day${days === 1 ? '' : 's'} ago`;
}

// How long the connection must stay down before the banner shows: hides the first connect.
export const OFFLINE_GRACE_MS = 2000;

function useDownForAWhile(down: boolean): boolean {
	const [shown, setShown] = useState(false);
	useEffect(() => {
		const timer = setTimeout(() => setShown(down), down ? OFFLINE_GRACE_MS : 0);
		return () => clearTimeout(timer);
	}, [down]);
	return down && shown;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Shown in live screens while the realtime connection is down, with when the data shown was
// last synced and the edits waiting to be sent. Back online, it reports refused edits.
export function ConnectionBanner({ syncedAt }: { syncedAt?: number }) {
	const theme = useTheme();
	const status = useSocketStatus((s) => s.status);
	const pending = useOutbox((s) => s.ops.length);
	const failed = useOutbox((s) => s.failed);
	const dismiss = useOutbox((s) => s.dismiss);
	const down = useDownForAWhile(status !== 'online');

	if (status === 'online') {
		if (failed === 0) return null;
		return (
			<Pressable
				accessibilityRole="button"
				accessibilityHint="Hides this notice"
				accessibilityLiveRegion="polite"
				onPress={dismiss}
				style={[styles.banner, { borderColor: theme.warning }]}
			>
				<Icon name="sync" size={18} color={theme.warning} />
				<ThemedText type="small" style={styles.text}>
					{plural(failed, 'offline change')} could not be applied. The list is up to date.
				</ThemedText>
				<Icon name="close" size={16} color={theme.textSecondary} />
			</Pressable>
		);
	}
	if (!down) return null;
	const lines = [
		status === 'connecting' ? 'Reconnecting… changes appear when back online' : 'Offline',
		syncedAt ? `Last synced ${ago(syncedAt)}` : null,
		pending > 0 ? `${plural(pending, 'change')} will be sent when back online` : null,
	].filter(Boolean);
	return (
		<View
			accessibilityLiveRegion="polite"
			style={[styles.banner, { borderColor: theme.warning }]}
		>
			<Icon name="offline" size={18} color={theme.warning} />
			<ThemedText type="small" style={styles.text}>
				{lines.join('\n')}
			</ThemedText>
		</View>
	);
}

const styles = StyleSheet.create({
	banner: {
		alignItems: 'center',
		borderBottomWidth: Rule,
		borderTopWidth: Rule,
		flexDirection: 'row',
		gap: Spacing.two,
		paddingVertical: Spacing.two + 2,
	},
	text: { flex: 1 },
});
