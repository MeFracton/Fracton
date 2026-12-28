export interface DurationLike {
	value?: number | string | null;
	min?: number | string | null;
	max?: number | string | null;
	units?: string;
}

export interface TimingClock {
	bounds: [number, number, number, number];
	points: [number, number][];
}

export interface EntryTimingLike {
	clock?: TimingClock;
	fromSourceClock?: boolean;
	onset?: DurationLike | null;
	comeup?: DurationLike | null;
	peak?: DurationLike | null;
	offset?: DurationLike | null;
	total?: DurationLike | null;
	duration?: DurationLike | null;
}

export interface EntryKeypoints {
	modelEnd?: boolean;
	clock?: TimingClock;
	t0: number;
	t1: number;
	t2: number | null;
	t3: number | null;
	t4: number | null;
}

export interface EntryTimingSource {
	timingSource?: string | null;
	time?: unknown;
	timing?: EntryTimingLike | null;
	liveLog?: Partial<Record<'firstEffects' | 'fullEffects' | 'windingDown' | 'baseline', string>> | null;
}

export const durationToMs = (duration: DurationLike | null | undefined): number | null => {
	if (!duration) return null;
	let amount: number | null = null;
	const direct = Number(duration.value);
	if (duration.value != null && Number.isFinite(direct)) amount = direct;
	if (amount == null) {
		const min = Number(duration.min);
		const max = Number(duration.max);
		if (Number.isFinite(min) && Number.isFinite(max)) amount = (min + max) / 2;
		else if (Number.isFinite(min)) amount = min;
		else if (Number.isFinite(max)) amount = max;
	}
	if (amount == null || amount <= 0) return null;
	switch (String(duration.units || '').toLowerCase()) {
		case 'seconds': return amount * 1000;
		case 'hours': return amount * 60 * 60 * 1000;
		case 'days': return amount * 24 * 60 * 60 * 1000;
		case 'minutes':
		default: return amount * 60 * 1000;
	}
};

export const formatDuration = (duration: DurationLike | null | undefined): string => {
	if (!duration || typeof duration !== 'object') return '';
	const direct = typeof duration.value === 'number' ? duration.value : null;
	const rawMin = typeof duration.min === 'number' ? duration.min : null;
	const rawMax = typeof duration.max === 'number' ? duration.max : null;
	const minValue = direct ?? rawMin ?? rawMax;
	const maxValue = direct ?? rawMax ?? rawMin;
	if (minValue == null || maxValue == null) return '';
	const units = String(duration.units || 'minutes').toLowerCase();
	const suffix = units.startsWith('hour') ? 'h' : units.startsWith('second') ? 's' : units.startsWith('day') ? 'd' : 'm';
	const formatNumber = (value: number): string => {
		if (!Number.isFinite(value)) return '';
		return Number.isInteger(value) ? String(value) : String(value).replace(/0+$/, '').replace(/\.$/, '');
	};
	const min = formatNumber(minValue);
	const max = formatNumber(maxValue);
	if (!min && !max) return '';
	return min && max && min !== max ? `${min}-${max}${suffix}` : `${min || max}${suffix}`;
};

const stampedTime = (value: unknown): number | null => {
	const timestamp = value ? new Date(String(value)).getTime() : Number.NaN;
	return Number.isFinite(timestamp) ? timestamp : null;
};

// Journal imports can contain arbitrary values. Trust source timestamps only
// when ordered and finite, including coincident bounds for point peaks.
const validClock = (clock?: TimingClock): clock is TimingClock =>
	Boolean(clock && Array.isArray(clock.bounds) && clock.bounds.length === 4
		&& clock.bounds[3] > 0 && clock.bounds.every((h, i) => Number.isFinite(h) && h >= (clock.bounds[i - 1] ?? 0))
		&& Array.isArray(clock.points) && clock.points.every((point, i) => Array.isArray(point)
			&& point.length === 2 && point.every(Number.isFinite) && point[1] >= 0 && point[1] <= 1
			&& point[0] >= (clock.points[i - 1]?.[0] ?? 0)));

/** Readable exports keep elapsed model times distinct from phase lengths. */
export const formatClockTiming = (timing: EntryTimingLike): string => {
	if (!validClock(timing.clock)) return '';
	const [rise, peak, decline, end] = timing.clock.bounds;
	const elapsed = (hours: number) => {
		const seconds = Math.round(hours * 3600);
		if (seconds < 60) return seconds + 's';
		if (seconds % 3600 === 0) return seconds / 3600 + 'h';
		return Math.floor(seconds / 60) + 'm' + (seconds % 60 ? ' ' + seconds % 60 + 's' : '');
	};
	const peakTime = peak === decline ? elapsed(peak) : elapsed(peak) + '–' + elapsed(decline);
	return `SubstanceWiki model after dosing · Rise ${elapsed(rise)} · Peak ${peakTime} · Main window ends ${elapsed(end)}`;
};

