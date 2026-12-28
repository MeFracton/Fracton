import { buildSampleDetail, sampleStatisticsSubstanceKey } from './sample-statistics.mjs';
import { DIMS_STATISTICS, dimsDetectedFor, dimsMeasurementFor, dimsMeasurementsFor, dimsOutcomeFor } from './dims-statistics.mjs';
import { aggregateSourceForLocation, appendAnnualSeriesAcrossSemesters, combineAggregateSeries, tediLocationFilter } from './euda-tedi-display.mjs';

const round = (n, digits = 1) => Number.isFinite(n) ? Number(n.toFixed(digits)) : null;

const decodeEuda = (raw) => ({
  ...raw,
  activity: (raw.activity || []).map(([period, samples, cities]) => ({ period, samples, cities })),
  detail: (raw.detail || []).map(([period, soldAs, n, cities, mean, nMeasure, nAdulteration, expectedOnly, notDetected, adulterants, distributionKind, distribution, serviceN, serviceValues]) => ({ period, soldAs, n, cities, mean, nMeasure, nAdulteration, expectedOnly, notDetected, adulterants, distributionKind, distribution, serviceN, serviceValues })),
  contents: (raw.contents || []).map(([soldAs, identified, positive, submitted, percentage]) => ({ soldAs, identified, positive, submitted, percentage })),
});
const decodeEudaLocations = (raw) => {
  const periods = raw.periods || [];
  const locations = raw.locations || [];
  const soldAs = raw.soldAs || [];
  const identified = raw.identified || [];
  const location = (i) => ({ country: locations[i]?.[0] || '', city: locations[i]?.[1] || '' });
  return {
    locations,
    activity: (raw.activity || []).map(([p, l, samples]) => ({ period: periods[p], ...location(l), samples })),
    detail: (raw.detail || []).map(([p, l, s, n, mean, nMeasure, nAdulteration, expectedOnly, notDetected, adulterants, distributionKind, distribution, serviceN, serviceValues]) => ({ period: periods[p], ...location(l), soldAs: soldAs[s], n, mean, nMeasure, nAdulteration, expectedOnly, notDetected, adulterants, distributionKind, distribution, serviceN, serviceValues })),
    contents: (raw.contents || []).map(([p, l, s, i, positive, submitted]) => ({ period: periods[p], ...location(l), soldAs: soldAs[s], identified: identified[i], positive, submitted })),
  };
};

