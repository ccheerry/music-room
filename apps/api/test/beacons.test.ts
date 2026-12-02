import { randomUUID } from 'node:crypto';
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
let guest: TestUser;
let stranger: TestUser;

beforeAll(async () => {
	t = await buildTestApp();
	[owner, guest, stranger] = (await createUsers(t, 3)) as [TestUser, TestUser, TestUser];
});

afterAll(() => closeTestApp(t));

const newBeacon = () => ({ uuid: randomUUID(), major: 1, minor: 2 });
const nearby = (user: TestUser, b: { uuid: string; major: number; minor: number }) =>
	call(t, 'GET', `/events/nearby?uuid=${b.uuid}&major=${b.major}&minor=${b.minor}`, user);

async function eventWith(body: object) {
	const res = await call(t, 'POST', '/events', owner, { name: 'Beach party', ...body });
	expect(res.statusCode).toBe(201);
	return res.json();
}

describe('event announced by a beacon', () => {
	it('tells a phone nearby the event, its music and its queue', async () => {
		const beacon = newBeacon();
		const event = await eventWith({ genre: 'Reggae', beacon });
		await call(t, 'POST', `/events/${event.id}/tracks`, owner, { deezerId: 8101 });
		await call(t, 'POST', `/events/${event.id}/tracks`, owner, { deezerId: 8102 });

		const res = await nearby(stranger, beacon);

		expect(res.statusCode).toBe(200);
		const body = res.json();
		expect(body).toMatchObject({ id: event.id, name: 'Beach party', genre: 'Reggae' });
		expect(body.canVote).toBe(true);
		expect(body.nowPlaying?.id).toBe(8101);
		expect(body.queued).toBe(1);
	});

	it('shows the beacon to the owner only', async () => {
		const beacon = newBeacon();
		const event = await eventWith({ beacon });
		expect(event.beacon).toEqual(beacon);
		const seen = (await call(t, 'GET', `/events/${event.id}`, stranger)).json();
		expect(seen.beacon).toBeNull();
	});

	it('answers 404 for an unknown beacon', async () => {
		expect((await nearby(stranger, newBeacon())).statusCode).toBe(404);
	});

	it('keeps a private event hidden from people who are not invited', async () => {
		const beacon = newBeacon();
		const event = await eventWith({ beacon, visibility: 'PRIVATE' });
		expect((await nearby(stranger, beacon)).statusCode).toBe(404);
		await call(t, 'POST', `/events/${event.id}/invites`, owner, { userId: guest.id });
		expect((await nearby(guest, beacon)).statusCode).toBe(200);
	});

	it('gives one beacon to one event, and frees it when cleared', async () => {
		const beacon = newBeacon();
		const first = await eventWith({ beacon });
		const clash = await call(t, 'POST', '/events', owner, { name: 'Other', beacon });
		expect(clash.statusCode).toBe(409);
		expect(clash.json().error.code).toBe('BEACON_TAKEN');

		const other = await eventWith({});
		const moved = await call(t, 'PATCH', `/events/${other.id}`, owner, { beacon });
		expect(moved.statusCode).toBe(409);

		await call(t, 'PATCH', `/events/${first.id}`, owner, { beacon: null });
		expect((await call(t, 'PATCH', `/events/${other.id}`, owner, { beacon })).statusCode).toBe(
			200,
		);
		expect((await nearby(stranger, beacon)).json().id).toBe(other.id);
	});

	it('updates and clears the genre', async () => {
		const event = await eventWith({ genre: 'Jazz' });
		const cleared = await call(t, 'PATCH', `/events/${event.id}`, owner, { genre: '' });
		expect(cleared.json().genre).toBeNull();
	});

	it('refuses out-of-range beacon parts', async () => {
		const res = await call(t, 'POST', '/events', owner, {
			name: 'Bad',
			beacon: { uuid: randomUUID(), major: 70000, minor: 1 },
		});
		expect(res.statusCode).toBe(400);
		const query = await call(t, 'GET', `/events/nearby?uuid=nope&major=1&minor=1`, owner);
		expect(query.statusCode).toBe(400);
	});
});
