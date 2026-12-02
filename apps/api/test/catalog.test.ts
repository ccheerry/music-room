import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDeezerClient } from '../src/modules/catalog/deezer.js';
import { createLru } from '../src/lib/lru.js';
import { deezerTrack, fakeDeezerFetch, UNKNOWN_TRACK_ID } from './fixtures/deezer.js';
import {
	buildTestApp,
	call,
	closeTestApp,
	createUser,
	type TestApp,
	type TestUser,
} from './helpers.js';

let t: TestApp;
let user: TestUser;

beforeAll(async () => {
	t = await buildTestApp();
	user = await createUser(t);
});

afterAll(() => closeTestApp(t));

describe('GET /tracks/search', () => {
	it('returns normalised tracks', async () => {
		const res = await call(t, 'GET', '/tracks/search?q=daft%20punk', user);
		expect(res.statusCode).toBe(200);
		expect(res.json().items[0]).toEqual({
			id: 1,
			title: 'daft punk one',
			artist: 'Daft Punk',
			album: 'Discovery',
			coverUrl: 'https://cdn.deezer.test/cover/1.jpg',
			previewUrl: 'https://cdn.deezer.test/preview/1.mp3',
			durationSec: 215,
		});
	});

	it('needs a query and a token', async () => {
		expect((await call(t, 'GET', '/tracks/search?q=', user)).statusCode).toBe(400);
		expect((await call(t, 'GET', '/tracks/search?q=x')).statusCode).toBe(401);
	});
});

describe('GET /tracks/:deezerId', () => {
	it('stores a snapshot of the track', async () => {
		const id = 3000000 + Math.floor(Math.random() * 100000);
		const res = await call(t, 'GET', `/tracks/${id}`, user);
		expect(res.statusCode).toBe(200);
		expect(await t.prisma.track.findUnique({ where: { deezerId: id } })).toMatchObject({
			title: `Track ${id}`,
		});
	});

	it('takes ids past 2^31, as Deezer now has', async () => {
		const id = 3_602_074_142;
		const res = await call(t, 'GET', `/tracks/${id}`, user);
		expect(res.statusCode).toBe(200);
		expect(res.json().id).toBe(id);
	});

	it('asks Deezer again once the stored preview link is about to expire', async () => {
		const id = 3200000 + Math.floor(Math.random() * 100000);
		await call(t, 'GET', `/tracks/${id}`, user);
		await t.prisma.track.update({
			where: { deezerId: id },
			data: {
				previewUrl: 'https://cdn.deezer.test/expired.mp3',
				updatedAt: new Date(Date.now() - 11 * 60 * 1000),
			},
		});
		const res = await call(t, 'GET', `/tracks/${id}`, user);
		expect(res.json().previewUrl).toBe(`https://cdn.deezer.test/preview/${id}.mp3`);
	});

	it('answers 404 for a track Deezer does not know', async () => {
		const res = await call(t, 'GET', `/tracks/${UNKNOWN_TRACK_ID + 1}`, user);
		expect(res.statusCode).toBe(404);
		expect(res.json().error.code).toBe('TRACK_NOT_FOUND');
	});
});

describe('upstream errors', () => {
	it('reach the client with their own status and code, not as a 500', async () => {
		const down = await buildTestApp({
			deezerFetch: (async () => new Response('x', { status: 500 })) as typeof fetch,
		});
		const u = await createUser(down);
		const res = await call(down, 'GET', '/tracks/search?q=x', u);
		expect(res.statusCode).toBe(502);
		expect(res.json().error.code).toBe('CATALOG_UNAVAILABLE');
		await closeTestApp(down);
	});
});

describe('GET /genres', () => {
	it('drops the "All" pseudo-genre', async () => {
		const res = await call(t, 'GET', '/genres', user);
		expect(res.json()).toEqual([{ id: 132, name: 'Pop' }]);
	});
});

describe('Deezer client', () => {
	it('validates responses and maps a missing preview to null', async () => {
		const fetch = vi
			.fn()
			.mockResolvedValue(new Response(JSON.stringify({ ...deezerTrack(5), preview: '' })));
		const deezer = createDeezerClient({ fetch });
		expect((await deezer.track(5)).previewUrl).toBeNull();
	});

	it('accepts null covers and previews, as Deezer sends them', async () => {
		const body = {
			...deezerTrack(6),
			preview: null,
			album: { title: 'A', cover_medium: null },
		};
		const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
		expect(await createDeezerClient({ fetch }).track(6)).toMatchObject({
			coverUrl: null,
			previewUrl: null,
		});
	});

	it('answers 502 when Deezer sends something unexpected', async () => {
		const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ nope: true })));
		await expect(createDeezerClient({ fetch }).track(5)).rejects.toMatchObject({
			statusCode: 502,
		});
		const down = vi.fn().mockRejectedValue(new Error('timeout'));
		await expect(createDeezerClient({ fetch: down }).search('x', 5)).rejects.toMatchObject({
			statusCode: 502,
		});
	});

	it('stops at the quota with 503 CATALOG_BUSY', async () => {
		const deezer = createDeezerClient({
			fetch: fakeDeezerFetch,
			quota: { max: 3, windowMs: 60000 },
		});
		for (let i = 0; i < 3; i++) await deezer.search(`q${i}`, 5);
		await expect(deezer.search('one more', 5)).rejects.toMatchObject({
			statusCode: 503,
			code: 'CATALOG_BUSY',
		});
	});
});

