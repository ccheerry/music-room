import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { SocialSignIn } from '@/features/social/social-sign-in';
import { useTheme } from '@/hooks/use-theme';

import MARK from '../assets/images/mark.png';

const FEATURES: { icon: IconName; title: string; text: string }[] = [
	{ icon: 'vote', title: 'Vote the next track', text: 'The most voted song plays next.' },
	{ icon: 'playlists', title: 'Edit playlists together', text: 'Changes appear for everyone.' },
	{ icon: 'control', title: 'Share control', text: 'Let friends run the music.' },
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
				{ paddingTop: insets.top + 72, paddingBottom: insets.bottom + Spacing.four },
			]}
		>
			<View style={styles.brand}>
				<Image source={MARK} style={styles.mark} accessible={false} />
				<ThemedText type="largeTitle" accessibilityRole="header">
					Music Room
				</ThemedText>
			</View>
			<View style={styles.features}>
				{FEATURES.map((f) => (
					<View key={f.title} style={styles.feature}>
						<Icon name={f.icon} size={26} color={theme.textSecondary} />
						<View style={styles.featureText}>
							<ThemedText type="headline">{f.title}</ThemedText>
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
	brand: { gap: Spacing.three },
	mark: { borderRadius: 16, height: 72, width: 72 },
	features: { gap: Spacing.four },
	feature: { alignItems: 'center', flexDirection: 'row', gap: Spacing.three },
	featureText: { flex: 1, gap: 2 },
	actions: { gap: Spacing.two + 4 },
});
