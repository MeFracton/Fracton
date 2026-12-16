import fs from 'node:fs/promises';
import path from 'node:path';

export const REFERENCE_DATASET_SCHEMA_VERSION = 1;
export const REFERENCE_DATASET_FILENAME = 'reference-data.json';

const sourceKeys = ['psychonautwiki', 'tripsit', 'effectindex', 'substancewiki'];

const emptySource = (source) => ({
  schemaVersion: REFERENCE_DATASET_SCHEMA_VERSION,
  source,
  license: '',
  attribution: '',
  fetchedAt: '',
});

const readJson = async (filePath) => {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
};

const normalizedSource = (source, key) => ({
  ...emptySource(key),
  ...(source && typeof source === 'object' ? source : {}),
  schemaVersion: REFERENCE_DATASET_SCHEMA_VERSION,
  source: key,
});

export const normalizeReferenceDataset = (value) => {
  const rawSources = value?.sources && typeof value.sources === 'object' ? value.sources : {};
  const sources = Object.fromEntries(
    sourceKeys.map((key) => [key, normalizedSource(rawSources[key], key)]),
  );
  return {
    schemaVersion: REFERENCE_DATASET_SCHEMA_VERSION,
    generatedAt: typeof value?.generatedAt === 'string' ? value.generatedAt : '',
    sources,
  };
};

/* Read the canonical dataset. Older files are only read once, to migrate them. */
export const loadReferenceDataset = async (projectRoot = process.cwd()) => {
  const generatedDir = path.resolve(projectRoot, 'src/generated');
  const canonicalPath = path.join(generatedDir, REFERENCE_DATASET_FILENAME);
  const canonical = await readJson(canonicalPath);
  if (canonical) return normalizeReferenceDataset(canonical);

  const [psychonautwiki, tripsit, effectindex] = await Promise.all([
    readJson(path.join(generatedDir, 'psychonautwiki.json')),
    readJson(path.join(generatedDir, 'tripsit.json')),
    readJson(path.join(generatedDir, 'effectindex.json')),
  ]);

  return normalizeReferenceDataset({
    generatedAt: '',
    sources: { psychonautwiki, tripsit, effectindex },
  });
};

export const writeReferenceDataset = async (projectRoot, dataset) => {
  const generatedDir = path.resolve(projectRoot, 'src/generated');
  const canonicalPath = path.join(generatedDir, REFERENCE_DATASET_FILENAME);
  const normalized = normalizeReferenceDataset({
    ...dataset,
    generatedAt: new Date().toISOString(),
  });
  await fs.mkdir(generatedDir, { recursive: true });
  await fs.writeFile(canonicalPath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
  return normalized;
};

export const writeReferenceSource = async (projectRoot, sourceKey, source) => {
  if (!sourceKeys.includes(sourceKey)) throw new Error(`Unknown reference source: ${sourceKey}`);
  const current = await loadReferenceDataset(projectRoot);
  current.sources[sourceKey] = normalizedSource(source, sourceKey);
  return writeReferenceDataset(projectRoot, current);
};

export const referenceSource = (dataset, sourceKey) =>
  normalizeReferenceDataset(dataset).sources[sourceKey] || emptySource(sourceKey);
