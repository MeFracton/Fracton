import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSampleStatisticsDataset, projectSampleStatisticsRecords } from '../src/lib/sample-statistics.mjs';
import { SAMPLE_SOURCE_CONFIG } from '../src/lib/sample-sources.mjs';
import { encodeSampleOverview } from '../src/lib/sample-statistics-transport.mjs';
import { formatSampleRecord } from '../src/lib/sample-record-format.mjs';

export const generateSampleStatistics = async ({ inputPath = 'data/live-samples/records.json', outputPath = 'src/generated/sample-statistics.json', overviewPath = 'public/sample-overview.json', reportsPath = 'data/sample-reports.json' } = {}) => {
	const store = JSON.parse(await readFile(inputPath, 'utf8'));
	// The same formatting repairs the Samples page applies.
	store.records = (Array.isArray(store.records) ? store.records : []).map(formatSampleRecord);
	const dataset = buildSampleStatisticsDataset(store);
	await writeFile(outputPath, `${JSON.stringify(dataset)}\n`);
	const reports = JSON.parse(await readFile(reportsPath, 'utf8'));
	const overview = { schemaVersion: 2, generatedAt: store.generatedAt, sources: SAMPLE_SOURCE_CONFIG, records: projectSampleStatisticsRecords(store.records), reports };
	// Bounded pieces fit the existing offline cache limit as archives grow.
	const directory = path.join(path.dirname(overviewPath), 'sample-statistics');
	await mkdir(directory, { recursive: true });
	const parts = [];
	for (let offset = 0; offset < overview.records.length; offset += 8000) {
		const name = `part-${String(parts.length + 1).padStart(3, '0')}.json`;
		const page = { ...overview, sources: {}, reports: [], records: overview.records.slice(offset, offset + 8000) };
		await writeFile(path.join(directory, name), `${JSON.stringify(encodeSampleOverview(page))}\n`);
		parts.push(`sample-statistics/${name}`);
	}
	await writeFile(overviewPath, `${JSON.stringify({ ...overview, records: undefined, encoding: 'parts-v1', parts })}\n`);
	for (const name of await readdir(directory)) {
		if (/^part-\d+\.json$/.test(name) && !parts.includes(`sample-statistics/${name}`)) await unlink(path.join(directory, name));
	}
	return dataset;
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
	const dataset = await generateSampleStatistics();
	console.log(`Generated sample statistics for ${Object.keys(dataset.substances).length} substances from ${dataset.sources.map((source) => source.label).join(' + ')}.`);
}
