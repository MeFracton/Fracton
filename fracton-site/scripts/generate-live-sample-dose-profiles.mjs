import { readFile, writeFile } from 'node:fs/promises';
import { getSubstanceWikiDoseRoutes } from '../src/lib/substancewiki-profile.mjs';

const compactEntry = (entry) => ({
	...Object.fromEntries([
		'title', 'name', 'slug', 'pwSlug', 'siteSlug', 'tripSitName',
		'commonNames', 'summary', 'class', 'categories',
	].filter((key) => entry?.[key] !== undefined).map((key) => [key, entry[key]])),
	roas: Array.isArray(entry?.roas)
		? (entry.origin === 'substancewiki' ? getSubstanceWikiDoseRoutes(entry) : entry.roas).map((route) => ({
			name: route?.name || '',
			dose: route?.dose || {},
		})).filter((route) => route.name || Object.keys(route.dose).length)
		: [],
});

const readIndex = async (path) => JSON.parse(await readFile(path, 'utf8'));
const compactIndex = (index) => ({
	entries: Object.fromEntries(Object.values(index?.entries || {}).map((entry, index) => [String(index), compactEntry(entry)])),
});

const psychonautWiki = await readIndex('public/psychonautwiki-substances.json');
const tripSit = await readIndex('public/tripsit-substances.json');
const substanceWiki = await readIndex('public/substancewiki-substances.json');
const output = {
	schemaVersion: 1,
	generatedAt: new Date().toISOString(),
	psychonautwiki: compactIndex(psychonautWiki),
	tripsit: compactIndex(tripSit),
	substancewiki: compactIndex(substanceWiki),
};
await writeFile('public/live-sample-dose-profiles.json', JSON.stringify(output));
console.log(`Generated compact live-sample profiles: ${Object.keys(output.psychonautwiki.entries).length} PsychonautWiki + ${Object.keys(output.tripsit.entries).length} TripSit + ${Object.keys(output.substancewiki.entries).length} SubstanceWiki entries.`);
