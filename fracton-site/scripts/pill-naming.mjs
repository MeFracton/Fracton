/**
 * Reads the logo of new samples whose lab gave no name ("MDMA 256 mg") by comparing their photo with those of named
 * pills. What a person read (src/lib/pill-photo-names.mjs) goes first. It names a pill only when its nearest photos all
 * have the same name and few other pills have that outline: a plain round pill has the outline of fifty designs.
 */
import { logoOf } from '../src/lib/pill-names.mjs';
import { UNREADABLE_PILLS } from '../src/lib/pill-photo-names.mjs';
import { ANGLES, distanceParts, prepare } from './pill-sorting.mjs';

/** Raise it when the rule changes, so that every photo is looked at again. */
export const NAMING_RULE = 1;
const WAVES = 14;
/** Compared in full, out of some ten thousand: those with about the same outline, however the pill lies. */
const COMPARED = 400;
/** The nearest photos that must agree: a few when the pressed-in picture matches too, otherwise many. */
const FEW = 4, MANY = 12, ALIKE = .25, SLIGHTLY_ALIKE = .15;
/** Round and oval pills are so common that only the picture counts. */
const ALIKE_IF_OVAL = .35, OVAL = 5;
/** How near the outline must be, and the share of the pills with nearly that outline that must have the name. */
const NEAR = 7, SAME_OUTLINE = 30, OWN_OUTLINE = .8;
/** A pill without a name is tried again this long, because more photos of it may come. */
const RETRY_DAYS = 60;

const turns = Array.from({ length: WAVES }, (_, wave) => Array.from({ length: ANGLES }, (_, i) => [Math.cos(2 * Math.PI * (wave + 1) * i / ANGLES), Math.sin(2 * Math.PI * (wave + 1) * i / ANGLES)]));
/** The outline as waves: the same numbers however the pill is turned, so most pills can be skipped quickly. */
const wavesOf = ({ edge }) => Float32Array.from(turns, (turn) => {
	let [x, y] = [0, 0];
	for (let i = 0; i < ANGLES; i++) { x += edge[i] * turn[i][0]; y += edge[i] * turn[i][1]; }
	return Math.hypot(x, y) / ANGLES;
});
const roughly = (a, b) => { let sum = 0; for (let i = 0; i < WAVES; i++) sum += (a[i] - b[i]) ** 2; return sum; };
const ovals = Array.from({ length: 13 }, (_, i) => 1 + i * .1).map((long) => prepare(Uint8Array.from({ length: 3 + ANGLES * 8 }, (_, i) => (i < 3 || i >= 3 + ANGLES ? 128 : Math.round(112 * Math.sqrt(long) / Math.hypot(Math.cos(2 * Math.PI * (i - 3) / ANGLES), long * Math.sin(2 * Math.PI * (i - 3) / ANGLES)))))));
const SAYS_NO_LOGO = /\b(?:no|sin|kein|without|ohne)\s+(?:logo|imprint)\b/iu;
// Druglab titles are what was found: "Ketamine" is no logo there.
const nameOf = ({ id, title, source }) => { const logo = logoOf(id, title); return logo && (logo.known || !/drug ?lab/iu.test(source || '')) ? logo : null; };

/** A function that gives the name of the logo in an entry of the photo index, or ''. */
export const pillNamer = (entries) => {
	const ready = (entry) => entry.views.map(({ vector }) => { const view = prepare(vector); return { ...view, waves: wavesOf(view) }; });
	const named = entries.flatMap((entry) => { const logo = nameOf(entry); return logo ? [{ id: entry.id, slug: logo.slug, name: logo.name, views: ready(entry) }] : []; });
	return (entry) => {
		if (SAYS_NO_LOGO.test(entry.title)) return '';
		const views = ready(entry);
		const around = named.filter(({ id }) => id !== entry.id)
			.map((other) => ({ other, rough: Math.min(...views.flatMap((a) => other.views.map((b) => roughly(a.waves, b.waves)))) }))
			.sort((a, b) => a.rough - b.rough).slice(0, COMPARED)
			.map(({ other }) => views.flatMap((a) => other.views.map((b) => ({ ...other, ...distanceParts(a, b) }))).sort((a, b) => a.away - b.away)[0]);
		const nearest = around.sort((a, b) => a.away - b.away).slice(0, MANY);
		const { slug, name } = nearest[0] || {};
		const agree = (amount) => nearest.length >= amount && nearest.slice(0, amount).every((other) => other.slug === slug);
		const picture = nearest.slice(0, FEW).map(({ alike }) => alike).sort((a, b) => a - b)[1];
		const oval = views.some((view) => ovals.some((shape) => distanceParts(view, shape).outline < OVAL));
		const sure = oval ? agree(FEW) && picture >= ALIKE_IF_OVAL : agree(FEW) && picture >= ALIKE || agree(MANY) && picture >= SLIGHTLY_ALIKE;
		if (!sure || nearest[1].outline > NEAR) return '';
		const sameOutline = around.sort((a, b) => a.outline - b.outline).slice(0, SAME_OUTLINE);
		// Of a design with few photos, all of them.
		const possible = Math.min(SAME_OUTLINE, named.filter((other) => other.slug === slug && other.id !== entry.id).length);
		return sameOutline.slice(0, possible).filter((other) => other.slug === slug).length >= possible * OWN_OUTLINE ? name : '';
	};
};

/** { [share code]: name or '' } for the pills nobody named. `known` is the result of the last time, and `now` today. */
export const nameNewPills = (entries, known = {}, now = Date.now()) => {
	const recent = new Date(now - RETRY_DAYS * 86_400_000).toISOString().slice(0, 10);
	let namer = null;
	const names = {};
	const unreadable = new Set(UNREADABLE_PILLS.split(' '));
	for (const entry of entries) {
		if (nameOf(entry) || unreadable.has(entry.id)) continue;
		const before = known[entry.id];
		names[entry.id] = before || (before === '' && !(entry.date >= recent)) ? before : (namer ||= pillNamer(entries))(entry);
	}
	return names;
};
