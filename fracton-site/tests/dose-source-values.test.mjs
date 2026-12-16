import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
	collectDoseWarnings,
	parseDoseRangeWithUnit,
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
	assert.match(pwSource, /threshold: normalizeDoseScalar\(roa\.dose\.threshold, '<'\)/);
	assert.match(pwSource, /heavy: normalizeDoseScalar\(roa\.dose\.heavy, '>'\)/);
	assert.match(pwSource, /typeof substance\.approved === 'boolean'/);
	assert.match(substancePageSource, /buildDoseChartData\(pwRoas, \{ threshold: '<', heavy: '>' \}\)/);
	assert.match(substancePageSource, /data-dosing-pw-approval-warning/);
});

test('asks for approval metadata only when the source schema offers it', () => {
	assert.doesNotMatch(buildPsychonautWikiQuery(), /\n\s+approved\n/);
	assert.match(buildPsychonautWikiQuery(new Set(['approved'])), /\n\s+approved\n/);
});
