import { convertDoseAmount } from './dose-units.mjs';

const text = (value) => (value == null ? '' : String(value).trim());

const numericToken = '(?:\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?|[.,]\\d+)';
const parseNumber = (token) => Number(/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(token)
	? token.replaceAll(',', '') : token.replace(',', '.'));
const doseWarningPattern = /\b(?:warning|caution|danger(?:ous)?|unsafe)\b/i;

/** Normalise source unit spellings without changing their dimensional meaning. */
export const normalizeDoseSourceUnit = (unit) =>
	text(unit)
		.replace(/Ãƒâ€šÃ‚Âµg/g, 'ug')
		.replace(/Ã‚Âµg/g, 'ug')
		.replace(/Âµg/g, 'ug')
		.replace(/µg/g, 'ug')
		.replace(/^mcg$/i, 'ug');

const doseTextFrom = (value) => {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return text(value);
	for (const key of ['value', 'amount', 'dose', 'range']) {
		if (value[key] != null) return text(value[key]);
	}
	return '';
};

/* Parse loosely formatted source values. Keeps comparison signs and TripSit's trailing plus. */
export const parseDoseRangeWithUnit = (value, fallbackUnit = '') => {
	const compact = doseTextFrom(value).replace(/μ/g, 'µ').replace(/\s+/g, '');
	// Remove only terminal sentence punctuation. Decimal points remain intact.
	const raw = compact.replace(/[.;:]+$/, '');
	if (!raw) return null;

	const match = raw.match(new RegExp(
		`^(?<qualifier><=?|>=?)?(?<min>${numericToken})(?<minPlus>\\+)?(?<minUnit>[a-zA-Zµ/]+)?(?:-(?<max>${numericToken})(?<maxPlus>\\+)?(?<maxUnit>[a-zA-Zµ/]+)?)?(?<trailingPlus>\\+)?$`,
	));
	if (!match?.groups) return null;

	const units = normalizeDoseSourceUnit(match.groups.minUnit || match.groups.maxUnit || fallbackUnit) || null;
	const min = parseNumber(match.groups.min);
	let max = match.groups.max == null ? min : parseNumber(match.groups.max);
	if (match.groups.maxUnit && match.groups.minUnit) {
		max = convertDoseAmount(max, normalizeDoseSourceUnit(match.groups.maxUnit), units);
	}
	if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return null;

	const qualifier = match.groups.qualifier || '';
	return {
		min,
		max,
		units,
		...(qualifier ? { qualifier } : {}),
		...(match.groups.minPlus || match.groups.maxPlus || match.groups.trailingPlus ? { plus: true } : {}),
	};
};

// All numeric consumers (including the journal and sample charts) use one unit per route.
export const doseInRouteUnit = (range, unit) => {
	if (!range || typeof range !== 'object') return range;
	const convert = (n) => n == null || !unit || !range.units || range.units === unit
		? n : convertDoseAmount(n, range.units, unit);
	const min = convert(range.min);
	const max = convert(range.max);
	if ((range.min != null && !Number.isFinite(min)) || (range.max != null && !Number.isFinite(max))
		|| (min != null && max != null && min > max)) return null;
	return { ...range, min, max, ...(range.units && unit ? { units: unit } : {}) };
};

// Older device snapshots may contain ranges whose original endpoint units were lost.
// Drop invalid tiers until a source refresh supplies the original data.
export const validateStoredDoses = (index) => {
	for (const entry of Object.values(index.entries || {})) {
		for (const { dose } of entry.roas || []) {
			if (!dose) continue;
			for (const key of ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous']) {
				if (dose[key] != null) dose[key] = doseInRouteUnit(dose[key], dose.units);
			}
		}
	}
	return index;
};

