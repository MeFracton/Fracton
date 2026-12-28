import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildCombinationAtoms } from '../src/lib/combinations/atoms.ts';
import {
	assessPair, atomsWithCombinationData, combinationLookupForAtom, findDirectPwInteraction,
	findTripSitCombo, pairCardBadges, pairPresentation,
} from '../src/lib/combinations/engine.ts';
import { comparePairs, sourceOrder } from '../src/lib/combinations/pair-order.ts';

const a = { id: 'morphine', title: 'Example A', class: 'opioid' };
const b = { id: 'example-b', title: 'Example B' };
const emptyPw = { entries: {} };
const classData = { combos: { opioids: { 'example-b': { status: 'Caution' } } } };

test('direct entries beat class matches in either direction and in embedded source records', () => {
	for (const directData of [
		{ combos: { ...classData.combos, 'example-b': { [a.id]: { status: 'Unsafe' } } } },
		{ ...classData, entries: { [a.id]: { combos: { 'example-b': { status: 'Unsafe' } } } } },
	]) {
		const match = findTripSitCombo(a, b, directData);
		assert.equal(match.matchType, 'exact');
		assert.equal(match.status, 'Unsafe');
		assert.equal(match.matchedA, a.id);
		assert.equal(match.matchedB, b.id);
	}
});

test('class-only presentation leads with categories and maps the selected substances in either order', () => {
	for (const [first, second] of [[a, b], [b, a]]) {
		const presentation = pairPresentation({ a: first, b: second, ...assessPair(first, second, classData, emptyPw) });
		assert.equal(presentation.classOnly, true);
		assert.doesNotMatch(presentation.title, /^Class guidance:/);
		assert.equal(presentation.title, `${first.title} + ${second.title}`);
		assert.match(presentation.mapping, /Example A → Opioids/);
		assert.match(presentation.mapping, /Example B → Example b/);
		assert.match(presentation.meta, /No pair-specific data in the loaded sources/);
	}
});

test('mixed evidence preserves the direct substance title and explicitly identifies the class source', () => {
	const pw = { entries: {
		[a.id]: { title: a.title, interactions: { dangerous: [b.title] } },
		'example-b': { title: b.title },
	} };
	const presentation = pairPresentation({ a, b, ...assessPair(a, b, classData, pw) });
	assert.equal(presentation.classOnly, false);
	assert.equal(presentation.hasClassEvidence, true);
	assert.equal(presentation.title, 'Example A + Example B');
	assert.match(presentation.meta, /TripSit class mapping/);
	assert.doesNotMatch(presentation.meta, /No pair-specific/);
});

test('picker coverage includes direct, mapped, incoming-only, and unknown records but excludes empty factsheets', () => {
	const incoming = { id: 'incoming', title: 'Incoming alias', pwSlug: 'incoming' };
	const source = { id: 'source', title: 'Source' };
	const absent = { id: 'absent', title: 'No interaction data' };
	const unknown = { id: 'unknown', title: 'Unknown' };
	const tripSit = { ...classData, entries: {
		absent: { name: absent.title, combos: {} },
		unknown: { combos: { 'example-b': { status: 'Unknown' } } },
	} };
	const pw = { entries: {
		source: { title: 'Source', interactions: { uncertain: ['Incoming alias'] } },
		incoming: { title: 'Incoming', commonNames: ['Incoming alias'] },
		absent: { title: absent.title, interactions: { dangerous: [] } },
	} };
	assert.deepEqual(atomsWithCombinationData([a, b, incoming, source, absent, unknown], tripSit, pw).map((atom) => atom.id),
		[a.id, b.id, incoming.id, source.id, unknown.id]);
	assert.deepEqual(atomsWithCombinationData([a, b], {}, {}), []);
});

test('unrated pairs do not acquire a category title or an implied rating', () => {
	const pair = { a, b, ...assessPair(a, b, {}, {}) };
	assert.equal(pair.rating_source, 'none');
	assert.deepEqual([pairPresentation(pair).title, pairPresentation(pair).meta, pairPresentation(pair).hasClassEvidence],
		['Example A + Example B', '', false]);
});

