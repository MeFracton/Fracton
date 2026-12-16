// Pulls every substance from PsychonautWiki's public GraphQL API and updates
// the PsychonautWiki section of src/generated/reference-data.json. That file
// is the canonical normalized source dataset consumed by Fracton's route and
// runtime-data generators.
//
// Run on demand: `npm run sync:pw`.
//
// Content is licensed CC-BY-SA 4.0 by PsychonautWiki. See DATA_SOURCES.md.
import { reagentColorsFromDescription } from '../src/lib/reagent-colors.js';
import { buildPsychonautWikiQuery, fetchPsychonautWikiSubstanceFields } from '../src/lib/psychonautwiki-query.mjs';
import { loadReferenceDataset, writeReferenceSource } from './lib/reference-dataset.mjs';

const PW_ENDPOINT = process.env.PW_ENDPOINT || 'https://api.psychonautwiki.org/';
const projectRoot = process.cwd();
const USER_AGENT = 'fracton.me sync-psychonautwiki (+https://fracton.me)';

// PsychonautWiki's scalar threshold and heavy values have conventional
// meanings: below threshold and above heavy. Store that context explicitly
// instead of flattening the numbers into ambiguous display strings.
const normalizeDoseScalar = (value, qualifier) =>
  typeof value === 'number' && Number.isFinite(value)
    ? { min: value, max: value, qualifier }
    : null;

function slugify(value) {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizePhase(phase) {
  if (!phase || typeof phase !== 'object') return null;
  const { min, max, units } = phase;
  if (min == null && max == null) return null;
  return {
    min: typeof min === 'number' ? min : null,
    max: typeof max === 'number' ? max : null,
    units: units || null,
  };
}

function normalizeRange(range) {
  if (!range || typeof range !== 'object') return null;
  const { min, max } = range;
  if (min == null && max == null) return null;
  return {
    min: typeof min === 'number' ? min : null,
    max: typeof max === 'number' ? max : null,
  };
}

function uniqueStrings(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map((value) => String(value).trim()).filter(Boolean))];
}

function normalizeInteractionNames(values) {
  if (!Array.isArray(values)) return [];
  return uniqueStrings(values.map((value) => (value && typeof value === 'object' ? value.name : value)));
}

function wikiTitleFromUrl(url) {
  try {
    const parsed = new URL(url);
    const raw = parsed.pathname.split('/').filter(Boolean).pop() || '';
    return decodeURIComponent(raw)
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return '';
  }
}

