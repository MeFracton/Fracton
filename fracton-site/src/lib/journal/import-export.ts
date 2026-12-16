import { normalizeJournal, type JournalDataLike, type JournalEntryLike, type JournalExperienceLike } from './store';

type UnknownRecord = Record<string, unknown>;

export type PsychonautWikiExportFormat = 'legacy' | 'modern';
export type JournalImportFormat = 'psychonautwiki-legacy' | 'psychonautwiki-modern' | 'fracton-backup';

export const FRACTON_BACKUP_FORMAT = 'fracton-journal-backup';
export const MODERN_ANDROID_EXPORT_SOURCE = 'Android Journal 15.5';

export interface JournalSubstanceIndexItem {
	title?: string;
	href?: string;
	pwSlug?: string;
	siteSlug?: string;
	tripSitSlug?: string;
	aliases?: string[];
	commonNames?: string[];
	[key: string]: unknown;
}

export interface JournalImportOptions {
	substanceIndex?: readonly unknown[] | UnknownRecord;
	idFactory?: () => string;
	now?: () => number;
}

export interface JournalImportSummary {
	experienceCount: number;
	entryCount: number;
	matchedSubstances: number;
	unmatchedSubstances: string[];
	unknownRoutes: string[];
	companionCount: number;
	customSubstanceCount: number;
	customUnitCount: number;
}

export interface JournalImportResult {
	format: JournalImportFormat;
	label: string;
	data: JournalDataLike;
	substanceColors: Record<string, string>;
	appPreferences?: Record<string, unknown>;
	summary: JournalImportSummary;
	warnings: string[];
}

export interface JournalMergeResult {
	data: JournalDataLike;
	addedExperiences: number;
	addedEntries: number;
	skippedEntries: number;
	duplicateExperiences: number;
}

export interface FractonBackupOptions {
	substanceColors?: Record<string, string>;
	appPreferences?: Record<string, unknown>;
	exportedAt?: string;
	now?: () => number;
}

const PW_COLOR_MAP: Record<string, string> = {
	RED: '#ef5350',
	PINK: '#e91e63',
	PURPLE: '#7c4dff',
	VIOLET: '#7c4dff',
	BLUE: '#42a5f5',
	INDIGO: '#5c6bc0',
	TEAL: '#4db6ac',
	CYAN: '#4dd0e1',
	GREEN: '#66bb6a',
	LIME: '#c6e000',
	YELLOW: '#f9a825',
	ORANGE: '#ffb74d',
	BROWN: '#8d6e63',
	GREY: '#78909c',
	GRAY: '#78909c',
	BLACK: '#263238',
	WHITE: '#eceff1',
};

const FALLBACK_COLORS = [
	'#ef5350', '#e91e63', '#ab47bc', '#7c4dff', '#1976d2', '#4dd0e1',
	'#00897b', '#66bb6a', '#f9a825', '#ff7043', '#8d6e63', '#78909c',
];

const ROUTE_MAP: Record<string, string> = {
	oral: 'oral',
	sublingual: 'sublingual',
	insufflated: 'insufflated',
	intranasal: 'insufflated',
	nasal: 'insufflated',
	inhaled: 'inhaled',
	smoked: 'smoked',
	vaporized: 'vaporized',
	rectal: 'rectal',
	intramuscular: 'intramuscular',
	im: 'intramuscular',
	intravenous: 'intravenous',
	iv: 'intravenous',
	subcutaneous: 'subcutaneous',
	transdermal: 'transdermal',
	buccal: 'buccal',
	topical: 'topical',
	intradermal: 'intradermal',
	intracutaneous: 'intradermal',
	intraocular: 'intraocular',
	intrathecal: 'intrathecal',
};

const ROUTE_TO_PW: Record<string, string> = {
	oral: 'ORAL',
	sublingual: 'SUBLINGUAL',
	insufflated: 'INSUFFLATED',
	inhaled: 'INHALED',
	smoked: 'SMOKED',
	vaporized: 'VAPORIZED',
	rectal: 'RECTAL',
	intramuscular: 'INTRAMUSCULAR',
	intravenous: 'INTRAVENOUS',
	subcutaneous: 'SUBCUTANEOUS',
	transdermal: 'TRANSDERMAL',
	buccal: 'BUCCAL',
	topical: 'TOPICAL',
	intradermal: 'INTRADERMAL',
	intraocular: 'INTRAOCULAR',
	intrathecal: 'INTRATHECAL',
};

