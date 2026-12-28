import { normalizeDoseUnit } from '../dose-units.mjs';
import type { EntryKeypoints } from './timing';

type CurvePoint = [number, number];
export type CombinedPhase = 'Onset' | 'Come up' | 'Peak' | 'Offset';
export type CombinedPhaseChange = { modelEnd?: boolean; time: number; phase: CombinedPhase | null };
export type DoseWindow = Omit<EntryKeypoints, 't3'> & { t3?: number | null };
type DoseReference = {
	units?: unknown;
	common?: { min?: unknown; max?: unknown } | null;
};

const finiteNumber = (value: unknown): number | null => {
	if ((typeof value !== 'number' && typeof value !== 'string') || String(value).trim() === '') return null;
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
};

/** No amount recorded: left out when logging, or missing from an import. */
export const isDoseUnknown = (entry: { dose?: unknown } | null | undefined): boolean =>
	entry?.dose == null || String(entry.dose).trim() === '';

/** How many common doses an entry is. An unknown dose counts as one. */
export const relativeDose = (
	entry: { dose?: unknown; unit?: unknown },
	reference: DoseReference | null | undefined,
): number | null => {
	const unknown = isDoseUnknown(entry);
	const dose = finiteNumber(entry.dose);
	const min = finiteNumber(reference?.common?.min);
	const max = finiteNumber(reference?.common?.max);
	if ((!unknown && (dose == null || dose < 0)) || min == null || max == null || min < 0 || max < min) return null;
	const midpoint = (min + max) / 2;
	if (!Number.isFinite(midpoint) || midpoint <= 0) return null;
	if (unknown || dose == null) return 1;
	const actualUnit = normalizeDoseUnit(entry.unit);
	const referenceUnit = normalizeDoseUnit(reference?.units);
	if (!actualUnit || !referenceUnit || actualUnit.family !== referenceUnit.family) return null;
	const q = (dose * actualUnit.factor) / (midpoint * referenceUnit.factor);
	return Number.isFinite(q) ? q : null;
};

const smoothstep = (x: number) => x * x * (3 - 2 * x);

const sampleSegment = (start: number, end: number, from: number, to: number): CurvePoint[] => {
	const points: CurvePoint[] = [];
	for (let i = 0; i <= 24; i++) {
		const p = i / 24;
		points.push([start + (end - start) * p, from + (to - from) * smoothstep(p)]);
	}
	return points;
};

// Onset, smoothstep rise, plateau, smoothstep offset. q scales height only.
export const generateCurveData = (kp: EntryKeypoints, q: number): CurvePoint[] => {
	const { t0, t1, t2, t3, t4 } = kp;
	const boundaries = [t0, t1, t2, t3, t4].filter((time) => time != null);
	if (boundaries.some((time, index) => !Number.isFinite(time) || (index > 0 && time < boundaries[index - 1]))) return [];
	if (kp.clock && kp.clock.points.length > 2) {
		return kp.clock.points.map(([hours, height]) => [t0 + Math.round(hours * 3600000), height * q]);
	}
	const points: CurvePoint[] = [[t0, 0], [t1, 0]];
	if (t2 != null) {
		if (t2 > t1) points.push(...sampleSegment(t1, t2, 0, q).slice(1));
		else points.push([t1, q]);
		if (t3 != null) {
			points.push([t3, q]);
			if (t4 != null) {
				if (t4 > t3) points.push(...sampleSegment(t3, t4, q, 0).slice(1));
				else points.push([t3, 0]);
			}
		}
	}
	return points;
};

type GraphDose = { entry: { dose?: unknown }; key: string; kp: EntryKeypoints | null; q: number | null; curve: CurvePoint[] };

/**
 * A substance without a common range can't be scaled, so its doses get no curve. When none of
 * its amounts are known there is nothing to compare either: draw each dose at the standard 1×.
 */
export const fillUnknownDoses = <T extends GraphDose>(doses: T[]): T[] => {
	const known = new Set(doses.filter((dose) => !isDoseUnknown(dose.entry)).map((dose) => dose.key));
	return doses.map((dose) => dose.q == null && dose.kp && !known.has(dose.key)
		? { ...dose, q: 1, curve: generateCurveData(dose.kp, 1) }
		: dose);
};

export const interpolateY = (data: CurvePoint[], time: number, side: 'left' | 'right' = 'right'): number => {
	if (!data.length || time < data[0][0] || time > data[data.length - 1][0]) return 0;
	let low = 0;
	let high = data.length;
	while (low < high) {
		const mid = Math.floor((low + high) / 2);
		if (data[mid][0] < time || (side === 'right' && data[mid][0] === time)) low = mid + 1;
		else high = mid;
	}
	if (side === 'left' && data[low]?.[0] === time) return data[low][1];
	const before = data[low - 1];
	const after = data[low];
	if (before?.[0] === time) return before[1];
	if (!before || !after) return 0;
	const fraction = (time - before[0]) / (after[0] - before[0]);
	return before[1] + (after[1] - before[1]) * fraction;
};

export const sumDoseCurves = (curves: CurvePoint[][], markerTimes: number[] = []): CurvePoint[] => {
	const times = new Set(markerTimes.filter(Number.isFinite));
	const jumps = new Set<number>();
	for (const curve of curves) {
		curve.forEach(([time], index) => {
			times.add(time);
			if (index > 0 && curve[index - 1][0] === time) jumps.add(time);
		});
	}
	const combined: CurvePoint[] = [];
	for (const time of [...times].sort((a, b) => a - b)) {
		// The union of all samples keeps short separate doses and both sides of instant jumps.
		if (jumps.has(time)) {
			combined.push([time, curves.reduce((sum, curve) => sum + interpolateY(curve, time, 'left'), 0)]);
		}
		combined.push([time, curves.reduce((sum, curve) => sum + interpolateY(curve, time), 0)]);
	}
	return combined;
};

