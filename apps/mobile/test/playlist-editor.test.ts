import {
	type PlaylistEntry,
	PlaylistErrorCode,
	type PlaylistState,
	type Track,
} from '@music-room/shared';

import { onlineManager } from '@tanstack/react-query';

import { playlistKeys, editPlaylist, replayOutbox, unqueueRemove } from '@/api/playlists';
import { useOutbox } from '@/features/offline/outbox';
import { queryClient } from '@/api/query-client';
import { afterForDown, afterForDrop, afterForUp, applyOp } from '@/features/playlists/apply-op';
import { useSession } from '@/stores/session';
import { reply } from './fixtures';

const by = { id: '00000000-0000-4000-8000-000000000001', displayName: 'Ana' };
const track = (id: number): Track => ({
	id,
	title: `T${id}`,
	artist: 'A',
	album: 'B',
	coverUrl: null,
	previewUrl: null,
	durationSec: 1,
});
const entry = (id: string, n: number): PlaylistEntry => ({
	id,
	track: track(n),
	position: `a${n}`,
	addedBy: by,
});
const [A, B, C] = [
	'00000000-0000-4000-8000-00000000000a',
	'00000000-0000-4000-8000-00000000000b',
	'00000000-0000-4000-8000-00000000000c',
];
const STATE: PlaylistState = {
	playlistId: '00000000-0000-4000-8000-0000000000aa',
	version: 3,
	entries: [entry(A, 1), entry(B, 2), entry(C, 3)],
};
const ids = (s: PlaylistState | undefined) => s?.entries.map((e) => e.id);

describe('applyOp', () => {
	it('moves by id, to the top or after an entry', () => {
		expect(ids(applyOp(STATE, { kind: 'move', entryId: C, afterEntryId: null }))).toEqual([
			C,
			A,
			B,
		]);
		expect(ids(applyOp(STATE, { kind: 'move', entryId: A, afterEntryId: B }))).toEqual([
			B,
			A,
			C,
		]);
	});

	it('adds a pending entry at the end by default and removes by id', () => {
		const added = applyOp(STATE, { kind: 'add', track: track(9), by });
		expect(added.entries.at(-1)?.id).toMatch(/^pending-/);
		expect(ids(applyOp(STATE, { kind: 'remove', entryId: B }))).toEqual([A, C]);
	});

	it('keeps the version so the server answer always wins', () => {
		expect(applyOp(STATE, { kind: 'remove', entryId: A }).version).toBe(3);
	});

	it('ignores a move of an entry that is gone', () => {
		expect(applyOp(STATE, { kind: 'move', entryId: 'zz', afterEntryId: null })).toBe(STATE);
	});

	it('computes up / down targets', () => {
		expect(afterForUp(STATE.entries, 1)).toBeNull();
		expect(afterForUp(STATE.entries, 2)).toBe(A);
		expect(afterForDown(STATE.entries, 0)).toBe(B);
		expect(afterForDown(STATE.entries, 2)).toBeUndefined();
	});

	it('computes the drop target of a drag', () => {
		// [A, B, C]
		expect(afterForDrop(STATE.entries, 2, 0)).toBeNull();
		expect(afterForDrop(STATE.entries, 0, 2)).toBe(C);
		expect(afterForDrop(STATE.entries, 0, 1)).toBe(B);
		expect(afterForDrop(STATE.entries, 2, 1)).toBe(A);
		expect(afterForDrop(STATE.entries, 1, 1)).toBeUndefined();
	});

	it('never anchors a drop on an entry that is still pending', () => {
		const withPending = [entry(A, 1), entry('pending-1', 9), entry(B, 2)];
		// B dropped right below the pending entry lands after A.
		expect(afterForDrop(withPending, 2, 2)).toBeUndefined();
		expect(afterForDrop([...withPending, entry(C, 3)], 3, 2)).toBe(A);
		expect(afterForDrop([entry('pending-1', 9), entry(B, 2)], 1, 1)).toBeUndefined();
		expect(afterForDrop([entry('pending-1', 9), entry(B, 2), entry(C, 3)], 2, 1)).toBeNull();
	});
});

