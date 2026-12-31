import assert from 'node:assert/strict';
import test from 'node:test';
import { enrichDrugLabRecord, parseBerlin, parseSaferparty, parseTripTalksRecord } from '../scripts/live-samples-gateway.mjs';
import { normalizeLiveRecord } from '../src/lib/live-sample-utils.mjs';
import { formatSampleRecord, sampleResultReader } from '../src/lib/sample-record-format.mjs';
import { matchingSampleTags } from '../src/lib/sample-tags.mjs';

/** A stored record the way the server hands it out. */
const read = (record) => normalizeLiveRecord(formatSampleRecord({ id: `${record.sourceId}:1`, ...record }), '');
const doses = (record) => record.sampleDoses.map(({ substance, value, unit }) => `${substance} ${value} ${unit}`);

test('a Saferparty headline never ends up inside a substance', () => {
	const bobOmb = read({
		sourceId: 'saferparty', title: 'Bob-omb (2C-B with unknown substance)', detectedText: 'unknown substance) 2C-B + Unknown substance',
		detectedSubstances: ['unknown substance) 2C-B'], sampleDoses: [{ substance: '2C-B', value: 18.3, unit: 'mg' }], composition: '2C-B: 18.3 mg per Stück (5.9%) · Unknown substance',
	});
	assert.deepEqual(bobOmb.detectedSubstances, ['2C-B']);
	assert.equal(bobOmb.displaySubstance, '2C-B');
	assert.equal(bobOmb.composition, '2C-B: 18.3 mg per piece (5.9%) · Unknown substance');
	assert.deepEqual(matchingSampleTags(bobOmb), ['several', 'unidentified']);

	const mixed = read({ sourceId: 'saferparty', title: 'Trump (MDMA with 4-CMC)', detectedText: '4-CMC) MDMA + 4-CMC*HCl', detectedSubstances: ['4-CMC) MDMA', '4-CMC'], composition: 'MDMA: 120 mg per Stück · 4-CMC*HCl: 13 mg per Stück' });
	assert.deepEqual(mixed.detectedSubstances, ['MDMA', '4-CMC']);
});

test('a headline is split into the logo, what was found and what it was sold as', () => {
	const title = (text, options = { logoFirst: true }) => { const { found, sold } = sampleResultReader().readTitle(text, options); return [found.join(' + '), sold.join(' + ')]; };
	assert.deepEqual(title('Three Wise Monkeys (No speak) (MDMA)'), ['MDMA', '']);
	assert.deepEqual(title('Raubkatze with Hut (MDMA)'), ['MDMA', '']);
	assert.deepEqual(title('NASA / 2cb (2C-B)'), ['2C-B', '']);
	assert.deepEqual(title('Onlyfans ((MDMA, Caffeine, Ketamine and Amphetamine)'), ['MDMA + Caffeine + Ketamine + Amphetamine', '']);
	assert.deepEqual(title('Jigsaw (2C-B sold as MDMA)'), ['2C-B', 'MDMA']);
	assert.deepEqual(title('Black Ops (MDMA anstatt 2C-B)'), ['MDMA', '2C-B']);
	assert.deepEqual(title('Methamphetamine sold with MDMA as 4-MMC'), ['Methamphetamine + MDMA', '4-MMC']);
	assert.deepEqual(title('N-Ethylpentedrone (NEP) sold as 3-MMC'), ['N-Ethylpentedrone', '3-MMC']);
	assert.deepEqual(title('XANAX (Flualprazolam)'), ['Flualprazolam', 'Xanax']);
	for (const logo of ['Rolls Royce', 'Coca Cola', 'Dom Pérignon', 'Three Wise Monkeys "no hear"', 'Heisenberg (Walter White)']) assert.deepEqual(title(logo), ['', '']);
	const berlin = (text) => title(text, {});
	assert.deepEqual(berlin('Cocaine-Procaine- Caffeine mixture, contaminated with Tetramisole and an unknown substance, sold as Cocaine'), ['Cocaine + Procaine + Caffeine + Tetramisole + Unknown substance', 'Cocaine']);
	assert.deepEqual(berlin('Amphetamine and Caffeine (Speed), contaminated with Phenethylamine'), ['Amphetamine + Caffeine + Phenethylamine', '']);
	assert.deepEqual(berlin('LSD-Blotter, contaminated with iso-LSD'), ['LSD + iso-LSD', '']);
	assert.deepEqual(berlin('Ketamine, das als Cocaine erworben wurde'), ['Ketamine', 'Cocaine']);
	assert.deepEqual(berlin('Kristalle, without active substance, sold as Ketamine'), ['No active substance', 'Ketamine']);
	assert.deepEqual(berlin('3,4-MDPHP, contaminated with N,N-DMT'), ['3,4-MDPHP + N,N-DMT', '']);
});

