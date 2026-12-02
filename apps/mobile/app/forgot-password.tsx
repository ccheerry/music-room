import { zodResolver } from '@hookform/resolvers/zod';
import { EmailBody } from '@music-room/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { forgotPassword } from '@/api/auth';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';

export default function ForgotPasswordScreen() {
	const [error, setError] = useState<string | null>(null);
	const { control, handleSubmit, formState } = useForm({
		resolver: zodResolver(EmailBody),
		defaultValues: { email: '' },
	});

	const submit = handleSubmit(async (body) => {
		setError(null);
		try {
			await forgotPassword(body);
			// The code is typed on this screen, wherever the mail is read.
			router.push({ pathname: '/reset', params: { email: body.email } });
		} catch (err) {
			setError(errorMessage(err));
		}
	});

	return (
		<Screen>
			<TextField
				control={control}
				name="email"
				label="Email"
				inputMode="email"
				autoComplete="email"
			/>
			{error && <ThemedText themeColor="danger">{error}</ThemedText>}
			<Button label="Send a code" onPress={submit} disabled={formState.isSubmitting} />
		</Screen>
	);
}
