// The four categories of Samples > Stats: their cards, and the graph and sections inside each. Pure: takes decoded data, returns rows to draw.
// Every service counts towards the same result, once: see sample-combined.mjs. `sources` says which ones a section uses.
import { DIMS_STATISTICS, dimsDetectedFor, dimsMeasurementsFor } from './dims-statistics.mjs';
import { TEDI_TABLES } from './sample-combined.mjs';
import { SAMPLE_SOURCE_CONFIG } from './sample-sources.mjs';
import { sampleStatView } from './sample-stat-views.mjs';
import { AMBIGUOUS_SOLD_AS, SAMPLE_STATISTICS_RANGE_CONFIG, buildSampleDetail, outcomeFor } from './sample-statistics.mjs';
import { AGGREGATE_LOCATION_VALUES, aggregateSourceForLocation, normaliseAggregateMode, serviceForLocation, tediLocationFilter } from './euda-tedi-display.mjs';
import {
	allowsTedi, buildDimsComposition, buildEudaComposition, buildPreferredDetail, detailRowsFor, dimsHasDetected, dimsHasOutcome, dimsVisibleForRange, directMeasurementUnits, eudaSupported, filterPeriods, lastDate, locationMatches, weighted,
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
// Comes along from the plant or from production, so nobody mixed it in.
const LEFTOVERS = { cannabis: /^(?:thc|cb[cdgn]|cannab)/, amphetamine: /^dpia$/, cocaine: /ecgon|cinnamoyl|norcocaine|tropacocaine|truxill/, fentanyl: /4anpp|norfentanyl/, lsd: /^isolsd$/ };
const comesAlong = (soldAs, found) => soldAs === 'heroin' ? PART_OF_HEROIN.has(found) : Boolean(LEFTOVERS[soldAs]?.test(found));

const round = (value, digits = 1) => Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
const share = (count, total) => total ? round(count / total * 100, 1) : null;
const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] || 0), 0);
// The same 365-day years as the charts, so a card and the section below it count the same samples.
const shiftDays = (date, days) => !date ? '' : new Date(Date.parse(`${date}T00:00:00Z`) - (days - 1) * 86_400_000).toISOString().slice(0, 10);
const shiftYears = (date, years) => shiftDays(date, years * 365);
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

const tediScope = (loc, location) => {
	const place = tediLocationFilter(location), inPlace = (rows) => rows.filter((row) => locationMatches(row, place));
	const activity = inPlace(loc.activity), detail = inPlace(loc.detail);
	// The last year of TEDI, with what single services have published since.
	const latest = Math.max(...(activity.some((row) => !row.source) ? activity.filter((row) => !row.source) : activity).map((row) => semester(row.period)));
	const between = (rows, from, to = Infinity) => rows.filter((row) => semester(row.period) >= from && semester(row.period) <= to);
	return { place, activity: between(activity, latest - 1), detail: between(detail, latest - 1), earlier: between(detail, latest - 3, latest - 2) };
};
const usedIn = (rows) => [...new Set(rows.map((row) => row.source || 'tedi'))];
const servicesIn = (records) => [...new Set(records.map((record) => record.sourceId))];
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

