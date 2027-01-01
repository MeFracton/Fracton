import test from 'node:test';
import assert from 'node:assert/strict';
import { nameNewPills } from '../scripts/pill-naming.mjs';
import { sortNewPills } from '../scripts/pill-sorting.mjs';
import { coloursOfTones, pillColours } from '../src/lib/pill-colours.mjs';
import { PILL_DESIGN_CODES, UNCLEAR_PILLS } from '../src/lib/pill-design-codes.mjs';
import { sampleShareCode } from '../src/lib/live-sample-utils.mjs';
import { withPillLook } from '../src/lib/pill-looks.mjs';
import { logoInTitle, logoOf, pillNameFor } from '../src/lib/pill-names.mjs';
import { PHOTO_NAMES } from '../src/lib/pill-photo-names.mjs';
import { sharesLogo } from '../src/lib/pill-vision.mjs';
import { makePillList, makePillPage, pillDesign } from '../src/lib/sample-pills.mjs';

const NOW = Date.parse('2026-12-30T00:00:00Z');
let id = 0;
const pill = (logo, mg, { date = '2026-11-01', found = 'MDMA', sourceId = 'energycontrol', location = 'Barcelona, Spain', ...rest } = {}) => ({
	id: `${sourceId}:${++id}`, sourceId, date, title: `${logo} (${found})`, form: 'Pill', location,
	detectedSubstances: found.split(' + '), detectedText: found, claimedSubstances: ['MDMA'],
	sampleDoses: mg === null ? [] : [{ value: mg, unit: 'mg', substance: 'MDMA' }], ...rest,
});

test('spellings and languages of one logo are one design', () => {
	for (const [reported, name] of [['The Punisher', 'Punisher'], ['Punsiher', 'Punisher'], ['Blue Punisher', 'Punisher'], ['Redbull/broken piece back Red Bull', 'Red Bull'], ['Faraón', 'Pharaoh'], ['Pink Pharaoh', 'Pharaoh'], ['Phillip Plein', 'Philipp Plein'], ['Masserati', 'Maserati'], ['La casa del papel', 'La Casa de Papel'], ['Calavera', 'My Brand / Skull'], ['Dagobert Dollar', 'Dagobert Duck'], ['Eule / Panama', 'Owl / Panama']]) {
		assert.equal(pillNameFor(reported)?.name, name, reported);
	}
	// A colour that belongs to the name stays, and a plain skull is not a Punisher.
	assert.equal(pillNameFor('Pink Panther').name, 'Pink Panther');
	assert.notEqual(pillNameFor('Skull').slug, pillNameFor('Punisher').slug);
});

test('the logo is found in what labs put around it', () => {
	for (const [title, name] of [['NASA / 2cb (2C-B)', 'NASA'], ['Punisher, MDMA contaminated with Caffeine', 'Punisher'], ['XTC (Punisher)', 'Punisher'], ['Kim Jong Un / K-J-U NL', 'Kim Jong Un'], ['Pop Smoke / 300 mg', 'Pop Smoke']]) assert.equal(logoInTitle(title)?.name, name, title);
	for (const title of ['Unidentified tablet', 'Sin logo', '" (No usar)', '2CB (2C-B)', 'MDMA + Caffeine']) assert.equal(logoInTitle(title), null, title);
	// Triptalks and Berlin don't say it is a pill; an amount per pill does.
	assert.equal(pillDesign({ ...pill('Dagobert Duck', 269, { sourceId: 'triptalks' }), form: '', sampleDose: 269, sampleDoseUnit: 'mg' })?.slug, 'dagobert-duck');
});

test('a logo read from the photo goes before the title', () => {
	const codes = Object.values(PHOTO_NAMES).flatMap((list) => list.split(' '));
	assert.equal(new Set(codes).size, codes.length, 'one name per pill');
	for (const code of codes) assert.match(code, /^[a-z0-9]{6,20}$/);
	const [code] = PHOTO_NAMES['Owl / Panama'].split(' ');
	assert.equal(logoOf(code, 'Unidentified tablet').slug, pillNameFor('Eule / Panama').slug);
	assert.equal(logoOf('nope', 'Unidentified tablet'), null);
	// The same page as the name a lab writes.
	for (const name of Object.keys(PHOTO_NAMES)) assert.equal(logoOf(PHOTO_NAMES[name].split(' ')[0], '').slug, name === 'XTC' || /^2/.test(name) ? logoOf(PHOTO_NAMES[name].split(' ')[0], '').slug : pillNameFor(name).slug, name);
});

