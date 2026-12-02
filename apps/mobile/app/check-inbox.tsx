import { zodResolver } from '@hookform/resolvers/zod';
import { AuthErrorCode, VERIFY_CODE_LENGTH, VerifyBody } from '@music-room/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { resendVerification, verifyEmail } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';

const CodeForm = VerifyBody.pick({ code: true });

const codeError = (err: unknown) =>
	err instanceof ApiError && err.code === AuthErrorCode.InvalidToken
		? 'Wrong or expired code. Check the latest mail or send a new one.'
		: errorMessage(err);

// Reached after sign-up, or after logging in with an unconfirmed email.
export default function CheckInboxScreen() {
	const { email = '' } = useLocalSearchParams<{ email?: string }>();
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [sending, setSending] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
	const { control, handleSubmit, formState } = useForm({
		resolver: zodResolver(CodeForm),
		defaultValues: { code: '' },
	});

	const submit = handleSubmit(async ({ code }) => {
		setError(null);
		try {
			await verifyEmail({ email, code });
			setConfirmed(true);
		} catch (err) {
			setError(codeError(err));
		}
	});

	const resend = async () => {
		setSending(true);
		setError(null);
		try {
			await resendVerification({ email });
			setMessage('New code sent. The previous one no longer works.');
		} catch (err) {
			setMessage(errorMessage(err));
		} finally {
			setSending(false);
		}
	};

	if (confirmed) {
		return (
			<Screen>
				<ThemedText themeColor="success">Your email is confirmed.</ThemedText>
				<Button label="Log in" onPress={() => router.replace('/log-in')} />
			</Screen>
		);
	}

	return (
		<Screen>
			<ThemedText>
				We sent a {VERIFY_CODE_LENGTH}-digit code{email ? ` to ${email}` : ''}. Enter it to
				activate your account.
			</ThemedText>
			<TextField
				control={control}
				name="code"
				label="Code"
				inputMode="numeric"
				autoComplete="one-time-code"
				textContentType="oneTimeCode"
				maxLength={VERIFY_CODE_LENGTH}
			/>
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			<Button label="Confirm" onPress={submit} disabled={!email || formState.isSubmitting} />
			{email !== '' && (
				<Button
					label="Send a new code"
					variant="secondary"
					onPress={resend}
					disabled={sending}
				/>
			)}
			{message && <ThemedText themeColor="textSecondary">{message}</ThemedText>}
			<Button
				label="Back to log in"
				variant="secondary"
				onPress={() => router.replace('/log-in')}
			/>
		</Screen>
	);
}
