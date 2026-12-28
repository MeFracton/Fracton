/**
 * Combinations for a journal entry that is about to be logged.
 *
 * Pairs the substance being logged with everything that was still active, or
 * wore off only a few hours before, and assesses each pair with the same
 * engine the Combinations pages use. Every pair is returned, rated or not,
 * riskiest first.
 */
import { combinationAtoms } from './atoms';
import { combinationData } from './data';
import { assessPair } from './engine';
import { pwClassTargets, tripSitMapping } from './classes';
import { durationToMs, getEntryKeypoints, type EntryTimingLike } from '../journal/timing';

type AnyRecord = Record<string, any>;

export interface EntryCombination {
	a: AnyRecord;
	b: AnyRecord;
	tripSitCombo: AnyRecord | null;
	pwInteraction: AnyRecord | null;
	/** Hours since the other entry (negative when it was taken later), or null when it has no usable time. */
	hoursApart: number | null;
	unavailable: string;
	/** low · moderate · high · extreme, or '' when no source rates the pair. */
	severity: string;
	href: string;
}

const HOUR_MS = 60 * 60 * 1000;
/** How long after its effects end a substance still counts. */
const AFTER_EFFECTS_MS = 3 * HOUR_MS;
/** Used when nothing says how long a dose lasts. */
const UNKNOWN_DURATION_MS = 24 * HOUR_MS;
/** These keep interacting long after they are felt, so the end of the effects says nothing. */
const LONG_ACTING = ['maois', 'ssris', 'snris', 'tricyclic-antidepressants', 'antidepressants', 'lithium'];
const RANK: Record<string, number> = { '': -1, low: 0, moderate: 1, high: 2, extreme: 3 };

type AtomIndex = { byId: Map<string, AnyRecord>; byName: Map<string, AnyRecord>; data: AnyRecord };

/** Lowercase letters and digits only, so "Diazepam", "diazepam" and "dia-zepam" meet. */
const nameKey = (value: unknown) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');

// Built per data bundle, so clearing the shared combination data rebuilds this as well.
const indexes = new WeakMap<object, AtomIndex>();
const atomIndex = (data: Awaited<ReturnType<typeof combinationData.load>>): AtomIndex => {
	let index = indexes.get(data);
	if (!index) {
		const atoms = combinationAtoms.build(data.search, data.pw) as AnyRecord[];
		const byName = new Map<string, AnyRecord>();
		const add = (key: unknown, atom: AnyRecord) => {
			const k = nameKey(key);
			if (k && !byName.has(k)) byName.set(k, atom);
		};
		// Exact identifiers and titles first, so a loose alias never takes a real name.
		for (const atom of atoms) {
			add(atom.id, atom);
			add(atom.pwSlug, atom);
			add(atom.tripSitSlug, atom);
			add(atom.title, atom);
		}
		// Exclude every collision, even when the same alias appears a third time.
		// With part of the catalogue missing we cannot establish uniqueness.
		const aliases = new Map<string, AnyRecord | null>();
		if (!data.pw.unavailable) for (const atom of atoms) {
			for (const alias of atom.aliases || []) {
				const key = nameKey(alias);
				if (!key || byName.has(key)) continue;
				aliases.set(key, aliases.has(key) && aliases.get(key) !== atom ? null : atom);
			}
		}
		for (const [key, atom] of aliases) if (atom) byName.set(key, atom);
		index = { byId: new Map(atoms.map((atom) => [atom.id, atom])), byName, data };
		indexes.set(data, index);
	}
	return index;
};

