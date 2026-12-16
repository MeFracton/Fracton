import { getSubstanceWikiDoseRoutes, substanceWikiKey } from './substancewiki-profile.mjs';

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

/** Each phase is its own reported duration; missing phases stay missing. */
export const substanceWikiTimingForRoute = (roa) => {
	const curve = roa?.timingCurve;
	const secondsPerUnit = { seconds: 1, second: 1, minutes: 60, minute: 60, hours: 3600, hour: 3600, days: 86400, day: 86400 };
	const factor = secondsPerUnit[String(curve?.units || '').toLowerCase()];
	if (!curve || !factor) return null;
	const phase = (range) => {
		if (!Number.isFinite(range?.start) || !Number.isFinite(range?.end) || range.end <= range.start) return null;
		const seconds = (range.end - range.start) * factor;
		const units = seconds < 60 ? 'seconds' : seconds <= 3600 ? 'minutes' : 'hours';
		const amount = seconds / secondsPerUnit[units];
		const value = units === 'hours' ? Number(amount.toFixed(3)) : Math.round(amount);
		return { min: value, max: value, units };
	};
	const timing = Object.fromEntries(['onset', 'comeup', 'peak', 'offset'].map((key) => [key, phase(curve[key])]));
	const total = curve.total_duration;
	timing.total = total && (Number.isFinite(total.min) || Number.isFinite(total.max))
		? { min: Number.isFinite(total.min) ? total.min : null, max: Number.isFinite(total.max) ? total.max : null, units: curve.units } : null;
	timing.afterglow = phase(curve.after_effects);
	return Object.values(timing).some(Boolean) ? timing : null;
};

export const substanceWikiClient = {
	loadIndex: loadSubstanceWikiIndex,
	findEntry: findSubstanceWikiEntry,
	toRouteIndex: substanceWikiRouteIndex,
	timingForRoute: substanceWikiTimingForRoute,
};
