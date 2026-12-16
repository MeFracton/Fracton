import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
