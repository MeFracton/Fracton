import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';
import { doseInRouteUnit, parseDoseRangeWithUnit, validateStoredDoses } from '../src/lib/dose-source-values.mjs';
import { buildDoseChartData } from '../src/lib/substance-reference-projection.ts';
import { buildCombinationAtoms } from '../src/lib/combinations/atoms.ts';
import { assessPair, pairCardBadges } from '../src/lib/combinations/engine.ts';

const read = name => JSON.parse(readFileSync('public/' + name + '.json', 'utf8'));

test('mixed endpoint units and decimal commas retain their magnitude', () => {
	assert.deepEqual(parseDoseRangeWithUnit('800ug-1mg.'), { min: 800, max: 1000, units: 'ug' });
	assert.deepEqual(doseInRouteUnit(parseDoseRangeWithUnit('750μg-1mg'), 'mg'), { min: 0.75, max: 1, units: 'mg' });
	assert.equal(parseDoseRangeWithUnit('0,5 mg').min, 0.5);
	assert.equal(parseDoseRangeWithUnit('0,125 mg').min, 0.125);
	assert.equal(parseDoseRangeWithUnit('1,000 mg').min, 1000);
	assert.equal(parseDoseRangeWithUnit('1mg-2mL'), null);
	assert.equal(parseDoseRangeWithUnit('40-20mg'), null);
	assert.equal(doseInRouteUnit({ min: 1, max: 2, units: 'mL' }, 'mg'), null);
});

test('the journal, profiles and sample charts agree on units and omit reversed tiers', () => {
	const profiles = read('tripsit-profiles').entries;
	const journal = read('substance-roa');
	const samples = Object.values(read('live-sample-dose-profiles').tripsit.entries);
	for (const [slug, tier, value, unit] of [
		['25b-nboh', 'strong', '800-1000', 'ug'], ['4-ho-mpmi', 'light', '0.75-1', 'mg'],
		['doi', 'light', '0.75-1', 'mg'], ['aspirin', 'heavy', '1600', 'mg'],
		['butyrfentanyl', 'strong', '1500-3000', 'ug'], ['doip', 'light', '0.8-1.5', 'mg'],
	]) {
		const route = buildDoseChartData(profiles[slug].roas)[0];
		assert.equal(route.rows.find(row => row.tier === tier).value, value + ' ' + unit, slug);
		assert.deepEqual(samples.find(entry => entry.slug === slug).roas[0].dose, profiles[slug].roas[0].dose);
		if (slug !== 'doi') {
			const lookup = journal[slug].routes[route.routeId.toLowerCase()];
			assert.equal(lookup[tier], value);
			assert.equal(lookup.unit, unit);
		}
	}
	assert.equal(journal.hxe.routes.insufflated.light, undefined);
	assert.equal(read('psychonautwiki-profiles').entries.hxe.roas[0].dose.light, null);
	const old = { units: 'mg', light: { min: 750, max: 1, units: 'mg' }, threshold: { min: 500, max: 750, units: 'ug' } };
	validateStoredDoses({ entries: { example: { roas: [{ dose: old }] } } });
	assert.equal(old.light, null);
	assert.equal(old.threshold.max, 0.75);
});

const bundle = await build({
	stdin: { contents: "export { combinationData } from './src/lib/combinations/data'; export { combinationEntryCheck } from './src/lib/combinations/entry-check';", resolveDir: process.cwd() },
	bundle: true, format: 'esm', platform: 'browser', write: false,
});
const { combinationData, combinationEntryCheck } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const data = { search: read('substance-search'), pw: read('psychonautwiki-interactions'), tripSit: read('tripsit-combinations') };
const atoms = buildCombinationAtoms(data.search, data.pw);

test('all ambiguous noncanonical journal aliases stay unchecked, including three-way collisions', () => {
	const key = value => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
	const reserved = new Set(atoms.flatMap(a => [a.id, a.title, a.tripSitSlug, a.pwSlug].map(key)));
	const aliases = new Map();
	for (const atom of atoms) for (const alias of atom.aliases) {
		const k = key(alias);
		if (!k || reserved.has(k)) continue;
		if (!aliases.has(k)) aliases.set(k, new Set());
		aliases.get(k).add(atom.id);
	}
	const ambiguous = [...aliases].filter(([, ids]) => ids.size > 1).map(([substance]) => ({ substance }));
	assert.ok(ambiguous.some(e => e.substance === 'dex'));
	assert.ok(ambiguous.some(e => e.substance === 'base'));
	assert.ok(combinationEntryCheck.resolveEntries(ambiguous, data).every(atom => atom === null));
	const resolved = combinationEntryCheck.resolveEntries([{ substance: 'Dex', substanceSlug: 'dxm' }, { substance: 'DXM' }], data);
	assert.deepEqual(resolved.map(a => a.id), ['dxm', 'dxm']);
});

