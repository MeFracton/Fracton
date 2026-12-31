import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { decodeEudaLocations } from '../src/lib/sample-dashboard.mjs';

const file = (name) => new URL(`../${name}`, import.meta.url);
const tables = JSON.parse(readFileSync(file('data/statistics/tedi.json'), 'utf8'));

test('the TEDI tables keep both published distributions and the service settings', () => {
	assert.equal(tables.v, 1);
	assert.equal(tables.projectionVersion, 3);
	assert.deepEqual(tables.distributionBands.purity, [
		'0.0% to 19.9%', '20.0% to 39.9%', '40.0% to 59.9%', '60.0% to 79.9%', '80.0% to 100%',
	]);
	assert.deepEqual(tables.distributionBands['tablet-content'], [
		'0.0 to 99.9 mg', '100 to 149.9 mg', '150 to 199.9 mg', '200 to 249.9 mg', '250 to 299.9 mg', '300 to 1000 mg',
	]);
	assert.deepEqual(tables.serviceFields, ['(Music) Event', 'Drug Consumption Room', 'Fixed location', 'Mail', 'Other', 'Safer injection site', 'Unknown']);
	const tablet = decodeEudaLocations(tables).detail.find((row) => row.soldAs === 'MDMA Tablets' && row.nMeasure > 0);
	assert.equal(tablet.distributionKind, 'tablet-content');
	assert.equal(tablet.distribution.length, 6);
	assert.equal(tablet.serviceValues.length, 7);
});

test('the spread is weighted by the measurements TEDI published for it', () => {
	const rows = decodeEudaLocations(tables).detail.filter((row) => row.period === '2018-H2' && row.soldAs === 'MDMA Tablets' && row.nMeasure > 0);
	const measured = rows.reduce((sum, row) => sum + row.nMeasure, 0), band = (index) => rows.reduce((sum, row) => sum + row.distribution[index] * row.nMeasure, 0) / measured;
	assert.equal(measured, 96);
	assert.ok(Math.abs(band(0) - 8.31) < 0.02);
	assert.ok(Math.abs(band(1) - 23.95) < 0.02);
});

test('the numbers are on the server, not in the app', () => {
	for (const name of ['public/euda-tedi-stats.json', 'public/euda-tedi-location-stats.json', 'public/sample-overview.json', 'public/sample-stats-home.json', 'public/sample-statistics']) assert.equal(existsSync(file(name)), false, name);
});
