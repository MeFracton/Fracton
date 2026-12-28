import { convertDoseAmount } from './dose-units.mjs';
import { doseInRouteUnit, parseDoseRangeWithUnit } from './dose-source-values.mjs';

// Smallest share of the bar for each kind of segment, so numbers and names fit on a phone.
const MIN_SHARE = { below: 0.08, gap: 0.1, threshold: 0.11, tier: 0.15 };
const OPEN_SHARE = 0.24;
const BEYOND_SHARE = 0.12;

// "Not established", "unknown" or "— mg": the source has no dose here, so there is nothing to draw.
const NO_VALUE = /^\s*(?:[-–—]+(?!\s*\d)|unknown\b|n\/a\b|not\b)[^\d]*$/i;

const parseTier = (value, unit) => {
	// Drop the route's own unit and remarks such as "(tentative)", which leaves just the numbers.
	let cleaned = String(value ?? '').replace(/[\u200e\u200f]/g, '').trim();
	if (unit && cleaned.toLowerCase().endsWith(unit.toLowerCase())) cleaned = cleaned.slice(0, -unit.length);
	cleaned = cleaned.replace(/\([^()]*\)/g, '').replace(/[‐‑–—−]/g, '-').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/^\s*[~≈]\s*/, '');
	// "mg of clobenzorex HCl" is still mg, and "mcg/hour" is "mcg/h".
	const perHour = (text) => text.replace(/\/(?:hours?|hr)\b/i, '/h');
	const plainUnit = perHour(String(unit || '')).match(/^[^\s(]+/)?.[0] || '';
	const range = doseInRouteUnit(parseDoseRangeWithUnit(perHour(cleaned), plainUnit), parseDoseRangeWithUnit('1', plainUnit)?.units || '');
	if (!range || !Number.isFinite(range.min) || !Number.isFinite(range.max)) return null;
	const upTo = String(range.qualifier || '').startsWith('<');
	const start = upTo ? 0 : range.min;
	// "400–600+" has no real end, so it reads as "400+".
	return { start, end: range.plus ? start : range.max };
};

/** Shares follow each segment's span, but none gets narrower than its minimum. */
const shareOut = (segments, available) => {
	const open = new Set(segments);
	let room = available;
	for (;;) {
		const span = [...open].reduce((sum, segment) => sum + segment.to - segment.from, 0);
		const small = [...open].filter((segment) => (segment.to - segment.from) / span * room < segment.min);
		if (!small.length) {
			for (const segment of open) segment.share = (segment.to - segment.from) / span * room;
			return;
		}
		for (const segment of small) {
			segment.share = segment.min;
			room -= segment.min;
			open.delete(segment);
		}
		if (!open.size) {
			const total = segments.reduce((sum, segment) => sum + segment.share, 0);
			for (const segment of segments) segment.share *= available / total;
			return;
		}
	}
};

const ticksOf = (segments) => {
	const ticks = segments.slice(1).map((segment) => ({ value: segment.from, at: segment.at }));
	const last = segments.at(-1);
	return last.to == null ? ticks : [...ticks, { value: last.to, at: last.at + last.share }];
};

/**
 * Turn a route's dose tiers into one bar that starts at zero. Every tier runs to the start of the
 * next one, unless the source leaves a gap. The bar stops where the source's last range stops, with
 * some room after it for a higher dose; "150+" runs on. Returns null when the tiers don't form a
 * rising scale.
 */
export const buildDoseScale = (rows, unit = '') => {
	const tiers = [];
	for (const row of rows || []) {
		if (NO_VALUE.test(String(row.value ?? ''))) continue;
		const range = parseTier(row.value, unit);
		if (!range) return null;
		tiers.push({ tier: row.tier, label: row.label, ...range });
	}
	if (!tiers.length) return null;
	const segments = [];
	const add = (kind, from, to, tier = null) => {
		if (to > from) segments.push({ kind, from, to, tier: tier?.tier || '', label: tier?.label || '', min: MIN_SHARE[kind === 'tier' && tier?.tier === 'threshold' ? 'threshold' : kind] });
	};

	// Sources write threshold as "5", "< 5" or "5–10", often well short of Light. All of them mean the
	// first effects start around there, so it runs from that number up to the next tier.
	const [first, next] = tiers;
	if (first.tier === 'threshold') {
		const from = first.start || first.end;
		add('below', 0, next ? Math.min(from, next.start) : from);
		if (next && from < next.start) Object.assign(first, { start: from, end: next.start });
		else tiers.shift();
	} else {
		add('below', 0, first.start);
	}
	for (const [index, tier] of tiers.entries()) {
		const following = tiers[index + 1];
		if (!following) break;
		if (following.start <= tier.start) return null;
		const end = tier.end > tier.start ? Math.min(tier.end, following.start) : following.start;
		add('tier', tier.start, end, tier);
		add('gap', end, following.start);
	}
	const last = tiers.at(-1);
	const closed = last && last.end > last.start;
	if (closed) add('tier', last.start, last.end, last);
	if (!segments.length) return null;
	const openShare = last && !closed ? OPEN_SHARE : BEYOND_SHARE;
	shareOut(segments, 1 - openShare);

	let position = 0;
	for (const segment of segments) {
		segment.at = position;
		position += segment.share;
	}
	if (last && !closed) segments.push({
		kind: 'open', from: last.start, to: null, at: position, share: openShare,
		tier: last.tier, label: last.label,
	});
	return {
		segments,
		ticks: ticksOf(segments),
	};
};

