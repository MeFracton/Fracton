import referenceData from '../generated/reference-data.json';
import substanceSearchIndex from '../../public/substance-search.json';

type JsonRecord = Record<string, unknown>;

export type SubstanceCatalogEntry = {
	routeSlug: string;
	path: string;
	sourceSlug: string;
	title: string;
	description: string;
	aliases: string[];
	classLabel: string;
	tags: string[];
	pwSlug?: string;
	tripSitSlug?: string;
	substanceWikiSlug?: string;
	substanceWikiSlugs?: string[];
	pw?: JsonRecord;
	tripSit?: JsonRecord;
	substanceWiki?: JsonRecord;
	substanceWikiProfiles?: JsonRecord[];
};

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value).trim());

const normalizeKey = (value: unknown) => text(value)
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/[^a-z0-9]+/g, '-');

const routeSlugFromHref = (href: unknown) => text(href).match(/\/substances\/([^/]+)\/?(?:[?#].*)?$/)?.[1] || '';

const sourceEntries = (source: unknown) => Array.isArray(source) ? source.filter((entry): entry is JsonRecord => Boolean(entry && typeof entry === 'object')) : [];

const pwEntries = sourceEntries((referenceData.sources as JsonRecord).psychonautwiki && ((referenceData.sources as JsonRecord).psychonautwiki as JsonRecord).substances);
const tripSitEntries = sourceEntries((referenceData.sources as JsonRecord).tripsit && ((referenceData.sources as JsonRecord).tripsit as JsonRecord).substances);
const substanceWikiEntries = sourceEntries((referenceData.sources as JsonRecord).substancewiki && ((referenceData.sources as JsonRecord).substancewiki as JsonRecord).substances);

const pwBySlug = new Map(pwEntries.map((entry) => [normalizeKey(entry.slug), entry]));
const tripSitBySlug = new Map(tripSitEntries.map((entry) => [normalizeKey(entry.slug), entry]));
const substanceWikiBySlug = new Map(substanceWikiEntries.map((entry) => [normalizeKey(entry.slug), entry]));

// Search snippet descriptions.

type Range = { min?: number; max?: number; units?: string } | number | null | undefined;

const rangeBounds = (value: Range): [number, number] | null => {
	if (typeof value === 'number' && Number.isFinite(value)) return [value, value];
	if (!value || typeof value !== 'object') return null;
	const min = Number(value.min);
	const max = Number(value.max ?? value.min);
	return Number.isFinite(min) && Number.isFinite(max) ? [min, max] : null;
};

const formatNumber = (value: number) => (Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2))));

const formatRange = (value: Range) => {
	const bounds = rangeBounds(value);
	if (!bounds) return '';
	return bounds[0] === bounds[1] ? formatNumber(bounds[0]) : `${formatNumber(bounds[0])}–${formatNumber(bounds[1])}`;
};

const formatDuration = (value: Range) => {
	const range = formatRange(value);
	if (!range || !value || typeof value !== 'object') return '';
	const units = text(value.units) || 'hours';
	return `${range} ${range === '1' ? units.replace(/s$/, '') : units}`;
};

const routeName = (route: JsonRecord) => text(route.name).toLowerCase();

/** The route most people use: oral, then whatever comes first. */
const pickRoute = (routes: unknown) => {
	const list = sourceEntries(routes).filter((route) => route.dose && typeof route.dose === 'object');
	return list.find((route) => routeName(route) === 'oral') || list[0];
};

const ROUTE_LABELS: Record<string, string> = { oral: 'oral', insufflated: 'snorted', smoked: 'smoked', vaporized: 'vaped', sublingual: 'sublingual', buccal: 'buccal', intravenous: 'IV', intramuscular: 'IM', rectal: 'rectal', transdermal: 'transdermal' };

const NON_CLASS_LABELS = new Set(['common', 'habit-forming', 'research', 'tentative', 'inactive', 'nootropic supplement']);

const classPhrase = (classLabel: string) => classLabel
	.split('/')
	.map((part) => part.trim().toLowerCase())
	.filter((part) => part && !NON_CLASS_LABELS.has(part))
	.slice(0, 2)
	.join(', ');

