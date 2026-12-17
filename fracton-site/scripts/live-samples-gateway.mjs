import { createServer } from 'node:http';
import { SAMPLE_SOURCE_CONFIG } from '../src/lib/sample-sources.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile as readFileAsync, rename as renameAsync, rm as rmAsync, writeFile as writeFileAsync } from 'node:fs/promises';
import { normalizeSubstanceWikiProfile } from '../src/lib/substancewiki-profile.mjs';
import { projectSubstanceWikiProfile } from '../src/lib/substancewiki-projection.mjs';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { brotliCompress, constants as zlibConstants, deflateSync, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import {
	containsTarget,
	canonicalSampleSubstanceLabel,
	filterLiveRecords,
	isSampleShareCode,
	isoDateFromText,
	normalizeLiveRecord,
	normalizeText,
	sortLiveRecords,
	sampleShareCode,
	splitSubstanceText,
	targetAliases,
} from '../src/lib/live-sample-utils.mjs';
import {
	LIVE_SAMPLE_STORE_DIRECTORY,
	liveClientRecordFor,
	liveSampleRecordsVersion,
	liveSampleStoreSummary,
	readPersistedLiveRecordBySourceUrl,
	prepareLiveSampleRecords,
	readPersistedLiveRecords,
	readSampleStore,
} from './live-sample-storage.mjs?gateway-storage=v7';
import {
	imageContentTypeFromBytes,
	drugLabImageKind,
	isSaferpartyImageUrl,
	saferpartyFullImageUrl,
	SAFERPARTY_API_URL,
	SAFERPARTY_API_KEY,
	SAFERPARTY_IMAGE_HEADERS,
	SAFERPARTY_IMAGE_HOST,
} from '../src/lib/live-sample-image.mjs';
import {
	KYSNZ_PILL_LIBRARY_DATA_URL,
	KYSNZ_PILL_LIBRARY_LABEL,
	KYSNZ_PILL_LIBRARY_SOURCE_ID,
	KYSNZ_PILL_LIBRARY_URL,
	parseKnowYourStuffPillLibrary,
} from '../src/lib/knowyourstuff-pill-library.mjs';

const REQUEST_TIMEOUT_MS = 20_000;
const SOURCE_DEADLINE_MS = 5_000;
const SAFERPARTY_SOURCE_DEADLINE_MS = 35_000;
const DRUGLAB_SOURCE_DEADLINE_MS = 22_000;
const BERLIN_SOURCE_DEADLINE_MS = 35_000;
const TRIPTALKS_SOURCE_DEADLINE_MS = 35_000;
const ENERGY_CONTROL_SOURCE_DEADLINE_MS = 25_000;
const TRIMBOS_SOURCE_DEADLINE_MS = 12_000;
const KYSNZ_SOURCE_DEADLINE_MS = 22_000;
const TRIPTALKS_MAX_SEARCH_PAGES = 12;
const TRIPTALKS_MAX_ARCHIVE_PAGES = 500;
const TRIPTALKS_INCREMENTAL_PAGE_LIMIT = 16;
const SAFERPARTY_MAX_ARCHIVE_PAGES = 100;
const SAFERPARTY_API_PAGE_SIZE = 100;
const SAFERPARTY_MAX_API_PAGES = 100;
const SAFERPARTY_DETAIL_CONCURRENCY = 2;
const SAFERPARTY_API_RETRIES = 4;
const DRUGLAB_MAX_ARCHIVE_PAGES = 500;
const CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_LIMIT = 60;
const MINIMUM_SOURCE_COVERAGE = 18;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PDF_BYTES = 24 * 1024 * 1024;
const MAX_PDF_PAGES = 16;
const MAX_PDF_IMAGE_PIXELS = 2_000_000;
const MAX_PDF_IMAGES_PER_PAGE = 21;
const MAX_PDF_MEDIA_BYTES_PER_PAGE = 24 * 1024 * 1024;
const MAX_PDF_MEDIA_BYTES_PER_DOCUMENT = 48 * 1024 * 1024;
const CHECKIT_INDEX_PAGES = 8;
const CHECKIT_MAX_RECORDS = 36;

const knownSourceIdsFor = (knownIds) => knownIds instanceof Set
	? knownIds
	: new Set(Array.isArray(knownIds) ? knownIds.map((value) => String(value || '').trim()).filter(Boolean) : []);

const sourceRecordKeysFor = (record) => [record?.sourceRecordId, record?.id]
	.map((value) => String(value || '').trim())
	.filter(Boolean);

export const filterKnownSourceRecords = (records = [], knownIds = new Set()) => {
	const known = knownSourceIdsFor(knownIds);
	return (Array.isArray(records) ? records : []).filter((record) => !sourceRecordKeysFor(record).some((key) => known.has(key)));
};

const isKnownSourceRecord = (record, knownIds) => sourceRecordKeysFor(record).some((key) => knownSourceIdsFor(knownIds).has(key));

const integerSetting = (name, fallback, minimum, maximum) => {
	const parsed = Number.parseInt(String(process.env[name] || ''), 10);
	return Number.isFinite(parsed) ? Math.max(minimum, Math.min(parsed, maximum)) : fallback;
};

// Serving the site must not start a crawler unless explicitly opted in.
const autoSyncEnabled = /^(?:1|true|yes)$/iu.test(String(process.env.LIVE_SAMPLES_AUTO_SYNC || '0'));
const autoSyncIntervalMs = integerSetting('LIVE_SAMPLES_SYNC_INTERVAL_HOURS', 24, 1, 168) * 60 * 60 * 1000;
const autoSyncStartDelayMs = integerSetting('LIVE_SAMPLES_SYNC_START_DELAY_MINUTES', 1, 0, 60) * 60 * 1000;

export const startAutomaticSampleSync = (server) => {
	if (!autoSyncEnabled) {
		console.log('[live-samples scheduler] Automatic sync disabled. Run npm run sync:samples to sync manually.');
		return;
	}

	const projectRoot = fileURLToPath(new URL('..', import.meta.url));
	const syncScript = fileURLToPath(new URL('./sync-live-samples.mjs', import.meta.url));
	let syncProcess = null;
	let nextTimer = null;

	const runSync = () => {
		if (syncProcess) {
			console.log('[live-samples scheduler] Previous sync is still running; waiting for it before scheduling the next run.');
			return;
		}
		console.log('[live-samples scheduler] Starting scheduled sample sync.');
		syncProcess = spawn(process.execPath, [syncScript], {
			cwd: projectRoot,
			env: process.env,
			stdio: ['ignore', 'pipe', 'pipe'],
		});
		syncProcess.stdout.on('data', (chunk) => process.stdout.write(`[live-samples sync] ${chunk}`));
		syncProcess.stderr.on('data', (chunk) => process.stderr.write(`[live-samples sync] ${chunk}`));
		syncProcess.once('error', (error) => {
			console.error(`[live-samples scheduler] Could not start sync: ${String(error?.message || error)}`);
		});
		syncProcess.once('close', (code, signal) => {
			if (code === 0) console.log('[live-samples scheduler] Scheduled sample sync completed.');
			else console.error(`[live-samples scheduler] Scheduled sample sync failed (code ${code ?? 'unknown'}${signal ? `, signal ${signal}` : ''}); existing sample data remains active.`);
			syncProcess = null;
			nextTimer = setTimeout(runSync, autoSyncIntervalMs);
			nextTimer.unref?.();
		});
	};

	const startTimer = setTimeout(runSync, autoSyncStartDelayMs);
	startTimer.unref?.();
	console.log(`[live-samples scheduler] Automatic sync enabled every ${autoSyncIntervalMs / (60 * 60 * 1000)} hour(s).`);

	server.once('close', () => {
		clearTimeout(startTimer);
		if (nextTimer) clearTimeout(nextTimer);
		if (syncProcess) syncProcess.kill();
	});
};

export class GatewayBusyError extends Error {
	constructor(message = 'The media processor is busy. Try again shortly.') {
		super(message);
		this.name = 'GatewayBusyError';
		this.code = 'GATEWAY_BUSY';
		this.statusCode = 503;
	}
}

export const createConcurrencyLimiter = ({ concurrency = 2, maxQueue = 24 } = {}) => {
	const maximumActive = Math.max(1, Math.floor(concurrency));
	const maximumQueued = Math.max(0, Math.floor(maxQueue));
	let active = 0;
	const queue = [];

	const start = (job) => {
		active += 1;
		Promise.resolve()
			.then(job.operation)
			.then(job.resolve, job.reject)
			.finally(() => {
				active -= 1;
				const next = queue.shift();
				if (next) start(next);
			});
	};

	const schedule = (operation) => new Promise((resolve, reject) => {
		if (typeof operation !== 'function') {
			reject(new TypeError('A concurrency-limited operation must be a function'));
			return;
		}
		const job = { operation, resolve, reject };
		if (active < maximumActive) {
			start(job);
			return;
		}
		if (queue.length >= maximumQueued) {
			reject(new GatewayBusyError());
			return;
		}
		queue.push(job);
	});
	Object.defineProperties(schedule, {
		active: { get: () => active },
		queued: { get: () => queue.length },
	});
	return schedule;
};

export const createBoundedTtlCache = ({
	maxEntries = 16,
	maxBytes = Number.POSITIVE_INFINITY,
	ttlMs = CACHE_TTL_MS,
	sizeOf = () => 1,
	now = () => Date.now(),
} = {}) => {
	const entries = new Map();
	let totalBytes = 0;
	const remove = (key) => {
		const entry = entries.get(key);
		if (!entry) return false;
		entries.delete(key);
		totalBytes -= entry.bytes;
		return true;
	};
	const cache = {
		get(key) {
			const entry = entries.get(key);
			if (!entry) return undefined;
			if (entry.expiresAt <= now()) {
				remove(key);
				return undefined;
			}
			entries.delete(key);
			entries.set(key, entry);
			return entry.value;
		},
		set(key, value) {
			remove(key);
			const bytes = Math.max(0, Number(sizeOf(value)) || 0);
			if (bytes > maxBytes || maxEntries < 1) return false;
			entries.set(key, { value, bytes, expiresAt: now() + ttlMs });
			totalBytes += bytes;
			while (entries.size > maxEntries || totalBytes > maxBytes) remove(entries.keys().next().value);
			return entries.has(key);
		},
		delete: remove,
		clear() {
			entries.clear();
			totalBytes = 0;
		},
	};
	Object.defineProperties(cache, {
		size: { get: () => entries.size },
		totalBytes: { get: () => totalBytes },
	});
	return cache;
};

const estimatedValueBytes = (value, seen = new Set()) => {
	if (value == null) return 0;
	if (Buffer.isBuffer(value)) return value.byteLength;
	if (typeof value === 'string') return Buffer.byteLength(value);
	if (typeof value === 'number' || typeof value === 'boolean') return 8;
	if (ArrayBuffer.isView(value)) return value.byteLength;
	if (value instanceof ArrayBuffer) return value.byteLength;
	if (typeof value !== 'object' || seen.has(value)) return 0;
	seen.add(value);
	if (Array.isArray(value)) return value.reduce((total, item) => total + estimatedValueBytes(item, seen), 0);
	return Object.entries(value).reduce((total, [key, item]) => total + Buffer.byteLength(key) + estimatedValueBytes(item, seen), 0);
};

// Also normalised here: the dev gateway can reload this module while storage still serves older records.
const canonicalGatewaySampleLabel = (value) => String(value ?? '')
	.replace(/\b4[-\s]?MMC\s*\/\s*Mephedrone\b/giu, 'Mephedrone')
	.replace(/\bMephedrone\s*\/\s*4[-\s]?MMC\b/giu, 'Mephedrone')
	.replace(/\s{2,}/g, ' ')
	.trim();

const canonicalGatewaySampleRecord = (record) => {
	const translated = translateLiveRecord(record);
	// Re-run the shared normaliser on the response; translating can bring back source spellings.
	const normalized = normalizeLiveRecord(translated, '');
	const { match: _match, ...clientRecord } = normalized;
	return {
		...clientRecord,
		title: canonicalGatewaySampleLabel(clientRecord?.title),
		displaySubstance: canonicalGatewaySampleLabel(clientRecord?.displaySubstance),
	};
};

const ENERGY_CONTROL_FIRST_YEAR = 2009;
// Energy Control's public read-only token from its own pill table page. Keep requests server-side.
const ENERGY_CONTROL_API_TOKEN = process.env.ENERGY_CONTROL_API_TOKEN
	|| 'e27AGggh5c20RXRM9BWvc4mK8eoDxLsLQenRyW5gXUU9fa0a';
// DrugLab search takes about 15 s, so return its first page without detail enrichment.
const DRUGLAB_INDEX_PAGES = 1;
const DRUGLAB_DETAIL_RECORDS = 0;
const IMAGE_PROXY_HOSTS = new Set([
	SAFERPARTY_IMAGE_HOST,
	'cdn.prod.website-files.com',
	'drugchecking.berlin',
	'www.drugchecking.berlin',
	'druglab.fr',
	'www.druglab.fr',
	'triptalks.at',
	'www.triptalks.at',
	'images.squarespace-cdn.com',
	'checkit.wien',
	'www.checkit.wien',
	'api.energycontrol.org',
	'api.drugsredalert.nl',
	'drugsredalert.nl',
	'www.drugsredalert.nl',
	'pubchem.ncbi.nlm.nih.gov',
	'cactus.nci.nih.gov',
	'www.ebi.ac.uk',
	'v5.airtableusercontent.com',
]);
const PDF_PROXY_HOSTS = new Set(['checkit.wien', 'www.checkit.wien']);

export const SOURCE_CONFIG = {
	saferparty: {
		label: 'Saferparty / DIZ Zurich',
		warningsUrl: 'https://www.saferparty.ch/warnungen',
		detailsUrl: 'https://www.saferparty.ch/warnung',
		apiUrl: SAFERPARTY_API_URL,
		apiKey: SAFERPARTY_API_KEY,
		archiveUrl: 'https://www.saferparty.ch/warnungen-archiv',
	},
	'drugchecking-berlin': {
		label: 'Drugchecking Berlin',
		archiveUrl: 'https://drugchecking.berlin/aktuelle-warnungen',
	},
	druglab: {
		label: 'Drug Lab France',
		archiveUrl: 'https://druglab.fr/resultats/',
		searchUrl: 'https://druglab.fr/wp-admin/admin-ajax.php',
	},
	triptalks: {
		label: 'TripTalks Graz',
		archiveUrl: 'https://triptalks.at/warnungen/graz/',
		searchUrl: 'https://triptalks.at/suche/',
	},
	energycontrol: {
		label: 'Energy Control',
		archiveUrl: 'https://energycontrol.org/analisis-de-sustancias/tabla-de-pastillas/',
		apiUrl: 'https://api.energycontrol.org/pilltable/',
	},
	trimbos: {
		label: 'Trimbos Red Alert',
		archiveUrl: 'https://drugsredalert.nl/zwartelijst/',
		apiUrl: 'https://drugsredalert.nl/wp-json/red-alert-api/v1/blacklist',
	},
	[KYSNZ_PILL_LIBRARY_SOURCE_ID]: {
		label: KYSNZ_PILL_LIBRARY_LABEL,
		archiveUrl: KYSNZ_PILL_LIBRARY_URL,
		apiUrl: KYSNZ_PILL_LIBRARY_DATA_URL,
	},
};

// Copy the dataset roles onto the source config for the importer.
for (const [id, config] of Object.entries(SOURCE_CONFIG)) {
	Object.assign(config, { role: SAMPLE_SOURCE_CONFIG[id].role, capabilities: SAMPLE_SOURCE_CONFIG[id].capabilities, datasetId: SAMPLE_SOURCE_CONFIG[id].datasetId });
}

// Only used by the parser tests. Vienna is not part of
// SOURCE_CONFIG and therefore cannot be requested or shown by the live feed.
const CHECKIT_SOURCE = {
	label: 'checkit! Vienna',
	archiveUrl: 'https://checkit.wien/en/warnungen/',
};

const cache = new Map();
const inFlight = new Map();
const drugLabTileCache = new Map();
const drugLabDetailHtmlCache = new Map();
const drugLabDetailHtmlInFlight = new Map();
const pdfMediaCache = createBoundedTtlCache({
	maxEntries: integerSetting('LIVE_SAMPLES_PDF_MEDIA_CACHE_ENTRIES', 8, 1, 32),
	maxBytes: integerSetting('LIVE_SAMPLES_PDF_MEDIA_CACHE_MB', 96, 24, 256) * 1024 * 1024,
	sizeOf: estimatedValueBytes,
});
const pdfMediaInFlight = new Map();
const pdfPageMediaCache = createBoundedTtlCache({
	maxEntries: integerSetting('LIVE_SAMPLES_PDF_PAGE_CACHE_ENTRIES', 32, 1, 128),
	maxBytes: integerSetting('LIVE_SAMPLES_PDF_PAGE_CACHE_MB', 96, 24, 256) * 1024 * 1024,
	sizeOf: estimatedValueBytes,
});
const pdfPageMediaInFlight = new Map();
const pdfTextCache = createBoundedTtlCache({
	maxEntries: integerSetting('LIVE_SAMPLES_PDF_TEXT_CACHE_ENTRIES', 64, 1, 256),
	maxBytes: integerSetting('LIVE_SAMPLES_PDF_TEXT_CACHE_MB', 16, 1, 64) * 1024 * 1024,
	sizeOf: estimatedValueBytes,
});
const pdfTextInFlight = new Map();
const pdfWorkLimiter = createConcurrencyLimiter({
	concurrency: integerSetting('LIVE_SAMPLES_PDF_CONCURRENCY', 2, 1, 8),
	maxQueue: integerSetting('LIVE_SAMPLES_PDF_QUEUE', 24, 0, 128),
});
const imageRelayLimiter = createConcurrencyLimiter({
	concurrency: integerSetting('LIVE_SAMPLES_IMAGE_CONCURRENCY', 8, 1, 32),
	maxQueue: integerSetting('LIVE_SAMPLES_IMAGE_QUEUE', 64, 0, 256),
});
let pdfJsModulePromise;

const getPdfJsModule = () => {
	if (!pdfJsModulePromise) pdfJsModulePromise = import('pdfjs-dist/legacy/build/pdf.mjs');
	return pdfJsModulePromise;
};

const decodeHtml = (value) => String(value ?? '')
	.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
	.replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
	.replace(/&nbsp;/gi, ' ')
	.replace(/&amp;/gi, '&')
	.replace(/&quot;/gi, '"')
	.replace(/&#39;|&apos;/gi, "'")
	.replace(/&lt;/gi, '<')
	.replace(/&gt;/gi, '>');

const stripHtml = (value) => {
	const withBreaks = String(value ?? '')
		.replace(/<(?:br|\/p|\/li|\/h[1-6]|\/div|\/section|\/article|\/tr)[^>]*>/gi, '\n')
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
	return decodeHtml(withBreaks.replace(/<[^>]+>/g, ' '))
		.replace(/\u00a0/g, ' ')
		.replace(/[ \t]+/g, ' ')
		.replace(/\n\s+/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
};

const repairMojibake = (value) => String(value ?? '')
	.replace(/\u00c3\u00a9/g, '\u00e9')
	.replace(/\u00c3\u00a8/g, '\u00e8')
	.replace(/\u00c3\u00aa/g, '\u00ea')
	.replace(/\u00c3\u00ab/g, '\u00eb')
	.replace(/\u00c3\u00a0/g, '\u00e0')
	.replace(/\u00c3\u00a2/g, '\u00e2')
	.replace(/\u00c3\u00b4/g, '\u00f4')
	.replace(/\u00c3\u00bb/g, '\u00fb')
	.replace(/\u00c3\u00a7/g, '\u00e7')
	.replace(/\u00c3\u00b1/g, '\u00f1')
	.replace(/\u00c3\u2018/g, '\u00d1')
	.replace(/\u00c3\u2030/g, '\u00c9')
	.replace(/\u00e2\u20ac\u2122/g, '\u2019')
	.replace(/\u00e2\u20ac\u0153/g, '\u201c')
	.replace(/\u00e2\u20ac\u009d/g, '\u201d')
	.replace(/\u00c2\u00b7/g, '\u00b7')
	.replace(/\u00c2\u00b5/g, '\u00b5');

const compactText = (value, limit = 900) => repairMojibake(value)
	.replace(/\s+/g, ' ')
	.trim()
	.slice(0, limit);

const compactEvidence = (value, limit = 480) => compactText(value, limit)
	.replace(/\s+(?:identified|detected|found)\b.*$/i, '')
	.replace(/\s+(?:contained|contains?|containing|was|were)\b.*$/i, '')
	.replace(/\s+(?:these|the)\s+(?:tablets?|samples?|substances?)\b.*$/i, '')
	.trim();

const getAttr = (attributes, name) => {
	const match = String(attributes ?? '').match(new RegExp(`${name}\\s*=\\s*["']([^"']+)`, 'i'));
	return match ? decodeHtml(match[1]) : '';
};

const getClassContent = (fragment, className) => {
	const escaped = String(className).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const match = String(fragment ?? '').match(new RegExp(`<[^>]+class=["'][^"']*\\b${escaped}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`, 'i'));
	return match ? match[1] : '';
};

const getClassContents = (fragment, className) => {
	const escaped = String(className).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return Array.from(String(fragment ?? '').matchAll(new RegExp(`<[^>]+class=["'][^"']*\\b${escaped}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`, 'gi')))
		.map((match) => match[1]);
};

const getTagContents = (fragment, tagName) => Array.from(String(fragment ?? '').matchAll(new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'gi')))
	.map((match) => match[1]);

const getTagContent = (fragment, tagName) => getTagContents(fragment, tagName)[0] || '';

const sectionAfterHeading = (fragment, headingPattern) => {
	const pattern = headingPattern instanceof RegExp ? headingPattern : new RegExp(headingPattern, 'i');
	for (const match of String(fragment ?? '').matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)) {
		if (!pattern.test(stripHtml(match[1]))) continue;
		const start = (match.index || 0) + match[0].length;
		const rest = String(fragment).slice(start);
		const nextHeading = rest.search(/<h[1-6]\b/i);
		return nextHeading < 0 ? rest : rest.slice(0, nextHeading);
	}
	return '';
};

// Berlin nests each warning in a modal; split by modal structure so images stay with the right warning.
const extractBalancedDiv = (html, openingEnd) => {
	const source = String(html ?? '');
	const divTags = /<\/?div\b[^>]*>/gi;
	divTags.lastIndex = openingEnd;
	let depth = 1;
	let tag;
	while ((tag = divTags.exec(source))) {
		const raw = tag[0];
		if (/^<\//.test(raw)) depth -= 1;
		else if (!/\/\s*>$/.test(raw)) depth += 1;
		if (depth === 0) return source.slice(openingEnd, tag.index);
	}
	return source.slice(openingEnd);
};

const berlinActiveResultText = (fragment) => {
	const section = sectionAfterHeading(fragment, /wirkstoffe/i);
	const blocks = Array.from(String(section).matchAll(/<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi))
		.map((match) => match[2]);
	if (!blocks.length) return stripHtml(section);

	const doseToken = /(?:\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|ug|%))|ohne mengenbestimmung/i;
	const isResultRow = (value) => {
		const text = compactText(stripHtml(value), 900);
		if (!doseToken.test(text)) return false;
		return /^\s*(?:\d+\s+)?\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|ug|%)(?:\b|(?=\s|$))/i.test(text)
			|| /^\s*(?:\d+\s+)?[A-Za-z0-9][A-Za-z0-9+()/' .-]{1,90}\s*:\s*(?:\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|ug|%)(?:\b|(?=\s|$))|ohne mengenbestimmung)/i.test(text)
			|| /^\s*\d+\s+[A-Za-z0-9][\s\S]*?(?:\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|ug|%)(?:\b|(?=\s|$))|ohne mengenbestimmung)/i.test(text);
	};

	const selected = [];
	let started = false;
	for (const block of blocks) {
		const text = compactText(stripHtml(block), 900)
			.split(/\b(?:Achtung|Warnhinweis|es besteht Verwechslungsgefahr)\b/i)[0]
			.trim();
		if (isResultRow(text)) {
			selected.push(text);
			started = true;
		} else if (started) {
			break;
		}
	}
	return selected.join(' ');
};

