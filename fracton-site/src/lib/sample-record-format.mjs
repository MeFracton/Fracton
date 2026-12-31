/**
 * Formatting repairs for drug-checking sample records.
 *
 * Sources publish in several languages and with their own conventions, and
 * a few of our parsers split or truncate names. This runs on every record the
 * Samples page and statistics read (and on new imports), so stored records are
 * corrected automatically without re-downloading anything:
 *
 * - whitespace, stray separators and spacing around punctuation;
 * - "173,5 mg" decimals, "350mg" / "240 MG" units, "88,9 %" percentages;
 * - French, Spanish and German substance names in English;
 * - repeated form words ("tablet tablet", "Blotter Blotter");
 * - substance lists split inside a name ("Fluoroamphetamine (2-", "3-", ...);
 * - all-lowercase or all-caps place names and lowercase pill names;
 * - a few known parser slips (a pill nickname read as the substance, a lost
 *   leading digit in "4-CMC");
 * - what was found, what it was sold as and the amounts, read again from the
 *   best text the source gives (sample-reported-names.mjs).
 */

import { readFileSync } from 'node:fs';
import { englishHeadline } from './sample-headlines.mjs';
import { createSubstanceResolver, isLaboratoryName } from './sample-labels.mjs';
import { substanceKeyOf } from './sample-tags.mjs';
import { createResultReader, repairReportedNames, withoutPageErrors } from './sample-reported-names.mjs';

// Every substance name and alias Fracton knows, to tell a real result from a
// pill nickname. Loaded once; without the file the check is skipped.
let knownSubstanceKeys = null;
let resultReader = null;
const substanceKey = (value) => String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const knownSubstances = () => {
	if (knownSubstanceKeys) return knownSubstanceKeys;
	knownSubstanceKeys = new Set();
	const titles = new Set();
	let resolver = createSubstanceResolver();
	try {
		const catalogue = JSON.parse(readFileSync(new URL('../../public/substance-search.json', import.meta.url), 'utf8'));
		for (const item of Array.isArray(catalogue) ? catalogue : []) {
			titles.add(substanceKey(item?.title));
			for (const name of [item?.title, ...(Array.isArray(item?.aliases) ? item.aliases : [])]) {
				const key = substanceKey(name);
				if (key.length > 1) knownSubstanceKeys.add(key);
			}
		}
		if (Array.isArray(catalogue)) resolver = createSubstanceResolver(catalogue);
	} catch {
		// Leave the set empty: nothing is treated as a nickname.
	}
	resultReader = createResultReader({
		knows: (name) => knownSubstanceKeys.has(substanceKey(name)) || isLaboratoryName(name),
		// Street names such as "Rolls" and "White" are also part of a logo.
		isTitle: (name) => titles.has(substanceKey(name)) || isLaboratoryName(name),
		same: (left, right) => {
			const keys = new Set(namesOf(left).map(resolver.key));
			return left === right || namesOf(right).some((name) => keys.has(resolver.key(name)));
		},
		oneName: (left, right) => substanceKeyOf(left) === substanceKeyOf(right),
	});
	return knownSubstanceKeys;
};
// "4-FA (4-Fluoroamphetamine)" goes by either name.
const namesOf = (label) => [label, ...String(label).split(/[()]/u)].map((name) => name.trim()).filter(Boolean);
/** Reads what a source wrote about a sample, for the parsers and for stored records. */
export const sampleResultReader = () => {
	if (!resultReader) knownSubstances();
	return resultReader;
};

// Substance classes and terms that are results even though they are not
// catalogue entries.
const GENERIC_SUBSTANCE_WORDS = /\b(?:cannabinoids?|opioids?|xtc|ecstasy|nmt|thcp?|tusi|tucibi|multiple substances|unknown substances?)\b/iu;