test('a pill without a name gets the one its photo shows, and a plain one does not', () => {
	// A star with five points, and an oval.
	const seen = (radius, title, id, source = 'Energy Control') => ({ id, title, source, date: '2026-12-29', views: [{ vector: Uint8Array.from({ length: 51 + 336 }, (_, i) => (i < 3 ? 90 : i < 51 ? Math.round(radius((i - 3) / 48 * 2 * Math.PI)) : 128 + (i % 14 < 5 ? 60 : -30))) }] });
	const star = (angle) => 110 + 30 * Math.cos(5 * angle);
	const oval = (angle) => 112 * Math.sqrt(1.6) / Math.hypot(Math.cos(angle), 1.6 * Math.sin(angle));
	const named = [...Array.from({ length: 14 }, (_, i) => seen(star, 'Pop Smoke (MDMA)', `star${i}`)), ...Array.from({ length: 14 }, (_, i) => seen(oval, i % 2 ? 'Maserati' : 'Batman', `oval${i}`))];
	const found = nameNewPills([...named, seen(star, 'MDMA 256 mg', 'newstar', 'Drug Lab France'), seen(star, 'Kein Logo (MDMA)', 'nologo'), seen(oval, 'MDMA', 'newoval', 'Drug Lab France')]);
	assert.deepEqual(found, { newstar: 'Pop Smoke', nologo: '', newoval: '' });
	const sample = { ...pill('', 256, { sourceId: 'druglab' }), title: 'MDMA 256 mg' };
	assert.equal(pillDesign(sample), null);
	assert.equal(pillDesign(withPillLook(sample, { names: { [sampleShareCode(sample.id)]: 'Pop Smoke' } })).slug, 'pop-smoke');
});

test('two plain pills of the same shape do not share a logo', () => {
	const pillWith = (relief) => ({ vector: Uint8Array.from({ length: 51 + 336 }, (_, i) => (i < 3 ? 150 : i < 51 ? 112 : 128 + relief(i))) });
	const logo = (i) => (i % 14 < 5 ? 60 : -30) * (i < 200 ? 1 : 0);
	const other = (i) => ((i * 7919) % 61) - 30;
	const source = { views: [pillWith(logo)] };
	assert.equal(sharesLogo(source, { score: 18, record: { views: [pillWith(logo)] } }), true);
	assert.equal(sharesLogo(source, { score: 18, record: { views: [pillWith(other)] } }), false);
});

test('what is not a logo gets no page', () => {
	for (const reported of ['Otros', 'Other', 'Polvo', 'No active substance', 'White pill', 'broken piece', '', null]) assert.equal(pillNameFor(reported), null, String(reported));
	assert.equal(pillDesign({ ...pill('Punisher', 100), form: 'Powder' }), null);
});

test('slugs are safe in an address and each belongs to one design', () => {
	const records = ['The Punisher', 'M&MS', 'Hermès Paris', 'Billete 500€', '69 / Tekashi'].map((logo) => pill(logo, 100));
	const list = makePillList(records, NOW);
	assert.equal(new Set(list.map(({ slug }) => slug)).size, list.length);
	for (const { slug } of list) assert.match(slug, /^[a-z0-9-]{1,60}$/);
});

test('the list gives the average of now, not years ago', () => {
	const records = [pill('Punisher', 150), pill('The Punisher', 160), pill('Punisher', 200), pill('Punisher', 40, { date: '2015-01-01' }), pill('Rolex', 90)];
	const [punisher, rolex] = makePillList(records, NOW);
	assert.deepEqual([punisher.name, punisher.results, punisher.usual, punisher.low, punisher.high, punisher.substance], ['Punisher', 4, 170, 150, 200, 'MDMA']);
	assert.deepEqual([rolex.usual, rolex.low, rolex.high], [90, 90, 90]);
});

test('the list gives how many contained only the usual substance', () => {
	const found = (what) => pill('Rolex', null, { found: what });
	const [rolex] = makePillList([pill('Rolex', 100), pill('Rolex', 120), found('MDMA + Caffeine'), found('PMMA')], NOW);
	assert.deepEqual([rolex.main, rolex.only, rolex.identified, rolex.lastYear], ['MDMA', 2, 4, true]);
	// Of the last year, unless that is too few to say something.
	const old = [pill('Heart', 100, { date: '2020-01-01' }), pill('Heart', 100, { date: '2020-02-01' })];
	const recent = [pill('Heart', 100), pill('Heart', null, { found: 'PMMA' })];
	const shareOf = (records) => { const [{ only, identified, lastYear }] = makePillList(records, NOW); return [only, identified, lastYear]; };
	assert.deepEqual(shareOf([...recent, ...old]), [3, 4, false]);
	assert.deepEqual(shareOf([pill('Heart', 100), ...recent, ...old]), [2, 3, true]);
});