function buildDescription(title: string, classLabel: string, sources: Array<JsonRecord | undefined>): string {
	let doseText = '';
	let durationText = '';
	for (const source of sources) {
		const route = source && pickRoute(source.roas);
		if (!route) continue;
		const dose = route.dose as JsonRecord;
		const units = text(dose.units) || 'mg';
		const common = formatRange(dose.common as Range);
		if (!doseText && common) {
			const light = formatRange(dose.light as Range);
			const strong = formatRange(dose.strong as Range);
			const extra = [light && `light ${light}`, strong && `strong ${strong}`].filter(Boolean).join(', ');
			const label = ROUTE_LABELS[routeName(route)] || routeName(route);
			doseText = `common ${label ? `${label} ` : ''}dose ${common} ${units}${extra ? ` (${extra} ${units})` : ''}`;
		}
		const duration = route.duration as JsonRecord | undefined;
		if (!durationText && duration) durationText = formatDuration((duration.total || duration.duration) as Range);
		if (doseText && durationText) break;
	}
	const classes = classPhrase(classLabel);
	if (doseText) {
		return `${title} dosage, duration and safety: ${doseText}${durationText ? `, lasts ${durationText}` : ''}. Effects, combinations and drug-checking results.`;
	}
	return `${title}${classes ? ` (${classes})` : ''}: dosage, effects, safety and combinations, with sources and drug-checking results.`;
}

const catalog = (Array.isArray(substanceSearchIndex) ? substanceSearchIndex : [])
	.map((item): SubstanceCatalogEntry | null => {
		const record = item as JsonRecord;
		const routeSlug = routeSlugFromHref(record.href);
		const pwSlug = text(record.pwSlug) || undefined;
		const tripSitSlug = text(record.tripSitSlug) || undefined;
		const substanceWikiSlug = text(record.substanceWikiSlug) || undefined;
		const substanceWikiSlugs = Array.isArray(record.substanceWikiSlugs) ? record.substanceWikiSlugs.map(text).filter(Boolean) : substanceWikiSlug ? [substanceWikiSlug] : [];
		const sourceSlug = pwSlug || tripSitSlug || substanceWikiSlug || routeSlug;
		const title = text(record.title) || sourceSlug;
		if (!routeSlug || !sourceSlug || !title) return null;
		const pw = pwSlug ? pwBySlug.get(normalizeKey(pwSlug)) : undefined;
		const tripSit = tripSitSlug ? tripSitBySlug.get(normalizeKey(tripSitSlug)) : undefined;
		const substanceWiki = substanceWikiSlug ? substanceWikiBySlug.get(normalizeKey(substanceWikiSlug)) : undefined;
		const indexDescription = text(record.description);
		const isPlaceholder = !indexDescription || /reference (page|information)/i.test(indexDescription);
		return {
			routeSlug,
			path: `/substances/${routeSlug}/`,
			sourceSlug,
			title,
			description: isPlaceholder ? buildDescription(title, text(record.class), [pw, substanceWiki, tripSit]) : indexDescription,
			aliases: Array.isArray(record.aliases) ? record.aliases.map(text).filter(Boolean) : [],
			classLabel: text(record.class),
			tags: Array.isArray(record.tags) ? record.tags.map(text).filter(Boolean) : [],
			...(pwSlug ? { pwSlug } : {}),
			...(tripSitSlug ? { tripSitSlug } : {}),
			...(substanceWikiSlug ? { substanceWikiSlug } : {}),
			substanceWikiSlugs,
			pw,
			tripSit,
			substanceWiki,
			substanceWikiProfiles: substanceWikiSlugs.map((slug) => substanceWikiBySlug.get(normalizeKey(slug))).filter((entry): entry is JsonRecord => Boolean(entry)),
		};
	})
	.filter((entry): entry is SubstanceCatalogEntry => entry !== null);

const catalogByKey = new Map<string, SubstanceCatalogEntry>();
for (const entry of catalog) {
	for (const key of [entry.routeSlug, entry.sourceSlug, entry.pwSlug, entry.tripSitSlug, ...(entry.substanceWikiSlugs || [])]) {
		if (key && !catalogByKey.has(normalizeKey(key))) catalogByKey.set(normalizeKey(key), entry);
	}
}

/** The source-backed substances that have a public Fracton route. */
export function getSubstanceCatalogEntries(): SubstanceCatalogEntry[] {
	return catalog;
}

/** Resolve a route slug, source slug, or `/substances/.../` pathname. */
export function findSubstanceCatalogEntry(value: unknown): SubstanceCatalogEntry | undefined {
	const raw = text(value);
	const pathnameSlug = routeSlugFromHref(raw) || raw.match(/^\/?substances\/([^/?#]+)\/?$/i)?.[1] || raw;
	return catalogByKey.get(normalizeKey(pathnameSlug));
}

export function substancePathForSlug(slug: string): string {
	return `/substances/${slug}/`;
}
