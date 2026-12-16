import { loadReferenceDataset, writeReferenceDataset } from './lib/reference-dataset.mjs';

const projectRoot = process.cwd();
const dataset = await loadReferenceDataset(projectRoot);
const written = await writeReferenceDataset(projectRoot, dataset);

for (const [key, source] of Object.entries(written.sources)) {
  const count = Array.isArray(source.substances)
    ? source.substances.length
    : Array.isArray(source.effects)
    ? source.effects.length
      : Array.isArray(source.entries)
        ? source.entries.length
      : 0;
  console.log(`[build-reference-dataset] ${key}: ${count} records`);
}
console.log(`[build-reference-dataset] wrote src/generated/reference-data.json`);
