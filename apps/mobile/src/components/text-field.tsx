import { useState } from 'react';
import { StyleSheet, TextInput, type TextInputProps, View } from 'react-native';
import { type Control, type FieldValues, type Path, useController } from 'react-hook-form';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Themed text input, labelled for screen readers by its accessibilityLabel.
export function Input({ style, onFocus, onBlur, ...props }: TextInputProps) {
	const theme = useTheme();
	const [focused, setFocused] = useState(false);
	return (
		<TextInput
			autoCapitalize="none"
			autoCorrect={false}
			placeholderTextColor={theme.textSecondary}
			selectionColor={theme.accent}
			cursorColor={theme.accent}
			onFocus={(e) => {
				setFocused(true);
				onFocus?.(e);
			}}
			onBlur={(e) => {
				setFocused(false);
				onBlur?.(e);
			}}
			style={[
				styles.input,
				{
					color: theme.text,
					backgroundColor: theme.backgroundSelected,
					borderColor: focused ? theme.accent : 'transparent',
				},
				style,
			]}
			{...props}
		/>
	);
}

type TextFieldProps<T extends FieldValues> = Omit<TextInputProps, 'value' | 'onChangeText'> & {
	control: Control<T>;
	name: Path<T>;
	label: string;
	hint?: string;
};

// Form field bound to react-hook-form, with the schema's error message under it.
export function TextField<T extends FieldValues>({
	control,
	name,
	label,
	hint,
	...props
}: TextFieldProps<T>) {
	const { field, fieldState } = useController({ control, name });
	const error = fieldState.error?.message;
	return (
		<View style={styles.field}>
			<ThemedText type="smallBold" themeColor="textSecondary">
				{label}
			</ThemedText>
			<Input
				accessibilityLabel={label}
				onBlur={field.onBlur}
				onChangeText={field.onChange}
				value={field.value ?? ''}
				{...props}
			/>
			{error ? (
				<ThemedText type="small" themeColor="danger">
					{error}
				</ThemedText>
			) : (
				hint && (
					<ThemedText type="small" themeColor="textSecondary">
						{hint}
					</ThemedText>
				)
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	field: { gap: Spacing.two - 2 },
	input: {
		...Typography.default,
		borderRadius: Radius.medium,
		borderWidth: 2,
		minHeight: 50,
		paddingHorizontal: Spacing.three - 2,
		paddingVertical: Spacing.two + 4,
	},
});
