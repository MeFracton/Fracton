import { parseDoseRangeWithUnit, normalizeDoseSourceUnit } from './dose-source-values.mjs';

const text = (value) => value == null ? '' : String(value).trim();
const list = (value) => Array.isArray(value) ? value : [];
const unique = (values) => [...new Map(values.map(text).filter(Boolean).map((value) => [value.toLowerCase(), value])).values()];
const finite = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

export const substanceWikiKey = (value) => text(value)
	.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
	.replace(/[αΑ]/g, 'alpha').replace(/[βΒ]/g, 'beta').replace(/[Δδ]/g, 'delta')
	.toLowerCase().replace(/&/g, ' and ').replace(/\+/g, ' plus ')
	.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const substanceWikiRoute = (value) => {
	const key = text(value).toLowerCase();
	return ({ intranasal: 'insufflated', nasal: 'insufflated', in: 'insufflated', iv: 'intravenous', im: 'intramuscular', plugged: 'rectal', vaporised: 'vaporized', vaped: 'vaporized' })[key] || key;
};

/** Only parse complete numeric values. Study descriptions and material qualifiers stay as text. */
export const parseSubstanceWikiDose = (value, units = '') => {
	const raw = text(value).replace(/[–—−‑]/g, '-').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/μ/g, 'µ');
	if (/\d,\d/.test(raw) && !/^\s*[<>]?[=]?\s*\d{1,3}(?:,\d{3})+(?:\.\d+)?\s*[a-zµ/]*\s*$/i.test(raw)) return null;
	// A qualified unit cannot safely be compared with an unqualified mass or volume.
	const unit = normalizeDoseSourceUnit(text(units).replace(/μ/g, 'µ'));
	if (unit && !/^(?:mg|g|ug|ml|drops?|tablets?|mg\/kg|ug\/kg|mg\/day|ug\/day|mg\/kg\/day|mcg\/hour|mcg\/day|mcg\/hr|ug\/kg\/min|mcg\/kg\/hour)$/i.test(unit)) return null;
	const parsed = parseDoseRangeWithUnit(raw, unit);
	if (!parsed || parsed.min > parsed.max) return null;
	const explicitUnits = [...raw.matchAll(/[a-zµ]+(?:\/[a-z]+)*/gi)].map((match) => normalizeDoseSourceUnit(match[0]).toLowerCase());
	if (new Set(explicitUnits).size > 1) return null;
	if (unit && explicitUnits.length && explicitUnits[0] !== unit.toLowerCase()) return null;
	return parsed;
};

const safeUrl = (value) => {
	try { const url = new URL(text(value)); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; }
	catch { return ''; }
};

export const normalizeSubstanceWikiProfile = (profile) => {
	if (!profile || typeof profile !== 'object' || !text(profile.drug_name)) return null;
	const name = text(profile.drug_name);
	const routeEntries = list(profile.dosages?.routes_of_administration);
	const curves = list(profile.duration_curves);
	const roas = routeEntries.map((route) => {
		const rawValues = Object.fromEntries(Object.entries(route?.dose_ranges || {}).filter(([, value]) => text(value)).map(([key, value]) => [key, text(value)]));
		const dose = Object.keys(rawValues).length ? {
			units: text(route.units),
			rawValues,
			...Object.fromEntries(Object.entries(rawValues).map(([tier, value]) => [tier, parseSubstanceWikiDose(value, route.units)])),
		} : null;
		return {
			name: substanceWikiRoute(route.route),
			sourceRoute: text(route.route),
			dose,
			notes: text(route.notes),
			...(route.formulation ? { formulation: text(route.formulation) } : {}),
			...(route.dose_provenance ? { doseProvenance: structuredClone(route.dose_provenance) } : {}),
		};
	}).filter((route) => route.name);
	for (const curve of curves) {
		const name = substanceWikiRoute(curve.method);
		const raw = curve.duration_curve || curve.partial_duration_curve;
		if (!name || !raw) continue;
		const matching = roas.find((route) => route.name === name && !route.timingCurve);
		const timing = { ...structuredClone(raw), partial: Boolean(curve.partial_duration_curve) };
		if (matching) matching.timingCurve = timing;
		else roas.push({ name, sourceRoute: text(curve.method), dose: null, notes: '', timingCurve: timing });
	}
	const interactions = Object.fromEntries(['dangerous', 'unsafe', 'caution'].map((level) => [level, unique(list(profile.interactions?.[level]))]));
	return {
		slug: substanceWikiKey(name), name,
		commonNames: unique(list(profile.alternative_names)),
		categories: unique(list(profile.categories)),
		class: { chemical: unique([profile.chemical_class]), psychoactive: unique([profile.psychoactive_class]) },
		halfLife: text(profile.half_life),
		notes: text(profile.notes),
		addictionPotential: text(profile.addiction_potential),
		tolerance: profile.tolerance ? structuredClone(profile.tolerance) : null,
		interactions,
		subjectiveEffects: unique(list(profile.subjective_effects)),
		timingText: Object.fromEntries(Object.entries(profile.duration || {}).map(([key, value]) => [key, text(value)]).filter(([, value]) => value)),
		citations: list(profile.citations).map((citation) => ({ name: text(citation?.name), url: safeUrl(citation?.reference) })).filter((citation) => citation.name && citation.url),
		url: `https://substance.wiki/api/info?name=${encodeURIComponent(name)}`,
		roas,
		origin: 'substancewiki',
		// Preserve every original qualifier, provenance record, and optional field for future refreshes.
		rawProfile: structuredClone(profile),
	};
};

