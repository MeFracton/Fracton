const SAMPLE_SALT_WORDS = '(?:hydrochloride|hydrochlorid|hydrochlorif|hcl|tartrate|tartrat|sulfate|sulphate|sulfat|citrate|acetate|succinate|fumarate|mesylate)';
const LABEL_SALT_SUFFIX = new RegExp(`(?:\\s*[-–—*]\\s*|\\s+)${SAMPLE_SALT_WORDS}\\b`, 'giu');
const KEY_SALT_SUFFIX = new RegExp(`${SAMPLE_SALT_WORDS}$`, 'giu');
const REPORTED_AMOUNT_PREFIX = /^\s*\d+(?:[.,]\d+)?\s*(?:%|mg(?:\/[a-z]+)?|ug|µg|μg)\s+/iu;

// Source names are not consistently localised; normalise the vocabulary before stripping salts.
const normalizeSampleSubstanceVocabulary = (value) => String(value ?? '')
	.replace(/\bCoffein\b/giu, 'Caffeine')
	.replace(/\bKoffein\b/giu, 'Caffeine')
	.replace(/\bCafein\b/giu, 'Caffeine')
	.replace(/\bCaf[eé]ine\b/giu, 'Caffeine')
	.replace(/\bAmphetamin\b/giu, 'Amphetamine')
	.replace(/\bSulfat\b/giu, 'sulfate')
	.replace(/\bTartrat\b/giu, 'tartrate')
	.replace(/\bHydrochlorid\b/giu, 'hydrochloride');

// `MDMA hydrochloride` and `MDMA-hydrochloride` group as one substance.
export const stripSampleSubstanceSalt = (value) => normalizeSampleSubstanceVocabulary(value)
	.replace(REPORTED_AMOUNT_PREFIX, '')
	.replace(LABEL_SALT_SUFFIX, '')
	.replace(KEY_SALT_SUFFIX, '')
	.replace(/\s{2,}/g, ' ')
	.replace(/\s*[-–—]\s*$/u, '')
	.trim();

// v2 evidence uses compact keys with the separator removed (`mdmahydrochloride`).
export const stripSampleSubstanceSaltKey = (value) => normalizeSampleSubstanceVocabulary(value)
	.replace(KEY_SALT_SUFFIX, '')
	.trim();
