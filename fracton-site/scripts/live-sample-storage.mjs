import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { access, mkdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleProvenance } from '../src/lib/sample-sources.mjs';
import { formatSampleRecord } from '../src/lib/sample-record-format.mjs';
import {
	canonicalSampleSubstanceLabel,
	filterLiveRecords,
	normalizeLiveRecord,
	sortLiveRecords,
	splitSubstanceText,
} from '../src/lib/live-sample-utils.mjs';
import {
	imageContentTypeFromBytes,
	isSaferpartyImageUrl,
	saferpartyFullImageUrlFromLegacyId,
	SAFERPARTY_IMAGE_HEADERS,
	SAFERPARTY_IMAGE_HOST,
} from '../src/lib/live-sample-image.mjs';

export const LIVE_SAMPLE_STORE_SCHEMA_VERSION = 1;
export const LIVE_SAMPLE_STORE_DIRECTORY = fileURLToPath(new URL('../data/live-samples/', import.meta.url));
export const LIVE_SAMPLE_RECORDS_PATH = path.join(LIVE_SAMPLE_STORE_DIRECTORY, 'records.json');
export const LIVE_SAMPLE_STATE_PATH = path.join(LIVE_SAMPLE_STORE_DIRECTORY, 'sync-state.json');
export const LIVE_SAMPLE_LOCK_PATH = path.join(LIVE_SAMPLE_STORE_DIRECTORY, '.sync.lock');
export const LIVE_SAMPLE_RUN_LOCK_PATH = path.join(LIVE_SAMPLE_STORE_DIRECTORY, '.run.lock');
export const LIVE_SAMPLE_PUBLIC_IMAGE_DIRECTORY = fileURLToPath(new URL('../public/live-samples/images/', import.meta.url));

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_REQUEST_TIMEOUT_MS = 30_000;
const LOCK_TIMEOUT_MS = 60_000;
const LOCK_STALE_MS = 30 * 60 * 1000;
const IMAGE_IMPORT_CONCURRENCY = 8;
const CARD_PREVIEW_WIDTH = 720;
const IMAGE_HOSTS = new Set([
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

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const emptyStore = () => ({
	schemaVersion: LIVE_SAMPLE_STORE_SCHEMA_VERSION,
	generatedAt: '',
	records: [],
	sources: {},
	runs: [],
});

const emptyState = () => ({
	schemaVersion: LIVE_SAMPLE_STORE_SCHEMA_VERSION,
	updatedAt: '',
	sources: {},
	runs: [],
});

let sampleStoreCache = null;
let sampleStoreCacheMtimeMs = -1;
let sampleStateCache = null;
let sampleStateCacheMtimeMs = -1;
let normalizedRecordsCache = null;
let normalizedRecordsCacheMtimeMs = -1;
const persistedQueryCache = new Map();

const readJson = async (filePath, fallback) => {
	try {
		const value = JSON.parse(await readFile(filePath, 'utf8'));
		return value && typeof value === 'object' ? value : fallback();
	} catch (error) {
		if (error?.code === 'ENOENT') return fallback();
		throw error;
	}
};

const writeJsonAtomic = async (filePath, value) => {
	await mkdir(path.dirname(filePath), { recursive: true });
	const temporaryPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
	try {
		await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
		let lastError;
		for (let attempt = 0; attempt < 20; attempt += 1) {
			try {
				await rename(temporaryPath, filePath);
				lastError = null;
				break;
			} catch (error) {
				lastError = error;
				if (!['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(error?.code) || attempt === 19) throw error;
				await sleep(150 + attempt * 50);
			}
		}
		if (lastError) throw lastError;
		if (filePath === LIVE_SAMPLE_RECORDS_PATH) {
			sampleStoreCache = null;
			sampleStoreCacheMtimeMs = -1;
			normalizedRecordsCache = null;
			normalizedRecordsCacheMtimeMs = -1;
			persistedQueryCache.clear();
		}
		if (filePath === LIVE_SAMPLE_STATE_PATH) {
			sampleStateCache = null;
			sampleStateCacheMtimeMs = -1;
		}
	} finally {
		await rm(temporaryPath, { force: true }).catch(() => {});
	}
};

export const readSampleStore = async () => {
	let modifiedAt = 0;
	try {
		modifiedAt = (await stat(LIVE_SAMPLE_RECORDS_PATH)).mtimeMs;
	} catch (error) {
		if (error?.code !== 'ENOENT') throw error;
	}
	if (sampleStoreCache && sampleStoreCacheMtimeMs === modifiedAt) return sampleStoreCache;
	const store = await readJson(LIVE_SAMPLE_RECORDS_PATH, emptyStore);
	sampleStoreCache = {
		...emptyStore(),
		...store,
		records: Array.isArray(store.records) ? store.records : [],
		sources: store.sources && typeof store.sources === 'object' ? store.sources : {},
		runs: Array.isArray(store.runs) ? store.runs : [],
	};
	sampleStoreCacheMtimeMs = modifiedAt;
	return sampleStoreCache;
};

export const readSampleState = async () => {
	let modifiedAt = 0;
	try {
		modifiedAt = (await stat(LIVE_SAMPLE_STATE_PATH)).mtimeMs;
	} catch (error) {
		if (error?.code !== 'ENOENT') throw error;
	}
	if (sampleStateCache && sampleStateCacheMtimeMs === modifiedAt) return sampleStateCache;
	const state = await readJson(LIVE_SAMPLE_STATE_PATH, emptyState);
	sampleStateCache = {
		...emptyState(),
		...state,
		sources: state.sources && typeof state.sources === 'object' ? state.sources : {},
		runs: Array.isArray(state.runs) ? state.runs : [],
	};
	sampleStateCacheMtimeMs = modifiedAt;
	return sampleStateCache;
};

// Warm the store when the module loads so the first request skips the JSON parse.
void readSampleStore().catch(() => {});

const acquireLockAt = async (lockPath) => {
	await mkdir(LIVE_SAMPLE_STORE_DIRECTORY, { recursive: true });
	const startedAt = Date.now();
	while (Date.now() - startedAt < LOCK_TIMEOUT_MS) {
		try {
			await writeFile(lockPath, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), { flag: 'wx' });
			return;
		} catch (error) {
			if (error?.code !== 'EEXIST') throw error;
			try {
				const lockStat = await stat(lockPath);
				if (Date.now() - lockStat.mtimeMs > LOCK_STALE_MS) await unlink(lockPath);
			} catch {
				// A concurrent run may have released the lock between stat and unlink.
			}
			await sleep(250);
		}
	}
	throw new Error('The live-sample sync lock could not be acquired within one minute.');
};

const releaseLockAt = async (lockPath) => {
	await unlink(lockPath).catch(() => {});
};

const withLockAt = async (lockPath, work) => {
	await acquireLockAt(lockPath);
	try {
		return await work();
	} finally {
		await releaseLockAt(lockPath);
	}
};

export const withLiveSampleStoreLock = async (work) => withLockAt(LIVE_SAMPLE_LOCK_PATH, work);
export const withLiveSampleSyncLock = async (work) => withLockAt(LIVE_SAMPLE_RUN_LOCK_PATH, work);

const hashText = (value) => createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex');

const stableJson = (value) => JSON.stringify(value, (_key, item) => {
	if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
	return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]));
});

export const sourceIdentityFor = (record) => {
	const provenance = sampleProvenance(record);
	if (provenance.upstreamDatasetId && provenance.upstreamRecordId) return `${provenance.upstreamDatasetId}:${provenance.upstreamRecordId}`;
	const sourceId = String(record?.sourceId || 'unknown').trim() || 'unknown';
	const explicitId = String(record?.sourceRecordId || '').trim();
	const recordId = String(record?.id || '').trim();
	const strippedId = recordId.startsWith(`${sourceId}:`) ? recordId.slice(sourceId.length + 1) : recordId;
	const upstreamId = explicitId || strippedId || String(record?.sourceUrl || '').trim() || hashText(stableJson({
		title: record?.title || '',
		date: record?.date || '',
		location: record?.location || '',
		detectedText: record?.detectedText || '',
	}));
	return `${sourceId}:${upstreamId}`;
};

// Partial syncs are fine: a timeout or changed listing must not remove stored records.
export const mergePersistedSampleRecords = (existingRecords = [], incomingRecords = []) => {
	const merged = new Map();
	for (const record of [...(Array.isArray(existingRecords) ? existingRecords : []), ...(Array.isArray(incomingRecords) ? incomingRecords : [])]) {
		const sourceKey = sourceIdentityFor(record);
		if (sourceKey) merged.set(sourceKey, record);
	}
	return Array.from(merged.values());
};

