import { DEFAULT_API_URL, defaultApiUrl, useSettings } from '@/stores/settings';

describe('defaultApiUrl', () => {
	it('prefers the address set in the environment', () => {
		expect(
			defaultApiUrl({
				envUrl: 'https://api.test',
				hostUri: '10.0.0.5:8081',
				webHost: undefined,
			}),
		).toBe('https://api.test');
	});

	it('reaches the API on the machine serving the bundle', () => {
		expect(defaultApiUrl({ envUrl: '', hostUri: '10.0.0.5:8081', webHost: undefined })).toBe(
			'http://10.0.0.5:3000',
		);
	});

	it('uses the page host in a browser', () => {
		expect(defaultApiUrl({ envUrl: undefined, hostUri: undefined, webHost: 'localhost' })).toBe(
			'http://localhost:3000',
		);
	});

	it('falls back to localhost without a host', () => {
		expect(defaultApiUrl({ envUrl: undefined, hostUri: undefined, webHost: undefined })).toBe(
			'http://localhost:3000',
		);
	});
});

describe('settings persistence', () => {
	const { partialize, migrate } = useSettings.persist.getOptions();

	it('stores the address only when it overrides the default', () => {
		const state = useSettings.getState();
		expect(partialize!({ ...state, apiUrl: DEFAULT_API_URL })).not.toHaveProperty('apiUrl');
		expect(partialize!({ ...state, apiUrl: 'http://10.0.0.9:3000' })).toHaveProperty(
			'apiUrl',
			'http://10.0.0.9:3000',
		);
	});

	it('drops the address saved by earlier versions', async () => {
		const migrated = await migrate!(
			{ apiUrl: 'http://192.168.1.46:3000', nearbyEvents: true },
			0,
		);
		expect(migrated).toEqual({ nearbyEvents: true });
	});
});
