jest.mock('@react-native-async-storage/async-storage', () =>
	jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('expo-secure-store', () => {
	const store = new Map<string, string>();
	return {
		getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
		setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
		deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
	};
});

// Native audio is not available under Jest; tests that care install their own fake.
jest.mock('expo-audio', () => ({
	setAudioModeAsync: jest.fn(async () => undefined),
	createAudioPlayer: () => ({
		addListener: jest.fn(),
		replace: jest.fn(),
		play: jest.fn(),
		pause: jest.fn(),
		seekTo: jest.fn(async () => undefined),
		volume: 1,
	}),
}));

// No real socket under Jest: a fake that records what it is asked to do.
jest.mock('socket.io-client', () => ({
	io: jest.fn((uri: string) => {
		const handlers = new Map<string, (...args: unknown[]) => void>();
		return {
			io: { uri, on: jest.fn() },
			on: jest.fn((event: string, fn: (...args: unknown[]) => void) =>
				handlers.set(event, fn),
			),
			off: jest.fn(),
			emit: jest.fn(),
			connect: jest.fn(),
			disconnect: jest.fn(),
			removeAllListeners: jest.fn(),
			trigger: (event: string, ...args: unknown[]) => handlers.get(event)?.(...args),
		};
	}),
}));

// Reanimated needs the native worklets runtime: only what the app uses is faked.
jest.mock('react-native-reanimated', () => {
	const { View } = jest.requireActual('react-native');
	return { __esModule: true, default: { View }, LinearTransition: {} };
});

// Gestures need the native handlers: lists render flat, swipe and drag do nothing.
jest.mock('react-native-gesture-handler', () => {
	const { View } = jest.requireActual('react-native');
	return { GestureHandlerRootView: View };
});
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
	__esModule: true,
	default: ({ children }: { children: unknown }) => children,
}));
jest.mock('react-native-reorderable-list', () => {
	const { FlatList, ScrollView } = jest.requireActual('react-native');
	return {
		ScrollViewContainer: ScrollView,
		NestedReorderableList: FlatList,
		useReorderableDrag: () => jest.fn(),
		useIsActive: () => false,
	};
});

// Maps are native: a plain view that forwards presses with a coordinate.
jest.mock('react-native-maps', () => {
	const { View } = jest.requireActual('react-native');
	const { Component, createElement } = jest.requireActual('react');
	const Stub = (props: object) => createElement(View, props);
	class MapView extends Component<object> {
		animateToRegion = jest.fn();
		render() {
			return createElement(View, this.props);
		}
	}
	return { __esModule: true, default: MapView, Marker: Stub, Circle: Stub };
});

// App file system in memory: a File exists once downloaded to, a Directory while it holds one.
jest.mock('expo-file-system', () => {
	const files = new Set<string>();
	const join = (...parts: (string | { uri: string })[]) =>
		parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
	class Directory {
		uri: string;
		constructor(...parts: (string | { uri: string })[]) {
			this.uri = join(...parts);
		}
		get exists() {
			return [...files].some((f) => f.startsWith(`${this.uri}/`));
		}
		create() {}
		delete() {
			for (const f of [...files]) if (f.startsWith(`${this.uri}/`)) files.delete(f);
		}
	}
	class File {
		uri: string;
		constructor(...parts: (string | { uri: string })[]) {
			this.uri = join(...parts);
		}
		get exists() {
			return files.has(this.uri);
		}
		static downloadFileAsync = jest.fn(async (_url: string, dest: File) => {
			files.add(dest.uri);
			return dest;
		});
	}
	return { Directory, File, Paths: { document: { uri: 'file:///documents' } } };
});

// Bluetooth is native: scanning tests install their own fake manager.
jest.mock('react-native-ble-plx', () => ({ BleManager: jest.fn() }));

// The native random source is missing under Jest: Node's gives real UUIDs.
jest.mock('expo-crypto', () => ({
	randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));
