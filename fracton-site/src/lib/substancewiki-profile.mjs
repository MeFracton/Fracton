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

const textList = (value, max) => list(value).map(text).filter(Boolean).slice(0, max);

const isExtendedReleaseChart = (data) => /\b(?:extended[- ]release|polistirex|sustained[- ]release|controlled[- ]release|modified[- ]release|xr|er|cr|sr)\b/i
	.test(`${text(data?.formulation)} ${text(data?.label)}`);

const evidenceRank = (evidence) => ({ published_timing: 0, anecdotal_timing: 1, extrapolated_timing: 2 })[evidence] ?? 3;

const doseSortValue = (label) => {
	const match = text(label).match(/(\d+(?:\.\d+)?)\s*(µg|ug|mcg|mg|g)\b/i);
	if (!match) return null;
	const amount = Number(match[1]);
	const unit = match[2].toLowerCase();
	const factor = unit === 'g' ? 1e6 : unit === 'mg' ? 1e3 : 1;
	return Number.isFinite(amount) ? amount * factor : null;
};

/** Compact pill disambiguator when a single route has multiple clinical studies or formulations. */
const shortVariantLabel = (data) => {
	const label = text(data?.label);
	const form = text(data?.formulation);
	if (/\bpolistirex\b/i.test(`${label} ${form}`)) return 'Polistirex ER';
	if (/\b(?:extended[- ]release|sustained[- ]release|controlled[- ]release|xr|er)\b/i.test(`${label} ${form}`)) return 'ER';
	if (/\bimmediate[- ]release\b/i.test(`${label} ${form}`)) return 'IR';
	if (/\bfreebase\b/i.test(`${label} ${form}`)) return 'Freebase';
	if (/\bequal\s+thc\s+and\s+cbd\b/i.test(`${label} ${form}`)) return 'THC + CBD';
	const thcMatch = label.match(/(\d+(?:\.\d+)?\s*mg\s+THC)\b/i);
	if (thcMatch) return thcMatch[1];
	const doseMatch = label.match(/\b(\d+(?:\.\d+)?\s*(?:µg|ug|mcg|mg|g))\b/i);
	if (doseMatch) return doseMatch[1].replace(/\bug\b/i, 'µg');
	if (/self-rated sedation/i.test(label)) return 'Sedation';
	if (/drug effect versus placebo/i.test(label)) return 'Drug effect';
	const parts = label.split(/\s*[·—-]\s*/).map(text).filter(Boolean);
	const candidate = parts.find((part) => !/^(?:oral|swallowed|insufflated|intranasal|vaporized|smoked|sublingual|rectal|iv|im|buccal)\b/i.test(part)) || parts[parts.length - 1] || '';
	return candidate.length > 22 ? `${candidate.slice(0, 21).trim()}…` : candidate;
};

/** What a confirmed timeline is based on, for the "About this timeline" dialog. */
const substanceWikiChartSource = (data, { evidence = '', reviewed = false, reviewNote = '' } = {}) => {
	const reference = text(data?.curve?.reference);
	return {
		label: text(data?.label),
		evidence: text(evidence || data?.evidence),
		reviewed: Boolean(reviewed),
		formulation: text(data?.formulation),
		summary: text(reviewNote) || (/^https?:/i.test(reference) ? '' : reference),
		totalNote: text(data?.curve?.total_duration?.note),
		confidence: text(data?.hypothesis?.confidence),
		limitations: textList(data?.limitations, 6),
		warnings: textList(data?.warnings, 4),
		sources: list(data?.sources).map((source) => ({ title: text(source?.title), url: safeUrl(source?.url) }))
			.filter((source) => source.title && source.url).slice(0, 12),
	};
};

const hasFinitePhase = (phase) => finite(phase?.start) != null && finite(phase?.end) != null && phase.end >= phase.start;

const normalizeChartTiming = (data, { evidence = '', status = '', reviewNote = '' } = {}) => {
	if (!hasFinitePhase(data?.curve?.onset) || !hasFinitePhase(data?.curve?.peak) || !hasFinitePhase(data?.curve?.offset)) return null;
	const points = list(data.visualization?.points)
		.filter((point) => Array.isArray(point) && point.length === 2 && point.every((value) => typeof value === 'number' && Number.isFinite(value)));
	const anchors = list(data.visualization?.reported_anchors)
		.filter((anchor) => ['onset', 'peak', 'offset', 'total_duration'].includes(anchor?.phase)
			&& Number.isFinite(anchor.start) && Number.isFinite(anchor.end) && anchor.end >= anchor.start)
		.map((anchor) => ({ phase: anchor.phase, start: anchor.start, end: anchor.end, approximate: Boolean(anchor.approximate) }));
	const residualRaw = data.visualization?.residual_tail;
	const residualTail = (residualRaw || data.hypothesis?.residual_may_exceed_end) ? {
		end: finite(residualRaw?.end),
		note: text(residualRaw?.note),
		open: Boolean(data.hypothesis?.residual_may_exceed_end),
	} : null;
	const comeupWindow = data.curve.comeup || data.hypothesis?.windows?.come_up || null;
	const normalizedEvidence = text(evidence || data.evidence);
	const normalizedStatus = text(status || data.status || 'unreviewed');
	return {
		...structuredClone(data.curve),
		...(comeupWindow && finite(comeupWindow.start) != null && finite(comeupWindow.end) != null && comeupWindow.end >= comeupWindow.start
			? { comeup: { start: comeupWindow.start, end: comeupWindow.end } }
			: {}),
		partial: false,
		meaning: 'phase_windows',
		chart: true,
		chartId: text(data.id),
		variantLabel: shortVariantLabel(data),
		anchors,
		evidence: normalizedEvidence,
		status: normalizedStatus,
		intensityMeasured: Boolean(data.visualization?.intensity_measured),
		interpolation: text(data.visualization?.interpolation),
		...(residualTail ? { residualTail } : {}),
		...(points.length > 2 ? { schematicPoints: points } : {}),
		source: substanceWikiChartSource(data, { evidence: normalizedEvidence, reviewed: normalizedStatus === 'reviewed', reviewNote }),
	};
};

