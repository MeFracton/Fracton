import { canonicalSampleSubstanceLabel, containsTarget, filterLiveRecords, isSampleShareCode, normalizeLiveRecord, normalizeText, sampleShareCode, searchTextMatches, sortLiveRecords, splitSubstanceText, targetAliases } from '../lib/live-sample-utils.mjs';
import { convertDoseAmount } from '../lib/dose-units.mjs';
import { aboveLastTier } from '../lib/dose-scale.mjs';
import { sampleFormLabel, startsInsufflated } from '../lib/sample-form.mjs';
import { amountOf, foundSubstances, matchingSampleTags, sameFoundSubstance, SAMPLE_TAG_OPTIONS, sampleTags } from '../lib/sample-tags.mjs';
import { pillPhotoFiles } from '../lib/pill-reference.mjs';
import { publicSiteUrl, shareLink } from '../lib/client/share-link.ts';
import { sampleStatisticsSubstanceKey } from '../lib/sample-statistics.mjs';
import { sampleCountry, sampleLocationKey } from '../lib/sample-country.mjs';
import { bindSampleAlerts } from './sample-alerts.js';
import { sampleDanger } from '../lib/sample-alerts.mjs';
import { warningCardHtml } from '../lib/warning-card.mjs';
import { renderDoseRangeChart } from '../lib/client/dose-range-chart.ts';
import { findSubstanceWikiEntry, formatSubstanceWikiDoseRange, loadSubstanceWikiIndex } from '../lib/substancewiki-client.mjs';
import { activeFilterSummary, describeRange, loadDefaultFilters, openSamplesFilters, resolveRange, saveDefaultFilters } from '../lib/client/samples-filters.ts';

export const mergeLiveSourceOptions = (definitions = [], payloadSources = []) => {
	const configured = Array.isArray(definitions) ? definitions : [];
	const payload = Array.isArray(payloadSources) ? payloadSources : [];
	const byId = new Map(payload
		.filter((source) => source && String(source.id || '').trim())
		.map((source) => [String(source.id).trim(), source]));
	const options = configured.map((source) => ({
		...source,
		...(byId.get(String(source.id || '').trim()) || {}),
	}));
	const configuredIds = new Set(options.map((source) => String(source.id || '').trim()));
	payload.forEach((source) => {
		const id = String(source?.id || '').trim();
		if (id && !configuredIds.has(id)) options.push(source);
	});
	return options;
};

const safeExternalUrl = (value) => {
	// An empty value would resolve to this page's own address.
	if (!String(value || '').trim()) return '';
	try {
		const url = new URL(String(value || ''), window.location.href);
		if (url.origin === window.location.origin && (url.protocol === 'http:' || url.protocol === 'https:')) return url.href;
		return url.protocol === 'https:' ? url.href : '';
	} catch {
		return '';
	}
};

const serverAssetUrl = (value, apiBase) => {
	try {
		const source = new URL(String(value || ''), window.location.href);
		if (!apiBase || source.origin !== window.location.origin || !source.pathname.startsWith('/live-samples/')) return source.href;
		const server = new URL(apiBase, window.location.href);
		return new URL(`${source.pathname}${source.search}`, server).href;
	} catch {
		return String(value || '');
	}
};

const createElement = (tag, className, textValue) => {
	const element = document.createElement(tag);
	if (className) element.className = className;
	if (textValue !== undefined) element.textContent = String(textValue);
	return element;
};

const supportsSampleHoverPreview = () => typeof window.matchMedia === 'function'
	&& window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// Preload the second photo for cards near the viewport.
const sourceImagePreloadTargets = new WeakMap();
let sourceImagePreloadObserver = null;

// Fallback for webviews without native lazy loading.
const primaryImageLoadTargets = new WeakMap();
let primaryImageLoadObserver = null;

const pendingShimmerTargets = new WeakMap();
let pendingShimmerObserver = null;

const schedulePrimaryImageLoad = (element, load) => {
	if (!(element instanceof HTMLElement) || typeof load !== 'function') return;
	if (typeof window === 'undefined') return;
	if (typeof window.IntersectionObserver !== 'function') {
		window.setTimeout(load, 0);
		return;
	}
	if (!primaryImageLoadObserver) {
		primaryImageLoadObserver = new window.IntersectionObserver((entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting) return;
				const callback = primaryImageLoadTargets.get(entry.target);
				if (callback) callback();
				primaryImageLoadObserver?.unobserve(entry.target);
			});
		}, { rootMargin: '600px 0px' });
	}
	primaryImageLoadTargets.set(element, load);
	primaryImageLoadObserver.observe(element);
};

const scheduleSourceImagePreload = (element, preload) => {
	if (!(element instanceof HTMLElement) || typeof preload !== 'function') return;
	if (typeof window === 'undefined') return;
	if (typeof window.IntersectionObserver !== 'function') {
		window.setTimeout(preload, 160);
		return;
	}
	if (!sourceImagePreloadObserver) {
		sourceImagePreloadObserver = new window.IntersectionObserver((entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting) return;
				const callback = sourceImagePreloadTargets.get(entry.target);
				if (callback) callback();
				sourceImagePreloadObserver?.unobserve(entry.target);
			});
		}, { rootMargin: '420px 0px' });
	}
	sourceImagePreloadTargets.set(element, preload);
	sourceImagePreloadObserver.observe(element);
};

const schedulePendingShimmer = (element) => {
	if (!(element instanceof HTMLElement) || typeof window === 'undefined') return;
	if (typeof window.IntersectionObserver !== 'function') {
		element.classList.add('live-sample-card__image-frame--shimmer');
		return;
	}
	if (!pendingShimmerObserver) {
		pendingShimmerObserver = new window.IntersectionObserver((entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting) return;
				const frame = entry.target;
				frame.classList.add('live-sample-card__image-frame--shimmer');
				pendingShimmerObserver?.unobserve(frame);
			});
		}, { rootMargin: '800px 0px' });
	}
	pendingShimmerTargets.set(element, true);
	pendingShimmerObserver.observe(element);
};

/* Observers keep watched elements alive, so disconnect them when leaving the page. */
const releaseSampleObservers = () => {
	primaryImageLoadObserver?.disconnect();
	sourceImagePreloadObserver?.disconnect();
	pendingShimmerObserver?.disconnect();
	primaryImageLoadObserver = null;
	sourceImagePreloadObserver = null;
	pendingShimmerObserver = null;
};

const appendLink = (parent, href, label, className = '') => {
	const safeHref = safeExternalUrl(href);
	if (!safeHref) {
		parent.append(createElement('span', className, label));
		return;
	}
	const link = createElement('a', className, label);
	link.href = safeHref;
	link.target = '_blank';
	link.rel = 'noopener noreferrer';
	parent.append(link);
};

const formatDate = (value) => {
	if (!value) return 'Date not supplied';
	const parsed = new Date(value);
	if (Number.isNaN(parsed.getTime())) return value;
	return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsed);
};

export const groupRecordsByMonth = (records) => {
	const groups = new Map();
	for (const record of records || []) {
		const match = String(record?.date || '').match(/^(\d{4})-(\d{2})/);
		const key = match ? `${match[1]}-${match[2]}` : 'date-unavailable';
		if (!groups.has(key)) {
			const label = match
				? new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
					.format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)))
				: 'Date unavailable';
			groups.set(key, { key, label, records: [] });
		}
		groups.get(key).records.push(record);
	}
	return Array.from(groups.values());
};

/* Substance A–Z groups by first letter instead of month. */
// The name the card shows (cardSubstanceLabel), cached per record.
const sortLabelCache = new WeakMap();
const sortLabelFor = (record, target = '') => {
	let label = sortLabelCache.get(record);
	if (label === undefined) {
		label = cardSubstanceLabel(record, target);
		sortLabelCache.set(record, label);
	}
	return label;
};
const isMixedLabel = (label) => label === 'Multiple substances';
export const compareBySubstance = (left, right) => {
	const a = sortLabelFor(left);
	const b = sortLabelFor(right);
	if (isMixedLabel(a) !== isMixedLabel(b)) return isMixedLabel(a) ? 1 : -1;
	return titleCollator.compare(a, b);
};
const letterKeyForRecord = (record) => {
	const label = sortLabelFor(record);
	if (isMixedLabel(label)) return 'letter-mixed';
	const first = label.trim().charAt(0).toLocaleUpperCase('en');
	return /\p{L}/u.test(first) ? `letter-${first}` : 'letter-#';
};
const groupRecordsByLetter = (records) => {
	const groups = new Map();
	for (const record of records || []) {
		const key = letterKeyForRecord(record);
		if (!groups.has(key)) groups.set(key, { key, label: key === 'letter-mixed' ? 'Multiple substances' : key.slice(7), records: [] });
		groups.get(key).records.push(record);
	}
	return Array.from(groups.values());
};
const titleCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

const monthKeyForRecord = (record) => {
	const match = String(record?.date || '').match(/^(\d{4})-(\d{2})/);
	return match ? `${match[1]}-${match[2]}` : 'date-unavailable';
};

const recordDateInfo = (record) => {
	const match = String(record?.date || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const timestamp = Date.UTC(year, month - 1, day);
	const parsed = new Date(timestamp);
	if (!Number.isFinite(timestamp)
		|| parsed.getUTCFullYear() !== year
		|| parsed.getUTCMonth() !== month - 1
		|| parsed.getUTCDate() !== day) return null;
	return { key: `${match[1]}-${match[2]}`, timestamp };
};

const LIVE_RANGE_LABELS = {
	latest: 'Latest month',
	ytd: 'YTD',
	'6m': '6 months',
	'1y': '1 year',
	all: 'All time',
};

const LATEST_RANGE_DAYS = 30;

export const recordsForLiveRange = (records, range = 'latest', now = Date.now()) => {
	const safeNow = Number.isFinite(now) ? now : Date.now();
	const dated = (records || [])
		.map((record) => ({ record, info: recordDateInfo(record) }))
		.filter(({ info }) => info && info.timestamp <= safeNow)
		.sort((left, right) => right.info.timestamp - left.info.timestamp);
	const latest = dated[0]?.info || null;
	if (range === 'latest') {
		// The 30 days up to the newest sample, so a new month isn't nearly empty.
		const start = latest ? latest.timestamp - LATEST_RANGE_DAYS * 86_400_000 : 0;
		return (records || []).filter((record) => {
			const info = recordDateInfo(record);
			return latest ? Boolean(info) && info.timestamp > start && info.timestamp <= safeNow : !info;
		});
	}
	if (range === 'all') {
		return (records || []).filter((record) => {
			const info = recordDateInfo(record);
			return !info || info.timestamp <= safeNow;
		});
	}
	const anchor = new Date(latest?.timestamp ?? safeNow);
	let start = Date.UTC(anchor.getUTCFullYear(), 0, 1);
	if (range === '6m') start = Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - 5, 1);
	if (range === '1y') start = Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - 11, 1);
	return (records || []).filter((record) => {
		const info = recordDateInfo(record);
		return Boolean(info) && info.timestamp >= start && info.timestamp <= safeNow;
	});
};

export const sampleFormCategory = (value) => {
	const form = String(value || '').trim().toLowerCase();
	if (/\b(?:tablet|tablets|pill|pills|capsule|capsules|gelule)\b/u.test(form)) return 'tablet';
	if (/\b(?:powder|pulver|poudre)\b/u.test(form)) return 'powder';
	return 'other';
};

const EXACT_SAMPLE_AMOUNT_UNIT = /^(?:mg|ug|µg|μg|mcg|g|ng)(?:\s*\/\s*(?:tablet|tab|blotter|dose|unit))?$/iu;

export const hasExactSampleAmount = (record) => {
	const entries = [
		...(Array.isArray(record?.sampleDoses) ? record.sampleDoses : []),
		...(record?.sampleDose !== null && record?.sampleDose !== undefined && record?.sampleDose !== ''
			? [{ value: record.sampleDose, unit: record.sampleDoseUnit }]
			: []),
	];
	return entries.some((dose) => {
		const rawValue = dose?.value;
		const value = Number(rawValue);
		const unit = String(dose?.unit || '').trim();
		return rawValue !== null && rawValue !== undefined && String(rawValue).trim() !== ''
			&& unit && Number.isFinite(value) && EXACT_SAMPLE_AMOUNT_UNIT.test(unit);
	});
};

export const matchesLiveSampleForm = (record, filter = 'tablet') => {
	if (filter === 'all') return true;
	// Trimbos only publishes tablets but doesn't always label the form.
	const sourceId = String(record?.sourceId || '').trim().toLowerCase();
	if (filter === 'tablet' && sourceId === 'trimbos') return true;
	const category = sampleFormCategory(record?.form);
	if (category === filter) return true;
	// An exact amount without a form counts as a unit dose. Never overrides an explicit form.
	return filter === 'tablet'
		&& !String(record?.form || '').trim()
		&& hasExactSampleAmount(record);
};

export { sampleCountry, sampleLocationKey };
export const matchesLiveSampleCountry = (record, countries = []) => !countries.length
	|| countries.includes(sampleCountry(record).key);

export const matchesLiveSampleLocation = (record, location = '') => {
	const wanted = (Array.isArray(location) ? location : [location]).filter(Boolean);
	return !wanted.length || wanted.includes(sampleLocationKey(record?.location));
};

/** Record day as a UTC timestamp (0 when the record has no usable date). */
const recordDayTs = (record) => recordDateInfo(record)?.timestamp ?? 0;

/** Filter by the resolved range without re-sorting (records are already newest first). */
export const recordsInRange = (records, { from = null, to = null } = {}, now = Date.now()) => {
	const upper = to ?? now;
	if (from === null && to === null) {
		return (records || []).filter((record) => {
			const ts = recordDayTs(record);
			return !ts || ts <= upper;
		});
	}
	return (records || []).filter((record) => {
		const ts = recordDayTs(record);
		return ts > 0 && (from === null || ts >= from) && ts <= upper;
	});
};

/** Several forms at once; an empty list means every form. */
export const matchesLiveSampleForms = (record, forms = []) => !forms.length
	|| forms.length >= 3
	|| forms.some((form) => matchesLiveSampleForm(record, form));

const recordKindLabel = (record) => {
	if (record.aggregate || record.kind === 'market-summary') return 'Market summary';
	return record.kind === 'alert' ? 'Source alert' : 'Tested sample';
};

const recordText = (record) => [
	record.claimedText,
	...(record.claimedSubstances || []),
	record.detectedText,
	...(record.detectedSubstances || []),
].filter(Boolean).join(', ');

const parseChartPayload = (shell) => {
	const node = shell.querySelector('[data-dosing-chart-data]');
	if (!(node instanceof HTMLScriptElement)) return null;
	try {
		return JSON.parse(node.textContent || '{}');
	} catch {
		return null;
	}
};

const doseProfileForShell = (shell) => {
	const payload = parseChartPayload(shell);
	const psychonautWiki = payload?.doseSourceRoutes?.psychonautwiki;
	const tripSit = payload?.doseSourceRoutes?.tripsit;
	const substanceWiki = payload?.doseSourceRoutes?.substancewiki;
	const sourceKey = Array.isArray(psychonautWiki) && psychonautWiki.length ? 'psychonautwiki'
		: Array.isArray(tripSit) && tripSit.length ? 'tripsit' : 'substancewiki';
	const source = ({ psychonautwiki: psychonautWiki, tripsit: tripSit, substancewiki: substanceWiki })[sourceKey];
	if (!Array.isArray(source) || !source.length) return null;
	const route = Array.isArray(source) ? source.filter(Boolean)[defaultDoseRouteIndex(source.filter(Boolean))] || null : null;
	if (!Array.isArray(route?.rows) || !route.rows.length) return null;
	return {
		sourceLabel: sourceLabelForKey(sourceKey),
		route,
	};
};

const numericStarts = (value) => String(value || '')
	.replace(/(\d)[\u00a0\u202f ](?=\d{3}(?!\d))/g, '$1')
	.replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
	.match(/\d+(?:[.,]\d+)?/g)
	?.map((number) => Number(number.replace(',', '.')))
	.filter(Number.isFinite) || [];

const formatDoseNumber = (value) => Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));

const normalizeDoseUnit = (value) => String(value || '')
	.replace(/\u00c2?\u00b5/gu, 'u')
	.replace(/\u03bc/gu, 'u')
	.replace(/\u00c2/gu, '')
	.trim()
	.toLowerCase();

const isQuantifiedDoseUnit = (value) => /^(?:pg|ng|ug|mcg|mg|g|kg)$/i.test(normalizeDoseUnit(value));

const NON_MASS_UNIT_QUALIFIER = /(?:\/|\bper\s+|\u00b7\s*)(?:kg|kilogram|hr|hour|h\b|day|d\b|min|minute|ml|l\b|litre|liter|drop|tablet|capsule|puff|hit|spray|actuation|seed|unit|dose|patch)\b|\bor\s+(?:pg|ng|ug|mcg|mg|g|kg)\b|\bonce\s*a\s*day\b|mgonceaday|\bunstandardized\b/iu;

