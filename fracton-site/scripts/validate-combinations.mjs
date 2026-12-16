import { readFile } from 'node:fs/promises';
import process from 'node:process';

const root = new URL('../', import.meta.url);
const readJson = async (relativePath) => JSON.parse(await readFile(new URL(relativePath, root), 'utf8'));

const tripSit = await readJson('public/tripsit-combinations.json');
const psychonautWiki = await readJson('public/psychonautwiki-interactions.json');

const errors = [];
const tripSitEntries = tripSit?.entries && typeof tripSit.entries === 'object' ? tripSit.entries : {};
const tripSitCombos = tripSit?.combos && typeof tripSit.combos === 'object' ? tripSit.combos : {};
const tripSitDefinitions = Array.isArray(tripSit?.comboDefinitions) ? tripSit.comboDefinitions : [];
const psychonautWikiEntries = psychonautWiki?.entries && typeof psychonautWiki.entries === 'object'
	? psychonautWiki.entries
	: {};

if (!Object.keys(tripSitEntries).length) errors.push('TripSit combination data must contain entries.');
if (!Object.keys(tripSitCombos).length) errors.push('TripSit combination data must contain a combination matrix.');
if (!tripSitDefinitions.length) errors.push('TripSit combination data must contain rating definitions.');
if (!Object.keys(psychonautWikiEntries).length) errors.push('PsychonautWiki interaction data must contain entries.');

const canonicalPair = (left, right) => [String(left), String(right)].sort((a, b) => a.localeCompare(b)).join(' + ');
const uniqueTripSitPairs = new Set();
for (const [left, combinations] of Object.entries(tripSitCombos)) {
	if (!combinations || typeof combinations !== 'object') {
		errors.push(`TripSit matrix entry ${left} must contain an object of combinations.`);
		continue;
	}
	for (const [right, combination] of Object.entries(combinations)) {
		uniqueTripSitPairs.add(canonicalPair(left, right));
		if (!combination || typeof combination !== 'object') {
			errors.push(`TripSit matrix pair ${left} + ${right} must contain an object.`);
		}
	}
}

const interactionLabels = { dangerous: 0, unsafe: 0, uncertain: 0 };
let psychonautWikiEntriesWithInteractions = 0;
for (const [id, entry] of Object.entries(psychonautWikiEntries)) {
	const interactions = entry?.interactions;
	const hasInteractions = Object.entries(interactionLabels).some(([label]) => Array.isArray(interactions?.[label]) && interactions[label].length);
	if (hasInteractions) psychonautWikiEntriesWithInteractions += 1;
	for (const label of Object.keys(interactionLabels)) {
		if (interactions?.[label] != null && !Array.isArray(interactions[label])) {
			errors.push(`PsychonautWiki entry ${id} has a non-array ${label} interaction list.`);
			continue;
		}
		interactionLabels[label] += Array.isArray(interactions?.[label]) ? interactions[label].length : 0;
	}
}

const report = {
	tripSit: {
		entries: Object.keys(tripSitEntries).length,
		matrixCategories: Object.keys(tripSitCombos).length,
		uniqueMatrixPairs: uniqueTripSitPairs.size,
		ratingDefinitions: tripSitDefinitions.length,
	},
	psychonautWiki: {
		entries: Object.keys(psychonautWikiEntries).length,
		entriesWithInteractions: psychonautWikiEntriesWithInteractions,
		interactionLabels,
	},
	errors,
};

if (process.argv.includes('--json')) {
	console.log(JSON.stringify(report, null, 2));
} else {
	console.log(`TripSit: ${report.tripSit.entries} entries, ${report.tripSit.uniqueMatrixPairs} unique matrix pairs, ${report.tripSit.ratingDefinitions} rating definitions`);
	console.log(`PsychonautWiki: ${report.psychonautWiki.entries} entries with ${report.psychonautWiki.entriesWithInteractions} containing interactions`);
	for (const error of errors) console.error(`Error: ${error}`);
}

if (errors.length) process.exitCode = 1;
