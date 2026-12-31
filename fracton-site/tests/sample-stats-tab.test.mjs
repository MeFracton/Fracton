import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { useDimsStatistics } from '../src/lib/dims-statistics.mjs';
import { createSubstanceResolver, reconcileSampleLabels } from '../src/lib/sample-labels.mjs';
import { standardiseStatistics } from '../src/lib/sample-combined.mjs';
import { STATISTICS_FILE, STATISTICS_FORMAT, openStatistics, packStatistics, readyCategory, statisticsFilesFor } from '../src/lib/sample-statistics-dataset.mjs';
import { writeStatistics } from '../scripts/generate-sample-statistics.mjs';
import { buildSampleCards, buildSampleCategory, buildSampleInsights } from '../src/lib/sample-insights.mjs';
import { AGGREGATE_LOCATION_VALUES } from '../src/lib/euda-tedi-display.mjs';
import { SAMPLE_STAT_VIEWS, sampleStatView } from '../src/lib/sample-stat-views.mjs';
import { projectSampleStatisticsRecords } from '../src/lib/sample-statistics.mjs';
import { decodeSampleOverview, encodeSampleStatistics } from '../src/lib/sample-statistics-transport.mjs';
import { sectionMarkup } from '../src/scripts/sample-stat-sections.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const plain = (value) => JSON.parse(JSON.stringify(value));

test('the compact files keep everything the statistics count', () => {
	const resolver = createSubstanceResolver([{ title: 'MDMA', href: '/substances/mdma/', aliases: ['Molly'] }, { title: 'Caffeine', href: '/substances/caffeine/', aliases: [] }]);
	const raw = [
		{ claimedSubstances: ['Molly'], detectedSubstances: ['MDMA', 'Caffeine'], form: 'tablet', sampleDoses: [{ substance: 'MDMA', value: 120, unit: 'mg' }] },
		{ claimedSubstances: ['MDMA'], detectedSubstances: [], detectedText: 'Unidentified', form: 'powder' },
		{ sourceId: 'saferparty', detectedSubstances: ['MDMA'], date: '' },
	].map((extra, i) => ({ id: `r${i}`, sourceId: 'druglab', sourceRecordId: `r${i}`, date: '2026-08-01', sourceUrl: `https://druglab.fr/resultats/${i}`, ...extra }));
	const dataset = reconcileSampleLabels({ schemaVersion: 2, generatedAt: '2026-09-09', records: projectSampleStatisticsRecords(raw) }, resolver);
	const used = (records) => plain(records.map(({ sourceId, role, date, statisticsEvidence: e }) => ({ sourceId, role, date: date || '', expected: e.expected, detected: e.detected, known: e.detectionKnown, measurements: e.measurements.map(({ substance, value, unit, basis }) => ({ substance, value, unit, basis })) })));
	const decoded = decodeSampleOverview(plain(encodeSampleStatistics(dataset)));
	assert.equal(decoded.records.length, 3);
	assert.deepEqual(used(decoded.records), used(dataset.records));
	assert.equal(reconcileSampleLabels(decoded, null), decoded, 'names are not worked out a second time');
});

// The real TEDI tables and Dutch report, with made-up results of the other services.
const index = read('public/substance-search.json'), tedi = read('data/statistics/tedi.json'), dimsReport = read('data/statistics/dims.json');
const madeUp = Array.from({ length: 900 }, (_, i) => {
	const [sold, found, form] = [['MDMA', ['MDMA'], 'tablet'], ['3-MMC', i % 3 ? ['2-MMC'] : ['3-MMC'], 'powder'], ['Cocaine', ['Cocaine', 'Levamisole'], 'powder'], ['LSD', ['LSD'], 'blotter'], ['MDMA', ['4-CMC', 'Caffeine'], 'powder']][i % 5];
	const sourceId = ['druglab', 'energycontrol', 'drugsdata', 'saferparty', 'checkit'][(i * 7 + Math.floor(i / 5)) % 5], date = `${2023 + i % 4}-${String(1 + i % 9).padStart(2, '0')}-10`;
	return { id: `m${i}`, sourceId, sourceRecordId: `m${i}`, date, sourceUrl: `https://example.org/${i}`, claimedSubstances: [sold], detectedSubstances: found, form, ...(form === 'tablet' && { sampleDoses: [{ substance: 'MDMA', value: 120 + i % 90, unit: 'mg' }] }) };
});
const generatedAt = '2026-09-09T00:00:00.000Z', reports = read('data/statistics/yearly-reports.json');
const published = (() => {
	const resolver = createSubstanceResolver(index), data = reconcileSampleLabels({ records: projectSampleStatisticsRecords(madeUp), reports }, resolver);
	const context = { ...standardiseStatistics({ data, tedi, dims: useDimsStatistics(dimsReport), resolver }), dimsReport };
	return { context, files: new Map([...packStatistics(context, { index, generatedAt })].map(([name, content]) => [name, plain(content)])) };
})();

