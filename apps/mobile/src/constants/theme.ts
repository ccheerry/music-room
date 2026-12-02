import '@/global.css';

import { Platform, type TextStyle } from 'react-native';

// Text colours keep a 4.5:1 contrast on background and backgroundElement (WCAG AA).
// textTertiary is for glyphs only (chevrons, drag handles): 3:1, never for text.
// accent marks what you can press, your own marks and live progress; nothing decorative.
export const Colors = {
	light: {
		text: '#0F0F14',
		textSecondary: '#5E5E6B',
		textTertiary: '#84848F',
		background: '#FFFFFF',
		backgroundElement: '#F4F4F7',
		backgroundSelected: '#EAEAF0',
		separator: '#E2E2E8',
		accent: '#5B3FE0',
		accentFill: '#5B3FE0',
		accentSoft: '#EEEAFE',
		onAccent: '#FFFFFF',
		success: '#12804A',
		warning: '#9A5A00',
		danger: '#C62F2F',
	},
	dark: {
		text: '#F4F4F6',
		textSecondary: '#A3A3AE',
		textTertiary: '#70707B',
		background: '#0D0D10',
		backgroundElement: '#17171C',
		backgroundSelected: '#24242C',
		separator: '#2C2C35',
		accent: '#9B82FF',
		accentFill: '#6E52F0',
		accentSoft: '#2A2350',
		onAccent: '#FFFFFF',
		success: '#3DD68C',
		warning: '#FFB547',
		danger: '#FF6B6B',
	},
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Theme = (typeof Colors)[keyof typeof Colors];

export const Fonts = Platform.select({
	ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
	default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
	web: {
		sans: 'var(--font-display)',
		serif: 'var(--font-serif)',
		rounded: 'var(--font-rounded)',
		mono: 'var(--font-mono)',
	},
});

export const Spacing = {
	half: 2,
	one: 4,
	two: 8,
	three: 16,
	four: 24,
	five: 32,
	six: 64,
} as const;

export const Radius = {
	small: 8,
	medium: 12,
	large: 16,
	pill: 999,
} as const;

// Platform system faces on one scale; sizes follow the system text size setting.
export const Typography = {
	largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: 800, letterSpacing: -0.4 },
	title: { fontSize: 28, lineHeight: 34, fontWeight: 700, letterSpacing: -0.3 },
	subtitle: { fontSize: 22, lineHeight: 28, fontWeight: 700, letterSpacing: -0.2 },
	headline: { fontSize: 17, lineHeight: 22, fontWeight: 600 },
	default: { fontSize: 16, lineHeight: 22, fontWeight: 400 },
	defaultBold: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
	small: { fontSize: 14, lineHeight: 19, fontWeight: 400 },
	smallBold: { fontSize: 14, lineHeight: 19, fontWeight: 600 },
	caption: { fontSize: 12, lineHeight: 16, fontWeight: 500 },
	link: { fontSize: 15, lineHeight: 20, fontWeight: 500 },
	linkPrimary: { fontSize: 15, lineHeight: 20, fontWeight: 600 },
	code: {
		fontFamily: Fonts.mono,
		fontSize: 12,
		fontWeight: Platform.select({ android: 700 }) ?? 500,
	},
} satisfies Record<string, TextStyle>;

// Counts and clocks keep their width while they change.
export const tabular: TextStyle = { fontVariant: ['tabular-nums'] };
