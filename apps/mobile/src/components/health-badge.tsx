import { StyleSheet, View } from 'react-native';

import type { HealthStatus } from '@/api/client';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const LABELS: Record<HealthStatus, string> = {
	ok: 'API ok',
	'db-down': 'API up, database down',
	unreachable: 'API unreachable',
};

export function HealthBadge({ status }: { status: HealthStatus | 'checking' }) {
	const theme = useTheme();
	if (status === 'checking') return <ThemedText themeColor="textSecondary">Checking…</ThemedText>;
	const color = status === 'ok' ? 'success' : 'danger';
	return (
		<View style={styles.row}>
			<View style={[styles.dot, { backgroundColor: theme[color] }]} />
			<ThemedText themeColor={color}>{LABELS[status]}</ThemedText>
		</View>
	);
}

const styles = StyleSheet.create({
	row: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two },
	dot: { borderRadius: 4, height: 8, width: 8 },
});
