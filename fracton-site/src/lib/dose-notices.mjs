/**
 * Dose cards for a substance page: what a source says next to its dose table.
 *
 * "caution" (yellow) is for text about serious harm or a limit not to cross. Everything else is "info"
 * (a plain card): tentative data, varying potency, general care. The wording decides, not words like
 * "caution", which sources put in front of both.
 */
const text = (value) => (value == null ? '' : String(value).replace(/\s+/g, ' ').trim());

const SERIOUS_HARM = [
	/\b(?:deaths?|died|lethal|fatal(?:ity|ities)?|overdos\w*)\b/i,
	/\b(?:seizures?|convuls\w*|coma|unconscious\w*|hospitali[sz]\w*|psychosis|psychotic|manic)\b/i,
	/\bblack(?:s|ed|ing)?[ -]?outs?\b/i,
	/\bheavy (?:sedation|sleep)\b/i,
	/\bserotonin (?:syndrome|toxicity)\b/i,
	/\bliver (?:damage|failure|toxicity)\b/i,
	/\b(?:serious|severe|permanent) (?:harm|damage|injur\w*)\b/i,
	/\b(?:cardiovascular|cardiac|heart)\b.{0,40}\b(?:toxicity|risk|failure|attacks?)\b/i,
	/\bextreme(?:ly)? (?:caution|dangerous)\b/i,
	/\bdangerous\b/i,
	/\bhigh risk\b/i,
];
const HARD_LIMIT = [
	/\b(?:do|should|must) not (?:exceed|take more)\b/i,
	/\bnot (?:recommended )?(?:to )?(?:consume|take|exceed) (?:more|greater|higher) than\b/i,
	/\bmaximum (?:recommended )?(?:daily )?dos(?:e|age)\b/i,
];
// With an opioid, a small error or a stronger batch is enough to stop breathing.
const OPIOID_STRENGTH = /\bpotent\b|\bvar(?:y|ies)\b/i;

/** @returns {'caution' | 'info'} */
export const doseNoticeTone = (value, { opioid = false } = {}) => {
	const copy = text(value);
	return [...SERIOUS_HARM, ...HARD_LIMIT].some((pattern) => pattern.test(copy)) || (opioid && OPIOID_STRENGTH.test(copy))
		? 'caution'
		: 'info';
};

const UNIT = "(?:mcg|[mkuµμ]?g|ml|l)(?:'s)?\\b";
const AMOUNT = `[~<>≤≥]*\\s*\\d[\\d.,]*\\s*\\+?\\s*(?:${UNIT})?`;
const DOSE_RANGE = new RegExp(
	'(?:\\b(?:oral|insufflated|intravenous|intramuscular|iv|im|rectal|sublingual(?:ly)?|buccal|smoked|vapou?ri[sz]ed|transdermal|plugged)[\\s/]+)*'
	+ `\\b(?:threshold|light|common|strong|heavy|dangerous)\\s*:\\s*${AMOUNT}(?:\\s*-\\s*${AMOUNT})?\\s*\\+?\\.?`,
	'gi',
);

/** The sentence a source wrote next to its dose table, without the table itself. */
export const doseNoteProse = (value) => {
	const prose = text(value)
		.replace(DOSE_RANGE, ' ')
		.replace(/(^|[\s|])note\s*:/gi, '$1')
		.replace(/\s*\|+\s*/g, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[\s\-–—:;,.]+/, '')
		.replace(/^warning\s*[-–—:]\s*(.)/i, (_, first) => first.toUpperCase())
		.trim();
	return (prose.match(/\p{L}{2,}/gu) || []).length > 1 ? prose : '';
};

const words = (value) => new Set(value.toLowerCase().match(/\d+(?:\.\d+)?|\p{L}+/gu) || []);

// TripSit stores the same note twice, sometimes worded a little differently.
const alreadySaid = (value, said) => {
	const own = words(value);
	return said.some((other) => {
		const theirs = words(other);
		const shared = [...own].filter((word) => theirs.has(word)).length;
		return shared / Math.min(own.size, theirs.size) >= 0.6
			&& [...own].every((word) => !/^\d/.test(word) || theirs.has(word));
	});
};

const dangerousLevel = ({ name, dose }) => {
	const min = dose?.dangerous?.min;
	if (!Number.isFinite(min)) return '';
	const unit = text(dose.dangerous.units || dose.units).replace(/^(?:ug|mcg)$/i, 'µg');
	const route = text(name).replaceAll('_', ' ').toLowerCase();
	return `${min.toLocaleString('en-US')}${unit ? ` ${unit}` : ''} and up${route ? ` (${route})` : ''} is listed as dangerous.`;
};

/**
 * One card per source and rank, caution first.
 * @param {Array<{ source: string, note?: unknown, warnings?: unknown[], roas?: any[], opioid?: boolean }>} entries
 * @returns {Array<{ source: string, tone: 'caution' | 'info', paragraphs: string[] }>}
 */
export const buildDoseNotices = (entries) => {
	const notices = entries.flatMap(({ source, note, warnings = [], roas = [], opioid = false }) => {
		const prose = [];
		for (const value of [note, ...warnings, ...roas.flatMap((roa) => roa?.doseWarnings || [])]) {
			const copy = doseNoteProse(value);
			if (copy && !alreadySaid(copy, prose)) prose.push(copy);
		}
		const levels = [...new Set(roas.map(dangerousLevel).filter(Boolean))];
		const caution = [...levels, ...prose.filter((copy) => doseNoticeTone(copy, { opioid }) === 'caution')];
		const info = prose.filter((copy) => doseNoticeTone(copy, { opioid }) === 'info');
		return [
			...(caution.length ? [{ source, tone: 'caution', paragraphs: caution }] : []),
			...(info.length ? [{ source, tone: 'info', paragraphs: info }] : []),
		];
	});
	return notices.sort((left, right) => Number(right.tone === 'caution') - Number(left.tone === 'caution'));
};
