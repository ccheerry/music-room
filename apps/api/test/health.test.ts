import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildTestApp, closeTestApp, type TestApp } from './helpers.js';

describe('GET /api/v1/health', () => {
	let t: TestApp;
	let app: FastifyInstance;

	beforeAll(async () => {
		t = await buildTestApp();
		app = t.app;
	});

	afterAll(() => closeTestApp(t));

	it('reports ok when the database answers', async () => {
		const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({ status: 'ok', db: 'ok' });
	});

	it('never adds process metrics unless the server enables them', async () => {
		const res = await app.inject({ method: 'GET', url: '/api/v1/health?verbose=true' });
		expect(res.statusCode).toBe(200);
		expect(res.json().metrics).toBeUndefined();
	});

	it('adds process metrics only when asked with verbose, once enabled', async () => {
		const verbose = await buildTestApp({ env: { HEALTH_VERBOSE: 'true' } });
		const plain = await verbose.app.inject({ method: 'GET', url: '/api/v1/health' });
		expect(plain.json().metrics).toBeUndefined();
		const res = await verbose.app.inject({
			method: 'GET',
			url: '/api/v1/health?verbose=true',
		});
		await closeTestApp(verbose);
		expect(res.statusCode).toBe(200);
		const { metrics } = res.json();
		expect(metrics.rssMb).toBeGreaterThan(0);
		expect(metrics.eventLoopDelayMs.p99).toBeGreaterThanOrEqual(0);
		expect(metrics.dbConnections).toBeGreaterThan(0);
	});

	it('answers unknown routes with the error envelope', async () => {
		const res = await app.inject({ method: 'GET', url: '/nope' });
		expect(res.statusCode).toBe(404);
		expect(res.json()).toEqual({ error: { code: 'NOT_FOUND', message: 'Not found' } });
	});
});

describe('CORS', () => {
	let t: TestApp;

	beforeAll(async () => {
		t = await buildTestApp();
	});

	afterAll(() => closeTestApp(t));

	it('answers the preflight of an allowed origin only', async () => {
		const preflight = (origin: string) =>
			t.app.inject({
				method: 'OPTIONS',
				url: '/api/v1/auth/login',
				headers: { origin, 'access-control-request-method': 'POST' },
			});
		const allowed = await preflight('http://localhost:8081');
		expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:8081');
		const other = await preflight('https://evil.example');
		expect(other.headers['access-control-allow-origin']).toBeUndefined();
	});
});
