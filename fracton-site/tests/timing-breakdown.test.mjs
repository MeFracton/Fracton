import assert from 'node:assert/strict';
import test from 'node:test';
import { renderTimingBreakdown } from '../src/lib/timing-breakdown.mjs';

const count = (html, part) => html.split(part).length - 1;
const render = (rows, sequence) => renderTimingBreakdown({ intro: '', rows, sequence, axis: { max: 3, labels: ['Dose', '1.5 h', '3 h'] } }, String);
const row = (label, from, to) => ({ label, value: `${from}–${to} h`, hint: '', from, to });

test('stages that follow each other share one bar, overlapping ones get a lane each', () => {
	const single = render([row('Building up', 0.25, 0.5), row('Peak', 0.5, 1), row('Fading', 1, 3)], true);
	assert.equal(count(single, 'class="clock-timing__lane"'), 1);
	assert.equal(count(single, 'clock-timing__bar"'), 3);
	assert.match(single, /clock-timing__wait" style="width:8\.33%"/);
	const lanes = render([row('Building up', 0.25, 1), row('Peak', 0.5, 1), row('Fading', 1, 3)], false);
	assert.equal(count(lanes, 'class="clock-timing__lane"'), 3);
});

test('a stage without a time keeps its place in the list but gets no bar', () => {
	const html = render([row('Effects start', 0.25, 1), { label: 'Peak', value: 'Not reported', hint: '' }], false);
	assert.equal(count(html, 'class="clock-timing__lane"'), 1);
	assert.match(html, /Not reported/);
	assert.doesNotMatch(render([{ label: 'Peak', value: 'Not reported', hint: '' }], false), /clock-timing__plot/);
});