const EUDA_SOLD_AS = Object.freeze({ amphetamine: 'Amphetamine', cannabis: 'Cannabis', cocaine: 'Cocaine', heroin: 'Heroin', ketamine: 'Ketamine', mdma: 'MDMA' });
export const eudaSubstanceKeys = Object.keys(EUDA_SOLD_AS);
const eudaSupported = (key) => Object.hasOwn(EUDA_SOLD_AS, key);
const periodIndex = (period) => { const m = String(period).match(/^(\d{4})-H([12])$/); return m ? Number(m[1]) * 2 + Number(m[2]) : -Infinity; };
const periodLabel = (period) => String(period).replace('-H1', ' H1').replace('-H2', ' H2');
const dimsVisibleForRange = (range) => range !== '6m';
const dimsHasMeasurement = (key) => dimsMeasurementsFor(key).length > 0;
const dimsHasDetected = (key) => dimsDetectedFor(key).length > 0;
const dimsHasOutcome = (key, kind = '') => dimsOutcomeFor(key, kind).length > 0;
const unitSuffix = (unit) => ({ '%': '%', 'mg/tablet': ' mg / tablet', 'µg/blotter': ' µg / blotter', 'mg/ml': ' mg / ml', samples: ' samples' }[unit] || (unit ? ` ${unit}` : ''));
const filterPeriods = (rows, range) => {
  if (range === 'all' || !rows.length) return rows;
  const latest = Math.max(...rows.map((r) => periodIndex(r.period)));
  const span = range === '6m' ? 0 : 1;
  return rows.filter((r) => periodIndex(r.period) >= latest - span);
};
const weighted = (rows, valueField, weightField) => {
  const usable = rows.filter((r) => Number.isFinite(r[valueField]) && Number.isFinite(r[weightField]) && r[weightField] > 0);
  const n = usable.reduce((sum, r) => sum + r[weightField], 0);
  return { value: n ? usable.reduce((sum, r) => sum + r[valueField] * r[weightField], 0) / n : null, n };
};
const locationMatches = (row, value) => {
  if (!value) return true;
  const [kind, country, ...cityParts] = value.split('|');
  if (kind === 'country') return row.country === country;
  if (kind === 'city') return row.country === country && row.city === cityParts.join('|');
  return true;
};
const cityCount = (rows) => new Set(rows.filter((r) => r.country || r.city).map((r) => `${r.country}\u0000${r.city}`)).size;
const groupByPeriod = (rows) => {
  const map = new Map();
  for (const row of rows) { if (!map.has(row.period)) map.set(row.period, []); map.get(row.period).push(row); }
  return [...map.entries()].sort((a, b) => periodIndex(a[0]) - periodIndex(b[0]));
};
const detailRowsFor = (euda, locData, key, { unit = null, location = '' } = {}) => {
  if (!eudaSupported(key)) return [];
  const tediLocation = tediLocationFilter(location);
  let rows = tediLocation && locData ? locData.detail.filter((r) => locationMatches(r, tediLocation)) : euda.detail;
  if (key !== 'mdma') return rows.filter((r) => r.soldAs === EUDA_SOLD_AS[key]);
  if (unit === 'mg/tablet') return rows.filter((r) => r.soldAs === 'MDMA Tablets');
  if (unit === '%') return rows.filter((r) => r.soldAs === 'MDMA Powder');
  return rows.filter((r) => r.soldAs === 'MDMA Powder' || r.soldAs === 'MDMA Tablets');
};
const dimsMeasurementLabel = (item) => item?.derived
  ? `DIMS Netherlands — converted to ${item.derived.basis}`
  : `DIMS Netherlands — reported ${item?.originalBasis || 'source basis'}`;
