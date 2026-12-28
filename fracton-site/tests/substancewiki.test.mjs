import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
	applySubstanceWikiDurationRecords,
	buildSubstanceWikiTimingRoutes,
	getSubstanceWikiDoseRoutes,
	getSubstanceWikiTimingRoas,
	normalizeSubstanceWikiProfile,
	parseSubstanceWikiDose,
	SUBSTANCEWIKI_UNCONFIRMED_TIMING_NOTE,
} from '../src/lib/substancewiki-profile.mjs';
import { substanceWikiTimingForRoute } from '../src/lib/substancewiki-client.mjs';
import { mergeSubstanceWikiCatalog } from '../scripts/lib/substancewiki-catalog.mjs';

const profile = (drug_name, extra = {}) => normalizeSubstanceWikiProfile({ drug_name, ...extra });
const base = (slug, title, aliases = []) => ({ title, href: `/substances/${slug}/`, aliases });
const curve = {
	units: 'hours', onset: { start: 0.33, end: 1 }, peak: { start: 1.5, end: 3 }, offset: { start: 3, end: 6 },
	total_duration: { min: 4, max: 6 }, after_effects: { start: 12, end: 48 },
};

test('SubstanceWiki dose parsing preserves comparisons and refuses descriptive or qualified values', () => {
	assert.deepEqual(parseSubstanceWikiDose('75–125 mg', 'mg'), { min: 75, max: 125, units: 'mg' });
	assert.deepEqual(parseSubstanceWikiDose('175+ mg', 'mg'), { min: 175, max: 175, units: 'mg', plus: true });
	assert.deepEqual(parseSubstanceWikiDose('≥300 μg', 'μg'), { min: 300, max: 300, units: 'ug', qualifier: '>=' });
	assert.deepEqual(parseSubstanceWikiDose('1,000 mg', 'mg'), { min: 1000, max: 1000, units: 'mg' });
	for (const [value, units] of [
		['100 µg (discrete controlled-study dose)', 'µg LSD base'],
		['56–84 mg (labelled max per session)', 'mg'],
		['20–50', 'mg (free-base)'], ['10 ug', 'mg'], ['100mg–200ug', 'mg'],
		['0,5 mg', 'mg'], ['80–20 mg', 'mg'], ['Not recommended', 'mg'],
	]) assert.equal(parseSubstanceWikiDose(value, units), null, value);
});

test('SubstanceWiki alcohol measurements and schema placeholders are excluded from dose tables', async () => {
	const projection = JSON.parse(await readFile(new URL('../public/substancewiki-substances.json', import.meta.url), 'utf8'));
	const alcohol = projection.entries.alcohol;
	const original = structuredClone(alcohol);
	assert.deepEqual(getSubstanceWikiDoseRoutes(alcohol), []);
	assert.deepEqual(alcohol, original);
	// Keep alcohol excluded even if a later publication uses a bare numeric value.
	assert.deepEqual(getSubstanceWikiDoseRoutes(profile('Alcohol', {
		dosages: { routes_of_administration: [{ route: 'oral', units: 'g', dose_ranges: { common: '14' } }] },
	})), []);
	const measurement = profile('Example', {
		dosages: { routes_of_administration: [{ route: 'oral', units: 'mg', dose_ranges: { common: '14', light: '5–10' }, dose_provenance: { common: { note: 'The required common schema slot stores a measurement definition.' } } }] },
	});
	const [route] = getSubstanceWikiDoseRoutes(measurement);
	assert.deepEqual(route.dose.rawValues, { light: '5–10' });
	assert.equal(route.dose.common, null);
	assert.deepEqual(route.dose.light, { min: 5, max: 10, units: 'mg' });
	assert.equal(measurement.roas[0].dose.rawValues.common, '14');
});

