import test from 'node:test';
import assert from 'node:assert/strict';
import { getEntryKeypoints, formatClockTiming } from '../src/lib/journal/timing.ts';
import { generateCurveData, combinedPhaseTimeline, combinedPhaseInfoAt } from '../src/lib/journal/experience-graph.ts';
import { defaultTimingSource, substanceWikiTimingForRoute } from '../src/lib/substancewiki-client.mjs';

const curve = {
	units: 'hours', meaning: 'phase_windows', evidence: 'published_timing',
	onset: { start: 0.5, end: 1.5 }, peak: { start: 1.5, end: 2.5 }, offset: { start: 2.5, end: 8 },
	schematicPoints: [[0, 0], [0.5, 0.281], [1.5, 1], [2, 0.947], [2.5, 0.947], [8, 0]],
	total_duration: { min: 2.6, max: 8 },
	anchors: [
		{ phase: 'onset', start: 0.1, end: 1.2 },
		{ phase: 'peak', start: 0.5, end: 4 },
		{ phase: 'offset', start: 2.6, end: 8 },
	],
	source: {
		totalNote: 'The interval actually spent above threshold averaged 4.8 ± 1.3 h (range 2.1–7.3 h).',
		limitations: ['Onset averaged 0.5 ± 0.3 h (range 0.1–1.2 h), maximum effect 1.9 ± 0.9 h (range 0.5–4.0 h), and offset 5.3 ± 1.4 h (range 2.6–8.0 h).'],
	},
};
const convert = (timingCurve) => substanceWikiTimingForRoute({ name: 'oral', timingCurve });
const hour = 3600000;
const entry = { time: new Date(0).toISOString(), timingSource: 'substancewiki', timing: convert(curve) };

test('observed events, effect duration and the model clock are separate', () => {
	const { breakdown, clock } = entry.timing;
	assert.deepEqual(breakdown.rows.map((row) => row.value), ['avg 30 min', 'avg 1.9 h', 'avg 5.3 h']);
	assert.deepEqual(breakdown.rows.map((row) => row.hint), ['6–72 min across people', '30 min – 4 h across people', '2.6–8 h across people']);
	assert.deepEqual(breakdown.axis, { max: 8, labels: ['Dose', '4 h', '8 h'] });
	assert.equal(breakdown.example, 'Example: for a dose at 20:00, the average peak is around 21:55.');
	assert.equal(breakdown.duration, '2.1–7.3 h');
	assert.deepEqual(breakdown.headline, { label: 'Effect duration', value: '2.1–7.3 h' });
	assert.match(breakdown.guide, /4\.8 h on average/);
	assert.deepEqual(clock.bounds, [0.5, 1.5, 2.5, 8]);
	assert.match(formatClockTiming(entry.timing), /Rise 30m · Peak 90m–150m · Main window ends 8h/);
	const reports = convert({ ...curve, source: {}, evidence: 'anecdotal_timing', anchors: [
		{ phase: 'onset', start: 0.5, end: 1.5, approximate: true },
	] });
	assert.equal(reports.breakdown.duration, 'Unknown');
	assert.deepEqual(reports.breakdown.rows.map((row) => row.value), ['~30 min – 1.5 h', '~1.5–2.5 h', '~2.5–8 h']);
	assert.deepEqual(reports.breakdown.rows.map((row) => row.hint), ['', 'Estimated from the chart', 'Estimated from the chart']);
	// A total counted from the dose is not an effect duration.
	assert.deepEqual(reports.breakdown.headline, { label: 'Main effects fade by', value: '~2.6–8 h' });
	assert.equal(convert({ ...curve, offset: null }), null);
	assert.equal(convert({ ...curve, peak: { start: 0, end: 0 } }), null);
});

test('source points scale in height only and a small dip does not end the illustrated peak', () => {
	const kp = getEntryKeypoints(entry);
	const points = generateCurveData(kp, 2);
	assert.deepEqual(points, curve.schematicPoints.map(([x, y]) => [x * hour, y * 2]));
	const timeline = combinedPhaseTimeline(points, [kp]);
	assert.equal(combinedPhaseInfoAt(timeline, 2 * hour).phase, 'Peak');
	assert.equal(combinedPhaseInfoAt(timeline, 3 * hour).nextLabel, 'Estimate ends');
	assert.equal(combinedPhaseInfoAt(timeline, 8 * hour), null);
	const logged = getEntryKeypoints({ ...entry, liveLog: { baseline: new Date(6 * hour).toISOString() } });
	assert.equal(logged.clock, undefined);
	assert.equal(logged.modelEnd, undefined);
	assert.equal(logged.t4, 6 * hour);
});

test('immediate onset and point peaks cannot pick up a second provider’s durations, including older entries', () => {
	const timing = convert({ ...curve, onset: { start: 0, end: 1 }, peak: { start: 1, end: 1 } });
	const options = { fallbackTiming: { onset: { value: 30 }, peak: { value: 45 } }, fillMissingPhases: true };
	for (const saved of [timing, { ...timing, clock: undefined }, { ...timing, clock: { bounds: [2, 1, 0, 0], points: [] } }]) {
		const kp = getEntryKeypoints({ ...entry, timing: saved }, options);
		assert.deepEqual([kp.t1, kp.t2, kp.t3, kp.t4], [0, hour, hour, 8 * hour]);
	}
	const edited = getEntryKeypoints({ ...entry, timingSource: 'user', timing: {
		fromSourceClock: true, comeup: { value: 30 }, offset: { value: 90 },
	} }, options);
	assert.deepEqual([edited.t1, edited.t2, edited.t3, edited.t4], [0, hour / 2, hour / 2, 2 * hour]);
});

test('a study that stopped measuring does not claim that effects ended', () => {
	const { breakdown } = convert({ ...curve, source: {}, anchors: [], total_duration: { min: null, max: 8 } });
	assert.deepEqual(breakdown.headline, { label: 'Tracked for', value: '8 h' });
	assert.equal(breakdown.rows[2].value, 'From 2.5 h');
	assert.match(breakdown.guide, /stopped measuring/);
});

test('the Journal starts with PsychonautWiki when it can draw a graph, otherwise with the best source that fits its total', () => {
	const order = ['custom', 'psychonautwiki', 'tripsit', 'substancewiki'];
	const hours = (min, max) => ({ min, max, units: 'hours' });
	const estimate = convert({ ...curve, evidence: 'extrapolated_timing' });
	const pick = (sources) => defaultTimingSource(sources, order);
	assert.equal(pick({ psychonautwiki: { peak: hours(1, 2), total: hours(3, 5) }, substancewiki: entry.timing }), 'psychonautwiki');
	assert.equal(pick({ psychonautwiki: { onset: hours(1, 1), total: hours(6, 9) }, tripsit: { onset: hours(1, 1), total: hours(6, 9) }, substancewiki: estimate }), 'substancewiki');
	// Ends at 8 h, far outside a 1–3 h total.
	assert.equal(pick({ psychonautwiki: { total: hours(1, 3) }, substancewiki: estimate }), 'psychonautwiki');
	assert.equal(pick({ psychonautwiki: { total: { min: 60, max: 180, units: 'minutes' } }, substancewiki: estimate }), 'psychonautwiki');
	assert.equal(pick({ custom: { onset: hours(1, 1) }, psychonautwiki: { peak: hours(1, 2), total: hours(3, 5) } }), 'custom');
	assert.equal(pick({ tripsit: { onset: hours(1, 1), total: hours(6, 9) }, substancewiki: estimate }), 'substancewiki');
	assert.equal(pick({}), '');
});
