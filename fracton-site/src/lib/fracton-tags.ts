import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { getSubstanceCatalogEntries, type SubstanceCatalogEntry } from './substance-catalog';
import { getTripSitTagSource } from './tripsit-tag-sources';

export type FractonTagDefinition = {
	label?: string | Record<string, string>;
	description?: string | Record<string, string>;
	color?: string;
	icon?: string;
	permalink?: string;
	hidden?: boolean;
	priority?: number;
	prerequisites?: string[];
	relatedTags?: string[];
	[key: string]: unknown;
};

export type FractonTagPage = {
	id: string;
	slug: string;
	path: string;
	title: string;
	description?: string;
	tags: string[];
	data: Record<string, unknown>;
};

export type FractonTag = FractonTagDefinition & {
	id: string;
	label: string;
	description?: string;
	tripsitSource?: {
		label: 'TripSit';
		url: string;
	};
	slug: string;
	url: string;
	count: number;
	pages: FractonTagPage[];
	relatedTags: string[];
};

export type FractonTagsData = {
	tags: Map<string, FractonTag>;
	allTagsSorted: FractonTag[];
	tagsByPage: Map<string, FractonTag[]>;
};

type TagsFile = {
	tags?: Record<string, FractonTagDefinition>;
	defaults?: { color?: string };
};

const tagsPath = path.resolve(process.cwd(), 'tags.yml');
let definitionsCache: TagsFile | undefined;
let tagDataCache: FractonTagsData | undefined;
let tagDataPromise: Promise<FractonTagsData> | undefined;

function resolveLocalized(value: string | Record<string, string> | undefined, locale = 'en') {
	if (typeof value === 'string') return value;
	if (!value || typeof value !== 'object') return undefined;
	return value[locale] || value.en || Object.values(value)[0];
}

function loadDefinitions(): TagsFile {
	if (definitionsCache) return definitionsCache;
	const raw = fs.readFileSync(tagsPath, 'utf8');
	const parsed = yaml.load(raw, { schema: yaml.JSON_SCHEMA });
	definitionsCache = parsed && typeof parsed === 'object' ? parsed as TagsFile : { tags: {} };
	return definitionsCache;
}

export function tagSlugFromId(id: string, permalink?: string) {
	if (permalink) return encodeURIComponent(permalink).replace(/%2F/g, '/');
	return String(id)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-+|-+$/g, '') || encodeURIComponent(String(id).toLowerCase());
}

export function getFractonTag(idOrSlug: string, locale = 'en'): FractonTag | undefined {
	const definitions = loadDefinitions();
	const entries = Object.entries(definitions.tags || {});
	const match = entries.find(([id, definition]) => id === idOrSlug || tagSlugFromId(id, definition.permalink) === idOrSlug);
	if (!match) return undefined;
	const [id, definition] = match;
	const label = resolveLocalized(definition.label, locale) || id;
	const tripSitSource = getTripSitTagSource(id);
	const slug = tagSlugFromId(id, definition.permalink);
	return {
		...definition,
		id,
		label,
		description: tripSitSource?.description,
		...(tripSitSource ? { tripsitSource: { label: 'TripSit' as const, url: tripSitSource.url } } : {}),
		slug,
		url: `/tags/${slug}/`,
		color: definition.color || definitions.defaults?.color,
		priority: definition.priority ?? 0,
		count: 0,
		pages: [],
		relatedTags: [],
	};
}

export function getFractonTagDefinitions(locale = 'en'): FractonTag[] {
	return Object.keys(loadDefinitions().tags || {})
		.map((id) => getFractonTag(id, locale))
		.filter((tag): tag is FractonTag => Boolean(tag));
}

function pageForSubstance(entry: SubstanceCatalogEntry): FractonTagPage {
	return {
		id: `substances/${entry.routeSlug}`,
		slug: `substances/${entry.routeSlug}`,
		path: entry.path,
		title: entry.title,
		description: entry.description,
		tags: entry.tags,
		data: {
			title: entry.title,
			description: entry.description,
			tags: entry.tags,
			aliases: entry.aliases,
			class: entry.classLabel,
			pwSlug: entry.pwSlug,
			tripSitSlug: entry.tripSitSlug,
		},
	};
}

function sortTags(a: FractonTag, b: FractonTag) {
	return (b.priority ?? 0) - (a.priority ?? 0) || b.count - a.count || a.label.localeCompare(b.label);
}

function buildRelatedTags(tag: FractonTag, allTags: FractonTag[]) {
	const explicit = Array.isArray(tag.relatedTags) ? tag.relatedTags : [];
	const shared = allTags
		.filter((candidate) => candidate.id !== tag.id)
		.map((candidate) => {
			const candidateIds = new Set(candidate.pages.map((page) => page.id));
			const overlap = tag.pages.reduce((count, page) => count + (candidateIds.has(page.id) ? 1 : 0), 0);
			return { id: candidate.id, overlap };
		})
		.filter(({ overlap }) => overlap > 0)
		.sort((a, b) => b.overlap - a.overlap || a.id.localeCompare(b.id))
		.map(({ id }) => id);
	return Array.from(new Set([...explicit, ...shared])).filter((id) => allTags.some((candidate) => candidate.id === id)).slice(0, 6);
}

export async function getFractonTagsData(locale = 'en'): Promise<FractonTagsData> {
	if (locale === 'en' && tagDataCache) return tagDataCache;
	if (locale === 'en' && tagDataPromise) return tagDataPromise;

	const load = async () => {
		const pages = getSubstanceCatalogEntries().map(pageForSubstance);
		const tags = new Map<string, FractonTag>();
		for (const baseTag of getFractonTagDefinitions(locale)) {
			const taggedPages = pages.filter((page) => page.tags.includes(baseTag.id));
			tags.set(baseTag.id, { ...baseTag, count: taggedPages.length, pages: taggedPages });
		}

		const allTags = [...tags.values()];
		for (const tag of allTags) tag.relatedTags = buildRelatedTags(tag, allTags);
		const allTagsSorted = [...allTags].sort(sortTags);
		const tagsByPage = new Map<string, FractonTag[]>();
		for (const page of pages) {
			tagsByPage.set(page.id, page.tags.map((id) => tags.get(id)).filter((tag): tag is FractonTag => Boolean(tag)));
		}
		return { tags, allTagsSorted, tagsByPage };
	};

	if (locale === 'en') {
		tagDataPromise = load();
		try {
			tagDataCache = await tagDataPromise;
			return tagDataCache;
		} finally {
			tagDataPromise = undefined;
		}
	}
	return load();
}

export async function getFractonTagPageData(tagSlug: string, locale = 'en') {
	const data = await getFractonTagsData(locale);
	const tag = data.allTagsSorted.find((candidate) => candidate.slug === tagSlug || candidate.id === tagSlug);
	return tag ? { ...data, tag } : undefined;
}

export function resolveTagLabels(tagIds: readonly string[]): string[] {
	return tagIds.map((id) => getFractonTag(id)?.label || id);
}
