const PLACEHOLDER_LABEL = /^(?:none|no active substance|unknown|unknown substance|multiple substances|no psychoactive substance|inert|inactive|and others?)$/i;
const INERT_LABEL = /^(?:inert|inactive|excipients?|unknown(?: substance)?|no active substance|none|and others?)$/i;
const NUMERIC_ONLY_LABEL = /^\d+(?:[.,]\d+)?$/;

import { SAMPLE_SOURCE_CONFIG, sampleProvenance, deduplicateSampleRecords, effectiveSampleSource } from './sample-sources.mjs';
import { stripSampleSubstanceSalt, stripSampleSubstanceSaltKey } from './sample-substance-normalization.mjs';
export const SAMPLE_STATISTICS_SOURCE_CONFIG = SAMPLE_SOURCE_CONFIG;

export const SAMPLE_STATISTICS_RANGE_CONFIG = Object.freeze({
	'6m': Object.freeze({ label: '6 months', days: 183 }),
	'1y': Object.freeze({ label: '1 year', days: 365 }),
	'2y': Object.freeze({ label: '2 years', days: 730 }),
	'3y': Object.freeze({ label: '3 years', days: 1095 }),
	all: Object.freeze({ label: 'All available', days: null }),
});

export const DEFAULT_SAMPLE_STATISTICS_RANGE = '1y';

const KNOWN_LABELS = {
	mdma: 'MDMA',
	ecstasy: 'MDMA',
	molly: 'MDMA',
	xtc: 'MDMA',
	'2cb': '2C-B',
	'3mmc': '3-MMC',
	'4mmc': 'Mephedrone',
	mephedrone: 'Mephedrone',
	'4mmcmephedrone': 'Mephedrone',
	'4cmc': '4-CMC',
	'4bmc': '4-BMC',
	'2mmc': '2-MMC',
	'5meodmt': '5-MeO-DMT',
	cocaine: 'Cocaine',
	caffeine: 'Caffeine',
	ketamine: 'Ketamine',
	amphetamine: 'Amphetamine',
	amphetaminesulfate: 'Amphetamine',
	methamphetamine: 'Methamphetamine',
	ghb: 'GHB',
	gbl: 'GBL',
	lsd: 'LSD',
};

const finiteNumber = (value) => {
	if (value === null || value === undefined || value === '') return null;
	const number = Number(String(value).replace(',', '.'));
	return Number.isFinite(number) ? number : null;
};

const normalizedUnit = (value) => String(value || '')
	.replace(/\u00c2?\u00b5/gu, 'u')
	.replace(/\u03bc/gu, 'u')
	.replace(/\u00c2/gu, '')
	.trim()
	.toLowerCase();

const cleanLabel = (value) => stripSampleSubstanceSalt(String(value ?? '')
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.replace(/\s+/g, ' ')
	.replace(/^\s*[:\-–—]+\s*/, '')
	.replace(/\s*[,;]+\s*$/, '')
	.replace(/\b(?:amount not determined|not determined)\b.*$/i, '')
	.replace(/\s+(?:and others?|and inert|inert|inactive)\s*$/i, ''))
	.trim();

const keyFromCleanLabel = (value) => {
	const rawKey = stripSampleSubstanceSaltKey(cleanLabel(value)
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, ''));
	if (!rawKey || PLACEHOLDER_LABEL.test(cleanLabel(value))) return '';
	return Object.hasOwn(KNOWN_LABELS, rawKey)
		? rawKey === 'ecstasy' || rawKey === 'molly' || rawKey === 'xtc' ? 'mdma' : rawKey === '4mmc' || rawKey === 'mephedrone' || rawKey === '4mmcmephedrone' ? 'mephedrone' : rawKey
		: rawKey;
};

const canonicalLabel = (value) => {
	const cleaned = cleanLabel(value);
	const key = keyFromCleanLabel(cleaned);
	return KNOWN_LABELS[key] || cleaned;
};

export const sampleStatisticsSubstanceKey = (value) => {
	const key = keyFromCleanLabel(value);
	if (!key) return '';
	if (['4bmcbrephedrone', 'brephedrone'].includes(key)) return '4bmc';
	if (['mdmaecstasy', 'mdmaxtc'].includes(key)) return 'mdma';
	if (['diacetylmorphin', 'diacetylmorphine'].includes(key)) return 'heroin';
	if (key === 'ecstasy' || key === 'molly' || key === 'xtc' || key === 'mdma') return 'mdma';
	if (key === '4mmc' || key === 'mephedrone' || key === '4mmcmephedrone') return 'mephedrone';
	return key;
};

const targetKeys = (value) => {
	const key = sampleStatisticsSubstanceKey(value);
	const aliases = {
		mdma: ['ecstasy', 'molly', 'xtc'],
		'mephedrone': ['4mmc'],
		'2cb': ['2c-b'],
		'3mmc': ['3-mmc'],
		'4cmc': ['4-cmc'],
		'2mmc': ['2-mmc'],
	};
	return new Set([key, ...(aliases[key] || [])].map(sampleStatisticsSubstanceKey).filter(Boolean));
};

