import { createHash } from 'node:crypto';

import {
	canonicalSampleSubstanceLabel,
	isoDateFromText,
	uniqueStrings,
} from './live-sample-utils.mjs';

export const KYSNZ_PILL_LIBRARY_SOURCE_ID = 'knowyourstuff-pill-library';
export const KYSNZ_PILL_LIBRARY_LABEL = 'KnowYourStuffNZ';
export const KYSNZ_PILL_LIBRARY_URL = 'https://knowyourstuff.nz/pill-library/';
export const KYSNZ_PILL_LIBRARY_DATA_URL = 'https://knowyourstuff.nz/wp-admin/admin-ajax.php?action=airtable_pill_data';

const hashText = (value) => createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex');

const compactText = (value, limit = 900) => String(value ?? '')
	.replace(/\s+/g, ' ')
	.trim()
	.slice(0, limit);

const textValue = (value, limit = 900) => compactText(value, limit);

const finiteNumber = (value) => {
	if (value === null || value === undefined || value === '') return null;
	const match = String(value).replace(',', '.').match(/-?\d+(?:\.\d+)?/);
	const number = Number(match?.[0] || '');
	return Number.isFinite(number) ? number : null;
};

const relationItems = (value) => (Array.isArray(value) ? value : value ? [value] : [])
	.filter((item) => item !== null && item !== undefined && item !== '');

const relationName = (item) => {
	if (typeof item === 'string') return textValue(item, 180);
	if (!item || typeof item !== 'object') return '';
	return textValue(item.fields?.Name || item.fields?.name || item.Name || item.name || '', 180);
};

const publishedHttpsUrls = (value) => uniqueStrings(relationItems(value)
	.map((item) => typeof item === 'string' ? item : item?.fields?.['HR Link'] || item?.fields?.url || item?.url || '')
	.map((item) => {
		try {
			const url = new URL(String(item));
			return url.protocol === 'https:' ? url.href : '';
		} catch {
			return '';
		}
	})
	.filter(Boolean));

const labelsFromRelation = (value) => uniqueStrings(relationItems(value)
	.map(relationName)
	.map(canonicalSampleSubstanceLabel)
	.filter((name) => name && !/^rec[a-z0-9]+$/iu.test(name)));

const safeSourceUrl = (value) => {
	try {
		const url = new URL(String(value || ''), KYSNZ_PILL_LIBRARY_URL);
		return url.protocol === 'https:' && /^(?:www\.)?knowyourstuff\.nz$/iu.test(url.hostname)
			? url.href
			: '';
	} catch {
		return '';
	}
};

const attachmentSource = (attachment) => {
	if (!attachment || typeof attachment !== 'object') return '';
	return String(
		attachment.url
		|| attachment.thumbnails?.full?.url
		|| attachment.thumbnails?.large?.url
		|| '',
	).trim();
};

const attachmentIdentity = (attachment, sourceUrl) => {
	const explicit = String(attachment?.id || '').trim();
	return explicit || (sourceUrl ? `url:${hashText(sourceUrl)}` : '');
};

const attachmentData = (value) => {
	const entries = relationItems(value)
		.map((attachment) => ({
			source: attachmentSource(attachment),
			identity: attachmentIdentity(attachment, attachmentSource(attachment)),
		}))
		.filter((entry) => entry.source && entry.identity);
	return {
		imageSources: entries.map((entry) => entry.source),
		imageSourceIds: entries.map((entry) => entry.identity),
	};
};

const stableRecordIdFor = (record, fields, imageSourceIds) => {
	const explicit = textValue(record?.id, 180);
	if (explicit) return explicit;
	for (const candidate of [
		record?.url,
		fields?.['Source URL'],
		fields?.URL,
		fields?.Permalink,
	]) {
		const url = safeSourceUrl(candidate);
		if (url) return url;
	}
	const stableSeed = [
		fields?.['Pill Identifier'],
		fields?.['Pill Description'],
		fields?.Colour,
		fields?.['Extra Pill Description Details'],
		fields?.['Pill Weight (mg)'],
		fields?.['Date Found'],
		...imageSourceIds,
	].map((value) => String(value ?? '').trim()).join('\u0000');
	return `entry-${hashText(stableSeed).slice(0, 32)}`;
};

const stableLabels = (value) => uniqueStrings(relationItems(value)
	.map(relationName)
	.filter((name) => name && !/^rec[a-z0-9]+$/iu.test(name)));

const displayTags = (value) => uniqueStrings(relationItems(value).map((item) => typeof item === 'string' ? item : relationName(item)));

const contaminatedFor = (claimedSubstances, detectedSubstances, tags) => {
	const claimed = new Set(claimedSubstances.map((value) => canonicalSampleSubstanceLabel(value).toLowerCase()));
	const detected = new Set(detectedSubstances.map((value) => canonicalSampleSubstanceLabel(value).toLowerCase()));
	const unexpectedSubstance = [...detected].some((value) => !claimed.has(value));
	return unexpectedSubstance || tags.some((tag) => /misrepresented|additional psychoactive|warning|adulterat/i.test(tag));
};

const sourceDetailsFor = (fields, regionLabels, reagentResults, hrLinks, pillIdentifier) => {
	const details = [
		{
			label: 'KYSNZ testing note',
			value: 'KnowYourStuffNZ tests for presence, not purity or concentration. Any active-substance amount shown here is an estimate based on testing and pill weight, not a quantitative assay.',
		},
	];
	if (pillIdentifier) details.push({ label: 'Pill identifier', value: pillIdentifier });
	if (regionLabels.length) details.push({ label: 'Region found', value: regionLabels.join(', ') });
	if (reagentResults) details.push({ label: 'Reagent results', value: reagentResults });
	if (hrLinks.length) details.push({ label: 'Harm-reduction references', value: hrLinks.join(', ') });
	if (fields?.['Multiple Occurences'] === true) details.push({ label: 'Published note', value: 'The source marks this pill as occurring multiple times.' });
	return details;
};

