/** What a sample card is called, and the order that gives. Used by the page and by the server. */
import { canonicalSampleSubstanceLabel, splitSubstanceText, targetAliases } from './live-sample-utils.mjs';
import { foundSubstances, matchingSampleTags } from './sample-tags.mjs';

export const translateClientText = (value) => String(value || '')
	.replace(/\bAucune\s+substance\s+active\b/giu, 'No active substance')
	.replace(/\bNinguna\s+sustancia\s+activa\b/giu, 'No active substance')
	.replace(/\bGeen\s+actieve\s+stof\b/giu, 'No active substance')
	.replace(/\bKeine\s+akt(?:ive|iven)\s+Substanz(?:en)?\b/giu, 'No active substance')
	.replace(/\bAmph[eé]tamine\b/giu, 'Amphetamine')
	.replace(/\bAmfetamina\b/giu, 'Amphetamine')
	.replace(/\bAnfetamina(?:\s+Sulfato)?\b/giu, 'Amphetamine')
	.replace(/\bParac[eé]tamol\b/giu, 'Paracetamol')
	.replace(/\bCaf[eé]ine\b|\bCafe[ií]na\b|\bKoffein\b/giu, 'Caffeine')
	.replace(/\bCoc[aá]ine\b|\bCoca[ií]na\b|\bKokain\b/giu, 'Cocaine')
	.replace(/\bH[eé]ro[ií]ne\b|\bHero[ií]na\b/giu, 'Heroin')
	.replace(/\bK[eé]tamine\b|\bKetamina\b|\bKetamin\b/giu, 'Ketamine')
	.replace(/\bM[eé]thamph[eé]tamine\b|\bMetanfetamina\b|\bMethamphetamin\b/giu, 'Methamphetamine')
	.replace(/\bM[eé]ph[eé]drone\b|\bMefedrona\b|\bMephedron\b/giu, 'Mephedrone')
	.replace(/\bUnbekannte(?:r|s)?\s+Substanz(?:en)?\b/giu, 'Unknown substance')
	.replace(/\bH(?:e|\u00e9)ro(?:i|\u00ef)ne\b|\bHeroina\b/giu, 'Heroin')
	.replace(/\bCoc(?:a|\u00e1)(?:i|\u00ef)ne\b|\bCoca(?:i|\u00ed)na\b/giu, 'Cocaine')
	.replace(/\bProc(?:a|\u00e1)(?:i|\u00ef)ne\b/giu, 'Procaine')
	.replace(/\bunbekannt(?:e|en|er|es)?\s+Substanzen\b/giu, 'Unknown substances')
	.replace(/\bunbekannt(?:e|en|er|es)?\s+Substanz\b/giu, 'Unknown substance')
	.replace(/\bLSD[-\s](?:Derivat|Analogon)\b/giu, 'LSD analogue')
	.replace(/amphetamin\b/giu, 'amphetamine')
	.replace(/\bSustancia\s+desconocida\b/giu, 'Unknown substance')
	.replace(/\bProduit\s+inconnu\b|\bSubstance\s+inconnue\b/giu, 'Unknown substance')
	.replace(/\bverunreinigt\s+mit\b/giu, 'contaminated with')
	.replace(/\bin\s+plaats\s+van\b/giu, 'instead of')
	.replace(/\bohne\s+Mengenbestimmung\b/giu, 'amount not determined')
	.replace(/\bAucun\b/giu, 'None');

export const isPlaceholderSubstance = (value) => /^(?:warning|none|no active substances?|unknown|unknown substance|multiple substances|no psychoactive substances?|inert|inactive|(?:and\s+)?others?|insoluble components|impurities|no result published|synthese(?:nebenprodukte|verunreinigungen))$/i.test(String(value || '').trim());