export const contentHashFor = (record) => hashText(stableJson({
	provenance: record?.provenance || null,
	statisticsOnly: Boolean(record?.statisticsOnly),
	statisticsEvidence: record?.statisticsEvidence || null,
	physicalDescription: record?.physicalDescription || '',
	pillIdentifier: record?.pillIdentifier || '',
	pillWeightMg: record?.pillWeightMg ?? null,
	estimatedDoseText: record?.estimatedDoseText || '',
	tags: record?.tags || [],
	publishedDetails: record?.publishedDetails || [],
	packageLabel: record?.packageLabel || '',
	colour: record?.colour || '',
	postcode: record?.postcode || '',
	consumptionMethod: record?.consumptionMethod || '',
	testStrips: record?.testStrips || [],
	majorSubstances: record?.majorSubstances || [],
	minorSubstances: record?.minorSubstances || [],
	title: record?.title || '',
	displaySubstance: record?.displaySubstance || '',
	sourceUrl: record?.sourceUrl || '',
	date: record?.date || '',
	location: record?.location || '',
	form: record?.form || '',
	analysisMethod: record?.analysisMethod || '',
	claimedText: record?.claimedText || '',
	detectedText: record?.detectedText || '',
	claimedSubstances: record?.claimedSubstances || [],
	detectedSubstances: record?.detectedSubstances || [],
	sampleDose: record?.sampleDose ?? null,
	sampleDoseUnit: record?.sampleDoseUnit || '',
	doseSubstance: record?.doseSubstance || '',
	sampleDoses: record?.sampleDoses || [],
	composition: record?.composition || '',
	summary: record?.summary || '',
	description: record?.description || '',
	contaminated: Boolean(record?.contaminated),
	// Airtable URLs are signed and rotate; attachment IDs keep syncs incremental.
	imageOriginalSources: Array.isArray(record?.imageSourceIds) && record.imageSourceIds.length
		? record.imageSourceIds
		: record?.imageOriginalSources || record?.imageSources || [],
	imageExcludedSources: record?.imageExcludedSources || [],
	imageType: record?.imageType || '',
	embeddedImageHashes: Array.isArray(record?.embeddedImages)
		? record.embeddedImages.map((image) => ({ id: image?.id || '', hash: hashText(image?.data || '') }))
		: [],
	chemicalStructureUrl: record?.chemicalStructureUrl || '',
	documentUrl: record?.documentUrl || '',
	documentPage: record?.documentPage ?? null,
	pdfImagePage: record?.pdfImagePage ?? null,
	pdfImageIndex: record?.pdfImageIndex ?? null,
}));

const normalizeEmbeddedImages = (value) => (Array.isArray(value) ? value : [])
	.map((image) => ({
		id: String(image?.id || '').trim(),
		contentType: String(image?.contentType || 'image/jpeg').trim().toLowerCase(),
		data: String(image?.data || '').replace(/^data:image\/[^;]+;base64,/i, '').replace(/\s+/g, ''),
	}))
	.filter((image) => image.id && image.data && /^[A-Za-z0-9+/]+={0,2}$/u.test(image.data));

const normalizeImportedRecord = (record) => {
	const normalized = normalizeLiveRecord(formatSampleRecord(record), '');
	const { match: _match, ...withoutMatch } = normalized;
	const embeddedImages = normalizeEmbeddedImages(record?.embeddedImages);
	if (embeddedImages.length) Object.defineProperty(withoutMatch, 'embeddedImages', {
		value: embeddedImages,
		enumerable: false,
		configurable: true,
	});
	return withoutMatch;
};

const unique = (values) => Array.from(new Set((Array.isArray(values) ? values : [values]).map((value) => String(value || '').trim()).filter(Boolean)));

const parseApprovedImageUrl = (value) => {
	try {
		const url = new URL(String(value || ''));
		if (url.protocol !== 'https:' || !IMAGE_HOSTS.has(url.hostname.toLowerCase())) return null;
		if (url.hostname.toLowerCase() === 'pubchem.ncbi.nlm.nih.gov'
			&& !/^\/rest\/pug\/compound\/name\/[^/]+\/PNG$/i.test(url.pathname)) return null;
		if (url.hostname.toLowerCase() === 'www.ebi.ac.uk'
			&& !/^\/chebi\/backend\/api\/public\/structure\/\d+\/?$/i.test(url.pathname)) return null;
		if (url.hostname.toLowerCase() === SAFERPARTY_IMAGE_HOST && !isSaferpartyImageUrl(url.href)) return null;
		return url;
	} catch {
		return null;
	}
};

const imageExtensionFor = (url, contentType) => {
	const normalizedType = String(contentType || '').toLowerCase().split(';', 1)[0];
	const byType = {
		'image/jpeg': '.jpg',
		'image/jpg': '.jpg',
		'image/png': '.png',
		'image/webp': '.webp',
		'image/gif': '.gif',
		'image/avif': '.avif',
		'image/svg+xml': '.svg',
	};
	if (byType[normalizedType]) return byType[normalizedType];
	const extension = path.extname(url.pathname).toLowerCase();
	return /^\.(?:jpe?g|png|webp|gif|avif|svg)$/.test(extension) ? extension : '.bin';
};

const fetchImageResponse = async (sourceUrl, existingAsset, refresh, { timeoutMs = IMAGE_REQUEST_TIMEOUT_MS, maxAttempts = 4 } = {}) => {
	let current = parseApprovedImageUrl(sourceUrl);
	if (!current) throw new Error('Image URL is not from an approved original source.');
	for (let redirect = 0; redirect < 4; redirect += 1) {
		const saferpartyImage = isSaferpartyImageUrl(current.href);
		const attempts = saferpartyImage ? Math.max(6, maxAttempts) : Math.max(1, maxAttempts);
		const headers = {
			Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
			Referer: `${current.origin}/`,
			'User-Agent': 'Fracton original-source sync importer',
		};
		if (saferpartyImage) Object.assign(headers, SAFERPARTY_IMAGE_HEADERS);
		if (refresh && existingAsset?.etag) headers['If-None-Match'] = existingAsset.etag;
		if (refresh && existingAsset?.lastModified) headers['If-Modified-Since'] = existingAsset.lastModified;
		let response;
		for (let attempt = 0; attempt < attempts; attempt += 1) {
			try {
				response = await fetch(current.href, {
					headers,
					redirect: 'manual',
					signal: AbortSignal.timeout(timeoutMs),
				});
			} catch (error) {
				if (attempt === attempts - 1) throw error;
				await sleep((saferpartyImage ? 1_500 : 500) * (attempt + 1));
				continue;
			}
			if (![429, 500, 502, 503, 504].includes(response.status) || attempt === attempts - 1) break;
			const retryAfter = Number(response.headers.get('retry-after') || 0);
			const retryDelay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 0;
			await sleep(Math.min(60_000, Math.max((saferpartyImage ? 1_500 : 750) * (attempt + 1), retryDelay)));
		}
		if (response.status >= 300 && response.status < 400) {
			const location = response.headers.get('location');
			const redirected = location ? parseApprovedImageUrl(new URL(location, current).href) : null;
			if (!redirected) throw new Error('Original image redirected to an unapproved host.');
			current = redirected;
			continue;
		}
		return { response, finalUrl: current.href };
	}
	throw new Error('Original image redirected too many times.');
};

const assetFilePath = (sourceKey, index, originalUrl, extension) => {
	const [sourceId] = sourceKey.split(':', 1);
	const safeSource = sourceId.replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'source';
	const name = hashText(`${sourceKey}\0${index}\0${originalUrl}`);
	return {
		filePath: path.join(LIVE_SAMPLE_PUBLIC_IMAGE_DIRECTORY, safeSource, `${name}${extension}`),
		localPath: `/live-samples/images/${safeSource}/${name}${extension}`,
	};
};

const cardPreviewFilePathFor = (filePath) => filePath.replace(/\.[^.]+$/u, '.card.webp');

let sharpModule = null;
const ensureCardPreview = async (filePath) => {
	const previewPath = cardPreviewFilePathFor(filePath);
	try {
		const [sourceStat, previewStat] = await Promise.all([
			stat(filePath),
			stat(previewPath).catch(() => null),
		]);
		if (previewStat?.size > 0 && previewStat.mtimeMs >= sourceStat.mtimeMs) return true;
		if (!sharpModule) sharpModule = createRequire(import.meta.url)('sharp');
		await sharpModule(filePath, { animated: false, failOn: 'none' })
			.rotate()
			.resize({ width: CARD_PREVIEW_WIDTH, height: CARD_PREVIEW_WIDTH, fit: 'inside', withoutEnlargement: true })
			.webp({ quality: 80, effort: 4 })
			.toFile(previewPath);
		return true;
	} catch {
		// Keep the original if the thumbnailer cannot decode it; the next sync retries.
		return false;
	}
};

const sourceImagesFor = (record) => {
	const originals = unique(record?.imageSources);
	if (originals.length) return originals;
	const structure = String(record?.chemicalStructureUrl || '').trim();
	return structure ? [structure] : [];
};

const embeddedImageFor = (record, originalUrl) => (Array.isArray(record?.embeddedImages) ? record.embeddedImages : [])
	.find((image) => String(image?.id || '').trim() === String(originalUrl || '').trim()) || null;

const embeddedImageBytesFor = (image) => {
	const encoded = String(image?.data || '').replace(/\s+/g, '');
	if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/u.test(encoded)) throw new Error('Embedded source image is not valid base64.');
	const bytes = Buffer.from(encoded, 'base64');
	if (!bytes.byteLength) throw new Error('Embedded source image is empty.');
	if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('Embedded source image exceeded the 8 MB safety limit.');
	return bytes;
};

const splitStructureCandidates = (value) => {
	const cleaned = String(value || '')
		.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|ug|%)(?:\b|$)/giu, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (!cleaned) return [];
	const parts = splitSubstanceText(cleaned)
		.flatMap((part) => part.split(/\s*\/\s*/u))
		.map((part) => part.trim())
		.filter(Boolean);
	return [...parts, cleaned];
};

