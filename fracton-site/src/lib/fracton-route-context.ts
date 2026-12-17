import type { MarkdownHeading } from 'astro';
import { getSubstanceDataForPathname, type SubstanceInfobox, type SubstanceStructuredData } from './substance-data';
import { normalizeFractonPath } from './fracton-paths';

export type FractonTocItem = MarkdownHeading & { children: FractonTocItem[] };
export type FractonToc = { items: FractonTocItem[] };

export type FractonHeroData = {
	title?: string;
	tagline?: string;
	image?: {
		alt?: string;
		file?: unknown;
		dark?: unknown;
		light?: unknown;
		html?: string;
	};
	actions?: Array<{
		text: string;
		link: string;
		variant?: 'primary' | 'secondary' | 'minimal';
		icon?: { type?: string; name?: string; html?: string } | string;
		attrs?: Record<string, string | number | boolean>;
	}>;
};

export type FractonBannerData = {
	content?: string;
};

export type FractonRouteData = {
	title: string;
	description?: string;
	/** Keep device-local or parameter-driven app shells out of search indexes. */
	indexable?: boolean;
	draft?: boolean;
	template?: string;
	hide_title?: boolean;
	tagline?: string;
	tags?: string[];
	infobox?: SubstanceInfobox;
	hero?: FractonHeroData;
	banner?: FractonBannerData;
	sidebar?: { label?: string; order?: number; hidden?: boolean; [key: string]: unknown };
	editUrl?: string | boolean;
	lastUpdated?: Date | string | boolean;
	prev?: FractonPageLinkData;
	next?: FractonPageLinkData;
	tableOfContents?: FractonTocConfig | false;
	/** The 404 page: rendered at whatever address was missing, so the path says nothing. */
	not_found?: boolean;
	[key: string]: unknown;
};

export type FractonPageLink = {
	href: string;
	label: string;
};

export type FractonPageLinkData =
	| string
	| {
			label?: string;
			href?: string;
			text?: string;
			[ key: string ]: unknown;
	  };

export type FractonPagination = {
	prev?: FractonPageLink;
	next?: FractonPageLink;
};

export type FractonTocConfig = {
	minHeadingLevel?: number;
	maxHeadingLevel?: number;
};

export interface FractonRouteContext {
	id: string;
	pathname: string;
	lang: string;
	dir: 'ltr' | 'rtl';
	locale: string;
	data: FractonRouteData;
	title: string;
	description?: string;
	hideTitle: boolean;
	template?: string;
	tagline?: string;
	tags: string[];
	hero?: FractonHeroData;
	banner?: FractonBannerData;
	headings: MarkdownHeading[];
	toc?: FractonToc;
	hasSidebar: boolean;
	hasToc: boolean;
	pagination: FractonPagination;
	lastUpdated?: Date;
	editUrl?: URL;
	isTagPage: boolean;
	isSiteLanding: boolean;
	isSubstancesHome: boolean;
	isSubstancePage: boolean;
	isNotFound: boolean;
	substance: SubstanceStructuredData | undefined;
	shouldRenderTopPanel: boolean;
	suppressFooter: boolean;
}

/** Normalize route comparisons without losing the public trailing-slash form. */
export function normalizeFractonPathname(pathname: string) {
	const publicPath = normalizeFractonPath(pathname);
	return publicPath === '/' ? '/' : publicPath.slice(0, -1);
}

function makeToc(headings: MarkdownHeading[], title: string, config?: FractonTocConfig | false): FractonToc | undefined {
	if (config === false) return undefined;
	const minHeadingLevel = Number.isFinite(config?.minHeadingLevel) ? Number(config?.minHeadingLevel) : 2;
	const maxHeadingLevel = Number.isFinite(config?.maxHeadingLevel) ? Number(config?.maxHeadingLevel) : 3;
	const relevant = headings.filter(({ depth }) => depth >= minHeadingLevel && depth <= maxHeadingLevel);
	if (!relevant.length) return undefined;

	const items: FractonTocItem[] = [{ depth: 2, slug: '_top', text: title, children: [] }];
	for (const heading of relevant) injectTocItem(items, { ...heading, children: [] });
	return { items };
}

