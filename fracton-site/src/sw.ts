/// <reference lib="webworker" />

export {};

const worker = globalThis as unknown as ServiceWorkerGlobalScope & {
	__WB_MANIFEST: Array<{ url: string; revision?: string | null }>;
};

type BuildAsset = { url: string; revision?: string | null };

declare global {
	interface Window {
		__WB_MANIFEST: BuildAsset[];
	}
}

const APP_CACHE_PREFIX = 'fracton-app-';
// Few parallel downloads at low priority, so storing the offline copy never
// competes with the pages the person is opening on a slow host.
const INSTALL_CONCURRENCY = 3;

const isLiveSampleAsset = (url: string) =>
	url.startsWith('live-samples/')
	|| url === 'api/live-samples'
	|| url.startsWith('api/live-sample-')
	|| url.startsWith('api/live-samples/')
	|| url.startsWith('live-sample-');

// Live sample reports, images, PDFs, and generated sample metadata are always
// fetched from the live gateway. They are the multi-gigabyte part of the build
// and must never enter the installed application's Cache Storage.
// Workbox's injectManifest integration requires this exact token. Event APIs
// use the typed `worker` alias above so the shared DOM/worker type libraries do
// not disagree about the global `self` declaration.
const isDesktopAsset = (url: string) => /(?:^|\/)desktop-v2(?:[.-])/.test(url);
// The desktop React UI is optional; phones never download it.
const appAssets = self.__WB_MANIFEST.filter(({ url }) => !isLiveSampleAsset(url));
const buildAssets = appAssets.filter(({ url }) => !isDesktopAsset(url));
const desktopAssets = appAssets.filter(({ url }) => isDesktopAsset(url));

const fingerprintBuild = (assets: BuildAsset[]) => {
	let hash = 0x811c9dc5;
	for (const { url, revision } of assets) {
		const value = `${url}:${revision || ''}\n`;
		for (let index = 0; index < value.length; index += 1) {
			hash ^= value.charCodeAt(index);
			hash = Math.imul(hash, 0x01000193);
		}
	}
	return (hash >>> 0).toString(16).padStart(8, '0');
};

const APP_CACHE_NAME = `${APP_CACHE_PREFIX}${fingerprintBuild(buildAssets)}`;
const DESKTOP_CACHE_PREFIX = 'fracton-desktop-';
const DESKTOP_CACHE_NAME = `${DESKTOP_CACHE_PREFIX}${fingerprintBuild(appAssets)}`;
let desktopInstallation: Promise<void> | undefined;
let desktopRequested = false;

// Only desktop clients request this; install every desktop chunk for offline use.
const installDesktopBuild = () => desktopInstallation ??= (async () => {
 const cache = await caches.open(DESKTOP_CACHE_NAME);
 for (let offset = 0; offset < desktopAssets.length; offset += INSTALL_CONCURRENCY) {
  await Promise.all(desktopAssets.slice(offset, offset + INSTALL_CONCURRENCY)
   .map(asset => cacheBuildAsset(cache, asset)));
 }
 await cache.put(COMPLETE_MARKER, new Response('1'));
})().catch(error => { desktopInstallation = undefined; throw error; });

const broadcastInstallState = async (
	state: 'installing' | 'ready' | 'failed',
	completed: number,
	error?: string,
) => {
	const windows = await worker.clients.matchAll({ includeUncontrolled: true, type: 'window' });
	for (const client of windows) {
		client.postMessage({
			type: 'FRACTON_INSTALL_STATE',
			state,
			completed,
			total: buildAssets.length,
			error,
		});
	}
};

const REVISION_HEADER = 'x-fracton-revision';

// An unchanged file from the previous offline copy, so an update only downloads what changed.
const matchPreviousCopy = async (href: string, revision?: string | null) => {
	for (const cacheName of await caches.keys()) {
		if (cacheName === APP_CACHE_NAME || cacheName === DESKTOP_CACHE_NAME) continue;
		if (!cacheName.startsWith(APP_CACHE_PREFIX) && !cacheName.startsWith(DESKTOP_CACHE_PREFIX)) continue;
		const response = await (await caches.open(cacheName)).match(href);
		// Hashed build files have no revision: the name itself changes with the content.
		if (response && (revision ? response.headers.get(REVISION_HEADER) === revision : true)) return response;
	}
	return undefined;
};

