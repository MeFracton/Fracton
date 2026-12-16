import { pwLocal } from '../pw-local';
import { tripSitLocal } from '../tripsit-local';

type AnyRecord = Record<string, any>;

export type CombinationDataBundle = {
	search: AnyRecord[];
	pw: AnyRecord;
	tripSit: AnyRecord;
};

type PairCacheEntry = {
	pairs: AnyRecord[];
	complete: boolean;
};

const fetchJson = async <T>(url: string, fallback: T): Promise<T> => {
	try {
		const response = await fetch(url);
		if (!response.ok) throw new Error(`Failed to load ${url} (${response.status})`);
		return await response.json() as T;
	} catch {
		return fallback;
	}
};

let bundlePromise: Promise<CombinationDataBundle> | null = null;
const pairCache = new Map<string, PairCacheEntry>();

const load = () => {
	if (!bundlePromise) {
		bundlePromise = Promise.all([
			fetchJson<AnyRecord[]>('/substance-search.json', []),
			pwLocal.loadInteractionIndex('/psychonautwiki-interactions.json').catch(() => ({ entries: {} })),
			tripSitLocal.loadCombinationIndex('/tripsit-combinations.json').catch(() => ({ entries: {}, combos: {}, comboDefinitions: [] })),
		]).then(([search, pw, tripSit]) => ({
			search,
			pw,
			tripSit,
		}));
	}
	return bundlePromise;
};

const clearPairCache = () => pairCache.clear();

const clear = () => {
	bundlePromise = null;
	clearPairCache();
};

const getPairCache = (key: string) => pairCache.get(key) || null;

const setPairCache = (key: string, pairs: AnyRecord[], complete: boolean) => {
	pairCache.set(key, { pairs, complete });
};

export const combinationData = {
	load,
	clear,
	clearPairCache,
	getPairCache,
	setPairCache,
};
