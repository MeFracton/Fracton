import { doseBoundaries } from './dose-disagreement.mjs';

const text = (value: unknown) => value == null ? '' : String(value).trim();

type Range = { min?: number | null; max?: number | null; units?: string | null };

const unitLabel = (unit: unknown) =>
	text(unit)
		.replace(/Ã‚Âµg/g, 'ug')
		.replace(/Âµg/g, 'ug');

const routeLabel = (value: unknown) => {
	const raw = text(value);
	const key = raw.toLowerCase();
	const labels: Record<string, string> = {
		oral: 'Oral',
		insufflated: 'Insufflated',
		intranasal: 'Insufflated',
		sublingual: 'Sublingual',
		buccal: 'Buccal',
		rectal: 'Rectal',
		smoked: 'Smoked',
		inhaled: 'Inhaled',
		vaporized: 'Vaporized',
		intravenous: 'IV',
		iv: 'IV',
		intramuscular: 'IM',
		im: 'IM',
	};
	return labels[key] || raw.replace(/\b\w/g, (char) => char.toUpperCase());
};

const formatNumber = (value: unknown) => {
	if (value === null || value === undefined || value === '') return '';
	const number = Number(value);
	if (!Number.isFinite(number)) return '';
	return Number.isInteger(number) ? String(number) : String(number).replace(/0+$/, '').replace(/\.$/, '');
};

const formatRange = (range: Range | null | undefined, fallbackUnit = '') => {
	if (!range || typeof range !== 'object') return '';
	const min = range.min != null ? formatNumber(range.min) : '';
	const max = range.max != null ? formatNumber(range.max) : '';
	const unit = unitLabel(range.units || fallbackUnit);
	const qualifier = ['<', '>', '<=', '>='].includes(String((range as any).qualifier || ''))
		? `${(range as any).qualifier} `
		: '';
	const plus = (range as any).plus ? '+' : '';
	if (min && max && min !== max) return `${qualifier}${min}-${max}${plus}${unit ? ` ${unit}` : ''}`;
	const value = min || max;
	return value ? `${qualifier}${value}${plus}${unit ? ` ${unit}` : ''}` : '';
};

const minutesFromPhase = (phase: Range | null | undefined) => {
	if (!phase) return null;
	const min = typeof phase.min === 'number' ? phase.min : null;
	const max = typeof phase.max === 'number' ? phase.max : null;
	const value = min != null && max != null ? (min + max) / 2 : min ?? max;
	if (value == null) return null;
	const units = text(phase.units).toLowerCase();
	if (units.startsWith('day')) return value * 1440;
	if (units.startsWith('hour')) return value * 60;
	if (units.startsWith('second')) return value / 60;
	return value;
};

const doseValue = (dose: any, tier: string, fallbackQualifiers: Record<string, string> = {}) => {
	if (!dose) return '';
	if (dose.rawValues?.[tier]) {
		const raw = text(dose.rawValues[tier]);
		return /^[\d\s.,+<>≥≤=–—−‑-]+$/.test(raw) && dose.units ? `${raw} ${unitLabel(dose.units)}` : raw;
	}
	const unit = unitLabel(dose.units);
	if ((tier === 'threshold' || tier === 'heavy' || tier === 'dangerous') && (typeof dose[tier] !== 'object' || dose[tier] == null)) {
		const number = formatNumber(dose[tier]);
		if (!number) return '';
		const rawQualifier = String(dose[`${tier}Qualifier`] || fallbackQualifiers[tier] || '');
		const qualifier = ['<', '>', '<=', '>='].includes(rawQualifier) ? `${rawQualifier} ` : '';
		return `${qualifier}${number}${tier === 'heavy' && !qualifier ? '+' : ''}${unit ? ` ${unit}` : ''}`;
	}
	return formatRange(dose[tier], unit);
};

const midpointDose = (dose: any, tier: string) => {
	if (!dose) return null;
	const raw = dose[tier];
	if (typeof raw === 'number') return raw;
	if (!raw || typeof raw !== 'object') return null;
	const min = typeof raw.min === 'number' ? raw.min : null;
	const max = typeof raw.max === 'number' ? raw.max : null;
	if (min != null && max != null) return (min + max) / 2;
	return min ?? max;
};

