import { escapeHtml as escapeRawHtml } from '../client/html';
import { FAVOURITES_KEY, readFavourites } from '../favourites';
import { categoryTagAliases, DOSEWIKI_SUBSTANCE_SPRITE, hasSubstanceIcon, iconPaths, substanceCategoryIconMeta, substanceCategoryPriority } from '../substance-browse.mjs';

type FieldReader<T> = keyof T | string | ((item: T) => unknown);

export type DosingSearchOptions<T = any> = {
	titleFields?: FieldReader<T>[];
	slugFields?: FieldReader<T>[];
	aliasFields?: FieldReader<T>[];
	searchFields?: FieldReader<T>[];
};

export type DosingSearchResult<T = any> = {
	item: T;
	index: number;
	score: number;
};

export type SubstanceCategoryIcon = {
	tag: string;
	label: string;
	accent: string;
	paths: string[];
	/** dose.wiki drawing for the category, when it has one. */
	markup?: string;
};

export type SubstanceCategoryTag = {
	tag: string;
	label: string;
	accent: string;
};

type ResultCardElement = 'a' | 'button';
type ResultCardAttributeValue = string | number | boolean | null | undefined;

export type SubstanceResultCardOptions = {
	title: string;
	href?: string;
	tags?: unknown[];
	meta?: string;
	favourite?: boolean;
	favouriteKey?: string;
	selected?: boolean;
	element?: ResultCardElement;
	className?: string;
	badge?: { label: string; title?: string } | null;
	leadingTag?: string;
	attributes?: Record<string, ResultCardAttributeValue>;
};

export type CombinationResultCardOptions = {
	title: string;
	meta?: string;
	href: string;
	sources?: string[];
	badges?: Array<string | { label: string; tone?: string; title?: string; key?: string }>;
	favourite?: boolean;
	favouriteKey?: string;
	className?: string;
	attributes?: Record<string, ResultCardAttributeValue>;
};

const asText = (value: unknown) => String(value ?? '').trim();

const flatten = (values: unknown[]): string[] =>
	values.flatMap((value) => {
		if (Array.isArray(value)) return flatten(value);
		const text = asText(value);
		return text ? [text] : [];
	});

export const normalizeSearchText = (value: unknown) =>
	asText(value)
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/\u03b1/g, ' alpha ')
		.replace(/\u03b2/g, ' beta ')
		.replace(/&/g, ' and ')
		.replace(/\+/g, ' plus ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');

export const compactSearchText = (value: unknown) => normalizeSearchText(value).replace(/-/g, '');

const getPathValue = (item: any, path: FieldReader<any>) => {
	if (typeof path === 'function') return path(item);
	if (!item || typeof item !== 'object') return '';
	return String(path).split('.').reduce((acc, key) => acc?.[key], item);
};

const readFields = <T>(item: T, fields: FieldReader<T>[] = []) =>
	flatten(fields.map((field) => getPathValue(item, field)));

