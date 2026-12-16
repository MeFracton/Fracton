export const CHECK_IN_INTENSITIES = ['±', '+', '++', '+++', '++++'] as const;

export type CheckInIntensity = (typeof CHECK_IN_INTENSITIES)[number];
export type CheckInEnjoyment = -2 | -1 | 0 | 1 | 2;

/* Shared, time-independent fields of check-ins and experience summaries. Summaries have no timestamp. */
export interface JournalSummaryLike {
	notesMarkdown: string;
	intensity: CheckInIntensity | null;
	enjoyment: CheckInEnjoyment | null;
	effectIds: string[];
	effects: string[];
}

export const CHECK_IN_INTENSITY_OPTIONS = [
	{ value: null, label: 'Unset' },
	...CHECK_IN_INTENSITIES.map((value) => ({ value, label: value })),
] as const;

export const CHECK_IN_ENJOYMENT_OPTIONS = [
	{ value: null, label: 'Unset' },
	{ value: -2, label: '−2' },
	{ value: -1, label: '−1' },
	{ value: 0, label: '0' },
	{ value: 1, label: '+1' },
	{ value: 2, label: '+2' },
] as const;

export interface JournalCheckInLike {
	id: string;
	timestamp: string;
	notesMarkdown: string;
	intensity: CheckInIntensity | null;
	enjoyment: CheckInEnjoyment | null;
	effectIds: string[];
	effects: string[];
	[key: string]: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(
	value && typeof value === 'object' && !Array.isArray(value),
);

const asText = (value: unknown): string => value == null ? '' : String(value).trim();

const uniqueStrings = (value: unknown): string[] => Array.isArray(value)
	? Array.from(new Set(value.map(asText).filter(Boolean)))
	: [];

const normalizeTimestamp = (value: unknown): string => {
	if (typeof value === 'number' && Number.isFinite(value)) {
		const milliseconds = Math.abs(value) < 100_000_000_000 ? value * 1000 : value;
		const date = new Date(milliseconds);
		return Number.isFinite(date.getTime()) ? date.toISOString() : String(value);
	}
	const text = asText(value);
	if (/^-?\d+(?:\.\d+)?$/.test(text)) return normalizeTimestamp(Number(text));
	const date = new Date(text);
	return Number.isFinite(date.getTime()) ? date.toISOString() : text;
};

export const normalizeCheckInIntensity = (value: unknown): CheckInIntensity | null => {
	const normalized = asText(value);
	return (CHECK_IN_INTENSITIES as readonly string[]).includes(normalized)
		? normalized as CheckInIntensity
		: null;
};

export const normalizeCheckInEnjoyment = (value: unknown): CheckInEnjoyment | null => {
	if (value === null || value === undefined || value === '') return null;
	const normalized = typeof value === 'number' ? value : Number(value);
	return Number.isInteger(normalized) && normalized >= -2 && normalized <= 2
		? normalized as CheckInEnjoyment
		: null;
};

export const normalizeJournalSummary = (value: unknown): JournalSummaryLike | null => {
	if (!isRecord(value)) return null;
	return {
		notesMarkdown: value.notesMarkdown == null ? '' : String(value.notesMarkdown),
		intensity: normalizeCheckInIntensity(value.intensity),
		enjoyment: normalizeCheckInEnjoyment(value.enjoyment),
		effectIds: uniqueStrings(value.effectIds),
		effects: uniqueStrings(value.effects),
	};
};

export const createJournalCheckInId = (): string => {
	try {
		if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
	} catch {
		// Older Android WebViews fall through to the local identifier.
	}
	return `checkin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

export const normalizeJournalCheckIn = (value: unknown, fallbackId = ''): JournalCheckInLike | null => {
	if (!isRecord(value)) return null;
	const timestamp = normalizeTimestamp(value.timestamp || value.time);
	const id = asText(value.id) || fallbackId;
	if (!id || !timestamp) return null;
	return {
		...value,
		id,
		timestamp,
		notesMarkdown: value.notesMarkdown == null ? '' : String(value.notesMarkdown),
		intensity: normalizeCheckInIntensity(value.intensity),
		enjoyment: normalizeCheckInEnjoyment(value.enjoyment),
		effectIds: uniqueStrings(value.effectIds),
		effects: uniqueStrings(value.effects),
	};
};

export const sortCheckInsChronologically = <T extends Pick<JournalCheckInLike, 'id' | 'timestamp'>>(checkIns: readonly T[]): T[] =>
	[...checkIns].sort((a, b) => {
		const aTime = Date.parse(a.timestamp);
		const bTime = Date.parse(b.timestamp);
		const aValid = Number.isFinite(aTime);
		const bValid = Number.isFinite(bTime);
		if (aValid && bValid && aTime !== bTime) return bTime - aTime;
		if (aValid !== bValid) return aValid ? -1 : 1;
		return String(b.id).localeCompare(String(a.id));
	});
