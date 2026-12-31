/* Samples filters: types, tags, time, countries, sources, sort and photos only, in one sheet.
   
   Phones get a bottom sheet with a menu that steps into each filter; desktop gets a two-pane dialog.
   "Apply" filters this visit; "Save as default" stores the choice. Ranges marked "Keep it current"
   are stored as a length back from today, so a saved "Last 6 months" always ends today. */
import { SAMPLE_TAG_OPTIONS } from '../sample-tags.mjs';
import { readStorageText, writeStorageText } from './storage';

export type SampleForm = 'tablet' | 'powder' | 'other';
export type RangePreset = 'all' | 'latest' | '6m' | 'ytd' | '1y' | 'custom' | 'rolling';
/** custom: fixed dates. rolling: the last `days` days up to today. */
export interface SampleRange { preset: RangePreset; from: string | null; to: string | null; days?: number | null }
export type SampleSort = 'newest' | 'oldest' | 'substance' | 'strongest';
export interface SampleFilters { forms: SampleForm[]; tags: string[]; range: SampleRange; locations: string[]; sources: string[]; sort: SampleSort; photosOnly: boolean }
export interface FilterOption { value: string; label: string }
/** Samples per option, or 'pending' while they are still loading. */
export type FilterCounts = Map<string, number> | 'pending';
type CountedStep = 'tags' | 'locations' | 'sources';
type Step = 'types' | 'tags' | 'time' | 'locations' | 'sources' | 'sort';

export const SAMPLE_FORMS: Array<{ id: SampleForm; label: string }> = [
	{ id: 'tablet', label: 'Pills / tablets' },
	{ id: 'powder', label: 'Powder' },
	{ id: 'other', label: 'Other forms' },
];
const ALL_FORMS = SAMPLE_FORMS.map((form) => form.id);
export const SAMPLE_SORTS: Array<{ id: SampleSort; label: string }> = [
	{ id: 'newest', label: 'Newest first' },
	{ id: 'oldest', label: 'Oldest first' },
	{ id: 'substance', label: 'Substance A–Z' },
];
/** On the page of one pill: mg only compares between pills of the same kind. */
const PILL_SORTS: typeof SAMPLE_SORTS = [...SAMPLE_SORTS.slice(0, 2), { id: 'strongest', label: 'Strongest first' }];
const ALL_SORTS = [...SAMPLE_SORTS, PILL_SORTS[2]];

const PRESETS: Array<{ id: Exclude<RangePreset, 'custom'>; label: string }> = [
	{ id: 'latest', label: 'Last month' },
	{ id: '6m', label: 'Last 6 months' },
	{ id: 'ytd', label: 'This year' },
	{ id: '1y', label: 'Last year' },
	{ id: 'all', label: 'All time' },
];

export const DEFAULT_FILTERS: SampleFilters = { forms: [], tags: [], range: { preset: 'all', from: null, to: null, days: null }, locations: [], sources: [], sort: 'newest', photosOnly: false };
// v2: locations became countries.
const STORAGE_KEY = 'dosing.samplesFilters.v2';
const DAY = 86_400_000;

const clone = (filters: SampleFilters): SampleFilters => ({
	forms: [...filters.forms],
	tags: [...filters.tags],
	range: { ...filters.range },
	locations: [...filters.locations],
	sources: [...filters.sources],
	sort: filters.sort,
	photosOnly: filters.photosOnly,
});

const isIsoDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

const normalize = (value: any): SampleFilters => {
	const forms = Array.isArray(value?.forms) ? value.forms.filter((form: string) => ALL_FORMS.includes(form as SampleForm)) : [];
	let preset = ['all', 'latest', '6m', 'ytd', '1y', 'custom', 'rolling'].includes(value?.range?.preset) ? value.range.preset : 'all';
	const days = Math.round(Number(value?.range?.days));
	if (preset === 'rolling' && !(days > 0)) preset = 'all';
	return {
		forms,
		tags: SAMPLE_TAG_OPTIONS.map((tag) => tag.value).filter((tag) => Array.isArray(value?.tags) && value.tags.includes(tag)),
		range: {
			preset,
			from: preset === 'custom' && isIsoDate(value?.range?.from) ? value.range.from : null,
			to: preset === 'custom' && isIsoDate(value?.range?.to) ? value.range.to : null,
			days: preset === 'rolling' ? days : null,
		},
		locations: Array.isArray(value?.locations) ? value.locations.filter((item: unknown) => typeof item === 'string') : [],
		sources: Array.isArray(value?.sources) ? value.sources.filter((item: unknown) => typeof item === 'string') : [],
		sort: ALL_SORTS.some((item) => item.id === value?.sort) ? value.sort : 'newest',
		photosOnly: value?.photosOnly === true,
	};
};