export const scoreSearchItem = <T>(item: T, query: string, options: DosingSearchOptions<T> = {}) => {
	const normalizedQuery = normalizeSearchText(query);
	const compactQuery = compactSearchText(query);
	if (!normalizedQuery && !compactQuery) return 0;

	const titleValues = readFields(item, options.titleFields || ['title', 'name', 'label']);
	const slugValues = readFields(item, options.slugFields || ['slug', 'id', 'pwSlug', 'tripSitSlug']);
	const aliasValues = readFields(item, options.aliasFields || ['aliases', 'commonNames']);
	const searchValues = readFields(item, options.searchFields || [
		'title',
		'name',
		'label',
		'description',
		'class',
		'tags',
		'aliases',
		'commonNames',
		'slug',
		'id',
		'pwSlug',
		'tripSitSlug',
		'text',
	]);

	const titles = titleValues.map(normalizeSearchText).filter(Boolean);
	const slugs = slugValues.map(normalizeSearchText).filter(Boolean);
	const aliases = aliasValues.map(normalizeSearchText).filter(Boolean);
	const titleCompacts = titleValues.map(compactSearchText).filter(Boolean);
	const slugCompacts = slugValues.map(compactSearchText).filter(Boolean);
	const aliasCompacts = aliasValues.map(compactSearchText).filter(Boolean);
	const haystack = searchValues.map(normalizeSearchText).filter(Boolean).join(' ');
	const compactHaystack = searchValues.map(compactSearchText).filter(Boolean).join(' ');
	const tokens = normalizedQuery.split('-').filter(Boolean);

	if (titles.includes(normalizedQuery) || slugs.includes(normalizedQuery)) return 100;
	if (titleCompacts.includes(compactQuery) || slugCompacts.includes(compactQuery)) return 100;
	if (aliases.includes(normalizedQuery)) return 94;
	if (aliasCompacts.includes(compactQuery)) return 94;
	if (titles.some((value) => value.startsWith(normalizedQuery)) || slugs.some((value) => value.startsWith(normalizedQuery))) return 88;
	if (titleCompacts.some((value) => value.startsWith(compactQuery)) || slugCompacts.some((value) => value.startsWith(compactQuery))) return 88;
	if (aliases.some((value) => value.startsWith(normalizedQuery))) return 82;
	if (aliasCompacts.some((value) => value.startsWith(compactQuery))) return 82;
	if (titles.some((value) => value.includes(normalizedQuery)) || slugs.some((value) => value.includes(normalizedQuery))) return 72;
	if (titleCompacts.some((value) => value.includes(compactQuery)) || slugCompacts.some((value) => value.includes(compactQuery))) return 72;
	if (aliases.some((value) => value.includes(normalizedQuery))) return 66;
	if (aliasCompacts.some((value) => value.includes(compactQuery))) return 66;
	if (tokens.length > 1 && tokens.every((token) => haystack.includes(token))) return 52;
	if (compactQuery.length >= 3 && compactHaystack.includes(compactQuery)) return 50;
	// Last resort for typos: one slip in short names, two in longer ones ("mdna" finds MDMA).
	if (compactQuery.length >= 4) {
		const allowed = compactQuery.length >= 7 ? 2 : 1;
		const near = (value: string) => editDistanceWithin(compactQuery, value, allowed)
			|| (value.length > compactQuery.length && editDistanceWithin(compactQuery, value.slice(0, compactQuery.length), allowed));
		// A mistyped letter ("mdna") is likelier than a missing one, so same-length names rank first.
		if (titleCompacts.some((value) => value.length === compactQuery.length && near(value))) return 31;
		if (titleCompacts.some(near) || slugCompacts.some(near)) return 30;
		if (aliasCompacts.some(near)) return 26;
	}
	return 0;
};

/** True when a and b differ by at most `limit` insertions, deletions, substitutions or swaps. */
const editDistanceWithin = (a: string, b: string, limit: number) => {
	if (Math.abs(a.length - b.length) > limit) return false;
	let previousRow: number[] = [];
	let row = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i += 1) {
		const next = [i];
		let rowMin = i;
		for (let j = 1; j <= b.length; j += 1) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let value = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, previousRow[j - 2] + 1);
			next.push(value);
			rowMin = Math.min(rowMin, value);
		}
		if (rowMin > limit) return false;
		previousRow = row;
		row = next;
	}
	return row[b.length] <= limit;
};

export const rankSearchItems = <T>(items: T[] = [], query: string, options: DosingSearchOptions<T> = {}): DosingSearchResult<T>[] =>
	items
		.map((item, index) => ({ item, index, score: scoreSearchItem(item, query, options) }))
		.filter((row) => row.score > 0)
		.sort((a, b) => {
			if (b.score !== a.score) return b.score - a.score;
			const aLabel = asText((a.item as any)?.title || (a.item as any)?.name || (a.item as any)?.label);
			const bLabel = asText((b.item as any)?.title || (b.item as any)?.name || (b.item as any)?.label);
			return aLabel.localeCompare(bLabel) || a.index - b.index;
		});

export const substanceSearchOptions: DosingSearchOptions = {
	titleFields: ['title'],
	slugFields: ['href', 'pwSlug', 'tripSitSlug'],
	aliasFields: ['aliases'],
	searchFields: ['title', 'description', 'class', 'tags', 'aliases', 'href', 'pwSlug', 'tripSitSlug'],
};

export const rankSubstanceSearchItems = <T>(items: T[] = [], query: string): DosingSearchResult<T>[] =>
	rankSearchItems(items, query, substanceSearchOptions);

export { substanceCategoryIconMeta, substanceCategoryPriority };

const fallbackIconPaths = iconPaths.bookmark;

const canonicalCategoryTag = (tag: string) => (categoryTagAliases as Record<string, string>)[tag] || tag;

