import { router } from 'expo-router';

import { IconButton } from '@/components/icon-button';

export function SettingsButton() {
	return <IconButton icon="settings" label="Settings" onPress={() => router.push('/settings')} />;
}
