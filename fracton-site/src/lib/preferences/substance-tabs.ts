import { readStorageJson, removeStorage, writeStorageJson } from '../client/storage';

/**
 * The order of a substance page's tabs on phones, and which are hidden, set in
 * More › Customisability › Substance pages. SubstancePage.astro reads the same
 * key in an inline script so the tabs are in place before the first paint.
 * Overview always stays first and shown.
 */
export const SUBSTANCE_TABS_KEY = 'dosing.substanceTabs.v2';
// v1 had Legality before Reports. v2 puts Reports first, so the legality map
// (which takes horizontal drags) isn't in the way of swiping on to Reports.
// Saved v1 orders move over once with Reports placed before Legality;
// SubstancePage.astro's inline script does the same before the first paint.
const LEGACY_SUBSTANCE_TABS_KEY = 'dosing.substanceTabs.v1';
export const SUBSTANCE_TABS_EVENT = 'dosing:substance-tabs-changed';

export const SUBSTANCE_TABS = [
	{ id: 'overview', label: 'Overview' },
	{ id: 'dosing', label: 'Dose' },
	{ id: 'timing', label: 'Timing' },
	{ id: 'effects', label: 'Effects' },
	{ id: 'safety', label: 'Safety' },
	{ id: 'testing', label: 'Testing' },
	{ id: 'reports', label: 'Reports' },
	{ id: 'legality', label: 'Legality' },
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

const migrateLegacy = (): void => {
	const legacy = readStorageJson<Partial<SubstanceTabsSetting> | null>(LEGACY_SUBSTANCE_TABS_KEY, null);
	if (!legacy) return;
	removeStorage(LEGACY_SUBSTANCE_TABS_KEY);
	if (readStorageJson<unknown>(SUBSTANCE_TABS_KEY, null) || !Array.isArray(legacy.order)) return;
	const order: SubstanceTabId[] = legacy.order.filter((id) => id !== 'reports');
	const legalityAt = order.indexOf('legality');
	order.splice(legalityAt === -1 ? order.length : legalityAt, 0, 'reports');
	writeStorageJson(SUBSTANCE_TABS_KEY, { order, hidden: Array.isArray(legacy.hidden) ? legacy.hidden : [] });
};

const get = (): SubstanceTabsSetting => {
	migrateLegacy();
	return normalize(readStorageJson<Partial<SubstanceTabsSetting> | null>(SUBSTANCE_TABS_KEY, null));
};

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

/**
 * Apply the saved phone tab order and hidden tabs to any substance shell in `root`.
 * Runs before Astro swaps a page onto screen and before sliding-tabs binds, so hidden
 * tabs never flash or stay reachable via client-side navigation.
 */
const apply = (root: Document | Element = document): boolean => {
	if (typeof window === 'undefined' || !root || typeof root.querySelectorAll !== 'function') return false;
	const shells = root instanceof Element && root.matches('[data-dosing-generated-shell][data-sliding-tabs]')
		? [root as HTMLElement]
		: Array.from(root.querySelectorAll<HTMLElement>('[data-dosing-generated-shell][data-sliding-tabs]'));
	if (!shells.length) return false;
	const isDesktop = window.matchMedia?.('(min-width: 50rem)')?.matches ?? false;
	const { order, hidden } = get();
	const hiddenSet = new Set<string>(isDesktop ? [] : hidden.filter((id) => id !== 'overview'));
	let changed = false;

	for (const shell of shells) {
		const nav = shell.querySelector<HTMLElement>('.dosing-tab-nav');
		if (!nav) continue;
		const buttons = Array.from(nav.querySelectorAll<HTMLButtonElement>(':scope > [data-dosing-tab]'));
		const byId = new Map(buttons.map((button) => [button.dataset.dosingTab || '', button]));
		const end = nav.querySelector<HTMLElement>(':scope > .dosing-tab-nav__end');
		const orderedIds = isDesktop
			? [...IDS, ...byId.keys()]
			: ['overview', ...order, ...byId.keys()];
		const placed = new Set<string>();
		for (const id of orderedIds) {
			const button = byId.get(id);
			if (!button || placed.has(id)) continue;
			placed.add(id);
			nav.insertBefore(button, end);
			const shouldHide = hiddenSet.has(id);
			if (button.hidden !== shouldHide) {
				button.hidden = shouldHide;
				changed = true;
			}
			if (shouldHide) button.tabIndex = -1;
		}
		const visibleIds = [...placed].filter((id) => !hiddenSet.has(id));
		const nextOrder = visibleIds.join(',');
		if (shell.dataset.slidingTabOrder !== nextOrder) {
			shell.dataset.slidingTabOrder = nextOrder;
			changed = true;
		}
		shell.querySelectorAll<HTMLElement>('[data-dosing-panel]').forEach((panel) => {
			const id = panel.dataset.dosingPanel || '';
			const shouldHide = hiddenSet.has(id);
			if (panel.hidden !== shouldHide) {
				panel.hidden = shouldHide;
				changed = true;
			}
			panel.style.display = shouldHide ? 'none' : '';
		});
		// If sliding-tabs already bound before preferences were applied, drop the stale controller so it rebinds cleanly.
		const controller = (shell as HTMLElement & { __dosingSlidingTabsController?: { destroy?: () => void } }).__dosingSlidingTabsController;
		if (changed && controller?.destroy) controller.destroy();
	}
	return changed;
};

export const substanceTabsPreference = { key: SUBSTANCE_TABS_KEY, event: SUBSTANCE_TABS_EVENT, tabs: SUBSTANCE_TABS, get, set, reset, summary, apply };
