import test from 'node:test';
import assert from 'node:assert/strict';
import { createSubstanceResolver, reconcileSampleLabels } from '../src/lib/sample-labels.mjs';
import { buildSampleCards, buildSampleInsights, semesterRange, strengthBands } from '../src/lib/sample-insights.mjs';
import { buildPreferredDetail, decodeEuda, decodeEudaLocations, directMeasurementUnits } from '../src/lib/sample-dashboard.mjs';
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
const locations = decodeEudaLocations({
	periods: ['2024-H1', '2024-H2', '2025-H1', '2025-H2'], soldAs: ['Cocaine', 'MDMA Tablets'], identified: ['Caffeine', 'Cocaine base'],
	locations: [['France', 'Isere'], ['France', 'Isère'], ['Spain', 'Madrid']],
	activity: [[2, 0, 200], [3, 1, 300], [2, 2, 400], [3, 2, 100]],
	detail: [...rows(0, 2, 1), ...rows(1, 3, 1), ...rows(2, 2, 2)],
	contents: [[2, 0, 0, 0, 30, 100], [2, 0, 0, 1, 100, 100], [3, 1, 0, 0, 140, 100]],
});
const euda = decodeEuda({
	source: 'EUDA / TEDI', url: 'https://example.org/',
	activity: [['2025-H1', 600, 2], ['2025-H2', 400, 2]],
	detail: [['2025-H1', 'Cocaine', 300, 2, 80, 150, 300, 70, 10, 20, 'purity', null, 0, []], ['2025-H2', 'Cocaine', 100, 1, 80, 50, 100, 70, 10, 20, 'purity', null, 0, []], ['2025-H1', 'MDMA Tablets', 180, 2, 160, 120, 180, 85, 12, 3, 'tablet-content', null, 0, []], ['2025-H2', 'MDMA Tablets', 60, 1, 160, 40, 60, 85, 12, 3, 'tablet-content', null, 0, []]],
	contents: [],
});
const record = (id, extra = {}) => ({ id, sourceId: 'druglab', sourceRecordId: id, date: '2026-08-01', claimedSubstances: ['3-MMC'], detectedSubstances: ['2-MMC'], form: 'powder', sourceUrl: 'https://druglab.fr/resultats/', ...extra });
const dataset = (records) => reconcileSampleLabels({ records: projectSampleStatisticsRecords(records), reports: [] }, resolver);
const sections = (options) => Object.fromEntries(buildSampleInsights({ euda, loc: locations, resolver, ...options }).map((section) => [section.id, section]));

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
	assert.deepEqual(locations.locations, [['France', 'Isère'], ['Spain', 'Madrid']]);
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
	assert.equal(handed.rows.reduce((total, row) => total + row.count, 0), handed.n);
	assert.equal(semesterRange(['2024-H1', '2025-H2']), '2024–2025');
	assert.equal(semesterRange(['2024-H2', '2025-H1']), '2024 H2 – 2025 H1');
});

test('the drug itself is never listed as something else in it, and findings never exceed samples', () => {
	const found = sections({ key: 'cocaine' })['also-found'];
	assert.deepEqual(found.rows.map((row) => row.key), ['caffeine']);
	assert.equal(found.rows[0].count, 130);
});

test('TEDI and DIMS stay two series and are never averaged', () => {
	const activity = buildPreferredDetail(null, euda, locations, { view: 'activity', substance: '', range: 'all', location: '' });
	assert.deepEqual(activity.series.map((series) => series.source), ['tedi', 'dims']);
	assert.deepEqual(activity.series[0].points.map((point) => point.value), [600, 400]);
	assert.equal(activity.total, 1000 + 17585);
	const content = buildPreferredDetail(null, euda, locations, { view: 'content', substance: 'mdma', unit: 'mg/tablet', range: 'all', location: '' });
	assert.equal(content.summary.average, 160);
	assert.deepEqual(content.series.map((series) => series.source), ['tedi', 'dims']);
});

test('swaps need 20 samples and are counted per service', () => {
	const few = Array.from({ length: 19 }, (_, i) => record(`a${i}`));
	assert.equal(sections({ data: dataset(few) }).instead, undefined);
	const enough = [...few, record('real', { detectedSubstances: ['3-MMC'] })];
	const row = sections({ data: dataset(enough) }).instead.rows[0];
	assert.deepEqual([row.key, row.n, row.value, row.detail], ['3mmc', 20, 95, 'Drug Lab France']);
	assert.deepEqual(row.found.map((item) => [item.label, item.count]), [['2-MMC', 19]]);
	const split = [...few, record('us', { sourceId: 'drugsdata' })];
	assert.equal(sections({ data: dataset(split) }).instead, undefined);
});

test('laboratory results win over a single yearly figure once there are enough', () => {
	const state = { view: 'sold-as', substance: '3mmc', range: 'all', contentView: 'trend', location: '' };
	const many = dataset(Array.from({ length: 20 }, (_, i) => record(String(i))));
	assert.equal(buildPreferredDetail(many, euda, locations, state).directFallback, true);
	assert.notEqual(buildPreferredDetail(dataset([record('one')]), euda, locations, state).directFallback, true);
});

test('cards can be built before the laboratory results are there', () => {
	const cards = buildSampleCards({ euda, loc: locations, resolver });
	assert.equal(cards.soldAs.now.summary.presentRate, 89.2);
	assert.equal(cards.warnings.now, null);
	assert.equal(buildSampleCards({ euda, loc: locations, resolver, key: '3mmc' }).content.now, null);
});

test('warnings can be read for one service', () => {
	const warning = (id, sourceId) => record(id, { sourceId, claimedSubstances: ['MDMA'], detectedSubstances: ['MDMA'] });
	const data = dataset([warning('a', 'checkit'), warning('b', 'checkit'), warning('c', 'saferparty')]);
	assert.deepEqual([sections({ data }).warned.n, sections({ data })['warning-services'].rows.length], [3, 2]);
	const one = sections({ data, warningService: 'checkit' });
	assert.deepEqual([one.warned.n, one.warned.source, one['warning-services']], [2, 'checkit! Vienna', undefined]);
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
