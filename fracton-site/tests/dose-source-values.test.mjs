import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
	classifyDoseTier,
	collectDoseWarnings,
	parseDoseRangeWithUnit,
	parseDoseTierBound,
	plainPwDoses,
} from '../src/lib/dose-source-values.mjs';
import { buildPsychonautWikiQuery } from '../src/lib/psychonautwiki-query.mjs';

const [tripSitSource, pwSource, substancePageSource] = await Promise.all([
	readFile(new URL('../src/lib/tripsit-local.ts', import.meta.url), 'utf8'),
	readFile(new URL('../src/lib/pw-local.ts', import.meta.url), 'utf8'),
	readFile(new URL('../src/components/SubstancePage.astro', import.meta.url), 'utf8'),
]);

test('preserves source comparison signs and both TripSit plus positions', () => {
	assert.deepEqual(parseDoseRangeWithUnit('<5mg'), {
		min: 5,
		max: 5,
		units: 'mg',
		qualifier: '<',
	});
	assert.deepEqual(parseDoseRangeWithUnit('100+mg.'), {
		min: 100,
		max: 100,
		units: 'mg',
		plus: true,
	});
	assert.deepEqual(parseDoseRangeWithUnit('150mg-300mg+'), {
		min: 150,
		max: 300,
		units: 'mg',
		plus: true,
	});
});

test('keeps a warning stored inside a dose category', () => {
	const warnings = collectDoseWarnings({
		value: '2mg+',
		warning: 'Warning: higher doses increase the chance of blacking out.',
	});
	assert.deepEqual(warnings, ['Warning: higher doses increase the chance of blacking out.']);
	assert.match(tripSitSource, /doseWarnings\.push\(\.\.\.collectDoseWarnings\(value\)\)/);
	assert.match(tripSitSource, /\.\.\.\(doseWarnings\.length \? \{ doseWarnings \} : \{\}\)/);
});

test('PsychonautWiki scalar endpoints retain comparison semantics and approval state through the UI', () => {
	assert.match(pwSource, /threshold: normalizeDoseScalar\(roa\.dose\.threshold\)/);
	assert.match(pwSource, /heavy: normalizeDoseScalar\(roa\.dose\.heavy, true\)/);
	assert.match(pwSource, /typeof substance\.approved === 'boolean'/);
	assert.match(substancePageSource, /buildDoseChartData\(pwRoas\)/);
	assert.match(substancePageSource, /data-dosing-pw-approval-warning/);
});

test('asks for approval metadata only when the source schema offers it', () => {
	assert.doesNotMatch(buildPsychonautWikiQuery(), /\n\s+approved\n/);
	assert.match(buildPsychonautWikiQuery(new Set(['approved'])), /\n\s+approved\n/);
});

test('classifies qualified heavy and threshold dose tiers accurately', () => {
	const tiers = [
		{ key: 'threshold', label: 'Threshold' },
		{ key: 'light', label: 'Light' },
		{ key: 'common', label: 'Common' },
		{ key: 'strong', label: 'Strong' },
		{ key: 'heavy', label: 'Heavy' },
		{ key: 'dangerous', label: 'Dangerous' },
	];

	assert.deepEqual(parseDoseTierBound('> 1300'), { qualifier: '>', value: 1300 });
	assert.deepEqual(parseDoseTierBound('≥ 2 500'), { qualifier: '>=', value: 2500 });
	assert.deepEqual(parseDoseTierBound('< 0.5'), { qualifier: '<', value: 0.5 });
	assert.deepEqual(parseDoseTierBound('~0,25'), { qualifier: '', value: 0.25 });

	const nboh = { threshold: '50–100', light: '150–400', common: '400–800', strong: '800–1300', heavy: '> 1300' };
	assert.equal(classifyDoseTier(25, nboh, tiers), null);
	assert.equal(classifyDoseTier(50, nboh, tiers)?.key, 'threshold');
	assert.equal(classifyDoseTier(1300, nboh, tiers)?.key, 'strong');
	assert.equal(classifyDoseTier(2000, nboh, tiers)?.key, 'heavy');

	const lsd1s = { threshold: '15', light: '15–50', common: '50–170', strong: '170–300', heavy: '>= 300' };
	assert.equal(classifyDoseTier(10, lsd1s, tiers), null);
	assert.equal(classifyDoseTier(300, lsd1s, tiers)?.key, 'heavy');

	const bdo = { threshold: '< 0.5', light: '0.5-1', common: '1-2.5', strong: '2.5-4', heavy: '> 4' };
	assert.equal(classifyDoseTier(0.3, bdo, tiers)?.key, 'threshold');
	assert.equal(classifyDoseTier(0.5, bdo, tiers)?.key, 'light');
	assert.equal(classifyDoseTier(4, bdo, tiers)?.key, 'strong');
	assert.equal(classifyDoseTier(4.5, bdo, tiers)?.key, 'heavy');
});

test('PsychonautWiki threshold is a plain number and heavy starts at its number, also in older saved copies', () => {
	const light = { min: 10, max: 30 };
	const plain = { units: 'mg', threshold: { min: 5, max: 5 }, light, heavy: { min: 150, max: 150, plus: true } };
	const signed = { ...plain, threshold: { ...plain.threshold, qualifier: '<' }, heavy: { min: 150, max: 150, qualifier: '>' } };
	for (const dose of [plain, signed, { ...plain, heavy: 150 }]) {
		assert.deepEqual(plainPwDoses([{ name: 'oral', dose }, { name: 'smoked' }]), [{ name: 'oral', dose: plain }, { name: 'smoked' }]);
	}
	assert.deepEqual(plainPwDoses(undefined), []);
	const rows = { light: '10-30', common: '30-75', strong: '75-150', heavy: '150+' };
	assert.equal(classifyDoseTier(150, rows, ['light', 'common', 'strong', 'heavy'].map((key) => ({ key })))?.key, 'heavy');
	assert.equal(classifyDoseTier(149, rows, ['light', 'common', 'strong', 'heavy'].map((key) => ({ key })))?.key, 'strong');
});
