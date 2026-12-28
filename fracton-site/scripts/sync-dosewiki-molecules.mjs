// Pulls dose.wiki's hand-tidied molecule drawings (CC0) for the substances Fracton has.
// Each SVG is checked against Fracton's PubChem formula, reduced to plain drawing
// elements, and recoloured with classes so it follows Fracton's light and dark themes.
// Substances without a dose.wiki drawing keep the locally rendered SMILES structure.
//
// Run on demand:
//   npm run sync:dosewiki-molecules

import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const searchFile = path.resolve(projectRoot, 'public/substance-search.json');
const structuresFile = path.resolve(projectRoot, 'src/generated/chemical-structures.json');
const outputFile = path.resolve(projectRoot, 'src/generated/dosewiki-molecules.json');
const DATASET_URL = 'https://dose.wiki/open-data/SubstanceIndex.json';
const MOLECULE_URL = (slug) => `https://dose.wiki/api/v1/molecules/${encodeURIComponent(slug)}.svg?scheme=effect-index-dark`;
const USER_AGENT = 'Fracton sync-dosewiki-molecules (+https://fracton.me)';
const WORKERS = 4;

const key = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const formulaKey = (value) => String(value || '').replace(/\s+/g, '').toUpperCase();

async function fetchDataset() {
  const response = await fetch(DATASET_URL, { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } });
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

const ALLOWED_TAGS = new Set(['svg', 'style', 'defs', 'mask', 'g', 'text', 'tspan', 'line', 'polyline', 'polygon', 'path', 'circle', 'ellipse', 'rect']);
const ALLOWED_ATTRIBUTES = new Set(['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'd',
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'id', 'mask', 'maskUnits', 'font-weight', 'font-size', 'text-anchor', 'dominant-baseline', 'transform', 'opacity']);
const ATOM = /^(?:[A-Z][a-z]?)$/;

/** Returns { viewBox, markup } with only drawing elements and theme classes, or null when anything is unexpected. */
function cleanMolecule(svg) {
  const viewBox = svg.match(/<svg\b[^>]*\bviewBox="([-\d.\s]+)"/)?.[1]?.trim();
  if (!viewBox || viewBox.split(/\s+/).length !== 4) return null;
  const body = svg.replace(/^[\s\S]*?<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '');
  for (const [, tag] of body.matchAll(/<\/?\s*([a-zA-Z][\w:-]*)/g)) if (!ALLOWED_TAGS.has(tag)) return null;

  // dose.wiki colours each heteroatom label; map each colour to the atom it labels.
  const atomByColour = new Map();
  for (const [, fill, label] of body.matchAll(/<text\b[^>]*\bfill="(#[0-9a-fA-F]{3,8})"[^>]*>\s*([A-Za-z]{1,2})\s*<\/text>/g)) {
    if (ATOM.test(label) && label !== 'H' && !atomByColour.has(fill.toLowerCase())) atomByColour.set(fill.toLowerCase(), label.toLowerCase());
  }
  const bondColour = body.match(/<line\b[^>]*\bstroke="(#[0-9a-fA-F]{3,8})"/)?.[1]?.toLowerCase();
  const themeKey = (colour) => {
    const value = colour.toLowerCase();
    if (value === bondColour) return 'ink';
    return atomByColour.get(value) || null;
  };

  let unsafe = false;
  const markup = body.replace(/<([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g, (_, tag, attributeText, selfClosing) => {
    const classes = [];
    const kept = [];
    for (const [, name, value] of attributeText.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      // Bridged molecules mask crossing bonds; only a reference to a mask inside this drawing is kept.
      const localMask = name === 'mask' && /^url\(#[\w-]+\)$/.test(value);
      if (!ALLOWED_ATTRIBUTES.has(name) || (!localMask && /url\(|javascript:|expression\(/i.test(value))) { unsafe = unsafe || /^on|href$/i.test(name) || /url\(|javascript:/i.test(value); continue; }
      if (name === 'id') { kept.push(`id="fracton-${value}"`); continue; }
      if (localMask) { kept.push(`mask="${value.replace('url(#', 'url(#fracton-')}"`); continue; }
      if ((name === 'fill' || name === 'stroke') && /^#[0-9a-fA-F]{3,8}$/.test(value)) {
        const theme = themeKey(value);
        if (theme) { classes.push(`m${name[0]}-${theme}`); continue; }
      }
      kept.push(`${name}="${value}"`);
    }
    if (classes.length) kept.push(`class="${classes.join(' ')}"`);
    return `<${tag}${kept.length ? ` ${kept.join(' ')}` : ''}${selfClosing ? ' /' : ''}>`;
  }).replace(/\n\s*/g, '');
  if (unsafe) return null;
  return { viewBox, markup };
}

async function fetchMolecule(slug) {
  const response = await fetch(MOLECULE_URL(slug), { headers: { Accept: 'image/svg+xml', 'User-Agent': USER_AGENT } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${MOLECULE_URL(slug)} responded ${response.status} ${response.statusText}`);
  return response.text();
}

const dataset = await fetchDataset();
const match = buildMatcher(JSON.parse(await fs.readFile(searchFile, 'utf8')));
const structures = JSON.parse(await fs.readFile(structuresFile, 'utf8')).entries || [];
const formulaBySlug = new Map(structures.map((entry) => [entry.slug, formulaKey(entry.formula)]));

const jobs = [];
const claimed = new Set();
for (const item of dataset.items || []) {
  const id = item?.identification || {};
  const slug = match(item?.slug, item?.title, ...(id.alternative_names || []));
  if (!slug || claimed.has(slug)) continue;
  claimed.add(slug);
  jobs.push({ slug, dosewikiSlug: item.slug, formula: formulaKey(id.molecular_formula) });
}

const molecules = {};
const skipped = [];
let next = 0;
await Promise.all(Array.from({ length: WORKERS }, async () => {
  while (next < jobs.length) {
    const job = jobs[next++];
    const ours = formulaBySlug.get(job.slug);
    // A different formula means the names matched different compounds; keep Fracton's own drawing.
    if (ours && job.formula && ours !== job.formula) { skipped.push(`${job.slug} (formula ${ours} vs ${job.formula})`); continue; }
    const svg = await fetchMolecule(job.dosewikiSlug);
    if (!svg) continue;
    const cleaned = cleanMolecule(svg);
    if (!cleaned) { skipped.push(`${job.slug} (unexpected SVG content)`); continue; }
    molecules[job.slug] = { dosewikiSlug: job.dosewikiSlug, ...cleaned };
  }
}));

const sorted = Object.fromEntries(Object.entries(molecules).sort(([a], [b]) => a.localeCompare(b)));
await fs.writeFile(outputFile, `${JSON.stringify({ source: 'dose.wiki', license: 'CC0-1.0', licenseUrl: 'https://dose.wiki/docs/license', generatedAt: dataset.generatedAt, molecules: sorted })}\n`, 'utf8');
console.log(`[sync-dosewiki-molecules] Drawings for ${Object.keys(sorted).length} of ${jobs.length} matched substances.`);
if (skipped.length) console.log(`[sync-dosewiki-molecules] Skipped: ${skipped.join(', ')}`);
