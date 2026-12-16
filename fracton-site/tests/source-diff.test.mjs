import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSourceSnapshots } from '../src/lib/source-diff.mjs';

const pwEntry = (overrides = {}) => ({
	title: 'Example',
	pwSlug: 'example',
	siteSlug: 'example',
	origin: 'pw-only',
	url: 'https://psychonautwiki.org/wiki/Example',
	commonNames: ['Example'],
	class: 'Psychoactive',
	roas: [{
		name: 'Oral',
		dose: { units: 'mg', common: { min: 20, max: 40 } },
		duration: { onset: { min: 30, max: 60, units: 'minutes' } },
	}],
	...overrides,
});

test('ignores runtime identity metadata and reports an unchanged source', () => {
	const before = { entries: { example: pwEntry() } };
	const after = {
		entries: {
			example: {
				...pwEntry(),
				name: 'Example',
				title: undefined,
				pwSlug: undefined,
				siteSlug: undefined,
				slug: 'example',
			},
		},
	};
	const diff = compareSourceSnapshots(before, after, 'psychonautwiki');

	assert.equal(diff.hasChanges, false);
	assert.equal(diff.changed, 0);
});

test('reports dose and timing changes separately', () => {
	const before = { entries: { example: pwEntry() } };
	const after = {
		entries: {
			example: pwEntry({
				roas: [{
					name: 'Oral',
					dose: { units: 'mg', common: { min: 25, max: 45 } },
					duration: { onset: { min: 45, max: 75, units: 'minutes' } },
				}],
			}),
		},
	};
	const diff = compareSourceSnapshots(before, after, 'psychonautwiki');

	assert.equal(diff.hasChanges, true);
	assert.equal(diff.changed, 1);
	assert.equal(diff.doseChanges, 1);
	assert.equal(diff.timingChanges, 1);
	assert.deepEqual(diff.details[0].fields, ['dose', 'timing']);
});

test('reports additions and removals', () => {
	const diff = compareSourceSnapshots(
		{ entries: { old: pwEntry({ title: 'Old', pwSlug: 'old' }) } },
		{ entries: { fresh: pwEntry({ title: 'Fresh', pwSlug: 'fresh' }) } },
		'psychonautwiki',
	);

	assert.equal(diff.added, 1);
	assert.equal(diff.removed, 1);
	assert.equal(diff.changed, 0);
	assert.equal(diff.hasChanges, true);
});

test('includes TripSit combination changes', () => {
	const before = { entries: {}, combos: { a: { b: 'safe' } }, comboDefinitions: [{ name: 'A' }] };
	const after = { entries: {}, combos: { a: { b: 'caution' } }, comboDefinitions: [{ name: 'A' }, { name: 'B' }] };
	const diff = compareSourceSnapshots(before, after, 'tripsit');

	assert.equal(diff.matrixChanged, true);
	assert.equal(diff.definitionsChanged, true);
	assert.equal(diff.hasChanges, true);
});