const normalizeStudyTiming = (study) => {
	if (!study || study.context?.clockOrigin !== 'administration') return null;
	const route = substanceWikiRoute(study.context?.route);
	if (!route || !text(study.units)) return null;
	const byKey = (key) => list(study.points).find((point) => point?.key === key);
	const onset = byKey('onset');
	const peak = byKey('maximum') || byKey('peak');
	const offset = byKey('offset');
	if (!onset && !peak && !offset) return null;
	const pointWindow = (point) => {
		const mean = finite(point?.mean);
		const min = finite(point?.participantRange?.min);
		const max = finite(point?.participantRange?.max);
		if (mean == null && min == null && max == null) return null;
		const center = mean ?? (min != null && max != null ? (min + max) / 2 : min ?? max);
		return {
			start: center,
			end: center,
			...(mean != null ? { mean } : {}),
			...(finite(point?.standardDeviation) != null ? { sd: point.standardDeviation } : {}),
		};
	};
	const anchorFor = (phase, point) => {
		const min = finite(point?.participantRange?.min);
		const max = finite(point?.participantRange?.max);
		if (min == null || max == null || max < min) return null;
		return {
			phase,
			start: min,
			end: max,
			approximate: false,
			...(finite(point?.mean) != null ? { mean: point.mean } : {}),
			...(finite(point?.standardDeviation) != null ? { sd: point.standardDeviation } : {}),
		};
	};
	const active = study.activeDuration;
	const anchors = [
		anchorFor('onset', onset),
		anchorFor('peak', peak),
		anchorFor('offset', offset),
		anchorFor('total_duration', active),
	].filter(Boolean);
	const doseLabel = finite(study.nominalStudyDoseMicrogramsBase) != null
		? `${study.nominalStudyDoseMicrogramsBase} µg`
		: finite(study.nominalStudyDoseMilligrams) != null
			? `${study.nominalStudyDoseMilligrams} mg`
			: '';
	const participants = finite(study.context?.participantCount);
	const labelParts = [
		route.replace(/\b\w/g, (char) => char.toUpperCase()),
		doseLabel,
		participants ? `clinical study (n = ${participants})` : 'clinical study',
	].filter(Boolean);
	const summaryParts = [
		text(study.context?.studyDesign),
		text(study.context?.endpoint),
		text(study.context?.population),
	].filter(Boolean);
	const activeMin = finite(active?.participantRange?.min);
	const activeMax = finite(active?.participantRange?.max);
	const activeMean = finite(active?.mean);
	const activeSd = finite(active?.standardDeviation);
	const totalNote = activeMean != null
		? `Modeled active duration above threshold averaged ${activeMean}${activeSd != null ? ` ± ${activeSd}` : ''} ${text(study.units)} across ${participants || 'study'} participants.`
		: '';
	const articleUrl = safeUrl(study.source?.articleUrl);
	return {
		route,
		sourceRoute: text(study.context?.route),
		timing: {
			units: text(study.units),
			...(pointWindow(onset) ? { onset: pointWindow(onset) } : {}),
			...(pointWindow(peak) ? { peak: pointWindow(peak) } : {}),
			...(pointWindow(offset) ? { offset: pointWindow(offset) } : {}),
			total_duration: {
				min: activeMin,
				max: activeMax,
				...(activeMean != null ? { mean: activeMean } : {}),
				...(activeSd != null ? { sd: activeSd } : {}),
				note: totalNote,
			},
			partial: false,
			meaning: 'phase_windows',
			study: true,
			chart: false,
			chartId: text(study.id),
			variantLabel: doseLabel,
			anchors,
			evidence: 'published_timing',
			status: 'reviewed',
			intensityMeasured: false,
			source: {
				label: labelParts.join(' · '),
				evidence: 'published_timing',
				reviewed: true,
				formulation: text(study.context?.formulation),
				summary: summaryParts.join('. '),
				totalNote,
				confidence: '',
				limitations: [text(study.context?.condition)].filter(Boolean),
				warnings: [],
				sources: articleUrl ? [{ title: text(study.source?.doi ? `DOI ${study.source.doi}` : 'Published clinical study'), url: articleUrl }] : [],
			},
		},
	};
};

