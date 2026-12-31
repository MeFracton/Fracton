import test from 'node:test';
import assert from 'node:assert/strict';
import {
	SOURCE_CONFIG,
	createBoundedTtlCache,
	createConcurrencyLimiter,
	createLiveSamplesHandler,
	filterKnownSourceRecords,
	pdfDocumentOptionsFor,
	persistedMediaUrlsForRecords,
	parseBerlin,
	parseBerlinArchiveLinks,
	mergeBerlinRecords,
	parseDrugLabIndex,
	enrichDrugLabRecord,
	gainedPhoto,
	parseEnergyControlRecords,
	parseSaferparty,
	parseSaferpartyApi,
	mergeSaferpartyRecords,
	parseTrimbosRedAlertApi,
	parseTrimbosRedAlertArchive,
	parseTripTalksRecord,
	parseTripTalksPageCount,
	parseTripTalksArchivePageCount,
	tripTalksArchivePageUrlsFor,
	parseTripTalksSearchLinks,
	recordMatchingAliasesFor,
	resolveGatewayCorsOrigin,
	tripTalksSearchTermsFor,
} from '../scripts/live-samples-gateway.mjs';
import {
	bestLocalSummary,
	buildSubstanceGroups,
	cardSubstanceLabel,
	dosePresentationForCandidates,
	groupRecordsByMonth,
	hasExactSampleAmount,
	matchesLiveSampleForm,
	matchesLiveSampleLocation,
	mergeLiveSourceOptions,
	recordsForLiveRange,
	sampleFormCategory,
	sampleLocationKey,
} from '../src/scripts/substance-live-samples.js';
import { canonicalSampleSubstanceLabel } from '../src/lib/live-sample-utils.mjs';

const mockResponse = () => {
	const headers = new Map();
	return {
		statusCode: 0,
		body: '',
		setHeader(name, value) { headers.set(String(name).toLowerCase(), String(value)); },
		getHeader(name) { return headers.get(String(name).toLowerCase()); },
		end(value = '') { this.body = Buffer.isBuffer(value) ? value : String(value); },
	};
};

test('bounds gateway TTL caches by bytes and promotes recently used entries', () => {
	let now = 0;
	const cache = createBoundedTtlCache({ maxEntries: 2, maxBytes: 5, ttlMs: 10, sizeOf: (value) => value.length, now: () => now });
	cache.set('a', 'aa');
	cache.set('b', 'bbb');
	assert.equal(cache.get('a'), 'aa');
	cache.set('c', 'cc');
	assert.equal(cache.get('b'), undefined);
	assert.equal(cache.get('a'), 'aa');
	assert.equal(cache.get('c'), 'cc');
	assert.equal(cache.totalBytes, 4);
	now = 11;
	assert.equal(cache.get('a'), undefined);
});

test('incremental source filtering removes records known by either upstream or local ID', () => {
	const records = [
		{ sourceRecordId: 'upstream-1', id: 'source:upstream-1' },
		{ sourceRecordId: 'upstream-2', id: 'source:upstream-2' },
		{ id: 'source:upstream-3' },
	];
	assert.deepEqual(filterKnownSourceRecords(records, new Set(['upstream-1', 'source:upstream-3'])), [records[1]]);
	assert.deepEqual(filterKnownSourceRecords(records), records);
});

test('Samples form and location filters classify imported records consistently', () => {
	assert.equal(sampleFormCategory('tablet Logo Redbull'), 'tablet');
	assert.equal(sampleFormCategory('2C-B pills'), 'tablet');
	assert.equal(sampleFormCategory('Pulver'), 'powder');
	assert.equal(sampleFormCategory('buvard'), 'other');

	const tablet = { form: 'tablet', location: 'Auckland' };
	const powder = { form: 'powder', location: 'Auckland' };
	const unlabeledMeasuredUnit = { form: '', sampleDoses: [{ value: 150, unit: 'mg' }] };
	const unlabeledPercentage = { form: '', sampleDoses: [{ value: 90, unit: '%' }] };
	const redAlert = { sourceId: 'trimbos', form: '' };
	assert.equal(matchesLiveSampleForm(tablet), true);
	assert.equal(matchesLiveSampleForm(powder), false);
	assert.equal(matchesLiveSampleForm(redAlert), true);
	assert.equal(hasExactSampleAmount(unlabeledMeasuredUnit), true);
	assert.equal(matchesLiveSampleForm(unlabeledMeasuredUnit), true);
	assert.equal(matchesLiveSampleForm(unlabeledPercentage), false);
	assert.equal(matchesLiveSampleForm({ ...powder, sampleDoses: [{ value: 150, unit: 'mg' }] }), false);
	assert.equal(matchesLiveSampleForm(powder, 'all'), true);
	assert.equal(sampleLocationKey('  Auckland  '), 'auckland');
	assert.equal(matchesLiveSampleLocation(tablet, 'auckland'), true);
	assert.equal(matchesLiveSampleLocation(tablet, 'wellington'), false);
});

test('limits expensive gateway work and rejects an overflowing queue', async () => {
	const limit = createConcurrencyLimiter({ concurrency: 1, maxQueue: 1 });
	let release;
	let simultaneous = 0;
	let maximum = 0;
	const blocker = new Promise((resolve) => { release = resolve; });
	const first = limit(async () => {
		simultaneous += 1;
		maximum = Math.max(maximum, simultaneous);
		await blocker;
		simultaneous -= 1;
		return 'first';
	});
	const second = limit(async () => {
		simultaneous += 1;
		maximum = Math.max(maximum, simultaneous);
		simultaneous -= 1;
		return 'second';
	});
	await assert.rejects(limit(async () => 'overflow'), { code: 'GATEWAY_BUSY', statusCode: 503 });
	release();
	assert.deepEqual(await Promise.all([first, second]), ['first', 'second']);
	assert.equal(maximum, 1);
});

