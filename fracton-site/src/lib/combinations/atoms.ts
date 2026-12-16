export interface CombinationAtom {
	id: string;
	title: string;
	class: unknown;
	tags: string[];
	pwSlug: string;
	tripSitSlug?: string;
	isPwOnly: boolean;
	href: string;
	aliases: string[];
	[key: string]: unknown;
}

type UnknownRecord = Record<string, any>;

const getSiteSlug = (item: UnknownRecord): string => {
	const match = String(item?.href || '').match(/\/substances\/([^/]+)\//);
	return match?.[1] || '';
};

export const siteItemToAtom = (item: UnknownRecord): CombinationAtom => ({
	id: getSiteSlug(item),
	title: String(item?.title || ''),
	class: item?.class || item?.classes || '',
	tags: Array.isArray(item?.tags) ? item.tags.map(String) : [],
	pwSlug: String(item?.pwSlug || ''),
	tripSitSlug: String(item?.tripSitSlug || ''),
	isPwOnly: false,
	href: String(item?.href || ''),
	aliases: Array.isArray(item?.aliases) ? item.aliases.map(String) : [],
});

export const pwItemToAtom = (entry: UnknownRecord): CombinationAtom => ({
	id: `pw:${String(entry?.pwSlug || '')}`,
	title: String(entry?.title || ''),
	class: entry?.class || entry?.classes || '',
	tags: Array.isArray(entry?.tags) ? entry.tags.map(String) : [],
	pwSlug: String(entry?.pwSlug || ''),
	isPwOnly: true,
	href: '',
	aliases: Array.isArray(entry?.commonNames) ? entry.commonNames.map((name: unknown) => String(name).toLowerCase()) : [],
});

export const buildCombinationAtoms = (
	searchItems: UnknownRecord[] = [],
	pwData: UnknownRecord = {},
	adapters: {
		site?: (item: UnknownRecord) => CombinationAtom;
		pw?: (entry: UnknownRecord) => CombinationAtom;
	} = {},
): CombinationAtom[] => {
	const mapSite = adapters.site || siteItemToAtom;
	const mapPw = adapters.pw || pwItemToAtom;
	const atoms = searchItems.map(mapSite).filter((atom) => atom.id);
	const siteSlugsWithPw = new Set(searchItems.map((item) => item?.pwSlug).filter(Boolean));
	const entries = pwData?.entries && typeof pwData.entries === 'object' ? pwData.entries : {};
	for (const entry of Object.values(entries) as UnknownRecord[]) {
		if (!entry || entry.origin !== 'pw-only' || siteSlugsWithPw.has(entry.pwSlug)) continue;
		atoms.push(mapPw(entry));
	}
	return atoms;
};

// Reuse the list for the same data so the engine caches keep working.
const builtCache = new WeakMap<object, { pw: unknown; atoms: CombinationAtom[] }>();
const buildCachedCombinationAtoms = (searchItems: UnknownRecord[] = [], pwData: UnknownRecord = {}): CombinationAtom[] => {
	if (!Array.isArray(searchItems)) return buildCombinationAtoms(searchItems, pwData);
	const cached = builtCache.get(searchItems);
	if (cached && cached.pw === pwData) return cached.atoms;
	const atoms = buildCombinationAtoms(searchItems, pwData);
	builtCache.set(searchItems, { pw: pwData, atoms });
	return atoms;
};

export const combinationAtoms = { siteItemToAtom, pwItemToAtom, build: buildCachedCombinationAtoms };

