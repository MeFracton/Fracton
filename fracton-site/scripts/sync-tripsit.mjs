// Pulls TripSit's public drug database and combination chart, normalizes the
// substance fields Fracton can use, and writes a bundled local snapshot.
//
// Run on demand:
//   npm run sync:tripsit

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeReferenceSource } from './lib/reference-dataset.mjs';
import { collectDoseWarnings, parseDoseRangeWithUnit, doseInRouteUnit } from '../src/lib/dose-source-values.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const publicDir = path.resolve(projectRoot, 'public');
const publicFile = path.resolve(publicDir, 'tripsit-substances.json');

const DRUGS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/drugs.json';
const COMBOS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/combos.json';
const COMBO_DEFINITIONS_URL = 'https://raw.githubusercontent.com/TripSit/drugs/main/combo_definitions.json';

const DOSE_KEYS = ['threshold', 'light', 'common', 'strong', 'heavy', 'dangerous'];
const DOSE_KEY_MAP = {
  Threshold: 'threshold',
  Light: 'light',
  Common: 'common',
  Strong: 'strong',
  Heavy: 'heavy',
  Dangerous: 'dangerous',
};

function assertSafeOutputPath(targetPath) {
  const resolved = path.resolve(targetPath);
  const publicRoot = publicDir + path.sep;
  if (
    resolved !== publicDir &&
    !resolved.startsWith(publicRoot)
  ) {
    throw new Error(`[sync-tripsit] Refusing unsafe output path: ${resolved}`);
  }
  if (resolved.includes(`${path.sep}substances${path.sep}`)) {
    throw new Error(`[sync-tripsit] Refusing to write content pages: ${resolved}`);
  }
}

async function safeWriteJson(targetPath, value) {
  assertSafeOutputPath(targetPath);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Fracton sync-tripsit (+https://fracton.me)' },
  });
  if (!response.ok) throw new Error(`${url} responded ${response.status} ${response.statusText}`);
  return response.json();
}

function text(value) {
  return value == null ? '' : String(value).trim();
}

function sanitizeTripSitText(value) {
  return text(value)
    .replace(/\s*Refer to https?:\/\/wiki\.tripsit\.me\/images\/d\/d6\/TripSitDrugComboChart\.gif for more info\.?/gi, '')
    .trim();
}