const imageValue = (attributes) => {
	const value = getAttr(attributes, 'data-image')
		|| getAttr(attributes, 'data-src')
		|| getAttr(attributes, 'data-lazy-src')
		|| getAttr(attributes, 'src');
	return value.split(',')[0].trim().split(/\s+/)[0].replace(/^url\(["']?|["']?\)$/gi, '');
};

const isGenericImage = (value, context = '') => {
	const genericPattern = /(?:logo|icon|avatar|placeholder|illustration|produit[-_]inconnu|no[-_]product|no[-_]substance|shadow|schatten|psychadelika|checkit_b|type-[^/]+)/i;
	return genericPattern.test(String(value || '')) || genericPattern.test(String(context || ''));
};

const imageCandidates = (fragment, { allowGeneric = false } = {}) => {
	const candidates = [];
	for (const match of String(fragment ?? '').matchAll(/<img\b([^>]+)>/gi)) candidates.push({ value: imageValue(match[1]), context: match[1] });
	for (const match of String(fragment ?? '').matchAll(/\b(?:data-image|data-src|data-lazy-src)\s*=\s*["']([^"']+)["']/gi)) candidates.push({ value: match[1], context: match[0] });
	return Array.from(new Set(candidates
		.filter((item) => item.value && (allowGeneric || !isGenericImage(item.value, item.context)))
		.map((item) => item.value)));
};

const firstImage = (fragment, options = {}) => imageCandidates(fragment, options)[0] || '';

const allAbsoluteImages = (fragment, base, options = {}) => imageCandidates(fragment, options)
	.map((value) => absoluteUrl(value, base))
	.filter(Boolean);

const drugLabImageEntries = (fragment, base) => {
	const context = stripHtml(fragment);
	return allAbsoluteImages(fragment, base)
		.map((url) => ({ url, kind: drugLabImageKind(url, context) }))
		.filter((entry) => entry.kind);
};

const drugLabImageTypeFor = (entries) => entries.some((entry) => entry.kind === 'photo')
	? 'photo'
	: entries.some((entry) => entry.kind === 'chemical-structure')
		? 'chemical-structure'
		: 'none';

const absoluteUrl = (value, base) => {
	if (!String(value ?? '').trim()) return '';
	try {
		return new URL(decodeHtml(value), base).href;
	} catch {
		return '';
	}
};

const fetchText = async (url) => {
	const response = await fetch(url, {
		headers: {
			Accept: 'text/html,application/xhtml+xml',
			'User-Agent': 'Fracton live sample reader; source links are preserved in every result',
		},
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
	const text = await response.text();
	if (text.length > 12_000_000) throw new Error('Source response exceeded the safety limit');
	return text;
};

const fetchDrugLabDetailText = async (url) => {
	const key = String(url || '');
	const cached = drugLabDetailHtmlCache.get(key);
	if (cached && cached.expiresAt > Date.now()) return cached.html;
	if (drugLabDetailHtmlInFlight.has(key)) return drugLabDetailHtmlInFlight.get(key);
	const task = fetchText(key)
		.then((html) => {
			drugLabDetailHtmlCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, html });
			return html;
		})
		.finally(() => drugLabDetailHtmlInFlight.delete(key));
	drugLabDetailHtmlInFlight.set(key, task);
	return task;
};

const fetchFormJson = async (url, fields) => {
	const response = await fetch(url, {
		method: 'POST',
		headers: {
			Accept: 'application/json',
			'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
			'User-Agent': 'Fracton live sample reader',
		},
		body: new URLSearchParams(fields),
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
	return response.json();
};

const parseAllowedImageUrl = (value) => {
	try {
		const parsed = new URL(String(value || ''));
		if (parsed.protocol !== 'https:' || !IMAGE_PROXY_HOSTS.has(parsed.hostname.toLowerCase())) return null;
		if (parsed.hostname.toLowerCase() === 'pubchem.ncbi.nlm.nih.gov'
			&& !/^\/rest\/pug\/compound\/name\/[^/]+\/PNG$/i.test(parsed.pathname)) return null;
		if (parsed.hostname.toLowerCase() === 'www.ebi.ac.uk'
			&& !/^\/chebi\/backend\/api\/public\/structure\/\d+\/?$/i.test(parsed.pathname)) return null;
		if (parsed.hostname.toLowerCase() === SAFERPARTY_IMAGE_HOST && !isSaferpartyImageUrl(parsed.href)) return null;
		return parsed;
	} catch {
		return null;
	}
};

const fetchAllowedImage = async (sourceUrl) => {
	let current = parseAllowedImageUrl(sourceUrl);
	if (!current) throw new Error('Image host is not an approved original source');
	for (let redirect = 0; redirect < 4; redirect += 1) {
		const headers = {
				Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
				Referer: `${current.origin}/`,
				'User-Agent': 'Fracton original-source image relay',
			};
		if (isSaferpartyImageUrl(current.href)) Object.assign(headers, SAFERPARTY_IMAGE_HEADERS);
		const upstream = await fetch(current.href, {
			headers,
			redirect: 'manual',
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (upstream.status >= 300 && upstream.status < 400) {
			const location = upstream.headers.get('location');
			const redirected = location ? parseAllowedImageUrl(new URL(location, current).href) : null;
			if (!redirected) throw new Error('Original image redirected to an unapproved host');
			current = redirected;
			continue;
		}
		return { response: upstream, url: current };
	}
	throw new Error('Too many image redirects');
};

const proxyOriginalImage = async (sourceUrl, response) => {
	const { response: upstream } = await fetchAllowedImage(sourceUrl);
	if (!upstream.ok) throw new Error(`Original image returned HTTP ${upstream.status}`);
	let contentType = (upstream.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
	const contentLength = Number(upstream.headers.get('content-length') || 0);
	if (contentLength > MAX_IMAGE_BYTES) throw new Error('Original image exceeded the safety limit');
	const buffer = Buffer.from(await upstream.arrayBuffer());
	if (buffer.byteLength > MAX_IMAGE_BYTES) throw new Error('Original image exceeded the safety limit');
	if (!contentType.startsWith('image/')) contentType = imageContentTypeFromBytes(buffer);
	if (!contentType.startsWith('image/')) throw new Error('Original URL did not return an image');
	response.statusCode = 200;
	response.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
	response.setHeader('Content-Type', contentType);
	response.setHeader('Content-Length', String(buffer.byteLength));
	response.end(buffer);
};

const parseAllowedPdfUrl = (value) => {
	try {
		const parsed = new URL(String(value || ''));
		if (parsed.protocol !== 'https:' || !PDF_PROXY_HOSTS.has(parsed.hostname.toLowerCase()) || !/\.pdf$/i.test(parsed.pathname)) return null;
		return parsed;
	} catch {
		return null;
	}
};

const fetchAllowedPdf = async (sourceUrl) => {
	let current = parseAllowedPdfUrl(sourceUrl);
	if (!current) throw new Error('PDF host is not an approved original source');
	for (let redirect = 0; redirect < 4; redirect += 1) {
		const upstream = await fetch(current.href, {
			headers: {
				Accept: 'application/pdf,application/octet-stream;q=0.9,*/*;q=0.1',
				Referer: `${current.origin}/`,
			'User-Agent': 'Fracton original-source PDF reader',
			},
			redirect: 'manual',
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (upstream.status >= 300 && upstream.status < 400) {
			const location = upstream.headers.get('location');
			const redirected = location ? parseAllowedPdfUrl(new URL(location, current).href) : null;
			if (!redirected) throw new Error('Original PDF redirected to an unapproved host');
			current = redirected;
			continue;
		}
		return upstream;
	}
	throw new Error('Too many PDF redirects');
};

const crcTable = (() => {
	const table = new Uint32Array(256);
	for (let index = 0; index < table.length; index += 1) {
		let value = index;
		for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
		table[index] = value >>> 0;
	}
	return table;
})();

const crc32 = (value) => {
	let crc = 0xffffffff;
	for (const byte of value) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
	return (crc ^ 0xffffffff) >>> 0;
};

const pngChunk = (type, data) => {
	const name = Buffer.from(type, 'ascii');
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length, 0);
	const checksum = Buffer.alloc(4);
	checksum.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
	return Buffer.concat([length, name, data, checksum]);
};

const imageDataToPng = (data, width, height) => {
	const pixelCount = width * height;
	if (!pixelCount || pixelCount > MAX_PDF_IMAGE_PIXELS) return null;
	const source = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
	let rgba;
	if (source.length === pixelCount * 4) {
		rgba = source;
	} else if (source.length === pixelCount * 3) {
		rgba = Buffer.alloc(pixelCount * 4);
		for (let sourceIndex = 0, targetIndex = 0; sourceIndex < source.length; sourceIndex += 3, targetIndex += 4) {
			rgba[targetIndex] = source[sourceIndex];
			rgba[targetIndex + 1] = source[sourceIndex + 1];
			rgba[targetIndex + 2] = source[sourceIndex + 2];
			rgba[targetIndex + 3] = 255;
		}
	} else if (source.length === pixelCount) {
		rgba = Buffer.alloc(pixelCount * 4);
		for (let sourceIndex = 0, targetIndex = 0; sourceIndex < source.length; sourceIndex += 1, targetIndex += 4) {
			rgba[targetIndex] = source[sourceIndex];
			rgba[targetIndex + 1] = source[sourceIndex];
			rgba[targetIndex + 2] = source[sourceIndex];
			rgba[targetIndex + 3] = 255;
		}
	} else {
		return null;
	}
	const scanlines = Buffer.alloc((width * 4 + 1) * height);
	for (let row = 0; row < height; row += 1) {
		const scanlineOffset = row * (width * 4 + 1);
		scanlines[scanlineOffset] = 0;
		rgba.copy(scanlines, scanlineOffset + 1, row * width * 4, (row + 1) * width * 4);
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 6;
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		pngChunk('IHDR', header),
		pngChunk('IDAT', deflateSync(scanlines)),
		pngChunk('IEND', Buffer.alloc(0)),
	]);
};

const pdfBytesCache = createBoundedTtlCache({
	maxEntries: integerSetting('LIVE_SAMPLES_PDF_BYTES_CACHE_ENTRIES', 4, 1, 16),
	maxBytes: integerSetting('LIVE_SAMPLES_PDF_BYTES_CACHE_MB', 64, 24, 256) * 1024 * 1024,
	sizeOf: (value) => value?.byteLength || 0,
});
const pdfBytesInFlight = new Map();

const fetchPdfBytes = async (sourceUrl) => {
	const upstream = await fetchAllowedPdf(sourceUrl);
	if (!upstream.ok) throw new Error(`Original PDF returned HTTP ${upstream.status}`);
	const contentLength = Number(upstream.headers.get('content-length') || 0);
	if (contentLength > MAX_PDF_BYTES) throw new Error('Original PDF exceeded the safety limit');
	const bytes = Buffer.from(await upstream.arrayBuffer());
	if (bytes.length > MAX_PDF_BYTES) throw new Error('Original PDF exceeded the safety limit');
	return bytes;
};

const getPdfBytes = async (sourceUrl) => {
	const key = String(sourceUrl || '');
	const cached = pdfBytesCache.get(key);
	if (cached) return cached;
	if (pdfBytesInFlight.has(key)) return pdfBytesInFlight.get(key);
	const task = fetchPdfBytes(key)
		.then((value) => {
			pdfBytesCache.set(key, value);
			return value;
		})
		.finally(() => pdfBytesInFlight.delete(key));
	pdfBytesInFlight.set(key, task);
	return task;
};

export const pdfDocumentOptionsFor = (bytes) => ({
	data: new Uint8Array(bytes),
	useWorkerFetch: false,
	isEvalSupported: false,
	maxImageSize: MAX_PDF_IMAGE_PIXELS,
	disableAutoFetch: true,
	disableStream: true,
});

const getPdfObject = (page, name) => new Promise((resolve) => {
	try {
		page.objs.get(name, (object) => resolve(object || null));
	} catch {
		resolve(null);
	}
});

const extractPdfMedia = async (sourceUrl) => {
	const bytes = await getPdfBytes(sourceUrl);
	const { getDocument, OPS } = await getPdfJsModule();
	const document = await getDocument(pdfDocumentOptionsFor(bytes)).promise;
	const pages = [];
	let totalMediaBytes = 0;
	const imageFunctions = new Set([OPS.paintImageXObject, OPS.paintJpegXObject].filter((value) => Number.isFinite(value)));
	try {
		for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, MAX_PDF_PAGES); pageNumber += 1) {
			const page = await document.getPage(pageNumber);
			const textContent = await page.getTextContent();
			const text = compactText(textContent.items.map((item) => item?.str || '').join(' '), 12_000);
			const operatorList = await page.getOperatorList();
			const names = Array.from(new Set(operatorList.fnArray.flatMap((fn, index) => imageFunctions.has(fn) ? [operatorList.argsArray[index]?.[0]] : []).filter(Boolean)));
			const images = [];
			for (const name of names.slice(0, MAX_PDF_IMAGES_PER_PAGE)) {
				const object = await getPdfObject(page, name);
				if (!object || !Number.isFinite(object.width) || !Number.isFinite(object.height)) continue;
				if (object.width < 250 || object.height < 150 || object.width * object.height > MAX_PDF_IMAGE_PIXELS) continue;
				const png = imageDataToPng(object.data, object.width, object.height);
				if (!png || totalMediaBytes + png.byteLength > MAX_PDF_MEDIA_BYTES_PER_DOCUMENT) continue;
				totalMediaBytes += png.byteLength;
				images.push({ data: png, width: object.width, height: object.height });
			}
			pages.push({ page: pageNumber, text, images });
			page.cleanup();
		}
	} finally {
		await document.destroy();
	}
	return { pages };
};

const extractPdfText = async (sourceUrl) => {
	const bytes = await getPdfBytes(sourceUrl);
	const { getDocument } = await getPdfJsModule();
	const document = await getDocument(pdfDocumentOptionsFor(bytes)).promise;
	const pages = [];
	try {
		for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, MAX_PDF_PAGES); pageNumber += 1) {
			const page = await document.getPage(pageNumber);
			const textContent = await page.getTextContent();
			pages.push({ page: pageNumber, text: compactText(textContent.items.map((item) => item?.str || '').join(' '), 12_000) });
			page.cleanup();
		}
	} finally {
		await document.destroy();
	}
	return { pages };
};

const getPdfText = async (sourceUrl) => {
	const key = String(sourceUrl || '');
	const cached = pdfTextCache.get(key);
	if (cached) return cached;
	if (pdfTextInFlight.has(key)) return pdfTextInFlight.get(key);
	const task = pdfWorkLimiter(() => extractPdfText(key))
		.then((value) => {
			pdfTextCache.set(key, value);
			return value;
		})
		.finally(() => pdfTextInFlight.delete(key));
	pdfTextInFlight.set(key, task);
	return task;
};

const getPdfMedia = async (sourceUrl) => {
	const key = String(sourceUrl || '');
	const cached = pdfMediaCache.get(key);
	if (cached) return cached;
	if (pdfMediaInFlight.has(key)) return pdfMediaInFlight.get(key);
	const task = pdfWorkLimiter(() => extractPdfMedia(key))
		.then((value) => {
			pdfMediaCache.set(key, value);
			return value;
		})
		.finally(() => pdfMediaInFlight.delete(key));
	pdfMediaInFlight.set(key, task);
	return task;
};

const extractPdfPageMedia = async (sourceUrl, pageNumber) => {
	const bytes = await getPdfBytes(sourceUrl);
	const { getDocument, OPS } = await getPdfJsModule();
	const document = await getDocument(pdfDocumentOptionsFor(bytes)).promise;
	const imageFunctions = new Set([OPS.paintImageXObject, OPS.paintJpegXObject].filter((value) => Number.isFinite(value)));
	try {
		if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > Math.min(document.numPages, MAX_PDF_PAGES)) return { page: pageNumber, images: [] };
		const page = await document.getPage(pageNumber);
		const operatorList = await page.getOperatorList();
		const names = Array.from(new Set(operatorList.fnArray.flatMap((fn, index) => imageFunctions.has(fn) ? [operatorList.argsArray[index]?.[0]] : []).filter(Boolean)));
		const images = [];
		let pageMediaBytes = 0;
		for (const name of names.slice(0, MAX_PDF_IMAGES_PER_PAGE)) {
			const object = await getPdfObject(page, name);
			if (!object || !Number.isFinite(object.width) || !Number.isFinite(object.height)) continue;
			if (object.width < 250 || object.height < 150 || object.width * object.height > MAX_PDF_IMAGE_PIXELS) continue;
			const png = imageDataToPng(object.data, object.width, object.height);
			if (!png || pageMediaBytes + png.byteLength > MAX_PDF_MEDIA_BYTES_PER_PAGE) continue;
			pageMediaBytes += png.byteLength;
			images.push({ data: png, width: object.width, height: object.height });
		}
		page.cleanup();
		return { page: pageNumber, images };
	} finally {
		await document.destroy();
	}
};

const getPdfPageMedia = async (sourceUrl, pageNumber) => {
	const key = `${String(sourceUrl || '')}#${pageNumber}`;
	const cached = pdfPageMediaCache.get(key);
	if (cached) return cached;
	if (pdfPageMediaInFlight.has(key)) return pdfPageMediaInFlight.get(key);
	const task = pdfWorkLimiter(() => extractPdfPageMedia(sourceUrl, pageNumber))
		.then((value) => {
			pdfPageMediaCache.set(key, value);
			return value;
		})
		.finally(() => pdfPageMediaInFlight.delete(key));
	pdfPageMediaInFlight.set(key, task);
	return task;
};

const getPdfPageInfo = async (sourceUrl, pageNumber) => {
	const page = await getPdfPageMedia(sourceUrl, pageNumber);
	return {
		page: page.page,
		images: page.images.map((image, index) => ({ index, width: image.width, height: image.height })),
	};
};

const proxyPdfImage = async (sourceUrl, pageNumber, imageIndex, response) => {
	const page = pageNumber > 0
		? await getPdfPageMedia(sourceUrl, pageNumber)
		: (await getPdfMedia(sourceUrl)).pages.find((item) => item.images.length);
	const image = page?.images?.[imageIndex];
	if (!image) {
		response.statusCode = 404;
		response.end('PDF image not found');
		return;
	}
	response.statusCode = 200;
	response.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
	response.setHeader('Content-Type', 'image/png');
	response.setHeader('Content-Length', String(image.data.length));
	response.end(image.data);
};

const parseAmount = (value, substance = '') => {
	const escapedSubstance = String(substance || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const pattern = escapedSubstance
		? new RegExp(`${escapedSubstance}[\\s\\S]{0,100}?(\\d+(?:[.,]\\d+)?)\\s*(mg|ug)\\b(?!\\s*/)`, 'i')
		: /(\d+(?:[.,]\d+)?)\s*(mg|ug)\b(?!\s*\/)/i;
	const match = String(value ?? '').match(pattern);
	if (!match) return null;
	const amount = Number(match[1].replace(',', '.'));
	if (!Number.isFinite(amount)) return null;
	return { value: amount, unit: match[2].toLowerCase() };
};

const escapeRegExp = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const extractTargetDoseEntries = (value, target) => {
	const targetName = String(target || '').trim();
	if (!targetName) return [];
	const names = Array.from(new Set([
		targetName,
		...( /mdma|ecstasy|molly|xtc/i.test(targetName) ? ['MDMA', 'ecstasy', 'molly', 'XTC'] : []),
	])).map(escapeRegExp).join('|');
	const entries = [];
	const add = (number, unit, substance) => {
		const valueNumber = Number(String(number).replace(',', '.'));
		if (!Number.isFinite(valueNumber) || valueNumber <= 0) return;
		const item = { value: valueNumber, unit: String(unit).toLowerCase(), substance: compactText(substance || targetName, 80) };
		if (!entries.some((entry) => entry.value === item.value && entry.unit === item.unit && entry.substance.toLowerCase() === item.substance.toLowerCase())) entries.push(item);
	};
	const rangePattern = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:-|–|to)\\s*(\\d+(?:[.,]\\d+)?)\\s*(mg|ug)\\b\\s*(?:of\\s+)?(${names})`, 'gi');
	for (const match of String(value || '').matchAll(rangePattern)) {
		add(match[1], match[3], match[4]);
		add(match[2], match[3], match[4]);
	}
	const suffixPattern = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(mg|ug)\\b\\s*(?:of\\s+)?(${names})`, 'gi');
	for (const match of String(value || '').matchAll(suffixPattern)) add(match[1], match[2], match[3]);
	const prefixPattern = new RegExp(`(${names})\\s*(?:\\(|:|,)??\\s*(\\d+(?:[.,]\\d+)?)(?:\\s*(?:-|–|to)\\s*(\\d+(?:[.,]\\d+)?))?\\s*(mg|ug)\\b`, 'gi');
	for (const match of String(value || '').matchAll(prefixPattern)) {
		add(match[2], match[4], match[1]);
		if (match[3]) add(match[3], match[4], match[1]);
	}
	return entries;
};

const extractLabeledText = (value, label, stop = '') => {
	const stopPart = stop ? `(?=${stop})` : '$';
	const match = String(value ?? '').match(new RegExp(`${label}\\s*:?\\s*([\\s\\S]*?)${stopPart}`, 'i'));
	return compactText(match?.[1] || '', 360);
};

const translateDrugLabValue = (value) => canonicalGatewaySampleLabel(compactText(value, 360)
	.replace(/\bAucune\s+substance\s+active\b/giu, 'No active substance')
	.replace(/\bAucun\b/gi, 'None')
	.replace(/\bProduit\s+inconnu\b/gi, 'Unknown substance')
	.replace(/\bcomprim(?:e|é)\b/gi, 'tablet')
	.replace(/\bcristaux\b/gi, 'crystals')
	.replace(/\bpoudre\b/gi, 'powder')
	.replace(/\binert(?:e)?\b/gi, 'inert')
	.replace(/\bMéphédrone\b/gi, 'Mephedrone')
	.replace(/\bProcaïne\b/gi, 'Procaine')
	.replace(/\bCréatine\b/gi, 'Creatine')
	.replace(/\bCaféine\b/gi, 'Caffeine')
	.replace(/\bKétamine\b/gi, 'Ketamine')
	.replace(/\bet autres\b/gi, 'and others')
	.replace(/\bNoir\b/gi, 'Black')
	.replace(/\bMarron\b/gi, 'Brown')
	.replace(/\bGris\b/gi, 'Grey')
	.replace(/\bBleu\b/gi, 'Blue')
	.replace(/\bRose\b/gi, 'Pink')
	.replace(/\bTranslucide\b/gi, 'Translucent'));

const isMeaningfulDrugLabValue = (value) => Boolean(String(value || '').trim())
	&& !/^(?:warning|none|aucun|no substance|no active substance|aucune substance active|no psychoactive substance|not detected|not supplied)$/i.test(String(value).trim());

const splitDrugLabSubstances = (value) => splitSubstanceText(translateDrugLabValue(stripHtml(value)))
	.map((part) => part
		.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|ug|µg|μg)(?:\b|$)[\s\S]*$/iu, '')
		.replace(/\s+/g, ' ')
		.trim())
	.filter(Boolean);

const drugLabSubstancesFromSection = (html, headingPattern, fallback = '') => {
	const section = sectionAfterHeading(html, headingPattern);
	const paragraphs = getTagContents(section, 'p').map((value) => stripHtml(value)).filter(Boolean);
	const values = paragraphs.length ? paragraphs : [stripHtml(section || fallback)];
	return values.flatMap(splitDrugLabSubstances).filter(isMeaningfulDrugLabValue);
};

const drugLabHeadingSubstances = (html, heading) => {
	const headingHtml = getTagContent(html, 'h1');
	const structured = getClassContents(headingHtml, 'substance');
	const values = structured.length ? structured : [heading];
	return values.flatMap(splitDrugLabSubstances).filter(isMeaningfulDrugLabValue);
};

const drugLabCompositionEntries = (html, fallback = '') => {
	const section = sectionAfterHeading(html, /Composition/i);
	const rows = getTagContents(section, 'li');
	const entries = rows.map((row) => {
		const amountText = stripHtml(getClassContent(row, 'quantite'));
		const substanceText = stripHtml(getClassContent(row, 'texte_value') || getClassContent(row, 'texte'));
		const amount = Number(String(amountText).match(/\d+(?:[.,]\d+)?/)?.[0]?.replace(',', '.'));
		const substance = translateDrugLabValue(substanceText)
			.replace(/\s+(?:and|et)\s+others?\s*$/iu, '')
			.replace(/\s+/g, ' ')
			.trim();
		return Number.isFinite(amount) && substance ? { substance, value: amount, unit: '%' } : null;
	}).filter(Boolean);
	if (entries.length) return entries;
	return Array.from(String(fallback || '').matchAll(/(\d+(?:[.,]\d+)?)\s*%\s*([^%]+?)(?=(?:\s+\d+(?:[.,]\d+)?\s*%)|$)/giu))
		.map((match) => ({
			substance: translateDrugLabValue(String(match[2] || '')
				.replace(/\s+(?:and|et)\s+others?\s*$/iu, '')
				.trim()),
			value: Number(String(match[1]).replace(',', '.')),
			unit: '%',
		}))
		.filter((entry) => entry.substance && Number.isFinite(entry.value));
};

const drugLabDoseEntries = (...values) => {
	const entries = [];
	for (const value of values) {
		for (const match of String(value || '').matchAll(/(?:^|[,;])\s*([\p{L}\p{N}][\p{L}\p{N}+/()' .\-]{0,90}?)\s+(\d+(?:[.,]\d+)?)\s*(mg|ug)\b/giu)) {
			const substance = translateDrugLabValue(match[1]).replace(/\s+/g, ' ').trim();
			const amount = Number(match[2].replace(',', '.'));
			const unit = match[3].toLowerCase();
			if (!substance || !Number.isFinite(amount)) continue;
			if (!entries.some((entry) => entry.substance.toLowerCase() === substance.toLowerCase() && entry.value === amount && entry.unit === unit)) {
				entries.push({ substance, value: amount, unit });
			}
		}
	}
	return entries;
};

const dateFromText = (value) => isoDateFromText(String(value ?? '').replace(/(\d{1,2})(?:st|nd|rd|th)\b/gi, '$1')) || '';

const translateSaferpartyTitle = (value) => compactText(value, 220)
	.replace(/\bverkauft als\b/gi, 'sold as')
	.replace(/\bmit syntheseverunreinigung\b/gi, 'with synthesis impurity')
	.replace(/\bhochdosiert\b/gi, 'high dose');

const translateBerlinTerms = (value) => String(value || '')
	.replace(/\berworben als\b/gi, 'sold as')
	.replace(/\bgekauft als\b/gi, 'bought as')
	.replace(/\bverunreinigt mit\b/gi, 'contaminated with')
	.replace(/\bhochdosiert\b/gi, 'high-dose')
	.replace(/\bwirkstoffe und menge\b/gi, 'active substances and amount')
	.replace(/\babgabe der probe\b/gi, 'sample submitted')
	.replace(/\bwarnhinweis\b/gi, 'warning')
	.replace(/\bkoffein\b/gi, 'Caffeine')
	.replace(/\bkokain\b/gi, 'Cocaine')
	.replace(/amphetamin\b/gi, 'Amphetamine')
	.replace(/\bketamin\b/gi, 'Ketamine')
	.replace(/\bmephedron\b/gi, 'Mephedrone')
	.replace(/\bclephedron\b/gi, 'Clephedrone')
	.replace(/\bhydrochlorid\b/gi, 'hydrochloride')
	.replace(/\btartrat\b/gi, 'tartrate')
	.replace(/\bzwei unbekannten Substanzen\b/gi, 'two unknown substances')
	.replace(/\bnicht identifizierte(?:n|r)? Verunreinigung\b/gi, 'unidentified contaminant')
	.replace(/\beiner unbekannten Substanz\b/gi, 'an unknown substance')
	.replace(/\bunbekannte Substanz\b/gi, 'unknown substance')
	.replace(/\bunlöslichen Bestandteilen\b/gi, 'insoluble components')
	.replace(/\bund\b/gi, 'and');

const translateBerlinText = (value) => compactText(translateBerlinTerms(value), 220);

const inferParts = (title, description = '') => {
	const value = `${title} ${description}`.trim();
	const soldAs = String(title).match(/(.+?)\s+(?:sold as|verkauft als|erworben als|gekauft als|missold as)\s+(.+)/i);
	if (soldAs) {
		return {
			claimedText: compactEvidence(soldAs[2].replace(/[.,;]+$/, ''), 320),
			detectedText: compactEvidence(soldAs[1].replace(/[.,;]+$/, ''), 320),
		};
	}
	const claimed = value.match(/(?:sold as|verkauft als|erworben als|gekauft als|missold as|submitted(?:\s+for analysis)? as)\s+([^,.;\n]+)/i);
	const detected = value.match(/(?:instead of|in addition to|alongside|contain(?:s|ed|ing)?|found|identified|detected|with|verunreinigt mit|contaminated with)\s+([^.;\n]+)/i);
	return {
		claimedText: compactEvidence(claimed?.[1] || '', 320),
		detectedText: compactEvidence(detected?.[1] || '', 480),
	};
};

const cleanDisplaySubstance = (value) => compactText(value, 120)
	.replace(/^(?:warning|warnung)!?\s+/i, '')
	.replace(/^(?:or\s+)?(?:instead of|in addition to|alongside|containing|contains?|detected|identified|found|with)\s+/i, '')
	.replace(/^(?:the\s+expected|some|one\s+sample|a\s+sample)\s+/i, '')
	.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|ug|\u00b5g|\u00c2\u00b5g)\b[\s\S]*$/iu, '')
	.replace(/\b(?:hydrochloride|hydrochlorid)\b/gi, '')
	.replace(/\s*[:(][\s\S]*$/, '')
	.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+./-]+$/g, '')
	.replace(/[-\s]+$/, '')
	.replace(/\s+/g, ' ')
	.trim();

