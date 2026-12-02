import {
	type CreatePlaylistBody,
	MemberList,
	PlaylistDetail,
	type PlaylistEntry,
	PlaylistList,
	type PlaylistScope,
	PlaylistState,
	StaleResponse,
	type UpdatePlaylistBody,
} from '@music-room/shared';

import { onlineManager } from '@tanstack/react-query';

import { request } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';
import { newOpId, type QueuedOp, useOutbox } from '@/features/offline/outbox';
import { applyOp, type PlaylistOp, reinsert } from '@/features/playlists/apply-op';
import { patchState } from '@/realtime/patch-state';

export const playlistKeys = {
	all: ['playlists'] as const,
	list: (scope: PlaylistScope, q: string) => ['playlists', 'list', scope, q] as const,
	detail: (id: string) => ['playlists', id] as const,
	entries: (id: string) => ['playlists', id, 'entries'] as const,
	members: (id: string) => ['playlists', id, 'members'] as const,
};

export const listPlaylists = (scope: PlaylistScope, q: string) =>
	request(`/playlists?scope=${scope}&q=${encodeURIComponent(q)}`, { auth: true }, PlaylistList);

export const getPlaylist = (id: string) =>
	request(`/playlists/${id}`, { auth: true }, PlaylistDetail);

export const getEntries = (id: string) =>
	request(`/playlists/${id}/entries`, { auth: true }, PlaylistState);

export async function createPlaylist(body: CreatePlaylistBody) {
	const p = await request('/playlists', { method: 'POST', body, auth: true }, PlaylistDetail);
	await queryClient.invalidateQueries({ queryKey: playlistKeys.all });
	return p;
}

export async function updatePlaylist(id: string, body: UpdatePlaylistBody) {
	const p = await request(
		`/playlists/${id}`,
		{ method: 'PATCH', body, auth: true },
		PlaylistDetail,
	);
	queryClient.setQueryData(playlistKeys.detail(id), p);
	await queryClient.invalidateQueries({ queryKey: ['playlists', 'list'] });
	return p;
}

export async function deletePlaylist(id: string) {
	await request(`/playlists/${id}`, { method: 'DELETE', auth: true });
	await queryClient.invalidateQueries({ queryKey: playlistKeys.all });
}

export const getMembers = (id: string) =>
	request(`/playlists/${id}/members`, { auth: true }, MemberList);

export async function setMember(id: string, userId: string, member: boolean) {
	await (member
		? request(`/playlists/${id}/members`, { method: 'POST', body: { userId }, auth: true })
		: request(`/playlists/${id}/members/${userId}`, { method: 'DELETE', auth: true }));
	await queryClient.invalidateQueries({ queryKey: playlistKeys.members(id) });
}

function send(id: string, op: PlaylistOp, opId: string) {
	const headers = { 'Idempotency-Key': opId };
	if (op.kind === 'add') {
		return request(
			`/playlists/${id}/entries`,
			{
				method: 'POST',
				body: { deezerId: op.track.id, afterEntryId: op.afterEntryId },
				headers,
				auth: true,
			},
			PlaylistState,
		);
	}
	const path = `/playlists/${id}/entries/${op.entryId}`;
	return op.kind === 'move'
		? request(
				path,
				{ method: 'PATCH', body: { afterEntryId: op.afterEntryId }, headers, auth: true },
				PlaylistState,
			)
		: request(path, { method: 'DELETE', headers, auth: true }, PlaylistState);
}

export type EditResult = 'ok' | 'stale' | 'queued';

const RETRY_MS = 5000;

function queue(item: QueuedOp): EditResult {
	useOutbox.getState().enqueue(item);
	// Online but the answer was lost: try again shortly; offline, the reconnect replays it.
	if (onlineManager.isOnline()) setTimeout(() => void replayOutbox(), RETRY_MS);
	return 'queued';
}

