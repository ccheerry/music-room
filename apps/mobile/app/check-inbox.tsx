import { zodResolver } from '@hookform/resolvers/zod';
import { AuthErrorCode, VERIFY_CODE_LENGTH, VerifyBody } from '@music-room/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

import { resendVerification, verifyEmail } from '@/api/auth';
import { ApiError, errorMessage } from '@/api/errors';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

// Long enough to read the confirmation, short enough not to wait for it.
const REDIRECT_MS = 2500;
const BADGE = 88;

const CodeForm = VerifyBody.pick({ code: true });

const codeError = (err: unknown) =>
	err instanceof ApiError && err.code === AuthErrorCode.InvalidToken
		? 'Wrong or expired code. Check the latest mail or send a new one.'
		: errorMessage(err);

const goToLogIn = (email: string) =>
	router.replace({ pathname: '/log-in', params: email ? { email } : {} });

// Check mark that pops in, then a hairline that fills until the app moves on to log in.
function EmailConfirmed({ email }: { email: string }) {
	const theme = useTheme();
	const [pop] = useState(() => new Animated.Value(0));
	const [progress] = useState(() => new Animated.Value(0));

	useEffect(() => {
		AccessibilityInfo.announceForAccessibility('Email confirmed. Taking you to log in.');
		void AccessibilityInfo.isReduceMotionEnabled().then((reduce) =>
			reduce
				? pop.setValue(1)
				: Animated.spring(pop, { toValue: 1, friction: 6, useNativeDriver: true }).start(),
		);
		Animated.timing(progress, {
			toValue: 1,
			duration: REDIRECT_MS,
			easing: Easing.linear,
			useNativeDriver: true,
		}).start();
		const timer = setTimeout(() => goToLogIn(email), REDIRECT_MS);
		return () => clearTimeout(timer);
	}, [email, pop, progress]);

	const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] });
	return (
		<Screen>
			<View style={styles.confirmed}>
				<Animated.View
					style={[
						styles.badge,
						{ borderColor: theme.success, opacity: pop, transform: [{ scale }] },
					]}
				>
					<Icon name="check" size={40} color={theme.success} />
				</Animated.View>
				<ThemedText type="title" accessibilityRole="header">
					Email confirmed
				</ThemedText>
				<ThemedText themeColor="textSecondary" style={styles.center}>
					{email ? `${email} is ready. ` : ''}Taking you to log in…
				</ThemedText>
				<View style={[styles.track, { backgroundColor: theme.accentSoft }]}>
					<Animated.View
						style={[
							styles.fill,
							{ backgroundColor: theme.success, transform: [{ scaleX: progress }] },
						]}
					/>
				</View>
			</View>
		</Screen>
	);
}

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

	if (confirmed) return <EmailConfirmed email={email} />;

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

const styles = StyleSheet.create({
	confirmed: { alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.six },
	badge: {
		alignItems: 'center',
		borderRadius: BADGE / 2,
		borderWidth: 2,
		height: BADGE,
		justifyContent: 'center',
		width: BADGE,
	},
	center: { textAlign: 'center' },
	track: { height: 2, overflow: 'hidden', width: '60%' },
	fill: { height: '100%', transformOrigin: 'left', width: '100%' },
});
