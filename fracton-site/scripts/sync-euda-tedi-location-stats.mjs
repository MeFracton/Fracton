import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const publicDir = path.join(projectRoot, 'public');
const outputPath = path.join(publicDir, 'euda-tedi-location-stats.json');
const overallOutputPath = path.join(publicDir, 'euda-tedi-stats.json');
const files = [
  ['tedi25-table-1.csv', 'https://www.euda.europa.eu/sites/default/files/data/data-nodes/32922/versions/5/tedi25-table-1_en.csv'],
  ['tedi25-table-2.csv', 'https://www.euda.europa.eu/sites/default/files/data/data-nodes/32922/versions/5/tedi25-table-2_en.csv'],
  ['tedi25-table-3.csv', 'https://www.euda.europa.eu/sites/default/files/data/data-nodes/32922/versions/5/tedi25-table-3_en.csv'],
  ['tedi25-table-4.csv', 'https://www.euda.europa.eu/sites/default/files/data/data-nodes/32922/versions/5/tedi25-table-4_en.csv'],
];

const argValue = (name) => {
  const index = process.argv.indexOf(name);
  if (index >= 0) return process.argv[index + 1] || '';
  const item = process.argv.find((value) => value.startsWith(`${name}=`));
  return item ? item.slice(name.length + 1) : '';
};
const sourceDir = argValue('--dir');
const ifMissing = process.argv.includes('--if-missing');

const validLocationProjection = (payload) => payload?.v === 1
  && payload?.projectionVersion === 3
  && Array.isArray(payload.periods) && payload.periods.length > 0
  && Array.isArray(payload.locations) && payload.locations.length > 0
  && Array.isArray(payload.activity) && payload.activity.length > 0
  && Array.isArray(payload.detail) && payload.detail.length > 0
  && Array.isArray(payload.contents) && payload.contents.length > 0
  && payload.distributionBands?.purity?.length === 5
  && payload.distributionBands?.['tablet-content']?.length === 6;
const validOverallProjection = (payload) => payload?.v === 1
  && payload?.projectionVersion === 3
  && Array.isArray(payload.periods) && payload.periods.length > 0
  && Array.isArray(payload.activity) && payload.activity.length > 0
  && Array.isArray(payload.detail) && payload.detail.length > 0
  && Array.isArray(payload.contents) && payload.contents.length > 0
  && payload.distributionBands?.purity?.length === 5
  && payload.distributionBands?.['tablet-content']?.length === 6;

if (ifMissing) {
  try {
    const [existingLocation, existingOverall] = await Promise.all([
      fs.readFile(outputPath, 'utf8').then(JSON.parse),
      fs.readFile(overallOutputPath, 'utf8').then(JSON.parse),
    ]);
    if (validLocationProjection(existingLocation) && validOverallProjection(existingOverall)) process.exit(0);
    console.warn('[euda-tedi] Existing EUDA/TEDI projections are incomplete or out of sync; they must be regenerated from the supplied CSV bundle.');
  } catch (error) {
    if (error?.code !== 'ENOENT') console.warn('[euda-tedi] Existing EUDA/TEDI projections are unreadable; they must be regenerated from the supplied CSV bundle.');
  }

  if (!sourceDir) {
    throw new Error(
      'EUDA/TEDI statistics are missing or out of sync. Production builds do not download them automatically because EUDA may reject automated CSV requests. Extract the EUDA/TEDI ZIP, then run: npm run sync:euda-statistics -- --dir "C:\\path\\to\\extracted-folder". After that, run the build again.'
    );
  }
}

