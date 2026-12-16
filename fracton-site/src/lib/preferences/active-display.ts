import { readStorageJson, writeStorageJson } from '../client/storage';

/**
 * What a compact "Active now" view shows, and how. Used by the bar on every
 * page (and the desktop sidebar block) and by the floating widget, each with
 * its own saved choice.
 */
export type ActiveField = 'name' | 'dose' | 'phase' | 'next' | 'left' | 'ends';
export type ActiveVisual = 'dot' | 'bar' | 'graph';
export type ActiveLead = 'longest' | 'latest';
export type ActivePanel = 'graph' | 'bars';

export interface ActiveDisplay {
	visual: ActiveVisual;
	fields: ActiveField[];
	lead: ActiveLead;
	/** Show "+N" when more than one substance is active. */
	extra: boolean;
	/** What opens: the bar's list (+) or the widget's card (tap): the effect graph or phase bars. */
	panel: ActivePanel;
}

export const ACTIVE_FIELDS: ReadonlyArray<{ id: ActiveField; label: string; example: string }> = [
	{ id: 'name', label: 'Substance', example: 'MDMA' },
	{ id: 'dose', label: 'Dose', example: '100 mg oral' },
	{ id: 'phase', label: 'Phase', example: 'Peak' },
	{ id: 'next', label: 'Next phase', example: 'Offset in 1h 20m' },
	{ id: 'left', label: 'Total time left', example: '3 h 10 min left' },
	{ id: 'ends', label: 'End time', example: 'ends 02:40' },
];

export const ACTIVE_VISUALS: ReadonlyArray<{ id: ActiveVisual; label: string }> = [
	{ id: 'dot', label: 'Dot' },
	{ id: 'bar', label: 'Phase bar' },
	{ id: 'graph', label: 'Graph' },
];

export const ACTIVE_LEADS: ReadonlyArray<{ id: ActiveLead; label: string }> = [
	{ id: 'longest', label: 'Lasts longest' },
	{ id: 'latest', label: 'Taken last' },
];

export const ACTIVE_PANELS: ReadonlyArray<{ id: ActivePanel; label: string }> = [
	{ id: 'graph', label: 'Graph' },
	{ id: 'bars', label: 'Phase bars' },
];

const FIELD_ORDER = ACTIVE_FIELDS.map((field) => field.id);
const isVisual = (value: unknown): value is ActiveVisual => ACTIVE_VISUALS.some((visual) => visual.id === value);
const isLead = (value: unknown): value is ActiveLead => ACTIVE_LEADS.some((lead) => lead.id === value);

export function createActiveDisplayPreference(key: string, event: string, defaults: ActiveDisplay) {
	const get = (): ActiveDisplay => {
		const stored = readStorageJson<Partial<ActiveDisplay>>(key, {}) || {};
		const fields = Array.isArray(stored.fields) ? FIELD_ORDER.filter((id) => stored.fields!.includes(id)) : defaults.fields;
		return {
			visual: isVisual(stored.visual) ? stored.visual : defaults.visual,
			// Never empty: something has to be shown.
			fields: fields.length ? fields : defaults.fields,
			lead: isLead(stored.lead) ? stored.lead : defaults.lead,
			extra: typeof stored.extra === 'boolean' ? stored.extra : defaults.extra,
			panel: stored.panel === 'graph' || stored.panel === 'bars' ? stored.panel : defaults.panel,
		};
	};
	const set = (patch: Partial<ActiveDisplay>) => {
		const next = { ...get(), ...patch };
		if (patch.fields) next.fields = FIELD_ORDER.filter((id) => patch.fields!.includes(id));
		if (!next.fields.length) return;
		writeStorageJson(key, next);
		if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(event, { detail: next }));
	};
	const toggleField = (field: ActiveField) => {
		const fields = get().fields;
		set({ fields: fields.includes(field) ? fields.filter((id) => id !== field) : [...fields, field] });
	};
	return { key, event, defaults, get, set, toggleField };
}

/** The bar on every page and the desktop sidebar block. */
export const barDisplay = createActiveDisplayPreference('dosing.activeBar.display.v1', 'dosing:active-bar-display-changed', {
	visual: 'dot',
	fields: ['name', 'phase', 'next'],
	lead: 'longest',
	extra: true,
	panel: 'graph',
});

/** The floating widget over other apps (Android app). */
export const widgetDisplay = createActiveDisplayPreference('dosing.liveWidget.display.v1', 'dosing:live-widget-display-changed', {
	visual: 'dot',
	fields: ['phase', 'next'],
	lead: 'longest',
	extra: true,
	panel: 'graph',
});