test('normalization retains exact dose wording, route notes, provenance and the original profile', () => {
	const raw = {
		drug_name: 'Example', alternative_names: ['Other name'], half_life: '2–3 hours',
		dosages: { routes_of_administration: [{ route: 'intranasal', units: 'mg', dose_ranges: { common: '56–84 mg (labelled max per session)' }, notes: 'Medical device only.', formulation: 'nasal spray', dose_provenance: { common: { note: 'Source note' } } }] },
		duration: { peak: '20–40 minutes' }, duration_curves: [{ method: 'intranasal', duration_curve: curve }],
		citations: [{ name: 'Study', reference: 'https://example.org/study' }, { name: 'Unsafe URL', reference: 'javascript:alert(1)' }],
	};
	const normalized = normalizeSubstanceWikiProfile(raw);
	assert.deepEqual(normalized.rawProfile, raw);
	assert.notEqual(normalized.rawProfile, raw);
	assert.equal(normalized.roas.length, 1);
	assert.equal(normalized.roas[0].name, 'insufflated');
	assert.equal(normalized.roas[0].dose.rawValues.common, raw.dosages.routes_of_administration[0].dose_ranges.common);
	assert.equal(normalized.roas[0].dose.common, null);
	assert.equal(normalized.roas[0].notes, 'Medical device only.');
	assert.equal(normalized.roas[0].formulation, 'nasal spray');
	assert.deepEqual(normalized.roas[0].doseProvenance, raw.dosages.routes_of_administration[0].dose_provenance);
	assert.equal(normalized.roas[0].duration, undefined);
	assert.equal(normalized.citations.length, 1);
});

test('confirmed SubstanceWiki clock-time timelines keep native windows, observed anchors, full unclipped curves, and clean Journal conversion', () => {
	const confirmedCurve = {
		...curve,
		meaning: 'phase_windows',
		partial: false,
		chart: true,
		evidence: 'published_timing',
		status: 'reviewed',
		anchors: [
			{ phase: 'onset', start: 0.3, end: 2.3, approximate: false },
			{ phase: 'peak', start: 0.5, end: 3, approximate: false },
			{ phase: 'offset', start: 1, end: 6.9, approximate: false },
		],
		schematicPoints: [[0, 0], [1, 0.5], [2, 1], [3, 0.7], [6.9, 0]],
		total_duration: { min: 1, max: 6.9 },
	};
	const [route] = buildSubstanceWikiTimingRoutes([{ name: 'oral', timingCurve: confirmedCurve }]);
	assert.equal(route.timelineMode, 'clock');
	assert.equal(route.limitedTiming, false);
	assert.equal(route.hasCurve, true);
	// Axis covers full schematic curve without clipping.
	assert.equal(route.totalHours, 6.9);
	assert.equal(route.totalLabel, '1-6.9 hours');
	assert.equal(route.inlineBadge.label, 'Clinical study');
	assert.deepEqual(route.segments.map(({ key, value, observed }) => [key, value, observed]), [
		['onset', '20 min – 1 h', '18 min – 2.3 h'],
		['peak', '1.5–3 h', '30 min – 3 h'],
		['offset', '3–6 h', '1–6.9 h'],
	]);
	assert.deepEqual(route.markers, [1.5, 3]);
	assert.equal(route.afterEffects[0].value, '12-48 hours after dosing');

	// Journal conversion maps clock times to sequential onset/comeup/peak/offset properly.
	const journal = substanceWikiTimingForRoute({ name: 'oral', timingCurve: confirmedCurve });
	assert.deepEqual(journal.onset, { min: 20, max: 20, units: 'minutes' });
	assert.deepEqual(journal.comeup, { min: 1.17, max: 1.17, units: 'hours' });
	assert.deepEqual(journal.peak, { min: 1.5, max: 1.5, units: 'hours' });
	assert.deepEqual(journal.offset, { min: 3, max: 3, units: 'hours' });
});

