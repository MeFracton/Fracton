import { renderTimingBreakdown } from './timing-breakdown.mjs';
import { buildSubstanceWikiTimingRoutes, getSubstanceWikiDoseRoutes, substanceWikiKey, substanceWikiSequentialPhases } from './substancewiki-profile.mjs';

let indexPromise = null;

// A refresh from More → Sources (substancewiki-local.ts) replaces the bundled copy.
if (typeof window !== 'undefined') {
	window.addEventListener('dosing:substancewiki-data-changed', () => { indexPromise = null; });
}

const fetchBundledIndex = () => fetch('/substancewiki-profiles.json', { headers: { Accept: 'application/json' } })
	.then((response) => {
		if (!response.ok) throw new Error('SubstanceWiki dose profiles unavailable.');
		return response.json();
	});

export const loadSubstanceWikiIndex = () => {
	if (!indexPromise) {
		const local = typeof window !== 'undefined' ? window.dosingSubstanceWikiData : null;
		indexPromise = (local?.loadIndex ? local.loadIndex() : fetchBundledIndex())
			.catch((error) => { indexPromise = null; throw error; });
	}
	return indexPromise;
};

/** Prefer the mapped page and canonical identity before an unambiguous alias. */
export const findSubstanceWikiEntry = (index, candidates) => {
	const entries = Object.values(index?.entries || {});
	const keys = [...new Set(candidates.map(substanceWikiKey).filter(Boolean))];
	for (const key of keys) {
		if (index?.entries?.[key]) return index.entries[key];
		const canonical = entries.find((entry) => [entry.slug, entry.name, entry.title].some((value) => substanceWikiKey(value) === key));
		if (canonical) return canonical;
		const mapped = entries.find((entry) => substanceWikiKey(entry.siteSlug) === key);
		if (mapped) return mapped;
	}
	const aliases = entries.filter((entry) => (entry.commonNames || []).some((value) => keys.includes(substanceWikiKey(value))));
	return aliases.length === 1 ? aliases[0] : null;
};

export const formatSubstanceWikiDoseRange = (range) => {
	if (!range || !Number.isFinite(range.min) || !Number.isFinite(range.max)) return '';
	const qualifier = ['<', '>', '<=', '>='].includes(range.qualifier) ? `${range.qualifier} ` : '';
	const value = range.min === range.max ? String(range.min) : `${range.min}–${range.max}`;
	return `${qualifier}${value}${range.plus ? '+' : ''}`;
};

/** Interactive dose guidance uses only complete numeric ranges reported by this source. */
export const substanceWikiRouteIndex = (entry) => {
	const routes = {};
	for (const roa of getSubstanceWikiDoseRoutes(entry)) {
		const values = Object.fromEntries(['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous']
			.map((tier) => [tier, formatSubstanceWikiDoseRange(roa.dose[tier])]).filter(([, value]) => value));
		if (Object.keys(values).length) routes[roa.name] = { unit: roa.dose.units || '', ...values };
	}
	return routes;
};

/**
 * Convert only confirmed clock-time SubstanceWiki curves into sequential phase durations for
 * the Journal / Active Now engine. Unconfirmed legacy curves (meaning: "unknown") and partial
 * curves return null so they never fabricate personal experience curves.
 */
export const substanceWikiTimingForRoute = (roa) => {
	const curve = roa?.timingCurve;
	const seq = substanceWikiSequentialPhases(curve);
	if (!seq) return null;
	const toRange = (hours) => {
		if (!Number.isFinite(hours) || hours <= 0) return null;
		const seconds = hours * 3600;
		const units = seconds < 60 ? 'seconds' : seconds <= 3600 ? 'minutes' : 'hours';
		const scale = { seconds: 3600, minutes: 60, hours: 1 }[units];
		const amount = hours * scale;
		const value = units === 'hours' ? Number(amount.toFixed(3)) : Math.round(amount);
		return value > 0 ? { min: value, max: value, units } : null;
	};
	const [route] = buildSubstanceWikiTimingRoutes([roa]);
	if (!route?.breakdown || seq.t4 <= 0) return null;
	const timing = {
		onset: toRange(seq.onsetHours),
		comeup: toRange(seq.comeupHours),
		peak: toRange(seq.peakHours),
		offset: toRange(seq.offsetHours),
		// The last model boundary is independent of observed effect duration.
		total: toRange(seq.t4),
		clock: { bounds: [seq.t1, seq.t2, seq.t3, seq.t4], points: route.points },
		breakdown: route.breakdown,
		evidence: route.evidence,
		context: [route.inlineBadge?.label, route.inlineContext].filter(Boolean).join(' · '),
		afterglow: toRange(seq.afterHours),
	};
	return timing;
};

const phaseHours = (phase, key) => {
	const perHour = { seconds: 3600, minutes: 60, hours: 1, days: 1 / 24 }[phase?.units || 'minutes'];
	const value = phase?.[key];
	return typeof value === 'number' && value > 0 && perHour ? value / perHour : null;
};

/**
 * The timing source a new Journal entry starts with. Custom comes first, then PsychonautWiki when
 * it can draw a graph. If it can't, the best other source that can takes over, as long as it ends
 * roughly where PsychonautWiki's total says. Measured or reported times go before estimates.
 */
export const defaultTimingSource = (sources, order) => {
	const available = order.filter((source) => sources?.[source]);
	if (available.includes('custom')) return 'custom';
	const canDraw = (source) => {
		const timing = sources[source];
		return Boolean(timing.clock || ((timing.comeup || timing.peak) && (timing.offset || timing.total)));
	};
	const main = sources?.psychonautwiki;
	if (main && canDraw('psychonautwiki')) return 'psychonautwiki';
	const low = phaseHours(main?.total, 'min') ?? phaseHours(main?.total, 'max');
	const high = phaseHours(main?.total, 'max') ?? low;
	const fits = (source) => {
		const end = sources[source].clock?.bounds[3] ?? phaseHours(sources[source].total, 'max');
		return low == null || end == null || (end >= low * 0.75 && end <= high * 1.25);
	};
	const detail = (source) => ['onset', 'comeup', 'peak', 'offset', 'total', 'afterglow'].filter((key) => sources[source][key]).length;
	const isEstimate = (source) => Number(sources[source].evidence === 'extrapolated_timing');
	const best = available.filter((source) => canDraw(source) && fits(source))
		.sort((left, right) => isEstimate(left) - isEstimate(right) || detail(right) - detail(left))[0];
	return best || (main ? 'psychonautwiki' : available.sort((left, right) => detail(right) - detail(left))[0] || '');
};

export const substanceWikiClient = {
	defaultTimingSource,
	loadIndex: loadSubstanceWikiIndex,
	findEntry: findSubstanceWikiEntry,
	toRouteIndex: substanceWikiRouteIndex,
	timingForRoute: substanceWikiTimingForRoute,
	renderTimingBreakdown,
};