function injectTocItem(items: FractonTocItem[], item: FractonTocItem) {
	const lastItem = items.at(-1);
	if (!lastItem || lastItem.depth >= item.depth) {
		items.push(item);
		return;
	}
	injectTocItem(lastItem.children, item);
}

function getDate(value: unknown) {
	if (value instanceof Date && !Number.isNaN(value.valueOf())) return value;
	if (typeof value === 'string' && value.trim()) {
		const date = new Date(value);
		if (!Number.isNaN(date.valueOf())) return date;
	}
	return undefined;
}

function getPageLink(value: FractonPageLinkData | undefined): FractonPageLink | undefined {
	if (!value) return undefined;
	if (typeof value === 'string') return { href: value, label: value };
	if (typeof value.href !== 'string' || !value.href) return undefined;
	return {
		href: value.href,
		label: typeof value.label === 'string' ? value.label : typeof value.text === 'string' ? value.text : value.href,
	};
}

export interface CreateFractonRouteContextOptions {
	id: string;
	pathname: string;
	data: FractonRouteData;
	headings?: MarkdownHeading[];
	hasSidebar?: boolean;
	lang?: string;
	dir?: 'ltr' | 'rtl';
	locale?: string;
	pagination?: FractonPagination;
}

/** Build the application route model from native Astro content or explicit route data. */
export function createFractonRouteContext({
	id,
	pathname,
	data,
	headings = [],
	hasSidebar = false,
	lang = 'en',
	dir = 'ltr',
	locale = 'en',
	pagination,
}: CreateFractonRouteContextOptions): FractonRouteContext {
	const normalizedPathname = normalizeFractonPathname(pathname);
	const normalizedId = String(id || '').replace(/\.(?:md|mdx)$/i, '').replace(/\/index$/, '');
	const isTagPage = normalizedPathname === '/tags' || normalizedPathname.startsWith('/tags/');
	const isSiteLanding = normalizedPathname === '/' ||
		(data.title === 'Fracton' && data.template === 'splash' && data.hide_title === true);
	const isSubstancesHome = normalizedPathname === '/substances' ||
		(data.title === 'Substances' && data.template === 'splash' && data.hide_title === true);
	// A missing page keeps the address it was asked for (/substances/typo/), which must
	// not turn the 404 page into a substance page with its header and favourite button.
	const isNotFound = data.not_found === true;
	const isSubstancePage = !isNotFound && (Boolean(getSubstanceDataForPathname(pathname)) ||
		(normalizedPathname.startsWith('/substances/') && normalizedPathname !== '/substances'));
	const toc = makeToc(headings, data.title, data.tableOfContents);
	const shouldRenderTopPanel = !isSiteLanding && !isSubstancesHome;
	const suppressFooter = isSiteLanding || isSubstancesHome ||
		(isSubstancePage && normalizedPathname !== '/substances');
	const configuredPagination = pagination || {
		prev: getPageLink(data.prev),
		next: getPageLink(data.next),
	};
	const editUrl = typeof data.editUrl === 'string' && data.editUrl ? new URL(data.editUrl, 'https://fracton.me') : undefined;

	return {
		id,
		pathname: normalizedPathname,
		lang,
		dir,
		locale,
		data,
		title: String(data.title || ''),
		description: data.description,
		hideTitle: data.hide_title === true,
		template: data.template,
		tagline: data.tagline,
		tags: Array.isArray(data.tags) ? data.tags : [],
		hero: data.hero,
		banner: data.banner,
		headings,
		toc,
		hasSidebar,
		hasToc: Boolean(toc) && !isTagPage,
		pagination: configuredPagination,
		lastUpdated: getDate(data.lastUpdated),
		editUrl,
		isTagPage,
		isSiteLanding,
		isSubstancesHome,
		isSubstancePage,
		isNotFound,
		substance: isNotFound ? undefined : getSubstanceDataForPathname(pathname) || undefined,
		shouldRenderTopPanel,
		suppressFooter,
	};
}