const cacheBuildAsset = async (cache: Cache, { url, revision }: BuildAsset) => {
	// The manifest uses relative paths, except the root route "/". Don't turn it into "//".
	const canonicalUrl = new URL(url.startsWith('/') ? url : `/${url}`, worker.location.origin);
	if (await cache.match(canonicalUrl.href)) return;
	const previous = await matchPreviousCopy(canonicalUrl.href, revision);
	if (previous) {
		await cache.put(canonicalUrl.href, previous);
		return;
	}

	const downloadUrl = new URL(canonicalUrl.href);
	if (revision) downloadUrl.searchParams.set('__fracton_revision', revision);
	const response = await fetch(downloadUrl, { cache: 'no-store', priority: 'low' } as RequestInit);
	if (!response.ok) throw new Error(`Could not install ${url}: HTTP ${response.status}`);
	const headers = new Headers(response.headers);
	if (revision) headers.set(REVISION_HEADER, revision);
	await cache.put(canonicalUrl.href, new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	}));
};

const installCompleteBuild = async () => {
	const cache = await caches.open(APP_CACHE_NAME);
	let completed = 0;
	await broadcastInstallState('installing', completed);

	try {
		for (let offset = 0; offset < buildAssets.length; offset += INSTALL_CONCURRENCY) {
			const batch = buildAssets.slice(offset, offset + INSTALL_CONCURRENCY);
			await Promise.all(batch.map((asset) => cacheBuildAsset(cache, asset)));
			completed += batch.length;
			await broadcastInstallState('installing', completed);
		}
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		await broadcastInstallState('failed', completed, message);
		throw error;
	}
};

// True when this browser has used the desktop layout before.
const hadDesktopInstall = async () =>
	(await caches.keys()).some((cacheName) => cacheName.startsWith(DESKTOP_CACHE_PREFIX));

const COMPLETE_MARKER = new URL('/__fracton-offline-complete', worker.location.origin).href;

const removeOldCaches = async () => {
	const cacheNames = await caches.keys();
	await Promise.all(cacheNames.map((cacheName) => {
		if (cacheName.startsWith(DESKTOP_CACHE_PREFIX)) {
			return cacheName !== DESKTOP_CACHE_NAME ? caches.delete(cacheName) : Promise.resolve(false);
		}
		const isOldFractonCache = cacheName.startsWith(APP_CACHE_PREFIX)
			|| cacheName.startsWith('fracton-reference-')
			|| cacheName.startsWith('workbox-precache-');
		return isOldFractonCache && cacheName !== APP_CACHE_NAME ? caches.delete(cacheName) : Promise.resolve(false);
	}));
};

const cacheComplete = async (name: string) => (await caches.has(name))
	&& Boolean(await (await caches.open(name)).match(COMPLETE_MARKER));
const offlineCopyComplete = async () => (await cacheComplete(APP_CACHE_NAME))
	&& (!(desktopRequested || await hadDesktopInstall()) || await cacheComplete(DESKTOP_CACHE_NAME));

// Downloads the offline copy, then drops the previous one once active.
// Already stored files are skipped, so it resumes after a restart.
const storeOfflineCopy = async ({ pruneOld = true } = {}) => {
	await installCompleteBuild();
	try {
		if (desktopRequested || await hadDesktopInstall()) await installDesktopBuild();
		await (await caches.open(APP_CACHE_NAME)).put(COMPLETE_MARKER, new Response('1'));
	} catch (error) {
		await broadcastInstallState('failed', buildAssets.length, String(error));
		throw error;
	}
	await broadcastInstallState('ready', buildAssets.length);
	if (pruneOld) await removeOldCaches();
};

let backgroundStore: Promise<void> | undefined;
let offlineReady = false;
const storeOfflineCopyInBackground = () => {
	backgroundStore ??= offlineCopyComplete()
		.then((complete) => (complete ? undefined : storeOfflineCopy()))
		.then(() => { offlineReady = true; })
		.catch(() => { offlineReady = false; })
		.finally(() => { backgroundStore = undefined; });
	return backgroundStore;
};

