import { fireEvent, render, screen } from '@testing-library/react-native';

import SettingsScreen from '../app/settings';
import { queryClient } from '@/api/query-client';
import { useSession } from '@/stores/session';
import { DEFAULT_API_URL, isExposedHttp, useSettings } from '@/stores/settings';

const respond = (status: number, body: unknown) =>
	jest.fn().mockResolvedValue({ status, json: async () => body });

beforeEach(async () => {
	useSettings.getState().resetApiUrl();
	await useSession.getState().signOut();
});

afterEach(() => {
	jest.restoreAllMocks();
});

describe('SettingsScreen', () => {
	it('starts with the stored address', async () => {
		await render(<SettingsScreen />);
		expect(screen.getByLabelText('Backend address').props.value).toBe(DEFAULT_API_URL);
	});

	it('reports a healthy backend on Test', async () => {
		const fetchMock = respond(200, { status: 'ok', db: 'ok' });
		globalThis.fetch = fetchMock;
		await render(<SettingsScreen />);

		await fireEvent.changeText(
			screen.getByLabelText('Backend address'),
			'http://10.0.0.5:3000/',
		);
		await fireEvent.press(screen.getByText('Test'));

		expect(await screen.findByText('API ok')).toBeOnTheScreen();
		expect(fetchMock.mock.calls[0][0]).toBe('http://10.0.0.5:3000/api/v1/health');
	});

	it('distinguishes a down database from an unreachable API', async () => {
		globalThis.fetch = respond(503, { status: 'ok', db: 'down' });
		await render(<SettingsScreen />);
		await fireEvent.press(screen.getByText('Test'));
		expect(await screen.findByText('API up, database down')).toBeOnTheScreen();

		globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
		await fireEvent.press(screen.getByText('Test'));
		expect(await screen.findByText('API unreachable')).toBeOnTheScreen();
	});

	it('saves a valid address without the trailing slash', async () => {
		await render(<SettingsScreen />);
		await fireEvent.changeText(
			screen.getByLabelText('Backend address'),
			' http://10.0.0.5:3000/ ',
		);
		await fireEvent.press(screen.getByText('Save'));

		expect(useSettings.getState().apiUrl).toBe('http://10.0.0.5:3000');
		expect(screen.getByText('Saved')).toBeOnTheScreen();
	});

	it('refuses an invalid address', async () => {
		await render(<SettingsScreen />);
		await fireEvent.changeText(screen.getByLabelText('Backend address'), 'localhost:3000');

		expect(screen.getByText('Enter an http:// or https:// address')).toBeOnTheScreen();
		await fireEvent.press(screen.getByText('Save'));
		expect(useSettings.getState().apiUrl).toBe(DEFAULT_API_URL);
	});

	it('resets to the default address', async () => {
		useSettings.getState().setApiUrl('http://10.0.0.5:3000');
		await render(<SettingsScreen />);
		await fireEvent.press(screen.getByText('Reset'));

		expect(useSettings.getState().apiUrl).toBe(DEFAULT_API_URL);
		expect(screen.getByLabelText('Backend address').props.value).toBe(DEFAULT_API_URL);
	});
});

describe('changing the server', () => {
	const signIn = () =>
		useSession.getState().signIn({ accessToken: 'a', refreshToken: 'r1', expiresIn: 900 });

	it('signs out and revokes the session at the previous server', async () => {
		const fetchMock = respond(204, null);
		globalThis.fetch = fetchMock;
		await signIn();
		queryClient.setQueryData(['me'], { email: 'a@b.co' });
		await render(<SettingsScreen />);
		await fireEvent.changeText(
			screen.getByLabelText('Backend address'),
			'https://music.example.com',
		);
		expect(
			screen.getByText('Saving a new address signs you out of this one.'),
		).toBeOnTheScreen();
		await fireEvent.press(screen.getByText('Save'));

		expect(await screen.findByText('Saved, signed out')).toBeOnTheScreen();
		expect(useSession.getState().status).toBe('signedOut');
		expect(useSession.getState().refreshToken).toBeNull();
		expect(queryClient.getQueryData(['me'])).toBeUndefined();
		expect(useSettings.getState().apiUrl).toBe('https://music.example.com');
		// The token only ever goes to the server that issued it.
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe(`${DEFAULT_API_URL}/api/v1/auth/logout`);
		expect(JSON.parse(init.body)).toEqual({ refreshToken: 'r1' });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('keeps the session when the address does not change', async () => {
		globalThis.fetch = jest.fn();
		await signIn();
		await render(<SettingsScreen />);
		await fireEvent.press(screen.getByText('Save'));
		expect(useSession.getState().status).toBe('signedIn');
		expect(globalThis.fetch).not.toHaveBeenCalled();
	});

	it('warns about plain http outside the local network', async () => {
		await render(<SettingsScreen />);
		await fireEvent.changeText(
			screen.getByLabelText('Backend address'),
			'http://music.example.com',
		);
		expect(screen.getByText(/Not encrypted/)).toBeOnTheScreen();
		await fireEvent.changeText(
			screen.getByLabelText('Backend address'),
			'http://192.168.1.4:3000',
		);
		expect(screen.queryByText(/Not encrypted/)).toBeNull();
	});
});

describe('isExposedHttp', () => {
	it('flags plain http to a public host only', () => {
		expect(isExposedHttp('http://music.example.com')).toBe(true);
		expect(isExposedHttp('http://8.8.8.8:3000')).toBe(true);
		expect(isExposedHttp('http://172.32.0.1')).toBe(true);
		expect(isExposedHttp('https://music.example.com')).toBe(false);
		for (const host of [
			'localhost',
			'127.0.0.1',
			'10.0.2.2',
			'192.168.1.10',
			'172.20.0.3',
			'box.local',
			'[::1]',
		])
			expect(isExposedHttp(`http://${host}:3000`)).toBe(false);
	});
});
