import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getSubstanceWikiDoseRoutes } from '../src/lib/substancewiki-profile.mjs';

const projectRoot = process.cwd();
const publicRoot = path.resolve(projectRoot, 'public');

const paths = {
	psychonautWikiSource: path.join(publicRoot, 'psychonautwiki-substances.json'),
	tripSitSource: path.join(publicRoot, 'tripsit-substances.json'),
	substanceWikiSource: path.join(publicRoot, 'substancewiki-substances.json'),
	psychonautWikiProfiles: path.join(publicRoot, 'psychonautwiki-profiles.json'),
	psychonautWikiInteractions: path.join(publicRoot, 'psychonautwiki-interactions.json'),
	tripSitProfiles: path.join(publicRoot, 'tripsit-profiles.json'),
	substanceWikiProfiles: path.join(publicRoot, 'substancewiki-profiles.json'),
	tripSitCombinations: path.join(publicRoot, 'tripsit-combinations.json'),
};

const assertPublicOutput = (target) => {
	const resolved = path.resolve(target);
	if (!resolved.startsWith(`${publicRoot}${path.sep}`)) {
		throw new Error(`[generate-client-reference-data] Refusing to write outside public/: ${resolved}`);
	}
};

const readJson = async (target) => JSON.parse(await readFile(target, 'utf8'));
const writeJson = async (target, value) => {
	assertPublicOutput(target);
	await writeFile(target, JSON.stringify(value), 'utf8');
};

const pick = (record, keys) => Object.fromEntries(
	keys
		.filter((key) => record?.[key] !== undefined)
		.map((key) => [key, record[key]]),
);

const projectIndex = (source, entryKeys) => ({
	schemaVersion: 1,
	attribution: source.attribution || '',
	license: source.license || '',
	fetchedAt: source.fetchedAt || '',
	entries: Object.fromEntries(
		Object.entries(source.entries || {}).map(([key, entry]) => [key, pick(entry, entryKeys)]),
	),
});

const psychonautWiki = await readJson(paths.psychonautWikiSource);
const tripSit = await readJson(paths.tripSitSource);
const substanceWiki = await readJson(paths.substanceWikiSource);

if (Object.keys(psychonautWiki.entries || {}).length < 100) {
	throw new Error('PsychonautWiki browser snapshot is incomplete; compact client data was not replaced.');
}
if (Object.keys(tripSit.entries || {}).length < 100) {
	throw new Error('TripSit browser snapshot is incomplete; compact client data was not replaced.');
}
if (Object.keys(substanceWiki.entries || {}).length < 100) {
	throw new Error('SubstanceWiki browser snapshot is incomplete; compact client data was not replaced.');
}

const substanceWikiProfiles = projectIndex(substanceWiki, [
	'title', 'name', 'slug', 'siteSlug', 'url', 'commonNames', 'class', 'categories', 'origin',
]);
for (const [key, entry] of Object.entries(substanceWiki.entries || {})) {
	substanceWikiProfiles.entries[key].roas = (entry.roas || []).map((roa) => ({
		name: roa.name,
		dose: getSubstanceWikiDoseRoutes({ ...entry, roas: [roa] })[0]?.dose || null,
		...(roa.timingCurve ? { timingCurve: roa.timingCurve } : {}),
	})).filter((roa) => roa.dose || roa.timingCurve);
}

const psychonautWikiProfiles = projectIndex(psychonautWiki, [
	'title',
	'pwSlug',
	'siteSlug',
	'url',
	'approved',
	'commonNames',
	'class',
	'summary',
	'tolerance',
	'roas',
	'origin',
]);

const psychonautWikiInteractions = projectIndex(psychonautWiki, [
	'title',
	'pwSlug',
	'siteSlug',
	'url',
	'commonNames',
	'class',
	'interactions',
	'origin',
]);

const tripSitProfiles = projectIndex(tripSit, [
	'name',
	'slug',
	'tripSitName',
	'commonNames',
	'summary',
	'categories',
	'doseWarnings',
	'roas',
	'origin',
]);

// The top-level TripSit matrix contains virtually every per-entry pair. Keep
// only the exceptional entry-local pairs that are not already represented so
// clients do not download the same combination records twice.
const compactTripSitEntries = Object.fromEntries(
	Object.entries(tripSit.entries || {}).map(([key, entry]) => {
		const exceptionalCombos = Object.fromEntries(
			Object.entries(entry?.combos || {}).filter(([other]) => !(
				tripSit.combos?.[key]?.[other] || tripSit.combos?.[other]?.[key]
			)),
		);
		return [key, {
			...pick(entry, ['name', 'slug', 'tripSitName', 'commonNames', 'categories', 'origin']),
			...(Object.keys(exceptionalCombos).length ? { combos: exceptionalCombos } : {}),
		}];
	}),
);

const tripSitCombinations = {
	schemaVersion: 1,
	attribution: tripSit.attribution || '',
	license: tripSit.license || '',
	fetchedAt: tripSit.fetchedAt || '',
	entries: compactTripSitEntries,
	combos: tripSit.combos || {},
	comboDefinitions: Array.isArray(tripSit.comboDefinitions) ? tripSit.comboDefinitions : [],
};

const outputs = [
	[paths.psychonautWikiProfiles, psychonautWikiProfiles],
	[paths.psychonautWikiInteractions, psychonautWikiInteractions],
	[paths.tripSitProfiles, tripSitProfiles],
	[paths.substanceWikiProfiles, substanceWikiProfiles],
	[paths.tripSitCombinations, tripSitCombinations],
];

for (const [target, value] of outputs) {
	await writeJson(target, value);
	const bytes = Buffer.byteLength(JSON.stringify(value));
	console.log(`[generate-client-reference-data] wrote ${path.basename(target)} (${bytes.toLocaleString()} bytes)`);
}
