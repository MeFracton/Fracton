import { readStorageJson, removeStorage, writeStorageJson } from '../client/storage';

/**
 * The order of a substance page's tabs on phones, and which are hidden, set in
 * More › Customisability › Substance pages. SubstancePage.astro reads the same
 * key in an inline script so the tabs are in place before the first paint.
 * Overview always stays first and shown.
 */
export const SUBSTANCE_TABS_KEY = 'dosing.substanceTabs.v1';
export const SUBSTANCE_TABS_EVENT = 'dosing:substance-tabs-changed';

export const SUBSTANCE_TABS = [
	{ id: 'overview', label: 'Overview' },
	{ id: 'dosing', label: 'Dose' },
	{ id: 'timing', label: 'Timing' },
	{ id: 'effects', label: 'Effects' },
	{ id: 'safety', label: 'Safety' },
	{ id: 'testing', label: 'Testing' },
	{ id: 'legality', label: 'Legality' },
	{ id: 'reports', label: 'Reports' },
	{ id: 'personal', label: 'Personal' },
] as const;

export type SubstanceTabId = (typeof SUBSTANCE_TABS)[number]['id'];
export type SubstanceTabsSetting = { order: SubstanceTabId[]; hidden: SubstanceTabId[] };

const IDS = SUBSTANCE_TABS.map((tab) => tab.id) as SubstanceTabId[];
const isId = (value: unknown): value is SubstanceTabId => IDS.includes(value as SubstanceTabId);

const normalize = (value: Partial<SubstanceTabsSetting> | null | undefined): SubstanceTabsSetting => {
	const stored = Array.isArray(value?.order) ? value.order.filter(isId) : [];
	const order = Array.from(new Set(['overview' as SubstanceTabId, ...stored, ...IDS]));
	const hidden = Array.isArray(value?.hidden) ? Array.from(new Set(value.hidden.filter((id) => isId(id) && id !== 'overview'))) : [];
	return { order, hidden };
};

const get = (): SubstanceTabsSetting => normalize(readStorageJson<Partial<SubstanceTabsSetting> | null>(SUBSTANCE_TABS_KEY, null));

const announce = () => {
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SUBSTANCE_TABS_EVENT));
};

const set = (setting: Partial<SubstanceTabsSetting>): void => {
	const next = normalize(setting);
	const isDefault = next.hidden.length === 0 && next.order.every((id, index) => id === IDS[index]);
	if (isDefault) removeStorage(SUBSTANCE_TABS_KEY);
	else writeStorageJson(SUBSTANCE_TABS_KEY, next);
	announce();
};

const reset = (): void => {
	removeStorage(SUBSTANCE_TABS_KEY);
	announce();
};

const summary = (): string => {
	const { hidden } = get();
	return hidden.length ? `${IDS.length - hidden.length} of ${IDS.length} tabs` : 'All tabs';
};

export const substanceTabsPreference = { key: SUBSTANCE_TABS_KEY, event: SUBSTANCE_TABS_EVENT, tabs: SUBSTANCE_TABS, get, set, reset, summary };
