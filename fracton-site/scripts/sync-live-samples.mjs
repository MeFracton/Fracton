import { pathToFileURL } from 'node:url';
import { generateSampleStatistics } from './generate-sample-statistics.mjs';
import {
	fetchSourceRecordsForSync,
	prepareGatewaySampleRecords,
	prepareSampleAlerts,
	prepareLiveRecordsForImport,
	SOURCE_CONFIG,
} from './live-samples-gateway.mjs';
import {
	commitImportedSource,
	liveSampleStoreSummary,
	readSampleStore,
	repairUnavailableMedia,
	sourceIdentityFor,
	upgradeChemicalStructureMedia,
	withLiveSampleSyncLock,
} from './live-sample-storage.mjs';

const parseArguments = (argv) => {
	const options = { refreshImages: false, dryRun: false, full: false, repairStructures: false, upgradeStructures: false, repairDruglab: false };
	for (const argument of argv) {
		if (argument === '--refresh-images') options.refreshImages = true;
		else if (argument === '--dry-run') options.dryRun = true;
		else if (argument === '--full') options.full = true;
		else if (argument === '--repair-structures') options.repairStructures = true;
		else if (argument === '--upgrade-structures') options.upgradeStructures = true;
		else if (argument === '--repair-druglab') options.repairDruglab = true;
		else if (argument.startsWith('--source=')) options.sources = argument.slice('--source='.length).split(',').map((value) => value.trim()).filter(Boolean);
		else if (argument.startsWith('--sources=')) options.sources = argument.slice('--sources='.length).split(',').map((value) => value.trim()).filter(Boolean);
	}
	return options;
};

