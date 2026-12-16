import test from 'node:test';
import assert from 'node:assert/strict';
import {
	filterLiveRecords,
	isoDateFromText,
	normalizeLiveRecord,
	sortLiveRecords,
	targetAliases,
} from '../src/lib/live-sample-utils.mjs';

test('merges locally supplied aliases into matching for every substance', () => {
	assert.deepEqual(targetAliases('Ketamine', ['Special K', 'K']), ['ketamine', 'special k', 'k']);
	const record = normalizeLiveRecord({ title: 'Special K warning', detectedText: 'Special K' }, 'Ketamine', ['Special K']);
	assert.equal(record.match.detected, true);
});

test('normalizes a sold-as record into claimed and detected matches', () => {
	const record = normalizeLiveRecord({
		title: '4-CMC sold as MDMA',
		claimedText: 'MDMA',
		detectedText: '4-CMC',
		contaminated: true,
	}, 'MDMA');

	assert.equal(record.match.claimed, true);
	assert.equal(record.match.detected, false);
	assert.equal(record.match.contaminated, true);
	assert.equal(normalizeLiveRecord({ displaySubstance: '4-CMC' }, 'MDMA').displaySubstance, '4-CMC');
});

test('keeps explicit live-source dates stable across local time zones', () => {
	assert.equal(isoDateFromText('04. August 2026'), '2026-08-04');
	assert.equal(isoDateFromText('13 . 03 . 2026'), '2026-03-13');
	assert.equal(isoDateFromText('15 June 2026'), '2026-06-15');
	assert.equal(isoDateFromText('03.März 2026'), '2026-03-03');
	assert.equal(isoDateFromText('09. Dezember 2025'), '2025-12-09');
	assert.equal(isoDateFromText('02.Dezmeber 2025'), '2025-12-02');
	assert.equal(isoDateFromText('23. Oktober 2024'), '2024-10-23');
});

test('filters original records by claimed, detected, and unexpected matches', () => {
	const records = [
		normalizeLiveRecord({ id: 'claimed', title: '4-CMC sold as MDMA', claimedText: 'MDMA', detectedText: '4-CMC', contaminated: true }, 'MDMA'),
		normalizeLiveRecord({ id: 'detected', title: '2-MMC with MDMA', detectedText: '2-MMC, MDMA', contaminated: true }, 'MDMA'),
		normalizeLiveRecord({ id: 'other', title: '2-MMC sold as 3-MMC', claimedText: '3-MMC', detectedText: '2-MMC' }, 'MDMA'),
	];

	assert.deepEqual(filterLiveRecords(records, 'MDMA', 'all').map((record) => record.id), ['claimed', 'detected']);
	assert.deepEqual(filterLiveRecords(records, 'MDMA', 'claimed').map((record) => record.id), ['claimed']);
	assert.deepEqual(filterLiveRecords(records, 'MDMA', 'detected').map((record) => record.id), ['detected']);
	assert.deepEqual(filterLiveRecords(records, 'MDMA', 'contaminated').map((record) => record.id), ['claimed', 'detected']);
});

test('sorts newest live records first', () => {
	const records = sortLiveRecords([
		{ id: 'old', date: '2025-01-01' },
		{ id: 'new', date: '2026-08-04' },
	]);
	assert.deepEqual(records.map((record) => record.id), ['new', 'old']);
});

test('preserves source media, sample amounts, and aggregate labels', () => {
	const record = normalizeLiveRecord({
		title: 'MDMA sample',
		imageUrl: 'https://example.test/sample.jpg',
		imageType: 'photo',
		sampleDose: 103.8,
		sampleDoseUnit: 'mg',
		doseSubstance: 'MDMA',
		composition: '24% MDMA, 76% inert',
		form: 'tablet',
		analysisMethod: 'HPLC',
		aggregate: false,
	}, 'MDMA');
	assert.equal(record.imageType, 'photo');
	assert.equal(record.sampleDose, 103.8);
	assert.equal(record.doseSubstance, 'MDMA');
	assert.equal(record.composition, '24% MDMA, 76% inert');
	assert.equal(record.form, 'tablet');
	assert.equal(record.analysisMethod, 'HPLC');
	assert.equal(record.aggregate, false);

	const summary = normalizeLiveRecord({
		title: 'MDMA market summary',
		detectedText: 'MDMA',
		aggregate: true,
		kind: 'market-summary',
	}, 'MDMA');
	assert.equal(summary.aggregate, true);
	assert.equal(summary.kind, 'market-summary');
});
