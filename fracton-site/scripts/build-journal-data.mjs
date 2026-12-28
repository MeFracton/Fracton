// Regenerates the public JSON used by the Journal wizard and search:
//   public/substance-roa.json, public/substance-search.json, public/psychonautwiki-substances.json
// Inputs (read only): src/content/docs/substances/data/*.yml and src/generated/reference-data.json.
// This script never writes content files or routes.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import {
  buildSubstanceTags,
  buildTripSitLookup,
  findTripSitMatch,
  readableClassFromTagIds,
  pwClassString,
} from './lib/substance-tags.mjs';
import { loadReferenceDataset } from './lib/reference-dataset.mjs';
import { plainPwDoses } from '../src/lib/dose-source-values.mjs';
import { mergeSubstanceWikiCatalog } from './lib/substancewiki-catalog.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const dataDir = path.resolve(projectRoot, 'src/content/docs/substances/data');
const publicDir = path.resolve(projectRoot, 'public');

const LEGACY_SUBSTANCE_ROUTE_SLUGS = Object.freeze({
  '4-mmc-mephedrone': 'mephedrone',
  'alprazolam-xanax': 'alprazolam',
  'cannabis-thc': 'cannabis',
  'clonazepam-klonopin': 'clonazepam',
  dxm: 'dextromethorphan',
  'diazepam-valium': 'diazepam',
  'ghb-gbl': 'ghb',
  'heroin-diamorphine': 'heroin',
  'lorazepam-ativan': 'lorazepam',
  'nitrous-oxide': 'nitrous',
});
const LEGACY_ROUTE_SLUG_BY_SOURCE = new Map(
  Object.entries(LEGACY_SUBSTANCE_ROUTE_SLUGS).map(([routeSlug, sourceSlug]) => [sourceSlug, routeSlug]),
);

function publicRouteSlug(sourceSlug) {
  const normalized = String(sourceSlug || '').trim().toLowerCase();
  return LEGACY_ROUTE_SLUG_BY_SOURCE.get(normalized) || String(sourceSlug || '').trim();
}

function assertSafeOutputPath(targetPath) {
  const resolved = path.resolve(targetPath);
  const publicRoot = publicDir + path.sep;
  if (!(resolved === publicDir || resolved.startsWith(publicRoot))) {
    throw new Error(
      `[build-journal-data] Refusing to write outside public/: ${resolved}\n` +
        `This script is locked to public/*.json outputs by design.`,
    );
  }
  if (resolved.includes(`${path.sep}substances${path.sep}`)) {
    throw new Error(
      `[build-journal-data] Refusing to write to substance content: ${resolved}`,
    );
  }
}

async function safeWriteJson(targetPath, value) {
  assertSafeOutputPath(targetPath);
  const body = JSON.stringify(value, null, 2);
  await fs.writeFile(targetPath, body, 'utf8');
}

async function readYamlSubstances() {
  const entries = await fs.readdir(dataDir);
  const files = entries.filter((name) => name.endsWith('.yml') && !name.startsWith('_')).sort();
  const out = [];
  for (const file of files) {
    const abs = path.join(dataDir, file);
    const raw = await fs.readFile(abs, 'utf8');
    const doc = yaml.load(raw);
    if (!doc || typeof doc !== 'object') continue;
    if (!doc.id || !doc.name) continue;
    out.push(doc);
  }
  return out;
}

// substance-roa.json

const DOSE_TIER_KEYS = ['threshold', 'light', 'common', 'strong', 'heavy'];

function toRoaRoutes(routes) {
  if (!routes || typeof routes !== 'object') return {};
  const out = {};
  for (const [routeName, route] of Object.entries(routes)) {
    if (!route || typeof route !== 'object') continue;
    const entry = {};
    if (route.unit != null) entry.unit = String(route.unit);
    for (const tier of DOSE_TIER_KEYS) {
      if (route[tier] != null) entry[tier] = String(route[tier]);
    }
    out[routeName] = entry;
  }
  return out;
}

function formatNumber(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return Number.isInteger(number) ? String(number) : String(number).replace(/0+$/, '').replace(/\.$/, '');
}

function formatDoseRange(range) {
  if (!range || typeof range !== 'object') return null;
  const min = range.min != null ? formatNumber(range.min) : '';
  const max = range.max != null ? formatNumber(range.max) : '';
  const qualifier = ['<', '>', '<=', '>='].includes(String(range.qualifier || '')) ? `${range.qualifier} ` : '';
  const plus = range.plus ? '+' : '';
  if (min && max && min !== max) return `${qualifier}${min}-${max}${plus}`;
  const value = min || max;
  return value ? `${qualifier}${value}${plus}` : null;
}

