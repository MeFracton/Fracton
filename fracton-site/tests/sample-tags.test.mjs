import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeLiveRecord } from '../src/lib/live-sample-utils.mjs';
import { formatSampleRecord } from '../src/lib/sample-record-format.mjs';
import { amountOf, foundSubstances, matchingSampleTags, sampleTags } from '../src/lib/sample-tags.mjs';

const record = (sourceId, title, detectedText, claimed = [], detected = [detectedText]) => normalizeLiveRecord(formatSampleRecord({
	id: `${sourceId}:1`, sourceId, title, detectedText, claimedText: claimed.join(', '), claimedSubstances: claimed, detectedSubstances: detected, contaminated: true,
}), '');
const tags = (...args) => sampleTags(record(...args)).map(({ id }) => id);

test('a sample that is what it was sold as gets no tag, whatever the source flags', () => {
	assert.deepEqual(tags('druglab', 'MDMA', 'MDMA', ['MDMA']), []);
});

test('a different substance, several substances and an unidentified one each get a tag', () => {
	assert.deepEqual(tags('druglab', '2-MMC', '2-MMC', ['3-MMC']), ['different']);
	assert.deepEqual(tags('druglab', 'Cocaine, Lidocaine', 'Cocaine, Lidocaine', ['Cocaine'], ['Cocaine', 'Lidocaine']), ['extra']);
	assert.deepEqual(tags('druglab', 'NEP, Unknown substance', 'NEP, Unknown substance', ['3-MMC'], ['NEP']), ['different', 'several', 'unidentified']);
	assert.deepEqual(tags('druglab', 'No active substance', 'No active substance', ['MDMA'], []), ['nothing']);
	assert.deepEqual(tags('saferparty', 'LSD felt / logo unknown', 'LSD'), []);
});

test('Berlin results that run substances together are read one by one', () => {
	const measured = record('drugchecking-berlin', '4-MMC, contaminated with 4-CMC', '4-MMC-hydrochloride: 85.1% 4-CMC-hydrochloride: 0.5%', [], ['4-MMC: 85.1% 4-CMC']);
	assert.deepEqual(foundSubstances(measured).map((entry) => [entry.label, amountOf(measured, entry)?.value]), [['4-MMC', 85.1], ['4-CMC', 0.5]]);
	assert.deepEqual(tags('drugchecking-berlin', 'Cocaine-Procaine mixture, sold as Cocaine', 'Cocaine-Procaine mixture', ['Cocaine']), ['extra']);
});

test('something added to what it was sold as gets its own tag, a byproduct does not', () => {
	assert.deepEqual(tags('saferparty', 'MDMA, 4-MMC', 'MDMA, 4-MMC', [], ['MDMA', '4-MMC']), ['several']);
	assert.deepEqual(tags('druglab', 'LSD, iso-LSD', 'LSD, iso-LSD', ['LSD'], ['LSD', 'iso-LSD']), ['several']);
	const mixed = normalizeLiveRecord({
		id: 'saferparty:2', sourceId: 'saferparty', title: '4-MMC and MDMA sold as MDMA', detectedText: '4-MMC and MDMA', detectedSubstances: ['4-MMC', 'MDMA'],
		claimedText: 'MDMA', claimedSubstances: ['MDMA'], sampleDoses: [{ substance: '4-MMC', value: 88.1, unit: '%' }, { substance: 'MDMA', value: 10.1, unit: '%' }],
	}, '');
	const [tag, ...rest] = sampleTags(mixed);
	assert.deepEqual([tag.id, rest.length, tag.mostlyOther], ['extra', 0, true]);
	assert.deepEqual([tag.asSold[0].label, tag.other[0].label], ['MDMA', '4-MMC']);
});

test('filtering finds every sample a tag is true for, also when another tag is shown', () => {
	const matches = (...args) => matchingSampleTags(record(...args));
	assert.deepEqual(matches('druglab', 'MDMA', 'MDMA', ['MDMA']), []);
	assert.deepEqual(matches('saferparty', '4-MMC and MDMA', '4-MMC and MDMA', ['MDMA'], ['4-MMC', 'MDMA']), ['extra', 'several']);
	assert.deepEqual(matches('druglab', 'LSD, iso-LSD', 'LSD, iso-LSD', ['LSD'], ['LSD', 'iso-LSD']), ['several']);
	assert.deepEqual(matches('druglab', 'No active substance', 'No active substance', ['MDMA'], []), ['different', 'nothing']);
	assert.deepEqual(matches('druglab', 'No active substance', 'No active substance', [], []), ['nothing']);
	assert.deepEqual(matches('druglab', 'MDMA, Unknown substance', 'MDMA, Unknown substance', ['MDMA'], ['MDMA']), ['extra', 'several', 'unidentified']);
});
