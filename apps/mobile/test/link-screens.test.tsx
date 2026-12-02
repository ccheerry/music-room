import { fireEvent, render, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import ForgotPasswordScreen from '../app/forgot-password';
import ResetScreen from '../app/reset';

jest.mock('expo-router', () => ({
	router: { replace: jest.fn(), push: jest.fn() },
	useLocalSearchParams: jest.fn(),
}));

const respond = (status: number, body: unknown = null) =>
	jest.fn().mockResolvedValue({ status, json: async () => body });

const sentBody = (fetchMock: jest.Mock) => JSON.parse(fetchMock.mock.calls[0][1].body);

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(useLocalSearchParams).mockReturnValue({});
});

describe('ForgotPasswordScreen', () => {
	it('asks for a code once the mail is requested', async () => {
		const fetchMock = respond(204);
		globalThis.fetch = fetchMock;
		await render(<ForgotPasswordScreen />);

		await fireEvent.changeText(screen.getByLabelText('Email'), 'Ana@Test.local');
		await fireEvent.press(screen.getByText('Send a code'));

		expect(sentBody(fetchMock)).toEqual({ email: 'ana@test.local' });
		expect(router.push).toHaveBeenCalledWith({
			pathname: '/reset',
			params: { email: 'ana@test.local' },
		});
	});
});

describe('ResetScreen', () => {
	async function submit(code: string, password: string) {
		await fireEvent.changeText(screen.getByLabelText('Code'), code);
		await fireEvent.changeText(screen.getByLabelText('New password'), password);
		await fireEvent.press(screen.getByText('Set password'));
	}

	it('sends the address, the code and the new password, then offers to log in', async () => {
		jest.mocked(useLocalSearchParams).mockReturnValue({ email: 'ana@test.local' });
		const fetchMock = respond(204);
		globalThis.fetch = fetchMock;
		await render(<ResetScreen />);

		await submit('048213', 'newpass99');

		expect(await screen.findByText('Your password has been changed.')).toBeOnTheScreen();
		const [url] = fetchMock.mock.calls[0];
		expect(url).toMatch(/\/auth\/reset-password$/);
		expect(sentBody(fetchMock)).toEqual({
			email: 'ana@test.local',
			code: '048213',
			password: 'newpass99',
		});
		await fireEvent.press(screen.getByText('Log in'));
		expect(router.replace).toHaveBeenCalledWith('/log-in');
	});

	it('is filled in when opened from the link in the mail', async () => {
		jest.mocked(useLocalSearchParams).mockReturnValue({
			email: 'ana@test.local',
			code: '731905',
		});
		await render(<ResetScreen />);

		expect(screen.getByLabelText('Email').props.value).toBe('ana@test.local');
		expect(screen.getByLabelText('Code').props.value).toBe('731905');
	});

	it('checks the code format before calling the API', async () => {
		const fetchMock = respond(204);
		globalThis.fetch = fetchMock;
		await render(<ResetScreen />);

		await fireEvent.changeText(screen.getByLabelText('Email'), 'ana@test.local');
		await submit('12a', 'newpass99');

		expect(await screen.findByText('Enter the 6-digit code')).toBeOnTheScreen();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('explains a wrong or expired code', async () => {
		jest.mocked(useLocalSearchParams).mockReturnValue({ email: 'ana@test.local' });
		globalThis.fetch = respond(400, { error: { code: 'INVALID_TOKEN', message: 'x' } });
		await render(<ResetScreen />);

		await submit('000000', 'newpass99');

		expect(
			await screen.findByText('Wrong or expired code. Check the latest mail or ask again.'),
		).toBeOnTheScreen();
	});
});
