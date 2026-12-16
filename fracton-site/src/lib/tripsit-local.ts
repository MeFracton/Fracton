import { readDurableJson, removeDurableValue, writeDurableJson, type DurableStorageBackend } from './storage/durable-store.js';
import { compareSourceSnapshots } from './source-diff.mjs';
import { collectDoseWarnings, parseDoseRangeWithUnit } from './dose-source-values.mjs';

export const TRIPSIT_SNAPSHOT_KEY = 'dosing.tripsit.snapshot.v1';
export const TRIPSIT_SNAPSHOT_META_KEY = 'dosing.tripsit.snapshot.meta.v1';
export const TRIPSIT_REFRESH_EVENT = 'dosing:tripsit-data-changed';

const DRUGS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/drugs.json';
const COMBOS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/combos.json';
const COMBO_DEFINITIONS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/combo_definitions.json';
const TRIPSIT_PROFILE_INDEX_URL = '/tripsit-profiles.json';
const TRIPSIT_COMBINATION_INDEX_URL = '/tripsit-combinations.json';

const DOSE_KEYS = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous'];
const DOSE_KEY_MAP: Record<string, string> = {
	Threshold: 'threshold',
	Light: 'light',
	Common: 'common',
	Strong: 'strong',
	Heavy: 'heavy',
	Dangerous: 'dangerous',
};

type AnyRecord = Record<string, any>;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

const projectEntries = (index: AnyRecord, fields: string[]) => ({
	schemaVersion: 1,
	attribution: index?.attribution || '',
	license: index?.license || '',
	fetchedAt: index?.fetchedAt || '',
	entries: Object.fromEntries(
		Object.entries((index?.entries || {}) as AnyRecord).map(([key, entry]) => [
			key,
			Object.fromEntries(
				fields
					.filter((field) => (entry as AnyRecord)?.[field] !== undefined)
					.map((field) => [field, clone((entry as AnyRecord)[field])]),
			),
		]),
	),
});

const projectProfileIndex = (index: AnyRecord) => projectEntries(index, [
	'name',
	'slug',
	'tripSitName',
	'commonNames',
	'summary',
	'categories',
	'doseWarnings',
	'roas',
	'origin',
]);

const projectCombinationIndex = (index: AnyRecord) => {
	const projected: AnyRecord = projectEntries(index, [
		'name',
		'slug',
		'tripSitName',
		'commonNames',
		'categories',
		'origin',
	]);
	for (const [key, sourceEntry] of Object.entries((index?.entries || {}) as AnyRecord)) {
		const exceptionalCombos = Object.fromEntries(
			Object.entries((sourceEntry as AnyRecord)?.combos || {}).filter(([other]) => !(
				index?.combos?.[key]?.[other] || index?.combos?.[other]?.[key]
			)),
		);
		if (Object.keys(exceptionalCombos).length) projected.entries[key].combos = clone(exceptionalCombos);
	}
	projected.combos = clone(index?.combos || {});
	projected.comboDefinitions = clone(index?.comboDefinitions || []);
	return projected;
};

const text = (value: unknown) => (value == null ? '' : String(value).trim());

const slugify = (value: unknown) =>
	text(value)
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/\+/g, ' plus ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

const unique = (values: unknown[]) => {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const value of values) {
		const raw = text(value);
		const key = raw.toLowerCase();
		if (!key || seen.has(key)) continue;
		seen.add(key);
		out.push(raw);
	}
	return out;
};

const toDoseValue = (value: unknown, fallbackUnit = '') => {
	const parsed = parseDoseRangeWithUnit(value, fallbackUnit);
	if (!parsed) return null;
	return {
		min: parsed.min,
		max: parsed.max,
		units: parsed.units,
		...(parsed.qualifier ? { qualifier: parsed.qualifier } : {}),
		plus: parsed.plus || undefined,
	};
};

const firstUnitFromDose = (routeDose: AnyRecord) => {
	if (!routeDose || typeof routeDose !== 'object') return null;
	for (const value of Object.values(routeDose)) {
		const parsed = parseDoseRangeWithUnit(value);
		if (parsed?.units) return parsed.units;
	}
	return null;
};

