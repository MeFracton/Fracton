// The statistics as the server keeps them, split by what a page needs. docs/sample-statistics.md describes the files.
//
//   overview             the cards of the tab, the sources, places and totals per place
//   categories/<view>    a category without a substance or place: every button worked out in advance
//   drugs/<key>          everything about one substance: its rows in the tables and the results that name it
//   places/<country>     the tables for one country ("tedi": all countries that report to TEDI)
//   services/<id>        the separate results of one service
import { useDimsStatistics } from './dims-statistics.mjs';
import { AGGREGATE_LOCATION_VALUES } from './euda-tedi-display.mjs';
import { TEDI_TABLES } from './sample-combined.mjs';
import { eudaSubstanceKeys } from './sample-dashboard.mjs';
import { buildSampleCards, buildSampleCategory, buildSampleSources } from './sample-insights.mjs';
import { createSubstanceResolver } from './sample-labels.mjs';
import { SAMPLE_SOURCE_CONFIG } from './sample-sources.mjs';
import { SAMPLE_STAT_VIEWS } from './sample-stat-views.mjs';
import { decodeSampleOverview, encodeSampleStatistics } from './sample-statistics-transport.mjs';

/** Raise this when the files change shape; the server then makes them again and older pages can tell. */
export const STATISTICS_FORMAT = 1;
export const STATISTICS_FILE = /^(?:overview|(?:categories|drugs|places|services)\/[a-z0-9-]{1,80})$/;

const COLUMNS = {
	activity: ['period', 'country', 'city', 'source', 'samples', 'named'],
	detail: ['period', 'country', 'city', 'source', 'soldAs', 'n', 'mean', 'nMeasure', 'nAdulteration', 'expectedOnly', 'adulterants', 'notDetected', 'distribution'],
	contents: ['period', 'country', 'city', 'source', 'soldAs', 'submitted', 'found'],
};
const short = (value) => Number.isFinite(value) ? Number(value.toFixed(4)) : Array.isArray(value) ? value.length ? value.map(short) : null : value ?? null;
const pack = (name, rows) => ({ columns: COLUMNS[name], rows: rows.map((row) => COLUMNS[name].map((column) => short(row[column]))) });
const unpack = (table) => (table?.rows || []).map((values) => Object.fromEntries(table.columns.map((column, index) => [column, values[index]])));
const placeName = (country) => country.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const tablesOf = (key) => key === 'mdma' ? ['MDMA', 'MDMA Tablets', 'MDMA Powder'] : [TEDI_TABLES[key]];

const RANGES = ['all', '1y', '6m'];
// Without a substance only Strength has more buttons than the timeframe; it is about MDMA then.
const buttonsOf = (view) => view === 'content' ? RANGES.flatMap((range) => ['mg/tablet', '%'].flatMap((unit) => ['trend', 'distribution'].map((contentView) => ({ range, unit, contentView })))) : RANGES.map((range) => ({ range }));
const choiceName = (view, { range, unit, contentView }) => view === 'content' ? [range, unit === '%' ? '%' : 'mg/tablet', contentView === 'distribution' ? 'distribution' : 'trend'].join('|') : range;

