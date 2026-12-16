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

test('the page root opts out of browser horizontal overscroll navigation', async () => {
	const styles = await readFile(globalStylesPath, 'utf8');

	assert.match(styles, /html,\s*\nbody\s*\{[^}]*overscroll-behavior:\s*none;[^}]*overscroll-behavior-inline:\s*none;/s);
});
