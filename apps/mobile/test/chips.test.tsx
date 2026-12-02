import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Chips } from '@/components/chips';

describe('Chips', () => {
	it('gives a pressable chip a touch target of at least 48', async () => {
		await render(<Chips values={['Rock']} onPress={jest.fn()} />);
		const chip = screen.getByRole('button');
		const { minHeight } = StyleSheet.flatten(chip.props.style);
		const slop = chip.props.hitSlop;
		const vertical = typeof slop === 'number' ? 2 * slop : slop.top + slop.bottom;
		expect(minHeight + vertical).toBeGreaterThanOrEqual(48);
	});

	it('is not a button when read-only', async () => {
		await render(<Chips values={['Rock']} />);
		expect(screen.getByText('Rock')).toBeOnTheScreen();
		expect(screen.queryByRole('button')).toBeNull();
	});
});
