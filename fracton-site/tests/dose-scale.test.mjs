import test from 'node:test';
import assert from 'node:assert/strict';
import { aboveLastTier, alignDoseScales, buildDoseScale, doseScalePosition } from '../src/lib/dose-scale.mjs';

const rows = (values) => Object.entries(values).map(([tier, value]) => ({ tier, label: tier, value }));
const shape = (scale) => scale.segments.map(({ kind, tier, from, to }) => [kind, tier, from, to]);

test('dose tiers become one bar from zero, with an open end', () => {
	const scale = buildDoseScale(rows({ threshold: '< 20 mg', light: '20–80 mg', common: '80–120 mg', strong: '120–150 mg', heavy: '> 150 mg' }), 'mg');
	assert.deepEqual(shape(scale), [
		['below', '', 0, 20], ['tier', 'light', 20, 80], ['tier', 'common', 80, 120], ['tier', 'strong', 120, 150], ['open', 'heavy', 150, null],
	]);
	assert.deepEqual(scale.ticks.map(({ value }) => value), [20, 80, 120, 150]);
	assert.ok(Math.abs(scale.segments.reduce((sum, { share }) => sum + share, 0) - 1) < 1e-9);
	// The journal drops the "<" and sends a bare 20.
	assert.deepEqual(shape(buildDoseScale(rows({ threshold: '20 mg', light: '20–80 mg', heavy: '80+ mg' }), 'mg'))[0], ['below', '', 0, 20]);
});

test('a dose moves right as it grows and stays inside its tier and the bar', () => {
	const scale = buildDoseScale(rows({ threshold: '15-25', light: '25-75', common: '75-150', strong: '150-300', heavy: '300+' }), 'ug');
	const positions = [10, 20, 50, 100, 200, 300, 450, 3000, 1e6].map((dose) => doseScalePosition(scale, dose));
	positions.reduce((before, now) => { assert.ok(now > before); return now; });
	assert.ok(positions.at(-1) < 1);
	const common = scale.segments.find(({ tier }) => tier === 'common');
	assert.equal(doseScalePosition(scale, 75), common.at);
	assert.equal(doseScalePosition(scale, 0), null);
	assert.equal(doseScalePosition(scale, Number.NaN), null);
});

test('gaps, closed ends, "up to" and mixed units keep the source’s own numbers', () => {
	assert.deepEqual(shape(buildDoseScale(rows({ light: '15–20 mg', common: '30–40 mg', strong: '40–60 mg' }), 'mg')), [
		['below', '', 0, 15], ['tier', 'light', 15, 20], ['gap', '', 20, 30], ['tier', 'common', 30, 40], ['tier', 'strong', 40, 60],
	]);
	assert.deepEqual(shape(buildDoseScale(rows({ light: '≤20 mg', common: '20–40 mg' }), 'mg'))[0], ['tier', 'light', 0, 20]);
	assert.deepEqual(shape(buildDoseScale(rows({ light: '500 mg - 1 g', common: '1 g+' }), 'mg'))[1], ['tier', 'light', 500, 1000]);
	assert.equal(buildDoseScale(rows({ light: '20–40 mg', common: '10–20 mg' }), 'mg'), null);
	assert.equal(buildDoseScale(rows({ light: 'one tab', common: '10–20 mg' }), 'mg'), null);
	assert.equal(buildDoseScale([], 'mg'), null);
});

test('the bar stops where the last range ends, and a higher dose is marked after it', () => {
	const ketamine = rows({ light: '20–50 mg', common: '50–125 mg', strong: '125–175 mg', heavy: '175–250 mg' });
	const scale = buildDoseScale(ketamine, 'mg');
	assert.deepEqual(shape(scale).at(-1), ['tier', 'heavy', 175, 250]);
	assert.equal(scale.ticks.at(-1).value, 250);
	const end = scale.ticks.at(-1).at;
	assert.ok(end < 1);
	assert.ok(doseScalePosition(scale, 250) <= end + 1e-9 && doseScalePosition(scale, 300) > end && doseScalePosition(scale, 1e6) < 1);
	const [aligned] = alignDoseScales([scale, buildDoseScale(rows({ light: '10–75 mg', heavy: '150+ mg' }), 'mg')]);
	assert.equal(aligned.segments.at(-1).to, 250);
	assert.equal(aboveLastTier(ketamine, 'mg', 300), 'Above heavy');
	assert.equal(aboveLastTier(ketamine, 'mg', 250), '');
	for (const heavy of ['150+ mg', '> 150 mg', '400–600+ mg']) {
		const open = rows({ light: '20–80 mg', heavy });
		assert.equal(shape(buildDoseScale(open, 'mg')).at(-1)[0], 'open', heavy);
		assert.equal(aboveLastTier(open, 'mg', 5000), '', heavy);
	}
	assert.deepEqual(buildDoseScale(rows({ light: '20–80 mg', heavy: '400–600+ mg' }), 'mg').ticks.map(({ value }) => value), [20, 80, 400]);
});

test('threshold runs from its number to Light, however the source writes it', () => {
	for (const threshold of ['5 mg', '< 5 mg', '5–10 mg', '5–25 mg']) {
		assert.deepEqual(shape(buildDoseScale(rows({ threshold, light: '20–50 mg', heavy: '50+ mg' }), 'mg')), [
			['below', '', 0, 5], ['tier', 'threshold', 5, 20], ['tier', 'light', 20, 50], ['open', 'heavy', 50, null],
		], threshold);
	}
	// Nothing is left for threshold when Light starts at the same number, or lower.
	for (const threshold of ['20 mg', '< 20 mg', '25 mg']) {
		assert.deepEqual(shape(buildDoseScale(rows({ threshold, light: '20–50 mg', heavy: '50+ mg' }), 'mg'))[0], ['below', '', 0, 20], threshold);
	}
});