const IMPORT_EXPERIENCE_KEYS = new Set([
	'title', 'text', 'creationDate', 'sortDate', 'isFavorite', 'ingestions',
	'location', 'ratings', 'timedNotes',
]);

const IMPORT_ENTRY_KEYS = new Set([
	'substanceName', 'time', 'endTime', 'creationDate', 'administrationRoute',
	'dose', 'isDoseAnEstimate', 'estimatedDoseStandardDeviation', 'units',
	'notes', 'stomachFullness', 'consumerName', 'customUnitId', 'isHiddenInTimeline',
]);

const IMPORT_ROOT_KEYS = new Set([
	'exportSource', 'experiences', 'substanceCompanions', 'customSubstances', 'customUnits',
]);

const isRecord = (value: unknown): value is UnknownRecord => Boolean(
	value && typeof value === 'object' && !Array.isArray(value),
);

const cloneJson = <T>(value: T): T => {
	if (value === undefined) return value;
	try {
		return JSON.parse(JSON.stringify(value)) as T;
	} catch {
		return value;
	}
};

const asString = (value: unknown): string => typeof value === 'string'
	? value.trim()
	: value == null ? '' : String(value).trim();

const finiteNumber = (value: unknown): number | null => {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string' && value.trim()) {
		const parsed = Number(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return null;
};

const slugify = (value: unknown): string => asString(value)
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/&/g, ' and ')
	.replace(/[^a-z0-9]+/g, '-')
	.replace(/^-+|-+$/g, '');

const timestampMilliseconds = (value: unknown): number | null => {
	if (value instanceof Date) {
		const time = value.getTime();
		return Number.isFinite(time) ? time : null;
	}
	let numeric = finiteNumber(value);
	if (numeric === null && typeof value === 'string' && value.trim()) {
		const parsed = Date.parse(value);
		if (Number.isFinite(parsed)) numeric = parsed;
	}
	if (numeric === null) return null;
	const milliseconds = Math.abs(numeric) < 100_000_000_000 ? numeric * 1000 : numeric;
	return Number.isFinite(milliseconds) ? Math.trunc(milliseconds) : null;
};

const isoTimestamp = (value: unknown, fallback: number): string => {
	const milliseconds = timestampMilliseconds(value) ?? fallback;
	const date = new Date(milliseconds);
	return Number.isFinite(date.getTime()) ? date.toISOString() : new Date(0).toISOString();
};

const nullableString = (value: unknown): string | null => value == null ? null : asString(value);

const copyExtras = (record: UnknownRecord, known: Set<string>): UnknownRecord | undefined => {
	const extras = Object.fromEntries(
		Object.entries(record)
			.filter(([key]) => !known.has(key))
			.map(([key, value]) => [key, cloneJson(value)]),
	);
	return Object.keys(extras).length ? extras : undefined;
};

const defaultIdFactory = (): string => {
	try {
		if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
	} catch {
		// Older Android WebViews fall through to the local identifier.
	}
	return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
};

const getIndexItems = (value: JournalImportOptions['substanceIndex']): UnknownRecord[] => {
	if (Array.isArray(value)) return value.filter(isRecord);
	if (isRecord(value) && isRecord(value.entries)) return Object.values(value.entries).filter(isRecord);
	return [];
};

interface IndexedSubstance {
	title: string;
	href: string;
	pwSlug: string;
	siteSlug: string;
}

const buildSubstanceIndex = (value: JournalImportOptions['substanceIndex']): Map<string, IndexedSubstance> => {
	const lookup = new Map<string, IndexedSubstance>();
	for (const item of getIndexItems(value)) {
		const href = asString(item.href) || asString(item.url);
		const hrefSlug = href.match(/\/substances\/([^/]+)\/?/i)?.[1] || '';
		const title = asString(item.title) || asString(item.name) || asString(item.pwSlug) || asString(item.siteSlug);
		const pwSlug = asString(item.pwSlug) || asString(item.slug) || slugify(title);
		const siteSlug = asString(item.siteSlug) || hrefSlug || slugify(title);
		const aliases = [
			...(Array.isArray(item.aliases) ? item.aliases : []),
			...(Array.isArray(item.commonNames) ? item.commonNames : []),
		].map(asString).filter(Boolean);
		const keys = [title, pwSlug, siteSlug, asString(item.tripSitSlug), hrefSlug, ...aliases]
			.map(slugify)
			.filter(Boolean);
		if (!keys.length) continue;
		const indexed = { title: title || keys[0], href, pwSlug, siteSlug };
		for (const key of keys) if (!lookup.has(key)) lookup.set(key, indexed);
	}
	return lookup;
};