/** Every file of the dataset, by name. `index` is the list of substances people can choose from. */
export const packStatistics = (context, { index = [], generatedAt = '' } = {}) => {
	const { data, loc, resolver, dims } = context, files = new Map(), listed = new Map();
	for (const { title, href } of index) { const key = resolver.key(title); if (!listed.has(key)) listed.set(key, { title, slug: href.match(/\/substances\/([^/]+)/)?.[1] || key, ...(resolver.isOpioid(key) && { opioid: true }) }); }
	const add = (name, content, keys) => { if (!STATISTICS_FILE.test(name)) throw new Error(`Unexpected statistics file: ${name}`); files.set(name, { format: STATISTICS_FORMAT, generatedAt, names: [...new Set(keys)].map((key) => listed.get(key)).filter(Boolean), ...content }); };
	const named = (records) => records.flatMap(({ statisticsEvidence: { expected, detected } }) => [...expected, ...detected].map((item) => item.key));
	const results = (records) => { const { schemaVersion, generatedAt: _, ...encoded } = encodeSampleStatistics({ records }); return encoded; };
	const tables = (matches, keys = []) => {
		const detail = loc.detail.filter(matches), contents = loc.contents.filter(matches), found = new Set(contents.flatMap((row) => Object.keys(row.found)));
		return [{ detail: pack('detail', detail), contents: pack('contents', contents), labels: Object.fromEntries([...found].map((key) => [key, loc.labels[key]])) }, [...keys, ...found, ...eudaSubstanceKeys]];
	};

	const cards = buildSampleCards(context), lastDates = {}, byKey = new Map(), byService = new Map();
	const listIn = (map, key) => { if (!map.has(key)) map.set(key, []); return map.get(key); };
	for (const record of data.records) {
		for (const name of [record.role, record.sourceId]) if (record.date > (lastDates[name] || '')) lastDates[name] = record.date;
		listIn(byService, record.sourceId).push(record);
		for (const key of new Set([...named([record]), ...record.statisticsEvidence.measurements.map((item) => item.substance)])) listIn(byKey, key).push(record);
	}
	const now = (detail) => detail && { euda: detail.euda, unit: detail.unit, total: detail.total, summary: detail.summary, labels: [...new Set([detail.labels[0], detail.labels.at(-1)])].filter(Boolean) };
	const trend = (detail) => detail && { ...(detail.newerFrom && { newerFrom: detail.newerFrom }), labels: detail.labels, series: detail.series.slice(0, 1).map(({ points }) => ({ points: points.map(({ value }) => ({ value: value ?? null })) })) };
	add('overview', {
		cards: { subject: cards.subject, unit: cards.unit, ...Object.fromEntries(['activity', 'content', 'soldAs', 'warnings'].map((name) => [name, { now: now(cards[name].now), trend: trend(cards[name].trend) }])) },
		sources: buildSampleSources(context), locations: loc.locations, lastDates, activity: pack('activity', loc.activity), dims: context.dimsReport || dims,
	}, [cards.subject]);
	for (const { id: view } of SAMPLE_STAT_VIEWS) {
		let shared;
		const choices = Object.fromEntries(buttonsOf(view).map((buttons) => {
			const { sections, subject, ...choice } = buildSampleCategory(context, { view, ...buttons });
			shared ||= { subject, sections };
			return [choiceName(view, buttons), choice];
		}));
		add(`categories/${view}`, { ...shared, choices }, [shared.subject, ...choices.all?.detail.series.map((series) => series.key) || [], ...shared.sections.flatMap((section) => section.rows.flatMap((row) => [row.key, ...(row.found || []).map((item) => item.key)]))]);
	}
	const dutch = [dims.measurements.map((item) => item.key), dims.detected.flatMap((item) => [item.soldAsKey, item.identifiedKey]), dims.outcomes.map((item) => item.key), dims.sampleMix.map((item) => item.key)].flat();
	for (const key of new Set([...byKey.keys(), ...eudaSubstanceKeys, ...dutch])) if (listed.has(key)) {
		const records = byKey.get(key) || [], soldAs = eudaSubstanceKeys.includes(key) ? tablesOf(key) : [], [content, keys] = tables((row) => soldAs.includes(row.soldAs), [key, ...named(records)]);
		add(`drugs/${key}`, { substance: key, ...(soldAs.length && content), results: results(records) }, keys);
	}
	for (const country of new Set(loc.locations.map(([name]) => name))) add(`places/${placeName(country)}`, ...tables((row) => row.country === country));
	add('places/tedi', ...tables((row) => !row.source));
	for (const [id, records] of byService) add(`services/${id}`, { service: id, results: results(records) }, named(records));
	return files;
};

/** The files a choice needs besides the overview. `counts` (results per service) leaves out services without any. */
export const statisticsFilesFor = ({ view = '', substance = '', location = '' }, counts = null) => {
	if (substance) return [`drugs/${substance}`];
	if (!location) return view ? [`categories/${view}`] : [];
	const [kind, name] = location.split('|');
	if (kind !== 'source') return [`places/${placeName(name)}`];
	if (location === AGGREGATE_LOCATION_VALUES.dims) return [];
	if (location === AGGREGATE_LOCATION_VALUES.tedi) return ['places/tedi'];
	if (location === AGGREGATE_LOCATION_VALUES.labs) return Object.values(SAMPLE_SOURCE_CONFIG).filter((source) => source.role === 'individual' && (!counts || counts[source.id])).map((source) => `services/${source.id}`);
	return [`services/${name}`];
};

/** Turns loaded files back into what buildSampleCards and buildSampleCategory read. A file that doesn't exist holds nothing. */
export const openStatistics = (overview, files = []) => {
	const loaded = files.filter(Boolean), names = new Map([overview, ...loaded].flatMap((file) => file.names).map((item) => [item.title, item]));
	const index = [...names.values()].map(({ title, slug, opioid }) => ({ title, href: `/substances/${slug}/`, class: opioid ? 'Opioid' : '' }));
	return {
		index, resolver: createSubstanceResolver(index), dims: useDimsStatistics(overview.dims), sources: overview.sources, locations: overview.locations, cards: overview.cards,
		euda: { source: overview.sources.tedi.label, url: overview.sources.tedi.url, distributionBands: overview.sources.tedi.distributionBands },
		loc: { locations: overview.locations, activity: unpack(overview.activity), detail: loaded.flatMap((file) => unpack(file.detail)), contents: loaded.flatMap((file) => unpack(file.contents)), labels: Object.assign({}, ...loaded.map((file) => file.labels)) },
		data: { sources: SAMPLE_SOURCE_CONFIG, lastDates: overview.lastDates, records: loaded.flatMap((file) => file.results ? decodeSampleOverview(file.results).records : []) },
	};
};

/** A category without a substance or place, in the shape buildSampleCategory gives. */
export const readyCategory = (file, state) => {
	const { view } = state, choice = file.choices[choiceName(view, state)] || file.choices[choiceName(view, { ...state, contentView: 'trend' })];
	return { subject: file.subject, sections: file.sections, ...choice };
};
