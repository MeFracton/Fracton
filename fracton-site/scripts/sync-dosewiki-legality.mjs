// Pulls the legality section of dose.wiki's SubstanceIndex (CC0) for the substances Fracton has.
// The dataset's TripSit interactions field is not used.
//
// Run on demand:
//   npm run sync:dosewiki-legality

import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const searchFile = path.resolve(projectRoot, 'public/substance-search.json');
const outputFile = path.resolve(projectRoot, 'src/generated/dosewiki-legality.json');
const DATASET_URL = 'https://dose.wiki/open-data/SubstanceIndex.json';

const key = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
// dose.wiki marks its sources inline as [cite:id]; Fracton links to the dose.wiki page instead.
const clean = (value) => String(value || '').replace(/\s*\[cite:[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();

async function fetchDataset() {
  const response = await fetch(DATASET_URL, { headers: { Accept: 'application/json', 'User-Agent': 'Fracton sync-dosewiki-legality (+https://fracton.me)' } });
  if (!response.ok) throw new Error(`${DATASET_URL} responded ${response.status} ${response.statusText}`);
  let bytes = Buffer.from(await response.arrayBuffer());
  while (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = zlib.gunzipSync(bytes);
  return JSON.parse(bytes.toString('utf8'));
}

function buildMatcher(search) {
  const byTitle = new Map();
  const byAlias = new Map();
  for (const item of search) {
    const slug = String(item.href || '').replace(/^\/substances\//, '').replace(/\/$/, '');
    if (!slug) continue;
    for (const value of [slug, item.title]) if (key(value) && !byTitle.has(key(value))) byTitle.set(key(value), slug);
    for (const alias of item.aliases || []) {
      const k = key(alias);
      if (k) byAlias.set(k, byAlias.has(k) && byAlias.get(k) !== slug ? null : slug);
    }
  }
  return (...names) => names.map((name) => byTitle.get(key(name)) || byAlias.get(key(name))).find(Boolean) || null;
}

const toEntry = ([name, value]) => ({
  name,
  status: clean(value?.status),
  kind: value?.canonicalStatus || '',
  notes: clean(value?.notes),
  law: clean(value?.instrument),
});

const dataset = await fetchDataset();
const match = buildMatcher(JSON.parse(await fs.readFile(searchFile, 'utf8')));
const substances = {};
for (const item of dataset.items || []) {
  const legality = item?.legality;
  const slug = match(item?.slug, item?.title);
  if (!slug || !legality || substances[slug]) continue;
  const countries = Object.entries(legality.countries || {}).map(toEntry).filter((entry) => entry.status || entry.notes)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!countries.length && !(legality.international || []).length) continue;
  substances[slug] = {
    dosewikiSlug: item.slug,
    international: (legality.international || []).map(clean).filter(Boolean),
    countries,
    usStatesNote: clean(legality.usStatesNote) || undefined,
    usStates: Object.entries(legality.usStates || {}).map(toEntry).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

await fs.writeFile(outputFile, `${JSON.stringify({ source: 'dose.wiki', licenseUrl: 'https://dose.wiki/docs/license', generatedAt: dataset.generatedAt, substances })}\n`, 'utf8');
console.log(`[sync-dosewiki-legality] Legality for ${Object.keys(substances).length} of ${(dataset.items || []).length} dose.wiki substances.`);
