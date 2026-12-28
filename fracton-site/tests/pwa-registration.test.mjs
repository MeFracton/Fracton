import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { transform } from 'esbuild';

const registrationSource = await readFile(
	new URL('../src/components/PwaRegistration.astro', import.meta.url),
	'utf8',
);
const morePageSource = await readFile(
	new URL('../src/components/MorePage.astro', import.meta.url),
	'utf8',
);
const serviceWorkerSource = await readFile(
	new URL('../src/sw.ts', import.meta.url),
	'utf8',
);

test('service-worker updates never auto-apply while the PWA is hidden', () => {
	assert.doesNotMatch(
		registrationSource,
		/document\.visibilityState\s*!==\s*['"]visible['"][\s\S]{0,160}applyUpdate\(/,
	);
	assert.match(
		registrationSource,
		/if \(document\.visibilityState !== 'visible' \|\| deferredByUser\) return;/,
	);
});

test('update progress cannot open the first-install gate over an active app', () => {
	// Only the very first launch (no worker controls the page yet) shows the gate,
	// and install progress is ignored unless that gate is open.
	assert.match(registrationSource, /if \(!navigator\.serviceWorker\.controller\) showInstallGate\(\);/);
	assert.match(registrationSource, /if \(!initialInstallPending\) return;/);
});

test('update prompt is restricted to the installed standalone PWA', () => {
	const noticeStart = registrationSource.indexOf('const showUpdateNotice = () => {');
	const browserGuard = registrationSource.indexOf('if (!standalonePwa) {', noticeStart);
	const standaloneNotice = registrationSource.indexOf('updateAvailable = true;', browserGuard);
	assert.ok(noticeStart >= 0);
	assert.ok(browserGuard > noticeStart);
	assert.ok(standaloneNotice > browserGuard);
	const browserBranch = registrationSource.slice(browserGuard, standaloneNotice);
	assert.match(browserBranch, /updateAvailable = false/);
	assert.match(browserBranch, /clearBrowserUpdateUi\(\)/);
	assert.match(browserBranch, /applyGeneratedUpdate\(true\)/);
	assert.match(browserBranch, /return;/);
	assert.match(registrationSource, /const checkForUpdate = async \(force = false\) => \{\s*if \(!standalonePwa\) return false;/);
	assert.match(registrationSource, /const hasReadyUpdate = \(\) => standalonePwa &&/);
	assert.match(registrationSource, /@media \(display-mode: browser\) \{\s*\.pwa-update-gate \{ display: none !important; \}/);
});

test('applying an update has a bounded reload fallback', () => {
	assert.match(registrationSource, /navigator\.serviceWorker\.addEventListener\('controllerchange',[\s\S]{0,120}\{ once: true \}/);
	assert.match(registrationSource, /Promise\.race\(\[[\s\S]{0,200}setTimeout\(resolve, 2500\)/);
	assert.match(registrationSource, /window\.location\.reload\(\)/);
});

test('pages and data open from the stored build, then the network, then the offline copy', () => {
	assert.match(serviceWorkerSource, /if \(!isHashedAsset\(url\)\)/);
	assert.match(serviceWorkerSource, /const stored = await matchCurrentBuild\(request\.url\);/);
	assert.match(serviceWorkerSource, /const response = await fetch\(request\);/);
	assert.match(serviceWorkerSource, /matchInstalledAsset\(request\.url\)/);
});

test('desktop and marker failures never announce a complete offline install, and a retry resumes', async () => {
	const { code } = await transform(serviceWorkerSource, { loader: 'ts', format: 'iife' });
	const stores = new Map();
	const handlers = {};
	const states = [];
	let failure = 'desktop';
	const marker = 'https://example.test/__fracton-offline-complete';
	const caches = {
		keys: async () => [...stores.keys()],
		has: async name => stores.has(name),
		open: async name => {
			if (!stores.has(name)) stores.set(name, new Map());
			const records = stores.get(name);
			return {
				match: async key => records.get(key),
				put: async (key, value) => {
					if (failure === 'marker' && name.startsWith('fracton-app-') && key === marker) throw new Error('full');
					records.set(key, value);
				},
			};
		},
	};
	const context = {
		location: new URL('https://example.test/'), URL, Response, Headers, caches,
		__WB_MANIFEST: [{ url: 'index.html' }, { url: '_astro/desktop-v2.test.js' }],
		addEventListener: (type, cb) => { handlers[type] = cb; },
		clients: { matchAll: async () => [{ postMessage: ({ state }) => states.push(state) }] },
		fetch: async url => new Response('asset', { status: failure === 'desktop' && url.pathname.includes('desktop-v2') ? 503 : 200 }),
	};
	runInNewContext(code, { ...context, self: context });
	const install = async () => {
		let task;
		let complete;
		handlers.message({
			data: { type: 'FRACTON_STORE_OFFLINE', desktop: true },
			waitUntil: promise => { task = promise; },
			ports: [{ postMessage: reply => { complete = reply.complete; } }],
		});
		await task;
		return complete;
	};
	assert.equal(await install(), false);
	assert.equal(states.at(-1), 'failed');
	failure = 'marker';
	assert.equal(await install(), false);
	assert.equal(states.includes('ready'), false);
	failure = null;
	assert.equal(await install(), true);
	assert.equal(states.at(-1), 'ready');
	assert.equal([...stores.values()].filter(store => store.has(marker)).length, 2);
});

test('installed PWA updates download in background, wait to prompt, and only prune old caches on activate', async () => {
	const { code } = await transform(serviceWorkerSource, { loader: 'ts', format: 'iife' });
	const runInstall = async (hasOffline) => {
		const stores = new Map();
		if (hasOffline) {
			stores.set('fracton-offline-requested', new Map());
			stores.set('fracton-app-oldbuild', new Map([['https://example.test/index.html', new Response('old')]]));
		}
		const handlers = {};
		let skipped = false;
		let claimed = false;
		const caches = {
			keys: async () => [...stores.keys()],
			has: async name => stores.has(name),
			delete: async name => stores.delete(name),
			open: async name => {
				if (!stores.has(name)) stores.set(name, new Map());
				const records = stores.get(name);
				return {
					match: async key => records.get(key),
					put: async (key, value) => { records.set(key, value); },
				};
			},
		};
		const context = {
			location: new URL('https://example.test/'), URL, Response, Headers, caches,
			__WB_MANIFEST: [{ url: 'index.html', revision: 'v2' }],
			addEventListener: (type, cb) => { handlers[type] = cb; },
			skipWaiting: async () => { skipped = true; },
			clients: {
				claim: async () => { claimed = true; },
				matchAll: async () => [],
			},
			fetch: async () => new Response('fresh', { status: 200 }),
		};
		runInNewContext(code, { ...context, self: context });
		let installTask;
		handlers.install({ waitUntil: promise => { installTask = promise; } });
		await installTask;
		const hadOldBeforeActivate = stores.has('fracton-app-oldbuild');
		let activateTask;
		handlers.activate({ waitUntil: promise => { activateTask = promise; } });
		await activateTask;
		return { skipped, claimed, hadOldBeforeActivate, hasOldAfterActivate: stores.has('fracton-app-oldbuild') };
	};

	const browserInstall = await runInstall(false);
	assert.equal(browserInstall.skipped, true);

	const pwaUpdate = await runInstall(true);
	assert.equal(pwaUpdate.skipped, false);
	assert.equal(pwaUpdate.hadOldBeforeActivate, true);
	assert.equal(pwaUpdate.hasOldAfterActivate, false);
	assert.equal(pwaUpdate.claimed, true);

	assert.match(registrationSource, /data-pwa-install-retry/);
	assert.match(registrationSource, /data-pwa-install-continue/);
});