export const buildSampleInsights = ({ data = null, loc: tables, resolver, key = '', location = '', warningService = '', dims = DIMS_STATISTICS }) => {
	const loc = tablesFor(tables, location);
	const scope = aggregateSourceForLocation(location);
	const service = serviceForLocation(location);
	const name = (value, fallback) => resolver.name(value, fallback);
	const sections = [];
	const add = (section) => { if (section?.rows?.length) sections.push(section); };
	const tedi = ['all', 'tedi'].includes(scope) ? tediScope(loc, location) : null;
	const period = tedi ? semesterRange(tedi.activity.map((row) => row.period)) : '';
	const cohorts = TEDI_COHORTS.filter((cohort) => !key || cohort.key === key);
	const cohortRows = (rows, cohort) => rows.filter((row) => row.soldAs === cohort.soldAs);
	const labScope = data && ['all', 'labs'].includes(scope);
	// Counted back from the last result of the service, also when only one substance's results are loaded.
	const recentRecords = (records, years) => { const from = shiftYears(lastDate(data, 'individual', service), years); return records.filter((record) => record.date && record.date >= from); };
	const labs = labScope ? data.records.filter((record) => record.role === 'individual' && (!service || record.sourceId === service)) : [];
	// About how many samples of a drug the Dutch report is based on. It rounds its shares, so this only weighs a percentage.
	const dutchSamples = (soldAs) => scope === 'all' ? sum(dims.sampleMix.filter((item) => item.key === soldAs), 'percentage') / 100 * dims.report.sampleCount : 0;
	const withDutch = (rows, n, soldAs) => {
		const dutch = dutchSamples(soldAs), found = dutch ? dimsDetectedFor(soldAs).filter((item) => item.identifiedKey !== soldAs && !item.identifiedKey.startsWith('no-')) : [];
		if (!found.length) return { rows, dutch: false };
		const all = new Map(rows.map((row) => [row.key, row]));
		for (const item of found) { const own = all.get(item.identifiedKey); all.set(item.identifiedKey, { key: item.identifiedKey, label: own?.label || item.label, value: round(((own?.value || 0) * n + item.percentage * dutch) / (n + dutch)) }); }
		return { rows: [...all.values()].sort((a, b) => b.value - a.value), dutch: true };
	};

	// What people hand in. Services that don't say what a sample was sold as can't take part in the shares.
	if (tedi && !key) {
		const named = tedi.activity.filter((row) => row.source !== 'dims'), total = named.reduce((count, row) => count + (row.source ? row.named : row.samples), 0);
		const dutch = scope === 'all' && tedi.activity.some((row) => row.source === 'dims') ? dims.report.sampleCount : 0;
		const shareOf = (count, percentage) => round((count + percentage / 100 * dutch) / (total + dutch) * 100);
		const dutchMix = { 'MDMA Tablets': 'Ecstasy tablets', 'MDMA Powder': 'MDMA powder' };
		const rows = TEDI_COHORTS.map((cohort) => {
			const mix = dims.sampleMix.find((item) => dutchMix[cohort.soldAs] ? item.label === dutchMix[cohort.soldAs] : item.key === cohort.key);
			return { key: cohort.key, label: cohort.label, value: shareOf(sum(cohortRows(tedi.detail, cohort), 'n'), mix?.percentage || 0) };
		}).filter((row) => row.value).sort((a, b) => b.value - a.value);
		const other = round(100 - sum(rows, 'value'));
		if (other > 0) rows.push({ label: 'Everything else', value: other, other: true });
		add({ id: 'handed-in', kind: 'share', title: 'What people have tested', period, sources: usedIn(tedi.activity.filter((row) => row.source !== 'energycontrol')), n: total + dutch, rows, note: dutch ? 'The Dutch report rounds its shares to whole percentages, so these are close but not exact.' : '' });
	}
	if (scope === 'dims' && !key) add({ id: 'handed-in', kind: 'share', title: 'What people have tested', period: '2025', sources: ['dims'], n: dims.report.sampleCount, rows: dims.sampleMix.map((item) => ({ key: item.key === 'other' ? '' : item.key, label: item.label, value: item.percentage, other: item.key === 'other' })) });
	if (scope === 'labs' && !key) {
		const named = labs.filter((record) => record.statisticsEvidence.detected.length);
		add({ id: 'handed-in', kind: 'share', title: 'Most found substances', period: datesOf(named), sources: servicesIn(named), n: named.length, overlap: true, rows: countBy(named, (record) => record.statisticsEvidence.detected).slice(0, 12).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count, value: share(item.count, named.length) })) });
	}

	// Did it contain what it was sold as? One row per drug: from the tables, or from single results when TEDI has no table for it.
	const single = scope === 'all' && (!key || !eudaSupported(key)) || scope === 'labs';
	const groups = labScope && single ? soldAsGroups(recentRecords(labs, 3), name).filter((group) => (!key || group.key === key) && (scope === 'labs' || !TEDI_TABLES[group.key]) && group.records.length >= INSIGHT_MIN_N.rate) : [];
	const groupPeriod = (group) => { const [first, last] = datesOf(group.records).split('|').map((date) => date.slice(0, 4)); return first === last ? first : `${first}–${last}`; };
	const tableRows = tedi ? cohorts.map((cohort) => ({ key: cohort.key, label: cohort.label, ...outcome(cohortRows(tedi.detail, cohort)) })).filter((row) => row.n >= INSIGHT_MIN_N.rate) : [];
	// For one drug the graph already says this, unless it comes in two kinds.
	if (!key || tableRows.length > 1) add({
		id: 'as-sold', kind: 'outcome', title: key ? `Sold as ${name(key)}` : 'Was it what it was sold as?', period: tableRows.length ? period : datesOf(groups.flatMap((group) => group.records)),
		sources: [...new Set([...(tableRows.length ? usedIn(tedi.detail.filter((row) => row.nAdulteration && cohorts.some((cohort) => cohort.soldAs === row.soldAs))) : []), ...servicesIn(groups.flatMap((group) => group.records))])],
		rows: [...tableRows, ...groups.map((group) => {
			const part = (...types) => share(group.outcomes.filter((type) => types.includes(type)).length, group.outcomes.length);
			return { key: group.key, label: group.label, detail: tableRows.length ? groupPeriod(group) : '', n: group.records.length, only: part('expectedOnly'), more: part('additional'), absent: part('substitution', 'partial', 'noneDetected') };
		})].sort((a, b) => b.absent - a.absent),
	});

	// What turns up next to a drug, or in its place.
	const otherwise = (soldAs) => {
		const known = tedi && TEDI_TABLES[soldAs] ? buildEudaComposition({ source: '' }, loc, soldAs, '1y', location) : null;
		if (known) {
			const rows = known.labels.map((label, index) => ({ key: known.series[0].points[index].key, label, count: known.series[0].points[index].n, value: known.series[0].points[index].value }));
			return { n: known.total, period, sources: known.sources.map((item) => item.key), ...withDutch(rows, known.total, soldAs) };
		}
		const sold = single || !tedi ? recentRecords(labs, 3).filter((record) => record.statisticsEvidence.expected.length === 1 && has(record.statisticsEvidence.expected, soldAs) && record.statisticsEvidence.detectionKnown) : [];
		if (sold.length < INSIGHT_MIN_N.rate) return null;
		const rows = countBy(sold, (record) => record.statisticsEvidence.detected.filter((item) => item.key !== soldAs)).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count, value: share(item.count, sold.length) }));
		return { n: sold.length, period: datesOf(sold), sources: servicesIn(sold), ...withDutch(rows, sold.length, soldAs) };
	};
	const dutchNote = 'The Dutch report counts by an estimate of how many samples it is based on.';
	if (key && scope !== 'dims') {
		const found = otherwise(key), rows = (found?.rows || []).filter((row) => row.value >= 0.5 && row.key !== key).slice(0, 10);
		add({ id: 'also-found', kind: 'share', title: `Also found in samples sold as ${name(key)}`, period: found?.period, sources: [...found?.sources || [], ...(found?.dutch ? ['dims'] : [])], n: found?.n, overlap: true, rows, note: found?.dutch ? dutchNote : '' });
	} else if (key) {
		const reported = buildDimsComposition(dims, key, '1y', location);
		if (reported) add({
			id: 'also-found', kind: 'share', title: `Also found in samples sold as ${name(key)}`, period: '2025', sources: ['dims'], overlap: true,
			rows: reported.labels.map((label, index) => { const point = reported.series[0].points[index]; return { key: resolver.key(label), label, value: point.value, approximate: point.approximate, detail: point.denominatorLabel ? `of ${point.denominatorLabel}` : '' }; }).filter((row) => row.value >= 0.5 && row.key !== key),
		});
	} else if (scope !== 'dims') {
		const drugs = [...new Set([...(tedi ? Object.keys(TEDI_TABLES) : []), ...groups.map((group) => group.key)])], used = new Set();
		const rows = drugs.map((soldAs) => {
			const found = otherwise(soldAs), items = (found?.rows || []).filter((item) => item.value >= 1 && item.count !== 1 && !comesAlong(soldAs, item.key)).slice(0, 4).map(({ key: item, label, value }) => ({ key: item, label, value }));
			if (!items.length || found.n < INSIGHT_MIN_N.rate) return null;
			for (const source of [...found.sources, ...(found.dutch ? ['dims'] : [])]) used.add(source);
			return { key: soldAs, label: name(soldAs), n: found.n, value: items[0].value, found: items };
		}).filter(Boolean).sort((a, b) => b.value - a.value);
		add({ id: 'also-found', kind: 'mixed', title: 'What else was in it', period: tedi ? period : datesOf(groups.flatMap((group) => group.records)), sources: [...used], note: `Found next to, or instead of, what it was sold as. What comes along from the plant or from production is left out.${used.has('dims') ? ` ${dutchNote}` : ''}`, rows });
	}

	// Average strength.
	const strengthRows = (cohort) => cohortRows(tedi.detail, cohort).filter((row) => row.nMeasure > 0);
	if (tedi && !key) add({
		id: 'strength', kind: 'purity', title: 'Average purity', period, sources: usedIn(cohorts.filter((cohort) => !cohort.tablet).flatMap(strengthRows)),
		rows: cohorts.filter((cohort) => !cohort.tablet).map((cohort) => {
			const now = weighted(strengthRows(cohort), 'mean', 'nMeasure'), before = weighted(cohortRows(tedi.earlier, cohort), 'mean', 'nMeasure');
			return { key: cohort.key, label: cohort.label, value: round(now.value), n: now.n, before: before.n >= INSIGHT_MIN_N.measurement ? round(before.value) : null, beforePeriod: semesterRange(cohortRows(tedi.earlier, cohort).map((row) => row.period)) };
		}).filter((row) => row.n >= INSIGHT_MIN_N.measurement).sort((a, b) => b.value - a.value),
	});
	if (scope === 'dims') for (const kind of ['purity', 'amount']) add({
		id: `strength-dims-${kind}`, kind, title: kind === 'purity' ? 'Average purity' : 'Average content', period: '2025', sources: ['dims'],
		rows: dims.measurements.filter((item) => (item.unit === '%') === (kind === 'purity') && (!key || item.key === key)).map((item) => ({ key: item.key, label: item.label, value: round(item.value), unit: item.unit, original: item.derived ? item.originalValue : null, originalUnit: item.originalUnit, originalBasis: item.originalBasis })),
	});

	// Measured amounts, one result at a time. Drugs with a table have their spread in the graph.
	if (labScope && (scope === 'labs' || (key && !eudaSupported(key)))) {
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
				period: detail.labels.length ? `${detail.labels[0]}|${detail.labels.at(-1)}` : '', recent, sources: detail.sources.map((item) => item.key), n: detail.total,
				summary: { median: round(median), low: round(values[Math.floor(values.length * 0.1)]), high: round(values[Math.ceil(values.length * 0.9) - 1]), max: round(values.at(-1)) },
				rows: strengthBands(values, unit),
			});
		}
	}

	// What it was when it wasn't what it was sold as, and where the drug itself turned up. Only single results can tell.
	if (labScope && key) {
		const sold = recentRecords(labs, 3).filter((record) => record.statisticsEvidence.expected.length === 1 && has(record.statisticsEvidence.expected, key) && outcomeFor(record));
		const wrong = sold.filter((record) => !has(record.statisticsEvidence.detected, key)), named = wrong.filter((record) => record.statisticsEvidence.detected.length);
		// When that is most of them, the list above already says what they were.
		if (named.length >= 10 && wrong.length < sold.length / 2) add({ id: 'instead', kind: 'share', title: `When there was no ${name(key)} in it`, period: datesOf(named), sources: servicesIn(named), n: named.length, overlap: true, rows: countBy(named, (record) => record.statisticsEvidence.detected).filter((item) => item.count > 1).slice(0, 8).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count, value: share(item.count, named.length) })) });
		// A vague name promises nothing in particular, so finding this in it is no surprise. "Dope" does promise an opioid.
		const somethingElse = (item) => !(item.key === 'heroin' && PART_OF_HEROIN.has(key)) && (!AMBIGUOUS_SOLD_AS.has(item.key) || (item.key === 'dope' && !resolver.isOpioid(key)));
		const surprise = recentRecords(labs, 3).filter((record) => record.statisticsEvidence.expected.length && record.statisticsEvidence.expected.every(somethingElse) && has(record.statisticsEvidence.detected, key) && !has(record.statisticsEvidence.expected, key));
		if (surprise.length >= 5) add({ id: 'turned-up', kind: 'count', title: `${name(key)} in samples sold as something else`, period: datesOf(surprise), sources: servicesIn(surprise), n: surprise.length, note: `Samples that contained ${name(key)}, although they were sold under another name.${surprise.some((record) => record.statisticsEvidence.expected.length > 1) ? ' Some were sold as a mix and count for each name.' : ''}`, rows: countBy(surprise, (record) => record.statisticsEvidence.expected).slice(0, 8).map((item) => ({ key: item.key, label: `Sold as ${item.key === 'dope' ? 'dope (street name for heroin)' : name(item.key, item.label)}`, count: item.count })) });
	}
	// Warnings.
	if (data && scope === 'all') {
		const today = lastDate(data, 'warning', warningService), from = shiftYears(today, 1), period = `${from.slice(0, 7)}|${today.slice(0, 7)}`;
		const named = (record) => [...record.statisticsEvidence.expected, ...record.statisticsEvidence.detected];
		const recent = data.records.filter((record) => record.role === 'warning' && (!warningService || record.sourceId === warningService) && record.date >= from && (!key || has(record.statisticsEvidence.expected, key)));
		const rows = countBy(recent, key ? (record) => record.statisticsEvidence.detected : named).slice(0, 10).map((item) => ({ key: item.key, label: name(item.key, item.label), count: item.count }));
		if (!key || recent.length >= 5) add({ id: 'warned', kind: 'count', title: key ? `Found in warnings for ${name(key)}` : 'Most named in warnings', period, sources: servicesIn(recent), n: recent.length, overlap: true, rows });
	}

	// Where.
	if (tedi && !/^city\|/.test(location)) {
		const country = /^country\|/.test(location) ? location.split('|')[1] : '', where = country ? 'city' : 'country';
		// A country without TEDI has one service, which is its own choice in the location list.
		const link = (rows) => { const own = rows.every((row) => row.source) && rows[0].source; return own ? `source|${own}` : country ? `city|${country}|${rows[0].city}` : `country|${rows[0].country}`; };
		const byPlace = (rows) => { const places = new Map(); for (const row of rows) if (row[where]) places.set(row[where], [...places.get(row[where]) || [], row]); return [...places]; };
		const isListed = new Set(loc.activity.filter((row) => !row.source).map((row) => row.country)), linkOf = (rows) => country || !isListed.has(rows[0].country) ? link(rows) : `country|${rows[0].country}`;
		const field = key ? 'n' : 'samples', counted = (key ? tedi.detail.filter((row) => cohorts.some((cohort) => cohort.soldAs === row.soldAs) || (key === 'mdma' && row.soldAs === 'MDMA')) : tedi.activity).filter((row) => row[field] > 0);
		const list = byPlace(counted).map(([label, rows]) => ({ label, count: sum(rows, field), location: linkOf(rows) })).sort((a, b) => b.count - a.count);
		add({ id: 'places', kind: 'count', title: `Samples by ${where}`, period, sources: usedIn(counted), n: sum(list, 'count'), rows: list.slice(0, 14) });
		// Without a substance the graph is about MDMA tablets, so this list is too.
		for (const cohort of key ? cohorts : cohorts.filter((item) => item.tablet)) {
			const unit = cohort.tablet ? 'mg/tablet' : '%', measured = strengthRows(cohort), dutch = scope === 'all' && dims.measurements.find((item) => item.key === cohort.key && item.unit === unit && (cohort.key !== 'mdma' || cohort.tablet));
			const rows = byPlace(measured).map(([label, group]) => { const mean = weighted(group, 'mean', 'nMeasure'); return { label, value: round(mean.value), n: mean.n, location: linkOf(group) }; }).filter((row) => row.n >= INSIGHT_MIN_N.measurement);
			if (dutch) rows.push({ label: 'Netherlands', value: round(dutch.value), original: dutch.originalValue, originalUnit: dutch.originalUnit, originalBasis: dutch.originalBasis, location: AGGREGATE_LOCATION_VALUES.dims });
			if (rows.length > 1) add({ id: `strength-places-${cohort.tablet ? 'tablet' : 'powder'}`, kind: cohort.tablet ? 'amount' : 'purity', title: `${cohort.label}: average ${cohort.tablet ? 'content' : 'purity'} by ${where}`, period, sources: [...usedIn(measured), ...(dutch ? ['dims'] : [])], rows: rows.sort((a, b) => b.value - a.value).slice(0, 14), note: dutch ? 'The Netherlands only publishes this average, not how many samples it is based on. That is why it is listed here and not part of the graph.' : '' });
		}
	}
	return sections;
};

