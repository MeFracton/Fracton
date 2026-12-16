// DIMS Netherlands aggregate findings manually transcribed from the supplied
// TRI-41-034_Jaarbericht-DIMS-2025-1.pdf. Values that only appear in charts
// without an explicit number are left out.

export const DIMS_SOURCE = Object.freeze({
	id: 'dims',
	label: 'DIMS Netherlands',
	role: 'aggregate',
	datasetId: 'dims-2025',
	url: 'https://www.drugs-test.nl/',
	report: 'TRI-41-034_Jaarbericht-DIMS-2025-1.pdf',
	note: 'DIMS/Trimbos 2025 annual drug-checking report. Netherlands submitted-sample cohort; aggregate report values are kept separate from EUDA/TEDI and Trimbos Red Alert warnings.',
});

export const DIMS_CONVERSION_FACTORS = Object.freeze({
	mdma: 1.188661,
	cocaine: 1.120181,
	amphetamine: 1.362665,
	ketamine: 1.153361,
});

const canonicalKey = (value) => {
	const key = String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
	if (['ecstasy', 'molly', 'xtc'].includes(key)) return 'mdma';
	if (key === '2cb') return '2cb';
	if (key === '3mmc') return '3mmc';
	return key;
};

const measurement = ({
	key,
	label,
	originalValue,
	originalUnit,
	originalBasis,
	displayUnit = originalUnit,
	comparisonBasis = originalBasis,
	conversionFactor = null,
	note = '',
}) => {
	const derived = Number.isFinite(conversionFactor)
		? {
			value: originalValue * conversionFactor,
			unit: displayUnit,
			basis: comparisonBasis,
			conversionFactor,
		}
		: null;
	return Object.freeze({
		key,
		label,
		unit: displayUnit,
		value: derived?.value ?? originalValue,
		originalValue,
		originalUnit,
		originalBasis,
		derived,
		basis: derived?.basis ?? originalBasis,
		note,
	});
};

const measurements = [
	measurement({
		key: 'mdma',
		label: 'MDMA',
		originalValue: 155,
		originalUnit: 'mg/tablet',
		originalBasis: 'MDMA base',
		comparisonBasis: 'anhydrous MDMA·HCl equivalent',
		conversionFactor: DIMS_CONVERSION_FACTORS.mdma,
		note: 'Average MDMA content in ecstasy tablets.',
	}),
	measurement({
		key: 'cocaine',
		label: 'Cocaine',
		originalValue: 76,
		originalUnit: '%',
		originalBasis: 'cocaine base',
		comparisonBasis: 'anhydrous cocaine·HCl equivalent',
		conversionFactor: DIMS_CONVERSION_FACTORS.cocaine,
		note: 'Average cocaine content in cocaine powders.',
	}),
	measurement({
		key: 'amphetamine',
		label: 'Amphetamine',
		originalValue: 49,
		originalUnit: '%',
		originalBasis: 'amphetamine base',
		comparisonBasis: 'anhydrous amphetamine sulfate equivalent (2 amphetamine : 1 sulfate)',
		conversionFactor: DIMS_CONVERSION_FACTORS.amphetamine,
		note: 'Average amphetamine content in speed powders.',
	}),
	measurement({
		key: 'ketamine',
		label: 'Ketamine',
		originalValue: 80,
		originalUnit: '%',
		originalBasis: 'ketamine base',
		comparisonBasis: 'anhydrous ketamine·HCl equivalent',
		conversionFactor: DIMS_CONVERSION_FACTORS.ketamine,
		note: 'Average ketamine content in powders sold as ketamine.',
	}),
	measurement({
		key: '2cb',
		label: '2C-B',
		originalValue: 12,
		originalUnit: 'mg/tablet',
		originalBasis: '2C-B reported base/parent basis',
		note: 'Average 2C-B content in 2C-B pills. No salt normalization applied.',
	}),
	measurement({
		key: 'lsd',
		label: 'LSD',
		originalValue: 86,
		originalUnit: 'µg/blotter',
		originalBasis: 'LSD reported parent/base basis',
		note: 'Average LSD content on LSD blotters. No salt normalization applied.',
	}),
	measurement({
		key: 'ghb',
		label: 'GHB',
		originalValue: 465,
		originalUnit: 'mg/ml',
		originalBasis: 'GHB reported base/concentration basis',
		note: 'Average GHB concentration in GHB liquids. No salt normalization applied.',
	}),
];

