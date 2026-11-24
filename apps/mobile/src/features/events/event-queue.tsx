import type { QueueEntry } from '@music-room/shared';
import { StyleSheet } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { tabular } from '@/constants/theme';
import { TrackRow } from '@/features/catalog/track-row';

type EventQueueProps = {
	queue: QueueEntry[];
	myVotes: string[];
	canVote: boolean;
	onVote: (entry: QueueEntry, voted: boolean) => void;
};

// Server-ranked queue; rows slide to their new place when the order changes.
export function EventQueue({ queue, myVotes, canVote, onVote }: EventQueueProps) {
	if (queue.length === 0) {
		return (
			<ThemedText themeColor="textSecondary" style={styles.empty}>
				The queue is empty. Suggest a track!
			</ThemedText>
		);
	}
	return queue.map((entry, i) => {
		const voted = myVotes.includes(entry.id);
		const votes = `${entry.votes} vote${entry.votes === 1 ? '' : 's'}`;
		return (
			<Animated.View key={entry.id} layout={LinearTransition}>
				<TrackRow
					track={entry.track}
					subtitle={`${entry.track.artist} · ${votes}`}
					leading={
						<ThemedText
							type="headline"
							themeColor={i === 0 ? undefined : 'textSecondary'}
							style={[styles.rank, tabular]}
						>
							{i + 1}
						</ThemedText>
					}
				>
					{canVote && (
						<Button
							label={voted ? 'Voted' : 'Vote'}
							icon={voted ? 'check' : 'vote'}
							size="compact"
							variant={voted ? 'primary' : 'secondary'}
							onPress={() => onVote(entry, voted)}
						/>
					)}
				</TrackRow>
			</Animated.View>
		);
	});
}

const styles = StyleSheet.create({
	rank: { minWidth: 22, textAlign: 'center' },
	empty: { paddingVertical: 24, textAlign: 'center' },
});