/** Follow the combined line while letting redoses extend a peak or restart come-up after offset. */
export const combinedPhaseTimeline = (data: CurvePoint[], windows: DoseWindow[]): CombinedPhaseChange[] => {
	if (!data.length || !windows.length) return [];
	// A source curve may fluctuate inside a phase, or show residual
	// ratings after the main offset. Use its explicit clock for a single dose.
	const first = windows[0];
	if (windows.length === 1 && first.clock && first.t2 != null && first.t3 != null && first.t4 != null) {
		const events: CombinedPhaseChange[] = [
			{ time: first.t0, phase: 'Onset' },
			{ time: first.t1, phase: 'Come up' },
			{ time: first.t2, phase: 'Peak' },
			{ time: first.t3, phase: 'Offset' },
			{ time: first.t4, phase: null, modelEnd: first.modelEnd },
		];
		return events.filter((item, i) => item.time !== events[i + 1]?.time);
	}
	// Residual points stay visible but cannot start new phases after the last main window.
	const lastEnd = Math.max(...windows.map((w) => w.t4 ?? 0));
	const modelEnd = windows.some((w) => w.modelEnd && w.t4 === lastEnd);
	const samples = new Set(data.map(([time]) => time));
	if (modelEnd) samples.add(lastEnd);
	const times = [...samples].sort((a, b) => a - b);
	const height = data.reduce((max, [, value]) => Math.max(max, value), 0);
	const epsilon = Math.max(1e-9, height * 1e-8);
	const peakTimes = windows.map((window) => window.t2).filter((time): time is number => time != null);
	const changes: CombinedPhaseChange[] = [];
	let previousPhase: CombinedPhase | null = null;
	for (let index = 0; index < times.length; index += 1) {
		const time = times[index];
		if (modelEnd && time === lastEnd) {
			changes.push({ time, phase: null, modelEnd: true });
			break;
		}
		const next = times[index + 1];
		const value = interpolateY(data, time);
		const delta = next == null ? 0 : interpolateY(data, next, 'left') - value;
		let phase: CombinedPhase | null = null;
		// The first dose to reach full effects starts Peak; a rise after Offset starts Come up.
		const reachesPeak = peakTimes.some((peakTime) => Math.abs(peakTime - time) < 1);
		if (delta > epsilon) phase = previousPhase === 'Peak' || (previousPhase === 'Come up' && reachesPeak)
			? 'Peak' : 'Come up';
		else if (delta < -epsilon) phase = 'Offset';
		else if (value > epsilon) phase = 'Peak';
		else if (windows.some((window) => time >= window.t0 && time < window.t1)) phase = 'Onset';
		if (index === 0 || changes[changes.length - 1].phase !== phase) changes.push({ time, phase });
		previousPhase = phase;
	}
	return changes;
};

export type PhaseDose = { t0: number; kp: EntryKeypoints | null; curve: CurvePoint[]; q: number | null };

/**
 * One substance's phases, the way the experience graph draws them: its doses are added
 * into one curve, so a redose extends a peak or starts a new come-up instead of
 * repeating every phase. Doses without a known strength count as equal when none of
 * the doses has one (as in the entries column); otherwise only the scaled doses count.
 * Used by the graph, the entries column, the Notes timeline, Active now and phase notifications.
 */
export const substancePhaseTimeline = (doses: PhaseDose[]): { data: CurvePoint[]; timeline: CombinedPhaseChange[] } => {
	let contributions = doses.filter((dose) => dose.curve.length && (dose.q ?? 0) > 0);
	if (!contributions.length) {
		contributions = doses
			.filter((dose) => dose.kp)
			.map((dose) => ({ ...dose, curve: generateCurveData(dose.kp as EntryKeypoints, 1), q: 1 }))
			.filter((dose) => dose.curve.length);
	}
	if (!contributions.length) return { data: [], timeline: [] };
	const data = sumDoseCurves(contributions.map((dose) => dose.curve), doses.map((dose) => dose.t0));
	return { data, timeline: combinedPhaseTimeline(data, contributions.map((dose) => dose.kp as EntryKeypoints)) };
};

export const combinedPhaseInfoAt = (timeline: CombinedPhaseChange[], time: number): {
	phase: CombinedPhase;
	nextLabel: CombinedPhase | 'Baseline' | 'Estimate ends' | null;
	eta: number | null;
} | null => {
	if (!Number.isFinite(time) || !timeline.length) return null;
	let low = 0;
	let high = timeline.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if (timeline[middle].time <= time) low = middle + 1;
		else high = middle;
	}
	const current = timeline[low - 1];
	if (!current?.phase) return null;
	const next = timeline[low];
	return {
		phase: current.phase,
		nextLabel: next ? next.phase || (next.modelEnd ? 'Estimate ends' : 'Baseline') : null,
		eta: next ? next.time - time : null,
	};
};

export const experienceGraph = {
	isDoseUnknown,
	fillUnknownDoses,
	relativeDose,
	generateCurveData,
	interpolateY,
	sumDoseCurves,
	combinedPhaseTimeline,
	combinedPhaseInfoAt,
	substancePhaseTimeline,
};
