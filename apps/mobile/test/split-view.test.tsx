import { render, renderHook, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { SplitView, useSplit } from '@/components/split-view';

const mockDimensions = jest.fn();
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
	__esModule: true,
	default: () => mockDimensions(),
}));

const width = (w: number) =>
	mockDimensions.mockReturnValue({ width: w, height: 900, scale: 1, fontScale: 1 });

describe('split layout', () => {
	it('splits only on wide windows', async () => {
		width(768);
		expect((await renderHook(useSplit)).result.current).toBe(false);
		width(1440);
		expect((await renderHook(useSplit)).result.current).toBe(true);
	});

	it('shows a hint until an item is picked, then the item', async () => {
		const list = <Text>List</Text>;
		const view = await render(<SplitView list={list} detail={null} placeholder="Pick one" />);
		expect(screen.getByText('List')).toBeOnTheScreen();
		expect(screen.getByText('Pick one')).toBeOnTheScreen();
		await view.rerender(
			<SplitView list={list} detail={<Text>Item</Text>} placeholder="Pick one" />,
		);
		expect(screen.getByText('Item')).toBeOnTheScreen();
		expect(screen.queryByText('Pick one')).toBeNull();
	});
});