export const loadDefaultFilters = (): SampleFilters => {
	try {
		const raw = readStorageText(STORAGE_KEY);
		return raw ? normalize(JSON.parse(raw)) : clone(DEFAULT_FILTERS);
	} catch {
		return clone(DEFAULT_FILTERS);
	}
};

export const saveDefaultFilters = (filters: SampleFilters) => writeStorageText(STORAGE_KEY, JSON.stringify(normalize(filters)));

/* Dates. Record dates are calendar days ("2025-03-04"), compared as UTC days. */
const isoToUtc = (iso: string): number => {
	const [y, m, d] = iso.split('-').map(Number);
	return Date.UTC(y, m - 1, d);
};
const utcToIso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const todayUtc = (now = Date.now()): number => {
	const date = new Date(now);
	return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
};
const monthsBack = (base: number, months: number): number => {
	const date = new Date(base);
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - months, date.getUTCDate());
};

/** Inclusive UTC-day bounds; null = open (no lower bound / up to now). */
export const resolveRange = (range: SampleRange, now = Date.now()): { from: number | null; to: number | null } => {
	const today = todayUtc(now);
	switch (range.preset) {
		case 'latest': return { from: today - 30 * DAY, to: null };
		case '6m': return { from: monthsBack(today, 6), to: null };
		case 'ytd': return { from: Date.UTC(new Date(today).getUTCFullYear(), 0, 1), to: null };
		case '1y': return { from: monthsBack(today, 12), to: null };
		case 'rolling': return { from: today - Math.max(1, range.days || 1) * DAY, to: null };
		case 'custom': return {
			from: range.from ? isoToUtc(range.from) : null,
			to: range.to ? isoToUtc(range.to) : null,
		};
		default: return { from: null, to: null };
	}
};

const formatDay = (iso: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(isoToUtc(iso)));

export const describeRange = (range: SampleRange): string => {
	if (range.preset === 'rolling') {
		const days = Math.max(1, range.days || 1);
		if (days % 365 === 0) return days === 365 ? 'Last year' : `Last ${days / 365} years`;
		if (days >= 60 && days % 30 === 0) return `Last ${days / 30} months`;
		return days === 1 ? 'Last day' : `Last ${days} days`;
	}
	if (range.preset !== 'custom') return PRESETS.find((item) => item.id === range.preset)?.label || 'All time';
	if (!range.from && !range.to) return 'All time';
	return `${range.from ? formatDay(range.from) : 'Start'} – ${range.to ? formatDay(range.to) : 'now'}`;
};

export const describeForms = (forms: SampleForm[]): string => (!forms.length || forms.length === ALL_FORMS.length
	? 'All types'
	: SAMPLE_FORMS.filter((form) => forms.includes(form.id)).map((form) => form.label.replace(' / tablets', '')).join(', '));

export const describeSort = (sort: SampleSort) => ALL_SORTS.find((item) => item.id === sort)?.label || 'Newest first';

const describeTags = (tags: string[]) => describeList(tags, SAMPLE_TAG_OPTIONS, 'Any', 'tags');

const describeList = (values: string[], options: FilterOption[], allLabel: string, plural: string): string => {
	if (!values.length) return allLabel;
	if (values.length === 1) return options.find((option) => option.value === values[0])?.label || `1 ${plural.replace(/s$/, '')}`;
	return `${values.length} ${plural}`;
};

/** Filters that differ from "everything", for the badge and summary chips. */
export const activeFilterSummary = (filters: SampleFilters, locations: FilterOption[], sources: FilterOption[]) => {
	const chips: Array<{ step: Step | 'photos'; label: string }> = [];
	if (filters.forms.length && filters.forms.length < ALL_FORMS.length) chips.push({ step: 'types', label: describeForms(filters.forms) });
	if (filters.tags.length) chips.push({ step: 'tags', label: describeTags(filters.tags) });
	if (filters.range.preset !== 'all' && !(filters.range.preset === 'custom' && !filters.range.from && !filters.range.to)) chips.push({ step: 'time', label: describeRange(filters.range) });
	if (filters.locations.length) chips.push({ step: 'locations', label: describeList(filters.locations, locations, 'All countries', 'countries') });
	if (filters.sources.length) chips.push({ step: 'sources', label: describeList(filters.sources, sources, 'All sources', 'sources') });
	if (filters.photosOnly) chips.push({ step: 'photos', label: 'Photos only' });
	if (filters.sort !== 'newest') chips.push({ step: 'sort', label: describeSort(filters.sort) });
	return chips;
};

