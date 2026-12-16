export function text(value) {
  return value == null ? '' : String(value).trim();
}

export function slugify(value) {
  return text(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const TAG_LABELS = {
  'class-antidepressants': 'Antidepressant',
  'class-antipsychotic': 'Antipsychotic',
  'class-barbiturate': 'Barbiturate',
  'class-benzodiazepine': 'Benzodiazepine',
  'class-cannabinoid': 'Cannabinoid',
  'class-common': 'Common',
  'class-deliriant': 'Deliriant',
  'class-depressant': 'Depressant',
  'class-dissociative': 'Dissociative',
  'class-empathogen': 'Empathogen',
  'class-entactogen': 'Entactogen',
  'class-eugeroics': 'Eugeroic',
  'class-habit': 'Habit-forming',
  'class-hallucinogens': 'Hallucinogen',
  'class-hypnotic': 'Hypnotic',
  'class-inactive': 'Inactive',
  'class-nootropic': 'Nootropic',
  'class-oneirogen': 'Oneirogen',
  'class-opioid': 'Opioid',
  'class-psychedelic': 'Psychedelic',
  'class-research': 'Research',
  'class-ssri': 'SSRI',
  'class-stimulant': 'Stimulant',
  'class-supplement': 'Supplement',
  'class-tentative': 'Tentative',
};

const TAG_BY_NORMALIZED_VALUE = {
  antidepressant: 'class-antidepressants',
  antidepressants: 'class-antidepressants',
  antipsychotic: 'class-antipsychotic',
  antipsychotics: 'class-antipsychotic',
  barbiturate: 'class-barbiturate',
  barbiturates: 'class-barbiturate',
  benzodiazepine: 'class-benzodiazepine',
  benzodiazepines: 'class-benzodiazepine',
  cannabinoid: 'class-cannabinoid',
  cannabinoids: 'class-cannabinoid',
  common: 'class-common',
  deliriant: 'class-deliriant',
  deliriants: 'class-deliriant',
  depressant: 'class-depressant',
  depressants: 'class-depressant',
  dissociative: 'class-dissociative',
  dissociatives: 'class-dissociative',
  empathogen: 'class-empathogen',
  empathogens: 'class-empathogen',
  entactogen: 'class-entactogen',
  entactogens: 'class-entactogen',
  eugeroic: 'class-eugeroics',
  eugeroics: 'class-eugeroics',
  'habit-forming': 'class-habit',
  habit: 'class-habit',
  hallucinogen: 'class-hallucinogens',
  hallucinogens: 'class-hallucinogens',
  hypnotic: 'class-hypnotic',
  hypnotics: 'class-hypnotic',
  inactive: 'class-inactive',
  nootropic: 'class-nootropic',
  nootropics: 'class-nootropic',
  oneirogen: 'class-oneirogen',
  oneirogens: 'class-oneirogen',
  opioid: 'class-opioid',
  opioids: 'class-opioid',
  psychedelic: 'class-psychedelic',
  psychedelics: 'class-psychedelic',
  research: 'class-research',
  'research-chemical': 'class-research',
  'research-chemicals': 'class-research',
  ssri: 'class-ssri',
  ssris: 'class-ssri',
  stimulant: 'class-stimulant',
  stimulants: 'class-stimulant',
  supplement: 'class-supplement',
  supplements: 'class-supplement',
  tentative: 'class-tentative',
};

const TRIPSIT_ALIAS_KEYS = {
  '4-mmc-mephedrone': ['mephedrone', '4-mmc'],
  'alprazolam-xanax': ['alprazolam', 'xanax'],
  'cannabis-thc': ['cannabis', 'marijuana', 'thc'],
  'clonazepam-klonopin': ['clonazepam', 'klonopin'],
  'diazepam-valium': ['diazepam', 'valium'],
  'dextromethorphan': ['dxm'],
  dxm: ['dextromethorphan'],
  'ghb-gbl': ['ghb', 'gbl'],
  'heroin-diamorphine': ['heroin', 'diamorphine'],
  'lorazepam-ativan': ['lorazepam', 'ativan'],
  'nitrous-oxide': ['nitrous'],
  'psilocybin-mushrooms': ['mushrooms', 'psilocybin'],
};

function splitClassValue(value) {
  return text(value)
    .split(/[\/,;|]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function tagForValue(value) {
  const key = slugify(value);
  return TAG_BY_NORMALIZED_VALUE[key] || null;
}

export function mergeTagIds(...tagLists) {
  const seen = new Set();
  const out = [];
  for (const tags of tagLists) {
    for (const tag of Array.isArray(tags) ? tags : []) {
      if (!tag || seen.has(tag)) continue;
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

export function tagIdsFromClassValue(classValue) {
  return mergeTagIds(splitClassValue(classValue).map(tagForValue).filter(Boolean));
}

export function tagIdsFromPwClass(pwClass) {
  if (typeof pwClass === 'string') return tagIdsFromClassValue(pwClass);
  if (!pwClass || typeof pwClass !== 'object') return [];
  return mergeTagIds(
    Array.isArray(pwClass.psychoactive) ? pwClass.psychoactive.map(tagForValue).filter(Boolean) : [],
    Array.isArray(pwClass.chemical) ? pwClass.chemical.map(tagForValue).filter(Boolean) : [],
  );
}

export function tagIdsFromTripSitCategories(categories) {
  return mergeTagIds((Array.isArray(categories) ? categories : []).map(tagForValue).filter(Boolean));
}

export function buildSubstanceTags({ classValue = '', categories = [], pwClass = null, tripSitCategories = [] } = {}) {
  return mergeTagIds(
    tagIdsFromPwClass(pwClass),
    tagIdsFromClassValue(classValue),
    tagIdsFromTripSitCategories(categories),
    tagIdsFromTripSitCategories(tripSitCategories),
  );
}

export function readableClassFromTagIds(tags) {
  return (Array.isArray(tags) ? tags : [])
    .map((tag) => TAG_LABELS[tag] || '')
    .filter(Boolean)
    .join(' / ');
}

export function pwClassString(pwClass) {
  if (!pwClass || typeof pwClass !== 'object') return '';
  const psychoactive = Array.isArray(pwClass.psychoactive) ? pwClass.psychoactive.filter(Boolean) : [];
  if (psychoactive.length) return psychoactive.join(' / ');
  const chemical = Array.isArray(pwClass.chemical) ? pwClass.chemical.filter(Boolean) : [];
  return chemical.join(' / ');
}

function keysForTripSitEntry(entry) {
  return [
    entry?.slug,
    entry?.name,
    entry?.tripSitName,
    ...(Array.isArray(entry?.commonNames) ? entry.commonNames : []),
  ].map(slugify).filter(Boolean);
}

export function buildTripSitLookup(substances) {
  const lookup = new Map();
  for (const entry of Array.isArray(substances) ? substances : []) {
    for (const key of keysForTripSitEntry(entry)) {
      if (!lookup.has(key)) lookup.set(key, entry);
    }
  }
  return lookup;
}

export function findTripSitMatch(subject, lookup) {
  if (!subject || !lookup) return null;
  const baseKeys = [
    subject.slug,
    subject.id,
    subject.pwSlug,
    subject.siteSlug,
    subject.name,
    subject.title,
    subject.tripSitSlug,
    subject.tripSitName,
    ...(Array.isArray(subject.aliases) ? subject.aliases : []),
    ...(Array.isArray(subject.commonNames) ? subject.commonNames : []),
  ].map(slugify).filter(Boolean);
  const keys = mergeTagIds(
    baseKeys,
    baseKeys.flatMap((key) => TRIPSIT_ALIAS_KEYS[key] || []),
  );
  return keys.map((key) => lookup.get(key)).find(Boolean) || null;
}
