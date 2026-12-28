import { plainPwDoses, validateStoredDoses } from './dose-source-values.mjs';
import { reagentColorsFromDescription } from './reagent-colors.js';
import { compareSourceSnapshots } from './source-diff.mjs';
import { doseBoundaries } from './dose-disagreement.mjs';
import { buildPsychonautWikiQuery, fetchPsychonautWikiSubstanceFields } from './psychonautwiki-query.mjs';
import { readDurableJson, removeDurableValue, writeDurableJson, type DurableStorageBackend } from './storage/durable-store.js';

export const PW_SNAPSHOT_KEY = 'dosing.psychonautwiki.snapshot.v1';
export const PW_SNAPSHOT_META_KEY = 'dosing.psychonautwiki.snapshot.meta.v1';
export const PW_OVERRIDES_KEY = 'dosing.substanceOverrides.v1';
export const PW_REFRESH_EVENT = 'dosing:psychonautwiki-data-changed';
const PW_ENDPOINT = 'https://api.psychonautwiki.org/';
const PW_PROFILE_INDEX_URL = '/psychonautwiki-profiles.json';
const PW_INTERACTION_INDEX_URL = '/psychonautwiki-interactions.json';
type AnyRecord = Record<string, any>;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

const slugify = (value: unknown) =>
	String(value || '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

const readJson = <T,>(key: string, fallback: T): T => {
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) as T : fallback;
	} catch {
		return fallback;
	}
};

const writeJson = (key: string, value: unknown) => {
	const serialized = JSON.stringify(value);
	try {
		localStorage.setItem(key, serialized);
		if (localStorage.getItem(key) !== serialized) throw new Error('Stored value could not be verified.');
	} catch (error) {
		const detail = error instanceof Error && error.message ? ` ${error.message}` : '';
		throw new Error(`Fracton could not save custom substance values.${detail}`);
	}
};

const uniqueStrings = (values: unknown) =>
	Array.isArray(values)
		? Array.from(new Set(values.map((value) => String(value || '').trim()).filter(Boolean)))
		: [];

const normalizeInteractionNames = (values: unknown) =>
	uniqueStrings(Array.isArray(values) ? values.map((value) => (value && typeof value === 'object' ? (value as AnyRecord).name : value)) : []);

const wikiTitleFromUrl = (url: unknown) => {
	try {
		const parsed = new URL(String(url || ''));
		const raw = parsed.pathname.split('/').filter(Boolean).pop() || '';
		return decodeURIComponent(raw).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
	} catch {
		return '';
	}
};

