import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import CheckInboxScreen from '../app/check-inbox';

jest.mock('expo-router', () => ({
	router: { replace: jest.fn() },
	useLocalSearchParams: jest.fn(),
}));

const respond = (status: number, body: unknown = null) =>
	jest.fn().mockResolvedValue({ status, json: async () => body });

async function confirm(code: string) {
	await fireEvent.changeText(screen.getByLabelText('Code'), code);
	await fireEvent.press(screen.getByText('Confirm'));
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(useLocalSearchParams).mockReturnValue({ email: 'ana@test.local' });
});

describe('CheckInboxScreen', () => {
	it('checks the code format before calling the API', async () => {
		const fetchMock = respond(204);
		globalThis.fetch = fetchMock;
		await render(<CheckInboxScreen />);

		await confirm('12a');

		expect(await screen.findByText('Enter the 6-digit code')).toBeOnTheScreen();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('sends the address with the code, then offers to log in', async () => {
		const fetchMock = respond(204);
		globalThis.fetch = fetchMock;
		await render(<CheckInboxScreen />);

		await confirm('048213');

		expect(await screen.findByText('Your email is confirmed.')).toBeOnTheScreen();
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toMatch(/\/auth\/verify-email$/);
		expect(JSON.parse(init.body)).toEqual({ email: 'ana@test.local', code: '048213' });

		await fireEvent.press(screen.getByText('Log in'));
		expect(router.replace).toHaveBeenCalledWith('/log-in');
	});

	it('explains a wrong or expired code', async () => {
		globalThis.fetch = respond(400, { error: { code: 'INVALID_TOKEN', message: 'x' } });
		await render(<CheckInboxScreen />);

		await confirm('000000');

		expect(
			await screen.findByText(
				'Wrong or expired code. Check the latest mail or send a new one.',
			),
		).toBeOnTheScreen();
	});
});