describe('search cache', () => {
	it('asks Deezer once when the same search arrives many times at once', async () => {
		let calls = 0;
		const counting = await buildTestApp({
			deezerFetch: (async (...args: Parameters<typeof fetch>) => {
				calls++;
				await new Promise((r) => setTimeout(r, 50));
				return fakeDeezerFetch(...args);
			}) as typeof fetch,
		});
		try {
			const who = await createUser(counting);
			const answers = await Promise.all(
				Array.from({ length: 20 }, () =>
					call(counting, 'GET', '/tracks/search?q=stampede', who),
				),
			);
			expect(answers.every((r) => r.statusCode === 200)).toBe(true);
			expect(calls).toBe(1);
		} finally {
			await closeTestApp(counting);
		}
	});

	it('serves a repeated search without calling Deezer again', async () => {
		const fetch = vi.fn(fakeDeezerFetch);
		const { createCatalogService } = await import('../src/modules/catalog/service.js');
		const catalog = createCatalogService({
			prisma: t.prisma,
			deezer: createDeezerClient({ fetch }),
		});
		await catalog.search('Daft Punk', 10);
		await catalog.search('daft punk', 10);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('expires and evicts entries', () => {
		let now = 0;
		const lru = createLru<number>(2, 100, () => now);
		lru.set('a', 1);
		lru.set('b', 2);
		lru.get('a');
		lru.set('c', 3);
		expect(lru.get('b')).toBeUndefined();
		expect(lru.get('a')).toBe(1);
		now = 200;
		expect(lru.get('c')).toBeUndefined();
	});
});

describe('track snapshots under concurrency', () => {
	it('stores a new track once when many requests ask for it at the same time', async () => {
		const id = 7_000_000 + Math.floor(Math.random() * 100_000);
		const results = await Promise.all(
			Array.from({ length: 10 }, () => call(t, 'GET', `/tracks/${id}`, user)),
		);
		expect(results.map((r) => r.statusCode)).toEqual(results.map(() => 200));
		expect(await t.prisma.track.count({ where: { deezerId: id } })).toBe(1);
	});
});

describe('track snapshots from the service', () => {
	const service = async (fetch: typeof globalThis.fetch) => {
		const { createCatalogService } = await import('../src/modules/catalog/service.js');
		return createCatalogService({ prisma: t.prisma, deezer: createDeezerClient({ fetch }) });
	};
	const randomId = () => 7_500_000 + Math.floor(Math.random() * 100_000);

	it('asks Deezer once for a track requested many times at once', async () => {
		const fetch = vi.fn(async (...args: Parameters<typeof globalThis.fetch>) => {
			await new Promise((r) => setTimeout(r, 30));
			return fakeDeezerFetch(...args);
		});
		const catalog = await service(fetch as typeof globalThis.fetch);
		const id = randomId();
		await Promise.all(Array.from({ length: 10 }, () => catalog.getTrack(id)));
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('serves the stored snapshot when Deezer is down', async () => {
		const id = randomId();
		await (await service(fakeDeezerFetch)).getTrack(id);
		await t.prisma.track.update({
			where: { deezerId: id },
			data: { updatedAt: new Date(Date.now() - 11 * 60 * 1000) },
		});
		const down = await service(
			(async () => new Response('x', { status: 500 })) as typeof fetch,
		);
		expect((await down.getTrack(id)).id).toBe(id);
		await expect(down.getTrack(randomId())).rejects.toMatchObject({ statusCode: 502 });
	});

	it('finds a track Deezer answered under another id without asking again', async () => {
		const asked = randomId();
		const answered = asked + 1;
		const fetch = vi.fn(async () => new Response(JSON.stringify(deezerTrack(answered))));
		const catalog = await service(fetch as unknown as typeof globalThis.fetch);
		expect((await catalog.getTrack(asked)).id).toBe(answered);
		expect((await catalog.getTrack(asked)).id).toBe(answered);
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