/* Markup helpers */
const icon = {
	close: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M18 6 6 18M6 6l12 12" /></svg>',
	back: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M15 18 9 12l6-6" /></svg>',
	chevron: '<svg class="samples-filters__chevron" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 5 5 5-5 5" /></svg>',
	search: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.71 20.29 18 16.61A9 9 0 1 0 16.61 18l3.68 3.68a.999.999 0 0 0 1.42 0 1 1 0 0 0 0-1.39ZM11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z" /></svg>',
	types: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="4.5"/><path d="M13 21h8l-4-7z"/><rect x="3.5" y="14" width="7" height="7" rx="1.5"/></svg>',
	tags: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12.6 3.5H5a1.5 1.5 0 0 0-1.5 1.5v7.6l8 8a1.5 1.5 0 0 0 2.1 0l7-7a1.5 1.5 0 0 0 0-2.1z"/><circle cx="8.2" cy="8.2" r="1.2"/></svg>',
	time: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
	locations: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
	sort: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5"/></svg>',
	photos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10.5" r="1.8"/><path d="m21 16-5-5-8.5 8"/></svg>',
	sources: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/></svg>',
};

const STEP_TITLES: Record<Step, string> = { types: 'Types', tags: 'Tags', time: 'Time', locations: 'Countries', sources: 'Sources', sort: 'Sort by' };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
};

const isDesktop = () => window.matchMedia('(min-width: 50rem)').matches;

export interface OpenFiltersOptions {
	filters: SampleFilters;
	locations: () => FilterOption[];
	sources: () => FilterOption[];
	/** What ticking each option gives together with the rest of the draft. */
	counts: (step: CountedStep, draft: SampleFilters) => FilterCounts;
	/** Hands over the function to call when more samples have loaded. */
	onUpdate: (refresh: () => void) => void;
	/** Oldest record date known, for the start of the timeline. */
	earliest: string;
	/** The page of one pill: no types, and nothing to save for the Samples page. */
	onePill?: boolean;
	/** Open straight on one filter (summary chips). */
	step?: Step | 'photos';
}

