// The sections below the four cards on Samples > Stats. Pure: takes decoded data, returns rows to draw.
// Every section names its source, its period and its number of samples, and never adds up two sources
// that can hold the same sample.
import { DIMS_STATISTICS, dimsMeasurementsFor } from './dims-statistics.mjs';
import { SAMPLE_SOURCE_CONFIG } from './sample-sources.mjs';
import { AMBIGUOUS_SOLD_AS, buildSampleDetail, outcomeFor } from './sample-statistics.mjs';
import { AGGREGATE_LOCATION_VALUES, aggregateSourceForLocation, serviceForLocation, tediLocationFilter } from './euda-tedi-display.mjs';
import {
	buildDimsComposition, buildEudaComposition, buildPreferredDetail, directMeasurementUnits, eudaSupported, filterPeriods, lastDate, locationMatches, weighted,
} from './sample-dashboard.mjs';

export const INSIGHT_MIN_N = Object.freeze({ rate: 20, measurement: 10, histogram: 20 });

const TEDI_COHORTS = Object.freeze([
	{ key: 'cocaine', soldAs: 'Cocaine', label: 'Cocaine' },
	{ key: 'mdma', soldAs: 'MDMA Tablets', label: 'MDMA tablets', tablet: true },
	{ key: 'mdma', soldAs: 'MDMA Powder', label: 'MDMA powder & crystal' },
	{ key: 'amphetamine', soldAs: 'Amphetamine', label: 'Amphetamine' },
	{ key: 'ketamine', soldAs: 'Ketamine', label: 'Ketamine' },
	{ key: 'heroin', soldAs: 'Heroin', label: 'Heroin' },
	{ key: 'cannabis', soldAs: 'Cannabis', label: 'Cannabis' },
]);

// Left over from the opium heroin is made from, or formed when heroin breaks down.
const PART_OF_HEROIN = new Set(['6monoacetylmorphine', 'morphine', 'codeine', 'acetylcodeine', '6acetylcodeine', 'noscapine', 'papaverine']);

const round = (value, digits = 1) => Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
const share = (count, total) => total ? round(count / total * 100, 1) : null;
const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] || 0), 0);
// The same 365-day years as the charts, so a card and the section below it count the same samples.
const shiftYears = (date, years) => !date ? '' : new Date(Date.parse(`${date}T00:00:00Z`) - (years * 365 - 1) * 86_400_000).toISOString().slice(0, 10);
const semester = (period) => { const match = String(period).match(/^(\d{4})[ -]H([12])$/); return match ? Number(match[1]) * 2 + Number(match[2]) : -Infinity; };
const has = (items, key) => items.some((item) => item.key === key);

/** "2025" for a full year of semesters, otherwise the first and last one. */
export const semesterRange = (periods) => {
	const sorted = [...new Set(periods.map((period) => String(period).replace('-', ' ')))].sort((a, b) => semester(a) - semester(b));
	if (!sorted.length) return '';
	const [first, last] = [sorted[0], sorted.at(-1)];
	if (first === last) return first;
	return first.endsWith('H1') && last.endsWith('H2') ? (first.slice(0, 4) === last.slice(0, 4) ? first.slice(0, 4) : `${first.slice(0, 4)}–${last.slice(0, 4)}`) : `${first} – ${last}`;
};

const countBy = (rows, itemsOf) => {
	const counts = new Map();
	for (const row of rows) for (const item of new Map(itemsOf(row).map((entry) => [entry.key, entry])).values()) {
		const current = counts.get(item.key) || { key: item.key, label: item.label, count: 0 };
		current.count += 1;
		counts.set(item.key, current);
	}
	return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
};

const tediScope = (euda, loc, location) => {
	const place = tediLocationFilter(location);
	const inPlace = (rows) => rows.filter((row) => locationMatches(row, place));
	const activity = place ? inPlace(loc.activity) : euda.activity;
	const latest = Math.max(...activity.map((row) => semester(row.period)));
	const between = (rows, from, to) => rows.filter((row) => semester(row.period) >= from && semester(row.period) <= to);
	const detail = place ? inPlace(loc.detail) : euda.detail;
	return {
		place,
		activity: between(activity, latest - 1, latest),
		detail: between(detail, latest - 1, latest),
		earlier: between(detail, latest - 3, latest - 2),
		cityActivity: between(inPlace(loc.activity), latest - 1, latest),
		cityDetail: between(inPlace(loc.detail), latest - 1, latest),
	};
};
const outcome = (rows) => {
	const only = weighted(rows, 'expectedOnly', 'nAdulteration'), more = weighted(rows, 'adulterants', 'nAdulteration'), absent = weighted(rows, 'notDetected', 'nAdulteration');
	return { n: only.n, only: round(only.value), more: round(more.value), absent: round(absent.value) };
};