const extractProfileMassUnit = (value) => {
	const cleaned = normalizeDoseUnit(value);
	if (!cleaned || NON_MASS_UNIT_QUALIFIER.test(cleaned)) return null;
	const match = cleaned.match(/^(pg|ng|ug|mcg|mg|g|kg)(?=$|\s|\()/i);
	return match ? match[1].toLowerCase() : null;
};

const extractRowMassUnit = (rowValue, routeUnit) => {
	const cleanedRow = normalizeDoseUnit(rowValue);
	if (cleanedRow) {
		if (NON_MASS_UNIT_QUALIFIER.test(cleanedRow)) return null;
		const trailing = cleanedRow.match(/\d\s*\+?\s*(pg|ng|ug|mcg|mg|g|kg)(?=$|\s|\()/i);
		if (trailing) return trailing[1].toLowerCase();
		const otherUnit = cleanedRow.match(/\d\s*\+?\s*([a-z%]+)(?=$|\s|\()/i);
		if (otherUnit) return null;
	}
	return extractProfileMassUnit(routeUnit);
};

const stripLeadingDoseQualifier = (value) => String(value || '').replace(/^\s*(?:<=|>=|<|>|\u2264|\u2265|~|\u2248)\s*/u, '');

const isStrictGreaterDose = (value) => /^\s*>(?!=)/.test(String(value || ''));

const DOSE_TIER_LABELS = {
	'below-threshold': 'Below threshold',
	threshold: 'Threshold',
	light: 'Low',
	common: 'Common',
	strong: 'Strong',
	heavy: 'Heavy',
	dangerous: 'Dangerous',
};

const doseTierLabel = (tier) => DOSE_TIER_LABELS[tier] || tier;

export const dosePresentationForCandidates = (doseCandidates, profile) => {
	const comparableDoses = (doseCandidates || [])
		.map((dose) => ({
			...dose,
			unit: normalizeDoseUnit(dose?.unit),
			mg: convertDoseAmount(dose?.value, normalizeDoseUnit(dose?.unit), 'mg'),
		}))
		.filter((dose) => Number.isFinite(dose?.value) && isQuantifiedDoseUnit(dose?.unit) && dose.mg !== null);
	if (!comparableDoses.length) return null;
	const uniqueUnits = Array.from(new Set(comparableDoses.map((dose) => dose.unit)));
	const doseValues = Array.from(new Set(comparableDoses.map((dose) => dose.value))).sort((a, b) => a - b);
	const doseUnit = comparableDoses[0].unit.toLowerCase();
	const dose = uniqueUnits.length === 1 && doseValues.length > 2
		? `${formatDoseNumber(doseValues[0])}–${formatDoseNumber(doseValues.at(-1))} ${doseUnit}`
		: Array.from(new Set(comparableDoses.map((item) => `${formatDoseNumber(item.value)} ${item.unit.toLowerCase()}`))).join(' / ');
	if (!profile) {
		return { tier: 'unclassified', tierLabel: 'Reported dose', dose, range: '', source: '' };
	}
	const rows = profile.route.rows.filter((row) => row?.value && row?.tier);
	if (!rows.length) {
		return { tier: 'unclassified', tierLabel: 'Reported dose', dose, range: '', source: profile.sourceLabel || '' };
	}
	const startsMg = rows.map((row) => {
		const rowUnit = extractRowMassUnit(row.value, profile.route.unit);
		const start = numericStarts(row.value)[0];
		if (!rowUnit || !Number.isFinite(start)) return null;
		return convertDoseAmount(start, rowUnit, 'mg');
	});
	if (startsMg.some((value) => value === null)) {
		return { tier: 'unclassified', tierLabel: 'Reported dose', dose, range: '', source: profile.sourceLabel || '' };
	}
	const highestDoseMg = Math.max(...comparableDoses.map((item) => item.mg));
	let row = rows.at(-1);
	let tier = String(row.tier).toLowerCase();
	let tierLabel = doseTierLabel(tier);
	let range = row.value;
	if (highestDoseMg < startsMg[0]) {
		row = rows[0];
		tier = 'below-threshold';
		tierLabel = `Below ${doseTierLabel(String(row.tier).toLowerCase())}`;
		range = `Below ${stripLeadingDoseQualifier(row.value)}`;
	} else {
		for (let index = 0; index < rows.length - 1; index += 1) {
			const nextStart = startsMg[index + 1];
			const belowNext = isStrictGreaterDose(rows[index + 1].value)
				? highestDoseMg <= nextStart
				: highestDoseMg < nextStart;
			if (belowNext) {
				row = rows[index];
				tier = String(row.tier).toLowerCase();
				tierLabel = doseTierLabel(tier);
				range = row.value;
				break;
			}
		}
		const inRouteUnit = convertDoseAmount(highestDoseMg, 'mg', normalizeDoseUnit(profile.route.unit));
		tierLabel = aboveLastTier(rows.map((item) => ({ ...item, label: doseTierLabel(String(item.tier).toLowerCase()) })), profile.route.unit, inRouteUnit) || tierLabel;
	}
	return {
		tier,
		tierLabel,
		dose,
		range,
		source: profile.sourceLabel,
	};
};

const dosePresentation = (record, target, profile) => {
	if (record.aggregate) return null;
	const doses = Array.isArray(record.sampleDoses) && record.sampleDoses.length
		? record.sampleDoses
		: Number.isFinite(record.sampleDose) && isQuantifiedDoseUnit(record.sampleDoseUnit)
			? [{ value: record.sampleDose, unit: record.sampleDoseUnit, substance: record.doseSubstance }]
			: [];
	const doseCandidates = doses.map((dose) => ({ ...dose, unit: normalizeDoseUnit(dose?.unit) })).filter((dose) => {
		const doseSubstance = dose.substance || record.doseSubstance || record.detectedText || record.claimedText;
		return Number.isFinite(dose.value)
			&& isQuantifiedDoseUnit(dose.unit)
			&& (!target || containsTarget(doseSubstance, target));
	});
	return dosePresentationForCandidates(doseCandidates, profile);
};

const translateClientText = (value) => String(value || '')
	.replace(/\bAucune\s+substance\s+active\b/giu, 'No active substance')
	.replace(/\bNinguna\s+sustancia\s+activa\b/giu, 'No active substance')
	.replace(/\bGeen\s+actieve\s+stof\b/giu, 'No active substance')
	.replace(/\bKeine\s+akt(?:ive|iven)\s+Substanz(?:en)?\b/giu, 'No active substance')
	.replace(/\bAmph[eé]tamine\b/giu, 'Amphetamine')
	.replace(/\bAmfetamina\b/giu, 'Amphetamine')
	.replace(/\bAnfetamina(?:\s+Sulfato)?\b/giu, 'Amphetamine')
	.replace(/\bParac[eé]tamol\b/giu, 'Paracetamol')
	.replace(/\bCaf[eé]ine\b|\bCafe[ií]na\b|\bKoffein\b/giu, 'Caffeine')
	.replace(/\bCoc[aá]ine\b|\bCoca[ií]na\b|\bKokain\b/giu, 'Cocaine')
	.replace(/\bH[eé]ro[ií]ne\b|\bHero[ií]na\b/giu, 'Heroin')
	.replace(/\bK[eé]tamine\b|\bKetamina\b|\bKetamin\b/giu, 'Ketamine')
	.replace(/\bM[eé]thamph[eé]tamine\b|\bMetanfetamina\b|\bMethamphetamin\b/giu, 'Methamphetamine')
	.replace(/\bM[eé]ph[eé]drone\b|\bMefedrona\b|\bMephedron\b/giu, 'Mephedrone')
	.replace(/\bUnbekannte(?:r|s)?\s+Substanz(?:en)?\b/giu, 'Unknown substance')
	.replace(/\bH(?:e|\u00e9)ro(?:i|\u00ef)ne\b|\bHeroina\b/giu, 'Heroin')
	.replace(/\bCoc(?:a|\u00e1)(?:i|\u00ef)ne\b|\bCoca(?:i|\u00ed)na\b/giu, 'Cocaine')
	.replace(/\bProc(?:a|\u00e1)(?:i|\u00ef)ne\b/giu, 'Procaine')
	.replace(/\bunbekannt(?:e|en|er|es)?\s+Substanzen\b/giu, 'Unknown substances')
	.replace(/\bunbekannt(?:e|en|er|es)?\s+Substanz\b/giu, 'Unknown substance')
	.replace(/\bLSD[-\s](?:Derivat|Analogon)\b/giu, 'LSD analogue')
	.replace(/amphetamin\b/giu, 'amphetamine')
	.replace(/\bSustancia\s+desconocida\b/giu, 'Unknown substance')
	.replace(/\bProduit\s+inconnu\b|\bSubstance\s+inconnue\b/giu, 'Unknown substance')
	.replace(/\bverunreinigt\s+mit\b/giu, 'contaminated with')
	.replace(/\bin\s+plaats\s+van\b/giu, 'instead of')
	.replace(/\bohne\s+Mengenbestimmung\b/giu, 'amount not determined')
	.replace(/\bAucun\b/giu, 'None');

const isPlaceholderSubstance = (value) => /^(?:warning|none|no active substances?|unknown|unknown substance|multiple substances|no psychoactive substances?|inert|inactive|(?:and\s+)?others?|synthese(?:nebenprodukte|verunreinigungen))$/i.test(String(value || '').trim());

const cleanSubstanceLabel = (value) => canonicalSampleSubstanceLabel(translateClientText(value)
	.replace(/\b(?:hydrochloride|hydrochlorid)\b/gi, '')
	.replace(/\s*[:(].*$/s, '')
	.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|ug|\u00b5g|\u00c2\u00b5g)\b.*$/iu, '')
	.replace(/^[()[\]{}]+|[()[\]{}]+$/g, '')
	.replace(/[\s-]+$/, '')
	.replace(/\s+/g, ' ')
	.trim());

const splitReportedSubstances = (value) => splitSubstanceText(value);

const substanceKey = (value) => cleanSubstanceLabel(value)
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/[^a-z0-9]+/g, '');

const substanceSlug = (value) => cleanSubstanceLabel(value)
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/[^a-z0-9]+/g, '-')
	.replace(/^-+|-+$/g, '');

const sourceKeyForLabel = (value) => /substance\s*wiki/i.test(String(value || '')) ? 'substancewiki'
	: /trip\s*sit/i.test(String(value || '')) ? 'tripsit' : 'psychonautwiki';

const sourceLabelForKey = (value) => ({ tripsit: 'TripSit', substancewiki: 'SubstanceWiki', psychonautwiki: 'PsychonautWiki' })[value] || 'PsychonautWiki';

const routeLabelForSample = (value) => {
	const raw = String(value || '').trim();
	return raw ? raw.replace(/\b\w/g, (character) => character.toUpperCase()) : 'Unknown route';
};

const substanceHrefForEntry = (entry, label) => {
	if (!entry && isPlaceholderSubstance(label)) return '';
	const slug = String(entry?.siteSlug || entry?.pwSlug || entry?.slug || substanceSlug(label) || '').trim();
	return slug ? `/substances/${encodeURIComponent(slug)}/` : '';
};

const sameSubstance = (left, right) => {
	const leftKey = substanceKey(left);
	const rightKey = substanceKey(right);
	if (!leftKey || !rightKey) return false;
	if (leftKey === rightKey) return true;
	const leftAliases = targetAliases(left).map(substanceKey);
	const rightAliases = targetAliases(right).map(substanceKey);
	if (leftAliases.includes(rightKey) || rightAliases.includes(leftKey)) return true;
	const stripSalt = (key) => key.replace(/(?:hydrochloride|hydrochlorid|tartrate|sulfate|sulphate|citrate|acetate|succinate|fumarate|mesylate)$/i, '');
	return stripSalt(leftKey) === stripSalt(rightKey)
		&& (stripSalt(leftKey) !== leftKey || stripSalt(rightKey) !== rightKey);
};

const doseEntriesForRecord = (record) => {
	if (Array.isArray(record.sampleDoses) && record.sampleDoses.length) {
		return record.sampleDoses.map((dose) => ({ ...dose, unit: normalizeDoseUnit(dose?.unit) }));
	}
	if (Number.isFinite(record.sampleDose) && isQuantifiedDoseUnit(record.sampleDoseUnit)) {
		return [{ value: record.sampleDose, unit: normalizeDoseUnit(record.sampleDoseUnit), substance: record.doseSubstance }];
	}
	return [];
};

const isNoActiveSubstanceRecord = (record) => {
	const hasDetectedSubstance = (Array.isArray(record?.detectedSubstances) ? record.detectedSubstances : [])
		.some((value) => {
			const label = cleanSubstanceLabel(value);
			return label && !isPlaceholderSubstance(label);
		});
	const hasQuantifiedDose = doseEntriesForRecord(record)
		.some((dose) => Number.isFinite(dose?.value) && isQuantifiedDoseUnit(dose?.unit));
	if (hasDetectedSubstance || hasQuantifiedDose) return false;

	const marker = translateClientText([
		record?.title,
		record?.detectedText,
		record?.summary,
		record?.description,
	].filter(Boolean).join(' '));
	return /\b(?:no\s+active\s+substances?|no\s+psychoactive\s+substances?|none\s+detected|not\s+detected)\b/i.test(marker);
};

const doseEntriesForGroup = (record, label, groupCount) => doseEntriesForRecord(record)
	.filter((dose) => {
		if (!Number.isFinite(dose?.value) || !/^(?:mg|ug|mg\/g|%)$/i.test(normalizeDoseUnit(dose?.unit))) return false;
		const doseSubstance = String(dose.substance || record.doseSubstance || '').trim();
		if (!doseSubstance) return groupCount === 1;
		return label === 'Multiple substances' || sameSubstance(doseSubstance, label);
	});

const substanceLabelsForRecord = (record, target) => {
	const values = [];
	const add = (value) => {
		const label = cleanSubstanceLabel(value);
		if (!label || isPlaceholderSubstance(label)) return;
		if (/^\d+(?:[.,]\d+)?\s*(?:mg|ug|\u00b5g|\u00c2\u00b5g)$/iu.test(label)) return;
		if (!values.some((existing) => sameSubstance(existing, label))) values.push(label);
	};
	(record.detectedSubstances || []).forEach(add);
	if (!values.length && record.detectedText) splitReportedSubstances(record.detectedText).forEach(add);
	doseEntriesForRecord(record).forEach((dose) => add(dose.substance));
	if (!values.length && record.doseSubstance) add(record.doseSubstance);
	// What it was sold as is not what was found.
	if (!values.length && isNoActiveSubstanceRecord(record)) return ['No active substance'];
	if (!values.length && record.claimedSubstances?.length) record.claimedSubstances.forEach(add);
	if (!values.length && record.claimedText) splitReportedSubstances(record.claimedText).forEach(add);
	if (!values.length && record.aggregate) add('Multiple substances');
	if (!values.length) add(target);
	return values.length ? values : ['Multiple substances'];
};

const sampleLabelFor = (record, target) => {
	const raw = String(record.title || '')
		.trim()
		.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|ug|\u00b5g|\u00c2\u00b5g)\b[\s\S]*$/iu, '')
		.trim();
	if (!raw || /^(?:untitled result|unknown result)$/i.test(raw)) return cardSubstanceLabel(record, target);
	const slashParts = raw.split(/\s*\/\s*/);
	if (slashParts.length > 1 && /^[A-Za-z]{2,3}$/.test(slashParts.at(-1))) return slashParts[0].trim();
	const dashParts = raw.split(/\s+[—–-]\s+/);
	if (dashParts.length > 1 && dashParts[0].trim()) return dashParts[0].trim();
	return canonicalSampleSubstanceLabel(raw);
};

const localDoseValue = (dose, tier) => {
	if (!dose) return '';
	const raw = dose[tier];
	const unit = String(dose.units || '').trim();
	if (typeof raw === 'number' && Number.isFinite(raw)) return `${formatDoseNumber(raw)}${tier === 'heavy' ? '+' : ''}${unit ? ` ${unit}` : ''}`;
	if (!raw || typeof raw !== 'object') return '';
	const min = Number.isFinite(raw.min) ? formatDoseNumber(raw.min) : '';
	const max = Number.isFinite(raw.max) ? formatDoseNumber(raw.max) : '';
	const plus = raw.plus ? '+' : '';
	if (min && max && min !== max) return `${min}-${max}${plus}${unit ? ` ${unit}` : ''}`;
	const value = min || max;
	return value ? `${value}${plus}${unit ? ` ${unit}` : ''}` : '';
};

const localDoseRange = (dose, tier) => {
	if (!dose) return null;
	const raw = dose[tier];
	if (typeof raw === 'number' && Number.isFinite(raw)) {
		return { min: raw, max: raw, plus: tier === 'heavy' };
	}
	if (!raw || typeof raw !== 'object') return null;
	const min = Number.isFinite(raw.min) ? raw.min : null;
	const max = Number.isFinite(raw.max) ? raw.max : null;
	if (min === null && max === null) return null;
	return { min: min ?? max, max: max ?? min, plus: Boolean(raw.plus) };
};

const localDoseMidpoint = (dose, tier) => {
	const raw = dose?.[tier];
	if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
	if (!raw || typeof raw !== 'object') return null;
	const min = Number.isFinite(raw.min) ? raw.min : null;
	const max = Number.isFinite(raw.max) ? raw.max : null;
	return min !== null && max !== null ? (min + max) / 2 : min ?? max;
};

const localDoseProfilesFor = (entry, sourceLabel) => {
	const routes = Array.isArray(entry?.roas) ? entry.roas : [];
	return routes.map((route) => {
		if (!route?.dose) return null;
		const rows = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous']
			.map((tier) => {
				const range = localDoseRange(route.dose, tier);
				const substanceWikiValue = sourceLabel === 'SubstanceWiki' ? formatSubstanceWikiDoseRange(route.dose[tier]) : '';
				const unit = String(route.dose.units || '').trim();
				return {
					tier,
					value: sourceLabel === 'SubstanceWiki'
						? substanceWikiValue ? `${substanceWikiValue}${unit ? ` ${unit}` : ''}` : ''
						: localDoseValue(route.dose, tier),
					number: localDoseMidpoint(route.dose, tier),
					min: range?.min ?? null,
					max: range?.max ?? null,
					plus: Boolean(range?.plus),
				};
			})
			.filter((row) => row.value);
		if (!rows.length) return null;
		return {
			sourceLabel,
			sourceKey: sourceKeyForLabel(sourceLabel),
			route: {
				route: routeLabelForSample(route.name),
				routeId: String(route.name || '').trim(),
				unit: String(route.dose?.units || '').trim(),
				rows,
			},
		};
	}).filter(Boolean);
};

const localEntryFields = (entry) => [
	entry?.title,
	entry?.name,
	entry?.slug,
	entry?.pwSlug,
	entry?.siteSlug,
	entry?.tripSitName,
	...(Array.isArray(entry?.commonNames) ? entry.commonNames : []),
].filter(Boolean);

const findLocalEntry = (index, label) => {
	const entries = Array.isArray(index?.__entries) ? index.__entries : Object.values(index?.entries || {});
	const exactKey = substanceKey(label);
	const indexed = index?.__entryLookup?.get(exactKey);
	if (indexed) return indexed;
	return entries.find((entry) => localEntryFields(entry).some((candidate) => substanceKey(candidate) === exactKey))
		|| entries.find((entry) => localEntryFields(entry).some((candidate) => sameSubstance(candidate, label)))
		|| null;
};

export const bestLocalSummary = (psychonautWikiEntry, tripSitEntry) => {
	const tripSitSummary = String(tripSitEntry?.summary || '').trim();
	if (tripSitSummary) return tripSitSummary;
	const psychonautWikiSummary = String(psychonautWikiEntry?.summary || '').trim();
	return /^Summary sheet:/i.test(psychonautWikiSummary) ? '' : psychonautWikiSummary;
};

let localSubstanceIndexesPromise = null;
const loadLocalSubstanceIndexes = () => {
	if (localSubstanceIndexesPromise) return localSubstanceIndexesPromise;
	const runtime = window;
	const decorateIndexes = (indexes) => indexes.map((index) => {
		const entries = Object.values(index?.entries || {});
		const lookup = new Map();
		entries.forEach((entry) => localEntryFields(entry).forEach((candidate) => {
			const key = substanceKey(candidate);
			if (key && !lookup.has(key)) lookup.set(key, entry);
		}));
		return { ...index, __entries: entries, __entryLookup: lookup };
	});
	const compact = fetch('/live-sample-dose-profiles.json', { headers: { Accept: 'application/json' } })
		.then((response) => response.ok ? response.json() : Promise.reject(new Error('Compact dose profile index unavailable.')))
		.then(async (payload) => decorateIndexes([
			payload?.psychonautwiki, payload?.tripsit,
			payload?.substancewiki || await loadSubstanceWikiIndex().catch(() => ({ entries: {} })),
		]));
	const loadFull = () => Promise.all([
		runtime.dosingPwData?.loadIndex
			? runtime.dosingPwData.loadIndex('/psychonautwiki-profiles.json').catch(() => ({ entries: {} }))
			: Promise.resolve({ entries: {} }),
		runtime.dosingTripSitData?.loadIndex
			? runtime.dosingTripSitData.loadIndex('/tripsit-profiles.json').catch(() => ({ entries: {} }))
			: Promise.resolve({ entries: {} }),
		loadSubstanceWikiIndex().catch(() => ({ entries: {} })),
	]);
	localSubstanceIndexesPromise = compact.catch(() => loadFull().then(decorateIndexes));
	return localSubstanceIndexesPromise;
};

const localInfoForGroup = async (group, target, profile, context) => {
	const isTarget = sameSubstance(group.label, target);
	const initial = {
		summary: isTarget ? String(context?.summary || '') : '',
		profile: isTarget ? profile : null,
		sourceLabel: isTarget ? profile?.sourceLabel || '' : '',
		classLabel: isTarget ? String(context?.classLabel || '') : '',
	};
	const [psychonautWiki, tripSit, substanceWiki] = await loadLocalSubstanceIndexes();
	const pwEntry = findLocalEntry(psychonautWiki, group.label);
	const tripSitEntry = findLocalEntry(tripSit, group.label);
	const substanceWikiEntry = findSubstanceWikiEntry(substanceWiki, [group.label]);
	const doseSources = {
		psychonautwiki: localDoseProfilesFor(pwEntry, 'PsychonautWiki'),
		tripsit: localDoseProfilesFor(tripSitEntry, 'TripSit'),
		substancewiki: localDoseProfilesFor(substanceWikiEntry, 'SubstanceWiki'),
	};
	const initialSourceKey = sourceKeyForLabel(initial.sourceLabel);
	if (initial.profile && !doseSources[initialSourceKey].length) doseSources[initialSourceKey] = [initial.profile];
	// Same defaults as the substance page: PsychonautWiki, then TripSit, then SubstanceWiki; oral route first.
	// For a powder that is usually snorted, the first of them that has an insufflated dose.
	const sourceOrder = ['psychonautwiki', 'tripsit', 'substancewiki'];
	const activeSource = (group.insufflated && sourceOrder.find((source) => doseSources[source].some(isInsufflatedProfile)))
		|| sourceOrder.find((source) => doseSources[source].length)
		|| initialSourceKey;
	const selectedProfile = doseSources[activeSource][defaultDoseRouteIndex(doseSources[activeSource], group.insufflated)] || initial.profile;
	const selectedEntry = pwEntry || tripSitEntry || substanceWikiEntry;
	const classLabel = pwEntry?.class || (Array.isArray(tripSitEntry?.categories) ? tripSitEntry.categories.filter((item) => !/common|habit-forming/i.test(String(item))).join(' / ') : '');
	return {
		summary: initial.summary || bestLocalSummary(pwEntry, tripSitEntry),
		profile: selectedProfile,
		sourceLabel: selectedProfile?.sourceLabel || (pwEntry ? 'PsychonautWiki' : tripSitEntry ? 'TripSit' : substanceWikiEntry ? 'SubstanceWiki' : ''),
		activeSource,
		doseSources,
		classLabel,
		entry: selectedEntry,
		href: substanceHrefForEntry(selectedEntry, group.label),
	};
};

const resolveLocalSearchSubstance = async (value) => {
	const typed = String(value || '').trim();
	if (!typed) return { target: '', aliases: [] };
	const [psychonautWiki, tripSit, substanceWiki] = await loadLocalSubstanceIndexes();
	const pwEntry = findLocalEntry(psychonautWiki, typed);
	const tripSitEntry = findLocalEntry(tripSit, typed);
	const substanceWikiEntry = findSubstanceWikiEntry(substanceWiki, [typed]);
	const entry = pwEntry || tripSitEntry || substanceWikiEntry;
	if (!entry) return { target: typed, aliases: [] };
	const canonical = String(entry.name || entry.title || entry.slug || typed).trim() || typed;
	const aliases = Array.from(new Set([
		typed,
		...(Array.isArray(pwEntry?.commonNames) ? pwEntry.commonNames : []),
		...(Array.isArray(tripSitEntry?.commonNames) ? tripSitEntry.commonNames : []),
		...(Array.isArray(substanceWikiEntry?.commonNames) ? substanceWikiEntry.commonNames : []),
	].map((alias) => String(alias || '').trim()).filter((alias) => alias && !sameSubstance(alias, canonical))));
	return { target: canonical, aliases };
};