const colorForCompanion = (value: unknown, key: string, index: number): string => {
	const raw = asString(value);
	if (/^#[0-9a-f]{3,8}$/i.test(raw)) return raw;
	const mapped = PW_COLOR_MAP[raw.toUpperCase()];
	if (mapped) return mapped;
	let hash = 0;
	for (const character of key) hash = (hash * 31 + character.charCodeAt(0)) | 0;
	return FALLBACK_COLORS[Math.abs(hash + index) % FALLBACK_COLORS.length];
};

const buildCompanionColors = (companions: unknown, index: Map<string, IndexedSubstance>): Record<string, string> => {
	if (!Array.isArray(companions)) return {};
	const colors: Record<string, string> = {};
	companions.forEach((companion, position) => {
		if (!isRecord(companion)) return;
		const name = asString(companion.substanceName) || asString(companion.name);
		const match = index.get(slugify(name));
		const key = slugify(match?.siteSlug || match?.pwSlug || name);
		if (key) colors[key] = colorForCompanion(companion.color, key, position);
	});
	return colors;
};

const normalizeRoute = (value: unknown): { route: string; recognized: boolean } => {
	const raw = asString(value);
	const route = ROUTE_MAP[slugify(raw).replace(/-+/g, '')];
	return route ? { route, recognized: true } : { route: slugify(raw) || 'custom', recognized: false };
};

const exportRoute = (entry: UnknownRecord): string => {
	const route = slugify(entry.roa);
	const original = asString(entry.sourceAdministrationRoute);
	if (original && normalizeRoute(original).route === route) return original;
	return ROUTE_TO_PW[route] || asString(entry.roa).toUpperCase() || 'ORAL';
};

const exportMetadataArray = (value: unknown): unknown[] => {
	if (!Array.isArray(value)) return [];
	return value.map((item) => {
		if (!isRecord(item)) return cloneJson(item);
		const output = cloneJson(item);
		for (const key of ['time', 'startTime', 'endTime', 'creationDate', 'timestamp']) {
			if (!(key in output)) continue;
			const milliseconds = timestampMilliseconds(output[key]);
			if (milliseconds !== null) output[key] = milliseconds;
		}
		return output;
	});
};

interface ImportContext {
	idFactory: () => string;
	now: number;
}

const sourceExperience = (
	raw: UnknownRecord,
	index: number,
	context: ImportContext,
	substanceIndex: Map<string, IndexedSubstance>,
	format: PsychonautWikiExportFormat,
	warnings: string[],
): JournalExperienceLike => {
	const ingestions = Array.isArray(raw.ingestions) ? raw.ingestions : [];
	const creation = timestampMilliseconds(raw.creationDate) ?? context.now;
	const sort = timestampMilliseconds(raw.sortDate) ?? creation;
	const entries: JournalEntryLike[] = ingestions.filter(isRecord).map((ingestion, ingestionIndex) => {
		const substanceName = asString(ingestion.substanceName) || 'Unknown substance';
		const match = substanceIndex.get(slugify(substanceName));
		const routeInfo = normalizeRoute(ingestion.administrationRoute);
		const time = timestampMilliseconds(ingestion.time);
		if (!routeInfo.recognized && asString(ingestion.administrationRoute)) {
			warnings.push('Unknown route "' + asString(ingestion.administrationRoute) + '" was kept as a custom route.');
		}
		if (time === null) {
			warnings.push('Entry ' + (ingestionIndex + 1) + ' in "' + (asString(raw.title) || ('experience ' + (index + 1))) + '" had no valid time and used the import time.');
		}
		const entry: JournalEntryLike = {
			id: context.idFactory(),
			time: new Date(time ?? context.now).toISOString(),
			substance: match?.title || substanceName,
			substanceSlug: match?.siteSlug || match?.pwSlug || slugify(substanceName),
			substanceHref: match?.href || '',
			pwSlug: match?.pwSlug || slugify(substanceName),
			isPwOnly: !match,
			roa: routeInfo.route,
			roaIsCustom: !routeInfo.recognized,
			dose: finiteNumber(ingestion.dose) ?? (ingestion.dose == null ? null : asString(ingestion.dose)),
			unit: asString(ingestion.units),
			// Give imported doses the same shape as wizard entries; the Android export has no timing, live-log or cost fields.
			timing: null,
			timingSource: null,
			liveLogEnabled: false,
			moneySpent: null,
			notes: asString(ingestion.notes),
			endTime: ingestion.endTime == null ? null : isoTimestamp(ingestion.endTime, time ?? context.now),
			creationDate: isoTimestamp(ingestion.creationDate, time ?? context.now),
			isDoseAnEstimate: Boolean(ingestion.isDoseAnEstimate),
			estimatedDoseStandardDeviation: finiteNumber(ingestion.estimatedDoseStandardDeviation),
			stomachFullness: cloneJson(ingestion.stomachFullness ?? null),
			consumerName: nullableString(ingestion.consumerName),
			customUnitId: cloneJson(ingestion.customUnitId ?? null),
			sourceSubstanceName: substanceName,
			sourceAdministrationRoute: asString(ingestion.administrationRoute),
			sourceExtras: copyExtras(ingestion, IMPORT_ENTRY_KEYS),
		};
		if (format === 'modern' || 'isHiddenInTimeline' in ingestion) {
			entry.isHiddenInTimeline = Boolean(ingestion.isHiddenInTimeline);
		}
		return entry;
	});

	return {
		id: context.idFactory(),
		name: asString(raw.title) || ('Imported experience ' + (index + 1)),
		entries,
		notesMarkdown: asString(raw.text),
		creationDate: new Date(creation).toISOString(),
		sortDate: new Date(sort).toISOString(),
		isFavorite: Boolean(raw.isFavorite),
		location: cloneJson(raw.location ?? null),
		ratings: cloneJson(Array.isArray(raw.ratings) ? raw.ratings : []),
		timedNotes: cloneJson(Array.isArray(raw.timedNotes) ? raw.timedNotes : []),
		sourceExtras: copyExtras(raw, IMPORT_EXPERIENCE_KEYS),
	};
};

const summarize = (
	data: JournalDataLike,
	matchedSubstances = 0,
	unmatchedSubstances: string[] = [],
	unknownRoutes: string[] = [],
): JournalImportSummary => {
	const entries = data.experiences.flatMap((experience) => Array.isArray(experience.entries) ? experience.entries : []);
	return {
		experienceCount: data.experiences.length,
		entryCount: entries.length,
		matchedSubstances,
		unmatchedSubstances: [...new Set(unmatchedSubstances)],
		unknownRoutes: [...new Set(unknownRoutes)],
		companionCount: Array.isArray(data.substanceCompanions) ? data.substanceCompanions.length : 0,
		customSubstanceCount: Array.isArray(data.customSubstances) ? data.customSubstances.length : 0,
		customUnitCount: Array.isArray(data.customUnits) ? data.customUnits.length : 0,
	};
};

const nativeJournal = (value: unknown): JournalDataLike => normalizeJournal(isRecord(value) ? value : {});

export const detectPsychonautWikiFormat = (value: unknown): PsychonautWikiExportFormat | null => {
	if (!isRecord(value) || !Array.isArray(value.experiences)) return null;
	const experiences = value.experiences.filter(isRecord);
	const hasNativeShape = experiences.some((experience) => 'id' in experience && 'name' in experience && 'entries' in experience);
	const hasPsychonautShape = experiences.some((experience) => Array.isArray(experience.ingestions) || 'title' in experience);
	if (hasNativeShape && !experiences.some((experience) => Array.isArray(experience.ingestions))) return null;
	const looksLikePsychonaut = experiences.some((experience) => Array.isArray(experience.ingestions))
		|| (!hasNativeShape && ('substanceCompanions' in value || 'customSubstances' in value || ('customUnits' in value && hasPsychonautShape)));
	if (!looksLikePsychonaut) return null;
	const modern = typeof value.exportSource === 'string'
		|| experiences.some((experience) => Array.isArray(experience.ingestions) && experience.ingestions.some((entry) => isRecord(entry) && 'isHiddenInTimeline' in entry));
	return modern ? 'modern' : 'legacy';
};

const parseInput = (input: unknown): UnknownRecord => {
	if (typeof input === 'string') {
		try {
			const parsed = JSON.parse(input) as unknown;
			if (!isRecord(parsed)) throw new Error('Journal export must contain a JSON object.');
			return parsed;
		} catch (error) {
			if (error instanceof Error && error.message !== 'Journal export must contain a JSON object.') throw new Error('This file is not valid JSON.');
			throw error;
		}
	}
	if (!isRecord(input)) throw new Error('Journal export must contain a JSON object.');
	return input;
};

const importPsychonautWiki = (raw: UnknownRecord, format: PsychonautWikiExportFormat, options: JournalImportOptions): JournalImportResult => {
	const nowValue = options.now ? options.now() : Date.now();
	const context: ImportContext = {
		idFactory: options.idFactory || defaultIdFactory,
		now: Number.isFinite(nowValue) ? nowValue : Date.now(),
	};
	const substanceIndex = buildSubstanceIndex(options.substanceIndex);
	const warnings: string[] = [];
	const unmatched: string[] = [];
	const unknownRoutes: string[] = [];
	const matchedKeys = new Set<string>();
	const experiences = (Array.isArray(raw.experiences) ? raw.experiences : []).filter(isRecord).map((experience, index) => {
		const result = sourceExperience(experience, index, context, substanceIndex, format, warnings);
		for (const entry of result.entries || []) {
			const sourceKey = slugify(entry.sourceSubstanceName || entry.substance);
			if (substanceIndex.has(sourceKey)) matchedKeys.add(sourceKey);
			else if (sourceKey) unmatched.push(asString(entry.sourceSubstanceName || entry.substance));
			const route = asString(entry.sourceAdministrationRoute);
			if (route && !normalizeRoute(route).recognized) unknownRoutes.push(route);
		}
		return result;
	});

	const data: JournalDataLike = {
		experiences,
		substanceCompanions: cloneJson(Array.isArray(raw.substanceCompanions) ? raw.substanceCompanions : []),
		customUnits: cloneJson(Array.isArray(raw.customUnits) ? raw.customUnits : []),
	};
	if (Array.isArray(raw.customSubstances)) data.customSubstances = cloneJson(raw.customSubstances);
	const rootExtras = copyExtras(raw, IMPORT_ROOT_KEYS);
	if (rootExtras) data.sourceExtras = rootExtras;
	data.importMeta = {
		app: 'psychonautwiki-journal-android',
		format,
		exportSource: asString(raw.exportSource) || null,
		importedAt: new Date(context.now).toISOString(),
	};
	const summary = summarize(data, matchedKeys.size, unmatched, unknownRoutes);
	if (summary.unmatchedSubstances.length) {
		warnings.unshift(summary.unmatchedSubstances.length + ' substance' + (summary.unmatchedSubstances.length === 1 ? '' : 's') + ' could not be matched to a bundled page; their names were kept.');
	}
	if (summary.unknownRoutes.length) {
		warnings.push(summary.unknownRoutes.length + ' route' + (summary.unknownRoutes.length === 1 ? '' : 's') + ' were kept as custom routes.');
	}
	return {
		format: format === 'modern' ? 'psychonautwiki-modern' : 'psychonautwiki-legacy',
		label: format === 'modern' ? 'PsychonautWiki Journal Android (new)' : 'PsychonautWiki Journal Android (legacy)',
		data,
		substanceColors: buildCompanionColors(data.substanceCompanions, substanceIndex),
		summary,
		warnings: [...new Set(warnings)],
	};
};

const importFractonBackup = (raw: UnknownRecord): JournalImportResult => {
	if (raw.format === FRACTON_BACKUP_FORMAT && !isRecord(raw.journal)) {
		throw new Error('This Fracton backup does not contain journal data.');
	}
	const backupJournal = raw.format === FRACTON_BACKUP_FORMAT ? raw.journal : raw;
	const rawExperiences = isRecord(backupJournal) && Array.isArray(backupJournal.experiences) ? backupJournal.experiences : [];
	const data = nativeJournal(backupJournal);
	if (rawExperiences.length && !data.experiences.length) {
		throw new Error('This Fracton backup contains no readable journal experiences.');
	}
	const entries = data.experiences.flatMap((experience) => Array.isArray(experience.entries) ? experience.entries : []);
	const matched = new Set(entries.map((entry) => slugify(entry.substanceSlug || entry.substance)).filter(Boolean)).size;
	const colors: Record<string, string> = isRecord(raw.substanceColors)
		? Object.fromEntries(Object.entries(raw.substanceColors).filter(([key, color]) => Boolean(key) && typeof color === 'string' && color.trim())) as Record<string, string>
		: {};
	return {
		format: 'fracton-backup',
		label: 'Fracton full backup',
		data,
		substanceColors: colors,
		...(isRecord(raw.appPreferences) ? { appPreferences: cloneJson(raw.appPreferences) } : {}),
		summary: summarize(data, matched),
		warnings: data.experiences.length ? [] : ['This backup contains no journal experiences.'],
	};
};

export const inspectJournalImport = (input: unknown, options: JournalImportOptions = {}): JournalImportResult => {
	const raw = parseInput(input);
	if (raw.format === FRACTON_BACKUP_FORMAT) return importFractonBackup(raw);
	const psychonautFormat = detectPsychonautWikiFormat(raw);
	if (psychonautFormat) return importPsychonautWiki(raw, psychonautFormat, options);
	if (Array.isArray(raw.experiences)) return importFractonBackup(raw);
	throw new Error('Unsupported journal file. Choose an Android PsychonautWiki Journal export or a Fracton backup.');
};

const entrySignature = (entry: UnknownRecord): string => [
	slugify(entry.substanceSlug || entry.pwSlug || entry.substance),
	timestampMilliseconds(entry.time) ?? '',
	slugify(entry.roa),
	finiteNumber(entry.dose) ?? asString(entry.dose),
	asString(entry.unit),
].join('|');

const mergeArrayField = (current: unknown, incoming: unknown): unknown[] => {
	const output = Array.isArray(current) ? cloneJson(current) : [];
	const seen = new Set(output.map((item) => JSON.stringify(item)));
	if (Array.isArray(incoming)) {
		for (const item of incoming) {
			const key = JSON.stringify(item);
			if (seen.has(key)) continue;
			seen.add(key);
			output.push(cloneJson(item));
		}
	}
	return output;
};

const cloneExperienceWithUniqueIds = (
	experience: JournalExperienceLike,
	usedExperienceIds: Set<string>,
	usedEntryIds: Set<string>,
	usedCheckInIds: Set<string>,
	idFactory: () => string,
): JournalExperienceLike => {
	const cloned = cloneJson(experience);
	if (!cloned.id || usedExperienceIds.has(cloned.id)) cloned.id = idFactory();
	usedExperienceIds.add(cloned.id);
	if (Array.isArray(cloned.entries)) {
		cloned.entries = cloned.entries.map((entry) => {
			const next = cloneJson(entry);
			if (!next.id || usedEntryIds.has(next.id)) next.id = idFactory();
			usedEntryIds.add(next.id);
			return next;
		});
	}
	if (Array.isArray(cloned.checkIns)) {
		cloned.checkIns = cloned.checkIns.map((checkIn) => {
			const next = cloneJson(checkIn);
			if (!next.id || usedCheckInIds.has(next.id)) next.id = idFactory();
			usedCheckInIds.add(next.id);
			return next;
		});
	}
	return cloned;
};

export const mergeJournalData = (
	existingValue: unknown,
	incomingValue: unknown,
	options: { idFactory?: () => string } = {},
): JournalMergeResult => {
	const idFactory = options.idFactory || defaultIdFactory;
	const data = cloneJson(nativeJournal(existingValue));
	const incoming = nativeJournal(incomingValue);
	const usedExperienceIds = new Set(data.experiences.map((experience) => experience.id));
	const usedEntryIds = new Set(data.experiences.flatMap((experience) => Array.isArray(experience.entries) ? experience.entries : []).map((entry) => entry.id));
	const usedCheckInIds = new Set(data.experiences.flatMap((experience) => Array.isArray(experience.checkIns) ? experience.checkIns : []).map((checkIn) => checkIn.id));
	let addedExperiences = 0;
	let addedEntries = 0;
	let skippedEntries = 0;
	let duplicateExperiences = 0;

	for (const incomingExperience of incoming.experiences) {
		const incomingEntries = Array.isArray(incomingExperience.entries) ? incomingExperience.entries : [];
		const incomingSignatures = new Set(incomingEntries.map(entrySignature));
		const incomingName = incomingExperience.name.trim().toLowerCase();
		const match = data.experiences.find((candidate) => {
			if (candidate.id === incomingExperience.id) return true;
			if (candidate.name.trim().toLowerCase() !== incomingName) return false;
			const candidateEntries = Array.isArray(candidate.entries) ? candidate.entries : [];
			if (!incomingEntries.length || !candidateEntries.length) return true;
			const candidateSignatures = new Set(candidateEntries.map(entrySignature));
			return [...incomingSignatures].some((signature) => candidateSignatures.has(signature));
		});
		if (!match) {
			data.experiences.push(cloneExperienceWithUniqueIds(incomingExperience, usedExperienceIds, usedEntryIds, usedCheckInIds, idFactory));
			addedExperiences += 1;
			addedEntries += incomingEntries.length;
			continue;
		}

		duplicateExperiences += 1;
		match.entries = Array.isArray(match.entries) ? match.entries : [];
		const existingSignatures = new Set(match.entries.map(entrySignature));
		for (const incomingEntry of incomingEntries) {
			const signature = entrySignature(incomingEntry);
			if (existingSignatures.has(signature)) {
				skippedEntries += 1;
				continue;
			}
			const nextEntry = cloneJson(incomingEntry);
			if (!nextEntry.id || usedEntryIds.has(nextEntry.id)) nextEntry.id = idFactory();
			usedEntryIds.add(nextEntry.id);
			match.entries.push(nextEntry);
			existingSignatures.add(signature);
			addedEntries += 1;
		}
		match.checkIns = Array.isArray(match.checkIns) ? match.checkIns : [];
		const existingCheckInIds = new Set(match.checkIns.map((checkIn) => checkIn.id));
		for (const incomingCheckIn of Array.isArray(incomingExperience.checkIns) ? incomingExperience.checkIns : []) {
			if (!incomingCheckIn.id || existingCheckInIds.has(incomingCheckIn.id)) continue;
			const nextCheckIn = cloneJson(incomingCheckIn);
			if (usedCheckInIds.has(nextCheckIn.id)) nextCheckIn.id = idFactory();
			usedCheckInIds.add(nextCheckIn.id);
			existingCheckInIds.add(nextCheckIn.id);
			match.checkIns.push(nextCheckIn);
		}
		if (!match.notesMarkdown && incomingExperience.notesMarkdown) match.notesMarkdown = incomingExperience.notesMarkdown;
		if (!match.isFavorite && incomingExperience.isFavorite) match.isFavorite = true;
	}

	for (const key of ['substanceCompanions', 'customSubstances', 'customUnits']) {
		data[key] = mergeArrayField(data[key], incoming[key]);
	}
	if (isRecord(incoming.importMeta)) data.importMeta = cloneJson(incoming.importMeta);
	if (isRecord(incoming.sourceExtras)) {
		data.sourceExtras = { ...(isRecord(data.sourceExtras) ? data.sourceExtras : {}), ...cloneJson(incoming.sourceExtras) };
	}
	return { data, addedExperiences, addedEntries, skippedEntries, duplicateExperiences };
};

const exportEntry = (entry: JournalEntryLike, now: number, format: PsychonautWikiExportFormat): UnknownRecord => {
	const sourceExtras = isRecord(entry.sourceExtras) ? cloneJson(entry.sourceExtras) : {};
	const time = timestampMilliseconds(entry.time) ?? now;
	const output: UnknownRecord = {
		...sourceExtras,
		substanceName: asString(entry.sourceSubstanceName) || asString(entry.substance) || 'Unknown substance',
		time,
		endTime: entry.endTime == null ? null : timestampMilliseconds(entry.endTime),
		creationDate: timestampMilliseconds(entry.creationDate) ?? time,
		administrationRoute: exportRoute(entry),
		dose: finiteNumber(entry.dose) ?? null,
		isDoseAnEstimate: Boolean(entry.isDoseAnEstimate),
		estimatedDoseStandardDeviation: finiteNumber(entry.estimatedDoseStandardDeviation),
		units: asString(entry.unit),
		notes: asString(entry.notes),
		stomachFullness: cloneJson(entry.stomachFullness ?? null),
		consumerName: entry.consumerName == null ? null : asString(entry.consumerName),
		customUnitId: cloneJson(entry.customUnitId ?? null),
	};
	if (format === 'modern') output.isHiddenInTimeline = Boolean(entry.isHiddenInTimeline);
	return output;
};

const exportExperience = (experience: JournalExperienceLike, now: number, format: PsychonautWikiExportFormat): UnknownRecord => {
	const sourceExtras = isRecord(experience.sourceExtras) ? cloneJson(experience.sourceExtras) : {};
	const entries = Array.isArray(experience.entries) ? experience.entries : [];
	let firstEntryTime: number | null = null;
	let earliestEntryTime: number | null = null;
	for (const entry of entries) {
		const time = timestampMilliseconds(entry.time);
		if (time === null) continue;
		if (firstEntryTime === null) firstEntryTime = time;
		if (earliestEntryTime == null || time < earliestEntryTime) earliestEntryTime = time;
	}
	const creation = timestampMilliseconds(experience.creationDate) ?? firstEntryTime ?? now;
	const sort = timestampMilliseconds(experience.sortDate) ?? (earliestEntryTime ?? creation);
	return {
		...sourceExtras,
		title: asString(experience.name) || 'Untitled experience',
		text: asString(experience.notesMarkdown),
		creationDate: creation,
		sortDate: sort,
		isFavorite: Boolean(experience.isFavorite),
		ingestions: entries.map((entry) => exportEntry(entry, now, format)),
		location: cloneJson(experience.location ?? null),
		ratings: exportMetadataArray(experience.ratings),
		timedNotes: exportMetadataArray(experience.timedNotes),
	};
};

export const exportPsychonautWiki = (
	value: unknown,
	format: PsychonautWikiExportFormat = 'modern',
	options: { now?: () => number } = {},
): UnknownRecord => {
	const data = nativeJournal(value);
	const nowValue = options.now ? options.now() : Date.now();
	const now = Number.isFinite(nowValue) ? nowValue : Date.now();
	const rootExtras = isRecord(data.sourceExtras) ? cloneJson(data.sourceExtras) : {};
	const output: UnknownRecord = {
		...rootExtras,
		...(format === 'modern' ? { exportSource: MODERN_ANDROID_EXPORT_SOURCE } : {}),
		experiences: data.experiences.map((experience) => exportExperience(experience, now, format)),
		substanceCompanions: cloneJson(Array.isArray(data.substanceCompanions) ? data.substanceCompanions : []),
	};
	if (format === 'legacy' || (Array.isArray(data.customSubstances) && data.customSubstances.length)) {
		output.customSubstances = cloneJson(Array.isArray(data.customSubstances) ? data.customSubstances : []);
	}
	output.customUnits = cloneJson(Array.isArray(data.customUnits) ? data.customUnits : []);
	return output;
};

export const exportFractonBackup = (value: unknown, options: FractonBackupOptions = {}): UnknownRecord => {
	const data = nativeJournal(value);
	const nowValue = options.now ? options.now() : Date.now();
	const now = Number.isFinite(nowValue) ? nowValue : Date.now();
	return {
		format: FRACTON_BACKUP_FORMAT,
		version: 1,
		exportedAt: options.exportedAt || new Date(now).toISOString(),
		journal: cloneJson(data),
		substanceColors: cloneJson(options.substanceColors || {}),
		...(options.appPreferences ? { appPreferences: cloneJson(options.appPreferences) } : {}),
	};
};

export const journalImportExport = {
	detectPsychonautWikiFormat,
	inspect: inspectJournalImport,
	merge: mergeJournalData,
	exportPsychonautWiki,
	exportFractonBackup,
};
