import { getSubstanceCatalogEntries } from '../lib/substance-catalog';

export const prerender = true;

/* Desktop search catalog, separate so phones don't download it. */
export function GET() {
	const entries = getSubstanceCatalogEntries().map(({ title, path, aliases, classLabel, tags, routeSlug, pwSlug, tripSitSlug }) => ({
		title, path, href: path, aliases, class: classLabel, tags, routeSlug, pwSlug, tripSitSlug,
	}));
	return new Response(JSON.stringify(entries), { headers: { 'Content-Type': 'application/json' } });
}