const parseIsoDate = (value) => {
	const match = String(value || '').trim().match(/^((?:19|20)\d{2})-(\d{2})-(\d{2})$/);
	if (!match) return '';
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const timestamp = Date.UTC(year, month - 1, day);
	const parsed = new Date(timestamp);
	return Number.isFinite(timestamp)
		&& parsed.getUTCFullYear() === year
		&& parsed.getUTCMonth() === month - 1
		&& parsed.getUTCDate() === day
		? `${match[1]}-${match[2]}-${match[3]}`
		: '';
};

const shiftIsoDate = (value, days) => {
	const timestamp = Date.parse(`${value}T00:00:00Z`);
	if (!Number.isFinite(timestamp)) return value;
	return new Date(timestamp + (days * 86_400_000)).toISOString().slice(0, 10);
};

const normalizedForm = (value) => String(value || '')
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase();

const isTabletForm = (value) => /\b(?:tablet|tablets|pill|pills|pastille|pastilles|comprime|comprimes)\b/.test(normalizedForm(value));

const parseReportedLabels = (value) => String(value || '')
	.split(/[;,|]/)
	.map((part) => part.split(':')[0]
		.replace(/\b\d+(?:[.,]\d+)?\s*(?:mg|ug|µg|μg|%|mg\/g|mg\/ml)\b.*$/iu, '')
		.trim())
	.map(canonicalLabel)
	.filter((label) => label && !NUMERIC_ONLY_LABEL.test(label) && !INERT_LABEL.test(label) && !PLACEHOLDER_LABEL.test(label));

const claimedKeysForRecord = (record) => {
	const labels = [
		...(Array.isArray(record?.claimedSubstances) ? record.claimedSubstances : []),
		...parseReportedLabels(record?.claimedText),
	];
	return new Set(labels.map(sampleStatisticsSubstanceKey).filter(Boolean));
};

/** "96% 2C-H and others" and "62% Morphine, Noscapine" are the rest of a Drug Lab sample, not the amount of one substance. */
export const isDrugLabRemainder = (label) => /\s(?:and|et)\s+others?\W*$|,\s/iu.test(String(label).trim());

const parseCompositionPurities = (value) => {
	const text = String(value || '');
	const entries = new Map();
	const add = (label, number) => {
		const substance = canonicalLabel(label);
		const valueNumber = finiteNumber(number);
		const key = sampleStatisticsSubstanceKey(substance);
		if (!key || valueNumber === null || valueNumber < 0 || valueNumber > 100 || INERT_LABEL.test(substance)) return;
		if (!entries.has(key)) entries.set(key, { key, substance, value: valueNumber });
	};

	// Drug Lab generally writes `38% MDMA 62% inert`.
	const prefixPattern = /(\d+(?:[.,]\d+)?)\s*%\s*([^%]+?)(?=(?:\s+\d+(?:[.,]\d+)?\s*%)|$)/giu;
	for (const match of text.matchAll(prefixPattern)) if (!isDrugLabRemainder(match[2])) add(match[2], match[1].replace(',', '.'));
	// Energy Control can also expose `MDMA: 33 %` in composition text.
	const colonPattern = /([^,;|]+?)\s*:\s*(\d+(?:[.,]\d+)?)\s*%/giu;
	for (const match of text.matchAll(colonPattern)) add(match[1], match[2].replace(',', '.'));
	return Array.from(entries.values());
};

const doseEntries = (record) => {
	const values = Array.isArray(record?.sampleDoses) ? [...record.sampleDoses] : [];
	if (Number.isFinite(Number(record?.sampleDose)) && record?.sampleDoseUnit) {
		values.push({ value: record.sampleDose, unit: record.sampleDoseUnit, substance: record.doseSubstance });
	}
	return values.map((dose) => {
		const value = finiteNumber(dose?.value);
		const unit = normalizedUnit(dose?.unit);
		const substance = canonicalLabel(dose?.substance);
		if (value === null || !unit) return null;
		if (unit === 'ug') return { value: value / 1000, unit: 'mg', substance };
		if (unit === 'mg') return { value, unit, substance };
		if (unit === '%') return { value, unit, substance };
		return null;
	}).filter(Boolean);
};

const evidenceForRecord = (record) => {
	const doses = doseEntries(record);
	const compositionPurities = parseCompositionPurities(record?.composition || record?.detectedText);
	const labels = new Map();
	const addLabel = (value) => {
		const label = canonicalLabel(value);
		const key = sampleStatisticsSubstanceKey(label);
		if (!key || NUMERIC_ONLY_LABEL.test(label) || INERT_LABEL.test(label) || PLACEHOLDER_LABEL.test(label)) return;
		if (!labels.has(key)) labels.set(key, { key, label });
	};
	(Array.isArray(record?.detectedSubstances) ? record.detectedSubstances : []).forEach(addLabel);
	parseReportedLabels(record?.detectedText).forEach(addLabel);
	doses.forEach((dose) => addLabel(dose.substance));
	compositionPurities.forEach((entry) => addLabel(entry.substance));
	if (!labels.size) addLabel(record?.displaySubstance);

	const labelKeys = new Set(labels.keys());
	const matches = (entry, fallbackToSingle = true) => {
		const key = sampleStatisticsSubstanceKey(entry?.substance);
		return key ? labelKeys.has(key) : fallbackToSingle && labelKeys.size === 1;
	};
	return {
		labels: Array.from(labels.values()),
		amounts: doses
			.filter((dose) => dose.unit === 'mg' && dose.value > 0 && matches(dose))
			.map((dose) => ({ ...dose, substanceKey: sampleStatisticsSubstanceKey(dose.substance) || Array.from(labelKeys)[0] }))
			.filter((dose, index, all) => all.findIndex((candidate) => candidate.substanceKey === dose.substanceKey && candidate.value === dose.value) === index),
	};
};