/** Numeric bands for measured values: 20-point steps for purity, a round step for amounts. */
export const strengthBands = (values, unit) => {
	const sorted = [...values].sort((a, b) => a - b);
	if (!sorted.length) return [];
	const high = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.98))];
	const step = unit === '%' ? 20 : [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((size) => high / size <= 7) || 1000;
	const count = unit === '%' ? 5 : Math.max(1, Math.min(7, Math.floor(high / step) + 1));
	const bands = Array.from({ length: count }, (_, index) => ({
		from: index * step, to: unit !== '%' && index === count - 1 ? null : (index + 1) * step, count: 0,
	}));
	for (const value of sorted) bands[Math.min(count - 1, Math.floor(value / step))].count += 1;
	return bands.map((band) => ({ ...band, share: share(band.count, sorted.length) }));
};

export const buildSampleInsights = ({ data = null, euda, loc, resolver, key = '', location = '', warningService = '', dims = DIMS_STATISTICS }) => {
	const scope = aggregateSourceForLocation(location);
	const service = serviceForLocation(location);
	const name = (value, fallback) => resolver.name(value, fallback);
	const sections = [];
	const add = (section) => { if (section?.rows?.length) sections.push(section); };
	const tedi = ['all', 'tedi'].includes(scope) ? tediScope(euda, loc, location) : null;
	const period = tedi ? semesterRange(tedi.activity.map((row) => row.period)) : '';
	const cohorts = TEDI_COHORTS.filter((cohort) => !key || cohort.key === key);
	const cohortRows = (rows, cohort) => rows.filter((row) => row.soldAs === cohort.soldAs);
	const labScope = data && ['all', 'labs'].includes(scope);
	const labs = labScope ? data.records.filter((record) => record.role === 'individual' && (!service || record.sourceId === service)) : [];

	// What people hand in.
	if (tedi && !key) {
		const total = sum(tedi.activity, 'samples');
		const rows = TEDI_COHORTS.map((cohort) => { const count = sum(cohortRows(tedi.detail, cohort), 'n'); return { key: cohort.key, label: cohort.label, count, value: share(count, total) }; })
			.filter((row) => row.count).sort((a, b) => b.count - a.count);
		const other = total - sum(rows, 'count');
		if (other > 0) rows.push({ label: 'Everything else', count: other, value: share(other, total), other: true });
		add({ id: 'handed-in', kind: 'share', title: 'What people have tested', period, source: 'EUDA/TEDI', n: total, rows });
	}
	if (scope === 'dims' && !key) add({ id: 'handed-in', kind: 'share', title: 'What people have tested', period: '2025', source: 'DIMS Netherlands', n: dims.report.sampleCount, rows: dims.sampleMix.map((item) => ({ key: item.key === 'other' ? '' : item.key, label: item.label, value: item.percentage, other: item.key === 'other' })) });
	if (scope === 'labs' && !key) {
		const named = labs.filter((record) => record.statisticsEvidence.detected.length);
		add({ id: 'handed-in', kind: 'share', title: 'Most found substances', period: datesOf(named), source: labSource(service), n: named.length, overlap: true, rows: countBy(named, (record) => record.statisticsEvidence.detected).slice(0, 12).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count, value: share(item.count, named.length) })) });
	}

	// Did it contain what it was sold as?
	if (tedi) add({
		id: 'as-sold', kind: 'outcome', title: key ? `Sold as ${name(key)}` : 'Was it what it was sold as?', period, source: 'EUDA/TEDI',
		rows: cohorts.map((cohort) => ({ key: cohort.key, label: cohort.label, ...outcome(cohortRows(tedi.detail, cohort)) })).filter((row) => row.n >= INSIGHT_MIN_N.rate).sort((a, b) => a.absent - b.absent),
	});
	const soldGroups = labScope ? soldAsGroups(recentRecords(labs, 3), name).filter((group) => (!key || group.key === key) && group.records.length >= INSIGHT_MIN_N.rate) : [];
	if (scope === 'labs' || (key && !eudaSupported(key))) add({
		id: 'as-sold', kind: 'outcome', title: key ? `Sold as ${name(key)}` : 'Was it what it was sold as?', period: datesOf(soldGroups.flatMap((group) => group.records)), source: labSource(service),
		rows: soldGroups.slice(0, 12).map((group) => {
			const part = (...types) => share(group.outcomes.filter((type) => types.includes(type)).length, group.outcomes.length);
			return { key: group.key, label: key ? group.serviceLabel : group.label, detail: key || service ? '' : group.serviceLabel, n: group.records.length, only: part('expectedOnly'), more: part('additional'), absent: part('substitution', 'partial', 'noneDetected') };
		}),
	});
	// What else was in it.
	if (key) {
		const found = tedi ? buildEudaComposition(euda, loc, key, '1y', location, resolver) : null;
		const reported = found || buildDimsComposition(dims, key, '1y', location);
		if (reported) add({
			id: 'also-found', kind: 'share', title: `Also found in samples sold as ${name(key)}`, period: found ? period : '2025', source: found ? 'EUDA/TEDI' : 'DIMS Netherlands', n: found ? reported.total : null, overlap: true,
			rows: reported.labels.map((label, index) => { const point = reported.series[0].points[index]; return { key: point.key || resolver.key(label), label, count: point.n, value: point.value, approximate: point.approximate, detail: point.denominatorLabel ? `of ${point.denominatorLabel}` : '' }; }).filter((row) => row.value >= 0.5 && row.key !== key).slice(0, 10),
		});
		else if (labScope) {
			const sold = recentRecords(labs, 3).filter((record) => has(record.statisticsEvidence.expected, key) && has(record.statisticsEvidence.detected, key) && record.statisticsEvidence.detectionKnown);
			if (sold.length >= INSIGHT_MIN_N.rate) add({ id: 'also-found', kind: 'share', title: `Also found in samples sold as ${name(key)}`, period: datesOf(sold), source: sourceNames(sold), n: sold.length, overlap: true, rows: countBy(sold, (record) => record.statisticsEvidence.detected.filter((item) => item.key !== key)).slice(0, 10).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count, value: share(item.count, sold.length) })) });
		}
	}

	// Average strength.
	if (tedi) add({
		id: 'strength', kind: 'purity', title: 'Average purity', period, source: 'EUDA/TEDI',
		rows: cohorts.filter((cohort) => !cohort.tablet).map((cohort) => {
			const now = weighted(cohortRows(tedi.detail, cohort), 'mean', 'nMeasure'), before = weighted(cohortRows(tedi.earlier, cohort), 'mean', 'nMeasure');
			return { key: cohort.key, label: cohort.label, value: round(now.value), n: now.n, before: before.n >= INSIGHT_MIN_N.measurement ? round(before.value) : null, beforePeriod: semesterRange(cohortRows(tedi.earlier, cohort).map((row) => row.period)) };
		}).filter((row) => row.n >= INSIGHT_MIN_N.measurement).sort((a, b) => b.value - a.value),
	});
	if (scope === 'dims' || (scope === 'all' && key && !eudaSupported(key))) for (const kind of ['purity', 'amount']) add({
		id: `strength-dims-${kind}`, kind, title: kind === 'purity' ? 'Average purity' : 'Average content', period: '2025', source: 'DIMS Netherlands',
		rows: dims.measurements.filter((item) => (item.unit === '%') === (kind === 'purity') && (!key || item.key === key)).map((item) => ({ key: item.key, label: item.label, value: round(item.value), unit: item.unit, original: item.derived ? item.originalValue : null, originalUnit: item.originalUnit, originalBasis: item.originalBasis })),
	});

	// Measured amounts, one result at a time.
	if (labScope) {
		const subject = key || 'mdma';
		const units = directMeasurementUnits(data, subject, service);
		for (const unit of ['mg/tablet', '%']) {
			if (!units.has(unit) || (!key && unit === '%')) continue;
			const today = lastDate(data, 'individual', service);
			const read = (range) => buildSampleDetail(data, { view: 'content', substance: subject, unit, range, source: service, today });
			let detail = read('1y'), recent = true;
			if (detail.total < INSIGHT_MIN_N.histogram) { detail = read('all'); recent = false; }
			if (detail.total < INSIGHT_MIN_N.histogram) continue;
			const values = [...detail.values].sort((a, b) => a - b), middle = values.length / 2;
			const median = values.length % 2 ? values[Math.floor(middle)] : (values[middle - 1] + values[middle]) / 2;
			add({
				id: unit === '%' ? 'measured-purity' : 'measured-tablets', kind: 'histogram', unit, title: unit === '%' ? `Measured ${name(subject)} purity` : `Strength of ${name(subject)} tablets`, substance: subject,
				period: detail.labels.length ? `${detail.labels[0]}|${detail.labels.at(-1)}` : '', recent, source: detail.sources.map((item) => item.label).join(' + '), n: detail.total,
				summary: { median: round(median), low: round(values[Math.floor(values.length * 0.1)]), high: round(values[Math.ceil(values.length * 0.9) - 1]), max: round(values.at(-1)) },
				rows: strengthBands(values, unit),
			});
		}
	}

	// Something else than it was sold as. Services stay apart: an American and a French service see different markets.
	if (labScope) {
		const rows = soldGroups.map((group) => {
			const wrong = group.records.filter((record) => !has(record.statisticsEvidence.detected, group.key));
			return { ...group, wrong, value: share(wrong.length, group.records.length), found: countBy(wrong, (record) => record.statisticsEvidence.detected).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count, value: share(item.count, group.records.length) })) };
		}).filter((row) => row.wrong.length >= 3 && row.value >= 5).sort((a, b) => b.value - a.value);
		if (!key) add({ id: 'instead', kind: 'instead', title: 'Most often something else', period: datesOf(rows.flatMap((row) => row.records)), source: labSource(service), rows: rows.slice(0, 8).map((row) => ({ key: row.key, label: row.label, detail: service ? '' : row.serviceLabel, n: row.records.length, value: row.value, found: row.found.filter((item) => item.count > 1).slice(0, 3) })) });
		else {
			for (const row of rows) add({ id: `instead-${row.service}`, kind: 'share', title: `Found instead of ${name(key)}`, period: datesOf(row.records), source: row.serviceLabel, n: row.records.length, overlap: true, rows: row.found.filter((item) => item.count > 1).slice(0, 8) });
			// A vague name promises nothing in particular, so finding this in it is no surprise. "Dope" does promise an opioid.
			const somethingElse = (item) => !(item.key === 'heroin' && PART_OF_HEROIN.has(key)) && (!AMBIGUOUS_SOLD_AS.has(item.key) || (item.key === 'dope' && !resolver.isOpioid(key)));
			const surprise = recentRecords(labs, 3).filter((record) => record.statisticsEvidence.expected.length && record.statisticsEvidence.expected.every(somethingElse) && has(record.statisticsEvidence.detected, key) && !has(record.statisticsEvidence.expected, key));
			if (surprise.length >= 5) add({ id: 'turned-up', kind: 'count', title: `${name(key)} in samples sold as something else`, period: datesOf(surprise), source: sourceNames(surprise), n: surprise.length, note: `Samples that contained ${name(key)}, although they were sold under another name.${surprise.some((record) => record.statisticsEvidence.expected.length > 1) ? ' Some were sold as a mix and count for each name.' : ''}`, rows: countBy(surprise, (record) => record.statisticsEvidence.expected).slice(0, 8).map((item) => ({ key: item.key, label: `Sold as ${item.key === 'dope' ? 'dope (street name for heroin)' : name(item.key, item.label)}`, count: item.count })) });
		}
	}
	// Warnings.
	if (data && scope === 'all') {
		const today = lastDate(data, 'warning', warningService);
		const from = shiftYears(today, 1), warnedBy = warningService ? SAMPLE_SOURCE_CONFIG[warningService].label : 'Warning services';
		const named = (record) => [...record.statisticsEvidence.expected, ...record.statisticsEvidence.detected];
		const recent = data.records.filter((record) => record.role === 'warning' && (!warningService || record.sourceId === warningService) && record.date >= from && (!key || has(named(record), key)));
		if (!key) add({ id: 'warned', kind: 'count', title: 'Most named in warnings', period: `${from.slice(0, 7)}|${today.slice(0, 7)}`, source: warnedBy, n: recent.length, overlap: true, rows: countBy(recent, named).slice(0, 10).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count })) });
		else {
			const sold = recent.filter((record) => has(record.statisticsEvidence.expected, key));
			if (sold.length >= 5) add({ id: 'warned', kind: 'count', title: `Found in warnings for ${name(key)}`, period: `${from.slice(0, 7)}|${today.slice(0, 7)}`, source: warnedBy, n: sold.length, overlap: true, rows: countBy(sold, (record) => record.statisticsEvidence.detected).slice(0, 8).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count })) });
		}
		if (!warningService) add({ id: 'warning-services', kind: 'count', title: 'Warnings by service', period: `${from.slice(0, 7)}|${today.slice(0, 7)}`, source: warnedBy, n: recent.length, rows: countBy(recent, (record) => [{ key: record.sourceId, label: SAMPLE_SOURCE_CONFIG[record.sourceId].label }]).map((item) => ({ label: item.label, count: item.count, view: 'warnings', location: `source|${item.key}` })) });
	}

	// Where.
	if (tedi && !/^city\|/.test(location)) {
		const country = /^country\|/.test(location);
		const placeOf = (row) => country ? row.city : row.country;
		const countOf = key ? 'n' : 'samples';
		const rows = key ? tedi.cityDetail.filter((row) => cohorts.some((cohort) => cohort.soldAs === row.soldAs)) : tedi.cityActivity;
		const places = new Map();
		for (const row of rows) places.set(placeOf(row), (places.get(placeOf(row)) || 0) + (row[countOf] || 0));
		const list = [...places].map(([label, count]) => ({ label, count, location: country ? `city|${location.split('|')[1]}|${label}` : `country|${label}` }));
		if (!key && scope === 'all') list.push({ label: 'Netherlands', count: dims.report.sampleCount, location: AGGREGATE_LOCATION_VALUES.dims, detail: 'DIMS' });
		add({ id: 'places', kind: 'count', title: country ? 'Samples by city' : 'Samples by country', period, source: !key && scope === 'all' ? 'EUDA/TEDI + DIMS' : 'EUDA/TEDI', n: sum(list, 'count'), rows: list.filter((row) => row.count).sort((a, b) => b.count - a.count).slice(0, 14) });
		for (const cohort of cohorts.filter(() => key)) {
			const byPlace = new Map();
			for (const row of cohortRows(tedi.cityDetail, cohort)) { if (!byPlace.has(placeOf(row))) byPlace.set(placeOf(row), []); byPlace.get(placeOf(row)).push(row); }
			const strengths = [...byPlace].map(([label, group]) => { const mean = weighted(group, 'mean', 'nMeasure'); return { label, value: round(mean.value), n: mean.n, location: country ? `city|${location.split('|')[1]}|${label}` : `country|${label}` }; }).filter((row) => row.n >= INSIGHT_MIN_N.measurement).sort((a, b) => b.value - a.value);
			if (strengths.length > 1) add({ id: `strength-places-${cohort.tablet ? 'tablet' : 'powder'}`, kind: cohort.tablet ? 'amount' : 'purity', title: `${cohort.label}: average ${cohort.tablet ? 'content' : 'purity'} by ${country ? 'city' : 'country'}`, period, source: 'EUDA/TEDI', rows: strengths.slice(0, 14) });
		}
	}

	// Services behind the laboratory results, and yearly reports that only give totals.
	if (labScope && !service) {
		const matching = key ? labs.filter((record) => has(record.statisticsEvidence.expected, key) || has(record.statisticsEvidence.detected, key)) : labs;
		add({ id: 'services', kind: 'count', title: 'Laboratory results', period: datesOf(matching), source: key ? `Sold as or containing ${name(key)}` : 'One result per sample', n: matching.length, rows: countBy(matching, (record) => [{ key: record.sourceId, label: SAMPLE_SOURCE_CONFIG[record.sourceId].label }]).map((item) => ({ label: item.label, count: item.count, period: datesOf(matching.filter((record) => record.sourceId === item.key)), location: `source|${item.key}` })) });
	}
	if (data && scope === 'all' && !key) add({
		id: 'reports', kind: 'report', title: 'Yearly reports', rows: [...(data.reports || [])].sort((a, b) => b.coverage.to.localeCompare(a.coverage.to)).map((report) => ({ label: report.title, url: report.sourceUrl, count: report.sampleCount, value: report.metrics.find((metric) => metric.label === 'Consistent with presumed')?.value ?? null })),
	});
	return sections;
};

