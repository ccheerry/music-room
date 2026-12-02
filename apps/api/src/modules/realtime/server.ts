import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import type { FastifyBaseLogger } from 'fastify';
import {
	type Ack,
	type ClientToServerEvents,
	ClientHeaders,
	RoomRef,
	type RoomKind,
	type ServerToClientEvents,
	SOCKET_EVENTS_PER_SEC,
	SocketErrorCode,
	roomName,
} from '@music-room/shared';
import type { ActionEntry, ActionLogWriter } from '../../plugins/action-log.js';
import type { AccessClaims } from '../../plugins/auth.js';
import { createPresence } from './presence.js';

export type SocketData = {
	userId: string;
	deviceId: string | null;
	client: { platform: string; device: string; appVersion: string };
};
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, object, SocketData>;
type Authorize = (userId: string, id: string) => Promise<boolean>;
// Handler of a module-specific client event; returns the ack to send.
export type SocketHandler = (socket: AppSocket, payload: unknown) => Promise<Ack>;

// What other modules see of the realtime layer: no Socket.IO types leak out.
export type Realtime = {
	emitTo: (room: string, event: string, payload: unknown) => void;
	registerRoom: (kind: RoomKind, authorize: Authorize) => void;
	on: (event: string, handler: SocketHandler) => void;
	kick: (userId: string, room: string) => Promise<void>;
	// Asks the room's module again about everyone in it; those refused leave.
	recheck: (room: string) => Promise<void>;
	roomSize: (room: string) => number;
	// Closes every live socket of a device (removed, logged out) or of a user.
	disconnectDevice: (deviceId: string) => void;
	disconnectUser: (userId: string) => void;
};

type RealtimeDeps = {
	server: HttpServer;
	corsOrigins: string[];
	verify: (token: string) => AccessClaims;
	actionLog: ActionLogWriter;
	log: FastifyBaseLogger;
};

// Live sockets one user may hold at once (phone, tablet, web...).
export const MAX_SOCKETS_PER_USER = 5;
const MAX_FIELD = 100;

const fail = (code: string, message: string): Ack => ({ ok: false, error: { code, message } });

const parseRoom = (room: string): RoomRef | null => {
	const [kind, id] = room.split(':');
	const ref = RoomRef.safeParse({ kind, id });
	return ref.success ? ref.data : null;
};

export const disconnectDevice = (io: AppServer, deviceId: string): void =>
	io.in(`device:${deviceId}`).disconnectSockets(true);
export const disconnectUser = (io: AppServer, userId: string): void =>
	io.in(`user:${userId}`).disconnectSockets(true);

// Client info of a refused handshake, kept loose: it is only logged.
function handshakeClient(socket: AppSocket): ActionEntry {
	const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>;
	const field = (value: unknown, header: string) =>
		String(value ?? socket.handshake.headers[header] ?? 'unknown').slice(0, MAX_FIELD);
	return {
		userId: null,
		deviceId: null,
		platform: field(auth.platform, 'x-platform'),
		device: field(auth.device, 'x-device'),
		appVersion: field(auth.appVersion, 'x-app-version'),
		action: 'SOCKET connect',
		status: 401,
	};
}

