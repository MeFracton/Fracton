import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSubstanceResolver, reconcileSampleLabels } from '../src/lib/sample-labels.mjs';
import { buildSampleCards, buildSampleCategory, buildSampleInsights, semesterRange, strengthBands } from '../src/lib/sample-insights.mjs';
import { directMeasurementUnits } from '../src/lib/sample-dashboard.mjs';
import { standardiseStatistics } from '../src/lib/sample-combined.mjs';
import { DIMS_STATISTICS, useDimsStatistics } from '../src/lib/dims-statistics.mjs';
import { projectSampleStatisticsRecords } from '../src/lib/sample-statistics.mjs';

const index = [
	{ title: 'MDMA', href: '/substances/mdma/', aliases: ['Molly', 'Ecstasy'] },
	{ title: 'Cocaine', href: '/substances/cocaine/', aliases: ['Coke'] },
	{ title: 'Mephedrone', href: '/substances/mephedrone/', aliases: ['4-MMC'] },
	{ title: '3-MMC', href: '/substances/3-mmc/', aliases: [] },
	{ title: '2-MMC', href: '/substances/2-mmc/', aliases: [] },
	{ title: 'Heroin', href: '/substances/heroin/', aliases: [], class: 'Opioid' },
	{ title: 'Fentanyl', href: '/substances/fentanyl/', aliases: [], class: 'Opioid' },
	{ title: 'Alprazolam', href: '/substances/alprazolam/', aliases: ['Xanax'] },
	{ title: 'Caffeine', href: '/substances/caffeine/', aliases: [] },
];
const resolver = createSubstanceResolver(index);
const labels = (value) => resolver.resolve(value).map((item) => item.label);

// Two half-years, two places. Columns as in the generated files.
const detail = (soldAs, n, mean, nMeasure, only, absent, more) => [soldAs, n, mean, nMeasure, n, only, absent, more, 'purity', null, 0, []];
const rows = (place, period, scale) => [detail(0, 100 * scale, 80, 50 * scale, 70, 10, 20), detail(1, 60 * scale, 160, 40 * scale, 85, 12, 3)].map(([soldAs, ...rest]) => [period, place, soldAs, ...rest]);
const tedi = {
	source: 'EUDA / TEDI', url: 'https://example.org/', distributionBands: {},
	periods: ['2024-H1', '2024-H2', '2025-H1', '2025-H2'], soldAs: ['Cocaine', 'MDMA Tablets'], identified: ['Caffeine', 'Cocaine base'],
	locations: [['France', 'Isere'], ['France', 'Isère'], ['Spain', 'Madrid']],
	activity: [[2, 0, 200], [3, 1, 300], [2, 2, 400], [3, 2, 100]],
	detail: [...rows(0, 2, 1), ...rows(1, 3, 1), ...rows(2, 2, 2)],
	contents: [[2, 0, 0, 0, 30, 100], [2, 0, 0, 1, 100, 100], [3, 1, 0, 0, 140, 100]],
};
// Without the Dutch report, so the numbers can be checked by hand.
const noDims = DIMS_STATISTICS;
const dims = useDimsStatistics(JSON.parse(readFileSync(new URL('../data/statistics/dims.json', import.meta.url), 'utf8')));
const record = (id, extra = {}) => ({ id, sourceId: 'druglab', sourceRecordId: id, date: '2026-08-01', claimedSubstances: ['3-MMC'], detectedSubstances: ['2-MMC'], form: 'powder', sourceUrl: 'https://druglab.fr/resultats/', ...extra });
const dataset = (records) => reconcileSampleLabels({ records: projectSampleStatisticsRecords(records), reports: [] }, resolver);
const contextOf = ({ data = dataset([]), dims: report = noDims } = {}) => standardiseStatistics({ data, tedi, dims: report, resolver });
const sections = ({ data, dims: report, ...options }) => Object.fromEntries(buildSampleInsights({ ...contextOf({ data, dims: report }), ...options }).map((section) => [section.id, section]));
const page = ({ data, dims: report, ...options }) => buildSampleCategory(contextOf({ data, dims: report }), options);