const imageProxyUrl = (sourceUrl, apiBase) => {
	const imageUrl = safeExternalUrl(sourceUrl);
	if (!imageUrl) return '';
	try {
		const apiUrl = new URL(apiBase || window.location.origin, window.location.href);
		// The server's own files (fracton.me in the app) load directly: the relay refuses them,
		// and asking it first doubled every image's load time.
		const imageOrigin = new URL(imageUrl).origin;
		if (imageOrigin === window.location.origin || imageOrigin === apiUrl.origin) return '';
		const proxy = new URL('/api/live-sample-image', apiUrl);
		proxy.searchParams.set('url', imageUrl);
		return proxy.href;
	} catch {
		return '';
	}
};

const pdfImageProxyUrlFor = (record, apiBase, page, index) => {
	const documentUrl = safeExternalUrl(record.documentUrl);
	if (!documentUrl) return '';
	try {
		const apiUrl = new URL(apiBase || window.location.origin, window.location.href);
		const proxy = new URL('/api/live-sample-pdf-image', apiUrl);
		proxy.searchParams.set('url', documentUrl);
		proxy.searchParams.set('page', String(page));
		proxy.searchParams.set('index', String(index));
		return proxy.href;
	} catch {
		return '';
	}
};

const pdfImageProxyUrl = (record, apiBase) => pdfImageProxyUrlFor(
	record,
	apiBase,
	Number.isFinite(record.pdfImagePage) ? record.pdfImagePage : (record.documentPage || 1),
	Number.isFinite(record.pdfImageIndex) ? record.pdfImageIndex : 0,
);

const pdfImageInfoUrl = (record, apiBase) => {
	const documentUrl = safeExternalUrl(record.documentUrl);
	if (!documentUrl) return '';
	try {
		const apiUrl = new URL(apiBase || window.location.origin, window.location.href);
		const info = new URL('/api/live-sample-pdf-info', apiUrl);
		info.searchParams.set('url', documentUrl);
		info.searchParams.set('page', String(Number.isFinite(record.pdfImagePage) ? record.pdfImagePage : (record.documentPage || 1)));
		return info.href;
	} catch {
		return '';
	}
};

const localCardPreviewPathFor = (value) => {
	try {
		const source = new URL(String(value || ''), window.location.href);
		if (source.origin !== window.location.origin || !source.pathname.startsWith('/live-samples/images/')) return '';
		const match = source.pathname.match(/^(.*)\.(?:avif|bin|gif|jpe?g|png|svg|webp)$/iu);
		return match ? `${source.origin}${match[1]}.card.webp` : '';
	} catch {
		return '';
	}
};

const directImageSourcesFor = (record) => {
	if (record.imageType === 'illustration') return [];
	const localSources = Array.from(new Set([
		...(Array.isArray(record.imageLocalSources) ? record.imageLocalSources : []),
		record.imageLocalPath,
	].map(safeExternalUrl).filter(Boolean)));
	return Array.from(new Set([
		...localSources,
		...(Array.isArray(record.imageSources) ? record.imageSources : []),
		record.imageUrl,
		record.imageType === 'chemical-structure' ? record.chemicalStructureUrl : '',
	].map(safeExternalUrl).filter(Boolean)));
};

const doseRouteLabel = (profile) => String(profile?.route?.route || profile?.route?.routeId || '').trim();

const isInsufflatedProfile = (profile) => /insufflat|nasal|snort/i.test(doseRouteLabel(profile));

// Oral first, or insufflated for a powder that is usually snorted.
const defaultDoseRouteIndex = (profiles, insufflated = false) => {
	if (!Array.isArray(profiles)) return 0;
	const snorted = insufflated ? profiles.findIndex(isInsufflatedProfile) : -1;
	const index = snorted >= 0 ? snorted : profiles.findIndex((profile) => /\boral\b/i.test(doseRouteLabel(profile)));
	return index >= 0 ? index : 0;
};

const imageCandidatesForSource = (sourceUrl, apiBase, { useCardPreview = false } = {}) => {
	const sources = useCardPreview
		? [localCardPreviewPathFor(sourceUrl), sourceUrl]
		: [sourceUrl];
	return Array.from(new Set(sources.flatMap((source) => {
		const resolvedSource = serverAssetUrl(source, apiBase);
		return [
			imageProxyUrl(resolvedSource, apiBase),
			safeExternalUrl(resolvedSource),
		].filter(Boolean);
	})));
};

const sourceVisualEntriesForRecord = (record) => {
	const splitSideBySide = String(record.imageLayout || '').toLowerCase() === 'side-by-side';
	return directImageSourcesFor(record).flatMap((source) => splitSideBySide
		? [{ source, crop: 'left' }, { source, crop: 'right' }]
		: [{ source, crop: '' }]);
};

const imageCandidatesForRecord = (record, apiBase, target, { includePdf = false, useCardPreview = false } = {}) => {
	const candidates = [];
	const seen = new Set();
	const addCandidate = (url, { crop = '', isStructure = false } = {}) => {
		const value = String(url || '').trim();
		if (!value) return;
		const key = `${value}|${crop}|${isStructure ? 'structure' : 'source'}`;
		if (seen.has(key)) return;
		seen.add(key);
		candidates.push({ url: value, crop, isStructure });
	};
	if (includePdf) {
		const pdfImage = pdfImageProxyUrl(record, apiBase);
		if (pdfImage) addCandidate(pdfImage);
	}
	const primaryEntry = sourceVisualEntriesForRecord(record)[0];
	if (primaryEntry) {
		for (const source of imageCandidatesForSource(primaryEntry.source, apiBase, { useCardPreview })) {
			addCandidate(source, { crop: primaryEntry.crop, isStructure: record.imageType === 'chemical-structure' });
		}
	}
	return candidates;
};

const sourcePhotoEntriesForRecord = (record, apiBase, { useCardPreview = false } = {}) => sourceVisualEntriesForRecord(record)
	.map((entry) => ({
		...entry,
		candidates: imageCandidatesForSource(entry.source, apiBase, { useCardPreview }),
	}))
	.filter((entry) => entry.candidates.length);

const isDesktopSampleSheet = () => typeof window !== 'undefined'
	&& typeof window.matchMedia === 'function'
	&& window.matchMedia('(min-width: 50rem)').matches;

const appendRecordMedia = (parent, record, apiBase, compact = false, target = '') => {
	const media = createElement('div', 'live-sample-card__media');
	const documentUrl = safeExternalUrl(record.documentUrl);
	const appendPdfFallback = () => {
		if (!documentUrl) {
			media.replaceChildren(createElement('span', 'live-sample-card__image-placeholder', record.aggregate ? 'Aggregate report' : 'Source photo unavailable'));
			return;
		}
		const frame = createElement('iframe', 'live-sample-card__document');
		frame.src = `${documentUrl}#page=${record.documentPage || 1}&view=FitH`;
		frame.title = `${record.sourceLabel} original report preview`;
		frame.loading = 'lazy';
		frame.tabIndex = -1;
		media.append(frame, createElement('span', 'live-sample-card__visual-note', 'Original report'));
	};

	const candidates = imageCandidatesForRecord(record, apiBase, target, { includePdf: !compact, useCardPreview: compact });
	const sourcePhotoEntries = sourcePhotoEntriesForRecord(record, apiBase, { useCardPreview: compact });
	if (candidates.length) {
		const imageFrame = createElement('span', 'live-sample-card__image-frame live-sample-card__image-frame--primary');
		if (compact) imageFrame.classList.add('live-sample-card__image-frame--pending');
		const image = createElement('img', 'live-sample-card__image');
		image.classList.add('live-sample-card__image--primary');
		const imageAlt = record.imageAlt || (record.imageType === 'chemical-structure' ? `${record.title} chemical structure` : `${record.title} sample photo`);
		image.alt = compact ? '' : imageAlt;
		if (compact) image.setAttribute('aria-hidden', 'true');
		image.loading = compact ? 'lazy' : 'eager';
		image.decoding = 'async';
		// The card preview is small, so assign it straight away.
		image.fetchPriority = compact ? 'auto' : 'high';
		image.referrerPolicy = 'no-referrer';
		let index = 0;
		let imageLoadStarted = false;
		const loadPrimaryImage = () => {
			if (imageLoadStarted) return;
			imageLoadStarted = true;
			tryNext();
		};
		const tryNext = () => {
			if (index >= candidates.length) {
				media.replaceChildren();
				if (compact) media.dispatchEvent(new CustomEvent('sample-photo-missing', { bubbles: true }));
				if (!compact && (record.imageType === 'pdf' || record.imageType === 'pdf-photo')) appendPdfFallback();
				else media.append(createElement('span', 'live-sample-card__image-placeholder', record.imageType === 'chemical-structure' ? 'Chemical structure unavailable' : record.aggregate ? 'Aggregate report' : 'Source photo unavailable'));
				return;
			}
			const candidate = candidates[index];
			imageFrame.dataset.imageCrop = candidate.crop || '';
			imageFrame.classList.toggle('live-sample-card__image-frame--structure', candidate.isStructure);
			image.classList.toggle('live-sample-card__image--structure', candidate.isStructure);
			image.src = candidate.url;
			index += 1;
		};
		image.addEventListener('load', () => {
			image.alt = imageAlt;
			image.removeAttribute('aria-hidden');
			imageFrame.classList.remove('live-sample-card__image-frame--pending');
		});
		image.addEventListener('error', tryNext);
		imageFrame.append(image);
		media.append(imageFrame);
		if (compact) schedulePendingShimmer(imageFrame);
		if (compact && 'loading' in HTMLImageElement.prototype) {
			loadPrimaryImage();
		} else if (compact) {
			schedulePrimaryImageLoad(imageFrame, loadPrimaryImage);
		} else loadPrimaryImage();
		let alternateFrame = null;
		let alternateImage = null;
		let alternateCandidates = [];
		let alternateAttempt = 0;
		let alternateReady = false;
		let alternateActive = false;
		const ensureAlternateImage = () => {
			const entry = sourcePhotoEntries[1];
			if (!entry) return false;
			if (!alternateImage) {
				alternateFrame = createElement('span', 'live-sample-card__image-frame live-sample-card__image-frame--alternate');
				alternateFrame.hidden = true;
				alternateImage = createElement('img', 'live-sample-card__image');
				alternateImage.classList.add('live-sample-card__image--alternate');
				alternateImage.alt = (record.imageAlt || record.title) + ' alternate source photo';
				alternateImage.loading = 'eager';
				alternateImage.decoding = 'async';
				alternateImage.fetchPriority = 'low';
				alternateImage.referrerPolicy = 'no-referrer';
				alternateImage.addEventListener('load', () => {
					alternateReady = true;
					if (alternateActive) media.dataset.photoState = 'alternate';
				});
				alternateImage.addEventListener('error', () => {
					alternateAttempt += 1;
					alternateReady = false;
					if (alternateAttempt >= alternateCandidates.length) {
						alternateFrame.hidden = true;
						media.dataset.photoState = 'primary';
						return;
					}
					alternateImage.src = alternateCandidates[alternateAttempt];
				});
				alternateFrame.append(alternateImage);
				media.append(alternateFrame);
			}
			alternateCandidates = entry.candidates;
			alternateFrame.dataset.imageCrop = entry.crop || '';
			if (!alternateImage.src && alternateCandidates.length) {
				alternateAttempt = 0;
				alternateFrame.hidden = false;
				alternateImage.src = alternateCandidates[alternateAttempt];
			}
			return true;
		};
		const preloadAlternate = () => {
			if (!ensureAlternateImage()) return;
			// The alternate photo decodes while the card is near the viewport, not on hover.
			alternateFrame.hidden = false;
		};
		const showAlternate = () => {
			alternateActive = true;
			if (!ensureAlternateImage()) return;
			alternateFrame.hidden = false;
			if (alternateReady) media.dataset.photoState = 'alternate';
		};
		const resetPhoto = () => {
			alternateActive = false;
			media.dataset.photoState = 'primary';
			if (alternateFrame) alternateFrame.hidden = true;
		};
		parent.append(media);
		const hoverPreviewAvailable = compact && sourcePhotoEntries.length > 1 && supportsSampleHoverPreview();
		if (hoverPreviewAvailable) scheduleSourceImagePreload(media, preloadAlternate);
		return {
			hasAlternatePhoto: hoverPreviewAvailable,
			showAlternate,
			resetPhoto,
		};
	}

	if (!compact && (record.imageType === 'pdf' || record.imageType === 'pdf-photo')) appendPdfFallback();
	else media.append(createElement('span', 'live-sample-card__image-placeholder', record.imageType === 'chemical-structure' ? 'Chemical structure unavailable' : record.aggregate ? 'Aggregate report' : 'No source photo supplied'));
	parent.append(media);
	return { hasAlternatePhoto: false, showAlternate: () => {}, resetPhoto: () => {} };
};

const SAMPLE_VIEWER_EXPAND_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg>';
const sampleViewerIcon = (path, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;

// An image sized to fit its box (a size container), keeping the photo's own shape.
// Split photos (crop left/right) show one half.
const createFittedImage = (entry) => {
	const frame = createElement('span', 'sample-fit');
	frame.dataset.imageCrop = entry.crop || '';
	frame.classList.toggle('sample-fit--structure', Boolean(entry.isStructure));
	const image = createElement('img', 'sample-fit__image');
	image.alt = entry.alt || '';
	image.decoding = 'async';
	image.referrerPolicy = 'no-referrer';
	// No native image drag: in the viewer, dragging pans a zoomed photo.
	image.draggable = false;
	const candidates = entry.loadedSrc ? [entry.loadedSrc, ...entry.candidates.filter((url) => url !== entry.loadedSrc)] : entry.candidates;
	let attempt = 0;
	const tryNext = () => {
		if (attempt >= candidates.length) { frame.classList.add('is-failed'); return; }
		image.src = candidates[attempt];
		attempt += 1;
	};
	image.addEventListener('load', () => {
		if (!image.naturalWidth || !image.naturalHeight) return;
		if (!entry.loadedSrc) entry.loadedSrc = image.currentSrc || image.src;
		const width = image.naturalWidth / (entry.crop === 'left' || entry.crop === 'right' ? 2 : 1);
		frame.style.setProperty('--sample-fit-ratio', String(width / image.naturalHeight));
		frame.classList.add('is-loaded');
	});
	image.addEventListener('error', tryNext);
	frame.append(image);
	tryNext();
	return frame;
};

// Desktop photo viewer: browse, zoom and compare a sample's photos over the sheet.
let sampleViewer = null;

const closeSampleImageViewer = () => {
	const viewer = sampleViewer;
	if (!viewer) return;
	sampleViewer = null;
	viewer.abort.abort();
	viewer.root.classList.remove('is-open');
	window.setTimeout(() => viewer.root.remove(), 180);
	if (viewer.returnFocus instanceof HTMLElement && document.contains(viewer.returnFocus)) viewer.returnFocus.focus();
};

const openSampleImageViewer = (entries, startIndex = 0, title = '') => {
	if (!entries.length) return;
	closeSampleImageViewer();
	const abort = new AbortController();
	const { signal } = abort;
	const state = { index: Math.min(Math.max(startIndex, 0), entries.length - 1), compare: false, zoom: 1, panX: 0, panY: 0 };
	const multiple = entries.length > 1;

	const root = createElement('div', 'sample-viewer');
	root.setAttribute('role', 'dialog');
	root.setAttribute('aria-modal', 'true');
	root.setAttribute('aria-label', title ? `Photos of ${title}` : 'Sample photos');

	const bar = createElement('div', 'sample-viewer__bar');
	const heading = createElement('div', 'sample-viewer__heading');
	const caption = createElement('p', 'sample-viewer__caption');
	heading.append(createElement('p', 'sample-viewer__title', title || 'Sample photos'), caption);
	bar.append(heading);

	const iconButton = (className, label, icon) => {
		const button = createElement('button', className);
		button.type = 'button';
		button.setAttribute('aria-label', label);
		button.innerHTML = icon;
		return button;
	};

	let singleButton = null;
	let compareButton = null;
	if (multiple) {
		const modes = createElement('div', 'sample-viewer__group');
		singleButton = createElement('button', 'sample-viewer__toggle', 'Single');
		compareButton = createElement('button', 'sample-viewer__toggle', 'Side by side');
		[singleButton, compareButton].forEach((button) => { button.type = 'button'; });
		singleButton.addEventListener('click', () => { state.compare = false; resetZoom(); render(); });
		compareButton.addEventListener('click', () => { state.compare = true; resetZoom(); render(); });
		modes.append(singleButton, compareButton);
		bar.append(modes);
	}

	const zoomGroup = createElement('div', 'sample-viewer__group');
	const zoomOut = iconButton('sample-viewer__icon-button', 'Zoom out', sampleViewerIcon('M5 12h14', 18));
	const zoomValue = createElement('span', 'sample-viewer__zoom-value', '100%');
	const zoomIn = iconButton('sample-viewer__icon-button', 'Zoom in', sampleViewerIcon('M12 5v14M5 12h14', 18));
	zoomGroup.append(zoomOut, zoomValue, zoomIn);
	const closeButton = iconButton('sample-viewer__icon-button sample-viewer__close', 'Close photo viewer', sampleViewerIcon('M18 6 6 18M6 6l12 12', 22));
	bar.append(zoomGroup, closeButton);

	const stage = createElement('div', 'sample-viewer__stage');
	const cells = createElement('div', 'sample-viewer__cells');
	const previous = iconButton('sample-viewer__nav sample-viewer__nav--previous', 'Previous photo', sampleViewerIcon('M15 6l-6 6 6 6', 26));
	const next = iconButton('sample-viewer__nav sample-viewer__nav--next', 'Next photo', sampleViewerIcon('M9 6l6 6-6 6', 26));
	stage.append(cells);
	if (multiple) stage.append(previous, next);

	const strip = createElement('div', 'sample-viewer__strip');
	const thumbs = entries.map((entry, index) => {
		const button = createElement('button', 'sample-viewer__thumb');
		button.type = 'button';
		button.setAttribute('aria-label', `Show photo ${index + 1}`);
		button.append(createFittedImage(entry));
		button.addEventListener('click', () => { state.index = index; state.compare = false; resetZoom(); render(); });
		return button;
	});
	if (multiple) strip.append(...thumbs);
	strip.append(createElement('p', 'sample-viewer__hint', multiple ? '← → browse · + − zoom · Esc close' : '+ − zoom · Esc close'));

	root.append(bar, stage, strip);

	// Keep a zoomed photo's edges from moving inside its box.
	const clampPan = () => {
		const frame = cells.querySelector('.sample-fit');
		const maxX = frame ? (frame.offsetWidth * (state.zoom - 1)) / 2 : 0;
		const maxY = frame ? (frame.offsetHeight * (state.zoom - 1)) / 2 : 0;
		state.panX = Math.min(maxX, Math.max(-maxX, state.panX));
		state.panY = Math.min(maxY, Math.max(-maxY, state.panY));
	};
	const applyZoom = () => {
		clampPan();
		zoomValue.textContent = `${Math.round(state.zoom * 100)}%`;
		zoomOut.disabled = state.zoom <= 1;
		zoomIn.disabled = state.zoom >= 4;
		stage.classList.toggle('is-zoomed', state.zoom > 1);
		cells.querySelectorAll('.sample-fit').forEach((frame) => {
			frame.style.transform = state.zoom > 1 ? `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})` : '';
		});
	};
	function resetZoom() { state.zoom = 1; state.panX = 0; state.panY = 0; }
	const setZoom = (value) => {
		state.zoom = Math.min(4, Math.max(1, Math.round(value * 4) / 4));
		if (state.zoom === 1) { state.panX = 0; state.panY = 0; }
		applyZoom();
	};

	function render() {
		const shown = state.compare ? entries.map((entry, index) => ({ entry, index })) : [{ entry: entries[state.index], index: state.index }];
		cells.replaceChildren(...shown.map(({ entry, index }) => {
			const cell = createElement('figure', 'sample-viewer__cell');
			const box = createElement('div', 'sample-viewer__box');
			box.append(createFittedImage(entry));
			cell.append(box);
			if (state.compare) cell.append(createElement('figcaption', 'sample-viewer__label', `Photo ${index + 1}`));
			return cell;
		}));
		caption.textContent = state.compare ? `Comparing ${entries.length} photos` : `Photo ${state.index + 1} of ${entries.length}`;
		singleButton?.setAttribute('aria-pressed', String(!state.compare));
		compareButton?.setAttribute('aria-pressed', String(state.compare));
		previous.hidden = state.compare;
		next.hidden = state.compare;
		thumbs.forEach((button, index) => {
			const active = !state.compare && index === state.index;
			button.classList.toggle('is-active', active);
			button.setAttribute('aria-pressed', String(active));
		});
		applyZoom();
	}

	const step = (direction) => {
		if (!multiple || state.compare) return;
		state.index = (state.index + direction + entries.length) % entries.length;
		resetZoom();
		render();
	};

	previous.addEventListener('click', () => step(-1));
	next.addEventListener('click', () => step(1));
	zoomIn.addEventListener('click', () => setZoom(state.zoom + 0.5));
	zoomOut.addEventListener('click', () => setZoom(state.zoom - 0.5));
	closeButton.addEventListener('click', closeSampleImageViewer);
	stage.addEventListener('wheel', (event) => {
		event.preventDefault();
		setZoom(state.zoom + (event.deltaY < 0 ? 0.25 : -0.25));
	}, { passive: false, signal });

	// Drag to move around a zoomed photo.
	let drag = null;
	stage.addEventListener('pointerdown', (event) => {
		if (state.zoom <= 1 || event.button !== 0 || event.target.closest('button')) return;
		event.preventDefault();
		drag ={ x: event.clientX - state.panX, y: event.clientY - state.panY, id: event.pointerId };
		stage.setPointerCapture(event.pointerId);
		stage.classList.add('is-dragging');
	});
	stage.addEventListener('pointermove', (event) => {
		if (!drag || event.pointerId !== drag.id) return;
		state.panX = event.clientX - drag.x;
		state.panY = event.clientY - drag.y;
		applyZoom();
	});
	const endDrag = () => { drag = null; stage.classList.remove('is-dragging'); };
	stage.addEventListener('pointerup', endDrag);
	stage.addEventListener('pointercancel', endDrag);

	// Capture phase, so Escape closes the viewer and not the sample sheet behind it.
	window.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') closeSampleImageViewer();
		else if (event.key === 'ArrowLeft') step(-1);
		else if (event.key === 'ArrowRight') step(1);
		else if (event.key === '+' || event.key === '=') setZoom(state.zoom + 0.5);
		else if (event.key === '-' || event.key === '_') setZoom(state.zoom - 0.5);
		else if (event.key === '0') setZoom(1);
		else if (event.key === 'Tab') {
			const focusable = Array.from(root.querySelectorAll('button:not([disabled]):not([hidden])'));
			if (!focusable.length) return;
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
			else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
			else if (!root.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
			event.stopImmediatePropagation();
			return;
		} else return;
		event.preventDefault();
		event.stopImmediatePropagation();
	}, { capture: true, signal });
	window.addEventListener('dosing:back-request', (event) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		closeSampleImageViewer();
	}, { capture: true, signal });

	sampleViewer = { root, abort, returnFocus: document.activeElement };
	render();
	document.body.append(root);
	requestAnimationFrame(() => root.classList.add('is-open'));
	closeButton.focus();
};

