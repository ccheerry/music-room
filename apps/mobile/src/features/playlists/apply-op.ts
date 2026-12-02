import type { PlaylistEntry, PlaylistState, Track, UserSummary } from '@music-room/shared';

export type PlaylistOp =
	| { kind: 'add'; track: Track; afterEntryId?: string | null; by: UserSummary }
	| { kind: 'move'; entryId: string; afterEntryId: string | null }
	| { kind: 'remove'; entryId: string };

const insertAfter = (
	entries: PlaylistEntry[],
	entry: PlaylistEntry,
	afterId: string | null | undefined,
) => {
	if (afterId === undefined) return [...entries, entry];
	const at = afterId === null ? 0 : entries.findIndex((e) => e.id === afterId) + 1;
	// Unknown anchor (removed meanwhile): leave it at the end, the server answer will fix it.
	const index = afterId !== null && at === 0 ? entries.length : at;
	return [...entries.slice(0, index), entry, ...entries.slice(index)];
};

const isPending = (id: string) => id.startsWith('pending-');

let pendingId = 0;

// Optimistic version of an operation. The version is kept, so the server's answer
// (or any broadcast) always replaces this guess.
export function applyOp(state: PlaylistState, op: PlaylistOp): PlaylistState {
	if (op.kind === 'remove') {
		return { ...state, entries: state.entries.filter((e) => e.id !== op.entryId) };
	}
	if (op.kind === 'move') {
		const entry = state.entries.find((e) => e.id === op.entryId);
		if (!entry) return state;
		const rest = state.entries.filter((e) => e.id !== op.entryId);
		return { ...state, entries: insertAfter(rest, entry, op.afterEntryId) };
	}
	const entry: PlaylistEntry = {
		id: `pending-${++pendingId}`,
		track: op.track,
		position: '',
		addedBy: op.by,
	};
	return { ...state, entries: insertAfter(state.entries, entry, op.afterEntryId) };
}

// Move targets for the up / down buttons, as "after which entry".
export function afterForUp(entries: PlaylistEntry[], index: number): string | null {
	return index <= 1 ? null : entries[index - 2]!.id;
}

export function afterForDown(entries: PlaylistEntry[], index: number): string | null | undefined {
	return index >= entries.length - 1 ? undefined : entries[index + 1]!.id;
}

// Entry the dragged one lands after once dropped at `to`; undefined when nothing moved.
export function afterForDrop(
	entries: PlaylistEntry[],
	from: number,
	to: number,
): string | null | undefined {
	if (from === to) return undefined;
	// Optimistic entries have no server id yet: anchor on the closest real entry above.
	const above = entries.filter((_, i) => i !== from).slice(0, to);
	return above.findLast((e) => !isPending(e.id))?.id ?? null;
}

// Real entries above a removed one, nearest last: where undoing the removal puts it back.
export function anchorsAbove(entries: PlaylistEntry[], entryId: string): string[] {
	const index = entries.findIndex((e) => e.id === entryId);
	return entries
		.slice(0, Math.max(index, 0))
		.map((e) => e.id)
		.filter((id) => !isPending(id));
}

// The closest of those still in the list; first place (null) when none is left.
export function restoreAnchor(above: string[], entries: PlaylistEntry[]): string | null {
	const present = new Set(entries.map((e) => e.id));
	return above.findLast((id) => present.has(id)) ?? null;
}

// Puts a removed entry back as it was (same id, same "added by"), after `afterId`.
export function reinsert(
	state: PlaylistState,
	entry: PlaylistEntry,
	afterId: string | null,
): PlaylistState {
	if (state.entries.some((e) => e.id === entry.id)) return state;
	return { ...state, entries: insertAfter(state.entries, entry, afterId) };
}
