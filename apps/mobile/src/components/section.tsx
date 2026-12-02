import { Children, Fragment, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Rule, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type SectionProps = {
	title?: string;
	// Shown at the right of the title, e.g. a "New" button.
	action?: ReactNode;
	// grouped: settings-shaped rows ruled top and bottom. Either way rows are split by hairlines.
	grouped?: boolean;
	footer?: string;
	children: ReactNode;
};

// A titled run of rows: tracked caps over an ink rule, hairlines between the rows.
export function Section({ title, action, grouped, footer, children }: SectionProps) {
	const theme = useTheme();
	const items = Children.toArray(children);
	const head = title || action;
	return (
		<View style={styles.section}>
			{head ? (
				<View style={[styles.header, { borderBottomColor: theme.text }]}>
					<ThemedText type="label" accessibilityRole="header" style={styles.title}>
						{title ?? ''}
					</ThemedText>
					{action}
				</View>
			) : null}
			{items.length > 0 && (
				<View
					style={
						grouped && !head
							? [styles.group, { borderColor: theme.separator }]
							: undefined
					}
				>
					{items.map((item, i) => (
						<Fragment key={i}>
							{i > 0 && (
								<View
									style={[styles.hairline, { backgroundColor: theme.separator }]}
								/>
							)}
							{item}
						</Fragment>
					))}
				</View>
			)}
			{footer ? (
				<ThemedText type="small" themeColor="textSecondary" style={styles.footer}>
					{footer}
				</ThemedText>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	section: { gap: Spacing.one },
	header: {
		alignItems: 'center',
		borderBottomWidth: Rule,
		flexDirection: 'row',
		gap: Spacing.two,
		minHeight: 36,
		paddingBottom: Spacing.one,
	},
	title: { flex: 1 },
	group: { borderBottomWidth: Rule, borderTopWidth: Rule },
	hairline: { height: Rule },
	footer: { paddingTop: Spacing.one },
});