const TEXT_FIELDS = [
	'title', 'displaySubstance', 'claimedText', 'detectedText', 'composition', 'summary', 'description',
	'imageAlt', 'physicalDescription', 'estimatedDoseText', 'doseSubstance', 'structureSubstance', 'location',
];
const LIST_FIELDS = ['claimedSubstances', 'detectedSubstances', 'majorSubstances', 'minorSubstances'];
const FORM_WORDS = new Set(['tablet', 'tablets', 'pill', 'pills', 'blotter', 'blotters', 'capsule', 'capsules', 'powder', 'crystal', 'crystals', 'liquid', 'tab', 'tabs', 'paper']);
const LOWERCASE_PARTICLES = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'en', 'sur', 'sous', 'et', 'aux', 'au', 'von', 'van', 'der', 'den', 'di', 'da', 'del', 'y', 'am', 'an', 'im']);

// Whole-word translations of names that sources publish in French, Spanish or
// German. Matching ignores case; the replacement keeps the original's first
// letter case.
const GERMAN_SOURCES = new Set(['saferparty', 'drugchecking-berlin', 'triptalks', 'checkit']);
const TRANSLATIONS = [
	// French (Drug Lab France)
	['Intermédiaire de synthèse', 'Synthesis intermediate'], ['Impuretés de synthèse', 'Synthesis impurities'],
	['Méthamphétamine', 'Methamphetamine'], ['Amphétamine', 'Amphetamine'], ['Cocaïne', 'Cocaine'], ['Héroïne', 'Heroin'],
	['Paracétamol', 'Paracetamol'], ['Lévamisole', 'Levamisole'], ['Phénacétine', 'Phenacetin'], ['Lidocaïne', 'Lidocaine'],
	['Méthylphénidate', 'Methylphenidate'], ['Tétracaïne', 'Tetracaine'], ['Dextrométhorphane', 'Dextromethorphan'],
	['Éphédrine', 'Ephedrine'], ['Benzocaïne', 'Benzocaine'], ['Procaïne', 'Procaine'], ['Prégabaline', 'Pregabalin'],
	['Méthylergométrine', 'Methylergometrine'], ['Clonazépam', 'Clonazepam'], ['Méthoxisopropamine', 'Methoxisopropamine'],
	['Kétamine', 'Ketamine'], ['Caféine', 'Caffeine'], ['Diazépam', 'Diazepam'], ['Kétoprofène', 'Ketoprofen'],
	['Ibuprofène', 'Ibuprofen'], ['Codéine', 'Codeine'], ['Morphine', 'Morphine'], ['Méthadone', 'Methadone'],
	// Spanish (Energy Control)
	['Ácido hexadecanoico', 'Hexadecanoic acid'], ['Ácido octadecanoico', 'Octadecanoic acid'], ['Ácido esteárico', 'Stearic acid'],
	['Ácido palmítico', 'Palmitic acid'], ['alcohol cetílico', 'cetyl alcohol'],
	['formilmetanfetamina', 'formylmethamphetamine'], ['Metanfetamina', 'Methamphetamine'], ['Fluoranfetamina', 'Fluoroamphetamine'],
	['fluoroanfetamina', 'fluoroamphetamine'], ['Anfetamina', 'Amphetamine'], ['Metiletilcatinona', 'Methylethcathinone'],
	['tetrahidrocannabinol', 'tetrahydrocannabinol'], ['Dipentilona', 'Dipentylone'], ['Pentilona', 'Pentylone'],
	['normetilona', 'normethylone'], ['Dimetilona', 'Dimethylone'], ['Metilona', 'Methylone'], ['Etilona', 'Ethylone'],
	['Fenacetina', 'Phenacetin'], ['Lidocaína', 'Lidocaine'], ['Benzocaína', 'Benzocaine'], ['Procaína', 'Procaine'],
	['Cocaína', 'Cocaine'], ['Cafeína', 'Caffeine'], ['Codeína', 'Codeine'], ['Ketamina', 'Ketamine'], ['Fenetilamina', 'Phenethylamine'],
	['Metalilescalina', 'Methallylescaline'], ['Metadona', 'Methadone'], ['Manitol', 'Mannitol'], ['Efedrina', 'Ephedrine'],
	['Teofilina', 'Theophylline'], ['Difenhidramina', 'Diphenhydramine'], ['Metoxetamina', 'Methoxetamine'],
	['Clorfeniramina', 'Chlorpheniramine'], ['Maltodextrina', 'Maltodextrin'], ['Amitriptilina', 'Amitriptyline'],
	['metoclopramida', 'metoclopramide'], ['ciclohexil', 'cyclohexyl'],
	['Desconocida', 'Unknown substance'], ['No definida', 'Unknown substance'], ['Ver observaciones (Unknown/unclear)', 'Unknown substance'],
	['Otros (ver observaciones)', 'Other'], ['Medicamento', 'Unspecified medicine'], ['Excipientes', 'Excipients'], ['Impurezas', 'Impurities'], ['Opiáceos', 'Opiates'],
	['Tadalafilo', 'Tadalafil'], ['Avanafilo', 'Avanafil'], ['metilfenidato', 'methylphenidate'], ['Etilfenidato', 'Ethylphenidate'], ['Modafinilo', 'Modafinil'], ['Fenobarbital', 'Phenobarbital'],
	['Ftalatos', 'Phthalates'], ['o-Toluensulfonamida', 'o-Toluenesulfonamide'], ['Diclorophenylpiperazine', 'Dichlorophenylpiperazine'], ['Bicarbonato sodico', 'Sodium bicarbonate'], ['Carbonato cálcico', 'Calcium carbonate'],
	['Ibuprofeno', 'Ibuprofen'], ['Oxicodona', 'Oxycodone'], ['mitraginina', 'mitragynine'], ['7-Hidroximitraginina', '7-Hydroxymitragynine'], ['Dihidro-7-hidroximitraginina', 'Dihydro-7-hydroxymitragynine'], ['pseudoindoxil', 'pseudoindoxyl'],
	['Diclofenaco', 'Diclofenac'], ['Naproxeno', 'Naproxen'], ['Butilona', 'Butylone'], ['Eutilona', 'Eutylone'], ['DimetIilpentilona', 'Dimethylpentylone'], ['Alfa-PVP', 'Alpha-PVP'],
	['Dimetilcatinona', 'Dimethylcathinone'], ['Ethcatinona', 'Ethcathinone'], ['benzilcatinona', 'benzylcathinone'], ['Metilenedioxi', 'Methylenedioxy'], ['dimetoxifenetilamina', 'dimethoxyphenethylamine'], ['Descloroketamina', 'Deschloroketamine'],
	['Fluoroetanfetamina', 'Fluoroethamphetamine'], ['Propilanfetamina', 'Propylamphetamine'], ['Vitamina E', 'Vitamin E'], ['Niacinamida', 'Niacinamide'], ['Niacina', 'Niacin'], ['Ácido nicotínico', 'Nicotinic acid'], ['Melatonina', 'Melatonin'],
	['Trazodona', 'Trazodone'], ['Metandrostenolona', 'Methandrostenolone'], ['metandienona', 'metandienone'], ['Quetiapina', 'Quetiapine'], ['Prometazina', 'Promethazine'], ['Ciproheptadina', 'Cyproheptadine'], ['amantadina', 'amantadine'],
	['Atorvastatina', 'Atorvastatin'], ['Acido valproico', 'Valproic acid'], ['Paroxetina', 'Paroxetine'], ['Psilocibina', 'Psilocybin'], ['Benzaldehido', 'Benzaldehyde'], ['Dextrometorfano', 'Dextromethorphan'], ['Pseudoefedrina', 'Pseudoephedrine'],
	['Lansoprazol', 'Lansoprazole'], ['Pantoprazol', 'Pantoprazole'], ['Metilsalicilato', 'Methyl salicylate'], ['Ácido Acetilsalicílico', 'Acetylsalicylic acid'], ['Bufedrona', 'Buphedrone'], ['Metiopropamina', 'Methiopropamine'],
	['Cinamilcocaína', 'Cinnamylcocaine'], ['o-Metoxifenilpiperazina', 'o-Methoxyphenylpiperazine'], ['Mefentermina', 'Mephentermine'], ['Dibenzilpiperazina', 'Dibenzylpiperazine'], ['Piperazina', 'Piperazine'], ['Morfina', 'Morphine'], ['Aminoacetofenona', 'Aminoacetophenone'], ['L-Glutamina', 'L-Glutamine'], ['tosilato subproducto', 'tosylate by-product'], ['succinato', 'succinate'],
	// French, continued
	['Alimémazine', 'Alimemazine'], ['Cannabinoides de synthèse', 'Synthetic cannabinoids'], ['Acide salicylique', 'Salicylic acid'], ['Méconine', 'Meconin'], ['Isomère du LSD', 'LSD isomer'], ['Nikéthamide', 'Nikethamide'], ['Bromonordiazépam', 'Bromonordiazepam'],
	['Thébaïne', 'Thebaine'], ['Psilocybine', 'Psilocybin'], ['Psilocine', 'Psilocin'], ['Dimethopropylène', 'Dimethopropylene'], ['Ethylnaphtidate', 'Ethylnaphthidate'],
	// German (Drugchecking Berlin, Saferparty)
	['Cannabis-Öl', 'Cannabis oil'], ['im Gemisch', 'mixed'], ['Norkokain', 'Norcocaine'], ['Tetramisol', 'Tetramisole'],
	['Phenethylamin', 'Phenethylamine'], ['N-Ethylpentedron', 'N-Ethylpentedrone'], ['Theophllin', 'Theophylline'],
	['Theophyllin', 'Theophylline'], ['Procain', 'Procaine'], ['Levamisol', 'Levamisole'],
	['Amount nicht bestimmbar', 'amount not determined'], ['nicht bestimmbar', 'not determined'], ['und', 'and'],
	['Synthesenebenprodukte', 'synthesis by-products'], ['Synthesenebenprodukt', 'synthesis by-product'], ['Haschisch', 'Hashish'],
	['mit', 'with'], ['Oxycodon', 'Oxycodone'], ['mehrere Substanzen', 'multiple substances'],
	['synthetischen Cannabinoiden', 'synthetic cannabinoids'], ['Synthetische Cannabinoide', 'Synthetic cannabinoids'],
	['synthetischem Cannabinoid', 'synthetic cannabinoid'], ['synthetischen Cannabinoid', 'synthetic cannabinoid'],
	['hochpotentem Opioid', 'high-potency opioid'], ['nicht näher deklarierter Downer', 'unspecified downer'],
	['Cocain', 'Cocaine'], ['Lidocain', 'Lidocaine'], ['Benzoylecgonin', 'Benzoylecgonine'], ['Noscapin', 'Noscapine'], ['Papaverin', 'Papaverine'], ['Morphin', 'Morphine'], ['Diacetylmorphin', 'Diacetylmorphine'], ['Diamorphin', 'Diamorphine'],
	['6-Monoacetylmorphin', '6-Monoacetylmorphine'], ['Acetylcodein', 'Acetylcodeine'], ['Codein', 'Codeine'], ['Quetiapin', 'Quetiapine'], ['Creatin', 'Creatine'], ['Kreatin', 'Creatine'], ['Chloroquin', 'Chloroquine'],
	['Meskalin', 'Mescaline'], ['Mescalin', 'Mescaline'], ['Bromomeskaline', 'Bromomescaline'], ['Dibromomeskaline', 'Dibromomescaline'], ['Benzoesäure', 'Benzoic acid'], ['Dimethylsulfon', 'Dimethyl sulfone'], ['Dicloqualon', 'Dicloqualone'], ['Methaqualon', 'Methaqualone'],
	['Methylphenidat', 'Methylphenidate'], ['Fluoromethylphenidat', 'Fluoromethylphenidate'], ['Diphenhydramin', 'Diphenhydramine'], ['Promethazin', 'Promethazine'], ['Chlorpheniramin', 'Chlorpheniramine'], ['Medetomidin', 'Medetomidine'], ['Metamizol', 'Metamizole'], ['Metoclopramid', 'Metoclopramide'],
	['Isopropylbenzylamin', 'Isopropylbenzylamine'], ['Phenylethylamin', 'Phenylethylamine'], ['Fluorodeschloroketamin', 'Fluorodeschloroketamine'], ['Fluoramphetamine', 'Fluoroamphetamine'], ['Methylaminophenazon', 'Methylaminophenazone'],
	['Dimethylpentylon', 'Dimethylpentylone'], ['Methylpentylon', 'Methylpentylone'], ['Ethylpentylon', 'Ethylpentylone'], ['Dipentylon', 'Dipentylone'], ['Pentylon-Derivat', 'Pentylone derivative'], ['Amphetamine-Derivat', 'Amphetamine derivative'], ['Eutylon', 'Eutylone'], ['Methylon', 'Methylone'],
	['Clephedron', 'Clephedrone'], ['Clophedron', 'Clophedrone'], ['Metaphedron', 'Metaphedrone'], ['Methylbenzedron', 'Methylbenzedrone'], ['Bromomethcathinon', 'Bromomethcathinone'], ['Tryptamin', 'Tryptamine'], ['Trimipramin', 'Trimipramine'], ['Chinin', 'Quinine'], ['Metamfetamin', 'Methamphetamine'], ['synthetischen THC-Isomeren', 'synthetic THC isomers'], ['THC-Isomeren', 'THC isomers'], ['CBD-Analoga', 'CBD analogues'], ['synthetisches Cannabinoid', 'synthetic cannabinoid'], ['halbsynthetischen Cannabinoiden', 'semi-synthetic cannabinoids'], ['Unbekannte Nitazene', 'Unknown nitazene'], ["2-Brom-4'-methylpropiophenon", "2-Bromo-4'-methylpropiophenone"], ['2-Brom-4-methylpropiophenon', '2-Bromo-4-methylpropiophenone'], ['Chloroethcathinon', 'Chloroethcathinone'], ['Phenethylnoroxymorphon', 'Phenethylnoroxymorphone'], ['Hydroxymitragynin', 'Hydroxymitragynine'],
	['Butyrolacton', 'Butyrolactone'], ['Butyro-1,4-Lacton', 'Butyro-1,4-lactone'], ['Benzodiazepin', 'Benzodiazepine'], ['Sildenafilcitrat', 'Sildenafil citrate'], ['Acetat', 'acetate'], ['Hydrochlorid', 'hydrochloride'],
	['Syntheseverunreinigungen', 'Synthesis impurities'], ['Syntheseverunreinigung', 'Synthesis impurity'], ['unbekannte Verunreinigung', 'Unknown impurity'], ['Unbekannte Peaks', 'Unknown peaks'], ['Freies', 'Free'],
	['unlösliche Bestandteile', 'Insoluble components'], ['unlöslichen Bestandteilen', 'insoluble components'], ['per Stück', 'per piece'], ['per Tropfen', 'per drop'], ['per Abgegebene Amount', 'per submitted amount'], ['Diverse Substanzen', 'Multiple substances'], ['ohne Active substance', 'without active substance'],
	['Heroin Pulver', 'Heroin powder'], ['komplex zusammengesetzt', 'complex mixture'], ['Bruchstück', 'fragment'], ['hochdosiertes', 'high-dose'], ['Synthesevorstufe', 'Synthesis precursor'],
];
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The longest name first, so "Dimethylpentylon" isn't read as a shorter one.
const TRANSLATION_FOR = new Map(TRANSLATIONS.map(([from, to]) => [from.toLowerCase(), to]));
const TRANSLATION_PATTERN = new RegExp(`(?<![\\p{L}])(?:${[...TRANSLATION_FOR.keys()].sort((left, right) => right.length - left.length).map(escapeRegExp).join('|')})(?![\\p{L}])`, 'giu');