test('unconfirmed legacy curves and partial timings stay raw on Substance pages and are excluded from Journal curves', () => {
	const unconfirmed = { ...curve, meaning: 'unknown', partial: false };
	const [rawRoute] = buildSubstanceWikiTimingRoutes([{ name: 'oral', timingCurve: unconfirmed }]);
	assert.equal(rawRoute.limitedTiming, true);
	assert.equal(rawRoute.hasCurve, false);
	assert.equal(rawRoute.limitedNote, SUBSTANCEWIKI_UNCONFIRMED_TIMING_NOTE);
	// Ranges that round to one number, or start under an hour, stay readable.
	const [short] = buildSubstanceWikiTimingRoutes([{ name: 'iv', timingCurve: {
		units: 'minutes', meaning: 'unknown', onset: { start: 0.8, end: 1.2 }, peak: { start: 40, end: 90 }, offset: { start: 90, end: 180 },
	} }]);
	assert.deepEqual(short.segments.map(({ value }) => value), ['1 minutes', '40 min – 1.5 h', '1.5-3 hours']);
	assert.deepEqual(rawRoute.points, []);
	assert.equal(substanceWikiTimingForRoute({ name: 'oral', timingCurve: unconfirmed }), null);

	const partial = { ...curve, meaning: 'phase_windows', partial: true, onset: { start: null, end: null } };
	const [partialRoute] = buildSubstanceWikiTimingRoutes([{ name: 'oral', timingCurve: partial }]);
	assert.equal(partialRoute.limitedTiming, true);
	assert.deepEqual(partialRoute.points, []);
	assert.equal(substanceWikiTimingForRoute({ name: 'oral', timingCurve: partial }), null);

	// Point-peak and immediate-onset confirmed timelines preserve Peak and convert cleanly for Journal.
	const [vaporized] = buildSubstanceWikiTimingRoutes([{
		name: 'vaporized',
		timingCurve: {
			units: 'hours',
			meaning: 'phase_windows',
			partial: false,
			chart: true,
			evidence: 'published_timing',
			onset: { start: 0, end: 1 / 6 },
			peak: { start: 1 / 6, end: 1 / 6 },
			offset: { start: 1 / 6, end: 8 },
			total_duration: { min: null, max: 8 },
			schematicPoints: [[0, 0], [1 / 6, 1], [8, 0]],
		},
	}]);
	assert.deepEqual(vaporized.segments.map(({ key, point }) => [key, point]), [['onset', false], ['peak', true], ['offset', false]]);
	const vapJournal = substanceWikiTimingForRoute({
		name: 'vaporized',
		timingCurve: {
			units: 'hours', meaning: 'phase_windows', partial: false,
			onset: { start: 0, end: 1 / 6 }, peak: { start: 1 / 6, end: 1 / 6 }, offset: { start: 1 / 6, end: 8 },
		},
	});
	assert.equal(vapJournal.onset, null);
	assert.deepEqual(vapJournal.comeup, { min: 10, max: 10, units: 'minutes' });
	assert.equal(vapJournal.peak, null);
	assert.deepEqual(vapJournal.offset, { min: 7.833, max: 7.833, units: 'hours' });
});

