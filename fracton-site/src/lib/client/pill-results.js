import { loadLibrary } from './pill-index.js';
import { logoOf } from '../pill-names.mjs';
import { sharesLogo, similarSamples } from '../pill-vision.mjs';

/** Of the best matches, this many with one name say more than each does alone: in a dark photo or an unusual colour none may be clear enough. */
const BEST = 12, AGREE = 9;

/** The pills that share the logo of `source`, best first. */
export const sameLogo = (records, source) => {
	const matches = similarSamples(records,source).map(match => ({...match, slug:logoOf(match.record.id,match.record.title,match.record.pillLogo)?.slug}));
	const counts = new Map();
	for (const {slug} of matches.slice(0,BEST)) if (slug) counts.set(slug,(counts.get(slug) || 0) + 1);
	return matches.filter(match => counts.get(match.slug) >= AGREE || sharesLogo(source,match));
};

/** The labs' photos that look like these samples (share codes), best first. Compared on this device, as in the camera search. */
export async function findLookAlikes(apiBase, codes, signal) {
	const {records} = await loadLibrary(apiBase,signal,()=>{});
	if (signal.aborted) return null;
	const sources = records.filter(record => codes.includes(record.id));
	const best = new Map();
	for (const source of sources) {
		for (const match of sameLogo(records,source)) {
			if (codes.includes(match.record.id)) continue;
			const prior = best.get(match.record.id);
			if (!prior || match.score < prior.score) best.set(match.record.id,match);
		}
		// Let the page answer taps between two photos.
		await new Promise(resolve => setTimeout(resolve));
	}
	return {sources, matches:[...best.values()].sort((a,b)=>a.score-b.score)};
}