const appendRecordGallery = (parent, record, apiBase, target) => {
	const gallery = createElement('div', 'live-sample-sheet__gallery');
	const desktopMain = createElement('div', 'live-sample-sheet__gallery-desktop');
	desktopMain.setAttribute('role', 'region');
	desktopMain.setAttribute('aria-label', 'Source images');
	const main = createElement('div', 'live-sample-sheet__gallery-main');
	main.setAttribute('role', 'region');
	main.setAttribute('aria-label', 'Source images');
	const thumbnails = createElement('div', 'live-sample-sheet__gallery-thumbs');
	const status = createElement('p', 'live-sample-sheet__gallery-status');
	const entries = [];
	const entryKeys = new Set();
	const entryVisualKeys = new Set();
	let selectedIndex = 0;
	let swipeStart = null;
	let renderVersion = 0;
	let galleryAspect = null;
	// Desktop: one large photo with thumbnails; clicking it opens the photo viewer.
	let desktopIndex = 0;
	const openDesktopImageViewer = (index) => {
		if (!isDesktopSampleSheet() || !entries.length) return;
		openSampleImageViewer(entries.slice(), index, sampleLabelFor(record, target));
	};

	const renderDesktopMain = () => {
		desktopMain.replaceChildren();
		desktopMain.dataset.imageCount = String(entries.length);
		if (!entries.length) {
			desktopMain.append(createElement('span', 'live-sample-card__image-placeholder', record.aggregate ? 'Aggregate report' : 'Source visual unavailable'));
			return;
		}
		if (desktopIndex >= entries.length) desktopIndex = 0;
		const entry = entries[desktopIndex];
		const stage = createElement('button', 'live-sample-sheet__gallery-desktop-frame');
		stage.type = 'button';
		stage.setAttribute('aria-label', `Open ${entry.alt} in the photo viewer`);
		stage.append(createFittedImage(entry));
		const hint = createElement('span', 'live-sample-sheet__gallery-desktop-hint');
		hint.innerHTML = `${SAMPLE_VIEWER_EXPAND_ICON}<span>View large</span>`;
		stage.append(hint);
		stage.addEventListener('click', () => openDesktopImageViewer(desktopIndex));
		desktopMain.append(stage);
		if (entries.length < 2) return;
		const strip = createElement('div', 'live-sample-sheet__gallery-desktop-thumbs');
		entries.forEach((item, index) => {
			const button = createElement('button', `live-sample-sheet__gallery-desktop-thumb${index === desktopIndex ? ' is-active' : ''}`);
			button.type = 'button';
			button.setAttribute('aria-label', `Show source image ${index + 1}`);
			button.setAttribute('aria-pressed', String(index === desktopIndex));
			button.append(createFittedImage(item));
			button.addEventListener('click', () => {
				desktopIndex = index;
				renderDesktopMain();
				desktopMain.querySelectorAll('.live-sample-sheet__gallery-desktop-thumb')[index]?.focus();
			});
			strip.append(button);
		});
		desktopMain.append(strip);
	};

	const renderMain = (entryIndex = 0, direction = 0) => {
		const currentRender = ++renderVersion;
		const entry = entries[entryIndex];
		main.replaceChildren();
		if (!entry) {
			main.append(createElement('span', 'live-sample-card__image-placeholder', record.aggregate ? 'Aggregate report' : 'Source visual unavailable'));
			return;
		}
		const imageFrame = createElement('span', 'live-sample-sheet__gallery-image-frame');
		imageFrame.dataset.imageCrop = entry.crop || '';
		imageFrame.classList.toggle('live-sample-sheet__gallery-image-frame--structure', Boolean(entry.isStructure));
		const image = createElement('img', 'live-sample-sheet__gallery-image');
		image.classList.toggle('live-sample-sheet__gallery-image--structure', Boolean(entry.isStructure));
		image.alt = entry.alt;
		image.loading = 'eager';
		image.decoding = 'async';
		image.referrerPolicy = 'no-referrer';
		let candidateIndex = 0;
		const tryNext = () => {
			if (currentRender !== renderVersion) return;
			if (candidateIndex >= entry.candidates.length) {
				removeInvalidEntry(entry, true, direction);
				return;
			}
			image.src = entry.candidates[candidateIndex];
			candidateIndex += 1;
		};
		image.addEventListener('load', () => {
			if (image.naturalWidth) entry.loadedSrc = image.currentSrc || image.src;
			if (currentRender !== renderVersion || !image.naturalWidth || !image.naturalHeight) return;
			if (galleryAspect === null) {
				const sourceRatio = image.naturalWidth / image.naturalHeight;
				const displayedRatio = entry.crop ? sourceRatio / 2 : sourceRatio;
				galleryAspect = Math.max(0.55, Math.min(2.2, displayedRatio));
				main.style.setProperty('--live-sample-gallery-aspect', String(galleryAspect));
			}
		});
		image.addEventListener('error', tryNext);
		tryNext();
		imageFrame.append(image);
		if (direction) {
			imageFrame.classList.add(direction > 0
				? 'live-sample-sheet__gallery-image-frame--from-right'
				: 'live-sample-sheet__gallery-image-frame--from-left');
		}
		main.append(imageFrame);
		selectedIndex = entryIndex;
		syncThumbnailState();
		mountPeeks();
	};

	const removeInvalidEntry = (entry, replaceMain = false, direction = 0) => {
		const failedIndex = entries.indexOf(entry);
		if (failedIndex < 0) return;
		const wasSelected = entries[selectedIndex] === entry;
		entries.splice(failedIndex, 1);
		if (failedIndex < selectedIndex) selectedIndex -= 1;
		if (selectedIndex >= entries.length) selectedIndex = Math.max(0, entries.length - 1);
		renderThumbnails();
		if (!replaceMain && !wasSelected) return;
		if (entries.length) {
			renderMain(Math.min(failedIndex, entries.length - 1), direction);
			return;
		}
		renderVersion += 1;
		main.replaceChildren(createElement('span', 'live-sample-card__image-placeholder', record.aggregate ? 'Aggregate report' : 'Source visual unavailable'));
		thumbnails.hidden = true;
	};

	const showAdjacentEntry = (direction) => {
		if (entries.length < 2) return;
		const nextIndex = (selectedIndex + direction + entries.length) % entries.length;
		renderMain(nextIndex, direction);
	};

	const syncThumbnailState = () => {
		Array.from(thumbnails.children).forEach((button, index) => {
			button.classList.toggle('is-active', index === selectedIndex);
			button.setAttribute('aria-pressed', String(index === selectedIndex));
		});
	};

	// Neighbour image shown while dragging. A failure only blanks it.
	const createPeekFrame = (entry, side) => {
		const frame = createElement('span', 'live-sample-sheet__gallery-image-frame live-sample-sheet__gallery-image-frame--peek');
		frame.dataset.imageCrop = entry.crop || '';
		frame.dataset.side = String(side);
		frame.classList.toggle('live-sample-sheet__gallery-image-frame--structure', Boolean(entry.isStructure));
		const image = createElement('img', 'live-sample-sheet__gallery-image');
		image.classList.toggle('live-sample-sheet__gallery-image--structure', Boolean(entry.isStructure));
		image.alt = entry.alt;
		image.decoding = 'async';
		image.referrerPolicy = 'no-referrer';
		image.loading = 'eager';
		const candidates = entry.loadedSrc ? [entry.loadedSrc, ...entry.candidates.filter((url) => url !== entry.loadedSrc)] : entry.candidates;
		let candidateIndex = 0;
		const tryNext = () => {
			if (candidateIndex >= candidates.length) { image.hidden = true; return; }
			image.src = candidates[candidateIndex];
			candidateIndex += 1;
		};
		image.addEventListener('error', tryNext);
		tryNext();
		frame.style.transform = `translate3d(${side * 100}%, 0, 0)`;
		frame.append(image);
		return frame;
	};

	// Previous and next images wait, decoded, just outside the frame.
	function mountPeeks() {
		main.querySelectorAll('.live-sample-sheet__gallery-image-frame--peek').forEach((frame) => frame.remove());
		if (entries.length < 2 || !main.querySelector('.live-sample-sheet__gallery-image-frame')) return;
		const previous = entries[(selectedIndex - 1 + entries.length) % entries.length];
		const next = entries[(selectedIndex + 1) % entries.length];
		main.append(createPeekFrame(previous, -1), createPeekFrame(next, 1));
	}

	const renderThumbnails = () => {
		thumbnails.replaceChildren();
		entries.forEach((entry, index) => {
			const button = createElement('button', `live-sample-sheet__gallery-thumb${index === selectedIndex ? ' is-active' : ''}`);
			button.type = 'button';
			button.hidden = true;
			button.setAttribute('aria-label', `View source image ${index + 1}`);
			button.setAttribute('aria-pressed', String(index === selectedIndex));
			const imageFrame = createElement('span', 'live-sample-sheet__gallery-thumb-image-frame');
			imageFrame.dataset.imageCrop = entry.crop || '';
			imageFrame.classList.toggle('live-sample-sheet__gallery-thumb-image-frame--structure', Boolean(entry.isStructure));
			const image = createElement('img', 'live-sample-sheet__gallery-thumb-image');
			image.classList.toggle('live-sample-sheet__gallery-thumb-image--structure', Boolean(entry.isStructure));
			image.alt = '';
			// These previews also check each swipe target, so a broken source never gets a dot.
			image.loading = 'eager';
			image.decoding = 'async';
			image.referrerPolicy = 'no-referrer';
			let candidateIndex = 0;
			const tryNext = () => {
				if (candidateIndex >= entry.candidates.length) {
					removeInvalidEntry(entry, entries[selectedIndex] === entry);
					return;
				}
				image.src = entry.candidates[candidateIndex];
				candidateIndex += 1;
			};
			image.addEventListener('load', () => {
				if (image.naturalWidth && !entry.loadedSrc) entry.loadedSrc = image.currentSrc || image.src;
				if (entries.includes(entry)) button.hidden = false;
			});
			image.addEventListener('error', tryNext);
			button.addEventListener('click', () => renderMain(index, index === selectedIndex ? 0 : index > selectedIndex ? 1 : -1));
			imageFrame.append(image);
			button.append(imageFrame);
			thumbnails.append(button);
			tryNext();
		});
		thumbnails.hidden = entries.length < 2;
		if (isDesktopSampleSheet()) renderDesktopMain();
		mountPeeks();
	};

	// Release past a fifth of the width (or flick) to move; otherwise it springs back.
	const SETTLE_MS = 260;
	let settleTimer = 0;
	const frameOffset = (frame) => Number(frame.dataset.side || 0);
	const placeFrames = (dx, width) => {
		main.querySelectorAll('.live-sample-sheet__gallery-image-frame').forEach((frame) => {
			frame.style.transform = `translate3d(${frameOffset(frame) * width + dx}px, 0, 0)`;
		});
	};
	const finishSettle = (callback) => {
		window.clearTimeout(settleTimer);
		settleTimer = window.setTimeout(() => {
			main.classList.remove('is-settling');
			callback();
		}, SETTLE_MS);
	};
	const clearPeeks = () => {
		main.querySelectorAll('.live-sample-sheet__gallery-image-frame').forEach((frame) => {
			const side = frameOffset(frame);
			frame.style.transform = side ? `translate3d(${side * 100}%, 0, 0)` : '';
		});
	};

	main.addEventListener('pointerdown', (event) => {
		if (entries.length < 2 || main.classList.contains('is-settling')) return;
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		swipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId, active: false, dx: 0, lastX: event.clientX, lastT: event.timeStamp, velocity: 0, width: 0 };
	});
	main.addEventListener('pointermove', (event) => {
		if (!swipeStart || event.pointerId !== swipeStart.id) return;
		const dx = event.clientX - swipeStart.x;
		const dy = event.clientY - swipeStart.y;
		if (!swipeStart.active) {
			if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { swipeStart = null; return; }
			if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy) * 1.15) return;
			const current = main.querySelector('.live-sample-sheet__gallery-image-frame:not(.live-sample-sheet__gallery-image-frame--peek)');
			if (!current) { swipeStart = null; return; }
			swipeStart.active = true;
			swipeStart.width = main.clientWidth || 1;
			current.classList.remove('live-sample-sheet__gallery-image-frame--from-right', 'live-sample-sheet__gallery-image-frame--from-left');
			current.dataset.side = '0';
			if (main.querySelectorAll('.live-sample-sheet__gallery-image-frame--peek').length < 2) mountPeeks();
			main.classList.add('is-dragging');
			try { main.setPointerCapture(event.pointerId); } catch {}
		}
		const elapsed = Math.max(1, event.timeStamp - swipeStart.lastT);
		swipeStart.velocity = (event.clientX - swipeStart.lastX) / elapsed;
		swipeStart.lastX = event.clientX;
		swipeStart.lastT = event.timeStamp;
		swipeStart.dx = dx;
		event.preventDefault();
		placeFrames(dx, swipeStart.width);
	});
	const endSwipe = (event, cancelled = false) => {
		if (!swipeStart || (event && event.pointerId !== swipeStart.id)) return;
		const { active, dx, width, velocity } = swipeStart;
		swipeStart = null;
		if (!active) return;
		main.classList.remove('is-dragging');
		const flick = Math.abs(velocity) > 0.45 && Math.abs(dx) > 24 && Math.sign(velocity) === Math.sign(dx);
		const commit = !cancelled && (Math.abs(dx) > width * 0.2 || flick);
		main.classList.add('is-settling');
		if (!commit) {
			placeFrames(0, width);
			finishSettle(clearPeeks);
			return;
		}
		const direction = dx < 0 ? 1 : -1;
		placeFrames(-direction * width, width);
		finishSettle(() => {
			const incoming = main.querySelector(`.live-sample-sheet__gallery-image-frame--peek[data-side="${direction}"]`);
			const nextIndex = (selectedIndex + direction + entries.length) % entries.length;
			if (!incoming) { renderMain(nextIndex); return; }
			// Keep the already-visible image instead of reloading it.
			renderVersion += 1;
			incoming.classList.remove('live-sample-sheet__gallery-image-frame--peek');
			incoming.style.transform = '';
			delete incoming.dataset.side;
			main.replaceChildren(incoming);
			selectedIndex = nextIndex;
			syncThumbnailState();
			mountPeeks();
		});
	};
	main.addEventListener('pointerup', (event) => endSwipe(event));
	main.addEventListener('pointercancel', (event) => endSwipe(event, true));

	const addEntry = (key, candidates, alt, isStructure = false, crop = '') => {
		const usable = Array.from(new Set(candidates.filter(Boolean)));
		const visualKey = `${crop || 'full'}|${isStructure ? 'structure' : 'source'}|${usable.join('|')}`;
		if (!usable.length || entryKeys.has(key) || entryVisualKeys.has(visualKey)) return false;
		entryKeys.add(key);
		entryVisualKeys.add(visualKey);
		entries.push({ key, visualKey, candidates: usable, alt, isStructure, crop });
		return true;
	};

	sourceVisualEntriesForRecord(record).forEach((entry, index) => {
		const viewLabel = entry.crop === 'left' ? 'first view' : entry.crop === 'right' ? 'second view' : `source image ${index + 1}`;
		addEntry(`source:${entry.source}:${entry.crop || 'full'}`, imageCandidatesForSource(entry.source, apiBase), record.imageAlt || `${record.title} ${viewLabel}`, record.imageType === 'chemical-structure', entry.crop);
	});
	const initialPdfImage = pdfImageProxyUrl(record, apiBase);
	if (initialPdfImage) {
		const page = Number.isFinite(record.pdfImagePage) ? record.pdfImagePage : (record.documentPage || 1);
		const index = Number.isFinite(record.pdfImageIndex) ? record.pdfImageIndex : 0;
		addEntry(`pdf:${page}:${index}`, [initialPdfImage], `${record.title} image from the original report`);
	}
	parent.append(gallery);
	gallery.append(desktopMain, main, thumbnails, status);
	renderThumbnails();
	// Keep the mobile gallery too; CSS picks the desktop one.
	renderMain(0);

	const infoUrl = pdfImageInfoUrl(record, apiBase);
	if (!infoUrl) {
		status.hidden = true;
		return;
	}
	status.textContent = 'Loading additional report images…';
	fetch(infoUrl, { headers: { Accept: 'application/json' } })
		.then((response) => response.ok ? response.json() : null)
		.then((info) => {
			const page = Number(info?.page);
			if (Number.isFinite(page) && Array.isArray(info?.images)) {
				info.images.forEach((image) => {
					const index = Number(image?.index);
					if (!Number.isInteger(index) || index < 0) return;
					addEntry(`pdf:${page}:${index}`, [pdfImageProxyUrlFor(record, apiBase, page, index)], `${record.title} image ${index + 1} from the original report`);
				});
				renderThumbnails();
				if (main.querySelector('.live-sample-sheet__gallery-image') === null) renderMain(0);
			}
			status.hidden = true;
		})
		.catch(() => {
			status.textContent = 'Additional report images are unavailable.';
		});
};

const appendDetailField = (parent, label, value) => {
	if (!value) return;
	const item = createElement('div', 'live-sample-sheet__field');
	item.append(createElement('dt', '', label), createElement('dd', '', value));
	parent.append(item);
};

const appendSourceDetailField = (parent, record) => {
	const sourceLabel = String(record.sourceLabel || '').trim();
	const sourceUrl = safeExternalUrl(record.sourceUrl);
	if (!sourceLabel && !sourceUrl) return;
	const item = createElement('div', 'live-sample-sheet__field');
	const value = createElement('dd', 'live-sample-sheet__source-value');
	if (sourceUrl) appendLink(value, sourceUrl, sourceLabel || 'Open original source', 'live-sample-sheet__source-link');
	else if (sourceLabel) value.append(createElement('span', '', sourceLabel));
	item.append(createElement('dt', '', 'Source'), value);
	parent.append(item);
};

const formatReportedDoses = (doses) => Array.from(new Set(doses.map((dose) => `${formatDoseNumber(dose.value)} ${String(dose.unit).toLowerCase()}`))).join(' / ');

export const buildSubstanceGroups = (record, target, profile, doseTarget = target) => {
	const labels = substanceLabelsForRecord(record, target);
	return labels.map((label) => {
		const doses = doseEntriesForGroup(record, label, labels.length);
		const tierComparableDoses = doses.filter((item) => isQuantifiedDoseUnit(item.unit));
		const dose = sameSubstance(label, doseTarget) ? dosePresentationForCandidates(tierComparableDoses, profile) : null;
		return {
			label,
			doses,
			reportedDose: formatReportedDoses(doses),
			dose,
		};
	});
};

const updateSubstanceDose = (element, group) => {
	if (!(element instanceof HTMLElement)) return;
	element.classList.remove('tier-below-threshold', 'tier-threshold', 'tier-light', 'tier-common', 'tier-strong', 'tier-heavy', 'tier-dangerous');
	const dose = group.dose;
	if (dose?.tier) element.classList.add(`tier-${dose.tier}`);
	const value = dose?.dose || group.reportedDose;
	element.classList.toggle('is-unreported', !value);
	element.replaceChildren();
	if (!value) {
		element.textContent = 'Not quantified';
		return;
	}
	element.append(createElement('span', 'live-sample-sheet__substance-dose-value', value));
	if (dose?.tierLabel) element.append(createElement('span', 'live-sample-sheet__substance-dose-tier', dose.tierLabel));
	element.setAttribute('aria-label', dose?.tierLabel ? `${value}, ${dose.tierLabel} dose` : value);
};