/** The same bar in another unit, or null when the units measure different things. */
export const convertDoseScale = (scale, fromUnit, toUnit) => {
	const convert = (value) => (value == null ? null : convertDoseAmount(value, fromUnit, toUnit));
	const segments = scale.segments.map((segment) => ({ ...segment, from: convert(segment.from), to: convert(segment.to) }));
	return segments.some((segment) => segment.from === null) ? null : { segments, ticks: ticksOf(segments) };
};

/**
 * Put several bars in one unit on a shared scale: the same dose sits at the same place on each.
 * The scale is linear, stretched only where a tier would otherwise be too narrow to read.
 */
export const alignDoseScales = (scales) => {
	const points = [...new Set(scales.flatMap(({ segments }) => segments.flatMap(({ from, to }) => (to == null ? [from] : [from, to]))))].sort((a, b) => a - b);
	const top = points.at(-1);
	const topIsOpen = scales.some(({ segments }) => segments.at(-1).from === top && segments.at(-1).to == null);
	const available = 1 - (topIsOpen ? OPEN_SHARE : BEYOND_SHARE);
	let widths = points.slice(1).map((point, index) => (point - points[index]) / top * available);
	const spans = scales.flatMap(({ segments }) => segments
		.filter(({ to }) => to != null)
		.map(({ from, to, min }) => ({ start: points.indexOf(from), end: points.indexOf(to), min })));
	for (let round = 0; round < 80; round += 1) {
		for (const { start, end, min } of spans) {
			const width = widths.slice(start, end).reduce((sum, value) => sum + value, 0);
			if (width < min) for (let index = start; index < end; index += 1) widths[index] *= min / width;
		}
		const total = widths.reduce((sum, value) => sum + value, 0);
		widths = widths.map((value) => value * available / total);
	}
	const at = [0];
	for (const width of widths) at.push(at.at(-1) + width);
	return scales.map((scale) => {
		const segments = scale.segments.map((segment) => {
			const start = at[points.indexOf(segment.from)];
			if (segment.to != null) return { ...segment, at: start, share: at[points.indexOf(segment.to)] - start };
			// "150 and up" runs on to the end.
			return { ...segment, at: start, share: 1 - start };
		});
		return { segments, ticks: ticksOf(segments) };
	});
};

/** Where a dose sits on the bar, from 0 to 1. Past the last number it keeps moving but never leaves. */
export const doseScalePosition = (scale, dose) => {
	if (!scale || !Number.isFinite(dose) || dose <= 0) return null;
	const segment = scale.segments.find((item) => item.to != null && dose < item.to) || scale.segments.at(-1);
	if (segment.to != null && dose <= segment.to) return segment.at + segment.share * Math.max(0, (dose - segment.from) / (segment.to - segment.from));
	// Past a bar that stops, the marker stands in the empty room after it.
	const [edge, start, room] = segment.to == null
		? [segment.from, segment.at, segment.share]
		: [segment.to, segment.at + segment.share, 1 - segment.at - segment.share];
	const beyond = (dose - edge) / (edge * 0.5);
	return start + room * (beyond / (1 + beyond)) * 0.95;
};

/** "Above heavy" for a dose past the end of the source's last range, otherwise an empty string. */
export const aboveLastTier = (rows, unit, dose) => {
	const listed = (rows || []).filter((row) => row && !NO_VALUE.test(String(row.value ?? '')) && String(row.value ?? '').trim());
	const last = listed.at(-1);
	const range = last && parseTier(last.value, unit);
	if (!range || range.end <= range.start || !(dose > range.end)) return '';
	return `Above ${String(last.label || last.tier).toLowerCase()}`;
};