const normalizeSubjectiveEffects = (values: unknown) => {
	if (!Array.isArray(values)) return [];
	const seen = new Set<string>();
	const effects = values
		.map((value) => {
			if (!value || typeof value !== 'object') return null;
			const record = value as AnyRecord;
			const name = typeof record.name === 'string' ? record.name.trim() : '';
			const url = typeof record.url === 'string' && record.url.trim() ? record.url.trim() : null;
			const canonicalName = wikiTitleFromUrl(url) || (typeof record.canonicalName === 'string' ? record.canonicalName.trim() : '') || name;
			const canonicalSlug = slugify(canonicalName || name);
			return name ? { name, canonicalName, canonicalSlug, url, source: 'psychonautwiki-sei' } : null;
		})
		.filter(Boolean) as AnyRecord[];
	return effects.filter((effect) => {
		const key = effect.canonicalSlug || String(effect.name || '').toLowerCase();
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
};

const normalizeReagents = (value: unknown) => {
	if (!value || typeof value !== 'object' || !Array.isArray((value as AnyRecord).results)) return null;
	const record = value as AnyRecord;
	const results = record.results
		.map((result: AnyRecord) => {
			const reagent = result?.reagent || {};
			const name = typeof reagent.fullName === 'string' && reagent.fullName.trim()
				? reagent.fullName.trim()
				: typeof reagent.name === 'string' && reagent.name.trim()
					? reagent.name.trim()
					: '';
			if (!name) return null;
			const description = typeof result.description === 'string'
				? result.description.replace(/\s*\(\d+\)\s*$/, '').trim() || null
				: null;
			return {
				name,
				shortName: typeof reagent.shortName === 'string' && reagent.shortName.trim() ? reagent.shortName.trim() : null,
				isPositive: Boolean(result.isPositive),
				description,
				...reagentColorsFromDescription(description),
			};
		})
		.filter(Boolean);
	if (!results.length) return null;
	return {
		rawName: typeof record.rawName === 'string' && record.rawName.trim() ? record.rawName.trim() : null,
		results,
	};
};

const normalizeRange = (range: any) => {
	if (!range || typeof range !== 'object') return null;
	const min = typeof range.min === 'number' ? range.min : null;
	const max = typeof range.max === 'number' ? range.max : null;
	if (min != null && max != null && min > max) return null;
	const plus = range.plus === true;
	const qualifier = range.qualifier === '<' || range.qualifier === '>' || range.qualifier === '<=' || range.qualifier === '>='
		? range.qualifier
		: null;
	return min == null && max == null ? null : { min, max, ...(qualifier ? { qualifier } : {}), ...(plus ? { plus: true } : {}) };
};

const normalizeDoseScalar = (value: unknown, plus = false) =>
	typeof value === 'number' && Number.isFinite(value)
		? { min: value, max: value, ...(plus ? { plus: true } : {}) }
		: null;

const normalizePhase = (phase: any) => {
	if (!phase || typeof phase !== 'object') return null;
	const min = typeof phase.min === 'number' ? phase.min : null;
	const max = typeof phase.max === 'number' ? phase.max : null;
	const units = phase.units || null;
	return min == null && max == null ? null : { min, max, units };
};

const normalizeTolerance = (value: any) => {
	if (!value || typeof value !== 'object') return null;
	const out = {
		full: typeof value.full === 'string' && value.full.trim() ? value.full.trim() : null,
		half: typeof value.half === 'string' && value.half.trim() ? value.half.trim() : null,
		zero: typeof value.zero === 'string' && value.zero.trim() ? value.zero.trim() : null,
	};
	return out.full || out.half || out.zero ? out : null;
};

const normalizeRoa = (roa: any) => {
	if (!roa || typeof roa !== 'object') return null;
	const dose = roa.dose
		? {
				units: roa.dose.units || null,
				threshold: normalizeDoseScalar(roa.dose.threshold),
				light: normalizeRange(roa.dose.light),
				common: normalizeRange(roa.dose.common),
				strong: normalizeRange(roa.dose.strong),
				heavy: normalizeDoseScalar(roa.dose.heavy, true),
			}
		: null;
	const duration = roa.duration
		? {
				onset: normalizePhase(roa.duration.onset),
				comeup: normalizePhase(roa.duration.comeup),
				peak: normalizePhase(roa.duration.peak),
				offset: normalizePhase(roa.duration.offset),
				afterglow: normalizePhase(roa.duration.afterglow),
				total: normalizePhase(roa.duration.total),
				duration: normalizePhase(roa.duration.duration),
			}
		: null;
	const hasDose = dose && (dose.threshold != null || dose.light || dose.common || dose.strong || dose.heavy != null);
	const hasDuration = duration && Object.values(duration).some(Boolean);
	if (!hasDose && !hasDuration) return null;
	return { name: roa.name || null, dose: hasDose ? dose : null, duration: hasDuration ? duration : null };
};

const normalizeApiSubstance = (substance: any) => {
	const name = typeof substance?.name === 'string' ? substance.name.trim() : '';
	if (!name) return null;
	const substanceUrl = typeof substance.url === 'string' ? substance.url : null;
	const substanceSlug = slugify(wikiTitleFromUrl(substanceUrl) || name);
	const roas = Array.isArray(substance.roas) ? substance.roas.map(normalizeRoa).filter(Boolean) : [];
	if (!roas.length) return null;
	const classes = substance.class
		? {
				chemical: Array.isArray(substance.class.chemical) ? substance.class.chemical.filter(Boolean) : null,
				psychoactive: Array.isArray(substance.class.psychoactive) ? substance.class.psychoactive.filter(Boolean) : null,
			}
		: null;
	const interactions = {
		dangerous: normalizeInteractionNames(substance.dangerousInteractions),
		unsafe: normalizeInteractionNames(substance.unsafeInteractions),
		uncertain: normalizeInteractionNames(substance.uncertainInteractions),
	};
	return {
		title: name,
		pwSlug: slugify(name),
		siteSlug: null,
		url: substanceUrl,
		...(typeof substance.approved === 'boolean' ? { approved: substance.approved } : {}),
		commonNames: uniqueStrings(substance.commonNames),
		class: Array.isArray(classes?.psychoactive) && classes.psychoactive.length ? classes.psychoactive.join(' / ') : '',
		summary: typeof substance.summary === 'string' && substance.summary.trim() ? substance.summary.trim() : null,
		addictionPotential: typeof substance.addictionPotential === 'string' && substance.addictionPotential.trim() ? substance.addictionPotential.trim() : null,
		crossTolerances: uniqueStrings(substance.crossTolerances),
		tolerance: normalizeTolerance(substance.tolerance),
		interactions,
		subjectiveEffects: normalizeSubjectiveEffects(substance.effects || substance.subjectiveEffects)
			.filter((effect: AnyRecord) => effect.canonicalSlug !== substanceSlug && effect.url !== substanceUrl),
		reagents: normalizeReagents(substance.reagents),
		roas,
		origin: 'pw-only',
	};
};

const entryKeys = (entry: AnyRecord) =>
	[entry?.siteSlug, entry?.pwSlug, entry?.title, ...(Array.isArray(entry?.commonNames) ? entry.commonNames : [])]
		.map(slugify)
		.filter(Boolean);

const subjectiveEffectCount = (index: AnyRecord | null | undefined) =>
	Object.values((index?.entries || {}) as AnyRecord).reduce(
		(total: number, entry: any) => total + (Array.isArray(entry?.subjectiveEffects) ? entry.subjectiveEffects.length : 0),
		0,
	);

const snapshotMeta = (snapshot: AnyRecord, backend?: DurableStorageBackend) => ({
	fetchedAt: typeof snapshot?.fetchedAt === 'string' ? snapshot.fetchedAt : '',
	attribution: typeof snapshot?.attribution === 'string' ? snapshot.attribution : '',
	license: typeof snapshot?.license === 'string' ? snapshot.license : '',
	entryCount: Object.keys((snapshot?.entries || {}) as AnyRecord).length,
	storage: backend || 'indexeddb',
});

export const normalizeApiPayload = (payload: any, bundledIndex?: AnyRecord) => {
	const raw = payload?.data?.substances;
	if (!Array.isArray(raw)) throw new Error('PsychonautWiki response did not include substances.');

	const bundledByPw = new Map<string, AnyRecord>();
	for (const [key, entry] of Object.entries((bundledIndex?.entries || {}) as AnyRecord)) {
		if (!entry || typeof entry !== 'object') continue;
		for (const candidate of [key, entry.pwSlug, entry.siteSlug, entry.title]) {
			const normalized = slugify(candidate);
			if (normalized) bundledByPw.set(normalized, entry as AnyRecord);
		}
	}

	const entries: AnyRecord = {};
	for (const normalized of raw.map(normalizeApiSubstance).filter(Boolean) as AnyRecord[]) {
		const match = bundledByPw.get(normalized.pwSlug);
		if (match) {
			normalized.siteSlug = match.siteSlug || match.pwSlug || normalized.pwSlug;
			normalized.origin = match.origin || undefined;
			normalized.class = normalized.class || match.class || '';
			if (!normalized.subjectiveEffects.length && Array.isArray(match.subjectiveEffects)) {
				normalized.subjectiveEffects = clone(match.subjectiveEffects);
			}
		}
		const key = normalized.siteSlug || normalized.pwSlug;
		if (key && !entries[key]) entries[key] = normalized;
	}

	return {
		attribution: 'Data from PsychonautWiki - https://psychonautwiki.org/',
		license: 'CC-BY-SA-4.0',
		fetchedAt: new Date().toISOString(),
		entries,
	};
};

export const readOverrides = () => readJson<AnyRecord>(PW_OVERRIDES_KEY, { version: 1, substances: {} });

const writeOverrides = (value: AnyRecord) => {
	writeJson(PW_OVERRIDES_KEY, value);
	window.dispatchEvent(new CustomEvent(PW_REFRESH_EVENT));
};

const routeKeys = (routeName: string) => {
	const raw = String(routeName || '').trim();
	const normalized = slugify(raw);
	return Array.from(new Set([raw, normalized].filter(Boolean)));
};

const routeIdentity = (value: unknown) => {
	const key = slugify(value).replace(/-/g, '');
	const aliases: Record<string, string> = {
		intranasal: 'insufflated',
		nasal: 'insufflated',
		iv: 'intravenous',
		im: 'intramuscular',
	};
	return aliases[key] || key;
};

const routeOverrideFor = (overrides: AnyRecord, entry: AnyRecord, routeName: string) => {
	for (const key of entryKeys(entry)) {
		const routes = overrides?.substances?.[key]?.routes || {};
		for (const routeKey of routeKeys(routeName)) {
			if (routes[routeKey]) return routes[routeKey];
		}
		const normalizedTarget = slugify(routeName);
		const matchingKey = Object.keys(routes).find((storedKey) => slugify(storedKey) === normalizedTarget);
		if (matchingKey) return routes[matchingKey];
	}
	return null;
};

const timingToDuration = (timing: AnyRecord = {}) => {
	const out: AnyRecord = {};
	for (const key of ['onset', 'comeup', 'peak', 'offset']) {
		const phase = timing[key];
		const value = Number(phase?.value);
		out[key] = Number.isFinite(value) ? { min: value, max: value, units: phase.units || 'minutes' } : null;
	}
	return out;
};

const hasPatchValue = (value: unknown) => value !== null && value !== undefined && String(value).trim() !== '';

const hasDosePatch = (override: AnyRecord) =>
	['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous'].some((key) => hasPatchValue(override[key]));

const hasTimingPatch = (timing: AnyRecord = {}) =>
	['onset', 'comeup', 'peak', 'offset'].some((key) => {
		const value = Number(timing[key]?.value);
		return Number.isFinite(value);
	});

const applyRouteOverride = (roa: AnyRecord, override: AnyRecord) => {
	const next = clone(roa);
	if (hasDosePatch(override)) {
		next.dose = {
			units: override.unit || next.dose?.units || null,
			threshold: parseScalar(override.threshold, next.dose?.threshold),
			light: parseDoseRange(override.light, next.dose?.light),
			common: parseDoseRange(override.common, next.dose?.common),
			strong: parseDoseRange(override.strong, next.dose?.strong),
			heavy: parseDoseRange(override.heavy, next.dose?.heavy),
			dangerous: parseDoseRange(override.dangerous, next.dose?.dangerous),
		};
	}
	if (override.timing && hasTimingPatch(override.timing)) {
		next.duration = { ...(next.duration || {}), ...timingToDuration(override.timing) };
	}
	return next;
};

const applyOverridesToEntry = (entry: AnyRecord, overrides: AnyRecord) => {
	const next = clone(entry);
	next.roas = Array.isArray(next.roas)
		? next.roas.map((roa: AnyRecord) => {
				const routeName = roa?.name || '';
				const override = routeOverrideFor(overrides, next, routeName);
				return override ? applyRouteOverride(roa, override) : roa;
			})
		: [];
	return next;
};

export const customEntryFromOverrides = (slug: string, entry?: AnyRecord) => {
	const keys = new Set([slugify(slug), ...(entry ? entryKeys(entry) : [])].filter(Boolean));
	if (!keys.size) return null;
	const overrides = readOverrides();
	const routes: AnyRecord = {};
	for (const key of keys) {
		const storedRoutes = overrides?.substances?.[key]?.routes;
		if (!storedRoutes || typeof storedRoutes !== 'object') continue;
		for (const [routeName, patch] of Object.entries(storedRoutes)) {
			if (!patch || typeof patch !== 'object') continue;
			routes[routeName] = {
				...(routes[routeName] || {}),
				...(patch as AnyRecord),
			};
		}
	}
	const baseRoas = Array.isArray(entry?.roas) ? entry.roas : [];
	const roas = Object.entries(routes)
		.map(([routeName, patch]) => {
			const baseRoute = baseRoas.find((candidate: AnyRecord) =>
				routeIdentity(candidate?.name) === routeIdentity(routeName));
			const seed = {
				name: routeName,
				...(baseRoute?.dose?.units ? { dose: { units: baseRoute.dose.units } } : {}),
			};
			return applyRouteOverride(seed, patch as AnyRecord);
		})
		.filter((roa: AnyRecord) => roa?.dose || roa?.duration);
	if (!roas.length) return null;
	return {
		title: entry?.title || entry?.name || slug,
		name: entry?.name || entry?.title || slug,
		siteSlug: entry?.siteSlug || slugify(slug),
		pwSlug: entry?.pwSlug || slugify(slug),
		roas,
		origin: 'custom',
	};
};

export const applyOverridesToIndex = (index: AnyRecord) => {
	const overrides = readOverrides();
	const next = clone(index || { entries: {} });
	next.entries = {};
	for (const [key, entry] of Object.entries((index?.entries || {}) as AnyRecord)) {
		next.entries[key] = applyOverridesToEntry(entry as AnyRecord, overrides);
	}
	return next;
};

const projectIndex = (index: AnyRecord, fields: string[]) => ({
	schemaVersion: 1,
	attribution: index?.attribution || '',
	license: index?.license || '',
	fetchedAt: index?.fetchedAt || '',
	entries: Object.fromEntries(Object.entries((index?.entries || {}) as AnyRecord).map(([key, value]) => {
		const entry = value as AnyRecord;
		return [key, Object.fromEntries(fields
			.filter((field) => entry?.[field] !== undefined)
			.map((field) => [field, clone(entry[field])]))];
	})),
});

const profileFields = [
	'title', 'pwSlug', 'siteSlug', 'url', 'commonNames', 'class', 'summary',
	'approved', 'tolerance', 'roas', 'origin',
];
const interactionFields = [
	'title', 'pwSlug', 'siteSlug', 'url', 'commonNames', 'class', 'interactions', 'origin',
];

export const loadBundledIndex = async (url = '/psychonautwiki-substances.json') => {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Failed to load bundled PsychonautWiki data (${response.status})`);
	return response.json();
};

const withPlainDoses = (index: AnyRecord) => ({
	...index,
	entries: Object.fromEntries(Object.entries(index.entries as AnyRecord || {}).map(([key, entry]) => [key, Array.isArray(entry?.roas) ? { ...entry, roas: plainPwDoses(entry.roas) } : entry])),
});

// Normal reads use the profile projection; the full snapshot is only for refresh and diff.
export const loadIndex = async (url = PW_PROFILE_INDEX_URL) => {
	const stored = await readDurableJson<AnyRecord>(PW_SNAPSHOT_KEY);
	if (stored?.entries) return validateStoredDoses(applyOverridesToIndex(withPlainDoses(projectIndex(stored, profileFields))));
	const bundled = await loadBundledIndex(url).catch(() => ({ entries: {}, attribution: '', license: '', fetchedAt: '' }));
	return validateStoredDoses(applyOverridesToIndex(withPlainDoses(bundled)));
};

export const loadInteractionIndex = async (url = PW_INTERACTION_INDEX_URL) => {
	const stored = await readDurableJson<AnyRecord>(PW_SNAPSHOT_KEY);
	if (stored?.entries) return projectIndex(stored, interactionFields);
	return loadBundledIndex(url);
};

export const loadBaseIndex = async (url = '/psychonautwiki-substances.json') => {
	const stored = await readDurableJson<AnyRecord>(PW_SNAPSHOT_KEY);
	if (stored?.entries) return validateStoredDoses(withPlainDoses(clone(stored)));
	const bundled = await loadBundledIndex(url).catch(() => ({ entries: {}, attribution: '', license: '', fetchedAt: '' }));
	return validateStoredDoses(withPlainDoses(clone(bundled)));
};

export const getSnapshotMeta = async () => {
	const storedMeta = await readDurableJson<AnyRecord>(PW_SNAPSHOT_META_KEY);
	if (storedMeta) return storedMeta;
	const stored = await readDurableJson<AnyRecord>(PW_SNAPSHOT_KEY);
	return stored?.entries ? snapshotMeta(stored) : null;
};

export const fetchLatestIndex = async () => {
	const availableFields = await fetchPsychonautWikiSubstanceFields(PW_ENDPOINT);
	const response = await fetch(PW_ENDPOINT, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
		},
		body: JSON.stringify({ query: buildPsychonautWikiQuery(Array.from(availableFields)) }),
	});
	if (!response.ok) throw new Error(`PsychonautWiki refresh failed (${response.status})`);
	const payload = await response.json();
	if (payload?.errors) throw new Error('PsychonautWiki returned an API error.');
	const bundled = await loadBundledIndex().catch(() => ({ entries: {} }));
	const stored = await readDurableJson<AnyRecord>(PW_SNAPSHOT_KEY);
	const effectBase = subjectiveEffectCount(stored) > subjectiveEffectCount(bundled) ? stored : bundled;
	return normalizeApiPayload(payload, effectBase || bundled);
};

export const writeSnapshot = async (snapshot: AnyRecord) => {
	if (!snapshot?.entries || typeof snapshot.entries !== 'object') throw new Error('PsychonautWiki snapshot was empty.');
	if (Object.keys(snapshot.entries).length < 100) {
		throw new Error('PsychonautWiki refresh returned an incomplete substance list. The existing snapshot was kept.');
	}
	if (subjectiveEffectCount(snapshot) === 0) {
		throw new Error('PsychonautWiki refresh returned no effect links. The existing snapshot was kept.');
	}
	const result = await writeDurableJson(PW_SNAPSHOT_KEY, snapshot);
	await writeDurableJson(PW_SNAPSHOT_META_KEY, snapshotMeta(snapshot, result.backend));
	window.dispatchEvent(new CustomEvent(PW_REFRESH_EVENT));
	return snapshot;
};

export const refreshSnapshot = async () => {
	const previous = await loadBaseIndex();
	const snapshot = await fetchLatestIndex();
	const diff = compareSourceSnapshots(previous, snapshot, 'psychonautwiki');
	await writeSnapshot(snapshot);
	return { snapshot, diff };
};

export const resetSnapshot = async () => {
	await removeDurableValue(PW_SNAPSHOT_KEY);
	await removeDurableValue(PW_SNAPSHOT_META_KEY);
	window.dispatchEvent(new CustomEvent(PW_REFRESH_EVENT));
	return loadBundledIndex();
};

export const writeRouteOverride = (slug: string, routeName: string, patch: AnyRecord) => {
	const key = slugify(slug);
	if (!key || !routeName) return;
	const routeKey = routeKeys(routeName)[0];
	if (!routeKey) return;
	const overrides = readOverrides();
	overrides.version = 1;
	overrides.substances ||= {};
	overrides.substances[key] ||= { routes: {} };
	overrides.substances[key].routes ||= {};
	overrides.substances[key].routes[routeKey] = {
		...(overrides.substances[key].routes[routeKey] || {}),
		...patch,
		updatedAt: new Date().toISOString(),
	};
	writeOverrides(overrides);
};

export const clearSubstanceOverrides = (slug: string, entry?: AnyRecord) => {
	const keys = new Set([slugify(slug), ...(entry ? entryKeys(entry) : [])].filter(Boolean));
	if (!keys.size) return;
	const overrides = readOverrides();
	let changed = false;
	for (const key of keys) {
		if (overrides?.substances?.[key]) {
			delete overrides.substances[key];
			changed = true;
		}
	}
	if (changed) writeOverrides(overrides);
};

export const clearRouteOverride = (slug: string, routeName: string, entry?: AnyRecord) => {
	const keys = new Set([slugify(slug), ...(entry ? entryKeys(entry) : [])].filter(Boolean));
	const wanted = routeKeys(routeName).map(slugify).filter(Boolean);
	if (!keys.size || !wanted.length) return;
	const overrides = readOverrides();
	let changed = false;
	for (const key of keys) {
		const routes = overrides?.substances?.[key]?.routes;
		if (!routes) continue;
		for (const storedKey of Object.keys(routes)) {
			if (wanted.includes(slugify(storedKey))) {
				delete routes[storedKey];
				changed = true;
			}
		}
		if (!Object.keys(routes).length) delete overrides.substances[key];
	}
	if (changed) writeOverrides(overrides);
};

const unitLabel = (unit: unknown) =>
	String(unit || '')
		.replace(/Ãƒâ€šÃ‚Âµg/g, 'ug')
		.replace(/Ã‚Âµg/g, 'ug');

const formatNumber = (value: unknown) => {
	if (value === null || value === undefined || value === '') return '';
	const number = Number(value);
	if (!Number.isFinite(number)) return '';
	return Number.isInteger(number) ? String(number) : String(number).replace(/0+$/, '').replace(/\.$/, '');
};

const formatScalar = (value: unknown, unit = '') => {
	const number = formatNumber(value);
	if (!number) return '';
	return `${number}${unit ? ` ${unit}` : ''}`;
};

const formatRange = (range: AnyRecord | null | undefined, fallbackUnit = '') => {
	if (!range || typeof range !== 'object') return '';
	const min = range.min != null ? formatNumber(range.min) : '';
	const max = range.max != null ? formatNumber(range.max) : '';
	const unit = unitLabel(range.units || fallbackUnit);
	const qualifier = ['<', '>', '<=', '>='].includes(String(range.qualifier || '')) ? `${range.qualifier} ` : '';
	const plus = range.plus ? '+' : '';
	if (min && max && min !== max) return `${qualifier}${min}-${max}${plus}${unit ? ` ${unit}` : ''}`;
	const value = min || max;
	return value ? `${qualifier}${value}${plus}${unit ? ` ${unit}` : ''}` : '';
};

const parseScalar = (value: unknown, fallback: unknown = null) => {
	const raw = String(value ?? '').trim().replace(/\s+/g, '');
	if (!raw) return fallback ?? null;
	const match = raw.match(/^(<=|>=|<|>)?(\d+(?:\.\d+)?|\.\d+)\+?$/);
	if (!match) return fallback ?? null;
	const num = Number(match[2]);
	if (!Number.isFinite(num)) return fallback ?? null;
	return match[1] ? { min: num, max: num, qualifier: match[1] } : num;
};

const parseDoseRange = (value: unknown, fallback: unknown = null) => {
	const raw = String(value ?? '').trim().replace(/\s+/g, '');
	if (!raw) return fallback ?? null;
	const match = raw.match(/^(<=|>=|<|>)?(\d+(?:\.\d+)?|\.\d+)(?:-(\d+(?:\.\d+)?|\.\d+))?(\+)?$/);
	if (!match) return fallback ?? null;
	const min = Number(match[2]);
	const max = match[3] != null ? Number(match[3]) : min;
	return Number.isFinite(min)
		? {
			min,
			max: Number.isFinite(max) ? max : min,
			...(match[1] ? { qualifier: match[1] } : {}),
			...(match[4] ? { plus: true } : {}),
		}
		: fallback ?? null;
};

const doseRows = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous'];
const doseLabels: AnyRecord = { threshold: 'Threshold', light: 'Light', common: 'Common', strong: 'Strong', heavy: 'Heavy', dangerous: 'Dangerous' };

const doseValue = (dose: AnyRecord, tier: string, fallbackQualifiers: AnyRecord = {}) => {
	if (!dose) return '';
	const unit = unitLabel(dose.units);
	if ((tier === 'threshold' || tier === 'heavy' || tier === 'dangerous') && (typeof dose[tier] !== 'object' || dose[tier] == null)) {
		const number = formatNumber(dose[tier]);
		if (!number) return '';
		const qualifier = ['<', '>', '<=', '>='].includes(String(dose[`${tier}Qualifier`] || ''))
			? `${dose[`${tier}Qualifier`]} `
			: ['<', '>', '<=', '>='].includes(String(fallbackQualifiers[tier] || ''))
				? `${fallbackQualifiers[tier]} `
				: '';
		return `${qualifier}${number}${tier === 'heavy' && !qualifier ? '+' : ''}${unit ? ` ${unit}` : ''}`;
	}
	return formatRange(dose[tier], unit);
};

const midpointDose = (dose: AnyRecord, tier: string) => {
	if (!dose) return null;
	const raw = dose[tier];
	if (typeof raw === 'number') return raw;
	if (!raw || typeof raw !== 'object') return null;
	const min = typeof raw.min === 'number' ? raw.min : null;
	const max = typeof raw.max === 'number' ? raw.max : null;
	if (min != null && max != null) return (min + max) / 2;
	return min ?? max;
};

const minutesFromPhase = (phase: AnyRecord | null | undefined) => {
	if (!phase) return null;
	const min = typeof phase.min === 'number' ? phase.min : null;
	const max = typeof phase.max === 'number' ? phase.max : null;
	const value = min != null && max != null ? (min + max) / 2 : min ?? max;
	if (value == null) return null;
	const units = String(phase.units || '').toLowerCase();
	if (units.startsWith('day')) return value * 1440;
	if (units.startsWith('hour')) return value * 60;
	if (units.startsWith('second')) return value / 60;
	return value;
};

const durationPhases = [
	{ key: 'onset', label: 'Onset', color: '#58a6ff' },
	{ key: 'comeup', label: 'Comeup', color: '#7c5cff' },
	{ key: 'peak', label: 'Peak', color: '#f471b5' },
	{ key: 'offset', label: 'Offset', color: '#f5a524' },
];

const afterEffectPhases = [{ key: 'afterglow', label: 'After effects', color: '#63d5ae' }];

const buildTimeline = (duration: AnyRecord) => {
	if (!duration) return null;
	let cursor = 0;
	const segments = durationPhases.map((phase) => {
		const raw = duration[phase.key];
		const minutes = minutesFromPhase(raw);
		const label = formatRange(raw);
		if (minutes == null || minutes <= 0 || !label) return null;
		const start = cursor;
		cursor += minutes;
		return { ...phase, start, end: cursor, minutes, phaseLabel: phase.label, valueLabel: label };
	}).filter(Boolean) as AnyRecord[];
	const totalMinutes = Math.max(cursor, minutesFromPhase(duration.total) || 0, minutesFromPhase(duration.duration) || 0);
	if (!segments.length || totalMinutes <= 0) return null;
	return { totalMinutes, segments };
};

const keypointsForTimeline = (timeline: AnyRecord) => {
	const byKey = new Map(timeline.segments.map((segment: AnyRecord) => [segment.key, segment]));
	const onset = byKey.get('onset') as AnyRecord | undefined;
	const comeup = byKey.get('comeup') as AnyRecord | undefined;
	const peak = byKey.get('peak') as AnyRecord | undefined;
	const offset = byKey.get('offset') as AnyRecord | undefined;
	const t1 = onset?.end ?? 0;
	const t2 = comeup?.end ?? peak?.start ?? t1;
	const t3 = peak?.end ?? offset?.start ?? t2;
	const t4 = offset?.end ?? timeline.totalMinutes;
	return { t0: 0, t1, t2, t3, t4 };
};

const smoothstep = (x: number) => x * x * (3 - 2 * x);

const sampleSegment = (tStart: number, tEnd: number, iStart: number, iEnd: number, count: number) => {
	const pts: Array<[number, number]> = [];
	for (let i = 0; i <= count; i++) {
		const p = i / count;
		pts.push([tStart + (tEnd - tStart) * p, iStart + (iEnd - iStart) * smoothstep(p)]);
	}
	return pts;
};

const generateCurveData = (kp: AnyRecord) => {
	const { t0, t1, t2, t3, t4 } = kp;
	const N = 24;
	let pts: Array<[number, number]> = [[t0, 0], [t1, 0]];
	if (t2 != null) {
		pts = pts.concat(sampleSegment(t1, t2, 0, 1, N).slice(1));
		if (t3 != null) {
			pts.push([t3, 1]);
			if (t4 != null) pts = pts.concat(sampleSegment(t3, t4, 1, 0, N).slice(1));
		}
	}
	return pts;
};

export const entryToChartPayload = (entry: AnyRecord) => {
	const doseRoutes = (Array.isArray(entry?.roas) ? entry.roas : [])
		.filter((roa: AnyRecord) => roa?.dose)
		.map((roa: AnyRecord) => ({
			route: routeLabel(roa.name),
			routeId: roa.name,
			unit: unitLabel(roa.dose?.units),
			boundaries: doseBoundaries(roa.dose),
			rows: doseRows.map((tier) => ({
				tier,
				label: doseLabels[tier],
				value: doseValue(roa.dose, tier),
				number: midpointDose(roa.dose, tier),
			})).filter((row) => row.value),
		}))
		.filter((route: AnyRecord) => route.rows.length);

	const durationRoutes = (Array.isArray(entry?.roas) ? entry.roas : [])
		.map((roa: AnyRecord, index: number) => {
			const timeline = buildTimeline(roa.duration);
			if (!timeline) return null;
			const kp = keypointsForTimeline(timeline);
			return {
				route: routeLabel(roa.name),
				routeId: roa.name,
				color: ['#58a6ff', '#f471b5', '#63d5ae', '#f5a524', '#c78cff', '#82aaff'][index % 6],
				totalHours: Number((timeline.totalMinutes / 60).toFixed(2)),
				phaseTotalHours: Number((timeline.totalMinutes / 60).toFixed(2)),
				totalLabel: formatRange(roa.duration?.total) || formatRange(roa.duration?.duration) || 'Approximate timing',
				afterEffects: afterEffectPhases.map((phase) => {
					const label = formatRange(roa.duration?.[phase.key]);
					return label ? { ...phase, value: label } : null;
				}).filter(Boolean),
				segments: timeline.segments.map((segment: AnyRecord) => ({
					key: segment.key,
					label: segment.valueLabel,
					name: segment.phaseLabel,
					phase: segment.phaseLabel,
					value: segment.valueLabel,
					start: Number((segment.start / 60).toFixed(2)),
					end: Number((segment.end / 60).toFixed(2)),
					color: segment.color,
				})),
				points: generateCurveData(kp).map(([minute, intensity]) => [
					Number((minute / 60).toFixed(3)),
					Number(intensity.toFixed(4)),
				]),
				markers: [kp.t1, kp.t2, kp.t3].filter((value, index, all) => value != null && value > 0 && all.indexOf(value) === index)
					.map((value) => Number((Number(value) / 60).toFixed(3))),
			};
		})
		.filter(Boolean);

	return { name: entry?.title || entry?.name || '', durationRoutes, doseRoutes };
};

export const entryToRouteIndex = (entry: AnyRecord) => {
	const routes: AnyRecord = {};
	for (const roa of Array.isArray(entry?.roas) ? entry.roas : []) {
		if (!roa?.name || !roa.dose) continue;
		routes[roa.name] = {
			unit: roa.dose.units || '',
			threshold: roa.dose.threshold && typeof roa.dose.threshold === 'object'
				? formatRange(roa.dose.threshold)
				: roa.dose.threshold != null
					? `${roa.dose.threshold}`
					: null,
			light: roa.dose.light ? formatRange(roa.dose.light) : null,
			common: roa.dose.common ? formatRange(roa.dose.common) : null,
			strong: roa.dose.strong ? formatRange(roa.dose.strong) : null,
			heavy: roa.dose.heavy && typeof roa.dose.heavy === 'object'
				? formatRange(roa.dose.heavy)
				: roa.dose.heavy != null
					? `${roa.dose.heavy}+`
					: null,
			dangerous: roa.dose.dangerous ? formatRange(roa.dose.dangerous) : null,
		};
	}
	return routes;
};

export const routeLabel = (value: unknown) => {
	const raw = String(value || '');
	const key = raw.toLowerCase();
	const labels: AnyRecord = {
		oral: 'Oral',
		insufflated: 'Insufflated',
		intranasal: 'Insufflated',
		sublingual: 'Sublingual',
		buccal: 'Buccal',
		rectal: 'Rectal',
		smoked: 'Smoked',
		inhaled: 'Inhaled',
		vaporized: 'Vaporized',
		intravenous: 'IV',
		iv: 'IV',
		intramuscular: 'IM',
		im: 'IM',
	};
	return labels[key] || raw.replace(/\b\w/g, (char) => char.toUpperCase());
};

export const pwLocal = {
	loadIndex,
	loadInteractionIndex,
	loadBaseIndex,
	getSnapshotMeta,
	refreshSnapshot,
	resetSnapshot,
	readOverrides,
	writeRouteOverride,
	clearSubstanceOverrides,
	clearRouteOverride,
	customEntryFromOverrides,
	entryToChartPayload,
	entryToRouteIndex,
	applyOverridesToIndex,
};
