import { buildSampleDetail, sampleStatisticsSubstanceKey } from './sample-statistics.mjs';
import { DIMS_STATISTICS, dimsDetectedFor, dimsMeasurementFor, dimsMeasurementsFor, dimsOutcomeFor } from './dims-statistics.mjs';
import { SAMPLE_SOURCE_CONFIG } from './sample-sources.mjs';
import { aggregateSourceForLocation, appendAnnualSeriesAcrossSemesters, serviceForLocation, tediLocationFilter } from './euda-tedi-display.mjs';

const round = (n, digits = 1) => Number.isFinite(n) ? Number(n.toFixed(digits)) : null;

// The tables spell a few places two ways (Isere and Isère, Torino and Turin), which split their numbers.
const CITY_NAMES = { torino: 'Turin' };
const plainName = (value) => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s-]+/g, ' ').trim();
const joinCitySpellings = (locations) => {
  const names = new Map();
  for (const [country, city] of locations) {
    const key = `${country}|${plainName(CITY_NAMES[plainName(city)] || city)}`;
    const name = CITY_NAMES[plainName(city)] || city;
    // Prefer the spelling with accents.
    if (!names.has(key) || (name !== plainName(name) && /[^\u0000-\u007f]/.test(name))) names.set(key, name);
  }
  return locations.map(([country, city]) => [country, names.get(`${country}|${plainName(CITY_NAMES[plainName(city)] || city)}`)]);
};
const decodeEudaLocations = (raw) => {
  const periods = raw.periods || [];
  const locations = joinCitySpellings(raw.locations || []);
  const soldAs = raw.soldAs || [];
  const identified = raw.identified || [];
  const location = (i) => ({ country: locations[i]?.[0] || '', city: locations[i]?.[1] || '' });
  return {
    locations: [...new Map(locations.map((entry) => [entry.join('|'), entry])).values()].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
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
  // Counted back from TEDI's last half-year. Newer results of single services come on top, so they can't push it out.
  const reported = rows.filter((r) => !r.source);
  const latest = Math.max(...(reported.length ? reported : rows).map((r) => periodIndex(r.period)));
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
const placesIn = (rows) => new Set(rows.map((r) => `${r.country}|${r.city}`)).size;
/** Which services the rows come from, with their share of the count. */
const sourcesIn = (rows, field, euda) => {
  const counts = new Map();
  for (const row of rows) if (row[field] > 0) counts.set(row.source || 'tedi', (counts.get(row.source || 'tedi') || 0) + row[field]);
  return [...counts].map(([key, count]) => ({ key, label: key === 'tedi' ? euda.source : SAMPLE_SOURCE_CONFIG[key].label, count }));
};
/** The first half-year TEDI has not published yet, when single services already have results for it. */
const newerThanTedi = (rows, periods) => {
  const last = Math.max(...rows.filter((r) => !r.source).map((r) => periodIndex(r.period)));
  const index = periods.findIndex((period) => periodIndex(period) > last);
  return Number.isFinite(last) && index > 0 ? { newerFrom: index, newerSources: [...new Set(rows.filter((r) => periodIndex(r.period) > last).map((r) => r.source))] } : {};
};
const groupByPeriod = (rows) => {
  const map = new Map();
  for (const row of rows) { if (!map.has(row.period)) map.set(row.period, []); map.get(row.period).push(row); }
  return [...map.entries()].sort((a, b) => periodIndex(a[0]) - periodIndex(b[0]));
};
const detailRowsFor = (locData, key, { unit = null, location = '' } = {}) => {
  if (!eudaSupported(key)) return [];
  const tediLocation = tediLocationFilter(location);
  const rows = locData.detail.filter((r) => locationMatches(r, tediLocation));
  if (key !== 'mdma') return rows.filter((r) => r.soldAs === EUDA_SOLD_AS[key]);
  if (unit === 'mg/tablet') return rows.filter((r) => r.soldAs === 'MDMA Tablets');
  if (unit === '%') return rows.filter((r) => r.soldAs === 'MDMA Powder');
  return rows.filter((r) => ['MDMA Powder', 'MDMA Tablets', 'MDMA'].includes(r.soldAs));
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
const allowsDims = (location = '') => ['all', 'dims'].includes(aggregateSourceForLocation(location));
const allowsTedi = (location = '') => ['all', 'tedi'].includes(aggregateSourceForLocation(location));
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
  // DIMS doesn't say how many samples it measured, and TEDI not whether amounts are base or salt. A mean of both
  // would be a guess, so the Dutch figure is a row in the list per country instead.
  if (!allowsTedi(location) || !eudaSupported(key) || (key !== 'mdma' && unit === 'mg/tablet')) return buildDimsContent(dims, key, range, unit, location);
  const rows = filterPeriods(detailRowsFor(locData, key, { unit, location }), range).filter((r) => Number.isFinite(r.mean) && Number.isFinite(r.nMeasure) && r.nMeasure > 0);
  if (!rows.length) return null;
  const periods = groupByPeriod(rows), overall = weighted(rows, 'mean', 'nMeasure');
  const points = periods.map(([, periodRows]) => { const value = weighted(periodRows, 'mean', 'nMeasure'); return { value: round(value.value, 2), n: value.n, cities: placesIn(periodRows) }; });
  return {
    view: 'content', contentView: 'trend', key, unit, euda: true, total: overall.n, summary: { n: overall.n, average: round(overall.value, 2) }, sources: sourcesIn(rows, 'nMeasure', euda),
    labels: periods.map(([period]) => periodLabel(period)), series: [{ key, label: unit === '%' ? 'Average purity' : 'Average content', points }], ...newerThanTedi(rows, periods.map(([period]) => period)),
  };
};
const buildEudaDistribution = (euda, locData, key, range, unit, location = '') => {
  if (!allowsTedi(location) || !eudaSupported(key) || (key !== 'mdma' && unit === 'mg/tablet')) return null;
  const rows = filterPeriods(detailRowsFor(locData, key, { unit, location }), range)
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
    summary: { n: denominator }, sources: sourcesIn(rows, 'nMeasure', euda), labels: bands,
    series: [{ key, label: unit === '%' ? 'Purity' : 'Tablet content', points: values.map((value) => ({ value, n: denominator })) }],
    distributionKind: kind,
  };
};
const buildEudaSoldAs = (euda, locData, key, range, location = '') => {
  if (!allowsTedi(location) || !eudaSupported(key)) return null;
  const rows = filterPeriods(detailRowsFor(locData, key, { location }).filter((r) => r.nAdulteration > 0), range);
  if (!rows.length) return null;
  const points = groupByPeriod(rows).map(([period, periodRows]) => {
    const only = weighted(periodRows, 'expectedOnly', 'nAdulteration');
    const missing = weighted(periodRows, 'notDetected', 'nAdulteration');
    return { period, n: Math.max(only.n, missing.n), onlyRate: round(only.value, 1), presentRate: Number.isFinite(missing.value) ? round(100 - missing.value, 1) : null, cities: placesIn(periodRows) };
  });
  const only = weighted(rows, 'expectedOnly', 'nAdulteration');
  const missing = weighted(rows, 'notDetected', 'nAdulteration');
  const n = Math.max(only.n, missing.n);
  return { view: 'sold-as', key, unit: '%', euda: true, total: n, summary: { n, onlyRate: round(only.value, 1), presentRate: Number.isFinite(missing.value) ? round(100 - missing.value, 1) : null }, sources: sourcesIn(rows, 'nAdulteration', euda), ...newerThanTedi(rows, points.map((p) => p.period)), labels: points.map((p) => periodLabel(p.period)), series: [{ key, label: 'Expected substance present', points: points.map((p) => ({ value: p.presentRate, n: p.n, cities: p.cities })) }, { key, label: 'Expected substances only', dashed: true, points: points.map((p) => ({ value: p.onlyRate, n: p.n, cities: p.cities })) }] };
};
const dimsActivityPoint = (dims) => ({ value: dims.report.sampleCount, n: dims.report.sampleCount, source: 'dims', denominatorLabel: 'submitted samples' });
const buildEudaActivity = (euda, locData, key, range, location = '', dims = DIMS_STATISTICS) => {
  if (!allowsTedi(location)) {
    if (key || !dims || !dimsVisibleForRange(range)) return null;
    const comparison = appendAnnualSeriesAcrossSemesters([], [], dims.report.period, {
      key: 'dims', source: 'dims', label: 'DIMS Netherlands — submitted samples (2025 annual, split evenly)', points: [dimsActivityPoint(dims)],
    }, { splitCount: true });
    return { view: 'activity', key: 'total', unit: 'samples', euda: false, dims: true, total: dims.report.sampleCount, sources: [{ key: 'dims', label: dims.source.label, count: dims.report.sampleCount }], labels: comparison.labels, series: comparison.series };
  }
  if (key && !eudaSupported(key)) return null;
  const place = tediLocationFilter(location), field = key ? 'n' : 'samples';
  const rows = filterPeriods(key ? detailRowsFor(locData, key, { location }) : locData.activity.filter((r) => locationMatches(r, place)), range).filter((r) => r[field] > 0);
  const periods = groupByPeriod(rows), points = periods.map(([, periodRows]) => { const value = periodRows.reduce((sum, r) => sum + r[field], 0); return { value, n: value, cities: placesIn(periodRows) }; });
  return {
    view: 'activity', key: key || 'total', unit: 'samples', euda: true, total: points.reduce((sum, point) => sum + point.value, 0), sources: sourcesIn(rows, field, euda), ...newerThanTedi(rows, periods.map(([period]) => period)),
    labels: periods.map(([period]) => periodLabel(period)), series: [{ key: key || 'total', label: 'Samples', points }],
  };
};
const buildEudaComposition = (euda, locData, key, range, location = '') => {
  if (!allowsTedi(location) || !eudaSupported(key)) return null;
  const tediLocation = tediLocationFilter(location);
  const rows = filterPeriods(locData.contents.filter((r) => r.soldAs === EUDA_SOLD_AS[key] && locationMatches(r, tediLocation)), range);
  if (!rows.length) return null;
  const positives = new Map();
  for (const row of rows) for (const [name, count] of Object.entries(row.found)) if (name !== key) positives.set(name, (positives.get(name) || 0) + count);
  const submitted = rows.reduce((sum, row) => sum + row.submitted, 0);
  if (!submitted) return null;
  const items = [...positives].map(([itemKey, positive]) => ({ key: itemKey, label: locData.labels[itemKey] || itemKey, positive, value: round(positive / submitted * 100, 2) })).filter((r) => r.positive > 0).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).slice(0, 20);
  return { view: 'sold-as', contentView: 'composition', key, unit: '%', euda: true, total: submitted, summary: { n: submitted, identified: items.length }, sources: sourcesIn(rows, 'submitted', euda), labels: items.map((r) => r.label), series: [{ key, label: 'Other detected substances', points: items.map((r) => ({ key: r.key, value: r.value, n: r.positive, submitted })) }] };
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
// A service that stopped publishing is read up to its last result, not up to today. With only one drug's results
// loaded, `lastDates` says when that was.
const lastDate = (dataset, role, source) => dataset?.lastDates ? dataset.lastDates[source || role] || '' : (dataset?.records || []).reduce((last, record) => record.role === role && (!source || record.sourceId === source) && record.date > last ? record.date : last, '');
// The Dutch figure of the same kind, for a graph it can't be part of.
const dutchFigure = (dims, state, key, unit) => {
  if (!dims || !dimsVisibleForRange(state.range) || aggregateSourceForLocation(state.location) !== 'all') return {};
  const measured = state.view === 'content' && dimsMeasurementFor(key, unit), outcome = state.view === 'sold-as' && dimsOutcomeFor(key, 'expected-detected')[0];
  return measured ? { dutch: { value: measured.value } } : outcome ? { dutch: { value: outcome.percentage, approximate: outcome.approximate } } : {};
};
const directDetail = (dataset, state, overrides = {}) => {
  const source = serviceForLocation(state.location);
  const detailState = { step: 'auto', ...state, ...overrides, source, location: '' };
  if (!detailState.today) detailState.today = lastDate(dataset, 'individual', source) || undefined;
  const key = sampleStatisticsSubstanceKey(detailState.substance);
  const detail = buildSampleDetail(dataset, { ...detailState, substance: key });
  return { ...detail, contentView: detailState.contentView || 'trend', euda: false, directFallback: true };
};
// Outside TEDI the laboratories come first when they have enough results: those can be counted and followed over
// time, while DIMS only gives one rounded figure a year (which the pages show next to it).
const labsOrDims = (labs, dims, dutch = {}) => dims && !labs.series.some((series) => series.points.some((point) => Number.isFinite(point.value))) ? dims : { ...labs, ...dutch };
const buildPreferredDetail = (dataset, euda, locData, state, dims = DIMS_STATISTICS) => {
  const key = sampleStatisticsSubstanceKey(state.substance);
  const source = aggregateSourceForLocation(state.location);
  if (state.view === 'warnings') return buildSampleDetail(dataset, { ...state, today: state.today || lastDate(dataset, 'warning', '') || undefined, substance: key, source: serviceForLocation(state.location), location: '' });
  if (source === 'labs') return directDetail(dataset, state, { substance: key, contentView: 'trend' });
  if (state.view === 'activity') {
    if (!key || eudaSupported(key)) return buildEudaActivity(euda, locData, key, state.range, state.location, dims) || emptyDetail('activity', key);
    if (source === 'dims') return emptyDetail('activity', key);
    return directDetail(dataset, state, { view: 'activity', substance: key });
  }
  if (state.view === 'content') {
    if (!eudaSupported(key)) return state.location ? buildDimsContent(dims, key, state.range, state.unit, state.location) || emptyDetail('content', key, state.unit, 'trend')
      : labsOrDims(directDetail(dataset, state, { view: 'content', substance: key, contentView: 'trend' }), buildDimsContent(dims, key, state.range, state.unit, state.location), dutchFigure(dims, state, key, state.unit));
    if (state.contentView === 'distribution') return buildEudaDistribution(euda, locData, key, state.range, state.unit, state.location) || buildEudaContent(euda, locData, key, state.range, state.unit, state.location, dims) || emptyDetail('content', key, state.unit, 'trend');
    return buildEudaContent(euda, locData, key, state.range, state.unit, state.location, dims) || emptyDetail('content', key, state.unit, 'trend');
  }
  if (state.view === 'sold-as') {
    if (state.contentView === 'composition') {
      if (eudaSupported(key)) return buildEudaComposition(euda, locData, key, state.range, state.location) || buildDimsComposition(dims, key, state.range, state.location) || emptyDetail('sold-as', key, '%', 'composition');
      return buildDimsComposition(dims, key, state.range, state.location) || (state.location ? emptyDetail('sold-as', key, '%', 'composition') : directDetail(dataset, state, { view: 'sold-as', substance: key, contentView: 'trend' }));
    }
    if (eudaSupported(key)) return buildEudaSoldAs(euda, locData, key, state.range, state.location) || buildDimsSoldAs(dims, key, state.range, state.location) || emptyDetail('sold-as', key, '%');
    return state.location ? buildDimsSoldAs(dims, key, state.range, state.location) || emptyDetail('sold-as', key, '%')
      : labsOrDims(directDetail(dataset, state, { view: 'sold-as', substance: key }), buildDimsSoldAs(dims, key, state.range, state.location), dutchFigure(dims, state, key));
  }
  return buildSampleDetail(dataset, { ...state, substance: key });
};

/** Units with enough results for an average, the most used first; every unit there is when none has enough. */
const directMeasurementUnits = (dataset, key, source = '') => {
  const counts = new Map();
  for (const record of dataset?.records || []) if (record.role === 'individual' && (!source || record.sourceId === source)) {
    for (const { substance, value, unit } of record.statisticsEvidence?.measurements || []) if (substance === key && Number.isFinite(value) && value > 0) counts.set(unit, (counts.get(unit) || 0) + 1);
  }
  const units = [...counts].sort((a, b) => b[1] - a[1]), enough = units.filter(([, count]) => count >= 5);
  return new Set((enough.length ? enough : units).map(([unit]) => unit));
};
export {
  allowsDims,
  allowsTedi,
  buildDimsComposition,
  buildDimsContent,
  buildDimsSoldAs,
  buildEudaActivity,
  buildEudaComposition,
  buildEudaContent,
  buildEudaDistribution,
  buildPreferredDetail,
  decodeEudaLocations,
  detailRowsFor,
  directDetail,
  lastDate,
  weighted,
  dimsHasDetected,
  dimsHasMeasurement,
  dimsHasOutcome,
  dimsVisibleForRange,
  directMeasurementUnits,
  eudaSupported,
  filterPeriods,
  locationMatches,
  unitSuffix,
};
