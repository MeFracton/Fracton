import { sampleStatisticsSubstanceKey } from './sample-statistics.mjs';

// "Logo unknown" is not an unidentified substance, so the noun has to be there.
const UNIDENTIFIED = /\b(?:unknown|unidentified|unbekannte?[rsn]?)\s+(?:psychoactive\s+|active\s+|further\s+)?(?:substan[cz]\w*|compounds?|peaks?|stoffe?|contaminat\w*|impurit\w*|ingredients?)\b/iu;
const SEVERAL = /\bmultiple substances\b/iu;
const NOTHING_ACTIVE = /^(?:none|no (?:psycho)?active substances?(?: (?:found|detected))?|inert|inactive)$|\b(?:ohne|without) (?:an )?active substance/iu;
const AMOUNT = String.raw`(?:\d+(?:[.,]\d+)?\s*(?:%|mg\/g|mg|ug|µg|μg)|amount not determined)`;
const NOT_A_SUBSTANCE = /^(?:contaminated|verunreinigt.*|.*(?:components|bestandteilen?)|kristalle|(?:ohne|without) .*|diverse substanzen|multiple substances|others?|synthes.*)$|\b(?:unknown|unidentified|unbekannt\w*)\b/iu;
// Too vague to say the result is something else.
const VAGUE_CLAIM = /^(?:cannabis|tuc?s?ibi|tusi|pink ?cocaine|opioid\w*|benzo(?:diazepin\w*)?|unknown.*|.*\bdowner|research chemical)$/iu;
const SAME_AS = { speed: 'amphetamine', psilocin: 'psilocybin', nethylpentedrone: 'nep', clephedrone: '4cmc', heroine: 'heroin' };

// The same few hundred names come back in thousands of samples.
const keys = new Map();
/** One key per substance, whatever name a laboratory uses. */
export const substanceKeyOf = (label) => {
	let key = keys.get(label);
	if (key === undefined) {
		key = sampleStatisticsSubstanceKey(label) || String(label).toLowerCase();
		key = SAME_AS[key] || key;
		keys.set(label, key);
	}
	return key;
};
// "4-CMC / Clephedrone" and "Mephedrone (4-MMC)" are two names for one substance.
const namesOf = (label) => String(label).split(/[()/]/).map((name) => name.trim()).filter(Boolean);
export const sameFoundSubstance = (left, right) => {
	const leftKeys = new Set([left, ...namesOf(left)].map(substanceKeyOf));
	return [right, ...namesOf(right)].some((name) => leftKeys.has(substanceKeyOf(name)));
};

/**
 * The substances the source lists, with the reported amount when the text has one. Drugchecking Berlin
 * runs them together ("4-MMC: 85.1% 4-CMC", "Cocaine-Procaine mixture").
 */
export const foundSubstances = (record) => {
	const text = String(record?.detectedText || '');
	const berlin = record?.sourceId === 'drugchecking-berlin';
	const measured = berlin ? [...text.matchAll(new RegExp(String.raw`(\S.*?)\s*:\s*(${AMOUNT})`, 'giu'))] : [];
	const entries = measured.length
		? measured.map((match) => ({ label: match[1].replace(/-hydrochloride\b/iu, ''), amount: /not determined/iu.test(match[2]) ? '' : match[2] }))
		: (berlin && /contaminated/iu.test(record?.title || '')
			? String(record.title).replace(/,?\s*sold as\b.*$/iu, '').split(/,|\s+(?:and|und)\s+|\s*contaminated with\s*/iu)
			: record?.detectedSubstances || [])
			.flatMap((label) => /\bmixture\b/iu.test(label) ? String(label).replace(/\bmixture\b.*$/iu, '').split(/(?<=\p{Ll})\s*-\s*(?=\p{Lu})/u) : label)
			.map((label) => ({ label, amount: '' }));
	const found = [];
	for (const { label: raw, amount } of entries) {
		const label = String(raw)
			.replace(/\s*\(amount not determined\)/iu, '')
			.replace(/-(?:Flüssigkeit|Blotter|Filz|Pulver|Tabletten?)$/iu, '')
			.replace(/^[\s\-–,;]+|[\s\-–,;:]+$/gu, '')
			.replace(/^and\s+/iu, '')
			.replace(/^(\S+) \1$/u, '$1');
		if (!label || NOT_A_SUBSTANCE.test(label)) continue;
		if (!found.some((entry) => sameFoundSubstance(entry.label, label))) found.push({ label, amount });
	}
	return found;
};

