import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDoseDisagreement, doseRouteKeys } from '../src/lib/dose-disagreement.mjs';
import { alignDoseScales, buildDoseScale, convertDoseScale, doseScalePosition } from '../src/lib/dose-scale.mjs';

const rows = (values) => Object.entries(values).map(([tier, value]) => ({ tier, label: tier, value }));
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('bars from several sources share one scale, so the same dose lines up', () => {
	const aligned = alignDoseScales([
		buildDoseScale(rows({ threshold: '< 5 mg', light: '10–30 mg', common: '30–75 mg', strong: '75–150 mg', heavy: '> 150 mg' }), 'mg'),
		buildDoseScale(rows({ threshold: '5–10 mg', light: '20–50 mg', common: '50–125 mg', strong: '125–175 mg', heavy: '175–250 mg' }), 'mg'),
		buildDoseScale(rows({ light: '15–30 mg', common: '30–75 mg', strong: '75–125 mg', heavy: '125+ mg' }), 'mg'),
	]);
	const places = new Map();
	for (const { value, at } of aligned.flatMap(({ ticks }) => ticks)) {
		if (places.has(value)) near(at, places.get(value));
		places.set(value, at);
	}
	assert.deepEqual([...places].sort((a, b) => a[0] - b[0]), [...places].sort((a, b) => a[1] - b[1]));
	near(doseScalePosition(aligned[0], 30), places.get(30));
	for (const { segments } of aligned) {
		// Later tiers always sit further right, and nothing leaves the bar.
		segments.reduce((end, segment) => { near(segment.at, end); assert.ok(segment.share > 0); return segment.at + segment.share; }, 0);
		assert.ok(segments.at(-1).at + segments.at(-1).share <= 1 + 1e-9);
	}
	// "150 and up" fills the bar; a source that stops at 250 does not claim more.
	near(aligned[0].segments.at(-1).at + aligned[0].segments.at(-1).share, 1);
	assert.equal(aligned[1].segments.at(-1).to, 250);
	near(aligned[1].segments.at(-1).at + aligned[1].segments.at(-1).share, places.get(250));
});

test('remarks and tiers without numbers do not stop a bar from being drawn', () => {
	const scale = buildDoseScale(rows({ threshold: 'Not established', light: '~100–300 µg (tentative)', common: '300 – 600 µg', strong: '600–800 µg', heavy: '≥800 µg (dangerous)' }), 'µg');
	assert.deepEqual(scale.ticks.map(({ value }) => value), [100, 300, 600, 800]);
	assert.deepEqual(buildDoseScale(rows({ light: '1–2 g (leaf powder)', common: '2+ g (leaf powder)' }), 'g (leaf powder)').ticks.map(({ value }) => value), [1, 2]);
	assert.deepEqual(buildDoseScale(rows({ light: '10-25 mg', common: '25 mg +' }), 'mg of clobenzorex HCl').ticks.map(({ value }) => value), [10, 25]);
	assert.equal(buildDoseScale(rows({ light: 'unknown', common: 'unknown' }), 'mg'), null);
	assert.equal(buildDoseScale(rows({ threshold: 'No activity up to 220 mg', light: 'unknown' }), 'mg'), null);
});

test('a source in another unit is converted first, and left alone when it cannot be', () => {
	const grams = buildDoseScale(rows({ light: '0.5–1 g', common: '1–2 g', heavy: '2+ g' }), 'g');
	assert.deepEqual(convertDoseScale(grams, 'g', 'mg').ticks.map(({ value }) => value), [500, 1000, 2000]);
	assert.equal(convertDoseScale(grams, 'g', 'mL'), null);
});

test('spellings of one route are matched across sources', () => {
	const route = (routeId) => ({ route: routeId, routeId, unit: 'mg', boundaries: { light: 10 } });
	assert.deepEqual(doseRouteKeys(route('Vapourized')), doseRouteKeys(route('vaporized')));
	const result = calculateDoseDisagreement({ tripsit: [route('Vapourized')], substancewiki: [{ ...route('vaporized'), boundaries: { light: 15 } }] }, 'tripsit', route('Vapourized'));
	assert.equal(Math.round(result.percentage), 50);
});