const createDoseSegmentedControl = (label, options, activeValue, className, listClass, buttonClass, onChange) => {
	const nav = createElement('nav', `dosely-segmented-control__nav ${className}`);
	nav.setAttribute('aria-label', label);
	const list = createElement('div', `dosely-segmented-control ${listClass}`);
	list.setAttribute('role', 'tablist');
	list.setAttribute('aria-label', label);
	options.forEach((option) => {
		const active = option.value === activeValue;
		const button = createElement('button', `dosely-segmented-control__button ${buttonClass}${active ? ' is-active' : ''}`, option.label);
		button.type = 'button';
		button.setAttribute('role', 'tab');
		button.setAttribute('aria-selected', String(active));
		button.tabIndex = active ? 0 : -1;
		button.addEventListener('click', () => onChange(option.value));
		list.append(button);
	});
	nav.append(list);
	return nav;
};

const renderSubstanceBody = (parent, group, info, record, target, loading = false) => {
	parent.replaceChildren();
	if (loading) {
		parent.append(createElement('p', 'live-sample-sheet__substance-loading', 'Loading local substance information...'));
		return;
	}
	const sourceProfiles = info?.doseSources && typeof info.doseSources === 'object' ? info.doseSources : {};
	const sourceOptions = [
		{ value: 'psychonautwiki', label: 'PsychonautWiki', profiles: Array.isArray(sourceProfiles.psychonautwiki) ? sourceProfiles.psychonautwiki : [] },
		{ value: 'tripsit', label: 'TripSit', profiles: Array.isArray(sourceProfiles.tripsit) ? sourceProfiles.tripsit : [] },
		{ value: 'substancewiki', label: 'SubstanceWiki', profiles: Array.isArray(sourceProfiles.substancewiki) ? sourceProfiles.substancewiki : [] },
	].filter((source) => source.profiles.length);
	if (!sourceOptions.length && info?.profile) {
		const value = sourceKeyForLabel(info.profile.sourceLabel);
		sourceOptions.push({ value, label: sourceLabelForKey(value), profiles: [info.profile] });
	}

	const controls = createElement('div', 'live-sample-sheet__dose-controls');
	const chart = createElement('div', 'live-sample-sheet__dose-chart-container');
	let activeSource = sourceOptions.some((source) => source.value === info?.activeSource)
		? info.activeSource
		: sourceOptions[0]?.value || '';

	const activeSourceOption = () => sourceOptions.find((source) => source.value === activeSource) || sourceOptions[0] || null;
	let activeRouteIndex = defaultDoseRouteIndex(activeSourceOption()?.profiles, group.insufflated);
	const activeProfile = () => activeSourceOption()?.profiles[activeRouteIndex] || activeSourceOption()?.profiles[0] || info?.profile || null;
	const syncView = () => {
		const source = activeSourceOption();
		if (!source) {
			chart.replaceChildren(createElement('p', 'dose-range-chart__empty', 'No dose range is available for this substance.'));
			controls.replaceChildren();
			return;
		}
		activeRouteIndex = Math.max(0, Math.min(source.profiles.length - 1, activeRouteIndex));
		const profile = activeProfile();
		group.dose = dosePresentationForCandidates(group.doses, profile);
		const summaryDose = parent.closest('details')?.querySelector('.live-sample-sheet__substance-dose');
		if (summaryDose instanceof HTMLElement) updateSubstanceDose(summaryDose, group);
		controls.replaceChildren();
		if (sourceOptions.length > 1) {
			controls.append(createDoseSegmentedControl(
				'Dose source',
				sourceOptions.map((item) => ({ value: item.value, label: item.label })),
				activeSource,
				'live-sample-sheet__dose-source-controls',
				'live-sample-sheet__dose-source-pills',
				'live-sample-sheet__dose-source-pill',
				(value) => {
					activeSource = value;
					activeRouteIndex = defaultDoseRouteIndex(activeSourceOption()?.profiles, group.insufflated);
					syncView();
				},
			));
		}
		if (source.profiles.length > 0) {
			controls.append(createDoseSegmentedControl(
				'Dose route',
				source.profiles.map((item, index) => ({ value: String(index), label: item.route?.route || `Route ${index + 1}` })),
				String(activeRouteIndex),
				'live-sample-sheet__dose-route-controls',
				'live-sample-sheet__dose-route-pills',
				'live-sample-sheet__dose-route-pill',
				(value) => {
					activeRouteIndex = Number(value) || 0;
					syncView();
				},
			));
		}
		const sourceRows = Array.isArray(profile?.route?.rows) ? profile.route.rows : [];
		renderDoseRangeChart(chart, {
			rows: sourceRows.map((row) => ({ ...row, label: row.label || DOSE_TIER_LABELS[row.tier] || row.tier })),
			unit: profile?.route?.unit || '',
			doses: group.doses
				.filter((dose) => isQuantifiedDoseUnit(dose.unit))
				.map((dose) => convertDoseAmount(dose.value, normalizeDoseUnit(dose.unit), normalizeDoseUnit(profile?.route?.unit)))
				.filter((dose) => dose !== null),
		});
	};

	parent.append(controls, chart);
	syncView();

	const href = info?.href || substanceHrefForEntry(info?.entry, group.label);
	if (href) {
		const link = createElement('a', 'live-sample-sheet__substance-link', `${group.label} substance page`);
		link.href = href;
		parent.append(link);
	}
};

const appendSubstanceGroups = (parent, record, target, profile, context, doseProfile = profile, doseTarget = target) => {
	const section = createElement('section', 'live-sample-sheet__substances');
	section.setAttribute('aria-label', 'Substances in this result');
	const list = createElement('div', 'live-sample-sheet__substance-list');
	const groups = buildSubstanceGroups(record, target, doseProfile, doseTarget);
	groups.forEach((group, index) => {
		group.insufflated = startsInsufflated(record, group.label);
		const details = document.createElement('details');
		details.className = 'live-sample-sheet__substance';
		// Desktop shows the substance info open; mobile keeps it collapsed.
		details.open = isDesktopSampleSheet();
		const summary = document.createElement('summary');
		summary.className = 'live-sample-sheet__substance-summary';
		if (isDesktopSampleSheet()) summary.tabIndex = -1;
		const identity = createElement('span', 'live-sample-sheet__substance-identity');
		const name = createElement('span', 'live-sample-sheet__substance-name', group.label);
		identity.append(name);
		const claimedText = canonicalSampleSubstanceLabel(record.claimedText);
		if (index === 0 && claimedText && !sameSubstance(claimedText, group.label)) {
			identity.append(createElement('span', 'live-sample-sheet__sold-as', `Sold as ${claimedText}`));
		}
		const dose = createElement('span', 'live-sample-sheet__substance-dose');
		updateSubstanceDose(dose, group);
		summary.append(identity, dose);
		const body = createElement('div', 'live-sample-sheet__substance-body');
		details.append(summary, body);
		let loadedInfo = null;
		let loadFailed = false;
		const syncLoadedDose = (info) => {
			group.dose = dosePresentationForCandidates(group.doses, info?.profile);
			updateSubstanceDose(dose, group);
		};
		const renderLoadedInfo = (info) => {
			syncLoadedDose(info);
			renderSubstanceBody(body, group, info, record, target);
			details.dataset.loaded = 'true';
			details.dataset.loading = '';
		};
		// Warm the lookup so expanding a substance doesn't load the index on tap.
		void localInfoForGroup(group, target, profile, context)
			.then((info) => {
				loadedInfo = info;
				if (details.open) renderLoadedInfo(info);
				else {
					// The summary shows the dose tier even while collapsed.
					syncLoadedDose(info);
					details.dataset.loading = '';
				}
			})
			.catch(() => {
				loadFailed = true;
				if (details.open) renderLoadedInfo(null);
				else details.dataset.loading = '';
			});
		details.addEventListener('toggle', () => {
			if (!details.open || details.dataset.loaded === 'true' || details.dataset.loading === 'true') return;
			details.dataset.loading = 'true';
			if (loadedInfo || loadFailed) {
				renderLoadedInfo(loadedInfo);
				return;
			}
			renderSubstanceBody(body, group, null, record, target, true);
		});
		list.append(details);
	});
	section.append(list);
	parent.append(section);
};

const appendSampleDetails = (parent, record) => {
	const details = document.createElement('details');
	details.className = 'live-sample-sheet__sample-details';
	// Collapsed on mobile, open on desktop.
	details.open = isDesktopSampleSheet();
	const summary = document.createElement('summary');
	if (isDesktopSampleSheet()) summary.tabIndex = -1;
	summary.textContent = 'Sample details';
	const body = createElement('div', 'live-sample-sheet__sample-details-body');
	const fields = document.createElement('dl');
	fields.className = 'live-sample-sheet__fields';
	appendDetailField(fields, 'Date', record.date ? formatDate(record.date) : '');
	appendDetailField(fields, 'Location', record.location);
	appendDetailField(fields, 'Form', sampleFormLabel(record.form));
	appendDetailField(fields, 'Analysis method', record.analysisMethod);
	appendDetailField(fields, 'Composition', canonicalSampleSubstanceLabel(record.composition)?.replace(/\bper Stück\b/giu, 'per piece'));
	if (isDesktopSampleSheet()) appendSourceDetailField(fields, record);
	if (record.sourceId === 'knowyourstuff-pill-library') {
		appendDetailField(fields, 'Pill identifier', record.pillIdentifier);
		appendDetailField(fields, 'Sold as', record.claimedText);
		appendDetailField(fields, 'Substances found', record.detectedText);
		appendDetailField(fields, 'Pill weight', Number.isFinite(record.pillWeightMg) ? `${formatDoseNumber(record.pillWeightMg)} mg` : '');
		appendDetailField(fields, 'Estimated dose', record.estimatedDoseText);
		appendDetailField(fields, 'Colour', record.colour);
		appendDetailField(fields, 'Physical description', record.physicalDescription);
		appendDetailField(fields, 'Tags', Array.isArray(record.tags) ? record.tags.join(', ') : '');
		(Array.isArray(record.publishedDetails) ? record.publishedDetails : []).forEach((detail) => {
			appendDetailField(fields, detail?.label, detail?.value);
		});
	}
	if (!fields.childElementCount) return;
	body.append(fields);
	details.append(summary, body);
	parent.append(details);
};

const SAMPLE_TAG_DIALOG_ID = 'sample-tag-info';
const SAMPLE_TAG_ICONS = {
	different: '<path d="M4 8h14m-4-4 4 4-4 4M20 16H6m4-4-4 4 4 4" />',
	extra: '<circle cx="12" cy="12" r="9" /><path d="M8 12h8M12 8v8" />',
	nothing: '<circle cx="12" cy="12" r="9" /><path d="M8 12h8" />',
	several: '<circle cx="8" cy="12" r="6" /><circle cx="16" cy="12" r="6" />',
	unidentified: '<circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.5 2.6c-.7.3-1.1.8-1.1 1.6M12 16.8v.1" />',
};

// The shared info dialog opens it; this only fills in the text for the pressed tag.
const fillSampleTagDialog = (tag, record) => {
	const dialog = document.getElementById(SAMPLE_TAG_DIALOG_ID);
	const title = dialog?.querySelector('.dosing-info-dialog__title');
	const body = dialog?.querySelector('[data-sample-tag-body]');
	if (!title || !body) return;
	title.textContent = tag.label;
	body.replaceChildren(createElement('p', 'sample-tag-info__about', tag.id === 'extra' && tag.mostlyOther
		? `${tag.about} There was even more of something else than of what it was sold as.` : tag.about));
	const addList = (heading, rows) => {
		if (!rows.length) return;
		const section = createElement('section', 'sample-tag-info__list');
		const list = createElement('ul');
		rows.forEach(([label, amount]) => {
			const item = createElement('li', '', label);
			if (amount) item.append(' ', createElement('span', '', amount));
			list.append(item);
		});
		section.append(createElement('h3', '', heading), list);
		body.append(section);
	};
	const rowsFor = (entries) => entries.map(({ label, amount }) => [label, amount || formatReportedDoses(
		(record.sampleDoses || []).filter((dose) => dose.substance && sameFoundSubstance(dose.substance, label)),
	)]);
	const unidentified = tag.unidentified ? [['Unidentified substance', '']] : [];
	if (tag.id === 'different' || tag.id === 'nothing') addList('Sold as', tag.soldAs.map((label) => [label, '']));
	if (tag.id === 'extra') {
		addList('Sold as', rowsFor(tag.asSold));
		addList('Also found', [...rowsFor(tag.other), ...unidentified]);
	} else addList(tag.id === 'different' ? 'Found' : 'In this sample', [...rowsFor(tag.found), ...unidentified]);
	if (record.sourceLabel) body.append(createElement('p', 'sample-tag-info__source', `Reported by ${record.sourceLabel}`));
};

const appendSampleTags = (parent, record) => {
	const tags = sampleTags(record);
	if (!tags.length) return;
	const row = createElement('div', 'live-sample-sheet__tags');
	tags.forEach((tag) => {
		const button = createElement('button', `sample-tag sample-tag--${tag.id}`);
		button.type = 'button';
		button.dataset.infoDialogOpen = SAMPLE_TAG_DIALOG_ID;
		button.setAttribute('aria-haspopup', 'dialog');
		button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SAMPLE_TAG_ICONS[tag.id]}</svg>`;
		button.append(createElement('span', '', tag.label));
		button.addEventListener('click', () => fillSampleTagDialog(tag, record));
		row.append(button);
	});
	parent.append(row);
};

// The sample that was open when its page was left. Back shows it as it was, without the network or an animation.
let leftSample = null;
const sheetScrollers = ({ body }) => [body, ...body.querySelectorAll('.live-sample-sheet__column')];
const sheetViewState = (controls) => ({
	open: [...controls.body.querySelectorAll('details')].map((details) => details.open),
	scroll: sheetScrollers(controls).map((element) => element.scrollTop),
});
const restoreSheetView = (controls, { open, scroll }) => {
	controls.body.querySelectorAll('details').forEach((details, index) => { details.open = Boolean(open[index]); });
	const restoreScroll = () => sheetScrollers(controls).forEach((element, index) => { element.scrollTop = scroll[index] || 0; });
	restoreScroll();
	// Opened rows fill in just after this, before the next frame.
	requestAnimationFrame(restoreScroll);
};

const createSheet = () => {
	const sheet = createElement('div', 'modal-overlay live-sample-sheet dosing-sheet-overlay dosing-sheet-overlay--full');
	sheet.hidden = true;
	sheet.setAttribute('role', 'dialog');
	sheet.setAttribute('aria-modal', 'true');
	sheet.setAttribute('aria-labelledby', 'live-sample-sheet-title');
	const backdrop = createElement('div', 'modal-backdrop dosing-sheet-backdrop');
	backdrop.dataset.liveSampleSheetBackdrop = '';
	const panel = createElement('div', 'modal-sheet live-sample-sheet__panel dosing-sheet-panel');
	const header = createElement('div', 'dosing-sheet-header');
	const heading = createElement('h2', 'dosing-sheet-title');
	heading.id = 'live-sample-sheet-title';
	const close = createElement('button', 'dosing-sheet-close');
	close.type = 'button';
	close.setAttribute('aria-label', 'Close sample details');
	close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M18 6 6 18M6 6l12 12" /></svg>';
	// Desktop: step to the neighbouring sample without closing the sheet.
	const recordNav = createElement('div', 'live-sample-sheet__record-nav');
	const navButton = (label, path) => {
		const button = createElement('button', 'live-sample-sheet__record-step');
		button.type = 'button';
		button.setAttribute('aria-label', label);
		button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="${path}" /></svg>`;
		return button;
	};
	const previousRecord = navButton('Previous sample', 'M15 6l-6 6 6 6');
	const nextRecord = navButton('Next sample', 'M9 6l6 6-6 6');
	recordNav.append(previousRecord, nextRecord);
	// Share: a link to this sample on the Samples page (/samples/?sample=code).
	const share = createElement('button', 'dosing-sheet-close live-sample-sheet__share');
	share.type = 'button';
	share.setAttribute('aria-label', 'Share this sample');
	share.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4" /></svg><span class="live-sample-sheet__share-note" aria-live="polite"></span>';
	const back = navButton('Back', 'M19 12H5m7-7-7 7 7 7');
	back.className = 'dosing-sheet-close live-sample-sheet__back';
	back.hidden = true;
	header.append(back, recordNav, heading, share, close);
	const body = createElement('div', 'modal-body live-sample-sheet__body');
	panel.append(header, body);
	sheet.append(backdrop, panel);
	document.body.append(sheet);
	const controls = { sheet, backdrop, close, heading, body, previousRecord, nextRecord, share, back, recordNav };
	share.addEventListener('click', () => void shareCurrentRecord(controls));
	previousRecord.addEventListener('click', () => stepRecordSheet(controls, -1));
	nextRecord.addEventListener('click', () => stepRecordSheet(controls, 1));
	return controls;
};

const shareCurrentRecord = async (controls) => {
	const info = controls.shareInfo;
	if (!info) return;
	const note = controls.share.querySelector('.live-sample-sheet__share-note');
	const result = await shareLink(info);
	if (!note || (result !== 'copied' && result !== 'failed')) return;
	note.textContent = result === 'copied' ? 'Link copied' : 'Couldn’t copy the link';
	window.clearTimeout(controls.shareNoteTimer);
	controls.shareNoteTimer = window.setTimeout(() => { note.textContent = ''; }, 2200);
};

const neighbourRecordCards = (controls) => {
	// Samples and Alerts sit side by side: only step through the tab that is open.
	const cards = Array.from(document.querySelectorAll('.live-sample-card[data-live-record-id], .sample-alert[data-live-record-id]'))
		.filter((card) => card.getClientRects().length && !card.closest('[data-samples-panel][aria-hidden="true"]')
			&& (card.matches('.sample-alert') || card.querySelector('.live-sample-card__hitarea')));
	const index = cards.findIndex((card) => card.dataset.liveRecordId === controls.currentRecordId);
	return index < 0 ? [null, null] : [cards[index - 1] || null, cards[index + 1] || null];
};

const syncRecordNav = (controls) => {
	const [previous, next] = neighbourRecordCards(controls);
	if (controls.previousRecord) controls.previousRecord.disabled = !previous;
	if (controls.nextRecord) controls.nextRecord.disabled = !next;
};

const stepRecordSheet = (controls, direction) => {
	const card = neighbourRecordCards(controls)[direction < 0 ? 0 : 1];
	if (!card) return;
	card.scrollIntoView({ block: 'nearest' });
	(card.querySelector('.live-sample-card__hitarea') || card).click();
	(direction < 0 ? controls.previousRecord : controls.nextRecord)?.focus();
};

const openRecordSheet = (controls, record, target, profile, apiBase, context, doseProfile = profile, doseTarget = target, availableStatsSubstances = null, instant = false) => {
	const { sheet, heading, body, close } = controls;
	const wasHidden = sheet.hidden;
	if (wasHidden) {
		controls.previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		controls.previousOverflow = document.body.style.overflow;
		controls.previousHtmlOverflow = document.documentElement.style.overflow;
	}
	controls.currentRecordId = record.id;
	controls.share.hidden = false;
	controls.recordNav.hidden = !controls.back.hidden;
	heading.textContent = sampleLabelFor(record, target);
	heading.title = heading.textContent;
	controls.shareCode = sampleShareCode(record.id);
	controls.shareInfo = {
		url: publicSiteUrl(`/samples/?sample=${controls.shareCode}`),
		title: heading.textContent,
		text: [`Drug-checking result from ${record.sourceLabel || 'a drug-checking service'}`, record.date ? formatDate(record.date) : ''].filter(Boolean).join(', '),
	};
	body.replaceChildren();
	const content = createElement('div', 'live-sample-sheet__content');
	const leftColumn = createElement('div', 'live-sample-sheet__column live-sample-sheet__column--left');
	const rightColumn = createElement('div', 'live-sample-sheet__column live-sample-sheet__column--right');
	if (controls.fromPhotoSearch) {
		rightColumn.append(createElement('p', 'ps-notice', 'This report is about a visually similar sample. Its contents and dose cannot be assumed for your pill.'));
	}
	content.append(leftColumn, rightColumn);
	body.append(content);
	appendRecordGallery(leftColumn, record, apiBase, target);
	if (pillPhotoFiles(record).length) {
		const similar = createElement('button', 'dosing-safety-combination-link dosely-surface-card live-sample-sheet__similar');
		similar.type = 'button';
		similar.append(createElement('span', '', 'Find similar samples'), createDosingActionArrow());
		similar.onclick = () => controls.showSimilar(record);
		leftColumn.append(similar);
	}

	const sourceLine = createElement('p', 'live-sample-sheet__source', record.sourceLabel);
	appendLink(sourceLine, record.sourceUrl, 'Open original source', 'live-sample-sheet__source-link');
	if (!isDesktopSampleSheet()) leftColumn.append(sourceLine);

	appendSampleTags(rightColumn, record);
	const danger = sampleDanger(record);
	if (danger) rightColumn.insertAdjacentHTML('beforeend', warningCardHtml({ label: danger.label, body: danger.text, tone: 'danger', className: 'live-sample-sheet__danger' }));

	appendSubstanceGroups(rightColumn, record, target, profile, context, doseProfile, doseTarget);
	appendSampleDetails(isDesktopSampleSheet() ? rightColumn : leftColumn, record);
	const statisticsLink = createSampleStatisticsLink(record, target, availableStatsSubstances);
	if (statisticsLink) rightColumn.append(statisticsLink);

	controls.closeTimer && window.clearTimeout(controls.closeTimer);
	sheet.hidden = false;
	document.documentElement.setAttribute('data-live-sample-open', '');
	window.__dosingSyncOverlayHistory?.();
	if (wasHidden) {
		document.body.style.overflow = 'hidden';
	}
	if (instant) {
		sheet.classList.add('is-instant', 'is-open');
		requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.remove('is-instant')));
	} else requestAnimationFrame(() => sheet.classList.add('is-open'));
	syncRecordNav(controls);
	if (!(document.activeElement === controls.previousRecord || document.activeElement === controls.nextRecord)) close.focus();
};

