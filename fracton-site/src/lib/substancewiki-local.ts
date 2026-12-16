import { readDurableJson, removeDurableValue, writeDurableJson, type DurableStorageBackend } from './storage/durable-store.js';
import { compareSourceSnapshots } from './source-diff.mjs';

export const SUBSTANCEWIKI_SNAPSHOT_KEY = 'dosing.substancewiki.snapshot.v1';
export const SUBSTANCEWIKI_SNAPSHOT_META_KEY = 'dosing.substancewiki.snapshot.meta.v1';
export const SUBSTANCEWIKI_REFRESH_EVENT = 'dosing:substancewiki-data-changed';

const BUNDLED_URL = '/substancewiki-profiles.json';

type AnyRecord = Record<string, any>;

/** SubstanceWiki sends no CORS headers, so refreshes go through Fracton's own gateway. */
const gatewayBase = () => {
	const host = window.location.hostname;
	const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
	const w = window as typeof window & { Capacitor?: { isNativePlatform?: () => boolean }; __TAURI_INTERNALS__?: unknown };
	const isNative = Boolean(w.Capacitor?.isNativePlatform?.() || w.__TAURI_INTERNALS__ || window.location.protocol === 'tauri:');
	return isNative && !isLocal ? 'https://fracton.me' : '';
};

const emptyIndex = () => ({ entries: {}, attribution: '', license: '', fetchedAt: '' });

const snapshotMeta = (snapshot: AnyRecord, backend?: DurableStorageBackend) => ({
	fetchedAt: typeof snapshot?.fetchedAt === 'string' ? snapshot.fetchedAt : '',
	releaseId: typeof snapshot?.releaseId === 'string' ? snapshot.releaseId : '',
	releaseGeneratedAt: typeof snapshot?.releaseGeneratedAt === 'string' ? snapshot.releaseGeneratedAt : '',
	entryCount: Object.keys((snapshot?.entries || {}) as AnyRecord).length,
	storage: backend || 'indexeddb',
});

export const loadBundledIndex = async () => {
	const response = await fetch(BUNDLED_URL, { headers: { Accept: 'application/json' } });
	if (!response.ok) throw new Error(`Failed to load bundled SubstanceWiki data (${response.status})`);
	return response.json();
};

/** A refreshed copy on this device wins over the one that came with the app. */
export const loadIndex = async () => {
	const stored = await readDurableJson<AnyRecord>(SUBSTANCEWIKI_SNAPSHOT_KEY);
	if (stored?.entries) return stored;
	return loadBundledIndex();
};

export const getSnapshotMeta = async () => {
	const storedMeta = await readDurableJson<AnyRecord>(SUBSTANCEWIKI_SNAPSHOT_META_KEY);
	if (storedMeta) return storedMeta;
	const stored = await readDurableJson<AnyRecord>(SUBSTANCEWIKI_SNAPSHOT_KEY);
	return stored?.entries ? snapshotMeta(stored) : null;
};

/** Keep each profile on the page it is already linked to; a new profile keys by its own slug. */
const mapOntoIndex = (release: AnyRecord, previous: AnyRecord) => {
	const known = (previous?.entries || {}) as AnyRecord;
	const entries: AnyRecord = {};
	for (const profile of Array.isArray(release?.substances) ? release.substances : []) {
		if (!profile?.slug) continue;
		const before = known[profile.slug];
		entries[profile.slug] = {
			...profile,
			title: before?.title || profile.name,
			siteSlug: before?.siteSlug || profile.slug,
		};
	}
	return {
		schemaVersion: 1,
		attribution: release?.attribution || previous?.attribution || '',
		license: release?.license || previous?.license || '',
		fetchedAt: new Date().toISOString(),
		releaseId: release?.releaseId || '',
		releaseGeneratedAt: release?.releaseGeneratedAt || '',
		entries,
	};
};

export const refreshSnapshot = async () => {
	const previous = await loadIndex().catch(emptyIndex);
	const response = await fetch(`${gatewayBase()}/api/substancewiki-profiles`, { headers: { Accept: 'application/json' } });
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error || `Fracton's server answered ${response.status}`);
	}
	const snapshot = mapOntoIndex(await response.json(), previous);
	if (Object.keys(snapshot.entries).length < 100) {
		throw new Error('SubstanceWiki returned an incomplete substance list. The existing data was kept.');
	}
	const diff = compareSourceSnapshots(previous, snapshot, 'substancewiki');
	const result = await writeDurableJson(SUBSTANCEWIKI_SNAPSHOT_KEY, snapshot);
	await writeDurableJson(SUBSTANCEWIKI_SNAPSHOT_META_KEY, snapshotMeta(snapshot, result.backend));
	window.dispatchEvent(new CustomEvent(SUBSTANCEWIKI_REFRESH_EVENT));
	return { snapshot, diff };
};

export const resetSnapshot = async () => {
	await removeDurableValue(SUBSTANCEWIKI_SNAPSHOT_KEY);
	await removeDurableValue(SUBSTANCEWIKI_SNAPSHOT_META_KEY);
	window.dispatchEvent(new CustomEvent(SUBSTANCEWIKI_REFRESH_EVENT));
	return loadBundledIndex();
};

export const substanceWikiLocal = {
	loadIndex,
	getSnapshotMeta,
	refreshSnapshot,
	resetSnapshot,
};
