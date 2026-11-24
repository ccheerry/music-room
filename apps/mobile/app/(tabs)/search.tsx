import { Screen } from '@/components/screen';
import { SettingsButton } from '@/components/settings-button';
import { TrackSearch } from '@/features/catalog/track-search';
import { loadFresh } from '@/features/player/player';

export default function SearchScreen() {
	return (
		<Screen title="Search" action={<SettingsButton />}>
			<TrackSearch onPick={(track) => void loadFresh(track, { source: 'search' })} />
		</Screen>
	);
}
