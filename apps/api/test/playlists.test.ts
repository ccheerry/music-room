import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	buildTestApp,
	call,
	closeTestApp,
	createUsers,
	type TestApp,
	type TestUser,
} from './helpers.js';

let t: TestApp;
let owner: TestUser;
let member: TestUser;
let stranger: TestUser;

beforeAll(async () => {
	t = await buildTestApp();
	[owner, member, stranger] = (await createUsers(t, 3)) as [TestUser, TestUser, TestUser];
});

afterAll(() => closeTestApp(t));

async function createPlaylist(body: object = {}) {
	const res = await call(t, 'POST', '/playlists', owner, { name: 'Mix', ...body });
	expect(res.statusCode).toBe(201);
	const id: string = res.json().id;
	await call(t, 'POST', `/playlists/${id}/members`, owner, { userId: member.id });
	return id;
}

const add = (user: TestUser, id: string) =>
	call(t, 'POST', `/playlists/${id}/entries`, user, {
		deezerId: 1000 + Math.floor(Math.random() * 1e5),
	});

describe('visibility × license × role', () => {
	const cases = [
		['PUBLIC', 'EVERYONE', 'stranger', 200, 200],
		['PUBLIC', 'INVITED', 'stranger', 200, 403],
		['PUBLIC', 'INVITED', 'member', 200, 200],
		['PRIVATE', 'EVERYONE', 'stranger', 404, 404],
		['PRIVATE', 'EVERYONE', 'member', 200, 200],
		['PRIVATE', 'INVITED', 'member', 200, 200],
		['PRIVATE', 'INVITED', 'owner', 200, 200],
	] as const;

	it.each(cases)(
		'%s / %s as %s: view %i, edit %i',
		async (visibility, editLicense, role, view, edit) => {
			const id = await createPlaylist({ visibility, editLicense });
			const user = { owner, member, stranger }[role];
			expect((await call(t, 'GET', `/playlists/${id}`, user)).statusCode).toBe(view);
			expect((await call(t, 'GET', `/playlists/${id}/entries`, user)).statusCode).toBe(view);
			expect((await add(user, id)).statusCode).toBe(edit);
		},
	);

	it('reports canEdit', async () => {
		const id = await createPlaylist({ editLicense: 'INVITED' });
		expect((await call(t, 'GET', `/playlists/${id}`, stranger)).json().canEdit).toBe(false);
		expect((await call(t, 'GET', `/playlists/${id}`, member)).json()).toMatchObject({
			canEdit: true,
			member: true,
		});
	});
});

describe('management', () => {
	it('only the owner changes settings, members and deletes', async () => {
		const id = await createPlaylist();
		expect((await call(t, 'PATCH', `/playlists/${id}`, member, { name: 'x' })).statusCode).toBe(
			403,
		);
		expect(
			(await call(t, 'POST', `/playlists/${id}/members`, member, { userId: stranger.id }))
				.statusCode,
		).toBe(403);
		const patched = await call(t, 'PATCH', `/playlists/${id}`, owner, {
			editLicense: 'INVITED',
		});
		expect(patched.json().editLicense).toBe('INVITED');
		expect((await call(t, 'GET', `/playlists/${id}/members`, owner)).json()).toEqual([
			{ id: member.id, displayName: 'Voter 1' },
		]);
		expect((await call(t, 'DELETE', `/playlists/${id}`, member)).statusCode).toBe(403);
		expect((await call(t, 'DELETE', `/playlists/${id}`, owner)).statusCode).toBe(204);
	});

	it('removing a member closes a private playlist to them', async () => {
		const id = await createPlaylist({ visibility: 'PRIVATE' });
		await call(t, 'DELETE', `/playlists/${id}/members/${member.id}`, owner);
		expect((await call(t, 'GET', `/playlists/${id}`, member)).statusCode).toBe(404);
	});

	it('lists by scope without leaking private playlists', async () => {
		const name = `Scope ${crypto.randomUUID().slice(0, 6)}`;
		const pub = await createPlaylist({ name });
		const priv = await createPlaylist({ name, visibility: 'PRIVATE' });
		const ids = async (user: TestUser, scope: string) =>
			(await call(t, 'GET', `/playlists?scope=${scope}&q=${encodeURIComponent(name)}`, user))
				.json()
				.items.map((p: { id: string }) => p.id);
		expect(await ids(stranger, 'all')).toEqual([pub]);
		expect((await ids(member, 'shared')).sort()).toEqual([pub, priv].sort());
		expect(await ids(owner, 'mine')).toHaveLength(2);
		expect(await ids(owner, 'public')).toEqual([]);
	});
});