const readData = (file) => JSON.parse(readFileSync(new URL('../public/' + file + '.json', import.meta.url), 'utf8'));
const tripSit = readData('tripsit-combinations');
const pw = readData('psychonautwiki-interactions');
const catalog = buildCombinationAtoms(readData('substance-search'), pw);
const atom = (id) => {
	const found = catalog.find((item) => item.id === id);
	assert.ok(found, id);
	return found;
};
const keysFor = (item) => combinationLookupForAtom(item, tripSit, pw).tripSitKeys;

test('only reviewed catalog identities use the amphetamine class, never as a direct synonym', () => {
	const reviewed = catalog.filter((item) => keysFor(item).includes('amphetamines'));
	assert.deepEqual(reviewed.map((item) => item.id).sort(),
		['adderall', 'amphetamine', 'dextroamphetamine', 'lisdexamfetamine', 'methamphetamine']);
	for (const item of reviewed) {
		const match = findTripSitCombo(item, atom('alcohol'), tripSit);
		assert.equal(match.matchType, 'class');
		assert.equal(match.matchedA, 'amphetamines');
		assert.equal(findTripSitCombo(atom('phenelzine'), item, tripSit).status, 'Dangerous');
		for (const id of ['fluoxetine', 'lithium']) {
			assert.equal(findTripSitCombo(item, atom(id), tripSit), null);
			assert.equal(findTripSitCombo(atom(id), item, tripSit), null);
		}
	}
	const unknown = { id: 'new-stimulant', class: 'Stimulant', aliases: ['amphetamines', 'amphetamine', 'bk-amphetamine'] };
	assert.equal(findTripSitCombo(unknown, atom('alcohol'), tripSit), null);
	assert.deepEqual(atomsWithCombinationData([unknown], tripSit, emptyPw), []);
	const override = { combos: { lithium: { dextroamphetamine: { status: 'Caution' } } } };
	assert.equal(findTripSitCombo(atom('dextroamphetamine'), atom('lithium'), override).matchType, 'exact');
});

test('crack uses the cocaine ratings, with a transparent mapping in either direction', () => {
	for (const [other, status] of [['alcohol', 'Unsafe'], ['morphine', 'Dangerous']]) {
		for (const [a, b] of [[atom('crack'), atom(other)], [atom(other), atom('crack')]]) {
			const pair = { a, b, ...assessPair(a, b, tripSit, pw) };
			assert.equal(pair.tripSitCombo.status, status);
			assert.match(pairPresentation(pair).mapping, /Crack \(Cocaine\) → Cocaine/);
		}
	}
	assert.equal(findTripSitCombo(atom('cocaine'), atom('alcohol'), tripSit).matchType, 'exact');
});

test('catalog aliases, chemical fragments and misleading tags cannot assign unrelated classes', () => {
	for (const [id, excluded] of [
		['pcp', 'cannabis'], ['datura', 'cannabis'], ['lean', 'dextromethorphan'], ['4-aco-dmt', 'mushrooms'],
		['2c-i', 'nbomes'], ['4-chlorodiazepam', 'benzodiazepines'], ['olanzapine', 'benzodiazepines'],
		['2-mppp', 'opioids'], ['naloxone', 'opioids'], ['w-15', 'opioids'], ['glaucine', 'opioids'], ['ibogaine', 'opioids'],
		['5-meo-dibf', '5-meo-xxt'], ['5-meo-amt', '5-meo-xxt'],
	]) assert.ok(!keysFor(atom(id)).includes(excluded), id);
	for (const [id, expected] of [['25i-nbome', 'nbomes'], ['2c-t-4-nbome', 'nbomes'], ['2c-t-7', '2c-t-x'], ['2c-b', '2c-x'],
		['doef', 'dox'], ['5-meo-dmt', '5-meo-xxt'], ['kratom', 'opioids'], ['lean', 'opioids'], ['diazepam-valium', 'benzodiazepines']]) {
		assert.deepEqual(keysFor(atom(id)).filter((key) => key in tripSit.combos), [expected], id);
	}
	assert.equal(findTripSitCombo(atom('25i-nbome'), atom('amphetamine'), tripSit).status, 'Unsafe');
});