test('multi-study dose variants and structured duration_studies (LSD) are extracted cleanly', () => {
	const raw2cb = normalizeSubstanceWikiProfile({
		drug_name: '2C-B',
		duration_charts: [
			{
				id: '2c-b-10mg', kind: 'subjective_effect', route: 'oral', label: '2C-B 10 mg · oral study',
				evidence: 'published_timing', time_origin: 'single_administration',
				curve: { units: 'hours', onset: { start: 0.8, end: 1.5 }, peak: { start: 1.5, end: 2.5 }, offset: { start: 2.5, end: 6.9 }, total_duration: { min: 1, max: 6.9 } },
				visualization: { points: [[0, 0], [2.5, 1], [6.9, 0]], reported_anchors: [] },
			},
			{
				id: '2c-b-20mg', kind: 'subjective_effect', route: 'oral', label: '2C-B 20 mg · oral study',
				evidence: 'published_timing', time_origin: 'single_administration',
				curve: { units: 'hours', onset: { start: 0.6, end: 2 }, peak: { start: 2, end: 2.5 }, offset: { start: 2.5, end: 7.5 }, total_duration: { min: 3.2, max: 7.5 } },
				visualization: { points: [[0, 0], [2, 1], [7.5, 0]], reported_anchors: [] },
			},
		],
	});
	const routes2cb = buildSubstanceWikiTimingRoutes(getSubstanceWikiTimingRoas(raw2cb));
	assert.deepEqual(routes2cb.map((route) => route.route), ['Oral · 10 mg', 'Oral · 20 mg']);

	const rawLsd = normalizeSubstanceWikiProfile({
		drug_name: 'LSD',
		duration_studies: [{
			id: 'lsd-study', units: 'hours', nominalStudyDoseMicrogramsBase: 100,
			context: { route: 'oral', clockOrigin: 'administration', participantCount: 16, formulation: 'LSD base oral solution' },
			points: [
				{ key: 'onset', mean: 0.6, standardDeviation: 0.2, participantRange: { min: 0.4, max: 0.9 } },
				{ key: 'maximum', mean: 2.6, standardDeviation: 1.1, participantRange: { min: 1.3, max: 6.5 } },
				{ key: 'offset', mean: 8.9, standardDeviation: 3, participantRange: { min: 5.8, max: 18 } },
			],
			activeDuration: { mean: 8.3, standardDeviation: 2.9, participantRange: { min: 5, max: 18 } },
			source: { doi: '10.1038/s41386-020-00883-6', articleUrl: 'https://www.nature.com/articles/s41386-020-00883-6' },
		}],
	});
	const [lsdRoute] = buildSubstanceWikiTimingRoutes(getSubstanceWikiTimingRoas(rawLsd));
	assert.equal(lsdRoute.limitedTiming, false);
	assert.equal(lsdRoute.hasCurve, false);
	assert.equal(lsdRoute.totalHours, 18);
	assert.equal(lsdRoute.inlineBadge.label, 'Clinical study');
	assert.deepEqual(lsdRoute.segments.map(({ key, value }) => [key, value]), [
		['onset', '36 min (24–54 min)'],
		['peak', '2.6 h (1.3–6.5 h)'],
		['offset', '8.9 h (5.8–18 h)'],
	]);
});

test('catalog enrichment keeps established URLs and creates new pages with searchable aliases', () => {
	const entries = [base('old-route', 'Existing substance')];
	const merged = mergeSubstanceWikiCatalog(entries, { substances: [
		profile('Existing substance', { alternative_names: ['New alias'] }),
		profile('New substance', { alternative_names: ['New nickname'] }),
	] });
	assert.equal(merged.entries[0].href, '/substances/old-route/');
	assert.ok(merged.entries[0].aliases.includes('new alias'));
	assert.equal(merged.entries[1].href, '/substances/new-substance/');
	assert.ok(merged.entries[1].aliases.includes('new nickname'));
	assert.equal(merged.projection.entries['existing-substance'].siteSlug, 'old-route');
	assert.equal(entries[0].substanceWikiSlug, undefined);
});

test('reviewed mixtures and enantiomers have independent pages even when ingredient names are aliases', () => {
	const merged = mergeSubstanceWikiCatalog([
		base('amphetamine', 'Amphetamine'), base('codeine', 'Codeine'), base('ketamine', 'Ketamine'), base('cocaine', 'Cocaine'),
	], { substances: [
		profile('Adderall (Mixed amphetamine salts, MAS)', { alternative_names: ['Amphetamine'] }),
		profile('Lean (Promethazine + Codeine, Purple Drank)', { alternative_names: ['Codeine'] }),
		profile('S-Ketamine (Esketamine)', { alternative_names: ['Ketamine'] }),
		profile('Crack (Cocaine)', { alternative_names: ['Cocaine'] }),
	] });
	assert.deepEqual(merged.mapping.map((entry) => entry.siteSlug), ['adderall', 'lean', 'esketamine', 'crack']);
	assert.ok(merged.entries.slice(0, 4).every((entry) => !entry.substanceWikiSlug));
});

