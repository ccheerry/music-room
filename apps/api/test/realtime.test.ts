import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { SOCKET_EVENTS_PER_SEC } from '@music-room/shared';
import { MAX_SOCKETS_PER_USER } from '../src/modules/realtime/server.js';
import {
	buildTestApp,
	closeTestApp,
	connectSocket,
	createUser,
	createUsers,
	emitAck,
	listen,
	nextEvent,
	type ClientSocket,
	type TestApp,
	type TestUser,
} from './helpers.js';

let t: TestApp;
let url: string;
let user: TestUser;
let other: TestUser;
const allowed = randomUUID();
const sockets: ClientSocket[] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const open = async (u: TestUser | null, extra?: object) => {
	const s = await connectSocket(url, u, extra);
	sockets.push(s);
	return s;
};

beforeAll(async () => {
	t = await buildTestApp();
	// Test room kinds: only `allowed` may be joined.
	t.app.realtime.registerRoom('event', async (_userId, id) => id === allowed);
	t.app.realtime.registerRoom('playlist', async (_userId, id) => id === allowed);
	url = await listen(t);
	user = await createUser(t, 'Socket');
	other = await createUser(t, 'Other', 'Pixel 8');
});

// Each user may only hold a few sockets: every test closes its own.
afterEach(() => {
	sockets.splice(0).forEach((s) => s.close());
});

afterAll(async () => {
	await closeTestApp(t);
});

describe('handshake', () => {
	it('accepts a valid access token', async () => {
		const s = await open(user);
		expect(s.connected).toBe(true);
	});

	it('refuses a missing or forged token', async () => {
		await expect(open(null)).rejects.toThrow('UNAUTHORIZED');
	});

	it('puts the socket in its user and device rooms', async () => {
		const s = await open(user);
		const got = nextEvent(s, 'ping:test');
		t.app.realtime.emitTo(`device:${await deviceOf(user)}`, 'ping:test', 1);
		expect(await got).toBe(1);
	});
});

const deviceOf = async (u: TestUser) =>
	(await t.prisma.device.findFirstOrThrow({ where: { userId: u.id } })).id;

describe('rooms', () => {
	it('joins an authorised room and receives its broadcasts', async () => {
		const [a, b] = [await open(user), await open(other)];
		expect(await emitAck(a, 'room:join', { kind: 'event', id: allowed })).toEqual({ ok: true });
		expect(await emitAck(b, 'room:join', { kind: 'event', id: allowed })).toEqual({ ok: true });
		const got = Promise.all([nextEvent(a, 'test:state'), nextEvent(b, 'test:state')]);
		t.app.realtime.emitTo(`event:${allowed}`, 'test:state', { version: 1 });
		expect(await got).toEqual([{ version: 1 }, { version: 1 }]);
	});

	it('sends the playlist room size on join and leave', async () => {
		const a = await open(user);
		await emitAck(a, 'room:join', { kind: 'playlist', id: allowed });
		const b = await open(other);
		const presence = nextEvent<{ count: number }>(a, 'room:presence');
		await emitAck(b, 'room:join', { kind: 'playlist', id: allowed });
		const { count } = await presence;
		expect(count).toBe(t.app.realtime.roomSize(`playlist:${allowed}`));
		const after = nextEvent<{ count: number }>(a, 'room:presence');
		await emitAck(b, 'room:leave', { kind: 'playlist', id: allowed });
		expect((await after).count).toBe(count - 1);
	});

	it('merges presence to at most one message per second per room', async () => {
		const a = await open(user);
		const counts: number[] = [];
		a.on('room:presence', (p: { count: number }) => counts.push(p.count));
		await emitAck(a, 'room:join', { kind: 'playlist', id: allowed });
		const b = await open(other);
		const started = Date.now();
		for (let i = 0; i < 5; i++) {
			await emitAck(b, 'room:join', { kind: 'playlist', id: allowed });
			await emitAck(b, 'room:leave', { kind: 'playlist', id: allowed });
		}
		await wait(1000 - (Date.now() - started) + 1100);
		// Eleven changes, at most one message per second: three at the very most.
		expect(counts.length).toBeGreaterThan(0);
		expect(counts.length).toBeLessThanOrEqual(3);
		expect(counts.at(-1)).toBe(t.app.realtime.roomSize(`playlist:${allowed}`));
	});

	it('sends no presence in event rooms', async () => {
		const a = await open(user);
		let received = false;
		a.on('room:presence', () => (received = true));
		await emitAck(a, 'room:join', { kind: 'event', id: allowed });
		await emitAck(await open(other), 'room:join', { kind: 'event', id: allowed });
		await new Promise((r) => setTimeout(r, 200));
		expect(received).toBe(false);
	});

	it('refuses to leave a room the socket is not in, without telling its members', async () => {
		// Lets the presence of earlier tests go out first.
		await wait(1100);
		const member = await open(user);
		await emitAck(member, 'room:join', { kind: 'playlist', id: allowed });
		let received = false;
		member.on('room:presence', () => (received = true));
		const outsider = await open(other);
		const res = await emitAck(outsider, 'room:leave', { kind: 'playlist', id: allowed });
		expect(res).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
		await new Promise((r) => setTimeout(r, 200));
		expect(received).toBe(false);
	});

	it('leaves again when access is withdrawn during the join', async () => {
		const racy = randomUUID();
		let calls = 0;
		// Allowed on the first check, refused right after: the join must not stick.
		t.app.realtime.registerRoom('remote', async (_userId, id) => id === racy && ++calls === 1);
		const s = await open(user);
		const res = await emitAck(s, 'room:join', { kind: 'remote', id: racy });
		expect(res).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
		expect(t.app.realtime.roomSize(`remote:${racy}`)).toBe(0);
	});

	it('refuses a room the module does not allow', async () => {
		const s = await open(user);
		const res = await emitAck(s, 'room:join', { kind: 'event', id: randomUUID() });
		expect(res).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
	});

	it('validates the payload', async () => {
		const s = await open(user);
		const err = nextEvent<{ code: string }>(s, 'error');
		const res = await emitAck(s, 'room:join', { kind: 'nope', id: 1 });
		expect(res).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
		expect((await err).code).toBe('VALIDATION_ERROR');
	});

	it('kick removes a user from a room', async () => {
		const s = await open(other);
		await emitAck(s, 'room:join', { kind: 'event', id: allowed });
		await t.app.realtime.kick(other.id, `event:${allowed}`);
		let received = false;
		s.once('test:kicked', () => (received = true));
		t.app.realtime.emitTo(`event:${allowed}`, 'test:kicked', {});
		await new Promise((r) => setTimeout(r, 200));
		expect(received).toBe(false);
	});
});