const doseRows = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous'];
const doseLabels: Record<string, string> = {
	threshold: 'Threshold',
	light: 'Light',
	common: 'Common',
	strong: 'Strong',
	heavy: 'Heavy',
	dangerous: 'Dangerous',
};

const durationPhases = [
	{ key: 'onset', label: 'Onset', color: '#58a6ff' },
	{ key: 'comeup', label: 'Comeup', color: '#7c5cff' },
	{ key: 'peak', label: 'Peak', color: '#f471b5' },
	{ key: 'offset', label: 'Offset', color: '#f5a524' },
];

const afterEffectPhases = [
	{ key: 'afterglow', label: 'After effects', color: '#63d5ae' },
];

const buildTimeline = (duration: any) => {
	if (!duration) return null;
	let cursor = 0;
	const segments = durationPhases
		.map((phase) => {
			const raw = duration[phase.key];
			const minutes = minutesFromPhase(raw);
			const label = formatRange(raw);
			if (minutes == null || minutes <= 0 || !label) return null;
			const start = cursor;
			cursor += minutes;
			return { ...phase, start, end: cursor, minutes, label, phaseLabel: phase.label, valueLabel: label };
		})
		.filter(Boolean) as Array<{ key: string; label: string; phaseLabel: string; valueLabel: string; color: string; start: number; end: number; minutes: number }>;

	const totalMinutes = Math.max(cursor, minutesFromPhase(duration.total) || 0, minutesFromPhase(duration.duration) || 0);
	if (!segments.length || totalMinutes <= 0) return null;
	return { totalMinutes, segments };
};

const smoothstep = (x: number) => x * x * (3 - 2 * x);

const sampleSegment = (tStart: number, tEnd: number, iStart: number, iEnd: number, count: number) => {
	const pts: Array<[number, number]> = [];
	for (let i = 0; i <= count; i++) {
		const p = i / count;
		pts.push([tStart + (tEnd - tStart) * p, iStart + (iEnd - iStart) * smoothstep(p)]);
	}
	return pts;
};

const generateCurveData = (kp: { t0: number; t1: number; t2: number | null; t3: number | null; t4: number | null }, peakIntensity = 1) => {
	const { t0, t1, t2, t3, t4 } = kp;
	const N = 24;
	const peak = typeof peakIntensity === 'number' ? peakIntensity : 1.0;
	let pts: Array<[number, number]> = [[t0, 0], [t1, 0]];

	if (peak <= 0) {
		if (t2 != null) pts.push([t2, 0]);
		if (t3 != null) pts.push([t3, 0]);
		if (t4 != null) pts.push([t4, 0]);
		return pts;
	}

	if (t2 != null) {
		pts = pts.concat(sampleSegment(t1, t2, 0, peak, N).slice(1));
		if (t3 != null) {
			pts.push([t3, peak]);
			if (t4 != null) {
				pts = pts.concat(sampleSegment(t3, t4, peak, 0, N).slice(1));
			}
		}
	}
	return pts;
};

const keypointsForTimeline = (timeline: NonNullable<ReturnType<typeof buildTimeline>>) => {
	const byKey = new Map(timeline.segments.map((segment) => [segment.key, segment]));
	const onset = byKey.get('onset');
	const comeup = byKey.get('comeup');
	const peak = byKey.get('peak');
	const offset = byKey.get('offset');
	const t1 = onset?.end ?? 0;
	const t2 = comeup?.end ?? peak?.start ?? t1;
	const t3 = peak?.end ?? offset?.start ?? t2;
	const t4 = offset?.end ?? timeline.totalMinutes;
	return { t0: 0, t1, t2, t3, t4 };
};

const graphPointsForTimeline = (timeline: ReturnType<typeof buildTimeline>) => {
	if (!timeline) return [];
	const points = generateCurveData(keypointsForTimeline(timeline), 1).map(([minute, intensity]) => [
		Number((minute / 60).toFixed(3)),
		Number(intensity.toFixed(4)),
	]) as Array<[number, number]>;
	return points
		.filter((point, index, all) => index === 0 || point[0] !== all[index - 1][0] || point[1] !== all[index - 1][1])
		.sort((a, b) => a[0] - b[0]);
};

