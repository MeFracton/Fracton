const text = (value) => (value == null ? '' : String(value).trim());

const numericToken = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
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
	const compact = doseTextFrom(value).replace(/,/g, '').replace(/\s+/g, '');
	// Remove only terminal sentence punctuation. Decimal points remain intact.
	const raw = compact.replace(/[.;:]+$/, '');
	if (!raw) return null;

	const match = raw.match(new RegExp(
		`^(?<qualifier><=?|>=?)?(?<min>${numericToken})(?<minPlus>\\+)?(?<minUnit>[a-zA-Zµ/]+)?(?:-(?<max>${numericToken})(?<maxPlus>\\+)?(?<maxUnit>[a-zA-Zµ/]+)?)?(?<trailingPlus>\\+)?$`,
	));
	if (!match?.groups) return null;

	const min = Number(match.groups.min);
	const max = match.groups.max == null ? min : Number(match.groups.max);
	if (!Number.isFinite(min) || !Number.isFinite(max)) return null;

	const qualifier = match.groups.qualifier || '';
	return {
		min,
		max,
		units: normalizeDoseSourceUnit(match.groups.maxUnit || match.groups.minUnit || fallbackUnit) || null,
		...(qualifier ? { qualifier } : {}),
		...(match.groups.minPlus || match.groups.maxPlus || match.groups.trailingPlus ? { plus: true } : {}),
	};
};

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