describe('editPlaylist', () => {
	const key = playlistKeys.entries(STATE.playlistId);

	beforeEach(async () => {
		onlineManager.setOnline(true);
		useOutbox.getState().clear();
		queryClient.clear();
		queryClient.setQueryData(key, STATE);
		await useSession.getState().signIn({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 });
	});

	it('shows the change at once, then reconciles with the server state', async () => {
		const server = {
			...STATE,
			version: 4,
			entries: [entry(C, 3), entry(A, 1), entry(B, 2)],
		};
		let resolve: (v: unknown) => void = () => undefined;
		globalThis.fetch = jest.fn(() => new Promise((r) => (resolve = r))) as never;

		const pending = editPlaylist(STATE.playlistId, {
			kind: 'move',
			entryId: C,
			afterEntryId: null,
		});
		await new Promise((r) => setTimeout(r, 0));
		expect(ids(queryClient.getQueryData(key))).toEqual([C, A, B]);
		resolve(reply(200, server));
		expect(await pending).toBe('ok');
		expect(queryClient.getQueryData<PlaylistState>(key)?.version).toBe(4);
	});

	it('rolls back when the server refuses the change', async () => {
		globalThis.fetch = jest
			.fn()
			.mockResolvedValue(reply(403, { error: { code: 'CANNOT_EDIT', message: 'x' } }));
		await expect(
			editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A }),
		).rejects.toThrow();
		expect(ids(queryClient.getQueryData(key))).toEqual([A, B, C]);
	});

	it('keeps the change and queues it when no answer comes back', async () => {
		// The retry scheduled after queueing is not run here.
		jest.useFakeTimers();
		globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
		expect(await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A })).toBe('queued');
		expect(ids(queryClient.getQueryData(key))).toEqual([B, C]);
		const [queued] = useOutbox.getState().ops;
		expect(queued).toMatchObject({ playlistId: STATE.playlistId, op: { kind: 'remove' } });
		// The same key was sent with the lost request: the replay cannot apply it twice.
		const headers = (globalThis.fetch as jest.Mock).mock.calls[0][1].headers;
		expect(queued!.opId).toMatch(/^[0-9a-f-]{36}$/);
		expect(headers['Idempotency-Key']).toBe(queued!.opId);
		jest.clearAllTimers();
		jest.useRealTimers();
	});

	it('replaces the cache with the state sent on 409 STALE', async () => {
		const current = { ...STATE, version: 7, entries: [entry(B, 2)] };
		globalThis.fetch = jest
			.fn()
			.mockResolvedValue(
				reply(409, { error: { code: 'STALE', message: 'x' }, state: current }),
			);
		expect(await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A })).toBe('stale');
		expect(queryClient.getQueryData(key)).toEqual(current);
	});

	it('keeps a newer broadcast over the state sent with a 409 STALE', async () => {
		const newer = { ...STATE, version: 8, entries: [entry(C, 3)] };
		const older = { ...STATE, version: 7, entries: [entry(B, 2)] };
		globalThis.fetch = jest.fn(async () => {
			queryClient.setQueryData(key, newer);
			return reply(409, { error: { code: 'STALE', message: 'x' }, state: older });
		}) as never;
		expect(await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A })).toBe('stale');
		expect(queryClient.getQueryData(key)).toEqual(newer);
	});

	it('sends a fresh idempotency key with every edit', async () => {
		globalThis.fetch = jest.fn().mockResolvedValue(reply(200, { ...STATE, version: 9 }));
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A });
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A });
		const keys = (globalThis.fetch as jest.Mock).mock.calls.map(
			([, init]) => init.headers['Idempotency-Key'],
		);
		expect(new Set(keys).size).toBe(2);
	});
});

