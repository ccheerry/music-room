import type { Track } from '@music-room/shared';
import { Directory, File, Paths } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { getTrack } from '@/api/catalog';

// Browsers have no app file system: previews are downloaded on phones only.
export const downloadsAvailable = Platform.OS !== 'web';

type DownloadsState = {
	// Deezer track id → local file of its preview.
	files: Record<string, string>;
	progress: { done: number; total: number } | null;
};

export const useDownloads = create<DownloadsState>()(
	persist((): DownloadsState => ({ files: {}, progress: null }), {
		name: 'downloads',
		storage: createJSONStorage(() => AsyncStorage),
		partialize: (s) => ({ files: s.files }),
	}),
);

const folder = () => new Directory(Paths.document, 'previews');

export function localPreview(trackId: number): string | null {
	const uri = useDownloads.getState().files[trackId];
	return uri && new File(uri).exists ? uri : null;
}

export const isDownloaded = (tracks: Track[], files: Record<string, string>) =>
	tracks.every((t) => !t.previewUrl || !!files[t.id]);

// Asks fresh preview links first (they expire minutes after Deezer signs them), then stores
// each file. Returns how many could not be downloaded.
export async function downloadTracks(tracks: Track[]): Promise<number> {
	const todo = tracks.filter((t) => t.previewUrl && !localPreview(t.id));
	if (todo.length === 0) return 0;
	const dir = folder();
	dir.create({ idempotent: true, intermediates: true });
	let failed = 0;
	for (const [i, track] of todo.entries()) {
		useDownloads.setState({ progress: { done: i, total: todo.length } });
		try {
			const fresh = await getTrack(track.id);
			if (!fresh.previewUrl) continue;
			const file = await File.downloadFileAsync(
				fresh.previewUrl,
				new File(dir, `${track.id}.mp3`),
				{ idempotent: true },
			);
			useDownloads.setState((s) => ({ files: { ...s.files, [track.id]: file.uri } }));
		} catch {
			failed++;
		}
	}
	useDownloads.setState({ progress: null });
	return failed;
}

export function clearDownloads(): void {
	try {
		const dir = folder();
		if (dir.exists) dir.delete();
	} catch {
		// Nothing stored yet, or already gone.
	}
	useDownloads.setState({ files: {}, progress: null });
}