function normalizeSubjectiveEffects(values) {
  if (!Array.isArray(values)) return [];
  const seen = new Set();
  return values
    .map((value) => {
      if (!value || typeof value !== 'object') return null;
      const name = typeof value.name === 'string' ? value.name.trim() : '';
      const url = typeof value.url === 'string' && value.url.trim() ? value.url.trim() : null;
      const canonicalName = wikiTitleFromUrl(url) || (typeof value.canonicalName === 'string' ? value.canonicalName.trim() : '') || name;
      const canonicalSlug = slugify(canonicalName || name);
      return name ? { name, canonicalName, canonicalSlug, url, source: 'psychonautwiki-sei' } : null;
    })
    .filter(Boolean)
    .filter((effect) => {
      const key = effect.canonicalSlug || effect.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function normalizeReagents(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.results)) return null;
  const results = value.results
    .map((result) => {
      const reagent = result?.reagent || {};
      const name = typeof reagent.fullName === 'string' && reagent.fullName.trim()
        ? reagent.fullName.trim()
        : typeof reagent.name === 'string' && reagent.name.trim()
          ? reagent.name.trim()
          : '';
      if (!name) return null;
      const description = typeof result.description === 'string'
        ? result.description.replace(/\s*\(\d+\)\s*$/, '').trim() || null
        : null;
      return {
        name,
        shortName: typeof reagent.shortName === 'string' && reagent.shortName.trim() ? reagent.shortName.trim() : null,
        isPositive: Boolean(result.isPositive),
        description,
        ...reagentColorsFromDescription(description),
      };
    })
    .filter(Boolean);
  if (!results.length) return null;
  return {
    rawName: typeof value.rawName === 'string' && value.rawName.trim() ? value.rawName.trim() : null,
    results,
  };
}

function normalizeTolerance(value) {
  if (!value || typeof value !== 'object') return null;
  const out = {
    full: typeof value.full === 'string' && value.full.trim() ? value.full.trim() : null,
    half: typeof value.half === 'string' && value.half.trim() ? value.half.trim() : null,
    zero: typeof value.zero === 'string' && value.zero.trim() ? value.zero.trim() : null,
  };
  return out.full || out.half || out.zero ? out : null;
}

function normalizeRoa(roa) {
  if (!roa || typeof roa !== 'object') return null;
  const dose = roa.dose
    ? {
        units: roa.dose.units || null,
        threshold: normalizeDoseScalar(roa.dose.threshold, '<'),
        light: normalizeRange(roa.dose.light),
        common: normalizeRange(roa.dose.common),
        strong: normalizeRange(roa.dose.strong),
        heavy: normalizeDoseScalar(roa.dose.heavy, '>'),
      }
    : null;
  const duration = roa.duration
    ? {
        onset: normalizePhase(roa.duration.onset),
        comeup: normalizePhase(roa.duration.comeup),
        peak: normalizePhase(roa.duration.peak),
        offset: normalizePhase(roa.duration.offset),
        afterglow: normalizePhase(roa.duration.afterglow),
        total: normalizePhase(roa.duration.total),
        duration: normalizePhase(roa.duration.duration),
      }
    : null;
  const hasDose =
    dose &&
    (dose.threshold != null || dose.light || dose.common || dose.strong || dose.heavy != null);
  const hasDuration =
    duration &&
    (duration.onset ||
      duration.comeup ||
      duration.peak ||
      duration.offset ||
      duration.afterglow ||
      duration.total ||
      duration.duration);
  if (!hasDose && !hasDuration) return null;
  return {
    name: roa.name || null,
    dose: hasDose ? dose : null,
    duration: hasDuration ? duration : null,
  };
}

function normalizeSubstance(substance) {
  if (!substance || typeof substance !== 'object') return null;
  const name = typeof substance.name === 'string' ? substance.name.trim() : '';
  if (!name) return null;
  const substanceUrl = typeof substance.url === 'string' ? substance.url : null;
  const substanceSlug = slugify(wikiTitleFromUrl(substanceUrl) || name);
  const roas = Array.isArray(substance.roas)
    ? substance.roas.map(normalizeRoa).filter(Boolean)
    : [];
  // Skip substances with no useful data.
  if (!roas.length) return null;
  const commonNames = Array.isArray(substance.commonNames)
    ? uniqueStrings(substance.commonNames)
    : [];
  const interactions = {
    dangerous: normalizeInteractionNames(substance.dangerousInteractions),
    unsafe: normalizeInteractionNames(substance.unsafeInteractions),
    uncertain: normalizeInteractionNames(substance.uncertainInteractions),
  };
  const classes = substance.class
    ? {
        chemical: Array.isArray(substance.class.chemical)
          ? substance.class.chemical.filter(Boolean)
          : null,
        psychoactive: Array.isArray(substance.class.psychoactive)
          ? substance.class.psychoactive.filter(Boolean)
          : null,
      }
    : null;
  return {
    slug: slugify(name),
    name,
    commonNames,
    url: substanceUrl,
    ...(typeof substance.approved === 'boolean' ? { approved: substance.approved } : {}),
    summary: typeof substance.summary === 'string' && substance.summary.trim() ? substance.summary.trim() : null,
    addictionPotential:
      typeof substance.addictionPotential === 'string' && substance.addictionPotential.trim()
        ? substance.addictionPotential.trim()
        : null,
    crossTolerances: uniqueStrings(substance.crossTolerances),
    tolerance: normalizeTolerance(substance.tolerance),
    interactions,
    subjectiveEffects: normalizeSubjectiveEffects(substance.effects || substance.subjectiveEffects)
      .filter((effect) => effect.canonicalSlug !== substanceSlug && effect.url !== substanceUrl),
    reagents: normalizeReagents(substance.reagents),
    class: classes,
    roas,
  };
}

async function fetchPsychonautWiki() {
  const availableFields = await fetchPsychonautWikiSubstanceFields(PW_ENDPOINT, fetch, {
    'User-Agent': USER_AGENT,
  });
  const query = buildPsychonautWikiQuery(availableFields);
  const response = await fetch(PW_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      // Identify ourselves in the logs per PW's API etiquette.
      'User-Agent': USER_AGENT,
    },
    body: JSON.stringify({ query }),
  });
  if (!response.ok) {
    throw new Error(`PW API responded ${response.status} ${response.statusText}`);
  }
  const payload = await response.json();
  if (payload.errors) {
    throw new Error(`PW API errors: ${JSON.stringify(payload.errors)}`);
  }
  const substances = payload?.data?.substances;
  if (!Array.isArray(substances)) {
    throw new Error('PW API response missing data.substances');
  }
  return substances;
}

