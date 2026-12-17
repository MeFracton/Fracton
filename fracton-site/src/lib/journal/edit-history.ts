/**
 * Edit times and deletions, recorded on every journal save so sync can merge safely.
 *
 * - `_edited` on an experience, entry or check-in maps a field to the time it last
 *   changed. Sync uses it to keep both devices' edits when they touched different
 *   fields of the same entry, and the newer one when they touched the same field.
 * - `deletedExperiences` on the journal maps a removed experience id to when it was
 *   removed, so a sync where one side is empty can't bring it back.
 *
 * Both live inside the journal itself, so an encrypted journal keeps them encrypted.
 */
import type { JournalDataLike } from './store';

export const EDITED_KEY = '_edited';
export const DELETED_EXPERIENCES_KEY = 'deletedExperiences';
const MAX_DELETED = 500;

type AnyRecord = Record<string, unknown>;
const isRecord = (value: unknown): value is AnyRecord => Boolean(value && typeof value === 'object' && !Array.isArray(value));

const stable = (value: unknown): string => {
	if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
	if (isRecord(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
	return JSON.stringify(value ?? null);
};
export const sameValue = (a: unknown, b: unknown): boolean => stable(a) === stable(b);

export const editedTimes = (item: unknown): Record<string, string> => {
	const edited = isRecord(item) ? item[EDITED_KEY] : null;
	return isRecord(edited) ? edited as Record<string, string> : {};
};

export const deletedExperiences = (journal: unknown): Record<string, string> => {
	const deleted = isRecord(journal) ? journal[DELETED_EXPERIENCES_KEY] : null;
	return isRecord(deleted) ? deleted as Record<string, string> : {};
};

/** Stamp every field that differs from `previous`, unless the caller already set its time (a sync write). */
const stampItem = (previous: AnyRecord, next: AnyRecord, skip: string[], now: string) => {
	const before = editedTimes(previous);
	const after = { ...editedTimes(next) };
	let changed = false;
	for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
		if (key === EDITED_KEY || skip.includes(key) || sameValue(previous[key], next[key])) continue;
		if (after[key] && after[key] !== before[key]) continue;
		after[key] = now;
		changed = true;
	}
	if (changed) next[EDITED_KEY] = after;
};

/**
 * Record what changed between the last saved journal and the one being saved.
 * Mutates and returns `next`. With no `previous` (nothing read yet, or a failed
 * read) it records nothing, so a journal that failed to load never counts as deleted.
 */
export const recordJournalEdits = (previous: JournalDataLike | null, next: JournalDataLike, now = new Date().toISOString()): JournalDataLike => {
	if (!previous) return next;
	const previousById = new Map(previous.experiences.map((experience) => [experience.id, experience]));
	for (const experience of next.experiences) {
		const before = previousById.get(experience.id);
		if (!before) continue;
		stampItem(before as AnyRecord, experience as AnyRecord, ['entries', 'checkIns'], now);
		for (const kind of ['entries', 'checkIns'] as const) {
			const oldItems = new Map(((before[kind] || []) as AnyRecord[]).map((item) => [String(item.id), item]));
			for (const item of (experience[kind] || []) as AnyRecord[]) {
				const old = oldItems.get(String(item.id));
				if (old) stampItem(old, item, [], now);
			}
		}
	}

	const deleted = { ...deletedExperiences(previous), ...deletedExperiences(next) };
	const kept = new Set(next.experiences.map((experience) => experience.id));
	for (const id of previousById.keys()) if (!kept.has(id)) deleted[id] ||= now;
	for (const id of kept) delete deleted[id];
	const newestFirst = Object.entries(deleted).sort((a, b) => String(b[1]).localeCompare(String(a[1]))).slice(0, MAX_DELETED);
	if (newestFirst.length) next[DELETED_EXPERIENCES_KEY] = Object.fromEntries(newestFirst);
	else delete next[DELETED_EXPERIENCES_KEY];
	return next;
};

/**
 * Merge two versions of one item that both changed since the last sync: a field
 * changed on one side only keeps that change; a field changed on both keeps the
 * newer edit. `conflicts` counts fields both sides edited since `since`.
 */
export const mergeItemFields = (local: AnyRecord, remote: AnyRecord, since: string | null, conflicts: { count: number }): AnyRecord => {
	const localTimes = editedTimes(local);
	const remoteTimes = editedTimes(remote);
	const merged: AnyRecord = {};
	const times: Record<string, string> = {};
	for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
		if (key === EDITED_KEY) continue;
		const lt = localTimes[key] || '';
		const rt = remoteTimes[key] || '';
		const time = lt > rt ? lt : rt;
		if (time) times[key] = time;
		if (sameValue(local[key], remote[key])) {
			if (key in local) merged[key] = local[key];
			continue;
		}
		// Without edit times (older data) this device wins, as before.
		const useRemote = Boolean(rt) && rt > lt;
		if (lt && rt && (!since || (lt > since && rt > since))) conflicts.count += 1;
		const source = useRemote ? remote : local;
		if (key in source) merged[key] = source[key];
	}
	if (Object.keys(times).length) merged[EDITED_KEY] = times;
	return merged;
};