describe('GET /playlists', () => {
	it('leads each playlist with the cover of its first track', async () => {
		const name = `Cover ${crypto.randomUUID().slice(0, 6)}`;
		const id = await createPlaylist({ name });
		const cover = async () =>
			(
				await call(t, 'GET', `/playlists?scope=mine&q=${encodeURIComponent(name)}`, owner)
			).json().items[0].coverUrl;

		expect(await cover()).toBeNull();
		await call(t, 'POST', `/playlists/${id}/entries`, owner, { deezerId: 8001 });
		await call(t, 'POST', `/playlists/${id}/entries`, owner, {
			deezerId: 8002,
			afterEntryId: null,
		});
		expect(await cover()).toBe('https://cdn.deezer.test/cover/8002.jpg');
	});
});

describe('authorization of every route', () => {
	it('members: listed for a member and a stranger of a public playlist, managed by the owner only', async () => {
		const id = await createPlaylist();
		for (const user of [member, stranger]) {
			expect((await call(t, 'GET', `/playlists/${id}/members`, user)).statusCode).toBe(200);
			expect(
				(await call(t, 'DELETE', `/playlists/${id}/members/${member.id}`, user)).statusCode,
			).toBe(403);
		}
		expect((await call(t, 'GET', `/playlists/${id}/members`, owner)).json()).toHaveLength(1);
	});

	it('members of a private playlist: 404 for a stranger, read-only for a member', async () => {
		const id = await createPlaylist({ visibility: 'PRIVATE' });
		expect((await call(t, 'GET', `/playlists/${id}/members`, stranger)).statusCode).toBe(404);
		expect(
			(await call(t, 'DELETE', `/playlists/${id}/members/${member.id}`, stranger)).statusCode,
		).toBe(404);
		expect((await call(t, 'GET', `/playlists/${id}/members`, member)).statusCode).toBe(200);
	});

	it('public playlist with the INVITED license: a stranger cannot move or remove, a member can', async () => {
		const id = await createPlaylist({ editLicense: 'INVITED' });
		await call(t, 'POST', `/playlists/${id}/entries`, owner, { deezerId: 9001 });
		const state = (
			await call(t, 'POST', `/playlists/${id}/entries`, owner, { deezerId: 9002 })
		).json() as { entries: { id: string }[] };
		const [first, second] = state.entries as [{ id: string }, { id: string }];
		const moveAs = (user: TestUser) =>
			call(t, 'PATCH', `/playlists/${id}/entries/${second.id}`, user, { afterEntryId: null });
		const removeAs = (user: TestUser) =>
			call(t, 'DELETE', `/playlists/${id}/entries/${first.id}`, user);

		expect((await moveAs(stranger)).statusCode).toBe(403);
		expect((await removeAs(stranger)).json().error.code).toBe('CANNOT_EDIT');
		expect((await moveAs(member)).statusCode).toBe(200);
		expect((await removeAs(member)).statusCode).toBe(200);
	});

	it('a stranger can neither change nor delete a public playlist', async () => {
		const id = await createPlaylist();
		expect(
			(await call(t, 'PATCH', `/playlists/${id}`, stranger, { name: 'x' })).statusCode,
		).toBe(403);
		expect((await call(t, 'DELETE', `/playlists/${id}`, stranger)).statusCode).toBe(403);
		expect((await call(t, 'GET', `/playlists/${id}`, owner)).json().name).toBe('Mix');
	});
});

describe('GET /playlists covers', () => {
	it('gives every playlist of a page the cover of its own first track', async () => {
		const name = `Covers ${crypto.randomUUID().slice(0, 6)}`;
		const ids = [await createPlaylist({ name }), await createPlaylist({ name })];
		for (const [i, id] of ids.entries()) {
			await call(t, 'POST', `/playlists/${id}/entries`, owner, { deezerId: 8100 + i });
			await call(t, 'POST', `/playlists/${id}/entries`, owner, { deezerId: 8200 + i });
		}
		const items = (
			await call(t, 'GET', `/playlists?scope=mine&q=${encodeURIComponent(name)}`, owner)
		).json().items as { id: string; coverUrl: string }[];
		const cover = (id: string) => items.find((p) => p.id === id)?.coverUrl;
		expect(cover(ids[0]!)).toBe('https://cdn.deezer.test/cover/8100.jpg');
		expect(cover(ids[1]!)).toBe('https://cdn.deezer.test/cover/8101.jpg');
	});
});
