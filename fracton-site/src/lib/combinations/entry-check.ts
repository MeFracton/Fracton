/**
 * Combinations for a journal entry that is about to be logged.
 *
 * Pairs the substance being logged with everything else in the same
 * experience and with anything logged within 24 hours of it, and assesses each
 * pair with the same engine the Combinations pages use. Every pair is
 * returned, rated or not, riskiest first.
 */
import { combinationAtoms } from './atoms';
import { combinationData } from './data';
import { assessPair, normalizeSeverity, tripSitSeverity } from './engine';

type AnyRecord = Record<string, any>;

export interface EntryCombination {
	a: AnyRecord;
	b: AnyRecord;
	tripSitCombo: AnyRecord | null;
	pwInteraction: AnyRecord | null;
	/** Hours between the two entries, or null when one has no usable time. */
	hoursApart: number | null;
	/** low · moderate · high · extreme, or '' when no source rates the pair. */
	severity: string;
	href: string;
}

const WINDOW_MS = 24 * 60 * 60 * 1000;
const RANK: Record<string, number> = { '': -1, low: 0, moderate: 1, high: 2, extreme: 3 };

type AtomIndex = { byId: Map<string, AnyRecord>; byName: Map<string, AnyRecord>; data: AnyRecord };

/** Lowercase letters and digits only, so "Diazepam", "diazepam" and "dia-zepam" meet. */
const nameKey = (value: unknown) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');

// Built per data bundle, so clearing the shared combination data rebuilds this as well.
const indexes = new WeakMap<object, AtomIndex>();
const atomIndex = async (): Promise<AtomIndex> => {
	const data = await combinationData.load();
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
		for (const atom of atoms) for (const alias of Array.isArray(atom.aliases) ? atom.aliases : []) add(alias, atom);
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

/**
 * @param entry  the entry being logged (substance fields and `time`)
 * @param experiences  the whole journal's experiences
 * @param experienceId  the experience the entry goes into, if any
 */
const check = async (
	entry: AnyRecord,
	experiences: AnyRecord[] = [],
	experienceId = '',
): Promise<{ pairs: EntryCombination[]; unchecked: string[] }> => {
	const index = await atomIndex();
	const { data } = index;
	const atom = atomFor(entry, index);
	const unchecked = new Set<string>();
	if (!atom) {
		if (entryName(entry)) unchecked.add(entryName(entry));
		return { pairs: [], unchecked: [...unchecked] };
	}
	const at = Number.isFinite(entryTime(entry)) ? entryTime(entry) : Date.now();

	// Closest other entry per substance: the same experience always counts,
	// other experiences only within 24 hours of this dose.
	const others = new Map<string, { atom: AnyRecord; hoursApart: number | null }>();
	for (const experience of experiences) {
		const sameExperience = Boolean(experienceId) && experience?.id === experienceId;
		for (const other of Array.isArray(experience?.entries) ? experience.entries : []) {
			const delta = at - entryTime(other);
			const inWindow = Number.isFinite(delta) && Math.abs(delta) <= WINDOW_MS;
			if (!sameExperience && !inWindow) continue;
			const otherAtom = atomFor(other, index);
			if (!otherAtom) {
				// Logged in range but unknown to the interaction data: say so, never just skip it.
				if (entryName(other)) unchecked.add(entryName(other));
				continue;
			}
			if (otherAtom.id === atom.id) continue;
			const hoursApart = Number.isFinite(delta) ? Math.abs(delta) / 3_600_000 : null;
			const prior = others.get(otherAtom.id);
			if (!prior || (hoursApart !== null && (prior.hoursApart === null || hoursApart < prior.hoursApart))) {
				others.set(otherAtom.id, { atom: otherAtom, hoursApart });
			}
		}
	}

	const pairs: EntryCombination[] = [];
	for (const { atom: otherAtom, hoursApart } of others.values()) {
		const pair = assessPair(atom, otherAtom, data.tripSit, data.pw);
		const severities = [
			pair.tripSitCombo ? tripSitSeverity(pair.tripSitCombo.status) : '',
			pair.pwInteraction ? normalizeSeverity(pair.pwInteraction.severity) : '',
		].filter(Boolean);
		const severity = severities.sort((x, y) => RANK[y] - RANK[x])[0] || '';
		pairs.push({
			a: atom,
			b: otherAtom,
			tripSitCombo: pair.tripSitCombo,
			pwInteraction: pair.pwInteraction,
			hoursApart,
			severity,
			href: `/combinations/pair/?a=${encodeURIComponent(atom.id)}&b=${encodeURIComponent(otherAtom.id)}`,
		});
	}
	pairs.sort((x, y) => RANK[y.severity] - RANK[x.severity] || String(x.b.title).localeCompare(String(y.b.title)));
	return { pairs, unchecked: [...unchecked] };
};

const forNewEntry = async (entry: AnyRecord, experiences: AnyRecord[] = [], experienceId = ''): Promise<EntryCombination[]> =>
	(await check(entry, experiences, experienceId)).pairs;

export const combinationEntryCheck = { forNewEntry, check };
