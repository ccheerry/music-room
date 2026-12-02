import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface QueryLike {
	isLoading: boolean;
	isError: boolean;
	error: unknown;
	// Offline with nothing cached: the query waits for the connection.
	isPaused?: boolean;
	isPending?: boolean;
}

interface QueryStatusProps {
	query: QueryLike;
	isEmpty?: boolean;
	emptyText?: string;
	// Next step offered under the empty text, e.g. create the first item.
	emptyAction?: { label: string; onPress: () => void };
}

// Loading, error and empty states of one query, the same on every screen.
export function QueryStatus({ query, isEmpty, emptyText, emptyAction }: QueryStatusProps) {
	const theme = useTheme();
	if (query.isLoading)
		return (
			<View style={styles.box}>
				<ActivityIndicator accessibilityLabel="Loading" color={theme.accent} />
			</View>
		);
	if (query.isPaused && query.isPending)
		return (
			<ThemedText themeColor="textSecondary" style={styles.text}>
				Offline. This was not loaded on this device yet; it appears once back online.
			</ThemedText>
		);
	if (query.isError)
		return (
			<ThemedText themeColor="danger" style={styles.text}>
				{errorMessage(query.error)}
			</ThemedText>
		);
	if (isEmpty && emptyText && emptyAction)
		return (
			<View style={styles.empty}>
				<ThemedText themeColor="textSecondary" style={styles.emptyText}>
					{emptyText}
				</ThemedText>
				<Button variant="plain" label={emptyAction.label} onPress={emptyAction.onPress} />
			</View>
		);
	if (isEmpty && emptyText)
		return (
			<ThemedText themeColor="textSecondary" style={styles.text}>
				{emptyText}
			</ThemedText>
		);
	return null;
}

const styles = StyleSheet.create({
	box: { alignItems: 'center', paddingVertical: Spacing.four },
	text: { paddingVertical: Spacing.four, textAlign: 'center' },
	empty: { alignItems: 'center', gap: Spacing.one, paddingTop: Spacing.four },
	emptyText: { textAlign: 'center' },
});
