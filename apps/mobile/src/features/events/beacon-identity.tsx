import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Input } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { EventErrors } from '@/features/events/event-form-checks';
import { useTheme } from '@/hooks/use-theme';

export type BeaconText = { uuid: string; major: string; minor: string };

type BeaconIdentityProps = {
	value: BeaconText;
	errors: Pick<EventErrors, 'uuid' | 'major' | 'minor'>;
	onChange: (value: BeaconText) => void;
	onRenew: () => void;
};

const LABEL = 'Beacon identity (advanced)';

function FieldError({ message }: { message?: string }) {
	if (!message) return null;
	return (
		<ThemedText type="small" themeColor="danger">
			{message}
		</ThemedText>
	);
}

// Generated iBeacon values, folded away; opens by itself when one of them is wrong.
export function BeaconIdentity({ value, errors, onChange, onRenew }: BeaconIdentityProps) {
	const theme = useTheme();
	const [open, setOpen] = useState(false);
	const invalid = Boolean(errors.uuid || errors.major || errors.minor);
	const expanded = open || invalid;
	return (
		<View style={styles.group}>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={LABEL}
				accessibilityState={{ expanded }}
				onPress={() => setOpen(!expanded)}
				style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
			>
				<ThemedText type="smallBold" themeColor="textSecondary" style={styles.flex}>
					{LABEL}
				</ThemedText>
				<Icon name={expanded ? 'up' : 'down'} size={16} color={theme.textSecondary} />
			</Pressable>
			{expanded && (
				<View style={styles.group}>
					<ThemedText type="smallBold" themeColor="textSecondary">
						UUID
					</ThemedText>
					<Input
						accessibilityLabel="Beacon UUID"
						value={value.uuid}
						onChangeText={(uuid) => onChange({ ...value, uuid })}
					/>
					<FieldError message={errors.uuid} />
					<View style={styles.pair}>
						<View style={[styles.flex, styles.group]}>
							<ThemedText type="smallBold" themeColor="textSecondary">
								Major
							</ThemedText>
							<Input
								accessibilityLabel="Beacon major"
								value={value.major}
								onChangeText={(major) => onChange({ ...value, major })}
								inputMode="numeric"
							/>
							<FieldError message={errors.major} />
						</View>
						<View style={[styles.flex, styles.group]}>
							<ThemedText type="smallBold" themeColor="textSecondary">
								Minor
							</ThemedText>
							<Input
								accessibilityLabel="Beacon minor"
								value={value.minor}
								onChangeText={(minor) => onChange({ ...value, minor })}
								inputMode="numeric"
							/>
							<FieldError message={errors.minor} />
						</View>
					</View>
					<Button label="New beacon identity" variant="secondary" onPress={onRenew} />
				</View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	group: { gap: Spacing.one },
	toggle: { alignItems: 'center', flexDirection: 'row', gap: Spacing.two, minHeight: 44 },
	pair: { flexDirection: 'row', gap: Spacing.two },
	flex: { flex: 1 },
	pressed: { opacity: 0.6 },
});