test('uses safe PDF.js settings and indexes only persisted external media', () => {
	const options = pdfDocumentOptionsFor(Buffer.from('pdf'));
	assert.equal(options.isEvalSupported, false);
	assert.equal(options.disableAutoFetch, true);
	assert.equal(options.disableStream, true);
	const media = persistedMediaUrlsForRecords([{
		imageOriginalSources: ['https://images.example.test/a.jpg', '/local.jpg'],
		chemicalStructureUrl: 'https://images.example.test/structure.svg',
		documentUrl: 'https://documents.example.test/report.pdf',
	}]);
	assert.deepEqual([...media.images].sort(), ['https://images.example.test/a.jpg', 'https://images.example.test/structure.svg']);
	assert.deepEqual([...media.pdfs], ['https://documents.example.test/report.pdf']);
});

test('allows same-origin and explicitly configured CORS origins without wildcard fallback', () => {
	assert.equal(resolveGatewayCorsOrigin({ origin: 'http://localhost:4321', host: 'localhost:4321' }), 'http://localhost:4321');
	assert.equal(resolveGatewayCorsOrigin({ origin: 'https://app.example', host: 'api.example' }, ['https://app.example']), 'https://app.example');
	assert.equal(resolveGatewayCorsOrigin({ origin: 'https://evil.example', host: 'api.example' }, ['*']), '');
});

test('applies security headers, rejects foreign origins, and blocks unknown relay URLs before fetching', async () => {
	const handler = createLiveSamplesHandler({ corsOrigins: [], mediaUrlChecker: async () => false, exposeErrorDetails: false });
	const foreign = mockResponse();
	await handler({ method: 'GET', url: '/api/live-samples/status', headers: { host: 'localhost:4321', origin: 'https://evil.example' } }, foreign);
	assert.equal(foreign.statusCode, 403);
	assert.equal(foreign.getHeader('access-control-allow-origin'), undefined);
	assert.equal(foreign.getHeader('x-content-type-options'), 'nosniff');

	const unknown = mockResponse();
	await handler({
		method: 'GET',
		url: '/api/live-sample-image?url=https%3A%2F%2Fapi.drugsredalert.nl%2Fuploads%2Funknown.jpg',
		headers: { host: 'localhost:4321' },
	}, unknown);
	assert.equal(unknown.statusCode, 404);
	assert.match(unknown.body, /not part of the persisted live-sample dataset/i);
});

test('links Saferparty records to the working archive instead of stale 404 detail paths', () => {
	const html = `<a class="substance-link" href="/warnungen/atom-mdma-26447">
		<div class="card-title">MDMA</div><div class="warnungen--test">August 2026 / Zurich</div>
	</a>`;
	const [record] = parseSaferparty(html);
	assert.equal(record.sourceUrl, 'https://www.saferparty.ch/warnungen-archiv#atom-mdma-26447');
});

test('parses current Saferparty live API warnings and links them to a specific warning page', () => {
	const [record] = parseSaferpartyApi({ value: [{
		is_warningid: 'live-2026-08-22',
		is_submission_date: '2026-08-22T00:00:00Z',
		is_title: { is_title_de: '2-MMC verkauft als 4-MMC' },
		is_city: { is_name_en: 'Zurich' },
		is_institution: { is_name_en: 'DIZ' },
		is_warning_is_ingredient_warning: [{ is_substanzpublicname: '2-MMC' }],
	}] });
	assert.equal(record.id, 'saferparty:live-2026-08-22');
	assert.equal(record.date, '2026-08-22');
	assert.equal(record.location, 'Zurich (DIZ)');
	assert.equal(record.detectedText, '2-MMC');
	assert.equal(record.claimedText, '4-MMC');
	assert.equal(record.sourceUrl, 'https://www.saferparty.ch/warnung?detailsId=live-2026-08-22&warnung=2-MMC%20sold%20as%204-MMC');
});

test('merges Saferparty live warnings with the archive while preferring the live copy', () => {
	const live = { id: 'saferparty:live', sourceId: 'saferparty', title: 'Atom (MDMA)', date: '2026-08-22', location: 'Zurich (DIZ)', sourceUrl: 'https://www.saferparty.ch/warnungen?warnung=Atom' };
	const archive = { id: 'saferparty:/warnungen/atom-mdma-26447', sourceId: 'saferparty', title: 'Atom (MDMA)', date: '2026-08-22', location: 'Zürich (DIZ)', sourceUrl: 'https://www.saferparty.ch/warnungen-archiv#atom-mdma-26447' };
	const records = mergeSaferpartyRecords([live], [archive, { id: 'saferparty:old', sourceId: 'saferparty', title: 'Old sample', date: '2025-01-01', location: 'Bern', sourceUrl: 'archive' }]);
	assert.equal(records.length, 2);
	assert.equal(records.find((record) => record.title === 'Atom (MDMA)').sourceUrl, live.sourceUrl);
});

test('keeps every configured source option when a filtered payload only reports one source', () => {
	const definitions = [{ id: 'saferparty', label: 'Saferparty' }, { id: 'drugchecking-berlin', label: 'Drugchecking Berlin' }, { id: 'energycontrol', label: 'Energy Control' }];
	const options = mergeLiveSourceOptions(definitions, [{ id: 'saferparty', storedCount: 10 }]);
	assert.deepEqual(options.map((source) => source.id), definitions.map((source) => source.id));
	assert.equal(options[0].storedCount, 10);
});

