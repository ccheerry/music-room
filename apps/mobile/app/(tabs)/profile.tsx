import type { Plan } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { getMe, logOut } from '@/api/auth';
import { Avatar } from '@/components/avatar';
import { ListRow } from '@/components/list-row';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { SettingsButton } from '@/components/settings-button';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { ProfileForm } from '@/features/profile/profile-form';

function Account({ name, email, plan }: { name?: string; email?: string; plan?: Plan }) {
	return (
		<>
			{name && (
				<View style={styles.identity}>
					<Avatar name={name} size={64} self />
					<View style={styles.names}>
						<ThemedText type="subtitle" numberOfLines={1}>
							{name}
						</ThemedText>
						{email && (
							<ThemedText themeColor="textSecondary" numberOfLines={1}>
								{email}
							</ThemedText>
						)}
					</View>
				</View>
			)}
			<Section grouped>
				<ListRow
					icon="star"
					title="Plan"
					subtitle={plan && (plan === 'PREMIUM' ? 'Premium' : 'Free')}
					onPress={() => router.push('/plan')}
				/>
				<ListRow icon="people" title="Friends" onPress={() => router.push('/friends')} />
				<ListRow icon="device" title="My devices" onPress={() => router.push('/devices')} />
				<ListRow
					icon="link"
					title="Linked accounts"
					onPress={() => router.push('/linked-accounts')}
				/>
				<ListRow
					icon="key"
					title="Change password"
					onPress={() => router.push('/change-password')}
				/>
				<ListRow icon="logout" title="Log out" destructive onPress={logOut} />
			</Section>
		</>
	);
}

export default function ProfileScreen() {
	const me = useQuery({ queryKey: ['me'], queryFn: getMe });
	if (!me.data) {
		return (
			<Screen title="Profile" action={<SettingsButton />}>
				<Account />
				<QueryStatus query={me} />
			</Screen>
		);
	}
	return (
		<ProfileForm
			me={me.data}
			title="Profile"
			action={<SettingsButton />}
			header={
				<Account name={me.data.displayName} email={me.data.email} plan={me.data.plan} />
			}
		/>
	);
}

const styles = StyleSheet.create({
	identity: { alignItems: 'center', flexDirection: 'row', gap: Spacing.three },
	names: { flex: 1 },
});
