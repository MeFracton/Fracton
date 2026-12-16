import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLiveRecord } from '../src/lib/live-sample-utils.mjs';
import { buildSampleOverview, buildSampleDetail, normalizeSampleEvidence, projectSampleStatisticsRecords, assessAggregateOverlap, sampleStatisticsSubstanceKey } from '../src/lib/sample-statistics.mjs';
import { deduplicateSampleRecords } from '../src/lib/sample-sources.mjs';
import { contentHashFor, sourceIdentityFor } from '../scripts/live-sample-storage.mjs';
import { encodeSampleOverview, decodeSampleOverview } from '../src/lib/sample-statistics-transport.mjs';

const sample = (id, extra = {}) => ({ id, sourceId: 'druglab', sourceRecordId: id, date: '2026-08-01', claimedSubstances: ['MDMA'], detectedSubstances: ['MDMA'], form: 'tablet', sourceUrl: 'https://druglab.fr/resultats/', ...extra });
const overview = (records, filters = {}, reports = []) => buildSampleOverview({ records: projectSampleStatisticsRecords(records), reports }, { range: 'all', ...filters }, { today: '2026-09-09' });

test('offline wire projection round-trips evidence, identities and attribution without loss', () => {
	const dataset = { schemaVersion: 2, generatedAt: '2026-09-09', sources: {}, reports: [], records: projectSampleStatisticsRecords([sample('a'), sample('b', { detectedSubstances: ['Ketamine'] })]) };
	assert.deepEqual(decodeSampleOverview(JSON.parse(JSON.stringify(encodeSampleOverview(dataset)))), dataset);
});

test('warning and aggregate records never enter broad-sample denominators or potency', () => {
	const s = overview([sample('a'), sample('w', { sourceId: 'saferparty', sampleDoses: [{ substance: 'MDMA', value: 900, unit: 'mg' }] }), sample('aggregate', { aggregate: true })]);
	assert.equal(s.tested.count, 1); assert.equal(s.warnings.count, 1); assert.equal(s.measurements.length, 0);
});

test('missing expectations, detection and unsupported capabilities are excluded, not matched', () => {
	const s = overview([sample('a'), sample('ec', { sourceId: 'energycontrol' }), sample('unknown', { claimedSubstances: [], claimedText: 'Unknown substance' }), sample('empty', { detectedSubstances: [], displaySubstance: 'MDMA', title: 'MDMA', summary: 'MDMA was detected' })]);
	assert.equal(s.tested.count, 4); assert.equal(s.tested.soldAsN, 1); assert.equal(s.tested.detectionN, 3); assert.equal(s.tested.outcomes.expectedOnly, 1);
	assert.equal(s.tested.rates.expectedOnly, null);
});

test('outcomes are mutually exclusive and use the assessable denominator at n=20', () => {
	const rows = Array.from({ length: 16 }, (_, i) => sample(String(i)));
	rows.push(sample('extra', { detectedSubstances: ['MDMA', 'Caffeine', 'Caffeine'] }), sample('sub', { detectedSubstances: ['Ketamine'] }), sample('partial', { claimedSubstances: ['MDMA', 'Cocaine'] }), sample('none', { detectedSubstances: [], detectedText: 'No active substance' }));
	const s = overview(rows).tested;
	assert.equal(s.soldAsN, 20); assert.deepEqual(s.outcomes, { expectedOnly: 16, additional: 1, substitution: 1, partial: 1, noneDetected: 1 });
	assert.equal(s.rates.expectedOnly, 80); assert.equal(s.detected.find((r) => r.key === 'caffeine').count, 1);
	assert.equal(s.pairs[0].count, 1); assert.equal(s.substitutions[0].label, 'MDMA → Ketamine');
});

test('original identity wins over republished copies; unresolved republications are excluded', () => {
	const primary = sample('p');
	const copy = sample('copy', { sourceId: 'energycontrol', provenance: { republished: true, upstreamDatasetId: 'druglab', upstreamRecordId: 'p' } });
	assert.deepEqual(deduplicateSampleRecords([copy, primary, primary]), [primary]);
	assert.equal(sourceIdentityFor(copy), sourceIdentityFor(primary));
	assert.equal(overview([copy, primary]).tested.count, 1);
	assert.equal(overview([sample('unknown-copy', { provenance: { republished: true } })]).tested.count, 0);
	const warningCopy = sample('warn-copy', { provenance: { republished: true, upstreamDatasetId: 'saferparty', upstreamRecordId: 'warn-1' } });
	assert.equal(overview([warningCopy]).tested.count, 0); assert.equal(overview([warningCopy]).warnings.count, 1);
});

