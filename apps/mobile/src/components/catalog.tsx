import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing, tabular } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Short reference shown like a sleeve's catalog number: "EV 014". Stable for an id, not unique.
export function catalogCode(prefix: string, id: string): string {
	let n = 0;
	for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 1000;
	return `${prefix} ${String(n).padStart(3, '0')}`;
}

type CatalogHeaderProps = {
	code: string;
	name: string;
	meta?: string;
	// Buttons at the right of the code, e.g. edit.
	action?: ReactNode;
};

// Detail screen head: the code large and light, the name in tracked caps, one line of meta.
export function CatalogHeader({ code, name, meta, action }: CatalogHeaderProps) {
	return (
		<View style={styles.head}>
			<View style={styles.codeRow}>
				<ThemedText
					type="display"
					accessibilityElementsHidden
					importantForAccessibility="no-hide-descendants"
					numberOfLines={1}
					adjustsFontSizeToFit
					style={[styles.code, tabular]}
				>
					{code}
				</ThemedText>
				{action}
			</View>
			<ThemedText type="label" accessibilityRole="header">
				{name}
			</ThemedText>
			{meta ? (
				<ThemedText type="small" themeColor="textSecondary">
					{meta}
				</ThemedText>
			) : null}
		</View>
	);
}

// Maximum lines drawn: the shape reads, the list below carries the detail.
const PULSE_LINES = 9;
// Lines are measured against at least this many votes, so a tie of ones stays short, not a rule.
const PULSE_FLOOR = 6;

// One hairline per value, its length the value against the largest; the highlighted line is
// doubled. Decorative: the numbers are read in the list under it.
export function Pulse({ values, highlight }: { values: number[]; highlight?: number }) {
	const theme = useTheme();
	const shown = values.slice(0, PULSE_LINES);
	if (shown.length === 0) return null;
	const max = Math.max(PULSE_FLOOR, ...shown);
	return (
		<View
			accessibilityElementsHidden
			importantForAccessibility="no-hide-descendants"
			style={styles.pulse}
		>
			{shown.map((v, i) => (
				<View
					key={i}
					style={{
						backgroundColor: theme.text,
						height: i === highlight ? Rule * 3 : Rule,
						opacity: i === highlight ? 1 : 0.55,
						width: `${Math.max(4, (v / max) * 100)}%`,
					}}
				/>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	head: { gap: Spacing.one, paddingTop: Spacing.three },
	codeRow: { alignItems: 'flex-start', flexDirection: 'row', gap: Spacing.two },
	code: { flex: 1 },
	pulse: { gap: 7, paddingVertical: Spacing.two },
});
