import { afterEach, describe, expect, it, vi } from 'vitest';
import { createActionLogWriter } from '../src/plugins/action-log.js';

const entry = (action: string, deviceId: string | null = null) => ({
	userId: null,
	deviceId,
	platform: 'ios',
	device: 'iPhone 15',
	appVersion: '1.0.0',
	action,
	status: 200,
});
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
type Row = ReturnType<typeof entry>;

function fakePrisma(failBatch = false) {
	const stored: Row[] = [];
	const actionLog = {
		createMany: vi.fn(async ({ data }: { data: Row[] }) => {
			if (failBatch) throw new Error('foreign key');
			stored.push(...data);
		}),
		create: vi.fn(async ({ data }: { data: Row }) => {
			if (data.deviceId) throw new Error('foreign key');
			stored.push(data);
		}),
		deleteMany: vi.fn<
			(args: { where: { createdAt: { lt: Date } } }) => Promise<{ count: number }>
		>(async () => ({ count: 3 })),
	};
	return { stored, actionLog };
}

describe('action log writer', () => {
	it('stores many actions with one query', async () => {
		const prisma = fakePrisma();
		const writer = createActionLogWriter(prisma as never, log as never);
		for (let i = 0; i < 50; i++) writer.write(entry(`GET /${i}`));
		await writer.close();
		expect(prisma.stored).toHaveLength(50);
		expect(prisma.actionLog.createMany).toHaveBeenCalledTimes(1);
	});

	it('never holds more than its limit: the overflow is dropped and reported', async () => {
		const prisma = fakePrisma();
		const writer = createActionLogWriter(prisma as never, log as never, { max: 10 });
		for (let i = 0; i < 25; i++) writer.write(entry(`GET /${i}`));
		await writer.close();
		expect(prisma.stored).toHaveLength(10);
		expect(log.warn).toHaveBeenCalledWith({ dropped: 15 }, expect.any(String));
	});

	it('keeps the rows of a removed device, without the device', async () => {
		const prisma = fakePrisma(true);
		const writer = createActionLogWriter(prisma as never, log as never);
		writer.write(entry('GET /a', '00000000-0000-4000-8000-000000000001'));
		writer.write(entry('GET /b'));
		await writer.close();
		expect(prisma.stored.map((r) => [r.action, r.deviceId])).toEqual([
			['GET /a', null],
			['GET /b', null],
		]);
	});
});

describe('action log retention', () => {
	afterEach(() => vi.useRealTimers());

	it('deletes the rows older than the retention period', async () => {
		const prisma = fakePrisma();
		const writer = createActionLogWriter(prisma as never, log as never, { retentionDays: 30 });
		const now = Date.now();
		await writer.prune();
		await writer.close();
		const before = prisma.actionLog.deleteMany.mock.calls[0]![0].where.createdAt.lt;
		expect(Math.abs(now - 30 * 86_400_000 - before.getTime())).toBeLessThan(1000);
		expect(log.info).toHaveBeenCalledWith(
			expect.objectContaining({ deleted: 3 }),
			expect.any(String),
		);
	});

	it('prunes on its own timer, and stops once closed', async () => {
		vi.useFakeTimers();
		const prisma = fakePrisma();
		const writer = createActionLogWriter(prisma as never, log as never, { pruneMs: 1000 });
		await vi.advanceTimersByTimeAsync(3000);
		const calls = prisma.actionLog.deleteMany.mock.calls.length;
		expect(calls).toBeGreaterThanOrEqual(3);
		await writer.close();
		await vi.advanceTimersByTimeAsync(5000);
		expect(prisma.actionLog.deleteMany).toHaveBeenCalledTimes(calls);
	});

	it('logs a failed prune instead of throwing', async () => {
		const prisma = fakePrisma();
		prisma.actionLog.deleteMany.mockRejectedValueOnce(new Error('down'));
		const writer = createActionLogWriter(prisma as never, log as never);
		await expect(writer.prune()).resolves.toBeUndefined();
		await writer.close();
		expect(log.error).toHaveBeenCalledWith({ err: expect.any(Error) }, expect.any(String));
	});
});
