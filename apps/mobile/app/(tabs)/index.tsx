import type { EventScope } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { eventKeys, listEvents } from '@/api/events';
import { Chips } from '@/components/chips';
import { IconButton } from '@/components/icon-button';
import { ListRow } from '@/components/list-row';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { SplitView, useSplit } from '@/components/split-view';
import { SettingsButton } from '@/components/settings-button';
import { Input } from '@/components/text-field';
import { Cover } from '@/features/catalog/track-row';
import { useDebounced } from '@/hooks/use-debounced';
import { NearbyBanner } from '@/features/beacons/nearby-banner';
import { ConnectionBanner } from '@/realtime/connection-banner';
import { EventView } from '../event/[id]/index';

const SCOPES: Record<string, EventScope> = {
	All: 'all',
	Discover: 'discover',
	Invited: 'invited',
	Mine: 'mine',
};

export default function EventsScreen() {
	const [scope, setScope] = useState<EventScope>('all');
	const [query, setQuery] = useState('');
	const split = useSplit();
	const [selected, setSelected] = useState<string | null>(null);
	const q = useDebounced(query.trim());
	const events = useQuery({
		queryKey: eventKeys.list(scope, q),
		queryFn: () => listEvents(scope, q),
	});

	const listView = (
		<Screen
			title="Events"
			action={
				<>
					<IconButton
						icon="add"
						label="New event"
						onPress={() => router.push('/event/new')}
					/>
					<SettingsButton />
				</>
			}
		>
			<NearbyBanner />
			<ConnectionBanner syncedAt={events.dataUpdatedAt || undefined} />
			<Input
				accessibilityLabel="Search events"
				placeholder="Search events"
				value={query}
				onChangeText={setQuery}
				returnKeyType="search"
			/>
			<Chips
				values={Object.keys(SCOPES)}
				selected={(label) => SCOPES[label] === scope}
				onPress={(label) => setScope(SCOPES[label]!)}
			/>
			<QueryStatus
				query={events}
				isEmpty={events.data?.items.length === 0}
				emptyText="No events here yet"
			/>
			<Section>
				{events.data?.items.map((e) => (
					<ListRow
						key={e.id}
						leading={
							<Cover
								uri={e.coverUrl}
								size={48}
								icon={e.visibility === 'PRIVATE' ? 'lock' : 'events'}
							/>
						}
						title={e.name}
						subtitle={`${e.isOwner ? 'You' : e.owner.displayName} · ${e.visibility === 'PRIVATE' ? 'private' : 'public'}${e.invited ? ' · invited' : ''}`}
						onPress={() =>
							split
								? setSelected(e.id)
								: router.push({ pathname: '/event/[id]', params: { id: e.id } })
						}
					/>
				))}
			</Section>
		</Screen>
	);
	return split ? (
		<SplitView
			list={listView}
			detail={selected && <EventView key={selected} id={selected} embedded />}
			placeholder="Pick an event to see it here"
		/>
	) : (
		listView
	);
}