const hrefSlug = (href: unknown) => String(href || '').match(/\/substances\/([^/]+)\//)?.[1] || '';

/** The interaction-data substance for an entry: by its ids first, then by name or alias
 *  (imported entries can carry a plain source slug such as `diazepam`). */
const atomFor = (entry: AnyRecord, index: Pick<AtomIndex, 'byId' | 'byName'>): AnyRecord | null => {
	const slug = String(entry?.substanceSlug || '');
	const pwSlug = String(entry?.pwSlug || '');
	const ids = [slug, hrefSlug(entry?.substanceHref), pwSlug ? `pw:${pwSlug}` : ''].filter(Boolean);
	const byId = ids.map((id) => index.byId.get(id)).find(Boolean);
	if (byId) return byId;
	return [slug, pwSlug, entry?.substance].map((name) => index.byName.get(nameKey(name))).find(Boolean) || null;
};

const entryName = (entry: AnyRecord) => String(entry?.substance || entry?.substanceSlug || entry?.pwSlug || '').trim();

const entryTime = (entry: AnyRecord) => {
	const time = new Date(String(entry?.time || '')).getTime();
	return Number.isFinite(time) ? time : NaN;
};

type FallbackTiming = (entry: AnyRecord) => EntryTimingLike | null | undefined;

/** The last moment this dose still counts against another substance. */
const relevantUntil = (entry: AnyRecord, atom: AnyRecord | null, fallbackTimingFor?: FallbackTiming): number => {
	const start = entryTime(entry);
	const fallbackTiming = fallbackTimingFor?.(entry) || {};
	const end = getEntryKeypoints(entry, { fallbackTiming, requireCurve: true, fillMissingPhases: true })?.t4;
	if (end == null) return start + UNKNOWN_DURATION_MS;
	// Phases can add up to less than the total the source gives. A logged "back to baseline" beats both.
	const total = entry?.timing?.total || fallbackTiming.total;
	const longest = entry?.liveLog?.baseline ? 0 : durationToMs(total?.max != null ? { value: total.max, units: total.units } : total) || 0;
	const until = Math.max(end, start + longest) + AFTER_EFFECTS_MS;
	const id = String(atom?.id || '');
	const longActing = LONG_ACTING.some((key) => id === key || tripSitMapping(id)?.key === key || pwClassTargets(id)?.has(key));
	return longActing ? Math.max(until, start + UNKNOWN_DURATION_MS) : until;
};

/**
 * @param entry  the entry being logged (substance fields, `time`, and its route and timing when known)
 * @param experiences  the whole journal's experiences
 * @param experienceId  the experience the entry goes into, if any
 * @param fallbackTimingFor  a source's timing for an entry that was saved without any
 */
const check = async (
	entry: AnyRecord,
	experiences: AnyRecord[] = [],
	experienceId = '',
	fallbackTimingFor?: FallbackTiming,
): Promise<{ pairs: EntryCombination[]; unchecked: string[]; unavailable: string }> => {
	const index = atomIndex(await combinationData.load());
	const { data } = index;
	const unavailable = [data.tripSit.unavailable, data.pw.unavailable].filter(Boolean).join(' and ');
	const atom = atomFor(entry, index);
	const unchecked = new Set<string>();
	if (!atom) {
		if (entryName(entry)) unchecked.add(entryName(entry));
		return { pairs: [], unchecked: [...unchecked], unavailable };
	}
	const at = Number.isFinite(entryTime(entry)) ? entryTime(entry) : Date.now();

	const ownEnd = relevantUntil({ ...entry, time: new Date(at).toISOString() }, atom, fallbackTimingFor);

	// Closest other entry per substance that was active together with this dose. An entry
	// without a usable time only counts inside the same experience.
	const others = new Map<string, { atom: AnyRecord; hoursApart: number | null }>();
	for (const experience of experiences) {
		const sameExperience = Boolean(experienceId) && experience?.id === experienceId;
		for (const other of Array.isArray(experience?.entries) ? experience.entries : []) {
			const delta = at - entryTime(other);
			const otherAtom = atomFor(other, index);
			const overlaps = delta >= 0
				? at <= relevantUntil(other, otherAtom, fallbackTimingFor)
				: entryTime(other) <= ownEnd;
			if (Number.isFinite(delta) ? !overlaps : !sameExperience) continue;
			if (!otherAtom) {
				// Logged in range but unknown to the interaction data: say so, never just skip it.
				if (entryName(other)) unchecked.add(entryName(other));
				continue;
			}
			if (otherAtom.id === atom.id) continue;
			const hoursApart = Number.isFinite(delta) ? delta / HOUR_MS : null;
			const prior = others.get(otherAtom.id);
			if (!prior || (hoursApart !== null && (prior.hoursApart === null || Math.abs(hoursApart) < Math.abs(prior.hoursApart)))) {
				others.set(otherAtom.id, { atom: otherAtom, hoursApart });
			}
		}
	}

	const pairs: EntryCombination[] = [];
	for (const { atom: otherAtom, hoursApart } of others.values()) {
		const pair = assessPair(atom, otherAtom, data.tripSit, data.pw);
		const severities = pair.sourceSeverities.filter((level): level is string => Boolean(level));
		const severity = severities.sort((x, y) => RANK[y] - RANK[x])[0] || '';
		pairs.push({
			a: atom,
			b: otherAtom,
			tripSitCombo: pair.tripSitCombo,
			pwInteraction: pair.pwInteraction,
			unavailable: pair.unavailable,
			hoursApart,
			severity,
			href: `/combinations/pair/?a=${encodeURIComponent(atom.id)}&b=${encodeURIComponent(otherAtom.id)}`,
		});
	}
	pairs.sort((x, y) => RANK[y.severity] - RANK[x.severity] || String(x.b.title).localeCompare(String(y.b.title)));
	return { pairs, unchecked: [...unchecked], unavailable };
};

const forNewEntry = async (entry: AnyRecord, experiences: AnyRecord[] = [], experienceId = ''): Promise<EntryCombination[]> =>
	(await check(entry, experiences, experienceId)).pairs;

const resolveEntries = (entries: AnyRecord[], data: Awaited<ReturnType<typeof combinationData.load>>) => {
	const index = atomIndex(data);
	return entries.map((entry) => atomFor(entry, index));
};

export const combinationEntryCheck = { forNewEntry, check, resolveEntries };
