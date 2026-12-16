import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
	buildSubstanceWikiTimingRoutes,
	getSubstanceWikiDoseRoutes,
	normalizeSubstanceWikiProfile,
	parseSubstanceWikiDose,
} from '../src/lib/substancewiki-profile.mjs';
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

test('timing displays individual reported phase durations and leaves unreported phases absent', () => {
	const [route] = buildSubstanceWikiTimingRoutes([{ name: 'oral', timingCurve: { ...curve, reference: 'Erowid/TripSit compiled timelines', total_duration: { min: 4, max: 6, note: 'Shorter total duration with sharper come-up' } } }]);
	assert.equal(Number(route.totalHours.toFixed(2)), 5.17);
	assert.equal(route.totalLabel, '4-6 hours');
	assert.deepEqual(route.segments.map(({ phase, value }) => [phase, value]), [
		['Onset', '40 minutes'], ['Peak', '1.5 hours'], ['Offset', '3 hours'],
	]);
	assert.deepEqual(route.segments.map(({ start, end }) => [Number(start.toFixed(2)), Number(end.toFixed(2))]), [[0, 0.67], [0.67, 2.17], [2.17, 5.17]]);
	assert.deepEqual(route.points.map(([hour, intensity]) => [Number(hour.toFixed(2)), intensity]), [[0, 0], [0.67, 0], [0.67, null], [0.67, 1], [2.17, 1], [5.17, 0]]);
	assert.deepEqual(route.phaseLabels, ['Onset', 'Peak', 'Offset']);
	assert.equal(route.segments.some((segment) => segment.key === 'comeup'), false);
	assert.equal(route.limitedTiming, false);
	assert.equal(route.afterEffects[0].value, '36 hours');
	assert.equal(route.notes, undefined);
});

test('partial timings retain missing boundaries and minutes convert to hours', () => {
	const partial = { ...curve, partial: true, onset: { start: null, end: null } };
	const [route] = buildSubstanceWikiTimingRoutes([{ name: 'oral', timingCurve: partial }]);
	assert.equal(route.limitedTiming, true);
	assert.deepEqual(route.points, []);
	assert.deepEqual(route.markers, []);
	assert.equal(route.segments.some((segment) => segment.key === 'onset'), false);
	assert.deepEqual(partial.onset, { start: null, end: null });
	const [minutes] = buildSubstanceWikiTimingRoutes([{ name: 'intranasal', timingCurve: {
		units: 'minutes', onset: { start: 5, end: 15 }, peak: { start: 20, end: 60 }, offset: { start: 60, end: 120 }, total_duration: { min: 60, max: 120 },
	} }]);
	assert.equal(Number(minutes.totalHours.toFixed(3)), Number((110 / 60).toFixed(3)));
	assert.deepEqual(minutes.segments.map(({ phase, value }) => [phase, value]), [
		['Onset', '10 minutes'], ['Peak', '40 minutes'], ['Offset', '60 minutes'],
	]);
	assert.equal(minutes.totalLabel, '1-2 hours');
});

test('7-OH overlapping source ranges render timing charts for both routes without a comeup estimate', async () => {
	const data = JSON.parse(await readFile(new URL('../public/substancewiki-substances.json', import.meta.url), 'utf8'));
	const source = Object.values(data.entries).find((entry) => entry.siteSlug === '7-hydroxymitragynine-7-oh');
	assert.ok(source);
	const routes = buildSubstanceWikiTimingRoutes(source.roas);
	assert.deepEqual(routes.map((route) => route.routeId), ['oral', 'sublingual']);
	for (const route of routes) {
		assert.equal(route.limitedTiming, false, route.routeId);
		assert.ok(route.points.length > 0, route.routeId);
		assert.deepEqual(route.segments.map((segment) => segment.key), ['onset', 'peak', 'offset']);
		assert.equal(route.segments.find((segment) => segment.key === 'peak').value, '60 minutes');
		assert.equal(route.segments.find((segment) => segment.key === 'offset').value, '2 hours');
		assert.equal(route.segments[0].start, 0);
		assert.equal(route.segments[1].start, route.segments[0].end);
		assert.equal(route.segments[2].start, route.segments[1].end);
		assert.deepEqual(route.segments.slice(1).map(({ sourceStart, sourceEnd }) => [sourceStart, sourceEnd]), [[0.5, 1.5], [1, 3]]);
		assert.ok(route.segments[2].sourceStart < route.segments[1].sourceEnd);
		assert.ok(route.points.some(([, intensity]) => intensity === null));
	}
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