export const DIMS_STATISTICS = Object.freeze({
	schemaVersion: 1,
	source: DIMS_SOURCE,
	report: Object.freeze({
		id: 'dims:2025',
		title: 'DIMS Netherlands · 2025',
		period: '2025 annual',
		from: '2025-01-01',
		to: '2025-12-31',
		visitorCount: 17259,
		sampleCount: 17585,
		population: 'Samples submitted at DIMS test locations in the Netherlands',
		method: 'Annual DIMS report figures for a submitted-sample cohort. Percentages are displayed as reported; no sample counts are reconstructed from rounded shares.',
	}),
	measurements: Object.freeze(measurements),
	sampleMix: Object.freeze([
		{ key: 'mdma', label: 'Ecstasy tablets', percentage: 48 },
		{ key: 'mdma', label: 'MDMA powder', percentage: 12 },
		{ key: '3mmc', label: '3-MMC', percentage: 10 },
		{ key: 'cocaine', label: 'Cocaine', percentage: 6 },
		{ key: 'amphetamine', label: 'Speed', percentage: 5 },
		{ key: '2cb', label: '2C-B', percentage: 5 },
		{ key: 'ketamine', label: 'Ketamine', percentage: 3 },
		{ key: 'ghb', label: 'GHB', percentage: 2 },
		{ key: 'lsd', label: 'LSD', percentage: 1 },
		{ key: 'other', label: 'Other', percentage: 8 },
	]),
	detected: Object.freeze([
		{ soldAsKey: '3mmc', identifiedKey: '3mmc', label: '3-MMC', percentage: 3, approximate: true, denominator: 'samples sold as 3-MMC' },
		{ soldAsKey: '3mmc', identifiedKey: '2mmc', label: '2-MMC', percentage: 76, denominator: 'samples sold as 3-MMC' },
		{ soldAsKey: '3mmc', identifiedKey: 'nep', label: 'NEP', percentage: 5, denominator: 'samples sold as 3-MMC' },
		{ soldAsKey: 'cocaine', identifiedKey: 'procaine', label: 'Procaine', percentage: 7, denominator: 'cocaine samples' },
		{ soldAsKey: 'cocaine', identifiedKey: 'levamisole', label: 'Levamisole', percentage: 3, denominator: 'cocaine samples' },
		{ soldAsKey: 'lsd', identifiedKey: 'no-lsd', label: 'No LSD detected', percentage: 6, denominator: 'LSD samples' },
	]),
	outcomes: Object.freeze([
		{ key: '3mmc', kind: 'expected-detected', percentage: 3, approximate: true, label: '3-MMC detected', denominator: 'samples sold as 3-MMC' },
		{ key: '2cb', kind: 'additional-content', percentage: 10, label: 'Samples with contamination besides 2C-B', denominator: '2C-B samples' },
		{ key: 'cocaine', kind: 'additional-content', percentage: 18, label: 'Samples with cutting agents', denominator: 'cocaine samples' },
	]),
	distributions: Object.freeze({
		mdma: Object.freeze({
			unit: 'mg/tablet',
			label: 'MDMA tablet content',
			bands: Object.freeze([
				{ label: '176–210 mg', percentage: 24 },
				{ label: 'More than 210 mg', percentage: 6 },
			]),
			note: 'Only the two 2025 bands stated numerically in the report highlights are shown. Other chart-only bands are omitted.',
		}),
	}),
	nps: Object.freeze(['2-MMC', 'Miauw', '6-APB', '5-MAPB', '3-CMC', '2-FDCK', 'Flakka', 'NEP', 'Bromazolam', '4-HO-MET', 'α-PVP']),
});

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