test('a page made from its few files shows the same as one made from everything', () => {
	const { context, files } = published;
	const same = (a, b, at) => { if (typeof a === 'number' && typeof b === 'number') return assert.ok(Math.abs(a - b) <= 0.011, `${at}: ${a} and ${b}`); if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return assert.equal(a, b, at); for (const key of Object.keys({ ...a, ...b })) same(a[key], b[key], `${at}.${key}`); };
	for (const [substance, location] of [['', ''], ['mdma', ''], ['3mmc', ''], ['ghb', ''], ['', 'country|Spain'], ['cocaine', 'city|Spain|Barcelona'], ['', 'source|tedi'], ['', 'source|dims'], ['mdma', 'source|druglab']]) {
		for (const { id: view } of SAMPLE_STAT_VIEWS) for (const range of ['all', '1y']) {
			const state = { view, substance, location: view === 'warnings' ? '' : location, range }, names = statisticsFilesFor(state), needed = names.map((name) => files.get(name));
			const shown = needed[0]?.choices ? readyCategory(needed[0], state) : buildSampleCategory(openStatistics(files.get('overview'), needed), state);
			same(plain(shown), plain(buildSampleCategory(context, state)), JSON.stringify(state));
			assert.ok(names.length <= 1, 'a choice needs one file besides the overview');
		}
	}
});

test('the files stay small and only hold what their page needs', () => {
	const { files } = published, size = (name) => JSON.stringify(files.get(name)).length;
	assert.ok([...files.keys()].every((name) => STATISTICS_FILE.test(name)));
	assert.ok(size('overview') < 60_000 && SAMPLE_STAT_VIEWS.every(({ id }) => size(`categories/${id}`) < 60_000));
	assert.ok(files.get('drugs/lsd').results.records.length > 0 && !files.get('drugs/lsd').detail, 'LSD has no TEDI table');
	assert.deepEqual([...new Set(files.get('drugs/cocaine').detail.rows.map((row) => row[4]))], ['Cocaine']);
	assert.ok(files.get('places/spain').detail.rows.every((row) => row[1] === 'Spain'));
	assert.equal(files.get('drugs/notasubstance'), undefined);
	for (const name of ['../current', 'drugs/../overview', 'drugs/', 'overview.json', 'Drugs/mdma']) assert.equal(STATISTICS_FILE.test(name), false, name);
});

test('a new version is written next to the old one and only then put in use', async (t) => {
	const directory = mkdtempSync(path.join(tmpdir(), 'fracton-statistics-'));
	t.after(() => rmSync(directory, { recursive: true, force: true }));
	const make = (count) => writeStatistics({ records: projectSampleStatisticsRecords(madeUp.slice(0, count)), generatedAt, directory, index, input: { tedi, dims: dimsReport, reports } });
	const current = () => JSON.parse(readFileSync(path.join(directory, 'current.json'), 'utf8'));
	const first = await make(100), second = await make(200);
	assert.deepEqual([current().version, current().format], [second.version, STATISTICS_FORMAT]);
	assert.deepEqual(readdirSync(directory).sort(), ['current.json', first.version, second.version].sort());
	assert.equal((await make(200)).version, second.version, 'the same numbers are the same version');
	assert.equal(JSON.parse(readFileSync(path.join(directory, second.version, 'drugs', 'mdma.json'), 'utf8')).substance, 'mdma');
	const third = await make(300);
	assert.deepEqual(readdirSync(directory).sort(), ['current.json', second.version, third.version].sort());
});

