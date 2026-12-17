// Pulls dose.wiki's open TripReports dataset and keeps only each report's details
// (title, author, date, substances with dose and route). The report text stays on
// dose.wiki: most reports are author-retained, so Fracton links to them instead.
//
// Run on demand:
//   npm run sync:trip-reports

import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const outputFile = path.resolve(projectRoot, 'src/generated/trip-reports.json');
const searchFile = path.resolve(projectRoot, 'public/substance-search.json');
const DATASET_URL = 'https://dose.wiki/open-data/TripReports.json';

const key = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

async function fetchDataset() {
  const response = await fetch(DATASET_URL, { headers: { Accept: 'application/json', 'User-Agent': 'Fracton sync-trip-reports (+https://fracton.me)' } });
  if (!response.ok) throw new Error(`${DATASET_URL} responded ${response.status} ${response.statusText}`);
  // The file is served gzipped inside gzip; unwrap until it is JSON.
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
    for (const value of [item.title, slug]) if (key(value) && !byTitle.has(key(value))) byTitle.set(key(value), slug);
    for (const alias of item.aliases || []) {
      const k = key(alias);
      if (!k) continue;
      // An alias shared by two substances matches neither.
      byAlias.set(k, byAlias.has(k) && byAlias.get(k) !== slug ? null : slug);
    }
  }
  return (name) => byTitle.get(key(name)) || byAlias.get(key(name)) || null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function shortDate(value) {
  const textValue = String(value || '');
  const year = textValue.match(/\b(19|20)\d{2}\b/)?.[0];
  if (!year) return '';
  const month = MONTHS.findIndex((name) => new RegExp(`\\b${name}`, 'i').test(textValue));
  return month >= 0 ? `${MONTHS[month][0].toUpperCase()}${MONTHS[month].slice(1)} ${year}` : year;
}

const dataset = await fetchDataset();
const search = JSON.parse(await fs.readFile(searchFile, 'utf8'));
const match = buildMatcher(search);
const items = Array.isArray(dataset.items) ? dataset.items : [];
const reports = items
  .filter((item) => item?.slug && item?.title && Array.isArray(item.substances) && item.substances.length)
  .map((item) => {
    const seen = new Set();
    const substances = item.substances
      .filter((substance) => substance?.name)
      .map((substance) => ({
        name: String(substance.name).trim(),
        slug: match(substance.name),
        dose: String(substance.dose || '').trim() || undefined,
        roa: String(substance.roa || '').trim() || undefined,
      }))
      // The same substance can be listed twice (two doses); keep both rows but count it once for matching.
      .filter((substance) => { const id = `${substance.slug || substance.name}|${substance.dose}|${substance.roa}`; if (seen.has(id)) return false; seen.add(id); return true; });
    return {
      slug: item.slug,
      title: String(item.title).trim(),
      author: String(item.subject?.name || '').trim() || undefined,
      date: shortDate(item.subject?.trip_date) || undefined,
      substances,
    };
  })
  .filter((report) => report.substances.some((substance) => substance.slug))
  .sort((a, b) => a.title.localeCompare(b.title));

const output = {
  source: 'dose.wiki',
  sourceUrl: 'https://dose.wiki',
  licenseUrl: dataset.licenseUrl || 'https://dose.wiki/docs/license',
  generatedAt: dataset.generatedAt || new Date().toISOString(),
  reports,
};
await fs.mkdir(path.dirname(outputFile), { recursive: true });
await fs.writeFile(outputFile, `${JSON.stringify(output)}\n`, 'utf8');
const unmatched = new Set(items.flatMap((item) => (item.substances || []).filter((s) => s?.name && !match(s.name)).map((s) => s.name)));
console.log(`[sync-trip-reports] ${reports.length} of ${items.length} reports kept; ${unmatched.size} substance names without a Fracton page.`);