const round = (value, decimals = 2) => Number(Number(value).toFixed(decimals));

const summarizeValues = (values, unit) => {
	const usable = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
	if (!usable.length) return null;
	const middle = Math.floor(usable.length / 2);
	const median = usable.length % 2 ? usable[middle] : (usable[middle - 1] + usable[middle]) / 2;
	return {
		count: usable.length,
		unit,
		average: round(usable.reduce((sum, value) => sum + value, 0) / usable.length),
		median: round(median),
	};
};

const sourceEntriesFromConfig = (sourceConfig = SAMPLE_STATISTICS_SOURCE_CONFIG) => Object.values(sourceConfig || {})
	.filter((source) => source?.eligible && String(source.id || '').trim())
	.map((source) => ({
		id: String(source.id).trim(),
		label: String(source.label || source.id).trim(),
		dataset: String(source.dataset || 'Complete tested-sample dataset').trim(),
		url: String(source.url || '').trim(),
	}));

export const eligibleSampleStatisticsSourceIds = (sourceConfig = SAMPLE_STATISTICS_SOURCE_CONFIG) => sourceEntriesFromConfig(sourceConfig).map((source) => source.id);

const normalizeRecordsInput = (input) => Array.isArray(input) ? input : Array.isArray(input?.records) ? input.records : [];

export const buildSampleStatisticsDataset = (input, options = {}) => {
	const records = deduplicateSampleRecords(normalizeRecordsInput(input));
	const sourceConfig = options.sourceConfig || SAMPLE_STATISTICS_SOURCE_CONFIG;
	const sourceEntries = sourceEntriesFromConfig(sourceConfig);
	const eligibleSources = new Map(sourceEntries.map((source) => [source.id, source]));
	const datedRecords = records
		.filter((record) => eligibleSources.has(String(record?.sourceId || '').trim()))
		.filter((record) => effectiveSampleSource(record)?.role === 'individual')
		.filter((record) => String(record?.kind || 'sample') === 'sample' && !record?.aggregate)
		.map((record) => ({ record, date: parseIsoDate(record?.date), evidence: evidenceForRecord(record) }))
		.filter((entry) => entry.date && entry.evidence.labels.length);
	const dates = datedRecords.map((entry) => entry.date).sort();
	const anchorDate = parseIsoDate(options.anchorDate) || dates.at(-1) || new Date().toISOString().slice(0, 10);
	const allStartDate = dates[0] || anchorDate;
	const entries = new Map();

	for (const { record, date, evidence } of datedRecords) {
		const claimedKeys = claimedKeysForRecord(record);
		for (const labelEntry of evidence.labels) {
			if (!entries.has(labelEntry.key)) entries.set(labelEntry.key, {
				key: labelEntry.key,
				label: labelEntry.label,
				sourceLabels: new Map(),
				records: [],
			});
			const entry = entries.get(labelEntry.key);
			const sourceId = String(record.sourceId).trim();
			entry.sourceLabels.set(sourceId, eligibleSources.get(sourceId).label);
			entry.records.push({
				id: String(record.id || `${sourceId}:${date}`),
				date,
				sourceId,
				matchesClaimedSubstance: !claimedKeys.size || claimedKeys.has(labelEntry.key),
				isTablet: isTabletForm(record.form),
				amounts: evidence.amounts.filter((amount) => !amount.substanceKey || amount.substanceKey === labelEntry.key).map((amount) => amount.value),
			});
		}
	}

	const rangeMetadata = Object.fromEntries(Object.entries(SAMPLE_STATISTICS_RANGE_CONFIG).map(([key, range]) => [key, {
		key,
		label: range.label,
		days: range.days,
		startDate: range.days ? shiftIsoDate(anchorDate, -(range.days - 1)) : allStartDate,
		endDate: anchorDate,
	}]));
	const periodFor = (entry, rangeKey) => {
		const range = rangeMetadata[rangeKey] || rangeMetadata[DEFAULT_SAMPLE_STATISTICS_RANGE];
		const included = entry.records.filter((record) => record.date >= range.startDate && record.date <= range.endDate);
		const amountRecords = included.filter((record) => record.matchesClaimedSubstance && record.isTablet);
		const amountValues = amountRecords.flatMap((record) => record.amounts);
		const sourceCounts = included.reduce((counts, record) => {
			counts[record.sourceId] = (counts[record.sourceId] || 0) + 1;
			return counts;
		}, {});
		const includedDates = included.map((record) => record.date).sort();
		return {
			sampleCount: included.length,
			sourceCounts,
			dateRange: includedDates.length ? { from: includedDates[0], to: includedDates.at(-1) } : null,
			amount: summarizeValues(amountValues, 'mg'),
		};
	};

	const substances = {};
	const lookup = {};
	for (const entry of entries.values()) {
		const serialized = {
			key: entry.key,
			label: entry.label,
			sources: Array.from(entry.sourceLabels, ([id, label]) => ({ id, label })),
			periods: Object.fromEntries(Object.keys(SAMPLE_STATISTICS_RANGE_CONFIG).map((rangeKey) => [rangeKey, periodFor(entry, rangeKey)])),
		};
		substances[entry.key] = serialized;
		lookup[entry.key] = entry.key;
		lookup[sampleStatisticsSubstanceKey(entry.label)] = entry.key;
	}
	for (const [key, aliases] of Object.entries({ mdma: ['ecstasy', 'molly', 'xtc'], mephedrone: ['4mmc', '4-mmc'] })) {
		const canonical = lookup[key];
		if (!canonical) continue;
		aliases.forEach((alias) => { lookup[sampleStatisticsSubstanceKey(alias)] = canonical; });
	}

	return {
		schemaVersion: 1,
		generatedAt: String(input?.generatedAt || options.generatedAt || new Date().toISOString()),
		anchorDate,
		defaultRange: DEFAULT_SAMPLE_STATISTICS_RANGE,
		ranges: rangeMetadata,
		sources: sourceEntries,
		substances,
		lookup,
	};
};