/** Resolves with the filters to apply (and whether to save them), or null when dismissed. */
export const openSamplesFilters = (options: OpenFiltersOptions): Promise<{ filters: SampleFilters; saveDefault: boolean } | null> => new Promise((resolve) => {
	const draft = clone(options.filters);
	const overlay = el('div', 'modal-overlay dosing-sheet-overlay dosing-sheet-overlay--partial samples-filters');
	overlay.setAttribute('role', 'dialog');
	overlay.setAttribute('aria-modal', 'true');
	overlay.setAttribute('aria-labelledby', 'samples-filters-title');
	overlay.innerHTML = `
		<div class="modal-backdrop dosing-sheet-backdrop" data-sf-dismiss></div>
		<div class="modal-sheet dosing-sheet-panel samples-filters__panel" data-step="menu">
			<div class="dosing-sheet-header modal-header samples-filters__header">
				<button type="button" class="dosing-sheet-close samples-filters__back" data-sf-back aria-label="Back to filters">${icon.back}</button>
				<h2 class="dosing-sheet-title modal-title" id="samples-filters-title">Filters</h2>
				<button type="button" class="samples-filters__reset" data-sf-reset>Reset</button>
				<button type="button" class="dosing-sheet-close modal-close-btn" data-sf-dismiss aria-label="Close">${icon.close}</button>
			</div>
			<div class="samples-filters__body">
				<nav class="samples-filters__menu" aria-label="Filters"></nav>
				<div class="samples-filters__panes"></div>
			</div>
			<div class="dosing-sheet-footer samples-filters__footer">
				${options.onePill ? '' : '<button type="button" class="dosing-sheet-action dosing-sheet-action--secondary" data-sf-save>Save as default</button>'}
				<button type="button" class="dosing-sheet-action dosing-sheet-action--primary" data-sf-apply>Apply</button>
			</div>
		</div>`;
	const panel = overlay.querySelector('.samples-filters__panel') as HTMLElement;
	const title = overlay.querySelector('#samples-filters-title') as HTMLElement;
	const menu = overlay.querySelector('.samples-filters__menu') as HTMLElement;
	const panes = overlay.querySelector('.samples-filters__panes') as HTMLElement;
	const steps: Step[] = [...(options.onePill ? [] : ['types' as const]), 'tags', 'time', 'locations', 'sources', 'sort'];
	const menuValues = new Map<Step, HTMLElement>();
	const menuButtons = new Map<Step, HTMLButtonElement>();
	const paneRefreshers = new Map<Step, () => void>();

	const valueFor = (step: Step): string => {
		if (step === 'types') return describeForms(draft.forms);
		if (step === 'tags') return describeTags(draft.tags);
		if (step === 'time') return describeRange(draft.range);
		if (step === 'locations') return describeList(draft.locations, options.locations(), 'All countries', 'countries');
		if (step === 'sort') return describeSort(draft.sort);
		return describeList(draft.sources, options.sources(), 'All sources', 'sources');
	};
	const refreshMenu = () => steps.forEach((step) => {
		const node = menuValues.get(step);
		if (node) node.textContent = valueFor(step);
	});

	const filterList = el('div', 'more-list');
	filterList.setAttribute('role', 'list');
	menu.append(filterList);
	for (const step of steps) {
		const item = el('div');
		item.setAttribute('role', 'listitem');
		const button = el('button', 'more-row samples-filters__row');
		button.type = 'button';
		button.dataset.sfStep = step;
		button.innerHTML = `<span class="more-row__icon" aria-hidden="true">${icon[step]}</span><span class="more-row__title">${STEP_TITLES[step]}</span><span class="more-row__value"></span>${icon.chevron.replace('samples-filters__chevron', 'more-row__chevron samples-filters__chevron')}`;
		menuValues.set(step, button.querySelector('.more-row__value') as HTMLElement);
		menuButtons.set(step, button);
		item.append(button);
		filterList.append(item);
	}
	// Photos only: a switch row, no page of its own.
	const photosItem = el('div');
	photosItem.setAttribute('role', 'listitem');
	const photosRow = el('button', 'more-row samples-filters__row samples-filters__switch-row');
	photosRow.type = 'button';
	photosRow.setAttribute('role', 'switch');
	photosRow.innerHTML = `<span class="more-row__icon" aria-hidden="true">${icon.photos}</span><span class="more-row__title">Photos only</span><span class="toggle-switch more-toggle-switch" aria-hidden="true"><span class="toggle-switch__track"><span class="toggle-switch__thumb"></span></span></span>`;
	const photoSwitch = photosRow.querySelector('.toggle-switch') as HTMLElement;
	const syncPhotos = () => {
		photosRow.setAttribute('aria-checked', String(draft.photosOnly));
		photoSwitch.setAttribute('aria-checked', String(draft.photosOnly));
	};
	photosRow.addEventListener('click', () => {
		draft.photosOnly = !draft.photosOnly;
		syncPhotos();
		refreshPane();
	});
	photosItem.append(photosRow);
	filterList.append(photosItem);
	syncPhotos();

	/* Checklist (types, tags, countries, sources). Nothing ticked = everything. */
	const checklist = (rows: () => FilterOption[], selected: () => string[], setSelected: (values: string[]) => void, { searchable = false, noun = '', count, byCount = false }: { searchable?: boolean; noun?: string; count?: CountedStep; byCount?: boolean } = {}) => {
		const wrap = el('div', 'samples-filters__checklist');
		let search: HTMLInputElement | null = null;
		if (searchable) {
			const field = el('div', 'dosing-local-search samples-filters__search');
			field.setAttribute('role', 'search');
			field.innerHTML = `<label class="dosing-local-search__field"><span class="dosing-local-search__icon" aria-hidden="true">${icon.search}</span><input class="dosing-local-search__input" type="search" inputmode="search" autocomplete="off" autocapitalize="none" spellcheck="false" /></label>`;
			search = field.querySelector('input');
			search!.placeholder = `Search ${noun}`;
			search!.setAttribute('aria-label', `Search ${noun}`);
			wrap.append(field);
		}
		const list = el('div', 'samples-filters__list');
		list.setAttribute('role', 'group');
		const empty = el('p', 'samples-filters__empty');
		empty.hidden = true;
		const countFormat = new Intl.NumberFormat('en-GB');
		const items = new Map<string, { row: HTMLElement; input: HTMLInputElement; count: HTMLElement | null; text: string }>();
		const itemFor = (option: FilterOption) => {
			let item = items.get(option.value);
			if (item) return item;
			const row = el('label', 'multi-choice-sheet__row');
			const input = el('input', 'multi-choice-sheet__check');
			input.type = 'checkbox';
			row.append(input, el('span', 'multi-choice-sheet__label', option.label));
			const countNode = count ? el('span', 'samples-filters__count') : null;
			if (countNode) row.append(countNode);
			input.addEventListener('change', () => {
				const current = new Set(selected());
				if (input.checked) current.add(option.value); else current.delete(option.value);
				setSelected([...current]);
				refreshMenu();
			});
			item = { row, input, count: countNode, text: option.label.toLowerCase() };
			items.set(option.value, item);
			return item;
		};
		const filterRows = () => {
			const query = search?.value.trim().toLowerCase() || '';
			let shown = 0;
			items.forEach(({ row, text }) => {
				row.hidden = Boolean(query) && !text.includes(query);
				if (!row.hidden) shown += 1;
			});
			empty.hidden = !query || shown > 0;
			empty.textContent = empty.hidden ? '' : `No ${noun} match “${search!.value.trim()}”.`;
		};
		// Runs again when more samples have loaded: new options and numbers can appear.
		const sync = () => {
			const found = count ? options.counts(count, draft) : null;
			const counts = found instanceof Map ? found : null;
			const listed = rows();
			if (byCount && counts) listed.sort((left, right) => (counts.get(right.value) ?? -1) - (counts.get(left.value) ?? -1) || left.label.localeCompare(right.label));
			const values = selected();
			const ordered = listed.map((option) => {
				const item = itemFor(option);
				item.input.checked = values.includes(option.value);
				const total = counts?.get(option.value);
				if (item.count) item.count.textContent = total === undefined ? (found === 'pending' ? '…' : '') : countFormat.format(total);
				return item.row;
			});
			// Moving rows drops the keyboard focus, so only when the order changed.
			if (ordered.length !== list.children.length || ordered.some((row, index) => list.children[index] !== row)) list.replaceChildren(...ordered);
			filterRows();
			refreshMenu();
		};
		search?.addEventListener('input', filterRows);
		wrap.append(list, empty);
		return { wrap, sync };
	};

	const addPane = (step: Step, content: HTMLElement, refresh: () => void, hint = '') => {
		const pane = el('section', 'samples-filters__pane');
		pane.dataset.sfPane = step;
		pane.setAttribute('aria-label', STEP_TITLES[step]);
		const head = el('div', 'samples-filters__pane-head');
		head.append(el('h3', 'samples-filters__pane-title dosely-section-label', STEP_TITLES[step]));
		if (hint) head.append(el('p', 'samples-filters__pane-hint', hint));
		pane.append(head, content);
		panes.append(pane);
		paneRefreshers.set(step, refresh);
	};

	const types = checklist(() => SAMPLE_FORMS.map((form) => ({ value: form.id, label: form.label })), () => draft.forms, (values) => { draft.forms = values as SampleForm[]; }, { noun: 'types' });
	addPane('types', types.wrap, types.sync, 'Nothing ticked shows every type.');

	const tags = checklist(() => [...SAMPLE_TAG_OPTIONS], () => draft.tags, (values) => { draft.tags = values; }, { noun: 'tags', count: 'tags' });
	addPane('tags', tags.wrap, tags.sync, 'Shows samples with at least one ticked tag. Nothing ticked shows all.');

	/* Time: presets, a two-handle timeline and exact dates */
	const timeWrap = el('div', 'samples-filters__time');
	const presetRow = el('div', 'samples-filters__presets');
	presetRow.setAttribute('role', 'group');
	presetRow.setAttribute('aria-label', 'Quick ranges');
	PRESETS.forEach((preset) => {
		const chip = el('button', 'samples-filters__preset', preset.label);
		chip.type = 'button';
		chip.dataset.preset = preset.id;
		chip.addEventListener('click', () => {
			draft.range = { preset: preset.id, from: null, to: null, days: null };
			syncTime();
		});
		presetRow.append(chip);
	});
	const minDay = isoToUtc(options.earliest);
	const maxDay = () => todayUtc();
	const timeline = el('div', 'samples-filters__timeline');
	timeline.innerHTML = `
		<div class="samples-filters__track" data-sf-track>
			<div class="samples-filters__track-fill"></div>
			<button type="button" class="samples-filters__handle" data-handle="from" role="slider" aria-label="Start date"></button>
			<button type="button" class="samples-filters__handle" data-handle="to" role="slider" aria-label="End date"></button>
		</div>
		<div class="samples-filters__ticks" aria-hidden="true"></div>`;
	const track = timeline.querySelector('[data-sf-track]') as HTMLElement;
	const fill = timeline.querySelector('.samples-filters__track-fill') as HTMLElement;
	const handles = { from: timeline.querySelector('[data-handle="from"]') as HTMLButtonElement, to: timeline.querySelector('[data-handle="to"]') as HTMLButtonElement };
	const ticks = timeline.querySelector('.samples-filters__ticks') as HTMLElement;
	const dates = el('div', 'samples-filters__dates');
	dates.innerHTML = `
		<label class="samples-filters__date"><span class="samples-filters__date-label">Start</span><input type="date" class="samples-filters__date-input" data-sf-from /></label>
		<label class="samples-filters__date"><span class="samples-filters__date-label">End</span><input type="date" class="samples-filters__date-input" data-sf-to /></label>
		<label class="samples-filters__keep"><input type="checkbox" class="multi-choice-sheet__check" data-sf-now /><span class="samples-filters__keep-text"><span class="samples-filters__keep-title">Keep it current</span><span class="samples-filters__keep-note">The range ends today and moves forward every day, keeping its length. Saved as default, it always shows the latest samples.</span></span></label>`;
	const fromInput = dates.querySelector('[data-sf-from]') as HTMLInputElement;
	const toInput = dates.querySelector('[data-sf-to]') as HTMLInputElement;
	const nowInput = dates.querySelector('[data-sf-now]') as HTMLInputElement;
	timeWrap.append(presetRow, timeline, dates);

	const span = () => Math.max(DAY, maxDay() - minDay);
	// Square-root scale back from today, so recent months get most of the track.
	const ratioFor = (ms: number) => {
		const back = Math.min(1, Math.max(0, (maxDay() - ms) / span()));
		return 1 - Math.sqrt(back);
	};
	const msFor = (ratio: number) => {
		const back = (1 - Math.min(1, Math.max(0, ratio))) ** 2;
		return maxDay() - back * span();
	};
	// Presets, rolling ranges and "All time" end today and move with it.
	const keepsCurrent = () => draft.range.preset !== 'custom';
	const currentBounds = () => {
		const resolved = resolveRange(draft.range);
		return { from: resolved.from ?? minDay, to: resolved.to ?? maxDay(), openStart: resolved.from === null };
	};
	const renderTicks = () => {
		const startYear = new Date(minDay).getUTCFullYear();
		const endYear = new Date(maxDay()).getUTCFullYear();
		// Label years with enough room between them on this (non-linear) track.
		const labels: string[] = [];
		let lastRatio = 0;
		for (let year = endYear; year > startYear; year -= 1) {
			const ratio = ratioFor(Date.UTC(year, 0, 1));
			if (ratio > 0.88 || ratio < 0.12) continue;
			if (labels.length && lastRatio - ratio < 0.14) continue;
			labels.push(`<span style="left:${(ratio * 100).toFixed(2)}%">${year}</span>`);
			lastRatio = ratio;
		}
		ticks.innerHTML = `<span class="is-edge" style="left:0">${startYear}</span>${labels.join('')}<span class="is-edge is-end" style="left:100%">Now</span>`;
	};
	const syncTime = () => {
		const bounds = currentBounds();
		const a = ratioFor(bounds.from) * 100;
		const b = ratioFor(bounds.to) * 100;
		fill.style.left = `${a}%`;
		fill.style.width = `${Math.max(0, b - a)}%`;
		handles.from.style.left = `${a}%`;
		handles.to.style.left = `${b}%`;
		handles.from.setAttribute('aria-valuetext', bounds.openStart ? 'Start of data' : formatDay(utcToIso(bounds.from)));
		handles.to.setAttribute('aria-valuetext', keepsCurrent() ? 'Today' : formatDay(utcToIso(bounds.to)));
		fromInput.min = toInput.min = options.earliest;
		fromInput.max = toInput.max = utcToIso(maxDay());
		fromInput.value = utcToIso(bounds.from);
		toInput.value = utcToIso(bounds.to);
		nowInput.checked = keepsCurrent();
		presetRow.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((chip) => {
			const active = draft.range.preset === chip.dataset.preset;
			chip.classList.toggle('is-active', active);
			chip.setAttribute('aria-pressed', String(active));
		});
		refreshMenu();
	};
	const clampDay = (ms: number) => Math.min(maxDay(), Math.max(minDay, ms));
	// A new start. A current range stays current (keeping its new length); a fixed one stays fixed.
	const setStart = (from: number) => {
		const bounds = currentBounds();
		const start = Math.min(clampDay(from), bounds.to);
		if (keepsCurrent()) {
			const days = Math.round((maxDay() - start) / DAY);
			draft.range = start <= minDay ? { preset: 'all', from: null, to: null, days: null } : { preset: 'rolling', from: null, to: null, days: Math.max(1, days) };
		} else {
			draft.range = { preset: 'custom', from: start <= minDay ? null : utcToIso(start), to: utcToIso(bounds.to), days: null };
		}
		syncTime();
	};
	// A new end always makes the range fixed.
	const setEnd = (to: number) => {
		const bounds = currentBounds();
		const end = Math.max(clampDay(to), bounds.from);
		draft.range = { preset: 'custom', from: bounds.openStart ? null : utcToIso(bounds.from), to: utcToIso(end), days: null };
		syncTime();
	};
	const dayAt = (clientX: number) => {
		const rect = track.getBoundingClientRect();
		const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
		return Math.round(msFor(ratio) / DAY) * DAY;
	};
	const startDrag = (which: 'from' | 'to', event: PointerEvent) => {
		event.preventDefault();
		const handle = handles[which];
		handle.setPointerCapture?.(event.pointerId);
		handle.focus({ preventScroll: true });
		const move = (moveEvent: PointerEvent) => {
			const day = dayAt(moveEvent.clientX);
			if (which === 'from') setStart(day); else setEnd(day);
		};
		const end = () => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', end);
			handle.removeEventListener('pointercancel', end);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', end);
		handle.addEventListener('pointercancel', end);
	};
	handles.from.addEventListener('pointerdown', (event) => startDrag('from', event));
	handles.to.addEventListener('pointerdown', (event) => startDrag('to', event));
	// Tapping the track moves the nearer handle there.
	track.addEventListener('pointerdown', (event) => {
		if ((event.target as Element).closest('[data-handle]')) return;
		const bounds = currentBounds();
		const day = dayAt(event.clientX);
		const which = Math.abs(day - bounds.from) <= Math.abs(day - bounds.to) ? 'from' : 'to';
		if (which === 'from') setStart(day); else setEnd(day);
		startDrag(which, event);
	});
	// Arrow keys: a day; Page keys: a month.
	(['from', 'to'] as const).forEach((which) => handles[which].addEventListener('keydown', (event) => {
		const step = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -DAY : event.key === 'ArrowRight' || event.key === 'ArrowUp' ? DAY : event.key === 'PageDown' ? -30 * DAY : event.key === 'PageUp' ? 30 * DAY : 0;
		if (!step) return;
		event.preventDefault();
		const bounds = currentBounds();
		if (which === 'from') setStart(bounds.from + step); else setEnd(bounds.to + step);
	}));
	fromInput.addEventListener('change', () => {
		if (isIsoDate(fromInput.value)) setStart(isoToUtc(fromInput.value));
	});
	toInput.addEventListener('change', () => {
		if (isIsoDate(toInput.value)) setEnd(isoToUtc(toInput.value));
	});
	nowInput.addEventListener('change', () => {
		const bounds = currentBounds();
		if (nowInput.checked) {
			// Keep the same length, ending today.
			const days = Math.round((bounds.to - bounds.from) / DAY);
			draft.range = bounds.openStart || days <= 0 && bounds.from <= minDay
				? { preset: 'all', from: null, to: null, days: null }
				: { preset: 'rolling', from: null, to: null, days: Math.max(1, days) };
		} else {
			draft.range = { preset: 'custom', from: bounds.openStart ? null : utcToIso(bounds.from), to: utcToIso(bounds.to), days: null };
		}
		syncTime();
	});
	renderTicks();
	addPane('time', timeWrap, syncTime, 'Drag the handles or pick exact dates.');

	const locations = checklist(options.locations, () => draft.locations, (values) => { draft.locations = values; }, { searchable: true, noun: 'countries', count: 'locations', byCount: true });
	addPane('locations', locations.wrap, locations.sync, 'Countries the samples were tested in. Nothing ticked shows all.');
	const sources = checklist(options.sources, () => draft.sources, (values) => { draft.sources = values; }, { searchable: true, noun: 'sources', count: 'sources', byCount: true });
	addPane('sources', sources.wrap, sources.sync, 'Nothing ticked shows every source.');

	const sortList = el('div', 'samples-filters__list');
	sortList.setAttribute('role', 'radiogroup');
	sortList.setAttribute('aria-label', 'Sort by');
	const sortInputs = (options.onePill ? PILL_SORTS : SAMPLE_SORTS).map((option) => {
		const row = el('label', 'multi-choice-sheet__row');
		const input = el('input', 'multi-choice-sheet__check samples-filters__radio');
		input.type = 'radio';
		input.name = 'samples-filters-sort';
		input.value = option.id;
		input.addEventListener('change', () => {
			if (!input.checked) return;
			draft.sort = option.id;
			refreshMenu();
		});
		row.append(input, el('span', 'multi-choice-sheet__label', option.label));
		sortList.append(row);
		return input;
	});
	const syncSort = () => {
		sortInputs.forEach((input) => { input.checked = input.value === draft.sort; });
		refreshMenu();
	};
	addPane('sort', sortList, syncSort);

	/* Menu and filter navigation */
	let current: Step | 'menu' = 'menu';
	const refreshPane = () => { if (current !== 'menu') paneRefreshers.get(current)?.(); };
	options.onUpdate(() => { refreshMenu(); refreshPane(); });
	const body = overlay.querySelector('.samples-filters__body') as HTMLElement;
	let motionTimer = 0;
	// Same motion as app pages: a filter slides in from the right, Back slides it away. Desktop fades.
	const animateStep = (from: Step | 'menu', to: Step | 'menu') => {
		window.clearTimeout(motionTimer);
		body.classList.remove('is-pushing', 'is-popping', 'is-switching');
		if (from === to || !overlay.isConnected || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.hasAttribute('data-reduce-motion')) return;
		const kind = isDesktop() ? 'is-switching' : to === 'menu' ? 'is-popping' : 'is-pushing';
		const leaving = kind === 'is-popping' ? panes.querySelector<HTMLElement>(`[data-sf-pane="${from}"]`) : null;
		if (leaving) leaving.hidden = false;
		void body.offsetWidth;
		body.classList.add(kind);
		motionTimer = window.setTimeout(() => {
			body.classList.remove(kind);
			if (leaving && current !== from) leaving.hidden = true;
		}, kind === 'is-switching' ? 140 : 310);
	};
	const show = (step: Step | 'menu') => {
		// Desktop always shows a filter beside the menu.
		const next = step === 'menu' && isDesktop() ? (current === 'menu' ? steps[0] : current) : step;
		const previous = current;
		current = next;
		panel.dataset.step = next;
		title.textContent = next === 'menu' || isDesktop() ? 'Filters' : STEP_TITLES[next];
		panes.querySelectorAll<HTMLElement>('[data-sf-pane]').forEach((pane) => { pane.hidden = pane.dataset.sfPane !== next; });
		menuButtons.forEach((button, key) => {
			button.classList.toggle('is-active', key === next);
			button.setAttribute('aria-current', key === next ? 'true' : 'false');
		});
		if (next !== 'menu') paneRefreshers.get(next)?.();
		if (next !== 'menu') panes.scrollTop = 0;
		animateStep(previous, next);
	};
	// On a phone browser each filter page gets its own history step, added on the tap itself.
	// Chrome skips steps added without a tap, so re-adding one after Back would make the next Back leave the app.
	const overlayWindow = window as Window & {
		__dosingPushOverlayHistoryStep?: () => boolean;
		__dosingSyncOverlayHistory?: () => void;
	};
	let stepEntry = false;
	const enterStep = (step: Step) => {
		if (!isDesktop() && !stepEntry) stepEntry = Boolean(overlayWindow.__dosingPushOverlayHistoryStep?.());
		show(step);
	};
	const leaveStep = () => {
		if (stepEntry) {
			// The popstate handler below shows the menu.
			window.history.back();
			return;
		}
		show('menu');
	};
	menu.addEventListener('click', (event) => {
		const button = (event.target as Element).closest<HTMLElement>('[data-sf-step]');
		if (button) enterStep(button.dataset.sfStep as Step);
	});
	overlay.querySelector('[data-sf-back]')!.addEventListener('click', leaveStep);
	overlay.querySelector('[data-sf-reset]')!.addEventListener('click', () => {
		Object.assign(draft, clone(DEFAULT_FILTERS));
		syncPhotos();
		refreshPane();
		refreshMenu();
	});

	const controller = new AbortController();
	let settled = false;
	const finish = (value: { filters: SampleFilters; saveDefault: boolean } | null) => {
		if (settled) return;
		settled = true;
		controller.abort();
		overlay.classList.remove('is-open');
		document.documentElement.removeAttribute('data-samples-filters-open');
		window.setTimeout(() => overlay.remove(), 320);
		resolve(value);
	};
	overlay.querySelectorAll('[data-sf-dismiss]').forEach((node) => node.addEventListener('click', () => finish(null)));
	overlay.querySelector('[data-sf-apply]')!.addEventListener('click', () => finish({ filters: normalize(draft), saveDefault: false }));
	overlay.querySelector('[data-sf-save]')?.addEventListener('click', () => finish({ filters: normalize(draft), saveDefault: true }));
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		if (current !== 'menu' && !isDesktop()) leaveStep();
		else finish(null);
	}, { signal: controller.signal });
	// Android back: out of a filter first, then close.
	window.addEventListener('dosing:back-request', (event) => {
		event.preventDefault();
		stepEntry = false;
		if (current !== 'menu' && !isDesktop()) show('menu');
		else finish(null);
	}, { signal: controller.signal });
	window.matchMedia('(min-width: 50rem)').addEventListener('change', () => show(current === 'menu' ? 'menu' : current), { signal: controller.signal });
	document.addEventListener('astro:before-swap', () => finish(null), { signal: controller.signal, once: true });

	refreshMenu();
	show('menu');
	document.body.appendChild(overlay);
	// Lets browser Back (Android gesture on the website) close the sheet instead of leaving the page.
	document.documentElement.setAttribute('data-samples-filters-open', '');
	overlayWindow.__dosingSyncOverlayHistory?.();
	// A filter chip opens straight on its page; Back from there still goes to the menu first.
	if (options.step && options.step !== 'photos') enterStep(options.step);
	requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('is-open')));
	(overlay.querySelector('[data-sf-apply]') as HTMLElement).focus({ preventScroll: true });
});