/**
 * Keep all published clinical conditions for a route (e.g. 10 / 20 / 30 mg arms) plus any
 * distinct extended-release formulation; otherwise keep only the strongest single chart so
 * routes are not cluttered with near-duplicate unreviewed variants.
 */
const selectKeptChartsForRoute = (candidates) => {
	const sortPublished = (a, b) => {
		const da = doseSortValue(a.source?.label || a.variantLabel);
		const db = doseSortValue(b.source?.label || b.variantLabel);
		if (da != null && db != null && da !== db) return da - db;
		return Number(b.status === 'reviewed') - Number(a.status === 'reviewed');
	};
	const sortByQuality = (a, b) =>
		evidenceRank(a.evidence) - evidenceRank(b.evidence)
		|| Number(b.status === 'reviewed') - Number(a.status === 'reviewed');

	const published = candidates.filter((item) => item.evidence === 'published_timing').sort(sortPublished);
	const extendedRelease = candidates.filter((item) => item.evidence !== 'published_timing' && isExtendedReleaseChart({ label: item.source?.label, formulation: item.source?.formulation }))
		.sort(sortByQuality);

	if (published.length) {
		const kept = [...published];
		if (extendedRelease.length && !published.some((item) => isExtendedReleaseChart({ label: item.source?.label, formulation: item.source?.formulation }))) {
			kept.push(extendedRelease[0]);
		}
		return kept;
	}
	const sorted = [...candidates].sort(sortByQuality);
	if (!sorted.length) return [];
	const kept = [sorted[0]];
	const topIsEr = isExtendedReleaseChart({ label: sorted[0].source?.label, formulation: sorted[0].source?.formulation });
	if (!topIsEr && extendedRelease.length && extendedRelease[0] !== sorted[0]) {
		kept.push(extendedRelease[0]);
	}
	return kept;
};

/** Extract confirmed v2 charts & structured studies directly from a raw SubstanceWiki bootstrap profile. */
const extractRawProfileTimings = (rawProfile) => {
	if (!rawProfile || typeof rawProfile !== 'object') return new Map();
	const annotationsById = new Map(
		list(rawProfile.duration_annotations?.records)
			.filter((record) => record?.id)
			.map((record) => [record.id, record]),
	);
	const byRoute = new Map();
	const pushRoute = (route, sourceRoute, timing) => {
		if (!route || !timing) return;
		const existing = byRoute.get(route) || { sourceRoute: sourceRoute || route, charts: [], studies: [] };
		if (timing.study) existing.studies.push(timing);
		else existing.charts.push(timing);
		byRoute.set(route, existing);
	};

	for (const chart of list(rawProfile.duration_charts)) {
		if (chart?.kind === 'plasma_concentration' || chart?.time_origin !== 'single_administration') continue;
		const route = substanceWikiRoute(chart.route);
		if (!route) continue;
		const ann = annotationsById.get(chart.id);
		if (ann?.review?.status === 'withdrawn') continue;
		const timing = normalizeChartTiming(chart, {
			evidence: chart.evidence,
			status: ann?.review?.status || chart.status || 'unreviewed',
			reviewNote: ann?.review?.note || '',
		});
		if (timing) pushRoute(route, text(chart.route), timing);
	}
	for (const study of list(rawProfile.duration_studies)) {
		const parsed = normalizeStudyTiming(study);
		if (parsed) pushRoute(parsed.route, parsed.sourceRoute, parsed.timing);
	}

	const selected = new Map();
	for (const [route, bucket] of byRoute) {
		const keptCharts = selectKeptChartsForRoute(bucket.charts);
		const kept = keptCharts.length ? keptCharts : bucket.studies;
		if (kept.length) selected.set(route, { sourceRoute: bucket.sourceRoute, timings: kept });
	}
	return selected;
};

const attachRouteTimings = (substance, selectedByRoute) => {
	for (const [route, { sourceRoute, timings }] of selectedByRoute) {
		if (!timings.length) continue;
		const [primary, ...extras] = timings;
		const roa = list(substance.roas).find((entry) => entry.name === route);
		if (roa) {
			roa.timingCurve = primary;
			if (extras.length) roa.timingVariants = extras;
			else delete roa.timingVariants;
		} else {
			substance.roas.push({
				name: route,
				sourceRoute: sourceRoute || route,
				dose: null,
				notes: '',
				timingCurve: primary,
				...(extras.length ? { timingVariants: extras } : {}),
			});
		}
	}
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
		const routeName = substanceWikiRoute(curve.method);
		const raw = curve.duration_curve || curve.partial_duration_curve;
		if (!routeName || !raw) continue;
		const matching = roas.find((route) => route.name === routeName && !route.timingCurve);
		const timing = { ...structuredClone(raw), partial: Boolean(curve.partial_duration_curve), meaning: 'unknown' };
		if (matching) matching.timingCurve = timing;
		else roas.push({ name: routeName, sourceRoute: text(curve.method), dose: null, notes: '', timingCurve: timing });
	}
	const interactions = Object.fromEntries(['dangerous', 'unsafe', 'caution'].map((level) => [level, unique(list(profile.interactions?.[level]))]));
	const normalized = {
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
	// Promote any v2 duration_charts and duration_studies already embedded in the bootstrap profile.
	const embedded = extractRawProfileTimings(profile);
	if (embedded.size) attachRouteTimings(normalized, embedded);
	return normalized;
};

