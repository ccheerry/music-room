import { zodResolver } from '@hookform/resolvers/zod';
import { AuthErrorCode, ResetBody, VERIFY_CODE_LENGTH } from '@music-room/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { resetPassword } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { useSession } from '@/stores/session';
import { leaveLink } from '@/utils/leave-link';

const resetError = (err: unknown) =>
	err instanceof ApiError && err.code === AuthErrorCode.InvalidToken
		? 'Wrong or expired code. Check the latest mail or ask again.'
		: errorMessage(err);

// Reached from "Forgot password", or from the link in the reset mail (musicroom://reset?email=…&code=…).
export default function ResetScreen() {
	const { email = '', code = '' } = useLocalSearchParams<{ email?: string; code?: string }>();
	const [error, setError] = useState<string | null>(null);
	const [done, setDone] = useState(false);
	const { control, handleSubmit, formState } = useForm({
		resolver: zodResolver(ResetBody),
		defaultValues: { email, code, password: '' },
	});

	const submit = handleSubmit(async (body) => {
		setError(null);
		try {
			await resetPassword(body);
			// The server ended every session of the account.
			await useSession.getState().signOut();
			setDone(true);
		} catch (err) {
			setError(resetError(err));
		}
	});

	if (done) {
		return (
			<Screen>
				<ThemedText themeColor="success">Your password has been changed.</ThemedText>
				<Button label="Log in" onPress={() => router.replace('/log-in')} />
			</Screen>
		);
	}

	return (
		<Screen>
			<ThemedText>
				If an account uses this email, we sent it a {VERIFY_CODE_LENGTH}-digit code. Enter
				it with your new password.
			</ThemedText>
			<TextField
				control={control}
				name="email"
				label="Email"
				inputMode="email"
				autoComplete="email"
			/>
			<TextField
				control={control}
				name="code"
				label="Code"
				inputMode="numeric"
				autoComplete="one-time-code"
				textContentType="oneTimeCode"
				maxLength={VERIFY_CODE_LENGTH}
			/>
			<TextField
				control={control}
				name="password"
				label="New password"
				hint="At least 8 characters, with a letter and a digit"
				secureTextEntry
				autoComplete="new-password"
			/>
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			<Button label="Set password" onPress={submit} disabled={formState.isSubmitting} />
			<Button label="Cancel" variant="secondary" onPress={leaveLink} />
		</Screen>
	);
}