const dimsMeasurementPoint = (item) => ({
  value: item.value,
  n: null,
  source: 'dims',
  basis: item.basis,
  originalValue: item.originalValue,
  originalUnit: item.originalUnit,
  originalBasis: item.originalBasis,
  conversionFactor: item.derived?.conversionFactor || null,
});
const allowsDims = (location = '') => aggregateSourceForLocation(location) !== 'tedi';
const allowsTedi = (location = '') => aggregateSourceForLocation(location) !== 'dims';
const buildDimsContent = (dims, key, range, unit, location = '') => {
  if (!dims || !dimsVisibleForRange(range) || !key || !allowsDims(location)) return null;
  const item = dimsMeasurementFor(key, unit);
  if (!item) return null;
  const comparison = appendAnnualSeriesAcrossSemesters([], [], dims.report.period, {
    key: `${key}-dims`, source: 'dims', label: dimsMeasurementLabel(item), points: [dimsMeasurementPoint(item)],
  });
  return {
    view: 'content', contentView: 'trend', key, unit: item.unit, dims: true, total: null,
    summary: { n: null, dimsValue: item.value },
    sources: [{ key: 'dims', label: dims.source.label, count: null }],
    labels: comparison.labels,
    series: comparison.series,
    dimsMeasurement: item,
  };
};
const buildEudaContent = (euda, locData, key, range, unit, location = '', dims = DIMS_STATISTICS) => {
  const dimsAllowed = allowsDims(location);
  const tediAllowed = allowsTedi(location);
  if (!tediAllowed) return buildDimsContent(dims, key, range, unit, location);
  if (!eudaSupported(key) || (key !== 'mdma' && unit === 'mg/tablet')) return dimsAllowed ? buildDimsContent(dims, key, range, unit, location) : null;
  const rows = filterPeriods(detailRowsFor(euda, locData, key, { unit, location: tediLocationFilter(location) }), range).filter((r) => Number.isFinite(r.mean) && Number.isFinite(r.nMeasure) && r.nMeasure > 0);
  const periods = groupByPeriod(rows);
  const points = periods.map(([period, periodRows]) => {
    const value = weighted(periodRows, 'mean', 'nMeasure');
    return { period, value: round(value.value, 2), n: value.n, cities: tediLocationFilter(location) ? cityCount(periodRows) : Math.max(...periodRows.map((r) => r.cities || 0), 0) };
  });
  const overall = weighted(rows, 'mean', 'nMeasure');
  const item = dimsAllowed && !tediLocationFilter(location) && dimsVisibleForRange(range) ? dimsMeasurementFor(key, unit) : null;
  let labels = points.map((r) => periodLabel(r.period));
  let series = [];
  let aggregate = false;
  if (points.length) {
    series.push({ key: `${key}-tedi`, source: 'tedi', label: unit === '%' ? 'EUDA / TEDI — reported purity' : 'EUDA / TEDI — reported tablet content', points: points.map((r) => ({ value: r.value, n: r.n, cities: r.cities })) });
  }
  if (item) {
    const comparison = appendAnnualSeriesAcrossSemesters(labels, series, dims.report.period, { key: `${key}-dims`, source: 'dims', label: dimsMeasurementLabel(item), points: [dimsMeasurementPoint(item)] });
    if (points.length) {
      const combined = combineAggregateSeries(comparison.labels, comparison.series, { key: `${key}-aggregate`, label: 'All locations — EUDA/TEDI + DIMS aggregate' });
      labels = combined.labels;
      series = combined.series;
      aggregate = true;
    } else {
      labels = comparison.labels;
      series = comparison.series;
    }
  }
  if (!series.length) return null;
  const sourceEntries = points.length ? [{ key: 'tedi', label: euda.source, count: overall.n }] : [];
  if (item) sourceEntries.push({ key: 'dims', label: dims.source.label, count: null });
  const summaryAggregate = aggregate
    ? combineAggregateSeries(['summary'], [
      { source: 'tedi', label: euda.source, points: [{ value: overall.value, n: overall.n }] },
      { source: 'dims', label: dims.source.label, points: [dimsMeasurementPoint(item)] },
    ]).series[0].points[0]
    : null;
  return {
    view: 'content', contentView: 'trend', key, unit, euda: points.length > 0, dims: Boolean(item), aggregate, total: overall.n || null,
    summary: { n: overall.n || null, average: round(summaryAggregate?.value ?? overall.value, 2) }, sources: sourceEntries, labels, series,
    dimsMeasurement: item || null,
  };
};
const buildEudaDistribution = (euda, locData, key, range, unit, location = '') => {
  if (!allowsTedi(location) || !eudaSupported(key) || (key !== 'mdma' && unit === 'mg/tablet')) return null;
  const rows = filterPeriods(detailRowsFor(euda, locData, key, { unit, location: tediLocationFilter(location) }), range)
    .filter((row) => Array.isArray(row.distribution) && row.distribution.length && Number.isFinite(row.nMeasure) && row.nMeasure > 0);
  if (!rows.length) return null;
  const kind = unit === 'mg/tablet' ? 'tablet-content' : 'purity';
  const bands = euda.distributionBands?.[kind] || [];
  if (!bands.length) return null;
  const values = bands.map((_, index) => round(weighted(rows.map((row) => ({ value: row.distribution[index], nMeasure: row.nMeasure })), 'value', 'nMeasure').value, 2));
  const denominator = rows.reduce((sum, row) => sum + (Number.isFinite(row.nMeasure) ? row.nMeasure : 0), 0);
  if (!denominator) return null;
  return {
    view: 'content', contentView: 'distribution', key, unit, euda: true, total: denominator,
    summary: { n: denominator }, sources: [{ key: 'tedi', label: euda.source, count: denominator }], labels: bands,
    series: [{ key: `${key}-distribution`, source: 'tedi', label: `EUDA / TEDI — ${unit === '%' ? 'purity' : 'tablet-content'} distribution`, points: values.map((value) => ({ value, n: denominator, denominatorLabel: 'published n.deciles' })) }],
    distributionKind: kind,
  };
};
const buildEudaSoldAs = (euda, locData, key, range, location = '') => {
  if (!allowsTedi(location) || !eudaSupported(key)) return null;
  const rows = filterPeriods(detailRowsFor(euda, locData, key, { location: tediLocationFilter(location) }), range);
  if (!rows.length) return null;
  const points = groupByPeriod(rows).map(([period, periodRows]) => {
    const only = weighted(periodRows, 'expectedOnly', 'nAdulteration');
    const missing = weighted(periodRows, 'notDetected', 'nAdulteration');
    return { period, n: Math.max(only.n, missing.n), onlyRate: round(only.value, 1), presentRate: Number.isFinite(missing.value) ? round(100 - missing.value, 1) : null, cities: tediLocationFilter(location) ? cityCount(periodRows) : Math.max(...periodRows.map((r) => r.cities || 0), 0) };
  });
  const only = weighted(rows, 'expectedOnly', 'nAdulteration');
  const missing = weighted(rows, 'notDetected', 'nAdulteration');
  const n = Math.max(only.n, missing.n);
  return { view: 'sold-as', key, unit: '%', euda: true, total: n, summary: { n, onlyRate: round(only.value, 1), presentRate: Number.isFinite(missing.value) ? round(100 - missing.value, 1) : null }, sources: [{ key: 'tedi', label: euda.source, count: n }], labels: points.map((p) => periodLabel(p.period)), series: [{ key, label: 'Expected substance present', points: points.map((p) => ({ value: p.presentRate, n: p.n, cities: p.cities })) }, { key, label: 'Expected substances only', dashed: true, points: points.map((p) => ({ value: p.onlyRate, n: p.n, cities: p.cities })) }] };
};
const dimsActivityPoint = (dims) => ({ value: dims.report.sampleCount, n: dims.report.sampleCount, source: 'dims', denominatorLabel: 'submitted samples' });
const buildEudaActivity = (euda, locData, key, range, location = '', dims = DIMS_STATISTICS) => {
  if (!key) {
    if (!allowsTedi(location)) {
      if (!dims || !dimsVisibleForRange(range)) return null;
      const comparison = appendAnnualSeriesAcrossSemesters([], [], dims.report.period, {
        key: 'dims', source: 'dims', label: 'DIMS Netherlands — submitted samples (2025 annual, split evenly)', points: [dimsActivityPoint(dims)],
      }, { splitCount: true });
      return { view: 'activity', key: 'total', unit: 'samples', euda: false, dims: true, total: dims.report.sampleCount, sources: [{ key: 'dims', label: dims.source.label, count: dims.report.sampleCount }], labels: comparison.labels, series: comparison.series };
    }
    const tediLocation = tediLocationFilter(location);
    const filtered = filterPeriods(tediLocation && locData ? locData.activity.filter((r) => locationMatches(r, tediLocation)) : euda.activity, range);
    const rows = tediLocation && locData ? groupByPeriod(filtered).map(([period, reports]) => ({
      period, samples: reports.reduce((sum, report) => sum + report.samples, 0), cities: cityCount(reports),
    })) : filtered;
    let total = rows.reduce((sum, r) => sum + r.samples, 0);
    let labels = rows.map((r) => periodLabel(r.period));
    let series = [{ key: 'total', source: 'tedi', label: 'EUDA / TEDI — submitted samples', points: rows.map((r) => ({ value: r.samples, n: r.samples, cities: r.cities })) }];
    const sources = [{ key: 'tedi', label: euda.source, count: total }];
    let aggregate = false;
    if (allowsDims(location) && dims && dimsVisibleForRange(range)) {
      const comparison = appendAnnualSeriesAcrossSemesters(labels, series, dims.report.period, {
        key: 'dims', source: 'dims', label: 'DIMS Netherlands — submitted samples (2025 annual, split evenly)', points: [dimsActivityPoint(dims)],
      }, { splitCount: true });
      const combined = combineAggregateSeries(comparison.labels, comparison.series, { key: 'total', label: 'All locations — EUDA/TEDI + DIMS aggregate', mode: 'sum' });
      labels = combined.labels;
      series = combined.series;
      aggregate = true;
      total += dims.report.sampleCount;
      sources.push({ key: 'dims', label: dims.source.label, count: dims.report.sampleCount });
    }
    return { view: 'activity', key: 'total', unit: 'samples', euda: true, dims: sources.some((item) => item.key === 'dims'), aggregate, total, sources, labels, series };
  }
  if (!allowsTedi(location) || !eudaSupported(key)) return null;
  const rows = filterPeriods(detailRowsFor(euda, locData, key, { location: tediLocationFilter(location) }), range);
  const points = groupByPeriod(rows).map(([period, periodRows]) => ({ period, value: periodRows.reduce((sum, r) => sum + (r.n || 0), 0), cities: tediLocationFilter(location) ? cityCount(periodRows) : Math.max(...periodRows.map((r) => r.cities || 0), 0) }));
  const total = points.reduce((sum, r) => sum + r.value, 0);
  return { view: 'activity', key, unit: 'samples', euda: true, total, sources: [{ key: 'tedi', label: euda.source, count: total }], labels: points.map((r) => periodLabel(r.period)), series: [{ key, source: 'tedi', label: 'EUDA / TEDI — samples sold as selected substance', points: points.map((r) => ({ value: r.value, n: r.value, cities: r.cities })) }] };
};
const buildEudaComposition = (euda, locData, key, range, location = '') => {
  if (!allowsTedi(location) || !eudaSupported(key) || !locData) return null;
  const soldAs = key === 'mdma' ? 'MDMA' : EUDA_SOLD_AS[key];
  const tediLocation = tediLocationFilter(location);
  const rows = filterPeriods(locData.contents.filter((r) => r.soldAs === soldAs && locationMatches(r, tediLocation)), range);
  if (!rows.length) return null;
  const denominatorGroups = new Map();
  const positives = new Map();
  for (const row of rows) {
    const group = `${row.period}\u0000${row.country}\u0000${row.city}\u0000${row.soldAs}`;
    denominatorGroups.set(group, Math.max(denominatorGroups.get(group) || 0, Number(row.submitted) || 0));
    if (sampleStatisticsSubstanceKey(row.identified) === key) continue;
    positives.set(row.identified, (positives.get(row.identified) || 0) + (Number(row.positive) || 0));
  }
  const submitted = [...denominatorGroups.values()].reduce((sum, value) => sum + value, 0);
  if (!submitted) return null;
  const items = [...positives.entries()].map(([label, positive]) => ({ label, positive, value: round(positive / submitted * 100, 2) })).filter((r) => r.positive > 0).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).slice(0, 16);
  return { view: 'sold-as', contentView: 'composition', key, unit: '%', euda: true, total: submitted, summary: { n: submitted, identified: items.length }, sources: [{ key: 'tedi', label: euda.source, count: submitted }], labels: items.map((r) => r.label), series: [{ key, source: 'tedi', label: 'Other detected substances', points: items.map((r) => ({ value: r.value, n: r.positive, submitted })) }] };
};
const buildDimsComposition = (dims, key, range, location = '') => {
  if (!dims || !dimsVisibleForRange(range) || !allowsDims(location)) return null;
  const items = [
    ...dimsDetectedFor(key),
    ...dimsOutcomeFor(key, 'additional-content').map((item) => ({ ...item, label: item.label })),
  ];
  if (!items.length) return null;
  return {
    view: 'sold-as', contentView: 'composition', key, unit: '%', dims: true, total: null,
    summary: { n: null, identified: items.length }, sources: [{ key: 'dims', label: dims.source.label, count: null }],
    labels: items.map((item) => item.label),
    series: [{ key: `${key}-dims-detected`, source: 'dims', label: 'DIMS Netherlands — reported detected contents', points: items.map((item) => ({ value: item.percentage, n: null, approximate: item.approximate, denominatorLabel: item.denominator })) }],
  };
};
const buildDimsSoldAs = (dims, key, range, location = '') => {
  if (!dims || !dimsVisibleForRange(range) || !allowsDims(location)) return null;
  const outcome = dimsOutcomeFor(key, 'expected-detected')[0];
  if (!outcome) return null;
  const comparison = appendAnnualSeriesAcrossSemesters([], [], dims.report.period, {
    key: `${key}-dims`, source: 'dims', label: `DIMS Netherlands — ${outcome.approximate ? 'approximately ' : ''}${outcome.label}`, points: [{ value: outcome.percentage, n: null, approximate: outcome.approximate, denominatorLabel: outcome.denominator }],
  });
  return {
    view: 'sold-as', contentView: 'trend', key, unit: '%', dims: true, total: null,
    summary: { n: null, presentRate: outcome.percentage, approximate: outcome.approximate, denominator: outcome.denominator },
    sources: [{ key: 'dims', label: dims.source.label, count: null }], labels: comparison.labels, series: comparison.series,
  };
};
const emptyDetail = (view, key, unit = 'samples', contentView = 'trend') => ({ view, key: key || 'total', unit, contentView, euda: true, total: 0, summary: { n: 0 }, sources: [], labels: [], series: [{ key: key || 'total', label: 'No TEDI data', points: [] }] });
const directDetail = (dataset, state, overrides = {}) => {
  const detailState = { ...state, ...overrides, location: '' };
  const key = sampleStatisticsSubstanceKey(detailState.substance);
  const detail = buildSampleDetail(dataset, { ...detailState, substance: key });
  return { ...detail, contentView: detailState.contentView || 'trend', euda: false, directFallback: true };
};
const buildPreferredDetail = (dataset, euda, locData, state, dims = DIMS_STATISTICS) => {
  const key = sampleStatisticsSubstanceKey(state.substance);
  const source = aggregateSourceForLocation(state.location);
  if (state.view === 'warnings') return buildSampleDetail(dataset, { ...state, substance: key, location: '' });
  if (state.view === 'activity') {
    if (!key || eudaSupported(key)) return buildEudaActivity(euda, locData, key, state.range, state.location, dims) || emptyDetail('activity', key);
    if (source === 'dims') return emptyDetail('activity', key);
    return directDetail(dataset, state, { view: 'activity', substance: key });
  }
  if (state.view === 'content') {
    if (!eudaSupported(key)) return buildDimsContent(dims, key, state.range, state.unit, state.location) || (state.location ? emptyDetail('content', key, state.unit, 'trend') : directDetail(dataset, state, { view: 'content', substance: key, contentView: 'trend' }));
    if (state.contentView === 'distribution') return buildEudaDistribution(euda, locData, key, state.range, state.unit, state.location) || buildEudaContent(euda, locData, key, state.range, state.unit, state.location, dims) || emptyDetail('content', key, state.unit, 'trend');
    return buildEudaContent(euda, locData, key, state.range, state.unit, state.location, dims) || emptyDetail('content', key, state.unit, 'trend');
  }
  if (state.view === 'sold-as') {
    if (state.contentView === 'composition') {
      if (eudaSupported(key)) return buildEudaComposition(euda, locData, key, state.range, state.location) || buildDimsComposition(dims, key, state.range, state.location) || emptyDetail('sold-as', key, '%', 'composition');
      return buildDimsComposition(dims, key, state.range, state.location) || (state.location ? emptyDetail('sold-as', key, '%', 'composition') : directDetail(dataset, state, { view: 'sold-as', substance: key, contentView: 'trend' }));
    }
    if (eudaSupported(key)) return buildEudaSoldAs(euda, locData, key, state.range, state.location) || buildDimsSoldAs(dims, key, state.range, state.location) || emptyDetail('sold-as', key, '%');
    return buildDimsSoldAs(dims, key, state.range, state.location) || (state.location ? emptyDetail('sold-as', key, '%') : directDetail(dataset, state, { view: 'sold-as', substance: key }));
  }
  return buildSampleDetail(dataset, { ...state, substance: key });
};