const normalizeDoseRoutes = (formattedDose: AnyRecord) => {
	const routes: AnyRecord = {};
	if (!formattedDose || typeof formattedDose !== 'object') return routes;
	for (const [routeName, routeDose] of Object.entries(formattedDose)) {
		if (routeName.startsWith('_') || !routeDose || typeof routeDose !== 'object') continue;
		const dose: AnyRecord = {};
		const doseWarnings: string[] = [];
		const unit = firstUnitFromDose(routeDose as AnyRecord);
		if (unit) dose.units = unit;
		for (const [label, value] of Object.entries(routeDose as AnyRecord)) {
			const key = DOSE_KEY_MAP[label] || DOSE_KEY_MAP[label.replace(/\s+/g, '')];
			if (!key || !DOSE_KEYS.includes(key)) continue;
			const parsed = toDoseValue(value, unit || '');
			if (parsed) dose[key] = parsed;
			doseWarnings.push(...collectDoseWarnings(value));
		}
		if (DOSE_KEYS.some((key) => dose[key])) {
			routes[routeName] = {
				dose,
				...(doseWarnings.length ? { doseWarnings: [...new Set(doseWarnings)] } : {}),
			};
		}
	}
	return routes;
};

const normalizeTimedValue = (value: unknown, fallbackUnit = '') => {
	const parsed = parseDoseRangeWithUnit(value, fallbackUnit);
	if (!parsed) return null;
	return {
		min: parsed.min,
		max: parsed.max,
		units: parsed.units || null,
	};
};

const fallbackTimedRouteName = (routes: AnyRecord) => {
	const names = Object.keys(routes || {});
	const oralRoute = names.find((name) => String(name).toLowerCase() === 'oral');
	if (oralRoute) return oralRoute;
	if (names.length === 1) return names[0];
	return 'General timing';
};

const applyTimedRoutes = (routes: AnyRecord, formatted: AnyRecord, phaseKey: string) => {
	if (!formatted || typeof formatted !== 'object') return;
	const fallbackUnit = formatted._unit || '';
	const entries = Object.entries(formatted).filter(([key]) => !key.startsWith('_') && key !== 'value');
	if (formatted.value) entries.push([fallbackTimedRouteName(routes), formatted.value]);
	for (const [routeName, raw] of entries) {
		const phase = normalizeTimedValue(raw, fallbackUnit);
		if (!phase) continue;
		routes[routeName] ||= {};
		routes[routeName].duration ||= {};
		routes[routeName].duration[phaseKey] = phase;
	}
};

const mergeRouteData = (entry: AnyRecord) => {
	const routes = normalizeDoseRoutes(entry.formatted_dose);
	applyTimedRoutes(routes, entry.formatted_onset, 'onset');
	applyTimedRoutes(routes, entry.formatted_duration, 'duration');
	applyTimedRoutes(routes, entry.formatted_aftereffects, 'afterglow');

	return Object.entries(routes)
		.map(([name, route]) => {
			const out: AnyRecord = { name };
			if ((route as AnyRecord).dose) out.dose = (route as AnyRecord).dose;
			if (Array.isArray((route as AnyRecord).doseWarnings) && (route as AnyRecord).doseWarnings.length) {
				out.doseWarnings = (route as AnyRecord).doseWarnings;
			}
			if ((route as AnyRecord).duration) out.duration = (route as AnyRecord).duration;
			return out;
		})
		.filter((route) => route.dose || route.duration)
		.sort((a, b) => String(a.name).localeCompare(String(b.name)));
};

const normalizeSources = (sources: AnyRecord) => {
	if (!sources || typeof sources !== 'object') return {};
	const out: AnyRecord = {};
	for (const [key, value] of Object.entries(sources)) {
		if (Array.isArray(value)) out[key] = value.map(text).filter(Boolean);
	}
	return out;
};

