// One capability registry shared by import normalization and statistics.
// Capabilities describe the public dataset, not everything a service can test.
const source = (id, label, role, url, capabilities, note, status = 'available', eligible = role === 'individual' && status === 'available') => Object.freeze({
	id, label, role, url, datasetId: id, eligible,
	dataset: note, note, status, capabilities: Object.freeze({
		soldAs: false, detected: false, quantitative: false, form: false, location: false, date: true, ...capabilities,
	}),
});
export const SAMPLE_SOURCE_CONFIG = Object.freeze({
	druglab: source('druglab', 'Drug Lab France', 'individual', 'https://druglab.fr/resultats/', { soldAs: true, detected: true, quantitative: true, form: true, location: true }, 'Public results archive; submitted samples, not a representative survey.'),
	energycontrol: source('energycontrol', 'Energy Control', 'individual', 'https://energycontrol.org/analisis-de-sustancias/tabla-de-pastillas/', { detected: true, quantitative: true, form: true, location: true }, 'Public pill table. No reliable sold-as field; tablet coverage only.'),
	saferparty: source('saferparty', 'Saferparty / DIZ Zurich', 'warning', 'https://www.saferparty.ch/warnungen', { soldAs: true, detected: true, quantitative: true, form: true, location: true }, 'Selected warnings, including results from other Swiss services.'),
	'drugchecking-berlin': source('drugchecking-berlin', 'Drugchecking Berlin', 'warning', 'https://drugchecking.berlin/aktuelle-warnungen', { soldAs: true, detected: true, quantitative: true, location: true }, 'Selected warning archive.'),
	triptalks: source('triptalks', 'TripTalks Graz', 'warning', 'https://triptalks.at/warnungen/graz/', { soldAs: true, detected: true, quantitative: true, location: true }, 'Selected warning archive.'),
	checkit: source('checkit', 'checkit! Vienna', 'warning', 'https://checkit.wien/warnungen/', { soldAs: true, detected: true, quantitative: true, form: true, location: true }, 'Two-weekly reports with only the strong, unexpected or worrying results.'),
	trimbos: source('trimbos', 'Trimbos Red Alert', 'warning', 'https://drugsredalert.nl/zwartelijst/', { soldAs: true, detected: true, form: true }, 'Selected alerts; an alert is not necessarily one tested sample.'),
	dims: source('dims', 'DIMS Netherlands', 'aggregate', 'https://www.drugs-test.nl/', { soldAs: true, detected: true, quantitative: true, form: true }, 'DIMS/Trimbos 2025 annual drug-checking report. Netherlands submitted-sample cohort; content and concentration values are reported on the base form and remain separate from TEDI and Trimbos Red Alert.'),
	wedinos: source('wedinos', 'WEDINOS', 'individual', 'https://www.wedinos.org/sample-results', { soldAs: true, detected: true, form: true, location: true }, 'Results URL redirects to a delay notice. No reliable current individual endpoint verified on 9 September 2026.', 'unavailable'),
	gydt: source('gydt', 'Get Your Drugs Tested', 'individual', 'https://getyourdrugstested.com/test-results-archive/', { soldAs: true, detected: true, form: true, location: true }, 'Public result statistics. Images/cards excluded. FTIR estimates are not purity measurements.'),
	drugsdata: source('drugsdata', 'DrugsData / EcstasyData', 'individual', 'https://www.drugsdata.org/results.php', { soldAs: true, detected: true, location: true }, 'Original DrugsData entries only. Syndicated results excluded. Ratios are not purity; no images/cards imported.'),
	tedi: source('tedi', 'EUDA / TEDI', 'aggregate', 'https://www.euda.europa.eu/publications/data-factsheet/drug-checking-data-trans-european-drugs-information-tedi-network_en', { soldAs: true, detected: true, quantitative: true, form: true, location: true }, 'Owner-supplied EUDA/TEDI source-data bundle. Complete aggregated city-level submissions by reporting semester. EUDA-backed calculations take precedence over potentially overlapping direct datasets; ambiguous overlap is excluded rather than pooled.'),
	toronto: source('toronto', 'Toronto’s Drug Checking Service', 'aggregate', 'https://drugchecking.community/', { soldAs: true, detected: true, location: true }, 'Public Tableau series. Drug samples and used equipment have different denominators; no stable structured export verified.', 'research'),
	knowyourstuff: source('knowyourstuff', 'KnowYourStuffNZ', 'aggregate', 'https://knowyourstuff.nz/report/knowyourstuffnz-testing-report-2025-26/', { soldAs: true, detected: true, location: true }, 'Annual published figures, independently sourced and kept separate from individual results.'),
	'knowyourstuff-pill-library': source('knowyourstuff-pill-library', 'KnowYourStuffNZ', 'individual', 'https://knowyourstuff.nz/pill-library/', { soldAs: true, detected: true, form: true, location: true }, 'KnowYourStuffNZ Pill Library individual entries. KYSNZ tests for presence, not purity or concentration; any published active-substance amount is an estimate based on testing and pill weight, not a quantitative assay.', 'available', false),
});

export const sampleProvenance = (record) => ({
	datasetId: String(record?.provenance?.datasetId || SAMPLE_SOURCE_CONFIG[record?.sourceId]?.datasetId || record?.sourceId || ''),
	recordId: String(record?.provenance?.recordId || record?.sourceRecordId || record?.id || ''),
	upstreamDatasetId: String(record?.provenance?.upstreamDatasetId || ''),
	upstreamRecordId: String(record?.provenance?.upstreamRecordId || ''),
	republished: Boolean(record?.provenance?.republished),
});

export const sampleIdentity = (record) => {
	const p = sampleProvenance(record);
	// Unresolved republications cannot be counted as independent observations.
	if (p.republished && (!p.upstreamDatasetId || !p.upstreamRecordId)) return '';
	return p.upstreamDatasetId && p.upstreamRecordId ? `${p.upstreamDatasetId}\u0000${p.upstreamRecordId}`
		: p.datasetId && p.recordId ? `${p.datasetId}\u0000${p.recordId}` : '';
};

export const effectiveSampleSource = (record) => {
	const p = sampleProvenance(record);
	return SAMPLE_SOURCE_CONFIG[p.upstreamDatasetId || p.datasetId];
};

export const deduplicateSampleRecords = (records) => {
	const unique = new Map();
	for (const record of records) {
		const identity = sampleIdentity(record);
		if (!identity) continue;
		const prior = unique.get(identity);
		if (!prior || (sampleProvenance(prior).republished && !sampleProvenance(record).republished)) unique.set(identity, record);
	}
	return [...unique.values()];
};
