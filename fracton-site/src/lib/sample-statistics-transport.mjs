import { normalizeSampleEvidence, sampleStatisticsForm } from './sample-statistics.mjs';

// Dictionary encoding for transport only; keeps the offline snapshot under the precache limit.
export const encodeSampleOverview = (dataset) => {
	const strings = [], indices = new Map();
	const intern = (value) => {
		const text = String(value || '');
		if (!indices.has(text)) { indices.set(text, strings.length); strings.push(text); }
		return indices.get(text);
	};
	const labels = (values) => values.map((v) => [intern(v.key), intern(v.label)]);
	const records = dataset.records.map((r) => {
		const p = r.provenance, e = r.statisticsEvidence;
		return [intern(r.id), intern(r.sourceId), intern(r.role), intern(r.sourceUrl), intern(r.date), intern(r.location), intern(r.form),
			[intern(p.datasetId), intern(p.recordId), intern(p.upstreamDatasetId), intern(p.upstreamRecordId), p.republished ? 1 : 0],
			[labels(e.expected), labels(e.detected), e.detectionKnown ? 1 : 0, e.measurements.map((m) => [intern(m.substance), m.value, intern(m.unit), intern(m.basis), intern(m.method)])]];
	});
	return { ...dataset, encoding: 'dictionary-v1', strings, records };
};

/** Only what the statistics read, for records whose substance names are already reconciled. */
export const encodeSampleStatistics = (dataset) => {
	const table = (keyOf = String) => {
		const values = [], indices = new Map();
		return { values, add: (value) => { const key = keyOf(value); if (!indices.has(key)) { indices.set(key, values.length); values.push(value); } return indices.get(key); } };
	};
	const strings = table(), origins = table((value) => value.join('|')), labels = table((value) => value.join('|'));
	const label = (item) => labels.add([item.key, item.label]);
	const records = dataset.records.map(({ sourceId, role, date, statisticsEvidence: e }) => {
		const row = [origins.add([sourceId, role]), strings.add(date || ''), e.expected.map(label), e.detected.map(label), e.detectionKnown ? 1 : 0];
		if (e.measurements.length) row.push(e.measurements.map((m) => [strings.add(m.substance), m.value, strings.add(m.unit), strings.add(m.basis || '')]));
		return row;
	});
	return { schemaVersion: dataset.schemaVersion, generatedAt: dataset.generatedAt, encoding: 'compact-v1', strings: strings.values, origins: origins.values, labels: labels.values, records };
};

const NO_MEASUREMENTS = Object.freeze([]);
const decodeSampleStatistics = ({ strings, origins, labels, records, ...dataset }) => {
	const items = labels.map(([key, label]) => ({ key, label }));
	const itemAt = (index) => items[index];
	return { ...dataset, labelsReconciled: true, records: records.map(([origin, date, expected, detected, known, measured]) => ({
		sourceId: origins[origin][0], role: origins[origin][1], date: strings[date],
		statisticsEvidence: {
			version: 2, expected: expected.map(itemAt), detected: detected.map(itemAt), detectionKnown: known === 1,
			measurements: measured ? measured.map(([substance, value, unit, basis]) => ({ substance: strings[substance], value, unit: strings[unit], basis: strings[basis] })) : NO_MEASUREMENTS,
		},
	})) };
};

export const decodeSampleOverview = (dataset) => {
	if (dataset.encoding === 'compact-v1') return decodeSampleStatistics(dataset);
	if (dataset.encoding !== 'dictionary-v1') throw new Error('Unsupported statistics encoding');
	const strings = dataset.strings;
	const labels = (values) => values.map(([key, label]) => ({ key: strings[key], label: strings[label] }));
	const evidence = (encoded) => normalizeSampleEvidence({
		statisticsEvidence: {
			version: 2,
			expected: labels(encoded[0]),
			detected: labels(encoded[1]),
			detectionKnown: Boolean(encoded[2]),
			measurements: encoded[3].map(([substance, value, unit, basis, method]) => ({
				substance: strings[substance],
				value,
				unit: strings[unit],
				basis: strings[basis],
				method: strings[method],
			})),
		},
	});
	return { schemaVersion: dataset.schemaVersion, generatedAt: dataset.generatedAt, sources: dataset.sources, reports: dataset.reports,
		records: dataset.records.map(([id, sourceId, role, url, date, location, form, p, e]) => ({
			id: strings[id], sourceId: strings[sourceId], role: strings[role], sourceUrl: strings[url], date: strings[date], location: strings[location], form: sampleStatisticsForm(strings[form]),
			provenance: { datasetId: strings[p[0]], recordId: strings[p[1]], upstreamDatasetId: strings[p[2]], upstreamRecordId: strings[p[3]], republished: Boolean(p[4]) },
			statisticsEvidence: evidence(e),
		})),
	};
};