/** Dose tables must not turn measurement definitions or schema placeholders into intensity tiers. */
export const getSubstanceWikiDoseRoutes = (profile) => {
	if (substanceWikiKey(profile?.slug || profile?.name) === 'alcohol') return [];
	return list(profile?.roas).flatMap((roa) => {
		if (!roa.dose) return [];
		const rawValues = Object.fromEntries(Object.entries(roa.dose.rawValues || {}).filter(([tier, value]) => {
			const provenance = roa.doseProvenance?.[tier];
			const context = [value, provenance?.note, provenance?.analyte_basis].map(text).join(' ');
			return !/\b(?:measurement reference only|required common schema slot)\b/i.test(context);
		}));
		if (!Object.keys(rawValues).length) return [];
		const dose = { ...roa.dose, rawValues };
		for (const tier of Object.keys(roa.dose.rawValues || {})) {
			if (!(tier in rawValues)) dose[tier] = null;
		}
		return [{ ...roa, dose }];
	});
};

const hoursFactor = (unit) => ({ hours: 1, hour: 1, minutes: 1 / 60, minute: 1 / 60, seconds: 1 / 3600, second: 1 / 3600, days: 24, day: 24 })[text(unit).toLowerCase()] ?? null;
const numberText = (value) => Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)));
const timeLabel = (phase, units) => {
	const start = finite(phase?.start ?? phase?.min);
	const end = finite(phase?.end ?? phase?.max);
	if (start == null && end == null) return '';
	const factor = hoursFactor(units);
	const maxHours = (end ?? start) * factor;
	const displayUnit = maxHours < 1 / 60 ? 'seconds' : maxHours <= 1 ? 'minutes' : 'hours';
	const scale = factor / hoursFactor(displayUnit);
	const format = (value) => numberText(displayUnit === 'hours' ? value * scale : Math.round(value * scale));
	return `${start == null ? 'Up to ' : end == null ? 'From ' : ''}${start == null ? format(end) : end == null || start === end ? format(start) : `${format(start)}-${format(end)}`} ${displayUnit}`;
};

/** Build a timeline from reported phase lengths; never infer missing phases from gaps. */
export const buildSubstanceWikiTimingRoutes = (roas) => list(roas).map((roa, index) => {
	const curve = roa.timingCurve;
	const factor = hoursFactor(curve?.units);
	if (!curve || factor == null) return null;
	const phaseLength = (phase) => {
		const start = finite(phase?.start);
		const end = finite(phase?.end);
		return start == null || end == null || end < start ? null : (end - start) * factor;
	};
	const durationLabel = (hours) => timeLabel({ min: hours, max: hours }, 'hours');
	const phaseDefinitions = [
		['onset', 'Onset', '#58a6ff', curve.onset],
		['comeup', 'Comeup', '#7c5cff', curve.comeup],
		['peak', 'Peak', '#f471b5', curve.peak],
		['offset', 'Offset', '#f5a524', curve.offset],
	];
	let cursor = 0;
	const segments = phaseDefinitions.map(([key, label, color, phase]) => {
		const hours = phaseLength(phase);
		if (hours == null || hours <= 0) return null;
		const start = cursor;
		cursor += hours;
		const value = durationLabel(hours);
		return {
			key, label: value, name: label, phase: label, value, color, start, end: cursor,
			sourceStart: phase.start * factor,
			sourceEnd: phase.end * factor,
		};
	}).filter(Boolean);
	const totalMin = finite(curve.total_duration?.min);
	const totalMax = finite(curve.total_duration?.max);
	const totalMidpoint = totalMin == null ? totalMax : totalMax == null ? totalMin : (totalMin + totalMax) / 2;
	const totalHours = Math.max(cursor, (totalMidpoint ?? 0) * factor);
	if (totalHours <= 0) return null;
	const onset = segments.find((segment) => segment.key === 'onset');
	const comeup = segments.find((segment) => segment.key === 'comeup');
	const peak = segments.find((segment) => segment.key === 'peak');
	const offset = segments.find((segment) => segment.key === 'offset');
	const complete = !curve.partial && onset && peak && offset;
	const points = complete ? [
		[0, 0], [onset.end, 0],
		// Break the line when the source does not report a comeup duration.
		...(comeup ? [[comeup.end, 1]] : [[peak.start, null], [peak.start, 1]]),
		[peak.end, 1], [offset.end, 0],
	] : [];
	const afterEffectsHours = phaseLength(curve.after_effects);
	return {
		route: `${text(roa.sourceRoute || roa.name).replace(/\b\w/g, (char) => char.toUpperCase())}${roa.profileName ? ` · ${roa.profileName}` : ''}`, routeId: roa.name,
		color: ['#58a6ff', '#f471b5', '#63d5ae', '#f5a524'][index % 4],
		totalHours, phaseTotalHours: cursor,
		totalLabel: timeLabel(curve.total_duration, curve.units) || 'Source timing',
		limitedTiming: !complete,
		segments,
		points,
		markers: complete ? [...new Set([onset.end, peak.start, peak.end])] : [],
		phaseLabels: segments.map((segment) => segment.phase),
		phaseWindows: segments.map(({ start, end }) => ({ start, end })),
		afterEffects: afterEffectsHours != null && afterEffectsHours > 0 ? [{ key: 'afterglow', value: durationLabel(afterEffectsHours) }] : [],
	};
}).filter(Boolean);