test('measurement units, forms and methods stay separate; duplicate/conflicting results do not inflate n', () => {
	const dose = { substance: 'MDMA', value: 100, unit: 'mg' };
	const rows = Array.from({ length: 5 }, (_, i) => sample(String(i), { sampleDoses: [dose, dose], sampleDose: 100, sampleDoseUnit: 'mg', doseSubstance: 'MDMA' }));
	rows.push(sample('conflict', { sampleDoses: [dose, { ...dose, value: 200 }] }), sample('powder-mg', { form: 'powder', sampleDoses: [dose] }), sample('ratio', { sampleDoses: [{ ...dose, unit: 'ratio' }] }), sample('no-substance', { sampleDoses: [{ value: 999, unit: 'mg' }] }));
	const s = overview(rows);
	assert.equal(s.measurements.length, 1); assert.equal(s.measurements[0].count, 5); assert.equal(s.measurements[0].median, 100); assert.equal(s.measurements[0].bins.reduce((n, b) => n + b.count, 0), 5);
	assert.equal(s.measurements[0].sufficient, true);
});

test('3-MMC and 4-MMC canonical keys retain direct sold-as and Drug Lab purity evidence', () => {
	assert.equal(sampleStatisticsSubstanceKey('3-MMC'), '3mmc');
	assert.equal(sampleStatisticsSubstanceKey('3mmc'), '3mmc');
	assert.equal(sampleStatisticsSubstanceKey('4-MMC'), 'mephedrone');
	assert.equal(sampleStatisticsSubstanceKey('Mephedrone'), 'mephedrone');
	const records = projectSampleStatisticsRecords([
		sample('3mmc', { claimedSubstances: ['3-MMC'], detectedSubstances: ['3-MMC'], form: 'powder', analysisMethod: 'HPLC', composition: '72% 3-MMC 28% inert' }),
		sample('4mmc', { claimedSubstances: ['4-MMC'], detectedSubstances: ['4-MMC'], form: 'powder', analysisMethod: 'HPLC', composition: '65% 4-MMC 35% inert' }),
	]);
	const dataset = { schemaVersion: 2, generatedAt: '2026-09-09', sources: {}, reports: [], records };
	const sold3 = buildSampleDetail(dataset, { view: 'sold-as', substance: '3-MMC', range: 'all', today: '2026-09-09' });
	const purity3 = buildSampleDetail(dataset, { view: 'content', substance: '3-MMC', unit: '%', range: 'all', today: '2026-09-09' });
	const sold4 = buildSampleDetail(dataset, { view: 'sold-as', substance: '4-MMC', range: 'all', today: '2026-09-09' });
	const purity4 = buildSampleDetail(dataset, { view: 'content', substance: 'mephedrone', unit: '%', range: 'all', today: '2026-09-09' });
	assert.equal(sold3.summary.n, 1); assert.equal(purity3.total, 1); assert.equal(purity3.summary.average, 72);
	assert.equal(sold4.summary.n, 1); assert.equal(purity4.total, 1); assert.equal(purity4.summary.average, 65);
});

test('salt-form substance labels merge in cached evidence and imported records', () => {
	assert.equal(sampleStatisticsSubstanceKey('MDMA-hydrochloride'), 'mdma');
	assert.equal(sampleStatisticsSubstanceKey('2-MMC hydrochloride'), '2mmc');
	const evidence = normalizeSampleEvidence({
		statisticsEvidence: {
			version: 2,
			expected: [{ key: 'mdmahydrochloride', label: 'MDMA-hydrochloride' }],
			detected: [{ key: '2mmchydrochloride', label: '2-MMC-hydrochloride' }],
			detectionKnown: true,
			measurements: [{ substance: 'mdmahydrochloride', value: 100, unit: 'mg/tablet', basis: 'reported content', method: 'source' }],
		},
	});
	assert.deepEqual(evidence.expected, [{ key: 'mdma', label: 'MDMA' }]);
	assert.deepEqual(evidence.detected, [{ key: '2mmc', label: '2-MMC' }]);
	assert.equal(evidence.measurements[0].substance, 'mdma');
	const imported = normalizeLiveRecord(sample('salt', {
		title: 'MDMA-hydrochloride',
		claimedSubstances: ['2-MMC hydrochloride'],
		detectedSubstances: ['MDMA-hydrochlorid'],
	}), '');
	assert.equal(imported.title, 'MDMA');
	assert.deepEqual(imported.claimedSubstances, ['2-MMC']);
	assert.deepEqual(imported.detectedSubstances, ['MDMA']);
});

