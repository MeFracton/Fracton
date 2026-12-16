import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
	KYSNZ_PILL_LIBRARY_SOURCE_ID,
	parseKnowYourStuffPillLibrary,
} from '../src/lib/knowyourstuff-pill-library.mjs';
import { SAMPLE_SOURCE_CONFIG } from '../src/lib/sample-sources.mjs';
import { filterLiveRecords } from '../src/lib/live-sample-utils.mjs';
import { projectSampleStatisticsRecords } from '../src/lib/sample-statistics.mjs';
import { SOURCE_CONFIG } from '../scripts/live-samples-gateway.mjs';
import {
	contentHashFor,
	mergePersistedSampleRecords,
	sourceIdentityFor,
} from '../scripts/live-sample-storage.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/knowyourstuff-pill-library.json', import.meta.url), 'utf8'));
const records = parseKnowYourStuffPillLibrary(fixture);

test('KYSNZ aggregate statistics and Pill Library sources remain distinct', () => {
	assert.equal(SAMPLE_SOURCE_CONFIG.knowyourstuff.role, 'aggregate');
	assert.equal(SAMPLE_SOURCE_CONFIG.knowyourstuff.id, 'knowyourstuff');
	const source = SAMPLE_SOURCE_CONFIG[KYSNZ_PILL_LIBRARY_SOURCE_ID];
	assert.equal(source.role, 'individual');
	assert.equal(source.id, KYSNZ_PILL_LIBRARY_SOURCE_ID);
	assert.equal(source.datasetId, KYSNZ_PILL_LIBRARY_SOURCE_ID);
	assert.equal(source.label, 'KnowYourStuffNZ');
	assert.equal(source.eligible, false);
	assert.equal(source.capabilities.quantitative, false);
	assert.match(source.dataset, /Pill Library/);
	assert.equal(SOURCE_CONFIG[KYSNZ_PILL_LIBRARY_SOURCE_ID].apiUrl, 'https://knowyourstuff.nz/wp-admin/admin-ajax.php?action=airtable_pill_data');
	assert.equal(SOURCE_CONFIG[KYSNZ_PILL_LIBRARY_SOURCE_ID].archiveUrl, 'https://knowyourstuff.nz/pill-library/');
});

