import type { EventDetail, EventState, QueueEntry } from '@music-room/shared';
import { skipToken, useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useContext, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { errorMessage } from '@/api/errors';
import { eventKeys, getEvent, getEventState, skipTrack, unvote, vote } from '@/api/events';
import { Button } from '@/components/button';
import { CatalogHeader, catalogCode, Pulse } from '@/components/catalog';
import { IconButton } from '@/components/icon-button';
import { QueryStatus } from '@/components/query-status';
import { Screen } from '@/components/screen';
import { Section } from '@/components/section';
import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing } from '@/constants/theme';
import { ActionError } from '@/features/events/action-error';
import { EventQueue } from '@/features/events/event-queue';
import { LICENSE_LABELS } from '@/features/events/labels';
import { currentCoords } from '@/features/events/location';
import { NowPlaying } from '@/features/events/now-playing';
import { useEventPlayback } from '@/features/events/use-event-playback';
import { useOnline } from '@/features/offline/online';
import { useTheme } from '@/hooks/use-theme';
import { ConnectionBanner } from '@/realtime/connection-banner';
import { useRoom } from '@/realtime/use-room';

const FOLLOW_ONLY = 'You can still follow the queue.';

const when = (iso: string) =>
	new Date(iso).toLocaleString(undefined, {
		weekday: 'short',
		hour: 'numeric',
		minute: '2-digit',
	});

// Who may vote here, said where it matters: why a guest cannot, or what a vote checks.
export function votingNote(event: EventDetail, now = Date.now()): string | null {
	if (event.isOwner) return null;
	if (event.canVote) {
		return event.voteLicense === 'LOCATION' ? 'Your location is checked when you vote.' : null;
	}
	if (event.voteLicense === 'INVITED') {
		return `Only people the host invited can vote. ${FOLLOW_ONLY}`;
	}
	if (event.voteLicense === 'LOCATION' && event.zone) {
		if (now < Date.parse(event.zone.startsAt)) {
			return `Voting opens ${when(event.zone.startsAt)}, for people at the place.`;
		}
		return `Voting ended ${when(event.zone.endsAt)}. ${FOLLOW_ONLY}`;
	}
	return 'You can follow this event but not vote.';
}

// The server starts a suggestion at once when the event is idle, on the owner's phone.
export function idleHint(event: EventDetail): string {
	const then = 'Then the most voted track plays next.';
	if (event.isOwner) return `Suggest a track: it starts right away on this phone. ${then}`;
	if (event.canVote) return `Suggest a track: it starts right away on the host's phone. ${then}`;
	return `When someone suggests a track, it starts on the host's phone. ${then}`;
}

export default function EventScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return <EventView id={id} />;
}