const recordFromUpstream = (record) => {
	const fields = record?.fields && typeof record.fields === 'object' ? record.fields : {};
	if (!(fields['Display on Page'] === true || fields['Display on Page'] === 1 || /^true$/iu.test(String(fields['Display on Page'] || '')))) return null;

	const pillDescription = textValue(fields['Pill Description'], 220);
	const pillIdentifier = textValue(fields['Pill Identifier'], 260);
	const colour = textValue(fields.Colour, 120);
	const physicalDescription = textValue(fields['Extra Pill Description Details'], 700);
	const tags = displayTags(fields.Tags);
	const claimedSubstances = labelsFromRelation(fields['Sold As Details']);
	const detectedSubstances = labelsFromRelation(fields['Substance Found Details']);
	const claimedText = claimedSubstances.join(', ');
	const detectedText = detectedSubstances.join(', ');
	const date = isoDateFromText(fields['Date Found']) || textValue(fields['Date Found'], 40);
	const imageData = attachmentData(fields.Picture);
	const sourceRecordId = stableRecordIdFor(record, fields, imageData.imageSourceIds);
	const displaySubstance = detectedSubstances.length > 1
		? 'Multiple substances'
		: detectedSubstances[0] || claimedSubstances[0] || 'Unknown substance';
	const estimatedAmount = textValue(fields['Estimated Amount of Substance Found'], 700);
	const estimatedDoseText = estimatedAmount ? `KYSNZ estimated dose: ${estimatedAmount}` : '';
	const regionLabels = stableLabels(fields['Region Found (Entry)']).length
		? stableLabels(fields['Region Found (Entry)'])
		: stableLabels(fields['Region Found']);
	const reagentResults = textValue(fields['Reagent Results'], 500);
	const hrLinks = publishedHttpsUrls(fields['HR Info (from Substance Found)']);
	const title = pillDescription || pillIdentifier || 'KnowYourStuffNZ pill';
	const sourceCandidate = safeSourceUrl(record?.url)
		|| safeSourceUrl(fields['Source URL'])
		|| safeSourceUrl(fields.URL)
		|| KYSNZ_PILL_LIBRARY_URL;
	const sourceUpdatedAt = textValue(fields.Created || record?.createdTime, 80);
	const descriptionParts = [
		physicalDescription ? `Physical description: ${physicalDescription}.` : '',
		colour ? `Colour: ${colour}.` : '',
		tags.length ? `Tags: ${tags.join(', ')}.` : '',
		'KnowYourStuffNZ tests for presence, not purity or concentration.',
		estimatedAmount ? 'The published active-substance amount is an estimate only and must not be read as a laboratory-quantified dose or purity result.' : '',
	].filter(Boolean);

	return {
		provenance: {
			datasetId: KYSNZ_PILL_LIBRARY_SOURCE_ID,
			recordId: sourceRecordId,
			upstreamDatasetId: '',
			upstreamRecordId: '',
			republished: false,
		},
		id: `${KYSNZ_PILL_LIBRARY_SOURCE_ID}:${sourceRecordId}`,
		sourceId: KYSNZ_PILL_LIBRARY_SOURCE_ID,
		sourceRecordId,
		sourceLabel: KYSNZ_PILL_LIBRARY_LABEL,
		sourceUrl: sourceCandidate,
		sourceUpdatedAt,
		title,
		pillIdentifier,
		kind: 'sample',
		date,
		location: regionLabels.join(', ') || 'New Zealand',
		form: 'tablet',
		analysisMethod: 'KnowYourStuffNZ presence testing',
		physicalDescription,
		colour,
		claimedText,
		claimedSubstances,
		detectedText,
		detectedSubstances,
		displaySubstance,
		imageUrl: imageData.imageSources[0] || '',
		imageSources: imageData.imageSources,
		imageSourceIds: imageData.imageSourceIds,
		imageAlt: `${title} pill photo from KnowYourStuffNZ`,
		imageType: imageData.imageSources.length ? 'photo' : 'none',
		pillWeightMg: finiteNumber(fields['Pill Weight (mg)']),
		estimatedDoseText,
		tags,
		publishedDetails: sourceDetailsFor(fields, regionLabels, reagentResults, hrLinks, pillIdentifier),
		// KYSNZ's dose field is an estimate, not a quantitative assay. Keep all
		// normal quantitative sample-dose fields empty on purpose.
		sampleDose: null,
		sampleDoseUnit: '',
		doseSubstance: '',
		sampleDoses: [],
		composition: '',
		summary: `KnowYourStuffNZ Pill Library entry for ${title}${claimedText ? `, sold as ${claimedText}` : ''}${detectedText ? `; substances found: ${detectedText}` : ''}.`,
		description: descriptionParts.join(' '),
		contaminated: contaminatedFor(claimedSubstances, detectedSubstances, tags),
	};
};

export const parseKnowYourStuffPillLibrary = (payload) => {
	const records = Array.isArray(payload) ? payload : (Array.isArray(payload?.records) ? payload.records : []);
	const parsed = records.map(recordFromUpstream).filter(Boolean);
	return Array.from(new Map(parsed.map((record) => [record.sourceRecordId, record])).values());
};
