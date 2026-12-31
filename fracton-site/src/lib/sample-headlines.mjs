// The German laboratories write their headlines by hand. They become English first, and
// sample-reported-names.mjs reads the substances from that.
const PHRASES = [
	// Unknown and other substances
	[/\bunb\.\s+Substanz\b|\bunbestimmbarer?\s+Substanz\b/giu, 'unknown substance'],
	[/\beiner?\s+unbekann?ten\s+Substanz\b/giu, 'an unknown substance'],
	[/\beine\s+weitere\s+(?=unknown)/giu, 'another '], [/\beiner?\s+(?=unknown)/giu, 'an '],
	[/\b(?:einem|eine?)\s+(?=synthetic)/giu, 'a '],
	[/\bvier\s+weiteren\s+Substanzen\b/giu, 'four other substances'], [/\bsechs\s+Substanzen\b/giu, 'six substances'], [/\bacht\s+Substanzen\b/giu, 'eight substances'],
	[/\bzwei\s+(?=unknown)/giu, 'two '], [/\bdrei\s+(?=unknown)/giu, 'three '], [/\bdrei\s+Streckstoffen?\b/giu, 'three cutting agents'],
	[/\bzwei nicht genau identifizierte APB-Isomere\b/giu, 'two APB isomers'],
	[/\bweiteren\s+(?=synthetic)/giu, 'other '], [/\bSpuren von\b/giu, 'traces of'],
	[/\bwahrscheinlich aus der Opioid-Gruppe der Nitazene\b/giu, 'probably a nitazene opioid'],
	[/\bohne psychoaktiven Active substance\b/giu, 'without active substance'],
	// What it was sold as
	[/(?<=& )(?:zwei Proben )?als /giu, ''], [/,\s+das als (.+?) erworben wurde\b/giu, ', sold as $1'], [/\berwor?ben als\b/giu, 'sold as'], [/\bals (\S+) verkauft\b/giu, 'sold as $1'],
	[/\beingereicht als unknown substance\b/giu, 'submitted as unknown'], [/\b(?:an)?statt\b/giu, 'instead of'],
	[/(?<!sold |submitted )\bals\s+(?=\d|\p{Lu})/gu, 'sold as '], [/\bverkauft\s+(?=\d)/gu, 'sold as '],
	[/\b(?:falsch|fehl)deklariert(?:e[rsn]?)?\b/giu, 'mislabelled'], [/\bundeklariert(?:e[rsn]?)?\b/giu, 'undeclared'],
	[/\bein psychedelisches Tryptamine-Derivat enthaltendes(?: Pulver)?/giu, 'a psychedelic tryptamine derivative'],
	[/\s*\(vermutete Substanz\)/giu, ''],
	// Contamination and strength
	[/\s+with nicht bestätigtem Verdacht auf eine Verunreinigung with Fentanyl\b/giu, ' (Fentanyl suspected, not confirmed)'],
	[/\bverunrein(?:ig)?t\s+(?:mi?t|with)\b/giu, 'contaminated with'], [/\bverunreinigt\s+(?=insoluble)/giu, 'contaminated with '],
	[/\bstark verunreinigt(?:e[rsn]?)?\b/giu, 'heavily contaminated'], [/\bverunreinigt(?:e[rsn]?)?\b/giu, 'contaminated'],
	[/\bUnbekannte Verunreinigungen\b/giu, 'unknown impurities'], [/\bVerunreinigungen\b/giu, 'impurities'], [/\bVerunreinigung\b/giu, 'an impurity'],
	[/\bextrem unterschiedlichem Wirkstoffgehalt\b/giu, 'very different strengths'], [/\bunterschiedlichem Wirkstoffgehalt\b/giu, 'different strengths'], [/\bunterschiedlichem MDMA Gehalt\b/giu, 'different amounts of MDMA'],
	[/\bgeringen Wirkstoffanteilen\b/giu, 'little active substance'], [/\bMehrere Kokainproben with einem hohen Streckmittelanteil\b/giu, 'Several Cocaine samples with a lot of cutting agents'],
	[/\bmit LSD in unwirksamer Amount\b|\bwith LSD in unwirksamer Amount\b/giu, 'with too little LSD to have an effect'],
	[/\s+extrem hoher \S+-Gehalt!(?=:)/giu, ''], [/\bAmphetamine-Salzen\b/giu, 'Amphetamine salts'],
	[/\bextrem\s+hoher?m?\b/giu, 'extremely high'], [/\bhohe[rmn]\b/giu, 'high'], [/\bniedrige[rmn]\b/giu, 'low'], [/\brelativ\b/giu, 'relatively'],
	[/\bDiamorphingehalt\b|\bDiamorphine-Gehalt\b/giu, 'diamorphine content'], [/\bDiamorphine-(?=\s)/giu, 'diamorphine'], [/\bNoscapine-Gehalt\b/giu, 'noscapine content'], [/\bMorphinbeimengung\b/giu, 'added Morphine'],
	[/\bsehr\b/giu, 'very'], [/\bextrem\s+(?=high)/giu, 'extremely '], [/\bniedrig\s+dosiert(?:e[rsnm]?)?\b/giu, 'low-dose'], [/\bhochdosiert(?:e[rsnm]?)?\b/giu, 'high-dose'], [/\bnicht\s+(?=high)/giu, 'not '],
	[/\bHochpotentes synthetisches Opioid\b/giu, 'High-potency synthetic opioid'], [/\bkomplexe Zusammensetzung\b/giu, 'complex mixture'], [/\bgemischt\b/giu, 'mixed'],
	[/-Beimengung in\b/giu, ' mixed into'], [/\bvermutlich Glassplitter\b/giu, 'probably glass splinters'],
	// What it looks like
	[/(\S+) haltige braune Flüssigkeit\b/giu, 'brown liquid with $1'], [/,\s+die ein gefährliches (.+?) enthält\b/giu, ' with a dangerous $1'], [/\bFlüssigkeit \(Liquid\)/giu, 'Liquid'],
	[/-Flüssigkeit\b/giu, ' liquid'], [/\bFlüssigkeit\b/giu, 'liquid'], [/\bKartuschen-Liquid\b/giu, 'Cartridge liquid'], [/\bnatürlichen\b/giu, 'natural'], [/\blila\b/giu, 'purple'], [/\bfarblose\b/giu, 'colourless'],
	[/\bPulvermischung\b/giu, 'powder mixture'], [/-Pulver\b/giu, ' powder'], [/\bPulver\b/giu, 'powder'], [/-Kristalle\b/giu, ' crystals'], [/\bKristalle\b/giu, 'crystals'], [/\bKristall\b/giu, 'crystal'],
	[/-Kapsel\b/giu, ' capsule'], [/\bKapsel\b/giu, 'capsule'], [/-Lösung\b/giu, ' solution'], [/-Öle\b/giu, ' oils'], [/-Öl\b/giu, ' oil'], [/\bBlütenstaub\b/giu, 'pollen'],
	[/-Tropfen auf Würfelzucker\b/giu, ' drops on a sugar cube'], [/\bauf Würfelzucker\b/giu, 'on a sugar cube'], [/\bzerkleinerte Ecstasy-tablet\b/giu, 'crushed ecstasy tablet'],
	[/\bLSD[ -]Filz\b/gu, 'LSD felt'], [/\bMikro[ -]Pille\b/giu, 'micro pill'], [/\bStern-Pille\b/giu, 'Star pill'], [/-Pille\b/giu, ' pill'],
	[/\bmixture von\b/giu, 'mixture of'], [/\bohne\b/giu, 'without'], [/\bdiverse\b/giu, 'various'], [/\bidentische\b/giu, 'identical'],
	// Logos
	[/\bLogo nicht erkennbar\b/giu, 'logo not recognisable'], [/\bLogo unbekannt\b/giu, 'logo unknown'], [/^Unbekannt(?= \()/u, 'Unknown logo'], [/\bkein Logo\b/giu, 'no logo'], [/\bkeine Imprint\b/giu, 'no imprint'],
	[/(?<=felt \/ )farbig\b/giu, 'coloured'], [/\bLogo bunt\b/giu, 'colourful logo'], [/\bKrümelmonster\b/giu, 'Cookie Monster'], [/\bTim and Struppi\b/giu, 'Tintin'], [/\bRaubkatze with Hut\b/giu, 'Big cat with hat'],
	[/\bHund with Krone\b/giu, 'Dog with crown'], [/\bHerz with Auge\b/giu, 'Heart with eye'], [/\bAuge\/Blume\b/giu, 'Eye / flower'], [/^Flügel\b/giu, 'Wings'], [/\bWindmühle\b/giu, 'Windmill'], [/\bGummibär\b/giu, 'gummy bear'],
];

/** "Raubkatze with Hut (MDMA)" -> "Big cat with hat (MDMA)". */
export const englishHeadline = (value) => {
	if (typeof value !== 'string' || !value) return value;
	let text = value;
	for (const [from, to] of PHRASES) text = text.replace(from, to);
	return text === value ? value : text.replace(/^\p{Ll}(?=\p{Ll})/u, (letter) => letter.toUpperCase());
};
