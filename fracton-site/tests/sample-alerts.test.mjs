import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { sampleAlert, sampleAlertFeed, sampleSwaps, STRONG, sampleDanger } from '../src/lib/sample-alerts.mjs';

const result = (claimed, detected, extra = {}) => ({
	sourceId: 'energycontrol', claimedSubstances: claimed, detectedSubstances: detected, detectedText: detected.join(', '), ...extra,
});

test('a deadly substance in something else is a dangerous alert', () => {
	assert.equal(sampleAlert(result(['MDMA'], ['PMMA'])).label, 'PMMA sold as MDMA');
	assert.equal(sampleAlert(result([], ['MDMA', 'PMMA'])).label, 'PMMA found with MDMA');
	assert.equal(sampleAlert(result(['Oxycodone'], ['Protonitazene'])).level, 'danger');
	assert.equal(sampleAlert(result(['Benzodiazepin (Alprazolam)'], ['Medetomidin'])).label, 'Medetomidine sold as Alprazolam');
	assert.equal(sampleAlert(result([], ['synthetic cannabinoid CBDA', 'CBD'])).label, 'Synthetic cannabinoids found with CBD');
	assert.equal(sampleAlert(result([], ['CBD', '5F-ADB'])).label, '5F-ADB found with CBD');
});

test('heroin by-products and a substance sold as itself are not alerts', () => {
	assert.equal(sampleAlert(result(['Heroin'], ['Heroin', '6-Monoacetylmorphine', 'Noscapine'])), null);
	assert.equal(sampleAlert(result(['Fentanyl'], ['Fentanyl'])), null);
	assert.equal(sampleAlert(result(['3-MMC'], ['4-CMC'])), null);
});

test('everything on the Trimbos list is an alert, with the contents when they are known', () => {
	const trimbos = (claimed, detected, title) => sampleAlert(result(claimed, detected, { sourceId: 'trimbos', title }));
	assert.deepEqual(trimbos([], [], '007'), { level: 'danger', label: '“007” pill', text: 'Official Dutch warning. See the original warning for what is in it.' });
	assert.match(trimbos(['PMMA'], ['PMMA'], 'Gorilla').text, /More toxic than MDMA/);
	assert.equal(trimbos(['MDMA'], ['MDMA', '3-CMC'], 'Roze Farao').label, '“Roze Farao” pill with 3-CMC');
});

test('very strong looks at the amount in one pill or blotter only', () => {
	const dose = (substance, value, unit, form) => sampleAlert(result([substance], [substance], { form, sampleDoses: [{ substance, value, unit }] }));
	assert.equal(dose('MDMA', 274.6, 'mg', 'tablet').label, 'MDMA pill with 275 mg');
	assert.equal(dose('MDMA', 249, 'mg', 'tablet'), null);
	assert.equal(dose('MDMA', 840, 'mg/g', 'tablet'), null);
	assert.equal(dose('MDMA', 300, 'mg', 'crystals'), null);
	assert.equal(dose('LSD', 260, 'ug', 'buvard').label, 'LSD blotter with 260 µg');
});

test('the common doses in the cards match the dose data', async () => {
	const profiles = JSON.stringify(JSON.parse(await readFile(new URL('../public/live-sample-dose-profiles.json', import.meta.url), 'utf8')));
	for (const { slug, route, common: [min, max] } of STRONG) {
		const entry = profiles.slice(profiles.indexOf(`"pwSlug":"${slug}"`));
		assert.ok(entry.slice(entry.indexOf(`"name":"${route}"`)).match(/"common":\{[^}]*\}/)[0].includes(`"min":${min},"max":${max}`), slug);
	}
});

test('swaps need enough results from more than one laboratory and join different names', () => {
	const swap = (sourceId, claimed, detected) => result([claimed], [detected], { sourceId });
	const records = [...Array(5).fill(swap('druglab', '4-MMC', '4-CMC')), ...Array(4).fill(swap('energycontrol', 'Mephedrone', 'Clephedrone')),
		...Array(20).fill(swap('druglab', '2-MMC', '4-CMC')), ...Array(20).fill(swap('druglab', 'MDMA', 'MDMA'))];
	assert.deepEqual(sampleSwaps(records), [{ name: '4-MMC', count: 9, found: [{ name: '4-CMC', count: 9 }] }]);
});

test('the server list keeps recent alerts, newest first, with countries and swaps', () => {
	const now = new Date('2026-12-24T12:00:00Z');
	const pmma = (date, sourceId) => result(['MDMA'], ['PMMA'], { date, sourceId });
	const records = [pmma('2026-09-24', 'druglab'), pmma('2026-11-01', 'druglab'), pmma('2026-12-01', 'energycontrol'), result(['MDMA'], ['MDMA'], { date: '2026-12-02', sourceId: 'saferparty' }),
		...Array(8).fill(pmma('2026-12-01', 'druglab'))];
	const feed = sampleAlertFeed(records, ({ sourceId }) => ({ key: sourceId, label: sourceId }), now);
	assert.equal(feed.alerts.length, 10);
	assert.equal(feed.alerts[0].alert.label, 'PMMA sold as MDMA');
	assert.equal(feed.alerts.at(-1).record.date, '2026-11-01');
	assert.deepEqual(feed.countries.map(({ key }) => key), ['druglab', 'energycontrol', 'saferparty']);
	assert.deepEqual(Object.keys(feed.swaps), ['']);
});

test('does not call a Trimbos listing without a Red Alert an official warning', () => {
	const record = { sourceId: 'trimbos', title: 'Gorilla', claimedSubstances: ['MDMA'], claimedText: 'MDMA', detectedSubstances: ['PMMA'], detectedText: 'PMMA' };
	assert.match(sampleAlert(record).text, /^Official Dutch warning\./);
	const listed = sampleAlert({ ...record, description: 'Trimbos gave no Red Alert for this tablet, because…' });
	assert.equal(listed.level, 'danger');
	assert.match(listed.text, /^Listed by Trimbos, no Red Alert\. Sold as MDMA\. More toxic/);
});

test('an opened sample warns about a deadly substance, whatever it was sold as', () => {
	const pmma = sampleDanger(result(['2C-B'], ['PMMA'], { sampleDoses: [{ substance: 'PMMA', value: 100, unit: 'mg' }] }));
	assert.equal(pmma.label, 'PMMA is dangerous');
	assert.match(pmma.text, /More toxic than MDMA.*“common”.*doesn’t mean it’s safe/);
	assert.doesNotMatch(sampleDanger(result(['Heroin'], ['Xylazine'])).text, /common/);
	assert.equal(sampleDanger(result(['Fentanyl'], ['Fentanyl'])).label, 'Fentanyl is dangerous');
	assert.equal(sampleDanger(result(['MDMA'], ['MDMA', 'Caffeine'])), null);
	assert.equal(sampleDanger(result(['MDMA'], ['Butilona (bk-MDMB)'])), null);
});