test('laboratory spellings, brand names and mixtures become the substances they name', () => {
	assert.deepEqual(labels('Mephedrone (4-MMC)'), ['Mephedrone']);
	assert.deepEqual(labels('Molly / MDMA'), ['MDMA']);
	assert.deepEqual(labels('Cocaine-Caffeine mixture'), ['Cocaine', 'Caffeine']);
	assert.deepEqual(labels('Cocaine base'), ['Cocaine']);
	for (const value of ['Not Specified', 'None Detected', '7 %', '']) assert.deepEqual(labels(value), [], value);
});

test('doses, forms and combined names do not make a new substance', () => {
	assert.deepEqual(labels('Xanax 2mg'), ['Alprazolam']);
	assert.deepEqual(labels('Raw Fentanyl'), ['Fentanyl']);
	assert.deepEqual(labels('MDMA Crystals'), ['MDMA']);
	assert.deepEqual(labels('MDMA or Molly'), ['MDMA']);
	assert.deepEqual(labels('Fentanyl + Heroin'), ['Fentanyl', 'Heroin']);
	assert.deepEqual(labels('Heroin / Fent'), ['Heroin', 'Fentanyl']);
	assert.deepEqual(labels('MDMA with 3-CMC'), ['MDMA', '3-CMC']);
	assert.deepEqual(labels('MDMA or DMT').includes('MDMA'), false);
	assert.deepEqual(labels('Synthetic cannabinoid'), ['Synthetic cannabinoid']);
});

test('heroin sold as dope or as a mix with heroin is not sold as something else', () => {
	const us = (id, sold, found = ['Heroin']) => record(id, { sourceId: 'drugsdata', claimedSubstances: [sold], detectedSubstances: found });
	const data = dataset([...['Dope', 'Fentanyl + Heroin', 'Heroin / Fent', 'Heroin / Dope'].map((sold, i) => us(`h${i}`, sold)), ...Array.from({ length: 5 }, (_, i) => us(`f${i}`, 'Fentanyl')), ...Array.from({ length: 5 }, (_, i) => us(`c${i}`, 'Dope', ['Cocaine']))]);
	const heroin = sections({ data, key: 'heroin' })['turned-up'];
	assert.deepEqual(heroin.rows.map((row) => [row.label, row.count]), [['Sold as Fentanyl', 5]]);
	// Dope does promise an opioid, so cocaine in it is worth knowing.
	assert.deepEqual(sections({ data, key: 'cocaine' })['turned-up'].rows.map((row) => row.count), [5]);
	assert.deepEqual(data.records[3].statisticsEvidence.expected.map((item) => item.key), ['heroin']);
});

test('reconciling labels happens once and does not count one substance twice', () => {
	const data = dataset([record('a', { detectedSubstances: ['4-MMC', 'Mephedrone (4-MMC)'] })]);
	assert.deepEqual(data.records[0].statisticsEvidence.detected.map((item) => item.key), ['mephedrone']);
	assert.equal(reconcileSampleLabels(data, resolver), data);
});

test('two spellings of one town are one place', () => {
	assert.deepEqual(contextOf().loc.locations, [['France', 'Isère'], ['Spain', 'Madrid']]);
	const places = sections({ location: 'country|France' }).places.rows;
	assert.deepEqual(places.map((row) => [row.label, row.count]), [['Isère', 500]]);
});