const graphMarkersForTimeline = (timeline: ReturnType<typeof buildTimeline>) => {
	if (!timeline) return [];
	const { t1, t2, t3 } = keypointsForTimeline(timeline);
	return [t1, t2, t3]
		.filter((value, index, all) => value != null && value > 0 && all.indexOf(value) === index)
		.map((value) => Number((Number(value) / 60).toFixed(3)));
};

const buildPhaseTimeline = (duration: any, mainTimeline: ReturnType<typeof buildTimeline>) => {
	if (!duration) return null;
	let cursor = 0;
	const segments: Array<{
		key: string;
		phaseLabel: string;
		valueLabel: string;
		color: string;
		start: number;
		end: number;
	}> = [];

	const phaseHasValue = (key: string) => minutesFromPhase(duration[key]) != null && Number(minutesFromPhase(duration[key])) > 0 && Boolean(formatRange(duration[key]));
	const knownMainTotalMinutes = Math.max(
		mainTimeline?.totalMinutes || 0,
		minutesFromPhase(duration.total) || 0,
		minutesFromPhase(duration.duration) || 0,
	);
	const appendSegment = (phase: { key: string; label: string; color: string }, minutes: number, label: string) => {
		if (minutes <= 0 || !label) return;
		const start = cursor;
		cursor += minutes;
		segments.push({ key: phase.key, phaseLabel: phase.label, valueLabel: label, color: phase.color, start, end: cursor });
	};

	for (const phase of durationPhases) {
		const raw = duration[phase.key];
		const minutes = minutesFromPhase(raw);
		const label = formatRange(raw);
		if (minutes != null && minutes > 0 && label) {
			appendSegment(phase, minutes, label);
			continue;
		}
		if ((phase.key === 'peak' || phase.key === 'offset') && knownMainTotalMinutes > cursor + 1) {
			const missingPeak = phase.key === 'peak' && !phaseHasValue('peak');
			const missingOffset = phase.key === 'offset' && !phaseHasValue('offset');
			const offsetWillNeedFallback = !phaseHasValue('offset');
			const remaining = knownMainTotalMinutes - cursor;
			const fallbackMinutes = missingPeak && offsetWillNeedFallback
				? remaining / 2
				: missingPeak || missingOffset
					? remaining
					: 0;
			if (fallbackMinutes > 1) {
				const fallbackHours = Math.round((fallbackMinutes / 60) * 10) / 10;
				appendSegment(phase, fallbackMinutes, `${formatNumber(fallbackHours)} hours`);
			}
		}
	}

	if (!segments.length) return null;
	return { totalMinutes: Math.max(...segments.map((segment) => segment.end)), segments };
};

const buildLimitedDurationTimeline = (duration: any) => {
	if (!duration) return null;
	const onsetMinutes = minutesFromPhase(duration.onset);
	const durationMinutes = minutesFromPhase(duration.duration) || minutesFromPhase(duration.total);
	const segments: Array<{
		key: string;
		phaseLabel: string;
		valueLabel: string;
		color: string;
		start: number;
		end: number;
	}> = [];
	let cursor = 0;
	const onsetLabel = formatRange(duration.onset);
	if (onsetMinutes != null && onsetMinutes > 0 && onsetLabel) {
		segments.push({
			key: 'onset',
			phaseLabel: 'Onset',
			valueLabel: onsetLabel,
			color: '#58a6ff',
			start: 0,
			end: onsetMinutes,
		});
		cursor = onsetMinutes;
	}
	const durationLabel = formatRange(duration.duration) || formatRange(duration.total);
	if (durationMinutes != null && durationMinutes > 0 && durationLabel) {
		segments.push({
			key: 'duration',
			phaseLabel: 'Duration',
			valueLabel: durationLabel,
			color: '#63d5ae',
			start: cursor,
			end: cursor + durationMinutes,
		});
	}
	if (!segments.length) return null;
	return { totalMinutes: Math.max(...segments.map((segment) => segment.end)), segments };
};

const mainTimelineFromPhaseTimeline = (timeline: ReturnType<typeof buildPhaseTimeline>) => {
	if (!timeline) return null;
	const segments = timeline.segments
		.map((segment) => ({
			...segment,
			label: segment.valueLabel,
			phaseLabel: segment.phaseLabel,
			valueLabel: segment.valueLabel,
			minutes: Math.max(0, segment.end - segment.start),
		}));
	if (!segments.length) return null;
	return { totalMinutes: Math.max(...segments.map((segment) => segment.end)), segments };
};

