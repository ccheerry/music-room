import { Tabs } from 'expo-router';
import { BottomTabBar } from 'expo-router/tabs';
import { useContext } from 'react';
import {
	type ColorValue,
	Platform,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icon';
import { useBeaconScan } from '@/features/beacons/use-beacon-scan';
import { useDeviceAgent } from '@/features/devices/use-device-agent';
import { MiniPlayer } from '@/features/player/mini-player';
import { useTheme } from '@/hooks/use-theme';

// Material medium width: from here a side rail replaces the bottom bar.
const RAIL_MIN_WIDTH = 600;
// Tab labels follow the system text size up to this factor so five tabs still fit.
const LABEL_MAX_SCALE = 1.4;
// iOS tab bars keep a fixed size and show the long-press large content viewer instead.
const LABEL_SCALES = Platform.OS !== 'ios';

const tabIcon =
	(name: IconName) =>
	({ color }: { color: ColorValue }) => <Icon name={name} size={24} color={color} />;

const tabLabel = ({ color, children }: { color: ColorValue; children: string }) => (
	<Text
		allowFontScaling={LABEL_SCALES}
		maxFontSizeMultiplier={LABEL_MAX_SCALE}
		numberOfLines={1}
		style={[styles.label, { color }]}
	>
		{children}
	</Text>
);

// Top-level sections; each screen draws its own large title, so there is no header.
export default function TabsLayout() {
	useDeviceAgent();
	useBeaconScan();
	const theme = useTheme();
	const rail = useWindowDimensions().width >= RAIL_MIN_WIDTH;
	const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
	return (
		<View style={[styles.fill, { backgroundColor: theme.background }]}>
			<Tabs
				tabBar={(props) =>
					rail ? (
						<BottomTabBar {...props} />
					) : (
						<>
							<MiniPlayer />
							<BottomTabBar {...props} />
						</>
					)
				}
				screenOptions={{
					headerShown: false,
					tabBarPosition: rail ? 'left' : 'bottom',
					tabBarVariant: rail ? 'material' : 'uikit',
					tabBarLabelPosition: 'below-icon',
					tabBarActiveTintColor: theme.accent,
					tabBarActiveBackgroundColor: 'transparent',
					tabBarInactiveTintColor: theme.textSecondary,
					tabBarLabel: tabLabel,
					tabBarStyle: {
						backgroundColor: theme.background,
						borderTopWidth: rail ? 0 : 1,
						borderRightWidth: rail ? 1 : 0,
						borderTopColor: theme.separator,
						borderRightColor: theme.separator,
					},
				}}
			>
				<Tabs.Screen
					name="index"
					options={{ title: 'Events', tabBarIcon: tabIcon('events') }}
				/>
				<Tabs.Screen
					name="playlists"
					options={{ title: 'Playlists', tabBarIcon: tabIcon('playlists') }}
				/>
				<Tabs.Screen
					name="search"
					options={{ title: 'Search', tabBarIcon: tabIcon('search') }}
				/>
				<Tabs.Screen
					name="control"
					options={{ title: 'Control', tabBarIcon: tabIcon('control') }}
				/>
				<Tabs.Screen
					name="profile"
					options={{ title: 'Profile', tabBarIcon: tabIcon('profile') }}
				/>
			</Tabs>
			{rail && (
				<View style={{ paddingBottom: bottomInset }}>
					<MiniPlayer />
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	fill: { flex: 1 },
	label: {
		fontSize: 10,
		fontWeight: '600',
		letterSpacing: 1,
		textAlign: 'center',
		textTransform: 'uppercase',
	},
});