test('outcomes and purity are weighted by samples and name their real period', () => {
	const { 'as-sold': sold, strength, 'handed-in': handed } = sections({});
	const cocaine = sold.rows.find((row) => row.key === 'cocaine');
	assert.deepEqual([cocaine.only, cocaine.more, cocaine.absent, cocaine.n], [70, 20, 10, 400]);
	assert.equal(sold.period, '2025');
	assert.deepEqual([strength.rows[0].value, strength.rows[0].n], [80, 200]);
	assert.equal(handed.rows.at(-1).label, 'Everything else');
	assert.equal(handed.n, 1000);
	assert.ok(Math.abs(handed.rows.reduce((total, row) => total + row.value, 0) - 100) < 0.2);
	assert.equal(semesterRange(['2024-H1', '2025-H2']), '2024–2025');
	assert.equal(semesterRange(['2024-H2', '2025-H1']), '2024 H2 – 2025 H1');
});

test('the drug itself is never listed as something else in it, and findings never exceed samples', () => {
	const found = sections({ key: 'cocaine' })['also-found'];
	assert.deepEqual(found.rows.map((row) => row.key), ['caffeine']);
	assert.deepEqual([found.rows[0].count, found.n, found.rows[0].value], [130, 200, 65]);
});

test('all services make one result per drug, and none is named in it', () => {
	const activity = page({ view: 'activity', dims }).detail;
	assert.deepEqual(activity.series.map((series) => [series.key, series.source]), [['total', undefined]]);
	// The Dutch report has one total for the year: half of it in each half-year.
	assert.deepEqual(activity.series[0].points.map((point) => point.value), [600 + 8793, 400 + 8792]);
	assert.equal(activity.total, 1000 + 17585);
	assert.deepEqual(activity.sources.map((source) => [source.key, source.count]), [['tedi', 1000], ['dims', 17585]]);
	for (const section of buildSampleInsights({ ...contextOf({ dims }), key: 'cocaine' })) assert.ok(section.sources.length && !section.source, section.id);
});

test('the Dutch average is listed next to the other countries, not averaged in', () => {
	const { detail, sections: lists } = page({ view: 'content', dims });
	assert.equal(detail.summary.average, 160);
	assert.equal(detail.series.length, 1);
	const byCountry = lists.find((section) => section.id === 'strength-places-tablet').rows;
	assert.deepEqual(byCountry.map((row) => [row.label, row.value, row.n]), [['Netherlands', 184.2, undefined], ['France', 160, 80], ['Spain', 160, 80]]);
	assert.equal(byCountry[0].original, 155);
});

const spanish = (id, date, extra = {}) => record(id, { sourceId: 'energycontrol', date, claimedSubstances: ['MDMA'], detectedSubstances: ['MDMA'], form: 'tablet', sampleDoses: [{ substance: 'MDMA', value: 200, unit: 'mg' }], ...extra });
test('a service only counts where TEDI has nothing from its country in that half-year', () => {
	// TEDI has Spain in 2025 H1 but not in 2025 H2 or 2026 H1 here.
	const data = dataset([...Array.from({ length: 5 }, (_, i) => spanish(`a${i}`, '2025-03-01')), ...Array.from({ length: 6 }, (_, i) => spanish(`b${i}`, '2025-09-01')), ...Array.from({ length: 7 }, (_, i) => spanish(`c${i}`, '2026-02-01'))]);
	const { detail } = page({ view: 'content', data });
	assert.deepEqual(detail.labels, ['2025 H1', '2025 H2', '2026 H1']);
	assert.deepEqual(detail.series[0].points.map((point) => point.n), [120, 40 + 6, 7]);
	assert.equal(detail.series[0].points[2].value, 200);
	// From here on TEDI hasn't published yet.
	assert.deepEqual([detail.newerFrom, detail.newerSources], [2, ['energycontrol']]);
	assert.deepEqual(detail.sources.map((source) => [source.key, source.count]), [['tedi', 160], ['energycontrol', 13]]);
	const only = page({ view: 'content', data, location: 'source|tedi' }).detail;
	assert.deepEqual([only.labels, only.total], [['2025 H1', '2025 H2'], 160]);
	assert.equal(page({ view: 'content', data, location: 'source|energycontrol' }).detail.total, 18);
});

