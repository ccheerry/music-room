import type { PlaylistEntry } from '@music-room/shared';
import { memo, useCallback } from 'react';
import { type AccessibilityActionEvent, Platform, Pressable, StyleSheet, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import {
	NestedReorderableList,
	type ReorderableListReorderEvent,
	useIsActive,
	useReorderableDrag,
} from 'react-native-reorderable-list';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, tabular } from '@/constants/theme';
import { TrackRow } from '@/features/catalog/track-row';
import { afterForDown, afterForDrop, afterForUp } from '@/features/playlists/apply-op';
import { useSwipeHint } from '@/features/playlists/swipe-hint';
import { useTheme } from '@/hooks/use-theme';

type PlaylistEntriesProps = {
	entries: PlaylistEntry[];
	canEdit: boolean;
	onMove: (entry: PlaylistEntry, afterEntryId: string | null) => void;
	onRemove: (entry: PlaylistEntry) => void;
	onPlay: (index: number) => void;
};

// Only the row's own data and stable handlers: a change elsewhere in the list re-renders
// just the rows it touches. `up` / `down`: move targets, undefined when there is none.
type RowProps = Omit<PlaylistEntriesProps, 'entries'> & {
	entry: PlaylistEntry;
	index: number;
	up: string | null | undefined;
	down: string | null | undefined;
};

function RemoveAction({ onPress }: { onPress: () => void }) {
	const theme = useTheme();
	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			style={[styles.remove, { backgroundColor: theme.danger }]}
		>
			<Icon name="trash" size={18} color={theme.background} />
			<ThemedText type="smallBold" themeColor="background">
				Remove
			</ThemedText>
		</Pressable>
	);
}

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// Drag the handle to reorder, swipe left to remove; screen readers get the same as actions.
const Row = memo(function Row({
	entry,
	index,
	up,
	down,
	canEdit,
	onMove,
	onRemove,
	onPlay,
}: RowProps) {
	const theme = useTheme();
	const drag = useReorderableDrag();
	const lifted = useIsActive();
	// At rest the row is opaque so the swipe action stays hidden; lifted, the lifted cell
	// carries a tonal step and a rim (a shadow cannot show on the dark ground).
	const ground = { backgroundColor: lifted ? 'transparent' : theme.background };
	const cell = {
		backgroundColor: lifted ? theme.backgroundSelected : theme.background,
		borderColor: lifted ? theme.separator : 'transparent',
	};
	const pending = entry.id.startsWith('pending-');
	const editable = canEdit && !pending;

	const actions = editable
		? [
				...(up !== undefined ? [{ name: 'moveUp', label: 'Move up' }] : []),
				...(down !== undefined ? [{ name: 'moveDown', label: 'Move down' }] : []),
				{ name: 'delete', label: 'Remove' },
			]
		: [];
	const onAction = ({ nativeEvent }: AccessibilityActionEvent) => {
		if (nativeEvent.actionName === 'moveUp' && up !== undefined) onMove(entry, up);
		if (nativeEvent.actionName === 'moveDown' && down !== undefined) onMove(entry, down);
		if (nativeEvent.actionName === 'delete') onRemove(entry);
	};

	const row = (
		<View
			testID={`entry-${entry.id}`}
			accessibilityActions={actions}
			onAccessibilityAction={onAction}
			style={[ground, index > 0 && { borderTopColor: theme.separator, borderTopWidth: 1 }]}
		>
			<TrackRow
				track={entry.track}
				subtitle={`${entry.track.artist} · added by ${entry.addedBy.displayName}`}
				onPress={() => onPlay(index)}
				leading={
					<ThemedText
						type="label"
						themeColor="textSecondary"
						style={[styles.index, tabular]}
					>
						{String(index + 1).padStart(2, '0')}
					</ThemedText>
				}
			>
				<ThemedText type="small" themeColor="textSecondary" style={tabular}>
					{clock(entry.track.durationSec)}
				</ThemedText>
				{editable && (
					<Pressable
						testID={`reorder-${entry.id}`}
						// Screen readers move rows through the row actions instead.
						accessibilityElementsHidden
						importantForAccessibility="no-hide-descendants"
						onPressIn={drag}
						hitSlop={Spacing.two}
						style={styles.handle}
					>
						<Icon name="drag" size={22} color={theme.textTertiary} />
					</Pressable>
				)}
			</TrackRow>
		</View>
	);

	return (
		<View style={[styles.cell, cell, lifted && styles.lifted, pending && styles.pending]}>
			{editable ? (
				<Swipeable
					friction={2}
					rightThreshold={40}
					renderRightActions={() =>
						lifted ? null : <RemoveAction onPress={() => onRemove(entry)} />
					}
				>
					{row}
				</Swipeable>
			) : (
				row
			)}
		</View>
	);
});