function datesOf(records) {
	let first = '', last = '';
	for (const { date } of records) if (date) { if (!first || date < first) first = date; if (date > last) last = date; }
	return first ? `${first.slice(0, 7)}|${last.slice(0, 7)}` : '';
}
// One group per substance, the largest first.
function soldAsGroups(records, name) {
	const groups = new Map();
	for (const record of records) {
		const result = record.statisticsEvidence.expected.length === 1 && outcomeFor(record);
		if (!result) continue;
		const [sold] = record.statisticsEvidence.expected;
		if (!groups.has(sold.key)) groups.set(sold.key, { key: sold.key, label: name(sold.key, sold.label), records: [], outcomes: [] });
		groups.get(sold.key).records.push(record);
		groups.get(sold.key).outcomes.push(result.type);
	}
	return [...groups.values()].sort((a, b) => b.records.length - a.records.length);
}

/** The numbers for a place: from every service, or only what TEDI itself reports when that is asked for. */
const tablesFor = (loc, location) => {
	if (location !== AGGREGATE_LOCATION_VALUES.tedi) return loc;
	const own = (rows) => rows.filter((row) => !row.source);
	return { ...loc, activity: own(loc.activity), detail: own(loc.detail), contents: own(loc.contents) };
};

/** Totals per source, for the list of sources and the services there are to choose from. */
export const buildSampleSources = ({ data, euda, loc }) => {
	const counts = {}, activity = loc.activity.filter((row) => !row.source), periods = activity.map((row) => row.period).sort();
	for (const { sourceId } of data?.records || []) counts[sourceId] = (counts[sourceId] || 0) + 1;
	const reports = [...(data?.reports || [])].sort((a, b) => b.coverage.to.localeCompare(a.coverage.to)).map((report) => ({ label: report.title, url: report.sourceUrl, count: report.sampleCount }));
	return { counts, reports, tedi: { ...euda, label: euda.source, samples: sum(activity, 'samples'), from: periods[0], to: periods.at(-1) } };
};

