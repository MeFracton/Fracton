import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { sanitizePdfText } from '../src/lib/journal/experience-pdf.ts';

// Bundle the TypeScript module in memory so the tests use the real code.
const bundle = await build({
	entryPoints: ['src/lib/journal/import-export.ts'],
	bundle: true,
	format: 'esm',
	platform: 'browser',
	write: false,
	sourcemap: false,
});
const journalApi = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const index = [
	{ title: 'MDMA', href: '/substances/mdma/', pwSlug: 'mdma', aliases: ['Molly'] },
	{ title: 'Methamphetamine', href: '/substances/methamphetamine/', pwSlug: 'methamphetamine' },
];

const ingestion = (overrides = {}) => ({
	substanceName: 'MDMA',
	time: 1775944840000,
	endTime: null,
	creationDate: 1776131874000,
	administrationRoute: 'ORAL',
	dose: 120,
	estimatedDoseStandardDeviation: null,
	isDoseAnEstimate: false,
	units: 'mg',
	notes: 'Nice',
	stomachFullness: null,
	consumerName: null,
	customUnitId: null,
	...overrides,
});

const legacyExport = {
	experiences: [{
		title: 'Cool Shit',
		text: 'A note',
		creationDate: 1776131874000,
		sortDate: 1775944840000,
		isFavorite: true,
		ingestions: [ingestion()],
		location: null,
		ratings: [],
		timedNotes: [],
	}],
	substanceCompanions: [{ substanceName: 'MDMA', color: 'YELLOW' }],
	customSubstances: [],
	customUnits: [],
};

const modernExport = {
	exportSource: 'Android Journal 15.5',
	experiences: [{
		title: 'Cool Shit',
		text: 'A note',
		creationDate: 1776131874000,
		sortDate: 1775944840000,
		isFavorite: true,
		ingestions: [ingestion({ isHiddenInTimeline: true })],
		location: null,
		ratings: [],
		timedNotes: [],
	}],
	substanceCompanions: [{ substanceName: 'MDMA', color: 'YELLOW' }],
	customUnits: [],
};

const deterministicIds = () => {
	let count = 0;
	return () => `test-id-${++count}`;
};

test('imports both Android PsychonautWiki Journal export formats', () => {
	const legacy = journalApi.inspectJournalImport(JSON.stringify(legacyExport), {
		substanceIndex: index,
		idFactory: deterministicIds(),
		now: () => 1800000000000,
	});
	const modern = journalApi.inspectJournalImport(modernExport, {
		substanceIndex: index,
		idFactory: deterministicIds(),
		now: () => 1800000000000,
	});

	assert.equal(legacy.format, 'psychonautwiki-legacy');
	assert.equal(modern.format, 'psychonautwiki-modern');
	assert.equal(legacy.summary.entryCount, 1);
	assert.equal(modern.summary.matchedSubstances, 1);
	assert.equal(legacy.data.experiences[0].notesMarkdown, 'A note');
	assert.equal(legacy.data.experiences[0].entries[0].substanceHref, '/substances/mdma/');
	assert.equal(modern.data.experiences[0].entries[0].isHiddenInTimeline, true);
	assert.deepEqual(legacy.substanceColors, { mdma: '#f9a825' });
});

test('exports compatible legacy and newer Android shapes', () => {
	const imported = journalApi.inspectJournalImport(modernExport, {
		substanceIndex: index,
		idFactory: deterministicIds(),
		now: () => 1800000000000,
	}).data;
	const legacy = journalApi.exportPsychonautWiki(imported, 'legacy', { now: () => 1800000000000 });
	const modern = journalApi.exportPsychonautWiki(imported, 'modern', { now: () => 1800000000000 });

	assert.equal(legacy.exportSource, undefined);
	assert.equal(legacy.experiences[0].ingestions[0].isHiddenInTimeline, undefined);
	assert.equal(modern.exportSource, 'Android Journal 15.5');
	assert.equal(modern.experiences[0].ingestions[0].isHiddenInTimeline, true);
	assert.equal(modern.experiences[0].ingestions[0].administrationRoute, 'ORAL');
	assert.equal(modern.experiences[0].ingestions[0].time, 1775944840000);
});

test('merge is safe to repeat and keeps native backup metadata', () => {
	const imported = journalApi.inspectJournalImport(legacyExport, {
		substanceIndex: index,
		idFactory: deterministicIds(),
		now: () => 1800000000000,
	}).data;
	const first = journalApi.mergeJournalData({ experiences: [] }, imported, { idFactory: deterministicIds() });
	const second = journalApi.mergeJournalData(first.data, imported, { idFactory: deterministicIds() });
	assert.equal(first.addedExperiences, 1);
	assert.equal(first.addedEntries, 1);
	assert.equal(second.addedExperiences, 0);
	assert.equal(second.skippedEntries, 1);
	assert.equal(second.data.experiences[0].entries.length, 1);

	const backup = journalApi.exportFractonBackup(imported, {
		substanceColors: { mdma: '#f9a825' },
		exportedAt: '2026-09-03T12:00:00.000Z',
	});
	const restored = journalApi.inspectJournalImport(backup);
	assert.equal(restored.format, 'fracton-backup');
	assert.equal(restored.data.experiences[0].entries[0].notes, 'Nice');
	assert.deepEqual(restored.substanceColors, { mdma: '#f9a825' });
});

test('PDF text sanitization preserves microgram units, Greek chemical prefixes, and extended Latin letters', () => {
	assert.equal(sanitizePdfText('100 μg'), '100 µg');
	assert.equal(sanitizePdfText('100 µg'), '100 µg');
	assert.equal(sanitizePdfText('α-PVP · βk-2C-B · Δ9-THC · γ-butyrolactone'), 'alpha-PVP · betak-2C-B · Delta9-THC · gamma-butyrolactone');
	assert.equal(sanitizePdfText('25I-NBOH ≥ 1\u202f300 μg → Heavy'), '25I-NBOH >= 1 300 µg -> Heavy');
	assert.equal(sanitizePdfText('Łódź · český'), 'Lódz · ceský');
});
