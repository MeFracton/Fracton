import referenceData from '../generated/reference-data.json';
import { reagentIndex } from '../lib/reagent-photo.mjs';

export const prerender = true;

// Generated alongside the substance pages. No query or photo is sent here.
export function GET() {
	return Response.json(reagentIndex(referenceData.sources.psychonautwiki.substances));
}
