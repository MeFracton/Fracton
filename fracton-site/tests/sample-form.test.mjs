import assert from 'node:assert/strict';
import test from 'node:test';
import { isPowderSample, sampleFormLabel, startsInsufflated } from '../src/lib/sample-form.mjs';

test('a share of the weight without a form means powder, an amount per piece does not', () => {
	assert.equal(isPowderSample({ form: '', detectedText: '4-CMC: 942 mg/g', sampleDoses: [{ value: 942, unit: 'mg/g' }] }), true);
	assert.equal(isPowderSample({ form: '', detectedText: '4-MMC-hydrochloride: 85.1%', sampleDoses: [] }), true);
	assert.equal(isPowderSample({ form: '', detectedText: 'MDMA', sampleDoses: [{ value: 150, unit: 'mg' }, { value: 40, unit: '%' }] }), false);
	assert.equal(isPowderSample({ form: '', detectedText: 'MDMA-Tabletten: 40%', sampleDoses: [] }), false);
	assert.equal(isPowderSample({ form: '', detectedText: 'Ketamine', sampleDoses: [] }), false);
});

test('the form the lab gives decides', () => {
	for (const form of ['Pulver', 'powder', 'poudre', 'crystals', 'cailloux', 'pate']) assert.equal(isPowderSample({ form }), true, form);
	for (const form of ['tablet', 'pills (MDMA)', 'buvard', 'liquide', 'Filze', 'Cannabis']) assert.equal(isPowderSample({ form, sampleDoses: [{ value: 40, unit: '%' }] }), false, form);
});

test('powder starts on the insufflated dose, except for MDMA and DMT', () => {
	assert.equal(startsInsufflated({ form: 'Pulver' }, '4-CMC'), true);
	assert.equal(startsInsufflated({ form: 'Pulver' }, 'MDMA'), false);
	assert.equal(startsInsufflated({ form: 'powder' }, 'DMT'), false);
	assert.equal(startsInsufflated({ form: 'tablet' }, '4-CMC'), false);
});

test('forms are shown in English', () => {
	assert.deepEqual(['Pulver', 'buvard Logo None', 'pills (nicht MDMA)', 'cailloux', 'Liquid Psychedelika', 'tablet', ''].map(sampleFormLabel),
		['Powder', 'Blotter Logo None', 'Pills (not MDMA)', 'Rocks', 'Liquid psychedelics', 'Tablet', '']);
});
