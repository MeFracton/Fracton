/**
 * Gives new samples of a name with more than one design ("Louis Vuitton") the number of theirs, by comparing their
 * photo with the ones a person sorted (src/lib/pill-design-codes.mjs). Tested on those by leaving each out in turn:
 * 74% get the right number, 0.3% a wrong one and the rest none, which is why it is this strict. A sample
 * without a number is still in the page with all results of the name.
 */
import { PILL_DESIGN_CODES, UNCLEAR_PILLS } from '../src/lib/pill-design-codes.mjs';
import { logoOf } from '../src/lib/pill-names.mjs';

export const ANGLES = 48;
const RINGS = 7, OUTLINE = 3, RELIEF = OUTLINE + ANGLES, POINTS = ANGLES * RINGS;
/** How near the photos must be, and how much nearer than those of the next design. */
const NEAR = 10, CLEARLY = 2;
/** Per design; more of the same say nothing new. */
const COMPARED = 60;

export const prepare = (vector) => {
	const edge = Float32Array.from({ length: ANGLES }, (_, i) => vector[OUTLINE + i]);
	const slope = Float32Array.from({ length: ANGLES }, (_, i) => edge[(i + 1) % ANGLES] - edge[(i + ANGLES - 1) % ANGLES]);
	const relief = Float32Array.from({ length: POINTS }, (_, i) => (vector[RELIEF + i] - 128) * (i % RINGS === RINGS - 1 ? .5 : 1));
	const size = Math.sqrt(relief.reduce((sum, value) => sum + value * value, 0)) || 1;
	return { edge, slope, relief: relief.map((value) => value / size) };
};
/** The outline first, then how alike the pressed-in picture is in the turns where the outlines fit best. */
export const distanceParts = (a, b) => {
	const errors = new Float32Array(ANGLES);
	let best = Infinity;
	for (let turn = 0; turn < ANGLES; turn++) {
		let sum = 0;
		for (let i = 0; i < ANGLES; i++) {
			const j = (i + turn) % ANGLES;
			sum += (a.edge[i] - b.edge[j]) ** 2 + .8 * (a.slope[i] - b.slope[j]) ** 2;
		}
		errors[turn] = Math.sqrt(sum / ANGLES);
		best = Math.min(best, errors[turn]);
	}
	let alike = -1;
	for (let turn = 0; turn < ANGLES; turn++) {
		if (errors[turn] > best + 2.5) continue;
		let same = 0;
		for (let i = 0; i < POINTS; i++) same += a.relief[i] * b.relief[(i + turn * RINGS) % POINTS];
		alike = Math.max(alike, same);
	}
	return { outline: best, alike, away: best + 12 * Math.max(0, .5 - alike) };
};
const distance = (a, b) => distanceParts(a, b).away;
const nearest = (views, others) => Math.min(...views.flatMap((view) => others.map((other) => distance(view, other))));
const spreadOut = (list, amount) => (list.length <= amount ? list : Array.from({ length: amount }, (_, i) => list[Math.floor(i * list.length / amount)]));

/** `entries` are those of the photo index: { id: share code, title, views: [{ vector }] }. `names` is what nameNewPills() made of them. Returns { [share code]: number } for the ones nobody sorted. */
export const sortNewPills = (entries, names = {}, sorted = PILL_DESIGN_CODES) => {
	const byCode = new Map(entries.map((entry) => [entry.id, entry]));
	const person = new Set([...Object.values(sorted).flatMap((designs) => designs.flatMap(([, codes]) => codes.split(' '))), ...UNCLEAR_PILLS.split(' ')]);
	const viewsOf = (entry) => entry.prepared ||= entry.views.map(({ vector }) => prepare(vector));
	const examples = new Map();
	const examplesOf = (slug) => {
		if (!examples.has(slug)) examples.set(slug, sorted[slug].map(([, codes]) => spreadOut(codes.split(' ').filter((code) => byCode.has(code)), COMPARED).map((code) => viewsOf(byCode.get(code)))));
		return examples.get(slug);
	};
	const numbers = {};
	for (const entry of entries) {
		const slug = person.has(entry.id) ? '' : logoOf(entry.id, entry.title, names[entry.id])?.slug;
		if (!slug || !Object.hasOwn(sorted, slug)) continue;
		const [first, second] = examplesOf(slug).map((others, index) => {
			const best = others.map((views) => nearest(viewsOf(entry), views)).sort((a, b) => a - b).slice(0, 3);
			return { number: index + 1, away: best.length ? best.reduce((sum, value) => sum + value, 0) / best.length : Infinity };
		}).sort((a, b) => a.away - b.away);
		if (first.away < NEAR && (second?.away ?? Infinity) - first.away > CLEARLY) numbers[entry.id] = first.number;
	}
	return numbers;
};
