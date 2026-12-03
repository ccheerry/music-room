import argon2 from 'argon2';
import { generateNKeysBetween } from 'fractional-indexing';
import { createPrisma } from '../src/db.js';
import { createDeezerClient } from '../src/modules/catalog/deezer.js';

// Demo accounts, all with the password below. Safe to run several times.
const PASSWORD = 'musicroom1';

// Alice and Bob are on the paid plan, Carol and Dave on the free one.
const USERS: {
	name: string;
	publicInfo: object;
	friendsInfo: object;
	privateInfo: object;
	musicPrefs: string[];
	plan?: 'FREE' | 'PREMIUM';
}[] = [
	{
		name: 'Alice',
		publicInfo: { city: 'Madrid', bio: 'Always on the dance floor' },
		friendsInfo: { phone: '+34 600 000 001' },
		privateInfo: { birthday: '1995-04-12' },
		musicPrefs: ['Electro', 'Pop'],
		plan: 'PREMIUM',
	},
	{
		name: 'Bob',
		publicInfo: { city: 'Paris' },
		friendsInfo: { bio: 'Plays guitar on Sundays' },
		privateInfo: { phone: '+33 600 000 002' },
		musicPrefs: ['Rock', 'Jazz'],
		plan: 'PREMIUM',
	},
	{
		name: 'Carol',
		publicInfo: { bio: 'Hip-hop head' },
		friendsInfo: { city: 'Lisbon' },
		privateInfo: {},
		musicPrefs: ['Rap/Hip Hop'],
	},
	{ name: 'Dave', publicInfo: {}, friendsInfo: {}, privateInfo: {}, musicPrefs: [] },
];

// [requester, addressee, accepted]
const FRIENDSHIPS: [string, string, boolean][] = [
	['Alice', 'Bob', true],
	['Alice', 'Carol', true],
	['Dave', 'Alice', false],
];

const prisma = createPrisma(process.env.DATABASE_URL ?? '');
const passwordHash = await argon2.hash(PASSWORD);
const ids = new Map<string, string>();

for (const u of USERS) {
	const email = `${u.name.toLowerCase()}@musicroom.local`;
	const data = {
		displayName: u.name,
		publicInfo: u.publicInfo,
		friendsInfo: u.friendsInfo,
		privateInfo: u.privateInfo,
		musicPrefs: u.musicPrefs,
		plan: u.plan ?? 'FREE',
	};
	const user = await prisma.user.upsert({
		where: { email },
		update: data,
		create: { ...data, email, passwordHash, emailVerifiedAt: new Date() },
	});
	ids.set(u.name, user.id);
}

for (const [from, to, accepted] of FRIENDSHIPS) {
	const [userAId, userBId] = [ids.get(from)!, ids.get(to)!].sort() as [string, string];
	await prisma.friendship.upsert({
		where: { userAId_userBId: { userAId, userBId } },
		update: {},
		create: {
			userAId,
			userBId,
			requesterId: ids.get(from)!,
			status: accepted ? 'ACCEPTED' : 'PENDING',
		},
	});
}

// Deezer ids of the demo playlist: Me sabe a humo (Los Chunguitos), Los coches chocones
// (Los Desgraciaus).
const PLAYLIST_TRACKS = [78631731, 71597567];

// Track rows come from Deezer, like a track added from the app; none when it is unreachable.
async function demoTracks(): Promise<number[]> {
	const deezer = createDeezerClient();
	try {
		const tracks = await Promise.all(PLAYLIST_TRACKS.map((id) => deezer.track(id)));
		for (const { id, ...data } of tracks) {
			await prisma.track.upsert({
				where: { deezerId: id },
				create: { deezerId: id, ...data },
				update: data,
			});
		}
		return tracks.map((t) => t.id);
	} catch (err) {
		process.stderr.write(`Demo playlist left empty, Deezer unreachable: ${String(err)}\n`);
		return [];
	}
}

// A demo event and playlist owned by Alice.
const alice = ids.get('Alice')!;
const bob = ids.get('Bob')!;
if (!(await prisma.event.findFirst({ where: { ownerId: alice, name: 'Friday party' } }))) {
	await prisma.event.create({
		data: { ownerId: alice, name: 'Friday party', invites: { create: { userId: bob } } },
	});
}
if (!(await prisma.playlist.findFirst({ where: { ownerId: alice, name: 'Roneo gitano' } }))) {
	const trackIds = await demoTracks();
	const positions = generateNKeysBetween(null, null, trackIds.length);
	await prisma.playlist.create({
		data: {
			ownerId: alice,
			name: 'Roneo gitano',
			editLicense: 'INVITED',
			members: { create: { userId: bob } },
			entries: {
				create: trackIds.map((trackId, i) => ({
					trackId,
					position: positions[i]!,
					addedById: alice,
				})),
			},
		},
	});
}

await prisma.$disconnect();
process.stdout.write(`Seeded ${USERS.length} users (password: ${PASSWORD})\n`);
