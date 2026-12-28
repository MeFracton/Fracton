import { sampleStatisticsSubstanceKey } from './sample-statistics.mjs';

// Labs name the form in their own language.
const FORM_WORDS = [
	[/\b(?:pulver|poudre)\b/giu, 'powder'],
	[/\b(?:tabletten?|comprim[ée]s?)\b/giu, 'tablet'],
	[/\bg[ée]lules?\b/giu, 'capsule'],
	[/\bbuvards?\b/giu, 'blotter'],
	[/\bfilze?\b/giu, 'felt'],
	[/\bcailloux\b/giu, 'rocks'],
	[/\b(?:kristalle?|cristaux)\b/giu, 'crystals'],
	[/\bp[âa]te\b/giu, 'paste'],
	[/\bliquide\b/giu, 'liquid'],
	[/\bmedikamente?\b/giu, 'medicine'],
	[/\bpsychedelika\b/giu, 'psychedelics'],
	[/\bnicht\b/giu, 'not'],
	[/\bdessin de\b/giu, 'drawing of'],
];
export const sampleFormLabel = (value) => {
	const label = FORM_WORDS.reduce((text, [word, english]) => text.replace(word, english), String(value || '').trim());
	return label.charAt(0).toUpperCase() + label.slice(1);
};

const POWDER = /\b(?:powder|pulver|poudre|crystals?|kristalle?|cristaux|cailloux|rocks?|p[âa]te|paste)\b/iu;
const OTHER_FORM = /tablet|comprim|\bpills?\b|kapsel|capsule|g[ée]lule|blotter|buvard|filz|\bfelt\b|liquid|flüssig|gumm|edible|vape|cannabis|hash|weed|mushroom|pilz/iu;
const SHARE = /\d\s*(?:%|mg\s*\/\s*g\b)/iu;
const SHARE_UNIT = /^(?:%|mg\s*\/\s*g)$/iu;

/** A loose powder or crystals. Without a form: when the lab gives a share (%, mg/g) and no amount per piece. */
export const isPowderSample = (record) => {
	const form = String(record?.form || '').trim();
	if (form) return POWDER.test(form) && !OTHER_FORM.test(form);
	if (record?.sourceId === 'trimbos' || OTHER_FORM.test(`${record?.title || ''} ${record?.detectedText || ''}`)) return false;
	const doses = (record?.sampleDoses || []).filter((dose) => Number.isFinite(dose?.value));
	return doses.length ? doses.every((dose) => SHARE_UNIT.test(String(dose.unit || '').trim())) : SHARE.test(record?.detectedText || '');
};

// Usually swallowed (MDMA) or smoked (DMT), also as a powder.
const NOT_USUALLY_SNORTED = new Set(['mdma', 'dmt'].map(sampleStatisticsSubstanceKey));
/** Whether to start on the insufflated dose. */
export const startsInsufflated = (record, substance) => isPowderSample(record) && !NOT_USUALLY_SNORTED.has(sampleStatisticsSubstanceKey(substance));
