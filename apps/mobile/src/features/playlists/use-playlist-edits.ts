import type {
	MeResponse,
	PlaylistEntry,
	PlaylistState,
	Track,
	UserSummary,
} from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { getMe } from '@/api/auth';
import { errorMessage } from '@/api/errors';
import { editPlaylist, type EditResult, playlistKeys, unqueueRemove } from '@/api/playlists';
import { queryClient } from '@/api/query-client';
import { anchorsAbove, type PlaylistOp, restoreAnchor } from '@/features/playlists/apply-op';

export type Notice = { text: string; error?: boolean; undo?: () => void };

const STALE: Notice = { text: 'Playlist changed, updated' };
const QUEUED: Notice = { text: 'Saved on this device, sent once back online' };

const noticeFor = (result: EditResult): Notice | null =>
	result === 'stale' ? STALE : result === 'queued' ? QUEUED : null;

const cachedEntries = (id: string) =>
	queryClient.getQueryData<PlaylistState>(playlistKeys.entries(id))?.entries ?? [];

function addedByMe(): UserSummary {
	const me = queryClient.getQueryData<MeResponse>(['me']);
	return { id: me?.id ?? '', displayName: me?.displayName ?? 'You' };
}

// Playlist edits with their feedback: one notice at a time, a removal can be undone.
// The handlers are stable, so list rows can stay memoized.
export function usePlaylistEdits(id: string) {
	// Loaded here so an undone track is credited to me; read from the cache when needed.
	useQuery({ queryKey: ['me'], queryFn: getMe });
	const [notice, setNotice] = useState<Notice | null>(null);
	const dismiss = useCallback(() => setNotice(null), []);

	const fail = useCallback(
		(err: unknown) => setNotice({ error: true, text: errorMessage(err) }),
		[],
	);

	const edit = useCallback(
		(op: PlaylistOp) => {
			setNotice(null);
			return editPlaylist(id, op)
				.then((result) => setNotice(noticeFor(result)))
				.catch(fail);
		},
		[id, fail],
	);

	// Back after the closest neighbour still there, first when none is left. If the list
	// changed before the server got it, placed again against the fresh order, then at the end.
	const restore = useCallback(
		async (track: Track, above: string[]) => {
			const add = (afterEntryId?: string | null): PlaylistOp => ({
				kind: 'add',
				track,
				by: addedByMe(),
				...(afterEntryId !== undefined && { afterEntryId }),
			});
			const anchor = () => restoreAnchor(above, cachedEntries(id));
			try {
				let result = await editPlaylist(id, add(anchor()));
				if (result === 'stale') result = await editPlaylist(id, add(anchor()));
				if (result === 'stale') result = await editPlaylist(id, add());
				setNotice(result === 'queued' ? QUEUED : null);
			} catch (err) {
				fail(err);
			}
		},
		[id, fail],
	);

	const remove = useCallback(
		(entry: PlaylistEntry) => {
			const above = anchorsAbove(cachedEntries(id), entry.id);
			// Cleared on the first press: a quick second one must not restore it twice.
			let undone = false;
			const undo = async () => {
				if (undone) return;
				undone = true;
				setNotice(null);
				// Still on this device only: dropping the queued removal keeps the entry as it was.
				if (unqueueRemove(id, entry, restoreAnchor(above, cachedEntries(id)))) return;
				await restore(entry.track, above);
			};
			setNotice({ text: `Removed “${entry.track.title}”`, undo });
			// Queued offline, the removal still shows and can still be undone.
			return editPlaylist(id, { kind: 'remove', entryId: entry.id })
				.then((result) => result === 'stale' && setNotice(STALE))
				.catch(fail);
		},
		[id, fail, restore],
	);

	return { notice, setNotice, dismiss, edit, remove };
}