function datesOf(records) {
	let first = '', last = '';
	for (const { date } of records) if (date) { if (!first || date < first) first = date; if (date > last) last = date; }
	return first ? `${first.slice(0, 7)}|${last.slice(0, 7)}` : '';
}
function recentRecords(records, years) {
	const last = records.reduce((latest, record) => record.date > latest ? record.date : latest, '');
	const from = last && shiftYears(last, years);
	return records.filter((record) => record.date && record.date >= from);
}
function labSource(service) { return service ? SAMPLE_SOURCE_CONFIG[service].label : 'Laboratory results'; }
function sourceNames(records) { return [...new Set(records.map((record) => SAMPLE_SOURCE_CONFIG[record.sourceId].label))].join(' + '); }

// One group per substance and service, largest first.
function soldAsGroups(records, name) {
	const groups = new Map();
	for (const record of records) {
		const result = record.statisticsEvidence.expected.length === 1 && outcomeFor(record);
		if (!result) continue;
		const [sold] = record.statisticsEvidence.expected, id = `${sold.key}|${record.sourceId}`;
		if (!groups.has(id)) groups.set(id, { key: sold.key, label: name(sold.key, sold.label), service: record.sourceId, serviceLabel: SAMPLE_SOURCE_CONFIG[record.sourceId].label, records: [], outcomes: [] });
		groups.get(id).records.push(record);
		groups.get(id).outcomes.push(result.type);
	}
	return [...groups.values()].sort((a, b) => b.records.length - a.records.length);
}

