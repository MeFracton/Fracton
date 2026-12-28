import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const slidingTabs = await readFile(new URL('../src/scripts/sliding-tabs.js', import.meta.url), 'utf8');
const tabSwipe = await readFile(new URL('../src/lib/client/tab-swipe.ts', import.meta.url), 'utf8');
const appRuntime = await readFile(new URL('../src/lib/client/app-runtime.ts', import.meta.url), 'utf8');
const substancePage = await readFile(new URL('../src/components/SubstancePage.astro', import.meta.url), 'utf8');
const tabStyles = await readFile(new URL('../src/styles/tab-nav.css', import.meta.url), 'utf8');
const androidActivity = await readFile(
	new URL('../android/app/src/main/java/me/fracton/app/MainActivity.java', import.meta.url),
	'utf8',
);

test('desktop tab activation defers its height read while compact tabs use natural flow', () => {
	assert.match(slidingTabs, /if \(window\.matchMedia\?\.\('\(max-width: 63\.999rem\)'\)\?\.matches\) \{\s*viewport\.style\.removeProperty\('height'\);\s*return;/s);
	assert.match(slidingTabs, /const scheduleViewportHeightSync = \(\) => \{[\s\S]*?requestAnimationFrame\([\s\S]*?applyViewportHeight\(\);/);
	assert.match(slidingTabs, /panelIsMoving[\s\S]*?viewportHeightTimer = window\.setTimeout\(commit, 340\)/);
	const functionStart = slidingTabs.indexOf('const setActiveTab = (value, changeOptions = {}) => {');
	const functionEnd = slidingTabs.indexOf('\n\ttabButtons.forEach', functionStart);
	assert.notEqual(functionStart, -1, 'expected the shared setActiveTab function');
	assert.notEqual(functionEnd, -1, 'expected the end of the shared setActiveTab function');
	const setActiveTab = slidingTabs.slice(functionStart, functionEnd);
	assert.match(setActiveTab, /scheduleViewportHeightSync\(\);/);
	assert.doesNotMatch(setActiveTab, /\n\t\tsyncViewportHeight\(\);/);
});

test('heavy mobile tabs only promote and drag the panels involved in the transition', () => {
	assert.match(slidingTabs, /if \(animate\) markMotionPanels\(\[previousTab, activeTab\]\);/);
	assert.match(slidingTabs, /panel\.dataset\.dosingPanelPrepared = 'true';/);
	assert.match(slidingTabs, /scheduleNearbyPanelPreparation\(\);/);
	assert.match(substancePage, /preparationRadius: 2,/);
	assert.match(tabStyles, /\.dosing-panel \{[\s\S]*?will-change: auto;/);
	assert.match(tabStyles, /\.dosing-panel\[data-dosing-panel-moving='true'\] \{[\s\S]*?will-change: transform;/);
	assert.match(tabStyles, /aria-hidden='true'[\s\S]*?data-dosing-panel-prepared='true'[\s\S]*?content-visibility: auto;[\s\S]*?contain-intrinsic-size:/);
	assert.match(slidingTabs, /if \(changeOptions\.scrollTab !== false\) scrollActiveTabIntoView\(activeButton, changeOptions\.scrollBehavior \|\| 'smooth'\);/);
	assert.match(slidingTabs, /import \{ bindTabSwipe \} from '\.\.\/lib\/client\/tab-swipe';/);
	assert.match(slidingTabs, /const swipeController = bindTabSwipe\(\{/);
	assert.doesNotMatch(slidingTabs, /panel\.animate\(|releaseVelocity|dosingReleaseAnimating/);
	assert.match(tabSwipe, /for \(let index = activeIndex - 1; index <= activeIndex \+ 1; index \+= 1\)/);
	assert.match(tabSwipe, /panel\.style\.transform = `translate3d\(/);
	assert.match(tabSwipe, /clearDrag\(\);[\s\S]*?if \(nextIndex !== activeIndex\) options\.setActiveTab\(tabOrder\[nextIndex\]\);/);
	assert.match(tabStyles, /transform: translate3d\(var\(--tab-panel-offset, 0%\), 0, 0\);/);
	assert.match(tabStyles, /@media \(max-width: 63\.999rem\)[\s\S]*?\.dosing-tabs-viewport \{[\s\S]*?transition: none;/);
	assert.match(tabStyles, /\[data-sliding-tabs\] \.dosing-tabs-viewport\s*\{[^}]*height: auto !important;/s);
	assert.match(tabStyles, /\[data-sliding-tabs\] \.dosing-tabs-viewport > \.dosing-panel\[aria-hidden='false'\]\s*\{[^}]*position: relative;/s);
	assert.doesNotMatch(tabStyles, /is-switching-tabs \.dosing-tab-nav/);
});

test('history restoration is instant and recenters an off-screen active tab', () => {
	assert.match(slidingTabs, /shell\.dataset\.dosingTabsRestoring = 'true';/);
	assert.match(slidingTabs, /setActiveTab\(tabForHash\(window\.location\.hash\), \{[\s\S]*?scrollTab: true,[\s\S]*?scrollBehavior: 'auto',[\s\S]*?animate: false,/);
	assert.match(slidingTabs, /requestAnimationFrame\(\(\) => \{[\s\S]*?scrollActiveTabIntoView\(activeButton, 'auto'\);[\s\S]*?delete shell\.dataset\.dosingTabsRestoring;/);
	assert.match(tabStyles, /\[data-sliding-tabs\]\[data-dosing-tabs-restoring='true'\] \.dosing-panel[\s\S]*?transition: none !important;/);
});

test('mobile Timing chart and breakdown are rendered off-screen before the tab is revealed', () => {
	// The chart library loads lazily, and the off-screen render waits for idle time so it doesn't
	// compete with the first view; Timing (or the desktop reference) still draws straight away.
	assert.doesNotMatch(substancePage, /import \{ echarts as bundledECharts \}/);
	assert.match(substancePage, /echartsLoad \?\?= import\('\.\.\/lib\/client\/echarts'\)/);
	assert.match(substancePage, /if \(shell\.dataset\.activeTab === 'timing' \|\| isDesktopSubstanceReference\(shell\)\) prepare\(\);[\s\S]*?requestIdleCallback\(prepare/);
	assert.match(substancePage, /const preloadDurationChart = \(shell\) => \{[\s\S]*?timingPanel\.dataset\.dosingPanelPrepared = 'true';[\s\S]*?scheduleDurationChartRender\(shell, \{ allowInactive: true \}\);/);
	assert.match(substancePage, /const renderChart = async \(shell, \{ allowInactive = false \} = \{\}\) => \{/);
	assert.match(substancePage, /if \(!allowInactive && shell\.dataset\.activeTab !== 'timing'/);
	assert.match(substancePage, /preloadDurationChart\(shell\);/);
	assert.match(substancePage, /applyLocalPwData\(shell\)\.then\(\(\) => preloadDurationChart\(shell\)\)/);
	assert.doesNotMatch(substancePage, /scheduleDurationChartAfterTabTransition|durationTabRenderTimer|durationTabTransitionCleanup/);
	// Routes with a clock breakdown have no phase chart to wait for.
	assert.match(substancePage, /const phaseChartIsReady = Boolean\(activeRoute\?\.breakdown\) \|\| Boolean\(phaseChart && !phaseChart\.isDisposed\?\.\(\)\);/);
	assert.match(substancePage, /Boolean\(chart && !chart\.isDisposed\?\.\(\)\) && phaseChartIsReady;/);
	assert.match(substancePage, /renderedDurationKey === durationKey && existingChartIsReady\) return;/);
	assert.match(substancePage, /<div\b(?=[^>]*\bdata-dosing-timing-breakdown-card\b)(?=[^>]*\bdata-timing-view-panel="breakdown")[^>]*>/);
	assert.match(substancePage, /syncDurationRouteState\(shell\);[\s\S]*?renderPhaseChart\(shell, echarts\);/);
	assert.match(substancePage, /if \(durationChartResizeFrame\) return;[\s\S]*?chart\?\.resize\?\.\(\{ silent: true \}\);/);
	assert.match(substancePage, /animation: animateChart,[\s\S]*?animationDuration: animateChart \? 350 : 0,/);
});

test('Android requests the highest refresh rate supported by the display', () => {
	assert.match(androidActivity, /requestHighestSupportedRefreshRate\(\);/);
	assert.match(androidActivity, /for \(Display\.Mode mode : display\.getSupportedModes\(\)\)/);
	assert.match(androidActivity, /Math\.max\(highestRefreshRate, mode\.getRefreshRate\(\)\)/);
	assert.match(androidActivity, /attributes\.preferredRefreshRate = highestRefreshRate;/);
});
