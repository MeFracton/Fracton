// Turns the names laboratories write into one substance per name.
// Services spell the same thing differently ("Heroine", "Procain", "Mephedrone (4-MMC)"), put mixtures
// in one field ("Cocaine-Procaine mixture") and fill empty fields with words ("Not Specified").
import { AMBIGUOUS_SOLD_AS, sampleStatisticsSubstanceKey } from './sample-statistics.mjs';

const SPELLINGS = Object.freeze({
	speed: 'amphetamine', amfetamine: 'amphetamine', amphetaminebase: 'amphetamine',
	crack: 'cocaine', crackcocaine: 'cocaine', cocain: 'cocaine', kokain: 'cocaine', cocainebase: 'cocaine', cocainefreebase: 'cocaine', cocainehcl: 'cocaine',
	heroine: 'heroin', heroinbase: 'heroin', diacetylmorphine: 'heroin', diacetylmorphin: 'heroin',
	crystalmeth: 'methamphetamine', metamphetamine: 'methamphetamine',
	procain: 'procaine', lidocain: 'lidocaine', phenacetine: 'phenacetin', norkokain: 'norcocaine',
	tetramisole: 'levamisole', tetramisol: 'levamisole', levamisol: 'levamisole', tetramisolelevamisole: 'levamisole', levamisoletetramisole: 'levamisole',
	acetaminophen: 'paracetamol', meskalin: 'mescaline', methylon: 'methylone', oxycodon: 'oxycodone', codein: 'codeine', methaqualon: 'methaqualone', morphin: 'morphine',
	'6mam': '6monoacetylmorphine', '6acetylmorphine': '6monoacetylmorphine', mam: '6monoacetylmorphine',
	nethylpentedron: 'nep', nethylpentedrone: 'nep', nethylpentylon: 'nethylpentylone', nmethylpentylon: 'dipentylone', nmethylpentylone: 'dipentylone', dimethylpentylon: 'dipentylone', dimethylpentylone: 'dipentylone',
	clephedron: '4cmc', clephedrone: '4cmc', clophedron: '3cmc', clophedrone: '3cmc', metaphedron: '3mmc', metaphedrone: '3mmc',
	mephedron: 'mephedrone', '4methylmethcathinone': 'mephedrone', '3methylmethcathinone': '3mmc', '2methylmethcathinone': '2mmc',
	phenethylamin: 'phenethylamine', '2pea': 'phenethylamine', '2phenethylamine': 'phenethylamine', '1pea': '1phenylethylamine',
	fent: 'fentanyl', fet: 'fentanyl', fenty: 'fentanyl', fetty: 'fentanyl', fentanly: 'fentanyl', dph: 'diphenhydramine', tranq: 'xylazine', psilocybine: 'psilocybin',
	aderal: 'amphetamine', adderallpresses: 'amphetamine', perc: 'oxycodone', oxy: 'oxycodone', m30: 'oxycodone', farmapram: 'alprazolam', anavar: 'oxandrolone',
	// Services do not tell the two mirror forms apart.
	sketamine: 'ketamine', rketamine: 'ketamine', ketamines: 'ketamine', esketamine: 'ketamine', sketamineesketamine: 'ketamine', tuci: 'tucibi',
	delta9tetrahydrocannabinol: 'cannabis', msm: 'methylsulfonylmethane',
});
const NAMES = Object.freeze({
	procaine: 'Procaine', lidocaine: 'Lidocaine', phenacetin: 'Phenacetin', levamisole: 'Levamisole', norcocaine: 'Norcocaine', noscapine: 'Noscapine', papaverine: 'Papaverine',
	'6monoacetylmorphine': '6-MAM', nep: 'NEP', '3cmc': '3-CMC', '4cmc': '4-CMC', '1phenylethylamine': '1-PEA', phenethylamine: 'Phenethylamine', dipentylone: 'Dipentylone', nethylpentylone: 'N-Ethylpentylone',
	dpia: 'DPIA', isolsd: 'iso-LSD', benzocaine: 'Benzocaine', tetracaine: 'Tetracaine', creatine: 'Creatine', piracetam: 'Piracetam', acetylcodeine: 'Acetylcodeine', methylsulfonylmethane: 'MSM',
	dope: 'Dope', mmc: 'MMC', oxandrolone: 'Oxandrolone', xylazine: 'Xylazine', cbd: 'CBD', cannabidiol: 'CBD', thca: 'THCA', cbda: 'CBDA', cbc: 'CBC', cbg: 'CBG', cbga: 'CBGA', thcv: 'THCV', cbn: 'CBN', mdmb4enpinaca: 'MDMB-4en-PINACA', adbbutinaca: 'ADB-BUTINACA', iso3cmc: 'iso-3-CMC', iso4mmc: 'iso-4-MMC', '4bec': '4-BEC',
});
/** Names laboratories report that Fracton has no page for. */
export const isLaboratoryName = (value) => {
	const key = sampleStatisticsSubstanceKey(value);
	return Object.hasOwn(NAMES, key) || LABORATORY_NAMES.has(key);
};
const LABORATORY_NAMES = new Set(['tetramisole', 'benzoylecgonine', 'diacetylmorphine', 'clophedrone', 'metaphedrone', 'clephedrone', 'paracetamol', 'chloroquine', 'delta8thc', 'nethylpentedrone', 'quetiapine', 'sildenafil', 'nmt', 'malphahmca', '2cbac', 'nmethylpentylone', 'tryptamine', 'quinine']);
// Not a substance: an empty field, a test without a result, or a group of by-products.
const NO_SUBSTANCE = /\b(?:unknown|unbekannt\w*|unidentified|not (?:specified|tested|identified|determined)|none detected|no active|inconclusive|unclear|tentative identification|syntheseverunreinigung\w*|synthes[ie]s (?:by-?products?|impurit\w+)|insoluble|(?:un)?loslich\w*|bestandteile\w*|cutting agents?|intermediaire|wirkstoffgehalt|substan[zc]\w*|research chemicals?|not sold|others?|copy|logo)\b|^(?:n\/a|found)$/i;
const NOTHING_FOUND = /\b(?:none detected|no active|no psychoactive)\b/i;

