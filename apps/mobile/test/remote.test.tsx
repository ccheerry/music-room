import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { VOLUME_STEP } from '@/features/devices/command-handler';
import { getSocket } from '@/realtime/socket';
import RemoteScreen from '../app/remote/[id]';

jest.mock('expo-router', () => ({
	router: { back: jest.fn() },
	Stack: { Screen: () => null },
	useLocalSearchParams: () => ({ id: '00000000-0000-4000-8000-0000000000d1', name: 'Phone' }),
}));
jest.mock('@/realtime/use-room', () => ({ useRoom: jest.fn() }));
jest.mock('@/realtime/socket', () => {
	const { create } = jest.requireActual('zustand');
	return { getSocket: jest.fn(), useSocketStatus: create(() => ({ status: 'online' })) };
});

type AckFn = (err: Error | null, ack?: unknown) => void;
const emit = jest.fn();
const ackOf = (call: number) => emit.mock.calls.at(call)![2] as AckFn;
const lastAck = () => ackOf(-1);
const lastCommand = () => emit.mock.calls.at(-1)![1];
const timeout = jest.fn(() => ({ emit }));
const connect = (connected: boolean) =>
	(getSocket as jest.Mock).mockReturnValue({ connected, timeout });

beforeEach(() => {
	emit.mockReset();
	timeout.mockClear();
	connect(true);
});

describe('RemoteScreen', () => {
	it('names its controls in full', async () => {
		await render(<RemoteScreen />);
		for (const name of ['Previous track', 'Next track', 'Lower volume', 'Raise volume'])
			expect(screen.getByRole('button', { name })).toBeOnTheScreen();
	});

	it('holds a command as pending until the server answers', async () => {
		await render(<RemoteScreen />);
		await fireEvent.press(screen.getByRole('button', { name: 'Next track' }));
		expect(lastCommand()).toEqual(expect.objectContaining({ action: 'next' }));
		expect(screen.getByRole('button', { name: 'Next track' })).toBeDisabled();
		await act(async () => lastAck()(null, { ok: true }));
		expect(screen.getByRole('button', { name: 'Next track' })).toBeEnabled();
	});

	it('says so when no answer comes back in time', async () => {
		await render(<RemoteScreen />);
		await fireEvent.press(screen.getByRole('button', { name: 'Play' }));
		expect(timeout).toHaveBeenCalledWith(5000);
		await act(async () => lastAck()(new Error('operation has timed out')));
		expect(screen.getByText('No answer from the device')).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled();
	});

	it('lets only the answer of the latest command settle it', async () => {
		await render(<RemoteScreen />);
		await fireEvent.press(screen.getByRole('button', { name: 'Next track' }));
		await fireEvent.press(screen.getByRole('button', { name: 'Previous track' }));
		await act(async () =>
			ackOf(0)(null, { ok: false, error: { code: 'X', message: 'Old failure' } }),
		);
		expect(screen.queryByText('Old failure')).toBeNull();
		expect(screen.getByRole('button', { name: 'Previous track' })).toBeDisabled();
		await act(async () => ackOf(1)(null, { ok: true }));
		expect(screen.getByRole('button', { name: 'Previous track' })).toBeEnabled();
	});

	it('refuses to queue a command while disconnected', async () => {
		connect(false);
		await render(<RemoteScreen />);
		await fireEvent.press(screen.getByRole('button', { name: 'Play' }));
		expect(emit).not.toHaveBeenCalled();
		expect(screen.getByText('Not connected')).toBeOnTheScreen();
		expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled();
	});

	it('shows a refused command', async () => {
		await render(<RemoteScreen />);
		await fireEvent.press(screen.getByRole('button', { name: 'Previous track' }));
		await act(async () =>
			lastAck()(null, {
				ok: false,
				error: { code: 'FORBIDDEN', message: 'You cannot control this device' },
			}),
		);
		expect(screen.getByText('You cannot control this device')).toBeOnTheScreen();
	});

	it('exposes the volume as an adjustable value', async () => {
		await render(<RemoteScreen />);
		const level = screen.getByRole('adjustable', { name: 'Volume' });
		expect(level).toHaveAccessibilityValue({ now: 100 });
		await fireEvent(level, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
		expect(lastCommand()).toEqual(
			expect.objectContaining({ action: 'volume', value: 1 - VOLUME_STEP }),
		);
	});
});