// `embedded`: shown in the detail pane of the wide Events layout, with its own title.
export function EventView({ id, embedded }: { id: string; embedded?: boolean }) {
	const event = useQuery({ queryKey: eventKeys.detail(id), queryFn: () => getEvent(id) });
	const state = useQuery({ queryKey: eventKeys.state(id), queryFn: () => getEventState(id) });
	// Never fetched on its own: every state answer writes it, so a refresh keeps it right.
	const myVotes = useQuery<string[]>({ queryKey: eventKeys.votes(id), queryFn: skipToken });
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

	const needsCoords = event.data?.voteLicense === 'LOCATION' && !event.data.isOwner;
	// Stable, so queue rows only re-render when their own entry changes.
	// Rejects on failure: the queue row shows the error.
	const onVote = useCallback(
		async (entry: QueueEntry, voted: boolean) =>
			voted
				? unvote(id, entry.id)
				: vote(id, entry.id, needsCoords ? await currentCoords() : undefined),
		[id, needsCoords],
	);

	if (!event.data) {
		return (
			<Screen>
				<QueryStatus query={event} />
			</Screen>
		);
	}

	const e = event.data;
	const note = votingNote(e);
	const editButton = e.isOwner ? (
		<IconButton
			icon="edit"
			label="Edit event"
			onPress={() => router.push({ pathname: '/event/[id]/edit', params: { id } })}
		/>
	) : undefined;

	const code = catalogCode('EV', id);
	const queue = state.data?.queue ?? [];
	return (
		<View style={styles.page}>
			<Screen>
				{!embedded && (
					<Stack.Screen options={{ title: '', headerRight: () => editButton }} />
				)}
				<ConnectionBanner syncedAt={state.dataUpdatedAt || undefined} />
				<View>
					<CatalogHeader
						code={code}
						name={e.name}
						meta={`${e.isOwner ? 'Your event' : `By ${e.owner.displayName}`} · ${
							e.genre ? `${e.genre} · ` : ''
						}${LICENSE_LABELS[e.voteLicense]}`}
						action={embedded ? editButton : undefined}
					/>
					<Pulse values={queue.map((q) => q.votes)} highlight={0} />
				</View>
				<Section title="Now playing">
					<NowPlayingBlock
						id={id}
						current={state.data?.current ?? null}
						idleHint={idleHint(e)}
						canSkip={e.canSkip}
					/>
					{e.isOwner && (
						<ThemedText type="small" themeColor="textSecondary">
							This phone plays the music. Keep this event open.
						</ThemedText>
					)}
				</Section>
				{note && (
					<ThemedText type="small" themeColor="textSecondary">
						{note}
					</ThemedText>
				)}
				<Section title="Up next">
					{state.data && (
						<EventQueue
							queue={state.data.queue}
							myVotes={myVotes.data ?? []}
							canVote={e.canVote && online}
							onVote={onVote}
						/>
					)}
				</Section>
			</Screen>
			{e.canVote && <SuggestBar id={id} online={online} />}
		</View>
	);
}

type NowPlayingBlockProps = {
	id: string;
	current: EventState['current'];
	idleHint: string;
	canSkip: boolean;
};

// Now playing with the skip control of the owner (or a delegate) and its own error.
function NowPlayingBlock({ id, current, idleHint: hint, canSkip }: NowPlayingBlockProps) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const inFlight = useRef(false);

	const skip = async () => {
		if (inFlight.current) return;
		inFlight.current = true;
		setBusy(true);
		setError(null);
		try {
			await skipTrack(id, current?.entryId ?? null);
		} catch (err) {
			setError(errorMessage(err));
		} finally {
			inFlight.current = false;
			setBusy(false);
		}
	};

	return (
		<>
			<NowPlaying
				current={current}
				idleHint={hint}
				action={
					canSkip && (
						<IconButton
							icon="next"
							label="Skip track"
							size={26}
							disabled={busy}
							onPress={() => void skip()}
						/>
					)
				}
			/>
			<ActionError message={error} />
		</>
	);
}

// Bottom-anchored, in thumb reach, outside the scroll.
function SuggestBar({ id, online }: { id: string; online: boolean }) {
	const theme = useTheme();
	// Read from context: unit tests render screens without a provider.
	const bottomInset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
	return (
		<View
			style={[
				styles.bar,
				{
					backgroundColor: theme.background,
					borderTopColor: theme.separator,
					paddingBottom: Math.max(bottomInset, Spacing.three),
				},
			]}
		>
			<View style={styles.barContent}>
				{online ? (
					<Button
						label="Suggest a track"
						icon="add"
						onPress={() =>
							router.push({ pathname: '/event/[id]/suggest', params: { id } })
						}
					/>
				) : (
					<ThemedText
						type="small"
						themeColor="textSecondary"
						accessibilityLiveRegion="polite"
						style={styles.center}
					>
						Voting needs a connection: votes count only when the server receives them.
					</ThemedText>
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	page: { flex: 1 },
	center: { textAlign: 'center' },
	bar: {
		borderTopWidth: Rule,
		paddingHorizontal: Spacing.four - 4,
		paddingTop: Spacing.two,
	},
	// Same readable column as the page above it.
	barContent: { alignSelf: 'center', maxWidth: 720, width: '100%' },
});
