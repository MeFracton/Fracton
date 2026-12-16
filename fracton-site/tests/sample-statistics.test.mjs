import test from 'node:test';
import assert from 'node:assert/strict';
import {
	buildSampleStatisticsDataset,
	eligibleSampleStatisticsSourceIds,
	findSampleStatistics,
	SAMPLE_STATISTICS_SOURCE_CONFIG,
} from '../src/lib/sample-statistics.mjs';

const records = [
	{
		id: 'ec-now-120',
		sourceId: 'energycontrol',
		date: '2026-08-10',
		form: 'tablet',
		detectedText: 'MDMA: 120 mg',
		sampleDoses: [{ substance: 'MDMA', value: 120, unit: 'mg' }],
	},
	{
		id: 'ec-now-180',
		sourceId: 'energycontrol',
		date: '2026-08-08',
		form: 'tablet',
		detectedText: 'MDMA: 180 mg',
		sampleDoses: [{ substance: 'MDMA', value: 180, unit: 'mg' }],
	},
	{
		id: 'dlf-now-100',
		sourceId: 'druglab',
		date: '2026-08-09',
		form: 'tablet',
		detectedText: 'MDMA 100 mg',
		sampleDoses: [{ substance: 'MDMA', value: 100, unit: 'mg' }],
		composition: '50% MDMA 50% inert',
	},
	{
		id: 'dlf-now-powder',
		sourceId: 'druglab',
		date: '2026-08-07',
		form: 'powder',
		detectedText: 'MDMA',
		composition: '80% MDMA 20% inert',
	},
	{
		id: 'warning-high',
		sourceId: 'saferparty',
		date: '2026-08-10',
		form: 'tablet',
		detectedText: 'MDMA: 1000 mg',
		sampleDoses: [{ substance: 'MDMA', value: 1000, unit: 'mg' }],
		composition: '100% MDMA',
	},
	{
		id: 'old-ec',
		sourceId: 'energycontrol',
		date: '2024-01-01',
		form: 'tablet',
		detectedText: 'MDMA: 200 mg',
		sampleDoses: [{ substance: 'MDMA', value: 200, unit: 'mg' }],
		composition: '90% MDMA 10% inert',
	},
];

test('only explicitly eligible individual sources enter the dataset', () => {
	assert.deepEqual(eligibleSampleStatisticsSourceIds(SAMPLE_STATISTICS_SOURCE_CONFIG), ['druglab', 'energycontrol', 'gydt', 'drugsdata']);
	});

test('calculates one-year tablet amount metrics', () => {
	const dataset = buildSampleStatisticsDataset({ generatedAt: '2026-08-10T12:00:00Z', records }, { anchorDate: '2026-08-10' });
	const mdma = findSampleStatistics(dataset, 'Ecstasy');
	const period = mdma.periods['1y'];

	assert.equal(period.sampleCount, 4);
	assert.deepEqual(period.sourceCounts, { energycontrol: 2, druglab: 2 });
	assert.deepEqual(period.amount, { count: 3, unit: 'mg', average: 133.33, median: 120 });
	assert.equal(period.purity, undefined);
	assert.deepEqual(period.dateRange, { from: '2026-08-07', to: '2026-08-10' });
	assert.equal(records[0].sampleDoses.length, 1);
});

test('keeps an adjustable all-available period without reintroducing warning sources', () => {
	const dataset = buildSampleStatisticsDataset(records, { anchorDate: '2026-08-10' });
	const mdma = findSampleStatistics(dataset, 'MDMA');
	const period = mdma.periods.all;

	assert.equal(period.sampleCount, 5);
	assert.equal(period.amount.count, 4);
	assert.equal(period.amount.average, 150);
	assert.equal(period.purity, undefined);
	assert.equal(period.sourceCounts.saferparty, undefined);
	assert.equal(dataset.sources.some((source) => source.id === 'saferparty'), false);
});