test('too few recent results: all of them count', () => {
	const [design] = makePillList([pill('Rolex', 100), pill('Rolex', 200, { date: '2019-01-01' }), pill('Rolex', 300, { date: '2018-01-01' })], NOW);
	assert.equal(design.usual, 200);
	assert.equal(makePillPage([pill('Rolex', 100)], 'rolex', NOW).recent, false);
});

test('a page has every result, with contents counted whatever their order', () => {
	const records = [pill('Skull', 150), pill('Calavera', null, { found: 'Caffeine + Amphetamine' }), pill('Calavera', null, { found: 'Amphetamine + Caffeine' }), pill('Rolex', 90)];
	const page = makePillPage(records, 'my-brand-skull', NOW);
	assert.equal(page.results.length, 3);
	assert.equal(page.contents.reduce((sum, { count }) => sum + count, 0), 3);
	assert.equal(page.contents[0].count, 2);
	assert.equal(makePillPage([pill('Skull', 80, { found: 'Caffeine + MDMA' })], 'my-brand-skull', NOW).contents[0].name, 'MDMA + Caffeine');
	assert.deepEqual([...page.also].sort(), ['Calavera', 'Skull']);
	assert.equal('mg' in page.results[1], false, 'an amount nobody measured is not 0');
	assert.equal(page.results[0].country, 'Spain');
});

test('dangerous finds carry their warning', () => {
	const page = makePillPage([pill('Superman', null, { found: 'PMMA' }), pill('Superman', 100)], 'superman', NOW);
	assert.match(page.results[0].danger, /PMMA/);
	assert.match(page.results[0].about, /overheating/);
	// That sentence belongs to the sample sheet, where the label is.
	const measured = makePillPage([pill('Superman', null, { found: 'PMMA', sampleDoses: [{ value: 170, unit: 'mg', substance: 'PMMA' }] })], 'superman', NOW);
	assert.doesNotMatch(measured.results[0].about, /below/);
	assert.equal(page.results[1].danger, undefined);
	const [swapped] = makePillPage([pill('Superman', null, { found: '4-CMC' }), pill('Superman', 100)], 'superman', NOW).results;
	assert.deepEqual([swapped.danger, swapped.notice], [undefined, '4-CMC']);
});

test('the name is the spelling labs use most', () => {
	const records = [pill('SoundCloud', 150), pill('Soundcloud', 160), pill('Soundcloud', 170)];
	assert.deepEqual(makePillList(records, NOW).map(({ name, results }) => [name, results]), [['Soundcloud', 3]]);
	assert.equal(makePillPage(records, 'soundcloud', NOW).name, 'Soundcloud');
});

test('the list has a second photo from another lab', () => {
	const pictured = (sourceId, name) => pill('Heart', 90, { sourceId, imageType: 'photo', imageLocalPath: `/live-samples/images/${sourceId}/${name}.jpg` });
	const [heart] = makePillList([pictured('checkit', 'a'), pictured('checkit', 'b'), pictured('energycontrol', 'c')], NOW);
	assert.deepEqual(heart.photos, ['/live-samples/images/checkit/a.jpg', '/live-samples/images/energycontrol/c.jpg']);
	assert.deepEqual(makePillList([pill('Heart', 90)], NOW)[0].photos, []);
});

test('different pills with one name have a number and a page each', () => {
	const records = [pill('Louis Vuitton', 200, { pillNumber: 1 }), pill('Louis Vuitton', 100, { pillNumber: 2 }), pill('Pink Louis Vuitton', 120, { pillNumber: 2 }), pill('Louis Vuitton', 60), pill('Rolex', 90)];
	assert.deepEqual(makePillList(records, NOW).map(({ slug, name, results, usual, of }) => [slug, name, results, usual, of]), [
		['louis-vuitton-2', 'Louis Vuitton 2', 2, 110, 'louis-vuitton'], ['louis-vuitton-1', 'Louis Vuitton 1', 1, 200, 'louis-vuitton'], ['rolex', 'Rolex', 1, 90, undefined],
	]);
	const one = makePillPage(records, 'louis-vuitton-2', NOW);
	assert.deepEqual([one.name, one.results.length, one.look, one.designs.map(({ number, results }) => [number, results])], ['Louis Vuitton 2', 2, PILL_DESIGN_CODES['louis-vuitton'][1][0], [[1, 1], [2, 2]]]);
	// The one without a clear photo, and links from before there were numbers.
	const all = makePillPage(records, 'louis-vuitton', NOW);
	assert.deepEqual([all.name, all.results.length, all.of.results], ['Louis Vuitton', 4, 4]);
	// A number from when the pill had another name.
	const rolex = pill('Rolex', 90);
	const numbered = (number) => pillDesign(withPillLook(rolex, { designs: { [sampleShareCode(rolex.id)]: number } })).slug;
	assert.deepEqual([numbered(2), numbered(40)], ['rolex-2', 'rolex']);
});