test('uses both Austrian sources in the live source list', () => {
	assert.equal(SOURCE_CONFIG.triptalks.label, 'TripTalks Graz');
	assert.equal(SOURCE_CONFIG.energycontrol.label, 'Energy Control');
	assert.equal(SOURCE_CONFIG.trimbos.label, 'Trimbos Red Alert');
	assert.equal(SOURCE_CONFIG.trimbos.archiveUrl, 'https://drugsredalert.nl/zwartelijst/');
	assert.equal(SOURCE_CONFIG.checkit.label, 'checkit! Vienna');
	assert.equal(SOURCE_CONFIG.checkit.archiveUrl, 'https://checkit.wien/warnungen/');
});

test('parses first-party Trimbos Red Alert sample entries with English fields and source photos', () => {
	const [record] = parseTrimbosRedAlertArchive(`
		<article class="archive-article">
			<picture><img src="https://api.drugsredalert.nl/wp-content/uploads/2026/07/red-bull.jpg" alt="Red Bull"></picture>
			<p><strong>Plaatsingsdatum: </strong>02-jul-26</p>
			<p><strong>Naam: </strong>Red Bull</p>
			<p><strong>Kleur: </strong>Paars/roze</p>
			<p><strong>Omschrijving: </strong>Een ovale pil, aan de ene kant de tekst Red Bull.</p>
			<p><strong>Inhoud: </strong>In plaats van MDMA (XTC) zit er alleen PMMA in.</p>
			<p><strong>Opmerking: </strong>Gebruik deze pil daarom niet.</p>
		</article>
	`);

	assert.equal(record.sourceLabel, 'Trimbos Red Alert');
	assert.equal(record.date, '2026-07-02');
	assert.equal(record.claimedText, 'MDMA');
	assert.equal(record.detectedText, 'PMMA');
	assert.equal(record.displaySubstance, 'PMMA');
	assert.equal(record.contaminated, true);
	assert.equal(record.sampleDoses.length, 0);
	assert.equal(record.imageType, 'photo');
	assert.equal(record.imageLayout, 'side-by-side');
	assert.deepEqual(record.imageSources, ['https://api.drugsredalert.nl/wp-content/uploads/2026/07/red-bull.jpg']);
	assert.match(record.description, /oval tablet/i);
	assert.doesNotMatch(record.description, /Paars|pil|In plaats van|Gebruik deze/i);
});

test('keeps named Trimbos Red Alert co-substances without inventing an unknown one', () => {
	const [record] = parseTrimbosRedAlertArchive(`
		<article class="archive-article">
			<img src="https://api.drugsredalert.nl/wp-content/uploads/2026/07/bitcoin.jpg" alt="Roze Bitcoin">
			<p><strong>Plaatsingsdatum: </strong>02-jul-26</p>
			<p><strong>Naam: </strong>Roze Bitcoin</p>
			<p><strong>Inhoud: </strong>In plaats van MDMA (XTC) ook 3-CMC en enkele milligrammen van andere stoffen (ketamine, amfetamine/speed, cafeïne).</p>
		</article>
	`);

	assert.deepEqual(record.detectedSubstances, ['3-CMC', 'Ketamine', 'Amphetamine', 'Caffeine']);
	assert.equal(record.detectedSubstances.includes('Unknown substance'), false);
});


test('reads any Trimbos contents and what the pill was sold as', () => {
	const read = (contains, soldAs = 'XTC') => {
		const [record] = parseTrimbosRedAlertApi([{ id: 1, name: 'Test', date: '05-10-2026 13:54:50', description: 'Ronde pil', contains, soldAs, comment: '' }]);
		return [record.claimedText, ...record.detectedSubstances];
	};
	assert.deepEqual(read('mCPP'), ['MDMA', 'mCPP']);
	assert.deepEqual(read('N-ethylpentedrone (NEP) '), ['MDMA', 'NEP']);
	assert.deepEqual(read(' 3-CMC, 2-MMC en 4-BMC. '), ['MDMA', '3-CMC', '2-MMC', '4-BMC']);
	assert.deepEqual(read('naast MDMA ook 3-CMC en 4-BMC. '), ['MDMA', 'MDMA', '3-CMC', '4-BMC']);
	assert.deepEqual(read('PMMA en (soms) 2-MMC'), ['MDMA', 'PMMA', '2-MMC']);
	assert.deepEqual(read('PMMA in plaats van MDMA (XTC).'), ['MDMA', 'PMMA']);
	assert.deepEqual(read('N-Acetyl-2-bromo-4,5-dimethoxy-benzeneethanamine. ', '2C-B'), ['2C-B', 'N-Acetyl-2-bromo-4,5-dimethoxy-benzeneethanamine']);
	assert.deepEqual(read('Een kleine hoeveelheid van een onbekende stof van 20mg'), ['MDMA']);
	// Without "sold as", a pill with PMMA is not said to be sold as PMMA.
	assert.deepEqual(read('PMMA', ''), ['', 'PMMA']);
});

test('keeps the Trimbos photo of a pill whose name contains "logo", and says when there is no Red Alert', () => {
	const url = 'https://api.drugsredalert.nl/wp-content/uploads/2026/12/grijze-pil-Zeeland-3.jpg';
	const [record] = parseTrimbosRedAlertApi([{ id: 2188, name: 'Ronde pil zonder logo', date: '03-12-2026 10:52:00', image: { url }, contains: 'PMMA', soldAs: 'XTC', comment: 'Daarom is er voor deze pil geen Red Alert.' }]);
	assert.deepEqual(record.imageSources, [url]);
	assert.equal(record.imageType, 'photo');
	assert.match(record.description, /gave no Red Alert/);
});