/** How often samples contained what they were sold as, all substances together. */
const buildSoldAsTotal = ({ data, euda, loc, location, range }) => {
	const scope = aggregateSourceForLocation(location), service = serviceForLocation(location), place = tediLocationFilter(location);
	const total = { view: 'sold-as', key: 'total', unit: '%', contentView: 'trend', euda: scope !== 'labs', total: 0, summary: { n: 0 }, sources: [], labels: [], series: [] };
	const series = (points) => [{ key: 'total', label: 'Contained it', points: points.map(({ n, present }) => ({ n, value: present })) }, { key: 'total', label: 'Only that', dashed: true, points: points.map(({ n, only }) => ({ n, value: only })) }];
	// DIMS only reports this per substance.
	if (scope === 'dims') return total;
	if (scope !== 'labs') {
		const rows = filterPeriods(loc.detail.filter((row) => row.nAdulteration > 0 && locationMatches(row, place)), range), counts = new Map(), last = rows.reduce((latest, row) => !row.source && row.period > latest ? row.period : latest, '');
		for (const row of rows) counts.set(row.source || 'tedi', (counts.get(row.source || 'tedi') || 0) + row.nAdulteration);
		const rates = (list) => { const result = outcome(list); return { n: result.n, present: result.n ? round(100 - result.absent) : null, only: result.only }; };
		const all = rates(rows), periods = [...new Set(rows.map((row) => row.period))].sort(), newerFrom = last ? periods.findIndex((value) => value > last) : -1;
		return { ...total, ...(newerFrom > 0 && { newerFrom, newerSources: usedIn(rows.filter((row) => row.period > last)) }), total: all.n, summary: { n: all.n, presentRate: all.present, onlyRate: all.only }, sources: [...counts].map(([key, count]) => ({ key, label: key === 'tedi' ? euda.source : SAMPLE_SOURCE_CONFIG[key].label, count })), labels: periods.map((value) => value.replace('-', ' ')), series: series(periods.map((value) => rates(rows.filter((row) => row.period === value)))) };
	}
	const records = data.records.filter((record) => record.role === 'individual' && record.date && (!service || record.sourceId === service));
	const days = SAMPLE_STATISTICS_RANGE_CONFIG[range]?.days, last = records.reduce((latest, record) => record.date > latest ? record.date : latest, ''), from = days ? shiftDays(last, days) : '';
	const assessed = records.filter((record) => record.date >= from).map((record) => ({ sourceId: record.sourceId, half: Number(record.date.slice(0, 4)) * 2 + (record.date.slice(5, 7) > '06' ? 1 : 0), type: outcomeFor(record)?.type })).filter((item) => item.type);
	const rates = (list) => { const part = (...types) => list.length >= INSIGHT_MIN_N.rate ? share(list.filter((item) => types.includes(item.type)).length, list.length) : null; return { n: list.length, present: part('expectedOnly', 'additional'), only: part('expectedOnly') }; };
	const all = rates(assessed), halves = assessed.map((item) => item.half), first = Math.min(...halves), groups = new Map();
	for (const item of assessed) { if (!groups.has(item.half)) groups.set(item.half, []); groups.get(item.half).push(item); }
	const steps = assessed.length ? Array.from({ length: Math.max(...halves) - first + 1 }, (_, index) => first + index) : [];
	return {
		...total, directFallback: true, total: all.n, summary: { n: all.n, presentRate: all.present, onlyRate: all.only },
		sources: countBy(assessed, (item) => [{ key: item.sourceId, label: SAMPLE_SOURCE_CONFIG[item.sourceId].label }]),
		labels: steps.map((half) => `${Math.floor(half / 2)} H${half % 2 + 1}`), series: series(steps.map((half) => rates(groups.get(half) || []))),
	};
};

