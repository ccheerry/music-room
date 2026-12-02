import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing } from '@/constants/theme';
import { SocialSignIn } from '@/features/social/social-sign-in';
import { useTheme } from '@/hooks/use-theme';

const FEATURES: { key: string; title: string; text: string }[] = [
	{ key: 'Vote', title: 'Vote the next track', text: 'The most voted song plays next.' },
	{ key: 'Edit', title: 'Edit playlists together', text: 'Changes appear for everyone.' },
	{ key: 'Lend', title: 'Share control', text: 'Let friends run the music.' },
];

export default function WelcomeScreen() {
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	return (
		<ScrollView
			style={{ backgroundColor: theme.background }}
			contentInsetAdjustmentBehavior="never"
			contentContainerStyle={[
				styles.page,
				{ paddingTop: insets.top + 96, paddingBottom: insets.bottom + Spacing.four },
			]}
		>
			<View style={styles.brand}>
				<ThemedText type="display" accessibilityRole="header">
					Music Room
				</ThemedText>
				<ThemedText themeColor="textSecondary">
					The people in the room decide what plays next.
				</ThemedText>
			</View>
			<View style={[styles.features, { borderColor: theme.text }]}>
				{FEATURES.map((f, i) => (
					<View
						key={f.title}
						style={[
							styles.feature,
							i > 0 && { borderTopColor: theme.separator, borderTopWidth: Rule },
						]}
					>
						<ThemedText type="label" themeColor="textSecondary" style={styles.key}>
							{f.key}
						</ThemedText>
						<View style={styles.featureText}>
							<ThemedText type="defaultBold">{f.title}</ThemedText>
							<ThemedText themeColor="textSecondary">{f.text}</ThemedText>
						</View>
					</View>
				))}
			</View>
			<View style={styles.actions}>
				<Button label="Log in" onPress={() => router.push('/log-in')} />
				<Button
					label="Create an account"
					variant="secondary"
					onPress={() => router.push('/sign-up')}
				/>
				<SocialSignIn />
			</View>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	page: {
		alignSelf: 'center',
		flexGrow: 1,
		gap: Spacing.five,
		justifyContent: 'space-between',
		maxWidth: 560,
		paddingHorizontal: Spacing.four,
		width: '100%',
	},
	brand: { gap: Spacing.two },
	features: { borderTopWidth: Rule },
	feature: {
		alignItems: 'baseline',
		flexDirection: 'row',
		gap: Spacing.three,
		paddingVertical: Spacing.three,
	},
	featureText: { flex: 1, gap: 2 },
	key: { width: 56 },
	actions: { gap: Spacing.two + 4 },
});
