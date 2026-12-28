import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const tabNav = await readFile(new URL('../src/components/ui/TabNav.astro', import.meta.url), 'utf8');
const tabHistory = await readFile(new URL('../src/scripts/tab-history.js', import.meta.url), 'utf8');
const tabStyles = await readFile(new URL('../src/styles/tab-nav.css', import.meta.url), 'utf8');
const morePage = await readFile(new URL('../src/components/MorePage.astro', import.meta.url), 'utf8');
const journalPage = await readFile(new URL('../src/components/JournalPage.astro', import.meta.url), 'utf8');
const samplesPage = await readFile(new URL('../src/components/SamplesPage.astro', import.meta.url), 'utf8');
const substancePage = await readFile(new URL('../src/components/SubstancePage.astro', import.meta.url), 'utf8');
const slidingTabs = await readFile(new URL('../src/scripts/sliding-tabs.js', import.meta.url), 'utf8');

test('tab restoration is armed before a non-default URL tab can paint', () => {
	assert.match(tabNav, /new URLSearchParams\(location\.search\)\.get\('tab'\)/);
	assert.match(tabNav, /document\.documentElement\.dataset\.dosingTabHistoryRestoring = 'true'/);
	assert.match(tabStyles, /html\[data-dosing-tab-history-restoring='true'\] \[role='tabpanel'\][\s\S]*?visibility: hidden !important;/);
	assert.match(tabStyles, /html\[data-dosing-tab-history-restoring='true'\] \[role='tab'\][\s\S]*?transition: none !important;/);
});

test('Astro incoming document is put on the restored tab before it is swapped on screen', () => {
	assert.match(tabHistory, /document\.addEventListener\('astro:before-swap'/);
	assert.match(tabHistory, /primeIncomingDocument\(newDocument, to, state\)/);
	assert.match(tabHistory, /doc\.documentElement\.dataset\[RESTORE_DATASET_KEY\] = 'true'/);
	assert.match(tabHistory, /const shell = nav\.closest\('\[data-active-tab\]'\)/);
	assert.match(tabHistory, /shell\.dataset\.activeTab = expected/);
	assert.match(tabHistory, /panel\.setAttribute\('aria-hidden', String\(!active\)\)/);
	assert.match(tabHistory, /panel\.inert = !active/);
	assert.match(tabHistory, /beginRestore\(\{ state, waitForPageLoad: true \}\)/);
});

test('cross-page Back keeps the outgoing page visible until Astro swaps it out', () => {
	assert.match(tabHistory, /if \(waitForPageLoad\) delete document\.documentElement\.dataset\[RESTORE_DATASET_KEY\]/);
	assert.match(tabHistory, /else document\.documentElement\.dataset\[RESTORE_DATASET_KEY\] = 'true'/);
	assert.match(tabHistory, /newDocument\.documentElement\.dataset\[RESTORE_DATASET_KEY\] = 'true'/);
	assert.doesNotMatch(tabHistory, /waitingForPageLoad = waitForPageLoad;[\s\S]{0,220}document\.documentElement\.dataset\[RESTORE_DATASET_KEY\] = 'true';\s*if \(!waitingForPageLoad\)/);
});

test('query-string Journal and Samples restorations have explicit non-default URL states', () => {
	assert.match(journalPage, /new URLSearchParams\(window\.location\.search\)\.get\('tab'\)/);
	assert.match(journalPage, /setActiveTab\(readActiveTabFromUrl\(\), \{ updateUrl: false \}\)/);
	assert.match(samplesPage, /new URLSearchParams\(window\.location\.search\)\.get\('tab'\)/);
	assert.match(samplesPage, /setActiveSamplesTab\(pageEl, readSamplesTabFromUrl\(\), \{ updateUrl: false \}\)/);
});

test('restored horizontal tab is recentered without animation', () => {
	assert.match(tabHistory, /centerSelectedTab/);
	assert.match(tabHistory, /behavior: 'auto'/);
});

test('hidden and reordered phone substance tabs apply across Astro view transitions', () => {
	assert.match(substancePage, /<script is:inline data-astro-rerun>[\s\S]{0,600}dosing\.substanceTabs\.v2/);
	// Saved v1 orders still move over once.
	assert.match(substancePage, /localStorage\.getItem\('dosing\.substanceTabs\.v1'\)[\s\S]{0,700}setItem\('dosing\.substanceTabs\.v2'/);
	assert.match(substancePage, /substanceTabsPreference\.apply\(shell\)/);
	assert.match(tabHistory, /substanceTabsPreference\.apply\(doc\)/);
	assert.match(tabHistory, /!button\.hidden/);
	assert.match(slidingTabs, /visibleTabs\.has\(tab\)/);
	assert.match(tabStyles, /\.dosing-panel\[hidden\]\s*\{\s*display:\s*none !important;/);
});

test('a followed link never takes over the tab remembered by the page it leaves', () => {
	assert.match(tabHistory, /const followed = event\.navigationType === 'push';\s*const state = followed \? null :/);
	assert.match(tabHistory, /if \(!primed && !followed\) return;/);
});

test('panels are shown again when the page already opened on the requested tab', () => {
	assert.match(tabHistory, /beginRestore\(\);\s*return;\s*\}[\s\S]{0,260}liveNavs\(\)\.length\) \{\s*delete document\.documentElement\.dataset\[RESTORE_DATASET_KEY\]/);
});