const plain = (value) => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const tidy = (value) => plain(value)
	.replace(/["\u201c-\u201f]|''/g, ' ')
	.replace(/\((?:amount|menge)[^)]*\)/gi, ' ')
	.replace(/\bwith nicht bestatigtem verdacht\b.*$/i, ' ')
	.replace(/\bcontaminated with\b/gi, ' ')
	.replace(/^\s*with\s+/i, '')
	.replace(/\bLSD[- ]?blotter\b/gi, 'LSD')
	.replace(/[- ]?\bfilz\w*\b/gi, ' ')
	.replace(/^\s*(?:pure|freies|einer?|an?)\s+/i, '')
	.replace(/\s+/g, ' ').trim();

// "Xanax 2mg", "Percocet 10/325", "Raw Fentanyl" and "MDMA Crystals" name the same drug as without those words.
const withoutForm = (label) => withoutWords(withoutWords(label));
const withoutWords = (label) => label
	.replace(/\b\d+(?:[.,]\d+)?\s*[/-]\s*325\s*(?:mg)?\b/gi, ' ')
	.replace(/\b\d+(?:[.,]\d+)?\s*(?:mgs?|mcg|ug)\b/gi, ' ')
	.replace(/#4\b|\s(?:5|7\.5|10|15|20|30)$|\b(?:powder|pulver|crystals?|free ?base|pure|raw|real|strong|ether|wash(?:ed)?|uncut|no cut|pressed|tablets?|pills?|bars?|chocolate|generic|prescription|black|tar|extract|salts?|imprint|chinese|afghan|maybe|[rs]-isomer|ir|er|xr|bulking agent|synthetic(?!\s+cannab))\b/gi, ' ')
	.replace(/^[\s,;/&+-]+|[\s,;/&+-]+$/g, '').replace(/\s+/g, ' ');

export const createSubstanceResolver = (index = []) => {
	const titles = new Map(), candidates = new Map(), cache = new Map();
	for (const item of index) {
		const canonical = sampleStatisticsSubstanceKey(item.title);
		if (!canonical) continue;
		if (!titles.has(canonical)) titles.set(canonical, item.title);
		for (const value of [item.title, item.pwSlug, item.tripSitSlug, ...(item.aliases || [])]) {
			const alias = sampleStatisticsSubstanceKey(value);
			if (!alias) continue;
			if (!candidates.has(alias)) candidates.set(alias, new Set());
			candidates.get(alias).add(canonical);
		}
	}
	const opioids = new Set(index.filter((item) => /opioid/i.test([item.class, item.tags].flat().join(' '))).map((item) => sampleStatisticsSubstanceKey(item.title)));
	// A title wins over another substance's alias; an alias shared by several substances is not used.
	const aliases = new Map([...candidates].filter(([key, set]) => titles.has(key) || set.size === 1).map(([key, set]) => [key, titles.has(key) ? key : [...set][0]]));
	const knownAs = (value) => {
		const key = sampleStatisticsSubstanceKey(value);
		if (!key) return '';
		const spelled = SPELLINGS[key] || key;
		return aliases.get(spelled) || (SPELLINGS[key] || Object.hasOwn(NAMES, spelled) || (AMBIGUOUS_SOLD_AS.has(spelled) && !NO_SUBSTANCE.test(value)) ? spelled : '');
	};
	const known = (value) => knownAs(value) || knownAs(withoutForm(plain(value)));
	const nameFor = (key, fallback = '') => titles.get(key) || NAMES[key] || (fallback || key).replace(/^[a-z]{4,}$/, (word) => word[0].toUpperCase() + word.slice(1));
	const entry = (key, fallback) => ({ key, label: nameFor(key, fallback) });
	const all = (parts) => {
		const found = parts.map((part) => part.trim()).filter(Boolean).map((part) => known(part));
		return found.length > 1 && found.every(Boolean) ? found.map((key) => entry(key)) : null;
	};
	const resolve = (value, depth = 0) => {
		const label = tidy(value);
		if (!label || /^[\d.,%\s]+$/.test(label)) return [];
		const whole = known(label);
		if (whole) return [entry(whole, label)];
		if (!withoutForm(label)) return [];
		const bracket = label.match(/^(.*?)\s*\(\s*([^)]*?)\s*\)?\s*$/);
		if (bracket) {
			const outside = resolveKnown(bracket[1], depth), inside = resolveKnown(bracket[2], depth);
			if (outside.length || inside.length) return !outside.length ? inside : outside.some((item) => AMBIGUOUS_SOLD_AS.has(item.key)) ? [...outside, ...inside] : outside;
		}
		// "Fentanyl / China White": two names for one sample, so the name we know is enough.
		const slash = withoutForm(label).split('/').map(known).filter(Boolean);
		if (label.includes('/') && slash.length) return slash.map((key) => entry(key));
		// "MDMA or Molly" is one drug; "MDMA or DMT" names neither.
		const either = all(label.split(/\s+or\s+/i));
		if (either && new Set(either.map((item) => item.key)).size === 1) return either;
		if (/\bmixture\b/i.test(label)) {
			const mix = all(label.replace(/\bmixture\b/gi, '').split(/\s*-\s*|\s+(?:and|und)\s+|,/));
			if (mix) return mix;
		}
		if (depth < 2 && /,|\s(?:and|und|with|[+&])\s/i.test(label)) {
			const parts = label.split(/\s*,\s*|\s+(?:and|und|with|[+&])\s+/i).flatMap((part) => resolve(part, depth + 1));
			if (parts.some((part) => known(part.key) || titles.has(part.key))) return parts;
		}
		const words = all(withoutForm(label).split(' '));
		if (words) return words;
		if (NO_SUBSTANCE.test(label)) {
			// "2C-B Logo unbekannt" still names a substance.
			const first = known(label.split(/[\s/]/)[0]);
			return first ? [entry(first)] : [];
		}
		const key = sampleStatisticsSubstanceKey(label);
		return key ? [entry(key, label)] : [];
	};
	const resolveKnown = (value, depth) => {
		const key = known(value);
		return key ? [entry(key)] : depth < 2 ? all(tidy(value).split(/\s+/)) || [] : [];
	};
	const unique = (items) => [...new Map(items.map((item) => [item.key, item])).values()];
	return {
		resolve: (value) => {
			const text = String(value ?? '');
			if (!cache.has(text)) cache.set(text, unique(resolve(text)));
			return cache.get(text);
		},
		key: (value) => known(value) || sampleStatisticsSubstanceKey(value),
		name: nameFor,
		isListed: (key) => titles.has(key),
		isOpioid: (key) => opioids.has(key),
	};
};

/** Rewrites the evidence of every record once. */
export const reconcileSampleLabels = (dataset, resolver) => {
	if (!dataset || dataset.labelsReconciled) return dataset;
	const list = (items) => [...new Map(items.flatMap((item) => resolver.resolve(item.label || item.key)).map((item) => [item.key, item])).values()];
	for (const record of dataset.records || []) {
		const evidence = record.statisticsEvidence;
		if (!evidence) continue;
		const written = evidence.detected || [];
		const sold = list(evidence.expected || []), clear = sold.filter((item) => !AMBIGUOUS_SOLD_AS.has(item.key));
		// "Heroin / Dope" is sold as heroin: a vague name next to a clear one adds nothing.
		evidence.expected = clear.length ? clear : sold;
		evidence.detected = list(written);
		// Only words like "Unidentified" or "Not Tested": there is no result to compare with.
		if (written.length && !evidence.detected.length && !written.some((item) => NOTHING_FOUND.test(item.label))) evidence.detectionKnown = false;
		for (const measurement of evidence.measurements || []) measurement.substance = resolver.key(measurement.substance);
	}
	dataset.labelsReconciled = true;
	return dataset;
};
