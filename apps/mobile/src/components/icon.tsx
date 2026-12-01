import { type AndroidSymbol, type SFSymbol, SymbolView } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

// SF Symbols on iOS, Material Symbols on Android and web: each OS keeps its own icon language.
const ICONS = {
	events: { ios: 'party.popper', android: 'celebration' },
	playlists: { ios: 'music.note.list', android: 'queue_music' },
	search: { ios: 'magnifyingglass', android: 'search' },
	control: { ios: 'hifispeaker.2', android: 'speaker_group' },
	profile: { ios: 'person.crop.circle', android: 'account_circle' },
	settings: { ios: 'gearshape', android: 'settings' },
	play: { ios: 'play.fill', android: 'play_arrow' },
	pause: { ios: 'pause.fill', android: 'pause' },
	next: { ios: 'forward.fill', android: 'skip_next' },
	prev: { ios: 'backward.fill', android: 'skip_previous' },
	drag: { ios: 'line.3.horizontal', android: 'drag_handle' },
	close: { ios: 'xmark', android: 'close' },
	add: { ios: 'plus', android: 'add' },
	vote: { ios: 'arrow.up', android: 'arrow_upward' },
	check: { ios: 'checkmark', android: 'check' },
	chevron: { ios: 'chevron.right', android: 'chevron_right' },
	up: { ios: 'chevron.up', android: 'keyboard_arrow_up' },
	down: { ios: 'chevron.down', android: 'keyboard_arrow_down' },
	offline: { ios: 'wifi.slash', android: 'wifi_off' },
	note: { ios: 'music.note', android: 'music_note' },
	people: { ios: 'person.2', android: 'group' },
	device: { ios: 'iphone', android: 'smartphone' },
	lock: { ios: 'lock.fill', android: 'lock' },
	globe: { ios: 'globe', android: 'public' },
	location: { ios: 'location.fill', android: 'location_on' },
	clock: { ios: 'clock', android: 'schedule' },
	link: { ios: 'link', android: 'link' },
	key: { ios: 'key', android: 'key' },
	logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
	trash: { ios: 'trash', android: 'delete' },
	volumeDown: { ios: 'speaker.wave.1.fill', android: 'volume_down' },
	volumeUp: { ios: 'speaker.wave.3.fill', android: 'volume_up' },
	mail: { ios: 'envelope', android: 'mail' },
	edit: { ios: 'pencil', android: 'edit' },
	star: { ios: 'star.fill', android: 'star' },
	download: { ios: 'arrow.down.circle', android: 'download' },
	downloaded: { ios: 'checkmark.circle.fill', android: 'download_done' },
	beacon: { ios: 'dot.radiowaves.left.and.right', android: 'sensors' },
	sync: { ios: 'arrow.triangle.2.circlepath', android: 'sync' },
} satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

type IconProps = { name: IconName; size?: number; color?: ColorValue };

export function Icon({ name, size = 22, color }: IconProps) {
	const theme = useTheme();
	const { ios, android } = ICONS[name];
	return (
		<SymbolView
			name={{ ios, android, web: android }}
			size={size}
			tintColor={color ?? theme.text}
			weight="medium"
			accessible={false}
			importantForAccessibility="no"
		/>
	);
}