test('parses Energy Control pill results with English substances, doses, and both photos', () => {
	const [record] = parseEnergyControlRecords([{
		image: 'https://api.energycontrol.org/pilltable/images/front.jpeg',
		image_rear: 'https://api.energycontrol.org/pilltable/images/rear.jpeg',
		pillweight: 543,
		color: 'Morado',
		diameter: 18,
		divisible: 1,
		logo: 'Pop Smoke',
		procedence: 'Barcelona',
		date: '2026-08-11',
		substances: [
			{ substance: 'MDMA', value: '231', unit: 'mg' },
			{ substance: 'Cafeína', value: '64', unit: 'mg' },
			{ substance: 'Lactosa', value: '', unit: '' },
		],
	}], 'MDMA');

	assert.equal(record.sourceId, 'energycontrol');
	assert.equal(record.title, 'Pop Smoke');
	assert.equal(record.date, '2026-08-11');
	assert.equal(record.location, 'Barcelona');
	assert.equal(record.displaySubstance, 'Multiple substances');
	assert.deepEqual(record.detectedSubstances, ['MDMA', 'Caffeine']);
	assert.deepEqual(record.sampleDoses, [
		{ substance: 'MDMA', value: 231, unit: 'mg' },
		{ substance: 'Caffeine', value: 64, unit: 'mg' },
	]);
	assert.equal(record.sampleDose, 231);
	assert.equal(record.doseSubstance, 'MDMA');
	assert.equal(record.contaminated, true);
	assert.deepEqual(record.imageSources, [
		'https://api.energycontrol.org/pilltable/images/front.jpeg',
		'https://api.energycontrol.org/pilltable/images/rear.jpeg',
	]);
	assert.match(record.description, /Pill weight: 543 mg/);
	assert.doesNotMatch(record.detectedText, /Lactose/);
});

test('marks Energy Control contamination even when the target has no quantified dose', () => {
	const [record] = parseEnergyControlRecords([{
		logo: 'Unquantified sample',
		date: '2026-08-10',
		substances: [
			{ substance: 'MDMA', value: '', unit: '' },
			{ substance: 'Caffeine', value: '20', unit: 'mg' },
		],
	}], 'MDMA');

	assert.equal(record.contaminated, true);
});

test('discovers only first-party Berlin warning archive articles', () => {
	const links = parseBerlinArchiveLinks(`
		<a href="/aktuelle-warnungen?view=article&amp;id=78:warnungen-archiv-februar-2025-bis-maerz-2025&amp;catid=2:uncategorised">Older warnings</a>
		<a href="https://example.test/aktuelle-warnungen?id=77:warnungen-archiv">External archive</a>
		<a href="/aktuelle-warnungen">Current warnings</a>
	`);
	assert.deepEqual(links, [
		'https://drugchecking.berlin/aktuelle-warnungen?view=article&id=78:warnungen-archiv-februar-2025-bis-maerz-2025&catid=2:uncategorised',
	]);
});

test('searches TripTalks with every supplied substance alias without duplicates', () => {
	assert.deepEqual(tripTalksSearchTermsFor('MDMA', ['Ecstasy', 'XTC', 'Molly', 'MDMA']), ['MDMA', 'Ecstasy', 'XTC', 'Molly']);
	assert.deepEqual(tripTalksSearchTermsFor('2C-B', ['2CB']), ['2C-B', '2CB']);
	assert.deepEqual(recordMatchingAliasesFor(['E', 'X', 'MD', 'XTC', 'Molly']), ['XTC', 'Molly']);
});

test('normalizes syndicated TripTalks search results back to the first-party Graz warning URL', () => {
	const html = `<div class="results-entry" data-document-id="source/tx_news_domain_model_news/99437"
		data-document-url="https://www.caritas-steiermark.at/ueber-uns/news-presse/news-detailansicht/news/99437-xtc-dagobert-duck/"></div>`;
	assert.deepEqual(parseTripTalksSearchLinks(html), [
		'https://triptalks.at/warnungen/graz/detailansicht/news/99437-xtc-dagobert-duck/',
	]);
});

test('parses the omitted Dagobert Duck warning date, amount, and photos', () => {
	const sourceUrl = 'https://triptalks.at/warnungen/graz/detailansicht/news/99437-xtc-dagobert-duck/';
	const record = parseTripTalksRecord(`<main>
		<time itemprop="datePublished" datetime="2026-01-302026"></time>
		<time itemprop="datePublished" datetime="2026-01-30"></time>
		<img src="/fileadmin/_processed_/8/8/csm_260126KL06_1_42e576c2c0.jpg">
		<img src="/fileadmin/_processed_/3/e/csm_260126KL06_2_d3ce6a95f9.jpg">
		<h1 itemprop="headline">XTC - Dagobert Duck</h1>
		<div itemprop="articleBody"><p>Als MDMA-Pille (Ecstasy/XTC) zur Analyse abgegeben.</p>
		<p>TatsÃ¤chlicher Inhaltsstoff: MDMA*HCl: 269,2 mg</p></div>
	</main>`, sourceUrl);
	assert.equal(record.title, 'Dagobert Duck');
	assert.equal(record.date, '2026-01-30');
	assert.equal(record.claimedText, 'MDMA');
	assert.deepEqual(record.sampleDoses, [{ substance: 'MDMA', value: 269.2, unit: 'mg' }]);
	assert.equal(record.imageSources.length, 2);
});

