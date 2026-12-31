import assert from 'node:assert/strict';
import test from 'node:test';
import { cardTitle } from '../src/lib/sample-card-label.mjs';
import { countSampleOptions, filterSamples, makeSampleIndex, readSampleFilterParams, readSampleIndex, sampleFacets, sampleFilter, sampleFilterParams } from '../src/lib/sample-filters.mjs';

const sample = (id, date, claimed, detected, more = {}) => ({ id, date, sourceId: 'checkit', kind: 'sample', claimedSubstances: claimed, claimedText: claimed.join(', '), detectedSubstances: detected, detectedText: detected.join(', '), displaySubstance: detected.join(', '), form: 'tablet', location: '', sampleDoses: [], ...more });
const samples = [
	sample('a', '2026-12-20', ['MDMA'], ['MDMA', 'Cocaine'], { imageLocalPath: '/live-samples/images/a.jpg' }),
	sample('b', '2026-12-20', ['MDMA'], ['PMMA'], { sourceId: 'saferparty' }),
	sample('c', '2026-11-02', ['Cocaine'], ['Cocaine'], { form: 'powder', sourceId: 'druglab' }),
	sample('d', '2025-01-01', ['LSD'], ['LSD'], { form: 'blotter', location: 'Berlin, Germany' }),
	sample('e', '', ['Ketamine'], ['Amphetamine'], { form: 'powder' }),
];
const day = (iso) => Date.parse(`${iso}T00:00:00Z`);
const ids = (wanted) => filterSamples(samples, wanted).map(({ id }) => id).join('');

test('the server filters and sorts samples', () => {
	assert.equal(ids({}), 'abcde');
	assert.equal(ids({ forms: ['powder'] }), 'ce');
	assert.equal(ids({ forms: ['tablet', 'powder', 'other'] }), 'abcde');
	assert.equal(ids({ photosOnly: true }), 'a');
	assert.equal(ids({ from: day('2026-11-02') }), 'abc');
	assert.equal(ids({ to: day('2026-11-02') }), 'cd');
	assert.equal(ids({ tags: ['different'] }), 'be');
	assert.equal(ids({ countries: [sampleFacets(samples[3]).country, sampleFacets(samples[2]).country] }), 'cd');
	const pills = [sample('x', '2026-12-20', ['MDMA'], ['MDMA'], { title: 'Rolex (MDMA)', photoColours: 'pink red' }), sample('y', '2026-12-20', ['MDMA'], ['MDMA'], { title: 'Rolex (MDMA)', colour: 'Blue' })];
	assert.deepEqual(['red', 'blue', 'green'].map((colour) => filterSamples(pills, { colours: [colour] }).map(({ id }) => id).join('')), ['x', 'y', '']);
	assert.equal(ids({ sort: 'oldest' }), 'edcba');
	assert.equal(ids({ sort: 'substance' }), 'ecdba', 'mixtures come last');
	assert.equal(ids({ sort: 'substance', forms: ['powder'] }), 'ec');
});

test('filters survive the trip to the server, and none means no parameters', () => {
	assert.equal(sampleFilterParams({ forms: ['tablet', 'powder', 'other'] }).toString(), '');
	assert.equal(readSampleFilterParams(new URLSearchParams('substance=mdma&scope=all&limit=5')), null);
	assert.equal(readSampleFilterParams(new URLSearchParams('forms=nonsense&sort=1&from=2026-13-99')), null);
	const wanted = { forms: ['tablet', 'powder'], tags: ['different'], from: day('2026-01-01'), to: day('2026-12-24'), countries: ['austria', 'germany'], colours: ['red'], photosOnly: true, sort: 'oldest' };
	assert.deepEqual(readSampleFilterParams(new URLSearchParams(sampleFilterParams(wanted).toString())), wanted);
});

test('the index counts every option exactly like the samples themselves', () => {
	const { rows, countries } = readSampleIndex(JSON.parse(JSON.stringify(makeSampleIndex(samples))));
	assert.deepEqual(rows, samples.map((record) => ({ ...sampleFacets(record) })));
	assert.equal(countries.length, new Set(samples.map((record) => sampleFacets(record).country)).size);
	const wanted = { forms: ['tablet'], tags: ['different'], sources: ['saferparty'] };
	assert.deepEqual([...countSampleOptions(rows, 'sources', wanted)], [['saferparty', 1]]);
	assert.equal(countSampleOptions(rows, 'tags', { forms: ['powder'] }).get('different'), samples.filter((record) => sampleFilter({ forms: ['powder'], tags: ['different'] })(sampleFacets(record))).length);
	assert.equal(readSampleIndex(undefined), null);
	assert.equal(readSampleIndex({ version: 1, rows: [] }), null);
});

test('a mixture card names its substances', () => {
	assert.equal(cardTitle(samples[0]), 'MDMA + Cocaine');
	assert.equal(cardTitle(samples[0], 'cocaine'), 'Cocaine + MDMA');
	assert.equal(cardTitle(samples[2]), 'Cocaine');
	assert.equal(cardTitle(sample('f', '2026-01-01', [], ['MDMA', 'Cocaine', 'Caffeine', 'Ketamine'])), 'MDMA + Cocaine + 2 more');
	assert.equal(cardTitle(sample('g', '2026-01-01', [], [], { displaySubstance: 'Multiple substances' })), 'Multiple substances');
});
