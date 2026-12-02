import type { EventState, QueueEntry } from '@music-room/shared';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { errorMessage } from '@/api/errors';
import { eventKeys, getEvent, getEventState, skipTrack, unvote, vote } from '@/api/events';
import { Button } from '@/components/button';
import { IconButton } from '@/components/icon-button';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { ThemedText } from '@/components/themed-text';
import { EventQueue } from '@/features/events/event-queue';
import { LICENSE_LABELS } from '@/features/events/labels';
import { currentCoords } from '@/features/events/location';
import { NowPlayingCard } from '@/features/events/now-playing';
import { useEventPlayback } from '@/features/events/use-event-playback';
import { useOnline } from '@/features/offline/online';
import { ConnectionBanner } from '@/realtime/connection-banner';
import { useRoom } from '@/realtime/use-room';

export default function EventScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <EventView id={id} />;
}

// `embedded`: shown in the detail pane of the wide Events layout, with its own title.
export function EventView({ id, embedded }: { id: string; embedded?: boolean }) {
	const event = useQuery({ queryKey: eventKeys.detail(id), queryFn: () => getEvent(id) });
	const state = useQuery({ queryKey: eventKeys.state(id), queryFn: () => getEventState(id) });
	const myVotes = useQuery<string[]>({
		queryKey: eventKeys.votes(id),
		queryFn: () => [],
		staleTime: Infinity,
	});
	const [error, setError] = useState<string | null>(null);
	// Votes must be live: offline the queue is shown read-only.
	const online = useOnline();

	useRoom<EventState>({
		kind: 'event',
		id,
		stateEvent: 'event:state',
		queryKey: eventKeys.state(id),
		isFor: (s) => s.eventId === id,
		on: { 'event:deleted': () => router.dismissTo('/') },
	});
	useEventPlayback(id, state.data, !!event.data?.isOwner);

	const run = async (action: () => Promise<unknown>) => {
		setError(null);
		try {
			await action();
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	const needsCoords = event.data?.voteLicense === 'LOCATION' && !event.data.isOwner;
	const onVote = (entry: QueueEntry, voted: boolean) =>
		run(async () =>
			voted
				? unvote(id, entry.id)
				: vote(id, entry.id, needsCoords ? await currentCoords() : undefined),
		);

	if (!event.data) {
		return (
			<Screen>
				<QueryStatus query={event} />
			</Screen>
		);
	}

	const e = event.data;
	const editButton = e.isOwner ? (
		<IconButton
			icon="edit"
			label="Edit event"
			onPress={() => router.push({ pathname: '/event/[id]/edit', params: { id } })}
		/>
	) : undefined;
	return (
		<Screen title={embedded ? e.name : undefined} action={embedded ? editButton : undefined}>
			{!embedded && (
				<Stack.Screen options={{ title: e.name, headerRight: () => editButton }} />
			)}
			<ConnectionBanner syncedAt={state.dataUpdatedAt || undefined} />
			{e && (
				<ThemedText type="small" themeColor="textSecondary">
					{e.isOwner ? 'Your event' : `By ${e.owner.displayName}`} ·{' '}
					{e.genre ? `${e.genre} · ` : ''}
					{LICENSE_LABELS[e.voteLicense]}
					{e.isOwner ? ' · this phone plays the music' : ''}
				</ThemedText>
			)}
			<Section title="Now playing">
				<NowPlayingCard
					current={state.data?.current ?? null}
					action={
						e?.canSkip && (
							<IconButton
								icon="next"
								label="Skip track"
								size={26}
								onPress={() =>
									run(() => skipTrack(id, state.data?.current?.entryId ?? null))
								}
							/>
						)
					}
				/>
			</Section>
			{e?.canVote && !online ? (
				<ThemedText themeColor="textSecondary">
					Voting needs a connection: votes count only when the server receives them.
				</ThemedText>
			) : e?.canVote ? (
				<Button
					label="Suggest a track"
					icon="add"
					onPress={() => router.push({ pathname: '/event/[id]/suggest', params: { id } })}
				/>
			) : (
				e && (
					<ThemedText themeColor="textSecondary">
						You can follow this event but not vote.
					</ThemedText>
				)
			)}
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			<Section title="Up next">
				{state.data && (
					<EventQueue
						queue={state.data.queue}
						myVotes={myVotes.data ?? []}
						canVote={!!e?.canVote && online}
						onVote={onVote}
					/>
				)}
			</Section>
		</Screen>
	);
}
