import { Children, Fragment, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type SectionProps = {
	title?: string;
	// Shown at the right of the title, e.g. a "New" button.
	action?: ReactNode;
	// grouped: rows in one rounded surface with hairlines between them (settings-shaped lists).
	// Without it the rows sit on the page, like a track list.
	grouped?: boolean;
	footer?: string;
	children: ReactNode;
};

export function Section({ title, action, grouped, footer, children }: SectionProps) {
	const theme = useTheme();
	const items = Children.toArray(children);
	return (
		<View style={styles.section}>
			{title || action ? (
				<View style={styles.header}>
					{title ? (
						<ThemedText type="subtitle" accessibilityRole="header" style={styles.title}>
							{title}
						</ThemedText>
					) : (
						<View style={styles.title} />
					)}
					{action}
				</View>
			) : null}
			{grouped ? (
				items.length > 0 && (
					<View style={[styles.group, { backgroundColor: theme.backgroundElement }]}>
						{items.map((item, i) => (
							<Fragment key={i}>
								{i > 0 && (
									<View
										style={[
											styles.hairline,
											{ backgroundColor: theme.separator },
										]}
									/>
								)}
								{item}
							</Fragment>
						))}
					</View>
				)
			) : (
				<View>{items}</View>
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
	section: { gap: Spacing.two },
	header: {
		alignItems: 'center',
		flexDirection: 'row',
		gap: Spacing.two,
		marginTop: Spacing.two,
	},
	title: { flex: 1 },
	group: { borderRadius: Radius.large, overflow: 'hidden', paddingHorizontal: Spacing.three },
	hairline: { height: StyleSheet.hairlineWidth },
	footer: { paddingHorizontal: Spacing.one },
});
