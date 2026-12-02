import type { PlaylistEntry, PlaylistState, RoomPresence } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { getEntries, getPlaylist, playlistKeys } from '@/api/playlists';
import { STATE_GC_MS } from '@/api/query-client';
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
import { EditNotice } from '@/features/playlists/edit-notice';
import { EDIT_LABELS } from '@/features/playlists/labels';
import { PlaylistEntries } from '@/features/playlists/playlist-entries';
import { playInOrder } from '@/features/playlists/radio';
import { usePlaylistEdits } from '@/features/playlists/use-playlist-edits';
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
	const entries = useQuery({
		queryKey: playlistKeys.entries(id),
		queryFn: () => getEntries(id),
		gcTime: STATE_GC_MS,
	});
	const [present, setPresent] = useState(0);
	const { notice, setNotice, dismiss, edit, remove } = usePlaylistEdits(id);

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

	const list = useMemo(() => entries.data?.entries ?? [], [entries.data]);
	const tracks = useMemo(() => list.map((e) => e.track), [list]);
	const downloaded = useMemo(() => isDownloaded(tracks, files), [tracks, files]);

	const download = async () => {
		setNotice(null);
		const failed = await downloadTracks(tracks);
		if (failed > 0)
			setNotice({ error: true, text: `${failed} preview(s) could not be downloaded` });
	};

	// Stable, so unchanged rows are not re-rendered.
	const onMove = useCallback(
		(entry: PlaylistEntry, afterEntryId: string | null) =>
			edit({ kind: 'move', entryId: entry.id, afterEntryId }),
		[edit],
	);
	const onPlay = useCallback(
		(index: number) => playInOrder(tracks, index, `playlist:${id}`),
		[tracks, id],
	);

	const p = playlist.data;
	if (!p) {
		return (
			<Screen>
				<QueryStatus query={playlist} />
			</Screen>
		);
	}

	return (
		<View style={styles.page}>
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
							<Button label="Play in order" icon="play" onPress={() => onPlay(0)} />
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
				<Section title={`${list.length} track${list.length === 1 ? '' : 's'}`}>
					<PlaylistEntries
						entries={list}
						canEdit={!!p?.canEdit}
						onMove={onMove}
						onRemove={remove}
						onPlay={onPlay}
					/>
				</Section>
				<Section grouped>
					{downloadsAvailable && list.length > 0 && (
						<ListRow
							icon={downloaded ? 'downloaded' : 'download'}
							title={
								progress
									? `Downloading ${progress.done + 1} of ${progress.total}…`
									: downloaded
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
			<EditNotice notice={notice} onHide={dismiss} />
		</View>
	);
}

const styles = StyleSheet.create({
	page: { flex: 1 },
	actions: { flexDirection: 'row', gap: Spacing.two + 4 },
	action: { flex: 1 },
});
