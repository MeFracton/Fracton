import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const motionStylesPath = new URL('../src/styles/navigation-motion.css', import.meta.url);
const pageFramePath = new URL('../src/components/PageFrame.astro', import.meta.url);
const globalStylesPath = new URL('../src/styles/custom.css', import.meta.url);

test('mobile route pushes and pops match the reference slide timing and geometry', async () => {
	const styles = await readFile(motionStylesPath, 'utf8');

	assert.match(styles, /--dosing-route-push-duration:\s*300ms/);
	assert.match(styles, /--dosing-route-enter-ease:\s*ease-out/);
	assert.match(styles, /--dosing-route-exit-ease:\s*ease-out/);
	assert.match(styles, /@keyframes dosing-route-push-old[\s\S]*translateX\(-20%\)/);
	assert.match(styles, /@keyframes dosing-route-push-new[\s\S]*translateX\(100%\)[\s\S]*translateX\(0\)/);
	assert.match(styles, /@keyframes dosing-route-pop-old[\s\S]*translateX\(100%\)/);
	assert.match(styles, /@keyframes dosing-route-pop-new[\s\S]*translateX\(-20%\)[\s\S]*translateX\(0\)/);
	assert.doesNotMatch(styles, /opacity:\s*0\.84/);
});

test('PageFrame does not override the shared back animation', async () => {
	const pageFrame = await readFile(pageFramePath, 'utf8');

	assert.doesNotMatch(pageFrame, /dosing-route-back-(?:out|in)/);
});

test('the app leaves links that open something on the same page to the page', async () => {
	const pageFrame = await readFile(pageFramePath, 'utf8');
	const alerts = await readFile(new URL('../src/scripts/sample-alerts.js', import.meta.url), 'utf8');

	// The Android app catches link taps first. It used to reload the page before an alert opened.
	const nativeLinks = pageFrame.slice(pageFrame.indexOf('// Capture-phase click handler'));
	const skip = nativeLinks.indexOf("if (link.hasAttribute('data-opens-in-place')) return;");
	assert.ok(skip > 0 && skip < nativeLinks.indexOf('event.preventDefault()'));
	assert.match(alerts, /element\.dataset\.opensInPlace = ''/);
});

test('leaving an entry started on a substance page returns to that page', async () => {
	const substance = await readFile(new URL('../src/components/SubstancePage.astro', import.meta.url), 'utf8');
	const journal = await readFile(new URL('../src/components/JournalPage.astro', import.meta.url), 'utf8');

	assert.match(substance, /\/journal\/\?logSubstance=\$\{[^`]*\}&back=1`/);
	assert.match(journal, /if \(cameFromSubstance\) wizardData\.returnByBack = true;/);
	// Saving passes its own next page, so only closing without saving goes back.
	assert.match(journal, /const returnByBack = Boolean\(wizardData\.returnByBack\) && typeof onClosed !== 'function'/);
	assert.match(journal, /else if \(returnByBack\) window\.history\.back\(\);/);
});

test('the page root opts out of browser horizontal overscroll navigation', async () => {
	const styles = await readFile(globalStylesPath, 'utf8');

	assert.match(styles, /html,\s*\nbody\s*\{[^}]*overscroll-behavior:\s*none;[^}]*overscroll-behavior-inline:\s*none;/s);
});