test('specific PW entries survive exclusions and explicit antidepressant class targets stay class-based', () => {
	for (const [source, target, status] of [['dxm', 'bupropion', 'Unsafe'], ['lsd', 'lithium', 'Dangerous']]) {
		assert.ok(!pw.entries[target]);
		assert.equal(findDirectPwInteraction(atom(target), atom(source), pw).status, status);
	}
	const direct = assessPair(atom('methylphenidate'), atom('mdma'), tripSit, pw);
	assert.equal(direct.tripSitCombo, null);
	assert.equal(direct.pwInteraction.status, 'Unsafe');
	assert.equal(direct.pwInteraction.matchType, 'exact');
	for (const [id, drug, target] of [['methylphenidate', 'phenelzine', 'MAOIs'], ['a-pvp', 'fluoxetine', 'SSRIs']]) {
		for (const [a, b] of [[atom(id), atom(drug)], [atom(drug), atom(id)]]) {
			const pair = { a, b, ...assessPair(a, b, tripSit, pw) };
			assert.equal(pair.tripSitCombo, null);
			assert.equal(pair.pwInteraction.status, 'Dangerous');
			assert.equal(findDirectPwInteraction(a, b, pw), null);
			assert.equal(pairPresentation(pair).classOnly, true);
			assert.ok(pairPresentation(pair).mapping.endsWith('→ ' + target));
			assert.deepEqual(pairCardBadges(pair).map((badge) => [badge.label, badge.tone]),
				[['PsychonautWiki class rating', 'scope-class'], ['Dangerous', 'risk-extreme']]);
			assert.equal(atomsWithCombinationData([a, b], {}, pw).length, 2);
		}
	}
	assert.deepEqual(pairCardBadges(assessPair(atom('bupropion'), atom('alcohol'), tripSit, pw)),
		[{ label: 'Unrated', tone: 'risk-neutral' }]);
});

test('only reviewed IDs inherit ratings, even when a new catalog entry carries a class tag or familiar suffix', () => {
	for (const [id, tag] of [['new-opioid', 'Opioid'], ['future-zepam', 'Benzodiazepine'], ['2c-new', 'Psychedelic'],
		['25x-new-nbome', 'Psychedelic'], ['new-ssri', 'SSRI'], ['new-maoi', 'MAOI']]) {
		const item = { id, title: id, class: tag, aliases: ['heroin', 'diazepam', 'amphetamine'] };
		const lookup = combinationLookupForAtom(item, { entries: { [id]: { categories: [tag] } } }, pw);
		assert.deepEqual(lookup.tripSitKeys, [id]);
		assert.deepEqual(lookup.pwClasses, []);
		assert.equal(assessPair(item, atom('alcohol'), tripSit, pw).rating_source, 'none');
	}
});

test('restored sedative, opioid, SSRI, MAOI, ketamine and mushroom warnings retain class attribution', () => {
	const benzodiazepines = ['adinazolam', 'cinolazepam', 'cloxazolam', 'ketazolam', 'loprazolam',
		'metaclazepam', 'mexazolam', 'oxazolam', 'ronlax'];
	for (const [id, mapping, other] of [
		...benzodiazepines.map((id) => [id, 'benzodiazepines', 'alcohol']),
		['etodesnitazene', 'opioids', 'diazepam-valium'], ['changa', 'maois', 'mdma'],
		['vilazodone', 'ssris', 'phenelzine'], ['esketamine', 'ketamine', 'alcohol'],
		['psilocin', 'mushrooms', 'lithium'], ['1-4-butanediol', 'ghb/gbl', 'morphine'],
	]) {
		const first = findTripSitCombo(atom(id), atom(other), tripSit);
		const reverse = findTripSitCombo(atom(other), atom(id), tripSit);
		assert.equal(first.matchType, 'class', id);
		assert.equal(first.status, 'Dangerous', id);
		assert.equal(reverse.status, first.status);
		assert.equal(first.matchedA, mapping);
		assert.equal(reverse.matchedB, mapping);
	}
});