export const findSampleStatistics = (dataset, target) => {
	const key = sampleStatisticsSubstanceKey(target);
	const canonicalKey = dataset?.lookup?.[key] || key;
	return canonicalKey && dataset?.substances?.[canonicalKey] ? dataset.substances[canonicalKey] : null;
};

// Street names and groups that can mean several substances, so a result cannot confirm or contradict them.
export const AMBIGUOUS_SOLD_AS = new Set(['cannabis', 'tucibi', 'tusi', 'pinkcocaine', 'opioid', 'opiate', 'benzodiazepine', 'benzo', 'benzos', 'mmc', 'xmmc', 'dope', 'fetty', 'psychedelic', 'unknown', 'notspecified']);

export const SAMPLE_STATISTICS_MIN_N = Object.freeze({ rate: 20, measurement: 5, geography: 20 });

const structuredLabels = (labels) => [...new Map(labels.map((value) => {
	const key = sampleStatisticsSubstanceKey(value);
	return [key, { key, label: KNOWN_LABELS[key] || cleanLabel(value) }];
}).filter(([key, value]) => key && !INERT_LABEL.test(value.label) && !NUMERIC_ONLY_LABEL.test(value.label))).values()];

const normalizeStoredEvidence = (evidence) => {
	const labelsFrom = (values) => structuredLabels((Array.isArray(values) ? values : [])
		.map((value) => value && typeof value === 'object' ? value.label || value.key || '' : value));
	const measurements = (Array.isArray(evidence?.measurements) ? evidence.measurements : [])
		.map((measurement) => ({ ...measurement, substance: sampleStatisticsSubstanceKey(measurement?.substance) }))
		.filter((measurement) => measurement.substance);
	const uniqueMeasurements = [...new Map(measurements.map((measurement) => [JSON.stringify(measurement), measurement])).values()];
	return {
		...evidence,
		version: 2,
		expected: labelsFrom(evidence?.expected),
		detected: labelsFrom(evidence?.detected),
		measurements: uniqueMeasurements,
	};
};

export const sampleStatisticsForm = (value) => {
	// Some imported rows carry a PHP warning behind the form.
	const form = normalizedForm(value).replace(/\s*warning\s*:\s*undefined.*$/, '').trim();
	if (isTabletForm(form)) return 'tablet';
	if (/^(powders?|poudre|pulver)$/.test(form)) return 'powder';
	if (/^(crystals?|cristaux|cailloux|rocks?|chunks?)$/.test(form)) return 'crystal / rock';
	if (/^(blotters?|buvards?|filze?|lsd-?filze?)$/.test(form)) return 'blotter';
	if (/^(liquids?|liquide|fluessigkeit|flussigkeit)$/.test(form)) return 'liquid';
	if (/^(capsules?|gelules?|kapseln?)$/.test(form)) return 'capsule';
	return form;
};

// Migration for the v1 store. Only dedicated source fields are read, never titles or labels.
export const normalizeSampleEvidence = (record) => {
	if (record?.statisticsEvidence?.version === 2) return normalizeStoredEvidence(record.statisticsEvidence);
	const source = SAMPLE_SOURCE_CONFIG[record?.sourceId];
	const caps = source?.capabilities || {};
	const composition = record?.sourceId === 'druglab' ? parseCompositionPurities(record?.composition) : [];
	const expected = caps.soldAs ? structuredLabels(record?.claimedSubstances?.length ? record.claimedSubstances : parseReportedLabels(String(record?.claimedText || '').replace(/,/g, ';'))) : [];
	const detected = caps.detected ? structuredLabels(record?.detectedSubstances?.length ? record.detectedSubstances
		: composition.length ? composition.filter((entry) => entry.value > 0).map((entry) => entry.substance)
			: parseReportedLabels(String(record?.detectedText || '').replace(/,/g, ';'))) : [];
	const measurements = [];
	if (caps.quantitative) {
		for (const dose of doseEntries(record)) {
			const key = sampleStatisticsSubstanceKey(dose.substance);
			if (!key || dose.value <= 0) continue;
			if (dose.unit === 'mg' && isTabletForm(record?.form)) measurements.push({ substance: key, value: dose.value, unit: 'mg/tablet', basis: 'reported content', method: record.analysisMethod || 'source laboratory' });
		}
		// HPLC percentages stay as reported; unknown salt/base is not mixed with other labs or methods.
		if (record?.sourceId === 'druglab' && /\bHPLC\b/i.test(record?.analysisMethod || '') && ['powder', 'crystal / rock'].includes(sampleStatisticsForm(record?.form))) {
			for (const entry of composition) measurements.push({ substance: sampleStatisticsSubstanceKey(entry.substance), value: entry.value, unit: '%', basis: 'source-reported; salt/base unspecified', method: 'HPLC' });
		}
	}
	const inconclusive = /\b(?:unknown|unidentified|inconclusive|uncertain|not identified)\b/i.test(record?.detectedText || '');
	return { version: 2, expected, detected, detectionKnown: !inconclusive && (detected.length > 0 || composition.length > 0 || /^(?:none|no active substance|no psychoactive substance|inert|inactive)$/i.test(String(record?.detectedText || '').trim())), measurements };
};