export const normalizeTripSitDrug = (slug: string, entry: AnyRecord) => {
	const aliases = unique([...(Array.isArray(entry.aliases) ? entry.aliases : []), ...(Array.isArray(entry.properties?.aliases) ? entry.properties.aliases : [])]);
	const categories = unique([...(Array.isArray(entry.categories) ? entry.categories : []), ...(Array.isArray(entry.properties?.categories) ? entry.properties.categories : [])]);
	const prettyName = text(entry.pretty_name || entry.name || slug);
	const summary = text(entry.properties?.summary);
	const effects = Array.isArray(entry.formatted_effects)
		? unique(entry.formatted_effects)
		: text(entry.properties?.effects).split(',').map((item) => item.trim()).filter(Boolean);
	const roas = mergeRouteData(entry);
	const doseWarnings = unique([
		...roas.flatMap((roa: AnyRecord) => Array.isArray(roa.doseWarnings) ? roa.doseWarnings : []),
		...collectDoseWarnings(entry.formatted_dose),
		...collectDoseWarnings(entry.dose_note, entry.properties?.dose_note, entry.properties?.dose),
	]);

	return {
		slug,
		name: prettyName,
		tripSitName: text(entry.name || slug),
		commonNames: aliases,
		categories,
		summary: summary || null,
		avoid: text(entry.properties?.avoid) || null,
		warning: text(entry.properties?.warning) || null,
		risks: text(entry.properties?.risks) || null,
		contraindications: text(entry.properties?.contraindications) || null,
		adverseEffects: text(entry.properties?.['adverse-effects'] || entry.properties?.['side-effects']) || null,
		overdoseSymptoms: text(entry.properties?.['overdose-symptoms']) || null,
		generalAdvice: text(entry.properties?.['general-advice']) || null,
		testKits: text(entry.properties?.['test-kits']) || null,
		marquis: text(entry.properties?.marquis) || null,
		doseNote: text(entry.dose_note || entry.properties?.dose_note) || null,
		...(doseWarnings.length ? { doseWarnings } : {}),
		effects,
		links: entry.links && typeof entry.links === 'object' ? entry.links : {},
		sources: normalizeSources(entry.sources),
		combos: entry.combos && typeof entry.combos === 'object' ? entry.combos : {},
		roas,
		origin: 'tripsit',
	};
};

const fetchJson = async (url: string) => {
	const response = await fetch(url, { headers: { Accept: 'application/json' } });
	if (!response.ok) throw new Error(`${url} responded ${response.status}`);
	return response.json();
};

const normalizeBundled = (raw: AnyRecord) => {
	if (raw && raw.entries && typeof raw.entries === 'object') return raw;
	if (raw && Array.isArray(raw.substances)) {
		return {
			attribution: raw.attribution || 'Data from TripSit - https://tripsit.me/',
			license: raw.license || 'TripSit non-commercial attribution terms',
			fetchedAt: raw.fetchedAt || '',
			entries: Object.fromEntries(raw.substances.filter((entry: AnyRecord) => entry?.slug).map((entry: AnyRecord) => [entry.slug, entry])),
		};
	}
	return { entries: {}, attribution: '', license: '', fetchedAt: '' };
};

const snapshotMeta = (snapshot: AnyRecord, backend?: DurableStorageBackend) => ({
	fetchedAt: typeof snapshot?.fetchedAt === 'string' ? snapshot.fetchedAt : '',
	attribution: typeof snapshot?.attribution === 'string' ? snapshot.attribution : '',
	license: typeof snapshot?.license === 'string' ? snapshot.license : '',
	entryCount: Object.keys((snapshot?.entries || {}) as AnyRecord).length,
	storage: backend || 'indexeddb',
});

