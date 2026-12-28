import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSubstanceSafety } from '../src/lib/substance-safety.mjs';

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testsDir, '..');
const referenceData = JSON.parse(
	fs.readFileSync(path.join(projectRoot, 'src', 'generated', 'reference-data.json'), 'utf8'),
);
const componentSource = fs.readFileSync(
	path.join(projectRoot, 'src', 'components', 'SubstancePage.astro'),
	'utf8',
);
const warningCardSource = fs.readFileSync(
	path.join(projectRoot, 'src', 'components', 'ui', 'WarningCard.astro'),
	'utf8',
);
test('the bundled PsychonautWiki snapshot keeps combination names without the rejected toxicity payload', () => {
	const substances = referenceData.sources.psychonautwiki.substances;
	const mdma = substances.find((entry) => entry.slug === 'mdma');

	assert.ok(mdma);
	assert.ok(mdma.interactions.dangerous.length > 0);
	assert.equal('toxicity' in mdma, false);
	assert.equal('interactionDetails' in mdma, false);
});

test('the canonical reference dataset contains only source-backed snapshots', () => {
	assert.deepEqual(Object.keys(referenceData.sources), ['psychonautwiki', 'tripsit', 'effectindex', 'substancewiki']);
	assert.equal('safety' in referenceData.sources, false);
});

test('all warning-card markup is owned by one callable component', () => {
	assert.match(componentSource, /<WarningCard/);
	assert.doesNotMatch(componentSource, /dosely-warning-card/);
	assert.match(warningCardSource, /dosely-warning-card/);
	assert.match(warningCardSource, /dosely-warning-card--\$\{tone\}/);
	assert.match(warningCardSource, /SourceBadge/);
});

test('substance safety preserves naloxone advice, tolerance-loss overdose warnings, test-strip limits, and multi-sentence health guidance', () => {
	const topics = buildSubstanceSafety({
		substanceWikiProfiles: [{
			name: 'Example',
			slug: 'example',
			interactions: { dangerous: ['Fentanyl'] },
			notes: [
				'In a suspected mixed overdose, give naloxone if available and call emergency services.',
				'The naloxone in a combination film is there to discourage injection and cannot serve as a rescue kit.',
				'Tolerance falls during a break, so returning to a previous amount can cause an overdose.',
				'Tolerance to the mood effects of barbiturates develops faster than tolerance to their lethal effects.',
				'Washington’s poison center has warned about opioid withdrawal as well as overdose after use of mislabeled products.',
				'Fentanyl test strips target a different family.',
				'A negative fentanyl test strip cannot exclude nitazenes.',
				'Normal temperature at one point does not rule out seizures, kidney injury or other complications.',
				'Acute toxicity can require medical care.',
				'Clear nearby hazards, protect the head, time the seizure and put nothing in the mouth.',
				'Muscle injury can become apparent hours or days after the original event.',
			].join('\n'),
		}],
	});

	const urgent = topics.find((topic) => topic.id === 'urgent')?.variants[0]?.profiles[0]?.paragraphs || [];
	const precautions = topics.find((topic) => topic.id === 'precautions')?.variants[0]?.profiles[0]?.paragraphs || [];
	const health = topics.find((topic) => topic.id === 'health')?.variants[0]?.profiles[0]?.paragraphs || [];

	assert.ok(urgent.some((line) => line.includes('give naloxone if available')));
	assert.ok(urgent.some((line) => line.includes('cannot serve as a rescue kit')));
	assert.ok(urgent.some((line) => line.includes('Tolerance falls during a break')));
	assert.ok(urgent.some((line) => line.includes('faster than tolerance to their lethal effects')));
	assert.ok(urgent.some((line) => line.includes('mislabeled products')));
	assert.ok(precautions.some((line) => line.includes('target a different family')));
	assert.ok(precautions.some((line) => line.includes('cannot exclude nitazenes')));
	assert.equal(health.length, 4);
	assert.ok(health.some((line) => line.includes('Muscle injury can become apparent')));
});
