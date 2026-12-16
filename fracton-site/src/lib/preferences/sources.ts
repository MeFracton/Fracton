import { readStorageJson, writeStorageJson } from '../client/storage';

/**
 * Reference sources a person can turn off (More › Sources). A source that is
 * off is left out of the dose and timing charts on substance pages. Custom
 * values the person entered always show, and combination warnings are never
 * hidden.
 */
export type ToggleableSourceId = 'psychonautwiki' | 'tripsit' | 'substancewiki';

export const TOGGLEABLE_SOURCES: readonly { id: ToggleableSourceId; label: string }[] = [
	{ id: 'psychonautwiki', label: 'PsychonautWiki' },
	{ id: 'tripsit', label: 'TripSit' },
	{ id: 'substancewiki', label: 'SubstanceWiki' },
] as const;

const STORAGE_KEY = 'dosing.sources.disabled.v1';
const EVENT = 'dosing:sources-changed';
const VALID = new Set<string>(TOGGLEABLE_SOURCES.map((source) => source.id));

const getDisabled = (): ToggleableSourceId[] => {
	const stored = readStorageJson<unknown>(STORAGE_KEY, []);
	if (!Array.isArray(stored)) return [];
	return stored.filter((id): id is ToggleableSourceId => typeof id === 'string' && VALID.has(id));
};

const isEnabled = (id: string): boolean => !getDisabled().includes(id as ToggleableSourceId);

const enabledCount = (): number => TOGGLEABLE_SOURCES.length - getDisabled().length;

/** Returns false when the change was refused: at least one source stays on. */
const setEnabled = (id: ToggleableSourceId, enabled: boolean): boolean => {
	if (!VALID.has(id)) return false;
	const disabled = new Set(getDisabled());
	if (enabled) disabled.delete(id);
	else {
		if (!disabled.has(id) && enabledCount() <= 1) return false;
		disabled.add(id);
	}
	writeStorageJson(STORAGE_KEY, [...disabled]);
	window.dispatchEvent(new CustomEvent(EVENT, { detail: { disabled: [...disabled] } }));
	return true;
};

export const sourcePreferences = {
	key: STORAGE_KEY,
	event: EVENT,
	sources: TOGGLEABLE_SOURCES,
	getDisabled,
	isEnabled,
	enabledCount,
	setEnabled,
};
