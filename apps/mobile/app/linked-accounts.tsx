import type { Provider } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getMe } from '@/api/auth';
import { errorMessage } from '@/api/errors';
import { linkProvider, unlinkProvider } from '@/api/social';
import { Button } from '@/components/button';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { socialEnabled } from '@/features/social/config';
import { ProviderButton } from '@/features/social/provider-buttons';

const PROVIDERS: { provider: Provider; name: string }[] = [
	{ provider: 'google', name: 'Google' },
	{ provider: 'facebook', name: 'Facebook' },
];

export default function LinkedAccountsScreen() {
	const theme = useTheme();
	const me = useQuery({ queryKey: ['me'], queryFn: getMe });
	const [error, setError] = useState<string | null>(null);

	const run = async (action: () => Promise<void>) => {
		setError(null);
		try {
			await action();
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	if (!me.data) {
		return (
			<Screen>
				<QueryStatus query={me} />
			</Screen>
		);
	}

	return (
		<Screen>
			<ThemedText themeColor="textSecondary">
				Log in with any linked account. Password: {me.data.hasPassword ? 'set' : 'not set'}
			</ThemedText>
			{PROVIDERS.map(({ provider, name }) => {
				const linked = me.data.providers.includes(provider);
				return (
					<View
						key={provider}
						style={[styles.card, { backgroundColor: theme.backgroundElement }]}
					>
						<ThemedText type="headline">
							{name}: {linked ? 'linked' : 'not linked'}
						</ThemedText>
						{linked ? (
							<Button
								label={`Unlink ${name}`}
								variant="danger"
								onPress={() => run(() => unlinkProvider(provider))}
							/>
						) : socialEnabled[provider] ? (
							<ProviderButton
								provider={provider}
								label={`Link ${name}`}
								onToken={(token) => run(() => linkProvider(provider, token))}
							/>
						) : (
							<ThemedText type="small" themeColor="textSecondary">
								Not configured on this build
							</ThemedText>
						)}
					</View>
				);
			})}
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
		</Screen>
	);
}

const styles = StyleSheet.create({
	card: { borderRadius: Radius.large, gap: Spacing.three - 4, padding: Spacing.three },
});
