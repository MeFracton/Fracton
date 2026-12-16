import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(projectRoot, 'public', name), 'utf8'));

test('EUDA/TEDI projections preserve both supplied distribution tables and service-setting denominators', () => {
	const overall = readJson('euda-tedi-stats.json');
	const location = readJson('euda-tedi-location-stats.json');
	for (const payload of [overall, location]) {
		assert.equal(payload.v, 1);
		assert.equal(payload.projectionVersion, 3);
		assert.deepEqual(payload.distributionBands.purity, [
			'0.0% to 19.9%', '20.0% to 39.9%', '40.0% to 59.9%', '60.0% to 79.9%', '80.0% to 100%',
		]);
		assert.deepEqual(payload.distributionBands['tablet-content'], [
			'0.0 to 99.9 mg', '100 to 149.9 mg', '150 to 199.9 mg', '200 to 249.9 mg', '250 to 299.9 mg', '300 to 1000 mg',
		]);
		assert.deepEqual(payload.serviceFields, ['(Music) Event', 'Drug Consumption Room', 'Fixed location', 'Mail', 'Other', 'Safer injection site', 'Unknown']);
	}
	const mdmaTablet = overall.detail.find((row) => row[1] === 'MDMA Tablets');
	assert.ok(mdmaTablet, 'expected a generated MDMA tablet-content row');
	assert.equal(mdmaTablet[10], 'tablet-content');
	assert.equal(mdmaTablet[11].length, 6);
	assert.ok(mdmaTablet[11].some(Number.isFinite));
	assert.ok(Number.isFinite(mdmaTablet[12]));
	assert.equal(mdmaTablet[13].length, 7);
});

test('TEDI distribution values are weighted on published n.deciles, not added as sample counts', () => {
	const overall = readJson('euda-tedi-stats.json');
	const rows = overall.detail.filter((row) => row[0] === '2018-H2' && row[1] === 'MDMA Tablets');
	assert.ok(rows.length >= 1);
	const row = rows[0];
	const distribution = row[11];
	const publishedDenominator = row[5];
	assert.equal(publishedDenominator, 96);
	assert.ok(Math.abs(distribution[0] - 8.31) < 0.01);
	assert.ok(Math.abs(distribution[1] - 23.95) < 0.01);
	assert.equal(row[12], 146);
	assert.notEqual(distribution[0], row[12]);
});
