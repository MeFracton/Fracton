import assert from 'node:assert/strict';
import test from 'node:test';
import postcss from 'postcss';
import { touchHover } from '../scripts/touch-hover.mjs';

const MOUSE = '@media (hover: hover) and (pointer: fine)';
const plain = (css) => css.replace(/\s+/gu, '');
const run = async (css) => (await postcss([touchHover()]).process(css, { from: undefined })).css.replace(/\s+/gu, '');

test('hover styles only apply to a mouse', async () => {
	assert.equal(await run('a:hover { color: red }'), plain(`${MOUSE} { a:hover { color: red } }`));
});

test('what else a rule is for keeps working on a touch screen', async () => {
	assert.equal(await run('a:hover, a:focus-visible { color: red }'), plain(`a:focus-visible { color: red } ${MOUSE} { a:hover { color: red } }`));
	assert.equal(await run('a:is(:hover, :active) { color: red }'), plain(`a:is(:active) { color: red } ${MOUSE} { a:is(:hover, :active) { color: red } }`));
	assert.equal(await run('a:not(:hover) { color: red }'), plain('a:not(:hover) { color: red }'));
});

test('styles that already look at the pointer stay as they are', async () => {
	const css = '@media (hover: none) { a:hover { color: red } }';
	assert.equal(await run(css), plain(css));
	assert.equal(await run('@media (hover: hover) { a:hover { color: red } }'), plain(`${MOUSE} { a:hover { color: red } }`));
});
