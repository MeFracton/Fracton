import { isDrugLabRemainder, normalizeSampleEvidence, sampleStatisticsSubstanceKey } from './sample-statistics.mjs';
import { sampleProvenance } from './sample-sources.mjs';
import { stripSampleSubstanceSalt } from './sample-substance-normalization.mjs';
import { drugLabImageKind } from './live-sample-image.mjs';

const NAME_ALIASES = {
	mdma: ['mdma', 'ecstasy', 'molly', 'xtc'],
	'2c-b': ['2c-b', '2cb'],
	'3-mmc': ['3-mmc', '3mmc'],
	'4-mmc': ['4-mmc', '4mmc', 'mephedrone'],
	'4-cmc': ['4-cmc', '4cmc'],
	'2-mmc': ['2-mmc', '2mmc'],
	'5-meo-dmt': ['5-meo-dmt', '5meodmt'],
};

const MONTHS = {
	jan: 1,
	january: 1,
	januar: 1,
	feb: 2,
	february: 2,
	februar: 2,
	mar: 3,
	march: 3,
	marz: 3,
	mrz: 3,
	maerz: 3,
	apr: 4,
	april: 4,
	may: 5,
	mai: 5,
	jun: 6,
	june: 6,
	juni: 6,
	jul: 7,
	july: 7,
	juli: 7,
	aug: 8,
	august: 8,
	sep: 9,
	sept: 9,
	september: 9,
	oct: 10,
	october: 10,
	okt: 10,
	oktober: 10,
	nov: 11,
	november: 11,
	dec: 12,
	december: 12,
	dez: 12,
	dezember: 12,
	dezmeber: 12,
};

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Short code for a sample's link (/samples/?sample=…). Record ids are long source URLs,
// so links use a 53-bit hash of the id instead (cyrb53); the server looks the code up.
// The browser and the gateway both use this, so it must never change.
export const sampleShareCode = (id) => {
	const text = String(id ?? '');
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let index = 0; index < text.length; index += 1) {
		const char = text.charCodeAt(index);
		h1 = Math.imul(h1 ^ char, 2654435761);
		h2 = Math.imul(h2 ^ char, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

export const isSampleShareCode = (value) => /^[0-9a-z]{1,12}$/.test(String(value ?? ''));

export const normalizeText = (value) => String(value ?? '')
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/&/g, ' and ')
	.replace(/[^a-z0-9]+/g, ' ')
	.trim();

// Search ignores separators, so "4MMC", "4-MMC" and "4 MMC" all find each other.
// Both arguments are already normalised with normalizeText.
export const searchTextMatches = (normalizedText, normalizedQuery) => !normalizedQuery
	|| normalizedText.includes(normalizedQuery)
	|| normalizedText.replace(/ /g, '').includes(normalizedQuery.replace(/ /g, ''));

// Drug Lab sometimes writes `4-MMC / Mephedrone`; that is one substance, not two.
export const canonicalSampleSubstanceLabel = (value) => stripSampleSubstanceSalt(String(value ?? '')
	.replace(/\b4[-\s]?MMC\s*\/\s*Mephedrone\b/giu, 'Mephedrone')
	.replace(/\bMephedrone\s*\/\s*4[-\s]?MMC\b/giu, 'Mephedrone')
	.replace(/\s{2,}/g, ' ')
	.trim());

export const targetAliases = (target, suppliedAliases = []) => {
	const key = normalizeText(target).replace(/\s+/g, '-');
	// Any name in a group finds the group: "Mephedrone" and "4MMC" both reach 4-MMC.
	const compactKey = key.replace(/-/g, '');
	const group = Object.entries(NAME_ALIASES)
		.find(([name, list]) => [name, ...list].some((alias) => alias.replace(/[^a-z0-9]/g, '') === compactKey));
	return Array.from(new Set([
		key,
		...(group ? [group[0], ...group[1]] : []),
		...(Array.isArray(suppliedAliases) ? suppliedAliases : []),
	].map(normalizeText).filter(Boolean)));
};

export const containsTarget = (value, target, suppliedAliases = []) => {
	const haystack = normalizeText(Array.isArray(value) ? value.join(' ') : value);
	if (!haystack) return false;
	return targetAliases(target, suppliedAliases).some((alias) => aliasPattern(alias).test(haystack));
};

// A whole-word match that ignores separators inside the name, so "4mmc",
// "4 mmc" (from "4-MMC") and "2c b" (from "2C-B") all match each other.
const aliasPatterns = new Map();
const aliasPattern = (alias) => {
	let pattern = aliasPatterns.get(alias);
	if (!pattern) {
		const body = Array.from(alias.replace(/ /g, '')).map(escapeRegExp).join(' ?');
		pattern = new RegExp(`(?:^| )${body}(?: |$)`, 'i');
		if (aliasPatterns.size > 2000) aliasPatterns.clear();
		aliasPatterns.set(alias, pattern);
	}
	return pattern;
};

// Substance lists from public drug-checking sources are often delivered as a
// single field even though punctuation or a conjunction separates independent
// reported substances. Split only at the top level: commas inside chemical
// names (`N,N-...`), decimal amounts (`128,6 mg`) and parenthesized names are
// part of the same value.
export const splitSubstanceText = (value) => {
	const source = String(value ?? '').trim();
	if (!source) return [];
	const punctuationParts = [];
	let current = '';
	let nesting = 0;
	const isProtectedComma = (index) => {
		if (nesting > 0) return true;
		const left = current.trimEnd();
		const right = source.slice(index + 1).trimStart();
		if (/\d$/.test(left) && /^\d/.test(right)) return true;
		// Preserve common comma-containing chemical names such as N,N-... .
		if (/\b[A-Za-z]\s*$/.test(left) && /^[A-Za-z]\s*[-']/u.test(right)) return true;
		return false;
	};
	for (let index = 0; index < source.length; index += 1) {
		const character = source[index];
		if ('([{'.includes(character)) nesting += 1;
		if (')]}'.includes(character)) nesting = Math.max(0, nesting - 1);
		const separator = character === ';' || character === '|'
			|| (character === ',' && !isProtectedComma(index));
		if (separator && nesting === 0) {
			if (current.trim()) punctuationParts.push(current.trim());
			current = '';
			continue;
		}
		current += character;
	}
	if (current.trim()) punctuationParts.push(current.trim());
	return punctuationParts.flatMap((part) => part
		.split(/\s+(?:and|und|et|mit|with)\s+(?!others?\b)|\s*[&+]\s*/giu)
		.map((item) => item.trim())
		.filter(Boolean));
};

export const uniqueStrings = (values) => Array.from(new Set((Array.isArray(values) ? values : [values])
	.flatMap((value) => String(value ?? '').split(/[;,|]/))
	.map((value) => value.trim())
	.filter(Boolean)));

const normalizedSubstance = (value) => canonicalSampleSubstanceLabel(value);
const normalizeSubstanceParts = (values) => Array.from(new Set((Array.isArray(values) ? values : [])
	.map(normalizedSubstance)
	.map((value) => value
		// Brackets are often part of the chemical name; only strip the ones used for notes.
		.replace(/^[\[\]{}]+|[\[\]{}]+$/g, '')
		.replace(/\s*:\s*$/g, '')
		.replace(/\s+(?:and|und|et)\s+others?\s*$/iu, '')
		.replace(/\s+(?:contaminated|unexpected|unbekannte?r?|synthese(?:nebenprodukte|verunreinigungen))\s*$/iu, '')
		.trim())
	.filter((value) => value && !/^(?:warning|none|no active substance|unknown(?: substance| substances)?|multiple substances|insoluble components|impurities|no result published|inert|inactive|and others?|others?|synthese(?:nebenprodukte|verunreinigungen))$/iu.test(value))));

const normalizedSubstanceList = (values) => normalizeSubstanceParts((Array.isArray(values) ? values : [])
	.flatMap((value) => splitSubstanceText(value)));

const normalizedDoseEntries = (values) => Array.from(new Set((Array.isArray(values) ? values : [])
	.map((dose) => {
		const value = finiteNumber(dose?.value);
		const unit = String(dose?.unit || '').trim();
		const substance = normalizedSubstance(dose?.substance);
		return value !== null && unit ? JSON.stringify({ value, unit, substance }) : '';
	})
	.filter(Boolean)))
	.map((dose) => JSON.parse(dose));

const drugLabCompositionDoseEntries = (value) => Array.from(String(value || '').matchAll(/(\d+(?:[.,]\d+)?)\s*%\s*([^%]+?)(?=(?:\s+\d+(?:[.,]\d+)?\s*%)|$)/giu))
	.filter((match) => !isDrugLabRemainder(match[2]))
	.map((match) => ({
		substance: normalizedSubstance(String(match[2] || '').trim()),
		value: Number(String(match[1]).replace(',', '.')),
		unit: '%',
	}))
	.filter((dose) => dose.substance && Number.isFinite(dose.value));

// Drug Lab detail text can hold amounts not given in a field ("LSD 65 μg").
const drugLabTextDoseEntries = (record, detectedSubstances) => {
	const entries = [];
	const pattern = /([\p{L}\p{N}][\p{L}\p{N}+/()'’.,\- ]{0,100}?)\s+(\d+(?:[.,]\d+)?)\s*(mg|ug|µg|μg)\b/giu;
	for (const text of [record?.description, record?.summary]) {
		for (const match of String(text || '').matchAll(pattern)) {
			const label = String(match[1] || '')
				.replace(/^(?:drug\s+lab\s+france\s+)?reported\s+/iu, '')
				.replace(/^(?:expected|unexpected)\s+substance(?:\(s\))?\s*:\s*/iu, '')
				.trim();
			const value = Number(String(match[2] || '').replace(',', '.'));
			const unit = String(match[3] || '').toLowerCase();
			const substance = detectedSubstances.find((candidate) => compactSubstanceKey(candidate) === compactSubstanceKey(label))
				|| (detectedSubstances.length === 1 ? detectedSubstances[0] : '');
			if (substance && Number.isFinite(value) && !entries.some((entry) => entry.substance === substance && entry.value === value && entry.unit === unit)) {
				entries.push({ substance, value, unit });
			}
		}
	}
	return entries;
};

export const isoDateFromText = (value) => {
	const raw = String(value ?? '').trim();
	if (!raw) return '';
	const numeric = raw.match(/\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(20\d{2})\b/);
	if (numeric) return `${numeric[3]}-${numeric[2].padStart(2, '0')}-${numeric[1].padStart(2, '0')}`;
	const written = raw.match(/\b(\d{1,2})(?:\s*\.\s*|\s+)([^\s\d.,]+)\s+(20\d{2})\b/u);
	if (written) {
		const monthKey = normalizeText(written[2]).replace(/\s/g, '');
		const month = MONTHS[monthKey] || 0;
		if (month) return `${written[3]}-${String(month).padStart(2, '0')}-${written[1].padStart(2, '0')}`;
	}
	const parsed = Date.parse(raw);
	return Number.isNaN(parsed) ? '' : new Date(parsed).toISOString().slice(0, 10);
};

export const inferMatch = (record, target, suppliedAliases = []) => {
	const claimedText = [record.claimedText, ...(record.claimedSubstances || [])].filter(Boolean).join(' ');
	const detectedText = [record.detectedText, ...(record.detectedSubstances || [])].filter(Boolean).join(' ');
	const bodyText = [record.title, record.summary, record.description].filter(Boolean).join(' ');
	const claimed = containsTarget(claimedText, target, suppliedAliases);
	const detected = containsTarget(detectedText, target, suppliedAliases);
	const contaminated = Boolean(record.contaminated)
		|| /\b(?:contaminat|adulterat|unexpected|unexpect|verunreinigt|falschdeklar|missold|instead of|rather than|instead|in addition to)\b/i.test(bodyText);
	return {
		claimed,
		detected,
		contaminated,
		mentions: claimed || detected || containsTarget(bodyText, target, suppliedAliases),
	};
};

const finiteNumber = (value) => {
	if (value === null || value === undefined || value === '') return null;
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
};

const substancePartsFromText = (value) => splitSubstanceText(value)
	.map((part) => String(part || '')
		.replace(/^\s*(?:the\s+)?(?:sample|result)\s+(?:contained|found|detected|reported)\s+/iu, '')
		.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|ug|µg|μg|%)(?:\b|$)[\s\S]*$/iu, '')
		.replace(/\s*:\s*(?:amount\s+not\s+determined|not\s+determined|not\s+supplied)\s*$/iu, '')
		.replace(/\s*:\s*$/g, '')
		.replace(/\s+(?:contaminated|unexpected|unbekannte?r?|synthese(?:nebenprodukte|verunreinigungen))\s*$/iu, '')
		.replace(/^[\[\]{}]+|[\[\]{}]+$/g, '')
		.trim())
	.filter(Boolean);

const reportedSubstancesFromText = (value) => {
	const text = String(value || '').trim();
	// Full sentences belong in the description, not in the substance groups.
	if (!text || /[.!?]\s/.test(text)) return [];
	return normalizeSubstanceParts(substancePartsFromText(text));
};

const evidenceSubstanceLabels = (evidence) => (Array.isArray(evidence?.detected) ? evidence.detected : [])
	.flatMap((entry) => entry?.label || entry?.substance || [])
	.filter(Boolean);

const compactSubstanceKey = (value) => normalizeText(value).replace(/[^a-z0-9]+/g, '');
const doseSubstanceLabel = (value, detectedSubstances) => detectedSubstances
	.find((candidate) => [candidate, ...candidate.split(/\s+\/\s+/u)].some((name) => compactSubstanceKey(name) === compactSubstanceKey(value)))
	|| normalizedSubstance(value);

const drugLabDetectedSubstancesFor = (record, evidence, existing) => {
	const titleParts = substancePartsFromText(record?.title);
	const detectedParts = substancePartsFromText(record?.detectedText);
	// Prefer the source's title when it holds a list or fixes a broken label.
	if (titleParts.length > 1) return normalizeSubstanceParts(titleParts);
	if (existing.length > 1) return existing;
	if (titleParts.length && !/^(?:warning|none|unknown(?: substance)?|no active substance)$/iu.test(titleParts[0])) return normalizeSubstanceParts(titleParts);
	if (existing.length) return existing;
	const evidenceLabels = normalizedSubstanceList(evidenceSubstanceLabels(evidence));
	if (evidenceLabels.length) return evidenceLabels;
	return normalizeSubstanceParts(detectedParts.length ? detectedParts : titleParts);
};

const rebuildDrugLabStatisticsEvidence = (record, initialEvidence, claimedSubstances, detectedSubstances, detectedText, sampleDoses) => {
	const fresh = normalizeSampleEvidence({
		...record,
		statisticsEvidence: null,
		claimedSubstances,
		detectedSubstances,
		detectedText,
		sampleDoses,
	});
	const remappedMeasurements = (Array.isArray(initialEvidence?.measurements) ? initialEvidence.measurements : [])
		.map((measurement) => {
			const compactMeasurement = compactSubstanceKey(measurement?.substance);
			const match = detectedSubstances.find((substance) => compactSubstanceKey(substance) === compactMeasurement);
			if (detectedSubstances.length && !match) return null;
			const substance = sampleStatisticsSubstanceKey(match || normalizedSubstance(measurement?.substance));
			return substance ? { ...measurement, substance } : null;
		})
		.filter(Boolean);
	const measurements = Array.from(new Map([...fresh.measurements, ...remappedMeasurements]
		.map((measurement) => [JSON.stringify([measurement.substance, measurement.value, measurement.unit, measurement.method]), measurement])).values());
	return { ...fresh, measurements };
};

export const normalizeLiveRecord = (record, target, suppliedAliases = []) => {
	const sourceId = String(record?.sourceId || 'unknown');
	const initialStatisticsEvidence = normalizeSampleEvidence(record);
	const initialClaimedSubstances = normalizedSubstanceList(record?.claimedSubstances);
	const initialDetectedSubstances = normalizedSubstanceList(record?.detectedSubstances);
	const claimedFromText = reportedSubstancesFromText(record?.claimedText);
	const detectedFromText = reportedSubstancesFromText(record?.detectedText);
	const textLooksStructured = (value) => /[,;|]|\s(?:and|und|et|mit|with)\s|\s*[&+]\s|:\s*(?:\d|amount|not\s+determined)/iu.test(String(value || ''));
	const claimedSubstances = claimedFromText.length > 1 && textLooksStructured(record?.claimedText)
		? claimedFromText
		: initialClaimedSubstances.length
			? initialClaimedSubstances
			: claimedFromText;
	const textDetectedIsRepair = detectedFromText.length > 1 || textLooksStructured(record?.detectedText);
	const detectedSubstances = sourceId === 'druglab'
		? drugLabDetectedSubstancesFor(record, initialStatisticsEvidence, initialDetectedSubstances)
		: detectedFromText.length && (!initialDetectedSubstances.length || textDetectedIsRepair)
			? detectedFromText
			: initialDetectedSubstances.length
				? initialDetectedSubstances
				: normalizedSubstanceList(evidenceSubstanceLabels(initialStatisticsEvidence));
	const normalizedSampleDoses = normalizedDoseEntries([
		...(Array.isArray(record?.sampleDoses) ? record.sampleDoses : []),
		...(sourceId === 'druglab' ? drugLabTextDoseEntries(record, detectedSubstances) : []),
	]);
	const normalizedDetectedText = sourceId === 'druglab' && detectedSubstances.length > 1
		? detectedSubstances.join(', ')
		: String(record?.detectedText || '').trim();
	const statisticsEvidence = sourceId === 'druglab'
		? rebuildDrugLabStatisticsEvidence(record, initialStatisticsEvidence, claimedSubstances, detectedSubstances, normalizedDetectedText, normalizedSampleDoses)
		: initialStatisticsEvidence;
	const compositionMeasurements = sourceId === 'druglab'
		? [...(Array.isArray(statisticsEvidence?.measurements) ? statisticsEvidence.measurements : []), ...drugLabCompositionDoseEntries(record?.composition)]
			.map((dose) => ({
				value: dose?.value,
				unit: dose?.unit || '%',
				substance: doseSubstanceLabel(dose?.substance, detectedSubstances),
			}))
		: [];
	const sampleDoses = normalizedDoseEntries([...normalizedSampleDoses, ...compositionMeasurements]);
	const rawImageType = String(record?.imageType || (record?.imageUrl ? 'photo' : 'none')).trim();
	const rawImageContext = [record?.imageAlt, record?.summary, record?.description].filter(Boolean).join(' ');
	const rawImageSources = Array.from(new Set((Array.isArray(record?.imageSources) ? record.imageSources : [])
		.map((value) => String(value || '').trim())
		.filter(Boolean)));
	const rawImageOriginalSources = Array.from(new Set((Array.isArray(record?.imageOriginalSources) ? record.imageOriginalSources : [])
		.map((value) => String(value || '').trim())
		.filter(Boolean)));
	const rawImageLocalSources = Array.from(new Set((Array.isArray(record?.imageLocalSources) ? record.imageLocalSources : [])
		.map((value) => String(value || '').trim())
		.filter(Boolean)));
	const imageSourceCandidates = Array.from(new Set([...rawImageSources, ...rawImageOriginalSources]));
	const isLocalImagePath = (value) => /^\/live-samples\/images\//i.test(String(value || '').trim());
	const explicitImageExcludedSources = Array.from(new Set((Array.isArray(record?.imageExcludedSources) ? record.imageExcludedSources : [])
		.map((value) => String(value || '').trim())
		.filter(Boolean)));
	const imageClassificationSources = rawImageSources.map((value, index) => isLocalImagePath(value)
		? ''
		: drugLabImageKind(value, rawImageContext) ? value : rawImageOriginalSources[index] || value);
	const imageExcludedSources = sourceId === 'druglab'
		? Array.from(new Set([
			...explicitImageExcludedSources,
			...imageSourceCandidates.filter((value) => drugLabImageKind(value, rawImageContext) === 'illustration'),
		]))
		: [];
	const imageSources = sourceId === 'druglab'
		? rawImageSources.filter((value, index) => isLocalImagePath(value)
			|| (!imageExcludedSources.includes(imageClassificationSources[index])
				&& drugLabImageKind(imageClassificationSources[index], rawImageContext) !== 'illustration'))
		: rawImageSources;
	const imageWasExcluded = rawImageType === 'illustration' || (sourceId === 'druglab' && imageExcludedSources.length && !imageSources.length);
	const imageLocalSources = imageWasExcluded
		? []
		: rawImageLocalSources.filter((_, index) => !imageExcludedSources.includes(imageClassificationSources[index]));
	const drugLabSourceImageType = sourceId === 'druglab'
		? imageSources.map((value) => drugLabImageKind(value, rawImageContext)).find((kind) => kind === 'chemical-structure' || kind === 'photo') || ''
		: '';
	const imageType = imageWasExcluded
		? 'none'
		: sourceId === 'druglab' && drugLabSourceImageType === 'chemical-structure'
			? 'chemical-structure'
			: sourceId === 'druglab' && rawImageType === 'none' && imageSources.length
				? 'photo'
				: rawImageType;
	const displaySubstance = sourceId === 'druglab' && detectedSubstances.length > 1
		? 'Multiple substances'
		: canonicalSampleSubstanceLabel(String(record?.displaySubstance || ''));
	const normalized = {
		provenance: sampleProvenance(record),
		statisticsOnly: Boolean(record?.statisticsOnly),
		statisticsEvidence,
		// Preserve source-specific structured metadata without converting strip
		// positives or major/minor labels into quantitative measurements.
		physicalDescription: String(record?.physicalDescription || ''),
		pillIdentifier: String(record?.pillIdentifier || '').trim(),
		pillWeightMg: finiteNumber(record?.pillWeightMg),
		estimatedDoseText: String(record?.estimatedDoseText || '').trim(),
		tags: uniqueStrings(record?.tags || []),
		publishedDetails: Array.isArray(record?.publishedDetails) ? record.publishedDetails.map((detail) => ({
			label: String(detail?.label || '').trim(),
			value: String(detail?.value || '').trim(),
		})).filter((detail) => detail.label && detail.value) : [],
		packageLabel: String(record?.packageLabel || ''),
		colour: String(record?.colour || ''),
		// What the server read from the photo of a pill (pill-looks.mjs).
		...(record?.photoColours ? { photoColours: String(record.photoColours) } : {}),
		...(record?.pillLogo ? { pillLogo: String(record.pillLogo) } : {}),
		...(record?.pillNumber ? { pillNumber: Number(record.pillNumber) } : {}),
		postcode: String(record?.postcode || ''),
		consumptionMethod: String(record?.consumptionMethod || ''),
		testStrips: Array.isArray(record?.testStrips) ? record.testStrips.map(({ substance, result }) => ({ substance: normalizedSubstance(substance), result: String(result || '') })) : [],
		majorSubstances: normalizedSubstanceList(record?.majorSubstances),
		minorSubstances: normalizedSubstanceList(record?.minorSubstances),
		id: String(record?.id || record?.url || `${record?.sourceId || 'source'}:${record?.title || 'record'}:${record?.date || ''}`),
		sourceId: String(record?.sourceId || 'unknown'),
		sourceRecordId: String(record?.sourceRecordId || '').trim(),
		sourceLabel: String(record?.sourceLabel || record?.sourceId || 'Original source'),
		sourceUrl: String(record?.sourceUrl || ''),
		sourceUpdatedAt: String(record?.sourceUpdatedAt || '').trim(),
		firstSeenAt: String(record?.firstSeenAt || '').trim(),
		lastCheckedAt: String(record?.lastCheckedAt || '').trim(),
		contentHash: String(record?.contentHash || '').trim(),
		importState: String(record?.importState || '').trim(),
		imageImportState: String(record?.imageImportState || '').trim(),
		imageImportError: String(record?.imageImportError || '').trim(),
		title: canonicalSampleSubstanceLabel(String(record?.title || 'Untitled result')),
		displaySubstance,
		kind: String(record?.kind || 'sample'),
		date: isoDateFromText(record?.date) || String(record?.date || ''),
		location: String(record?.location || '').trim(),
		form: String(record?.form || '').trim(),
		analysisMethod: String(record?.analysisMethod || '').trim(),
		claimedText: String(record?.claimedText || '').trim(),
		detectedText: normalizedDetectedText,
		claimedSubstances,
		detectedSubstances,
		imageUrl: imageWasExcluded ? '' : String(record?.imageUrl || '').trim(),
		imageOriginalUrl: String(record?.imageOriginalUrl || '').trim(),
		imageExcludedSources,
		imageOriginalSources: Array.from(new Set((Array.isArray(record?.imageOriginalSources) ? record.imageOriginalSources : [])
			.map((value) => String(value || '').trim())
			.filter(Boolean))),
		imageSourceIds: Array.from(new Set((Array.isArray(record?.imageSourceIds) ? record.imageSourceIds : [])
			.map((value) => String(value || '').trim())
			.filter(Boolean))),
		imageLocalPath: imageWasExcluded ? '' : String(record?.imageLocalPath || '').trim(),
		imageLocalSources,
		imageAssets: imageWasExcluded ? [] : Array.isArray(record?.imageAssets) ? record.imageAssets.map((asset) => ({
			originalUrl: String(asset?.originalUrl || '').trim(),
			sourceAssetId: String(asset?.sourceAssetId || '').trim(),
			localPath: String(asset?.localPath || '').trim(),
			contentHash: String(asset?.contentHash || '').trim(),
			contentType: String(asset?.contentType || '').trim(),
			bytes: finiteNumber(asset?.bytes),
			etag: String(asset?.etag || '').trim(),
			lastModified: String(asset?.lastModified || '').trim(),
			checkedAt: String(asset?.checkedAt || '').trim(),
		})).filter((asset) => asset.originalUrl && asset.localPath
			&& (sourceId !== 'druglab' || drugLabImageKind(asset.originalUrl, rawImageContext) !== 'illustration')) : [],
		imageAlt: String(record?.imageAlt || record?.title || 'Tested sample').trim(),
		imageType,
		imageLayout: String(record?.imageLayout || '').trim(),
		chemicalStructureUrl: String(record?.chemicalStructureUrl || '').trim(),
		structureSubstance: String(record?.structureSubstance || '').trim(),
		documentUrl: String(record?.documentUrl || '').trim(),
		documentPage: finiteNumber(record?.documentPage),
		pdfImagePage: finiteNumber(record?.pdfImagePage),
		pdfImageIndex: finiteNumber(record?.pdfImageIndex),
		imageSources: imageWasExcluded ? [] : imageSources,
		sampleDose: finiteNumber(record?.sampleDose),
		sampleDoseUnit: String(record?.sampleDoseUnit || '').trim(),
		doseSubstance: normalizedSubstance(record?.doseSubstance),
		composition: String(record?.composition || '').trim(),
		sampleDoses,
		aggregate: Boolean(record?.aggregate),
		summary: String(record?.summary || '').trim(),
		description: String(record?.description || '').trim(),
		contaminated: Boolean(record?.contaminated),
	};
	normalized.match = inferMatch(normalized, target, suppliedAliases);
	// Saferparty returns photos as base64; keep them for the importer without storing them in records.
	if (Array.isArray(record?.embeddedImages) && record.embeddedImages.length) {
		Object.defineProperty(normalized, 'embeddedImages', {
			value: record.embeddedImages,
			enumerable: false,
			configurable: true,
		});
	}
	return normalized;
};

export const filterLiveRecords = (records, target, mode = 'all', query = '', suppliedAliases = []) => {
	const normalizedQuery = normalizeText(query);
	return (Array.isArray(records) ? records : [])
		// The gateway keeps a normalised base record and only computes the target match here.
		.map((record) => record?.match || record?.__normalizedLiveRecord ? record : normalizeLiveRecord(record, target, suppliedAliases))
		.filter((record) => {
			const match = record.match || inferMatch(record, target, suppliedAliases);
			const globalFeed = !normalizeText(target);
			const hasClaimed = Boolean(record.claimedText || record.claimedSubstances?.length);
			const hasDetected = Boolean(record.detectedText || record.detectedSubstances?.length);
			if (mode === 'all' && !globalFeed && !match.mentions) return false;
			if (mode === 'claimed' && !(globalFeed ? hasClaimed : match.claimed)) return false;
			if (mode === 'detected' && !(globalFeed ? hasDetected : match.detected)) return false;
			if (mode === 'contaminated' && !(match.contaminated && (globalFeed || match.mentions))) return false;
			if (!normalizedQuery) return true;
			return searchTextMatches(normalizeText([
				record.title,
				record.location,
				record.sourceLabel,
				record.summary,
				record.description,
				record.claimedText,
				...(record.claimedSubstances || []),
				record.detectedText,
				...(record.detectedSubstances || []),
				record.physicalDescription,
				record.pillIdentifier,
				record.colour,
				...(record.tags || []),
				...(record.publishedDetails || []).flatMap((detail) => [detail.label, detail.value]),
			].filter(Boolean).join(' ')), normalizedQuery);
		});
};

export const sortLiveRecords = (records) => [...(records || [])].sort((a, b) => {
	const aDate = a?.date ? Date.parse(a.date) : 0;
	const bDate = b?.date ? Date.parse(b.date) : 0;
	return (Number.isNaN(bDate) ? 0 : bDate) - (Number.isNaN(aDate) ? 0 : aDate);
});