test('structural relatives do not inherit a parent row and tramadol uses its own matrix', () => {
	for (const id of ['25b-nboh', '25c-nboh', '25e-nboh', '25i-nboh', '25cn-nboh', '25i-nbf', '25i-nbmd',
		'c30-nbome', '2c-b-fly', '2c-b-an', 'aceburic-acid', 'zolpidem', 'phenobarbital', 'cannabidiol']) {
		assert.deepEqual(keysFor(atom(id)).filter((key) => key in tripSit.combos), [], id);
	}
	assert.deepEqual(keysFor(atom('tramadol')).filter((key) => key in tripSit.combos), ['tramadol']);
	assert.equal(findTripSitCombo(atom('tramadol'), atom('sertraline'), tripSit).status, 'Dangerous');
	assert.equal(findTripSitCombo(atom('tramadol'), atom('alcohol'), tripSit).matchType, 'exact');
});

test('limited class mappings withhold low estimates while preserving direct evidence and separate PW warnings', () => {
	for (const [left, right] of [
		['fentanyl', 'sertraline'], ['methadone', 'mdma'], ['fluvoxamine', 'caffeine'],
		['fluoxetine', 'alprazolam-xanax'], ['fluvoxamine', 'midazolam'], ['sertraline', 'lithium'],
		['25i-nbome', 'alcohol'], ['5-meo-dmt', 'alcohol'], ['bromazolam', 'cannabis-thc'],
	]) {
		const a = atom(left);
		const b = atom(right);
		assert.equal(findTripSitCombo(a, b, tripSit), null, left);
		assert.equal(findTripSitCombo(b, a, tripSit), null, right);
		const direct = { combos: { [b.id]: { [a.id]: { status: 'Low Risk & Decrease' } } } };
		assert.equal(findTripSitCombo(a, b, direct).matchType, 'exact');
	}
	assert.equal(assessPair(atom('pethidine'), atom('sertraline'), tripSit, pw).pwInteraction.status, 'Dangerous');
	assert.equal(findTripSitCombo(atom('morphine'), atom('sertraline'), tripSit).status, tripSit.combos.opioids.ssris.status);
	assert.equal(findTripSitCombo(atom('5-meo-dmt'), atom('phenelzine'), tripSit).status, 'Dangerous');
});

test('PW resolves explicit targets separately, prefers named pairs, and distinguishes NBOHs from NBOMes', () => {
	for (const [source, target, label, status] of [
		['gabapentin', 'etodesnitazene', 'Opioids', 'Dangerous'],
		['baclofen', 'phenobarbital', 'Barbiturates', 'Dangerous'],
		['alcohol', 'zolpidem', 'Depressants', 'Dangerous'],
		['dxm', 'hydroxyzine', 'Antihistamines', 'Dangerous'],
		['methylphenidate', '25i-nboh', '25x-NBOH', 'Dangerous'],
		['methylphenidate', '25i-nbome', '25x-NBOMe', 'Dangerous'],
		['mdma', '2c-t-7', '2C-T-x', 'Unsafe'],
		['mdma', '4-mta', 'Serotonin releasers', 'Unsafe'],
		['mirtazapine', 'sertraline', 'Antidepressants', 'Uncertain'],
	]) {
		for (const [a, b] of [[atom(source), atom(target)], [atom(target), atom(source)]]) {
			const pair = { a, b, ...assessPair(a, b, tripSit, pw) };
			assert.equal(pair.pwInteraction.matchType, 'class');
			assert.equal(pair.pwInteraction.status, status);
			assert.equal(pair.pwInteraction.matches[0].target, label);
			assert.ok(pairPresentation(pair).mapping.includes('→ ' + label));
			assert.equal(findDirectPwInteraction(a, b, pw), null);
		}
	}
	const direct = assessPair(atom('mdma'), atom('mda'), tripSit, pw).pwInteraction;
	assert.equal(direct.matchType, 'exact');
	assert.equal(direct.status, 'Unsafe');
	assert.equal(findDirectPwInteraction(atom('cocaine'), atom('psilocybin-mushrooms'), pw).status, 'Uncertain');
	assert.equal(assessPair(atom('25i-nbf'), atom('methylphenidate'), tripSit, pw).rating_source, 'none');
});

