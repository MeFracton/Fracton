import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { topicPath, topicSlug } from '../src/lib/client/sample-alert-feed.js';
import { alertVisit, groupSampleAlerts, sampleAlert, sampleAlertFeed, sampleDesign, sampleSwaps, STRONG, sampleDanger, sampleNotice } from '../src/lib/sample-alerts.mjs';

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

test('red is only for what can kill in a normal amount, the same for every lab', () => {
	const level = (claimed, detected, extra) => { const { level: colour, topic } = sampleAlert(result(claimed, detected, extra)); return [colour, topic]; };
	assert.deepEqual(level(['MDMA'], ['MDPV']), ['danger', 'MDPV, α-PVP and similar']);
	assert.deepEqual(level(['Ketamine'], ['Methadone']), ['danger', 'Unexpected opioids']);
	assert.deepEqual(level(['Heroin'], ['Heroin', 'Bromazolam']), ['danger', 'Opioids with a benzo in them']);
	assert.deepEqual(level(['4-MMC'], ['4-CMC / Clephedrone']), ['different', '4-CMC and 3-CMC']);
	assert.deepEqual(level(['MDMA'], ['3-CMC'], { sourceId: 'trimbos', title: 'Fanta' }), ['different', '4-CMC and 3-CMC']);
	assert.deepEqual(level(['3-MMC'], ['N-Ethylpentedrone']), ['different', 'NEP']);
	assert.deepEqual(level(['MDMA'], ['Ketamine']), ['different', 'Other swaps']);
	for (const [claimed, found] of [['MDMA', 'Caffeine'], ['GHB', 'GBL'], ['MMC', '4-MMC'], ['Oxycodone', 'Oxycodone'], ['4-CMC', 'Clephedrone']]) assert.equal(sampleAlert(result([claimed], [found])), null, found);
	assert.equal(sampleNotice(result(['MDMA'], ['MDMA', '4-CMC'])).label, '4-CMC in it too');
	assert.equal(sampleNotice(result(['4-MMC'], ['4-MMC', 'NEP'], { sampleDoses: [{ substance: '4-MMC', value: 6.5, unit: '%' }, { substance: 'NEP', value: 91.9, unit: '%' }] })).label, 'More NEP than 4-MMC');
	assert.equal(sampleNotice(result(['MDMA'], ['PMMA', '4-CMC'])), null);
});

test('a fake or unexpected benzo is a yellow alert, a known one sold as itself is none', () => {
	const fake = sampleAlert(result(['Xanax'], ['Flualprazolam']));
	assert.deepEqual([fake.level, fake.label, fake.topic, fake.detail], ['different', 'Flualprazolam sold as Xanax', 'Unexpected benzos', 'Flualprazolam, sold as Xanax']);
	assert.equal(sampleAlert(result(['Xanax (Alprazolam)'], ['N-Desalkylflurazepam'])).level, 'different');
	assert.equal(sampleAlert(result(['Oxycodone'], ['Diazepam'])).label, 'Diazepam sold as Oxycodone');
	for (const [claimed, found] of [[['Xanax'], ['Alprazolam']], [['Alprazolam'], ['Alprazolam', 'Docusate']], [['Bromazolam'], ['Bromazolam']], [[], ['Bromazolam']], [['Valium'], ['Diazepam']]]) assert.equal(sampleAlert(result(claimed, found)), null);
	const dose = (value) => result(['Xanax'], ['Flualprazolam'], { form: 'tablet', sampleDoses: [{ substance: 'Flualprazolam', value, unit: 'mg' }] });
	assert.equal(sampleDanger(dose(0.5)), null);
	assert.equal(sampleAlert(dose(0.5)).detail, 'Flualprazolam 0.5 mg, sold as Xanax');
	assert.equal(sampleNotice(dose(0.5)).label, 'Flualprazolam, not Xanax');
	assert.equal(sampleAlert(dose(2)).topic, 'Benzo pills with a very high dose');
	assert.equal(sampleDanger(result(['Flualprazolam'], ['Flualprazolam'])), null);
	assert.equal(sampleDanger(result(['Xanax'], ['Alprazolam'])), null);
});

