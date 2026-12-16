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

let atomIndexPromise: Promise<{ byId: Map<string, AnyRecord>; data: AnyRecord }> | null = null;

const atomIndex = () => {
	if (!atomIndexPromise) {
		atomIndexPromise = combinationData.load().then((data) => {
			const atoms = combinationAtoms.build(data.search, data.pw);
			return { byId: new Map(atoms.map((atom) => [atom.id, atom as AnyRecord])), data };
		}).catch((error) => {
			atomIndexPromise = null;
			throw error;
		});
	}
	return atomIndexPromise;
};

const hrefSlug = (href: unknown) => String(href || '').match(/\/substances\/([^/]+)\//)?.[1] || '';

const atomFor = (entry: AnyRecord, byId: Map<string, AnyRecord>): AnyRecord | null => {
	const slug = String(entry?.substanceSlug || '');
	const pwSlug = String(entry?.pwSlug || '');
	const ids = [slug, hrefSlug(entry?.substanceHref), pwSlug ? `pw:${pwSlug}` : ''].filter(Boolean);
	return ids.map((id) => byId.get(id)).find(Boolean) || null;
};

const entryTime = (entry: AnyRecord) => {
	const time = new Date(String(entry?.time || '')).getTime();
	return Number.isFinite(time) ? time : NaN;
};

/**
 * @param entry  the entry being logged (substance fields and `time`)
 * @param experiences  the whole journal's experiences
 * @param experienceId  the experience the entry goes into, if any
 */
const forNewEntry = async (
	entry: AnyRecord,
	experiences: AnyRecord[] = [],
	experienceId = '',
): Promise<EntryCombination[]> => {
	const { byId, data } = await atomIndex();
	const atom = atomFor(entry, byId);
	if (!atom) return [];
	const at = Number.isFinite(entryTime(entry)) ? entryTime(entry) : Date.now();

	// Closest other entry per substance: the same experience always counts,
	// other experiences only within 24 hours of this dose.
	const others = new Map<string, { atom: AnyRecord; hoursApart: number | null }>();
	for (const experience of experiences) {
		const sameExperience = Boolean(experienceId) && experience?.id === experienceId;
		for (const other of Array.isArray(experience?.entries) ? experience.entries : []) {
			const otherAtom = atomFor(other, byId);
			if (!otherAtom || otherAtom.id === atom.id) continue;
			const delta = at - entryTime(other);
			const inWindow = Number.isFinite(delta) && Math.abs(delta) <= WINDOW_MS;
			if (!sameExperience && !inWindow) continue;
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
	return pairs.sort((x, y) => RANK[y.severity] - RANK[x.severity] || String(x.b.title).localeCompare(String(y.b.title)));
};

export const combinationEntryCheck = { forNewEntry };