function formatDoseScalar(value, fallbackQualifier = '') {
  if (value == null) return null;
  if (typeof value === 'object') return formatDoseRange(value);
  const formatted = formatNumber(value);
  return formatted ? `${fallbackQualifier}${formatted}` : null;
}

function routesFromRoas(roas, scalarQualifiers = {}) {
  const routes = {};
  if (!Array.isArray(roas)) return routes;
  for (const roa of roas) {
    if (!roa?.name || !roa.dose) continue;
    const route = {};
    if (roa.dose.units != null) route.unit = String(roa.dose.units);
    for (const tier of DOSE_TIER_KEYS) {
      const formatted = tier === 'threshold' || tier === 'heavy' || tier === 'dangerous'
        ? formatDoseScalar(roa.dose[tier], scalarQualifiers[tier] ? `${scalarQualifiers[tier]} ` : '')
        : formatDoseRange(roa.dose[tier]);
      if (formatted != null) route[tier] = formatted;
    }
    if (Object.keys(route).length > 1 || route.unit) routes[String(roa.name).toLowerCase()] = route;
  }
  return routes;
}

function buildRoaIndex(yamlSubstances, pwMerged, tripSitSnapshot) {
  const tripSitLookup = buildTripSitLookup(tripSitSnapshot?.substances || []);
  const coveredTripSitSlugs = new Set();
  const sorted = [...yamlSubstances].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const out = {};
  for (const sub of sorted) {
    out[sub.id] = {
      title: sub.name,
      routes: toRoaRoutes(sub.routes),
    };
  }
  const pwEntries = pwMerged?.entries && typeof pwMerged.entries === 'object' ? Object.values(pwMerged.entries) : [];
  for (const entry of pwEntries) {
    const key = entry.siteSlug || publicRouteSlug(entry.pwSlug);
    if (!key || out[key]) continue;
    const tripSit = findTripSitMatch(entry, tripSitLookup);
    if (tripSit?.slug) coveredTripSitSlugs.add(String(tripSit.slug).toLowerCase());
    const routes = routesFromRoas(entry.roas);
    if (!Object.keys(routes).length) continue;
    out[key] = { title: entry.title, routes };
  }
  for (const entry of Array.isArray(tripSitSnapshot?.substances) ? tripSitSnapshot.substances : []) {
    if (coveredTripSitSlugs.has(String(entry?.slug || '').toLowerCase())) continue;
    const key = publicRouteSlug(entry?.slug);
    if (!key || out[key]) continue;
    const routes = routesFromRoas(entry.roas);
    if (!Object.keys(routes).length) continue;
    out[key] = { title: entry.name, routes };
  }
  return out;
}

// substance-search.json

function mergeAliases(yamlAliases, pwCommonNames) {
  const seen = new Set();
  const out = [];
  const pushYaml = (value) => {
    if (!value) return;
    const lower = String(value).toLowerCase().trim();
    if (!lower || seen.has(lower)) return;
    seen.add(lower);
    out.push(lower);
  };
  const pushPw = (value) => {
    if (!value) return;
    const lower = String(value).toLowerCase().trim();
    if (lower.length < 2 || seen.has(lower)) return;
    seen.add(lower);
    out.push(lower);
  };
  if (Array.isArray(yamlAliases)) yamlAliases.forEach(pushYaml);
  if (Array.isArray(pwCommonNames)) pwCommonNames.forEach(pushPw);
  return out;
}

function searchKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function coveredSearchKeys(entries) {
  const out = new Set();
  for (const entry of entries) {
    const hrefSlug = String(entry.href || '').match(/\/substances\/([^/]+)\//)?.[1];
    if (hrefSlug) out.add(hrefSlug.toLowerCase());
    out.add(searchKey(entry.title));
    if (entry.pwSlug) out.add(searchKey(entry.pwSlug));
    for (const alias of Array.isArray(entry.aliases) ? entry.aliases : []) out.add(searchKey(alias));
  }
  out.delete('');
  return out;
}

function buildSearchIndex(yamlSubstances, pwMatchForYaml, pwMerged, tripSitSnapshot) {
  const tripSitLookup = buildTripSitLookup(tripSitSnapshot?.substances || []);
  const sorted = [...yamlSubstances].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const siteEntries = sorted.map((sub) => {
    const pw = pwMatchForYaml.get(sub.id) || null;
    const tripSit = findTripSitMatch({
      id: sub.id,
      name: sub.name,
      aliases: sub.aliases,
      pwSlug: pw?.slug,
      commonNames: pw?.commonNames,
    }, tripSitLookup);
    const tags = buildSubstanceTags({
      classValue: sub.class || '',
      categories: sub.categories,
      pwClass: pw?.class,
      tripSitCategories: tripSit?.categories,
    });
    const classLabel = readableClassFromTagIds(tags) || sub.class || '';
    const entry = {
      title: sub.name,
      href: `/substances/${sub.id}/`,
      description: `${sub.name} reference page.`,
      aliases: mergeAliases(sub.aliases, pw ? pw.commonNames : null),
      class: classLabel,
      tags,
    };
    if (pw) entry.pwSlug = pw.slug;
    if (tripSit) entry.tripSitSlug = tripSit.slug;
    return entry;
  });

  const pwEntriesObj = pwMerged && typeof pwMerged === 'object' && pwMerged.entries
    ? pwMerged.entries
    : {};

  const pwOnlyEntries = Object.values(pwEntriesObj)
    .filter((entry) => entry && entry.origin === 'pw-only' && entry.pwSlug)
    .sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))
    .map((entry) => {
      const tripSit = findTripSitMatch(entry, tripSitLookup);
      const tags = buildSubstanceTags({
        classValue: entry.class || '',
        tripSitCategories: tripSit?.categories,
      });
      const pageSlug = publicRouteSlug(entry.pwSlug);
      return {
        title: entry.title,
        href: `/substances/${pageSlug}/`,
        description: `${entry.title} local PsychonautWiki reference page.`,
        aliases: mergeAliases([], entry.commonNames),
        class: readableClassFromTagIds(tags) || entry.class || '',
        tags,
        pwSlug: entry.pwSlug,
        ...(tripSit ? { tripSitSlug: tripSit.slug } : {}),
      };
    });

  const baseEntries = [...siteEntries, ...pwOnlyEntries];
  const covered = coveredSearchKeys(baseEntries);
  const tripSitEntries = (Array.isArray(tripSitSnapshot?.substances) ? tripSitSnapshot.substances : [])
    .filter((entry) => entry && entry.slug && entry.name)
    .filter((entry) => {
      const keys = [entry.slug, entry.name, entry.tripSitName, ...(Array.isArray(entry.commonNames) ? entry.commonNames : [])]
        .map(searchKey)
        .filter(Boolean);
      return !keys.some((key) => covered.has(key));
    })
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
    .map((entry) => ({
      title: entry.name,
      href: `/substances/${publicRouteSlug(entry.slug)}/`,
      description: `${entry.name} local TripSit reference page.`,
      aliases: mergeAliases([], [entry.tripSitName, ...(Array.isArray(entry.commonNames) ? entry.commonNames : [])]),
      class: readableClassFromTagIds(buildSubstanceTags({ tripSitCategories: entry.categories })),
      tags: buildSubstanceTags({ tripSitCategories: entry.categories }),
      tripSitSlug: entry.slug,
    }));

  return [...baseEntries, ...tripSitEntries];
}

// psychonautwiki-substances.json

function findPwMatchForYaml(yamlSub, pwBySlug, claimedPwSlugs) {
  const idKey = String(yamlSub.id).toLowerCase();
  const byId = pwBySlug.get(idKey);
  if (byId && !claimedPwSlugs.has(idKey)) return byId;
  if (Array.isArray(yamlSub.aliases)) {
    for (const alias of yamlSub.aliases) {
      const key = String(alias).toLowerCase().trim();
      if (!key) continue;
      const pw = pwBySlug.get(key);
      if (pw && !claimedPwSlugs.has(key)) return pw;
    }
  }
  return null;
}

