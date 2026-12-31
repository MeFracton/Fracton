/**
 * Reads which substances a drug-checking service reported and what a sample was sold as.
 *
 * Services write that down in very different ways: a table, a headline ("Trump (MDMA with 4-CMC)",
 * "2-MMC, contaminated with Ketamine, sold as 3-MMC") or a mix of languages. Every name goes through here, both
 * for new samples and for the ones already stored, so a headline never ends up inside the name of a substance.
 */

const fold = (value) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tidy = (value) => String(value ?? '').replace(/\s+/g, ' ').replace(/^[\s,;:+&/|·–-]+|[\s,;:+&/|·–-]+$/gu, '').trim();

export const UNKNOWN_SUBSTANCE = 'Unknown substance';
const NOTHING_ACTIVE = 'No active substance';

/** Drug Lab France's pages print their own PHP errors between the results. */
export const withoutPageErrors = (value) => String(value ?? '')
	.replace(/(?:<br\s*\/?>\s*)*<b>\s*Warning\s*<\/b>\s*:[\s\S]*?\bon line\s*<b>\d+<\/b>(?:\s*<br\s*\/?>)*/giu, ' ')
	.replace(/\s*\bWarning\s*:\s*(?:Undefined|Attempt to|Trying to)\b[\s\S]*?(?:\bon line \d+|$)/gu, ' ')
	// The same error after a name was turned into a key.
	.replace(/warning(?:attemptto|undefined)[a-z0-9]*$/u, '');

