// Resolve substance names to SMILES and basic chemical identifiers from
// PubChem. The page renderer consumes the bundled SMILES and draws an inline
// SVG locally; it does not request or store structure images.
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadReferenceDataset } from './lib/reference-dataset.mjs';

const projectRoot = process.cwd();
const outputPath = path.join(projectRoot, 'src', 'generated', 'chemical-structures.json');
const PUBCHEM_ENDPOINT = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name';
const PUBCHEM_HOME = 'https://pubchem.ncbi.nlm.nih.gov/';
const WORKER_COUNT = Math.max(1, Math.min(4, Number(process.env.STRUCTURE_WORKERS || 4)));
const REQUEST_INTERVAL_MS = Math.max(150, Number(process.env.STRUCTURE_REQUEST_INTERVAL_MS || 220));
const MAX_RETRIES = 3;

const broadSubstanceSlugs = new Set([
	'alcohol',
	'alkyl-nitrites',
	'cannabis',
	'kratom',
	'psilocybin-mushrooms',
	'salvia',
	'synthetic-cannabinoids',
]);

// Short names that PubChem resolves to an unrelated compound (LSA is saccharin there,
// PCE is tetrachloroethylene); these are looked up by their full name instead.
const pubChemQueryOverrides = {
	lsa: 'Ergine',
	pce: 'Eticyclidine',
	met: 'N-Methyl-N-ethyltryptamine',
	nep: 'N-Ethylpentedrone',
	doc: '2,5-Dimethoxy-4-chloroamphetamine',
};

const text = (value) => value == null ? '' : String(value).trim();

const slugify = (value) => text(value)
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/&/g, ' and ')
	.replace(/\+/g, ' plus ')
	.replace(/[^a-z0-9]+/g, '-')
	.replace(/^-+|-+$/g, '');

const unique = (values) => Array.from(new Set(values.map(text).filter(Boolean)));

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

let nextRequestAt = 0;
async function waitForRequestSlot() {
	const now = Date.now();
	const wait = Math.max(0, nextRequestAt - now);
	nextRequestAt = Math.max(now, nextRequestAt) + REQUEST_INTERVAL_MS;
	if (wait > 0) await sleep(wait);
}

function substanceCandidates(entry) {
	if (pubChemQueryOverrides[entry?.slug]) return [pubChemQueryOverrides[entry.slug]];
	return unique([
		entry?.name,
		...(Array.isArray(entry?.commonNames) ? entry.commonNames : []),
	]);
}

function mergeSubstances(referenceData) {
	const merged = new Map();
	for (const source of ['psychonautwiki', 'tripsit']) {
		const entries = Array.isArray(referenceData.sources?.[source]?.substances)
			? referenceData.sources[source].substances
			: [];
		for (const entry of entries) {
			const slug = text(entry?.slug) || slugify(entry?.name);
			if (!slug) continue;
			const previous = merged.get(slug);
			merged.set(slug, {
				slug,
				name: previous?.name || text(entry?.name) || slug,
				commonNames: unique([
					...(previous?.commonNames || []),
					...(Array.isArray(entry?.commonNames) ? entry.commonNames : []),
				]),
			});
		}
	}
	return Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name));
}

async function fetchProperties(candidate) {
	const url = `${PUBCHEM_ENDPOINT}/${encodeURIComponent(candidate)}/property/SMILES,MolecularFormula,MolecularWeight/JSON`;
	for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
		await waitForRequestSlot();
		try {
			const response = await fetch(url, {
				headers: {
					Accept: 'application/json',
					'User-Agent': 'fracton.me chemical structure sync (+https://fracton.me)',
				},
			});
			if (response.status === 404) return null;
			if (response.status === 429 || response.status >= 500) {
				if (attempt < MAX_RETRIES) {
					await sleep(500 * (attempt + 1));
					continue;
				}
				return null;
			}
			if (!response.ok) return null;
			const payload = await response.json();
			const properties = payload?.PropertyTable?.Properties?.[0];
			const smiles = text(properties?.SMILES || properties?.ConnectivitySMILES);
			if (!smiles) return null;
			return {
				cid: Number.isInteger(properties?.CID) ? properties.CID : null,
				smiles,
				formula: text(properties?.MolecularFormula) || null,
				molecularWeight: text(properties?.MolecularWeight) || null,
			};
		} catch {
			if (attempt >= MAX_RETRIES) return null;
			await sleep(500 * (attempt + 1));
		}
	}
	return null;
}

const referenceData = await loadReferenceDataset(projectRoot);
const substances = mergeSubstances(referenceData);
const results = [];
const unavailable = [];
let nextIndex = 0;

async function worker() {
	while (nextIndex < substances.length) {
		const entry = substances[nextIndex];
		nextIndex += 1;
		if (broadSubstanceSlugs.has(entry.slug)) {
			unavailable.push({ slug: entry.slug, name: entry.name, reason: 'broad or multi-compound substance' });
			continue;
		}
		let resolved = null;
		let query = '';
		for (const candidate of substanceCandidates(entry)) {
			resolved = await fetchProperties(candidate);
			if (resolved) {
				query = candidate;
				break;
			}
		}
		if (!resolved) {
			unavailable.push({ slug: entry.slug, name: entry.name, reason: 'no PubChem SMILES match' });
			continue;
		}
		results.push({
			slug: entry.slug,
			name: entry.name,
			query,
			...resolved,
			sourceUrl: resolved.cid ? `${PUBCHEM_HOME}compound/${resolved.cid}` : PUBCHEM_HOME,
		});
		console.log(`[sync-chemical-structures] ${results.length}/${substances.length}: ${entry.name}`);
	}
}

await Promise.all(Array.from({ length: WORKER_COUNT }, () => worker()));

const output = {
	schemaVersion: 1,
	source: 'pubchem',
	attribution: 'SMILES and basic chemical identifiers resolved from PubChem for local structure rendering.',
	fetchedAt: new Date().toISOString(),
	entries: results.sort((a, b) => a.name.localeCompare(b.name)),
	unavailable: unavailable.sort((a, b) => a.name.localeCompare(b.name)),
};

await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
console.log(`[sync-chemical-structures] wrote ${results.length} SMILES records; ${unavailable.length} pages have no single-molecule structure`);
