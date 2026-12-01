import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { queryClient } from '@/api/query-client';
import { SettingsButton } from '@/components/settings-button';
import { Colors } from '@/constants/theme';
import { startOffline } from '@/features/offline/start';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { startSocket } from '@/realtime/socket';
import { useSession } from '@/stores/session';
import { wipeOnSignOut } from '@/stores/wipe-on-sign-out';

const settingsButton = () => <SettingsButton />;

// Navigation chrome (headers, tab bar, screen ground) painted from the app palette.
function useNavigationTheme() {
	const dark = useColorScheme() === 'dark';
	return useMemo(() => {
		const base = dark ? DarkTheme : DefaultTheme;
		const c = Colors[dark ? 'dark' : 'light'];
		return {
			dark,
			theme: {
				...base,
				colors: {
					...base.colors,
					primary: c.accent,
					background: c.background,
					card: c.background,
					text: c.text,
					border: c.separator,
				},
			},
		};
	}, [dark]);
}

export default function RootLayout() {
	const { dark, theme } = useNavigationTheme();
	// On tablets the body is a centred column: the title follows it.
	const wide = useWindowDimensions().width >= 600;
	const status = useSession((s) => s.status);
	const [cacheReady, setCacheReady] = useState(false);

	useEffect(() => {
		useSession.getState().restore();
		startSocket();
		const stopOffline = startOffline(() => setCacheReady(true));
		const stopWipe = wipeOnSignOut();
		return () => {
			stopOffline();
			stopWipe();
		};
	}, []);

	if (status === 'loading' || !cacheReady) return null;
	const signedIn = status === 'signedIn';

	return (
		<GestureHandlerRootView style={StyleSheet.absoluteFill}>
			<QueryClientProvider client={queryClient}>
				<ThemeProvider value={theme}>
					<StatusBar style={dark ? 'light' : 'dark'} />
					<Stack
						screenOptions={{
							headerShadowVisible: false,
							headerBackButtonDisplayMode: 'minimal',
							headerTitleStyle: { fontWeight: '600' },
							headerTitleAlign: wide ? 'center' : undefined,
						}}
					>
						{/* Explicit targets: the default picks the first free route by file name. */}
						<Stack.Protected guard={signedIn} redirectTo="/welcome">
							<Stack.Screen name="(tabs)" options={{ headerShown: false }} />
							<Stack.Screen name="user/[id]" options={{ title: 'Profile' }} />
							<Stack.Screen name="friends" options={{ title: 'Friends' }} />
							<Stack.Screen name="devices" options={{ title: 'My devices' }} />
							<Stack.Screen name="device/[id]" options={{ title: 'Device' }} />
							<Stack.Screen name="remote/[id]" options={{ title: 'Remote' }} />
							<Stack.Screen name="event/new" options={{ title: 'New event' }} />
							<Stack.Screen name="event/[id]/index" options={{ title: 'Event' }} />
							<Stack.Screen
								name="event/[id]/edit"
								options={{ title: 'Edit event' }}
							/>
							<Stack.Screen
								name="event/[id]/suggest"
								options={{ title: 'Suggest a track' }}
							/>
							<Stack.Screen name="event/[id]/invite" options={{ title: 'Invite' }} />
							<Stack.Screen name="playlist/new" options={{ title: 'New playlist' }} />
							<Stack.Screen
								name="playlist/[id]/index"
								options={{ title: 'Playlist' }}
							/>
							<Stack.Screen
								name="playlist/[id]/add"
								options={{ title: 'Add a track' }}
							/>
							<Stack.Screen
								name="playlist/[id]/members"
								options={{ title: 'Members' }}
							/>
							<Stack.Screen
								name="change-password"
								options={{ title: 'Change password' }}
							/>
							<Stack.Screen
								name="linked-accounts"
								options={{ title: 'Linked accounts' }}
							/>
							<Stack.Screen
								name="plan"
								options={{ title: 'Plan', presentation: 'modal' }}
							/>
						</Stack.Protected>
						<Stack.Protected guard={!signedIn} redirectTo="/">
							<Stack.Screen
								name="welcome"
								options={{
									title: '',
									headerTransparent: true,
									headerRight: settingsButton,
								}}
							/>
							<Stack.Screen
								name="log-in"
								options={{ headerRight: settingsButton, title: 'Log in' }}
							/>
							<Stack.Screen
								name="sign-up"
								options={{
									headerRight: settingsButton,
									title: 'Create an account',
								}}
							/>
							<Stack.Screen
								name="check-inbox"
								options={{ headerRight: settingsButton, title: 'Check your inbox' }}
							/>
							<Stack.Screen
								name="forgot-password"
								options={{ headerRight: settingsButton, title: 'Forgot password' }}
							/>
							<Stack.Screen
								name="account-exists"
								options={{ headerRight: settingsButton, title: 'Account exists' }}
							/>
						</Stack.Protected>
						<Stack.Screen name="settings" options={{ title: 'Settings' }} />
						<Stack.Screen name="verify" options={{ title: 'Confirm email' }} />
						<Stack.Screen name="reset" options={{ title: 'New password' }} />
					</Stack>
				</ThemeProvider>
			</QueryClientProvider>
		</GestureHandlerRootView>
	);
}