describe('offline outbox', () => {
	const key = playlistKeys.entries(STATE.playlistId);
	const ok = (state: PlaylistState) => reply(200, state);

	beforeEach(async () => {
		jest.useRealTimers();
		useOutbox.getState().clear();
		queryClient.clear();
		queryClient.setQueryData(key, STATE);
		await useSession.getState().signIn({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 });
		onlineManager.setOnline(false);
	});

	afterAll(() => onlineManager.setOnline(true));

	it('applies edits locally and sends nothing while offline', async () => {
		const fetchMock = jest.fn();
		globalThis.fetch = fetchMock;
		await editPlaylist(STATE.playlistId, { kind: 'move', entryId: C, afterEntryId: null });
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: B });
		expect(ids(queryClient.getQueryData(key))).toEqual([C, A]);
		expect(useOutbox.getState().ops.map((o) => o.op.kind)).toEqual(['move', 'remove']);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('replays the queue in order with each key once back online', async () => {
		await editPlaylist(STATE.playlistId, { kind: 'move', entryId: C, afterEntryId: null });
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: B });
		const keys = useOutbox.getState().ops.map((o) => o.opId);
		const fetchMock = jest
			.fn()
			.mockResolvedValueOnce(ok({ ...STATE, version: 4 }))
			.mockResolvedValue(ok({ ...STATE, version: 5, entries: [entry(C, 3), entry(A, 1)] }));
		globalThis.fetch = fetchMock;

		onlineManager.setOnline(true);
		await replayOutbox();

		const sent = fetchMock.mock.calls
			.filter(([, init]) => init?.method !== undefined && init.method !== 'GET')
			.map(([url, init]) => [
				init.method,
				url.split('/').pop(),
				init.headers['Idempotency-Key'],
			]);
		expect(sent).toEqual([
			['PATCH', C, keys[0]],
			['DELETE', B, keys[1]],
		]);
		expect(useOutbox.getState().ops).toEqual([]);
		expect(useOutbox.getState().failed).toBe(0);
	});

	it('drops what the server refuses and reports how many', async () => {
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A });
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: B });
		globalThis.fetch = jest
			.fn()
			.mockResolvedValueOnce(
				reply(409, { error: { code: 'STALE', message: 'x' }, state: STATE }),
			)
			.mockResolvedValue(ok({ ...STATE, version: 9, entries: [entry(A, 1)] }));

		onlineManager.setOnline(true);
		await replayOutbox();

		expect(useOutbox.getState().ops).toEqual([]);
		expect(useOutbox.getState().failed).toBe(1);
	});

	it('sends an edit queued during the replay in the same pass', async () => {
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A });
		let queuedLate = false;
		const fetchMock = jest.fn<Promise<unknown>, [string, RequestInit?]>(async () => {
			if (!queuedLate) {
				queuedLate = true;
				useOutbox.getState().enqueue({
					opId: 'late',
					playlistId: STATE.playlistId,
					op: { kind: 'remove', entryId: B },
				});
			}
			return ok({ ...STATE, version: 9 });
		});
		globalThis.fetch = fetchMock as never;

		onlineManager.setOnline(true);
		await replayOutbox();

		const deletes = fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');
		expect(deletes).toHaveLength(2);
		expect(useOutbox.getState().ops).toEqual([]);
	});

	it('drops an edit whose key the server says was reused', async () => {
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A });
		globalThis.fetch = jest
			.fn()
			.mockResolvedValueOnce(
				reply(422, {
					error: { code: PlaylistErrorCode.IdempotencyKeyReused, message: 'x' },
				}),
			)
			.mockResolvedValue(ok(STATE));

		onlineManager.setOnline(true);
		await replayOutbox();

		expect(useOutbox.getState().ops).toEqual([]);
		expect(useOutbox.getState().failed).toBe(1);
	});

	it('takes back a queued removal: same entry back, nothing sent', async () => {
		globalThis.fetch = jest.fn();
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: B });
		expect(ids(queryClient.getQueryData(key))).toEqual([A, C]);

		expect(unqueueRemove(STATE.playlistId, entry(B, 2), A)).toBe(true);

		expect(useOutbox.getState().ops).toEqual([]);
		expect(queryClient.getQueryData<PlaylistState>(key)?.entries[1]).toEqual(entry(B, 2));
		expect(unqueueRemove(STATE.playlistId, entry(B, 2), A)).toBe(false);
		expect(globalThis.fetch).not.toHaveBeenCalled();
	});

	it('cannot take back a removal once online', async () => {
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: B });
		onlineManager.setOnline(true);
		expect(unqueueRemove(STATE.playlistId, entry(B, 2), A)).toBe(false);
		expect(useOutbox.getState().ops).toHaveLength(1);
	});

	it('keeps the rest of the queue while the server stays unreachable', async () => {
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: A });
		await editPlaylist(STATE.playlistId, { kind: 'remove', entryId: B });
		globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));

		onlineManager.setOnline(true);
		await replayOutbox();

		expect(useOutbox.getState().ops).toHaveLength(2);
		expect(useOutbox.getState().failed).toBe(0);
	});
});
