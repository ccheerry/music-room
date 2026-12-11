import type { ConfigContext, ExpoConfig } from 'expo/config';

// app.json holds the static config; this adds what depends on .env (never committed).
export default ({ config }: ConfigContext): ExpoConfig => {
	const base = config as ExpoConfig;
	const mapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
	const appId = base.android?.package ?? 'com.ccheerry.musicroom';
	return {
		...base,
		// OAuth redirect of the development build: Google <app id>:/oauthredirect.
		scheme: ['musicroom', appId],
		android: {
			...base.android,
			...(mapsKey ? { config: { googleMaps: { apiKey: mapsKey } } } : {}),
		},
	};
};
