// The yearly report of DIMS Netherlands. The numbers are in data/statistics/dims.json, typed over by hand from the
// report named in it; values that only appear in its charts without a number are left out. They reach the pages with
// the rest of the statistics, so a new report needs no new version of the app.

const canonicalKey = (value) => {
	const key = String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
	return ['ecstasy', 'molly', 'xtc'].includes(key) ? 'mdma' : key;
};
/** The report gives most amounts as base; TEDI's are mostly salt. The original value always stays next to it. */
const measurement = ({ conversionFactor = null, ...item }) => {
	const derived = conversionFactor ? { value: item.originalValue * conversionFactor, unit: item.unit, basis: item.basis, conversionFactor } : null;
	return Object.freeze({ ...item, unit: item.unit || item.originalUnit, value: derived?.value ?? item.originalValue, derived, basis: item.basis || item.originalBasis });
};

/** The report in use: empty until useDimsStatistics is given one. */
export let DIMS_STATISTICS = Object.freeze({ source: { id: 'dims', label: 'DIMS Netherlands', url: '' }, report: { sampleCount: 0, visitorCount: 0, period: '', from: '', to: '' }, measurements: [], sampleMix: [], detected: [], outcomes: [], distributions: {}, nps: [] });
export const useDimsStatistics = (report) => {
	DIMS_STATISTICS = Object.freeze({ ...report, measurements: report.measurements.map(measurement) });
	return DIMS_STATISTICS;
};

export const dimsMeasurementFor = (value, unit = '') => {
	const key = canonicalKey(value);
	const requestedUnit = String(unit || '').trim();
	return DIMS_STATISTICS.measurements.find((item) => item.key === key && (!requestedUnit || item.unit === requestedUnit || item.originalUnit === requestedUnit)) || null;
};
export const dimsMeasurementsFor = (value) => {
	const key = canonicalKey(value);
	return DIMS_STATISTICS.measurements.filter((item) => item.key === key);
};
export const dimsDetectedFor = (value) => {
	const key = canonicalKey(value);
	return DIMS_STATISTICS.detected.filter((item) => item.soldAsKey === key);
};
export const dimsOutcomeFor = (value, kind = '') => {
	const key = canonicalKey(value);
	return DIMS_STATISTICS.outcomes.filter((item) => item.key === key && (!kind || item.kind === kind));
};
