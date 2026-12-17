import { readStorageText, writeStorageText } from '../client/storage';

/**
 * Which tab the app opens on. Read at launch by StartScreenRedirect.astro (an
 * inline head script that uses the same key), chosen in onboarding and in
 * More › Customisability.
 */
export const START_SCREEN_KEY = 'dosing.startScreen.v1';
export const START_SCREEN_EVENT = 'dosing:start-screen-changed';

export type StartScreenId = 'substances' | 'journal' | 'combinations' | 'samples';

export const START_SCREENS: ReadonlyArray<{ id: StartScreenId; label: string; note: string; path: string }> = [
	{ id: 'substances', label: 'Substances', note: 'Doses, timings and effects by route', path: '/substances/' },
	{ id: 'journal', label: 'Journal', note: 'Log doses and see what’s active', path: '/journal/' },
	{ id: 'combinations', label: 'Combinations', note: 'Check how two or more mix', path: '/combinations/' },
	{ id: 'samples', label: 'Samples', note: 'What drug-checking services found', path: '/samples/' },
];

const isStartScreen = (value: unknown): value is StartScreenId => START_SCREENS.some((screen) => screen.id === value);

const get = (): StartScreenId => {
	const stored = readStorageText(START_SCREEN_KEY);
	return isStartScreen(stored) ? stored : 'substances';
};

const set = (id: StartScreenId): void => {
	if (!isStartScreen(id)) return;
	writeStorageText(START_SCREEN_KEY, id);
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(START_SCREEN_EVENT, { detail: { id } }));
};

const label = (id: StartScreenId = get()): string => START_SCREENS.find((screen) => screen.id === id)?.label ?? 'Substances';

export const startScreenPreference = { key: START_SCREEN_KEY, event: START_SCREEN_EVENT, screens: START_SCREENS, get, set, label };
