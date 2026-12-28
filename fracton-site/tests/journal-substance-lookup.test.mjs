import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('logging finds the PsychonautWiki doses of every substance that has them', async () => {
	const { entries } = JSON.parse(await read('../public/psychonautwiki-profiles.json'));
	const search = JSON.parse(await read('../public/substance-search.json'));
	const source = (await read('../src/components/JournalPage.astro')).replace(/\r\n/g, '\n');
	const cut = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
	const finder = cut('const findPwEntry =', '\n\t\t};') + '\n};';
	const normalizer = cut('const normalizePwKey =', ';') + ';';
	const step = cut('const pwKey =', 'const siteRoutes');
	const lookup = new Function('pwBase', 'wizardData', 'slug', 'substanceWikiOnly', `${normalizer}\n${finder}\n${step.replace(/const substanceWikiOnly[^\n]*\n/, '').replace(/const substanceWikiEntry[^\n]*\n/, '')}\nreturn pwBaseEntry;`);
	const items = (Array.isArray(search) ? search : search.items || search.substances).filter((item) => item.pwSlug && entries[item.pwSlug]);
	assert.ok(items.length > 200);
	for (const item of items) {
		const slug = item.href.split('/').filter(Boolean).pop();
		assert.equal(lookup({ entries }, { pwSlug: item.pwSlug }, slug, false)?.pwSlug, item.pwSlug, item.title);
	}
	assert.equal(lookup({ entries }, { pwSlug: '' }, 'mephedrone', false).title, 'Mephedrone');
});
