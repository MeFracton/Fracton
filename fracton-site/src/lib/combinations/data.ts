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

const retry = async <T>(read: () => Promise<T>): Promise<T> => {
	try { return await read(); } catch {
		await new Promise((resolve) => setTimeout(resolve, 500));
		return read();
	}
};

const loadSearch = () => retry(async () => {
	const response = await fetch('/substance-search.json');
	if (!response.ok) throw new Error('Substance list unavailable');
	const items = await response.json();
	if (!Array.isArray(items) || !items.length) throw new Error('Invalid substance list');
	return items;
});

const loadSource = (name: string, read: () => Promise<AnyRecord>): Promise<AnyRecord> => retry(async () => {
	const data = await read();
	const entries = Object.values(data?.entries || {}) as AnyRecord[];
	const hasInteractions = name === 'TripSit'
		? Object.keys(data?.combos || {}).length > 0
		: entries.some((entry) => Object.keys(entry?.interactions || {}).length > 0);
	if (!entries.length || !hasInteractions) {
		throw new Error('Missing interaction data');
	}
	return data;
}).catch(() => ({ entries: {}, combos: {}, unavailable: name }));

let bundlePromise: Promise<CombinationDataBundle> | null = null;
const pairCache = new Map<string, PairCacheEntry>();

const load = (): Promise<CombinationDataBundle> => {
	if (bundlePromise) return bundlePromise;
	const pending = Promise.all([
		loadSearch(),
		loadSource('PsychonautWiki', () => pwLocal.loadInteractionIndex()),
		loadSource('TripSit', () => tripSitLocal.loadCombinationIndex()),
	]).then(([search, pw, tripSit]) => ({ search, pw, tripSit }));
	bundlePromise = pending;
	// Never pin a failed request or partial ratings in the shared caches.
	const discard = () => { if (bundlePromise === pending) clear(); };
	void pending.then(({ pw, tripSit }) => {
		if (pw.unavailable || tripSit.unavailable) discard();
	}, discard);
	return pending;
};

const offerRetry = (container: HTMLElement, reload: () => void) => {
	container.querySelector('[data-combination-retry]')?.remove();
	const button = document.createElement('button');
	button.type = 'button';
	button.textContent = 'Retry interaction data';
	button.dataset.combinationRetry = '';
	button.addEventListener('click', () => { button.disabled = true; reload(); }, { once: true });
	container.append(button);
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
	offerRetry,
	clear,
	clearPairCache,
	getPairCache,
	setPairCache,
};
