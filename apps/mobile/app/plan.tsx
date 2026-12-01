import type { PlanOffer } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { errorMessage } from '@/api/errors';
import { changePlan, getPlans } from '@/api/plans';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

function OfferCard({
	offer,
	current,
	busy,
	onPick,
}: {
	offer: PlanOffer;
	current: boolean;
	busy: boolean;
	onPick: () => void;
}) {
	const theme = useTheme();
	return (
		<View
			accessibilityLabel={`${offer.name} offer${current ? ', current' : ''}`}
			style={[
				styles.card,
				{
					backgroundColor: theme.backgroundElement,
					borderColor: current ? theme.accent : 'transparent',
				},
			]}
		>
			<View style={styles.head}>
				<ThemedText type="subtitle" style={styles.name}>
					{offer.name}
				</ThemedText>
				<ThemedText type="smallBold" themeColor="textSecondary">
					{offer.price}
				</ThemedText>
			</View>
			{offer.features.map((feature) => (
				<View key={feature} style={styles.feature}>
					<Icon name="check" size={16} color={theme.accent} />
					<ThemedText type="small" style={styles.name}>
						{feature}
					</ThemedText>
				</View>
			))}
			{current ? (
				<ThemedText type="smallBold" themeColor="accent">
					Your plan
				</ThemedText>
			) : (
				<Button
					label={offer.plan === 'PREMIUM' ? 'Switch to Premium' : 'Switch to Free'}
					variant={offer.plan === 'PREMIUM' ? 'primary' : 'secondary'}
					disabled={busy}
					onPress={onPick}
				/>
			)}
		</View>
	);
}

// Compares the offers and switches between them. Opened from Profile, or as the paywall when
// the server refuses a paid feature (`reason` is its message).
export default function PlanScreen() {
	const { reason } = useLocalSearchParams<{ reason?: string }>();
	const plans = useQuery({ queryKey: ['plans'], queryFn: getPlans });
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const pick = async (offer: PlanOffer) => {
		setError(null);
		setBusy(true);
		try {
			await changePlan(offer.plan);
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Screen>
			{reason ? (
				<View style={styles.reason}>
					<Icon name="star" size={20} />
					<ThemedText type="smallBold" style={styles.name}>
						{reason}
					</ThemedText>
				</View>
			) : null}
			<QueryStatus query={plans} />
			{plans.data?.offers.map((offer) => (
				<OfferCard
					key={offer.plan}
					offer={offer}
					current={offer.plan === plans.data.current}
					busy={busy}
					onPick={() => pick(offer)}
				/>
			))}
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			<ThemedText type="small" themeColor="textSecondary">
				Demo checkout: switching takes effect at once and nothing is charged. Going back to
				Free keeps your playlists and events.
			</ThemedText>
		</Screen>
	);
}

const styles = StyleSheet.create({
	card: {
		borderRadius: Radius.large,
		borderWidth: 2,
		gap: Spacing.two,
		padding: Spacing.three,
	},
	head: { alignItems: 'baseline', flexDirection: 'row', gap: Spacing.two },
	name: { flex: 1 },
	feature: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two },
	reason: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two },
});