const normalizeStructureName = (value) => String(value || '')
	.replace(/\bMDMA[-\s]HCl\b/giu, 'MDMA')
	.replace(/\bLSD\s+tartrate\b/giu, 'LSD')
	.replace(/\bH[eé]ro[iï]ne\b/giu, 'Heroin')
	.replace(/\bPsilocine\b/giu, 'Psilocin')
	.replace(/\bPsilocybine\b/giu, 'Psilocybin')
	.replace(/\bAlim[eé]mazine\b/giu, 'Alimemazine')
	.replace(/\bNEP\b/gu, 'N-ethylpentedrone')
	.replace(/\bChlorpheniramin\b/giu, 'Chlorpheniramine')
	.replace(/\b2[-\s]?Fluoro\s+Descloroketamina\b/giu, '2-Fluorodeschloroketamine')
	.replace(/\bCarbonato\s+c[aá]lcico\b/giu, 'Calcium carbonate')
	.replace(/\bMaltodextrina\b/giu, 'Maltodextrin')
	.replace(/\bFenacetina\b/giu, 'Phenacetin')
	.replace(/\bFenetilamina\b/giu, 'Phenethylamine')
	.replace(/\bMefedrona\b/giu, 'Mephedrone')
	.replace(/\bMetadona\b/giu, 'Methadone')
	.replace(/\bAtorvastatina\b/giu, 'Atorvastatin')
	.replace(/\bBicarbonato\s+s[oó]dico\b/giu, 'Sodium bicarbonate')
	.replace(/\bCode[ií]na\b/giu, 'Codeine')
	.replace(/\bCoca[ií]na\b/giu, 'Cocaine')
	.replace(/\bClorfeniramina\b/giu, 'Chlorpheniramine')
	.replace(/\bLidoca[ií]na\b/giu, 'Lidocaine')
	.replace(/\bMorfina\b/giu, 'Morphine')
	.replace(/\bPsilocibina\b/giu, 'Psilocybin')
	.replace(/\bEfedrina\b/giu, 'Ephedrine')
	.replace(/\bMetilona\b/giu, 'Methylone')
	.replace(/\bMetilfenidato\b/giu, 'Methylphenidate')
	.replace(/\bManitol\b/giu, 'Mannitol')
	.trim();

const structureSubstancesFor = (record) => {
	const candidates = [
		...[
			record?.title,
			record?.detectedText,
			record?.claimedText,
		].filter((value) => /[,;/]/u.test(String(value || ''))),
		record?.structureSubstance,
		record?.doseSubstance,
		...(Array.isArray(record?.sampleDoses) ? record.sampleDoses.map((dose) => dose?.substance) : []),
		...(Array.isArray(record?.detectedSubstances) ? record.detectedSubstances : []),
		record?.title,
		record?.detectedText,
		record?.displaySubstance,
		record?.claimedText,
	]
		.map((value) => String(value || '').replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|ug|µg|%)(?:\b|$)/giu, '').trim())
	return unique(candidates.flatMap(splitStructureCandidates)
		.map((value) => normalizeStructureName(value))
		.filter((value) => value
		&& !/^\d+(?:[.,]\d+)?$/u.test(value)
		&& !/^(?:warning|none|unknown|unknown substance|no active substance|multiple substances|no psychoactive substance|no defined substance|desconocida|no definida|medicamento|excipientes)$/i.test(value)));
};

const structureSubstanceFor = (record) => structureSubstancesFor(record)[0] || '';

const structureFallbackFor = (record) => {
	const substance = structureSubstanceFor(record);
	return substance
		? `https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(substance)}/image`
		: '';
};

const chemicalLookupKey = (value) => String(value || '')
	.replace(/<[^>]*>/g, ' ')
	.replace(/&(?:amp|nbsp);/giu, ' ')
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/[^a-z0-9]+/g, '');

const CHEBI_STRUCTURE_ALIASES = new Map([
	['m-CPP', '1-(3-chlorophenyl)piperazine'],
	['4-MMC', 'mephedrone'],
	['amphetamine sulfate', 'amphetamine sulfate'],
	['9-THC', 'delta-9-tetrahydrocannabinol'],
	['THC', 'delta-9-tetrahydrocannabinol'],
	['TFMPP', '1-(3-(trifluoromethyl)phenyl)piperazine'],
	['DMT', 'N,N-dimethyltryptamine'],
	['cocaine HCL', 'cocaine hydrochloride'],
	['metilona', 'methylone'],
	['clorfeniramina', 'chlorpheniramine'],
	['chlorpheniramin', 'chlorphenamine'],
	['chlorpheniramine', 'chlorphenamine'],
	['manitol', 'D-mannitol'],
	['mannitol', 'D-mannitol'],
	['metadona', 'methadone'],
	['atorvastatina', 'atorvastatin'],
	['bicarbonato sodico', 'sodium hydrogencarbonate'],
	['sodium bicarbonate', 'sodium hydrogencarbonate'],
	['codeina', 'codeine'],
	['lidocaina', 'lidocaine'],
	['morfina', 'morphine'],
	['morphin', 'morphine'],
	['psilocibina', 'psilocybin'],
	['efedrina', 'ephedrine'],
	['metilfenidato', 'methylphenidate hydrochloride'],
	['methylphenidate', 'methylphenidate hydrochloride'],
	['praziquantel', 'praziquantel, (r)-'],
	['lsd tartrate', 'lysergic acid diethylamide'],
	['lsd', 'lysergic acid diethylamide'],
	['buflomedil', '4-(1-pyrrolidinyl)-1-(2,4,6-trimethoxyphenyl)-1-butanone'],
	['tadalafilo', 'tadalafil'],
	['metoclopramida', 'metoclopramide'],
	['modafinilo', 'modafinil'],
	['avanafilo', 'avanafil'],
	['diclofenaco', 'diclofenac'],
	['benzocaina', 'benzocaine'],
	['pantoprazol', 'pantoprazole'],
	['metilsalicilato', 'methyl salicylate'],
	['benzylpiperazine', '1-benzylpiperazine'],
	['clorfeniramina', 'chlorpheniramine maleate'],
	['tramadol', '(R,R)-tramadol'],
	['ghb', '4-hydroxybutyric acid'],
	['cbd', 'cannabidiol'],
	['caffeine', 'caffeine'],
	['paracetamol', 'paracetamol'],
	['procaine', 'procaine'],
	['creatine', 'creatine'],
].map(([alias, target]) => [chemicalLookupKey(alias), target]));

const chebiLookupCache = new Map();

const chebiStructureUrlForName = async (value) => {
	const name = normalizeStructureName(value);
	const key = chemicalLookupKey(name);
	if (!key) return '';
	if (chebiLookupCache.has(key)) return chebiLookupCache.get(key);
	const promise = (async () => {
		const queryName = CHEBI_STRUCTURE_ALIASES.get(key) || name;
		try {
			const response = await fetch(`https://www.ebi.ac.uk/chebi/backend/api/public/es_search/?term=${encodeURIComponent(queryName)}`, {
				headers: { Accept: 'application/json', 'User-Agent': 'Fracton structure importer' },
				signal: AbortSignal.timeout(12_000),
			});
			if (!response.ok) return '';
			const payload = await response.json();
			const results = Array.isArray(payload?.results) ? payload.results : [];
			const queryKey = chemicalLookupKey(queryName);
			const hit = results.find((result) => {
				const source = result?._source || {};
				const structureId = Number(source.default_structure);
				if (!Number.isInteger(structureId) || structureId <= 0) return false;
				return [source.name, source.ascii_name].some((candidate) => chemicalLookupKey(candidate) === queryKey);
			});
			const structureId = Number(hit?._source?.default_structure);
			return Number.isInteger(structureId) && structureId > 0
				? `https://www.ebi.ac.uk/chebi/backend/api/public/structure/${structureId}/`
				: '';
		} catch {
			return '';
		}
	})();
	chebiLookupCache.set(key, promise);
	return promise;
};

const structureUrlsFor = async (record) => {
	if (record?.sourceId === 'druglab') {
		const detectedRecord = {
			...record,
			claimedSubstances: [],
			claimedText: '',
			structureSubstance: '',
			doseSubstance: '',
		};
		return unique([
			...structureSubstancesFor(detectedRecord).flatMap((substance) => [
				`https://cactus.nci.nih.gov/chemical/structure/${encodeURIComponent(substance)}/image`,
				`https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(substance)}/PNG?image_size=500x500`,
			]),
		]);
	}
	const chebiUrls = [];
	for (const substance of structureSubstancesFor(record)) {
		const chebiUrl = await chebiStructureUrlForName(substance);
		if (chebiUrl) chebiUrls.push(chebiUrl);
	}
	return unique([
		...chebiUrls,
		structureFallbackFor(record),
		...unique(record?.imageOriginalSources).filter(isPubChemStructureUrl),
	]);
};

const structureUrlFor = async (record) => {
	const candidates = await structureUrlsFor(record);
	return candidates[0] || '';
};

const existingAssetFor = (existing, originalUrl, sourceAssetId = '') => (Array.isArray(existing?.imageAssets) ? existing.imageAssets : [])
	.find((asset) => asset?.localPath && ((sourceAssetId && asset?.sourceAssetId === sourceAssetId) || asset?.originalUrl === originalUrl));