const closeSheet = (controls) => {
	const { sheet } = controls;
	if (sheet.hidden) return;
	closeSampleImageViewer();
	sheet.classList.remove('is-open');
	document.documentElement.removeAttribute('data-live-sample-open');
	document.body.style.overflow = controls.previousOverflow || '';
	document.documentElement.style.overflow = controls.previousHtmlOverflow || '';
	controls.closeTimer = window.setTimeout(() => { sheet.hidden = true; }, 300);
	controls.currentRecordId = '';
	controls.onClose?.();
	if (controls.previousFocus instanceof HTMLElement && document.contains(controls.previousFocus)) controls.previousFocus.focus();
};

export const cardSubstanceLabel = (record, target) => {
	const explicit = cleanSubstanceLabel(record.displaySubstance || '');
	if (/^multiple substances$/i.test(explicit)) return 'Multiple substances';
	const explicitParts = splitReportedSubstances(record.displaySubstance)
		.map(cleanSubstanceLabel)
		.filter((label) => label && !isPlaceholderSubstance(label));
	if (explicitParts.length > 1) return 'Multiple substances';
	if (explicit && !isPlaceholderSubstance(explicit)) return explicit;
	if (record.aggregate) return 'Multiple substances';
	const detected = Array.isArray(record.detectedSubstances) ? record.detectedSubstances.filter(Boolean) : [];
	const detectedTextParts = splitReportedSubstances(record.detectedText).map(cleanSubstanceLabel).filter(Boolean);
	const detectedLabels = Array.from(new Set([...detected, ...detectedTextParts].map(cleanSubstanceLabel).filter(Boolean)));
	const distinctDetected = detectedLabels.filter((label, index, all) => !all.some((other, otherIndex) => otherIndex < index && sameSubstance(other, label)));
	if (distinctDetected.length > 1) return 'Multiple substances';
	const fallback = distinctDetected[0] || record.doseSubstance || record.structureSubstance || target;
	return cleanSubstanceLabel(fallback) || 'Unknown substance';
};

const recordDoseSubstanceFor = (record, target) => {
	const quantified = doseEntriesForRecord(record)
		.filter((dose) => Number.isFinite(dose?.value) && isQuantifiedDoseUnit(dose?.unit));
	if (!quantified.length) return '';
	if (target) {
		const matching = quantified.find((dose) => dose.substance && sameSubstance(dose.substance, target));
		if (matching) return cleanSubstanceLabel(target);
	}
	const candidates = [
		...quantified.map((dose) => dose.substance),
		record.doseSubstance,
		...(Array.isArray(record.detectedSubstances) ? record.detectedSubstances : []),
		...splitReportedSubstances(record.detectedText),
		...(Array.isArray(record.claimedSubstances) ? record.claimedSubstances : []),
		...splitReportedSubstances(record.claimedText),
		target,
	];
	return candidates
		.map(cleanSubstanceLabel)
		.find((value) => value && !/^(?:unknown|unknown substance|multiple substances)$/i.test(value)) || '';
};

const statsTargetForRecord = (record, target) => {
	const requested = cleanSubstanceLabel(target);
	if (requested && !isPlaceholderSubstance(requested)) return requested;
	const cardLabel = cleanSubstanceLabel(cardSubstanceLabel(record, ''));
	return cardLabel && !isPlaceholderSubstance(cardLabel) ? cardLabel : '';
};

const readAvailableStatsSubstances = (root) => {
	try {
		const values = JSON.parse(root.dataset.liveStatsSubstances || '[]');
		return new Set((Array.isArray(values) ? values : []).map(sampleStatisticsSubstanceKey).filter(Boolean));
	} catch {
		return new Set();
	}
};

const createDosingActionArrow = () => {
	const svgNamespace = 'http://www.w3.org/2000/svg';
	const arrow = document.createElementNS(svgNamespace, 'svg');
	arrow.setAttribute('viewBox', '0 0 20 20');
	arrow.setAttribute('aria-hidden', 'true');
	const path = document.createElementNS(svgNamespace, 'path');
	path.setAttribute('d', 'M4 10h12M11 5l5 5-5 5');
	arrow.append(path);
	return arrow;
};

const createSampleStatisticsLink = (record, target, availableStatsSubstances) => {
	const statisticsTarget = cleanSubstanceLabel(statsTargetForRecord(record, target));
	const statisticsKey = sampleStatisticsSubstanceKey(statisticsTarget);
	if (!statisticsKey || !(availableStatsSubstances instanceof Set) || !availableStatsSubstances.has(statisticsKey)) return null;
	const url = new URL('/samples/', window.location.origin);
	url.searchParams.set('tab', 'stats');
	url.searchParams.set('substance', statisticsTarget);
	const link = createElement('a', 'dosing-safety-combination-link dosely-surface-card live-sample-sheet__stats-link');
	link.href = `${url.pathname}${url.search}`;
	// Full page load, so the Samples page reads the tab from the query string.
	link.setAttribute('data-astro-reload', '');
	link.append(createElement('span', '', `View statistics for ${statisticsTarget}`));
	link.append(createDosingActionArrow());
	return link;
};

/** What the card shows when there is no photo: the result itself. */
const appendRecordResult = (overlay, record, target) => {
	const found = foundSubstances(record).map((entry) => ({ label: cleanSubstanceLabel(entry.label) || entry.label, amount: amountOf(record, entry) }));
	const tags = matchingSampleTags(record);
	if (tags.includes('unidentified')) found.push({ label: 'Unidentified', amount: null });
	if (!found.length) found.push({ label: tags.includes('nothing') ? 'No active substance' : cardSubstanceLabel(record, target), amount: null });
	const list = createElement('div', 'live-sample-card__found');
	const shown = found.length > 3 ? 2 : 3;
	found.slice(0, shown).forEach(({ label, amount }) => {
		const row = createElement('div', 'live-sample-card__found-row');
		row.append(createElement('span', 'live-sample-card__found-name', label));
		if (amount) {
			const percentage = amount.unit === '%';
			row.append(createElement('span', percentage ? 'live-sample-card__found-amount' : 'live-sample-card__found-amount live-sample-card__dose-value', `${formatDoseNumber(amount.value)}${percentage ? '%' : ` ${amount.unit}`}`));
			if (percentage) {
				const bar = createElement('span', 'live-sample-card__found-bar');
				bar.style.setProperty('--share', `${Math.max(0, Math.min(100, amount.value))}%`);
				row.append(bar);
			}
		}
		list.append(row);
	});
	if (found.length > shown) list.append(createElement('span', 'live-sample-card__found-more', `+${found.length - shown} more`));
	overlay.append(list);

	const claimed = (record.claimedSubstances || []).map((label) => cleanSubstanceLabel(label) || label);
	const bottom = createElement('div', 'live-sample-card__result-bottom');
	if (claimed.length) bottom.append(createElement('span', `live-sample-card__sold${tags.includes('different') ? ' live-sample-card__sold--different' : ''}`, `Sold as ${claimed.join(', ')}`));
	const place = record.location || (record.date ? formatDate(record.date) : '');
	if (place) bottom.append(createElement('span', 'live-sample-card__location', place));
	overlay.append(bottom);
};

const renderRecord = (record, target, onOpen, profile, apiBase, doseTarget = target) => {
	const dose = dosePresentation(record, doseTarget, profile);
	const displayName = cardSubstanceLabel(record, target);
	const article = createElement('article', `live-sample-card${dose ? ` live-sample-card--dose-${dose.tier}` : ''}`);
	article.__dosingLiveRecord = record;
	article.__dosingLiveDoseTarget = doseTarget;
	article.__dosingLiveTarget = target;
	article.dataset.liveRecordId = record.id;
	article.dataset.sourceId = record.sourceId;
	article.setAttribute('aria-label', `${displayName}, ${recordKindLabel(record)}`);

	const visual = createElement('div', 'live-sample-card__visual');
	const overlay = createElement('div', 'live-sample-card__overlay');
	const showResult = () => {
		article.classList.add('live-sample-card--result');
		visual.querySelector('.live-sample-card__media')?.remove();
		overlay.replaceChildren();
		appendRecordResult(overlay, record, target);
	};
	const hasPhoto = imageCandidatesForRecord(record, apiBase, target || doseTarget, { useCardPreview: true }).some((candidate) => !candidate.isStructure);
	const mediaController = hasPhoto ? appendRecordMedia(visual, record, apiBase, true, target || doseTarget) : null;
	visual.addEventListener('sample-photo-missing', showResult, { once: true });
	const hitarea = createElement('button', 'live-sample-card__hitarea');
	hitarea.type = 'button';
	hitarea.setAttribute('aria-haspopup', 'dialog');
	if (mediaController?.hasAlternatePhoto) {
		hitarea.addEventListener('pointerenter', () => mediaController.showAlternate());
		hitarea.addEventListener('pointerleave', () => mediaController.resetPhoto());
		hitarea.addEventListener('focus', () => mediaController.showAlternate());
		hitarea.addEventListener('blur', () => mediaController.resetPhoto());
	}
	hitarea.setAttribute('aria-label', `Open details for ${displayName}`);
	hitarea.addEventListener('click', () => onOpen(record));
	visual.append(hitarea);

	if (!hasPhoto) {
		showResult();
		visual.append(overlay);
		article.append(visual);
		return article;
	}

	const top = createElement('div', 'live-sample-card__top');
	const titleLine = createElement('div', 'live-sample-card__title-line');
	if (dose) {
		titleLine.append(createElement('span', 'live-sample-card__title-name', displayName === 'Multiple substances' ? displayName : displayName.toUpperCase()));
		titleLine.append(createElement('span', 'live-sample-card__dose-value', dose.dose.replace(/\s+/g, '')));
	} else {
		titleLine.append(createElement('span', 'live-sample-card__title-name', displayName));
	}
	top.append(titleLine);
	overlay.append(top);

	const bottom = createElement('div', 'live-sample-card__bottom');
	if (record.location) bottom.append(createElement('span', 'live-sample-card__location', record.location));
	else if (record.date) bottom.append(createElement('span', 'live-sample-card__date', formatDate(record.date)));
	overlay.append(bottom);
	visual.append(overlay);
	article.append(visual);
	return article;
};

const updateCardDosePresentation = (article, record, target, profile, doseTarget = target) => {
	if (!(article instanceof HTMLElement) || !record) return;
	const dose = dosePresentation(record, doseTarget, profile);
	const displayName = cardSubstanceLabel(record, target);
	const doseClasses = Object.keys(DOSE_TIER_LABELS).map((tier) => `live-sample-card--dose-${tier}`);
	article.classList.remove(...doseClasses);
	if (dose) article.classList.add(`live-sample-card--dose-${dose.tier}`);
	article.__dosingLiveRecord = record;
	article.__dosingLiveDoseTarget = doseTarget;
	article.__dosingLiveTarget = target;
	if (article.classList.contains('live-sample-card--result')) return;
	const titleName = article.querySelector('.live-sample-card__title-name');
	if (titleName instanceof HTMLElement) titleName.textContent = displayName === 'Multiple substances' ? displayName : (dose ? displayName.toUpperCase() : displayName);
	const titleLine = article.querySelector('.live-sample-card__title-line');
	let doseValue = article.querySelector('.live-sample-card__dose-value');
	if (dose && titleLine instanceof HTMLElement) {
		if (!(doseValue instanceof HTMLElement)) {
			doseValue = createElement('span', 'live-sample-card__dose-value');
			titleLine.append(doseValue);
		}
		doseValue.textContent = dose.dose.replace(/\s+/g, '');
	} else if (doseValue instanceof HTMLElement) {
		doseValue.remove();
	}
};