test('only explicit HPLC powder/crystal compositions become reported percentages', () => {
	const base = sample('hplc', { form: 'poudre', analysisMethod: 'HPLC', detectedSubstances: [], composition: '80% MDMA 20% inert' });
	assert.equal(normalizeSampleEvidence(base).measurements[0].value, 80);
	assert.equal(normalizeSampleEvidence({ ...base, analysisMethod: 'FTIR' }).measurements.length, 0);
	assert.equal(normalizeSampleEvidence({ ...base, form: 'tablet' }).measurements.length, 0);
	assert.deepEqual(normalizeSampleEvidence({ ...base, composition: '0% MDMA', detectedText: '' }).detected, []);
	assert.equal(normalizeSampleEvidence({ ...base, composition: '', detectedText: 'Unknown substance' }).detectionKnown, false);
});

test('time windows use today, validate dates, and retain undated records only in all-time totals', () => {
	const rows = [sample('valid'), sample('bad', { date: '2026-02-30' }), sample('future', { date: '2027-01-01' }), sample('old', { date: '2020-01-01' })];
	assert.equal(overview(rows).tested.count, 3);
	assert.equal(overview(rows, { range: '1y' }).tested.count, 1);
	assert.equal(overview(rows).tested.trend.length, 2);
	assert.equal(overview(rows, { source: 'saferparty' }).tested.count, 0);
	assert.equal(overview(rows, { substance: 'ketamine' }).tested.count, 0);
});

test('aggregate overlap handles partial dates, unknown locations, reports and independent coverage', () => {
	const report = { id: 'annual', coverage: { datasetIds: ['druglab'], from: '2026-01-01', to: '2026-12-31', location: 'Paris', identityVerified: true } };
	assert.equal(assessAggregateOverlap(report, [sample('a', { location: '' })]), 'individual-overlap');
	assert.equal(assessAggregateOverlap(report, [sample('a', { date: '', location: 'Paris' })]), 'individual-overlap');
	assert.equal(assessAggregateOverlap(report, []), 'separate-coverage');
	assert.equal(assessAggregateOverlap({ ...report, coverage: { ...report.coverage, identityVerified: false } }, []), 'unknown');
	assert.equal(assessAggregateOverlap(report, [], [{ ...report, id: 'semester', coverage: { ...report.coverage, to: '2026-06-30' } }]), 'report-overlap');
	assert.equal(assessAggregateOverlap({ id: 'no-scope' }, []), 'unknown');
});

test('reports never affect tested totals, cannot be prorated, or gain absent filter dimensions', () => {
	const report = { id: 'kys', sourceId: 'knowyourstuff', sampleCount: 4119, coverage: { datasetIds: ['knowyourstuff'], identityVerified: true, from: '2025-04-01', to: '2026-03-31', location: 'New Zealand' } };
	const s = overview([sample('a')], {}, [report]);
	assert.equal(s.tested.count, 1); assert.equal(s.reports.length, 1);
	assert.equal(overview([], { range: '1y' }, [report]).reports.length, 0);
	assert.equal(overview([], { substance: 'mdma' }, [report]).reports.length, 0);
	assert.equal(overview([], { form: 'tablet' }, [report]).reports.length, 0);
});

test('evidence and provenance survive normalization and participate in storage change detection', () => {
	const a = normalizeLiveRecord(sample('a', { title: 'MDMA', packageLabel: 'Brand', testStrips: [{ substance: 'Fentanyl', result: 'negative' }], majorSubstances: ['MDMA'], consumptionMethod: 'oral' }), '');
	assert.equal(a.statisticsEvidence.version, 2); assert.equal(a.provenance.datasetId, 'druglab'); assert.equal(a.packageLabel, 'Brand'); assert.equal(a.testStrips[0].result, 'negative');
	assert.deepEqual(normalizeLiveRecord(a, '').statisticsEvidence, a.statisticsEvidence);
	assert.notEqual(contentHashFor(a), contentHashFor({ ...a, testStrips: [{ substance: 'Fentanyl', result: 'positive' }] }));
	assert.notEqual(contentHashFor(a), contentHashFor({ ...a, provenance: { ...a.provenance, upstreamRecordId: 'new' } }));
});
