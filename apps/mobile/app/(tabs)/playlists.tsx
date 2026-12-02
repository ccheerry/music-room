import type { PlaylistScope } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { listPlaylists, playlistKeys } from '@/api/playlists';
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
import { ConnectionBanner } from '@/realtime/connection-banner';
import { PlaylistView } from '../playlist/[id]/index';

const SCOPES: Record<string, PlaylistScope> = {
	All: 'all',
	Mine: 'mine',
	Shared: 'shared',
	Public: 'public',
};

export default function PlaylistsScreen() {
	const [scope, setScope] = useState<PlaylistScope>('all');
	const [query, setQuery] = useState('');
	const split = useSplit();
	const [selected, setSelected] = useState<string | null>(null);
	const q = useDebounced(query.trim());
	const list = useQuery({
		queryKey: playlistKeys.list(scope, q),
		queryFn: () => listPlaylists(scope, q),
	});

	const listView = (
		<Screen
			title="Playlists"
			action={
				<>
					<IconButton
						icon="add"
						label="New playlist"
						onPress={() => router.push('/playlist/new')}
					/>
					<SettingsButton />
				</>
			}
		>
			<ConnectionBanner syncedAt={list.dataUpdatedAt || undefined} />
			<Input
				accessibilityLabel="Search playlists"
				placeholder="Search playlists"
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
				query={list}
				isEmpty={list.data?.items.length === 0}
				emptyText="No playlists here yet"
			/>
			<Section>
				{list.data?.items.map((p) => (
					<ListRow
						key={p.id}
						leading={
							<Cover
								uri={p.coverUrl}
								size={48}
								icon={p.visibility === 'PRIVATE' ? 'lock' : 'playlists'}
							/>
						}
						title={p.name}
						subtitle={`${p.isOwner ? 'You' : p.owner.displayName} · ${p.visibility === 'PRIVATE' ? 'private' : 'public'}${p.member ? ' · member' : ''}`}
						onPress={() =>
							split
								? setSelected(p.id)
								: router.push({ pathname: '/playlist/[id]', params: { id: p.id } })
						}
					/>
				))}
			</Section>
		</Screen>
	);
	return split ? (
		<SplitView
			list={listView}
			detail={selected && <PlaylistView key={selected} id={selected} embedded />}
			placeholder="Pick a playlist to see it here"
		/>
	) : (
		listView
	);
}
