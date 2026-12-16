import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const liveSamples = await readFile(new URL('../src/scripts/substance-live-samples.js', import.meta.url), 'utf8');
const substanceStyles = await readFile(new URL('../src/styles/substance-pages.css', import.meta.url), 'utf8');
const globalStyles = await readFile(new URL('../src/styles/custom.css', import.meta.url), 'utf8');
const disclosureRow = await readFile(new URL('../src/components/ui/DisclosureRow.astro', import.meta.url), 'utf8');

test('sample substance lookups start before the disclosure toggle', () => {
	const groupStart = liveSamples.indexOf('const appendSubstanceGroups');
	const groupEnd = liveSamples.indexOf('const appendSampleDetails', groupStart);
	const groupSource = liveSamples.slice(groupStart, groupEnd);
	const preload = groupSource.indexOf('void localInfoForGroup(group, target, profile, context)');
	const toggle = groupSource.indexOf("details.addEventListener('toggle'");

	assert.ok(preload >= 0, 'expected the local substance lookup to be preloaded');
	assert.ok(toggle > preload, 'the lookup must start before the user opens the disclosure');
});

test('shared and sample disclosures isolate their internal layout work', () => {
	assert.match(disclosureRow, /\.dosely-disclosure-row\s*\{[^}]*contain:\s*layout style;/s);
	assert.match(globalStyles, /\.dosing-collapsible-info-card\s*\{[^}]*contain:\s*layout style;/s);
	assert.match(substanceStyles, /\.live-sample-sheet__substance\s*\{[^}]*contain:\s*layout style;/s);
	assert.match(substanceStyles, /\.live-sample-sheet__sample-details\s*\{[^}]*contain:\s*layout style;/s);
});