export function createRealtime({ server, corsOrigins, verify, actionLog, log }: RealtimeDeps) {
	const io: AppServer = new Server(server, {
		cors: { origin: corsOrigins },
		// Socket payloads are small JSON messages.
		maxHttpBufferSize: 100 * 1024,
	});
	const rooms = new Map<RoomKind, Authorize>();
	const handlers = new Map<string, SocketHandler>();

	const record = (entry: ActionEntry) => {
		log.info(entry, 'action');
		actionLog.write(entry);
	};
	const writeLog = (socket: AppSocket, action: string, status: number) => {
		const { userId, deviceId, client } = socket.data;
		record({ userId, deviceId, ...client, action: `SOCKET ${action}`, status });
	};

	const roomSize = (room: string) => io.sockets.adapter.rooms.get(room)?.size ?? 0;
	const presence = createPresence((ref) =>
		io.to(roomName(ref)).emit('room:presence', { ...ref, count: roomSize(roomName(ref)) }),
	);
	server.on('close', presence.stop);

	io.use((socket, next) => {
		const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>;
		let claims: AccessClaims;
		try {
			claims = verify(String(auth.token ?? ''));
			const h = ClientHeaders.parse({
				'x-platform': auth.platform ?? socket.handshake.headers['x-platform'],
				'x-device': auth.device ?? socket.handshake.headers['x-device'],
				'x-app-version': auth.appVersion ?? socket.handshake.headers['x-app-version'],
			});
			socket.data = {
				userId: claims.sub,
				deviceId: claims.deviceId,
				client: {
					platform: h['x-platform'],
					device: h['x-device'],
					appVersion: h['x-app-version'],
				},
			};
		} catch {
			record(handshakeClient(socket));
			return next(new Error(SocketErrorCode.Unauthorized));
		}
		if (roomSize(`user:${claims.sub}`) >= MAX_SOCKETS_PER_USER) {
			writeLog(socket, 'connect', 429);
			return next(new Error(SocketErrorCode.RateLimited));
		}
		// Expired tokens are not kept: the client reconnects with a fresh one.
		const exp = (claims as AccessClaims & { exp?: number }).exp;
		if (exp) {
			const timer = setTimeout(() => socket.disconnect(true), exp * 1000 - Date.now());
			socket.on('disconnect', () => clearTimeout(timer));
		}
		next();
	});

	io.on('connection', (socket: AppSocket) => {
		// Handshakes in flight together all pass the check above: the cap is enforced here.
		if (roomSize(`user:${socket.data.userId}`) >= MAX_SOCKETS_PER_USER) {
			writeLog(socket, 'connect', 429);
			socket.emit('error', {
				code: SocketErrorCode.RateLimited,
				message: 'Too many sockets',
			});
			socket.disconnect(true);
			return;
		}
		void socket.join(`user:${socket.data.userId}`);
		if (socket.data.deviceId) void socket.join(`device:${socket.data.deviceId}`);
		writeLog(socket, 'connect', 200);

		// Token bucket, refilled from the time elapsed since the last event.
		let tokens = SOCKET_EVENTS_PER_SEC;
		let refilledAt = Date.now();
		socket.on('disconnecting', () => {
			for (const room of socket.rooms) {
				const ref = parseRoom(room);
				if (ref) setImmediate(() => presence.notify(ref));
			}
		});
		socket.on('disconnect', () => writeLog(socket, 'disconnect', 200));

		socket.use(([event], next) => {
			const now = Date.now();
			tokens = Math.min(
				SOCKET_EVENTS_PER_SEC,
				tokens + ((now - refilledAt) / 1000) * SOCKET_EVENTS_PER_SEC,
			);
			refilledAt = now;
			if (tokens >= 1) {
				tokens -= 1;
				return next();
			}
			writeLog(socket, String(event), 429);
			socket.emit('error', { code: SocketErrorCode.RateLimited, message: 'Too many events' });
			socket.disconnect(true);
		});

		// Wraps a handler: validation errors, logging and a guaranteed ack.
		const handle =
			(event: string, run: (payload: unknown) => Promise<Ack>) =>
			async (payload: unknown, ack?: unknown) => {
				let result: Ack;
				try {
					result = await run(payload);
				} catch (err) {
					log.error({ err }, 'socket handler failed');
					result = fail('INTERNAL_ERROR', 'Internal error');
				}
				const status = result.ok
					? 200
					: result.error.code === SocketErrorCode.Invalid
						? 400
						: result.error.code === SocketErrorCode.Forbidden
							? 403
							: 409;
				writeLog(socket, event, status);
				if (!result.ok) socket.emit('error', result.error);
				if (typeof ack === 'function') ack(result);
			};

		const allowed = async (ref: RoomRef) => {
			const authorize = rooms.get(ref.kind);
			return !!authorize && (await authorize(socket.data.userId, ref.id));
		};

		socket.on(
			'room:join',
			handle('room:join', async (payload) => {
				const ref = RoomRef.safeParse(payload);
				if (!ref.success) return fail(SocketErrorCode.Invalid, 'Invalid room');
				const forbidden = fail(SocketErrorCode.Forbidden, 'You cannot join this room');
				if (!(await allowed(ref.data))) return forbidden;
				const room = roomName(ref.data);
				await socket.join(room);
				// Access may have been withdrawn between the check and the join.
				if (!(await allowed(ref.data))) {
					await socket.leave(room);
					return forbidden;
				}
				presence.notify(ref.data);
				return { ok: true };
			}),
		);

		socket.on(
			'room:leave',
			handle('room:leave', async (payload) => {
				const ref = RoomRef.safeParse(payload);
				if (!ref.success) return fail(SocketErrorCode.Invalid, 'Invalid room');
				const room = roomName(ref.data);
				if (!socket.rooms.has(room)) {
					return fail(SocketErrorCode.Invalid, 'You are not in this room');
				}
				await socket.leave(room);
				presence.notify(ref.data);
				return { ok: true };
			}),
		);

		for (const [event, handler] of handlers) {
			(socket as unknown as Socket).on(
				event,
				handle(event, (p) => handler(socket, p)),
			);
		}
	});

	const realtime: Realtime = {
		emitTo: (room, event, payload) =>
			(io.to(room) as unknown as { emit: (e: string, p: unknown) => void }).emit(
				event,
				payload,
			),
		registerRoom: (kind, authorize) => void rooms.set(kind, authorize),
		on: (event, handler) => void handlers.set(event, handler),
		kick: async (userId, room) => {
			io.in(`user:${userId}`).socketsLeave(room);
			const ref = parseRoom(room);
			if (ref) presence.notify(ref);
		},
		recheck: async (room) => {
			const ref = parseRoom(room);
			const authorize = ref && rooms.get(ref.kind);
			if (!ref || !authorize) return;
			const verdicts = new Map<string, boolean>();
			for (const socket of await io.in(room).fetchSockets()) {
				const { userId } = socket.data;
				if (!verdicts.has(userId)) verdicts.set(userId, await authorize(userId, ref.id));
				if (!verdicts.get(userId)) socket.leave(room);
			}
			presence.notify(ref);
		},
		roomSize,
		disconnectDevice: (deviceId) => disconnectDevice(io, deviceId),
		disconnectUser: (userId) => disconnectUser(io, userId),
	};

	return { io, realtime };
}

export { fail as socketFail };