test('an alert says which pill it is, and only when the title names a design', () => {
	const design = (title, form = 'tablet') => sampleDesign(result(['MDMA'], ['MDMA'], { title, form }));
	assert.deepEqual(['The Punisher (MDMA)', 'Marvel - Thanos', '007'].map((title) => design(title)), ['The Punisher', 'Marvel - Thanos', '007']);
	assert.deepEqual(['MDMA 264 mg', 'No logo (MDMA)', '2', 'MDMA, Caffeine', 'Unidentified tablet', 'MDMA'].map((title) => design(title)), ['', '', '', '', '', '']);
	assert.equal(design('Hashish with synthetic cannabinoid', 'cannabis'), '');
	const strong = sampleAlert(result(['MDMA'], ['MDMA'], { title: 'The Punisher (MDMA)', form: 'pills (MDMA)', sampleDoses: [{ substance: 'MDMA', value: 309, unit: 'mg' }] }));
	assert.deepEqual([strong.label, strong.name, strong.detail, strong.topic], ['“The Punisher” MDMA pill with 309 mg', '“The Punisher”', '309 mg', 'MDMA pills']);
	assert.equal(sampleAlert(result(['Paper'], ['5F-ADB'])).label, '5F-ADB found on paper');
});

test('alerts about the same danger are one group', () => {
	const entries = [result(['MDMA'], ['PMMA']), result(['Xanax'], ['Flualprazolam']), result(['2C-B'], ['PMMA'])].map((record) => ({ record, alert: sampleAlert(record) }));
	assert.deepEqual(groupSampleAlerts(entries).map((group) => [group.topic, group.entries.length]), [['PMMA', 2], ['Unexpected benzos', 1]]);
	assert.deepEqual(groupSampleAlerts([{ alert: { label: 'PMMA found', text: 'Toxic.' }, record: {} }]).map(({ topic, about }) => [topic, about]), [['PMMA found', 'Toxic.']]);
});

test('new alerts stay marked during a visit and never on the first one', () => {
	const hour = 3_600_000, first = alertVisit(null, ['a', 'b'], 0);
	assert.deepEqual([...first.fresh], []);
	const second = alertVisit(first.saved, ['c', 'a', 'b'], 2 * hour);
	assert.deepEqual([...second.fresh], ['c']);
	assert.deepEqual([...alertVisit(second.saved, ['c', 'a', 'b'], 2.5 * hour).fresh], ['c']);
	assert.deepEqual([...alertVisit(second.saved, ['c', 'a', 'b'], 9 * hour).fresh], []);
});

test('heroin by-products and a substance sold as itself are not alerts', () => {
	assert.equal(sampleAlert(result(['Heroin'], ['Heroin', '6-Monoacetylmorphine', 'Noscapine'])), null);
	assert.equal(sampleAlert(result(['Fentanyl'], ['Fentanyl'])), null);
});

test('everything on the Trimbos list is an alert, with the contents when they are known', () => {
	const trimbos = (claimed, detected, title) => sampleAlert(result(claimed, detected, { sourceId: 'trimbos', title }));
	const { level, label, text, name, topic } = trimbos([], [], '007');
	assert.deepEqual({ level, label, text, name, topic }, { level: 'danger', label: '“007” pill', text: 'Official Dutch warning. See the original warning for what is in it.', name: '“007”', topic: 'Other pill warnings' });
	assert.equal(trimbos(['MDMA'], ['PMMA'], 'Round tablet without a logo').label, 'Round tablet without a logo with PMMA');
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
	assert.match(pmma.text, /More toxic than MDMA.*“common” for it have killed/);
	assert.doesNotMatch(sampleDanger(result(['Heroin'], ['Xylazine'])).text, /common/);
	assert.equal(sampleDanger(result(['Fentanyl'], ['Fentanyl'])).label, 'Fentanyl is dangerous');
	assert.equal(sampleDanger(result(['MDMA'], ['MDMA', 'Caffeine'])), null);
	assert.equal(sampleDanger(result(['MDMA'], ['Butilona (bk-MDMB)'])), null);
});

test('every danger has an address of its own', () => {
	assert.equal(topicSlug('MDPV, α-PVP and similar'), 'mdpv-alpha-pvp-and-similar');
	assert.equal(topicPath('PMMA'), '/samples/alerts/?topic=pmma');
	assert.equal(topicPath('4-CMC and 3-CMC', 'new zealand'), '/samples/alerts/?topic=4-cmc-and-3-cmc&country=new+zealand');
});