// The offline copy belongs to installed apps only: they ask for it once and
// this flag keeps it current after that. A browser tab never asks, so it
// downloads nothing beyond the pages it opens.
const OFFLINE_FLAG_CACHE = 'fracton-offline-requested';
let offlineRequested = false;
const keepOfflineCopyCurrent = () => {
	if (offlineReady) return;
	if (offlineRequested) {
		void storeOfflineCopyInBackground();
		return;
	}
	void caches.has(OFFLINE_FLAG_CACHE).then((requested) => {
		offlineRequested = requested;
		if (requested) void storeOfflineCopyInBackground();
	});
};

// Earlier versions stored the full offline copy in every browser tab too.
const removeUnrequestedOfflineCopies = async () => {
	if (await caches.has(OFFLINE_FLAG_CACHE)) return;
	const cacheNames = await caches.keys();
	await Promise.all(cacheNames
		.filter((cacheName) => cacheName.startsWith(APP_CACHE_PREFIX)
			|| cacheName.startsWith(DESKTOP_CACHE_PREFIX)
			|| cacheName.startsWith('fracton-reference-')
			|| cacheName.startsWith('workbox-precache-'))
		.map((cacheName) => caches.delete(cacheName)));
};

// Browser tabs have no offline copy, so activate immediately without downloading.
// Installed apps already have OFFLINE_FLAG_CACHE: download the updated build in the
// background during install without deleting the active build's cache, then wait so
// an open app can prompt before reloading (and a closed app opens directly on the new build).
worker.addEventListener('install', (event) => {
	event.waitUntil((async () => {
		const hasOffline = await caches.has(OFFLINE_FLAG_CACHE);
		if (!hasOffline) {
			await worker.skipWaiting();
			return;
		}
		offlineRequested = true;
		if (!(await offlineCopyComplete())) {
			await storeOfflineCopy({ pruneOld: false });
		}
		offlineReady = true;
	})());
});

worker.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		await worker.clients.claim();
		await removeUnrequestedOfflineCopies();
		if (await caches.has(OFFLINE_FLAG_CACHE) && await offlineCopyComplete()) {
			offlineReady = true;
			await removeOldCaches();
		}
	})());
	keepOfflineCopyCurrent();
});

const isLiveSampleRequest = (url: URL) =>
	url.pathname.startsWith('/live-samples/')
	|| url.pathname === '/api/live-samples'
	|| url.pathname.startsWith('/api/live-sample-')
	|| url.pathname.startsWith('/api/live-samples/')
	|| url.pathname.startsWith('/live-sample-');

const cacheCandidates = (requestUrl: string) => {
	const url = new URL(requestUrl);
	// Cached entries have no query strings; stripping the query lets the lookup hit the cache index directly.
	url.search = '';
	url.hash = '';
	const candidates = [url.href];
	const pathname = url.pathname;

	if (pathname.endsWith('/')) {
		candidates.push(new URL(`${pathname}index.html`, url.origin).href);
		if (pathname !== '/') candidates.push(new URL(pathname.slice(0, -1), url.origin).href);
	} else if (!pathname.split('/').at(-1)?.includes('.')) {
		candidates.push(new URL(`${pathname}/`, url.origin).href);
		candidates.push(new URL(`${pathname}/index.html`, url.origin).href);
		candidates.push(new URL(`${pathname}.html`, url.origin).href);
	}

	return [...new Set(candidates)];
};

// Opening a cache creates it, so look it up only when it already exists.
const matchInCache = async (cacheName: string, requestUrl: string) => {
	if (!(await caches.has(cacheName))) return undefined;
	const cache = await caches.open(cacheName);
	for (const candidate of cacheCandidates(requestUrl)) {
		const response = await cache.match(candidate);
		if (response) return response;
	}
	return undefined;
};

