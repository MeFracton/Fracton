import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fillUnknownDoses, isDoseUnknown, relativeDose } from '../src/lib/journal/experience-graph.ts';
import { scheduleRedoses } from '../src/lib/journal/redoses.ts';

const reference = { units: 'mg', common: { min: 80, max: 120 } };
const kp = { t0: 0, t1: 1, t2: 2, t3: 3, t4: 4 };
const height = (dose) => Math.max(0, ...dose.curve.map(([, value]) => value));

test('an unknown dose counts as one common dose, a known one is still scaled', () => {
	assert.equal(relativeDose({ dose: null, unit: 'mg' }, reference), 1);
	assert.equal(relativeDose({ dose: '', unit: '' }, reference), 1);
	assert.equal(relativeDose({ dose: 200, unit: 'mg' }, reference), 2);
	// Zero is an amount, and text that isn't a number can't be scaled.
	assert.equal(relativeDose({ dose: 0, unit: 'mg' }, reference), 0);
	assert.equal(relativeDose({ dose: 'a few', unit: 'mg' }, reference), null);
	assert.equal(isDoseUnknown({ dose: 0 }), false);
});

test('without a common range, unknown doses get a 1× curve only when no amount is known', () => {
	const dose = (key, amount) => ({ key, entry: { dose: amount }, kp, q: relativeDose({ dose: amount, unit: 'mg' }, null), curve: [] });
	const [alone, known, mixed] = fillUnknownDoses([dose('a', null), dose('b', 50), dose('b', null)]);
	assert.equal(alone.q, 1);
	assert.equal(height(alone), 1);
	// Next to a known amount that can't be scaled, a curve for the other dose alone would mislead.
	assert.equal(known.q, null);
	assert.equal(mixed.q, null);
});

test('a redose can be saved without an amount, but not by leaving it empty', () => {
	const start = '2026-01-01T20:00:00.000Z';
	assert.deepEqual(scheduleRedoses(start, [{ minutesAfterPrevious: 60, dose: '', doseUnknown: true }]),
		[{ time: '2026-01-01T21:00:00.000Z', dose: null }]);
	assert.equal(scheduleRedoses(start, [{ minutesAfterPrevious: 60, dose: '' }]), null);
});

test('logging and editing save an unknown dose as no amount', async () => {
	const journal = await readFile(new URL('../src/components/JournalPage.astro', import.meta.url), 'utf8');
	const experience = await readFile(new URL('../src/components/ExperiencePage.astro', import.meta.url), 'utf8');

	assert.match(journal, /const dose = wizardData\.doseUnknown \? null : Number\(doseRaw\);/);
	assert.match(experience, /const dose = fields\.doseUnknown \? null : Number\(doseRaw\);/);
});
