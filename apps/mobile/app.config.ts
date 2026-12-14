import type { ConfigContext, ExpoConfig } from 'expo/config';
import { AndroidConfig, withAndroidManifest } from 'expo/config-plugins';

const SCAN = 'android.permission.BLUETOOTH_SCAN';

// react-native-ble-plx's own manifest marks BLUETOOTH_SCAN neverForLocation, which makes
// Android drop beacon advertisements from scan results: strip the flag at merge time.
const withBeaconScan = (config: ExpoConfig) =>
	withAndroidManifest(config, (mod) => {
		const manifest = mod.modResults.manifest;
		AndroidConfig.Manifest.ensureToolsAvailable(mod.modResults);
		manifest['uses-permission'] = [
			...(manifest['uses-permission'] ?? []).filter((p) => p.$['android:name'] !== SCAN),
			{ $: { 'android:name': SCAN, 'tools:remove': 'android:usesPermissionFlags' } },
		] as (typeof manifest)['uses-permission'];
		return mod;
	});

// app.json holds the static config; this adds what depends on .env (never committed).
export default ({ config }: ConfigContext): ExpoConfig => {
	const base = config as ExpoConfig;
	const mapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
	const appId = base.android?.package ?? 'com.ccheerry.musicroom';
	return withBeaconScan({
		...base,
		// OAuth redirect of the development build: Google <app id>:/oauthredirect.
		scheme: ['musicroom', appId],
		android: {
			...base.android,
			...(mapsKey ? { config: { googleMaps: { apiKey: mapsKey } } } : {}),
		},
	});
};