export const projectSampleStatisticsRecords = (records) => deduplicateSampleRecords(records).filter((record) => {
	const source = SAMPLE_SOURCE_CONFIG[record.sourceId];
	const effectiveSource = effectiveSampleSource(record);
	const isEligibleIndividual = effectiveSource?.role === 'individual' && source?.eligible;
	const isWarningFeed = effectiveSource?.role === 'warning';
	return source?.status === 'available' && effectiveSource?.status === 'available' && (isEligibleIndividual || isWarningFeed) && !record.aggregate && (record.kind || 'sample') === 'sample';
}).map((record) => ({
	id: record.id, sourceId: record.sourceId, role: effectiveSampleSource(record).role, sourceUrl: record.sourceUrl || SAMPLE_SOURCE_CONFIG[record.sourceId].url,
	date: parseIsoDate(record.date), location: String(record.location || ''), form: sampleStatisticsForm(record.form),
	provenance: sampleProvenance(record), statisticsEvidence: normalizeSampleEvidence(record),
}));

const countLabels = (records, getLabels) => {
	const counts = new Map();
	for (const record of records) for (const item of new Map(getLabels(record).map((label) => [label.key, label])).values()) {
		const current = counts.get(item.key) || { ...item, count: 0 };
		current.count += 1;
		counts.set(item.key, current);
	}
	return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
};

export const outcomeFor = (record) => {
	const e = record.statisticsEvidence;
	if (!SAMPLE_SOURCE_CONFIG[record.sourceId]?.capabilities.soldAs || !e.expected.length || !e.detectionKnown) return null;
	if (e.expected.some((s) => AMBIGUOUS_SOLD_AS.has(s.key))) return null;
	const detected = new Set(e.detected.map((s) => s.key));
	const expected = new Set(e.expected.map((s) => s.key));
	const matched = e.expected.filter((s) => detected.has(s.key)).length;
	const extra = e.detected.filter((s) => !expected.has(s.key));
	return { type: matched === expected.size ? extra.length ? 'additional' : 'expectedOnly' : matched ? 'partial' : detected.size ? 'substitution' : 'noneDetected', extra };
};

const summarizeCohort = (records) => {
	const known = records.filter((r) => r.statisticsEvidence.detectionKnown);
	const assessed = records.map((record) => ({ record, outcome: outcomeFor(record) })).filter((r) => r.outcome);
	const outcomes = Object.fromEntries(['expectedOnly', 'additional', 'substitution', 'partial', 'noneDetected'].map((type) => [type, assessed.filter((r) => r.outcome.type === type).length]));
	const sources = countLabels(records, (r) => [{ key: r.sourceId, label: SAMPLE_SOURCE_CONFIG[r.sourceId].label }]);
	const dates = records.map((r) => r.date).filter(Boolean).sort();
	return {
		count: records.length, detectionN: known.length, soldAsN: assessed.length,
		outcomes, rates: Object.fromEntries(Object.entries(outcomes).map(([k, n]) => [k, assessed.length >= SAMPLE_STATISTICS_MIN_N.rate ? round(n / assessed.length * 100, 1) : null])),
		single: known.filter((r) => r.statisticsEvidence.detected.length === 1).length,
		multiple: known.filter((r) => r.statisticsEvidence.detected.length > 1).length,
		none: known.filter((r) => !r.statisticsEvidence.detected.length).length,
		detected: countLabels(known, (r) => r.statisticsEvidence.detected),
		expected: countLabels(records, (r) => r.statisticsEvidence.expected),
		unexpected: countLabels(assessed, (r) => r.outcome.extra),
		substitutions: countLabels(assessed.filter((r) => r.outcome.type === 'substitution'), ({ record }) => [{ key: `${record.statisticsEvidence.expected.map((s) => s.key).sort().join('+')}→${record.statisticsEvidence.detected.map((s) => s.key).sort().join('+')}`, label: `${record.statisticsEvidence.expected.map((s) => s.label).join(' + ')} → ${record.statisticsEvidence.detected.map((s) => s.label).join(' + ')}` }]),
		pairs: countLabels(known, (r) => r.statisticsEvidence.detected.flatMap((a, i, all) => all.slice(i + 1).map((b) => ({ key: [a.key, b.key].sort().join('+'), label: [a.label, b.label].sort().join(' + ') })))),
		trend: countLabels(records.filter((r) => r.date), (r) => [{ key: r.date.slice(0, 7), label: r.date.slice(0, 7) }]).sort((a, b) => a.key.localeCompare(b.key)),
		sources, locations: countLabels(records.filter((r) => r.location), (r) => [{ key: `${r.sourceId}:${r.location}`, label: `${r.location} · ${SAMPLE_SOURCE_CONFIG[r.sourceId].label}` }]).filter((r) => r.count >= SAMPLE_STATISTICS_MIN_N.geography),
		dateRange: dates.length ? { from: dates[0], to: dates.at(-1) } : null,
	};
};