function buildPwMerged(pwSnapshot, yamlSubstances) {
  const pwList = Array.isArray(pwSnapshot.substances) ? pwSnapshot.substances : [];
  const pwBySlug = new Map();
  for (const pw of pwList) {
    if (pw && pw.slug) pwBySlug.set(String(pw.slug).toLowerCase(), pw);
  }

  // Each YAML claims its best PW match (exact id, then first alias); a PW entry is claimed once.
  const pwSlugToYaml = new Map();
  const pwMatchForYaml = new Map();
  const claimedPwSlugs = new Set();
  const yamlSorted = [...yamlSubstances].sort((a, b) =>
    String(a.id).localeCompare(String(b.id)),
  );
  for (const yamlSub of yamlSorted) {
    const match = findPwMatchForYaml(yamlSub, pwBySlug, claimedPwSlugs);
    if (!match) continue;
    const slugKey = String(match.slug).toLowerCase();
    claimedPwSlugs.add(slugKey);
    pwSlugToYaml.set(slugKey, yamlSub);
    pwMatchForYaml.set(yamlSub.id, match);
  }

  const entries = {};
  for (const pw of pwList) {
    const slugKey = String(pw.slug).toLowerCase();
    const matchedYaml = pwSlugToYaml.get(slugKey) || null;
    const key = matchedYaml ? matchedYaml.id : pw.slug;
    entries[key] = {
      title: pw.name,
      pwSlug: pw.slug,
      siteSlug: matchedYaml ? matchedYaml.id : null,
      url: pw.url || null,
      ...(typeof pw.approved === 'boolean' ? { approved: pw.approved } : {}),
      commonNames: Array.isArray(pw.commonNames) ? [...pw.commonNames] : [],
      class: pwClassString(pw.class),
      summary: pw.summary || null,
      addictionPotential: pw.addictionPotential || null,
      crossTolerances: Array.isArray(pw.crossTolerances) ? [...pw.crossTolerances] : [],
      tolerance: pw.tolerance || null,
      interactions: pw.interactions || { dangerous: [], unsafe: [], uncertain: [] },
      subjectiveEffects: Array.isArray(pw.subjectiveEffects) ? [...pw.subjectiveEffects] : [],
      reagents: pw.reagents || null,
      roas: Array.isArray(pw.roas) ? pw.roas : [],
      origin: matchedYaml ? 'site-matched' : 'pw-only',
    };
  }

  const merged = {
    attribution:
      pwSnapshot.attribution || 'Data from PsychonautWiki — https://psychonautwiki.org/',
    license: pwSnapshot.license || 'CC-BY-SA-4.0',
    fetchedAt: pwSnapshot.fetchedAt || null,
    entries,
  };
  return { merged, pwMatchForYaml };
}

// main

async function main() {
  const yamlSubstances = await readYamlSubstances();
  const referenceData = await loadReferenceDataset(projectRoot);
  const pwSnapshot = referenceData.sources.psychonautwiki;
  const tripSitSnapshot = referenceData.sources.tripsit;
  const substanceWikiSnapshot = referenceData.sources.substancewiki;

  const { merged: pwMerged, pwMatchForYaml } = buildPwMerged(pwSnapshot, yamlSubstances);
  for (const entry of Object.values(pwMerged.entries)) if (entry.roas) entry.roas = plainPwDoses(entry.roas);
	const effectLinkCount = Object.values(pwMerged.entries).reduce(
	  (count, entry) => count + (entry.subjectiveEffects?.length || 0),
	  0,
	);
	if (effectLinkCount === 0) {
	  throw new Error('PsychonautWiki snapshot contains no SEI effect links; refusing to write browser data.');
	}
  const roaIndex = buildRoaIndex(yamlSubstances, pwMerged, tripSitSnapshot);
  const baseSearchIndex = buildSearchIndex(yamlSubstances, pwMatchForYaml, pwMerged, tripSitSnapshot);
  const { entries: searchIndex, projection: substanceWikiProjection, mapping } = mergeSubstanceWikiCatalog(baseSearchIndex, substanceWikiSnapshot);
  for (const entry of Object.values(substanceWikiProjection.entries || {})) {
    const routes = routesFromRoas(entry.roas);
    if (!Object.keys(routes).length) continue;
    if (!roaIndex[entry.siteSlug]) roaIndex[entry.siteSlug] = { title: entry.name, source: 'substancewiki', routes };
  }

  await safeWriteJson(path.join(publicDir, 'substance-roa.json'), roaIndex);
  await safeWriteJson(path.join(publicDir, 'substance-search.json'), searchIndex);
  await safeWriteJson(path.join(publicDir, 'psychonautwiki-substances.json'), pwMerged);
  await safeWriteJson(path.join(publicDir, 'substancewiki-substances.json'), substanceWikiProjection);

  console.log(`[build-journal-data] wrote ${Object.keys(roaIndex).length} ROA entries`);
  console.log(`[build-journal-data] wrote ${searchIndex.length} search entries`);
  console.log(`[build-journal-data] SubstanceWiki: ${mapping.filter((entry) => entry.method !== 'new').length} existing pages, ${mapping.filter((entry) => entry.method === 'new').length} new pages`);
  console.log(
    `[build-journal-data] wrote ${Object.keys(pwMerged.entries).length} PW entries ` +
      `(${[...pwMatchForYaml.keys()].length} site-matched)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
