import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const componentPath = new URL('../src/components/SubstancePage.astro', import.meta.url);
const resultCardPath = new URL('../src/components/ui/ResultCard.astro', import.meta.url);
const controllerPath = new URL('../src/scripts/substance-personal-tab.js', import.meta.url);
const navigationMotionPath = new URL('../src/scripts/navigation-motion.js', import.meta.url);
const stylesPath = new URL('../src/styles/substance-pages.css', import.meta.url);
const tabStylesPath = new URL('../src/styles/tab-nav.css', import.meta.url);
const tabNavPath = new URL('../src/components/ui/TabNav.astro', import.meta.url);
const tagPagePath = new URL('../src/pages/tags/[tag]/[...page].astro', import.meta.url);
const liveSamplesPath = new URL('../src/scripts/substance-live-samples.js', import.meta.url);
const samplesPagePath = new URL('../src/components/SamplesPage.astro', import.meta.url);

test('Personal card clicks are delegated before optional initialization', async () => {
  const controller = await readFile(controllerPath, 'utf8');
  const binding = controller.slice(controller.indexOf('export const bindSubstancePersonal'));
  const clickBinding = binding.indexOf("shell.addEventListener('click'");
  const optionalStorage = binding.indexOf('migrateLegacyProtectionFlag();');
  const observerSetup = binding.indexOf("if (typeof ResizeObserver === 'function')");

  assert.ok(clickBinding >= 0, 'Personal delegated click binding is missing');
  assert.ok(optionalStorage > clickBinding, 'Storage initialization must happen after card binding');
  assert.ok(observerSetup > clickBinding, 'ResizeObserver setup must happen after card binding');
  assert.match(binding, /closest\('\[data-personal-open\]'\)/);
  assert.match(binding, /event\.preventDefault\(\);/);
  assert.match(binding, /event\.stopPropagation\(\);/);
  assert.match(binding, /openEditor\(shell, entry,/);
  assert.match(controller, /editor\.classList\.add\('is-open'\);/);
});

test('Android Back yields to the Personal editor hierarchy before substance navigation', async () => {
  const controller = await readFile(controllerPath, 'utf8');
  const navigationMotion = await readFile(navigationMotionPath, 'utf8');
  const overlayCheck = navigationMotion.slice(
    navigationMotion.indexOf('const hasNativeBackOverlay'),
    navigationMotion.indexOf('const getSection'),
  );
  const nativeBackHandler = navigationMotion.slice(
    navigationMotion.indexOf("window.addEventListener('dosing:back-request'"),
    navigationMotion.indexOf("document.addEventListener('astro:before-preparation'"),
  );

  assert.match(overlayCheck, /data-personal-editor-open/);
  assert.match(nativeBackHandler, /hasNativeBackOverlay\(\)/);
  assert.match(
    controller,
    /if \(editor\.dataset\.editorView === 'edit'\) \{\s*showEditorList\(editor, shell, entry, 'back'\);\s*\} else \{\s*closeEditor\(editor\);/s,
  );
  assert.match(controller, /event\.preventDefault\(\);\s*handleEditorBack\(open, shell, entry\);/s);
});

test('Personal headings stay left aligned while launchers remain one-column cards', async () => {
  const styles = await readFile(stylesPath, 'utf8');

  assert.match(styles, /align-items:\s*flex-start/);
  assert.match(styles, /text-align:\s*left/);
  assert.match(styles, /\.dosing-personal-actions\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/s);
  assert.match(styles, /\.dosing-personal-action\.dosing-result-card/);
  assert.doesNotMatch(styles, /\.dosing-personal-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/s);
  assert.doesNotMatch(styles, /min-height:\s*6\.5rem/);
  assert.doesNotMatch(styles, /\.dosing-personal-action__verb/);
});

test('dose-tier borders stay scoped to dosing rows', async () => {
	const component = await readFile(componentPath, 'utf8');

	assert.match(component, /\.dosing-dose-row\.tier-strong\s*\{/);
	assert.doesNotMatch(component, /(?:^|\s)\.tier-strong\s*\{/m);
});

test('sample sheets use shared accordions without duplicated source prose', async () => {
	const controller = await readFile(liveSamplesPath, 'utf8');

	assert.match(controller, /groupRecordsByMonth\(renderedRecords\)/);
	assert.match(controller, /details\.className = 'live-sample-sheet__substance'/);
	assert.match(controller, /summary\.textContent = 'Sample details'/);
	assert.match(controller, /record\.analysisMethod/);
	assert.doesNotMatch(controller, /'Source note'/);
	assert.doesNotMatch(controller, /createTextNode\(record\.summary\)/);
});

test('substance Testing tab links to Samples with the current substance prefilled', async () => {
	const component = await readFile(componentPath, 'utf8');
	const page = await readFile(samplesPagePath, 'utf8');
	const controller = await readFile(liveSamplesPath, 'utf8');

	assert.match(component, /value: 'testing', label: 'Testing'/);
	assert.doesNotMatch(component, /value: 'testing', label: 'Reagents'/);
	assert.match(component, /const samplesHref = `\/samples\/\?substance=\$\{encodeURIComponent\(text\(substance\?\.name \|\| slug\)\)\}`;/);
	assert.match(component, /<div class="dosing-testing-samples-link">\s*<a class="dosing-safety-combination-link dosely-surface-card" href=\{samplesHref\}>[\s\S]*View tested samples for \{substance\.name\}/);
	assert.match(page, /const initialSubstance = String\(Astro\.url\.searchParams\.get\('substance'\)/);
	assert.match(page, /data-live-substance=\{initialSubstance\}/);
	assert.match(page, /value=\{initialSubstance\}/);
	assert.match(controller, /\['q', 'substance'\]\.map\(\(key\) => new URLSearchParams\(window\.location\.search\)\.get\(key\)/);
	assert.match(controller, /targetInput\.value = initialTarget/);
});

test('sample statistics are replaced with a Stats link', async () => {
	const [component, page, controller, styles] = await Promise.all([
		readFile(componentPath, 'utf8'),
		readFile(new URL('../src/components/SamplesPage.astro', import.meta.url), 'utf8'),
		readFile(liveSamplesPath, 'utf8'),
		readFile(stylesPath, 'utf8'),
	]);

	assert.doesNotMatch(component, /SampleStatistics|dosing-dose-sample-statistics/);
	assert.doesNotMatch(page, /data-sample-statistics-dataset|sampleStatisticsDataset/);
	assert.doesNotMatch(controller, /createSampleStatisticsElement|readSampleStatisticsDataset/);
	assert.match(controller, /dosing-safety-combination-link dosely-surface-card live-sample-sheet__stats-link/);
	// No full reload: Back has to find the open sample as it was.
	assert.doesNotMatch(controller, /data-astro-reload/);
	assert.match(controller, /url\.searchParams\.set\('tab', 'stats'\)/);
	assert.match(controller, /url\.searchParams\.set\('substance', statisticsTarget\)/);
	assert.match(styles, /\.dosing-safety-combination-link\s*\{/);
});

test('live sample detail refreshes preserve the original scroll-lock baseline', async () => {
	const controller = await readFile(liveSamplesPath, 'utf8');

	assert.match(controller, /const wasHidden = sheet\.hidden;/);
	assert.match(controller, /if \(wasHidden\) \{\s*controls\.previousFocus[\s\S]*controls\.previousOverflow = document\.body\.style\.overflow;/);
	assert.match(controller, /if \(wasHidden\) \{\s*document\.body\.style\.overflow = 'hidden';\s*\}/);
	assert.match(controller, /document\.documentElement\.style\.overflow = controls\.previousHtmlOverflow \|\| '';/);
});

test('substance panel positioning does not leak into tag-page panels', async () => {
  const styles = await readFile(stylesPath, 'utf8');
  const tabStyles = await readFile(tabStylesPath, 'utf8');

  assert.doesNotMatch(styles, /\.dosing-generated-shell \.dosing-panel\[data-dosing-panel\]/);
  assert.match(tabStyles, /\.dosing-tabs-viewport \.dosing-panel\[data-dosing-panel\][\s\S]*--tab-panel-offset/);
});

test('shared tab positions are server-rendered to prevent an initial panel flash', async () => {
  const component = await readFile(componentPath, 'utf8');
  const tagPage = await readFile(tagPagePath, 'utf8');

  assert.match(component, /style="--tab-active-index: 0;"/);
  assert.match(component, /data-dosing-panel="overview"[^>]*style="--tab-panel-index: 0; --tab-panel-offset: 0%;"/);
  assert.match(component, /data-dosing-panel="personal"[^>]*style="--tab-panel-index: 6; --tab-panel-offset: 600%;"/);
  assert.match(tagPage, /--tag-color: \$\{tagColor\}; --tab-active-index: 0/);
  assert.match(tagPage, /data-dosing-panel="overview"[^>]*hasSubstancesTab \? '--tab-panel-index: 1; --tab-panel-offset: 100%;' : '--tab-panel-index: 0; --tab-panel-offset: 0%;'/);
  assert.match(tagPage, /data-dosing-panel="substances"[^>]*style="--tab-panel-index: 0; --tab-panel-offset: 0%;"/);
});

test('shared tabs bootstrap independently from optional substance features', async () => {
  const component = await readFile(componentPath, 'utf8');
  const tabNav = await readFile(tabNavPath, 'utf8');
  const clientScript = component.slice(component.indexOf('<script>'), component.indexOf('</script>', component.indexOf('<script>')));
  assert.match(clientScript, /import \{ pwLocal \}[^\n]*\n\s*import \{ tripSitLocal \}/);
  assert.match(tabNav, /import \{ installDeclaredSlidingTabs \} from '\.\.\/\.\.\/scripts\/sliding-tabs\.js'/);
  assert.match(tabNav, /installDeclaredSlidingTabs\(\)/);
  assert.match(component, /data-sliding-tabs/);
  assert.match(component, /data-sliding-tab-order="overview,dosing,timing,effects,safety,testing,reports,legality,personal"/);

  const initStart = clientScript.indexOf('const initSubstancePage');
  const init = clientScript.slice(initStart);
  const tabIndex = init.indexOf('const tabController = bindSlidingTabs');
  const timingIndex = init.indexOf('shell.dataset.timingTabListenerBound');
  const favouritesIndex = init.indexOf('bindFavourites(shell)');
  const substanceInitializerIndex = clientScript.indexOf('(() => {');

  assert.ok(initStart >= 0, 'substance shell initializer should exist');
  assert.ok(tabIndex >= 0, 'shared tab controller should be bound');
  assert.ok(timingIndex > tabIndex, 'timing listener must be attached after tab binding');
  assert.ok(favouritesIndex > timingIndex, 'optional favourites must not block timing initialization');
  assert.equal(clientScript.includes('installDeclaredLiveSamples'), false, 'live samples must be owned by the standalone Samples page');
  assert.match(init.slice(tabIndex, timingIndex), /if \(!tabController\) return;/);
});