test('a dangerous pill without a clear photo warns on every design of its name', () => {
	const list = makePillList([pill('Louis Vuitton', 200, { pillNumber: 1 }), pill('Louis Vuitton', 100, { pillNumber: 2 }), pill('Louis Vuitton', null, { found: 'PMMA' })], NOW);
	assert.deepEqual(list.map(({ danger }) => danger), ['PMMA', 'PMMA']);
});

test('every sorted pill has one design', () => {
	const codes = [...Object.values(PILL_DESIGN_CODES).flatMap((designs) => designs.flatMap(([, list]) => list.split(' '))), ...UNCLEAR_PILLS.split(' ')];
	assert.equal(new Set(codes).size, codes.length);
	for (const code of codes) assert.match(code, /^[a-z0-9]{6,20}$/);
	for (const [slug, designs] of Object.entries(PILL_DESIGN_CODES)) {
		assert.ok(designs.length > 1, slug);
		assert.equal(new Set(designs.map(([look]) => look)).size, designs.length, slug);
	}
});

test('a new pill gets a number only when one design clearly fits best', () => {
	const view = (edge, relief) => ({ vector: Uint8Array.from({ length: 51 + 336 }, (_, i) => (i < 3 ? 150 : i < 51 ? edge(i - 3) : 128 + relief(i - 51))) });
	const round = view(() => 112, (i) => (i % 14 < 5 ? 60 : -30));
	const square = view((i) => 100 + 40 * Math.abs(Math.cos(i * Math.PI / 24)), (i) => ((i * 7919) % 61) - 30);
	const entry = (id, one) => ({ id, title: 'Rolex', views: [one] });
	const sorted = { rolex: [['Round', 'aaaaaa1 aaaaaa2'], ['Square', 'bbbbbb1 bbbbbb2']] };
	const known = [entry('aaaaaa1', round), entry('aaaaaa2', round), entry('bbbbbb1', square), entry('bbbbbb2', square)];
	assert.deepEqual(sortNewPills([...known, entry('newone1', square), entry('newone2', round)], {}, sorted), { newone1: 2, newone2: 1 });
	// Two designs that look the same: better no number than a wrong one.
	assert.deepEqual(sortNewPills([entry('aaaaaa1', round), entry('bbbbbb1', round), entry('newone1', round)], {}, sorted), {});
});

test('the colour is what the lab wrote, then its name, then the photo', () => {
	assert.deepEqual(pillColours(pill('Rolex', 90, { colour: 'Red', photoColours: 'blue' })), ['red']);
	assert.deepEqual(pillColours(pill('Pink Rolex', 90, { photoColours: 'blue' })), ['pink']);
	assert.deepEqual(pillColours(pill('Rolex', 90, { photoColours: 'pink red' })), ['pink', 'red']);
	assert.deepEqual(pillColours(pill('Rolex', 90)), []);
	assert.equal(coloursOfTones([[45, 55, 35]])[0], 'red');
	assert.equal(coloursOfTones([[45, 0, -45]])[0], 'blue');
	const record = pill('Rolex', 90);
	assert.equal(withPillLook(record, null), record);
});

test('a colour that contains something else has its own statistics', () => {
	const records = [...[150, 160, 170].map((mg) => pill('Heart', mg, { colour: 'red' })), pill('Heart', 90, { photoColours: 'pink red' }), pill('Heart', null, { colour: 'green', found: '2C-B', sampleDoses: [{ value: 12, unit: 'mg', substance: '2C-B' }] })];
	const page = makePillPage(records, 'heart', NOW);
	assert.equal(page.substance, 'MDMA');
	assert.deepEqual(Object.keys(page.byColour), ['green']);
	const { code } = page.results.find(({ colours }) => colours.includes('green'));
	assert.deepEqual([page.byColour.green.main, page.byColour.green.results], ['2C-B', { [code]: { outcome: 'only', mg: 12 } }]);
});

test('an unknown pill has no page', () => assert.equal(makePillPage([pill('Rolex', 90)], 'nope', NOW), null));