const parseCsv = (text) => {
  const rows = [];
  let row = [], field = '', quoted = false;
  const source = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += char;
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  const headers = rows.shift() || [];
  return rows.filter((values) => values.some((value) => value !== '')).map((values) => Object.fromEntries(headers.map((header, i) => [header, values[i] ?? ''])));
};
const readSource = async ([name, url]) => {
  if (sourceDir) return fs.readFile(path.resolve(sourceDir, name), 'utf8');
  const response = await fetch(url, { headers: { 'user-agent': 'Fracton EUDA/TEDI statistics sync' } });
  if (!response.ok) throw new Error(`EUDA ${name}: HTTP ${response.status}`);
  return response.text();
};
const numeric = (value, integer = false) => {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? (integer ? Math.trunc(parsed) : parsed) : null;
};
const period = (year, semester) => `${String(year).trim()}-H${/january/i.test(String(semester)) ? '1' : '2'}`;
const locationKey = (row) => `${String(row.Country || '').trim()}\u0000${String(row.City || '').trim()}`;
const soldAsLabel = (row) => String(row['Sold as'] ?? row['Sold as '] ?? '').trim();
const distributionFields = Object.freeze({
  purity: Object.freeze(['0.0% to 19.9%', '20.0% to 39.9%', '40.0% to 59.9%', '60.0% to 79.9%', '80.0% to 100%']),
  'tablet-content': Object.freeze(['0.0 to 99.9 mg', '100 to 149.9 mg', '150 to 199.9 mg', '200 to 249.9 mg', '250 to 299.9 mg', '300 to 1000 mg']),
});
const serviceFields = Object.freeze(['(Music) Event', 'Drug Consumption Room', 'Fixed location', 'Mail', 'Other', 'Safer injection site', 'Unknown']);
const distributionFor = (row, kind) => distributionFields[kind].map((field) => numeric(row[field]));
const serviceFor = (row) => ({
  n: numeric(row['n.service'], true),
  values: serviceFields.map((field) => numeric(row[field])),
});
const sumFinite = (rows, field) => {
  const values = rows.map((row) => row[field]).filter(Number.isFinite);
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
};
const weighted = (rows, valueField, weightField = 'nAdulteration') => {
  const usable = rows.filter((row) => Number.isFinite(row[valueField]) && Number.isFinite(row[weightField]) && row[weightField] > 0);
  const weight = usable.reduce((sum, row) => sum + row[weightField], 0);
  return weight ? usable.reduce((sum, row) => sum + row[valueField] * row[weightField], 0) / weight : null;
};
const outcomeRates = (row) => {
  const nAdulteration = numeric(row['N.adulteration'], true);
  const rate = (field) => {
    const value = numeric(row[field]);
    // EUDA publishes these as mutually exclusive outcomes. Within a row that
    // has an adulteration denominator, an empty category is therefore 0%, not
    // an unavailable denominator.
    return nAdulteration > 0 && value === null ? 0 : value;
  };
  return {
    nAdulteration,
    expectedOnly: rate('Expected substance only (%)'),
    notDetected: rate('Expected substance not detected (%)'),
    adulterants: rate('Expected substance and adulterants (%)'),
  };
};
const round = (value, digits = 2) => Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
const cityCount = (rows) => new Set(rows.map((row) => row.location)).size;
const groupedRows = (rows, keyFor) => {
  const groups = new Map();
  for (const row of rows) {
    const key = keyFor(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
};

const [table1, table2, table3, table4] = (await Promise.all(files.map(readSource))).map(parseCsv);
const allRows = [...table1, ...table2, ...table3, ...table4];
const periods = [...new Set(allRows.map((row) => period(row.Year, row.Semester)))].sort();
const locations = [...new Map(allRows.map((row) => {
  const country = String(row.Country || '').trim();
  const city = String(row.City || '').trim();
  return [`${country}\u0000${city}`, [country, city]];
})).values()].sort(([ac, ai], [bc, bi]) => ac.localeCompare(bc) || ai.localeCompare(bi));
const soldAs = [...new Set([...table2, ...table3, ...table4].map((row) => String(row['Sold as'] ?? row['Sold as '] ?? '').trim()).filter(Boolean))].sort();
const identified = [...new Set(table4.map((row) => String(row['Substance identified'] || '').trim()).filter(Boolean))].sort();
const periodIndex = new Map(periods.map((value, index) => [value, index]));
const locationIndex = new Map(locations.map((value, index) => [`${value[0]}\u0000${value[1]}`, index]));
const soldAsIndex = new Map(soldAs.map((value, index) => [value, index]));
const identifiedIndex = new Map(identified.map((value, index) => [value, index]));
const loc = (row) => locationIndex.get(`${String(row.Country || '').trim()}\u0000${String(row.City || '').trim()}`);

const activity = table1.map((row) => [periodIndex.get(period(row.Year, row.Semester)), loc(row), numeric(row['Total samples'], true)]);
const detailRow = (row, distributionKind) => {
  const label = String(row['Sold as'] || '').trim();
  const outcomes = outcomeRates(row);
  const service = serviceFor(row);
  return [
    periodIndex.get(period(row.Year, row.Semester)), loc(row), soldAsIndex.get(label), numeric(row.n, true), numeric(row.Mean),
    numeric(row['n.deciles'], true), outcomes.nAdulteration, outcomes.expectedOnly,
    outcomes.notDetected, outcomes.adulterants, distributionKind, distributionFor(row, distributionKind), service.n, service.values,
  ];
};
const detail = [
  ...table2.map((row) => detailRow(row, 'purity')),
  ...table3.map((row) => detailRow(row, 'tablet-content')),
];
const contents = table4.map((row) => {
  const label = soldAsLabel(row);
  const found = String(row['Substance identified'] || '').trim();
  return [
    periodIndex.get(period(row.Year, row.Semester)), loc(row), soldAsIndex.get(label), identifiedIndex.get(found),
    numeric(row['Number of samples positive for the substance'], true), numeric(row['Number of substances submitted'], true),
  ];
});

const detailSourceRows = [...table2, ...table3].map((row) => ({
  ...outcomeRates(row),
  period: period(row.Year, row.Semester),
  soldAs: soldAsLabel(row),
  location: locationKey(row),
  n: numeric(row.n, true),
  mean: numeric(row.Mean),
  nMeasure: numeric(row['n.deciles'], true),
  distributionKind: table3.includes(row) ? 'tablet-content' : 'purity',
  distribution: distributionFor(row, table3.includes(row) ? 'tablet-content' : 'purity'),
  serviceN: numeric(row['n.service'], true),
  serviceValues: serviceFields.map((field) => numeric(row[field])),
}));
const overallActivity = [...groupedRows(table1.map((row) => ({
  period: period(row.Year, row.Semester),
  location: locationKey(row),
  samples: numeric(row['Total samples'], true),
})), (row) => row.period).entries()]
  .sort(([a], [b]) => (periodIndex.get(a) ?? 0) - (periodIndex.get(b) ?? 0))
  .map(([periodValue, rows]) => [periodValue, sumFinite(rows, 'samples'), cityCount(rows)]);
const overallDetail = [...groupedRows(detailSourceRows, (row) => `${row.period}\u0000${row.soldAs}`).entries()]
  .sort(([a], [b]) => {
    const [periodA, soldAsA] = a.split('\u0000');
    const [periodB, soldAsB] = b.split('\u0000');
    return (periodIndex.get(periodA) ?? 0) - (periodIndex.get(periodB) ?? 0) || soldAsA.localeCompare(soldAsB);
  })
  .map(([key, rows]) => {
    const [periodValue, soldAsValue] = key.split('\u0000');
    const distributionKind = rows.find((row) => row.distributionKind)?.distributionKind || 'purity';
    const distribution = distributionFields[distributionKind].map((_, index) => round(weighted(
      rows
        .filter((row) => row.distributionKind === distributionKind)
        .map((row) => ({ value: row.distribution[index], nMeasure: row.nMeasure })),
      'value',
      'nMeasure',
    ), 2));
    const serviceN = sumFinite(rows, 'serviceN');
    const serviceValues = serviceFields.map((_, index) => round(weighted(
      rows
        .map((row) => ({ value: row.serviceValues[index], serviceN: row.serviceN }))
        .filter((row) => Number.isFinite(row.value)),
      'value',
      'serviceN',
    ), 2));
    return [
      periodValue,
      soldAsValue,
      sumFinite(rows, 'n'),
      cityCount(rows),
      round(weighted(rows, 'mean', 'nMeasure')),
      sumFinite(rows, 'nMeasure'),
      sumFinite(rows, 'nAdulteration'),
      round(weighted(rows, 'expectedOnly')),
      round(weighted(rows, 'notDetected')),
      round(weighted(rows, 'adulterants')),
      distributionKind,
      distribution,
      serviceN,
      serviceValues,
    ];
  });
const contentsSourceRows = table4.map((row) => ({
  period: period(row.Year, row.Semester),
  location: locationKey(row),
  soldAs: soldAsLabel(row),
  identified: String(row['Substance identified'] || '').trim(),
  positive: numeric(row['Number of samples positive for the substance'], true),
  submitted: numeric(row['Number of substances submitted'], true),
}));
const latestContentsPeriod = contentsSourceRows.reduce((latest, row) => (
  !latest || (periodIndex.get(row.period) ?? -Infinity) > (periodIndex.get(latest) ?? -Infinity) ? row.period : latest
), '');
const latestContentsRows = contentsSourceRows.filter((row) => row.period === latestContentsPeriod);
const submittedByLocationAndSoldAs = new Map();
for (const row of latestContentsRows) {
  const key = `${row.location}\u0000${row.soldAs}`;
  if (Number.isFinite(row.submitted)) submittedByLocationAndSoldAs.set(key, Math.max(submittedByLocationAndSoldAs.get(key) || 0, row.submitted));
}
const submittedBySoldAs = new Map();
for (const [key, submitted] of submittedByLocationAndSoldAs) {
  const soldAsValue = key.split('\u0000').at(-1);
  submittedBySoldAs.set(soldAsValue, (submittedBySoldAs.get(soldAsValue) || 0) + submitted);
}
const contentGroups = groupedRows(latestContentsRows, (row) => `${row.soldAs}\u0000${row.identified}`);
const overallContents = [...contentGroups.entries()]
  .map(([key, rows]) => {
    const [soldAsValue, identifiedValue] = key.split('\u0000');
    const positive = sumFinite(rows, 'positive') || 0;
    const submitted = submittedBySoldAs.get(soldAsValue) || 0;
    return [soldAsValue, identifiedValue, positive, submitted, submitted ? round(positive / submitted * 100) : null];
  })
  .filter(([, , positive, submitted]) => positive > 0 && submitted > 0)
  .sort((a, b) => a[0].localeCompare(b[0]) || b[4] - a[4] || a[1].localeCompare(b[1]));

const metadata = {
  source: 'EUDA / TEDI',
  url: 'https://www.euda.europa.eu/data/repository/drug-checking-data-trans-european-drugs-information-tedi-network-source-data_en',
  retrievedAt: new Date().toISOString().slice(0, 10),
  method: 'EUDA/TEDI tables 1–4; city rows combined by reporting semester. Means and published distribution bands are weighted by the corresponding n.deciles, sold-as outcome rates by N.adulteration with empty mutually exclusive outcome cells treated as 0% within a row with a denominator, and identified-content denominators use one submitted-sample total per city and sold-as row. Percentages are kept as published or calculated from published counts; rounded percentages are never converted back into counts. Service-setting columns are preserved with their published n.service denominator.',
};
const locationPayload = { v: 1, projectionVersion: 3, ...metadata, periods, locations, soldAs, identified, distributionBands: distributionFields, serviceFields, activity, detail, contents };
const overallPayload = {
  v: 1,
  projectionVersion: 3,
  ...metadata,
  periods,
  distributionBands: distributionFields,
  serviceFields,
  activity: overallActivity,
  detail: overallDetail,
  contentsPeriod: latestContentsPeriod,
  contents: overallContents,
};
if (!validLocationProjection(locationPayload)) throw new Error('EUDA/TEDI source data did not produce a complete location projection.');
if (!validOverallProjection(overallPayload)) throw new Error('EUDA/TEDI source data did not produce a complete overall projection.');
await fs.mkdir(publicDir, { recursive: true });
await Promise.all([
  fs.writeFile(outputPath, JSON.stringify({ ...metadata, ...locationPayload }), 'utf8'),
  fs.writeFile(overallOutputPath, JSON.stringify(overallPayload), 'utf8'),
]);
console.log(`[euda-tedi] Wrote ${path.relative(projectRoot, outputPath)} and ${path.relative(projectRoot, overallOutputPath)} (${locations.length} locations, ${periods.length} semesters).`);