/** Everything inside one category for one choice: the graph, which buttons it needs, and its sections. */
export const buildSampleCategory = (context, { view, substance: key = '', location = '', range = 'all', unit = 'mg/tablet', unitExplicit = false, contentView = 'trend' }) => {
	const { data, euda, dims = DIMS_STATISTICS } = context, loc = tablesFor(context.loc, location);
	const labs = aggregateSourceForLocation(location) === 'labs', service = serviceForLocation(location);
	// Purity and milligrams of different drugs have no shared average, so this graph starts with MDMA.
	const subject = key || (view === 'content' ? 'mdma' : '');
	const controls = { unit, units: [], contentView: 'trend', canOthers: false, canDistribution: false };
	if (subject) {
		const reported = eudaSupported(subject) && !labs;
		controls.units = [...new Set(reported ? subject === 'mdma' ? ['mg/tablet', '%'] : ['%'] : [...directMeasurementUnits(data, subject, service), ...(labs ? [] : dimsMeasurementsFor(subject).map((item) => item.unit))])];
		// The unit with the most results comes first.
		if (!controls.units.includes(unit) || (!reported && !unitExplicit)) controls.unit = controls.units[0] || unit;
		controls.canOthers = view === 'sold-as' && (reported || (location === AGGREGATE_LOCATION_VALUES.dims && dimsVisibleForRange(range) && (dimsHasDetected(subject) || dimsHasOutcome(subject))));
		controls.canDistribution = view === 'content' && reported && allowsTedi(location) && detailRowsFor(loc, subject, { unit: controls.unit, location }).some((row) => Array.isArray(row.distribution) && row.distribution.some(Number.isFinite));
		controls.contentView = normaliseAggregateMode({ view, requested: contentView, canSoldAsView: controls.canOthers, canDistribution: controls.canDistribution });
	}
	const read = (span) => view === 'sold-as' && !subject ? buildSoldAsTotal({ data, euda, loc, location, range: span })
		: buildPreferredDetail(data, euda, loc, { view, substance: subject, location, range: span, unit: controls.unit, contentView: controls.contentView }, dims);
	const { values: _, ...detail } = read(range);
	// The number on the card, so it is also found inside.
	const latest = range === 'all' && controls.contentView === 'trend' ? read('1y') : null;
	const warnings = view === 'warnings', { sections } = sampleStatView(view);
	return {
		subject, controls, detail,
		latest: latest && { total: latest.total, summary: latest.summary, labels: [...new Set([latest.labels[0], latest.labels.at(-1)])].filter(Boolean) },
		// One substance's DIMS figure is shown next to its graph already.
		sections: buildSampleInsights({ ...context, dims, key, location: warnings ? '' : location, warningService: warnings ? service : '' }).filter((section) => sections.test(section.id) && !(key && section.id.startsWith('strength-dims'))),
	};
};