test('KYSNZ parser imports published fields without exposing hidden records', () => {
	assert.equal(records.length, 2);
	const [single, multi] = records;

	assert.equal(single.sourceId, KYSNZ_PILL_LIBRARY_SOURCE_ID);
	assert.equal(single.sourceRecordId, 'recfixture-ribbon');
	assert.equal(single.id, `${KYSNZ_PILL_LIBRARY_SOURCE_ID}:recfixture-ribbon`);
	assert.equal(single.sourceUrl, 'https://knowyourstuff.nz/pill-library/');
	assert.equal(single.provenance.datasetId, KYSNZ_PILL_LIBRARY_SOURCE_ID);
	assert.equal(single.provenance.recordId, 'recfixture-ribbon');
	assert.equal(single.title, 'Ribbon');
	assert.equal(single.pillIdentifier, 'Ribbon - Pink (01/11/2024)');
	assert.equal(single.date, '2024-11-01');
	assert.equal(single.location, 'Auckland');
	assert.equal(single.colour, 'Pink');
	assert.equal(single.physicalDescription, 'Round pill with pink ribbon stamped in');
	assert.equal(single.pillWeightMg, 366);
	assert.deepEqual(single.claimedSubstances, ['MDMA']);
	assert.deepEqual(single.detectedSubstances, ['MDMA']);
	assert.deepEqual(single.tags, ['Multidose MDMA']);
	assert.equal(single.imageSources.length, 1);
	assert.equal(single.imageSourceIds[0], 'attfixture-ribbon');
	assert.match(single.imageSources[0], /^https:\/\/v5\.airtableusercontent\.com\//u);

	assert.equal(multi.displaySubstance, 'Multiple substances');
	assert.deepEqual(multi.claimedSubstances, ['MDMA']);
	assert.deepEqual(multi.detectedSubstances, ['MDMA', 'Caffeine']);
	assert.equal(multi.detectedText, 'MDMA, Caffeine');
	assert.equal(multi.pillWeightMg, 281);
	assert.equal(multi.date, '2024-12-01');
	assert.equal(multi.imageSources.length, 2);
	assert.deepEqual(multi.imageSourceIds, ['attfixture-skull-front', 'attfixture-skull-back']);
	assert.equal(multi.sampleDose, null);
	assert.deepEqual(multi.sampleDoses, []);
	assert.match(multi.estimatedDoseText, /^KYSNZ estimated dose:/u);
	assert.match(multi.estimatedDoseText, /2-3 doses of MDMA/u);
	assert.match(multi.description, /estimate only/u);
	assert.match(multi.publishedDetails.find((detail) => detail.label === 'KYSNZ testing note').value, /presence, not purity or concentration/u);
	assert.equal(multi.publishedDetails.some((detail) => detail.label === 'Published note'), true);
	assert.equal(multi.contaminated, true);
});

test('KYSNZ records use stable source identities and never merge by appearance', () => {
	const duplicated = parseKnowYourStuffPillLibrary({ records: [...fixture.records, fixture.records[0]] });
	assert.equal(duplicated.length, records.length);
	assert.deepEqual(duplicated.map((record) => record.sourceRecordId), records.map((record) => record.sourceRecordId));
	assert.deepEqual(duplicated.map((record) => record.id), records.map((record) => record.id));
	assert.notEqual(records[0].sourceRecordId, records[1].sourceRecordId);
	assert.equal(sourceIdentityFor(records[0]), `${KYSNZ_PILL_LIBRARY_SOURCE_ID}:recfixture-ribbon`);
	assert.equal(sourceIdentityFor(records[1]), `${KYSNZ_PILL_LIBRARY_SOURCE_ID}:recfixture-skull`);

	const changedFirst = { ...records[0], title: 'Updated ribbon label' };
	const retainedAfterPartialSync = mergePersistedSampleRecords(records, [changedFirst]);
	assert.equal(retainedAfterPartialSync.length, 2);
	assert.equal(retainedAfterPartialSync.find((record) => record.sourceRecordId === records[0].sourceRecordId).title, 'Updated ribbon label');
	assert.equal(retainedAfterPartialSync.find((record) => record.sourceRecordId === records[1].sourceRecordId).title, records[1].title);
	assert.equal(mergePersistedSampleRecords(records, []).length, 2);
});

test('KYSNZ attachment IDs make signed image URL rotation incremental', () => {
	const firstHash = contentHashFor({
		...records[0],
		imageOriginalSources: ['https://v5.airtableusercontent.com/v3/signed/old.png'],
	});
	const rotatedHash = contentHashFor({
		...records[0],
		imageOriginalSources: ['https://v5.airtableusercontent.com/v3/signed/new.png'],
	});
	assert.equal(firstHash, rotatedHash);
	assert.notEqual(firstHash, contentHashFor({ ...records[0], pillWeightMg: 367 }));
});

test('KYSNZ records are searchable through the shared Samples filters', () => {
	assert.equal(filterLiveRecords(records, '', 'all', 'Caffeine').length, 1);
	assert.equal(filterLiveRecords(records, '', 'all', 'Auckland').length, 1);
	assert.equal(filterLiveRecords(records, 'MDMA', 'all', 'alternate').length, 1);
	assert.equal(filterLiveRecords(records, 'MDMA', 'detected', 'Caffeine')[0].sourceRecordId, 'recfixture-skull');
});

test('KYSNZ records stay out of the statistics record projection', () => {
	assert.deepEqual(projectSampleStatisticsRecords(records), []);
});