// Optimistic edit: shown at once, replaced by the server answer, rolled back on failure.
// A 409 STALE brings the current order, which replaces the cache unless a newer broadcast
// already did. Offline, or when no answer came back, the edit waits in the outbox and keeps
// its optimistic place. Every call is a new operation with its own idempotency key.
export async function editPlaylist(id: string, op: PlaylistOp): Promise<EditResult> {
	const key = playlistKeys.entries(id);
	await queryClient.cancelQueries({ queryKey: key });
	const snapshot = queryClient.getQueryData<PlaylistState>(key);
	if (snapshot) queryClient.setQueryData(key, applyOp(snapshot, op));
	const item = { opId: newOpId(), playlistId: id, op };
	if (!onlineManager.isOnline()) return queue(item);
	try {
		patchState(queryClient, key, await send(id, op, item.opId));
		return 'ok';
	} catch (err) {
		// Maybe applied, maybe not: the idempotency key makes the replay safe either way.
		if (!(err instanceof ApiError)) return queue(item);
		const stale = err.status === 409 ? StaleResponse.safeParse(err.body) : null;
		if (stale?.success) {
			// Same version as the optimistic guess still replaces it: the guess was wrong.
			const now = queryClient.getQueryData<PlaylistState>(key);
			if (!now || stale.data.state.version >= now.version)
				queryClient.setQueryData(key, stale.data.state);
			return 'stale';
		}
		// Only roll back if nothing newer arrived meanwhile.
		const now = queryClient.getQueryData<PlaylistState>(key);
		if (snapshot && (!now || now.version <= snapshot.version))
			queryClient.setQueryData(key, snapshot);
		throw err;
	}
}

// Server still unreachable or busy: the edit is kept for the next attempt.
const retryLater = (err: unknown) =>
	!(err instanceof ApiError) || err.status >= 500 || err.status === 429;

// Queued edit being sent by the replay: it can no longer be taken back.
let sending: string | null = null;

async function replay(): Promise<void> {
	const touched = new Set<string>();
	let failed = 0;
	// Reads the queue live: an edit queued during the replay is sent in the same pass.
	for (let item = nextOp(); item; item = nextOp()) {
		if (!onlineManager.isOnline()) break;
		sending = item.opId;
		try {
			const state = await send(item.playlistId, item.op, item.opId);
			patchState(queryClient, playlistKeys.entries(item.playlistId), state);
		} catch (err) {
			if (retryLater(err)) break;
			// Refused (entry removed meanwhile, rights lost, key reused…): dropped, the user is told.
			failed++;
		} finally {
			sending = null;
		}
		touched.add(item.playlistId);
		useOutbox.getState().remove(item.opId);
	}
	if (failed > 0) useOutbox.getState().reportFailed(failed);
	await Promise.all(
		[...touched].map((id) =>
			queryClient.invalidateQueries({ queryKey: playlistKeys.entries(id) }),
		),
	);
}

const nextOp = (): QueuedOp | undefined => useOutbox.getState().ops[0];

// Takes back a removal still waiting offline: the entry comes back as it was (same id, same
// "added by") and nothing is sent. False once it may have reached the server.
export function unqueueRemove(id: string, entry: PlaylistEntry, afterId: string | null): boolean {
	if (onlineManager.isOnline()) return false;
	const item = useOutbox
		.getState()
		.ops.find(
			(o) => o.playlistId === id && o.op.kind === 'remove' && o.op.entryId === entry.id,
		);
	if (!item || item.opId === sending) return false;
	useOutbox.getState().remove(item.opId);
	const key = playlistKeys.entries(id);
	const state = queryClient.getQueryData<PlaylistState>(key);
	if (state) queryClient.setQueryData(key, reinsert(state, entry, afterId));
	return true;
}

// Sends the queued edits in order, one at a time; a second call joins the running one.
let replaying: Promise<void> | null = null;
export const replayOutbox = () => (replaying ??= replay().finally(() => (replaying = null)));