/** The four cards: the value shown, and the same detail the card opens. */
export const buildSampleCards = ({ data = null, euda, loc, resolver, key = '', location = '', dims = DIMS_STATISTICS }) => {
	const scope = aggregateSourceForLocation(location), service = serviceForLocation(location);
	const needsRecords = (view) => !data && (view === 'warnings' || scope === 'labs' || (key && !eudaSupported(key)));
	const detail = (view, options = {}) => needsRecords(view) ? null : buildPreferredDetail(data, euda, loc, { view, substance: key, range: '1y', contentView: 'trend', location, ...options }, dims, resolver);
	const subject = key || 'mdma';
	const units = data ? directMeasurementUnits(data, subject, service) : new Set();
	const unit = eudaSupported(subject) && scope !== 'labs' ? (subject === 'mdma' ? 'mg/tablet' : '%') : [...units][0] || dimsMeasurementsFor(subject)[0]?.unit || '%';
	const content = { substance: subject, unit };
	let soldAs = key ? detail('sold-as') : null, soldAsTrend = key ? detail('sold-as', { range: 'all' }) : null;
	if (!key && scope !== 'labs') {
		// All drugs together, from the same rows as the section below the cards.
		const rows = scope === 'dims' ? [] : tediLocationFilter(location) ? loc.detail.filter((row) => locationMatches(row, tediLocationFilter(location))) : euda.detail;
		const current = filterPeriods(rows, '1y'), result = outcome(current);
		const periods = [...new Set(rows.map((row) => row.period))].sort();
		soldAs = { euda: true, total: result.n, summary: { n: result.n, presentRate: result.n ? round(100 - result.absent) : null, onlyRate: result.only }, labels: [...new Set(current.map((row) => row.period.replace('-', ' ')))] };
		soldAsTrend = { labels: periods.map((value) => value.replace('-', ' ')), series: [{ points: periods.map((value) => ({ value: round(100 - outcome(rows.filter((row) => row.period === value)).absent) })) }] };
	} else if (!key && data) {
		const records = data.records.filter((record) => record.role === 'individual' && (!service || record.sourceId === service));
		const assessed = recentRecords(records, 1).map(outcomeFor).filter(Boolean);
		soldAs = { total: assessed.length, summary: { n: assessed.length, presentRate: assessed.length >= INSIGHT_MIN_N.rate ? share(assessed.filter((result) => ['expectedOnly', 'additional'].includes(result.type)).length, assessed.length) : null }, labels: [] };
		soldAsTrend = null;
	}
	// Too few recent measurements for an average: use all of them, and the card says so.
	const contentTrend = needsRecords('content') ? null : detail('content', { ...content, range: 'all' });
	let contentNow = needsRecords('content') ? null : detail('content', content);
	if (contentNow?.directFallback && !(contentNow.total >= 5)) contentNow = contentTrend;
	return {
		subject, unit,
		activity: { now: detail('activity'), trend: detail('activity', { range: 'all' }) },
		content: { now: contentNow, trend: contentTrend },
		soldAs: { now: soldAs, trend: soldAsTrend },
		warnings: { now: data ? detail('warnings', { location: '' }) : null, trend: data ? detail('warnings', { location: '', range: 'all' }) : null },
	};
};