export const importRecordImages = async (record, existingRecord = null, {
	refreshImages = false,
	imageTimeoutMs = IMAGE_REQUEST_TIMEOUT_MS,
	imageMaxAttempts = 4,
	assetCache = null,
} = {}) => {
	const originals = sourceImagesFor(record);
	if (!originals.length) return { imageAssets: [], imageOriginalUrl: '', imageOriginalSources: [], imageLocalPath: '', imageLocalSources: [], imagesDownloaded: 0 };
	const assets = [];
	let imagesDownloaded = 0;
	for (const [index, originalUrl] of originals.entries()) {
		const embeddedImage = embeddedImageFor(record, originalUrl);
		const embeddedBytes = embeddedImage ? embeddedImageBytesFor(embeddedImage) : null;
		const embeddedHash = embeddedBytes ? hashText(embeddedBytes) : '';
		const sourceAssetId = Array.isArray(record?.imageSourceIds) ? String(record.imageSourceIds[index] || '').trim() : '';
		const previous = existingAssetFor(existingRecord, originalUrl, sourceAssetId);
		const shared = assetCache instanceof Map ? assetCache.get(originalUrl) : null;
		if (!refreshImages && !embeddedHash && shared?.localPath) {
			const sharedFile = path.join(fileURLToPath(new URL('../public/', import.meta.url)), shared.localPath.replace(/^\/+/, '').replaceAll('/', path.sep));
			try {
				await access(sharedFile);
				await ensureCardPreview(sharedFile);
				const reused = { ...shared, originalUrl, ...(sourceAssetId ? { sourceAssetId } : {}), checkedAt: new Date().toISOString() };
				assets.push(reused);
				continue;
			} catch {
				assetCache.delete(originalUrl);
			}
		}
		if (previous?.localPath) {
			const previousFile = path.join(fileURLToPath(new URL('../public/', import.meta.url)), previous.localPath.replace(/^\/+/, '').replaceAll('/', path.sep));
			try {
				await access(previousFile);
				if (!refreshImages && (!embeddedHash || previous.contentHash === embeddedHash)) {
					await ensureCardPreview(previousFile);
					const reused = { ...previous, originalUrl, ...(sourceAssetId ? { sourceAssetId } : {}), checkedAt: new Date().toISOString() };
					assets.push(reused);
					if (assetCache instanceof Map) assetCache.set(originalUrl, reused);
					continue;
				}
			} catch {
				// The metadata survived but the file did not; download it again.
			}
		}
		let bytes = embeddedBytes;
		let contentType = embeddedImage?.contentType || '';
		let etag = '';
		let lastModified = '';
		let finalUrl = '';
		if (!embeddedImage) {
			const fetched = await fetchImageResponse(originalUrl, previous, refreshImages, {
				timeoutMs: imageTimeoutMs,
				maxAttempts: imageMaxAttempts,
			});
			if (fetched.response.status === 304 && previous?.localPath) {
				const reused = { ...previous, originalUrl, ...(sourceAssetId ? { sourceAssetId } : {}), checkedAt: new Date().toISOString() };
				assets.push(reused);
				if (assetCache instanceof Map) assetCache.set(originalUrl, reused);
				continue;
			}
			if (!fetched.response.ok) throw new Error(`Original image returned HTTP ${fetched.response.status}.`);
			contentType = (fetched.response.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
			const contentLength = Number(fetched.response.headers.get('content-length') || 0);
			if (contentLength > MAX_IMAGE_BYTES) throw new Error('Original image exceeded the 8 MB safety limit.');
			bytes = Buffer.from(await fetched.response.arrayBuffer());
			if (!contentType.startsWith('image/')) contentType = imageContentTypeFromBytes(bytes);
			if (!contentType.startsWith('image/')) throw new Error('Original URL did not return an image.');
			etag = fetched.response.headers.get('etag') || '';
			lastModified = fetched.response.headers.get('last-modified') || '';
			finalUrl = fetched.finalUrl;
		}
		if (!bytes || !contentType.startsWith('image/')) throw new Error('Source image did not contain an image payload.');
		if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('Original image exceeded the 8 MB safety limit.');
		const sourceKey = sourceIdentityFor(record);
		const target = assetFilePath(sourceKey, index, originalUrl, imageExtensionFor(new URL(finalUrl || 'https://embedded.invalid/source'), contentType));
		await mkdir(path.dirname(target.filePath), { recursive: true });
		await writeFile(target.filePath, bytes);
		await ensureCardPreview(target.filePath);
		imagesDownloaded += 1;
		const asset = {
			originalUrl,
			...(sourceAssetId ? { sourceAssetId } : {}),
			localPath: target.localPath,
			contentHash: hashText(bytes),
			contentType,
			bytes: bytes.byteLength,
			etag,
			lastModified,
			checkedAt: new Date().toISOString(),
		};
		assets.push(asset);
		if (assetCache instanceof Map) assetCache.set(originalUrl, asset);
	}
	return {
		imageAssets: assets,
		imageOriginalUrl: originals[0] || '',
		imageOriginalSources: originals,
		imageLocalPath: assets[0]?.localPath || '',
		imageLocalSources: assets.map((asset) => asset.localPath),
		imagesDownloaded,
	};
};

const clientRecordFor = (record) => {
	const displayRecord = {
		...record,
		title: canonicalSampleSubstanceLabel(record?.title),
		displaySubstance: canonicalSampleSubstanceLabel(record?.displaySubstance),
	};
	const localSources = unique(displayRecord?.imageLocalSources || (Array.isArray(displayRecord?.imageAssets) ? displayRecord.imageAssets.map((asset) => asset.localPath) : []));
	const { imageAssets: _imageAssets, ...compactRecord } = displayRecord;
	return {
		...compactRecord,
		imageUrl: localSources[0] || '',
		imageSources: localSources,
		imageOriginalUrl: record?.imageOriginalUrl || '',
		imageOriginalSources: unique(record?.imageOriginalSources),
	};
};

// Formatting every record takes seconds, and the web host stops the app after a few idle
// minutes, so the formatted copy is saved next to records.json and reused on the next start.
// It is rebuilt when records.json or the formatting code changes.
const LIVE_SAMPLE_NORMALIZED_PATH = path.join(LIVE_SAMPLE_STORE_DIRECTORY, 'records.normalized.json');
const formatCodeVersion = createHash('sha256')
	.update([
		'../src/lib/sample-record-format.mjs',
		'../src/lib/sample-reported-names.mjs',
		'../src/lib/sample-headlines.mjs',
		'../src/lib/sample-tags.mjs',
		'../src/lib/sample-labels.mjs',
		'../src/lib/live-sample-utils.mjs',
	].map((file) => {
		try {
			return readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
		} catch {
			return file;
		}
	}).join('\n'))
	.digest('hex');

const markNormalized = (records) => {
	for (const record of records) {
		Object.defineProperty(record, '__normalizedLiveRecord', { value: true, enumerable: false });
	}
	return records;
};

const readSavedNormalizedRecords = async (sourceMtimeMs) => {
	try {
		const saved = JSON.parse(await readFile(LIVE_SAMPLE_NORMALIZED_PATH, 'utf8'));
		if (saved?.sourceMtimeMs !== sourceMtimeMs || saved?.formatCodeVersion !== formatCodeVersion || !Array.isArray(saved.records)) return null;
		return markNormalized(saved.records);
	} catch {
		return null;
	}
};

const saveNormalizedRecords = async (sourceMtimeMs, records) => {
	const temporaryPath = `${LIVE_SAMPLE_NORMALIZED_PATH}.tmp-${process.pid}-${Date.now()}`;
	try {
		await writeFile(temporaryPath, JSON.stringify({ sourceMtimeMs, formatCodeVersion, records }), 'utf8');
		await rename(temporaryPath, LIVE_SAMPLE_NORMALIZED_PATH);
	} catch (error) {
		console.warn(`[live-samples] Could not save the formatted records: ${String(error?.message || error)}`);
	} finally {
		await rm(temporaryPath, { force: true }).catch(() => {});
	}
};

let normalizedRecordsLoad = null;
const loadNormalizedRecords = async (modifiedAt) => {
	const saved = modifiedAt ? await readSavedNormalizedRecords(modifiedAt) : null;
	if (saved) return saved;
	const store = await readSampleStore();
	const records = store.records.filter((record) => !record.statisticsOnly).map((record) => {
		// Formatting repairs run on every rebuild, so older records are corrected too.
		const normalized = normalizeLiveRecord(formatSampleRecord(record), '');
		delete normalized.match;
		return normalized;
	});
	if (modifiedAt) await saveNormalizedRecords(modifiedAt, records);
	return markNormalized(records);
};

const readNormalizedRecords = async () => {
	let modifiedAt = 0;
	try {
		modifiedAt = (await stat(LIVE_SAMPLE_RECORDS_PATH)).mtimeMs;
	} catch (error) {
		if (error?.code !== 'ENOENT') throw error;
	}
	if (normalizedRecordsCache && normalizedRecordsCacheMtimeMs === modifiedAt) return normalizedRecordsCache;
	if (normalizedRecordsLoad?.modifiedAt === modifiedAt) return normalizedRecordsLoad.promise;
	const promise = loadNormalizedRecords(modifiedAt).then((records) => {
		if (normalizedRecordsCache) persistedQueryCache.clear();
		normalizedRecordsCache = records;
		normalizedRecordsCacheMtimeMs = modifiedAt;
		return records;
	}).finally(() => {
		if (normalizedRecordsLoad?.promise === promise) normalizedRecordsLoad = null;
	});
	normalizedRecordsLoad = { modifiedAt, promise };
	return promise;
};

// The server warms the record index in the background so it can answer other requests right away;
// the sync awaits it so the formatted copy is written at sync time, not when a visitor arrives.
export const prepareLiveSampleRecords = () => readNormalizedRecords();
// Identifies the loaded formatted records, so derived copies saved elsewhere can be matched to them.
export const liveSampleRecordsVersion = () => `${normalizedRecordsCacheMtimeMs}|${formatCodeVersion}`;
// The same for the records on disk, without loading them.
export const storedLiveSampleRecordsVersion = async () => `${(await stat(LIVE_SAMPLE_RECORDS_PATH)).mtimeMs}|${formatCodeVersion}`;

// One client copy per formatted record, so the gateway can match its saved translations to it.
let clientRecordsByRecord = new WeakMap();
export const liveClientRecordFor = (record) => {
	let clientRecord = clientRecordsByRecord.get(record);
	if (!clientRecord) {
		clientRecord = clientRecordFor(record);
		clientRecordsByRecord.set(record, clientRecord);
	}
	return clientRecord;
};

export const readPersistedLiveRecords = async ({ target = '', requestedSources = [], mode = 'all', query = '', suppliedAliases = [] } = {}) => {
	const records = await readNormalizedRecords();
	const cacheKey = stableJson({
		target: String(target || ''),
		requestedSources: Array.isArray(requestedSources) ? requestedSources.filter(Boolean).sort() : [],
		mode: String(mode || 'all'),
		query: String(query || ''),
		suppliedAliases: Array.isArray(suppliedAliases) ? suppliedAliases.filter(Boolean).sort() : [],
	});
	const cached = persistedQueryCache.get(cacheKey);
	if (cached?.mtimeMs === normalizedRecordsCacheMtimeMs) return cached.records;
	const sourceSet = new Set(Array.isArray(requestedSources) ? requestedSources.filter(Boolean) : []);
	let scoped = records.filter((record) => !sourceSet.size || sourceSet.has(String(record?.sourceId || '')));
	if (mode === 'latest') {
		// The 30 days up to the newest sample, so a new month isn't nearly empty.
		const today = new Date().toISOString().slice(0, 10);
		const newest = scoped
			.map((record) => String(record?.date || '').match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '')
			.filter((date) => date && date <= today)
			.sort()
			.at(-1) || '';
		if (newest) {
			const start = new Date(`${newest}T00:00:00Z`);
			start.setUTCDate(start.getUTCDate() - 30);
			const startDate = start.toISOString().slice(0, 10);
			scoped = scoped.filter((record) => {
				const date = String(record?.date || '').slice(0, 10);
				return date > startDate && date <= today;
			});
		}
	}
	const filtered = filterLiveRecords(scoped, target, mode === 'latest' ? 'all' : mode, query, suppliedAliases);
	const result = sortLiveRecords(filtered.map(liveClientRecordFor));
	persistedQueryCache.set(cacheKey, { mtimeMs: normalizedRecordsCacheMtimeMs, records: result });
	if (persistedQueryCache.size > 16) persistedQueryCache.delete(persistedQueryCache.keys().next().value);
	return result;
};

export const readPersistedLiveRecordBySourceUrl = async (sourceUrl) => {
	const target = String(sourceUrl || '').trim();
	if (!target) return null;
	const store = await readSampleStore();
	const record = store.records.find((item) => String(item?.sourceUrl || '') === target);
	if (!record) return null;
	const normalized = normalizeLiveRecord(formatSampleRecord(record), '');
	delete normalized.match;
	return clientRecordFor(normalized);
};

export const liveSampleStoreSummary = async () => {
	const [store, state] = await Promise.all([readSampleStore(), readSampleState()]);
	let recordsModifiedAt = 0;
	try {
		recordsModifiedAt = (await stat(LIVE_SAMPLE_RECORDS_PATH)).mtimeMs;
	} catch {
		// An empty or first-run store has no records file yet.
	}
	const counts = {};
	for (const record of store.records) counts[record.sourceId] = (counts[record.sourceId] || 0) + 1;
	return {
		schemaVersion: LIVE_SAMPLE_STORE_SCHEMA_VERSION,
		generatedAt: store.generatedAt || '',
		recordsModifiedAt,
		recordCount: store.records.length,
		sourceCounts: counts,
		updatedAt: state.updatedAt || '',
		sources: state.sources,
		runs: state.runs,
	};
};

export const commitImportedSource = async ({ sourceId, records = [], inspected = records.length, failures = [], startedAt = new Date().toISOString(), options = {} } = {}) => withLiveSampleStoreLock(async () => {
	const now = new Date().toISOString();
	const store = await readSampleStore();
	const existingByKey = new Map(store.records.map((record) => [sourceIdentityFor(record), record]));
	const uniqueIncoming = new Map();
	for (const record of records) uniqueIncoming.set(sourceIdentityFor(record), record);
	const result = {
		sourceId,
		inspected,
		newCount: 0,
		updatedCount: 0,
		unchangedCount: 0,
		imagesDownloaded: 0,
		imageFallbacks: 0,
		failures: [...failures],
	};
	const incomingRecords = Array.from(uniqueIncoming.values());
	const skipExisting = Boolean(options.skipExisting);
	const sharedMediaAssets = new Map();
	for (const record of store.records) {
		for (const asset of Array.isArray(record?.imageAssets) ? record.imageAssets : []) {
			if (asset?.originalUrl && asset?.localPath && !sharedMediaAssets.has(asset.originalUrl)) sharedMediaAssets.set(asset.originalUrl, asset);
		}
	}
	const outcomes = [];
	let cursor = 0;
	const consume = async () => {
		while (cursor < incomingRecords.length) {
			const rawRecord = incomingRecords[cursor];
			cursor += 1;
			const rawSourceKey = sourceIdentityFor(rawRecord);
			// A stored sample only changes when the lab has added its photo since.
			const stored = existingByKey.get(rawSourceKey);
			if (skipExisting && stored && (rawRecord.imageType !== 'photo' || stored.imageType === 'photo')) continue;
			const provenance = sampleProvenance(rawRecord);
			if (provenance.republished && (!provenance.upstreamDatasetId || !provenance.upstreamRecordId)) {
				outcomes.push({ sourceKey: sourceIdentityFor(rawRecord), failure: 'Republication has no resolved upstream dataset/record identity.' });
				continue;
			}
			const primary = existingByKey.get(sourceIdentityFor(rawRecord));
			if (provenance.republished && primary && !sampleProvenance(primary).republished) {
				outcomes.push({ sourceKey: sourceIdentityFor(primary), kind: 'unchanged', record: primary });
				continue;
			}
			let normalized = null;
			try {
				normalized = normalizeImportedRecord(rawRecord);
				const sourceKey = sourceIdentityFor(normalized);
				const existing = existingByKey.get(sourceKey);
				const contentHash = contentHashFor(normalized);
				const mediaStateChanged = options.skipImages && normalized.imageImportState !== existing?.imageImportState;
				const pendingMediaImport = !options.skipImages && existing?.imageImportState === 'pending';
				if (existing && existing.contentHash === contentHash && existing.importState === 'complete' && !mediaStateChanged && !pendingMediaImport) {
					outcomes.push({ sourceKey, kind: 'unchanged', record: { ...existing, lastCheckedAt: now } });
					continue;
				}
				const media = normalized.statisticsOnly || options.skipImages ? { imagesDownloaded: 0 } : await importRecordImages(normalized, existing, {
					refreshImages: Boolean(options.refreshImages),
					assetCache: sharedMediaAssets,
				});
				outcomes.push({
					sourceKey,
					kind: existing ? 'updated' : 'new',
					record: {
						...normalized,
						...media,
						...(media?.imageLocalPath ? { imageImportState: 'complete', imageImportError: '' } : {}),
						sourceRecordId: String(normalized.sourceRecordId || '').trim(),
						firstSeenAt: existing?.firstSeenAt || now,
						lastCheckedAt: now,
						contentHash,
						importState: 'complete',
					},
					imagesDownloaded: Number(media?.imagesDownloaded) || 0,
				});
			} catch (error) {
				const originalImageSources = unique(normalized?.imageSources);
				const attemptedSources = sourceImagesFor(normalized);
				const fallbackUrl = normalized ? await structureUrlFor(normalized) : '';
				if (normalized && attemptedSources.length && fallbackUrl && !attemptedSources.includes(fallbackUrl)) {
					try {
						const fallbackRecord = {
							...normalized,
							imageUrl: '',
							imageSources: [],
							imageType: 'chemical-structure',
							chemicalStructureUrl: fallbackUrl,
						};
						const media = await importRecordImages(fallbackRecord, existingByKey.get(sourceIdentityFor(normalized)), {
							refreshImages: false,
							assetCache: sharedMediaAssets,
						});
						outcomes.push({
							sourceKey: sourceIdentityFor(normalized),
							kind: existingByKey.has(sourceIdentityFor(normalized)) ? 'updated' : 'new',
							imageFallback: true,
							imagesDownloaded: Number(media?.imagesDownloaded) || 0,
							record: {
								...fallbackRecord,
								...media,
								...(media?.imageLocalPath ? { imageImportState: 'complete', imageImportError: '' } : {}),
								imageOriginalUrl: originalImageSources[0] || '',
								imageOriginalSources: originalImageSources,
								firstSeenAt: existingByKey.get(sourceIdentityFor(normalized))?.firstSeenAt || now,
								lastCheckedAt: now,
								contentHash: contentHashFor(normalized),
								importState: 'complete',
							},
						});
						continue;
					} catch (fallbackError) {
						const sourceKey = sourceIdentityFor(normalized);
						outcomes.push({
							sourceKey,
							kind: existingByKey.has(sourceKey) ? 'updated' : 'new',
							imageUnavailable: true,
							record: {
								...normalized,
								imageUrl: '',
								imageSources: [],
								imageType: 'none',
								chemicalStructureUrl: '',
								imageOriginalUrl: originalImageSources[0] || normalized.chemicalStructureUrl || '',
								imageOriginalSources: originalImageSources.length ? originalImageSources : (normalized.chemicalStructureUrl ? [normalized.chemicalStructureUrl] : []),
								imageImportState: 'unavailable',
								imageImportError: `${String(error?.message || error)}; chemical-structure fallback failed: ${String(fallbackError?.message || fallbackError)}`,
								firstSeenAt: existingByKey.get(sourceKey)?.firstSeenAt || now,
								lastCheckedAt: now,
								contentHash: contentHashFor(normalized),
								importState: 'complete',
							},
						});
						continue;
					}
				}
				if (normalized && attemptedSources.length && attemptedSources.every((source) => source === normalized.chemicalStructureUrl)) {
					const sourceKey = sourceIdentityFor(normalized);
					outcomes.push({
						sourceKey,
						kind: existingByKey.has(sourceKey) ? 'updated' : 'new',
						imageUnavailable: true,
						record: {
							...normalized,
							imageUrl: '',
							imageSources: [],
							imageType: 'none',
							chemicalStructureUrl: '',
							imageOriginalUrl: normalized.chemicalStructureUrl || '',
							imageOriginalSources: normalized.chemicalStructureUrl ? [normalized.chemicalStructureUrl] : [],
							imageImportState: 'unavailable',
							imageImportError: String(error?.message || error),
							firstSeenAt: existingByKey.get(sourceKey)?.firstSeenAt || now,
							lastCheckedAt: now,
							contentHash: contentHashFor(normalized),
							importState: 'complete',
						},
					});
					continue;
				}
				if (normalized && attemptedSources.length) {
					const sourceKey = sourceIdentityFor(normalized);
					outcomes.push({
						sourceKey,
						kind: existingByKey.has(sourceKey) ? 'updated' : 'new',
						imageUnavailable: true,
						record: {
							...normalized,
							imageUrl: '',
							imageSources: [],
							imageType: 'none',
							chemicalStructureUrl: '',
							imageOriginalUrl: originalImageSources[0] || normalized.chemicalStructureUrl || attemptedSources[0] || '',
							imageOriginalSources: originalImageSources.length ? originalImageSources : attemptedSources,
							imageImportState: 'unavailable',
							imageImportError: String(error?.message || error),
							firstSeenAt: existingByKey.get(sourceKey)?.firstSeenAt || now,
							lastCheckedAt: now,
							contentHash: contentHashFor(normalized),
							importState: 'complete',
						},
					});
					continue;
				}
				outcomes.push({ sourceKey: sourceIdentityFor(rawRecord), failure: String(error?.message || error) });
			}
		}
	};
	const imageImportConcurrency = sourceId === 'saferparty' ? 2 : IMAGE_IMPORT_CONCURRENCY;
	await Promise.all(Array.from({ length: Math.min(imageImportConcurrency, incomingRecords.length) }, consume));
	for (const outcome of outcomes) {
		if (outcome.failure) {
			result.failures.push({ sourceId, sourceKey: outcome.sourceKey, message: outcome.failure });
			continue;
		}
		existingByKey.set(outcome.sourceKey, outcome.record);
		if (outcome.kind === 'unchanged') result.unchangedCount += 1;
		else if (outcome.kind === 'updated') result.updatedCount += 1;
		else result.newCount += 1;
		result.imagesDownloaded += outcome.imagesDownloaded || 0;
		if (outcome.imageFallback || outcome.imageUnavailable) result.imageFallbacks += 1;
	}
	const recordsBySource = new Set();
	for (const [key, record] of existingByKey) {
		if (String(record?.sourceId || '') === sourceId) recordsBySource.add(key);
	}
	const nextRecords = mergePersistedSampleRecords(store.records, Array.from(existingByKey.values()));
	const sourceState = {
		...(store.sources?.[sourceId] || {}),
		lastSyncAt: now,
		lastStartedAt: startedAt,
		inspected: result.inspected,
		newCount: result.newCount,
		updatedCount: result.updatedCount,
		unchangedCount: result.unchangedCount,
		imagesDownloaded: result.imagesDownloaded,
		imageFallbacks: result.imageFallbacks,
		failureCount: result.failures.length,
		storedCount: recordsBySource.size,
		options: {
			refreshImages: Boolean(options.refreshImages),
			mode: options.mode || 'full',
			cutoffDate: options.cutoffDate || '',
		},
	};
	const run = {
		startedAt,
		completedAt: now,
		sources: [sourceId],
		entriesInspected: result.inspected,
		newCount: result.newCount,
		updatedCount: result.updatedCount,
		unchangedCount: result.unchangedCount,
		imagesDownloaded: result.imagesDownloaded,
		imageFallbacks: result.imageFallbacks,
		failures: result.failures,
	};
	const nextStore = {
		...store,
		schemaVersion: LIVE_SAMPLE_STORE_SCHEMA_VERSION,
		generatedAt: now,
		records: nextRecords,
		sources: { ...store.sources, [sourceId]: sourceState },
		runs: [run, ...(Array.isArray(store.runs) ? store.runs : [])].slice(0, 25),
	};
	await writeJsonAtomic(LIVE_SAMPLE_RECORDS_PATH, nextStore);
	const state = await readSampleState();
	await writeJsonAtomic(LIVE_SAMPLE_STATE_PATH, {
		...state,
		updatedAt: now,
		sources: { ...state.sources, [sourceId]: sourceState },
		runs: [run, ...(Array.isArray(state.runs) ? state.runs : [])].slice(0, 25),
	});
	return result;
});

const saferpartyFullImageSourcesFor = (record) => {
	const candidates = [
		...(Array.isArray(record?.imageOriginalSources) ? record.imageOriginalSources : []),
		...(Array.isArray(record?.imageSources) ? record.imageSources : []),
		...(Array.isArray(record?.imageAssets) ? record.imageAssets.map((asset) => asset?.originalUrl) : []),
	];
	return unique(candidates.map((value) => {
		if (isSaferpartyImageUrl(value)) return value;
		return saferpartyFullImageUrlFromLegacyId(value);
	}).filter(Boolean));
};

/**
 * Migrate persisted Saferparty Dataverse thumbnails to the original images.
 * The source IDs are retained only as a migration input; stored records use
 * the real full-image URLs and the same shared local-media schema as every
 * other source.
 */
export const upgradeSaferpartyImageMedia = async () => withLiveSampleStoreLock(async () => {
	const now = new Date().toISOString();
	const store = await readSampleStore();
	const candidates = store.records
		.filter((record) => record?.sourceId === 'saferparty')
		.map((record) => ({ record, imageSources: saferpartyFullImageSourcesFor(record) }))
		.filter(({ imageSources }) => imageSources.length);
	const failures = [];
	const updates = new Map();
	let imagesDownloaded = 0;
	let upgradedRecords = 0;
	let cursor = 0;
	const consume = async () => {
		while (cursor < candidates.length) {
			const candidate = candidates[cursor];
			cursor += 1;
			const { record, imageSources } = candidate;
			try {
				const media = await importRecordImages({
					...record,
					imageUrl: imageSources[0],
					imageSources,
					imageOriginalUrl: imageSources[0],
					imageOriginalSources: imageSources,
				}, record, { refreshImages: false, imageTimeoutMs: IMAGE_REQUEST_TIMEOUT_MS, imageMaxAttempts: 4 });
				const migrated = {
					...record,
					...media,
					imageUrl: media.imageLocalPath || '',
					imageSources: media.imageLocalSources || [],
					imageOriginalUrl: media.imageOriginalUrl || imageSources[0],
					imageOriginalSources: media.imageOriginalSources || imageSources,
					imageType: 'photo',
					imageImportState: 'complete',
					imageImportError: '',
					lastCheckedAt: now,
					contentHash: contentHashFor({ ...record, imageOriginalSources: imageSources, imageSources }),
					importState: 'complete',
				};
				updates.set(sourceIdentityFor(record), migrated);
				imagesDownloaded += Number(media.imagesDownloaded) || 0;
				upgradedRecords += 1;
			} catch (error) {
				failures.push({ sourceId: 'saferparty', sourceKey: sourceIdentityFor(record), message: String(error?.message || error) });
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(2, candidates.length) }, consume));
	const nextRecords = store.records.map((record) => updates.get(sourceIdentityFor(record)) || record);
	const sourceState = {
		...(store.sources?.saferparty || {}),
		lastMediaUpgradeAt: now,
		mediaUpgraded: upgradedRecords,
		mediaUpgradeFailureCount: failures.length,
	};
	const run = {
		startedAt: now,
		completedAt: new Date().toISOString(),
		type: 'saferparty-image-upgrade',
		entriesInspected: candidates.length,
		newCount: 0,
		updatedCount: upgradedRecords,
		unchangedCount: candidates.length - upgradedRecords - failures.length,
		imagesDownloaded,
		imageFallbacks: 0,
		failures,
	};
	await writeJsonAtomic(LIVE_SAMPLE_RECORDS_PATH, {
		...store,
		generatedAt: now,
		records: nextRecords,
		sources: { ...store.sources, saferparty: sourceState },
		runs: [run, ...(Array.isArray(store.runs) ? store.runs : [])].slice(0, 25),
	});
	const state = await readSampleState();
	await writeJsonAtomic(LIVE_SAMPLE_STATE_PATH, {
		...state,
		updatedAt: now,
		sources: { ...state.sources, saferparty: sourceState },
		runs: [run, ...(Array.isArray(state.runs) ? state.runs : [])].slice(0, 25),
	});
	return { inspected: candidates.length, upgradedRecords, imagesDownloaded, failures };
});

const isPubChemStructureUrl = (value) => {
	try {
		const url = new URL(String(value || ''));
		return url.protocol === 'https:'
			&& url.hostname.toLowerCase() === 'pubchem.ncbi.nlm.nih.gov'
			&& /^\/rest\/pug\/compound\/name\/[^/]+\/PNG$/i.test(url.pathname);
	} catch {
		return false;
	}
};

const repairStructureUrlsFor = async (record) => structureUrlsFor(record);

const isChebiStructureUrl = (value) => {
	try {
		const url = new URL(String(value || ''));
		return url.protocol === 'https:'
			&& url.hostname.toLowerCase() === 'www.ebi.ac.uk'
			&& /^\/chebi\/backend\/api\/public\/structure\/\d+\/?$/i.test(url.pathname);
	} catch {
		return false;
	}
};

const persistedStructureOriginalUrl = (record) => {
	const asset = Array.isArray(record?.imageAssets)
		? record.imageAssets.find((item) => item?.originalUrl)
		: null;
	return String(asset?.originalUrl || record?.chemicalStructureUrl || record?.imageOriginalUrl || '').trim();
};

/**
 * Replace older low-resolution structure fallbacks with the exact ChEBI SVG
 * when that structure can now be resolved. Existing local files are left in
 * place for recoverability; records simply point at the sharper local asset.
 */
export const upgradeChemicalStructureMedia = async ({ sourceIds = [], maxRecords = 0 } = {}) => withLiveSampleStoreLock(async () => {
	const now = new Date().toISOString();
	const store = await readSampleStore();
	const sourceSet = new Set(Array.isArray(sourceIds) ? sourceIds.filter(Boolean) : []);
	const candidates = store.records
		.filter((record) => record?.imageType === 'chemical-structure')
		.filter((record) => Array.isArray(record?.imageLocalSources) && record.imageLocalSources.length)
		.filter((record) => !sourceSet.size || sourceSet.has(String(record?.sourceId || '')))
		.filter((record) => !isChebiStructureUrl(persistedStructureOriginalUrl(record)))
		.slice(0, Math.max(0, Number(maxRecords) || Number.MAX_SAFE_INTEGER));
	const structureLabelForReuse = (record) => {
		const value = String(record?.structureSubstance || '').trim();
		if (value && !/^https?:\/\//i.test(value)) return value;
		try {
			const url = new URL(persistedStructureOriginalUrl(record));
			const parts = url.pathname.split('/').filter(Boolean);
			return parts.length > 2 ? decodeURIComponent(parts[parts.length - 2]) : '';
		} catch {
			return '';
		}
	};
	const reusablePubChemAssets = new Map();
	for (const record of store.records) {
		if (record?.imageType !== 'chemical-structure') continue;
		const asset = Array.isArray(record.imageAssets)
			? record.imageAssets.find((item) => item?.localPath && isPubChemStructureUrl(item.originalUrl))
			: null;
		if (!asset) continue;
		const key = chemicalLookupKey(structureLabelForReuse(record));
		if (key && !reusablePubChemAssets.has(key)) reusablePubChemAssets.set(key, asset);
	}
	const currentGroups = new Map();
	for (const record of candidates) {
		const currentUrl = persistedStructureOriginalUrl(record);
		if (!currentUrl) continue;
		if (!currentGroups.has(currentUrl)) currentGroups.set(currentUrl, []);
		currentGroups.get(currentUrl).push(record);
	}
	const failures = [];
	const upgradeGroups = new Map();
	for (const [currentUrl, records] of currentGroups) {
		const structureUrls = await repairStructureUrlsFor(records[0]);
		const structureUrl = structureUrls.find(isChebiStructureUrl) || '';
		const reusableAsset = structureUrl
			? null
			: reusablePubChemAssets.get(chemicalLookupKey(structureLabelForReuse(records[0]))) || null;
		if (!structureUrl && !reusableAsset) {
			failures.push({ sourceId: records[0].sourceId, sourceKey: currentUrl, message: 'No exact ChEBI structure was available for upgrade.' });
			continue;
		}
		const groupKey = structureUrl ? `chebi:${structureUrl}` : `pubchem:${reusableAsset.localPath}`;
		if (!upgradeGroups.has(groupKey)) upgradeGroups.set(groupKey, { records: [], currentUrls: [], structureUrl, reusableAsset });
		const group = upgradeGroups.get(groupKey);
		group.records.push(...records);
		group.currentUrls.push(currentUrl);
	}

	const updates = new Map();
	let imagesDownloaded = 0;
	let upgradedRecords = 0;
	const work = Array.from(upgradeGroups.entries());
	let cursor = 0;
	const consume = async () => {
		while (cursor < work.length) {
			const [_groupKey, group] = work[cursor];
			cursor += 1;
			const seed = group.records[0];
			try {
				if (group.reusableAsset) {
					for (const record of group.records) {
						updates.set(sourceIdentityFor(record), {
							...record,
							imageAssets: [group.reusableAsset],
							imageUrl: group.reusableAsset.localPath,
							imageLocalPath: group.reusableAsset.localPath,
							imageLocalSources: [group.reusableAsset.localPath],
							imageSources: [group.reusableAsset.localPath],
							imageOriginalUrl: group.reusableAsset.originalUrl,
							imageOriginalSources: [group.reusableAsset.originalUrl],
							imageType: 'chemical-structure',
							chemicalStructureUrl: group.reusableAsset.originalUrl,
							imageImportState: 'complete',
							imageImportError: '',
							lastCheckedAt: now,
							importState: 'complete',
						});
						upgradedRecords += 1;
					}
					continue;
				}
				const structureUrl = group.structureUrl;
				const media = await importRecordImages({
					...seed,
					imageUrl: '',
					imageSources: [],
					imageOriginalUrl: '',
					imageOriginalSources: [],
					imageType: 'chemical-structure',
					chemicalStructureUrl: structureUrl,
				}, null, {
					refreshImages: false,
					imageTimeoutMs: 10_000,
					imageMaxAttempts: 2,
				});
				imagesDownloaded += Number(media?.imagesDownloaded) || 0;
				for (const record of group.records) {
					updates.set(sourceIdentityFor(record), {
						...record,
						...media,
						imageUrl: media.imageLocalPath || '',
						imageSources: media.imageLocalSources || [],
						imageOriginalUrl: structureUrl,
						imageOriginalSources: [structureUrl],
						imageType: 'chemical-structure',
						chemicalStructureUrl: structureUrl,
						imageImportState: 'complete',
						imageImportError: '',
						lastCheckedAt: now,
						importState: 'complete',
					});
					upgradedRecords += 1;
				}
			} catch (error) {
				for (const record of group.records) failures.push({ sourceId: record.sourceId, sourceKey: sourceIdentityFor(record), message: String(error?.message || error) });
			}
		}
	};
	await Promise.all(Array.from({ length: Math.min(4, work.length) }, consume));
	const nextRecords = store.records.map((record) => updates.get(sourceIdentityFor(record)) || record);
	const sourceIdsTouched = Array.from(new Set(candidates.map((record) => String(record?.sourceId || '')).filter(Boolean)));
	const nextSources = { ...store.sources };
	for (const sourceId of sourceIdsTouched) {
		nextSources[sourceId] = {
			...(nextSources[sourceId] || {}),
			lastStructureUpgradeAt: now,
			structureUpgraded: nextRecords.filter((record) => record.sourceId === sourceId && isChebiStructureUrl(persistedStructureOriginalUrl(record))).length,
		};
	}
	const run = {
		startedAt: now,
		completedAt: new Date().toISOString(),
		type: 'structure-upgrade',
		entriesInspected: candidates.length,
		newCount: 0,
		updatedCount: upgradedRecords,
		unchangedCount: candidates.length - upgradedRecords,
		imagesDownloaded,
		imageFallbacks: 0,
		failures,
	};
	await writeJsonAtomic(LIVE_SAMPLE_RECORDS_PATH, {
		...store,
		generatedAt: now,
		records: nextRecords,
		sources: nextSources,
		runs: [run, ...(Array.isArray(store.runs) ? store.runs : [])].slice(0, 25),
	});
	const state = await readSampleState();
	await writeJsonAtomic(LIVE_SAMPLE_STATE_PATH, {
		...state,
		updatedAt: now,
		sources: { ...state.sources, ...nextSources },
		runs: [run, ...(Array.isArray(state.runs) ? state.runs : [])].slice(0, 25),
	});
	return { inspected: candidates.length, groups: upgradeGroups.size, upgradedRecords, imagesDownloaded, failures };
});

const sourceOriginalImageSourcesFor = (record) => unique([
	...(Array.isArray(record?.imageOriginalSources) ? record.imageOriginalSources : []),
	record?.imageOriginalUrl,
].map((value) => String(value || '').trim()).filter((value) => {
	if (!value || value === String(record?.chemicalStructureUrl || '').trim()) return false;
	if (isChebiStructureUrl(value) || isPubChemStructureUrl(value)) return false;
	return !/https?:\/\/(?:www\.)?cactus\.nci\.nih\.gov\/chemical\/structure\//iu.test(value);
}));

/**
 * Retry persisted records whose source visual and first structure attempt were
 * unavailable. Retry the recorded source visual first, then use a chemical
 * structure only when the source visual still cannot be imported. This does
 * not crawl any publisher; it only repairs local media from already-recorded
 * source or structure identities.
 */
export const repairUnavailableMedia = async ({ sourceIds = [], maxRecords = 0 } = {}) => withLiveSampleStoreLock(async () => {
	const now = new Date().toISOString();
	const store = await readSampleStore();
	const sourceSet = new Set(Array.isArray(sourceIds) ? sourceIds.filter(Boolean) : []);
	const candidates = store.records
		.filter((record) => record?.imageImportState === 'unavailable' && !(Array.isArray(record?.imageLocalSources) && record.imageLocalSources.length))
		.filter((record) => !sourceSet.size || sourceSet.has(String(record?.sourceId || '')))
		.slice(0, Math.max(0, Number(maxRecords) || Number.MAX_SAFE_INTEGER));
	const reusableStructureAssets = new Map();
	for (const record of store.records) {
		if (record?.sourceId === 'druglab') continue;
		if (record?.imageType !== 'chemical-structure' || !(Array.isArray(record?.imageLocalSources) && record.imageLocalSources.length)) continue;
		const asset = Array.isArray(record.imageAssets)
			? record.imageAssets.find((item) => item?.localPath && item?.originalUrl)
			: null;
		if (!asset) continue;
		for (const substance of structureSubstancesFor(record)) {
			const key = chemicalLookupKey(substance);
			if (key && !reusableStructureAssets.has(key)) reusableStructureAssets.set(key, asset);
		}
	}
	const groups = new Map();
	const failures = [];
	for (const record of candidates) {
		const structureUrls = await repairStructureUrlsFor(record);
		const sourceImageSources = sourceOriginalImageSourcesFor(record);
		const reusableAsset = record?.sourceId === 'druglab'
			? null
			: structureSubstancesFor(record)
				.map((substance) => reusableStructureAssets.get(chemicalLookupKey(substance)))
				.find(Boolean) || null;
		if (!structureUrls.length && !reusableAsset && !sourceImageSources.length) {
			failures.push({ sourceId: record.sourceId, sourceKey: sourceIdentityFor(record), message: 'No usable chemical-structure identity was available.' });
			continue;
		}
		const primaryUrl = sourceImageSources[0]
			? `source:${sourceImageSources[0]}`
			: reusableAsset ? `local:${reusableAsset.localPath}` : structureUrls[0];
		if (!groups.has(primaryUrl)) groups.set(primaryUrl, { records: [], sourceRecords: [], structureUrls: [], reusableAsset });
		const group = groups.get(primaryUrl);
		group.records.push(record);
		group.sourceRecords.push({ record, imageSources: sourceImageSources });
		group.structureUrls = unique([...group.structureUrls, ...structureUrls]);
	}
	const updates = new Map();
	let imagesDownloaded = 0;
	let repairedRecords = 0;
	const work = Array.from(groups.entries());
	let cursor = 0;
	const consume = async () => {
		while (cursor < work.length) {
			const [_primaryUrl, group] = work[cursor];
			cursor += 1;
			const records = group.records;
			const sourceRepairedKeys = new Set();
			for (const sourceRecord of group.sourceRecords || []) {
				if (!sourceRecord.imageSources.length) continue;
				let sourceError = null;
				for (const originalUrl of sourceRecord.imageSources) {
					try {
						const sourceMedia = await importRecordImages({
							...sourceRecord.record,
							imageUrl: originalUrl,
							imageSources: [originalUrl],
							imageType: 'photo',
							imageOriginalUrl: originalUrl,
							imageOriginalSources: [originalUrl],
						}, sourceRecord.record, {
							refreshImages: false,
							imageTimeoutMs: IMAGE_REQUEST_TIMEOUT_MS,
							imageMaxAttempts: 6,
						});
						if (!sourceMedia.imageLocalPath) throw new Error('Source image did not produce a local asset.');
						const sourceKey = sourceIdentityFor(sourceRecord.record);
						updates.set(sourceKey, {
							...sourceRecord.record,
							...sourceMedia,
							imageUrl: sourceMedia.imageLocalPath,
							imageSources: sourceMedia.imageLocalSources || [],
							imageType: 'photo',
							chemicalStructureUrl: '',
							imageOriginalUrl: sourceMedia.imageOriginalUrl || originalUrl,
							imageOriginalSources: sourceMedia.imageOriginalSources || [originalUrl],
							imageImportState: 'complete',
							imageImportError: '',
							lastCheckedAt: now,
							importState: 'complete',
						});
						imagesDownloaded += Number(sourceMedia.imagesDownloaded) || 0;
						repairedRecords += 1;
						sourceRepairedKeys.add(sourceKey);
						break;
					} catch (error) {
						sourceError = error;
					}
				}
				if (!sourceRepairedKeys.has(sourceIdentityFor(sourceRecord.record))) {
					sourceRecord.error = sourceError;
				}
			}
			const recordsForStructure = records.filter((record) => !sourceRepairedKeys.has(sourceIdentityFor(record)));
			if (!recordsForStructure.length) continue;
			const seed = recordsForStructure[0];
			let media = null;
			let structureUrl = '';
			let lastError = null;
			try {
				if (!group.reusableAsset && !group.structureUrls.length) {
					throw group.sourceRecords.find((sourceRecord) => !sourceRepairedKeys.has(sourceIdentityFor(sourceRecord.record)))?.error
						|| new Error('All recorded source images failed.');
				}
				if (group.reusableAsset) {
					media = {
						imageAssets: [group.reusableAsset],
						imageOriginalUrl: group.reusableAsset.originalUrl,
						imageOriginalSources: [group.reusableAsset.originalUrl],
						imageLocalPath: group.reusableAsset.localPath,
						imageLocalSources: [group.reusableAsset.localPath],
						imagesDownloaded: 0,
					};
					structureUrl = group.reusableAsset.originalUrl;
				} else {
					for (const candidateUrl of group.structureUrls) {
						try {
							media = await importRecordImages({
								...seed,
								imageUrl: '',
								imageSources: [],
								imageType: 'chemical-structure',
								chemicalStructureUrl: candidateUrl,
							}, null, {
								refreshImages: false,
								imageTimeoutMs: 10_000,
								imageMaxAttempts: 2,
							});
							structureUrl = candidateUrl;
							break;
						} catch (error) {
							lastError = error;
						}
					}
				}
				if (!media) throw lastError || new Error('All chemical-structure sources failed.');
				imagesDownloaded += Number(media?.imagesDownloaded) || 0;
				for (const record of recordsForStructure) {
					const sourceKey = sourceIdentityFor(record);
					const originalSources = unique([...(record.imageOriginalSources || []), structureUrl]);
					updates.set(sourceKey, {
						...record,
						...media,
						imageUrl: media.imageLocalPath || '',
						imageSources: media.imageLocalSources || [],
						imageType: 'chemical-structure',
						chemicalStructureUrl: structureUrl,
						imageOriginalUrl: record.imageOriginalUrl || originalSources[0] || structureUrl,
						imageOriginalSources: originalSources,
						imageImportState: 'complete',
						imageImportError: '',
						lastCheckedAt: now,
						importState: 'complete',
					});
					repairedRecords += 1;
				}
			} catch (error) {
				for (const record of recordsForStructure) failures.push({ sourceId: record.sourceId, sourceKey: sourceIdentityFor(record), message: String(error?.message || error) });
			}
		}
	};
	const repairConcurrency = sourceSet.size === 1 && sourceSet.has('saferparty') ? 2 : 6;
	await Promise.all(Array.from({ length: Math.min(repairConcurrency, work.length) }, consume));
	const nextRecords = store.records.map((record) => updates.get(sourceIdentityFor(record)) || record);
	const sourceIdsTouched = Array.from(new Set(candidates.map((record) => String(record?.sourceId || '')).filter(Boolean)));
	const nextSources = { ...store.sources };
	for (const sourceId of sourceIdsTouched) {
		nextSources[sourceId] = {
			...(nextSources[sourceId] || {}),
			lastMediaRepairAt: now,
			mediaRepaired: sourceIdsTouched.includes(sourceId) ? nextRecords.filter((record) => record.sourceId === sourceId && record.imageImportState === 'complete' && record.imageType === 'chemical-structure').length : 0,
			mediaRepairFailureCount: failures.filter((failure) => failure.sourceId === sourceId).length,
		};
	}
	const run = {
		startedAt: now,
		completedAt: new Date().toISOString(),
		type: 'media-repair',
		entriesInspected: candidates.length,
		newCount: 0,
		updatedCount: repairedRecords,
		unchangedCount: 0,
		imagesDownloaded,
		imageFallbacks: repairedRecords,
		failures,
	};
	await writeJsonAtomic(LIVE_SAMPLE_RECORDS_PATH, {
		...store,
		generatedAt: now,
		records: nextRecords,
		sources: nextSources,
		runs: [run, ...(Array.isArray(store.runs) ? store.runs : [])].slice(0, 25),
	});
	const state = await readSampleState();
	await writeJsonAtomic(LIVE_SAMPLE_STATE_PATH, {
		...state,
		updatedAt: now,
		sources: { ...state.sources, ...nextSources },
		runs: [run, ...(Array.isArray(state.runs) ? state.runs : [])].slice(0, 25),
	});
	return { inspected: candidates.length, groups: groups.size, repairedRecords, imagesDownloaded, failures };
});

export const resetLiveSampleStore = async () => withLiveSampleStoreLock(async () => {
	await writeJsonAtomic(LIVE_SAMPLE_RECORDS_PATH, emptyStore());
	await writeJsonAtomic(LIVE_SAMPLE_STATE_PATH, emptyState());
	});
