import { loadEnv } from './config/env.js';
import { createPrisma } from './db.js';
import { buildApp } from './app.js';
import { createSmtpMailer } from './mail/mailer.js';

const env = loadEnv();
const prisma = createPrisma(env.DATABASE_URL);
const app = await buildApp({ env, prisma, mailer: createSmtpMailer(env) });

type LogStream = { write: () => void; flushSync: () => void; end: () => void };

// The logger's destination, found by its symbol along the prototype chain.
function logStream(): LogStream | undefined {
	for (let o: object | null = app.log; o; o = Object.getPrototypeOf(o)) {
		const key = Object.getOwnPropertySymbols(o).find((s) => s.description === 'pino.stream');
		if (key) return (o as Record<symbol, LogStream>)[key];
	}
	return undefined;
}

// Once the terminal is closed every log write fails with EIO. Left alone, that error ends
// the process and the logger then retries its last line forever on exit: a hung server.
// The logs are dropped instead, as the logger itself does on EPIPE.
const lostOutput = (err: NodeJS.ErrnoException) =>
	err.syscall === 'write' && (err.code === 'EIO' || err.code === 'EPIPE');
process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
	if (!lostOutput(err)) {
		process.stderr.write(`${err.stack ?? err}\n`);
		process.exit(1);
	}
	const stream = logStream();
	if (stream) {
		const drop = () => undefined;
		stream.write = drop;
		stream.flushSync = drop;
		stream.end = drop;
	}
});

const shutdown = async () => {
	await app.close();
	await prisma.$disconnect();
	process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ host: env.HOST, port: env.PORT });