test('parses first-party TripTalks warning pages with photos and every reported amount', () => {
	const sourceUrl = 'https://triptalks.at/warnungen/graz/detailansicht/news/100021-mdma-koffein-amphetamin-ketamin/';
	const html = `<main>
		<time itemprop="datePublished" datetime="2026-05-08"></time>
		<img src="/fileadmin/_processed_/3/6/csm_sample.jpg">
		<h1 itemprop="headline">MDMA-Pille + Koffein + Amphetamin + Ketamin</h1>
		<div itemprop="articleBody">
			<p>Als <strong>MDMA</strong> zur Analyse abgegeben.</p>
			<p>Tatsächliche Inhaltsstoffe:</p>
			<ul><li>MDMA*HCl: 576 mg/g</li><li>Koffein: 181 mg/g</li><li>Amphetamin*Sulfat: 72 mg/g</li><li>Ketamin*HCl: 67 mg/g</li></ul>
		</div>
	</main>`;
	const record = parseTripTalksRecord(html, sourceUrl);

	assert.equal(record.sourceId, 'triptalks');
	assert.equal(record.date, '2026-05-08');
	assert.equal(record.title, 'MDMA-pill + Caffeine + Amphetamine + Ketamine');
	assert.equal(record.claimedText, 'MDMA');
	assert.equal(record.displaySubstance, 'Multiple substances');
	assert.deepEqual(record.sampleDoses, [
		{ substance: 'MDMA', value: 576, unit: 'mg/g' },
		{ substance: 'Caffeine', value: 181, unit: 'mg/g' },
		{ substance: 'Amphetamine', value: 72, unit: 'mg/g' },
		{ substance: 'Ketamine', value: 67, unit: 'mg/g' },
	]);
	assert.match(record.imageUrl, /csm_sample\.jpg$/);
	assert.doesNotMatch(record.summary, /Koffein|Amphetamin\b|Ketamin\b/);
	assert.deepEqual(parseTripTalksSearchLinks(`<a href="${sourceUrl}">result</a>`), [sourceUrl]);
	assert.equal(parseTripTalksPageCount('<a href="?tx_solr%5Bpage%5D=2">2</a><a href="?tx_solr%5Bpage%5D=7">7</a>'), 7);
	assert.equal(parseTripTalksArchivePageCount('<a href="/warnungen/graz/page-38/#news-container">38</a>'), 38);
	assert.deepEqual(tripTalksArchivePageUrlsFor(38, 'recent'), ['https://triptalks.at/warnungen/graz/']);
	assert.deepEqual(tripTalksArchivePageUrlsFor(3, 'older'), [
		'https://triptalks.at/warnungen/graz/page-2/',
		'https://triptalks.at/warnungen/graz/page-3/',
	]);
});

test('keeps TripTalks pill metadata out of the detected-substance result', () => {
	const record = parseTripTalksRecord(`<main>
		<time itemprop="datePublished" datetime="2026-03-302026"></time>
		<time itemprop="datePublished" datetime="2026-03-30"></time>
		<img src="/fileadmin/_processed_/e/1/csm_260330KL13_1_6496f383dc.jpg">
		<img src="/fileadmin/_processed_/1/8/csm_260330KL13_2_019a90a018.jpg">
		<img src="/fileadmin/_processed_/e/1/csm_260330KL13_1_21bcd7ca5c.jpg">
		<h1>XTC - My Brand</h1>
		<div itemprop="articleBody">
			<p>Als MDMA zur Analyse abgegeben.</p>
			<p>Tatsächliche Inhaltsstoffe: MDMA*HCl Tab.1: 275,8 mg MDMA*HCl Tab.2: 236,6 mg MDMA*HCl Tab.3: 240,5 mg</p>
			<p>Logo: My brand Rückseite: Bruchrille Gesamtgewicht Tab.1: 515,5 mg</p>
		</div>
	</main>`, 'https://triptalks.at/warnungen/graz/detailansicht/news/99805-xtc-my-brand/');

	assert.equal(record.date, '2026-03-30');
	assert.equal(record.displaySubstance, 'MDMA');
	assert.deepEqual(record.sampleDoses, [
		{ substance: 'MDMA', value: 275.8, unit: 'mg' },
		{ substance: 'MDMA', value: 236.6, unit: 'mg' },
		{ substance: 'MDMA', value: 240.5, unit: 'mg' },
	]);
	assert.equal(record.imageSources.length, 2);
	assert.doesNotMatch(record.detectedText, /Gesamtgewicht|Rückseite|515\.5/);
});

test('parses current Drugchecking Berlin modal markup into an English sample record', () => {
	const html = `
		<div id="z-26-0531" class="uk-flex-top" uk-modal>
			<p><img src="/images/warnungen/Z260531VS.jpg#joomlaImage://local-images/warnungen/Z260531VS.jpg" alt="MDMA sample"></p>
			<p><img src="/images/warnungen/Z260531HS.jpg" alt="MDMA sample back"></p>
			<p><img src="/images/warnungen/Z260532.jpg" alt="Adjacent warning"></p>
			<h1><strong>Maybach / NL</strong></h1>
			<h3><strong>Wirkstoffe und Menge:</strong></h3>
			<p>103,8 mg MDMA-Hydrochlorid</p>
			<p>25,8 mg 4-MMC-Hydrochlorid</p>
			<h3><strong>Abgabe der Probe:</strong></h3>
			<p>04. August 2026 in Berlin</p>
		</div>`;
	const [record] = parseBerlin(html);
	assert.equal(record.title, 'Maybach / NL');
	assert.equal(record.date, '2026-08-04');
	assert.equal(record.sampleDose, 103.8);
	assert.equal(record.doseSubstance, 'MDMA');
	assert.deepEqual(record.sampleDoses, [
		{ substance: 'MDMA', value: 103.8, unit: 'mg' },
		{ substance: '4-MMC', value: 25.8, unit: 'mg' },
	]);
	assert.equal(record.displaySubstance, 'Multiple substances');
	assert.match(record.imageUrl, /Z260531VS\.jpg$/);
	assert.deepEqual(record.imageSources.map((value) => new URL(value).pathname.split('/').at(-1)), ['Z260531VS.jpg', 'Z260531HS.jpg']);
	assert.doesNotMatch(record.summary, /Wirkstoffe|Abgabe der Probe/);
});

