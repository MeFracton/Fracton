// One set of numbers from all services. TEDI publishes tables per city and half-year; the results other services
// publish one by one are turned into the same kind of rows, so every average and rate weighs them the same way.
// A service whose country reports to TEDI in a half-year is already in the tables and left out for that half-year.
import { DIMS_STATISTICS } from './dims-statistics.mjs';
import { sampleCountry } from './sample-country.mjs';
import { decodeEudaLocations } from './sample-dashboard.mjs';
import { outcomeFor } from './sample-statistics.mjs';

/** The name TEDI's tables use for a substance. Substances without one are only known from the other services. */
export const TEDI_TABLES = Object.freeze({ amphetamine: 'Amphetamine', cannabis: 'Cannabis', cocaine: 'Cocaine', heroin: 'Heroin', ketamine: 'Ketamine', mdma: 'MDMA' });
const PURITY_STEPS = [20, 40, 60, 80], TABLET_STEPS = [100, 150, 200, 250, 300];
const halfOf = (date) => `${date.slice(0, 4)}-H${date.slice(5, 7) > '06' ? 2 : 1}`;
const percent = (count, total) => total ? count / total * 100 : null;

const tableFor = (key, record) => {
	if (key !== 'mdma') return TEDI_TABLES[key] || '';
	const units = record.statisticsEvidence.measurements.map((item) => item.unit);
	if (record.form === 'tablet' || units.includes('mg/tablet')) return 'MDMA Tablets';
	return record.form || units.includes('%') ? 'MDMA Powder' : 'MDMA';
};

/**
 * Everything the statistics are worked out from: TEDI's tables with the rows of the other services added (those carry
 * a `source`), and the separate results. This runs where the dataset is made; pages get its result in pieces.
 */
export const standardiseStatistics = ({ data, tedi, dims = DIMS_STATISTICS, resolver }) => {
	const loc = decodeEudaLocations(tedi), countries = new Map(), labels = {};
	const countryOf = (sourceId) => { if (!countries.has(sourceId)) countries.set(sourceId, sampleCountry({ sourceId }).label); return countries.get(sourceId); };
	const first = loc.activity.reduce((least, row) => row.period < least ? row.period : least, '9999');
	const reported = { samples: new Set(), outcomes: new Set(), strengths: new Set() };
	for (const row of loc.activity) reported.samples.add(`${row.country}|${row.period}`);
	for (const row of loc.detail) {
		if (row.nAdulteration > 0) reported.outcomes.add(`${row.country}|${row.period}`);
		if (row.nMeasure > 0) reported.strengths.add(`${row.country}|${row.period}|${row.soldAs}`);
	}
	const activity = new Map(), detail = new Map(), contents = new Map();
	const rowIn = (map, id, make) => { if (!map.has(id)) map.set(id, make()); return map.get(id); };
	for (const record of data?.records || []) {
		if (record.role !== 'individual' || !record.date) continue;
		const period = halfOf(record.date), country = countryOf(record.sourceId), place = `${country}|${period}`;
		if (period < first) continue;
		const origin = { period, country, city: '', source: record.sourceId }, { expected, detected, measurements } = record.statisticsEvidence;
		const [sold] = expected.length === 1 ? expected : [], table = sold ? tableFor(sold.key, record) : '';
		const tally = (soldAs) => rowIn(detail, `${record.sourceId}|${period}|${soldAs}`, () => ({ ...origin, soldAs, n: 0, checked: 0, only: 0, more: 0, absent: 0, values: [] }));
		if (!reported.samples.has(place)) {
			rowIn(activity, `${record.sourceId}|${period}`, () => ({ ...origin, samples: 0, named: 0 })).samples += 1;
			if (sold) { activity.get(`${record.sourceId}|${period}`).named += 1; tally(table).n += 1; }
		}
		// TEDI has no outcomes for substances without a table, so those always come from the services themselves.
		const type = sold && outcomeFor(record)?.type;
		if (type && (!table || !reported.outcomes.has(place))) {
			const row = tally(table);
			row.checked += 1; row[type === 'expectedOnly' ? 'only' : type === 'additional' ? 'more' : 'absent'] += 1;
			if (table) {
				const found = rowIn(contents, `${record.sourceId}|${period}|${sold.key}`, () => ({ ...origin, soldAs: TEDI_TABLES[sold.key], submitted: 0, found: {} }));
				found.submitted += 1;
				for (const item of new Map(detected.map((entry) => [entry.key, entry])).values()) { labels[item.key] = item.label; found.found[item.key] = (found.found[item.key] || 0) + 1; }
			}
		}
		for (const { substance, value, unit } of measurements) {
			// Some substance found in something else says nothing about how strong it usually is.
			if (!TEDI_TABLES[substance] || !(value > 0) || (expected.length && !expected.some((item) => item.key === substance))) continue;
			const soldAs = substance !== 'mdma' ? unit === '%' && TEDI_TABLES[substance] : unit === 'mg/tablet' ? 'MDMA Tablets' : unit === '%' && 'MDMA Powder';
			if (soldAs && !reported.strengths.has(`${place}|${soldAs}`)) tally(soldAs).values.push(value);
		}
	}
	// TEDI has a row per name; several names can mean one substance.
	for (const { period, country, city, soldAs, identified, positive, submitted } of loc.contents) {
		const row = rowIn(contents, `${period}|${country}|${city}|${soldAs}`, () => ({ period, country, city, soldAs, submitted: 0, found: {} }));
		row.submitted = Math.max(row.submitted, submitted || 0);
		// A few rows count more findings than samples.
		const count = Math.min(positive || 0, submitted || Infinity);
		if (count > 0) for (const item of resolver.resolve(identified)) { labels[item.key] = item.label; row.found[item.key] = (row.found[item.key] || 0) + count; }
	}
	const spread = (values, steps) => { const counts = Array(steps.length + 1).fill(0); for (const value of values) counts[steps.filter((step) => value >= step).length] += 1; return counts.map((count) => percent(count, values.length)); };
	const rows = [...detail.values()].map(({ checked, only, more, absent, values, ...row }) => ({
		...row, mean: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null, nMeasure: values.length || null,
		nAdulteration: checked || null, expectedOnly: percent(only, checked), adulterants: percent(more, checked), notDetected: percent(absent, checked),
		distribution: values.length ? spread(values, row.soldAs === 'MDMA Tablets' ? TABLET_STEPS : PURITY_STEPS) : [],
	}));
	const year = dims.report.from.slice(0, 4), dutch = year && !reported.samples.has(`Netherlands|${year}-H1`) && !reported.samples.has(`Netherlands|${year}-H2`)
		// One total for the whole year, so each half-year gets half of it.
		? ['H1', 'H2'].map((half, index) => ({ period: `${year}-${half}`, country: 'Netherlands', city: '', source: 'dims', samples: (index ? Math.floor : Math.ceil)(dims.report.sampleCount / 2) })) : [];
	return {
		data, dims, resolver,
		euda: { source: tedi.source, url: tedi.url, retrievedAt: tedi.retrievedAt, distributionBands: tedi.distributionBands },
		loc: {
			locations: loc.locations, labels, activity: [...loc.activity, ...activity.values(), ...dutch], contents: [...contents.values()],
			detail: [...loc.detail.map(({ distributionKind, serviceN, serviceValues, ...row }) => row), ...rows],
		},
	};
};