// PsychonautWiki publishes threshold and heavy as one number each ("Threshold 5 mg", "Heavy 150 mg +").
// Earlier imports stored them as "< 5" and "> 150", or as bare numbers, and those copies are still in
// the dataset and on devices.
export const plainPwDoses = (roas) => (Array.isArray(roas) ? roas : []).map((roa) => {
	if (!roa?.dose) return roa;
	const dose = { ...roa.dose };
	if (dose.threshold?.qualifier === '<') {
		const { qualifier, ...threshold } = dose.threshold;
		dose.threshold = threshold;
	}
	if (typeof dose.heavy === 'number') dose.heavy = { min: dose.heavy, max: dose.heavy, plus: true };
	else if (dose.heavy?.qualifier === '>') {
		const { qualifier, ...heavy } = dose.heavy;
		dose.heavy = { ...heavy, plus: true };
	}
	return { ...roa, dose };
});

/** Return a source note only when it contains a safety warning. */
export const doseWarningFromText = (value) => {
	const raw = text(value).replace(/\s+/g, ' ');
	if (!raw || !doseWarningPattern.test(raw)) return '';
	return raw.replace(/^note\s*:\s*/i, '').trim();
};

/* Pull warning text out of source dose values (beside a value, in a note or in an array). */
export const collectDoseWarnings = (...values) => {
	const found = [];
	const visit = (value) => {
		if (Array.isArray(value)) {
			value.forEach(visit);
			return;
		}
		if (typeof value === 'string') {
			const warning = doseWarningFromText(value);
			if (warning) found.push(warning);
			return;
		}
		if (!value || typeof value !== 'object') return;
		for (const child of Object.values(value)) visit(child);
	};
	values.forEach(visit);
	return [...new Map(found.map((warning) => [warning.toLowerCase(), warning])).values()];
};

/** Parse a dose tier's boundary number while preserving leading qualifiers (`<`, `<=`, `>`, `>=`). */
export const parseDoseTierBound = (value) => {
	if (value == null) return null;
	if (typeof value === 'number') return Number.isFinite(value) ? { qualifier: '', value } : null;
	if (typeof value === 'object' && !Array.isArray(value)) {
		const rawNum = Number.isFinite(value.min) ? value.min : Number.isFinite(value.max) ? value.max : null;
		if (rawNum === null) return null;
		const q = String(value.qualifier || '').trim();
		const qualifier = q === '≤' ? '<=' : q === '≥' ? '>=' : ['<', '<=', '>', '>='].includes(q) ? q : '';
		return { qualifier, value: rawNum };
	}
	const cleaned = text(value)
		.replace(/(\d)[\u00a0\u202f ](?=\d{3}(?!\d))/g, '$1')
		.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
	const match = cleaned.match(/^(<=|>=|\u2264|\u2265|<|>|~|\u2248)?\s*(\d+(?:[.,]\d+)?|\.\d+)/u);
	if (!match) return null;
	const rawOp = match[1] || '';
	const parsed = Number.parseFloat(match[2].replace(',', '.'));
	if (!Number.isFinite(parsed)) return null;
	const qualifier = rawOp === '\u2264' ? '<=' : rawOp === '\u2265' ? '>=' : ['<', '<=', '>', '>='].includes(rawOp) ? rawOp : '';
	return { qualifier, value: parsed };
};

/** Return the heaviest tier reached by a numeric dose, honoring qualified bounds (`>`, `>=`, `<`, `<=`). */
export const classifyDoseTier = (dose, doseData, tiers) => {
	const amount = Number(dose);
	if (!doseData || !Number.isFinite(amount) || amount <= 0) return null;
	for (let index = tiers.length - 1; index >= 0; index -= 1) {
		const tier = tiers[index];
		const bound = parseDoseTierBound(doseData[tier.key]);
		if (!bound) continue;
		if (tier.key === 'threshold' && (bound.qualifier === '<' || bound.qualifier === '<=')) {
			return tier;
		}
		const reached = bound.qualifier === '>' ? amount > bound.value : amount >= bound.value;
		if (reached) return tier;
	}
	return null;
};