export const summarizeSampleMeasurements = (records, substance = '') => {
	const groups = new Map();
	for (const record of records) {
		if (!SAMPLE_SOURCE_CONFIG[record.sourceId]?.capabilities.quantitative) continue;
		const sampleGroups = new Map();
		for (const m of record.statisticsEvidence.measurements || []) {
			if (substance && m.substance !== substance) continue;
			if (!Number.isFinite(m.value) || m.value <= 0 || (m.unit === '%' && m.value > 100)) continue;
			if (!['%', 'mg/tablet'].includes(m.unit) || !m.substance) continue;
			const key = [record.sourceId, m.substance, record.form, m.unit, m.basis, m.method].join('|');
			if (!sampleGroups.has(key)) sampleGroups.set(key, { m, values: new Set() });
			sampleGroups.get(key).values.add(m.value);
		}
		for (const [key, { m, values }] of sampleGroups) {
			if (values.size !== 1) continue; // conflicting measurements are not independent samples
			if (!groups.has(key)) groups.set(key, { ...m, sourceId: record.sourceId, form: record.form, values: [], dates: [] });
			groups.get(key).values.push(m.value);
			groups.get(key).dates.push({ date: record.date, value: m.value });
		}
	}
	return [...groups.values()].map((g) => {
		g.values.sort((a, b) => a - b);
		const stats = summarizeValues(g.values, g.unit);
		const min = g.values[0], max = g.values.at(-1);
		const width = max === min ? 1 : (max - min) / 8;
		const bins = Array.from({ length: max === min ? 1 : 8 }, (_, i) => ({ from: round(min + i * width), to: round(max === min ? max : min + (i + 1) * width), count: 0 }));
		g.values.forEach((v) => { bins[Math.min(bins.length - 1, Math.floor((v - min) / width))].count += 1; });
		const months = [...new Set(g.dates.map((r) => r.date?.slice(0, 7)).filter(Boolean))].sort().map((month) => {
			const rows = g.dates.filter((r) => r.date.startsWith(month));
			return { month, n: rows.length, mean: rows.length >= SAMPLE_STATISTICS_MIN_N.measurement ? round(rows.reduce((sum, r) => sum + r.value, 0) / rows.length) : null };
		});
		return { ...g, values: undefined, dates: undefined, ...stats, min, max, bins, trend: months, sufficient: stats.count >= SAMPLE_STATISTICS_MIN_N.measurement };
	}).sort((a, b) => b.count - a.count);
};

// Aggregate scopes are never added to individual counts, even when periods overlap.
export const assessAggregateOverlap = (report, records, reports = []) => {
	const scope = report.coverage;
	if (!scope?.datasetIds?.length || !parseIsoDate(scope.from) || !parseIsoDate(scope.to)) return 'unknown';
	const intersects = (from, to) => !from || !to || (from <= scope.to && to >= scope.from);
	if (records.some((record) => {
		const p = sampleProvenance(record);
		return scope.datasetIds.includes(p.upstreamDatasetId || p.datasetId)
			&& (!scope.location || !record.location || scope.location === record.location)
			&& intersects(record.date, record.date);
	})) return 'individual-overlap';
	if (reports.some((other) => other.id !== report.id && other.coverage?.datasetIds?.some((id) => scope.datasetIds.includes(id))
		&& (!scope.location || !other.coverage.location || scope.location === other.coverage.location)
		&& intersects(other.coverage.from, other.coverage.to))) return 'report-overlap';
	return scope.identityVerified === true ? 'separate-coverage' : 'unknown';
};

export const buildSampleOverview = (dataset, filters = {}, options = {}) => {
	const records = dataset.records || [];
	const now = parseIsoDate(options.today) || new Date().toISOString().slice(0, 10);
	const days = SAMPLE_STATISTICS_RANGE_CONFIG[filters.range || '1y']?.days;
	const start = days ? shiftIsoDate(now, -(days - 1)) : '';
	const key = sampleStatisticsSubstanceKey(filters.substance);
	const selected = records.filter((r) => (!start || (r.date && r.date >= start)) && (!r.date || r.date <= now)
		&& (!filters.source || r.sourceId === filters.source) && (!filters.location || r.location === filters.location)
		&& (!filters.form || r.form === filters.form)
		&& (!key || [...r.statisticsEvidence.expected, ...r.statisticsEvidence.detected].some((s) => s.key === key)));
	const individual = selected.filter((r) => (r.role || effectiveSampleSource(r)?.role) === 'individual');
	const warnings = selected.filter((r) => (r.role || effectiveSampleSource(r)?.role) === 'warning');
	return {
		tested: summarizeCohort(individual), warnings: summarizeCohort(warnings), measurements: summarizeSampleMeasurements(individual, key),
		undatedExcluded: start ? records.filter((r) => !r.date).length : 0, start, end: now,
		// Published periods must fit completely inside the requested range. No prorating.
		reports: (dataset.reports || []).filter((r) => (!start || r.coverage.from >= start) && r.coverage.to <= now
			&& (!filters.source || r.sourceId === filters.source) && (!filters.location || r.coverage.location === filters.location)
			&& (!key || r.substance === key) && (!filters.form || r.form === filters.form))
			.map((r) => ({ ...r, overlap: assessAggregateOverlap(r, records, dataset.reports) })),
	};
};