export const bindLiveSamples = (shell) => {
	if (!(shell instanceof HTMLElement)) return;
	const root = shell.querySelector('[data-live-samples]');
	if (!(root instanceof HTMLElement) || root.dataset.bound === 'true') return;
	root.dataset.bound = 'true';
	// Remove these listeners when leaving the page, or each visit adds another set.
	const lifetime = new AbortController();
	const { signal } = lifetime;
	document.addEventListener('astro:before-swap', () => lifetime.abort(), { once: true });
	signal.addEventListener('abort', () => {
		releaseSampleObservers();
		renderMoreObserver?.disconnect();
		renderMoreObserver = null;
		// Stop the batch loader (each step checks the generation) and drop the records.
		loadGeneration += 1;
		records = [];
	}, { once: true });

	const isGlobalFeed = root.dataset.liveGlobal === 'true';
	const targetInput = shell.querySelector('[data-live-target]');
	const searchInAddress = () => ['q', 'substance'].map((key) => new URLSearchParams(window.location.search).get(key)?.trim()).find(Boolean) || '';
	const queryTarget = isGlobalFeed && typeof window !== 'undefined' ? searchInAddress() : '';
	const initialTarget = isGlobalFeed && targetInput instanceof HTMLInputElement
		? targetInput.value.trim() || queryTarget
		: queryTarget;
	if (isGlobalFeed && targetInput instanceof HTMLInputElement && !targetInput.value && initialTarget) {
		targetInput.value = initialTarget;
	}
	let target = root.dataset.liveSubstance || shell.dataset.dosingSlug || (isGlobalFeed ? initialTarget : 'substance');
	let searchAliases = [];
	try {
		const parsedAliases = JSON.parse(root.dataset.liveSubstanceAliases || '[]');
		if (Array.isArray(parsedAliases)) searchAliases = parsedAliases.filter((value) => typeof value === 'string' && value.trim());
	} catch {
		searchAliases = [];
	}
	const substanceContext = {
		summary: root.dataset.liveSubstanceSummary || '',
		classLabel: root.dataset.liveSubstanceClass || '',
	};
	const availableStatsSubstances = readAvailableStatsSubstances(root);
	const configuredApiBase = (root.dataset.liveApi || '').replace(/\/$/, '');
	const isTauriRuntime = Boolean(
		window.__TAURI_INTERNALS__
		|| window.location.protocol === 'tauri:'
		|| /(?:^|\.)tauri\.localhost$/i.test(window.location.hostname),
	);
	const isDevBuild = Boolean(import.meta.env?.DEV);
	const isLocalDevOrigin = isDevBuild
		&& ['http:', 'https:'].includes(window.location.protocol)
		&& /^(?:localhost|127(?:\.\d{1,3}){3}|::1|tauri\.localhost)$/i.test(window.location.hostname);
	// Dev windows use the same-origin proxy; packaged builds call the public API.
	const nativeApiBase = (!isLocalDevOrigin
		&& (window.Capacitor?.isNativePlatform?.() || isTauriRuntime)) ? 'https://fracton.me' : '';
	const apiBase = configuredApiBase || nativeApiBase;
	const endpoint = `${apiBase}/api/live-samples`;
	const status = root.querySelector('[data-live-status]');
	const progress = root.querySelector('[data-live-progress]');
	const progressLabel = root.querySelector('[data-live-progress-label]');
	const progressValue = root.querySelector('[data-live-progress-value]');
	const progressTrack = root.querySelector('[data-live-progress-track]');
	const progressFill = root.querySelector('[data-live-progress-fill]');
	const resultsEl = root.querySelector('[data-live-results]');
	const queryInput = root.querySelector('[data-live-query]');
	const refreshButton = root.querySelector('[data-live-refresh]');
	const filtersButton = root.querySelector('[data-live-filters]');
	const filtersCount = root.querySelector('[data-live-filters-count]');
	const filterChips = root.querySelector('[data-live-filter-chips]');
	const sheetControls = createSheet();
	const sourceDefinitions = [
		{ id: 'saferparty', label: 'Saferparty / DIZ Zurich' },
		{ id: 'drugchecking-berlin', label: 'Drugchecking Berlin' },
		{ id: 'druglab', label: 'Drug Lab France' },
		{ id: 'triptalks', label: 'TripTalks Graz' },
		{ id: 'checkit', label: 'checkit! Vienna' },
		{ id: 'energycontrol', label: 'Energy Control' },
		{ id: 'trimbos', label: 'Trimbos Red Alert' },
		{ id: 'knowyourstuff-pill-library', label: 'KnowYourStuffNZ' },
	];
	let records = [];
	let totalRecords = 0;
	let olderTotalKnown = false;
	let sourceOptions = sourceDefinitions;
	// Filters (lib/client/samples-filters.ts), starting from the saved default.
	let filters = loadDefaultFilters();
	// Sources the server was asked for; empty = all of them.
	let loadedSources = [];
	// Countries seen so far, with counts.
	const locationMap = new Map();
	const sourceCounts = new Map();
	const recordIds = new Set();
	let oldestLoadedTs = Infinity;
	let olderOffset = null;
	let olderDone = false;
	let loaded = false;
	let loading = false;
	let completedSources = 0;
	let failedSources = [];
	let loadGeneration = 0;
	let olderBatchesStarted = false;
	let olderBatchesLoading = false;
	let profile = doseProfileForShell(shell);
	const localDoseProfiles = new Map();
	const localProfileLoads = new Map();
	let lastRenderKey = '';
	// The first batch fills a few screens; more mount as you scroll.
	const CARD_RENDER_BATCH = 60;
	let renderedLimit = CARD_RENDER_BATCH;
	let renderedVisibleCount = 0;
	let renderMoreObserver = null;
	let renderMoreSentinel = null;
	let renderMoreQueued = false;
	let progressHideTimer = 0;
	let progressActive = false;
	const doseViewForRecord = (record) => {
		const doseTarget = isGlobalFeed ? recordDoseSubstanceFor(record, target) : target;
		const doseProfile = isGlobalFeed
			? localDoseProfiles.get(substanceKey(doseTarget)) || null
			: profile;
		return { doseTarget, doseProfile };
	};
	const syncViewportHeight = () => {
		requestAnimationFrame(() => {
			shell.__dosingSlidingTabsController?.syncViewportHeight?.();
		});
	};

	const setProgress = (value, message, kind = 'loading') => {
		if (!(progress instanceof HTMLElement)) return;
		const clamped = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
		progress.hidden = false;
		progress.dataset.state = kind;
		if (progressLabel instanceof HTMLElement && message) progressLabel.textContent = message;
		if (progressValue instanceof HTMLElement) progressValue.textContent = `${clamped}%`;
		if (progressFill instanceof HTMLElement) progressFill.style.transform = `scaleX(${clamped / 100})`;
		if (progressTrack instanceof HTMLElement) {
			progressTrack.setAttribute('aria-valuenow', String(clamped));
			if (message) progressTrack.setAttribute('aria-valuetext', message);
		}
	};

	const startProgress = (message = 'Loading live sample results…', initialValue = 0) => {
		if (progressHideTimer) window.clearTimeout(progressHideTimer);
		progressHideTimer = 0;
		progressActive = true;
		setProgress(initialValue, message, 'loading');
	};

	const finishProgress = (message = 'Cards ready · images load as you scroll') => {
		if (!progressActive) return;
		progressActive = false;
		setProgress(100, message, 'ready');
		if (progress instanceof HTMLElement) {
			progressHideTimer = window.setTimeout(() => {
				progressHideTimer = 0;
				if (!progressActive) progress.hidden = true;
			}, 720);
		}
	};

	const setStatus = (message, kind = '') => {
		if (!(status instanceof HTMLElement)) return;
		status.textContent = message;
		status.dataset.state = kind;
	};

	const syncPageTarget = () => {
		const heading = root.querySelector('[data-live-target-heading]');
		if (heading instanceof HTMLElement) heading.textContent = target ? `Tested samples for ${target}` : 'Latest tested samples';
	};

	const updateRenderedCard = (record) => {
		if (!(resultsEl instanceof HTMLElement) || !record) return;
		const card = Array.from(resultsEl.querySelectorAll('.live-sample-card'))
			.find((candidate) => candidate instanceof HTMLElement && candidate.dataset.liveRecordId === record.id);
		if (!(card instanceof HTMLElement)) return;
		const view = doseViewForRecord(record);
		updateCardDosePresentation(card, record, target, view.doseProfile, view.doseTarget);
	};

	const updateRenderedCardsForDose = (key) => {
		if (!(resultsEl instanceof HTMLElement) || !key) return;
		resultsEl.querySelectorAll('.live-sample-card').forEach((candidate) => {
			if (!(candidate instanceof HTMLElement) || substanceKey(candidate.__dosingLiveDoseTarget) !== key) return;
			const record = candidate.__dosingLiveRecord;
			if (!record) return;
			updateCardDosePresentation(candidate, record, target, localDoseProfiles.get(key) || null, candidate.__dosingLiveDoseTarget);
		});
	};

	const queueRenderMore = () => {
		if (renderedLimit >= renderedVisibleCount) {
			// Every loaded card is shown: fetch the next older page.
			if (loaded && !loading && needsOlderRecords()) loadOlderBatches();
			return;
		}
		if (renderMoreQueued) return;
		renderMoreQueued = true;
		const append = () => {
			renderMoreQueued = false;
			if (renderedLimit >= renderedVisibleCount) return;
			renderedLimit = Math.min(renderedLimit + CARD_RENDER_BATCH, renderedVisibleCount);
			render();
		};
		if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(append);
		else window.setTimeout(append, 0);
	};

	const observeRenderMore = (sentinel) => {
		if (!(sentinel instanceof HTMLElement) || sentinel.hidden) return;
		if (typeof window.IntersectionObserver === 'function') {
			if (!renderMoreObserver) {
				renderMoreObserver = new window.IntersectionObserver((entries) => {
					if (entries.some((entry) => entry.isIntersecting)) queueRenderMore();
				}, { rootMargin: '1200px 0px' });
			}
			renderMoreObserver.observe(sentinel);
			return;
		}
		if (!shell.__dosingRenderMoreScrollBound) {
			const onScroll = () => {
				if (!(renderMoreSentinel instanceof HTMLElement) || renderMoreSentinel.hidden) return;
				const sentinelRect = renderMoreSentinel.getBoundingClientRect();
				if (sentinelRect.top <= window.innerHeight + 1200) queueRenderMore();
			};
			shell.__dosingRenderMoreScrollBound = true;
			shell.__dosingRenderMoreScrollHandler = onScroll;
			window.addEventListener('scroll', onScroll, { passive: true, signal });
		}
	};

	const loadRecordDetail = async (record) => {
		if (record.sourceId !== 'druglab' || record.importState === 'complete' || record.__detailLoaded || record.__detailLoading || !record.sourceUrl) return;
		record.__detailLoading = true;
		try {
			const url = new URL('/api/live-sample-detail', apiBase || window.location.origin);
			url.searchParams.set('substance', target || record.doseSubstance || record.detectedText || record.claimedText || 'unknown');
			url.searchParams.set('url', record.sourceUrl);
			const response = await fetch(url.href, { headers: { Accept: 'application/json' } });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const payload = await response.json();
			if (!payload.record) throw new Error('Full result missing');
			Object.assign(record, payload.record, { __detailLoaded: true, __detailLoading: false });
			if (sheetControls.currentRecordId === record.id && !sheetControls.sheet.hidden) {
				const view = doseViewForRecord(record);
				openRecordSheet(sheetControls, record, target, profile, apiBase, substanceContext, view.doseProfile, view.doseTarget, availableStatsSubstances);
			}
			updateRenderedCard(record);
		} catch {
			record.__detailLoading = false;
		}
	};

	// On the Samples page the address bar follows the open sample, so it can be copied as a link.
	let openSampleCode = '';
	const setSampleParam = (code) => {
		openSampleCode = code;
		if (!isGlobalFeed) return;
		const url = new URL(window.location.href);
		if (code) url.searchParams.set('sample', code);
		else url.searchParams.delete('sample');
		if (url.href !== window.location.href) history.replaceState(history.state, '', url);
	};
	let returnToPhotoSearch;
	let leavingPage = false;
	const sampleTrail = [];
	let relatedRequest;
	const stopRelated = () => {
		relatedRequest?.abort();
		relatedRequest = null;
	};
	sheetControls.onClose = () => {
		stopRelated();
		sampleTrail.length = 0;
		sheetControls.back.hidden = true;
		sheetControls.fromPhotoSearch = false;
		// Keep ?sample= in the entry being left, so Back opens this sample again.
		if (!leavingPage) setSampleParam('');
		const resume = returnToPhotoSearch;
		returnToPhotoSearch = null;
		if (!signal.aborted) resume?.();
	};

	const openRecord = (record, instant = false) => {
		stopRelated();
		const view = doseViewForRecord(record);
		openRecordSheet(sheetControls, record, target, profile, apiBase, substanceContext, view.doseProfile, view.doseTarget, availableStatsSubstances, instant);
		sheetControls.record = record;
		setSampleParam(sheetControls.shareCode);
		void loadRecordDetail(record);
	};

	// Normalise each record once per target. Doing it on every render froze the page.
	let normalizedKey = '';
	let normalizedCache = new WeakMap();
	const searchTextCache = new WeakMap();
	const normalizedRecords = (list) => {
		const key = `${target}|${searchAliases.join('|')}`;
		if (key !== normalizedKey) {
			normalizedKey = key;
			normalizedCache = new WeakMap();
		}
		return list.map((record) => {
			if (record?.match) return record;
			let normalized = normalizedCache.get(record);
			if (!normalized) {
				normalized = normalizeLiveRecord(record, target, searchAliases);
				normalizedCache.set(record, normalized);
			}
			return normalized;
		});
	};
	const tagCache = new WeakMap();
	const tagsFor = (record) => {
		let tags = tagCache.get(record);
		if (!tags) {
			tags = matchingSampleTags(record);
			tagCache.set(record, tags);
		}
		return tags;
	};
	const photoCache = new WeakMap();
	const hasSourcePhoto = (record) => {
		let has = photoCache.get(record);
		if (has === undefined) {
			// A real sample photo stored with the record; drawings and structures don't count.
			has = record.imageType !== 'chemical-structure'
				&& record.imageType !== 'illustration'
				&& Boolean(record.imageLocalPath
					|| (Array.isArray(record.imageLocalSources) && record.imageLocalSources.length)
					|| (Array.isArray(record.imageAssets) && record.imageAssets.some((asset) => asset?.localPath)));
			photoCache.set(record, has);
		}
		return has;
	};
	const searchTextFor = (record) => {
		let text = searchTextCache.get(record);
		if (text === undefined) {
			text = normalizeText([
				record.title, record.location, record.sourceLabel, record.summary, record.description,
				record.claimedText, ...(record.claimedSubstances || []),
				record.detectedText, ...(record.detectedSubstances || []),
				record.physicalDescription, record.pillIdentifier, record.colour,
				...(record.tags || []),
				...(record.publishedDetails || []).flatMap((detail) => [detail.label, detail.value]),
			].filter(Boolean).join(' '));
			searchTextCache.set(record, text);
		}
		return text;
	};

	/** The loaded records that pass the search and `wanted`, leaving out one filter when asked. */
	const matchingRecords = (wanted, except = '') => {
		const query = normalizeText(queryInput instanceof HTMLInputElement ? queryInput.value : '');
		const tags = except === 'tags' ? [] : wanted.tags;
		const countries = except === 'locations' ? [] : wanted.locations;
		const sourceIds = except === 'sources' ? [] : wanted.sources;
		return filterLiveRecords(normalizedRecords(recordsInRange(records, resolveRange(wanted.range))), target, 'all', '', searchAliases)
			.filter((record) => searchTextMatches(searchTextFor(record), query)
				&& matchesLiveSampleForms(record, wanted.forms)
				&& (!tags.length || tagsFor(record).some((tag) => tags.includes(tag)))
				&& matchesLiveSampleCountry(record, countries)
				&& (!sourceIds.length || sourceIds.includes(record.sourceId))
				&& (!wanted.photosOnly || hasSourcePhoto(record)));
	};

	const render = () => {
		if (!(resultsEl instanceof HTMLElement)) return;
		const query = queryInput instanceof HTMLInputElement ? queryInput.value : '';
		const normalizedQuery = normalizeText(query);
		const visible = matchingRecords(filters);
		// Records arrive newest first; other orders sort the filtered list only.
		if (filters.sort === 'oldest') visible.reverse();
		else if (filters.sort === 'substance') visible.sort(compareBySubstance);
		// Photos only: also hide a card whose stored photo fails to load.
		resultsEl.classList.toggle('is-photos-only', filters.photosOnly);
		const byLetter = filters.sort === 'substance';
		const groupKeyFor = byLetter ? letterKeyForRecord : monthKeyForRecord;
		const renderedRecords = visible.slice(0, renderedLimit);
		const monthGroups = byLetter ? groupRecordsByLetter(renderedRecords) : groupRecordsByMonth(renderedRecords);
		const monthCounts = new Map();
		visible.forEach((record) => {
			const key = groupKeyFor(record);
			monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
		});
		monthGroups.forEach((group) => {
			group.totalCount = monthCounts.get(group.key) || group.records.length;
		});
		const displayedRecords = visible;
		renderedVisibleCount = visible.length;
		const waitingForOlderRecords = loaded && !olderBatchesStarted && needsOlderRecords();
		const renderKey = [
			target,
			loading ? 'loading' : 'loaded',
			olderBatchesLoading ? 'older-loading' : 'stable',
			JSON.stringify(filters),
			query,
			filters.sources.join('|'),
			visible.length,
			records.length,
			totalRecords,
			renderedLimit,
			renderedRecords.map((record) => `${record.id}:${record.contentHash || ''}`).join('|'),
		].join('::');
		if (renderKey === lastRenderKey) return;
		lastRenderKey = renderKey;
		hydrateGlobalDoseProfiles(renderedRecords);
		if (!visible.length) {
			// Older batches may still hold matches (e.g. Photos only on a sparse newest month).
			const stillLoading = loading || olderBatchesLoading || (isGlobalFeed && loaded && !olderBatchesStarted && !olderDone);
			const emptyMessage = stillLoading
				? 'Live sample records are loading…'
				: loaded
					? failedSources.length
						? 'The live Fracton sample dataset could not be reached.'
						: 'No original-source records match these filters.'
					: 'Open this tab to read the live sample dataset.';
			const existingEmpty = resultsEl.firstElementChild;
			if (!(existingEmpty instanceof HTMLElement) || !existingEmpty.classList.contains('dosing-empty') || resultsEl.childElementCount !== 1) {
				resultsEl.replaceChildren(createElement('p', 'dosing-empty', emptyMessage));
			} else {
				existingEmpty.textContent = emptyMessage;
			}
			if (progressActive && loaded && !loading && !olderBatchesLoading) {
				finishProgress('No matching sample results');
			}
		} else {
			let list = resultsEl.firstElementChild;
			if (!(list instanceof HTMLElement) || !list.classList.contains('live-sample-list')) {
				list = createElement('div', 'live-sample-list');
				resultsEl.replaceChildren(list);
			}
			let sentinel = Array.from(resultsEl.children).find((candidate) => candidate instanceof HTMLElement && candidate.dataset.liveRenderSentinel === 'true');
			if (!(sentinel instanceof HTMLElement)) {
				sentinel = createElement('div', 'live-sample-render-sentinel');
				sentinel.dataset.liveRenderSentinel = 'true';
				sentinel.setAttribute('aria-hidden', 'true');
				resultsEl.append(sentinel);
			}
			renderMoreSentinel = sentinel;
			sentinel.hidden = renderedRecords.length >= visible.length && !moreOnServer();
			if (!sentinel.hidden) observeRenderMore(sentinel);
			else renderMoreObserver?.unobserve(sentinel);
			const existingSections = new Map(Array.from(list.children)
				.filter((candidate) => candidate instanceof HTMLElement && candidate.dataset.liveMonthKey)
				.map((section) => [section.dataset.liveMonthKey, section]));
			const usedSections = new Set();
			let renderedCount = 0;
			const recordsProgress = olderBatchesLoading || waitingForOlderRecords;
			const progressStart = recordsProgress ? 8 : 18;
			const progressSpan = recordsProgress ? 86 : 78;
			monthGroups.forEach((group) => {
				let section = existingSections.get(group.key);
				if (!(section instanceof HTMLElement)) {
					section = createElement('section', 'live-sample-month');
					section.dataset.liveMonthKey = group.key;
					const heading = createElement('h3', 'live-sample-month__heading');
					heading.id = `live-sample-month-${group.key}`;
					section.setAttribute('aria-labelledby', heading.id);
					const label = createElement('span', 'live-sample-month__label');
					const count = createElement('span', 'live-sample-month__count');
					heading.append(label, count);
					section.append(heading, createElement('div', 'live-sample-month__grid'));
				}
				const heading = section.querySelector('.live-sample-month__heading');
				const headingLabel = section.querySelector('.live-sample-month__label');
				const headingCount = section.querySelector('.live-sample-month__count');
				if (headingLabel instanceof HTMLElement) headingLabel.textContent = group.label;
				else if (heading instanceof HTMLElement) heading.textContent = group.label;
				if (headingCount instanceof HTMLElement) {
					const totalCount = Number.isFinite(group.totalCount) ? group.totalCount : group.records.length;
					headingCount.textContent = `${totalCount.toLocaleString()} ${totalCount === 1 ? 'entry' : 'entries'}`;
					headingCount.setAttribute('aria-label', `${group.label}: ${totalCount.toLocaleString()} ${totalCount === 1 ? 'entry' : 'entries'}`);
				}
				const grid = section.querySelector('.live-sample-month__grid');
				if (!(grid instanceof HTMLElement)) return;
				const existingCards = new Map(Array.from(grid.children)
					.filter((candidate) => candidate instanceof HTMLElement && candidate.dataset.liveRecordId)
					.map((card) => [card.dataset.liveRecordId, card]));
				const usedRecords = new Set();
				let groupCardIndex = 0;
				group.records.forEach((record) => {
					let card = existingCards.get(record.id);
					const previousRecord = card?.__dosingLiveRecord;
					const reusable = card instanceof HTMLElement
						&& previousRecord
						&& card.__dosingLiveTarget === target
						&& (previousRecord === record || previousRecord.contentHash === record.contentHash);
					if (!reusable) {
						const view = doseViewForRecord(record);
						card = renderRecord(record, target, openRecord, view.doseProfile, apiBase, view.doseTarget);
				} else {
					card.__dosingLiveRecord = record;
				}
				const currentCard = grid.children[groupCardIndex];
				if (currentCard !== card) grid.insertBefore(card, currentCard || null);
				groupCardIndex += 1;
					usedRecords.add(record.id);
					renderedCount += 1;
					if (progressActive && !recordsProgress && !olderBatchesStarted) {
						const ratio = renderedCount / Math.max(renderedRecords.length, 1);
						setProgress(
							progressStart + (progressSpan * ratio),
							`${renderedCount} of ${renderedRecords.length} visible cards ready`,
						);
					}
				});
				list.append(section);
				Array.from(grid.children).forEach((card) => {
					if (card instanceof HTMLElement && !usedRecords.has(card.dataset.liveRecordId || '')) card.remove();
				});
				usedSections.add(group.key);
			});
			Array.from(list.children).forEach((section) => {
				if (section instanceof HTMLElement && !usedSections.has(section.dataset.liveMonthKey || '')) section.remove();
			});
			if (progressActive && recordsProgress) {
				const ratio = olderTotalKnown
					? records.length / Math.max(totalRecords, records.length, 1)
					: 0;
				const message = olderBatchesLoading
					? `${records.length}${olderTotalKnown ? ` of ${totalRecords}` : ''} records loaded`
					: `${records.length} recent records ready; loading older records`;
				setProgress(progressStart + (progressSpan * ratio), message);
			}
			if (progressActive && !loading && !olderBatchesLoading && !waitingForOlderRecords) finishProgress('Cards ready · images load as you scroll');
		}
		if (loading || olderBatchesLoading) {
			const warning = failedSources.length ? ` ${failedSources.join(', ')} unavailable.` : '';
			const progress = loading
				? 'Reading the live sample dataset.'
				: `Loading more live records${totalRecords ? ` (${records.length}/${totalRecords})` : ''}.`;
			const cardCount = renderedRecords.length < displayedRecords.length
				? `${renderedRecords.length} of ${displayedRecords.length} cards shown`
				: `${displayedRecords.length} record${displayedRecords.length === 1 ? '' : 's'} shown`;
			setStatus(
				`${cardCount} · ${progress}${warning}`,
				failedSources.length ? 'warning' : 'loading',
			);
		} else if (loaded) {
			const warning = failedSources.length ? ` ${failedSources.join(', ')} could not be reached.` : '';
			const cardCount = renderedRecords.length < displayedRecords.length
				? `Showing ${renderedRecords.length} of ${displayedRecords.length} original-source records`
				: `${displayedRecords.length}${moreOnServer() ? '+' : ''} original-source record${displayedRecords.length === 1 ? '' : 's'} shown`;
			setStatus(`${cardCount} · ${describeRange(filters.range)}.${warning}`, failedSources.length ? 'warning' : 'ready');
		}
		syncViewportHeight();
	};

	const ensureLocalDoseProfile = (label) => {
		const normalized = cleanSubstanceLabel(label);
		const key = substanceKey(normalized);
		if (!isGlobalFeed || !key || localDoseProfiles.has(key) || localProfileLoads.has(key)) return;
		const promise = localInfoForGroup({ label: normalized }, '', null, {})
			.then((info) => {
				localDoseProfiles.set(key, info?.profile || null);
				updateRenderedCardsForDose(key);
			})
			.catch(() => {})
			.finally(() => localProfileLoads.delete(key));
		localProfileLoads.set(key, promise);
	};

	const hydrateGlobalDoseProfiles = (sourceRecords) => {
		if (!isGlobalFeed) return;
		(sourceRecords || []).forEach((record) => ensureLocalDoseProfile(recordDoseSubstanceFor(record, target)));
	};

	/* Filters */
	// Countries with samples, most samples first.
	const locationOptions = () => Array.from(locationMap.entries())
		.sort((left, right) => right[1].count - left[1].count || left[1].label.localeCompare(right[1].label))
		.map(([value, entry]) => ({ value, label: entry.label }));
	// Sources with samples, most samples first.
	const sourceFilterOptions = () => sourceOptions
		// When only some sources were fetched, the others have no count yet but stay listed.
		.map((source) => ({ value: source.id, label: source.label, count: sourceCounts.has(source.id) ? sourceCounts.get(source.id) : undefined }))
		.filter((source) => source.count || loadedSources.length || !loaded)
		.sort((left, right) => (right.count || 0) - (left.count || 0));
	// While the filters are open, their own time range is loaded too, so its numbers are right.
	let filtersDraft = null;
	let refreshOpenFilters = null;
	const filterValues = {
		tags: tagsFor,
		locations: (record) => [sampleCountry(record).key],
		sources: (record) => [record.sourceId],
	};
	/** How many samples each option gives together with the other filters. 'pending' until all of them are loaded. */
	const filterCounts = (step, draft) => {
		filtersDraft = draft;
		if (loaded && !loading && needsOlderRecords()) loadOlderBatches();
		if (!loaded || loading || moreOnServer()) return 'pending';
		const counts = new Map();
		if (step === 'sources') sourceOptions.forEach(({ id }) => { if (!loadedSources.length || loadedSources.includes(id)) counts.set(id, 0); });
		// Only some sources were fetched, and the others were just ticked: they load on Apply.
		else if (loadedSources.length && (!draft.sources.length || draft.sources.some((id) => !loadedSources.includes(id)))) return counts;
		else (step === 'tags' ? SAMPLE_TAG_OPTIONS : locationOptions()).forEach(({ value }) => counts.set(value, 0));
		matchingRecords(draft, step).forEach((record) => filterValues[step](record).forEach((value) => counts.set(value, (counts.get(value) || 0) + 1)));
		return counts;
	};
	const earliestKnown = () => {
		// Before everything has loaded, the dataset starts in 2011.
		const oldest = olderDone && Number.isFinite(oldestLoadedTs) ? new Date(oldestLoadedTs).toISOString().slice(0, 10) : '2011-01-01';
		return oldest < '2011-01-01' ? oldest : '2011-01-01';
	};
	const syncFilterControls = () => {
		const chips = activeFilterSummary(filters, locationOptions(), sourceFilterOptions());
		if (filtersCount instanceof HTMLElement) {
			filtersCount.hidden = !chips.length;
			filtersCount.textContent = String(chips.length);
		}
		if (filtersButton instanceof HTMLElement) filtersButton.classList.toggle('has-filters', chips.length > 0);
		if (filterChips instanceof HTMLElement) {
			filterChips.hidden = !chips.length;
			filterChips.replaceChildren(...chips.map((chip) => {
				const button = createElement('button', 'dosing-live-sample-controls__chip', chip.label);
				button.type = 'button';
				button.dataset.liveFilterStep = chip.step;
				return button;
			}));
		}
	};
	const openFilters = async (step) => {
		filtersOpened = true;
		if (loaded && !loading && needsOlderRecords()) loadOlderBatches();
		const result = await openSamplesFilters({
			filters,
			locations: locationOptions,
			sources: sourceFilterOptions,
			counts: filterCounts,
			onUpdate: (refresh) => { refreshOpenFilters = refresh; },
			earliest: earliestKnown(),
			step,
		});
		filtersDraft = null;
		refreshOpenFilters = null;
		if (!result) return;
		if (result.saveDefault) saveDefaultFilters(result.filters);
		applyFilters(result.filters);
	};
	const applyFilters = (next) => {
		filters = next;
		syncFilterControls();
		// Asking the server for fewer sources saves a lot; widening needs a reload.
		const needsReload = isGlobalFeed && loadedSources.length > 0
			&& (!filters.sources.length || filters.sources.some((id) => !loadedSources.includes(id)));
		const narrowsLatest = isGlobalFeed && !loadedSources.length && filters.sources.length > 0 && !olderBatchesStarted;
		if (needsReload || narrowsLatest) {
			load(true);
			return;
		}
		renderedLimit = CARD_RENDER_BATCH;
		render();
		if (loaded && needsOlderRecords() && !olderBatchesLoading) loadOlderBatches();
	};
	filtersButton?.addEventListener('click', () => { void openFilters(); });
	filterChips?.addEventListener('click', (event) => {
		const chip = event.target instanceof Element ? event.target.closest('[data-live-filter-step]') : null;
		if (chip instanceof HTMLElement) void openFilters(chip.dataset.liveFilterStep);
	});

	/* Loading: newest month first, then older pages back to the start of the range.
	   Renders are throttled while loading. */
	const moreOnServer = () => {
		if (!isGlobalFeed || !loaded || olderDone) return false;
		return [filters, filtersDraft].some((wanted) => {
			if (!wanted) return false;
			const { from } = resolveRange(wanted.range);
			return from === null || oldestLoadedTs > from;
		});
	};
	// Sorting by oldest or substance, a text search and the filter counts need every record.
	let filtersOpened = false;
	const needsCompleteSet = () => filters.sort !== 'newest'
		|| filtersOpened
		|| Boolean(normalizeText(queryInput instanceof HTMLInputElement ? queryInput.value : ''));
	// Older pages load on demand: when the reader scrolls past the loaded cards
	// (or a filter leaves too few), not all 20,000+ records on every visit.
	const needsOlderRecords = () => moreOnServer()
		&& (needsCompleteSet() || renderedLimit >= renderedVisibleCount);
	const resetRecords = () => {
		records = [];
		recordIds.clear();
		locationMap.clear();
		sourceCounts.clear();
		oldestLoadedTs = Infinity;
		olderOffset = null;
		olderDone = false;
	};
	const mergeRecords = (page) => {
		let lastTs = records.length ? recordDayTs(records[records.length - 1]) : Infinity;
		let outOfOrder = false;
		for (const record of page || []) {
			if (!record?.id || recordIds.has(record.id)) continue;
			recordIds.add(record.id);
			const ts = recordDayTs(record);
			if (ts && ts > lastTs) outOfOrder = true;
			if (ts) {
				lastTs = ts;
				if (ts < oldestLoadedTs) oldestLoadedTs = ts;
			}
			records.push(record);
			const country = sampleCountry(record);
			const entry = locationMap.get(country.key);
			if (entry) entry.count += 1;
			else locationMap.set(country.key, { label: country.label, count: 1 });
			sourceCounts.set(record.sourceId, (sourceCounts.get(record.sourceId) || 0) + 1);
		}
		if (outOfOrder) records = sortLiveRecords(records);
	};
	let renderTimer = 0;
	const scheduleRender = () => {
		if (renderTimer) return;
		renderTimer = window.setTimeout(() => {
			renderTimer = 0;
			if (signal.aborted) return;
			if (window.requestIdleCallback) window.requestIdleCallback(() => render(), { timeout: 300 });
			else render();
		}, 350);
	};
	// Give taps, scrolling and image decodes the main thread between pages.
	const yieldToPage = () => new Promise((resolve) => {
		if (window.requestIdleCallback) window.requestIdleCallback(() => resolve(undefined), { timeout: 400 });
		else window.setTimeout(resolve, 30);
	});

	// The feed's first page is small so the first cards show quickly; the rest of
	// the newest batch follows in the background (see load()).
	const FIRST_PAGE_LIMIT = 120;
	const PAGE_LIMIT = 1000;
	const fetchLocalPage = async (scope, offset = 0, limit = PAGE_LIMIT) => {
		const url = new URL(endpoint, window.location.href);
		url.searchParams.set('substance', target);
		// Large pages, so the server index isn't rescanned many times.
		url.searchParams.set('limit', String(limit));
		url.searchParams.set('offset', String(offset));
		if (scope) url.searchParams.set('scope', scope);
		if (loadedSources.length) url.searchParams.set('sources', loadedSources.join(','));
		searchAliases.forEach((alias) => url.searchParams.append('alias', alias));
		const response = await fetch(url.href, { headers: { Accept: 'application/json' }, signal });
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const payload = await response.json();
		if (Array.isArray(payload.errors) && payload.errors.length) throw new Error(payload.errors.join(' '));
		return payload;
	};

	const load = (force = false) => {
		if ((loading || olderBatchesLoading) && !force) return;
		if (force) {
			loadGeneration += 1;
			loading = false;
			olderBatchesLoading = false;
		}
		if (loaded && !force) return;
		if (!isGlobalFeed && (!target.trim() || target === 'substance')) {
			setStatus('Enter a substance to read live sample records.', 'warning');
			return;
		}
		loading = true;
		loaded = false;
		renderedLimit = CARD_RENDER_BATCH;
		startProgress('Loading live sample results…');
		setProgress(8, 'Reading the live sample index…');
		olderBatchesStarted = false;
		olderTotalKnown = false;
		totalRecords = 0;
		completedSources = 0;
		failedSources = [];
		const generation = ++loadGeneration;
		loadedSources = isGlobalFeed ? [...filters.sources] : [];
		resetRecords();
		if (refreshButton instanceof HTMLButtonElement) refreshButton.disabled = true;
		render();

		void fetchLocalPage(isGlobalFeed ? 'latest' : '', 0, isGlobalFeed ? FIRST_PAGE_LIMIT : PAGE_LIMIT).then((payload) => {
			if (generation !== loadGeneration) return;
			mergeRecords(sortLiveRecords(Array.isArray(payload.results) ? payload.results : []));
			totalRecords = Number(payload.total) || records.length;
			sourceOptions = mergeLiveSourceOptions(sourceDefinitions, payload.sources);
			completedSources = sourceDefinitions.length;
			loading = false;
			loaded = true;
			// The substance feed (not global) returns everything in one go.
			if (!isGlobalFeed) olderDone = payload.nextOffset === null || payload.nextOffset === undefined;
			olderOffset = records.length;
			const restOfFirstBatch = isGlobalFeed && payload.nextOffset != null && records.length < PAGE_LIMIT;
			if (restOfFirstBatch) {
				// Show the first cards now, then fetch the rest of the newest batch as before.
				olderBatchesLoading = true;
				setProgress(16, 'Preparing the visible sample cards…');
				syncFilterControls();
				render();
				void fetchLocalPage('latest', payload.nextOffset, PAGE_LIMIT - records.length).then((rest) => {
					if (generation !== loadGeneration) return;
					mergeRecords(sortLiveRecords(Array.isArray(rest.results) ? rest.results : []));
					totalRecords = Number(rest.total) || totalRecords;
				}).catch(() => {}).finally(() => {
					if (generation !== loadGeneration) return;
					olderBatchesLoading = false;
					olderOffset = records.length;
					if (refreshButton instanceof HTMLButtonElement) refreshButton.disabled = false;
					syncFilterControls();
					render();
					if (needsOlderRecords()) loadOlderBatches();
				});
				return;
			}
			const willLoadOlder = isGlobalFeed && needsOlderRecords();
			setProgress(willLoadOlder ? 8 : 16, 'Preparing the visible sample cards…');
			if (refreshButton instanceof HTMLButtonElement) refreshButton.disabled = false;
			syncFilterControls();
			render();
			if (willLoadOlder) loadOlderBatches();
		}).catch(() => {
			if (generation !== loadGeneration) return;
			loading = false;
			loaded = true;
			failedSources = ['Live sample dataset'];
			if (refreshButton instanceof HTMLButtonElement) refreshButton.disabled = false;
			render();
		});
	};

	const loadOlderBatches = () => {
		if (olderBatchesLoading || loading || !loaded || !needsOlderRecords()) return;
		olderBatchesStarted = true;
		olderBatchesLoading = true;
		const currentProgress = progressActive && progressValue instanceof HTMLElement
			? Number.parseInt(progressValue.textContent || '', 10) || 0
			: 0;
		if (needsCompleteSet()) {
			startProgress('Loading older sample results…', currentProgress);
			setProgress(Math.max(8, currentProgress), 'Reading older live records…');
		}
		const generation = loadGeneration;
		if (refreshButton instanceof HTMLButtonElement) refreshButton.disabled = true;
		render();

		const run = async () => {
			// Continue from the newest page's cursor; stop once the range is covered.
			while (generation === loadGeneration && needsOlderRecords()) {
				const payload = await fetchLocalPage('all', olderOffset ?? records.length);
				if (generation !== loadGeneration) return;
				const page = Array.isArray(payload.results) ? payload.results : [];
				mergeRecords(page);
				// Normalise in small slices so taps and scrolling stay responsive.
				for (let start = 0; start < page.length; start += 200) {
					normalizedRecords(page.slice(start, start + 200));
					await (window.scheduler?.yield ? window.scheduler.yield() : new Promise((resolve) => window.setTimeout(resolve, 0)));
					if (generation !== loadGeneration) return;
				}
				const reportedTotal = Number(payload.total);
				if (Number.isFinite(reportedTotal)) {
					totalRecords = reportedTotal;
					olderTotalKnown = true;
				}
				if (payload.nextOffset !== null && Number.isFinite(Number(payload.nextOffset))) olderOffset = Number(payload.nextOffset);
				else olderDone = true;
				// Paging on demand: render now so the loop sees whether this page filled the list.
				if (needsCompleteSet()) scheduleRender();
				else render();
				await yieldToPage();
			}
		};

		void run().catch(() => {
			if (generation === loadGeneration) failedSources = ['Live sample dataset'];
		}).finally(() => {
			if (generation !== loadGeneration) return;
			olderBatchesLoading = false;
			if (refreshButton instanceof HTMLButtonElement) refreshButton.disabled = false;
			if (renderTimer) { window.clearTimeout(renderTimer); renderTimer = 0; }
			syncFilterControls();
			render();
			refreshOpenFilters?.();
		});
	};

	const close = () => closeSheet(sheetControls);
	const stepBack = () => {
		const step = sampleTrail.pop();
		if (!step) return close();
		sheetControls.back.hidden = !sampleTrail.length;
		step.restore();
	};
	const pushStep = restore => {
		sampleTrail.push({restore, history: window.__dosingPushOverlayHistoryStep?.()});
		sheetControls.back.hidden = false;
	};
	const requestBack = () => {
		if (sampleTrail.at(-1)?.history && window.__dosingRequestOverlayBack?.()) return;
		stepBack();
	};
	sheetControls.back.onclick = requestBack;
	sheetControls.close.addEventListener('click', close);
	sheetControls.backdrop.addEventListener('click', close);
	document.addEventListener('keydown', (event) => {
		if (event.key === 'Escape' && !sheetControls.sheet.hidden && !document.querySelector('dialog[open]')) {
			event.preventDefault();
			requestBack();
		}
	}, { signal });
	window.addEventListener('dosing:back-request', (event) => {
		if (sheetControls.sheet.hidden || event.defaultPrevented) return;
		event.preventDefault();
		stepBack();
	}, { signal });
	window.addEventListener('dosing:overlay-entry-restored', () => {
		if (openSampleCode) setSampleParam(openSampleCode);
	}, { signal });
	document.addEventListener('astro:before-swap', () => {
		leavingPage = true;
		leftSample = !sheetControls.sheet.hidden && sheetControls.currentRecordId && sheetControls.record
			? { code: sheetControls.shareCode, record: sheetControls.record, ...sheetViewState(sheetControls) }
			: null;
		if (!sheetControls.sheet.hidden) close();
		sheetControls.sheet.remove();
	}, { once: true });

	const readSample = async (code, requestSignal) => {
		const url = new URL(endpoint, window.location.href);
		url.searchParams.set('sample', code);
		const response = await fetch(url.href, { headers: { Accept: 'application/json' }, signal: requestSignal });
		if (response.status === 404) throw new Error('missing');
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const record = (await response.json())?.results?.[0];
		if (!record) throw new Error('missing');
		return normalizedRecords([record])[0];
	};

	// Use the report sheet itself so the gallery, search results and other
	// reports can be traversed without stacking dialogs over a photo search.
	const showRelated = async (record, saved = null) => {
		stopRelated();
		const session = relatedRequest = new AbortController();
		const {body, heading, share, recordNav, back} = sheetControls;
		sheetControls.currentRecordId = '';
		share.hidden = recordNav.hidden = true;
		const id = sampleShareCode(record.id);
		setSampleParam(id);
		heading.textContent = 'Similar samples';
		heading.title = heading.textContent;
		back.focus({preventScroll:true});
		const panel = createElement('div', 'live-sample-sheet__related');
		const label = createElement('h3', '', 'Similar to ' + record.title);
		const status = createElement('p', 'ps-status', 'Looking for similar samples…');
		status.setAttribute('role','status');
		const output = createElement('div','ps-results');
		panel.append(label, status, output);
		body.replaceChildren(panel);
		body.scrollTop = 0;
		try {
			const {findRelated,renderMatches} = await import('../lib/client/pill-results.js');
			if (session.signal.aborted) return;
			const matches = saved?.matches ?? await findRelated(apiBase,id,session.signal);
			if (session.signal.aborted) return;
			if (!matches?.length) {
				status.textContent = matches ? 'No close visual matches in the current index.'
					: 'This photo has no searchable outline in the current index.';
				return;
			}
			status.textContent = 'Based on appearance and reported names. Similar-looking pills can have different contents or doses.';
			let loading = false;
			const select = async (match,card) => {
				if (loading || session.signal.aborted) return;
				loading = true;
				card.setAttribute('aria-busy','true');
				try {
					const other = await readSample(match.id,session.signal);
					if (session.signal.aborted) return;
					const state = {matches, scroll:body.scrollTop, index:matches.findIndex(m=>m.record === match)};
					pushStep(() => showRelated(record,state));
					openRecord(other);
					body.scrollTop = 0;
				} catch {
					if (session.signal.aborted) return;
					status.textContent = 'Could not load this report. Check your connection and try again.';
					status.scrollIntoView({block:'nearest'});
				} finally {
					card.removeAttribute('aria-busy');
					loading = false;
				}
			};
			let observer = renderMatches(output,body,matches,apiBase,select);
			session.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
			if (!navigator.onLine) window.addEventListener('online',()=>{
				observer.disconnect();
				output.replaceChildren();
				observer = renderMatches(output,body,matches,apiBase,select);
			},{once:true,signal:session.signal});
			if (saved) {
				body.scrollTop = saved.scroll;
				output.children[saved.index]?.focus({preventScroll:true});
			}
		} catch {
			if (session.signal.aborted) return;
			status.textContent = 'Could not load the search index. Check your connection.';
			const retry = createElement('button','dosing-sheet-action dosing-sheet-action--secondary','Try again');
			retry.type = 'button';
			retry.onclick = () => showRelated(record);
			panel.append(retry);
		}
	};
	sheetControls.showSimilar = record => {
		const scroll = sheetControls.body.scrollTop;
		pushStep(() => {
			openRecord(record);
			sheetControls.body.scrollTop = scroll;
			sheetControls.body.querySelector('.live-sample-sheet__similar')?.focus({preventScroll:true});
		});
		void showRelated(record);
	};
	signal.addEventListener('abort',stopRelated,{once:true});

	const camera = shell.querySelector('[data-pill-camera]');
	camera?.addEventListener('click', async () => {
		camera.disabled = true;
		try {
			const { openPhotoSearch } = await import('../lib/client/pill-photo-search.js');
			if (!signal.aborted) openPhotoSearch({
				apiBase, signal, readSample,
				showRecord(record, resume) {
					returnToPhotoSearch = resume;
					sheetControls.fromPhotoSearch = true;
					openRecord(record);
				},
			});
		} catch {
			window.alert('Could not open photo search. Check your connection and try again.');
		} finally {
			camera.disabled = false;
		}
	}, { signal });

	const alertsPanel = isGlobalFeed ? shell.querySelector('[data-sample-alerts]') : null;
	if (alertsPanel) bindSampleAlerts({
		panel: alertsPanel,
		shell,
		signal,
		countryFor: sampleCountry,
		loadAlerts: async () => {
			const response = await fetch(`${endpoint}/alerts`, { headers: { Accept: 'application/json' }, signal });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return response.json();
		},
		photosFor: (record) => hasSourcePhoto(record)
			? imageCandidatesForRecord(record, apiBase, '', { useCardPreview: true }).filter((candidate) => !candidate.isStructure).map((candidate) => candidate.url)
			: [],
		openRecord: (record) => openRecord(normalizeLiveRecord(record, '', [])),
	});

	// A shared link (/samples/?sample=code) opens that sample straight away.
	const linkedSample = isGlobalFeed ? (new URLSearchParams(window.location.search).get('sample') || '').trim().toLowerCase() : '';
	if (linkedSample && linkedSample === leftSample?.code) {
		setSampleParam('');
		openRecord(leftSample.record, true);
		restoreSheetView(sheetControls, leftSample);
	} else if (linkedSample && isSampleShareCode(linkedSample)) {
		readSample(linkedSample,signal)
			.then(record => {
				if (signal.aborted) return;
				// The sheet gets its own history entry; the list underneath must not reopen it.
				setSampleParam('');
				openRecord(record);
			})
			.catch((error) => {
				if (signal.aborted) return;
				setSampleParam('');
				setStatus(error?.message === 'missing'
					? 'That shared sample is no longer in the results.'
					: 'Couldn’t open the shared sample. Check your connection and try again.', 'warning');
			});
	}

	queryInput?.addEventListener('input', () => {
		render();
		if (loaded && !loading && needsOlderRecords()) loadOlderBatches();
	});
	let targetSearchTimer = 0;
	let targetSearchGeneration = 0;
	const applyTargetSearch = async (typedTarget) => {
		const generation = ++targetSearchGeneration;
		// Keep the search in the address, so it is still there after Back. Not as ?substance=:
		// Stats reads that too, and a pill name has no statistics.
		if (isGlobalFeed && typedTarget !== searchInAddress()) {
			const url = new URL(window.location.href);
			url.searchParams.delete('substance');
			if (typedTarget) url.searchParams.set('q', typedTarget);
			else url.searchParams.delete('q');
			history.replaceState(history.state, '', url);
		}
		const resolved = isGlobalFeed
			? await resolveLocalSearchSubstance(typedTarget).catch(() => ({ target: typedTarget, aliases: [] }))
			: { target: typedTarget, aliases: [] };
		if (generation !== targetSearchGeneration) return;
		const nextTarget = resolved.target;
		if ((!nextTarget && !isGlobalFeed) || (nextTarget === target && loaded)) return;
		searchAliases = resolved.aliases;
		target = nextTarget;
		records = [];
		loaded = false;
		failedSources = [];
		syncPageTarget();
		load(true);
	};
	targetInput?.addEventListener('input', () => {
		if (!(targetInput instanceof HTMLInputElement)) return;
		if (targetSearchTimer) window.clearTimeout(targetSearchTimer);
		const nextTarget = targetInput.value.trim();
		targetSearchTimer = window.setTimeout(() => {
			targetSearchTimer = 0;
			void applyTargetSearch(nextTarget);
		}, 300);
	});
	refreshButton?.addEventListener('click', () => { load(true); });
	window.addEventListener('dosing:psychonautwiki-data-changed', () => {
		profile = doseProfileForShell(shell);
		if (!loaded) return;
		if (isGlobalFeed) {
			// Keep the current cards while dose data refreshes, so they don't blink.
			localDoseProfiles.clear();
			localProfileLoads.clear();
			hydrateGlobalDoseProfiles(recordsInRange(records, resolveRange(filters.range)).slice(0, renderedLimit));
		} else {
			resultsEl?.querySelectorAll('.live-sample-card').forEach((candidate) => {
				if (!(candidate instanceof HTMLElement) || !candidate.__dosingLiveRecord) return;
				updateRenderedCard(candidate.__dosingLiveRecord);
			});
		}
	}, { signal });
	if (isGlobalFeed && initialTarget) {
		// Same alias lookup as typing it.
		void applyTargetSearch(initialTarget);
	} else if (isGlobalFeed || shell.dataset.activeTab === 'samples') {
		void load();
	} else {
		render();
	}
	syncPageTarget();
	syncFilterControls();
};

const LIVE_SAMPLES_SELECTOR = '[data-live-samples]';

export const bindDeclaredLiveSamples = (root = document) => {
	const liveRoots = [];
	if (root instanceof HTMLElement && root.matches(LIVE_SAMPLES_SELECTOR)) liveRoots.push(root);
	if (typeof root.querySelectorAll === 'function') liveRoots.push(...root.querySelectorAll(LIVE_SAMPLES_SELECTOR));
	for (const liveRoot of new Set(liveRoots)) {
		const shell = liveRoot.closest('[data-dosing-generated-shell]');
		if (shell instanceof HTMLElement) bindLiveSamples(shell);
	}
};

export const installDeclaredLiveSamples = () => {
	const runtime = window;
	const bind = () => bindDeclaredLiveSamples(document);
	const install = () => {
		if (runtime.__dosingLiveSamplesInstalled) {
			bind();
			return;
		}
		runtime.__dosingLiveSamplesInstalled = true;
		document.addEventListener('astro:page-load', bind);
		bind();
	};
	const cleanup = runtime.__fractonDevServiceWorkerCleanup;
	if (cleanup && typeof cleanup.then === 'function') {
		void cleanup.then(install, install);
		return;
	}
	install();
};