// Left over from making the drug itself, so not a sign that something was added.
const BYPRODUCT = /^(?:iso-.*|nor-?cocaine|6-(?:mono)?acetylmorphine|6-mam|(?:6-)?acetylcodeine|dpia|m-(?:α|alpha)-hmca|noscapine|papaverine|2c-h|.*verunreinigung.*)$/iu;

/** The amount a laboratory reported for one of `foundSubstances`, or null. */
export const amountOf = (record, { label, amount }) => {
	const [, value, unit] = String(amount).match(/^([\d.,]+)\s*(\S+)$/u) || [];
	if (value) return { value: Number(value.replace(',', '.')), unit };
	return (record?.sampleDoses || []).find((dose) => dose.substance && Number.isFinite(dose.value) && sameFoundSubstance(dose.substance, label)) || null;
};

const hasClearClaim = (record) => {
	const claimed = record?.claimedSubstances || [];
	return claimed.length > 0 && !claimed.some((claim) => [claim, ...namesOf(claim)].some((name) => VAGUE_CLAIM.test(name)) && !/\(/u.test(claim));
};

/** Compares the result with the claim. Null when there is no clear claim or nothing was identified. */
export const comparedWithClaim = (record, found) => {
	const claimed = record?.claimedSubstances || [];
	// "X-MMC": the laboratory could not tell which one.
	if (!hasClearClaim(record) || !found.length || found.some(({ label }) => /^X-/u.test(label))) return null;
	const asSold = found.filter(({ label }) => claimed.some((claim) => sameFoundSubstance(claim, label)));
	const other = found.filter((entry) => !asSold.includes(entry));
	const amounts = (entries) => entries.map((entry) => amountOf(record, entry)).filter(Boolean);
	const [sold] = amounts(asSold);
	return {
		asSold,
		other,
		added: other.some(({ label }) => !BYPRODUCT.test(label)),
		mostlyOther: Boolean(sold) && amounts(other).some(({ value, unit }) => unit === sold.unit && value > sold.value),
	};
};

const TAGS = {
	different: {
		label: 'Not what it was sold as',
		about: 'The laboratory did not find what this sample was sold as. It found something else instead, which can have a different strength, onset and set of risks.',
	},
	extra: {
		label: 'Not only what it was sold as',
		about: 'The laboratory found what this sample was sold as, but also something else. That can change how strong it is, how it feels and what the risks are.',
	},
	nothing: {
		label: 'No active substance found',
		about: 'The laboratory did not find an active drug in this sample. That says nothing about others that look the same: they can still contain one.',
	},
	several: {
		label: 'More than one substance',
		about: 'More than one substance was found in this sample, including anything the laboratory could not identify. Together they can act differently than each one alone.',
	},
	unidentified: {
		label: 'Unidentified substance',
		about: 'The laboratory found something in this sample that it could not identify. Its effects and risks are unknown.',
	},
};

/** The tags people can filter by. */
export const SAMPLE_TAG_OPTIONS = Object.entries(TAGS).map(([value, { label }]) => ({ value, label }));

/**
 * What stands out in one lab result, most important first, and every tag that is true for it.
 * Based on the substances the source lists,
 * not on its warning flag: Drug Lab sets that on every sample.
 */
const readTags = (record) => {
	const found = foundSubstances(record);
	const reported = [record?.detectedText, record?.title, record?.composition].join('\n');
	const unidentified = UNIDENTIFIED.test(reported);
	const compared = comparedWithClaim(record, found);
	const extra = Boolean(compared?.asSold.length && compared.added);
	const different = Boolean(compared && !compared.asSold.length);
	const nothing = !found.length && !unidentified && NOTHING_ACTIVE.test(String(record?.detectedText || '').trim());
	const several = found.length + Number(unidentified) > 1 || (!found.length && SEVERAL.test(reported));
	const pick = (tags) => Object.keys(TAGS).filter((id) => tags[id]);
	// 'extra' already says there is more than one, so the sample itself doesn't show both.
	const ids = pick({ different, extra, nothing, several: several && !extra, unidentified });
	const matches = pick({
		different: different || (nothing && hasClearClaim(record)),
		extra: extra || Boolean(compared?.asSold.length && unidentified),
		nothing,
		several,
		unidentified,
	});
	return { matches, shown: ids.map((id) => ({ id, ...TAGS[id], ...compared, soldAs: record?.claimedSubstances || [], found, unidentified })) };
};

/** The tags a sample shows. */
export const sampleTags = (record) => readTags(record).shown;
/** Every tag that is true for a sample, also when a more specific one is shown instead. For filtering. */
export const matchingSampleTags = (record) => readTags(record).matches;
