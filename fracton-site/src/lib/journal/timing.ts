export interface DurationLike {
	value?: number | string | null;
	min?: number | string | null;
	max?: number | string | null;
	units?: string;
}

export interface EntryTimingLike {
	onset?: DurationLike | null;
	comeup?: DurationLike | null;
	peak?: DurationLike | null;
	offset?: DurationLike | null;
	total?: DurationLike | null;
	duration?: DurationLike | null;
}

export interface EntryKeypoints {
	t0: number;
	t1: number;
	t2: number | null;
	t3: number | null;
	t4: number | null;
}

export interface EntryTimingSource {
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

export const getEntryKeypoints = (
	entry: EntryTimingSource,
	options: { fallbackTiming?: EntryTimingLike | null; requireCurve?: boolean; fillMissingPhases?: boolean } = {},
): EntryKeypoints | null => {
	const t0 = new Date(String(entry?.time ?? '')).getTime();
	if (Number.isNaN(t0)) return null;
	const timing = entry?.timing || {};
	const fallback = options.fallbackTiming || {};
	const log = entry?.liveLog || {};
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
	const missingT2 = options.fillMissingPhases ? t1 : null;
	let t2 = stampedTime(log.fullEffects) ?? segmentFor('comeup')?.end ?? segmentFor('peak')?.start ?? missingT2;
	const missingT3 = options.fillMissingPhases ? t2 : null;
	let t3 = stampedTime(log.windingDown) ?? segmentFor('peak')?.end ?? segmentFor('offset')?.start ?? missingT3;
	const computedEnd = totalDuration != null ? t0 + totalDuration : cursor;
	const missingT4 = options.fillMissingPhases ? Math.max(cursor, computedEnd) : (totalDuration != null ? computedEnd : null);
	let t4 = stampedTime(log.baseline) ?? segmentFor('offset')?.end ?? missingT4;
	if (t2 != null && t2 < t1) t2 = t1;
	if (t3 != null && t2 != null && t3 < t2) t3 = t2;
	if (t4 != null && t3 != null && t4 < t3) t4 = t3;
	return { t0, t1, t2, t3, t4 };
};

export const timing = { durationToMs, formatDuration, getEntryKeypoints };