test('ambiguous identities and unreviewed duplicate profiles fail instead of overwriting pages', () => {
	assert.throws(() => mergeSubstanceWikiCatalog([base('first', 'First'), base('second', 'Second')], {
		substances: [profile('Unclear', { alternative_names: ['First', 'Second'] })],
	}), /Review SubstanceWiki identity/);
	assert.throws(() => mergeSubstanceWikiCatalog([base('first', 'First')], {
		substances: [profile('First'), profile('Another profile', { alternative_names: ['First'] })],
	}), /Two SubstanceWiki profiles/);
	const reviewed = mergeSubstanceWikiCatalog([base('dxm', 'DXM')], { substances: [
		profile('Dextromethorphan (DXM)'), profile('Dextromethorphan Hydrobromide (DXM HBr)', { alternative_names: ['DXM'] }),
	] });
	assert.equal(reviewed.entries.length, 1);
	assert.equal(reviewed.entries[0].substanceWikiSlugs.length, 2);
	assert.equal(Object.keys(reviewed.projection.entries).length, 2);
});

test('every bundled SubstanceWiki profile has a catalog page and descriptive doses stay out of numeric journal guidance', async () => {
	const load = async (name) => JSON.parse(await readFile(new URL(`../public/${name}.json`, import.meta.url), 'utf8'));
	const [projection, search, roa] = await Promise.all([load('substancewiki-substances'), load('substance-search'), load('substance-roa')]);
	const byRoute = new Map(search.map((entry) => [entry.href, entry]));
	assert.ok(Object.keys(projection.entries).length >= 400);
	for (const profile of Object.values(projection.entries)) {
		const page = byRoute.get(`/substances/${profile.siteSlug}/`);
		assert.ok(page, profile.name);
		assert.ok(page.substanceWikiSlugs.includes(profile.slug), profile.name);
	}
	assert.equal(roa.esketamine.source, 'substancewiki');
	assert.equal(roa.esketamine.routes.insufflated.common, undefined);
	assert.equal(roa.esketamine.routes.insufflated.light, '28-56');
	assert.equal(roa.esketamine.routes.insufflated.unit, 'mg');
	assert.equal(roa.lean.source, 'substancewiki');
});

test('a failed release checksum preserves the previous canonical snapshot', async () => {
	const temporaryRoot = await mkdtemp(path.join(tmpdir(), 'fracton-substancewiki-test-'));
	try {
		const fixture = path.join(temporaryRoot, 'fixture');
		const generated = path.join(temporaryRoot, 'src', 'generated');
		await Promise.all([mkdir(fixture), mkdir(generated, { recursive: true })]);
		const existing = '{"previousSnapshot":true}\n';
		await writeFile(path.join(generated, 'reference-data.json'), existing);
		const bootstrap = JSON.stringify({ drugs: [{ drug_name: 'Example' }] });
		await Promise.all([
			writeFile(path.join(fixture, 'openapi.json'), JSON.stringify({ paths: { '/data/bootstrap': {}, '/data/releases/{releaseId}/{dataset}': {} } })),
			writeFile(path.join(fixture, 'manifest.json'), JSON.stringify({ release: { id: 'test', datasets: { bootstrap: { sha256: 'incorrect', bytes: Buffer.byteLength(bootstrap), url: 'https://substance.wiki/api/data/releases/test/bootstrap' } } } })),
			writeFile(path.join(fixture, 'bootstrap.json'), bootstrap),
		]);
		const result = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/sync-substancewiki.mjs', import.meta.url)), '--from-directory', fixture], { cwd: temporaryRoot, encoding: 'utf8' });
		assert.notEqual(result.status, 0);
		assert.match(result.stderr, /failed SHA-256 or byte-count verification/);
		assert.equal(await readFile(path.join(generated, 'reference-data.json'), 'utf8'), existing);
	} finally {
		await rm(temporaryRoot, { recursive: true, force: true });
	}
});
