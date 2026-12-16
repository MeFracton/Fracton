import { getFractonTagsData } from '../lib/fracton-tags';
import { getSubstanceCatalogEntries } from '../lib/substance-catalog';

export const prerender = true;

const siteOrigin = 'https://fracton.me';

const publicRoutes = [
	'/',
	'/substances/',
	'/samples/',
	'/samples/statistics/',
	'/combinations/',
	'/tags/',
	'/privacy/',
];

function escapeXml(value: string) {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&apos;');
}

async function getPublicPaths() {
	const { allTagsSorted } = await getFractonTagsData();
	const substancePaths = getSubstanceCatalogEntries().map((entry) => entry.path);
	const tagPaths = allTagsSorted
		.filter((tag) => !tag.hidden)
		.map((tag) => tag.url);

	return [...new Set([...publicRoutes, ...substancePaths, ...tagPaths])].sort((a, b) => a.localeCompare(b));
}

export async function GET() {
	const urls = (await getPublicPaths())
		.map((pathname) => `\t<url><loc>${escapeXml(new URL(pathname, siteOrigin).href)}</loc></url>`)
		.join('\n');
	const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

	return new Response(body, {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
		},
	});
}