export const getSubstanceCategoryTags = (tags: unknown[] = []): SubstanceCategoryTag[] => {
	const seen = new Set<string>();
	return tags.flatMap((value) => {
		if (typeof value !== 'string' || !value.startsWith('class-')) return [];
		const tag = canonicalCategoryTag(value);
		const meta = substanceCategoryIconMeta[tag];
		if (!meta || seen.has(tag)) return [];
		seen.add(tag);
		return [{ tag, label: meta.label, accent: meta.accent }];
	});
};

export const getPrimarySubstanceCategoryTag = (tags: unknown[] = []) => {
	const tagSet = new Set(tags
		.filter((tag): tag is string => typeof tag === 'string' && tag.startsWith('class-'))
		.map(canonicalCategoryTag));
	return substanceCategoryPriority.find((tag) => tagSet.has(tag)) || [...tagSet][0] || '';
};

export const getSubstanceCategoryIcon = (tags: unknown[] = []): SubstanceCategoryIcon => {
	const tag = getPrimarySubstanceCategoryTag(tags);
	return substanceCategoryIconMeta[tag] || { tag: tag || 'class-common', label: tag ? tag.replace(/^class-/, '') : 'Substance', accent: '#7aa2ff', paths: fallbackIconPaths };
};

export const renderCategoryIconSvg = (paths: string[] = fallbackIconPaths, markup?: string) =>
	markup
		? `<svg viewBox="0 0 24 24">${markup}</svg>`
		: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths
			.map((d) => `<path d="${d}"/>`)
			.join('')}</svg>`;

/* The substance's own dose.wiki drawing when it has one, otherwise its category icon. */
export const renderSubstanceIconSvg = (slug: string, category: SubstanceCategoryIcon) =>
	hasSubstanceIcon(slug)
		? `<svg viewBox="0 0 24 24"><use href="${DOSEWIKI_SUBSTANCE_SPRITE}#${encodeURIComponent(slug.toLowerCase())}"/></svg>`
		: renderCategoryIconSvg(category.paths, category.markup);

const escapeHtml = (value: unknown) => escapeRawHtml(asText(value));

const serializeAttributes = (attributes: Record<string, ResultCardAttributeValue> = {}) =>
	Object.entries(attributes)
		.filter(([name, value]) => /^[A-Za-z_:][A-Za-z0-9:._-]*$/.test(name) && value !== false && value != null)
		.map(([name, value]) => value === true ? name : `${name}="${escapeHtml(value)}"`)
		.join(' ');

const substanceSlugFromHref = (href: unknown) => {
	const match = asText(href).match(/\/substances\/([^/?#]+)/i);
	return match?.[1]?.toLowerCase() || '';
};

export const combinationPairKeyFromHref = (href: unknown) => {
	try {
		const repaired = asText(href).replace(/index\.html\s+([?#]?[a-z][a-z0-9_-]*=)/i, (_match, start) => (
			`index.html${start.startsWith('?') || start.startsWith('#') ? start : `?${start}`}`
		));
		const url = new URL(repaired, 'https://dosely.local');
		const ids = [url.searchParams.get('a'), url.searchParams.get('b')]
			.map((value) => asText(value).toLowerCase())
			.filter(Boolean)
			.sort();
		return ids.length === 2 ? ids.join('|') : '';
	} catch {
		return '';
	}
};

const favouriteStarSvg = `
	<svg viewBox="0 0 24 24" class="dosing-result-card__star" aria-label="Favourite" role="img" fill="currentColor">
		<path d="m12 17.27-5.18 3.05 1.4-5.89L3.5 10.1l6.1-.5L12 4l2.4 5.6 6.1.5-4.72 4.33 1.4 5.89z"/>
	</svg>`;

const chevronSvg = `
	<span class="dosing-result-card__chevron" aria-hidden="true">
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>
	</span>`;

const combinationIconSvg = `
	<svg viewBox="0 -960 960 960" fill="currentColor"><path d="m320-60-80-60v-160h-40q-33 0-56.5-23.5T120-360v-300q-17 0-28.5-11.5T80-700q0-17 11.5-28.5T120-740h120v-60h-20q-17 0-28.5-11.5T180-840q0-17 11.5-28.5T220-880h120q17 0 28.5 11.5T380-840q0 17-11.5 28.5T340-800h-20v60h120q17 0 28.5 11.5T480-700q0 17-11.5 28.5T440-660v300q0 33-23.5 56.5T360-280h-40v220Zm247-67q-47-47-47-113v-320q0-66 47-113t113-47q66 0 113 47t47 113v320q0 66-47 113T680-80q-66 0-113-47ZM200-360h160v-60h-70q-12 0-21-9t-9-21q0-12 9-21t21-9h70v-60h-70q-12 0-21-9t-9-21q0-12 9-21t21-9h70v-60H200v300Zm480-280q-33 0-56.5 23.5T600-560h160q0-33-23.5-56.5T680-640Zm-80 320h160v-160H600v160Zm80 160q33 0 56.5-23.5T760-240H600q0 33 23.5 56.5T680-160Zm0-400Zm0 320Z"/></svg>`;

const sourceTone = (source: unknown) => {
	const normalized = normalizeSearchText(source);
	if (normalized.includes('tripsit-direct')) return 'tripsit-direct';
	if (normalized.includes('tripsit')) return 'tripsit-matrix';
	if (normalized.includes('psychonaut')) return 'psychonautwiki';
	return 'neutral';
};

const badgeTone = (tone: unknown, label: unknown) => {
	const explicit = asText(tone).toLowerCase();
	if (/^(scope-(direct|subclass|class)|risk-(low|moderate|high|extreme|neutral))$/.test(explicit)) return explicit;
	const normalized = normalizeSearchText(label);
	if (normalized.includes('direct-pair')) return 'scope-direct';
	if (normalized.includes('subclass')) return 'scope-subclass';
	if (normalized.includes('class')) return 'scope-class';
	if (normalized.includes('dangerous')) return 'risk-extreme';
	if (normalized.includes('unsafe')) return 'risk-high';
	if (normalized.includes('caution') || normalized.includes('unknown')) return 'risk-moderate';
	if (normalized.includes('low-risk')) return 'risk-low';
	if (normalized.includes('unrated')) return 'risk-neutral';
	return sourceTone(label);
};

export const renderSubstanceResultCard = (options: SubstanceResultCardOptions) => {
	const element = options.element === 'button' ? 'button' : 'a';
	const href = asText(options.href);
	const tags = Array.isArray(options.tags) ? options.tags : [];
	const category = getSubstanceCategoryIcon(tags);
	const categoryTags = getSubstanceCategoryTags(tags);
	const favouriteKey = asText(options.favouriteKey) || substanceSlugFromHref(href);
	const meta = options.meta === undefined ? category.label : asText(options.meta);
	const attributes = {
		...(element === 'button' ? { type: 'button' } : { href }),
		...(favouriteKey ? { 'data-favourite-kind': 'substance', 'data-favourite-key': favouriteKey } : {}),
		...options.attributes,
	};
	const attributeHtml = serializeAttributes(attributes);
	const classes = [
		'dosing-result-card',
		'dosing-result-card--substance',
		asText(options.className),
		options.favourite ? 'is-favourite' : '',
		options.selected ? 'is-selected' : '',
	].filter(Boolean).join(' ');
	const badge = options.badge?.label
		? `<span class="dosing-result-card__micro-badge"${options.badge.title ? ` title="${escapeHtml(options.badge.title)}"` : ''}>${escapeHtml(options.badge.label)}</span>`
		: '';
	const leadingTag = asText(options.leadingTag);
	const categoryMeta = categoryTags.length || leadingTag
		? `<span class="dosing-result-card__meta-tags" aria-label="${leadingTag ? 'Tags' : 'Categories'}">${leadingTag ? `<span class="dosing-result-card__meta-tag" style="--tag-color:var(--fracton-text-muted)">${escapeHtml(leadingTag)}</span>` : ''}${categoryTags.map((tag) => `<span class="dosing-result-card__meta-tag" style="--tag-color:${escapeHtml(tag.accent)}">${escapeHtml(tag.label)}</span>`).join('')}</span>`
		: '';
	const metaClass = categoryTags.length ? 'dosing-result-card__meta dosing-result-card__meta--category-summary' : 'dosing-result-card__meta';

	return `<${element} class="${escapeHtml(classes)}" ${attributeHtml} style="--result-card-accent:${escapeHtml(category.accent)}">
		<span class="dosing-result-card__icon" aria-hidden="true">${renderSubstanceIconSvg(substanceSlugFromHref(href), category)}</span>
		<span class="dosing-result-card__body">
			<span class="dosing-result-card__title-row"><span class="dosing-result-card__title">${escapeHtml(options.title)}</span>${favouriteStarSvg}${badge}</span>
			${categoryMeta}${meta ? `<span class="${metaClass}">${escapeHtml(meta)}</span>` : ''}
		</span>
		${chevronSvg}
	</${element}>`;
};

export const renderCombinationResultCard = (options: CombinationResultCardOptions) => {
	const favouriteKey = asText(options.favouriteKey) || combinationPairKeyFromHref(options.href);
	const rawBadges = Array.isArray(options.badges) && options.badges.length ? options.badges : (options.sources || []);
	const badges = rawBadges
		.map((badge) => typeof badge === 'string' ? { label: asText(badge), tone: badgeTone('', badge), title: '', key: '' } : {
			label: asText(badge?.label),
			tone: badgeTone(badge?.tone, badge?.label),
			title: asText(badge?.title),
			// Two sources can share a rating ("Low Risk"); a key keeps both next to their source badge.
			key: asText(badge?.key),
		})
		.filter((badge, index, list) => badge.label && list.findIndex((candidate) => (candidate.key || candidate.label.toLowerCase()) === (badge.key || badge.label.toLowerCase())) === index);
	const attributes = serializeAttributes({
		href: options.href,
		...(favouriteKey ? { 'data-favourite-kind': 'combination', 'data-favourite-key': favouriteKey } : {}),
		...options.attributes,
	});
	const classes = ['dosing-result-card', 'dosing-result-card--combination', asText(options.className), options.favourite ? 'is-favourite' : ''].filter(Boolean).join(' ');
	const badgeHtml = badges.length
		? `<span class="dosing-result-card__badges">${badges.map((badge) => `<span class="dosing-result-card__source dosing-result-card__source--${badge.tone}"${badge.title ? ` title="${escapeHtml(badge.title)}"` : ''}>${escapeHtml(badge.label)}</span>`).join('')}</span>`
		: '';

	return `<a class="${escapeHtml(classes)}" ${attributes}>
		<span class="dosing-result-card__icon dosing-result-card__icon--combination" aria-hidden="true">${combinationIconSvg}</span>
		<span class="dosing-result-card__body">
			<span class="dosing-result-card__title-row"><span class="dosing-result-card__title">${escapeHtml(options.title)}</span>${favouriteStarSvg}</span>
			${badgeHtml}
		</span>
		${chevronSvg}
	</a>`;
};

export const syncResultCardFavourites = (root: ParentNode = document) => {
	if (typeof window === 'undefined') return;
	const favourites = readFavourites();
	const substanceKeys = new Set(favourites.map((item) => substanceSlugFromHref(item?.url)).filter(Boolean));
	const combinationKeys = new Set(favourites.map((item) => combinationPairKeyFromHref(item?.url)).filter(Boolean));
	root.querySelectorAll<HTMLElement>('[data-favourite-kind][data-favourite-key]').forEach((card) => {
		const key = asText(card.dataset.favouriteKey).toLowerCase();
		const active = card.dataset.favouriteKind === 'combination' ? combinationKeys.has(key) : substanceKeys.has(key);
		card.classList.toggle('is-favourite', active);
	});
};

export const dosingSearch = {
	normalize: normalizeSearchText,
	compact: compactSearchText,
	scoreItem: scoreSearchItem,
	rankItems: rankSearchItems,
	rankSubstanceItems: rankSubstanceSearchItems,
	getSubstanceCategoryIcon,
	renderCategoryIconSvg,
	renderSubstanceResultCard,
	renderCombinationResultCard,
	combinationPairKeyFromHref,
	syncResultCardFavourites,
};

export const installDosingSearch = () => {
	if (!window.dosingSearch) window.dosingSearch = dosingSearch;
	const globalWindow = window as Window & { __dosingResultCardsBound?: boolean };
	if (globalWindow.__dosingResultCardsBound) return;
	globalWindow.__dosingResultCardsBound = true;
	const sync = () => window.dosingSearch?.syncResultCardFavourites(document);
	document.addEventListener('astro:page-load', sync);
	window.addEventListener('dosing:favourites-changed', sync);
	window.addEventListener('storage', (event) => {
		if (event.key === FAVOURITES_KEY) sync();
	});
	queueMicrotask(sync);
};