function slugify(value) {
  return text(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function unique(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const raw = text(value);
    const key = raw.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(raw);
  }
  return out;
}

function toDoseValue(value, fallbackUnit = '') {
  const parsed = doseInRouteUnit(parseDoseRangeWithUnit(value, fallbackUnit), fallbackUnit);
  if (!parsed) return null;
  return {
    min: parsed.min,
    max: parsed.max,
    units: parsed.units,
    ...(parsed.qualifier ? { qualifier: parsed.qualifier } : {}),
    plus: parsed.plus || undefined,
  };
}

function firstUnitFromDose(routeDose) {
  if (!routeDose || typeof routeDose !== 'object') return null;
  for (const value of Object.values(routeDose)) {
    const parsed = parseDoseRangeWithUnit(value);
    if (parsed?.units) return parsed.units;
  }
  return null;
}

function normalizeDoseRoutes(formattedDose) {
  const routes = {};
  if (!formattedDose || typeof formattedDose !== 'object') return routes;
  for (const [routeName, routeDose] of Object.entries(formattedDose)) {
    if (routeName.startsWith('_') || !routeDose || typeof routeDose !== 'object') continue;
    const dose = {};
    const doseWarnings = [];
    const unit = firstUnitFromDose(routeDose);
    if (unit) dose.units = unit;
    for (const [label, value] of Object.entries(routeDose)) {
      const key = DOSE_KEY_MAP[label] || DOSE_KEY_MAP[label.replace(/\s+/g, '')];
      if (!key || !DOSE_KEYS.includes(key)) continue;
      const parsed = toDoseValue(value, unit || '');
      if (parsed) dose[key] = parsed;
      doseWarnings.push(...collectDoseWarnings(value));
    }
    if (DOSE_KEYS.some((key) => dose[key])) {
      routes[routeName] = {
        dose,
        ...(doseWarnings.length ? { doseWarnings: [...new Set(doseWarnings)] } : {}),
      };
    }
  }
  return routes;
}

function normalizeTimedValue(value, fallbackUnit = '') {
  const parsed = parseDoseRangeWithUnit(value, fallbackUnit);
  if (!parsed) return null;
  return {
    min: parsed.min,
    max: parsed.max,
    units: parsed.units || null,
  };
}

function fallbackTimedRouteName(routes) {
  const names = Object.keys(routes || {});
  const oralRoute = names.find((name) => String(name).toLowerCase() === 'oral');
  if (oralRoute) return oralRoute;
  if (names.length === 1) return names[0];
  return 'General timing';
}

function applyTimedRoutes(routes, formatted, phaseKey) {
  if (!formatted || typeof formatted !== 'object') return;
  const fallbackUnit = formatted._unit || '';
  const entries = Object.entries(formatted).filter(([key]) => !key.startsWith('_') && key !== 'value');
  if (formatted.value) entries.push([fallbackTimedRouteName(routes), formatted.value]);
  for (const [routeName, raw] of entries) {
    const phase = normalizeTimedValue(raw, fallbackUnit);
    if (!phase) continue;
    routes[routeName] ||= {};
    routes[routeName].duration ||= {};
    routes[routeName].duration[phaseKey] = phase;
  }
}

function mergeRouteData(entry) {
  const routes = normalizeDoseRoutes(entry.formatted_dose);
  applyTimedRoutes(routes, entry.formatted_onset, 'onset');
  applyTimedRoutes(routes, entry.formatted_duration, 'duration');
  applyTimedRoutes(routes, entry.formatted_aftereffects, 'afterglow');

  return Object.entries(routes)
    .map(([name, route]) => {
      const out = { name };
      if (route.dose) out.dose = route.dose;
      if (Array.isArray(route.doseWarnings) && route.doseWarnings.length) out.doseWarnings = route.doseWarnings;
      if (route.duration) out.duration = route.duration;
      return out;
    })
    .filter((route) => route.dose || route.duration)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

function normalizeSources(sources) {
  if (!sources || typeof sources !== 'object') return {};
  const out = {};
  for (const [key, value] of Object.entries(sources)) {
    if (Array.isArray(value)) out[key] = value.map(text).filter(Boolean);
  }
  return out;
}

function normalizeDrug(slug, entry) {
  const aliases = unique([...(Array.isArray(entry.aliases) ? entry.aliases : []), ...(Array.isArray(entry.properties?.aliases) ? entry.properties.aliases : [])]);
  const categories = unique([...(Array.isArray(entry.categories) ? entry.categories : []), ...(Array.isArray(entry.properties?.categories) ? entry.properties.categories : [])]);
  const prettyName = text(entry.pretty_name || entry.name || slug);
  const summary = sanitizeTripSitText(entry.properties?.summary);
  const effects = Array.isArray(entry.formatted_effects)
    ? unique(entry.formatted_effects)
    : text(entry.properties?.effects).split(',').map((item) => item.trim()).filter(Boolean);
  const roas = mergeRouteData(entry);
  const doseWarnings = unique([
    ...roas.flatMap((roa) => Array.isArray(roa.doseWarnings) ? roa.doseWarnings : []),
    ...collectDoseWarnings(entry.formatted_dose),
    ...collectDoseWarnings(entry.dose_note, entry.properties?.dose_note, entry.properties?.dose),
  ]);

  return {
    slug,
    name: prettyName,
    tripSitName: text(entry.name || slug),
    commonNames: aliases,
    categories,
    summary: summary || null,
    avoid: sanitizeTripSitText(entry.properties?.avoid) || null,
    warning: sanitizeTripSitText(entry.properties?.warning) || null,
    risks: sanitizeTripSitText(entry.properties?.risks) || null,
    contraindications: sanitizeTripSitText(entry.properties?.contraindications) || null,
    adverseEffects: sanitizeTripSitText(entry.properties?.['adverse-effects'] || entry.properties?.['side-effects']) || null,
    overdoseSymptoms: sanitizeTripSitText(entry.properties?.['overdose-symptoms']) || null,
    generalAdvice: sanitizeTripSitText(entry.properties?.['general-advice']) || null,
    testKits: sanitizeTripSitText(entry.properties?.['test-kits']) || null,
    marquis: sanitizeTripSitText(entry.properties?.marquis) || null,
    doseNote: sanitizeTripSitText(entry.dose_note || entry.properties?.dose_note) || null,
    ...(doseWarnings.length ? { doseWarnings } : {}),
    effects,
    links: entry.links && typeof entry.links === 'object' ? entry.links : {},
    sources: normalizeSources(entry.sources),
    combos: entry.combos && typeof entry.combos === 'object' ? entry.combos : {},
    roas,
    origin: 'tripsit',
  };
}

async function main() {
  const [drugs, combos, rawComboDefinitions] = await Promise.all([
    fetchJson(DRUGS_URL),
    fetchJson(COMBOS_URL),
    fetchJson(COMBO_DEFINITIONS_URL),
  ]);
  const comboDefinitions = Array.isArray(rawComboDefinitions)
    ? rawComboDefinitions.map(({ thumbnail, ...definition }) => definition)
    : rawComboDefinitions;

  const substances = Object.entries(drugs)
    .map(([key, entry]) => normalizeDrug(slugify(key), entry))
    .sort((a, b) => a.name.localeCompare(b.name));

  const output = {
    schemaVersion: 1,
    source: 'tripsit',
    attribution: 'Data from TripSit - https://tripsit.me/',
    license: 'TripSit non-commercial attribution terms',
    fetchedAt: new Date().toISOString(),
    substances,
    combos,
    comboDefinitions,
  };

  await writeReferenceSource(projectRoot, 'tripsit', output);
  await safeWriteJson(publicFile, {
    attribution: output.attribution,
    license: output.license,
    fetchedAt: output.fetchedAt,
    combos: output.combos,
    comboDefinitions: output.comboDefinitions,
    entries: Object.fromEntries(substances.map((entry) => [entry.slug, entry])),
  });

  console.log(`[sync-tripsit] wrote ${substances.length} TripSit substances`);
  console.log('[sync-tripsit] updated src/generated/reference-data.json');
  console.log(`[sync-tripsit] wrote ${path.relative(projectRoot, publicFile)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