/** The four cards: the value shown, and the line below it. */
export const buildSampleCards = ({ key = '', location = '', ...context }) => {
	const { data, euda, dims = DIMS_STATISTICS } = context, loc = tablesFor(context.loc, location);
	const scope = aggregateSourceForLocation(location), service = serviceForLocation(location);
	const detail = (view, options = {}) => buildPreferredDetail(data, euda, loc, { view, substance: key, range: '1y', contentView: 'trend', location, ...options }, dims);
	const subject = key || 'mdma';
	const units = directMeasurementUnits(data, subject, service);
	const unit = eudaSupported(subject) && scope !== 'labs' ? (subject === 'mdma' ? 'mg/tablet' : '%') : [...units][0] || dimsMeasurementsFor(subject)[0]?.unit || '%';
	const content = { substance: subject, unit };
	const soldAs = (range) => key ? detail('sold-as', { range }) : buildSoldAsTotal({ data, euda, loc, location, range });
	// Too few recent measurements for an average: use all of them, and the card says so.
	const contentTrend = detail('content', { ...content, range: 'all' });
	let contentNow = detail('content', content);
	if (contentNow?.directFallback && !(contentNow.total >= 5)) contentNow = contentTrend;
	return {
		subject, unit,
		activity: { now: detail('activity'), trend: detail('activity', { range: 'all' }) },
		content: { now: contentNow, trend: contentTrend },
		soldAs: { now: soldAs('1y'), trend: soldAs('all') },
		warnings: { now: detail('warnings', { location: '' }), trend: detail('warnings', { location: '', range: 'all' }) },
	};
};
