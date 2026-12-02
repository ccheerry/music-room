import '@/global.css';

import { Platform, type TextStyle } from 'react-native';

// A record sleeve: matte ground, ink type, hairline rules. Text keeps 4.5:1 on background and
// backgroundElement; textTertiary is for glyphs only (3:1). Interactive things are drawn in ink
// (accent = text). signal is the one colour: live playback and your own marks, nothing else.
export const Colors = {
	light: {
		text: '#0E0E0D',
		textSecondary: '#5C5C5C',
		textTertiary: '#8C8C8C',
		background: '#FAFAFA',
		backgroundElement: '#F0F0F0',
		backgroundSelected: '#E6E6E6',
		separator: '#D6D6D6',
		accent: '#0E0E0D',
		accentFill: '#0E0E0D',
		accentSoft: '#E6E6E6',
		onAccent: '#FAFAFA',
		signal: '#C2372A',
		onSignal: '#FFFFFF',
		success: '#1F7A4A',
		warning: '#8A5A00',
		danger: '#B3261E',
	},
	dark: {
		text: '#F2F2EE',
		textSecondary: '#9C9C95',
		textTertiary: '#6A6A64',
		background: '#0B0B0A',
		backgroundElement: '#151514',
		backgroundSelected: '#1F1F1D',
		separator: '#2C2C29',
		accent: '#F2F2EE',
		accentFill: '#F2F2EE',
		accentSoft: '#1F1F1D',
		onAccent: '#0B0B0A',
		signal: '#E5533F',
		onSignal: '#0B0B0A',
		success: '#5BC48A',
		warning: '#E0A84A',
		danger: '#F26B5E',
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

// Sleeves have square corners; pill is only for dots.
export const Radius = {
	small: 0,
	medium: 0,
	large: 0,
	pill: 999,
} as const;

// Page margin: wider on tablets and desktop so the column breathes.
export const Gutter = { compact: 20, regular: 32 } as const;

// Lines are drawn at one device-independent pixel, never thinner.
export const Rule = 1;

// Platform system faces. Display sizes are light and tightly tracked; rank comes from weight and
// case more than size. label is the tracked caps voice of section heads and buttons.
export const Typography = {
	display: { fontSize: 52, lineHeight: 56, fontWeight: 200, letterSpacing: -1.6 },
	largeTitle: { fontSize: 32, lineHeight: 38, fontWeight: 300, letterSpacing: -0.8 },
	title: { fontSize: 26, lineHeight: 32, fontWeight: 300, letterSpacing: -0.5 },
	subtitle: { fontSize: 20, lineHeight: 26, fontWeight: 400, letterSpacing: -0.2 },
	headline: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
	default: { fontSize: 16, lineHeight: 22, fontWeight: 400 },
	defaultBold: { fontSize: 16, lineHeight: 22, fontWeight: 500 },
	small: { fontSize: 14, lineHeight: 19, fontWeight: 400 },
	smallBold: { fontSize: 14, lineHeight: 19, fontWeight: 500 },
	caption: { fontSize: 12, lineHeight: 16, fontWeight: 400 },
	label: {
		fontSize: 12,
		lineHeight: 16,
		fontWeight: 600,
		letterSpacing: 1.4,
		textTransform: 'uppercase',
	},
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