async function main() {
  console.log(`Fetching from ${PW_ENDPOINT} …`);
  const rawSubstances = await fetchPsychonautWiki();
  console.log(`Received ${rawSubstances.length} substances from PsychonautWiki.`);
  const normalized = rawSubstances
    .map((substance) => normalizeSubstance(substance))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));

  let previousSnapshot = null;
  let previousEffectCount = 0;
  try {
    previousSnapshot = await loadReferenceDataset(projectRoot);
    previousEffectCount = (previousSnapshot.sources.psychonautwiki.substances || []).reduce(
      (count, substance) => count + (substance.subjectiveEffects?.length || 0),
      0,
    );
  } catch {
    // A first sync has no previous snapshot to compare against.
  }
  if (previousSnapshot && previousEffectCount > 0) {
    const previousBySlug = new Map(
      (previousSnapshot.sources.psychonautwiki.substances || []).map((substance) => [substance.slug, substance]),
    );
    for (const substance of normalized) {
      const previous = previousBySlug.get(substance.slug);
      if (previous?.subjectiveEffects?.length && !substance.subjectiveEffects?.length) {
        // The GraphQL API currently returns the substance page itself from
        // `effects`, instead of the historical Subjective Effect Index links.
        // Keep the last known effect links until that upstream field recovers.
        substance.subjectiveEffects = previous.subjectiveEffects;
      }
    }
  }
  const effectCount = normalized.reduce((count, substance) => count + (substance.subjectiveEffects?.length || 0), 0);
  console.log(`Collected ${effectCount} PsychonautWiki SEI effect links.`);
  if (effectCount === 0) {
    throw new Error('PsychonautWiki returned no SEI effect links; refusing to overwrite the existing snapshot.');
  }
  if (previousEffectCount > 0 && effectCount < previousEffectCount * 0.75) {
    throw new Error(
      `PsychonautWiki effect coverage dropped from ${previousEffectCount} to ${effectCount}; refusing to overwrite the existing snapshot.`,
    );
  }

  // Deduplicate by slug; keep the first and warn about the rest.
  const seen = new Map();
  for (const entry of normalized) {
    if (seen.has(entry.slug)) {
      console.warn(`  dropping duplicate slug "${entry.slug}" (name: ${entry.name})`);
      continue;
    }
    seen.set(entry.slug, entry);
  }

  const output = {
    source: 'psychonautwiki',
    license: 'CC-BY-SA-4.0',
    attribution: 'Data from PsychonautWiki — https://psychonautwiki.org/',
    fetchedAt: new Date().toISOString(),
    substances: [...seen.values()],
  };

  await writeReferenceSource(projectRoot, 'psychonautwiki', output);
  console.log(`Wrote ${output.substances.length} substances to src/generated/reference-data.json`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