// Source text stays in its own language, but the UI is English: translate labels after every parser.
const translateLiveText = (value, limit = 900) => compactText(value, limit)
	.replace(/\bAucune\s+substance\s+active\b/giu, 'No active substance')
	.replace(/\bPas\s+de\s+substance\s+active\b/giu, 'No active substance')
	.replace(/\bNingun[ao]?\s+sustancia\s+activa\b/giu, 'No active substance')
	.replace(/\bGeen\s+actieve\s+stof\b/giu, 'No active substance')
	.replace(/\bKeine\s+aktive\s+Substanz\b/giu, 'No active substance')
	.replace(/\bAmph(?:e|\u00e9)tamine\b/giu, 'Amphetamine')
	.replace(/\bAmf(?:e|\u00e9)tamin(?:e)?\b/giu, 'Amphetamine')
	.replace(/\bAnfetamina\s+Sulfato\b/giu, 'Amphetamine sulfate')
	.replace(/\bAnfetamina\b/giu, 'Amphetamine')
	.replace(/\bAmphetamin\b/giu, 'Amphetamine')
	.replace(/\bParac(?:e|\u00e9)tamol\b/giu, 'Paracetamol')
	.replace(/\bCaf(?:e|\u00e9)ine\b|\bCafe(?:i|\u00ed)na\b|\bKoffein\b|\bCoffein\b/giu, 'Caffeine')
	.replace(/\bSulfat\b/giu, 'sulfate')
	.replace(/\bCoc(?:a|\u00e1)(?:i|\u00ef)ne\b|\bCoca(?:i|\u00ed)na\b|\bKokain\b/giu, 'Cocaine')
	.replace(/\bH(?:e|\u00e9)ro(?:i|\u00ef)ne\b|\bHeroina\b/giu, 'Heroin')
	.replace(/\bProc(?:a|\u00e1)(?:i|\u00ef)ne\b/giu, 'Procaine')
	.replace(/\bK(?:e|\u00e9)tamine\b|\bKetamin\b|\bKetamina\b/giu, 'Ketamine')
	.replace(/\bM(?:e|\u00e9)thamph(?:e|\u00e9)tamine\b|\bMethamphetamin\b|\bMetanfetamina\b/giu, 'Methamphetamine')
	.replace(/\bM(?:e|\u00e9)ph(?:e|\u00e9)drone\b|\bMephedron\b|\bMefedrona\b/giu, 'Mephedrone')
	.replace(/amphetamin\b/giu, 'amphetamine')
	.replace(/\bunbekannt(?:e|en|er|es)?\s+Substanzen\b/giu, 'Unknown substances')
	.replace(/\bunbekannt(?:e|en|er|es)?\s+Substanz\b/giu, 'Unknown substance')
	.replace(/\bLSD[-\s](?:Derivat|Analogon)\b/giu, 'LSD analogue')
	.replace(/\bSustancia\s+desconocida\b|\bSubstance\s+inconnue\b|\bProduit\s+inconnu\b/giu, 'Unknown substance')
	.replace(/\bAchet(?:e|\u00e9)e?\s+comme\b/giu, 'Sold as')
	.replace(/\bVendu(?:e)?\s+comme\b/giu, 'Sold as')
	.replace(/\bVendido\s+como\b/giu, 'Sold as')
	.replace(/\bVerkauft\s+als\b|\bGekauft\s+als\b|\bErworben\s+als\b/giu, 'Sold as')
	.replace(/\bVerkocht\s+als\b/giu, 'Sold as')
	.replace(/\bProduit\s+attendu\b/giu, 'Expected substance')
	.replace(/\bDate\s+de\s+collecte\b/giu, 'Collection date')
	.replace(/\bLieu\s+de\s+collecte\b/giu, 'Collection location')
	.replace(/\bM(?:e|\u00e9)thode\s+d['’]analyse\b/giu, 'Analysis method')
	.replace(/\bPhoto\s+d['’]illustration\b/giu, 'Illustration photo')
	.replace(/\bNon\s+quantifi(?:e|\u00e9)\b|\bNicht\s+quantifiziert\b|\bNo\s+cuantificado\b/giu, 'Not quantified')
	.replace(/\bverunreinigt\s+mit\b|\bcontamin(?:e|\u00e9)\s+par\b/giu, 'contaminated with')
	.replace(/\bin\s+plaats\s+van\b|\bstatt\b/giu, 'instead of')
	.replace(/\bAucun\b|\bNingun[ao]?\b/giu, 'None')
	.replace(/\bcomprim(?:e|\u00e9)\b/giu, 'tablet')
	.replace(/\b[Pp]oudre\b/gu, 'powder')
	.replace(/\b[Cc]ristaux\b/gu, 'crystals')
	.replace(/\bCouleur\b|\bFarbe\b/giu, 'Color')
	.replace(/\bPoids\b|\bGewicht\b/giu, 'Weight')
	.replace(/\bForme\b/giu, 'Form')
	.replace(/\bTablette\b|\bTabletten\b/giu, 'tablet')
	.replace(/\bWirkstoffe?\b/giu, 'Active substance')
	.replace(/\bMenge\b/giu, 'Amount')
	.replace(/\bDatum\b/giu, 'Date')
	.replace(/\bOrt\b/giu, 'Location');

const translateLiveRecord = (record) => {
	const translateList = (values, limit = 120) => Array.isArray(values)
		? values.map((value) => translateLiveText(value, limit)).filter(Boolean)
		: values;
	const translatedDoses = Array.isArray(record?.sampleDoses)
		? record.sampleDoses.map((dose) => ({
			...dose,
			substance: translateLiveText(dose?.substance, 120),
		}))
		: record?.sampleDoses;
	return {
		...record,
		sourceLabel: translateLiveText(record?.sourceLabel, 160),
		title: translateLiveText(record?.title, 220),
		displaySubstance: translateLiveText(record?.displaySubstance, 120),
		location: translateLiveText(record?.location, 120),
		form: translateLiveText(record?.form, 120),
		analysisMethod: translateLiveText(record?.analysisMethod, 180),
		claimedText: translateLiveText(record?.claimedText, 360),
		detectedText: translateLiveText(record?.detectedText, 480),
		claimedSubstances: translateList(record?.claimedSubstances),
		detectedSubstances: translateList(record?.detectedSubstances),
		structureSubstance: translateLiveText(record?.structureSubstance, 120),
		doseSubstance: translateLiveText(record?.doseSubstance, 120),
		sampleDoses: translatedDoses,
		composition: translateLiveText(record?.composition, 900),
		summary: translateLiveText(record?.summary, 1200),
		description: translateLiveText(record?.description, 1600),
		imageAlt: translateLiveText(record?.imageAlt, 240),
	};
};

const displaySubstancesFromText = (...values) => {
	const candidates = values
		.flatMap((value) => Array.isArray(value) ? value : [value])
		.flatMap((value) => String(value || '').split(/\s*(?:,|;|\+|\band\b)\s*/i))
		.map(cleanDisplaySubstance)
		.filter((value) => value && !/^(?:none|unknown|unbekannt|no active substance|aucune substance active|no psychoactive substance|or|instead|sample|samples|tablet|tablets|substance|substances)$/i.test(value))
		.filter((value) => !/(?:sample|tablet|submitted|expected|instead|alongside|containing)/i.test(value));
	return Array.from(new Map(candidates.map((value) => [value.toLowerCase(), value])).values());
};

const displaySubstanceFrom = (...values) => {
	const candidates = displaySubstancesFromText(...values);
	return candidates.length > 1 ? 'Multiple substances' : candidates[0] || '';
};

export const parseSaferparty = (html) => {
	const records = [];
	const pattern = /<a\b([^>]*class=["'][^"']*\bsubstance-link\b[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi;
	for (const match of String(html).matchAll(pattern)) {
		const attributes = match[1];
		const fragment = match[2];
		const href = getAttr(attributes, 'href');
		const title = translateSaferpartyTitle(stripHtml(getClassContent(fragment, 'card-title')));
		if (!href || !title) continue;
		const testFragment = fragment.match(/<div\b[^>]*class=["'][^"']*\bwarnungen--test\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
		const testDetails = stripHtml(testFragment);
		const details = testDetails.split('/').map((part) => part.trim()).filter(Boolean);
		const inferred = inferParts(title, stripHtml(fragment));
		// The substance is the last bracket: "Three Wise Monkeys (No speak) (MDMA)".
		const parenthetical = Array.from(title.matchAll(/\(([^()]+)\)/g)).at(-1)?.[1] || '';
		const detectedText = inferred.detectedText || parenthetical || title;
		// The archive's detail links 404, so link to the archive itself.
		const sourceSlug = String(href).replace(/^.*\//, '').replace(/[?#].*$/, '').trim();
		const sourceUrl = sourceSlug
			? `${SOURCE_CONFIG.saferparty.archiveUrl}#${encodeURIComponent(sourceSlug)}`
			: SOURCE_CONFIG.saferparty.archiveUrl;
		const sourceImages = allAbsoluteImages(fragment, SOURCE_CONFIG.saferparty.archiveUrl);
		records.push({
			id: `saferparty:${href}`,
			sourceId: 'saferparty',
			sourceRecordId: href,
			sourceLabel: SOURCE_CONFIG.saferparty.label,
			sourceUrl,
			title,
			kind: 'sample',
			date: dateFromText(testDetails),
			location: details.at(-1) || '',
			claimedText: inferred.claimedText,
			detectedText,
			displaySubstance: displaySubstanceFrom(detectedText),
			imageUrl: sourceImages[0] || '',
			imageSources: sourceImages,
			imageAlt: `${title} sample photo`,
			summary: `Drug-checking warning published by ${SOURCE_CONFIG.saferparty.label}. Open the original record for the source's full interpretation.`,
			description: `The original ${SOURCE_CONFIG.saferparty.label} archive lists this warning${testDetails ? ` with the source date and location ${testDetails}.` : '.'}`,
			contaminated: /(?:mit synthese|verunreinigt|contaminat|sold as|verkauft als|falschdeklar)/i.test(title),
		});
	}
	return records;
};

const saferpartyApiDate = (value) => String(value || '').match(/^\d{4}-\d{2}-\d{2}/)?.[0] || dateFromText(value);

const saferpartyApiLocation = (item) => {
	const city = compactText(item?.is_city?.is_name_en || item?.is_city?.is_name_de, 120);
	const institution = compactText(item?.is_institution?.is_name_en || item?.is_institution?.is_name_de, 120);
	if (city && institution && normalizeText(city) !== normalizeText(institution)) return `${city} (${institution})`;
	return city || institution;
};

const saferpartyApiSourceUrl = (title, warningId, warningNumber = '') => {
	const detailsId = String(warningId || '').trim();
	const warning = String(warningNumber || title || warningId || '').trim();
	if (!detailsId) return SOURCE_CONFIG.saferparty.warningsUrl;
	const base = SOURCE_CONFIG.saferparty.detailsUrl || SOURCE_CONFIG.saferparty.warningsUrl;
	return `${base}?detailsId=${encodeURIComponent(detailsId)}${warning ? `&warnung=${encodeURIComponent(warning)}` : ''}`;
};

const saferpartyArray = (value) => Array.isArray(value) ? value : (value && typeof value === 'object' ? [value] : []);

const saferpartyFiniteNumber = (value) => {
	if (value === null || value === undefined || value === '') return null;
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
};

const saferpartyNumberText = (value) => {
	const number = saferpartyFiniteNumber(value);
	return number === null ? '' : (Number.isInteger(number) ? String(number) : String(Number(number.toFixed(2))));
};

const saferpartyUnitText = (value) => translateLiveText(value, 40)
	.replace(/\u00c2?\u00b5/gu, 'u')
	.replace(/\u03bc/gu, 'u')
	.trim()
	.toLowerCase();

const saferpartyIngredientData = (item) => saferpartyArray(item?.is_warning_is_ingredient_warning)
	.map((ingredient) => {
		const substance = canonicalSampleSubstanceLabel(translateLiveText(ingredient?.is_substanzpublicname || ingredient?.is_substanzname, 120));
		const amount = saferpartyFiniteNumber(ingredient?.is_amount);
		const unit = saferpartyUnitText(ingredient?.is_unit);
		const percentage = saferpartyFiniteNumber(ingredient?.is_amount_in_percentage);
		const perUnit = translateLiveText(ingredient?.is_per_unit, 60)
			.replace(/\bSt(?:u|Ã¼)ck\b/giu, 'piece')
			.trim();
		return { substance, amount, unit, percentage, perUnit };
	})
	.filter((ingredient) => ingredient.substance || ingredient.amount !== null || ingredient.percentage !== null);

const saferpartyImageSources = (item, warningId) => [
	['front', 'is_picture_front'],
	['back', 'is_picture_back'],
	['side', 'is_picture_side'],
]
	.filter(([, field]) => String(item?.[field] || '').trim())
	.map(([, field]) => saferpartyFullImageUrl(warningId, field));

const saferpartyFormText = (value) => translateLiveText(value, 120)
	.replace(/\bPillen?\b/giu, 'pills')
	.replace(/\bTabletten?\b/giu, 'tablets')
	.replace(/\bSt(?:u|Ã¼)ck\b/giu, 'piece')
	.trim();

const saferpartyComposition = (ingredients) => ingredients.map((ingredient) => {
	const measurements = [];
	const amount = saferpartyNumberText(ingredient.amount);
	if (amount && ingredient.unit) measurements.push(`${amount} ${ingredient.unit}`);
	if (ingredient.perUnit) measurements.push(`per ${ingredient.perUnit}`);
	const percentage = saferpartyNumberText(ingredient.percentage);
	if (percentage) measurements.push(`(${percentage}%)`);
	return [ingredient.substance, measurements.join(' ')].filter(Boolean).join(': ');
}).filter(Boolean).join(' · ');

const saferpartyApiRecord = (item, detail = null) => {
	const source = detail && typeof detail === 'object' ? { ...item, ...detail } : item;
	const warningId = String(item?.is_warningid || detail?.is_warningid || '').trim();
	const warningNumber = String(source?.is_name || '').trim();
	const title = translateSaferpartyTitle(source?.is_title?.is_title_en || source?.is_title?.is_title_de || '');
	if (!warningId || !title) return null;
	const ingredients = saferpartyIngredientData(source);
	const ingredientNames = Array.from(new Map(
		ingredients.map((ingredient) => ingredient.substance)
			.filter(Boolean)
			.map((value) => [normalizeText(value), value]),
	).values());
	const ingredientText = ingredientNames.join(' + ');
	const inferred = inferParts(title, ingredientText);
	const parenthetical = Array.from(title.matchAll(/\(([^()]+)\)/g)).at(-1)?.[1] || '';
	const detectedText = inferred.detectedText || ingredientText || parenthetical || title;
	const claimedText = inferred.claimedText || '';
	const date = saferpartyApiDate(source?.is_submission_date);
	const location = saferpartyApiLocation(source);
	const composition = saferpartyComposition(ingredients);
	const sampleDoses = ingredients.flatMap((ingredient) => {
		if (ingredient.amount !== null && ingredient.unit) return [{ value: ingredient.amount, unit: ingredient.unit, substance: ingredient.substance }];
		if (ingredient.percentage !== null) return [{ value: ingredient.percentage, unit: '%', substance: ingredient.substance }];
		return [];
	});
	const primaryDose = sampleDoses.find((dose) => /^(?:mg|ug)$/i.test(dose.unit)) || sampleDoses[0] || null;
	const imageSources = saferpartyImageSources(source, warningId);
	const form = saferpartyFormText(source?.is_safer_use_typ?.is_name_en || source?.is_safer_use_typ?.is_name || '');
	const laboratory = translateLiveText(source?.is_laboratory?.is_name_en || source?.is_laboratory?.is_name_de || '', 120);
	const analysisMethod = laboratory ? `Laboratory drug checking (${laboratory})` : '';
	const sourceUrl = saferpartyApiSourceUrl(title, warningId, warningNumber);
	return {
		id: `saferparty:${warningId}`,
		sourceId: 'saferparty',
		sourceRecordId: warningId,
		sourceLabel: SOURCE_CONFIG.saferparty.label,
		sourceUrl,
		title,
		kind: 'sample',
		date,
		location,
		form,
		analysisMethod,
		claimedText,
		detectedText,
		claimedSubstances: displaySubstancesFromText(claimedText),
		detectedSubstances: ingredientNames.length ? ingredientNames : displaySubstancesFromText(detectedText),
		displaySubstance: displaySubstanceFrom(ingredientNames.length ? ingredientNames : detectedText),
		sampleDose: primaryDose?.value ?? null,
		sampleDoseUnit: primaryDose?.unit || '',
		doseSubstance: primaryDose?.substance || '',
		sampleDoses,
		composition,
		imageUrl: imageSources[0] || '',
		imageSources,
		imageType: imageSources.length ? 'photo' : 'none',
		imageAlt: `${title} sample photo`,
		summary: composition || ingredientText || `Substances reported for this ${SOURCE_CONFIG.saferparty.label} sample are not quantified.`,
		description: composition || ingredientText || `The ${SOURCE_CONFIG.saferparty.label} record does not report a quantified composition for this sample.`,
		contaminated: /(?:mit synthese|verunreinigt|contaminat|sold as|verkauft als|falschdeklar)/i.test(title),
	};
};

export const parseSaferpartyApi = (payload) => {
	const values = Array.isArray(payload) ? payload : (Array.isArray(payload?.value) ? payload.value : []);
	return values.map(saferpartyApiRecord).filter(Boolean);
};

export const parseBerlinArchiveLinks = (html, baseUrl = SOURCE_CONFIG['drugchecking-berlin'].archiveUrl) => {
	const links = [];
	for (const match of String(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
		const href = getAttr(match[1], 'href');
		const label = stripHtml(match[2]);
		if (!href || !/warnungen[ -]?archiv/i.test(`${href} ${label}`)) continue;
		const sourceUrl = absoluteUrl(href, baseUrl);
		try {
			const parsed = new URL(sourceUrl);
			if (!/^(?:www\.)?drugchecking\.berlin$/i.test(parsed.hostname)
				|| !/^\/aktuelle-warnungen\/?$/i.test(parsed.pathname)
				|| !/warnungen-archiv/i.test(parsed.searchParams.get('id') || '')) continue;
			links.push(parsed.href);
		} catch {
			// Ignore malformed navigation links supplied by the publisher.
		}
	}
	return Array.from(new Set(links));
};

export const parseBerlin = (html, sourcePageUrl = SOURCE_CONFIG['drugchecking-berlin'].archiveUrl) => {
	const records = [];
	const modalOpenPattern = /<div\b([^>]*)>/gi;
	for (const match of String(html).matchAll(modalOpenPattern)) {
		const attributes = match[1];
		const id = getAttr(attributes, 'id');
		if (!id || !/\buk-modal\b/i.test(attributes)) continue;
		const openingEnd = (match.index || 0) + match[0].length;
		const fragment = extractBalancedDiv(String(html), openingEnd);
		const headings = getTagContents(fragment, 'h1').map(stripHtml).map((value) => compactText(value, 220)).filter(Boolean);
		const title = translateBerlinText(headings.reverse().find((value) => !/(warnhinweis|wirkstoffe|erscheinungs|risikoeinsch|safer use)/i.test(value)) || headings[0] || '')
			.replace(/\s+warning:\s*$/i, '')
			.trim();
		const fullText = stripHtml(fragment);
		if (!title || !fullText) continue;
		const dateRaw = fullText.match(/(?:abgabe der probe|probe abgegeben|eingereicht)[^0-9]{0,35}(\d{1,2}(?:\s*\.\s*|\s+)\p{L}+\s+20\d{2}|\d{1,2}[./]\d{1,2}[./]20\d{2})/iu)?.[1] || fullText;
		const activeRaw = berlinActiveResultText(fragment);
		const colonLines = Array.from(activeRaw.matchAll(/([A-Za-z0-9][A-Za-z0-9+ -]{0,40}?)\s*:\s*(\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|µg|ug|%)|ohne mengenbestimmung)/gi))
			.map((match) => `${match[1].trim()}: ${match[2].replace(/ohne mengenbestimmung/i, 'amount not determined')}`);
		const numberedLines = Array.from(activeRaw.matchAll(/(?:^|\s)\d+\s+([A-Za-z0-9][A-Za-z0-9+ -]{1,45}?)\s+(\d+(?:[.,]\d+)?\s*(?:mg\/g|mg|µg|ug|%)|ohne mengenbestimmung)(?=\s|$)/gi))
			.map((match) => `${match[1].trim()}: ${match[2].replace(/ohne mengenbestimmung/i, 'amount not determined')}`);
		const activeLines = colonLines.length
			? colonLines
			: numberedLines.length
				? numberedLines
				: Array.from(activeRaw.matchAll(/(\d+(?:[.,]\d+)?\s*(?:mg|µg|ug))\s+([A-Za-z0-9][A-Za-z0-9+ -]{1,40}(?:hydrochlorid|hydrochloride|tartrat|tartrate))/gi))
					.map((match) => `${match[2].trim()}: ${match[1]}`);
		const activeText = compactText(translateBerlinTerms(activeLines.join(' ')), 480);
		const sampleDoses = Array.from(activeText.matchAll(/([A-Za-z0-9][A-Za-z0-9+ -]{0,40}?)\s*:\s*(\d+(?:[.,]\d+)?)\s*(mg\/g|mg|µg|ug|%)(?=\s|,|;|$)/gi))
			.map((entry) => ({
				substance: entry[1].replace(/[-\s]*(?:hydrochloride|hydrochlorid|tartrate|tartrat)$/i, '').trim(),
				value: Number(entry[2].replace(',', '.')),
				unit: entry[3].toLowerCase().replace('µg', 'ug'),
			}))
			.filter((entry) => entry.substance && Number.isFinite(entry.value));
		const amount = sampleDoses[0] || parseAmount(activeText);
		const doseSubstance = sampleDoses[0]?.substance || activeText.match(/\b([A-Za-z0-9][A-Za-z0-9+ -]{1,30}?)\s*:\s*\d/i)?.[1]?.replace(/[-\s]*(?:hydrochloride|hydrochlorid)$/i, '').trim() || activeText.match(/\b(MDMA|2C-B|2-MMC|3-MMC|4-MMC|4-CMC)\b/i)?.[1] || '';
		const inferred = inferParts(title, fullText);
		const activeNames = Array.from(activeText.matchAll(/\b([A-Za-z0-9][A-Za-z0-9+ -]{1,40}?)\s*:/g)).map((item) => item[1]);
		const displaySubstance = displaySubstanceFrom(activeNames.length ? activeNames : [doseSubstance || inferred.detectedText || title]);
		const contaminated = /(?:verunreinigt|verunreinigung|falschdeklar|contaminat|adulterat|4-cmc|2-mmc|3-mmc|m-alpha)/i.test(title + fullText);
		const parsedDate = dateFromText(dateRaw);
		const imageDate = Array.from(String(fragment).matchAll(/<img\b([^>]+)>/gi))
			.map((image) => dateFromText(getAttr(image[1], 'alt') || getAttr(image[1], 'title')))
			.find(Boolean) || '';
		// Old Berlin modals can have stale text. Prefer the date in the image alt text; never guess a year from the ID.
		const date = imageDate || parsedDate;
		const reportBits = [
			contaminated ? 'The source reports an unexpected or additional substance.' : /hochdos/i.test(fullText) ? 'The source flags a high-dose sample.' : 'Drug-checking result.',
			activeText ? `Reported result: ${activeText}.` : '',
			date ? `Sample handed in on ${date} in Berlin.` : 'Sample handed in in Berlin.',
		].filter(Boolean);
		const sourceImages = allAbsoluteImages(fragment, sourcePageUrl)
			.map((value) => value.split('#')[0]);
		const recordImageKey = id.replace(/[^a-z0-9]/gi, '').toLowerCase();
		const matchingSourceImages = sourceImages.filter((value) => {
			try {
				const filename = decodeURIComponent(new URL(value).pathname.split('/').at(-1) || '')
					.replace(/\.[a-z0-9]+$/i, '')
					.replace(/[^a-z0-9]/gi, '')
					.toLowerCase();
				return filename.startsWith(recordImageKey);
			} catch {
				return false;
			}
		});
		// Prefer the image whose filename matches the record ID. Older IDs differ; then use every image in the modal.
		const recordImages = matchingSourceImages.length ? matchingSourceImages : sourceImages;
		records.push({
			id: `drugchecking-berlin:${id}`,
			sourceId: 'drugchecking-berlin',
			sourceRecordId: id,
			sourceLabel: SOURCE_CONFIG['drugchecking-berlin'].label,
			sourceUrl: `${sourcePageUrl}#${id}`,
			title,
			kind: 'sample',
			date,
			location: 'Berlin',
			claimedText: inferred.claimedText,
			detectedText: activeText || inferred.detectedText,
			displaySubstance,
			imageUrl: recordImages[0] || '',
			imageSources: recordImages,
			imageAlt: `${title} sample photo`,
			imageType: 'photo',
			sampleDose: amount?.value ?? null,
			sampleDoseUnit: amount?.unit || '',
			doseSubstance,
			sampleDoses,
			summary: reportBits.join(' '),
			description: `Original report from ${SOURCE_CONFIG['drugchecking-berlin'].label}. ${reportBits.slice(1).join(' ')}`.trim(),
			contaminated,
		});
	}
	return records;
};

export const mergeBerlinRecords = (pages = []) => Array.from(new Map(
	(Array.isArray(pages) ? pages : [])
		.flatMap(({ html, url }) => parseBerlin(html, url))
		.map((record) => [record.id, record]),
).values());

const parsePdfLinks = (html, baseUrl) => Array.from(new Set(Array.from(String(html).matchAll(/<a\b[^>]*href=["']([^"']+\.pdf(?:\?[^"']*)?)["'][^>]*>/gi))
	.map((match) => absoluteUrl(match[1], baseUrl))
	.filter(Boolean)));

const parsePdfLink = (html, baseUrl) => {
	const links = parsePdfLinks(html, baseUrl);
	return links.find((link) => /(?:engl|english|eng)/i.test(link)) || links[0] || '';
};

export const parseCheckitIndex = (html, baseUrl) => {
	const links = [];
	const pattern = /<a\b([^>]*href=["'][^"']+[^"'][^>]*)>([\s\S]*?)<\/a>/gi;
	for (const match of String(html).matchAll(pattern)) {
		const href = getAttr(match[1], 'href');
		const label = compactText(stripHtml(match[2]), 240);
		if (!href || !label || !/(?:aktuelle-warnungen|current-warnings|warnung-|warning-)/i.test(href)) continue;
		links.push({ href: absoluteUrl(href, baseUrl), label });
	}
	return Array.from(new Map(links.map((item) => [item.href, item])).values());
};

export const parseCheckitRecord = (html, url, label, target = '') => {
	const fullText = stripHtml(getTagContent(html, 'article') || getTagContent(html, 'main') || html);
	const reportHeading = compactText(fullText.match(/(?:current warnings|drug checking results)[^\n]{0,120}/i)?.[0] || '', 220);
	const title = translateCheckitText(reportHeading || compactText(label, 220) || 'checkit! current warning report');
	const pdf = parsePdfLink(html, url);
	const inferred = inferParts(title, fullText);
	const submitted = fullText.match(/(?:sample|substance|tablet|pill|powder)?\s*submitted(?:\s+for analysis)?\s+as\s+([^,.;\n]+)/i)?.[1] || '';
	const detected = fullText.match(/(?:instead of|in addition to|alongside|contain(?:s|ed|ing)?|found|identified|detected|with)\s+([^.;\n]+)/i)?.[1] || inferred.detectedText || (/\bmdma\b/i.test(fullText) ? 'MDMA' : '');
	const publishedAt = getAttr((html.match(/<meta\b[^>]*property=["']article:published_time["'][^>]*>/i) || [])[0], 'content');
	const aggregateReport = /current warnings|calendar week|drug checking results/i.test(title);
	const claimedDisplay = aggregateReport ? '' : translateCheckitText(compactEvidence(submitted || inferred.claimedText, 320));
	const detectedDisplay = translateCheckitText(compactEvidence(detected, 480));
	return {
		id: `checkit:${url}`,
		sourceId: 'checkit',
		sourceLabel: CHECKIT_SOURCE.label,
		sourceUrl: url,
		title,
		kind: 'alert',
		date: dateFromText(publishedAt || fullText),
		location: 'Vienna',
		claimedText: claimedDisplay,
		detectedText: detectedDisplay,
		displaySubstance: aggregateReport ? 'Multiple substances' : (displaySubstanceFrom(detectedDisplay || title) || displaySubstanceFrom(target)),
		imageUrl: '',
		imageType: pdf ? 'pdf-photo' : 'none',
		documentUrl: pdf,
		documentPage: 1,
		pdfImagePage: pdf ? 1 : null,
		pdfImageIndex: pdf ? 0 : null,
		imageAlt: 'Original checkit! warning report',
		summary: `checkit! Vienna published this warning${claimedDisplay ? ` for a sample submitted as ${claimedDisplay}` : ''}${detectedDisplay ? `; reported finding: ${detectedDisplay}` : ''}.`,
		description: pdf ? 'The original checkit! report PDF contains the detailed findings and source photographs for the reported samples.' : 'Open the original checkit! report for the complete warning and laboratory context.',
		contaminated: /(?:instead of|in addition to|unexpected|adulterat|contaminat|falsch)/i.test(fullText),
	};
};

const PDF_ACTIVE_LABEL = /(?:content|active\s+ingredients?|ingredients?|inhaltsstoff\s*e?|wirkstoff\s*e?)/i;
const PDF_BLOCK_END = /(?:logo|back|colour|color|length|width|depth|thickness|dicke|gewicht|weight|content|active\s+ingredients?|ingredients?|inhaltsstoff\s*e?|wirkstoff\s*e?|date)\s*:/i;

const addPdfDoseEntry = (entries, value, unit, substance = '') => {
	const number = Number(String(value).replace(',', '.'));
	if (!Number.isFinite(number) || number <= 0) return;
	const normalizedUnit = String(unit).toLowerCase().replace(/Â?µg/g, 'ug');
	const cleanedSubstance = compactText(substance, 80)
		.replace(/^[+|,:;\s]+|[+|,:;\s]+$/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (!cleanedSubstance) return;
	const key = `${number}:${normalizedUnit}:${cleanedSubstance.toLowerCase()}`;
	if (!entries.some((entry) => entry.key === key)) entries.push({ key, value: number, unit: normalizedUnit, substance: cleanedSubstance });
};

export const extractPdfDoseEntries = (value) => {
	const text = repairMojibake(value)
		.replace(/\b([A-Za-z0-9]{1,3})\s*-\s*(?=[A-Za-z0-9])/g, '$1-')
		.replace(/\s+/g, ' ')
		.trim();
	const entries = [];
	const dosePattern = /(\d+(?:[.,]\d+)?)\s*(mg|ug|µg)\b(?!\s*\/\s*g)\s*(?:of\s+)?([A-Za-z0-9][A-Za-z0-9+().'’/\-]*)?/gi;
	const parentheticalPattern = /([A-Za-z][A-Za-z0-9+().'’/\-]*)\s*\(\s*(\d+(?:[.,]\d+)?)\s*(mg|ug|µg)\s*\)/gi;
	const blocks = Array.from(text.matchAll(new RegExp(`${PDF_ACTIVE_LABEL.source}\\s*:?\\s*([\\s\\S]*?)(?=\\s+${PDF_BLOCK_END.source}|$)`, 'gi')))
		.map((match) => match[1])
		.filter(Boolean);
	for (const block of blocks) {
		for (const match of block.matchAll(parentheticalPattern)) addPdfDoseEntry(entries, match[2], match[3], match[1]);
		for (const match of block.matchAll(dosePattern)) addPdfDoseEntry(entries, match[1], match[2], match[3]);
	}
	if (!blocks.length) {
		const fallbackPattern = /\b([A-Za-z][A-Za-z0-9+().'’/\-]*)\s*(?:\(|:)\s*(\d+(?:[.,]\d+)?)\s*(mg|ug|µg)\b(?!\s*\/\s*g)/gi;
		for (const match of text.matchAll(fallbackPattern)) addPdfDoseEntry(entries, match[2], match[3], match[1]);
	}
	return entries.map(({ key, ...entry }) => entry);
};

const translateCheckitSubstance = (value) => compactText(value, 80)
	.replace(/\bKoffein\b/gi, 'Caffeine')
	.replace(/\bAmphetamin\b/gi, 'Amphetamine')
	.replace(/\bKetamin\b/gi, 'Ketamine')
	.replace(/\bKokain\b/gi, 'Cocaine')
	.replace(/\bProcain\b/gi, 'Procaine')
	.replace(/\bMephedron\b/gi, 'Mephedrone')
	.replace(/\bunbekannte(?:r|s)?\s+Substanz\b/gi, 'Unknown substance')
	.replace(/\bkeine\s+psychoaktive\s+Substanz\b/gi, 'No psychoactive substance')
	.replace(/\bBruchstück\b/gi, 'fragment')
	.replace(/\bverschiedene\s+Cathinone\b/gi, 'Various cathinones')
	.replace(/\b4-blättriges\s+Kleeblatt\b/gi, 'four-leaf clover')
	.replace(/\bDurchmesser\b/gi, 'Diameter')
	.replace(/\bSubstanz\b/gi, 'substance')
	.replace(/\bInhaltsstoff\s*e?\b/gi, 'Ingredients');

const translateCheckitText = (value) => translateCheckitSubstance(value)
	.replace(/\bR\u00fcckseite\b/gi, 'Back')
	.replace(/\bFarbe\b/gi, 'Colour')
	.replace(/\bL\u00e4nge\b/gi, 'Length')
	.replace(/\bBreite\b/gi, 'Width')
	.replace(/\bDicke\b/gi, 'Depth')
	.replace(/\bGewicht\b/gi, 'Weight')
	.replace(/\bBruchrille\b/gi, 'break line')
	.replace(/\bkein Logo\b/gi, 'no logo')
	.replace(/\bnicht erkennbar\b/gi, 'not identifiable')
	.replace(/\bunbekannt(?:e|er|es)?\b/gi, 'unknown')
	.replace(/\bgr\u00fcn\b/gi, 'green')
	.replace(/\bblau\b/gi, 'blue')
	.replace(/\bbeige\/grau\b/gi, 'beige/grey')
	.replace(/\bgrau\b/gi, 'grey')
	.replace(/\blila\b/gi, 'purple')
	.replace(/\brot\b/gi, 'red')
	.replace(/\brosa\b/gi, 'pink')
	.replace(/\bmehrfarbig\b/gi, 'multicoloured')
	.replace(/\bInhaltsstoff\s*e?\b/gi, 'Contents');

const CHECKIT_FIELD_LABELS = '(?:Logo|Back|Colour|Color|Farbe|Length\\s*x\\s*Width|Diameter|Depth|Dicke|Thickness|Gewicht|Weight|Content|Inhaltsstoff\\s*e?|Wirkstoff\\s*e?|Date|Datum)';

const normalizeCheckitLabels = (value) => String(value || '')
	.replace(/R(?:ü|u|\?)ckseite/gi, 'Back')
	.replace(/L(?:ä|a|\?)nge/gi, 'Length')
	.replace(/gr(?:ü|u|\?)n/gi, 'green')
	.replace(/Durchmesser/gi, 'Diameter');

const checkitFieldValue = (block, labels) => {
	const normalized = normalizeCheckitLabels(block);
	const match = normalized.match(new RegExp(`(?:${labels})\\s*:?\\s*([\\s\\S]*?)(?=\\s+${CHECKIT_FIELD_LABELS}\\s*:|$)`, 'i'));
	return translateCheckitText(match?.[1] || '');
};

const checkitClaimFor = (value) => {
	let claim = '';
	for (const match of String(value || '').matchAll(/(?:Als|As)\s+(.{1,100}?)\s+(?:zur\s+Analyse\s+abgegeben|submitted(?:\s+for\s+analysis)?)/gi)) {
		claim = compactText(match[1], 120)
			.replace(/[.!,:;]+$/g, '')
			.replace(/\s+/g, ' ')
			.trim();
	}
	return translateCheckitText(claim);
};

const checkitDetectedSubstances = (value, doses = []) => {
	const doseNames = doses.map((dose) => translateCheckitSubstance(dose.substance)).filter(Boolean);
	if (doseNames.length) return Array.from(new Set(doseNames));
	const text = translateCheckitText(value)
		.replace(/\([^)]*\)/g, '')
		.replace(/^\s*(?:contents?|ingredients?)\s*:?\s*/i, '');
	return Array.from(new Set(text
		.split(/\s*\+\s*|\s*[,;|]\s*/)
		.map((part) => compactText(part, 100).replace(/^[-:]+|[-:]+$/g, '').trim())
		.filter((part) => part && !/^\d+(?:[.,]\d+)?\s*(?:mg|ug|mg\/g)$/i.test(part))));
};

const checkitSampleContaminated = (claimed, detected, target, record, substances) => {
	const claimedTarget = containsTarget(claimed, target);
	const unexpectedSubstance = substances.some((substance) => !containsTarget(substance, target));
	return Boolean(record.contaminated)
		|| /(?:unexpected|unknown|instead of|in addition|unbekannt|falsch|bedenklich)/i.test(`${claimed} ${detected}`)
		|| (claimedTarget && unexpectedSubstance);
};

const checkitSampleFacts = ({ logo, back, colour, dimensions, diameter, depth, weight, contents, detectedText }) => [
	logo ? `Logo: ${logo}.` : '',
	back ? `Back: ${back}.` : '',
	colour ? `Colour: ${colour}.` : '',
	dimensions ? `Length × width: ${dimensions}.` : '',
	diameter ? `Diameter: ${diameter}.` : '',
	depth ? `Depth: ${depth}.` : '',
	weight ? `Tablet weight: ${weight}.` : '',
	contents || detectedText ? `Test result: ${contents || detectedText}.` : '',
].filter(Boolean).join(' ');

const trimCheckitSampleBlock = (value) => {
	const text = String(value || '');
	const boundary = text.search(/\s+(?:(?:Als|As)\s+.{1,100}?(?:zur\s+Analyse\s+abgegeben|submitted)|Vorsicht|Caution|Please\s+note|Date\s*:|Datum\s*:|checkit!\s+is\s+a\s+scientific|Financed\s+by|Finanziert\s+durch)/i);
	return (boundary >= 0 ? text.slice(0, boundary) : text).trim();
};

const splitCheckitLogoBlocks = (text) => {
	const starts = Array.from(String(text || '').matchAll(/\bLogo\s*:/gi)).map((match) => match.index || 0);
	return starts.map((start, index) => ({
		start,
		text: trimCheckitSampleBlock(String(text).slice(start, starts[index + 1] ?? String(text).length)),
	}));
};

const checkitRecordFromSample = (record, target, page, block, sampleIndex, imageIndex, imageCount, claimedText, kind = 'sample') => {
	const logo = checkitFieldValue(block, 'Logo');
	const back = checkitFieldValue(block, 'Back');
	const colour = checkitFieldValue(block, '(?:Colour|Color|Farbe)');
	const dimensions = checkitFieldValue(block, 'Length\\s*x\\s*Width');
	const diameter = checkitFieldValue(block, 'Diameter');
	const depth = checkitFieldValue(block, '(?:Depth|Dicke|Thickness)');
	const weight = checkitFieldValue(block, '(?:Weight|Gewicht)');
	const contents = checkitFieldValue(block, '(?:Content|Inhaltsstoff\\s*e?|Wirkstoff\\s*e?)');
	const doses = extractPdfDoseEntries(block).map((dose) => ({ ...dose, substance: translateCheckitSubstance(dose.substance) }));
	const detectedSubstances = checkitDetectedSubstances(contents, doses);
	const detectedText = detectedSubstances.join(', ') || translateCheckitText(contents);
	const displayedDose = doses.find((dose) => containsTarget(dose.substance, target)) || doses[0];
	const label = logo || `Sample ${sampleIndex + 1}`;
	const title = [label, detectedText].filter(Boolean).join(' — ');
	const summary = checkitSampleFacts({ logo, back, colour, dimensions, diameter, depth, weight, contents, detectedText });
	const hasPdfImage = Boolean(record.documentUrl) && imageCount !== 0;
	return {
		id: `checkit:${record.documentUrl || record.sourceUrl}:${page.page}:${kind}:${sampleIndex}`,
		sourceId: 'checkit',
		sourceLabel: CHECKIT_SOURCE.label,
		sourceUrl: record.sourceUrl,
		title,
		kind,
		date: record.date,
		location: 'Vienna',
		claimedText,
		claimedSubstances: claimedText ? [claimedText] : [],
		detectedText,
		detectedSubstances,
		displaySubstance: doses.length > 1 || detectedSubstances.length > 1
			? 'Multiple substances'
			: cleanDisplaySubstance(displayedDose?.substance || detectedSubstances[0] || detectedText || target),
		imageUrl: '',
		imageType: hasPdfImage ? 'pdf-photo' : 'none',
		documentUrl: record.documentUrl,
		documentPage: page.page,
		pdfImagePage: hasPdfImage ? page.page : null,
		pdfImageIndex: hasPdfImage ? imageIndex : null,
		imageAlt: `${title || 'Tested sample'} from the original checkit! Vienna report`,
		sampleDoses: doses,
		sampleDose: displayedDose?.value ?? null,
		sampleDoseUnit: displayedDose?.unit || '',
		doseSubstance: displayedDose?.substance || '',
		composition: translateCheckitText(contents),
		summary: summary || `Individual tested sample from the original checkit! Vienna report for ${claimedText || 'an unidentified submission'}.`,
		description: 'This card is one individual sample extracted from the original checkit! Vienna report PDF. The source page and the exact PDF page are linked below.',
		contaminated: checkitSampleContaminated(claimedText, detectedText, target, record, detectedSubstances),
	};
};

const checkitBulletSamples = (record, target, page, text, startingIndex, activeClaim) => {
	const samples = [];
	const sectionPattern = /(?:Tatsächliche\s+Inhaltsstoffe(?:\s+der\s+verschiedenen\s+Proben)?|Actual\s+contents(?:\s+of\s+the\s+different\s+samples)?)[^•]*?([•][\s\S]*?)(?=\s+(?:Als|As)\s+.{1,100}?(?:zur\s+Analyse\s+abgegeben|submitted)|$)/gi;
	let index = startingIndex;
	for (const match of String(text || '').matchAll(sectionPattern)) {
		const claim = checkitClaimFor(String(text).slice(0, match.index || 0)) || activeClaim;
		const bullets = String(match[1] || '').split('•').map((value) => compactText(value, 480)).filter(Boolean);
		for (const bullet of bullets) {
			const sample = checkitRecordFromSample(record, target, page, `Contents: ${bullet}`, index, 0, 0, claim, 'sample');
			sample.id = `checkit:${record.documentUrl || record.sourceUrl}:${page.page}:result:${index}`;
			sample.title = `${claim || 'Sample'} ${index + 1}${sample.detectedText ? ` — ${sample.detectedText}` : ''}`;
			sample.imageAlt = `${sample.title} from the original checkit! Vienna report`;
			samples.push(sample);
			index += 1;
		}
	}
	return samples;
};

export const parseCheckitPdfSamples = (pdfPages, record, target = '') => {
	const pages = Array.isArray(pdfPages) ? pdfPages : [];
	const samples = [];
	let activeClaim = translateCheckitText(record?.claimedText || '');
	let sampleIndex = 0;
	for (const page of pages) {
		const text = repairMojibake(page?.text || '').replace(/\s+/g, ' ').trim();
		if (!text) continue;
		const pageClaim = checkitClaimFor(text);
		if (pageClaim) activeClaim = pageClaim;
		const blocks = splitCheckitLogoBlocks(text);
		for (const block of blocks) {
			const claim = checkitClaimFor(text.slice(0, block.start)) || activeClaim;
			const imageCount = Array.isArray(page.images) ? page.images.length : -1;
			const pageBlockIndex = blocks.indexOf(block);
			const imageIndex = imageCount > 0 && imageCount < blocks.length * 2 ? pageBlockIndex : pageBlockIndex * 2;
			samples.push(checkitRecordFromSample(record, target, page, block.text, sampleIndex, imageIndex, imageCount, claim));
			sampleIndex += 1;
		}
		const bulletSamples = checkitBulletSamples(record, target, page, text, sampleIndex, activeClaim);
		samples.push(...bulletSamples);
		sampleIndex += bulletSamples.length;
	}
	return samples;
};

const expandCheckitRecord = async (record, target) => {
	if (!record.documentUrl) return [record];
	try {
		const text = await Promise.race([
			getPdfText(record.documentUrl),
			new Promise((_, reject) => setTimeout(() => reject(new Error('PDF text extraction timed out')), 8_000)),
		]);
		const samples = parseCheckitPdfSamples(text.pages, record, target);
		return samples.length ? samples : [record];
	} catch {
		return [record];
	}
};

const settledMap = async (items, worker, concurrency = 12) => {
	const results = new Array(items.length);
	let cursor = 0;
	const consume = async () => {
		while (cursor < items.length) {
			const index = cursor;
			cursor += 1;
			try {
				results[index] = { status: 'fulfilled', value: await worker(items[index], index) };
			} catch (reason) {
				results[index] = { status: 'rejected', reason };
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, consume));
	return results;
};

const translateTripTalksSubstance = (value) => compactText(value, 120)
	.replace(/\*(?:HCl|Sulfat)\b/gi, '')
	.replace(/\bHydrochlorid\b/gi, '')
	.replace(/\bKoffein\b/gi, 'Caffeine')
	.replace(/\bAmphetamin\b/gi, 'Amphetamine')
	.replace(/\bMethamphetamin\b/gi, 'Methamphetamine')
	.replace(/\bKetamin\b/gi, 'Ketamine')
	.replace(/\bKokain\b/gi, 'Cocaine')
	.replace(/\bMephedron\b/gi, 'Mephedrone')
	.replace(/\bHeroin\b/gi, 'Heroin')
	.replace(/\bPille\b/gi, 'pill')
	.replace(/\bTablette\b/gi, 'tablet')
	.replace(/\bProbe\b/gi, 'sample')
	.replace(/\s+/g, ' ')
	.trim();

const cleanTripTalksClaim = (value) => {
	const translated = translateTripTalksSubstance(value)
		.replace(/\s*\((?:Ecstasy\/XTC|XTC|Ecstasy)\)\s*/gi, ' ')
		.replace(/\b(?:Pille|Tablette|Probe|pill|tablet|sample)\b/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return /\b(?:MDMA|Ecstasy|XTC)\b/i.test(translated) ? 'MDMA' : translated;
};

const translateEnergyControlValue = (value) => compactText(value, 220)
	.replace(/\bCafe[ií]na\b/giu, 'Caffeine')
	.replace(/\bAnfetamina\s+Sulfato\b/giu, 'Amphetamine sulfate')
	.replace(/\bAnfetamina\b/giu, 'Amphetamine')
	.replace(/\bMetanfetamina\b/giu, 'Methamphetamine')
	.replace(/\bKetamina\b/giu, 'Ketamine')
	.replace(/\bCoca[ií]na\b/giu, 'Cocaine')
	.replace(/\bMefedrona\b/giu, 'Mephedrone')
	.replace(/\bNinguna\s+sustancia\s+activa\b/giu, 'No active substance')
	.replace(/\bSustancia\s+desconocida\b/giu, 'Unknown substance')
	.replace(/\bSubproductes?\s+de\s+síntesis\b/giu, 'Synthesis by-products')
	.replace(/\bSubproductos?\s+de\s+s[ií]ntesis\b/giu, 'Synthesis by-products')
	.replace(/\bCreatina\b/giu, 'Creatine')
	.replace(/\bLactosa\b/giu, 'Lactose')
	.replace(/\bSacarosa\b/giu, 'Sucrose')
	.replace(/\bAz[uú]cares\b/giu, 'Sugars')
	.replace(/\bDiluyente\b/giu, 'Diluent')
	.replace(/\bLSD\s+Tartrato\b/giu, 'LSD tartrate')
	.replace(/\bBaleares\b/giu, 'Balearic Islands')
	.replace(/\bIslas\s+Baleares\b/giu, 'Balearic Islands')
	.replace(/\bCatalu[nñ]a\b/giu, 'Catalonia')
	.replace(/\bAndaluc[ií]a\b/giu, 'Andalusia')
	.replace(/\bPa[ií]s\s+Vasco\b/giu, 'Basque Country')
	.replace(/\bNo\s+identificable\b/giu, 'Unidentified')
	.replace(/\s+/g, ' ')
	.trim();

const isEnergyControlNonActive = (value) => /^(?:no active substance|unknown substance|creatine|lactose|sucrose|sugars|diluent|synthesis by-products?)$/i.test(String(value || '').trim());

const energyControlRowEntries = (row) => (Array.isArray(row?.substances) ? row.substances : [])
	.map((item) => {
		const substance = translateEnergyControlValue(item?.substance || '');
		const rawValue = String(item?.value ?? '').trim().replace(',', '.');
		const value = rawValue ? Number(rawValue) : null;
		const unit = String(item?.unit || '').trim().toLowerCase();
		return {
			substance,
			value: Number.isFinite(value) ? value : null,
			unit,
		};
	})
	.filter((item) => item.substance);

const energyControlExpectedSubstanceId = (target, suppliedAliases = []) => {
	const aliases = targetAliases(target, suppliedAliases);
	if (aliases.some((value) => ['mdma', 'ecstasy', 'molly', 'xtc'].includes(value))) return 1;
	if (aliases.some((value) => ['2c b', '2cb'].includes(value))) return 2;
	return null;
};

export const parseEnergyControlRecords = (payload, target, suppliedAliases = []) => {
	const records = [];
	for (const [index, row] of (Array.isArray(payload) ? payload : []).entries()) {
		const entries = energyControlRowEntries(row);
		const meaningfulEntries = entries.filter((entry) => !isEnergyControlNonActive(entry.substance));
		const detectedNames = Array.from(new Map(meaningfulEntries
			.map((entry) => [entry.substance.toLowerCase(), entry.substance])).values());
		const sampleDoses = meaningfulEntries
			.filter((entry) => Number.isFinite(entry.value) && entry.unit)
			.map((entry) => ({ substance: entry.substance, value: entry.value, unit: entry.unit }));
		const detectedText = meaningfulEntries.length
			? meaningfulEntries.map((entry) => `${entry.substance}${Number.isFinite(entry.value) && entry.unit ? `: ${entry.value} ${entry.unit}` : ': amount not determined'}`).join(', ')
			: '';
		const targetDetected = detectedNames.some((name) => containsTarget(name, target, suppliedAliases));
		const targetDose = sampleDoses.find((dose) => containsTarget(dose.substance, target, suppliedAliases));
		const imageSources = Array.from(new Set([row?.image, row?.image_rear]
			.map((value) => absoluteUrl(value, SOURCE_CONFIG.energycontrol.apiUrl))
			.filter(Boolean)));
		const title = translateEnergyControlValue(row?.logo || '') || 'Unidentified tablet';
		const date = dateFromText(row?.date || '');
		const location = translateEnergyControlValue(row?.procedence || '') || 'Spain';
		const metadata = [
			Number.isFinite(Number(row?.pillweight)) ? `Pill weight: ${Number(row.pillweight)} mg` : '',
			Number.isFinite(Number(row?.diameter)) && Number(row.diameter) > 0 ? `Diameter: ${Number(row.diameter)} mm` : '',
			row?.divisible === 1 || /^yes$/i.test(String(row?.divisible || '')) ? 'Divisible: yes' : row?.divisible ? 'Divisible: no' : '',
		].filter(Boolean).join('. ');
		const recordKey = imageSources.join('|') || [date, title, location, detectedText, index].join(':');
		if (!detectedNames.length && !detectedText) continue;
		records.push({
			id: `energycontrol:${recordKey}`,
			sourceId: 'energycontrol',
			sourceRecordId: recordKey,
			sourceLabel: SOURCE_CONFIG.energycontrol.label,
			sourceUrl: SOURCE_CONFIG.energycontrol.archiveUrl,
			title,
			kind: 'sample',
			date,
			location,
			form: 'tablet',
			analysisMethod: 'Laboratory analysis',
			claimedText: '',
			detectedText,
			detectedSubstances: detectedNames,
			displaySubstance: detectedNames.length > 1 ? 'Multiple substances' : displaySubstanceFrom(detectedNames[0] || target),
			imageUrl: imageSources[0] || '',
			imageSources,
			imageAlt: `${title} tablet from Energy Control`,
			imageType: imageSources.length ? 'photo' : 'none',
			sampleDose: targetDose?.value ?? null,
			sampleDoseUnit: targetDose?.unit || '',
			doseSubstance: targetDose?.substance || '',
			sampleDoses,
			composition: detectedText,
			summary: `Energy Control published this laboratory result${location ? ` from ${location}` : ''}.${detectedText ? ` Reported composition: ${detectedText}.` : ''}`,
			description: `Original pill analysis published by Energy Control.${metadata ? ` ${metadata}.` : ''}`,
			contaminated: targetDetected && detectedNames.some((name) => !containsTarget(name, target, suppliedAliases)),
		});
	}
	return Array.from(new Map(records.map((record) => [record.id, record])).values());
};

const energyControlApiUrl = (year, substanceId, month = '') => {
	const url = new URL(SOURCE_CONFIG.energycontrol.apiUrl);
	if (year) url.searchParams.set('year', String(year));
	if (month) url.searchParams.set('month', String(month));
	if (substanceId) url.searchParams.set('substance', String(substanceId));
	return url.href;
};

const fetchEnergyControlJson = async (year, substanceId, month = '') => {
	const response = await fetch(energyControlApiUrl(year, substanceId, month), {
		headers: {
			Accept: 'application/json',
			Authorization: `Bearer ${ENERGY_CONTROL_API_TOKEN}`,
			'X-Requested-With': 'XMLHttpRequest',
			'User-Agent': 'Fracton live sample reader; source links are preserved in every result',
		},
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
	const payload = await response.json();
	if (!Array.isArray(payload)) throw new Error('Energy Control returned an unexpected response');
	return payload;
};

const energyControlYearsFor = (batch = '', cutoffDate = '') => {
	const currentYear = new Date().getUTCFullYear();
	const currentMonth = new Date().getUTCMonth() + 1;
	const periods = [];
	for (let year = currentYear; year >= ENERGY_CONTROL_FIRST_YEAR; year -= 1) {
		const lastMonth = year === currentYear ? currentMonth : 12;
		for (let month = lastMonth; month >= 1; month -= 1) periods.push({ year, month });
	}
	if (batch === 'incremental') {
		const cutoffMonth = String(cutoffDate || '').slice(0, 7);
		return cutoffMonth
			? periods.filter(({ year, month }) => `${year}-${String(month).padStart(2, '0')}` >= cutoffMonth)
			: periods.slice(0, 1);
	}
	if (batch === 'recent') return periods.slice(0, 1);
	if (batch === 'older') return periods.slice(1);
	return periods;
};

const fetchEnergyControl = async (target, batch = '', suppliedAliases = [], cutoffDate = '', knownIds = new Set(), skipKnown = false) => {
	const substanceId = energyControlExpectedSubstanceId(target, suppliedAliases);
	const periods = energyControlYearsFor(batch, cutoffDate);
	const responses = await settledMap(periods, (period) => fetchEnergyControlJson(period.year, substanceId, period.month), 6);
	const successfulRows = responses.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
	if (!successfulRows.length) {
		const failed = responses.find((result) => result.status === 'rejected');
		throw failed?.reason || new Error('Energy Control returned no results');
	}
	const records = parseEnergyControlRecords(successfulRows, target, suppliedAliases);
	return skipKnown ? filterKnownSourceRecords(records, knownIds) : records;
};

const TRIMBOS_RED_ALERT_MONTHS = {
	jan: 1,
	feb: 2,
	mar: 3,
	mrt: 3,
	apr: 4,
	mei: 5,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	sept: 9,
	okt: 10,
	nov: 11,
	dec: 12,
};

const redAlertField = (fragment, label) => {
	const match = String(fragment ?? '').match(new RegExp(
		'<p\\b[^>]*>[\\s\\S]*?<strong\\b[^>]*>\\s*' + escapeRegExp(label) + '\\s*:\\s*</strong>\\s*([\\s\\S]*?)</p>',
		'i',
	));
	return compactText(stripHtml(match?.[1] || ''), 1200);
};

const redAlertDate = (value) => {
	const text = repairMojibake(value).trim();
	const written = text.match(/\\b(\\d{1,2})[-/.\\s]+([A-Za-zÀ-ÿ]+)[-/.\\s]+(\\d{2}|20\\d{2})\\b/u);
	if (!written) return dateFromText(text);
	const month = TRIMBOS_RED_ALERT_MONTHS[normalizeText(written[2]).replace(/\\s/g, '')] || 0;
	if (!month) return dateFromText(text);
	const year = written[3].length === 2 ? 2000 + Number(written[3]) : Number(written[3]);
	return year >= 2000 && year <= 2100
		? year + '-' + String(month).padStart(2, '0') + '-' + String(Number(written[1])).padStart(2, '0')
		: '';
};

const translateRedAlertColor = (value) => compactText(value, 120)
	.replace(/\\bpaars\\b/gi, 'purple')
	.replace(/\\broze\\b/gi, 'pink')
	.replace(/\\bgroen\\b/gi, 'green')
	.replace(/\\bgoud\\b/gi, 'gold')
	.replace(/\\boranje\\b/gi, 'orange')
	.replace(/\\bblauw\\b/gi, 'blue')
	.replace(/\\brood\\b/gi, 'red')
	.replace(/\\bbeige\\b/gi, 'beige')
	.replace(/\\ben\\b/gi, 'and');

const translateRedAlertDescription = (value) => {
	let text = compactText(value, 520);
	const replacements = [
		[/\\bEen ovale pil\\b/gi, 'An oval tablet'],
		[/\\bOvale pil\\b/gi, 'Oval tablet'],
		[/\\bEen vierkante groene pil\\b/gi, 'A square green tablet'],
		[/\\bRonde roze pil\\b/gi, 'Round pink tablet'],
		[/\\bTweekleurige pil\\b/gi, 'Two-coloured tablet'],
		[/\\bZeshoekige pil\\b/gi, 'Hexagonal tablet'],
		[/\\bVijfhoekige pil\\b/gi, 'Pentagonal tablet'],
		[/\\bGroene Dagobert Dollar\\b/gi, 'Green Dagobert Dollar tablet'],
		[/\\baan de ene kant\\b/gi, 'on one side'],
		[/\\baan de andere kant\\b/gi, 'on the other side'],
		[/\\btekst(en)?\\b/gi, 'text'],
		[/\\bletters\\b/gi, 'letters'],
		[/\\bbreuklijn\\b/gi, 'score line'],
		[/\\bopschrift\\b/gi, 'inscription'],
		[/\\bmet\\b/gi, 'with'],
		[/\\bpil\\b/gi, 'tablet'],
		[/\\bLet op\\b/gi, 'Note'],
		[/\\bPaars\\b/gi, 'Purple'],
		[/\\bRoze\\b/gi, 'Pink'],
		[/\\bGroen(e)?\\b/gi, 'Green'],
		[/\\bBlauw\\b/gi, 'Blue'],
		[/\\bRood\\b/gi, 'Red'],
		[/\\ben\\b/gi, 'and'],
	];
	for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);
	return compactText(text.replace(/\\s+([,.!])/g, '$1'), 520);
};

const redAlertSafetyNote = (value) => {
	const text = repairMojibake(value);
	const notes = [];
	if (/PMMA/i.test(text)) notes.push('Trimbos warns that PMMA effects can appear later and feel weaker than MDMA, which can increase the risk of taking too much.');
	if (/2C-B/i.test(text)) notes.push('2C-B can make the effects more psychedelic than expected.');
	if (/4-MMC/i.test(text)) notes.push('4-MMC has different risks from MDMA; testing is recommended.');
	if (/4-CMC|3-CMC/i.test(text)) notes.push('This cathinone may have stronger or different effects than expected.');
	if (/stimulerende drugs|stimulant/i.test(text)) notes.push('The reported stimulants can reinforce one another and increase the risk of overheating.');
	if (/onbekend welke stoffen|onbekende stoffen/i.test(text)) notes.push('The other substances were not identified.');
	if (/gebruik deze pil niet|neem deze pil niet/i.test(text)) notes.push('Trimbos advises against using this tablet.');
	return Array.from(new Set(notes)).join(' ');
};

const TRIMBOS_RED_ALERT_SUBSTANCE_RULES = [
	{ pattern: /\\bMDMA\\b|\\bXTC\\b|\\becstasy\\b/gi, name: 'MDMA' },
	{ pattern: /\\bPMMA\\b/gi, name: 'PMMA' },
	{ pattern: /\\b4[- ]?MMC\\b|\\bmefedron\\b/gi, name: '4-MMC' },
	{ pattern: /\\b3[- ]?CMC\\b/gi, name: '3-CMC' },
	{ pattern: /\\b4[- ]?CMC\\b/gi, name: '4-CMC' },
	{ pattern: /\\b2C[- ]?B\\b/gi, name: '2C-B' },
	{ pattern: /\\bketamine\\b/gi, name: 'Ketamine' },
	{ pattern: /\\bamfetamine(?:\\s*\\(\\s*speed\\s*\\))?\\b|\\bspeed\\b/gi, name: 'Amphetamine' },
	{ pattern: /\\bcafe(?:ï|i)ne\\b/gi, name: 'Caffeine' },
	{ pattern: /\\bcoca(?:ï|i)ne\\b/gi, name: 'Cocaine' },
	{ pattern: /\\bonbekende?\\s+(?:stoffen|substantie)\\b|\\bandere stoffen\\b/gi, name: 'Unknown substance' },
];

const redAlertSubstances = (value) => {
	const matches = [];
	for (const rule of TRIMBOS_RED_ALERT_SUBSTANCE_RULES) {
		for (const match of String(value ?? '').matchAll(rule.pattern)) {
			matches.push({ index: match.index || 0, name: rule.name });
		}
	}
	return Array.from(new Map(matches
		.sort((left, right) => left.index - right.index)
		.map((item) => [item.name.toLowerCase(), item.name])).values());
};

const redAlertDoseEntries = (value) => {
	const entries = [];
	const patterns = [
		/\\b(MDMA|PMMA|4[- ]?MMC|3[- ]?CMC|4[- ]?CMC|2C[- ]?B|ketamine|amfetamine|cafe(?:ï|i)ne)\\b[^.]{0,40}?\\b(\\d+(?:[.,]\\d+)?)\\s*(mg|ug)\\b/gi,
		/\\b(\\d+(?:[.,]\\d+)?)\\s*(mg|ug)\\b[^.]{0,40}?\\b(MDMA|PMMA|4[- ]?MMC|3[- ]?CMC|4[- ]?CMC|2C[- ]?B|ketamine|amfetamine|cafe(?:ï|i)ne)\\b/gi,
	];
	for (const pattern of patterns) {
		for (const match of String(value ?? '').matchAll(pattern)) {
			const number = Number(String(match[2] || match[1]).replace(',', '.'));
			const unit = String(match[3] || match[2]).toLowerCase();
			const rawSubstance = match[1] && Number.isNaN(Number(match[1])) ? match[1] : match[3];
			const substance = redAlertSubstances(rawSubstance)[0] || compactText(rawSubstance, 80);
			if (!Number.isFinite(number) || !substance || !unit) continue;
			if (!entries.some((entry) => entry.substance === substance && entry.value === number && entry.unit === unit)) {
				entries.push({ substance, value: number, unit });
			}
		}
	}
	return entries;
};

const redAlertExpectedSubstances = (content) => {
	const expectedClause = String(content ?? '').match(/\\bin plaats van\\s+([\\s\\S]*?)(?=\\s+(?:zit|ook|is|werd)\\b|[.;]|$)/i);
	return redAlertSubstances(expectedClause?.[1] || '');
};

const redAlertDateFixed = (value) => {
	const text = repairMojibake(value).trim();
	const written = text.match(/\b(\d{1,2})[-/.\s]+([A-Za-z]+)[-/.\s]+(\d{2}|20\d{2})\b/u);
	if (!written) return dateFromText(text);
	const month = TRIMBOS_RED_ALERT_MONTHS[written[2].toLowerCase()] || 0;
	if (!month) return dateFromText(text);
	const year = written[3].length === 2 ? 2000 + Number(written[3]) : Number(written[3]);
	return year >= 2000 && year <= 2100
		? year + '-' + String(month).padStart(2, '0') + '-' + String(Number(written[1])).padStart(2, '0')
		: '';
};

const translateRedAlertColorFixed = (value) => compactText(value, 120)
	.replace(/\bpaars\b/gi, 'purple')
	.replace(/\broze\b/gi, 'pink')
	.replace(/\bgroen\b/gi, 'green')
	.replace(/\bgoud\b/gi, 'gold')
	.replace(/\boranje\b/gi, 'orange')
	.replace(/\bblauw\b/gi, 'blue')
	.replace(/\brood\b/gi, 'red')
	.replace(/\ben\b/gi, 'and');

const translateRedAlertDescriptionFixed = (value) => {
	let text = compactText(value, 520);
	const replacements = [
		[/\bEen ovale pil\b/gi, 'An oval tablet'],
		[/\bEen ovale groene pil\b/gi, 'An oval green tablet'],
		[/\bOvale pil\b/gi, 'Oval tablet'],
		[/\bEen vierkante groene pil\b/gi, 'A square green tablet'],
		[/\bRonde roze pil\b/gi, 'Round pink tablet'],
		[/\bTweekleurige pil\b/gi, 'Two-coloured tablet'],
		[/\bZeshoekige pil\b/gi, 'Hexagonal tablet'],
		[/\bVijfhoekige pil\b/gi, 'Pentagonal tablet'],
		[/\bGroene Dagobert Dollar\b/gi, 'Green Dagobert Dollar tablet'],
		[/\bdrie gekruiste breuklijnen\b/gi, 'three crossed score lines'],
		[/\btwee stieren die met elkaar vechten\b/gi, 'two bulls fighting each other'],
		[/\bmet elkaar\b/gi, 'with each other'],
		[/\baan de ene kant\b/gi, 'on one side'],
		[/\baan de andere kant\b/gi, 'on the other side'],
		[/\btekst(en)?\b/gi, 'text'],
		[/\bletters\b/gi, 'letters'],
		[/\bbreuklijn\b/gi, 'score line'],
		[/\bopschrift\b/gi, 'inscription'],
		[/\bmet\b/gi, 'with'],
		[/\bpil\b/gi, 'tablet'],
		[/\bLet op\b/gi, 'Note'],
		[/\bPaars\b/gi, 'Purple'],
		[/\bRoze\b/gi, 'Pink'],
		[/\bGroen(e)?\b/gi, 'Green'],
		[/\bBlauw\b/gi, 'Blue'],
		[/\bRood\b/gi, 'Red'],
		[/\bOranje\b/gi, 'Orange'],
		[/\btwee\b/gi, 'two'],
		[/\bdrie\b/gi, 'three'],
		[/\bstieren\b/gi, 'bulls'],
		[/\bvechten\b/gi, 'fighting'],
		[/\bster\b/gi, 'star'],
		[/\bgekruiste\b/gi, 'crossed'],
		[/\bverschillende\b/gi, 'different'],
		[/\bvariant\b/gi, 'variant'],
		[/\bEr is ook een\b/gi, 'There is also a'],
		[/\ber is ook een\b/gi, 'there is also a'],
		[/\bhier zijn veel van\b/gi, 'there are many versions of'],
		[/\bhier zijn veel verschillende van\b/gi, 'there are many different versions of'],
		[/^Een\b/g, 'A'],
		[/\been\b/gi, 'a'],
		[/\bdie\b/gi, 'that'],
		[/\bhier zijn veel different van\b/gi, 'there are many different versions of'],
		[/\bhier\b/gi, 'here'],
		[/\bzijn\b/gi, 'are'],
		[/\bvan\b/gi, 'of'],
		[/\bde\b/gi, 'the'],
		[/\bkant\b/gi, 'side'],
		[/\bmet elkaar\b/gi, 'with each other'],
		[/\ben\b/gi, 'and'],
	];
	for (const [pattern, replacement] of replacements) text = text.replace(pattern, replacement);
	return compactText(text.replace(/\s+([,.!])/g, '$1'), 520);
};

const TRIMBOS_RED_ALERT_SUBSTANCE_RULES_FIXED = [
	{ pattern: /\bMDMA\b|\bXTC\b|\becstasy\b/gi, name: 'MDMA' },
	{ pattern: /\bPMMA\b/gi, name: 'PMMA' },
	{ pattern: /\b4[- ]?MMC\b|\bmefedron\b/gi, name: '4-MMC' },
	{ pattern: /\b3[- ]?CMC\b/gi, name: '3-CMC' },
	{ pattern: /\b4[- ]?CMC\b/gi, name: '4-CMC' },
	{ pattern: /\b2C[- ]?B\b/gi, name: '2C-B' },
	{ pattern: /\bketamine\b/gi, name: 'Ketamine' },
	{ pattern: /\bamfetamine(?:\s*\(\s*speed\s*\))?\b|\bspeed\b/gi, name: 'Amphetamine' },
	{ pattern: /\bcafe(?:\u00ef|i)ne\b/gi, name: 'Caffeine' },
	{ pattern: /\bcoca(?:\u00ef|i)ne\b/gi, name: 'Cocaine' },
	{ pattern: /\bonbekende?\s+(?:stoffen|substantie)\b/gi, name: 'Unknown substance' },
];

const redAlertSubstancesFixed = (value) => {
	const matches = [];
	for (const rule of TRIMBOS_RED_ALERT_SUBSTANCE_RULES_FIXED) {
		for (const match of String(value ?? '').matchAll(rule.pattern)) {
			matches.push({ index: match.index || 0, name: rule.name });
		}
	}
	return Array.from(new Map(matches
		.sort((left, right) => left.index - right.index)
		.map((item) => [item.name.toLowerCase(), item.name])).values());
};

const redAlertDoseEntriesFixed = (value) => {
	const entries = [];
	const patterns = [
		/\b(MDMA|PMMA|4[- ]?MMC|3[- ]?CMC|4[- ]?CMC|2C[- ]?B|ketamine|amfetamine|cafe(?:\u00ef|i)ne)\b[^.]{0,40}?\b(\d+(?:[.,]\d+)?)\s*(mg|ug)\b/gi,
		/\b(\d+(?:[.,]\d+)?)\s*(mg|ug)\b[^.]{0,40}?\b(MDMA|PMMA|4[- ]?MMC|3[- ]?CMC|4[- ]?CMC|2C[- ]?B|ketamine|amfetamine|cafe(?:\u00ef|i)ne)\b/gi,
	];
	for (const pattern of patterns) {
		for (const match of String(value ?? '').matchAll(pattern)) {
			const number = Number(pattern === patterns[0] ? match[2] : match[1].replace(',', '.'));
			const unit = String(pattern === patterns[0] ? match[3] : match[2]).toLowerCase();
			const rawSubstance = pattern === patterns[0] ? match[1] : match[3];
			const substance = redAlertSubstancesFixed(rawSubstance)[0] || compactText(rawSubstance, 80);
			if (!Number.isFinite(number) || !substance || !unit) continue;
			if (!entries.some((entry) => entry.substance === substance && entry.value === number && entry.unit === unit)) {
				entries.push({ substance, value: number, unit });
			}
		}
	}
	return entries;
};

const redAlertExpectedSubstancesFixed = (content) => {
	const expectedClause = String(content ?? '').match(/\bin plaats van\s+([\s\S]*?)(?=\s+(?:zit|ook|is|werd)\b|[.;]|$)/i);
	return redAlertSubstancesFixed(expectedClause?.[1] || '');
};

const redAlertRecord = ({ fragment, sourceUrl, index }) => {
	const title = redAlertField(fragment, 'Naam') || compactText(
		getAttr((String(fragment).match(/<img\\b([^>]+)>/i) || [])[1], 'alt'),
		220,
	);
	if (!title) return null;
	const date = redAlertDateFixed(redAlertField(fragment, 'Plaatsingsdatum'));
	const colour = translateRedAlertColorFixed(redAlertField(fragment, 'Kleur'));
	const sourceDescription = redAlertField(fragment, 'Omschrijving');
	const content = redAlertField(fragment, 'Inhoud');
	const sourceNote = redAlertField(fragment, 'Opmerking');
	const allSubstances = redAlertSubstancesFixed(content);
	const expectedSubstances = redAlertExpectedSubstancesFixed(content);
	const claimedSubstances = expectedSubstances.length ? expectedSubstances : allSubstances.slice(0, 1);
	const detectedSubstances = expectedSubstances.length
		? allSubstances.filter((name) => !expectedSubstances.includes(name))
		: allSubstances;
	if (!detectedSubstances.length && allSubstances.length) detectedSubstances.push(allSubstances[0]);
	const imageSources = allAbsoluteImages(fragment, sourceUrl);
	const sampleDoses = redAlertDoseEntriesFixed(content);
	const detectedText = detectedSubstances.join(', ');
	const claimedText = claimedSubstances.join(', ');
	const translatedDescription = translateRedAlertDescriptionFixed(sourceDescription);
	const safetyNote = redAlertSafetyNote(sourceNote);
	const form = /pil|tablet/i.test(sourceDescription) ? 'tablet' : '';
	const contaminated = detectedSubstances.some((name) => !claimedSubstances.includes(name))
		|| /in plaats van|naast|daarnaast|onbekende stoffen|andere stoffen/i.test(content);
	const recordKey = title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || String(index);
	const composition = detectedText || claimedText;
	const summary = expectedSubstances.length && detectedText
		? 'Trimbos Red Alert reported the tablet "' + title + '" as containing ' + detectedText + ' instead of ' + claimedText + '.'
		: detectedText && claimedText && contaminated
			? 'Trimbos Red Alert reported ' + detectedText + ' in a tablet sold as ' + claimedText + '.'
			: detectedText
				? 'Trimbos Red Alert reported this tablet as containing ' + detectedText + '.'
				: 'Trimbos Red Alert published a warning for the tablet "' + title + '".';
	const descriptionParts = [
		translatedDescription ? 'Tablet description: ' + translatedDescription : '',
		colour ? 'Reported colour: ' + colour + '.' : '',
		safetyNote,
	].filter(Boolean);
	return {
		id: 'trimbos:' + recordKey + ':' + (date || index),
		sourceId: 'trimbos',
		sourceRecordId: recordKey + ':' + (date || index),
		sourceLabel: SOURCE_CONFIG.trimbos.label,
		sourceUrl,
		title,
		kind: 'sample',
		date,
		location: 'Netherlands',
		form,
		analysisMethod: 'Trimbos Red Alert report',
		claimedText,
		claimedSubstances,
		detectedText,
		detectedSubstances,
		displaySubstance: displaySubstanceFrom(detectedSubstances.length ? detectedSubstances : claimedSubstances),
		imageUrl: imageSources[0] || '',
		imageSources,
		// Red Alert shows both tablet sides in one image; the layout hint lets the client split it.
		imageLayout: imageSources.length ? 'side-by-side' : '',
		imageAlt: title + ' tablet reported by Trimbos Red Alert',
		imageType: imageSources.length ? 'photo' : 'none',
		sampleDose: sampleDoses[0]?.value ?? null,
		sampleDoseUnit: sampleDoses[0]?.unit || '',
		doseSubstance: sampleDoses[0]?.substance || '',
		sampleDoses,
		composition,
		summary,
		description: descriptionParts.join(' '),
		contaminated,
	};
};

export const parseTrimbosRedAlertArchive = (html, sourceUrl = SOURCE_CONFIG.trimbos.archiveUrl) => {
	const records = [];
	for (const [index, match] of Array.from(String(html ?? '').matchAll(/<article\b[^>]*class=["'][^"']*\barchive-article\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)).entries()) {
		const record = redAlertRecord({ fragment: match[1], sourceUrl, index });
		if (record) records.push(record);
	}
	return Array.from(new Map(records.map((record) => [record.id, record])).values());
};

const escapeSyntheticHtml = (value) => String(value ?? '')
	.replace(/&/g, '&amp;')
	.replace(/</g, '&lt;')
	.replace(/>/g, '&gt;')
	.replace(/"/g, '&quot;');

export const parseTrimbosRedAlertApi = (payload, fallbackSourceUrl = SOURCE_CONFIG.trimbos.archiveUrl) => {
	const records = [];
	for (const [index, item] of (Array.isArray(payload) ? payload : []).entries()) {
		const imageUrl = item?.image?.url || '';
		const fragment = `<article class="archive-article">
			${imageUrl ? `<img src="${escapeSyntheticHtml(imageUrl)}" alt="${escapeSyntheticHtml(item?.name || '')}">` : ''}
			<p><strong>Plaatsingsdatum: </strong>${escapeSyntheticHtml(item?.date || '')}</p>
			<p><strong>Naam: </strong>${escapeSyntheticHtml(item?.name || '')}</p>
			<p><strong>Kleur: </strong>${escapeSyntheticHtml(item?.color || '')}</p>
			<p><strong>Omschrijving: </strong>${escapeSyntheticHtml(item?.description || '')}</p>
			<p><strong>Inhoud: </strong>${escapeSyntheticHtml(item?.contains || '')}</p>
			<p><strong>Opmerking: </strong>${escapeSyntheticHtml(item?.comment || '')}</p>
		</article>`;
		const sourceUrl = String(item?.permalink || item?.persbericht || fallbackSourceUrl).trim();
		const parsed = redAlertRecord({ fragment, sourceUrl, index });
		if (!parsed) continue;
		const upstreamId = String(item?.id || '').trim() || parsed.sourceRecordId || String(index);
		records.push({
			...parsed,
			id: `trimbos:${upstreamId}`,
			sourceRecordId: upstreamId,
			sourceUrl,
			sourceUpdatedAt: String(item?.date || '').trim(),
		});
	}
	return Array.from(new Map(records.map((record) => [record.sourceRecordId || record.id, record])).values());
};

const fetchTrimbosRedAlert = async ({ knownIds = new Set(), skipKnown = false } = {}) => {
	const sourceUrl = SOURCE_CONFIG.trimbos.archiveUrl;
	const archiveRecords = parseTrimbosRedAlertArchive(await fetchText(sourceUrl), sourceUrl);
	const apiRecords = [];
	for (let page = 1; page <= 100; page += 1) {
		const response = await fetch(`${SOURCE_CONFIG.trimbos.apiUrl}?paged=${page}&posts_per_page=100`, {
			headers: { Accept: 'application/json', 'User-Agent': 'Fracton original-source sync importer' },
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
		});
		if (!response.ok) throw new Error(`Trimbos Red Alert API returned ${response.status} ${response.statusText}`);
		const payload = await response.json();
		const pageRecords = parseTrimbosRedAlertApi(payload, sourceUrl);
		apiRecords.push(...pageRecords);
		if (!Array.isArray(payload) || payload.length < 100) break;
	}
	const archiveByKey = new Map(archiveRecords.map((record) => [`${record.title.toLowerCase()}|${record.date}`, record]));
	const records = apiRecords.map((record) => {
		const highResolution = archiveByKey.get(`${record.title.toLowerCase()}|${record.date}`);
		return highResolution
			? { ...record, imageUrl: highResolution.imageUrl || record.imageUrl, imageSources: highResolution.imageSources.length ? highResolution.imageSources : record.imageSources, imageType: highResolution.imageSources.length ? 'photo' : record.imageType, imageLayout: highResolution.imageLayout || record.imageLayout }
			: record;
	});
	const finalRecords = records.length ? records : archiveRecords;
	if (!finalRecords.length) throw new Error('Trimbos Red Alert archive contained no sample entries.');
	return skipKnown ? filterKnownSourceRecords(finalRecords, knownIds) : finalRecords;
};

const saferpartyNextPageUrl = (html, currentUrl) => {
	for (const match of String(html ?? '').matchAll(/<a\b([^>]*)>/gi)) {
		const attributes = match[1];
		if (!/\bw-pagination-next\b/i.test(getAttr(attributes, 'class'))) continue;
		const href = getAttr(attributes, 'href');
		if (href) return absoluteUrl(href, currentUrl);
	}
	return '';
};

const saferpartyApiHeaders = () => ({
	Accept: 'application/json;odata.metadata=minimal',
	Origin: new URL(SOURCE_CONFIG.saferparty.warningsUrl).origin,
	Referer: `${SOURCE_CONFIG.saferparty.warningsUrl}/`,
	'Ocp-Apim-Subscription-Key': SOURCE_CONFIG.saferparty.apiKey,
});

const fetchSaferpartyApiJson = async (url) => {
	for (let attempt = 0; attempt < SAFERPARTY_API_RETRIES; attempt += 1) {
		let response;
		try {
			response = await fetch(url, {
				headers: saferpartyApiHeaders(),
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		} catch (error) {
			if (attempt === SAFERPARTY_API_RETRIES - 1) throw error;
			await new Promise((resolve) => setTimeout(resolve, 1_000 * (attempt + 1)));
			continue;
		}
		if (response.ok) return response.json();
		const retryable = response.status === 429 || response.status >= 500;
		if (!retryable || attempt === SAFERPARTY_API_RETRIES - 1) {
			throw new Error(`Saferparty API returned ${response.status} ${response.statusText}`);
		}
		const retryAfter = Number(response.headers.get('retry-after') || 0);
		const delay = Math.min(30_000, Math.max(1_000 * (attempt + 1), Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 0));
		await new Promise((resolve) => setTimeout(resolve, delay));
	}
	throw new Error('Saferparty API request exhausted its retries.');
};

const fetchSaferpartyWarningDetail = async (warningId) => {
	const id = String(warningId || '').trim();
	if (!id) return null;
	return fetchSaferpartyApiJson(`${SOURCE_CONFIG.saferparty.apiUrl}(${encodeURIComponent(id)})`);
};

const fetchSaferpartyLive = async ({ mode = 'full', cutoffDate = '', knownIds = new Set(), skipKnown = false } = {}) => {
	const records = [];
	const seen = new Set();
	for (let page = 0; page < SAFERPARTY_MAX_API_PAGES; page += 1) {
		// Keep the OData `$` query names literal. The CRM endpoint accepts the
		// live site's raw `$skip` form but rejects URLSearchParams' `%24skip` form.
		const query = `$orderby=is_submission_date%20desc&$top=${SAFERPARTY_API_PAGE_SIZE}${page > 0 ? `&$skip=${page * SAFERPARTY_API_PAGE_SIZE}` : ''}`;
		let payload;
		try {
			payload = await fetchSaferpartyApiJson(`${SOURCE_CONFIG.saferparty.apiUrl}?${query}`);
		} catch (error) {
			if (records.length) {
				console.warn(`Saferparty live warnings stopped after ${records.length} records: ${error?.message || error}`);
				break;
			}
			throw new Error(`Saferparty live warnings API unavailable: ${error?.message || error}`);
		}
		const values = Array.isArray(payload?.value) ? payload.value : [];
		const detailCandidates = values.filter((item) => {
			const date = saferpartyApiDate(item?.is_submission_date);
			const sourceRecordId = String(item?.is_warningid || '').trim();
			return (mode !== 'incremental' || !cutoffDate || !date || date >= cutoffDate)
				&& (!skipKnown || !knownIds.has(sourceRecordId));
		});
		const detailResults = await settledMap(
			detailCandidates,
			async (item) => [String(item?.is_warningid || '').trim(), await fetchSaferpartyWarningDetail(item?.is_warningid)],
			SAFERPARTY_DETAIL_CONCURRENCY,
		);
		const detailById = new Map(detailResults.flatMap((result) => result.status === 'fulfilled' && result.value?.[0] ? [result.value] : []));
		const failedDetails = detailResults.filter((result) => result.status === 'rejected').length;
		if (failedDetails) console.warn(`Saferparty detail enrichment failed for ${failedDetails} warning${failedDetails === 1 ? '' : 's'}; summary fields were retained.`);
		const pageRecords = values
			.map((item) => saferpartyApiRecord(item, detailById.get(String(item?.is_warningid || '').trim())))
			.filter(Boolean)
			.filter((record) => !skipKnown || !isKnownSourceRecord(record, knownIds));
		for (const record of pageRecords) {
			if (seen.has(record.sourceRecordId)) continue;
			seen.add(record.sourceRecordId);
			records.push(record);
		}
		if (!values.length) break;
		if (mode === 'incremental' && cutoffDate) {
			const datedValues = values.map((item) => saferpartyApiDate(item?.is_submission_date)).filter(Boolean);
			if (datedValues.length === values.length && datedValues.every((date) => date < cutoffDate)) break;
		}
		if (values.length < SAFERPARTY_API_PAGE_SIZE) break;
	}
	return records;
};

const fetchSaferpartyArchive = async ({ mode = 'full', cutoffDate = '', knownIds = new Set(), skipKnown = false } = {}) => {
	const records = [];
	const visited = new Set();
	let currentUrl = SOURCE_CONFIG.saferparty.archiveUrl;
	for (let page = 0; page < SAFERPARTY_MAX_ARCHIVE_PAGES && currentUrl && !visited.has(currentUrl); page += 1) {
		visited.add(currentUrl);
		const html = await fetchText(currentUrl);
		const pageRecords = parseSaferparty(html);
		records.push(...(skipKnown ? filterKnownSourceRecords(pageRecords, knownIds) : pageRecords));
		if (!pageRecords.length) break;
		if (mode === 'incremental' && cutoffDate && page > 0) {
			const datedRecords = pageRecords.map((record) => record.date).filter(Boolean);
			if (datedRecords.length === pageRecords.length && datedRecords.every((date) => date < cutoffDate)) break;
		}
		currentUrl = saferpartyNextPageUrl(html, currentUrl);
	}
	return Array.from(new Map(records.map((record) => [record.id, record])).values());
};

const saferpartyRecordKeyPart = (value) => String(value || '')
	.toLowerCase()
	.normalize('NFD')
	.replace(/\p{Diacritic}/gu, '')
	.replace(/[^\p{L}\p{N}]+/gu, ' ')
	.trim();

const saferpartyRecordKey = (record) => {
	const title = saferpartyRecordKeyPart(record?.title);
	const date = String(record?.date || '').trim();
	const location = saferpartyRecordKeyPart(record?.location);
	return title && date ? `${title}|${date}|${location}` : `id:${record?.id || record?.sourceRecordId || ''}`;
};

export const mergeSaferpartyRecords = (liveRecords = [], archiveRecords = []) => {
	const merged = new Map();
	for (const record of [...(Array.isArray(liveRecords) ? liveRecords : []), ...(Array.isArray(archiveRecords) ? archiveRecords : [])]) {
		const key = saferpartyRecordKey(record);
		if (!merged.has(key)) merged.set(key, record);
	}
	return sortLiveRecords(Array.from(merged.values()));
};

const fetchSaferpartyRecords = async (options = {}) => {
	const [liveResult, archiveResult] = await Promise.allSettled([
		fetchSaferpartyLive(options),
		fetchSaferpartyArchive(options),
	]);
	const liveRecords = liveResult.status === 'fulfilled' ? liveResult.value : [];
	const archiveRecords = archiveResult.status === 'fulfilled' ? archiveResult.value : [];
	if (liveResult.status === 'rejected') console.warn(`Saferparty live warnings unavailable; using archive fallback: ${liveResult.reason?.message || liveResult.reason}`);
	if (archiveResult.status === 'rejected') console.warn(`Saferparty archive unavailable; using live warnings: ${archiveResult.reason?.message || archiveResult.reason}`);
	const records = mergeSaferpartyRecords(liveRecords, archiveRecords);
	// With stored samples skipped, an empty result just means nothing new.
	const bothFailed = liveResult.status === 'rejected' && archiveResult.status === 'rejected';
	if (!records.length && (bothFailed || !options.skipKnown)) throw new Error('Saferparty live warnings and archive contained no sample entries.');
	return records;
};


export const parseTripTalksSearchLinks = (html, baseUrl = SOURCE_CONFIG.triptalks.searchUrl) => Array.from(new Set(
	[
		...Array.from(String(html).matchAll(/href=["']([^"']*\/warnungen\/graz\/detailansicht\/news\/[^"']+)["']/gi))
			.map((match) => absoluteUrl(match[1], baseUrl)),
		...Array.from(String(html).matchAll(/data-document-url=["']([^"']*\/news\/(\d+)-([^"'/?#]+)\/?[^"']*)["']/gi))
			.map((match) => absoluteUrl(`/warnungen/graz/detailansicht/news/${match[2]}-${match[3]}/`, SOURCE_CONFIG.triptalks.archiveUrl)),
	].filter(Boolean),
));

export const parseTripTalksPageCount = (html) => {
	const decoded = decodeHtml(String(html));
	const pages = Array.from(decoded.matchAll(/tx_solr(?:\[|%5B)page(?:\]|%5D)(?:=|%3D)(\d+)/gi))
		.map((match) => Number(match[1]))
		.filter((page) => Number.isInteger(page) && page > 0);
	return Math.min(TRIPTALKS_MAX_SEARCH_PAGES, Math.max(1, ...pages));
};

export const parseTripTalksArchivePageCount = (html) => {
	const decoded = decodeHtml(String(html));
	const pages = Array.from(decoded.matchAll(/\/warnungen\/graz\/page-(\d+)(?:[/?#]|$)/gi))
		.map((match) => Number(match[1]))
		.filter((page) => Number.isInteger(page) && page > 0);
	return Math.min(TRIPTALKS_MAX_ARCHIVE_PAGES, Math.max(1, ...pages));
};

export const parseTripTalksRecord = (html, sourceUrl) => {
	const main = String(html).match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || String(html);
	const articleBody = main.match(/<div\b[^>]*itemprop=["']articleBody["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
	const bodyText = stripHtml(articleBody);
	const rawTitle = getTagContents(main, 'h1').map(stripHtml).find(Boolean) || '';
	const sourceTitle = compactText(rawTitle, 180);
	if (!sourceTitle || !bodyText) return null;
	const title = translateTripTalksSubstance(sourceTitle.replace(/^XTC\s*[-–—]\s*/i, ''))
		.replace(/\s+mit\s+/gi, ' + ');
	const dateCandidates = Array.from(main.matchAll(/<time\b(?=[^>]*itemprop=["']datePublished["'])[^>]*datetime=["']([^"']+)["'][^>]*>/gi))
		.map((match) => match[1]);
	const date = dateCandidates.find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value))
		|| dateFromText(stripHtml(getClassContent(main, 'news-date-item')));
	const claimedRaw = bodyText.match(/Als\s+(.{1,100}?)\s+zur\s+Analyse\s+(?:abgegeben|gegeben|gebracht)/i)?.[1] || '';
	const claimedText = cleanTripTalksClaim(claimedRaw);
	const actualTail = bodyText.split(/Tatsächliche(?:r|)\s+Inhaltsstoff(?:e|):?/i)[1] || bodyText.slice(0, 650);
	const actualText = actualTail
		.split(/\b(?:Extrem(?:\s+hochdosiert)?|Hochdosiert|Logo|Rückseite|Gesamtgewicht|Gewicht|Farbe|Länge|Breite|Dicke|Es\s+handelt\s+sich)\s*[:!]?/i)[0]
		.slice(0, 650);
	const sampleDoses = Array.from(actualText.matchAll(/([A-Za-z0-9][A-Za-z0-9+()/* -]{0,50}?)(?:\s+Tab\.\s*\d+)?\s*(?::|\()\s*(?:ca\.\s*)?(\d+(?:[.,]\d+)?)\s*(mg\/g|mg|µg|ug)\b/gi))
		.map((match) => ({
			substance: translateTripTalksSubstance(match[1]).replace(/\s+Tab\.?\s*\d+$/i, ''),
			value: Number(match[2].replace(',', '.')),
			unit: match[3].toLowerCase().replace('µg', 'ug'),
		}))
		.filter((dose) => {
			const label = dose.substance.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
			return dose.substance
				&& Number.isFinite(dose.value)
				&& !/^\d+$/.test(label)
				&& !/^(?:gesamtgewicht|gewicht|ruckseite|vorderseite|farbe|lange|breite|dicke|logo)\b/.test(label);
		});
	const dedupedDoses = Array.from(new Map(sampleDoses.map((dose) => [`${dose.substance.toLowerCase()}:${dose.value}:${dose.unit}`, dose])).values());
	const detectedNames = Array.from(new Map(dedupedDoses.map((dose) => [dose.substance.toLowerCase(), dose.substance])).values());
	if (!detectedNames.length) {
		sourceTitle.split(/\s*(?:\+|\bmit\b|\bund\b)\s*/i)
			.map((value) => translateTripTalksSubstance(value.replace(/^XTC\s*[-–—]\s*/i, '')))
			.filter(Boolean)
			.forEach((value) => {
				if (!detectedNames.some((existing) => existing.toLowerCase() === value.toLowerCase())) detectedNames.push(value);
			});
	}
	const detectedText = dedupedDoses.length
		? dedupedDoses.map((dose) => `${dose.substance}: ${dose.value} ${dose.unit}`).join(', ')
		: detectedNames.join(', ') || title;
	const targetDose = dedupedDoses.find((dose) => /^(?:mg|ug)$/i.test(dose.unit) && containsTarget(dose.substance, claimedText || title));
	const mainDose = targetDose || dedupedDoses.find((dose) => /^(?:mg|ug)$/i.test(dose.unit)) || null;
	const sourceImages = allAbsoluteImages(main, sourceUrl)
		.filter((value) => /\/fileadmin\/_processed_\//i.test(new URL(value).pathname));
	const imageSources = Array.from(new Map(sourceImages.map((value) => {
		const filename = new URL(value).pathname.split('/').pop() || value;
		const logicalImage = filename.replace(/^csm_/i, '').replace(/_[0-9a-f]{8,}(?=\.[a-z]+$)/i, '');
		return [logicalImage.toLowerCase(), value];
	})).values());
	const displaySubstance = detectedNames.length > 1 ? 'Multiple substances' : displaySubstanceFrom(detectedNames[0] || title);
	const contaminated = Boolean(claimedText && detectedNames.length && !detectedNames.some((name) => containsTarget(name, claimedText) || containsTarget(claimedText, name)))
		|| detectedNames.length > 1
		|| /(?:falschdeklar|unerwartet|beimengung|stattdessen)/i.test(bodyText);
	const reported = detectedText ? `Laboratory analysis reported ${detectedText}.` : '';
	return {
		id: `triptalks:${sourceUrl}`,
		sourceId: 'triptalks',
		sourceRecordId: sourceUrl,
		sourceLabel: SOURCE_CONFIG.triptalks.label,
		sourceUrl,
		title,
		kind: 'sample',
		date,
		location: 'Graz',
		claimedText,
		detectedText,
		displaySubstance,
		imageUrl: imageSources[0] || '',
		imageSources,
		imageAlt: `${title} sample photo from TripTalks Graz`,
		imageType: imageSources.length ? 'photo' : 'none',
		sampleDose: mainDose?.value ?? null,
		sampleDoseUnit: mainDose?.unit || '',
		doseSubstance: mainDose?.substance || '',
		sampleDoses: dedupedDoses,
		summary: `TripTalks Graz published this drug-checking warning.${claimedText ? ` The sample was sold as ${claimedText}.` : ''}${reported ? ` ${reported}` : ''}`,
		description: `Original laboratory warning published by TripTalks in Graz.${claimedText ? ` Submitted as ${claimedText}.` : ''} ${reported}`.trim(),
		contaminated,
	};
};

const tripTalksSearchUrl = (target, page = 1) => {
	const url = new URL(SOURCE_CONFIG.triptalks.searchUrl);
	url.searchParams.set('tx_solr[filter][0]', 'type:tx_news_domain_model_news');
	url.searchParams.set('tx_solr[q]', target);
	url.searchParams.set('tx_solr[sort]', 'created desc');
	if (page > 1) url.searchParams.set('tx_solr[page]', String(page));
	return url.href;
};

export const tripTalksArchivePageUrlsFor = (pageCount, batch = '', pageLimit = 0) => {
	const maximum = Number(pageLimit) > 0 ? Number(pageLimit) : TRIPTALKS_MAX_ARCHIVE_PAGES;
	const count = Math.min(maximum, Math.max(1, Number(pageCount) || 1));
	const firstPage = batch === 'older' ? 2 : 1;
	const lastPage = batch === 'recent' ? 1 : count;
	if (firstPage > lastPage) return [];
	return Array.from({ length: lastPage - firstPage + 1 }, (_, index) => firstPage + index)
		.map((page) => page === 1
			? SOURCE_CONFIG.triptalks.archiveUrl
			: absoluteUrl('page-' + page + '/', SOURCE_CONFIG.triptalks.archiveUrl));
};

export const tripTalksSearchTermsFor = (target, suppliedAliases = []) => {
	if (!String(target || '').trim() && !(Array.isArray(suppliedAliases) && suppliedAliases.some((value) => String(value || '').trim()))) return [''];
	const terms = [target, ...(Array.isArray(suppliedAliases) ? suppliedAliases : []), ...targetAliases(target, suppliedAliases)]
		.map((value) => compactText(value, 80))
		.filter(Boolean);
	const unique = new Map();
	for (const term of terms) {
		const key = term.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
		if (key && !unique.has(key)) unique.set(key, term);
	}
	return Array.from(unique.values()).slice(0, 24);
};

const fetchTripTalksArchive = async (batch = '', { mode = 'full', cutoffDate = '', knownIds = new Set(), skipKnown = false } = {}) => {
	const firstPageHtml = await fetchText(SOURCE_CONFIG.triptalks.archiveUrl);
	const pageUrls = tripTalksArchivePageUrlsFor(
		parseTripTalksArchivePageCount(firstPageHtml),
		batch,
		mode === 'incremental' ? TRIPTALKS_INCREMENTAL_PAGE_LIMIT : 0,
	);
	const firstPageIncluded = pageUrls.includes(SOURCE_CONFIG.triptalks.archiveUrl);
	const remainingPages = await settledMap(
		pageUrls.filter((url) => url !== SOURCE_CONFIG.triptalks.archiveUrl),
		async (url) => ({ url, html: await fetchText(url) }),
		8,
	);
	const documents = [
		...(firstPageIncluded ? [{ url: SOURCE_CONFIG.triptalks.archiveUrl, html: firstPageHtml }] : []),
		...remainingPages.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []),
	];
	const links = Array.from(new Set(documents.flatMap(({ html, url }) => parseTripTalksSearchLinks(html, url))));
	const detailLinks = skipKnown ? links.filter((url) => !knownIds.has(String(url))) : links;
	const details = await settledMap(detailLinks, async (url) => parseTripTalksRecord(await fetchText(url), url), 12);
	const records = details.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
	if (skipKnown) return filterKnownSourceRecords(records, knownIds);
	if (mode !== 'incremental' || !cutoffDate) return records;
	return records.filter((record) => !record.date || record.date >= cutoffDate || !knownIds.has(String(record.sourceRecordId || record.id || '')));
};

const fetchTripTalks = async (target, batch = '', suppliedAliases = [], archiveOptions = {}) => {
	if (!String(target || '').trim() && !(Array.isArray(suppliedAliases) && suppliedAliases.some((value) => String(value || '').trim()))) {
		return fetchTripTalksArchive(batch, archiveOptions);
	}
	const terms = tripTalksSearchTermsFor(target, suppliedAliases);
	const firstSearches = await settledMap(terms, async (term) => ({
		term,
		html: await fetchText(tripTalksSearchUrl(term)),
	}), 8);
	const availableSearches = firstSearches.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
	if (!availableSearches.length) {
		const failed = firstSearches.find((result) => result.status === 'rejected');
		throw failed?.reason || new Error('TripTalks search could not be reached.');
	}
	const olderSearchRequests = availableSearches.flatMap(({ term, html }) => {
		const pageCount = parseTripTalksPageCount(html);
		return Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) => ({ term, page: index + 2 }));
	});
	const olderSearches = batch === 'recent'
		? []
		: await settledMap(olderSearchRequests, ({ term, page }) => fetchText(tripTalksSearchUrl(term, page)), 8);
	const searchDocuments = [
		...(batch === 'older' ? [] : availableSearches.map(({ html }) => html)),
		...olderSearches.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []),
	];
	const links = Array.from(new Set(searchDocuments.flatMap((document) => parseTripTalksSearchLinks(document, SOURCE_CONFIG.triptalks.searchUrl))));
	const details = await settledMap(links, async (url) => parseTripTalksRecord(await fetchText(url), url), 12);
	return details.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
};

export const parseDrugLabIndex = (html, baseUrl = SOURCE_CONFIG.druglab.archiveUrl) => {
	const records = [];
	const pattern = /<a\b([^>]*class=["'][^"']*\bbox_resultat\b[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi;
	for (const match of String(html).matchAll(pattern)) {
		const fragment = match[2];
		const href = getAttr(match[1], 'href');
		const title = translateDrugLabValue(stripHtml(getClassContent(fragment, 'titre')));
		if (!href || !title) continue;
		const imageEntries = drugLabImageEntries(fragment, baseUrl);
		const imageSources = imageEntries.filter((entry) => entry.kind !== 'illustration').map((entry) => entry.url);
		const imageExcludedSources = imageEntries.filter((entry) => entry.kind === 'illustration').map((entry) => entry.url);
		const image = imageSources[0] || '';
		const imageType = drugLabImageTypeFor(imageEntries.filter((entry) => entry.kind !== 'illustration'));
		const claimed = compactText(stripHtml(getClassContent(fragment, 'name')), 220);
		const date = compactText(stripHtml(getClassContent(fragment, 'date')), 80);
		const sourceUrl = absoluteUrl(href, baseUrl);
		const amount = parseAmount(title);
		const doseSubstance = title.match(/\b([A-Za-z0-9][A-Za-z0-9+()/-]*(?:\s+[A-Za-z0-9][A-Za-z0-9+()/-]*)?)\s+\d+(?:[.,]\d+)?\s*(?:mg|ug)\b/i)?.[1] || '';
		const claimedText = translateDrugLabValue(claimed.replace(/^Achet.{1,4} comme\s*/i, '').trim());
		const detectedSubstances = splitDrugLabSubstances(title).filter(isMeaningfulDrugLabValue);
		records.push({
			id: `druglab:${sourceUrl}`,
			sourceId: 'druglab',
			sourceRecordId: sourceUrl,
			sourceLabel: SOURCE_CONFIG.druglab.label,
			sourceUrl,
			title,
			kind: 'sample',
			date: dateFromText(date),
			location: 'France',
			claimedText: claimedText || claimed.replace(/^Acheté comme\s*/i, '').trim(),
			claimedSubstances: splitDrugLabSubstances(claimedText),
			detectedText: title,
			detectedSubstances,
			imageUrl: image,
			imageSources,
			imageExcludedSources,
			imageType,
			chemicalStructureUrl: imageType === 'chemical-structure' ? image : '',
			imageAlt: `${title} ${imageType === 'chemical-structure' ? 'chemical structure' : 'sample photo'} from Drug Lab France`,
			sampleDose: amount?.value ?? null,
			sampleDoseUnit: amount?.unit || '',
			doseSubstance,
			displaySubstance: displaySubstanceFrom(doseSubstance || title),
			summary: `Drug Lab France result for ${title}. Open the original record for the full laboratory result.`,
			description: imageType === 'none' ? 'The original result does not include a photograph of this specific sample.' : 'The source publishes this result as a public drug-checking record.',
			contaminated: Boolean(claimed && !new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i').test(claimed.replace(/^Achet.{1,4} comme\s*/i, '').trim())),
			_sourceTile: true,
		});
	}
	return Array.from(new Map(records.map((record) => [record.id, record])).values());
};

export const enrichDrugLabRecord = (html, tile, target) => {
	const fullText = stripHtml(getTagContent(html, 'main') || getTagContent(html, 'article') || html);
	const heading = getTagContents(html, 'h1').map(stripHtml).map((value) => translateDrugLabValue(value)).find(Boolean) || tile.title;
	const claimed = extractLabeledText(fullText, 'Acheté comme', '(?:Date de collecte|Date d[’\']analyse|Méthode|Lieu de collecte|Produit attendu)');
	const expected = extractLabeledText(fullText, 'Produit attendu', '(?:Produit\\(s\\) non attendu\\(s\\)|Composition|Galénique|Date d[’\']analyse|Méthode)');
	const unexpected = extractLabeledText(fullText, 'Produit\\(s\\) non attendu\\(s\\)', '(?:Composition|Galénique|Date d[’\']analyse|Méthode|Lieu de collecte)');
	const collectionDate = extractLabeledText(fullText, 'Date de collecte', '(?:Date d[’\']analyse|Méthode|Lieu de collecte|Produit attendu)');
	const analysisMethod = extractLabeledText(fullText, 'Méthode d[’\']analyse|Méthode d\'analyse', '(?:Lieu de collecte|Produit attendu|Composition|Galénique)');
	const location = extractLabeledText(fullText, 'Lieu de collecte', '(?:Produit attendu|Produit\\(s\\) non attendu\\(s\\)|Composition|Galénique)');
	const form = extractLabeledText(fullText, 'Galénique', '(?:Date|Méthode|Lieu|Produit|Composition)');
	const activeContent = extractLabeledText(fullText, 'Produits actifs et contenu', 'Achet.{1,4} comme');
	const claimedEnglish = translateDrugLabValue(extractLabeledText(fullText, 'Achet.{1,4} comme', '(?:Date de collecte|Date d.{1,4}analyse|M.{1,4}thode|Lieu de collecte|Produit attendu)'));
	const expectedEnglish = extractLabeledText(fullText, 'Produit attendu', '(?:Produit\\(s\\) non attendu\\(s\\)|Risques|Composition|Gal.{1,4}nique|Date d.{1,4}analyse|M.{1,4}thode)');
	const unexpectedEnglish = extractLabeledText(fullText, 'Produit\\(s\\) non attendu\\(s\\)', '(?:Risques|Composition|Gal.{1,4}nique|Date d.{1,4}analyse|M.{1,4}thode|Lieu de collecte)');
	const expectedDisplay = translateDrugLabValue(expectedEnglish);
	const unexpectedDisplay = translateDrugLabValue(unexpectedEnglish);
	const headingSubstances = drugLabHeadingSubstances(html, heading);
	const expectedSubstances = drugLabSubstancesFromSection(html, /Produit attendu/i, expectedDisplay);
	const unexpectedSubstances = drugLabSubstancesFromSection(html, /Produit\(s\) non attendu\(s\)/i, unexpectedDisplay);
	const collectionDateEnglish = extractLabeledText(fullText, 'Date de collecte', '(?:Date d.{1,4}analyse|M.{1,4}thode|Lieu de collecte|Produit attendu)');
	const analysisMethodEnglish = extractLabeledText(fullText, 'M.{1,4}thode d.{1,4}analyse', '(?:Lieu de collecte|Produit attendu|Composition|Gal.{1,4}nique)');
	const locationEnglish = extractLabeledText(fullText, 'Lieu de collecte', '(?:R.{1,4}sultats d.{1,4}analyse|Produit attendu|Produit\\(s\\) non attendu\\(s\\)|Composition|Gal.{1,4}nique)');
	const formEnglish = translateDrugLabValue(extractLabeledText(fullText, 'Forme', '(?:Couleur|Poids|Longueur|Largeur|Epaisseur|Commentaire|Composition|Date)'));
	const compositionEnglish = translateDrugLabValue(extractLabeledText(fullText, 'Composition', '(?:Galénique|Forme|Couleur|Poids|Longueur|Largeur|Epaisseur|Commentaire|Date)'));
	const detailDoses = drugLabDoseEntries(heading, activeContent, expectedDisplay, unexpectedDisplay);
	const compositionEntries = drugLabCompositionEntries(html, compositionEnglish);
	const sampleDoses = [...detailDoses, ...compositionEntries].filter((dose, index, all) => all.findIndex((candidate) => candidate.substance.toLowerCase() === dose.substance.toLowerCase() && candidate.value === dose.value && candidate.unit === dose.unit) === index);
	const targetDose = detailDoses.find((dose) => containsTarget(dose.substance, target));
	const amount = targetDose
		|| detailDoses[0]
		|| parseAmount(activeContent, target)
		|| parseAmount(expectedDisplay, target)
		|| parseAmount(activeContent, heading)
		|| parseAmount(heading);
	const resolvedAmount = amount || (Number.isFinite(tile.sampleDose) ? {
		value: tile.sampleDose,
		unit: tile.sampleDoseUnit || 'mg',
		substance: tile.doseSubstance || target,
	} : null);
	const doseSubstance = resolvedAmount?.substance || tile.doseSubstance || '';
	const pageImageEntries = drugLabImageEntries(html, tile.sourceUrl);
	const tileImageContext = [tile.imageAlt, tile.summary, tile.description].filter(Boolean).join(' ');
	const tileImageEntries = [
		...(Array.isArray(tile.imageSources) ? tile.imageSources.map((url) => ({ url, kind: drugLabImageKind(url, tileImageContext) })) : []),
		...(Array.isArray(tile.imageExcludedSources) ? tile.imageExcludedSources.map((url) => ({ url, kind: 'illustration' })) : []),
		...(tile.imageUrl ? [{ url: tile.imageUrl, kind: drugLabImageKind(tile.imageUrl, tileImageContext) }] : []),
	].filter((entry) => entry.kind);
	// Prefer the archive tile image: already stored, and avoids re-downloading resized copies.
	const tileHasUsableImage = tileImageEntries.some((entry) => entry.kind !== 'illustration');
	const imageEntries = tileHasUsableImage
		? tileImageEntries
		: pageImageEntries.length ? pageImageEntries : tileImageEntries;
	const imageSources = Array.from(new Set(imageEntries.filter((entry) => entry.kind !== 'illustration').map((entry) => entry.url)));
	const imageExcludedSources = Array.from(new Set([
		...pageImageEntries.filter((entry) => entry.kind === 'illustration').map((entry) => entry.url),
		...tileImageEntries.filter((entry) => entry.kind === 'illustration').map((entry) => entry.url),
	]));
	const image = imageSources[0] || '';
	const imageType = drugLabImageTypeFor(imageEntries);
	const detectedSubstances = [];
	for (const substance of [...expectedSubstances, ...unexpectedSubstances, ...headingSubstances]) {
		if (!detectedSubstances.some((existing) => existing.toLowerCase() === substance.toLowerCase())) detectedSubstances.push(substance);
	}
	const meaningfulExpected = isMeaningfulDrugLabValue(expectedDisplay) ? expectedDisplay : '';
	const meaningfulUnexpected = isMeaningfulDrugLabValue(unexpectedDisplay) ? unexpectedDisplay : '';
	const detectedText = detectedSubstances.join(', ') || heading;
	const contaminated = Boolean(unexpectedDisplay) || /(?:non attendu|unexpected|contamin|adulter)/i.test(fullText);
	const facts = [
		claimedEnglish ? `Sold as: ${claimedEnglish}.` : '',
		meaningfulExpected ? `Expected substance: ${meaningfulExpected}.` : '',
		meaningfulUnexpected ? `Unexpected substance(s): ${meaningfulUnexpected}.` : '',
		collectionDateEnglish ? `Collection date: ${collectionDateEnglish}.` : '',
		locationEnglish ? `Collection location: ${locationEnglish}.` : '',
		formEnglish ? `Form: ${formEnglish}.` : '',
		analysisMethodEnglish ? `Analysis method: ${analysisMethodEnglish}.` : '',
		compositionEnglish ? `Composition: ${compositionEnglish}.` : '',
	].filter(Boolean);
	return {
		...tile,
		title: heading || tile.title,
		displaySubstance: displaySubstanceFrom(doseSubstance || detectedText || heading),
		date: dateFromText(collectionDateEnglish || tile.date),
		location: locationEnglish || tile.location,
		form: formEnglish,
		analysisMethod: analysisMethodEnglish,
		claimedText: claimedEnglish.replace(/^Achet.{1,4} comme\s*/i, '').trim() || tile.claimedText,
		claimedSubstances: splitDrugLabSubstances(claimedEnglish),
		detectedText,
		detectedSubstances,
		imageUrl: image || '',
		imageSources,
		imageExcludedSources,
		imageType,
		chemicalStructureUrl: imageType === 'chemical-structure' ? image : '',
		sampleDose: resolvedAmount?.value ?? null,
		sampleDoseUnit: resolvedAmount?.unit || '',
		doseSubstance,
		sampleDoses,
		composition: compositionEnglish,
		summary: `Drug Lab France reported ${heading || tile.title}${resolvedAmount ? ` at ${resolvedAmount.value} ${resolvedAmount.unit}${doseSubstance ? ` ${doseSubstance}` : ''}` : ''}.${claimedEnglish ? ` The sample was sold as ${claimedEnglish}.` : ''}${meaningfulUnexpected ? ` An unexpected substance was reported: ${meaningfulUnexpected}.` : ''}${compositionEnglish ? ` Composition: ${compositionEnglish}.` : ''}`,
		description: facts.length ? facts.join(' ') : tile.description,
		contaminated,
		_sourceTile: false,
	};
};

const fetchCheckit = async (target) => {
	const indexUrls = Array.from({ length: CHECKIT_INDEX_PAGES }, (_, index) => index === 0
		? CHECKIT_SOURCE.archiveUrl
		: `https://checkit.wien/en/warnungen/page/${index + 1}/`);
	const indexes = await settledMap(indexUrls, (url) => fetchText(url), 8);
	const links = Array.from(new Map(indexes
		.flatMap((result) => result.status === 'fulfilled' ? parseCheckitIndex(result.value, CHECKIT_SOURCE.archiveUrl) : [])
		.map((item) => [item.href, item])).values())
		.slice(0, CHECKIT_MAX_RECORDS);
	const pages = await settledMap(links, async (item) => {
		const record = parseCheckitRecord(await fetchText(item.href), item.href, item.label, target);
		return record;
	}, 8);
	return pages.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
};

const fetchDrugLab = async (target) => {
	const pages = await settledMap(Array.from({ length: DRUGLAB_INDEX_PAGES }, (_, page) => page), (page) => fetchFormJson(SOURCE_CONFIG.druglab.searchUrl, {
		action: 'recherche_ajax_echantillon_resultat',
		value: target,
		page: String(page),
	}), 8);
	const tiles = pages
		.flatMap((result) => result.status === 'fulfilled' ? parseDrugLabIndex(result.value?.html || '') : [])
		.slice(0, DRUGLAB_INDEX_PAGES * 36);
	const uniqueTiles = Array.from(new Map(tiles.map((record) => [record.id, record])).values());
	uniqueTiles.forEach((tile) => drugLabTileCache.set(tile.sourceUrl, tile));
	if (!DRUGLAB_DETAIL_RECORDS) return uniqueTiles;
	const detailTiles = uniqueTiles.filter((tile) => !tile.imageUrl || !Number.isFinite(tile.sampleDose) || !tile.composition).slice(0, DRUGLAB_DETAIL_RECORDS);
	const detailed = await settledMap(detailTiles, async (tile) => [tile.id, enrichDrugLabRecord(await fetchDrugLabDetailText(tile.sourceUrl), tile, target)], 12);
	const detailMap = new Map(detailed.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []));
	return uniqueTiles.map((tile) => detailMap.get(tile.id) || tile);
};

const drugLabPageCount = (paginationHtml) => {
	const match = String(paginationHtml || '').match(/data-page_max=["'](\d+)["']/i)
		|| String(paginationHtml || '').match(/total-pages[^>]*>\s*(\d+)/i);
	const count = Number(match?.[1] || 0);
	return Math.min(DRUGLAB_MAX_ARCHIVE_PAGES, Math.max(1, Number.isFinite(count) ? count : 1));
};

const fetchDrugLabArchive = async ({ enrichDetails = true, mode = 'full', cutoffDate = '', knownIds = new Set(), skipKnown = false } = {}) => {
	const first = await fetchFormJson(SOURCE_CONFIG.druglab.searchUrl, {
		action: 'recherche_ajax_echantillon_resultat',
		value: '',
		page: '0',
	});
	const pageCount = drugLabPageCount(first?.pagination || '');
	let pageResults;
	if (mode === 'incremental') {
		pageResults = [{ status: 'fulfilled', value: first }];
		for (let page = 1; page < pageCount; page += 1) {
			try {
				const result = await fetchFormJson(SOURCE_CONFIG.druglab.searchUrl, {
					action: 'recherche_ajax_echantillon_resultat',
					value: '',
					page: String(page),
				});
				pageResults.push({ status: 'fulfilled', value: result });
				const pageRecords = parseDrugLabIndex(result?.html || '');
				const datedRecords = pageRecords.map((record) => record.date).filter(Boolean);
				if (cutoffDate && pageRecords.length && datedRecords.length === pageRecords.length && datedRecords.every((date) => date < cutoffDate)) break;
			} catch (error) {
				pageResults.push({ status: 'rejected', reason: error });
			}
		}
	} else {
		pageResults = await settledMap(
			Array.from({ length: pageCount }, (_, page) => page),
			async (page) => page === 0
				? first
				: fetchFormJson(SOURCE_CONFIG.druglab.searchUrl, {
					action: 'recherche_ajax_echantillon_resultat',
					value: '',
					page: String(page),
				}),
			8,
		);
	}
	const tiles = pageResults
		.flatMap((result) => result.status === 'fulfilled' ? parseDrugLabIndex(result.value?.html || '') : [])
		.slice(0, DRUGLAB_MAX_ARCHIVE_PAGES * 36);
	const uniqueTiles = Array.from(new Map(tiles.map((record) => [record.sourceUrl, record])).values());
	uniqueTiles.forEach((tile) => drugLabTileCache.set(tile.sourceUrl, tile));
	if (!enrichDetails) return uniqueTiles;
	const detailTiles = mode === 'incremental'
		? uniqueTiles.filter((tile) => skipKnown
			? !isKnownSourceRecord(tile, knownIds)
			: !cutoffDate || !tile.date || tile.date >= cutoffDate || !knownIds.has(String(tile.sourceRecordId || tile.id || '')))
		: uniqueTiles;
	const detailed = await settledMap(detailTiles, async (tile) => [tile.id, enrichDrugLabRecord(await fetchDrugLabDetailText(tile.sourceUrl), tile, '')], 10);
	const detailMap = new Map(detailed.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []));
	return mode === 'incremental'
		? detailTiles.map((tile) => detailMap.get(tile.id) || tile)
		: uniqueTiles.map((tile) => detailMap.get(tile.id) || tile);
};

const chemicalStructureImageUrl = (substance) => {
	const name = cleanDisplaySubstance(translateLiveText(substance, 120));
	if (!name || /^(?:none|no active substance|unknown|unknown substance|multiple substances|no psychoactive substance)$/i.test(name)) return '';
	return 'https://cactus.nci.nih.gov/chemical/structure/' + encodeURIComponent(name) + '/image';
};

const structureSubstanceFor = (record, target) => {
	const candidates = [
		record?.doseSubstance,
		...(Array.isArray(record?.sampleDoses) ? record.sampleDoses.map((dose) => dose?.substance) : []),
		...(Array.isArray(record?.detectedSubstances) ? record.detectedSubstances : []),
		...displaySubstancesFromText(record?.detectedText, record?.displaySubstance, record?.title, record?.claimedText),
		target,
	];
	return candidates
		.map((value) => cleanDisplaySubstance(translateLiveText(value, 120)))
		.find((value) => value && !/^(?:none|no active substance|unknown|unknown substance|multiple substances|no psychoactive substance)$/i.test(value))
		|| '';
};

const addStructureFallbacks = (records, target, suppliedAliases = []) => records.map((record) => {
	const normalized = normalizeLiveRecord(translateLiveRecord(record), target, suppliedAliases);
	if (normalized.aggregate || normalized.chemicalStructureUrl || normalized.imageUrl || normalized.imageSources.length) return normalized;
	const structureSubstance = structureSubstanceFor(normalized, target);
	const chemicalStructureUrl = chemicalStructureImageUrl(structureSubstance);
	if (!chemicalStructureUrl) return normalized;
	return {
		...normalized,
		chemicalStructureUrl,
		structureSubstance,
		imageType: normalized.imageType === 'none' ? 'chemical-structure' : normalized.imageType,
	};
});

const fetchBerlin = async (batch = '', { knownIds = new Set(), skipKnown = false } = {}) => {
	const currentUrl = SOURCE_CONFIG['drugchecking-berlin'].archiveUrl;
	const currentHtml = await fetchText(currentUrl);
	if (batch !== 'older') {
		const records = parseBerlin(currentHtml, currentUrl);
		return skipKnown ? filterKnownSourceRecords(records, knownIds) : records;
	}

	const latestArchiveLinks = parseBerlinArchiveLinks(currentHtml, currentUrl);
	const latestArchives = await settledMap(latestArchiveLinks, async (url) => ({ url, html: await fetchText(url) }), 4);
	const availableLatestArchives = latestArchives.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
	const archiveLinks = Array.from(new Set([
		...latestArchiveLinks,
		...availableLatestArchives.flatMap(({ html, url }) => parseBerlinArchiveLinks(html, url)),
	]));
	const fetchedUrls = new Set(availableLatestArchives.map(({ url }) => url));
	const remainingArchives = await settledMap(
		archiveLinks.filter((url) => !fetchedUrls.has(url)),
		async (url) => ({ url, html: await fetchText(url) }),
		6,
	);
	const pages = [
		{ html: currentHtml, url: currentUrl },
		...availableLatestArchives,
		...remainingArchives.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []),
	];
	const records = mergeBerlinRecords(pages);
	return skipKnown ? filterKnownSourceRecords(records, knownIds) : records;
};

const fetchKnowYourStuffPillLibrary = async ({ knownIds = new Set(), skipKnown = false } = {}) => {
	const response = await fetch(KYSNZ_PILL_LIBRARY_DATA_URL, {
		headers: {
			Accept: 'application/json',
			'User-Agent': 'Fracton original-source sync importer',
		},
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});
	if (!response.ok) throw new Error(`KnowYourStuffNZ Pill Library API returned ${response.status} ${response.statusText}`);
	const records = parseKnowYourStuffPillLibrary(await response.json());
	if (!records.length) throw new Error('KnowYourStuffNZ Pill Library returned no visible entries.');
	return skipKnown ? filterKnownSourceRecords(records, knownIds) : records;
};

const fetchSourceRecords = async (sourceId, target, options = {}) => {
	if (sourceId === 'saferparty') return fetchSaferpartyRecords(options);
	if (sourceId === 'drugchecking-berlin') return fetchBerlin(options.berlinBatch);
	if (sourceId === 'druglab') return fetchDrugLab(target);
	if (sourceId === 'triptalks') return fetchTripTalks(target, options.triptalksBatch, options.searchAliases);
	if (sourceId === 'energycontrol') return fetchEnergyControl(target, options.energyControlBatch, options.searchAliases);
	if (sourceId === 'trimbos') return fetchTrimbosRedAlert();
	if (sourceId === KYSNZ_PILL_LIBRARY_SOURCE_ID) return fetchKnowYourStuffPillLibrary();
	return [];
};

/* Full crawl for the local importer. The browser never calls this. */
export const fetchSourceRecordsForSync = async (sourceId, options = {}) => {
	const mode = options.mode || 'full';
	let records;
	if (sourceId === 'saferparty') records = await fetchSaferpartyRecords(options);
	else if (sourceId === 'drugchecking-berlin') records = await fetchBerlin(mode === 'incremental' ? '' : 'older', options);
	else if (sourceId === 'druglab') records = await fetchDrugLabArchive({ ...options, enrichDetails: options.enrichDetails !== false });
	else if (sourceId === 'triptalks') records = await fetchTripTalks('', '', [], options);
	else if (sourceId === 'energycontrol') records = await fetchEnergyControl('', mode === 'incremental' ? 'incremental' : '', [], options.cutoffDate || '', options.knownIds, options.skipKnown);
	else if (sourceId === 'trimbos') records = await fetchTrimbosRedAlert(options);
	else if (sourceId === KYSNZ_PILL_LIBRARY_SOURCE_ID) records = await fetchKnowYourStuffPillLibrary(options);
	else throw new Error(`Unknown live-sample source: ${sourceId}`);
	return options.skipKnown ? filterKnownSourceRecords(records, options.knownIds) : records;
};

export const prepareLiveRecordsForImport = (records) => addStructureFallbacks(Array.isArray(records) ? records : [], '', []);

const fetchSourceWithinDeadline = async (sourceId, target, deadlineMs = SOURCE_DEADLINE_MS, options = {}) => {
	let timeoutId;
	try {
		return await Promise.race([
			fetchSourceRecords(sourceId, target, options),
			new Promise((_, reject) => {
				timeoutId = setTimeout(() => reject(new Error(`${SOURCE_CONFIG[sourceId]?.label || sourceId} timed out; other sources were returned.`)), deadlineMs);
			}),
		]);
	} finally {
		clearTimeout(timeoutId);
	}
};

export const recordMatchingAliasesFor = (aliases = []) => (Array.isArray(aliases) ? aliases : [])
	.filter((alias) => normalizeText(alias).replace(/\s/g, '').length >= 3);

const loadRecords = async (target, requestedSources, options = {}) => {
	const sourceIds = requestedSources?.length ? requestedSources : Object.keys(SOURCE_CONFIG);
	const dedicatedDrugLabRequest = sourceIds.length === 1 && sourceIds[0] === 'druglab';
	const dedicatedBerlinRequest = sourceIds.length === 1 && sourceIds[0] === 'drugchecking-berlin';
	const dedicatedTripTalksRequest = sourceIds.length === 1 && sourceIds[0] === 'triptalks';
	const dedicatedEnergyControlRequest = sourceIds.length === 1 && sourceIds[0] === 'energycontrol';
	const dedicatedTrimbosRequest = sourceIds.length === 1 && sourceIds[0] === 'trimbos';
	const dedicatedKysnzRequest = sourceIds.length === 1 && sourceIds[0] === KYSNZ_PILL_LIBRARY_SOURCE_ID;
	const results = await Promise.allSettled(sourceIds.map(async (sourceId) => ({
		sourceId,
		records: await fetchSourceWithinDeadline(
			sourceId,
			target,
			dedicatedDrugLabRequest
				? DRUGLAB_SOURCE_DEADLINE_MS
				: dedicatedBerlinRequest
					? BERLIN_SOURCE_DEADLINE_MS
				: dedicatedTripTalksRequest
					? TRIPTALKS_SOURCE_DEADLINE_MS
				: dedicatedEnergyControlRequest
					? ENERGY_CONTROL_SOURCE_DEADLINE_MS
				: dedicatedTrimbosRequest
					? TRIMBOS_SOURCE_DEADLINE_MS
				: dedicatedKysnzRequest
					? KYSNZ_SOURCE_DEADLINE_MS
				: sourceId === 'saferparty'
					? SAFERPARTY_SOURCE_DEADLINE_MS
				: SOURCE_DEADLINE_MS,
			options,
		),
	})));
	const errors = [];
	const records = [];
	for (const result of results) {
		if (result.status === 'fulfilled') records.push(...result.value.records);
		else errors.push(String(result.reason?.message || result.reason || 'Source unavailable'));
	}
	// Short aliases such as "E", "X", or "K" are still sent to source search
	// engines, but are too ambiguous to classify an already-fetched record.
	const matchingAliases = recordMatchingAliasesFor(options.searchAliases);
	const normalized = addStructureFallbacks(records, target, matchingAliases);
	const matching = target ? filterLiveRecords(normalized, target, 'all', '', matchingAliases) : normalized;
	const deduped = Array.from(new Map(matching.map((record) => [record.id, record])).values());
	const sorted = sortLiveRecords(deduped);
	if (sourceIds.length === 1) return { records: sorted, errors };
	const covered = [];
	const coveredIds = new Set();
	for (const sourceId of sourceIds) {
		for (const record of sorted.filter((item) => item.sourceId === sourceId).slice(0, MINIMUM_SOURCE_COVERAGE)) {
			covered.push(record);
			coveredIds.add(record.id);
		}
	}
	return { records: [...sortLiveRecords(covered), ...sorted.filter((record) => !coveredIds.has(record.id))], errors };
};

const readCached = (key) => {
	const entry = cache.get(key);
	return entry && entry.expiresAt > Date.now() ? entry.value : null;
};

// Reuse the filtered dataset across paginated requests; the page cursor should
// not make the gateway rescan the entire local store.
const persistedDataCache = new Map();

const GATEWAY_API_PATHS = new Set([
	'/api/live-sample-detail',
	'/api/live-sample-pdf-info',
	'/api/live-sample-pdf-image',
	'/api/live-sample-image',
	'/api/live-samples/status',
	'/api/live-samples',
	'/api/substancewiki-profiles',
]);

const normalizeCorsOrigin = (value) => {
	const input = String(value || '').trim().replace(/\/$/u, '');
	if (!input || input === '*') return '';
	if (input === 'null') return input;
	try {
		const parsed = new URL(input);
		return parsed.origin === 'null' ? `${parsed.protocol}//${parsed.host}` : parsed.origin;
	} catch {
		return '';
	}
};

const configuredCorsOrigins = Array.from(new Set([
	// Local and WebView origins use the local store in development.
	'http://localhost',
	'https://localhost',
	'capacitor://localhost',
	// Packaged Tauri windows use tauri.localhost.
	'http://tauri.localhost',
	'https://tauri.localhost',
	'tauri://localhost',
	'http://127.0.0.1:4322',
	'http://localhost:4322',
	...String(process.env.LIVE_SAMPLES_CORS_ORIGINS || '')
		.split(',')
		.map(normalizeCorsOrigin)
		.filter(Boolean),
]));
const allowUnpersistedMediaByDefault = /^(?:1|true|yes)$/iu.test(String(process.env.LIVE_SAMPLES_ALLOW_UNPERSISTED_MEDIA || ''));
const exposeGatewayErrorsByDefault = process.env.NODE_ENV !== 'production'
	|| /^(?:1|true|yes)$/iu.test(String(process.env.LIVE_SAMPLES_EXPOSE_ERROR_DETAILS || ''));

export const resolveGatewayCorsOrigin = ({ origin = '', host = '' } = {}, allowedOrigins = []) => {
	const normalized = normalizeCorsOrigin(origin);
	if (!normalized) return origin ? '' : null;
	if (normalized !== 'null') {
		try {
			if (new URL(normalized).host.toLowerCase() === String(host || '').trim().toLowerCase()) return normalized;
		} catch {
			return '';
		}
	}
	const allowed = new Set(Array.from(allowedOrigins || [], normalizeCorsOrigin).filter(Boolean));
	return allowed.has(normalized) ? normalized : '';
};

const appendVaryHeader = (response, value) => {
	const existing = String(response.getHeader?.('Vary') || '');
	const values = new Set(existing.split(',').map((item) => item.trim()).filter(Boolean));
	values.add(value);
	response.setHeader('Vary', Array.from(values).join(', '));
};

const prepareGatewayResponse = (request, response, allowedOrigins) => {
	response.setHeader('Cache-Control', 'no-store');
	response.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox");
	response.setHeader('Cross-Origin-Resource-Policy', allowedOrigins.length ? 'cross-origin' : 'same-site');
	response.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
	response.setHeader('Referrer-Policy', 'no-referrer');
	response.setHeader('X-Content-Type-Options', 'nosniff');
	response.setHeader('X-Frame-Options', 'DENY');
	const origin = String(request.headers?.origin || '');
	const allowedOrigin = resolveGatewayCorsOrigin({ origin, host: request.headers?.host }, allowedOrigins);
	if (origin && !allowedOrigin) return false;
	if (allowedOrigin) {
		response.setHeader('Access-Control-Allow-Origin', allowedOrigin);
		response.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
		response.setHeader('Access-Control-Allow-Headers', 'Accept, Content-Type');
		response.setHeader('Access-Control-Max-Age', '600');
		appendVaryHeader(response, 'Origin');
	}
	return true;
};

class GatewayHttpError extends Error {
	constructor(statusCode, message) {
		super(message);
		this.name = 'GatewayHttpError';
		this.statusCode = statusCode;
	}
}

const brotliCompressAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);
// A 1,000-record page is ~3 MB of JSON and shrinks ~10x compressed, which
// matters far more on phones than the card images do. Small bodies go as is.
const COMPRESS_MIN_BYTES = 8 * 1024;
const compressedBodies = new Map();
const COMPRESSED_CACHE_LIMIT = 48;

const sendCompressedJson = async (request, response, body, cacheKey = '') => {
	response.setHeader('Vary', 'Accept-Encoding');
	const accepted = String(request.headers['accept-encoding'] || '');
	const encoding = /\bbr\b/.test(accepted) ? 'br' : /\bgzip\b/.test(accepted) ? 'gzip' : '';
	if (!encoding || Buffer.byteLength(body) < COMPRESS_MIN_BYTES) {
		response.end(body);
		return;
	}
	const key = cacheKey ? `${encoding}:${cacheKey}` : '';
	let compressed = key ? compressedBodies.get(key) : null;
	if (!compressed) {
		compressed = encoding === 'br'
			? await brotliCompressAsync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: Buffer.byteLength(body) } })
			: await gzipAsync(body, { level: 6 });
		if (key) {
			compressedBodies.set(key, compressed);
			if (compressedBodies.size > COMPRESSED_CACHE_LIMIT) compressedBodies.delete(compressedBodies.keys().next().value);
		}
	}
	response.setHeader('Content-Encoding', encoding);
	response.setHeader('Content-Length', String(compressed.length));
	response.end(compressed);
};

const respondJson = (response, statusCode, body) => {
	response.statusCode = statusCode;
	response.setHeader('Content-Type', 'application/json; charset=utf-8');
	response.end(JSON.stringify(body));
};

const respondGatewayError = (response, error, fallbackMessage, exposeDetails, fallbackStatusCode = 502) => {
	const statusCode = Number(error?.statusCode) || fallbackStatusCode;
	if (statusCode === 503) response.setHeader('Retry-After', '2');
	const message = error instanceof GatewayHttpError || error instanceof GatewayBusyError
		? error.message
		: fallbackMessage;
	const body = { error: message };
	if (exposeDetails && error && message !== String(error.message || error)) body.detail = String(error.message || error);
	if (!(error instanceof GatewayHttpError) && !(error instanceof GatewayBusyError)) {
		console.error(`[live-samples-gateway] ${fallbackMessage}`, error);
	}
	respondJson(response, statusCode, body);
};

const canonicalExternalUrl = (value) => {
	try {
		const parsed = new URL(String(value || ''));
		return parsed.protocol === 'https:' ? parsed.href : '';
	} catch {
		return '';
	}
};

export const persistedMediaUrlsForRecords = (records) => {
	const images = new Set();
	const pdfs = new Set();
	const addImage = (value) => {
		const url = canonicalExternalUrl(value);
		if (url) images.add(url);
	};
	for (const record of Array.isArray(records) ? records : []) {
		for (const value of [
			record?.imageUrl,
			record?.imageOriginalUrl,
			record?.chemicalStructureUrl,
			...(Array.isArray(record?.imageSources) ? record.imageSources : []),
			...(Array.isArray(record?.imageOriginalSources) ? record.imageOriginalSources : []),
			...(Array.isArray(record?.imageAssets) ? record.imageAssets.map((asset) => asset?.originalUrl) : []),
		]) addImage(value);
		const documentUrl = canonicalExternalUrl(record?.documentUrl);
		if (documentUrl) pdfs.add(documentUrl);
	}
	return { images, pdfs };
};

let persistedMediaStore;
let persistedMediaIndex;
const isPersistedMediaUrl = async (sourceUrl, type) => {
	const store = await readSampleStore();
	if (store !== persistedMediaStore) {
		persistedMediaStore = store;
		persistedMediaIndex = persistedMediaUrlsForRecords(store.records);
	}
	return (type === 'pdf' ? persistedMediaIndex.pdfs : persistedMediaIndex.images).has(sourceUrl);
};

const getData = async (target, requestedSources, forceRefresh = false, options = {}) => {
	const summary = await liveSampleStoreSummary();
	const cacheKey = JSON.stringify({
		target: String(target || ''),
		requestedSources: Array.isArray(requestedSources) ? requestedSources.filter(Boolean).sort() : [],
		mode: String(options.mode || 'all'),
		searchAliases: Array.isArray(options.searchAliases) ? options.searchAliases.filter(Boolean).sort() : [],
	});
	const version = `${summary.generatedAt || ''}|${summary.updatedAt || ''}|${summary.recordsModifiedAt || 0}|${summary.recordCount || 0}`;
	const cached = persistedDataCache.get(cacheKey);
	if (!forceRefresh && cached?.version === version) return cached.payload;
	await prepareGatewaySampleRecords().catch(() => {});
	const records = (await readPersistedLiveRecords({
		target,
		requestedSources,
		mode: options.mode || 'all',
		suppliedAliases: options.searchAliases || [],
	})).map(gatewaySampleRecord);
	const sourceIds = requestedSources?.length ? requestedSources : Object.keys(SOURCE_CONFIG);
	const storedCounts = summary.sourceCounts || {};
	const payload = {
		schemaVersion: 3,
		storage: 'local-persisted',
		generatedAt: summary.generatedAt || summary.updatedAt || '',
		target,
		sources: sourceIds.map((id) => ({
			id: id.trim(),
			label: SOURCE_CONFIG[id]?.label || id,
			url: SOURCE_CONFIG[id]?.warningsUrl || SOURCE_CONFIG[id]?.archiveUrl || '',
			storedCount: storedCounts[id] || 0,
			lastSyncAt: summary.sources?.[id]?.lastSyncAt || '',
		})),
		results: records,
		errors: summary.recordCount
			? []
			: ['The local sample dataset is empty. Run the controlled sample sync before browsing this feed.'],
	};
	persistedDataCache.set(cacheKey, { version, payload });
	if (persistedDataCache.size > 16) persistedDataCache.delete(persistedDataCache.keys().next().value);
	return payload;
};

// SubstanceWiki's API sends no CORS headers, so the app's "Refresh SubstanceWiki data"
// comes through here. Same checks as scripts/sync-substancewiki.mjs: the release
// must match its manifest's SHA-256 and byte count before anything is returned.
const SUBSTANCEWIKI_API_BASE = (process.env.SUBSTANCEWIKI_API_BASE || 'https://substance.wiki/api').replace(/\/$/u, '');
const SUBSTANCEWIKI_CACHE_MS = 6 * 60 * 60 * 1000;
let substanceWikiRelease = null;
const fetchSubstanceWikiBytes = async (target) => {
	const result = await fetch(target, { headers: { Accept: 'application/json', 'User-Agent': 'curl/8.0 Fracton (+https://fracton.me)' }, signal: AbortSignal.timeout(60000) });
	if (!result.ok) throw new GatewayHttpError(502, `SubstanceWiki returned HTTP ${result.status}.`);
	return Buffer.from(await result.arrayBuffer());
};
const loadSubstanceWikiRelease = async () => {
	if (substanceWikiRelease && substanceWikiRelease.expiresAt > Date.now()) return substanceWikiRelease.value;
	const manifest = JSON.parse(await fetchSubstanceWikiBytes(`${SUBSTANCEWIKI_API_BASE}/data/manifest`));
	const dataset = manifest.release?.datasets?.bootstrap;
	if (!manifest.release?.id || !dataset?.sha256 || !dataset?.url) throw new GatewayHttpError(502, 'The SubstanceWiki manifest is incomplete.');
	if (substanceWikiRelease?.value.releaseId === manifest.release.id) {
		substanceWikiRelease.expiresAt = Date.now() + SUBSTANCEWIKI_CACHE_MS;
		return substanceWikiRelease.value;
	}
	const releaseUrl = new URL(dataset.url, SUBSTANCEWIKI_API_BASE);
	if (releaseUrl.origin !== new URL(SUBSTANCEWIKI_API_BASE).origin) throw new GatewayHttpError(502, 'The SubstanceWiki release points to another host.');
	const raw = await fetchSubstanceWikiBytes(releaseUrl.href);
	if (createHash('sha256').update(raw).digest('hex') !== dataset.sha256 || raw.length !== dataset.bytes) {
		throw new GatewayHttpError(502, 'The SubstanceWiki release failed its checksum.');
	}
	const profiles = JSON.parse(raw).drugs;
	const substances = Array.isArray(profiles) ? profiles.map(normalizeSubstanceWikiProfile).filter(Boolean).map(projectSubstanceWikiProfile) : [];
	if (substances.length < 100) throw new GatewayHttpError(502, 'The SubstanceWiki release is incomplete.');
	const value = JSON.stringify({
		schemaVersion: 1,
		attribution: 'Published substance profiles from SubstanceWiki / Drug.Community — https://substance.wiki/. Original profile citations and notes are retained.',
		license: 'The public API contract declares MIT. Underlying referenced material retains its source terms.',
		releaseId: manifest.release.id,
		releaseGeneratedAt: manifest.release.generatedAt || '',
		substances,
	});
	substanceWikiRelease = { value: { releaseId: manifest.release.id, body: value }, expiresAt: Date.now() + SUBSTANCEWIKI_CACHE_MS };
	return substanceWikiRelease.value;
};

// Translating every record for the API takes seconds, and the web host stops the app after a few
// idle minutes. The sync saves the translated copy (index-matched to the formatted records) and the
// server only loads it; the per-record mapping is unchanged, so search and filtering stay the same.
const GATEWAY_RECORDS_PATH = `${LIVE_SAMPLE_STORE_DIRECTORY.replace(/[\\/]+$/u, '')}/records.gateway.json`;
const gatewayCodeVersion = createHash('sha256').update((() => {
	try {
		return readFileSync(new URL(import.meta.url), 'utf8');
	} catch {
		return 'gateway';
	}
})()).digest('hex');
let gatewayRecordsFor = null;
let gatewayRecordsByRecord = new WeakMap();
let gatewayRecordsLoad = null;

const loadGatewayRecords = async () => {
	const records = await prepareLiveSampleRecords();
	if (gatewayRecordsFor === records) return;
	const version = `${liveSampleRecordsVersion()}|${gatewayCodeVersion}`;
	let translated = null;
	try {
		const saved = JSON.parse(await readFileAsync(GATEWAY_RECORDS_PATH, 'utf8'));
		if (saved?.version === version && Array.isArray(saved.records) && saved.records.length === records.length) translated = saved.records;
	} catch {
		translated = null;
	}
	if (!translated) {
		translated = records.map((record) => canonicalGatewaySampleRecord(liveClientRecordFor(record)));
		const temporaryPath = `${GATEWAY_RECORDS_PATH}.tmp-${process.pid}-${Date.now()}`;
		try {
			await writeFileAsync(temporaryPath, JSON.stringify({ version, records: translated }), 'utf8');
			await renameAsync(temporaryPath, GATEWAY_RECORDS_PATH);
		} catch (error) {
			console.warn(`[live-samples] Could not save the translated records: ${String(error?.message || error)}`);
		} finally {
			await rmAsync(temporaryPath, { force: true }).catch(() => {});
		}
	}
	const byRecord = new WeakMap();
	records.forEach((record, index) => byRecord.set(liveClientRecordFor(record), translated[index]));
	gatewayRecordsByRecord = byRecord;
	gatewayRecordsFor = records;
};

export const prepareGatewaySampleRecords = () => {
	if (!gatewayRecordsLoad) {
		gatewayRecordsLoad = loadGatewayRecords().finally(() => {
			gatewayRecordsLoad = null;
		});
	}
	return gatewayRecordsLoad;
};

const gatewaySampleRecord = (record) => gatewayRecordsByRecord.get(record) || canonicalGatewaySampleRecord(record);

// Load the prepared sample records in the background, so the server answers other requests right away.
export const preloadLiveSampleRecords = () => {
	void prepareGatewaySampleRecords().catch((error) => {
		console.warn(`[live-samples] Could not preload sample records: ${String(error?.message || error)}`);
	});
};

export const createLiveSamplesHandler = ({
	corsOrigins = configuredCorsOrigins,
	allowUnpersistedMedia = allowUnpersistedMediaByDefault,
	mediaUrlChecker = isPersistedMediaUrl,
	exposeErrorDetails = exposeGatewayErrorsByDefault,
} = {}) => async (request, response, next) => {
	const url = new URL(request.url || '/', 'http://localhost');
	if (!GATEWAY_API_PATHS.has(url.pathname)) {
		if (typeof next === 'function') return next();
		response.statusCode = 404;
		response.end('Not found');
		return;
	}
	const normalizedCorsOrigins = Array.from(corsOrigins || [], normalizeCorsOrigin).filter(Boolean);
	if (!prepareGatewayResponse(request, response, normalizedCorsOrigins)) {
		respondJson(response, 403, { error: 'This origin is not allowed to use the live-sample gateway.' });
		return;
	}
	if (request.method === 'OPTIONS') {
		response.statusCode = 204;
		response.end();
		return;
	}
	const validatedMediaUrl = async (value, type) => {
		const parsed = type === 'pdf' ? parseAllowedPdfUrl(value) : parseAllowedImageUrl(value);
		if (!parsed) throw new GatewayHttpError(400, `A valid approved ${type === 'pdf' ? 'PDF' : 'image'} URL is required.`);
		if (!allowUnpersistedMedia && !await mediaUrlChecker(parsed.href, type)) {
			throw new GatewayHttpError(404, 'This media URL is not part of the persisted live-sample dataset.');
		}
		return parsed.href;
	};
	if (url.pathname === '/api/live-sample-detail') {
		if (request.method !== 'GET') {
			response.statusCode = 405;
			response.setHeader('Allow', 'GET');
			response.end('Method not allowed');
			return;
		}
		const target = String(url.searchParams.get('substance') || '').trim();
		const sourceUrl = String(url.searchParams.get('url') || '').trim();
		let parsedSourceUrl;
		try {
			parsedSourceUrl = new URL(sourceUrl);
		} catch {
			parsedSourceUrl = null;
		}
		if (!target || !/^[\p{L}\p{N}_+\- ]{1,80}$/u.test(target)
			|| parsedSourceUrl?.protocol !== 'https:'
			|| !/^(?:www\.)?druglab\.fr$/i.test(parsedSourceUrl.hostname)
			|| !/^\/echantillon\/[a-z0-9-]+\/?$/i.test(parsedSourceUrl.pathname)) {
			response.statusCode = 400;
			response.setHeader('Content-Type', 'application/json; charset=utf-8');
			response.end(JSON.stringify({ error: 'A valid DrugLab result URL and substance are required.' }));
			return;
		}
		try {
			const persisted = await readPersistedLiveRecordBySourceUrl(parsedSourceUrl.href);
			if (persisted) {
				response.statusCode = 200;
				response.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
				response.setHeader('Content-Type', 'application/json; charset=utf-8');
				response.end(JSON.stringify({ record: canonicalGatewaySampleRecord(persisted), storage: 'local-persisted' }));
				return;
			}
			response.statusCode = 404;
			response.setHeader('Content-Type', 'application/json; charset=utf-8');
			response.end(JSON.stringify({ error: 'This original-source result has not been imported into the local dataset yet.' }));
			return;
		} catch (error) {
			respondGatewayError(response, error, 'The full DrugLab result is temporarily unavailable.', exposeErrorDetails);
		}
		return;
	}
	if (url.pathname === '/api/live-sample-pdf-info') {
		if (request.method !== 'GET') {
			response.statusCode = 405;
			response.setHeader('Allow', 'GET');
			response.end('Method not allowed');
			return;
		}
		const requestedPage = Number(url.searchParams.get('page'));
		const pageNumber = Number.isFinite(requestedPage) ? Math.max(1, Math.min(requestedPage, MAX_PDF_PAGES)) : 1;
		try {
			const sourceUrl = await validatedMediaUrl(url.searchParams.get('url'), 'pdf');
			const info = await getPdfPageInfo(sourceUrl, pageNumber);
			response.statusCode = 200;
			response.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
			response.setHeader('Content-Type', 'application/json; charset=utf-8');
			response.end(JSON.stringify(info));
		} catch (error) {
			respondGatewayError(response, error, 'Original PDF media is temporarily unavailable.', exposeErrorDetails);
		}
		return;
	}
	if (url.pathname === '/api/live-sample-pdf-image') {
		if (request.method !== 'GET') {
			response.statusCode = 405;
			response.setHeader('Allow', 'GET');
			response.end('Method not allowed');
			return;
		}
		const requestedPage = Number(url.searchParams.get('page'));
		const pageNumber = Number.isFinite(requestedPage) ? Math.max(0, Math.min(requestedPage, MAX_PDF_PAGES)) : 0;
		const imageIndex = Math.max(0, Math.min(Number(url.searchParams.get('index')) || 0, 20));
		try {
			const sourceUrl = await validatedMediaUrl(url.searchParams.get('url'), 'pdf');
			await proxyPdfImage(sourceUrl, pageNumber, imageIndex, response);
		} catch (error) {
			respondGatewayError(response, error, 'Original PDF media is temporarily unavailable.', exposeErrorDetails);
		}
		return;
	}
	if (url.pathname === '/api/live-sample-image') {
		if (request.method !== 'GET') {
			response.statusCode = 405;
			response.setHeader('Allow', 'GET');
			response.end('Method not allowed');
			return;
		}
		try {
			const sourceUrl = await validatedMediaUrl(url.searchParams.get('url'), 'image');
			await imageRelayLimiter(() => proxyOriginalImage(sourceUrl, response));
		} catch (error) {
			respondGatewayError(response, error, 'Original image is temporarily unavailable.', exposeErrorDetails);
		}
		return;
	}
	if (url.pathname === '/api/substancewiki-profiles') {
		if (request.method !== 'GET') {
			response.statusCode = 405;
			response.setHeader('Allow', 'GET');
			response.end('Method not allowed');
			return;
		}
		try {
			const release = await loadSubstanceWikiRelease();
			response.statusCode = 200;
			response.setHeader('Cache-Control', 'public, max-age=3600');
			response.setHeader('Content-Type', 'application/json; charset=utf-8');
			await sendCompressedJson(request, response, release.body, `substancewiki:${release.releaseId}`);
		} catch (error) {
			respondGatewayError(response, error, 'SubstanceWiki data is temporarily unavailable.', exposeErrorDetails);
		}
		return;
	}
	if (url.pathname === '/api/live-samples/status') {
		if (request.method !== 'GET') {
			response.statusCode = 405;
			response.setHeader('Allow', 'GET');
			response.end('Method not allowed');
			return;
		}
		try {
			const summary = await liveSampleStoreSummary();
			response.statusCode = 200;
			response.setHeader('Cache-Control', 'no-store');
			response.setHeader('Content-Type', 'application/json; charset=utf-8');
			response.end(JSON.stringify({ storage: 'local-persisted', ...summary }));
		} catch (error) {
			respondGatewayError(response, error, 'The local sample store could not be read.', exposeErrorDetails, 500);
		}
		return;
	}
	if (url.pathname !== '/api/live-samples') {
		if (typeof next === 'function') return next();
		response.statusCode = 404;
		response.end('Not found');
		return;
	}
	if (request.method !== 'GET') {
		response.statusCode = 405;
		response.setHeader('Allow', 'GET');
		response.end('Method not allowed');
		return;
	}
	// One sample by its share code, for links to a sample (/samples/?sample=…).
	if (url.searchParams.has('sample')) {
		const code = String(url.searchParams.get('sample') || '').trim().toLowerCase();
		if (!isSampleShareCode(code)) {
			respondJson(response, 400, { error: 'A valid sample code is required.' });
			return;
		}
		try {
			const payload = await getData('', [], false, { searchAliases: [], mode: 'all' });
			const record = payload.results.find((item) => sampleShareCode(item?.id) === code);
			if (!record) {
				respondJson(response, 404, { error: 'This sample is no longer in the results.' });
				return;
			}
			const body = JSON.stringify({ ...payload, total: 1, offset: 0, nextOffset: null, results: [record] });
			response.statusCode = 200;
			response.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
			response.setHeader('Content-Type', 'application/json; charset=utf-8');
			await sendCompressedJson(request, response, body, `${payload.generatedAt || ''}|${url.search}`);
		} catch (error) {
			respondGatewayError(response, error, 'Original source feeds are temporarily unavailable.', exposeErrorDetails);
		}
		return;
	}
	const target = String(url.searchParams.get('substance') || '').trim();
	const scope = String(url.searchParams.get('scope') || '').trim().toLowerCase();
	const latestScope = scope === 'latest';
	const globalScope = scope === 'latest' || scope === 'all';
	if ((!target && !globalScope) || (target && !/^[\p{L}\p{N}_+\- ]{1,80}$/u.test(target))) {
		response.statusCode = 400;
		response.setHeader('Content-Type', 'application/json; charset=utf-8');
		response.end(JSON.stringify({ error: latestScope ? 'A valid substance is required when scope is not latest.' : 'A valid substance is required.' }));
		return;
	}
	const requestedSources = String(url.searchParams.get('sources') || '')
		.split(',')
		.map((value) => value.trim())
		.filter((value) => Object.hasOwn(SOURCE_CONFIG, value));
	const requestedBatch = String(url.searchParams.get('batch') || '').trim().toLowerCase();
	const triptalksBatch = requestedSources.length === 1
		&& requestedSources[0] === 'triptalks'
		&& /^(?:recent|older)$/.test(requestedBatch)
		? requestedBatch
		: '';
	const energyControlBatch = requestedSources.length === 1
		&& requestedSources[0] === 'energycontrol'
		&& /^(?:recent|older)$/.test(requestedBatch)
		? requestedBatch
		: '';
	const berlinBatch = requestedSources.length === 1
		&& requestedSources[0] === 'drugchecking-berlin'
		&& /^(?:recent|older)$/.test(requestedBatch)
		? requestedBatch
		: '';
	const searchAliases = url.searchParams.getAll('alias')
		.map((value) => compactText(value, 80))
		.filter((value) => value && /^[\p{L}\p{N}+\-.' ]+$/u.test(value))
		.slice(0, 24);
	const limit = Math.max(1, Math.min(Number(url.searchParams.get('limit')) || DEFAULT_LIMIT, 1000));
	const offset = Math.max(0, Math.min(Number(url.searchParams.get('offset')) || 0, 10_000_000));
	try {
		const payload = await getData(target, requestedSources, url.searchParams.has('refresh'), {
			berlinBatch,
			triptalksBatch,
			energyControlBatch,
			searchAliases,
			mode: latestScope ? 'latest' : 'all',
		});
		const latestMonthKey = latestScope
			? payload.results.map((record) => String(record?.date || '').match(/^(\d{4}-\d{2})/)?.[1]).find(Boolean) || ''
			: '';
		const scopedResults = latestMonthKey
			? payload.results.filter((record) => String(record?.date || '').startsWith(latestMonthKey))
			: payload.results;
		const pageResults = scopedResults.slice(offset, offset + limit);
		const nextOffset = offset + pageResults.length < scopedResults.length ? offset + pageResults.length : null;
		const body = JSON.stringify({ ...payload, total: scopedResults.length, offset, nextOffset, results: pageResults });
		response.statusCode = 200;
		response.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
		response.setHeader('Content-Type', 'application/json; charset=utf-8');
		// Same data generation + same query = same bytes, so reuse the compressed copy.
		await sendCompressedJson(request, response, body, `${payload.generatedAt || ''}|${url.search}`);
	} catch (error) {
		respondGatewayError(response, error, 'Original source feeds are temporarily unavailable.', exposeErrorDetails);
	}
};

export const startLiveSamplesGateway = (port = Number(process.env.LIVE_SAMPLES_PORT || 4323)) => {
	const handler = createLiveSamplesHandler();
	const server = createServer((request, response) => {
		void handler(request, response).catch((error) => {
			console.error('[live-samples-gateway] Unhandled request error', error);
			if (response.headersSent) {
				response.destroy();
				return;
			}
			prepareGatewayResponse(request, response, configuredCorsOrigins);
			respondJson(response, 500, { error: 'The live-sample gateway could not complete this request.' });
		});
	});
	server.requestTimeout = 30_000;
	server.headersTimeout = 10_000;
	server.keepAliveTimeout = 5_000;
	server.maxRequestsPerSocket = 100;
	server.on('clientError', (_error, socket) => {
		if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
	});
	server.listen(port, '127.0.0.1', () => {
		console.log(`Live sample gateway listening on http://127.0.0.1:${port}`);
	});
	startAutomaticSampleSync(server);
	return server;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) startLiveSamplesGateway();