/**
 * SubstanceWiki's v2 catalogue says what each timing record means. Only phase windows measured
 * from dosing are a timeline. The older duration curves are marked "meaning unknown": their
 * start and end may be times after dosing or a phase's shortest and longest length. Confirmed
 * v2 charts and clinical duration_studies replace the older curve for their route; every other
 * curve keeps its numbers, marked unknown.
 */
const isDosingTimeline = (record) => record?.valueMeaning === 'phase_windows' && record?.timeOrigin === 'administration';

export const applySubstanceWikiDurationRecords = (substance, records) => {
	if (!substance) return substance;
	for (const roa of list(substance.roas)) {
		if (roa.timingCurve && !roa.timingCurve.chart && !roa.timingCurve.study) roa.timingCurve.meaning = 'unknown';
	}
	for (const record of list(records)) {
		if (record?.sourceField !== 'duration_curves' || !isDosingTimeline(record)) continue;
		const roa = list(substance.roas).find((route) => route.name === substanceWikiRoute(record.route || record.data?.method) && route.timingCurve);
		if (roa) roa.timingCurve.meaning = 'phase_windows';
	}
	const chartsByRoute = new Map();
	for (const record of list(records)) {
		if (record?.representation !== 'subjective_schematic' || !isDosingTimeline(record)) continue;
		if (record.status === 'withdrawn') continue;
		const route = substanceWikiRoute(record.route);
		if (!route) continue;
		const timing = normalizeChartTiming(record.data, {
			evidence: record.evidence,
			status: record.status,
			reviewNote: record.review?.note || '',
		});
		if (!timing) continue;
		const bucket = chartsByRoute.get(route) || { sourceRoute: text(record.route), charts: [] };
		bucket.charts.push(timing);
		chartsByRoute.set(route, bucket);
	}
	const selected = new Map();
	for (const [route, bucket] of chartsByRoute) {
		const kept = selectKeptChartsForRoute(bucket.charts);
		if (kept.length) selected.set(route, { sourceRoute: bucket.sourceRoute, timings: kept });
	}
	// Supplement with structured duration_studies (e.g. LSD) when no schematic chart exists for that route.
	const embedded = extractRawProfileTimings(substance.rawProfile);
	for (const [route, entry] of embedded) {
		if (!selected.has(route)) selected.set(route, entry);
	}
	attachRouteTimings(substance, selected);
	return substance;
};

/**
 * Expand a SubstanceWiki profile into its timing ROAs, surfacing multi-study dose/formulation
 * variants and structured duration_studies from rawProfile when reading bundled reference data.
 */
