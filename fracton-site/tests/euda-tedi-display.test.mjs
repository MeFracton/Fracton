import test from 'node:test';
import assert from 'node:assert/strict';
import {
	AGGREGATE_LOCATION_VALUES,
	aggregateSourceForLocation,
	appendAnnualSeriesAcrossSemesters,
	combineAggregateSeries,
	normaliseAggregateMode,
	tediLocationFilter,
} from '../src/lib/euda-tedi-display.mjs';

test('All locations combines comparable annual data into one connected line', () => {
	const model = appendAnnualSeriesAcrossSemesters(
		['2025 H1', '2025 H2'],
		[{ key: 'mdma-tedi', source: 'tedi', points: [{ value: 150 }, { value: 160 }] }],
		'2025 annual',
		{ key: 'mdma-dims', source: 'dims', points: [{ value: 184.242455 }] },
	);
	assert.deepEqual(model.labels, ['2025 H1', '2025 H2']);
	assert.deepEqual(model.series[0].points.map((point) => point.value), [150, 160]);
	assert.deepEqual(model.series[1].points.map((point) => point.value), [184.242455, 184.242455]);
	assert.equal(model.series[1].points[0].annualAllocation, 'equal-half');
	const aggregate = combineAggregateSeries(model.labels, model.series);
	assert.equal(aggregate.series.length, 1);
	assert.deepEqual(aggregate.series[0].points.map((point) => point.value), [167.1212275, 172.1212275]);
	assert.deepEqual(aggregate.series[0].points[0].aggregateSources.map((source) => source.source), ['tedi', 'dims']);
	assert.equal(aggregate.series[0].points[0].annualAllocation, 'equal-half');
});

test('annual sample counts are allocated equally without changing the source total', () => {
	const model = appendAnnualSeriesAcrossSemesters([], [], '2025 annual', {
		key: 'dims',
		points: [{ value: 17585, n: 17585 }],
	}, { splitCount: true });
	assert.deepEqual(model.labels, ['2025 H1', '2025 H2']);
	assert.deepEqual(model.series[0].points.map((point) => point.value), [8792.5, 8792.5]);
	assert.equal(model.series[0].points[0].n + model.series[0].points[1].n, 17585);
	const aggregate = combineAggregateSeries(['2025 H1', '2025 H2'], [
		{ source: 'tedi', points: [{ value: 9441, n: 9441 }, { value: 9915, n: 9915 }] },
		{ source: 'dims', points: model.series[0].points },
	], { mode: 'sum' });
	assert.deepEqual(aggregate.series[0].points.map((point) => point.value), [18233.5, 18707.5]);
	assert.deepEqual(aggregate.series[0].points.map((point) => point.n), [18233.5, 18707.5]);
});

test('aggregate location scopes distinguish all sources, TEDI, DIMS, and TEDI places', () => {
	assert.equal(aggregateSourceForLocation(''), 'all');
	assert.equal(aggregateSourceForLocation(AGGREGATE_LOCATION_VALUES.tedi), 'tedi');
	assert.equal(aggregateSourceForLocation(AGGREGATE_LOCATION_VALUES.dims), 'dims');
	assert.equal(aggregateSourceForLocation('country|Netherlands'), 'tedi');
	assert.equal(tediLocationFilter(AGGREGATE_LOCATION_VALUES.dims), '');
	assert.equal(tediLocationFilter('city|Netherlands|Amsterdam'), 'city|Netherlands|Amsterdam');
});

test('aggregate view state exposes only modes supported by the selected cohort', () => {
	assert.equal(normaliseAggregateMode({ view: 'content', requested: 'distribution', canDistribution: true }), 'distribution');
	assert.equal(normaliseAggregateMode({ view: 'content', requested: 'distribution', canDistribution: false }), 'trend');
	assert.equal(normaliseAggregateMode({ view: 'sold-as', requested: 'composition', canSoldAsView: true }), 'composition');
	assert.equal(normaliseAggregateMode({ view: 'sold-as', requested: 'composition', canSoldAsView: false }), 'trend');
	assert.equal(normaliseAggregateMode({ view: 'activity', requested: 'composition', canSoldAsView: true }), 'trend');
});
