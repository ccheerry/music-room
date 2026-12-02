import type { PlaylistEntry, PlaylistState, RoomPresence } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/api/errors';
import { editPlaylist, getEntries, getPlaylist, playlistKeys } from '@/api/playlists';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { ListRow } from '@/components/list-row';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import {
	downloadsAvailable,
	downloadTracks,
	isDownloaded,
	useDownloads,
} from '@/features/offline/downloads';
import { useOnline } from '@/features/offline/online';
import type { PlaylistOp } from '@/features/playlists/apply-op';
import { EDIT_LABELS } from '@/features/playlists/labels';
import { PlaylistEntries } from '@/features/playlists/playlist-entries';
import { playInOrder } from '@/features/playlists/radio';
import { ConnectionBanner } from '@/realtime/connection-banner';
import { useRoom } from '@/realtime/use-room';

export default function PlaylistScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <PlaylistView id={id} />;
}

// `embedded`: shown in the detail pane of the wide Playlists layout, with its own title.
export function PlaylistView({ id, embedded }: { id: string; embedded?: boolean }) {
	const playlist = useQuery({
		queryKey: playlistKeys.detail(id),
		queryFn: () => getPlaylist(id),
	});
	const entries = useQuery({ queryKey: playlistKeys.entries(id), queryFn: () => getEntries(id) });
	const [present, setPresent] = useState(0);
	const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

	useRoom<PlaylistState>({
		kind: 'playlist',
		id,
		stateEvent: 'playlist:state',
		queryKey: playlistKeys.entries(id),
		isFor: (s) => s.playlistId === id,
		on: {
			'room:presence': (p: RoomPresence) => p.id === id && setPresent(p.count),
			'playlist:deleted': () => router.dismissTo('/playlists'),
		},
	});

	const online = useOnline();
	const files = useDownloads((s) => s.files);
	const progress = useDownloads((s) => s.progress);

	const edit = (op: PlaylistOp) => {
		setNotice(null);
		editPlaylist(id, op)
			.then((result) => {
				if (result === 'stale')
					setNotice({ error: false, text: 'Playlist changed, updated' });
				if (result === 'queued')
					setNotice({
						error: false,
						text: 'Saved on this device, sent once back online',
					});
			})
			.catch((err) => setNotice({ error: true, text: errorMessage(err) }));
	};

	const download = async () => {
		setNotice(null);
		const failed = await downloadTracks(list.map((e) => e.track));
		if (failed > 0)
			setNotice({ error: true, text: `${failed} preview(s) could not be downloaded` });
	};

	const p = playlist.data;
	const list = entries.data?.entries ?? [];
	if (!p) {
		return (
			<Screen>
				<QueryStatus query={playlist} />
			</Screen>
		);
	}

	return (
		<Screen reorderable title={embedded ? p.name : undefined}>
			{!embedded && <Stack.Screen options={{ title: p.name }} />}
			<ConnectionBanner syncedAt={entries.dataUpdatedAt || undefined} />
			{p && (
				<ThemedText type="small" themeColor="textSecondary">
					{p.isOwner ? 'Your playlist' : `By ${p.owner.displayName}`} ·{' '}
					{EDIT_LABELS[p.editLicense]}
					{present > 1 ? ` · ${present} people here now` : ''}
				</ThemedText>
			)}
			<View style={styles.actions}>
				{list.length > 0 && (
					<View style={styles.action}>
						<Button
							label="Play in order"
							icon="play"
							onPress={() =>
								playInOrder(
									list.map((e) => e.track),
									0,
									`playlist:${id}`,
								)
							}
						/>
					</View>
				)}
				{p?.canEdit && (
					<View style={styles.action}>
						<Button
							label="Add a track"
							icon="add"
							variant="secondary"
							onPress={() =>
								router.push({ pathname: '/playlist/[id]/add', params: { id } })
							}
						/>
					</View>
				)}
			</View>
			{notice && (
				<ThemedText themeColor={notice.error ? 'danger' : 'textSecondary'}>
					{notice.text}
				</ThemedText>
			)}
			<Section title={`${list.length} track${list.length === 1 ? '' : 's'}`}>
				<PlaylistEntries
					entries={list}
					canEdit={!!p?.canEdit}
					onMove={(entry: PlaylistEntry, afterEntryId) =>
						edit({ kind: 'move', entryId: entry.id, afterEntryId })
					}
					onRemove={(entry) => edit({ kind: 'remove', entryId: entry.id })}
					onPlay={(index) =>
						playInOrder(
							list.map((e) => e.track),
							index,
							`playlist:${id}`,
						)
					}
				/>
			</Section>
			<Section grouped>
				{downloadsAvailable && list.length > 0 && (
					<ListRow
						icon={
							isDownloaded(
								list.map((e) => e.track),
								files,
							)
								? 'downloaded'
								: 'download'
						}
						title={
							progress
								? `Downloading ${progress.done + 1} of ${progress.total}…`
								: isDownloaded(
											list.map((e) => e.track),
											files,
									  )
									? 'Available offline'
									: 'Download for offline'
						}
						subtitle="Previews play without a connection"
						onPress={progress || !online ? undefined : download}
					/>
				)}
				<ListRow
					icon="people"
					title={p?.isOwner ? 'Members and settings' : 'Members'}
					onPress={() =>
						router.push({ pathname: '/playlist/[id]/members', params: { id } })
					}
				/>
			</Section>
		</Screen>
	);
}

const styles = StyleSheet.create({
	actions: { flexDirection: 'row', gap: Spacing.two + 4 },
	action: { flex: 1 },
});