/** Splits "MDMA with 4-CMC, Caffeine and 3,4-MDPV" into its parts, but never inside brackets or a name. */
export const splitReportedNames = (value) => {
	const text = String(value ?? '')
		.replace(/\b(?:contaminated|verunreinigt|mixed|gemischt|gestreckt)[\s,]+(?:(?:with|mit|mt)\s+)+/giu, ' + ');
	const parts = [];
	let current = '', depth = 0;
	for (let index = 0; index < text.length; index += 1) {
		const character = text[index];
		if ('([{'.includes(character)) depth += 1;
		if (')]}'.includes(character)) depth = Math.max(0, depth - 1);
		// "M&M's" is a logo.
		if (!depth && !(character === '&' && /(?:^|\s)M$/iu.test(current) && /^M/iu.test(text.slice(index + 1)))) {
			const left = current.trimEnd(), right = text.slice(index + 1).trimStart();
			// "3,4-MDPV" and "N,N-DMT" are one name.
			const inName = character === ',' && ((/\d$/u.test(current) && /^\d/u.test(text.slice(index + 1))) || (/(?:^|[\s(-])\p{L}$/u.test(left) && /^\p{L}\s*[-']/u.test(right)));
			const word = /\s/u.test(character) && text.slice(index).match(/^\s+(?:and|und|with|mit|sowie|plus)(?=\s)/iu);
			if (word) { parts.push(current); current = ''; index += word[0].length - 1; continue; }
			if ((',;|'.includes(character) && !inName) || character === '+' || character === '&') { parts.push(current); current = ''; continue; }
		}
		current += character;
	}
	return [...parts, current].map(tidy).filter(Boolean);
};

const ARTICLE = /^(?:and|und|with|mit|als|an|a|den|dem|der|die|das|einer?|eine[mn]|two|zwei|several (?=unknown)|weitere[mnr]?|another|other (?=synthetic)|traces? of|spuren von|freies|free|pure)\s+/iu;
const STRENGTH = /^(?:(?:extrem\w*|sehr|very|stark\w*|besonders|niedrig|hoch)\s+)*(?:hochdosiert\w*|niedrigdosiert\w*|(?:niedrig|hoch) dosiert\w*|dosiert\w*|(?:high|low)[- ]dosed?|verunreinigt\w*|gestreckt\w*|(?:falsch|un|fehl)deklariert\w*|dosierte?)\s+/iu;
// "LSD-Blotter" and "Heroin Pulver" say what it looked like, not what was in it.
const FORM_AFTER = /[\s-]+(?:blott\w*|filze?|felt|pulver|powder|paste|lösung|öle?|oil|drops?|bestandteilen?|flüssigkeit|liquids?|tropfen\b.*|tabletten?|tablets?|kristalle?|crystals?|mikro|vape)$/iu;
const FORM_NOTE = /\s*\((?:amount|menge|≥|>=?|kristalle?|crystals?|pulver|powder|liquid|harz|bruchstück|kapseln?|vermutete|\S+ suspected|zerkleinert|edibles?|logo|ca\.)[^()]*\)/giu;
const CARRIER = /^(?:blotters?|edibles?|dabs?|vapes?|liquids?|kartuschen-liquid|joint|(?:cbd )?pre-roll joint|(?:thai )?pills?|pillen?|tablets?|tabletten?|powder|pulver|crystals?|kristalle?|paper|samples?|capsules?|kapseln?|xtc'?s?|ecstasy)$/iu;
// Remarks, logos and amounts in the place of a name.
const REMARK = /^(?:complex mixture|extrem\w*|sehr|stark\w*|(?:high|low)-dosed?|(?:un)?known logo|(?:kein(?:e)?|no|ohne) (?:logo|pragung)|logo\b.*|.*\blogo (?:unbekannt|unknown|nicht erkennbar)|farbig|(?:purple|brown|colourless)(?: liquid| crystals| powder)?|nl|copy|bruchstuck|contaminated|expected|komplex\b.*|.*gehalt!*|.* content!*|nicht bestatigt\w*\b.*|unangeschrieben\b.*|[\d.,]+\s*(?:mg|ug|µg|g|%)?|\d+\)|warning|warnung|sold|others?)$/u;
const UNKNOWN = /\b(?:unknown|unidentified|unbekann?t\w*|unbestimmbar\w*|unb\.|nicht identifizierte?\w*)\s*(?:\p{L}+\s+)?(?:substan[cz]\w*|compounds?|contaminat\w*|contaminants?|impurit\w*|verunreinigung\w*|stoffe?|peaks?)\b|^(?!multiple|diverse)\p{L}+ (?:(?:weiteren?|other) )?(?:substanzen|substances)$/iu;
const GROUP = /^(?:high-potency opioids?|benzodiazepines?|benzodiazepin|opioids?|opiates?|(?:semi-)?synthetic cannabinoids?|cathinones?|nitazenes?)$/iu;

const FIXED = new Map(Object.entries({
	'unlosliche bestandteile': 'Insoluble components', 'unloslichen bestandteilen': 'Insoluble components', 'sliche bestandteile': 'Insoluble components', 'insoluble components': 'Insoluble components',
	'verunreinigung': 'Impurities', 'verunreinigungen': 'Impurities', 'impurity': 'Impurities', 'impurities': 'Impurities',
	'synthesis impurity': 'Synthesis impurities', 'synthesis impurities': 'Synthesis impurities', 'synthesis by-product': 'Synthesis by-products', 'synthesis by-products': 'Synthesis by-products',
	'diverse substanzen': 'Multiple substances', 'multiple substances': 'Multiple substances', 'no psychoactives': NOTHING_ACTIVE, 'cathinone - other': 'Other cathinone',
	'nicht genau identifizierte apb-isomere': 'APB isomers', 'iso-3 cmc': 'iso-3-CMC', '4- cmc': '4-CMC', 'ampehtamin': 'Amphetamine', 'aprazolam': 'Alprazolam', 'metamfetamin': 'Methamphetamine',
	'2cb': '2C-B', '2-cb': '2C-B', '2 cb': '2C-B', '2- cb': '2C-B', '2cb pille': '2C-B', '2-cb-pille': '2C-B', 'tusi': 'Tucibi', '2c-b': '2C-B', '2c8': '2C-B', 'kokaain': 'Cocaine', 'stimulanzien': 'Stimulants', 'crystal meth': 'Methamphetamine', 'hash oil': 'Hash oil', 'xanax': 'Xanax',
	'cocain': 'Cocaine', 'synthetic cannabinoid': 'Synthetic cannabinoid', 'synthetic cannabinoids': 'Synthetic cannabinoids', 'semi-synthetic cannabinoids': 'Semi-synthetic cannabinoids',
}));

// Names Fracton doesn't have that are clearly chemical: "3,4-MDMA methylene homolog", "Delta-8-THC".
const CHEMICAL = /\b2C-\p{L}|(?:^|[^\d.])\d{1,2}(?:,\d)*-\p{L}|\b(?:\p{L}+-)?(?:THC|HHC|CBD|CBG|CBN|LSD|M[ME]C|CMC)\p{L}{0,2}\b|INACA|nitazen|cathinon|cannabinoid/iu;
const NAME_WORDS = /\b(?:AC|acid|sulfone|derivative|analogues?|isomers?|homolog|base|hydroxy|hexahydro\w*|impurit\w+|by-products?|components|precursor)\b/iu;
const WRITTEN_NAME = /^\S{4,}\p{Ll}(?:ine?|one?|ole?|ate?|ide?|yl|am|en)$/u;
const SALT = /(?:\*\S+|[\s-]+(?:hydrochlorid|hydrochloride|hc[li]|su?l?fat|sulfate|tartrat|tartrate|citrat|citrate))$/iu;

/**
 * One name, without amounts, remarks, form or salt. Empty when the text isn't a substance at all.
 * `knows` tells whether Fracton recognises a name, `same` whether two names are one substance and `oneName`
 * whether the app treats them as equal without further help.
 */
export const cleanReportedName = (value, { knows = () => false, same = () => false, oneName = () => false } = {}) => {
	let name = tidy(withoutPageErrors(value)
		.replace(/["“”„«»®™]|''/gu, ' ')
		.replace(FORM_NOTE, ' ')
		.replace(/^.*\b(?:amount )?not determined\s+(?=\S)/iu, '')
		.replace(/\s*:?\s*\bamount not determined\b.*$/iu, '')
		.replace(/\s+(?:extrem\w*\s+|sehr\s+)?hoher?\s+\S*gehalt!*$/iu, '')
		.replace(/^(?:(?:extremely|relatively|very)\s+)?(?:high|low)\s+(?:diamorphine|noscapine)(?:\s+content!*)?$/iu, '')
		.replace(/\s+(?:contaminated|unexpected)\s*$/iu, '')
		.replace(/(\p{L}|\d)-\s+(?=\p{L}|\d)/gu, '$1-')
		.replace(/(?<=\p{L}{4})-?beimengung$/iu, '')
		.replace(/^\(([^()]+)\)$/u, '$1')
		.replace(/(?<=\p{Ll})Amphetamine/gu, 'amphetamine'));
	for (let before = ''; before !== name;) {
		before = name;
		if (UNKNOWN.test(name)) return UNKNOWN_SUBSTANCE;
		name = tidy(name.replace(ARTICLE, '').replace(STRENGTH, '').replace(/^\p{L}+\s+proben als\s+/iu, ''));
	}
	if (/\b(?:ohne|without)\b.*\b(?:active|wirkstoff|substan)/iu.test(name)) return NOTHING_ACTIVE;
	// A bracket that was opened or closed somewhere else.
	if ((name.match(/\(/g) || []).length !== (name.match(/\)/g) || []).length) name = tidy(name.replace(/^\)|\($/g, '').replace(/^([^(]*)\)/u, '$1').replace(/\(([^)]*)$/u, '$1'));
	const fixed = () => FIXED.get(fold(name));
	if (fixed()) return fixed();
	if (!name || REMARK.test(fold(name))) return '';
	for (let before = ''; before !== name;) { before = name; const without = tidy(name.replace(SALT, '')); if (without) name = without; }
	const family = name.match(/^(?:cathinone|nitazene|opioid|benzodiazepine)\s+-\s+(.+)$/iu);
	if (family) name = family[1];
	const bracket = name.match(/^(.+?)\s*\(\s*([^()]+?)\s*\)$/u);
	if (bracket) {
		const [, outside, inside] = bracket, base = tidy(outside.replace(FORM_AFTER, ''));
		// "Benzodiazepine (Alprazolam)" says which one.
		if (CARRIER.test(base) || (knows(inside) && !knows(base) && !CHEMICAL.test(base) && !WRITTEN_NAME.test(base) && !GROUP.test(inside))) name = inside;
		else if (GROUP.test(base) && (knows(inside) || CHEMICAL.test(inside))) name = inside;
		// "Mephedrone (4-MMC)" is one name twice, and in "Amphetamine and Caffeine (Speed)" the bracket is about both.
		else if (oneName(base, inside) || GROUP.test(inside) || (knows(base) && !same(base, inside) && (knows(inside) || !CHEMICAL.test(inside)))) name = base;
		else if (!knows(base) && !knows(inside) && !CHEMICAL.test(name) && !WRITTEN_NAME.test(inside)) name = base;
		else name = `${base} (${inside})`;
	}
	if (!knows(name) && !/\)$/u.test(name)) { const bare = tidy(name.replace(FORM_AFTER, '')); if (bare && !CARRIER.test(name)) name = bare; }
	// German names without the last letter ("Procain", "Dimethylpentylon").
	if (/(?:in|on|ol|at)$/u.test(name) && !knows(name) && knows(`${name}e`)) name = `${name}e`;
	return fixed() || (CARRIER.test(name) ? '' : name);
};

export const createResultReader = ({ knows, same, oneName, isTitle = knows }) => {
	const clean = (value) => cleanReportedName(value, { knows, same, oneName });
	const uniqueNames = (names) => names.filter((name, index) => name && !names.slice(0, index).some((other) => same(other, name)));
	const isResult = (name) => Boolean(name) && (knows(name) || knows(name.replace(/\s*\(.*$/u, '')) || GROUP.test(name) || CHEMICAL.test(name) || FIXED.has(fold(name)) || name === UNKNOWN_SUBSTANCE || name === NOTHING_ACTIVE);

	// Not in Fracton's list, but written like a substance: "Methallylescaline", or a code after a known name.
	const isPlausible = (name, index) => CHEMICAL.test(name) || (NAME_WORDS.test(name) && /[\p{Ll}\d]/u.test(name)) || /^\p{Lu}[\p{L}\d]*-(?:\S*-)?\p{Lu}{3,}$/u.test(name) || WRITTEN_NAME.test(name) || (index > 0 && /^\p{Lu}{3,6}$/u.test(name));

	/** "Cocaine-Procaine- Caffeine mixture" and "MDMA-Ketamine mixture". */
	const mixtureParts = (name) => {
		const bare = tidy(name.replace(/\s*\([^()]*\)/gu, '').replace(FORM_AFTER, ''));
		// "Lidocaine-Cocaine" without the word.
		if (!/\bmixture\b/iu.test(name)) return !knows(bare) && /^\p{L}{5,}(?:-\p{L}{5,})+$/u.test(bare) && bare.split('-').every(isTitle) ? bare.split('-') : null;
		const pieces = bare.replace(/\bmixture\b.*$/iu, '').split('-').map((piece) => piece.trim()).filter(Boolean), found = [];
		for (let start = 0; start < pieces.length;) {
			let end = pieces.length;
			while (end > start && !knows(pieces.slice(start, end).join('-'))) end -= 1;
			if (end === start && /\p{L}{4,}(?:ine?|one?|ole?|fen|am|ate)$/iu.test(pieces[start])) end += 1;
			if (end === start) return null;
			found.push(pieces.slice(start, end).join('-'));
			start = end;
		}
		return found;
	};
	const namesIn = (part) => {
		const mixture = mixtureParts(part);
		if (mixture) return mixture.map(clean);
		// "NASA / 2cb": a logo and a substance.
		if (part.replace(/\([^()]*\)/gu, '').includes('/') && !knows(part)) {
			const named = part.split('/').map(clean).filter(isResult);
			if (named.length) return named;
			return [];
		}
		const name = clean(part), words = name.split(' ');
		// "Procaine Benzoylecgonine": a comma is missing.
		return words.length > 1 && !knows(name) && words.every((word) => word.length > 3 && isTitle(word)) ? words : [name];
	};

	/** The names in a list. A logo in front ("Punisher, MDMA with Caffeine") isn't one of them. */
	const fromPhrase = (name) => {
		// "LSD in unwirksamer Menge", "Morty LSD": keep the substance. "2C-B AC" is a whole name.
		if (!/\s/u.test(name) || /\)$/u.test(name) || name === NOTHING_ACTIVE || name === UNKNOWN_SUBSTANCE || knows(name) || FIXED.has(fold(name)) || GROUP.test(name) || NAME_WORDS.test(name)) return [name];
		if (/\b(?:ohne|without|kein\w*|no)\b/iu.test(name)) return [];
		const named = name.split(/[\s:]+/u).map(clean).filter((word) => word && !/^cannabinoid/iu.test(word) && (CHEMICAL.test(word) || (isTitle(word) && (word.length > 4 || word === word.toUpperCase()))));
		return named.length ? named : /synthetic cannabinoid/iu.test(name) ? ['Synthetic cannabinoid'] : [name];
	};
	const readList = (text, certain = false) => {
		const names = splitReportedNames(String(text).replace(/^(?:a )?mixture (?:aus|of)\s+/iu, '')).flatMap(namesIn).filter(Boolean).flatMap(fromPhrase)
			// Leftovers of a sentence: "eingereicht", "sehr niedrig".
			.filter((name) => isResult(name) || !/^\p{Ll}[\p{Ll}\s]+$/u.test(name));
		if (!names.some(isResult)) return certain ? uniqueNames(names) : [];
		// A logo between the names ("1up, 2C-B") isn't one.
		return uniqueNames(names.filter((name, index) => isResult(name) || isPlausible(name, index)));
	};

	/** What a list of names holds when every part is a substance, known to Fracton or not. */
	const readNames = (values) => uniqueNames(values.flatMap((value) => splitReportedNames(value).flatMap((part) => {
		if (/^(?:XTC|Ecstasy)\b/iu.test(part)) return ['Ecstasy'];
		const names = namesIn(part).filter(Boolean);
		return names.length ? names : part.includes('/') ? [clean(part.replace(/\s*\/\s*/gu, ' / '))] : [];
	})));

	/**
	 * A headline: what was found and what it was sold as. `logoFirst` is for services that write
	 * "Logo (what was found)"; elsewhere a bracket holds another name for the same substance.
	 */
	const readTitle = (title, { logoFirst = false } = {}) => {
		let text = tidy(String(title ?? '').replace(/\(\(/gu, '(').replace(/^(\S+) in (\S+ (?:pulver|powder))$/iu, '$1 + $2').replace(/^(?:warning|warnung)!?\s+/iu, '').replace(/\s+unangeschrieben\b.*$/iu, '').replace(/\b(?:contains?|enthält)(?: too much| zu viel)?\b/giu, 'with'));
		text = text.replace(/,?\s+(?:das|die|der)\s+als\s+(.+?)\s+(?:erworben|verkauft|gekauft)\s+wurden?\b/iu, ' sold as $1').replace(/\bverkauft(?:\s+als)?\b/iu, 'sold as');
		let sold = '';
		const last = text.match(/^(.*?)\(((?:[^()]|\([^()]*\))+)\)?$/u);
		// "Jigsaw (2C-B sold as MDMA)"
		if (last && /\bsold\b.*\bas\b/iu.test(last[2])) text = last[2];
		const claim = text.match(/^(.*?)[\s,]*\b(?:sold|bought|submitted|missold)(\s+(?:with|and)\s+.+?)?\s+as\s+(.+)$/iu)
			|| text.match(/^(.+?)()\s+(?:anstatt|instead of|statt|als)\s+(.+)$/iu);
		if (claim) { text = `${claim[1]}${claim[2] || ''}`; sold = claim[3]; }
		// "3-CMC sold as 4-MMC with synthesis impurities"
		const extra = sold.match(/^(.+?)\s+with\s+(synthesis .+)$/iu);
		if (extra) { sold = extra[1]; text = `${text} with ${extra[2]}`; }
		text = text.replace(/^(.+?)\s+-\s+(?=\p{L})(?!mixture)/u, (whole, before) => (knows(clean(before)) ? `${before} + ` : ''));
		let found = readList(text, Boolean(claim));
		const bracket = logoFirst && text.match(/^(.*?)\s*\(((?:[^()]|\([^()]*\))+)\)?$/u);
		if (bracket) {
			const [, logo, content] = [...bracket], inner = content.replace(/^[^()]*\)\s*\(/u, ''), inside = readList(inner);
			const outside = readList(logo.replace(/\([^()]*\)/gu, ' '));
			const several = splitReportedNames(inner).length > 1, oneLogo = splitReportedNames(text).length === 1;
			// "N-Ethylpentedrone (NEP)" is one name twice, "NASA / 2cb (2C-B)" a logo.
			if (inside.length && (!outside.length || (oneLogo && (several || !knows(clean(logo)) || !outside.some((name) => same(name, inside[0])))))) {
				found = /^\s*(?:and|und|with|mit|\+)\b/iu.test(inner) ? uniqueNames([...outside, ...inside]) : inside;
				if (!sold && /^(?:xanax|valium|ritalin|captagon|adderall|oxycontin)$/iu.test(logo.trim())) sold = logo.trim();
			}
		}
		// "Hochdosierte XTC's" is a warning about ecstasy, whatever was in it.
		if (!found.length && /\b(?:XTC|Ecstasy)\b/iu.test(text)) found = ['Ecstasy'];
		return { found, sold: readNames([sold]) };
	};

	return { clean, isResult, readList, readNames, readTitle, uniqueNames };
};

const AMOUNT = String.raw`(?:amount )?not determined|[<>≤≥~]?\s*\d+(?:[.,]\d+)?\s*(?:mg\/g|mg\s*\/?\s*ml|mg|µg|μg|ug|%)`;
// The laboratory's own list: "MDMA: 20% Caffeine: 3%" or "2C-B: 18.3 mg per piece (5.9%)".
const PAIR = new RegExp(String.raw`(\S.*?)\s*:\s*(${AMOUNT})(?![\p{L}\d])`, 'giu');

const readAmount = (text) => {
	const [, value, unit] = String(text).match(/(\d+(?:[.,]\d+)?)\s*(\S.*)$/u) || [];
	if (!value) return { text: 'amount not determined' };
	const plainUnit = unit.toLowerCase().replace(/\s+/g, '').replace(/[µμ]g/u, 'ug').replace(/^mg\/?ml$/u, 'mg/ml');
	return { text: `${value.replace(',', '.')}${plainUnit === '%' ? '' : ' '}${plainUnit === 'ug' ? 'µg' : plainUnit === 'mg/ml' ? 'mg/mL' : plainUnit}`, value: Number(value.replace(',', '.')), unit: plainUnit };
};
// Reported, but not something with a dose or a page of its own.
const NOT_LISTED = new Set([UNKNOWN_SUBSTANCE, NOTHING_ACTIVE, 'Insoluble components', 'Impurities', 'Multiple substances']);
const replaceText = (record, from, to) => {
	if (!from || from === to || from.length < 4) return;
	for (const field of ['summary', 'description']) if (typeof record[field] === 'string') record[field] = record[field].split(from).join(to);
};

/** Corrects what was found, what it was sold as and the amounts of one record, from the best text the source gives. */
export const repairReportedNames = (record, reader) => {
	const { clean, readList, readNames, readTitle, uniqueNames } = reader;
	const before = JSON.stringify([record.detectedSubstances, record.claimedSubstances, record.sampleDoses, record.detectedText]);
	const doses = (Array.isArray(record.sampleDoses) ? record.sampleDoses : []).filter(Boolean);
	const oldText = String(record.detectedText || '');
	let found = [], amounts = new Map(), sold = null, newDoses = null;
	// A headline that lost its text says nothing about the claim, so keep what was read before.
	const claimFrom = (title) => (title.sold.length || !record.claimedSubstances?.length ? title.sold : readNames(record.claimedSubstances));

	if (record.sourceId === 'saferparty') {
		const title = readTitle(record.title, { logoFirst: true });
		const parts = String(record.composition || '').split(' · ').map((part) => part.trim()).filter(Boolean);
		if (parts.length) {
			// "Free THC" is part of the THC in the same table.
			const names = parts.map((part) => part.replace(/:\s*(?:[<>≤≥~]?\s*\d|per\b).*$/u, '')), listed = names.map((name) => clean(name));
			found = uniqueNames(listed);
			// "Rabbit (2C-B with MDMA)" with only 2C-B in the table. Otherwise the title is another name for the same.
			const named = title.found.filter((name) => !NOT_LISTED.has(name) && !/^synthesis|cannabi|hashish|^heroin$/iu.test(name));
			if (named.length > found.filter((name) => !NOT_LISTED.has(name)).length) found = uniqueNames([...found, ...named]);
			newDoses = [...new Map(doses.map((dose) => ({ ...dose, isFree: /^free\s|^freies\s/iu.test(dose.substance || ''), substance: clean(dose.substance) }))
				.sort((left, right) => left.isFree - right.isFree)
				// "Amount not determined" comes with a 0.
				.filter((dose) => dose.substance && Number(dose.value) !== 0)
				.map((dose) => [`${dose.substance} ${dose.isFree ? '' : dose.value}`, dose])
				.filter(([, dose], index, all) => !dose.isFree || !all.some(([, other]) => !other.isFree && other.substance === dose.substance)))
				.values()].map(({ isFree, ...dose }) => dose);
		} else found = title.found;
		sold = claimFrom(title);
	} else if (record.sourceId === 'drugchecking-berlin') {
		const title = readTitle(record.title), pairs = [...oldText.matchAll(PAIR)];
		newDoses = [];
		for (const [, name, amountText] of pairs) {
			for (const substance of readNames([name])) {
				const amount = readAmount(amountText);
				found.push(substance);
				if (!amounts.has(substance)) amounts.set(substance, amount.text);
				if (amount.unit && amount.unit !== 'mg/ml' && !NOT_LISTED.has(substance)) newDoses.push({ substance, value: amount.value, unit: amount.unit });
			}
		}
		found = uniqueNames([...found, ...title.found]);
		if (!found.length && oldText && !String(record.title).includes(oldText)) found = readList(oldText, true);
		sold = claimFrom(title);
		// "sold as Cocaine", or a sentence from the page: the name of the sample is missing.
		if (found.length && (/^sold as\b/iu.test(record.title) || /^\p{Ll}.*\s.*\.$/u.test(record.title))) {
			const written = `${found.join(' and ')}${sold.length ? `, sold as ${sold.join(' and ')}` : ''}`;
			if (String(record.imageAlt || '').startsWith(record.title)) record.imageAlt = written + record.imageAlt.slice(record.title.length);
			record.title = written;
		}
	} else if (record.sourceId === 'triptalks' || record.sourceId === 'checkit') {
		const parts = splitReportedNames(oldText).map((part) => part.match(/^(.*?)\s*:\s*((?:not determined|amount not determined|[<>≤≥~]?\s*\d).*)$/iu) || [part, part, '']);
		const title = readTitle(record.title, { logoFirst: true });
		// "MDMA*HCl (Tab.1): 223,2 mg" was stored as "1): 223.2 mg": two of the same pill.
		const nameOf = (text) => (/^\d+\)$/u.test(String(text).trim()) && record.claimedSubstances?.length === 1 ? clean(record.claimedSubstances[0]) : clean(text));
		for (const [, name, amount] of parts) { const cleaned = nameOf(name); if (cleaned) { found.push(cleaned); if (amount) amounts.set(cleaned, [...new Set([amounts.get(cleaned), ...amount.split(' / ').map((one) => readAmount(one).text)].filter(Boolean))].join(' / ')); } }
		found = uniqueNames(found);
		if (/[()]/u.test(oldText) && !readList(oldText).length || !found.length) found = title.found.length ? title.found : found;
		newDoses = doses.map((dose) => ({ ...dose, substance: nameOf(dose.substance) })).filter((dose) => dose.substance || !doses.some((other) => other.substance));
		// checkit already lists "Ecstasy" as MDMA.
		sold = readNames(record.sourceId === 'checkit' && record.claimedSubstances?.length ? record.claimedSubstances : [record.claimedText]);
	} else {
		// Drug Lab's percentages come from its composition, which is read again after this.
		if (record.sourceId === 'druglab' && /\d\s*%/u.test(record.composition || '')) newDoses = doses.filter((dose) => dose.unit !== '%');
		found = uniqueNames((record.detectedSubstances || []).map((name) => FIXED.get(fold(name)) || name));
		const claimed = Array.isArray(record.claimedSubstances) ? record.claimedSubstances : [];
		sold = uniqueNames(claimed.map((name) => FIXED.get(fold(name)) || name));
	}

	const listed = found.filter((name) => !NOT_LISTED.has(name));
	const own = ['saferparty', 'drugchecking-berlin', 'triptalks', 'checkit'].includes(record.sourceId);
	if (own) {
		record.detectedText = found.map((name) => (amounts.has(name) ? `${name}: ${amounts.get(name)}` : name)).join(', ');
		record.displaySubstance = listed.length > 1 ? 'Multiple substances' : listed[0] || (found.length ? found[0] : '');
		if (record.sourceId !== 'triptalks' && record.sourceId !== 'checkit') record.claimedText = sold.join(', ');
		replaceText(record, oldText, record.detectedText);
	}
	record.detectedSubstances = listed;
	record.claimedSubstances = sold;
	if (newDoses) {
		record.sampleDoses = newDoses;
		const first = newDoses.find((dose) => /^(?:mg|ug)$/u.test(dose.unit)) || newDoses[0];
		Object.assign(record, { sampleDose: first?.value ?? null, sampleDoseUnit: first?.unit || '', doseSubstance: first?.substance || (listed.length === 1 ? listed[0] : '') });
	}
	// The statistics keep their own copy of these names, so that has to be read again.
	if (before !== JSON.stringify([record.detectedSubstances, record.claimedSubstances, record.sampleDoses, record.detectedText])) record.statisticsEvidence = null;
	return record;
};