const matchCase = (original, replacement) => original.charAt(0) === original.charAt(0).toLowerCase()
	? replacement.charAt(0).toLowerCase() + replacement.slice(1)
	: replacement.charAt(0).toUpperCase() + replacement.slice(1);

export const translateSampleTerms = (value) => {
	const text = String(value).replace(TRANSLATION_PATTERN, (match) => matchCase(match, TRANSLATION_FOR.get(match.toLowerCase()) || match));
	// "Cocaine-Tetramisole-Norcocaine-Mischung" -> "... mixture"
	return text.replace(/-(?:Mischung|Gemisch)\b/gu, ' mixture').replace(/\b(?:Mischung|Gemisch)\b/gu, 'mixture');
};

const dedupeRepeatedWords = (value, extraWords) => String(value).replace(/(?<![\p{L}\d])(\p{L}+)\s+\1(?![\p{L}\d])/giu, (match, word) => {
	const key = word.toLowerCase();
	return FORM_WORDS.has(key) || extraWords.has(key) ? word : match;
});

/** Whitespace, punctuation spacing, units and decimals. */
export const cleanSampleText = (value, extraWords = new Set()) => {
	if (typeof value !== 'string' || !value) return value;
	let text = value.replace(/ /g, ' ');
	text = translateSampleTerms(text);
	text = text
		.replace(/[ \t]+/g, ' ')
		.replace(/ ?\n ?/g, '\n')
		// "173,5 mg" / "88,9 %" -> "173.5 mg" / "88.9 %"
		.replace(/(\d),(\d{1,2})(?=\s*(?:mg\/g|mg|µg|μg|ug|mcg|g|%)(?![\p{L}]))/giu, '$1.$2')
		// "MDMA: (88.3%)" -> "MDMA: 88.3%"
		.replace(/:\s*\((\d+(?:\.\d+)?\s*%)\)/g, ': $1')
		.replace(/(\d)\s+%/g, '$1%')
		// "350mg" / "240 MG" / "44µg" -> "350 mg" / "240 mg" / "44 µg"
		// (not inside codes such as "BB3MG")
		.replace(/(?<![\p{L}\d.,])(\d+(?:\.\d+)?)\s*(mg\/g|mg|µg|μg|mcg)(?![\p{L}])/giu, (_, amount, unit) => `${amount} ${unit.toLowerCase().replace('μ', 'µ')}`)
		// "( 4-MMC)" -> "(4-MMC)", "LSD ," -> "LSD,"
		.replace(/([([]) +/g, '$1')
		.replace(/ +([,.;:!?)\]])/g, '$1')
		// "Cocaine,Caffeine" -> "Cocaine, Caffeine" (but not "N,N-DMA")
		.replace(/(\p{L}{2,}|\)),(?=\p{L}{2,})/gu, '$1, ')
		.replace(/,\s*,+/g, ',');
	text = dedupeRepeatedWords(text, extraWords);
	return text
		.replace(/^[\s,;/|·]+|[\s,;/|·]+$/g, '')
		.trim();
};

