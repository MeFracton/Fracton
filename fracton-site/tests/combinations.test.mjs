import assert from 'node:assert/strict';
import test from 'node:test';
import { assessPair, atomsWithCombinationData, findTripSitCombo, pairPresentation } from '../src/lib/combinations/engine.ts';

const a = { id: 'example-a', title: 'Example A', class: 'opioid' };
const b = { id: 'example-b', title: 'Example B' };
const emptyPw = { entries: {} };
const classData = { combos: { opioids: { 'example-b': { status: 'Caution' } } } };

test('direct entries beat class matches in either direction and in embedded source records', () => {
	for (const directData of [
		{ combos: { ...classData.combos, 'example-b': { 'example-a': { status: 'Unsafe' } } } },
		{ ...classData, entries: { 'example-a': { combos: { 'example-b': { status: 'Unsafe' } } } } },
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
		'example-a': { title: a.title, interactions: { dangerous: [b.title] } },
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