export const getEntryKeypoints = (
	entry: EntryTimingSource,
	options: { fallbackTiming?: EntryTimingLike | null; requireCurve?: boolean; fillMissingPhases?: boolean } = {},
): EntryKeypoints | null => {
	const t0 = new Date(String(entry?.time ?? '')).getTime();
	if (Number.isNaN(t0)) return null;
	const timing = entry?.timing || {};
	// A missing stage on a clock timeline can have zero length. Never
	// insert a duration from a second provider into that timeline.
	const sw = entry.timingSource === 'substancewiki' || (entry.timingSource === 'user' && timing.fromSourceClock === true);
	const fallback = sw ? {} : options.fallbackTiming || {};
	const log = entry?.liveLog || {};
	const endLabel = sw && stampedTime(log.baseline) == null ? { modelEnd: true } : {};
	if (entry.timingSource === 'substancewiki' && validClock(timing.clock)) {
		const [onset, peak, decline, end] = timing.clock.bounds.map((h) => t0 + Math.round(h * 3600000));
		const t1 = stampedTime(log.firstEffects) ?? onset;
		const t2 = Math.max(t1, stampedTime(log.fullEffects) ?? peak);
		const t3 = Math.max(t2, stampedTime(log.windingDown) ?? decline);
		const t4 = Math.max(t3, stampedTime(log.baseline) ?? end);
		const logged = [log.firstEffects, log.fullEffects, log.windingDown, log.baseline].some((time) => stampedTime(time) != null);
		return { t0, t1, t2, t3, t4, ...endLabel, ...(!logged ? { clock: timing.clock } : {}) };
	}
	const phaseDurations = {
		onset: durationToMs(timing.onset) ?? durationToMs(fallback.onset),
		comeup: durationToMs(timing.comeup) ?? durationToMs(fallback.comeup),
		peak: durationToMs(timing.peak) ?? durationToMs(fallback.peak),
		offset: durationToMs(timing.offset) ?? durationToMs(fallback.offset),
	};
	const totalDuration = durationToMs(timing.total) ?? durationToMs(timing.duration)
		?? durationToMs(fallback.total) ?? durationToMs(fallback.duration);
	const segments: Array<{ key: keyof typeof phaseDurations; start: number; end: number }> = [];
	let cursor = t0;
	for (const key of ['onset', 'comeup', 'peak', 'offset'] as const) {
		const duration = phaseDurations[key];
		if (duration == null) continue;
		const start = cursor;
		cursor += duration;
		segments.push({ key, start, end: cursor });
	}
	const segmentFor = (key: keyof typeof phaseDurations) => segments.find((segment) => segment.key === key);
	const hasAnyTiming = Object.values(phaseDurations).some((value) => value != null)
		|| totalDuration != null
		|| Boolean(log.firstEffects || log.fullEffects || log.windingDown || log.baseline);
	const hasCurveTiming = segments.some((segment) => segment.key !== 'onset')
		|| totalDuration != null
		|| Boolean(log.fullEffects || log.windingDown || log.baseline);
	if (!hasAnyTiming || (options.requireCurve && !hasCurveTiming)) return null;

	const t1 = stampedTime(log.firstEffects) ?? segmentFor('onset')?.end ?? t0;
	const missingT2 = sw || options.fillMissingPhases ? t1 : null;
	let t2 = stampedTime(log.fullEffects) ?? segmentFor('comeup')?.end ?? segmentFor('peak')?.start ?? missingT2;
	const missingT3 = sw || options.fillMissingPhases ? t2 : null;
	let t3 = stampedTime(log.windingDown) ?? segmentFor('peak')?.end ?? segmentFor('offset')?.start ?? missingT3;
	const computedEnd = totalDuration != null ? t0 + totalDuration : cursor;
	const missingT4 = options.fillMissingPhases ? Math.max(cursor, computedEnd) : (totalDuration != null ? computedEnd : null);
	let t4 = stampedTime(log.baseline) ?? segmentFor('offset')?.end ?? missingT4;
	if (t2 != null && t2 < t1) t2 = t1;
	if (t3 != null && t2 != null && t3 < t2) t3 = t2;
	if (t4 != null && t3 != null && t4 < t3) t4 = t3;
	return { t0, t1, t2, t3, t4, ...endLabel };
};

export const timing = { durationToMs, formatDuration, getEntryKeypoints };