export const getSubstanceWikiTimingRoas = (profile, profileName = '') => {
	if (!profile) return [];
	const embedded = extractRawProfileTimings(profile.rawProfile);
	const out = [];
	const seenRoutes = new Set();

	for (const roa of list(profile.roas)) {
		const route = roa.name;
		if (route && embedded.has(route) && !seenRoutes.has(route)) {
			seenRoutes.add(route);
			const { sourceRoute, timings } = embedded.get(route);
			const showVariant = timings.length > 1;
			timings.forEach((timing) => {
				out.push({
					...roa,
					sourceRoute: sourceRoute || roa.sourceRoute || route,
					timingCurve: timing,
					variantLabel: showVariant ? timing.variantLabel : '',
					profileName,
				});
			});
			continue;
		}
		if (!roa.timingCurve) continue;
		const variants = [roa.timingCurve, ...list(roa.timingVariants)];
		const showVariant = variants.length > 1;
		variants.forEach((timing) => {
			out.push({
				...roa,
				timingCurve: timing,
				variantLabel: showVariant ? timing.variantLabel : '',
				profileName,
			});
		});
		if (route) seenRoutes.add(route);
	}

	// Include routes that exist only in duration_charts / duration_studies (e.g. LSD).
	for (const [route, { sourceRoute, timings }] of embedded) {
		if (seenRoutes.has(route)) continue;
		const showVariant = timings.length > 1;
		timings.forEach((timing) => {
			out.push({
				name: route,
				sourceRoute: sourceRoute || route,
				dose: null,
				notes: '',
				timingCurve: timing,
				variantLabel: showVariant ? timing.variantLabel : '',
				profileName,
			});
		});
	}
	return out;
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
const numberText = (value) => Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
const timeLabel = (phase, units) => {
	const start = finite(phase?.start ?? phase?.min);
	const end = finite(phase?.end ?? phase?.max);
	if (start == null && end == null) return '';
	const factor = hoursFactor(units);
	const maxHours = (end ?? start) * factor;
	const displayUnit = maxHours < 1 / 60 ? 'seconds' : maxHours <= 1 ? 'minutes' : 'hours';
	const scale = factor / hoursFactor(displayUnit);
	// "40 min – 1.5 h" reads better than "0.67-1.5 hours".
	if (displayUnit === 'hours' && start > 0 && end != null && start * factor < 1) return clockSpan(start * factor, end * factor);
	const format = (value) => numberText(displayUnit === 'hours' ? value * scale : Math.round(value * scale));
	return `${start == null ? 'Up to ' : end == null ? 'From ' : ''}${start == null ? format(end) : end == null || format(start) === format(end) ? format(start) : `${format(start)}-${format(end)}`} ${displayUnit}`;
};

export const SUBSTANCEWIKI_UNCONFIRMED_TIMING_NOTE = 'SubstanceWiki doesn’t say whether these count from the dose or show how long each stage lasts. They’re shown as written, without a timeline.';

const clockText = (hours) => {
	if (hours < 1 / 60) return `${Math.round(hours * 3600)}`;
	if (hours < 1) return `${Math.round(hours * 60)}`;
	return numberText(hours);
};
const clockUnit = (hours) => (hours < 1 / 60 ? 's' : hours < 1 ? 'min' : 'h');
// Tenths and quarters read well as decimals. Others, such as 1.67 h, become "1 h 40 min".
const isPlainHours = (hours) => [10, 4].some((parts) => Math.abs(hours * parts - Math.round(hours * parts)) < 1e-3);
const clockLabel = (hours) => {
	if (hours === 0) return '0 min';
	if (hours < 1 || isPlainHours(hours)) return `${clockText(hours)} ${clockUnit(hours)}`;
	const minutes = Math.round(hours * 60);
	return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
};
const clockSpan = (from, to) => {
	const [start, end] = [clockLabel(from), clockLabel(to)];
	if (Math.abs(to - from) < 1e-4 || start === end) return start;
	if (to >= 1 && !isPlainHours(to)) return `${from === 0 ? '0' : start} – ${end}`;
	if (from === 0) return `0–${end}`;
	return clockUnit(from) === clockUnit(to) && (from < 1 || isPlainHours(from))
		? `${clockText(from)}–${end}` : `${start} – ${end}`;
};

/**
 * Convert a confirmed clock-time SubstanceWiki curve (measured from t = 0 administration)
 * into monotonic sequential phase durations (onset wait, comeup rise, peak plateau, offset
 * decline) for Journal / Active Now keypoints. Returns null for unconfirmed or partial curves.
 */
export const substanceWikiSequentialPhases = (curve) => {
	const factor = hoursFactor(curve?.units);
	if (!curve || factor == null || curve.meaning !== 'phase_windows' || curve.partial) return null;
	// Study landmarks without a mean are ranges, not graph coordinates.
	if (curve.study && [curve.onset, curve.peak, curve.offset].some((point) => finite(point?.mean) == null)) return null;
	const readWindow = (phase) => {
		const start = finite(phase?.start);
		const end = finite(phase?.end);
		if (start == null && end == null) return null;
		const low = (start ?? end) * factor;
		const high = (end ?? start) * factor;
		return high >= low ? { start: low, end: high } : null;
	};
	const onset = readWindow(curve.onset);
	const peak = readWindow(curve.peak);
	const offset = readWindow(curve.offset);
	if (!onset || !peak || !offset) return null;

	const t1 = onset.start;
	const t2 = peak.start;
	const t3 = peak.end;
	const t4 = offset.end;
	if (t1 > t2 || t3 > t4) return null;

	const after = readWindow(curve.after_effects);
	const afterHours = after && after.end > t4 ? after.end - Math.max(t4, after.start) : null;
	return {
		onsetHours: t1 > 0 ? t1 : null,
		comeupHours: t2 > t1 ? t2 - t1 : null,
		peakHours: t3 > t2 ? t3 - t2 : null,
		offsetHours: t4 > t3 ? t4 - t3 : null,
		afterHours: afterHours && afterHours > 0 ? afterHours : null,
		t1, t2, t3, t4,
	};
};

/** Reviewed trials give each event's average only in this fixed sentence. */
const studyMeans = (notes) => {
	const match = list(notes).map((note) => /onset averaged (\d+(?:\.\d+)?) ± [^,]*, maximum effect (\d+(?:\.\d+)?) ± [^,]*, and offset (\d+(?:\.\d+)?) ± [\d.]+ h\b/i.exec(note)).find(Boolean);
	return match ? { onset: Number(match[1]), peak: Number(match[2]), offset: Number(match[3]) } : null;
};

const exampleTime = (hours) => {
	// Whole minutes for fast routes, otherwise five-minute steps.
	const step = hours < 0.5 ? 1 : 5;
	const minutes = (20 * 60 + Math.round(hours * 60 / step) * step) % (24 * 60);
	return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};
const exampleSpan = (from, to) => {
	const [start, end] = [exampleTime(from), exampleTime(to)];
	return start === end ? start : `${start}–${end}`;
};

const breakdownAxis = (rows) => {
	const last = Math.max(0, ...rows.map((row) => row.to ?? 0));
	const steps = [1 / 30, 1 / 12, 1 / 6, 1 / 3, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 24, 30, 36, 48, 72, 96];
	const max = steps.find((step) => step >= last - 1e-6) ?? (Math.ceil(last / 24) * 24 || 1);
	return { max, labels: ['Dose', clockLabel(max / 2), clockLabel(max)] };
};

// Event ranges and the windows used to draw a curve are independent. In
// particular, subtracting two population extremes cannot give an active duration.
const clockBreakdown = (curve, segments, factor, hasCurve) => {
	const note = curve.source?.totalNote || curve.total_duration?.note || '';
	// Some published v2 profiles put time-to-offset in total_duration and give
	// the active interval only in this explicitly labelled, hour-based range.
	const interval = curve.evidence === 'published_timing'
		&& /interval actually spent above threshold [^()]*\(range\s+(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*h\)/i.exec(note);
	const active = curve.study ? curve.total_duration : null;
	const low = interval ? Number(interval[1]) : finite(active?.min) != null ? active.min * factor : null;
	const high = interval ? Number(interval[2]) : finite(active?.max) != null ? active.max * factor : null;
	const duration = low != null && high != null && high >= low && low >= 0
		? clockSpan(low, high) : finite(active?.mean) != null ? 'Avg ' + clockSpan(active.mean * factor, active.mean * factor) : '';
	const averaged = interval && /averaged\s+(\d+(?:\.\d+)?)/i.exec(note);
	const average = averaged ? Number(averaged[1]) : finite(active?.mean) != null ? active.mean * factor : null;
	// Totals run from the dose, so they include the wait before onset and aren't an effect duration.
	const totalMin = finite(curve.total_duration?.min);
	const totalMax = finite(curve.total_duration?.max);
	// A study total without a minimum is when the ratings stopped, with effects possibly still present.
	const followUpEnds = !duration && curve.evidence === 'published_timing' && totalMin == null && totalMax != null;
	const approx = curve.evidence === 'published_timing' ? '' : '~';
	const headline = duration
		? { label: 'Effect duration', value: duration }
		: followUpEnds ? { label: 'Tracked for', value: clockLabel(totalMax * factor) }
		: totalMin != null || totalMax != null
			? { label: 'Main effects fade by', value: `${approx}${clockSpan((totalMin ?? totalMax) * factor, (totalMax ?? totalMin) * factor)}` }
			: { label: 'Effect duration', value: 'Unknown' };
	const events = curve.evidence !== 'extrapolated_timing' && (curve.study || segments.some((s) => s.anchorStart != null));
	const means = interval ? studyMeans(curve.source?.limitations) : null;
	const rows = ['onset', 'peak', 'offset'].map((key, index) => {
		const segment = segments.find((s) => s.key === key);
		// A moment differs per person or report. A stage is a stretch of the drawn timeline.
		const [moment, stage] = [['Effects start', 'Building up'], ['Peak', 'Peak'], ['Mostly gone', 'Fading']][index];
		if (!segment) return { label: events ? moment : stage, value: 'Not reported', hint: '' };
		const mean = segment.mean ?? means?.[key] ?? null;
		if (events && segment.anchorStart != null && segment.anchorEnd != null) {
			const { anchorStart: from, anchorEnd: to } = segment;
			const span = from >= 1 / 60 && from < 1 && to >= 1 && to <= 1.25
				? numberText(from * 60) + '–' + numberText(to * 60) + ' min' : clockSpan(from, to);
			return mean != null && mean >= from && mean <= to
				? { label: moment, value: `avg ${clockLabel(mean)}`, hint: `${span} across people`, from, to, mean }
				: { label: moment, value: (segment.approximate ? '~' : '') + span, hint: '', from, to };
		}
		if (events && !hasCurve) {
			return curve.study && mean != null
				? { label: moment, value: `avg ${clockLabel(mean)}`, hint: '', from: mean, to: mean }
				: { label: moment, value: 'Not reported', hint: '' };
		}
		const { start: from, end: to } = segment;
		// The follow-up's end isn't the end of the decline.
		const open = key === 'offset' && followUpEnds;
		const value = open ? `From ${clockLabel(from)}` : (events ? '~' : '') + clockSpan(from, to);
		// Nobody reported this moment, but SubstanceWiki's own chart does place it.
		return { label: stage, value, hint: events ? 'Estimated from the chart' : '', from, to, ...(open ? { open } : {}) };
	});
	const averages = rows.some((row) => row.mean != null);
	const sequence = !events && rows.every((row, index) => row.from != null && (index === 0 || row.from >= rows[index - 1].to - 1e-4));
	const intro = averages ? 'Bars run from the first person to the last. The line marks the average.'
		: sequence ? 'Counted from the moment you take it.'
		: !events ? 'Counted from the moment you take it. Stages can overlap.'
		: curve.evidence === 'anecdotal_timing' ? 'From people’s own reports. ~ means approximate.' : 'Times reported in the study.';
	const guide = followUpEnds ? 'The study stopped measuring here. When effects ended is unknown.'
		: duration ? (average != null && !duration.startsWith('Avg') ? `From start to mostly gone took ${clockLabel(average)} on average.` : '')
		: curve.evidence === 'extrapolated_timing' ? 'This is an estimate. Weaker effects can last longer.' : 'Weaker effects can last longer.';
	const chart = !hasCurve ? '' : interval ? 'The chart shows average ratings from the study.'
		: 'The chart shows one possible pattern. Its end doesn’t mean you’re sober.';
	const peakRow = rows[1];
	const example = peakRow.from == null || (peakRow.mean ?? peakRow.to) > 12 ? ''
		: `Example: for a dose at 20:00, the ${peakRow.mean != null ? 'average peak is' : 'peak is'} around ${peakRow.mean != null ? exampleTime(peakRow.mean) : exampleSpan(peakRow.from, peakRow.to)}.`;
	const peak = segments.find((s) => s.key === 'peak');
	const offset = segments.find((s) => s.key === 'offset');
	// Without separate events the bars already show the graph's own times.
	const model = events && peak && offset
		? `The graph’s peak is ${clockSpan(peak.start, peak.end)} after dosing and its main effects end at ${clockSpan(offset.end, offset.end)}. This doesn’t predict recovery.`
		: '';
	return { headline, duration: duration || 'Unknown', hasDuration: Boolean(duration), intro, sequence, rows, axis: breakdownAxis(rows), example, guide, chart, model };
};

const INLINE_EVIDENCE = {
	published_timing: { label: 'Clinical study', tone: 'study' },
	anecdotal_timing: { label: 'Firsthand reports', tone: 'reports' },
	extrapolated_timing: { label: 'Unvalidated estimate', tone: 'estimate' },
};

/**
 * Confirmed SubstanceWiki v2 timelines are displayed natively as clock times since dosing
 * (no artificial stretching into consecutive phase lengths). Unconfirmed legacy duration_curves
 * show their ranges as written, without a timeline, because start and end may be phase lengths
 * instead of timestamps.
 */
export const buildSubstanceWikiTimingRoutes = (roas) => list(roas).map((roa, index) => {
	const curve = roa.timingCurve;
	const factor = hoursFactor(curve?.units);
	if (!curve || factor == null) return null;
	const timeline = curve.meaning === 'phase_windows' && !curve.partial;
	const names = { onset: ['Onset', '#58a6ff'], comeup: ['Comeup', '#7c5cff'], peak: ['Peak', '#f471b5'], offset: ['Offset', '#f5a524'] };
	const anchors = list(curve.anchors).filter((anchor) =>
		finite(anchor?.start) != null && finite(anchor?.end) != null && anchor.end >= anchor.start);
	const anchorFor = (phase) => anchors.find((anchor) => anchor.phase === phase) || null;
	const readWindow = (phase) => {
		const start = finite(phase?.start);
		const end = finite(phase?.end);
		if (start == null || end == null || end < start) return null;
		return {
			start: start * factor,
			end: end * factor,
			mean: finite(phase?.mean) != null ? phase.mean * factor : null,
		};
	};

	const segments = timeline
		? ['onset', 'peak', 'offset'].flatMap((key) => {
			const win = readWindow(curve[key]);
			if (!win) return [];
			const [label, color] = names[key];
			const anchor = anchorFor(key);
			const anchorStart = anchor ? anchor.start * factor : null;
			const anchorEnd = anchor ? anchor.end * factor : null;
			const isPoint = Math.abs(win.end - win.start) < 1e-4;
			const baseText = clockSpan(win.start, win.end);
			const observedText = anchorStart != null && anchorEnd != null ? clockSpan(anchorStart, anchorEnd) : '';
			const value = curve.study && observedText
				? `${baseText} (${observedText})`
				: baseText;
			const showObserved = Boolean(!curve.study && observedText && observedText !== baseText);
			return [{
				key,
				label: value,
				name: label,
				phase: label,
				value,
				...(showObserved ? { observed: observedText } : {}),
				color,
				start: win.start,
				end: win.end,
				sourceStart: win.start,
				sourceEnd: win.end,
				point: isPoint,
				...(anchorStart != null && anchorEnd != null ? { anchorStart, anchorEnd } : {}),
				...(anchor?.approximate ? { approximate: true } : {}),
				...(win.mean != null ? { mean: win.mean } : {}),
			}];
		})
		: Object.entries(names).flatMap(([key, [label, color]]) => {
			const phase = curve[key];
			const start = finite(phase?.start);
			const end = finite(phase?.end);
			if (start == null || end == null || end < start || end <= 0) return [];
			const value = timeLabel(phase, curve.units);
			return [{ key, label: value, name: label, phase: label, value, color, start: start * factor, end: end * factor, sourceStart: start * factor, sourceEnd: end * factor }];
		});
	if (!segments.length) return null;

	const schematic = timeline ? list(curve.schematicPoints).map(([hours, height]) => [hours * factor, height]) : [];
	const hasCurve = timeline && schematic.length > 2;
	const onsetSeg = segments.find((segment) => segment.key === 'onset');
	const peakSeg = segments.find((segment) => segment.key === 'peak');
	const offsetSeg = segments.find((segment) => segment.key === 'offset');
	const activeEndHours = offsetSeg?.end ?? Math.max(...segments.map((segment) => segment.end));
	const lastPoint = schematic.length ? schematic[schematic.length - 1] : null;
	const maxPointX = lastPoint ? lastPoint[0] : 0;
	const maxAnchorEnd = timeline ? Math.max(0, ...segments.map((segment) => segment.anchorEnd ?? 0)) : 0;
	const totalMin = finite(curve.total_duration?.min);
	const totalMax = finite(curve.total_duration?.max);
	const totalMean = finite(curve.total_duration?.mean);
	const totalHours = timeline
		? Math.max(activeEndHours, maxPointX, maxAnchorEnd, (totalMax ?? totalMin ?? 0) * factor)
		: Math.max(...segments.map((segment) => segment.sourceEnd), ((totalMin != null && totalMax != null ? (totalMin + totalMax) / 2 : totalMax ?? totalMin ?? 0) * factor));
	if (totalHours <= 0) return null;

	const residualTail = Boolean(
		hasCurve && (
			maxPointX > activeEndHours + 0.05
			|| curve.residualTail?.open
			|| (lastPoint && lastPoint[1] > 0.005)
		),
	);
	const measuredLabels = { onset: 'Onset', peak: 'Peak', offset: 'Offset' };
	const measured = anchors.filter((anchor) => anchor.phase !== 'total_duration').map((anchor) => ({
		label: measuredLabels[anchor.phase] || anchor.phase,
		value: `${anchor.approximate ? '~' : ''}${clockSpan(anchor.start * factor, anchor.end * factor)} after dosing${anchor.mean != null ? ` (avg ${clockSpan(anchor.mean * factor, anchor.mean * factor)})` : ''}`,
	}));
	const source = timeline && curve.source ? {
		...curve.source,
		...(measured.length ? {
			measured,
			measuredNote: curve.evidence === 'published_timing'
				? 'Earliest to latest time after dosing across the study’s participants.'
				: 'Earliest to latest times after dosing described in the firsthand reports.',
		} : {}),
	} : null;

	const baseTotalLabel = timeLabel(curve.total_duration, curve.units) || 'Source timing';
	const totalLabel = curve.study && totalMean != null
		? `${baseTotalLabel} (avg ${clockSpan(totalMean * factor, totalMean * factor)})`
		: baseTotalLabel;
	// On a confirmed timeline this is a window counted from the dose, not how long after effects last.
	const afterEffects = timeLabel(curve.after_effects, curve.units) && (timeline
		? `${timeLabel(curve.after_effects, curve.units)} after dosing` : timeLabel(curve.after_effects, curve.units));
	const baseRoute = text(roa.sourceRoute || roa.name).replace(/\b\w/g, (char) => char.toUpperCase());
	const routeSuffix = [roa.variantLabel, roa.profileName].map(text).filter(Boolean).join(' · ');
	const evidenceMeta = timeline ? (INLINE_EVIDENCE[curve.evidence] || { label: 'Source timeline', tone: 'reports' }) : null;

	return {
		route: routeSuffix ? `${baseRoute} · ${routeSuffix}` : baseRoute,
		routeId: roa.name,
		color: ['#58a6ff', '#f471b5', '#63d5ae', '#f5a524'][index % 4],
		totalHours,
		phaseTotalHours: activeEndHours,
		activeEndHours,
		totalLabel,
		timelineMode: timeline ? 'clock' : 'raw',
		limitedTiming: !timeline,
		hasCurve,
		evidence: timeline ? text(curve.evidence) : '',
		reviewed: Boolean(timeline && curve.status === 'reviewed'),
		illustrative: Boolean(timeline && curve.evidence !== 'published_timing'),
		residualTail,
		...(timeline ? { breakdown: clockBreakdown(curve, segments, factor, hasCurve) } : {}),
		...(curve.residualTail?.note ? { residualTailNote: curve.residualTail.note } : {}),
		...(evidenceMeta ? { inlineBadge: evidenceMeta } : {}),
		...(timeline && curve.source?.label ? { inlineContext: curve.source.label } : {}),
		...(!timeline ? { limitedNote: SUBSTANCEWIKI_UNCONFIRMED_TIMING_NOTE } : {}),
		...(source ? { source } : {}),
		segments,
		points: hasCurve ? schematic : [],
		markers: hasCurve && peakSeg ? [...new Set([peakSeg.start, peakSeg.end])] : [],
		...(timeline ? {
			clockPhases: {
				onsetStart: onsetSeg?.start ?? 0,
				onsetEnd: onsetSeg?.end ?? 0,
				peakStart: peakSeg?.start ?? null,
				peakEnd: peakSeg?.end ?? null,
				offsetStart: offsetSeg?.start ?? null,
				offsetEnd: offsetSeg?.end ?? activeEndHours,
			},
		} : {}),
		phaseLabels: segments.map((segment) => segment.phase),
		phaseWindows: segments.map(({ start, end }) => ({ start, end })),
		afterEffects: afterEffects ? [{ key: 'afterglow', value: afterEffects }] : [],
	};
}).filter(Boolean);
