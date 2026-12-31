import { pillNameFor } from '../pill-names.mjs';
import { liveSamplesServer } from './live-samples-server.ts';

const FRESH_FOR = 10 * 60_000;
const loaded = new Map();
const request = async (query, field) => {
	const response = await fetch(`${liveSamplesServer()}/api/live-samples?${query}`, { headers: { Accept: 'application/json' } });
	if (response.status === 404) throw new Error('missing');
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const answer = await response.json();
	// A server from before pill pages answers with ordinary samples.
	if (!answer[field]) throw new Error(field === 'pill' ? 'missing' : 'old server');
	return answer[field];
};
const load = (query, field) => {
	const known = loaded.get(query);
	if (known && Date.now() - known.at < FRESH_FOR) return known.value;
	const entry = { at: Date.now(), value: request(query, field) };
	loaded.set(query, entry);
	entry.value.then((value) => { entry.done = value; }, () => { if (loaded.get(query) === entry) loaded.delete(query); });
	return entry.value;
};

const LIST = 'view=pills';
export const loadPillList = () => load(LIST, 'pills');
export const reloadPillList = () => { loaded.delete(LIST); return loadPillList(); };
export const loadPill = (slug) => load(`view=pill&pill=${encodeURIComponent(slug)}`, 'pill');
/** What was loaded before, without waiting: Back shows the list at once. */
export const knownPillList = () => loaded.get(LIST)?.done || null;

/** The page of a design or, without one, of the pills that look like a sample (its share code). */
export const pillPath = (slug, like = '', colour = '') => `${import.meta.env.BASE_URL}samples/pills/?${new URLSearchParams(slug ? { pill: slug, ...(colour ? { colour } : {}) } : { like })}`;

const plain = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/gu, '').replace(/[^a-z0-9]+/gu, '');
/** Finds "skull" and also the Spanish "calavera" labs use for it, with every design of that name. */
export const searchPills = (pills, text) => {
	const wanted = plain(text);
	if (!wanted) return pills;
	const exact = pillNameFor(text)?.slug;
	return pills.filter((pill) => (pill.of || pill.slug) === exact || plain(pill.name).includes(wanted));
};
