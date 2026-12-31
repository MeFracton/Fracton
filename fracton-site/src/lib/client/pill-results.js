import { loadLibrary } from './pill-index.js';
import { sharesLogo, similarSamples } from '../pill-vision.mjs';

/** The labs' photos that look like these samples (share codes), best first. Compared on this device, as in the camera search. */
export async function findLookAlikes(apiBase, codes, signal) {
	const {records} = await loadLibrary(apiBase,signal,()=>{});
	if (signal.aborted) return null;
	const sources = records.filter(record => codes.includes(record.id));
	const best = new Map();
	for (const source of sources) {
		for (const match of similarSamples(records,source)) {
			if (codes.includes(match.record.id) || !sharesLogo(source,match)) continue;
			const prior = best.get(match.record.id);
			if (!prior || match.score < prior.score) best.set(match.record.id,match);
		}
		// Let the page answer taps between two photos.
		await new Promise(resolve => setTimeout(resolve));
	}
	return {sources, matches:[...best.values()].sort((a,b)=>a.score-b.score)};
}
