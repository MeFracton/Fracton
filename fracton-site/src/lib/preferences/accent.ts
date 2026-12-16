import { readStorageText, writeStorageText } from '../client/storage';

export type AccentId =
	| 'blue'
	| 'indigo'
	| 'violet'
	| 'rose'
	| 'coral'
	| 'amber'
	| 'emerald'
	| 'teal';

export interface AccentPreset {
	readonly id: AccentId;
	readonly label: string;
	readonly swatch: string;
}

export const ACCENT_STORAGE_KEY = 'dosing.accent.v1';
export const DEFAULT_ACCENT: AccentId = 'blue';

export const ACCENT_PRESETS: readonly AccentPreset[] = [
	{ id: 'blue', label: 'Blue', swatch: '#389ce8' },
	{ id: 'indigo', label: 'Indigo', swatch: '#6882f0' },
	{ id: 'violet', label: 'Violet', swatch: '#9474e8' },
	{ id: 'rose', label: 'Rose', swatch: '#e45c8a' },
	{ id: 'coral', label: 'Coral', swatch: '#e86a4c' },
	{ id: 'amber', label: 'Amber', swatch: '#e59a28' },
	{ id: 'emerald', label: 'Green', swatch: '#34b874' },
	{ id: 'teal', label: 'Teal', swatch: '#2bb8a8' },
] as const;

const VALID_ACCENT_IDS = new Set<string>(ACCENT_PRESETS.map((preset) => preset.id));

const isValid = (value: unknown): value is AccentId =>
	typeof value === 'string' && VALID_ACCENT_IDS.has(value);

const normalize = (value: unknown): AccentId =>
	isValid(value) ? value : DEFAULT_ACCENT;

const get = (): AccentId => normalize(readStorageText(ACCENT_STORAGE_KEY));

const getPreset = (id: AccentId = get()): AccentPreset =>
	ACCENT_PRESETS.find((preset) => preset.id === id) ?? ACCENT_PRESETS[0];

const apply = (root: HTMLElement = document.documentElement, accent: AccentId = get()): AccentId => {
	const normalized = normalize(accent);
	root.dataset.accent = normalized;
	return normalized;
};

const set = (accent: AccentId): AccentId => {
	const normalized = normalize(accent);
	writeStorageText(ACCENT_STORAGE_KEY, normalized);
	if (typeof document !== 'undefined') {
		apply(document.documentElement, normalized);
	}
	if (typeof window !== 'undefined') {
		window.dispatchEvent(new CustomEvent('dosing:accent-changed', { detail: { accent: normalized } }));
	}
	return normalized;
};

export const accentPreferences = {
	key: ACCENT_STORAGE_KEY,
	defaultAccent: DEFAULT_ACCENT,
	presets: ACCENT_PRESETS,
	isValid,
	normalize,
	get,
	getPreset,
	apply,
	set,
};