test('picker includes one-way PW classes and excludes factsheets sharing only a nickname', () => {
	const available = new Set(atomsWithCombinationData(catalog, tripSit, pw).map((item) => item.id));
	assert.ok(available.has('mda'));
	assert.ok(!available.has('salvinorin-a'));
	assert.ok(available.has('phenobarbital'));
	assert.ok(available.has('25cn-nboh'));
	assert.ok(!available.has('c30-nbome'));
});

test('a higher class warning in the other article remains visible without relabeling the direct warning', () => {
	for (const [a, b] of [[atom('mdma'), atom('25i-nbome')], [atom('25i-nbome'), atom('mdma')]]) {
		const pair = { a, b, ...assessPair(a, b, tripSit, pw) };
		assert.equal(pair.pwInteraction.status, 'Uncertain');
		assert.equal(pair.pwInteraction.matchType, 'exact');
		assert.equal(pair.pwInteraction.additionalClass.label, 'Unsafe');
		assert.ok(pair.sourceSeverities.includes('high'));
		assert.equal(pairPresentation(pair).classOnly, false);
		assert.match(pairPresentation(pair).mapping, /25x-NBOMe/);
		assert.deepEqual(pairCardBadges(pair).slice(-4).map((badge) => [badge.label, badge.tone]), [
			['PsychonautWiki class rating', 'scope-class'], ['Unsafe', 'risk-high'],
			['PsychonautWiki direct pair', 'scope-direct'], ['Uncertain', 'risk-moderate'],
		]);
	}
	assert.equal(assessPair(atom('mda'), atom('mdma'), tripSit, pw).pwInteraction.additionalClass, undefined);
});

test('the list starts with listed, risky, well-known pairs and a pair opens on its direct source', () => {
	const pair = (id, tripSit, pw, sourceSeverities) => ({ a: { id: 'lsd', title: 'LSD' }, b: { id, title: id },
		tripSitCombo: tripSit && { matchType: tripSit }, pwInteraction: pw && { matchType: pw }, sourceSeverities });
	const list = [
		pair('25b-nbome', 'class', null, ['extreme']), pair('ab-fubinaca', null, 'exact', ['moderate']),
		pair('cocaine', 'exact', 'exact', ['moderate', 'moderate']), pair('lithium', 'exact', 'exact', ['extreme']),
	];
	assert.deepEqual(list.sort(comparePairs).map(({ b }) => b.id), ['lithium', 'cocaine', 'ab-fubinaca', '25b-nbome']);
	const order = (tripSit, pw) => sourceOrder(
		{ tripSitCombo: tripSit && { matchType: tripSit[0], risk: tripSit[1] }, pwInteraction: pw && { matchType: pw[0], risk: pw[1] } },
		(_source, match) => match.risk);
	assert.deepEqual(order(['class', 'extreme'], ['exact', 'low']), ['psychonautwiki', 'tripsit']);
	assert.deepEqual(order(['exact', 'low'], ['class', 'extreme']), ['tripsit', 'psychonautwiki']);
	assert.deepEqual(order(['exact', 'moderate'], ['exact', 'extreme']), ['psychonautwiki', 'tripsit']);
	assert.deepEqual(order(['class', 'high'], ['class', 'moderate']), ['tripsit', 'psychonautwiki']);
	assert.deepEqual(order(null, ['class', 'moderate']), ['psychonautwiki']);
});