test('every section belongs to exactly one of the four categories', () => {
	const ids = new Set();
	for (const [key, location] of [['', ''], ['mdma', ''], ['cocaine', ''], ['lsd', ''], ['3mmc', AGGREGATE_LOCATION_VALUES.dims], ['', AGGREGATE_LOCATION_VALUES.dims], ['', AGGREGATE_LOCATION_VALUES.labs], ['mdma', 'country|Spain']]) for (const { id } of buildSampleInsights({ ...published.context, key, location })) ids.add(id);
	for (const id of ['handed-in', 'places', 'as-sold', 'also-found', 'strength', 'strength-places-tablet', 'warned']) assert.ok(ids.has(id), id);
	for (const id of ids) assert.equal(SAMPLE_STAT_VIEWS.filter((view) => view.sections.test(id)).length, 1, id);
	assert.equal(sampleStatView('nothing').id, 'activity');
});

test('the number on a card is also found inside its category', () => {
	for (const [key, location] of [['', ''], ['mdma', ''], ['', 'country|Spain'], ['', AGGREGATE_LOCATION_VALUES.labs]]) {
		const cards = buildSampleCards({ ...published.context, key, location });
		const inside = (view) => buildSampleCategory(published.context, { view, substance: key, location: view === 'warnings' ? '' : location }).latest;
		assert.equal(inside('activity').total, cards.activity.now.total);
		assert.equal(inside('warnings').total, cards.warnings.now.total);
		assert.equal(inside('sold-as').summary.presentRate, cards.soldAs.now.summary.presentRate);
		assert.equal(inside('content').summary.average, cards.content.now.summary.average);
	}
});

test('without a substance, the first category covers all of them and Strength follows MDMA', () => {
	const open = (view, location = '') => buildSampleCategory(published.context, { view, location });
	const sold = open('sold-as');
	assert.deepEqual(sold.detail.series.map((series) => series.label), ['Contained it', 'Only that']);
	assert.ok(sold.detail.summary.presentRate >= sold.detail.summary.onlyRate);
	assert.deepEqual(sold.sections.map((section) => section.id), ['as-sold', 'also-found']);
	const mixed = sold.sections.find((section) => section.id === 'also-found').rows;
	assert.ok(mixed.length >= 5);
	for (const row of mixed) {
		// The same share as on the page of that drug, without what comes along from the plant or from production.
		const own = buildSampleCategory(published.context, { view: 'sold-as', substance: row.key }).sections.find((section) => section.id === 'also-found').rows;
		for (const found of row.found) if (found.value >= own.at(-1).value) assert.equal(found.value, own.find((item) => item.key === found.key)?.value, `${row.key}: ${found.key}`);
		assert.ok(!row.found.some((item) => ['noscapine', 'papaverine', 'cannabidiol', 'dpia', row.key].includes(item.key)));
	}
	assert.deepEqual([open('content').subject, sold.subject], ['mdma', '']);
	assert.ok(open('sold-as', AGGREGATE_LOCATION_VALUES.labs).detail.series[0].points.filter((point) => point.value !== null).every((point) => point.n >= 20));
	assert.equal(open('sold-as', AGGREGATE_LOCATION_VALUES.dims).detail.total, 0, 'DIMS only reports this per substance');
});

test('long lists start short and say how many rows there are', () => {
	const tools = { colorOf: () => '#000000', isListed: () => true, collapse: true, expanded: new Set() };
	const section = (kind, count) => ({ id: 'places', kind, title: 'Places', rows: Array.from({ length: count }, (_, i) => ({ key: `k${i}`, label: `Place ${i}`, count: 100 - i, n: 20, only: 50, more: 30, absent: 20 })) });
	const hidden = (html) => html.split('<li hidden>').length - 1;
	const long = sectionMarkup(section('count', 10), tools);
	assert.equal(hidden(long), 5);
	assert.match(long, /<h2 class="dosely-section-label">Places<\/h2>/);
	assert.match(long, /aria-expanded="false">Show all 10</);
	// Hiding a single row wouldn't be worth a button.
	assert.doesNotMatch(sectionMarkup(section('count', 6), tools), /data-stats-more/);
	// The drugs that most often were something else come last, so they stay in sight.
	assert.equal(hidden(sectionMarkup(section('outcome', 8), tools)), 0);
	assert.equal(hidden(sectionMarkup(section('count', 10), { ...tools, expanded: new Set(['places']) })), 0);
	assert.equal(hidden(sectionMarkup(section('count', 10), { colorOf: tools.colorOf, isListed: tools.isListed })), 0, 'only where it is asked for');
});