test('a failed source retries, preserves other warnings and recovers without a cache reset', async (t) => {
	const originalFetch = globalThis.fetch;
	t.after(() => { globalThis.fetch = originalFetch; combinationData.clear(); });
	let attempts = 0;
	globalThis.fetch = async url => {
		if (url === '/tripsit-combinations.json' && ++attempts <= 2) return new Response('', { status: 503 });
		return Response.json(read(url.slice(1, -5)));
	};
	const partial = await combinationData.load();
	assert.equal(attempts, 2);
	const pair = (a, b, d) => assessPair(...[a, b].map(id => atoms.find(x => x.id === id)), d.tripSit, d.pw);
	assert.equal(pairCardBadges(pair('tramadol', 'sertraline', partial))[0].label, 'TripSit unavailable');
	assert.ok(pair('dxm', 'alcohol', partial).pwInteraction);
	const recovered = await combinationData.load();
	assert.equal(pair('tramadol', 'sertraline', recovered).tripSitCombo.status, 'Dangerous');
	assert.equal(await combinationData.load(), recovered);
	const result = await combinationEntryCheck.check({ substance: 'Dex' }, []);
	assert.deepEqual(result.unchecked, ['Dex']);
	assert.equal(result.pairs.length, 0);
});

test('a logged substance warns until a few hours after its own effects end', async (t) => {
	const originalFetch = globalThis.fetch;
	t.after(() => { globalThis.fetch = originalFetch; combinationData.clear(); });
	globalThis.fetch = async url => Response.json(read(url.slice(1, -5)));
	const hours = (n) => ({ min: n, max: n, units: 'hours' });
	const timing = (onset, peak, offset) => ({ onset: hours(onset), peak: hours(peak), offset: hours(offset) });
	const at = (h) => new Date(Date.UTC(2026, 0, 1) + h * 3_600_000).toISOString();
	const taken = (substanceSlug, h, extra = {}) => ({ substance: substanceSlug, substanceSlug, time: at(h), roa: 'oral', ...extra });
	const found = async (entry, others, sameExperience = true) => (await combinationEntryCheck.check(
		entry, [{ id: 'x', entries: others }], sameExperience ? 'x' : '')).pairs.map((pair) => pair.b.id);

	// Six hours of effects: still listed three hours after they end, gone after that, in the same experience too.
	const ritalin = taken('methylphenidate', 0, { timing: timing(1, 3, 2) });
	for (const same of [true, false]) {
		assert.deepEqual(await found(taken('mdma', 8.9), [ritalin], same), ['methylphenidate']);
		assert.deepEqual(await found(taken('mdma', 9.1), [ritalin], same), []);
		assert.deepEqual(await found(taken('mdma', 16), [ritalin], same), []);
	}
	// A longer drug keeps warning for longer.
	const lsd = taken('lsd', 0, { timing: timing(1, 6, 5) });
	assert.deepEqual(await found(taken('tramadol', 14.9), [lsd]), ['lsd']);
	assert.deepEqual(await found(taken('tramadol', 15.1), [lsd]), []);
	// A redose moves the end.
	assert.deepEqual(await found(taken('mdma', 12), [ritalin, { ...ritalin, time: at(4) }]), ['methylphenidate']);
	// The source's longest total and a logged baseline both count.
	assert.deepEqual(await found(taken('mdma', 12), [{ ...ritalin, timing: { ...ritalin.timing, total: { min: 6, max: 10, units: 'hours' } } }]), ['methylphenidate']);
	assert.deepEqual(await found(taken('mdma', 8), [{ ...ritalin, liveLog: { baseline: at(4) } }]), []);
	// Unknown timing and antidepressants keep the full day.
	assert.deepEqual(await found(taken('mdma', 20), [taken('methylphenidate', 0)]), ['methylphenidate']);
	assert.deepEqual(await found(taken('mdma', 20), [taken('sertraline', 0, { timing: timing(1, 1, 1) })]), ['sertraline']);
	assert.deepEqual(await found(taken('mdma', 25), [taken('methylphenidate', 0)]), []);
	// A dose logged afterwards but taken earlier looks forward over its own duration.
	assert.deepEqual(await found(taken('methylphenidate', 0, { timing: timing(1, 3, 2) }), [taken('mdma', 8)]), ['mdma']);
	assert.deepEqual(await found(taken('methylphenidate', 0, { timing: timing(1, 3, 2) }), [taken('mdma', 10)]), []);
});