test('newer results of one service do not push the last year of TEDI out', () => {
	const data = dataset(Array.from({ length: 7 }, (_, i) => spanish(`c${i}`, '2026-02-01')));
	assert.deepEqual(page({ view: 'content', data, range: '1y' }).detail.labels, ['2025 H1', '2025 H2', '2026 H1']);
});

test('services that only publish warnings count as warnings and nowhere else', () => {
	const warning = (id, sourceId) => record(id, { sourceId, claimedSubstances: ['MDMA'], detectedSubstances: ['MDMA'] });
	const data = dataset([warning('a', 'checkit'), warning('b', 'checkit'), warning('c', 'saferparty')]);
	assert.deepEqual([sections({ data }).warned.n, sections({ data }).warned.sources], [3, ['checkit', 'saferparty']]);
	const one = sections({ data, warningService: 'checkit' }).warned;
	assert.deepEqual([one.n, one.sources], [2, ['checkit']]);
	for (const view of ['activity', 'content', 'sold-as']) assert.deepEqual(page({ view, data }).detail, page({ view }).detail, view);
});

test('drugs without a table come from the results of the services, 20 samples or more', () => {
	const few = Array.from({ length: 19 }, (_, i) => record(`a${i}`)), row = (records) => sections({ data: dataset(records) })['as-sold'].rows.find((item) => item.key === '3mmc');
	assert.equal(row(few), undefined);
	const enough = [...few, record('real', { sourceId: 'drugsdata', detectedSubstances: ['3-MMC'] })];
	assert.deepEqual([row(enough).n, row(enough).absent, row(enough).detail], [20, 95, '2026']);
	const mixed = sections({ data: dataset(enough) })['also-found'].rows.find((item) => item.key === '3mmc');
	assert.deepEqual([mixed.n, mixed.found.map((item) => [item.label, item.value])], [20, [['2-MMC', 95]]]);
	// Each drug is in the list once, whichever services tested it.
	const keys = sections({ data: dataset(enough) })['also-found'].rows.map((item) => item.key);
	assert.equal(new Set(keys).size, keys.length);
});

test('laboratory results win over a single yearly figure once there are enough', () => {
	const open = (records) => page({ view: 'sold-as', substance: '3mmc', data: dataset(records), dims }).detail;
	const many = open(Array.from({ length: 20 }, (_, i) => record(String(i))));
	assert.equal(many.directFallback, true);
	assert.deepEqual(many.dutch, { value: 3, approximate: true });
	assert.notEqual(open([record('one')]).directFallback, true);
});

test('the cards show the last year', () => {
	const cards = buildSampleCards(contextOf());
	assert.equal(cards.soldAs.now.summary.presentRate, 89.2);
	assert.equal(cards.activity.now.total, 1000);
	assert.equal(cards.warnings.now.total, 0);
});

test('strength bands hold every value once', () => {
	const bands = strengthBands([10, 90, 120, 160, 180, 210, 260, 900], 'mg/tablet');
	assert.equal(bands.reduce((total, band) => total + band.count, 0), 8);
	assert.equal(bands.at(-1).to, null);
	assert.deepEqual(strengthBands([0.5, 20, 100], '%').map((band) => band.count), [1, 1, 0, 0, 1]);
});

test('the unit with the most measurements comes first and rare units are left out', () => {
	const measure = (id, unit, value) => ({ role: 'individual', sourceId: 'druglab', statisticsEvidence: { measurements: [{ substance: '2mmc', unit, value }] } });
	const records = [measure(0, 'mg/tablet', 29), ...Array.from({ length: 6 }, (_, i) => measure(i, '%', 90))];
	assert.deepEqual([...directMeasurementUnits({ records }, '2mmc')], ['%']);
	assert.deepEqual([...directMeasurementUnits({ records: records.slice(0, 1) }, '2mmc')], ['mg/tablet']);
});