export const cleanSubstanceLabel = (value) => canonicalSampleSubstanceLabel(translateClientText(value)
	.replace(/\b(?:hydrochloride|hydrochlorid)\b/gi, '')
	.replace(/\s*[:(].*$/s, '')
	.replace(/\s+\d+(?:[.,]\d+)?\s*(?:mg|ug|\u00b5g|\u00c2\u00b5g)\b.*$/iu, '')
	.replace(/^[()[\]{}]+|[()[\]{}]+$/g, '')
	.replace(/[\s-]+$/, '')
	.replace(/\s+/g, ' ')
	.trim());

export const splitReportedSubstances = (value) => splitSubstanceText(value);

export const substanceKey = (value) => cleanSubstanceLabel(value)
	.normalize('NFKD')
	.replace(/[\u0300-\u036f]/g, '')
	.toLowerCase()
	.replace(/[^a-z0-9]+/g, '');

export const sameSubstance = (left, right) => {
	const leftKey = substanceKey(left);
	const rightKey = substanceKey(right);
	if (!leftKey || !rightKey) return false;
	if (leftKey === rightKey) return true;
	const leftAliases = targetAliases(left).map(substanceKey);
	const rightAliases = targetAliases(right).map(substanceKey);
	if (leftAliases.includes(rightKey) || rightAliases.includes(leftKey)) return true;
	const stripSalt = (key) => key.replace(/(?:hydrochloride|hydrochlorid|tartrate|sulfate|sulphate|citrate|acetate|succinate|fumarate|mesylate)$/i, '');
	return stripSalt(leftKey) === stripSalt(rightKey)
		&& (stripSalt(leftKey) !== leftKey || stripSalt(rightKey) !== rightKey);
};

export const cardSubstanceLabel = (record, target) => {
	const explicit = cleanSubstanceLabel(record.displaySubstance || '');
	if (/^multiple substances$/i.test(explicit)) return 'Multiple substances';
	const explicitParts = splitReportedSubstances(record.displaySubstance)
		.map(cleanSubstanceLabel)
		.filter((label) => label && !isPlaceholderSubstance(label));
	if (explicitParts.length > 1) return 'Multiple substances';
	if (explicit && !isPlaceholderSubstance(explicit)) return explicit;
	if (record.aggregate) return 'Multiple substances';
	const detected = Array.isArray(record.detectedSubstances) ? record.detectedSubstances.filter(Boolean) : [];
	const detectedTextParts = splitReportedSubstances(record.detectedText).map(cleanSubstanceLabel).filter(Boolean);
	const detectedLabels = Array.from(new Set([...detected, ...detectedTextParts].map(cleanSubstanceLabel).filter(Boolean)));
	const distinctDetected = detectedLabels.filter((label, index, all) => !all.some((other, otherIndex) => otherIndex < index && sameSubstance(other, label)));
	if (distinctDetected.length > 1) return 'Multiple substances';
	const fallback = distinctDetected[0] || record.doseSubstance || record.structureSubstance || target;
	return cleanSubstanceLabel(fallback) || 'Unknown substance';
};

/**
 * The name on the card: "MDMA + Cocaine" for a mixture, the searched substance first.
 * Sorting and grouping keep using cardSubstanceLabel, so mixtures stay together there.
 */
export const cardTitle = (record, target = '') => {
	const label = cardSubstanceLabel(record, target);
	if (label !== 'Multiple substances') return label;
	const names = [];
	for (const entry of foundSubstances(record)) {
		const name = cleanSubstanceLabel(entry.label) || entry.label;
		if (!isPlaceholderSubstance(name) && !names.some((other) => sameSubstance(other, name))) names.push(name);
	}
	if (!names.length) return label;
	const searched = target ? names.findIndex((name) => sameSubstance(name, target)) : -1;
	if (searched > 0) names.unshift(...names.splice(searched, 1));
	if (matchingSampleTags(record).includes('unidentified')) names.push('unidentified');
	return names.length > 3 ? `${names.slice(0, 2).join(' + ')} + ${names.length - 2} more` : names.join(' + ');
};

const titleCollator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
/* Substance A–Z groups by first letter instead of month. */
// The name the card shows (cardSubstanceLabel), cached per record.
const sortLabelCache = new WeakMap();
const sortLabelFor = (record, target = '') => {
	let label = sortLabelCache.get(record);
	if (label === undefined) {
		label = cardSubstanceLabel(record, target);
		sortLabelCache.set(record, label);
	}
	return label;
};
const isMixedLabel = (label) => label === 'Multiple substances';
export const compareBySubstance = (left, right) => {
	const a = sortLabelFor(left);
	const b = sortLabelFor(right);
	if (isMixedLabel(a) !== isMixedLabel(b)) return isMixedLabel(a) ? 1 : -1;
	return titleCollator.compare(a, b);
};
export const letterKeyForRecord = (record) => {
	const label = sortLabelFor(record);
	if (isMixedLabel(label)) return 'letter-mixed';
	const first = label.trim().charAt(0).toLocaleUpperCase('en');
	return /\p{L}/u.test(first) ? `letter-${first}` : 'letter-#';
};