export const buildSampleHome = (dataset, today = new Date().toISOString().slice(0, 10)) => {
	const summarize = (role) => {
		const records = (dataset.records || []).filter((r) => r.role === role && (!r.date || r.date <= today));
		let soldAsN = 0, expectedOnly = 0;
		if (role === 'individual') for (const record of records) { const outcome = outcomeFor(record); if (outcome) { soldAsN++; if (outcome.type === 'expectedOnly') expectedOnly++; } }
		return { count: records.length, soldAsN, rates: { expectedOnly: soldAsN >= 20 ? round(expectedOnly / soldAsN * 100, 1) : null },
			sources: countLabels(records, (r) => [{ key: r.sourceId, label: SAMPLE_SOURCE_CONFIG[r.sourceId].label }]),
			trend: countLabels(records.filter((r) => r.date), (r) => [{ key: r.date.slice(0, 7), label: r.date.slice(0, 7) }]).sort((a,b) => a.key.localeCompare(b.key)) };
	};
	return { tested: summarize('individual'), warnings: summarize('warning') };
};

const periodOf = (date, step) => {
	if (!date) return '';
	const month = Number(date.slice(5, 7));
	return step === 'quarter' ? `${date.slice(0, 4)} Q${Math.ceil(month / 3)}` : step === 'half' ? `${date.slice(0, 4)} H${month < 7 ? 1 : 2}` : step === 'year' ? date.slice(0, 4) : date.slice(0, 7);
};
const nextPeriod = (label, step) => {
	const year = Number(label.slice(0, 4)), part = Number(label.slice(step === 'month' ? 5 : 6)) || 0, parts = { month: 12, quarter: 4, half: 2, year: 0 }[step];
	if (step === 'year') return String(year + 1);
	const [y, n] = part >= parts ? [year + 1, 1] : [year, part + 1];
	return step === 'month' ? `${y}-${String(n).padStart(2, '0')}` : `${y} ${step === 'quarter' ? 'Q' : 'H'}${n}`;
};
// The finest step in which most periods hold enough results to show a value.
const stepFor = (rows, minimum) => ['month', 'quarter', 'half'].find((step) => {
	const sizes = [...rowsByMonth(rows, step).values()].map((group) => group.length);
	return sizes.filter((size) => size >= minimum).length >= Math.max(2, sizes.length * 0.7);
}) || 'year';
const rowsByMonth = (rows, step = 'month') => {
	const groups = new Map();
	for (const row of rows) { const month = periodOf(row.date, step); if (!month) continue; if (!groups.has(month)) groups.set(month, []); groups.get(month).push(row); }
	return groups;
};
const monthLabels = (groups, step = 'month') => {
	const observed = [...groups.keys()].sort();
	if (!observed.length) return [];
	const labels = []; let month = observed[0];
	while (month <= observed.at(-1)) { labels.push(month); month = nextPeriod(month, step); }
	return labels;
};

