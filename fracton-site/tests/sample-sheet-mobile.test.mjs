import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const script = read('src/scripts/substance-live-samples.js');
const styles = read('src/styles/substance-pages.css');

test('the photo header is mobile only and ends when the sheet closes', () => {
	assert.match(script, /const hasPhoto = !isDesktopSampleSheet\(\) && /);
	assert.match(script, /removeAttribute\('data-live-sample-photo'\)/);
	const start = styles.indexOf('/* The buttons sit on the photo;');
	const media = styles.lastIndexOf('\n@media', start);
	assert.ok(start > 0);
	assert.match(styles.slice(media, start), /^\n@media[^{]*max-width: 49\.999rem/);
});

test('the shadow behind the photo buttons does not repeat into a line', () => {
	assert.match(styles, /linear-gradient\(rgb\(0 0 0 \/ 0\.42\), transparent\) no-repeat;/);
});

test('both status bar colours follow the sample photo', () => {
	assert.match(read('src/components/PageFrame.astro'), /attributeFilter: \['data-theme', 'data-black', 'data-live-sample-photo'\]/);
	assert.match(read('src/components/PwaRegistration.astro'), /'data-live-sample-open', 'data-live-sample-photo'\]/);
});