test('Berlin results that ran together are separate substances with their own amount', () => {
	const record = read({
		sourceId: 'drugchecking-berlin', title: 'Amphetamine and Caffeine (Speed), contaminated with insoluble components', detectedText: 'Amphetamine-sulfate: 2.6% Caffeine: 18.3% sliche Bestandteile: amount not determined',
		detectedSubstances: ['Amphetamine: 2.6% Caffeine: 18.3% sliche Bestandteile'], sampleDoses: [{ substance: 'Amphetamine', value: 2.6, unit: '%' }, { substance: 'Caffeine', value: 18.3, unit: '%' }],
	});
	assert.deepEqual(record.detectedSubstances, ['Amphetamine', 'Caffeine']);
	assert.equal(record.detectedText, 'Amphetamine: 2.6%, Caffeine: 18.3%, Insoluble components: amount not determined');
	assert.deepEqual(doses(record), ['Amphetamine 2.6 %', 'Caffeine 18.3 %']);
	// An amount per millilitre is not an amount per piece.
	assert.deepEqual(doses(read({ sourceId: 'drugchecking-berlin', title: 'LSD-Flüssigkeit, contaminated with iso-LSD', detectedText: 'LSD-tartrate: 3.0 mg mL iso-LSD-tartrate: 0.1 mg' })), ['iso-LSD 0.1 mg']);
});

test('Drug Lab results lose the website\'s own errors, double names and remainders', () => {
	const error = 'Warning: Attempt to read property "post_title" on false in /srv/data/web/vhosts/druglab.fr/htdocs/wp-content/themes/drug-lab/single-echantillon.php on line 341';
	const ketamine = read({ sourceId: 'druglab', title: 'Ketamine, Warning', form: `poudre ${error}`, detectedText: 'Ketamine', detectedSubstances: ['Ketamine'], sampleDoses: [{ substance: `Ketamine ${error}`, value: 82, unit: '%' }], composition: `82% Ketamine ${error} 18% inert`, summary: `Drug Lab France reported Ketamine ${error}.` });
	assert.doesNotMatch(JSON.stringify(ketamine), /warning|srv\/data/iu);
	assert.deepEqual([ketamine.title, ketamine.form, doses(ketamine).join('; ')], ['Ketamine', 'poudre', 'Ketamine 82 %; inert 18 %']);
	const cocaine = read({ sourceId: 'druglab', title: 'Cocaine, Levamisole', detectedSubstances: ['Cocaine', 'Levamisole'], sampleDoses: [{ substance: 'Cocaine', value: 91, unit: '%' }, { substance: 'Lévamisole', value: 9, unit: '%' }], composition: '91% Cocaine 9% Lévamisole' });
	assert.deepEqual(doses(cocaine), ['Cocaine 91 %', 'Levamisole 9 %']);
	// The rest of the tablet is not 2C-H.
	const tablet = read({ sourceId: 'druglab', title: '2C-B, 2C-H', detectedSubstances: ['2C-B', '2C-H'], sampleDoses: [{ substance: '2C-B', value: 4, unit: '%' }, { substance: '2C-H', value: 96, unit: '%' }], composition: '4% 2C-B 96% 2C-H and others' });
	assert.deepEqual([tablet.detectedSubstances.join(), doses(tablet).join()], ['2C-B,2C-H', '2C-B 4 %']);
});

test('names in German, French and Spanish become the English name', () => {
	const names = (sourceId, list) => read({ sourceId, title: 'Test', detectedSubstances: list, detectedText: list.join(', ') }).detectedSubstances;
	assert.deepEqual(names('triptalks', ['Diacetylmorphin', 'Lidocain', 'Kreatin']), ['Diacetylmorphine', 'Lidocaine', 'Creatine']);
	assert.deepEqual(names('energycontrol', ['Tadalafilo', 'Oxicodona', 'Desconocida']), ['Tadalafil', 'Oxycodone']);
	assert.deepEqual(names('checkit', ['4-Fluoromethylphenidat (4F-MPH)']), ['4-Fluoromethylphenidate (4F-MPH)']);
});