describe('abuse', () => {
	it('drops a socket that floods events', async () => {
		const s = await open(user);
		const closed = nextEvent(s, 'disconnect');
		for (let i = 0; i < 40; i++) s.emit('room:leave', { kind: 'event', id: allowed });
		await closed;
		expect(s.connected).toBe(false);
	});

	it('refills the event budget with time', async () => {
		const s = await open(user);
		const spend = (n: number) =>
			Promise.all(
				Array.from({ length: n }, () =>
					emitAck(s, 'room:join', { kind: 'event', id: allowed }),
				),
			);
		await spend(SOCKET_EVENTS_PER_SEC);
		await wait(600);
		await spend(SOCKET_EVENTS_PER_SEC / 2);
		expect(s.connected).toBe(true);
	});

	it(`caps the sockets of one user at ${MAX_SOCKETS_PER_USER}`, async () => {
		const [flooder] = await createUsers(t, 1);
		const tries = await Promise.allSettled(
			Array.from({ length: 40 }, () => connectSocket(url, flooder!)),
		);
		const opened = tries.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
		sockets.push(...opened);
		await wait(100);
		expect(opened.filter((s) => s.connected).length).toBeLessThanOrEqual(MAX_SOCKETS_PER_USER);
		expect(t.app.realtime.roomSize(`user:${flooder!.id}`)).toBe(MAX_SOCKETS_PER_USER);
		await expect(open(flooder!)).rejects.toThrow('RATE_LIMITED');
		// A closed socket frees its place.
		opened.find((s) => s.connected)!.close();
		await wait(100);
		expect((await open(flooder!)).connected).toBe(true);
	});
});

describe('disconnect helpers', () => {
	it('disconnectDevice closes only the sockets of that device', async () => {
		const [phone, other1] = [await open(user), await open(other)];
		const closed = nextEvent(phone, 'disconnect');
		t.app.realtime.disconnectDevice(await deviceOf(user));
		await closed;
		expect(other1.connected).toBe(true);
	});

	it('disconnectUser closes every socket of that user', async () => {
		const [a, b, c] = [await open(other), await open(other), await open(user)];
		const closed = Promise.all([nextEvent(a, 'disconnect'), nextEvent(b, 'disconnect')]);
		t.app.realtime.disconnectUser(other.id);
		await closed;
		expect(c.connected).toBe(true);
	});
});

const lastLog = (where: object) =>
	t.prisma.actionLog.findFirst({ where, orderBy: { createdAt: 'desc' } });

describe('action log', () => {
	it('stores socket connect and disconnect', async () => {
		const s = await open(other);
		await vi.waitFor(async () =>
			expect(await lastLog({ userId: other.id, action: 'SOCKET connect' })).toMatchObject({
				status: 200,
				platform: 'ios',
				appVersion: '1.0.0',
			}),
		);
		s.close();
		await vi.waitFor(async () =>
			expect(await lastLog({ userId: other.id, action: 'SOCKET disconnect' })).toMatchObject({
				status: 200,
				device: 'iPhone 15',
			}),
		);
	});

	it('stores refused handshakes with the client info', async () => {
		const device = `Forged ${randomUUID()}`;
		await expect(open(null, { device })).rejects.toThrow('UNAUTHORIZED');
		await vi.waitFor(async () =>
			expect(await lastLog({ device, action: 'SOCKET connect' })).toMatchObject({
				userId: null,
				status: 401,
				platform: 'ios',
			}),
		);
	});

	it('stores socket actions with the client info', async () => {
		const s = await open(other);
		await emitAck(s, 'room:join', { kind: 'event', id: randomUUID() });
		// Rows are stored in batches, a moment after the action.
		await vi.waitFor(async () => {
			const row = await t.prisma.actionLog.findFirst({
				where: { userId: other.id, action: 'SOCKET room:join' },
				orderBy: { createdAt: 'desc' },
			});
			expect(row).toMatchObject({ status: 403, platform: 'ios', device: 'iPhone 15' });
		});
	});
});
