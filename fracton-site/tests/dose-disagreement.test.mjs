import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateDoseDisagreement, doseBoundaries } from '../src/lib/dose-disagreement.mjs';

const route = (routeId, unit, boundaries) => ({ route: routeId, routeId, unit, boundaries, rows: [] });

test('doseBoundaries preserves scalar and range endpoints separately', () => {
  assert.deepEqual(doseBoundaries({
    threshold: 10,
    light: { min: 20, max: 30 },
    common: { min: 40 },
    heavy: 80,
  }), {
    threshold: 10,
    'light.min': 20,
    'light.max': 30,
    'common.min': 40,
    heavy: 80,
  });
});

test('equal-ended source ranges remain comparable with scalar boundaries', () => {
  assert.deepEqual(doseBoundaries({ threshold: { min: 10, max: 10 }, heavy: { min: 80, max: 80, plus: true } }), {
    threshold: 10,
    heavy: 80,
  });
});

test('calculates the median of boundary-level median pairwise differences', () => {
  const selected = route('oral', 'mg', {});
  const result = calculateDoseDisagreement({
    psychonautwiki: [route('oral', 'mg', {
      threshold: 10,
      'light.min': 20,
      'light.max': 30,
      'common.min': 40,
      'common.max': 50,
    })],
    tripsit: [route('oral', 'mg', {
      threshold: 12,
      'light.min': 30,
      'light.max': 45,
      'common.min': 60,
      'common.max': 75,
    })],
  }, 'psychonautwiki', selected);

  assert.equal(result.percentage, 50);
  assert.equal(result.boundaryCount, 3);
	assert.equal(result.doseLevelCount, 3);
  assert.equal(result.pairCount, 3);
  assert.equal(result.sourceCount, 2);
});

test('scales to every pair when more than two sources are available', () => {
  const result = calculateDoseDisagreement({
    first: [route('oral', 'mg', { threshold: 10, heavy: 20 })],
    second: [route('oral', 'mg', { threshold: 20, heavy: 30 })],
    third: [route('oral', 'mg', { threshold: 40, heavy: 40 })],
  }, 'second', route('oral', 'mg', {}));

  assert.ok(Math.abs(result.percentage - 75) < 0.000001);
  assert.equal(result.boundaryCount, 2);
	assert.equal(result.doseLevelCount, 2);
  assert.equal(result.pairCount, 2);
  assert.equal(result.sourceCount, 2);
});

test('matches equivalent route names and converts compatible mass units', () => {
  const result = calculateDoseDisagreement({
    psychonautwiki: [route('insufflated', 'mg', { threshold: 10 })],
    tripsit: [route('intranasal', 'ug', { threshold: 12_000 })],
  }, 'psychonautwiki', route('nasal', 'mg', {}));

  assert.ok(Math.abs(result.percentage - 20) < 0.000001);
});

test('converts kilogram and body-weight dose units before comparing', () => {
	const result = calculateDoseDisagreement({
		psychonautwiki: [route('oral', 'g', { threshold: 1 })],
		tripsit: [route('oral', 'kg', { threshold: 0.001 })],
	}, 'psychonautwiki', route('oral', 'g', {}));

	assert.equal(result.percentage, 0);

	const bodyWeightResult = calculateDoseDisagreement({
		psychonautwiki: [route('oral', 'mg/kg', { threshold: 1 })],
		tripsit: [route('oral', 'µg/kg of body weight', { threshold: 1000 })],
	}, 'psychonautwiki', route('oral', 'mg/kg', {}));

	assert.equal(bodyWeightResult.percentage, 0);
});

test('returns null without two comparable source values', () => {
  assert.equal(calculateDoseDisagreement({
    psychonautwiki: [route('oral', 'mg', { threshold: 10 })],
    tripsit: [route('oral', 'mL', { threshold: 12 })],
  }, 'psychonautwiki', route('oral', 'mg', {})), null);

  assert.equal(calculateDoseDisagreement({
    psychonautwiki: [route('oral', 'mg', { threshold: 10 })],
    tripsit: [route('smoked', 'mg', { threshold: 12 })],
  }, 'psychonautwiki', route('oral', 'mg', {})), null);
});

test('sources only agree when every shared dose level has the same numbers', () => {
	const route = (boundaries) => ({ route: 'Oral', unit: 'mg', boundaries });
	const pw = route({ 'light.min': 50, 'light.max': 100, 'common.min': 100, 'common.max': 200, 'strong.min': 200, 'strong.max': 300, heavy: 300 });
	const compare = (other) => calculateDoseDisagreement({ psychonautwiki: [pw], tripsit: [other] }, 'psychonautwiki', pw);
	const close = compare(route({ ...pw.boundaries, 'strong.min': 150 }));
	assert.equal(close.percentage, 0);
	assert.deepEqual(close.differingLevels, ['strong']);
	// The middle of 60-90 and 50-100 is the same, the ranges aren't.
	assert.deepEqual(compare(route({ ...pw.boundaries, 'light.min': 60, 'light.max': 90 })).differingLevels, ['light']);
	const grams = Object.fromEntries(Object.entries(pw.boundaries).map(([key, value]) => [key, value / 1000]));
	assert.deepEqual(compare({ ...route(grams), unit: 'g' }).differingLevels, []);
});