// Detail views share the evidence rules; each value carries its own denominator for the tooltip.
export const buildSampleDetail = (dataset, { view = 'activity', substance = '', range = 'all', unit = 'mg/tablet', source = '', step: wantedStep = 'month', today = new Date().toISOString().slice(0, 10) } = {}) => {
	const days = SAMPLE_STATISTICS_RANGE_CONFIG[range]?.days;
	const start = days ? shiftIsoDate(today, -(days - 1)) : '';
	const key = sampleStatisticsSubstanceKey(substance);
	const all = (dataset.records || []).filter((r) => (!r.date || r.date <= today) && (!start || r.date >= start));
	const role = view === 'warnings' ? 'warning' : 'individual';
	let records = all.filter((r) => (r.role || effectiveSampleSource(r)?.role) === role && (!source || r.sourceId === source));
	if (key) records = records.filter((r) => [...r.statisticsEvidence.expected, ...r.statisticsEvidence.detected].some((s) => s.key === key));
	const sources = countLabels(records, (r) => [{ key: r.sourceId, label: SAMPLE_SOURCE_CONFIG[r.sourceId].label }]);
	const makeStats = (rows) => {
		const values = rows.map((r) => r.value).sort((a, b) => a - b);
		const basic = summarizeValues(values, unit);
		return basic ? { ...basic, n: values.length, min: values[0], max: values.at(-1) } : { n: 0 };
	};
	if (view === 'content') {
		const rows = [];
		for (const record of records) {
			if (!SAMPLE_SOURCE_CONFIG[record.sourceId]?.capabilities.quantitative) continue;
			const matches = (record.statisticsEvidence.measurements || []).filter((m) => m.substance === key && m.unit === unit && Number.isFinite(m.value) && m.value > 0 && (unit !== '%' || m.value <= 100));
			const values = [...new Set(matches.map((m) => m.value))];
			if (values.length !== 1) continue;
			const bases = [...new Set(matches.map((m) => m.basis))];
			if (bases.length !== 1) continue;
			const basis = unit === '%' && /unspecified|unknown/i.test(bases[0] || '') ? `${SAMPLE_SOURCE_CONFIG[record.sourceId].label}: reported purity` : bases[0];
			rows.push({ value: values[0], date: record.date, sourceId: record.sourceId, basis });
		}
		// mg/tablet is an absolute amount. Purity with different bases stays separate.
		const bases = [...new Set(rows.map((r) => r.basis))];
		const groups = unit === '%' && bases.length > 1 ? bases.map((basis) => ({ label: basis, rows: rows.filter((r) => r.basis === basis) })) : [{ label: unit === '%' ? 'Mean purity' : 'Mean tablet content', rows }];
		const step = wantedStep === 'auto' ? stepFor(rows, SAMPLE_STATISTICS_MIN_N.measurement) : wantedStep;
		const months = monthLabels(rowsByMonth(rows, step), step);
		return { view, key, unit, step, values: rows.map((row) => row.value), total: rows.length, summary: groups.length === 1 ? makeStats(rows) : { n: rows.length }, sources: countLabels(rows, (r) => [{ key: r.sourceId, label: SAMPLE_SOURCE_CONFIG[r.sourceId].label }]),
			labels: months, series: groups.map((group) => { const byMonth = rowsByMonth(group.rows, step); return { key, label: group.label, points: months.map((month) => { const slice = byMonth.get(month) || []; const stats = makeStats(slice); return { ...stats, value: stats.n >= 5 ? stats.average : null, sources: countLabels(slice, (r) => [{ key: r.sourceId, label: SAMPLE_SOURCE_CONFIG[r.sourceId].label }]) }; }) }; }) };
	}
	if (view === 'sold-as') {
		const assessed = records.filter((r) => r.statisticsEvidence.expected.some((s) => s.key === key) && outcomeFor(r));
		const summarize = (rows) => {
			const present = rows.filter((r) => r.statisticsEvidence.detected.some((s) => s.key === key)).length;
			const only = rows.filter((r) => outcomeFor(r).type === 'expectedOnly').length;
			return { n: rows.length, present, only, presentRate: rows.length >= 20 ? round(present / rows.length * 100, 1) : null, onlyRate: rows.length >= 20 ? round(only / rows.length * 100, 1) : null };
		};
		const step = wantedStep === 'auto' ? stepFor(assessed, SAMPLE_STATISTICS_MIN_N.rate) : wantedStep;
		const byMonth = rowsByMonth(assessed, step), months = monthLabels(byMonth, step);
		const monthly = months.map((m) => summarize(byMonth.get(m) || []));
		return { view, key, unit: '%', step, total: assessed.length, summary: summarize(assessed), sources: countLabels(assessed, (r) => [{ key: r.sourceId, label: SAMPLE_SOURCE_CONFIG[r.sourceId].label }]), labels: months,
			series: [{ key, label: 'Expected substance present', points: monthly.map((p) => ({ ...p, value: p.presentRate })) }, { key, label: 'Expected substances only', dashed: true, points: monthly.map((p) => ({ ...p, value: p.onlyRate })) }] };
	}
	if (view === 'published') {
		const reports = (dataset.reports || []).filter((r) => (!start || r.coverage.from >= start) && r.coverage.to <= today);
		const labels = [...new Set(reports.map((r) => `${r.coverage.from.slice(0, 4)}–${r.coverage.to.slice(0, 4)}`))].sort();
		const sourceIds = [...new Set(reports.map((r) => r.sourceId))];
		return { view, total: reports.length, unit: 'samples', labels, reports, sources: sourceIds.map((id) => ({ key: id, label: SAMPLE_SOURCE_CONFIG[id].label, count: reports.filter((r) => r.sourceId === id).length })), series: sourceIds.map((id) => ({ key: id, label: SAMPLE_SOURCE_CONFIG[id].label, points: labels.map((period) => { const matches = reports.filter((r) => r.sourceId === id && `${r.coverage.from.slice(0, 4)}–${r.coverage.to.slice(0, 4)}` === period); return matches.length === 1 ? { n: matches[0].sampleCount, value: matches[0].sampleCount, url: matches[0].sourceUrl } : { n: 0, value: null }; }) })) };
	}
	const byMonth = rowsByMonth(records), months = monthLabels(byMonth);
	const totalSeries = { key: key || 'total', label: key ? 'Matching reports' : 'All reports', points: months.map((m) => { const n = byMonth.get(m)?.length || 0; return { value: n, n }; }) };
	const top = key ? [] : countLabels(records, (r) => r.statisticsEvidence.detected).slice(0, 5);
	return { view, key, unit: 'reports', total: records.length, sources, labels: months, series: [totalSeries, ...top.map((s) => ({ key: s.key, label: s.label, points: months.map((m) => { const n = (byMonth.get(m) || []).filter((r) => r.statisticsEvidence.detected.some((d) => d.key === s.key)).length; return { value: n, n }; }) }))] };
};
