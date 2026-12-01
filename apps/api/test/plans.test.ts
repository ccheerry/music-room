import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
	buildTestApp,
	call,
	closeTestApp,
	createUsers,
	PASSWORD,
	type TestApp,
	type TestUser,
	uniqueEmail,
} from './helpers.js';

let t: TestApp;

beforeAll(async () => {
	t = await buildTestApp();
});

afterAll(() => closeTestApp(t));

async function freeUser(): Promise<TestUser> {
	const [user] = (await createUsers(t, 1)) as [TestUser];
	await t.prisma.user.update({ where: { id: user.id }, data: { plan: 'FREE' } });
	return user;
}

const zone = {
	lat: 40.4168,
	lng: -3.7038,
	radiusM: 200,
	startsAt: new Date(Date.now() - 3600_000).toISOString(),
	endsAt: new Date(Date.now() + 3600_000).toISOString(),
};
const createEvent = (user: TestUser, body: object = {}) =>
	call(t, 'POST', '/events', user, { name: 'Party', ...body });

describe('offers and switching', () => {
	it('lists both offers with the current one', async () => {
		const user = await freeUser();
		const res = await call(t, 'GET', '/plans', user);
		expect(res.statusCode).toBe(200);
		expect(res.json().current).toBe('FREE');
		expect(res.json().offers.map((o: { plan: string }) => o.plan)).toEqual(['FREE', 'PREMIUM']);
	});

	it('switches at once both ways and shows it on /me', async () => {
		const user = await freeUser();
		const up = await call(t, 'PUT', '/me/plan', user, { plan: 'PREMIUM' });
		expect(up.statusCode).toBe(200);
		expect(up.json().plan).toBe('PREMIUM');
		expect((await call(t, 'GET', '/me', user)).json().plan).toBe('PREMIUM');
		const down = await call(t, 'PUT', '/me/plan', user, { plan: 'FREE' });
		expect(down.json().plan).toBe('FREE');
	});

	it('refuses an unknown offer', async () => {
		const res = await call(t, 'PUT', '/me/plan', await freeUser(), { plan: 'GOLD' });
		expect(res.statusCode).toBe(400);
	});

	it('starts new accounts on the free plan', async () => {
		const email = uniqueEmail();
		await call(t, 'POST', '/auth/register', null, {
			email,
			password: PASSWORD,
			displayName: 'New',
		});
		expect((await t.prisma.user.findUniqueOrThrow({ where: { email } })).plan).toBe('FREE');
	});
});

describe('playlist editor', () => {
	it('needs Premium to create a playlist', async () => {
		const user = await freeUser();
		const res = await call(t, 'POST', '/playlists', user, { name: 'Mine' });
		expect(res.statusCode).toBe(403);
		expect(res.json().error.code).toBe('PREMIUM_REQUIRED');
		await call(t, 'PUT', '/me/plan', user, { plan: 'PREMIUM' });
		expect((await call(t, 'POST', '/playlists', user, { name: 'Mine' })).statusCode).toBe(201);
	});

	it('lets a free user edit a playlist someone shares with everyone', async () => {
		const [owner] = (await createUsers(t, 1)) as [TestUser];
		const id = (await call(t, 'POST', '/playlists', owner, { name: 'Open' })).json().id;
		const res = await call(t, 'POST', `/playlists/${id}/entries`, await freeUser(), {
			deezerId: 4242,
		});
		expect(res.statusCode).toBe(200);
	});

	it('keeps playlists after a downgrade', async () => {
		const [user] = (await createUsers(t, 1)) as [TestUser];
		const id = (await call(t, 'POST', '/playlists', user, { name: 'Kept' })).json().id;
		await call(t, 'PUT', '/me/plan', user, { plan: 'FREE' });
		const add = await call(t, 'POST', `/playlists/${id}/entries`, user, { deezerId: 4243 });
		expect(add.statusCode).toBe(200);
	});
});

describe('track vote', () => {
	it('needs Premium for a location license, on create and on update', async () => {
		const user = await freeUser();
		const located = await createEvent(user, { voteLicense: 'LOCATION', zone });
		expect(located.statusCode).toBe(403);
		expect(located.json().error.code).toBe('PREMIUM_REQUIRED');

		const open = await createEvent(user);
		expect(open.statusCode).toBe(201);
		const switched = await call(t, 'PATCH', `/events/${open.json().id}`, user, {
			voteLicense: 'LOCATION',
			zone,
		});
		expect(switched.statusCode).toBe(403);

		await call(t, 'PUT', '/me/plan', user, { plan: 'PREMIUM' });
		expect((await createEvent(user, { voteLicense: 'LOCATION', zone })).statusCode).toBe(201);
	});

	it('keeps a location event editable after a downgrade', async () => {
		const [user] = (await createUsers(t, 1)) as [TestUser];
		const id = (await createEvent(user, { voteLicense: 'LOCATION', zone })).json().id;
		await call(t, 'PUT', '/me/plan', user, { plan: 'FREE' });
		const res = await call(t, 'PATCH', `/events/${id}`, user, { name: 'Renamed' });
		expect(res.statusCode).toBe(200);
	});

	it('caps a free account at three events', async () => {
		const user = await freeUser();
		for (let i = 0; i < 3; i++) expect((await createEvent(user)).statusCode).toBe(201);
		const fourth = await createEvent(user);
		expect(fourth.statusCode).toBe(403);
		expect(fourth.json().error.code).toBe('PREMIUM_REQUIRED');
		await call(t, 'PUT', '/me/plan', user, { plan: 'PREMIUM' });
		expect((await createEvent(user)).statusCode).toBe(201);
	});

	it('does not let parallel creations overrun the cap', async () => {
		const user = await freeUser();
		const results = await Promise.all(Array.from({ length: 8 }, () => createEvent(user)));
		const codes = results.map((r) => r.statusCode).sort();
		expect(codes.filter((c) => c === 201)).toHaveLength(3);
		expect(codes.filter((c) => c === 403)).toHaveLength(5);
		expect(await t.prisma.event.count({ where: { ownerId: user.id } })).toBe(3);
	});
});
