import { readStorageJson, writeStorageJson } from '../client/storage';

export const SUBSTANCE_COLORS_KEY = 'dosing.substanceColors.v1';
export const LEGACY_SUBSTANCE_COLORS_KEY = 'dosing.substance-colors.v1';

export const SUBSTANCE_PALETTE = [
	'#ef5350', '#e91e63', '#f06292', '#f48fb1',
	'#ab47bc', '#7b1fa2', '#7c4dff', '#9575cd',
	'#1565c0', '#1976d2', '#42a5f5', '#4dd0e1',
	'#00897b', '#4db6ac', '#66bb6a', '#81c784',
	'#c6e000', '#dce775', '#f9a825', '#ffb74d',
	'#ff7043', '#ff8a65', '#8d6e63', '#a1887f',
	'#78909c', '#90a4ae', '#ff5252', '#00e5ff',
	'#69f0ae', '#eeff41',
] as const;

export type SubstanceColorMap = Record<string, string>;

const validColorMap = (value: unknown): SubstanceColorMap => {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
	return Object.fromEntries(
		Object.entries(value as Record<string, unknown>)
			.filter(([key, color]) => key && typeof color === 'string' && color.trim()),
	) as SubstanceColorMap;
};

export const readSubstanceColors = (): SubstanceColorMap => ({
	...validColorMap(readStorageJson<unknown>(LEGACY_SUBSTANCE_COLORS_KEY, {})),
	...validColorMap(readStorageJson<unknown>(SUBSTANCE_COLORS_KEY, {})),
});

export const writeSubstanceColors = (colors: SubstanceColorMap): void => {
	const normalized = validColorMap(colors);
	writeStorageJson(SUBSTANCE_COLORS_KEY, normalized);
	// Keep older installed app versions and migrated profiles compatible.
	writeStorageJson(LEGACY_SUBSTANCE_COLORS_KEY, normalized);
	if (typeof window !== 'undefined') {
		window.dispatchEvent(new CustomEvent('dosing:substance-colors-changed'));
	}
};

export const getOrAssignSubstanceColor = (substanceKey: unknown): string => {
	const key = String(substanceKey ?? '').trim();
	if (!key) return SUBSTANCE_PALETTE[0];
	const colors = readSubstanceColors();
	if (colors[key]) return colors[key];
	const used = new Set(Object.values(colors));
	const color = SUBSTANCE_PALETTE.find((candidate) => !used.has(candidate))
		?? SUBSTANCE_PALETTE[Object.keys(colors).length % SUBSTANCE_PALETTE.length];
	colors[key] = color;
	writeSubstanceColors(colors);
	return color;
};

export const substanceColors = {
	key: SUBSTANCE_COLORS_KEY,
	legacyKey: LEGACY_SUBSTANCE_COLORS_KEY,
	palette: SUBSTANCE_PALETTE,
	read: readSubstanceColors,
	write: writeSubstanceColors,
	getOrAssign: getOrAssignSubstanceColor,
};

