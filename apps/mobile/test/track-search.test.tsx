import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { searchTracks } from '@/api/catalog';
import { TrackSearch } from '@/features/catalog/track-search';

jest.mock('@/api/catalog', () => ({ searchTracks: jest.fn() }));

const TRACK = {
	id: '3135556',
	title: 'Harder, Better, Faster, Stronger',
	artist: 'Daft Punk',
	album: 'Discovery',
	durationS: 224,
	coverUrl: null,
	previewUrl: null,
};

async function search(onPick: jest.Mock) {
	jest.mocked(searchTracks).mockResolvedValue({ items: [TRACK] } as never);
	await render(
		<QueryClientProvider
			client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}
		>
			<TrackSearch onPick={onPick} actionLabel="Add" />
		</QueryClientProvider>,
	);
	await fireEvent.changeText(screen.getByLabelText('Search tracks'), 'daft');
}

describe('TrackSearch', () => {
	it('picks the track from its action button', async () => {
		const onPick = jest.fn();
		await search(onPick);

		await fireEvent.press(await screen.findByRole('button', { name: `Add ${TRACK.title}` }));

		expect(onPick).toHaveBeenCalledWith(TRACK);
	});
});