const hasDose = (roa: any) =>
	Boolean(roa?.dose && doseRows.some((tier) => doseValue(roa.dose, tier)));

const hasDuration = (roa: any) =>
	Boolean(roa?.duration && Object.values(roa.duration).some(Boolean));

export const buildDoseChartData = (routes: any[], scalarQualifiers: Record<string, string> = {}) => routes
	.filter(hasDose)
	.map((roa: any) => ({
		route: `${routeLabel(roa.name)}${roa.profileName ? ` · ${roa.profileName}` : ''}`,
		routeId: roa.name,
		unit: unitLabel(roa.dose?.units),
		notes: text(roa.notes),
		formulation: text(roa.formulation),
		boundaries: doseBoundaries(roa.dose),
		rows: doseRows
			.map((tier) => ({
				tier,
				label: doseLabels[tier],
				value: doseValue(roa.dose, tier, scalarQualifiers),
				number: midpointDose(roa.dose, tier),
			}))
			.filter((row) => row.value),
	}))
	.filter((route) => route.rows.length);

export const buildDurationChartData = (routes: any[]) => routes
	.filter(hasDuration)
	.map((roa: any, index: number) => {
		const timeline = buildTimeline(roa.duration);
		if (!timeline) return null;
		const phaseTimeline = buildPhaseTimeline(roa.duration, timeline) || timeline;
		const graphTimeline = mainTimelineFromPhaseTimeline(phaseTimeline) || timeline;
		return {
			route: routeLabel(roa.name),
			routeId: roa.name,
			color: ['#58a6ff', '#f471b5', '#63d5ae', '#f5a524', '#c78cff', '#82aaff'][index % 6],
			totalHours: Number((timeline.totalMinutes / 60).toFixed(2)),
			phaseTotalHours: Number((phaseTimeline.totalMinutes / 60).toFixed(2)),
			totalLabel: formatRange(roa.duration?.total) || formatRange(roa.duration?.duration) || 'Approximate timing',
			afterEffects: afterEffectPhases
				.map((phase) => {
					const label = formatRange(roa.duration?.[phase.key]);
					return label ? { ...phase, value: label } : null;
				})
				.filter(Boolean),
			segments: phaseTimeline.segments.map((segment) => ({
				key: segment.key,
				label: segment.valueLabel,
				name: segment.phaseLabel,
				phase: segment.phaseLabel,
				value: segment.valueLabel,
				start: Number((segment.start / 60).toFixed(2)),
				end: Number((segment.end / 60).toFixed(2)),
				color: segment.color,
			})),
			points: graphPointsForTimeline(graphTimeline),
			markers: graphMarkersForTimeline(graphTimeline),
		};
	})
	.filter(Boolean);

export const buildLimitedDurationChartData = (routes: any[]) => routes
	.filter(hasDuration)
	.map((roa: any, index: number) => {
		const timeline = buildLimitedDurationTimeline(roa.duration);
		if (!timeline) return null;
		return {
			route: routeLabel(roa.name),
			routeId: roa.name,
			color: ['#58a6ff', '#63d5ae', '#f5a524', '#c78cff', '#82aaff'][index % 5],
			totalHours: Number((timeline.totalMinutes / 60).toFixed(2)),
			phaseTotalHours: Number((timeline.totalMinutes / 60).toFixed(2)),
			totalLabel: formatRange(roa.duration?.duration) || formatRange(roa.duration?.total) || 'Limited timing',
			limitedTiming: true,
			afterEffects: afterEffectPhases
				.map((phase) => {
					const label = formatRange(roa.duration?.[phase.key]);
					return label ? { ...phase, value: label } : null;
				})
				.filter(Boolean),
			segments: timeline.segments.map((segment) => ({
				key: segment.key,
				label: segment.valueLabel,
				name: segment.phaseLabel,
				phase: segment.phaseLabel,
				value: segment.valueLabel,
				start: Number((segment.start / 60).toFixed(2)),
				end: Number((segment.end / 60).toFixed(2)),
				color: segment.color,
			})),
			points: [],
			markers: [],
		};
	})
	.filter(Boolean);
