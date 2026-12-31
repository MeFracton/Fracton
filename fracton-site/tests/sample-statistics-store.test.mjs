import test from 'node:test';
import assert from 'node:assert/strict';

// The page's surroundings: a server, and the browser's own storage for copies.
const files = new Map(), copies = new Map(), asked = [];
let online = true;
globalThis.window = globalThis;
globalThis.location = { protocol: 'https:', hostname: 'fracton.me' };
globalThis.caches = { open: async () => ({ match: async (url) => copies.get(url)?.clone(), put: async (url, response) => { copies.set(url, response); } }) };
globalThis.fetch = async (url) => {
	asked.push(url);
	if (!online) throw new TypeError('Failed to fetch');
	const body = files.get(url.split('file=')[1]);
	return body ? new Response(JSON.stringify(body)) : new Response('{}', { status: 404 });
};
const overview = {
	format: 1, names: [{ title: 'MDMA', slug: 'mdma' }], cards: {}, locations: [], lastDates: {}, activity: { columns: [], rows: [] },
	sources: { counts: {}, reports: [], tedi: { label: 'EUDA / TEDI', url: 'https://example.org/' } },
	dims: { source: {}, report: { from: '', sampleCount: 0 }, measurements: [], sampleMix: [], detected: [], outcomes: [], distributions: {}, nps: [] },
};
files.set('overview', overview);
files.set('drugs/mdma', { format: 1, names: [{ title: 'MDMA', slug: 'mdma' }, { title: 'Caffeine', slug: 'caffeine' }], substance: 'mdma' });
files.set('categories/content', { format: 1, names: [], choices: {} });
const fresh = () => import(`../src/scripts/sample-statistics-store.js?${Math.random()}`);

test('a choice only asks for its own files, once', async () => {
	const store = await fresh();
	const { context, substance } = await store.loadStatistics({ view: 'content', substance: 'mdma', location: '' });
	await store.loadStatistics({ view: 'warnings', substance: 'mdma', location: 'country|Spain' });
	assert.equal(substance, 'mdma');
	assert.equal(context.resolver.name('caffeine'), 'Caffeine');
	assert.deepEqual(asked, ['overview', 'drugs/mdma'].map((name) => `/api/live-samples/statistics?file=${name}`));
});

test('a link can use the written name or another name of a substance', async () => {
	files.set('drugs/3mmc', { format: 1, names: [], substance: '3mmc' });
	const answer = globalThis.fetch;
	globalThis.fetch = async (url) => url.endsWith('substance-search.json') ? new Response(JSON.stringify([{ title: 'MDMA', href: '/substances/mdma/', aliases: ['Molly'] }])) : answer(url);
	try {
		const store = await fresh();
		assert.equal((await store.loadStatistics({ view: 'content', substance: '3-MMC', location: '' })).files[0].substance, '3mmc');
		assert.equal((await store.loadStatistics({ view: 'content', substance: 'Molly', location: '' })).substance, 'mdma');
	} finally { globalThis.fetch = answer; }
});

test('what was opened before still opens without a connection, the rest says why it does not', async () => {
	online = false;
	try {
		const store = await fresh();
		assert.equal((await store.loadStatisticsFile('drugs/mdma')).substance, 'mdma');
		await assert.rejects(store.loadStatisticsFile('drugs/ketamine'), /Failed to fetch/);
	} finally { online = true; }
	const store = await fresh();
	assert.equal(await store.loadStatisticsFile('drugs/ketamine'), null, 'no file means no results');
});

test('files in a newer shape are refused instead of misread', async () => {
	files.set('categories/activity', { format: 99 });
	await assert.rejects((await fresh()).loadStatisticsFile('categories/activity'), /another version of Fracton/);
});

test('the apps ask fracton.me, which has the data', async () => {
	globalThis.Capacitor = { isNativePlatform: () => true };
	asked.length = 0;
	await (await fresh()).loadStatisticsFile('overview');
	delete globalThis.Capacitor;
	assert.deepEqual(asked, ['https://fracton.me/api/live-samples/statistics?file=overview']);
});
