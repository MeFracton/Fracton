import test from 'node:test';
import assert from 'node:assert/strict';
import { DIMS_CONVERSION_FACTORS, DIMS_SOURCE, DIMS_STATISTICS, dimsDetectedFor, dimsMeasurementFor, dimsOutcomeFor } from '../src/lib/dims-statistics.mjs';
import { SAMPLE_SOURCE_CONFIG } from '../src/lib/sample-sources.mjs';

test('DIMS is a distinct aggregate source from Trimbos Red Alert', () => {
	assert.equal(DIMS_SOURCE.id, 'dims');
	assert.equal(DIMS_SOURCE.role, 'aggregate');
	assert.equal(SAMPLE_SOURCE_CONFIG.dims.role, 'aggregate');
	assert.equal(SAMPLE_SOURCE_CONFIG.trimbos.role, 'warning');
	assert.notEqual(DIMS_SOURCE.id, SAMPLE_SOURCE_CONFIG.trimbos.id);
});

test('DIMS quantitative values retain the report basis and use only the requested derived factors', () => {
	assert.deepEqual(DIMS_CONVERSION_FACTORS, {
		mdma: 1.188661,
		cocaine: 1.120181,
		amphetamine: 1.362665,
		ketamine: 1.153361,
	});
	const expected = [
		['mdma', 155, 184.242455, 'mg/tablet'],
		['cocaine', 76, 85.133756, '%'],
		['amphetamine', 49, 66.770585, '%'],
		['ketamine', 80, 92.26888, '%'],
	];
	for (const [key, original, derived, unit] of expected) {
		const item = dimsMeasurementFor(key, unit);
		assert.equal(item.originalValue, original);
		assert.equal(item.originalUnit, unit);
		assert.equal(item.derived.conversionFactor, DIMS_CONVERSION_FACTORS[key]);
		assert.ok(Math.abs(item.derived.value - derived) < 1e-12);
		assert.ok(Math.abs(item.value - derived) < 1e-12);
	}
	for (const [key, unit] of [['2cb', 'mg/tablet'], ['lsd', 'µg/blotter'], ['ghb', 'mg/ml']]) {
		const item = dimsMeasurementFor(key, unit);
		assert.equal(item.derived, null);
		assert.equal(item.value, item.originalValue);
		assert.equal(item.unit, unit);
	}
});

test('DIMS report percentages keep their stated cohorts and do not become reconstructed counts', () => {
	assert.equal(DIMS_STATISTICS.report.visitorCount, 17259);
	assert.equal(DIMS_STATISTICS.report.sampleCount, 17585);
	assert.equal(DIMS_STATISTICS.sampleMix.reduce((sum, item) => sum + item.percentage, 0), 100);
	assert.equal(dimsOutcomeFor('3-MMC', 'expected-detected')[0].approximate, true);
	assert.equal(dimsOutcomeFor('3-MMC', 'expected-detected')[0].denominator, 'samples sold as 3-MMC');
	assert.deepEqual(dimsDetectedFor('3-MMC').map((item) => item.percentage), [3, 76, 5]);
	assert.equal(dimsOutcomeFor('2C-B', 'additional-content')[0].percentage, 10);
});