test('keeps the current Berlin warnings page when merging older archive pages', () => {
	const records = mergeBerlinRecords([
		{
			url: 'https://drugchecking.berlin/aktuelle-warnungen',
			html: `<div id="z-26-0500" class="uk-flex-top" uk-modal>
				<h1>Current warning</h1><h3>Abgabe der Probe:</h3><p>11. August 2026 in Berlin</p>
			</div>`,
		},
		{
			url: 'https://drugchecking.berlin/aktuelle-warnungen?view=article&amp;id=78:warnungen-archiv-februar-2025-bis-maerz-2025',
			html: `<div id="z-25-0100" class="uk-flex-top" uk-modal>
				<h1>Archived warning</h1><h3>Abgabe der Probe:</h3><p>11. August 2025 in Berlin</p>
			</div>`,
		},
	]);

	assert.equal(records.length, 2);
	assert.deepEqual(records.map((record) => record.date).sort().reverse(), ['2026-08-11', '2025-08-11']);
});

test('prefers the Berlin sample image date over stale archived prose', () => {
	const [record] = parseBerlin(`<div id="V-24-0041" class="uk-flex-top" uk-modal>
		<p><img src="/images/warnungen/V-24-0041.jpg" alt="Cocaine, 23.01.2024 (Berlin)"></p>
		<h1>Cocaine verunreinigt mit zwei unbekannten Substanzen</h1>
		<h3>Wirkstoffe und Menge:</h3><p>Kokain-Hydrochlorid: 71,2 %</p>
		<h3>Abgabe der Probe:</h3><p>23. Januar 2023 in Berlin</p>
	</div>`, 'https://drugchecking.berlin/aktuelle-warnungen?view=article&id=71:warnungen-archiv-januar-bis-maerz-2024');
	assert.equal(record.date, '2024-01-23');
});

test('keeps a Berlin warning scoped to its own modal and dose row', () => {
	const html = `<div class="grid-hover">
		<a href="#V-31-0133"><img src="/images/warnungen/V-23-0133.jpg" alt="Tesla, hochdosiertes MDMA, 24.10.2023 (Berlin)"></a>
		<div id="V-31-0133" class="uk-flex-top" uk-modal>
			<div class="uk-modal-dialog"><p><img src="/images/warnungen/V-23-0133.jpg" alt="Tesla, hochdosiertes MDMA, 24.10.2023 (Berlin)"></p>
			<h1>Tesla</h1><h2>Wirkstoffe und Menge:</h2>
			<p>106,7 mg MDMA-Hydrochlorid<br>Achtung, es besteht Verwechslungsgefahr mit der extrem hoch dosierten (229,5 mg MDMA-Hydrochlorid) Tesla-Tablette.</p>
			<h2>Abgabe der Probe:</h2><p>24. Oktober 2023 in Berlin</p></div>
		</div>
		<a href="#F-23-0279"><img src="/images/warnungen/F-23-0279.jpg" alt="Adjacent warning, 24.10.2023 (Berlin)"></a>
		<div id="F-23-0279" class="uk-flex-top" uk-modal><div class="uk-modal-dialog"><h1>Adjacent</h1></div></div>
	</div>`;
	const [record] = parseBerlin(html);
	assert.equal(record.date, '2023-10-24');
	assert.deepEqual(record.sampleDoses, [{ substance: 'MDMA', value: 106.7, unit: 'mg' }]);
	assert.deepEqual(record.imageSources, ['https://drugchecking.berlin/images/warnungen/V-23-0133.jpg']);
});

test('keeps Berlin percentage results as separate clean substances', () => {
	const html = `<div id="z-26-0426" class="uk-flex-top" uk-modal>
		<h1>2C-B, verunreinigt mit MDMA</h1>
		<h3>Wirkstoffe und Menge:</h3>
		<p>2C-B-Hydrochlorid: 2,8 %</p>
		<p>MDMA-Hydrochlorid: 1,1 %</p>
		<h3>Abgabe der Probe:</h3>
		<p>30. Juni 2026 in Berlin</p>
	</div>`;
	const [record] = parseBerlin(html);

	assert.equal(record.date, '2026-06-30');
	assert.equal(record.detectedText, '2C-B-hydrochloride: 2,8 %, MDMA-hydrochloride: 1,1 %');
	assert.deepEqual(record.sampleDoses, [
		{ substance: '2C-B', value: 2.8, unit: '%' },
		{ substance: 'MDMA', value: 1.1, unit: '%' },
	]);
	assert.equal(record.displaySubstance, 'Multiple substances');
	assert.doesNotMatch(record.detectedText, /verunreinigt|contaminated/);
});

test('parses Berlin numbered result rows without falling back to the warning title', () => {
	const html = `<div id="Z-25-0373" class="uk-flex-top" uk-modal>
		<h1>2C-B-Hydrochlorid, verunreinigt mit Koffein, Paracetamol und 2C-H-Hydrochlorid</h1>
		<h3>Wirkstoffe und Menge:</h3>
		<p>1 2C-B-Hydrochlorid 65 % 2 Koffein 2,2 % 3 Paracetamol 1,6 % 4 2C-H-Hydrochlorid ohne Mengenbestimmung</p>
		<h3>Abgabe der Probe:</h3><p>22. Juli 2025 in Berlin</p>
	</div>`;
	const [record] = parseBerlin(html);

	assert.deepEqual(record.sampleDoses, [
		{ substance: '2C-B', value: 65, unit: '%' },
		{ substance: 'Caffeine', value: 2.2, unit: '%' },
		{ substance: 'Paracetamol', value: 1.6, unit: '%' },
	]);
	assert.match(record.detectedText, /2C-H-hydrochloride: amount not determined/);
	assert.doesNotMatch(record.detectedText, /verunreinigt|Koffein|\bund\b/);
});

