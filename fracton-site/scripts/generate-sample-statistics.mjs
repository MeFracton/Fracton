import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { useDimsStatistics } from '../src/lib/dims-statistics.mjs';
import { standardiseStatistics } from '../src/lib/sample-combined.mjs';
import { createSubstanceResolver, reconcileSampleLabels } from '../src/lib/sample-labels.mjs';
import { formatSampleRecord } from '../src/lib/sample-record-format.mjs';
import { buildSampleStatisticsDataset, projectSampleStatisticsRecords } from '../src/lib/sample-statistics.mjs';
import { STATISTICS_FORMAT, packStatistics } from '../src/lib/sample-statistics-dataset.mjs';

const fromRoot = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const RECORDS = fromRoot('data/live-samples/records.json');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

/** Reads what the statistics are made from besides the samples: TEDI's tables, the Dutch report and yearly reports. */
export const readStatisticsInput = async (folder = fromRoot('data/statistics')) => {
	const [tedi, dims, reports] = await Promise.all(['tedi', 'dims', 'yearly-reports'].map((name) => readJson(path.join(folder, `${name}.json`))));
	return { tedi, dims, reports };
};

/**
 * Writes the dataset behind Samples > Stats. Every version has its own folder and `current.json` names the one in use,
 * so nobody ever gets half of an update. The version before it stays for requests that are still running.
 */
export const writeStatistics = async ({ records, generatedAt = '', directory = fromRoot('data/live-samples/statistics'), input, index }) => {
	const { tedi, dims: dimsReport, reports } = input || await readStatisticsInput(), substances = index || await readJson(fromRoot('public/substance-search.json'));
	const resolver = createSubstanceResolver(substances), data = reconcileSampleLabels({ records, reports }, resolver);
	const files = packStatistics({ ...standardiseStatistics({ data, tedi, dims: useDimsStatistics(dimsReport), resolver }), dimsReport }, { index: substances, generatedAt });
	const bodies = [...files].map(([name, content]) => [name, JSON.stringify(content)]), hash = createHash('sha256');
	for (const [name, body] of bodies) hash.update(name).update(body);
	const version = hash.digest('hex').slice(0, 16), target = path.join(directory, version), pointer = path.join(directory, 'current.json');
	const previous = existsSync(pointer) ? (await readJson(pointer).catch(() => ({}))).version : '';
	if (!existsSync(target)) {
		const making = `${target}.new`;
		await rm(making, { recursive: true, force: true });
		for (const folder of new Set(bodies.map(([name]) => path.dirname(name)))) await mkdir(path.join(making, folder), { recursive: true });
		for (const [name, body] of bodies) await writeFile(path.join(making, `${name}.json`), body);
		await rename(making, target);
	}
	await writeFile(`${pointer}.new`, JSON.stringify({ format: STATISTICS_FORMAT, version, generatedAt, files: bodies.length }));
	await rename(`${pointer}.new`, pointer);
	for (const name of await readdir(directory)) if (/^[a-f0-9]{16}(?:\.new)?$/.test(name) && name !== version && name !== previous) await rm(path.join(directory, name), { recursive: true, force: true });
	return { version, files: bodies.length };
};

const readStore = async (inputPath) => {
	const store = await readJson(inputPath);
	// The same formatting repairs the Samples page applies.
	store.records = (Array.isArray(store.records) ? store.records : []).map(formatSampleRecord);
	return store;
};
const writeFromStore = (store, options) => writeStatistics({ records: projectSampleStatisticsRecords(store.records), generatedAt: store.generatedAt, ...options });

/** Only the dataset behind Samples > Stats, for new TEDI tables or yearly reports. */
export const refreshStatistics = async ({ inputPath = RECORDS, ...options } = {}) => writeFromStore(await readStore(inputPath), options);

export const generateSampleStatistics = async ({ inputPath = RECORDS, outputPath = fromRoot('src/generated/sample-statistics.json'), ...options } = {}) => {
	const store = await readStore(inputPath), dataset = buildSampleStatisticsDataset(store);
	await writeFile(outputPath, `${JSON.stringify(dataset)}\n`);
	await writeFromStore(store, options);
	return dataset;
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
	if (process.argv.includes('--dataset')) {
		const { version, files } = await refreshStatistics();
		console.log(`Generated the statistics dataset ${version} (${files} files).`);
	} else {
		const dataset = await generateSampleStatistics();
		console.log(`Generated sample statistics for ${Object.keys(dataset.substances).length} substances from ${dataset.sources.map((source) => source.label).join(' + ')}.`);
	}
}