// Only new samples are fetched: crawling stops at the newest sample already
// stored for a source. A two-week margin catches reports a source publishes
// with an earlier date; samples already stored are skipped, except those below.
const NEW_RECORD_MARGIN_DAYS = 14;
// Drug Lab France publishes a result with a stock picture and adds the real photo days or weeks later.
const LATE_PHOTO_DAYS = { druglab: 120 };
const cutoffDateFor = (records, marginDays = NEW_RECORD_MARGIN_DAYS) => {
	const newest = records
		.map((record) => String(record?.date || '').match(/^\d{4}-\d{2}-\d{2}/)?.[0] || '')
		.filter(Boolean)
		.sort()
		.at(-1);
	if (!newest) return '';
	const date = new Date(`${newest}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() - marginDays);
	return date.toISOString().slice(0, 10);
};

const formatFailures = (failures) => (failures || []).map((failure) => {
	if (typeof failure === 'string') return failure;
	return `${failure.sourceKey || failure.sourceId || 'record'}: ${failure.message || 'unknown failure'}`;
});

const sync = async (options) => withLiveSampleSyncLock(async () => {
	const totals = await syncSources(options);
	if (!options.dryRun) {
		try {
			const { buildLibrary } = await import('./pill-library.mjs');
			console.log('Photo index:', await buildLibrary(await readSampleStore()));
		} catch (error) {
			console.warn('[pill photos] Could not refresh the index. Keeping the last edition.', error);
			totals.failures.push('Photo index update failed.');
		}
	}
	return totals;
});

const syncSources = async (options) => {
	const sourceIds = options.sources?.length ? options.sources : Object.keys(SOURCE_CONFIG);
	const unknown = sourceIds.filter((sourceId) => !Object.hasOwn(SOURCE_CONFIG, sourceId));
	if (unknown.length) throw new Error(`Unknown source(s): ${unknown.join(', ')}`);
	const startedAt = new Date().toISOString();
	const store = await readSampleStore();
	const totals = {
		entriesInspected: 0,
		newCount: 0,
		updatedCount: 0,
		unchangedCount: 0,
		imagesDownloaded: 0,
		imageFallbacks: 0,
		failures: [],
	};
	console.log(`Sync started ${startedAt}`);
	console.log(`Sources: ${sourceIds.map((sourceId) => SOURCE_CONFIG[sourceId].label).join(', ')}`);
	if (options.dryRun) console.log('Dry run: source records will be crawled but not persisted.');
	if (options.full) console.log('Full crawl requested: every available source page/API period will be inspected.');
	if (options.repairStructures) {
		if (options.dryRun) throw new Error('--repair-structures cannot be combined with --dry-run.');
		console.log('Repairing persisted sample media without crawling upstream source listings.');
		const result = await repairUnavailableMedia({ sourceIds: options.sources || [] });
		totals.entriesInspected = result.inspected;
		totals.updatedCount = result.repairedRecords;
		totals.imagesDownloaded = result.imagesDownloaded;
		totals.imageFallbacks = result.repairedRecords;
		totals.failures = formatFailures(result.failures);
		console.log(`Entries inspected: ${result.inspected}`);
		console.log(`Updated with local media: ${result.repairedRecords}`);
		console.log(`Repair groups: ${result.groups}`);
		console.log(`Images downloaded: ${result.imagesDownloaded}`);
		console.log(`Failures: ${totals.failures.length}`);
		if (totals.failures.length) for (const failure of totals.failures) console.log(`- ${failure}`);
		const summary = await liveSampleStoreSummary();
		console.log(`Stored records: ${summary.recordCount}`);
		return totals;
	}
	if (options.upgradeStructures) {
		if (options.dryRun) throw new Error('--upgrade-structures cannot be combined with --dry-run.');
		console.log('Upgrading persisted low-resolution chemical structures to exact local ChEBI SVGs.');
		const result = await upgradeChemicalStructureMedia({ sourceIds: options.sources || [] });
		totals.entriesInspected = result.inspected;
		totals.updatedCount = result.upgradedRecords;
		totals.imagesDownloaded = result.imagesDownloaded;
		totals.failures = formatFailures(result.failures);
		console.log(`Entries inspected: ${result.inspected}`);
		console.log(`Updated with local ChEBI structures: ${result.upgradedRecords}`);
		console.log(`Unique structure downloads: ${result.groups}`);
		console.log(`Images downloaded: ${result.imagesDownloaded}`);
		console.log(`Failures: ${totals.failures.length}`);
		if (totals.failures.length) for (const failure of totals.failures) console.log(`- ${failure}`);
		const summary = await liveSampleStoreSummary();
		console.log(`Stored records: ${summary.recordCount}`);
		return totals;
	}
	if (options.repairDruglab) {
		if (sourceIds.length !== 1 || sourceIds[0] !== 'druglab') throw new Error('--repair-druglab requires --source=druglab.');
		if (options.dryRun) throw new Error('--repair-druglab cannot be combined with --dry-run.');
		console.log('Repairing persisted Drug Lab substance lists and source illustrations from the stored archive index.');
		const existingByKey = new Map(store.records
			.filter((record) => record?.sourceId === 'druglab')
			.map((record) => [sourceIdentityFor(record), record]));
		// The importer already refreshed stored records; keep this repair local so a slow upstream cannot delay it.
		const indexRecords = Array.from(existingByKey.values());
		const repairRecords = indexRecords.flatMap((tile) => {
			const existing = existingByKey.get(sourceIdentityFor(tile));
			if (!existing) return [];
			const localPaths = [
				tile.imageLocalPath,
				...(Array.isArray(tile.imageLocalSources) ? tile.imageLocalSources : []),
				...(Array.isArray(tile.imageAssets) ? tile.imageAssets.map((asset) => asset?.localPath) : []),
			].map((value) => String(value || '').trim()).filter(Boolean);
			const hasForeignLocalAsset = localPaths.some((value) => !/\/live-samples\/images\/druglab(?:\/|$)/iu.test(value));
			// Rebuild every non-photo Drug Lab visual from the detected substance; only confirmed photos are kept.
			const needsStructure = tile.imageType !== 'photo';
			const needsPhotoRepair = tile.imageType === 'photo' && hasForeignLocalAsset;
			return [{
				...existing,
				title: tile.title || existing.title,
				claimedText: tile.claimedText || existing.claimedText,
				claimedSubstances: tile.claimedSubstances?.length ? tile.claimedSubstances : existing.claimedSubstances,
				detectedText: tile.detectedText || existing.detectedText,
				detectedSubstances: tile.detectedSubstances?.length ? tile.detectedSubstances : existing.detectedSubstances,
				displaySubstance: tile.displaySubstance || existing.displaySubstance,
				imageUrl: needsStructure ? '' : (tile.imageUrl || existing.imageUrl),
				imageSources: needsStructure ? [] : (tile.imageSources?.length ? tile.imageSources : existing.imageSources),
				imageExcludedSources: tile.imageExcludedSources?.length ? tile.imageExcludedSources : existing.imageExcludedSources,
				imageType: needsStructure ? 'none' : (tile.imageType || existing.imageType),
				imageAlt: tile.imageAlt || existing.imageAlt,
				...(needsStructure ? {
					imageAssets: [],
					imageLocalPath: '',
					imageLocalSources: [],
					chemicalStructureUrl: '',
					structureSubstance: '',
					imageImportState: 'unavailable',
					imageImportError: 'Source illustration excluded; awaiting chemical-structure fallback.',
				} : needsPhotoRepair ? {
					imageAssets: [],
					imageLocalPath: '',
					imageLocalSources: [],
					imageOriginalUrl: tile.imageUrl || existing.imageUrl || '',
					imageOriginalSources: tile.imageUrl ? [tile.imageUrl] : [],
					chemicalStructureUrl: '',
					imageImportState: 'pending',
					imageImportError: '',
				} : {}),
			}];
		});
		const metadataResult = await commitImportedSource({
			sourceId: 'druglab',
			records: repairRecords,
			inspected: repairRecords.length,
			startedAt,
			options: { mode: 'metadata-repair', skipImages: true },
		});
		const photoRepairRecords = repairRecords.filter((record) => record.imageImportState === 'pending' && record.imageType === 'photo');
		const photoResult = photoRepairRecords.length
			? await commitImportedSource({
				sourceId: 'druglab',
				records: photoRepairRecords,
				inspected: photoRepairRecords.length,
				startedAt,
				options: { mode: 'media-repair', refreshImages: false },
			})
			: { updatedCount: 0, imagesDownloaded: 0, failures: [] };
		const mediaResult = await repairUnavailableMedia({ sourceIds: ['druglab'] });
		totals.entriesInspected = metadataResult.inspected;
		totals.newCount = metadataResult.newCount;
		totals.updatedCount = metadataResult.updatedCount + photoResult.updatedCount + mediaResult.repairedRecords;
		totals.unchangedCount = metadataResult.unchangedCount;
		totals.imagesDownloaded = photoResult.imagesDownloaded + mediaResult.imagesDownloaded;
		totals.imageFallbacks = mediaResult.repairedRecords;
		totals.failures = [...formatFailures(metadataResult.failures), ...formatFailures(photoResult.failures), ...formatFailures(mediaResult.failures)];
		console.log(`Drug Lab records inspected: ${metadataResult.inspected}`);
		console.log(`Metadata records updated: ${metadataResult.updatedCount}`);
		console.log(`Stale photo assets repaired: ${photoResult.updatedCount}`);
		console.log(`Chemical structures repaired: ${mediaResult.repairedRecords}`);
		console.log(`Images downloaded: ${mediaResult.imagesDownloaded}`);
		console.log(`Failures: ${totals.failures.length}`);
		if (totals.failures.length) for (const failure of totals.failures) console.log(`- ${failure}`);
		const statistics = await generateSampleStatistics();
		console.log(`Sample statistics generated for ${Object.keys(statistics.substances).length} substances; anchor date ${statistics.anchorDate}.`);
		const summary = await liveSampleStoreSummary();
		console.log(`Stored records: ${summary.recordCount}`);
		return totals;
	}

	for (const sourceId of sourceIds) {
		const label = SOURCE_CONFIG[sourceId].label;
		const sourceStartedAt = new Date().toISOString();
		const knownSourceRecords = store.records.filter((record) => String(record?.sourceId || '') === sourceId);
		const mode = options.full || !knownSourceRecords.length ? 'full' : 'incremental';
		const cutoffDate = mode === 'incremental' ? cutoffDateFor(knownSourceRecords) : '';
		const knownIds = new Set(knownSourceRecords.flatMap((record) => [record?.sourceRecordId, record?.id]).filter(Boolean).map(String));
		const skipKnown = mode === 'incremental' && !options.refreshImages;
		const photoCutoffDate = skipKnown && LATE_PHOTO_DAYS[sourceId] ? cutoffDateFor(knownSourceRecords, LATE_PHOTO_DAYS[sourceId]) : '';
		const awaitingPhotoIds = new Set(photoCutoffDate ? knownSourceRecords.filter((record) => record.imageType !== 'photo' && record.date >= photoCutoffDate).map((record) => String(record.sourceRecordId || record.id)) : []);
		console.log(`[${label}] sync mode: ${mode}${cutoffDate ? `; new samples since ${cutoffDate}` : ''}`);
		if (skipKnown) console.log(`[${label}] samples already stored are skipped; only new ones are imported.`);
		if (awaitingPhotoIds.size) console.log(`[${label}] looking for a photo added later for ${awaitingPhotoIds.size} samples since ${photoCutoffDate}.`);
		console.log(`[${label}] crawling the first-party archive/API…`);
		try {
			const rawRecords = await fetchSourceRecordsForSync(sourceId, { mode, cutoffDate, knownIds, skipKnown, photoCutoffDate, awaitingPhotoIds });
			const records = prepareLiveRecordsForImport(rawRecords);
			console.log(`[${label}] records discovered: ${records.length}`);
			if (options.dryRun) {
				totals.entriesInspected += records.length;
				continue;
			}
			const result = await commitImportedSource({
				sourceId,
				records,
				inspected: records.length,
				startedAt: sourceStartedAt,
				options: { refreshImages: options.refreshImages, mode, cutoffDate, skipImages: options.skipImages, skipExisting: skipKnown },
			});
			totals.entriesInspected += result.inspected;
			totals.newCount += result.newCount;
			totals.updatedCount += result.updatedCount;
			totals.unchangedCount += result.unchangedCount;
			totals.imagesDownloaded += result.imagesDownloaded;
			totals.imageFallbacks += result.imageFallbacks;
			totals.failures.push(...formatFailures(result.failures));
			console.log(`[${label}] inspected ${result.inspected}; new ${result.newCount}; updated ${result.updatedCount}; unchanged ${result.unchangedCount}; images ${result.imagesDownloaded}; structure fallbacks ${result.imageFallbacks}; failures ${result.failures.length}`);
		} catch (error) {
			const message = `${sourceId}: ${String(error?.message || error)}`;
			totals.failures.push(message);
			console.error(`[${label}] failed: ${message}`);
		}
	}

	const completedAt = new Date().toISOString();
	console.log(`Entries inspected: ${totals.entriesInspected}`);
	console.log(`New: ${totals.newCount}`);
	console.log(`Updated: ${totals.updatedCount}`);
	console.log(`Unchanged: ${totals.unchangedCount}`);
	console.log(`Images downloaded: ${totals.imagesDownloaded}`);
	console.log(`Chemical-structure fallbacks: ${totals.imageFallbacks}`);
	console.log(`Failures: ${totals.failures.length}`);
	console.log(`Sync completed ${completedAt}`);
	if (totals.failures.length) {
		console.log('Failure details:');
		for (const failure of totals.failures) console.log(`- ${failure}`);
	}
	if (!options.dryRun) {
		const statistics = await generateSampleStatistics();
		console.log(`Sample statistics generated for ${Object.keys(statistics.substances).length} substances; anchor date ${statistics.anchorDate}.`);
		const summary = await liveSampleStoreSummary();
		console.log(`Stored records: ${summary.recordCount}`);
		for (const [sourceId, count] of Object.entries(summary.sourceCounts || {})) console.log(`  ${SOURCE_CONFIG[sourceId]?.label || sourceId}: ${count}`);
		// Format the records now and save them, so the server only has to load the result.
		await prepareGatewaySampleRecords();
		console.log('Formatted records saved for the server.');
		const { alerts } = await prepareSampleAlerts();
		console.log(`Sample alerts: ${alerts.length}`);
	}
	return totals;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const result = await sync(parseArguments(process.argv.slice(2)));
		if (result.failures.length) process.exitCode = 1;
	} catch (error) {
		console.error(`Sync could not start: ${String(error?.message || error)}`);
		process.exitCode = 1;
	}
}

export { sync };
