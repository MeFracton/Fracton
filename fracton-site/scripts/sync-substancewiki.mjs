import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeSubstanceWikiProfile } from '../src/lib/substancewiki-profile.mjs';
import { writeReferenceSource } from './lib/reference-dataset.mjs';

const args = process.argv.slice(2);
const localDirectory = args.includes('--from-directory') ? args[args.indexOf('--from-directory') + 1] : '';
if (args.includes('--from-directory') && (!localDirectory || localDirectory.startsWith('--'))) throw new Error('--from-directory requires a snapshot directory.');
const apiBase = (process.env.SUBSTANCEWIKI_API_BASE || 'https://substance.wiki/api').replace(/\/$/, '');
const request = async (url) => {
	const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'curl/8.0 Fracton (+https://fracton.me)' }, signal: AbortSignal.timeout(60000) });
	if (!response.ok) throw new Error(`SubstanceWiki returned HTTP ${response.status}: ${url}`);
	return Buffer.from(await response.arrayBuffer());
};
const readOrFetch = (name, url) => localDirectory ? readFile(path.join(localDirectory, `${name}.json`)) : request(url);

const openapi = JSON.parse(await readOrFetch('openapi', `${apiBase}/openapi.json`));
const manifest = JSON.parse(await readOrFetch('manifest', `${apiBase}/data/manifest`));
if (!openapi.paths?.['/data/bootstrap'] || !openapi.paths?.['/data/releases/{releaseId}/{dataset}']) throw new Error('The SubstanceWiki public contract does not offer release snapshots.');
const dataset = manifest.release?.datasets?.bootstrap;
if (!manifest.release?.id || !dataset?.sha256 || !dataset?.url) throw new Error('SubstanceWiki publication manifest is incomplete.');
const releaseUrl = new URL(dataset.url, apiBase);
if (releaseUrl.origin !== new URL(apiBase).origin) throw new Error('The SubstanceWiki release URL points to another host.');
const raw = await readOrFetch('bootstrap', releaseUrl.href);
const sha256 = createHash('sha256').update(raw).digest('hex');
if (sha256 !== dataset.sha256 || raw.length !== dataset.bytes) throw new Error('SubstanceWiki bootstrap failed SHA-256 or byte-count verification.');
const profiles = JSON.parse(raw).drugs;
if (!Array.isArray(profiles) || profiles.length < 100) throw new Error('SubstanceWiki bootstrap is incomplete; the existing snapshot was preserved.');
const substances = profiles.map(normalizeSubstanceWikiProfile).filter(Boolean);
if (substances.length !== profiles.length || new Set(substances.map((entry) => entry.slug)).size !== substances.length) throw new Error('SubstanceWiki profiles have invalid names or duplicate identities.');

await writeReferenceSource(process.cwd(), 'substancewiki', {
	attribution: 'Published substance profiles from SubstanceWiki / Drug.Community — https://substance.wiki/. Original profile citations and notes are retained.',
	license: 'The public API contract declares MIT. Underlying referenced material retains its source terms.',
	apiBase, apiVersion: openapi.info?.version || '',
	fetchedAt: new Date().toISOString(),
	releaseId: manifest.release.id, releaseGeneratedAt: manifest.release.generatedAt,
	datasetSha256: sha256, datasetBytes: raw.length, publicationSchemaVersion: manifest.schemaVersion,
	substances,
});
console.log(`[sync-substancewiki] imported ${substances.length} profiles from verified release ${manifest.release.id}`);