// Lives inside a ScrollViewContainer (see Screen `reorderable`). The list stays mounted when
// empty: mounting it later, under a live container, breaks the gesture handlers on web.
export function PlaylistEntries({ entries, onRemove, ...rest }: PlaylistEntriesProps) {
	const hintSeen = useSwipeHint((s) => s.seen);
	const markSeen = useSwipeHint((s) => s.markSeen);
	const onReorder = ({ from, to }: ReorderableListReorderEvent) => {
		const after = afterForDrop(entries, from, to);
		if (after !== undefined) rest.onMove(entries[from]!, after);
	};
	const remove = useCallback(
		(entry: PlaylistEntry) => {
			markSeen();
			onRemove(entry);
		},
		[markSeen, onRemove],
	);
	return (
		<>
			<NestedReorderableList
				data={entries}
				keyExtractor={keyOf}
				onReorder={onReorder}
				renderItem={({ item, index }) => (
					<Row
						entry={item}
						index={index}
						up={index > 0 ? afterForUp(entries, index) : undefined}
						down={afterForDown(entries, index)}
						onRemove={remove}
						{...rest}
					/>
				)}
				// Nested in the screen's scroll view, the list cannot window itself: the first
				// rows paint at once, the rest follow in batches.
				// The page scrolls, not the list: also keeps React Native's nested-list check quiet.
				scrollEnabled={false}
				initialNumToRender={INITIAL_ROWS}
				maxToRenderPerBatch={BATCH_ROWS}
				ItemSeparatorComponent={Separator}
				ListEmptyComponent={Empty}
				cellAnimations={LIFTED}
				style={styles.list}
				shouldUpdateActiveItem
			/>
			{rest.canEdit && entries.length > 0 && !hintSeen && (
				<ThemedText
					type="small"
					themeColor="textSecondary"
					// Screen readers get Remove as a row action instead of the gesture.
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
					style={styles.hint}
				>
					{SWIPE_HINT}
				</ThemedText>
			)}
		</>
	);
}

const keyOf = (e: PlaylistEntry) => e.id;
const INITIAL_ROWS = 15;
const BATCH_ROWS = 20;

const SWIPE_HINT = `${Platform.OS === 'web' ? 'Drag' : 'Swipe'} a track to the left to remove it`;

const Separator = () => <View style={styles.separator} />;
const Empty = () => (
	<ThemedText themeColor="textSecondary" style={styles.empty}>
		No tracks yet
	</ThemedText>
);

// The lifted row stays opaque and unscaled, so its content keeps the column's edges.
const LIFTED = { opacity: 1, transform: [] };

const styles = StyleSheet.create({
	handle: { paddingHorizontal: Spacing.two + 4, paddingVertical: Spacing.two },
	cell: {
		borderRadius: Radius.medium,
		// Always present (transparent at rest) so lifting never shifts the layout.
		borderWidth: 1,
		paddingHorizontal: Radius.medium,
	},
	// The list bleeds past the column (cells clip their own overflow), so a lifted row gets
	// rounded room around content that stays on the column's edges.
	list: { marginHorizontal: -Radius.medium },
	lifted: {
		elevation: 8,
		shadowColor: '#000',
		shadowOffset: { width: 0, height: 6 },
		shadowOpacity: 0.25,
		shadowRadius: 16,
	},
	index: { minWidth: 22, textAlign: 'center' },
	pending: { opacity: 0.5 },
	remove: {
		alignItems: 'center',
		borderRadius: Radius.medium,
		flexDirection: 'row',
		gap: Spacing.two - 2,
		justifyContent: 'center',
		marginLeft: Spacing.two,
		marginVertical: Spacing.one,
		paddingHorizontal: Spacing.three,
	},
	separator: { height: Spacing.half },
	empty: { paddingVertical: Spacing.four, textAlign: 'center' },
	hint: { paddingHorizontal: Spacing.one },
});
