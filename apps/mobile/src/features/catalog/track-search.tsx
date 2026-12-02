import type { Track } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { searchTracks } from '@/api/catalog';
import { errorMessage } from '@/api/errors';
import { Section } from '@/components/section';
import { Input } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { TrackRow } from '@/features/catalog/track-row';
import { useDebounced } from '@/hooks/use-debounced';

// Debounced Deezer search; what a tap does is up to the screen.
export function TrackSearch({
	onPick,
	actionLabel,
}: {
	onPick: (track: Track) => void;
	actionLabel?: string;
}) {
	const [query, setQuery] = useState('');
	const q = useDebounced(query.trim(), 400);
	const results = useQuery({
		queryKey: ['tracks', 'search', q],
		queryFn: () => searchTracks(q),
		enabled: q.length > 0,
		staleTime: 5 * 60 * 1000,
	});

	return (
		<>
			<Input
				accessibilityLabel="Search tracks"
				placeholder="Search tracks, artists, albums"
				value={query}
				onChangeText={setQuery}
				returnKeyType="search"
			/>
			{results.isError && (
				<ThemedText themeColor="danger">{errorMessage(results.error)}</ThemedText>
			)}
			{q.length > 0 && results.data?.items.length === 0 && (
				<ThemedText themeColor="textSecondary">No results</ThemedText>
			)}
			{q.length === 0 && (
				<ThemedText themeColor="textSecondary" style={styles.hint}>
					Search the Deezer catalog, then tap a track to{' '}
					{actionLabel ? `${actionLabel.toLowerCase()} it` : 'play its preview'}.
				</ThemedText>
			)}
			<Section>
				{results.data?.items.map((track) => (
					<TrackRow key={track.id} track={track} onPress={() => onPick(track)}>
						{actionLabel ? (
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`${actionLabel} ${track.title}`}
								hitSlop={12}
								onPress={() => onPick(track)}
								style={({ pressed }) => [styles.action, pressed && styles.pressed]}
							>
								<ThemedText type="smallBold" themeColor="accent">
									{actionLabel}
								</ThemedText>
							</Pressable>
						) : null}
					</TrackRow>
				))}
			</Section>
		</>
	);
}

const styles = StyleSheet.create({
	hint: { paddingVertical: 8 },
	action: { paddingHorizontal: 8, paddingVertical: 12 },
	pressed: { opacity: 0.6 },
});
