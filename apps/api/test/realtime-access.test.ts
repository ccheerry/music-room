import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
	buildTestApp,
	call,
	closeTestApp,
	connectSocket,
	createUser,
	emitAck,
	listen,
	type ClientSocket,
	type TestApp,
	type TestUser,
} from './helpers.js';

// Room access through the real playlist module, over real sockets.
let t: TestApp;
let url: string;
let owner: TestUser;
let member: TestUser;
let stranger: TestUser;
const sockets: ClientSocket[] = [];

const open = async (u: TestUser) => {
	const s = await connectSocket(url, u);
	sockets.push(s);
	return s;
};

async function privatePlaylist(): Promise<string> {
	const res = await call(t, 'POST', '/playlists', owner, {
		name: 'Secret',
		visibility: 'PRIVATE',
	});
	const { id } = res.json<{ id: string }>();
	await call(t, 'POST', `/playlists/${id}/members`, owner, { userId: member.id });
	return id;
}

const room = (id: string) => ({ kind: 'playlist', id });
const broadcastReaches = async (s: ClientSocket, id: string) => {
	let received = false;
	s.once('test:ping', () => (received = true));
	t.app.realtime.emitTo(`playlist:${id}`, 'test:ping', {});
	await new Promise((r) => setTimeout(r, 150));
	return received;
};

beforeAll(async () => {
	t = await buildTestApp();
	url = await listen(t);
	owner = await createUser(t, 'Owner');
	member = await createUser(t, 'Member');
	stranger = await createUser(t, 'Stranger');
});

afterEach(() => {
	sockets.splice(0).forEach((s) => s.close());
});

afterAll(async () => {
	await closeTestApp(t);
});

describe('private playlist rooms', () => {
	it('lets the owner and invited members in, not strangers', async () => {
		const id = await privatePlaylist();
		expect(await emitAck(await open(owner), 'room:join', room(id))).toEqual({ ok: true });
		expect(await emitAck(await open(member), 'room:join', room(id))).toEqual({ ok: true });
		const s = await open(stranger);
		expect(await emitAck(s, 'room:join', room(id))).toMatchObject({
			ok: false,
			error: { code: 'FORBIDDEN' },
		});
		expect(await broadcastReaches(s, id)).toBe(false);
	});

	it('removing a member kicks them out of the live room', async () => {
		const id = await privatePlaylist();
		const s = await open(member);
		expect(await emitAck(s, 'room:join', room(id))).toEqual({ ok: true });
		expect(await broadcastReaches(s, id)).toBe(true);
		const res = await call(t, 'DELETE', `/playlists/${id}/members/${member.id}`, owner);
		expect(res.statusCode).toBe(204);
		expect(await broadcastReaches(s, id)).toBe(false);
		expect(await emitAck(s, 'room:join', room(id))).toMatchObject({ ok: false });
	});

	it('making a playlist private removes strangers already in its room', async () => {
		const res = await call(t, 'POST', '/playlists', owner, { name: 'Open' });
		const { id } = res.json<{ id: string }>();
		const s = await open(stranger);
		expect(await emitAck(s, 'room:join', room(id))).toEqual({ ok: true });
		await call(t, 'PATCH', `/playlists/${id}`, owner, { visibility: 'PRIVATE' });
		expect(await broadcastReaches(s, id)).toBe(false);
	});
});