test('reading a record twice changes nothing', () => {
	for (const record of [
		{ sourceId: 'saferparty', title: 'Hashish with Delta-8-THC', composition: 'CBD: 4.5% · Freies THC: 28.7% · THC: 34.1% · Delta-8-THC', sampleDoses: [{ substance: 'CBD', value: 4.5, unit: '%' }, { substance: 'Freies THC', value: 28.7, unit: '%' }, { substance: 'THC', value: 34.1, unit: '%' }] },
		{ sourceId: 'drugchecking-berlin', title: '4-MMC (Mephedrone), contaminated with 4-CMC (Clephedrone), sold as 3-MMC', detectedText: '4-MMC-hydrochloride: 56.6% 4-CMC-hydrochloride: 0.6%' },
		{ sourceId: 'triptalks', title: '4-CMC', claimedText: '4-MMC (Mephedrone)', detectedText: '4-CMC: 875 mg/g, 4-CMC: 944 mg/g', sampleDoses: [{ substance: '4-CMC', value: 875, unit: 'mg/g' }, { substance: '4-CMC', value: 944, unit: 'mg/g' }] },
	]) {
		const once = read(record), twice = read(once), pick = (value) => [value.title, value.detectedText, value.detectedSubstances, value.claimedSubstances, value.sampleDoses, value.composition];
		assert.deepEqual(pick(twice), pick(once));
	}
});

test('new imports are read the same way', () => {
	const [archive] = parseSaferparty('<a class="substance-link" href="/warnungen/trump"><div class="card-title">Trump (MDMA mit 4-CMC)</div><div class="warnungen--test">4.12.2025 / Zürich</div></a>');
	assert.equal(archive.detectedText, 'MDMA, 4-CMC');
	const [berlin] = parseBerlin('<div id="w1" class="uk-modal"><h1>Speed, verunreinigt mit unlöslichen Bestandteilen</h1><h3>Wirkstoffe</h3><p>Amphetamin-sulfat: 2,6 %</p><p>Unlösliche Bestandteile: ohne Mengenbestimmung</p><p>Abgabe der Probe: 4. Dezember 2025</p></div>');
	assert.deepEqual(read(berlin).detectedSubstances, ['Amphetamine']);
	assert.match(read(berlin).detectedText, /^Amphetamine: 2\.6%, Insoluble components/);
	const tablets = parseTripTalksRecord('<main><h1>XTC - Netflix</h1><div itemprop="articleBody">Zwei Tabletten als Ecstasy zur Analyse abgegeben. Tatsächlicher Inhaltsstoff: MDMA*HCl (Tab.1): 223,2 mg MDMA*HCl (Tab.2): 209,8 mg Logo: Netflix</div></main>', 'https://triptalks.at/warnungen/graz/detailansicht/news/94149-xtc-netflix/');
	assert.deepEqual([read(tablets).detectedSubstances, doses(read(tablets))], [['MDMA'], ['MDMA 223.2 mg', 'MDMA 209.8 mg']]);
	const page = '<main><h1>Cocaïne</h1><p>Acheté comme Cocaïne</p><p>Composition 90% Cocaïne <br /><b>Warning</b>: Undefined array key 6 in <b>/srv/data/web/single.php</b> on line <b>318</b><br /> 10% inert</p></main>';
	const drugLab = enrichDrugLabRecord(page, { id: 'druglab:1', sourceId: 'druglab', title: 'Cocaine', sourceUrl: 'https://www.druglab.fr/echantillon/1/' }, '');
	assert.doesNotMatch(JSON.stringify(drugLab), /srv\/data|Undefined array/u);
});

test('German headlines become English without changing what is read from them', () => {
	const headline = (sourceId, title) => { const record = read({ sourceId, title }); return [record.title, record.detectedSubstances.join(' + '), record.claimedSubstances.join(' + ')]; };
	assert.deepEqual(headline('saferparty', '2CB (2C-B with 2C-H and unb. Substanz)'), ['2CB (2C-B with 2C-H and unknown substance)', '2C-B + 2C-H', '']);
	assert.deepEqual(headline('saferparty', 'Raubkatze with Hut (MDMA)'), ['Big cat with hat (MDMA)', 'MDMA', '']);
	assert.deepEqual(headline('saferparty', '2C-B als MDMA verkauft'), ['2C-B sold as MDMA', '2C-B', 'MDMA']);
	assert.deepEqual(headline('drugchecking-berlin', 'Ketamine, das als Cocaine erworben wurde'), ['Ketamine, sold as Cocaine', 'Ketamine', 'Cocaine']);
	assert.deepEqual(headline('drugchecking-berlin', 'lila Flüssigkeit, sold as Purple Drank (Lean)'), ['Purple liquid, sold as Purple Drank (Lean)', '', 'Purple Drank']);
	assert.deepEqual(headline('drugchecking-berlin', 'Heroin powder, complex mixture, extrem hoher Diamorphine-Gehalt and hoher Noscapine-Gehalt')[1], 'Heroin');
	assert.equal(headline('saferparty', 'Rolls Royce (MDMA)')[0], 'Rolls Royce (MDMA)');
});