export function sampleOverviewHighlights(euda, locData, location = '') {
  const dimsOnly = aggregateSourceForLocation(location) === 'dims';
  const activity = buildEudaActivity(euda, locData, '', '1y', location, dimsOnly ? DIMS_STATISTICS : null);
  const trend = buildEudaActivity(euda, locData, '', 'all', location, dimsOnly ? DIMS_STATISTICS : null);
  if (dimsOnly) return { activity, trend, expected: null, expectedTrend: null };
  const tediLocation = tediLocationFilter(location);
  const allRows = tediLocation && locData
    ? locData.detail.filter((row) => locationMatches(row, tediLocation)) : euda.detail;
  const { value, n } = weighted(filterPeriods(allRows, '1y'), 'expectedOnly', 'nAdulteration');
  const periods = groupByPeriod(allRows).map(([period, rows]) => [period, weighted(rows, 'expectedOnly', 'nAdulteration').value]);
  const expectedTrend = { labels: periods.map(([period]) => period.replace('-', ' ')), series: [{ points: periods.map(([, rate]) => ({ value: round(rate, 1) })) }] };
  return { activity, trend, expected: { value: round(value, 1), n }, expectedTrend };
}

const buildAliasMap = (index) => {
  const candidates = new Map();
  for (const item of index || []) {
    const canonical = sampleStatisticsSubstanceKey(item.title);
    if (!canonical) continue;
    for (const value of [item.title, item.pwSlug, item.tripSitSlug, ...(item.aliases || [])]) {
      const alias = sampleStatisticsSubstanceKey(value);
      if (!alias) continue;
      if (!candidates.has(alias)) candidates.set(alias, new Set());
      candidates.get(alias).add(canonical);
    }
  }
  return new Map([...candidates].filter(([, values]) => values.size === 1).map(([alias, values]) => [alias, [...values][0]]));
};
const reconcileDatasetAliases = (dataset, aliasMap) => {
  const canonical = (value) => aliasMap.get(sampleStatisticsSubstanceKey(value)) || sampleStatisticsSubstanceKey(value);
  for (const record of dataset?.records || []) {
    const evidence = record.statisticsEvidence;
    if (!evidence) continue;
    for (const item of [...(evidence.expected || []), ...(evidence.detected || [])]) item.key = canonical(item.key || item.label);
    for (const measurement of evidence.measurements || []) measurement.substance = canonical(measurement.substance);
  }
  return canonical;
};
const directMeasurementUnits = (dataset, key) => new Set((dataset?.records || [])
  .filter((record) => record.role === 'individual')
  .flatMap((record) => record.statisticsEvidence?.measurements || [])
  .filter((measurement) => measurement.substance === key && Number.isFinite(measurement.value) && measurement.value > 0)
  .map((measurement) => measurement.unit));

export {
  allowsDims,
  allowsTedi,
  buildAliasMap,
  buildDimsComposition,
  buildDimsContent,
  buildDimsSoldAs,
  buildEudaActivity,
  buildEudaContent,
  buildEudaDistribution,
  buildPreferredDetail,
  decodeEuda,
  decodeEudaLocations,
  detailRowsFor,
  dimsHasDetected,
  dimsHasMeasurement,
  dimsHasOutcome,
  dimsVisibleForRange,
  directMeasurementUnits,
  eudaSupported,
  filterPeriods,
  locationMatches,
  reconcileDatasetAliases,
  unitSuffix,
};