export const loadBundledIndex = async (url = '/tripsit-substances.json') => {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Failed to load bundled TripSit data (${response.status})`);
	return normalizeBundled(await response.json());
};

export const loadIndex = async (url = TRIPSIT_PROFILE_INDEX_URL) => {
	const stored = await readDurableJson<AnyRecord>(TRIPSIT_SNAPSHOT_KEY);
	if (stored?.entries) return projectProfileIndex(stored);
	return loadBundledIndex(url).catch(() => ({ entries: {}, attribution: '', license: '', fetchedAt: '' }));
};

export const loadCombinationIndex = async (url = TRIPSIT_COMBINATION_INDEX_URL) => {
	const stored = await readDurableJson<AnyRecord>(TRIPSIT_SNAPSHOT_KEY);
	if (stored?.entries) return projectCombinationIndex(stored);
	return loadBundledIndex(url).catch(() => ({
		entries: {},
		combos: {},
		comboDefinitions: [],
		attribution: '',
		license: '',
		fetchedAt: '',
	}));
};

export const loadBaseIndex = async (url = '/tripsit-substances.json') => {
	const stored = await readDurableJson<AnyRecord>(TRIPSIT_SNAPSHOT_KEY);
	if (stored?.entries) return stored;
	return loadBundledIndex(url).catch(() => ({ entries: {}, attribution: '', license: '', fetchedAt: '' }));
};

export const getSnapshotMeta = async () => {
	const storedMeta = await readDurableJson<AnyRecord>(TRIPSIT_SNAPSHOT_META_KEY);
	if (storedMeta) return storedMeta;
	const stored = await readDurableJson<AnyRecord>(TRIPSIT_SNAPSHOT_KEY);
	return stored?.entries ? snapshotMeta(stored) : null;
};

export const fetchLatestIndex = async () => {
	const [drugs, combos, rawComboDefinitions] = await Promise.all([
		fetchJson(DRUGS_URL),
		fetchJson(COMBOS_URL),
		fetchJson(COMBO_DEFINITIONS_URL),
	]);
	const comboDefinitions = Array.isArray(rawComboDefinitions)
		? rawComboDefinitions.map(({ thumbnail, ...definition }) => definition)
		: rawComboDefinitions;
	const substances = Object.entries((drugs || {}) as AnyRecord)
		.map(([key, entry]) => normalizeTripSitDrug(slugify(key), entry as AnyRecord))
		.sort((a, b) => a.name.localeCompare(b.name));
	const entries = Object.fromEntries(substances.map((entry) => [entry.slug, entry]));
	return {
		schemaVersion: 1,
		source: 'tripsit',
		attribution: 'Data from TripSit - https://tripsit.me/',
		license: 'TripSit non-commercial attribution terms',
		fetchedAt: new Date().toISOString(),
		entries,
		combos,
		comboDefinitions,
	};
};

export const writeSnapshot = async (snapshot: AnyRecord) => {
	if (!snapshot?.entries || typeof snapshot.entries !== 'object') throw new Error('TripSit snapshot was empty.');
	if (Object.keys(snapshot.entries).length < 100) {
		throw new Error('TripSit refresh returned an incomplete substance list. The existing snapshot was kept.');
	}
	if (!snapshot.combos || typeof snapshot.combos !== 'object' || Object.keys(snapshot.combos).length === 0) {
		throw new Error('TripSit refresh returned no combination matrix. The existing snapshot was kept.');
	}
	const result = await writeDurableJson(TRIPSIT_SNAPSHOT_KEY, snapshot);
	await writeDurableJson(TRIPSIT_SNAPSHOT_META_KEY, snapshotMeta(snapshot, result.backend));
	window.dispatchEvent(new CustomEvent(TRIPSIT_REFRESH_EVENT));
	return snapshot;
};

export const refreshSnapshot = async () => {
	const previous = await loadBaseIndex();
	const snapshot = await fetchLatestIndex();
	const diff = compareSourceSnapshots(previous, snapshot, 'tripsit');
	await writeSnapshot(snapshot);
	return { snapshot, diff };
};

export const resetSnapshot = async () => {
	await removeDurableValue(TRIPSIT_SNAPSHOT_KEY);
	await removeDurableValue(TRIPSIT_SNAPSHOT_META_KEY);
	window.dispatchEvent(new CustomEvent(TRIPSIT_REFRESH_EVENT));
	return loadBundledIndex();
};

export const tripSitLocal = {
	loadIndex,
	loadCombinationIndex,
	loadBaseIndex,
	getSnapshotMeta,
	refreshSnapshot,
	resetSnapshot,
};
