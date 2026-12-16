import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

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

