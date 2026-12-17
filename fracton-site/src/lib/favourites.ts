import { readStorageJson, writeStorageJson } from './client/storage';

export const FAVOURITES_KEY = 'dosing.favourites.v1';
export const RECENT_SUBSTANCES_KEY = 'dosing.recentSubstances.v1';
export const RECENT_SUBSTANCES_LIMIT = 12;

export interface FavouriteItem {
	url: string;
	title: string;
	tags?: string[];
	tagline?: string;
	[key: string]: unknown;
}

export interface RecentSubstance {
	href: string;
	title: string;
	viewedAt: string;
}

const validFavourite = (item: unknown): item is FavouriteItem => Boolean(
	item && typeof item === 'object'
	&& typeof (item as FavouriteItem).url === 'string' && (item as FavouriteItem).url
	&& typeof (item as FavouriteItem).title === 'string' && (item as FavouriteItem).title,
);

export const readFavourites = (): FavouriteItem[] => {
	const parsed = readStorageJson<unknown>(FAVOURITES_KEY, []);
	return Array.isArray(parsed) ? parsed.filter(validFavourite) : [];
};

export const writeFavourites = (items: FavouriteItem[]): void => {
	writeStorageJson(FAVOURITES_KEY, items.filter(validFavourite));
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dosing:favourites-changed'));
};

export const isFavourite = (url: string): boolean => readFavourites().some((item) => item.url === url);

export const toggleFavourite = (item: FavouriteItem): boolean => {
	const list = readFavourites();
	const index = list.findIndex((entry) => entry.url === item.url);
	if (index >= 0) list.splice(index, 1);
	else list.push(item);
	writeFavourites(list);
	return index < 0;
};

export const removeFavourite = (url: string): void => {
	writeFavourites(readFavourites().filter((item) => item.url !== url));
};

export const insertFavouriteAt = (items: FavouriteItem[], index: number, item: FavouriteItem): FavouriteItem[] => {
	const next = items.slice();
	next.splice(Math.max(0, Math.min(index, next.length)), 0, item);
	return next;
};

export const normalizeFavouriteHref = (href: unknown): string => {
	const repaired = String(href ?? '').replace(/index\.html\s+([?#]?[a-z][a-z0-9_-]*=)/i, (_match, start: string) => (
		`index.html${start.startsWith('?') || start.startsWith('#') ? start : `?${start}`}`
	));
	const comboMatch = repaired.match(/^\/combinations\/pair\/?(?:index\.html)?\?(.+)$/i);
	if (comboMatch) return `/combinations/pair/index.html?${comboMatch[1]}`;
	try {
		const origin = typeof window !== 'undefined' ? window.location.origin : 'https://fracton.me';
		const url = new URL(repaired, origin);
		const pathname = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
		return `${pathname}${url.search}${url.hash}`;
	} catch {
		return repaired;
	}
};

const favouriteButtons = new WeakSet<HTMLButtonElement>();

const itemFromButton = (button: HTMLButtonElement): FavouriteItem | null => {
	const url = button.dataset.favouriteUrl || '';
	const title = button.dataset.favouriteTitle || '';
	if (!url || !title) return null;
	let tags: string[] = [];
	try {
		const parsed = JSON.parse(button.dataset.favouriteTags || '[]');
		if (Array.isArray(parsed)) tags = parsed.map(String);
	} catch {
		// Invalid optional tags should not prevent favouriting.
	}
	return { url, title, tags, tagline: button.dataset.favouriteTagline || '' };
};

export const syncFavouriteButton = (button: HTMLButtonElement): void => {
	const item = itemFromButton(button);
	if (!item) return;
	const active = isFavourite(item.url);
	button.classList.toggle('is-active', active);
	button.setAttribute('aria-pressed', String(active));
	button.setAttribute('aria-label', active ? `Remove ${item.title} from favourites` : `Add ${item.title} to favourites`);
	button.setAttribute('title', active ? 'Remove from favourites' : 'Add to favourites');
};

export const bindFavouriteToggles = (
	root: ParentNode = document,
	selector = '[data-favourite-toggle], [data-combo-favourite]',
): void => {
	root.querySelectorAll(selector).forEach((node) => {
		if (!(node instanceof HTMLButtonElement)) return;
		if (!favouriteButtons.has(node)) {
			favouriteButtons.add(node);
			node.dataset.favouriteBound = 'true';
			node.addEventListener('click', () => {
				const item = itemFromButton(node);
				if (!item) return;
				toggleFavourite(item);
				syncFavouriteButton(node);
			});
		}
		syncFavouriteButton(node);
	});
};

export const syncFavouriteToggles = (root: ParentNode = document): void => {
	root.querySelectorAll('[data-favourite-toggle], [data-combo-favourite]').forEach((node) => {
		if (node instanceof HTMLButtonElement) syncFavouriteButton(node);
	});
};

export const readRecentSubstances = (): RecentSubstance[] => {
	const parsed = readStorageJson<unknown>(RECENT_SUBSTANCES_KEY, []);
	return Array.isArray(parsed)
		? parsed.filter((item): item is RecentSubstance => Boolean(
			item && typeof item === 'object' && (item as RecentSubstance).href && (item as RecentSubstance).title
			// Older builds recorded the 404 page at /substances/typo/ as a visit.
			&& (item as RecentSubstance).title !== 'Page not found',
		))
		: [];
};

export const recordRecentSubstance = (href: string, title: string): void => {
	if (!href || !title) return;
	const next = [
		{ href, title, viewedAt: new Date().toISOString() },
		...readRecentSubstances().filter((item) => item.href !== href),
	].slice(0, RECENT_SUBSTANCES_LIMIT);
	writeStorageJson(RECENT_SUBSTANCES_KEY, next);
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dosing:recent-substances-changed'));
};

export const recordRecentFromFavouriteButton = (root: ParentNode = document): void => {
	const button = root.querySelector('[data-favourite-toggle]');
	if (!(button instanceof HTMLButtonElement)) return;
	recordRecentSubstance(button.dataset.favouriteUrl || '', button.dataset.favouriteTitle || '');
};

export const favourites = {
	key: FAVOURITES_KEY,
	read: readFavourites,
	write: writeFavourites,
	isFavourite,
	toggle: toggleFavourite,
	remove: removeFavourite,
	insertAt: insertFavouriteAt,
	normalizeHref: normalizeFavouriteHref,
	bindToggles: bindFavouriteToggles,
	syncToggles: syncFavouriteToggles,
};

export const recentSubstances = {
	key: RECENT_SUBSTANCES_KEY,
	limit: RECENT_SUBSTANCES_LIMIT,
	read: readRecentSubstances,
	record: recordRecentSubstance,
	recordFromFavouriteButton: recordRecentFromFavouriteButton,
};