test('keeps a decimal-comma amount attached to its substance group', () => {
	const groups = buildSubstanceGroups({
		detectedText: 'MDMA-hydrochloride: 128,6 mg',
		sampleDose: 128.6,
		sampleDoseUnit: 'mg',
		doseSubstance: 'MDMA',
	}, 'MDMA', null);

	assert.deepEqual(groups.map((group) => group.label), ['MDMA']);
	assert.equal(groups[0].reportedDose, '128.6 mg');
});

test('labels the exact dose-table band including below threshold', () => {
	const profile = {
		sourceLabel: 'PsychonautWiki',
		route: { rows: [
			{ tier: 'threshold', value: '5 mg' },
			{ tier: 'light', value: '10-15 mg' },
			{ tier: 'common', value: '15-25 mg' },
		] },
	};
	const below = dosePresentationForCandidates([{ substance: '2C-B', value: 3, unit: 'mg' }], profile);
	const low = dosePresentationForCandidates([{ substance: '2C-B', value: 12, unit: 'mg' }], profile);

	assert.equal(below.tier, 'below-threshold');
	assert.equal(below.tierLabel, 'Below Threshold');
	assert.equal(below.range, 'Below 5 mg');
	assert.equal(low.tier, 'light');
	assert.equal(low.tierLabel, 'Low');

	const singleRange = dosePresentationForCandidates([{ substance: 'PMMA', value: 48.3, unit: 'mg' }], {
		sourceLabel: 'PsychonautWiki',
		route: { rows: [{ tier: 'common', value: '100-120 mg' }] },
	});

	assert.equal(singleRange.tier, 'below-threshold');
	assert.equal(singleRange.tierLabel, 'Below Common');
	assert.equal(singleRange.range, 'Below 100-120 mg');
});

test('converts mass units before classifying sample doses and handles thousands separators, qualifiers, and incompatible units', () => {
	const fentanylProfile = {
		sourceLabel: 'PsychonautWiki',
		route: {
			unit: 'µg',
			rows: [
				{ tier: 'threshold', value: '10 µg' },
				{ tier: 'light', value: '10-25 µg' },
				{ tier: 'common', value: '25-50 µg' },
				{ tier: 'strong', value: '50-75 µg' },
				{ tier: 'heavy', value: '75+ µg' },
			],
		},
	};
	const halfMgFentanyl = dosePresentationForCandidates([{ substance: 'Fentanyl', value: 0.5, unit: 'mg' }], fentanylProfile);
	assert.equal(halfMgFentanyl.tier, 'heavy');
	assert.equal(halfMgFentanyl.tierLabel, 'Heavy');
	assert.equal(halfMgFentanyl.range, '75+ µg');

	const mgProfile = {
		sourceLabel: 'PsychonautWiki',
		route: {
			unit: 'mg',
			rows: [
				{ tier: 'threshold', value: '< 5 mg' },
				{ tier: 'light', value: '10-15 mg' },
			],
		},
	};
	const microgramSample = dosePresentationForCandidates([{ substance: '2C-B', value: 500, unit: 'µg' }], mgProfile);
	assert.equal(microgramSample.tier, 'below-threshold');
	assert.equal(microgramSample.range, 'Below 5 mg');

	const thousandsProfile = {
		sourceLabel: 'SubstanceWiki',
		route: {
			unit: 'µg',
			rows: [
				{ tier: 'strong', value: '800-1,300 µg' },
				{ tier: 'heavy', value: '> 1,300 µg' },
			],
		},
	};
	const atBoundary = dosePresentationForCandidates([{ substance: '25I-NBOH', value: 1.3, unit: 'mg' }], thousandsProfile);
	assert.equal(atBoundary.tier, 'strong');
	const aboveBoundary = dosePresentationForCandidates([{ substance: '25I-NBOH', value: 1.5, unit: 'mg' }], thousandsProfile);
	assert.equal(aboveBoundary.tier, 'heavy');

	const bodyWeightProfile = {
		sourceLabel: 'PsychonautWiki',
		route: {
			unit: 'mg/kg of body weight',
			rows: [{ tier: 'common', value: '1-2 mg/kg' }],
		},
	};
	const incompatible = dosePresentationForCandidates([{ substance: 'Ketamine', value: 50, unit: 'mg' }], bodyWeightProfile);
	assert.equal(incompatible.tier, 'unclassified');
});

test('groups every shared sample feed by month and keeps undated records separate', () => {
	const groups = groupRecordsByMonth([
		{ id: 'june-1', date: '2026-06-30' },
		{ id: 'june-2', date: '2026-06-01' },
		{ id: 'may', date: '2026-05-28' },
		{ id: 'unknown', date: '' },
	]);

	assert.deepEqual(groups.map((group) => group.key), ['2026-06', '2026-05', 'date-unavailable']);
	assert.deepEqual(groups[0].records.map((record) => record.id), ['june-1', 'june-2']);
	assert.equal(groups[2].label, 'Date unavailable');
});

test('uses the same meaningful local description preference as substance pages', () => {
	assert.equal(bestLocalSummary(
		{ summary: 'Summary sheet: 2C-B 2C-B' },
		{ summary: 'A popular psychedelic in the phenethylamine family.' },
	), 'A popular psychedelic in the phenethylamine family.');
});

test('date ranges anchor to the newest valid source month and exclude future dates', () => {
	const records = [
		{ id: 'august', date: '2026-08-10' },
		{ id: 'july', date: '2026-07-10' },
		{ id: 'february', date: '2026-02-10' },
		{ id: 'future', date: '2031-10-24' },
		{ id: 'unknown', date: '' },
	];
	const now = Date.UTC(2026, 7, 14);

	assert.deepEqual(recordsForLiveRange(records, 'latest', now).map((record) => record.id), ['august']);
	assert.deepEqual(recordsForLiveRange(records, '6m', now).map((record) => record.id), ['august', 'july']);
	assert.deepEqual(recordsForLiveRange(records, 'all', now).map((record) => record.id), ['august', 'july', 'february', 'unknown']);
});

