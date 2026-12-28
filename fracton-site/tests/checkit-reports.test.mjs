import test from 'node:test';
import assert from 'node:assert/strict';
import { checkitRecords, checkitReportKey, englishClaim, englishName, parseCheckitPages, readContents, splitTablets, withoutRepeats } from '../scripts/checkit-reports.mjs';
import { sampleAlert } from '../src/lib/sample-alerts.mjs';

const text = (value, x, y) => ({ text: value, x, y, width: value.length * 5 });
const photo = (name, x, y) => ({ name, pixels: 1, x, y, width: 90, height: 90 });
const card = (top, lines) => lines.map((line, index) => text(line, 320, top - index * 14));

const report = (pages, options = {}) => checkitRecords({
	pages,
	documentUrl: 'https://checkit.wien/wp-content/uploads/2026/12/checkit_Warnungen_2026_KW49.pdf',
	sourceUrl: 'https://checkit.wien/aktuelle-warnungen-kw-49-2026/',
	date: '2026-12-02',
	sourceLabel: 'checkit! Vienna',
	photoUrl: (page, image) => `pdf#${page}-${image.name}`,
	...options,
});

test('reads amounts, purities and names that carry no amount', () => {
	const found = readContents('Koffein (489 mg/g) + Amphetamin (5 mg/g) + 1-PEA');
	assert.deepEqual(found.map(({ name }) => name), ['Koffein', 'Amphetamin', '1-PEA']);
	assert.deepEqual(found.slice(0, 2).map(({ value, unit }) => `${value}${unit}`), ['48.9%', '0.5%']);
	assert.equal(Number.isFinite(found[2].value), false);
	assert.equal(splitTablets('MDMA (102 mg) + 4-CMC (25 mg)').length, 1);
});

test('writes German substance names and claims in English', () => {
	assert.equal(englishName('Kokain'), 'Cocaine');
	assert.equal(englishName('Koffein'), 'Caffeine');
	assert.equal(englishName('Amphetamin'), 'Amphetamine');
	assert.equal(englishName('Levamisol'), 'Levamisole');
	assert.equal(englishName('Diacetylmorphin'), 'Heroin');
	assert.equal(englishName('Pregabalin'), 'Pregabalin');
	assert.equal(englishName('N-Ethylpentedron'), 'NEP');
	assert.equal(englishClaim('Unbekannt'), '');
	assert.equal(englishClaim('4-MMC (Mephedron)'), '4-MMC');
	assert.equal(englishClaim('Cannabis (Kraut)'), 'Cannabis');
});

test('gives each pill on a page its own claim, contents and photo', () => {
	const { records } = report([{
		page: 1,
		items: [
			text('Als 2C-B zur Analyse abgegeben', 60, 725),
			...card(690, ['Logo: Redbull', 'Rückseite: Redbull', 'Farbe: rosa', 'Gewicht: 485 mg', 'Inhaltsstoff: PMMA (100 mg)']),
			...card(500, ['Logo: Totenkopf', 'Rückseite: Bruchrille', 'Farbe: grau', 'Gewicht: 450 mg', 'Inhaltsstoff: 2C-B (28 mg)']),
		],
		images: [photo('a', 60, 620), photo('b', 60, 420)],
	}]);
	assert.deepEqual(records.map(({ title }) => title), ['Redbull', 'Skull']);
	assert.deepEqual(records.map(({ claimedText }) => claimedText), ['2C-B', '2C-B']);
	assert.deepEqual(records.map(({ detectedText }) => detectedText), ['PMMA: 100 mg', '2C-B: 28 mg']);
	assert.deepEqual(records.map(({ imageSources }) => imageSources), [['pdf#1-a'], ['pdf#1-b']]);
	assert.equal(records[0].form, 'tablet');
	assert.match(records[0].description, /Colour: pink\./);
	assert.match(records[1].description, /Back: score line\./);
	assert.equal(sampleAlert(records[0]).level, 'danger');
	assert.equal(new Set(records.map(({ id }) => id)).size, 2);
});

test('skips a result it cannot read instead of guessing', () => {
	const { records, skipped } = report([{
		page: 1,
		items: [
			text('Als Ecstasy zur Analyse abgegeben', 60, 725),
			...card(690, ['Logo: Eule', 'Gewicht: 400 mg', 'Inhaltsstoff: (175 mg/g)']),
		],
		images: [],
	}]);
	assert.equal(records.length, 0);
	assert.equal(skipped.length, 1);
});

test('names a report after its file, so known reports can be skipped', () => {
	assert.equal(checkitReportKey('https://checkit.wien/wp-content/uploads/2026/12/checkit_Warnungen_2026_KW51.pdf'), 'checkit_Warnungen_2026_KW51');
	assert.equal(checkitReportKey('https://checkit.wien/wp-content/uploads/2026/08/checkit_Warnungen_2026_PMMA_dt.pdf'), '2026-08_checkit_Warnungen_2026_PMMA_dt');
	assert.deepEqual(parseCheckitPages([{ page: 1, items: [], images: [] }]), []);
});

test('keeps a pill that only a special warning has, and drops one that both have', () => {
	const pill = (weight, amount, top) => card(top, ['Logo: Redbull', 'Farbe: lila', `Gewicht: ${weight} mg`, `Inhaltsstoff: ${amount} mg PMMA`]);
	const regular = report([{ page: 1, items: [text('Als Ecstasy zur Analyse abgegeben', 60, 725), ...pill(487, 59, 690)], images: [] }], { date: '2026-07-31' });
	const special = report([{ page: 1, items: [text('checkit! hat in zwei als Ecstasy abgegebenen Tabletten PMMA identifiziert.', 60, 725), ...pill(417, 56, 690), ...pill(487, 59, 500)], images: [] }], {
		date: '2026-08-05',
		documentUrl: 'https://checkit.wien/wp-content/uploads/2026/08/checkit_Warnungen_2026_PMMA_dt.pdf',
	});
	assert.deepEqual(special.records.map(({ claimedText }) => claimedText), ['Ecstasy', 'Ecstasy']);
	assert.deepEqual(withoutRepeats([...special.records, ...regular.records]).map(({ date, detectedText }) => `${date} ${detectedText}`), ['2026-07-31 PMMA: 59 mg', '2026-08-05 PMMA: 56 mg']);
});