const isOnlyPunctuation = (value) => /^[\s\p{P}\p{S}]*$/u.test(String(value || ''));

const titleCaseWords = (value) => String(value).split(/(\s+|-|\/)/).map((part, index) => {
	if (!/\p{L}/u.test(part)) return part;
	const lower = part.toLowerCase();
	if (index > 0 && LOWERCASE_PARTICLES.has(lower)) return lower;
	const apostrophe = lower.match(/^([dl])['’](.+)$/u);
	if (apostrophe) return `${apostrophe[1]}'${apostrophe[2].charAt(0).toUpperCase()}${apostrophe[2].slice(1)}`;
	return lower.charAt(0).toUpperCase() + lower.slice(1);
}).join('');

const hasLetters = (value) => /\p{L}{2,}/u.test(String(value || ''));
const isAllLower = (value) => hasLetters(value) && value === value.toLowerCase() && value !== value.toUpperCase();
const isAllUpper = (value) => hasLetters(value) && value === value.toUpperCase() && value !== value.toLowerCase();

/** Rejoin list items a parser split inside one name. */
const rejoinSplitNames = (items) => {
	const out = [];
	for (const item of items) {
		if (typeof item !== 'string') {
			out.push(item);
			continue;
		}
		const next = item.trim();
		if (!next) continue;
		const previous = out.at(-1);
		if (typeof previous === 'string') {
			const unbalanced = (previous.match(/\(/g) || []).length > (previous.match(/\)/g) || []).length;
			const digitSplit = /\d$/.test(previous) && /^\d/.test(next);
			if (digitSplit) {
				out[out.length - 1] = `${previous},${next}`;
				continue;
			}
			if (unbalanced || /-$/.test(previous)) {
				out[out.length - 1] = `${previous}, ${next}`;
				continue;
			}
		}
		out.push(next);
	}
	return out;
};

const parentheticals = (value) => Array.from(String(value || '').matchAll(/\(([^()]+)\)/g)).map((match) => match[1].trim());
const sameText = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Takes PHP errors out of a Drug Lab record, which ended up in names, amounts and the form. */
const removePageErrors = (record) => {
	if (!/warning/iu.test(JSON.stringify([record.title, record.form, record.composition, record.summary, record.description, record.detectedText, record.claimedText, record.detectedSubstances, record.claimedSubstances, record.sampleDoses, record.statisticsEvidence]))) return;
	const strip = (value) => (typeof value === 'string' ? withoutPageErrors(value).replace(/(?:,\s*)?\bWarning$/u, '').replace(/\s+([.,])/gu, '$1').replace(/\s+/gu, ' ').trim() : value);
	for (const field of [...TEXT_FIELDS, 'form', 'analysisMethod']) record[field] = strip(record[field]);
	for (const field of LIST_FIELDS) if (Array.isArray(record[field])) record[field] = [...new Set(record[field].map(strip).filter(Boolean))];
	if (Array.isArray(record.sampleDoses)) record.sampleDoses = record.sampleDoses.map((dose) => ({ ...dose, substance: strip(dose?.substance) }));
	if (!record.title) record.title = 'No result published';
	record.statisticsEvidence = null;
};

/** Returns a corrected copy of a sample record (the input is not changed). */
export const formatSampleRecord = (record) => {
	if (!record || typeof record !== 'object') return record;
	const next = { ...record };
	if (next.sourceId === 'druglab') removePageErrors(next);
	const claimedWords = new Set((Array.isArray(record.claimedSubstances) ? record.claimedSubstances : [])
		.flatMap((item) => String(item || '').toLowerCase().split(/[^\p{L}]+/u))
		.filter((word) => word.length > 2));

	for (const field of LIST_FIELDS) {
		if (!Array.isArray(next[field])) continue;
		next[field] = rejoinSplitNames(next[field])
			.map((item) => (typeof item === 'string' ? cleanSampleText(item) : item))
			.filter((item) => item !== '' && item !== null && item !== undefined);
	}
	for (const field of TEXT_FIELDS) {
		if (typeof next[field] === 'string') next[field] = cleanSampleText(next[field], claimedWords);
	}
	if (Array.isArray(next.sampleDoses)) next.sampleDoses = next.sampleDoses.map((dose) => ({ ...dose, substance: cleanSampleText(dose?.substance) }));

	if (typeof next.location === 'string') {
		// Empty, or a date read as the place ("08 . 11 . 2025").
		if (isOnlyPunctuation(next.location) || /^\d{1,2}\s*\.\s*\d{1,2}\s*\.\s*\d{2,4}$/.test(next.location)) next.location = '';
		else if (isAllLower(next.location) || (isAllUpper(next.location) && !/(?<![\p{L}])\p{Lu}{2,3}(?![\p{L}])/u.test(next.location))) {
			next.location = titleCaseWords(next.location);
		}
	}
	if (typeof next.title === 'string' && isAllLower(next.title)) {
		const titled = titleCaseWords(next.title);
		if (typeof next.imageAlt === 'string' && next.imageAlt.startsWith(next.title)) next.imageAlt = titled + next.imageAlt.slice(next.title.length);
		next.title = titled;
	}

	// A pill nickname in brackets read as the substance:
	// "Three Wise Monkeys (No speak) (MDMA)" -> MDMA, not "No speak".
	const groups = parentheticals(next.title);
	if (groups.length > 1) {
		const last = groups.at(-1);
		const earlier = groups.slice(0, -1);
		for (const field of ['displaySubstance', 'detectedText']) {
			if (earlier.some((group) => sameText(group, next[field]))) next[field] = last;
		}
	}

	// A pill nickname as the only "result" ("Three Wise Monkeys (no see)",
	// "No See"): when the name is the title or one of its brackets, matches no
	// known substance, and nothing else in the record names one, show no
	// substance rather than the nickname.
	const label = String(next.displaySubstance || '').trim();
	const known = knownSubstances();
	const otherEvidence = (Array.isArray(next.detectedSubstances) && next.detectedSubstances.length)
		|| (Array.isArray(next.sampleDoses) && next.sampleDoses.length)
		|| String(next.composition || '').trim() || String(next.doseSubstance || '').trim();
	// "MDMA and Amphetamine" names substances even though the phrase is not a
	// catalogue entry, so look at each word ("2C-B" and its parts).
	const namesKnownSubstance = (value) => {
		if (known.has(substanceKey(value))) return true;
		if (GENERIC_SUBSTANCE_WORDS.test(String(value))) return true;
		const words = String(value).split(/[\s/()&,+]+|\b(?:and|with|mit|und|als|anstatt|instead|of)\b/iu).filter(Boolean);
		// Pairs catch names split by a stray space ("2- CB").
		const pairs = words.slice(1).map((word, index) => `${words[index]}${word}`);
		return [...words, ...pairs].some((word) => known.has(substanceKey(word)) || word.split('-').some((part) => part.length > 2 && known.has(substanceKey(part))));
	};
	const pillWarningSource = next.sourceId === 'saferparty' || next.sourceId === 'drugchecking-berlin';
	if (label && pillWarningSource && known.size && !otherEvidence && !namesKnownSubstance(label)
		&& (sameText(label, next.title) || parentheticals(next.title).some((group) => sameText(group, label)))) {
		if (sameText(next.detectedText, label)) next.detectedText = '';
		next.displaySubstance = '';
	}

	// A leading digit lost from a substance name: "-CMC (...)" with "4-CMC".
	const lostDigit = typeof next.title === 'string' ? next.title.match(/^-([A-Za-z][\w-]*)/) : null;
	if (lostDigit) {
		const reference = `${next.displaySubstance || ''} ${next.detectedText || ''}`;
		const digit = reference.match(new RegExp(`(\\d+)-${escapeRegExp(lostDigit[1])}`, 'i'))?.[1];
		if (digit) {
			next.title = `${digit}${next.title}`;
			if (typeof next.imageAlt === 'string' && next.imageAlt.startsWith(`-${lostDigit[1]}`)) next.imageAlt = `${digit}${next.imageAlt}`;
		}
	}

	if (GERMAN_SOURCES.has(next.sourceId)) {
		for (const field of ['title', 'imageAlt', 'claimedText', 'composition', 'summary']) next[field] = englishHeadline(next[field]);
		// "(Amount not determined): per piece" has no amount to be per piece.
		if (next.composition) next.composition = next.composition.replace(/(\(Amount not determined\)): per (?:piece|submitted amount)(?= ·|$)/gu, '$1');
	}
	return repairReportedNames(next, sampleResultReader());
};