test('card names keep the substance separate from microgram doses', () => {
	assert.equal(cardSubstanceLabel({ displaySubstance: 'LSD 164 µg' }, 'LSD'), 'LSD');
	assert.equal(cardSubstanceLabel({ displaySubstance: 'LSD 164 Âµg' }, 'LSD'), 'LSD');
});

test('uses the shared no-photo state when Drug Lab only supplies publisher artwork', () => {
	const html = `<a href="/echantillon/2026-4151/" class="box_resultat">
		<img src="/wp-content/uploads/2022/05/type-empathogene-300x240.jpg">
		<div class="titre">MDMA</div><div class="name">Acheté comme 4-MMC</div><div class="date">11/08/2026</div>
		<div class="legende">Photo d'illustration</div>
	</a>`;
	const [record] = parseDrugLabIndex(html, 'https://druglab.fr/resultats/');
	assert.equal(record.claimedText, '4-MMC');
	assert.equal(record.imageUrl, '');
	assert.deepEqual(record.imageSources, []);
	assert.equal(record.imageType, 'none');
	assert.equal(record.displaySubstance, 'MDMA');
});

test('takes the photos Drug Lab adds after it first showed a stock picture', () => {
	const tile = (image, caption = '') => parseDrugLabIndex(`<a href="/echantillon/2026-2921/" class="box_resultat">
		<img src="/wp-content/uploads/${image}-300x240.jpg">
		<div class="titre">MDMA 256 mg</div><div class="name">Acheté comme MDMA</div><div class="date">29/12/2026</div>
		<div class="legende">${caption}</div>
	</a>`, 'https://druglab.fr/resultats/')[0];
	const early = tile('2022/05/MD66', "Photo d'illustration"), later = tile('2026/12/MD749_R');
	const waiting = new Set([early.sourceRecordId]);
	assert.equal(gainedPhoto(early, waiting), false);
	assert.equal(gainedPhoto(later, waiting), true);
	assert.equal(gainedPhoto(later, new Set()), false);

	const page = '<main><h1>MDMA 256 mg</h1><img src="/wp-content/uploads/2026/12/MD749_R-600x480.jpg"><img src="/wp-content/uploads/2026/12/MD749_V-600x480.jpg"></main>';
	assert.deepEqual(enrichDrugLabRecord(page, later, '').imageSources.map((url) => url.split('/').pop()), ['MD749_R-600x480.jpg', 'MD749_V-600x480.jpg']);
	assert.deepEqual(enrichDrugLabRecord('<main><h1>MDMA 256 mg</h1></main>', later, '').imageSources.map((url) => url.split('/').pop()), ['MD749_R-300x240.jpg']);
});

test('uses the Mephedrone entry for Drug Lab synonym labels', () => {
	assert.equal(canonicalSampleSubstanceLabel('4-MMC / Mephedrone'), 'Mephedrone');
	assert.equal(canonicalSampleSubstanceLabel('4-MMC / Mephedrone, Creatine'), 'Mephedrone, Creatine');
});

test('serves the statistics by name, says when nothing changed, and refuses other paths', async (t) => {
	const { mkdir, readFile, rm, writeFile } = await import('node:fs/promises');
	const { LIVE_SAMPLE_STORE_DIRECTORY } = await import('../scripts/live-sample-storage.mjs');
	const path = await import('node:path');
	const folder = path.join(LIVE_SAMPLE_STORE_DIRECTORY, 'statistics'), pointer = path.join(folder, 'current.json'), version = 'feedfacefeedface';
	const before = await readFile(pointer, 'utf8').catch(() => '');
	t.after(async () => {
		await rm(path.join(folder, version), { recursive: true, force: true });
		await (before ? writeFile(pointer, before) : rm(pointer, { force: true }));
	});
	await mkdir(path.join(folder, version, 'drugs'), { recursive: true });
	await writeFile(path.join(folder, version, 'drugs', 'mdma.json'), '{"substance":"mdma"}');
	await writeFile(pointer, JSON.stringify({ format: 1, version }));
	const handler = createLiveSamplesHandler(), get = async (file, headers = {}, method = 'GET') => { const response = mockResponse(); await handler({ method, url: `/api/live-samples/statistics?file=${file}`, headers }, response); return response; };
	const found = await get('drugs/mdma');
	assert.equal(found.statusCode, 200);
	assert.equal(String(found.body), '{"substance":"mdma"}');
	assert.match(found.getHeader('Cache-Control'), /max-age=300/);
	assert.equal((await get('drugs/mdma', { 'if-none-match': found.getHeader('ETag') })).statusCode, 304);
	assert.equal((await get('drugs/other')).statusCode, 404);
	for (const name of ['../current', 'drugs/..%2F..%2Fcurrent', 'current', '%2Fetc%2Fpasswd']) assert.equal((await get(name)).statusCode, 400, name);
	assert.equal((await get('drugs/mdma', {}, 'POST')).statusCode, 405);
});

test('the dev server and the production server let every gateway route through', async () => {
	const { readFile } = await import('node:fs/promises');
	const routes = async (file) => new Set((await readFile(new URL(`../${file}`, import.meta.url), 'utf8')).match(/'\/api\/[a-z-]+(?:\/[a-z-]+)?'/g));
	const gateway = await routes('scripts/live-samples-gateway.mjs');
	assert.ok(gateway.has("'/api/live-samples/statistics'"));
	const allowed = new Map(await Promise.all(['astro.config.mjs', 'scripts/serve-production-pwa.mjs'].map(async (file) => [file, await routes(file)])));
	for (const [file, list] of allowed) assert.deepEqual([...gateway].filter((route) => !list.has(route)), [], file);
});