const matchInstalledAsset = async (requestUrl: string) => {
	if (isDesktopAsset(new URL(requestUrl).pathname)) {
		const response = await matchInCache(DESKTOP_CACHE_NAME, requestUrl);
		if (response) return response;
	}
	const response = await matchInCache(APP_CACHE_NAME, requestUrl);
	if (response) return response;
	for (const candidate of cacheCandidates(requestUrl)) {
		const older = await caches.match(candidate);
		if (older) return older;
	}
	return undefined;
};

// Only the copy stored for this exact build, so an update never serves older pages.
const matchCurrentBuild = (requestUrl: string) => matchInCache(APP_CACHE_NAME, requestUrl);

// Build files with a content hash in the name never change, so the stored copy is always right.
const isHashedAsset = (url: URL) => url.pathname.startsWith('/_astro/');

worker.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);

	// Samples are network-only and never fall back to the app cache.
	if (url.origin === worker.location.origin && isLiveSampleRequest(url)) {
		event.respondWith(fetch(request));
		return;
	}
	if (url.origin !== worker.location.origin) return;
	// Let the browser stream and seek the optional landing-page video directly.
	if (url.pathname.startsWith('/videos/')) return;

	// Keep storing the offline copy if the browser stopped the worker halfway.
	keepOfflineCopyCurrent();

	event.respondWith((async () => {
		if (!isHashedAsset(url)) {
			// Installed app: this build's stored pages and data open instantly.
			const stored = await matchCurrentBuild(request.url);
			if (stored) return stored;
			try {
				// Browser tabs use the normal HTTP cache; a reload still revalidates.
				const response = await fetch(request);
				if (response.ok || request.mode !== 'navigate') return response;
			} catch {
				// Offline: fall through to the stored copy.
			}
		}

		const installed = await matchInstalledAsset(request.url);
		if (installed) return installed;

		try {
			const response = await fetch(request);
			if (response.ok && offlineRequested && isDesktopAsset(url.pathname)) {
				const cache = await caches.open(DESKTOP_CACHE_NAME);
				await cache.put(request, response.clone());
			}
			return response;
		} catch (error) {
			if (request.mode !== 'navigate') throw error;
			return await matchInstalledAsset(new URL('/substances/', worker.location.origin).href)
				|| await matchInstalledAsset(new URL('/', worker.location.origin).href)
				|| new Response('Fracton is offline.', { status: 503 });
		}
	})());
});

worker.addEventListener('message', (event) => {
	if (event.data?.type === 'FRACTON_INSTALL_DESKTOP') {
		desktopRequested = true;
		event.waitUntil(installDesktopBuild().then(() => {
			event.ports[0]?.postMessage({ ready: true });
		}).catch(() => {
			event.ports[0]?.postMessage({ ready: false });
		}));
	}
	if (event.data?.type === 'FRACTON_STORE_OFFLINE') {
		if (event.data.desktop) desktopRequested = true;
		// Check the markers again in case a desktop install joined an existing download.
		event.waitUntil((async () => {
			await caches.open(OFFLINE_FLAG_CACHE);
			offlineRequested = true;
			if (!await offlineCopyComplete()) await storeOfflineCopyInBackground();
			event.ports[0]?.postMessage({ complete: await offlineCopyComplete() });
		})());
	}
	if (event.data?.type === 'SKIP_WAITING') void worker.skipWaiting();
	if (event.data?.type === 'FRACTON_CLAIM_CLIENT') {
		// A page restored from the HTTP cache while the worker restarts gets claimed as soon as it's available.
		event.waitUntil(worker.clients.claim());
	}
});

// Active now notification: open its experience, reusing an open window.
worker.addEventListener('notificationclick', (event) => {
	if (event.notification.tag !== 'fracton-active-now') return;
	event.notification.close();
	const href = new URL(String(event.notification.data?.href || '/journal/'), worker.location.origin).href;
	event.waitUntil((async () => {
		const windows = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
		const client = windows.find((item) => new URL(item.url).origin === worker.location.origin) as WindowClient | undefined;
		if (client) {
			await client.focus();
			await client.navigate(href).catch(() => undefined);
			return;
		}
		await worker.clients.openWindow(href);
	})());
});
