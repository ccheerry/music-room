import type { QueueEntry } from '@music-room/shared';
import { memo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';

import { errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Spacing, tabular } from '@/constants/theme';
import { TrackRow } from '@/features/catalog/track-row';
import { ActionError } from '@/features/events/action-error';
import { useTheme } from '@/hooks/use-theme';

// Rank column + gap of a bare TrackRow: errors line up under the title.
const ERROR_INDENT = 32 + 12;

type EventQueueProps = {
	queue: QueueEntry[];
	myVotes: string[];
	canVote: boolean;
	// Settles when the server has answered; a rejection is shown under the row.
	onVote: (entry: QueueEntry, voted: boolean) => Promise<unknown>;
};

// Server-ranked queue; rows slide to their new place when the order changes.
export function EventQueue({ queue, myVotes, canVote, onVote }: EventQueueProps) {
	if (queue.length === 0) {
		return (
			<ThemedText themeColor="textSecondary" style={styles.empty}>
				{canVote ? 'The queue is empty. Suggest a track!' : 'The queue is empty.'}
			</ThemedText>
		);
	}
	// Keyed by entry: a row keeps its pending state and error while it moves.
	return queue.map((entry, i) => (
		<QueueRow
			key={entry.id}
			entry={entry}
			rank={i + 1}
			voted={myVotes.includes(entry.id)}
			canVote={canVote}
			onVote={onVote}
		/>
	));
}

type QueueRowProps = Omit<EventQueueProps, 'queue' | 'myVotes'> & {
	entry: QueueEntry;
	rank: number;
	voted: boolean;
};

// Every broadcast brings new entry objects: a row re-renders only when what it shows changed.
const sameRow = (a: QueueRowProps, b: QueueRowProps) =>
	a.entry.id === b.entry.id &&
	a.entry.votes === b.entry.votes &&
	a.rank === b.rank &&
	a.voted === b.voted &&
	a.canVote === b.canVote &&
	a.onVote === b.onVote;

const QueueRow = memo(function QueueRow({ entry, rank, voted, canVote, onVote }: QueueRowProps) {
	const theme = useTheme();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// The state update lands after a second quick tap; the ref does not.
	const inFlight = useRef(false);
	const leader = rank === 1;

	const press = async () => {
		if (inFlight.current) return;
		inFlight.current = true;
		setBusy(true);
		setError(null);
		try {
			await onVote(entry, voted);
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			inFlight.current = false;
			setBusy(false);
		}
	};

	return (
		<Animated.View
			layout={LinearTransition}
			style={rank > 1 && { borderTopColor: theme.separator, borderTopWidth: 1 }}
		>
			<TrackRow
				bare
				track={entry.track}
				leading={
					<ThemedText
						type="label"
						themeColor={leader ? undefined : 'textSecondary'}
						accessibilityLabel={leader ? 'Number 1, plays next' : `Number ${rank}`}
						style={[styles.rank, tabular]}
					>
						{String(rank).padStart(2, '0')}
					</ThemedText>
				}
			>
				<ThemedText
					type={leader ? 'headline' : 'default'}
					themeColor={leader ? undefined : 'textSecondary'}
					accessibilityLabel={`${entry.votes} vote${entry.votes === 1 ? '' : 's'}`}
					style={[styles.votes, tabular]}
				>
					{entry.votes}
				</ThemedText>
				{canVote && (
					<Button
						label={voted ? 'Voted' : 'Vote'}
						icon={voted ? 'check' : 'vote'}
						leading={
							busy ? (
								<ActivityIndicator
									size="small"
									color={voted ? theme.signal : theme.text}
								/>
							) : undefined
						}
						size="compact"
						variant={voted ? 'signal' : 'secondary'}
						disabled={busy}
						onPress={() => void press()}
					/>
				)}
			</TrackRow>
			<ActionError message={error} style={styles.error} />
		</Animated.View>
	);
}, sameRow);

const styles = StyleSheet.create({
	rank: { minWidth: 32 },
	votes: { minWidth: 28, textAlign: 'right' },
	empty: { paddingVertical: Spacing.four, textAlign: 'center' },
	error: { marginLeft: ERROR_INDENT, paddingBottom: Spacing.one },
});
