/** The short Dutch pill descriptions on the Trimbos Red Alert list, in English. */

const COLOURS = {
	paars: 'purple', paarse: 'purple', roze: 'pink', lichtroze: 'light pink', donkerroze: 'dark pink', groen: 'green', groene: 'green', lichtgroen: 'light green', donkergroen: 'dark green',
	goud: 'gold', gouden: 'gold', oranje: 'orange', blauw: 'blue', blauwe: 'blue', lichtblauw: 'light blue', donkerblauw: 'dark blue', rood: 'red', rode: 'red', geel: 'yellow', gele: 'yellow',
	grijs: 'grey', grijze: 'grey', wit: 'white', witte: 'white', zwart: 'black', zwarte: 'black', bruin: 'brown', bruine: 'brown', beige: 'beige', zilver: 'silver', turquoise: 'turquoise',
};
const SHAPES = {
	ronde: 'round', ovale: 'oval', vierkante: 'square', rechthoekige: 'rectangular', driehoekige: 'triangular', vijfhoekige: 'pentagonal', zeshoekige: 'hexagonal', achthoekige: 'octagonal', langwerpige: 'oblong',
	tweekleurige: 'two-coloured', tweekleurig: 'two colours', driekleurige: 'three-coloured', driekleurig: 'three colours', meerkleurige: 'multicoloured', meerkleurig: 'multicoloured',
};

const PHRASES = [
	[/\blet op\b\s*[:,]?/giu, 'note:'],
	[/\(\s*dus geen tekst op (?:de )?pil\s*(!?)\s*\)/giu, '(so no text on the tablet$1)'],
	[/\bvan deze pil is (?:er )?ook een\b/giu, 'there is also a'],
	[/\bmet dezelfde inhoud\b/giu, 'with the same contents'],
	[/\ber is ook een\b/giu, 'there is also a'],
	[/\b(?:er|hier) zijn (?:heel )?veel(?: verschillende)? van\b/giu, 'there are many different versions'],
	[/\b(?:er|hier) zijn (?:heel )?veel verschillende\b/giu, 'there are many different'],
	[/\ber zijn diverse kleurencombinaties gevonden\b/giu, 'various colour combinations have been found'],
	[/\bdie met elkaar vechten\b/giu, 'fighting each other'],
	[/\b(?:in|met)\s+(?:de\s+)?vorm van\b/giu, 'in the shape of'],
	[/\bin schildvorm\b/giu, 'in the shape of a shield'],
	[/\bin hartvorm\b/giu, 'in the shape of a heart'],
	[/\b(?:aan|op)\s+(?:de\s+)?(?:ene|één)\s+(?:kant|zijde)\b/giu, 'on one side'],
	[/\b(?:aan|op)\s+(?:de\s+)?andere\s+(?:kant|zijde)\b/giu, 'on the other side'],
	[/\ben\s+(?:de\s+)?andere\s+(?:kant|zijde)\b/giu, 'and on the other side'],
	[/\b(?:aan|op)\s+(?:de\s+)?voorzijde\b|\b(?:aan|op)\s+de\s+voorkant\b/giu, 'on the front'],
	[/\b(?:aan|op)\s+(?:de\s+)?achterzijde\b|\b(?:aan|op)\s+de\s+achterkant\b/giu, 'on the back'],
	[/\blicht en normaal (?=\p{L}+)/giu, 'light and normal '],
	[/\bzonder breuklijn of logo\b/giu, 'without a score line or logo'],
	[/\bzonder breuklijn\b/giu, 'without a score line'],
	[/\bzonder logo\b/giu, 'without a logo'],
	[/\bmet breuklijn\b/giu, 'with a score line'],
	[/(?<![\p{L}-])(\p{L}+)-afbeelding\b/giu, 'a $1 picture'],
	[/\bhoofd van(?= een\b| \p{Lu})/gu, 'head of'],
	[/(?<=in the shape of )hoofd\b/giu, 'the head'],
	[/(?<=in the shape of )head of\b/giu, 'the head of'],
];

const WORDS = {
	...COLOURS, ...SHAPES,
	pil: 'tablet', pillen: 'tablets', hoofd: 'head', wolk: 'cloud', schild: 'shield', farao: 'pharaoh', ster: 'star', hart: 'heart', kroon: 'crown', uil: 'owl', doodshoofd: 'skull', stier: 'bull', stieren: 'bulls',
	breuklijn: 'score line', breuklijnen: 'score lines', gekruiste: 'crossed', opschrift: 'the text', tekst: 'text', teksten: 'texts', cijfer: 'number', cijfers: 'numbers', letter: 'letter', letters: 'letters', afbeelding: 'picture',
	een: 'a', de: 'the', het: 'the', en: 'and', of: 'or', van: 'of', met: 'with', zonder: 'without', aan: 'on', op: 'on', in: 'in', die: 'that', deze: 'this', ook: 'also', er: 'there', is: 'is', zijn: 'are', geen: 'no', dus: 'so',
	twee: 'two', drie: 'three', vier: 'four', kant: 'side', zijde: 'side', ene: 'one', andere: 'other', verschillende: 'different', diverse: 'various', variant: 'variant', varianten: 'variants', licht: 'light', donker: 'dark', kleine: 'small', grote: 'large',
};

const translate = (value) => {
	let text = String(value ?? '').replace(/\s+/gu, ' ').trim();
	// English put in by a phrase is marked, so "of" from a phrase does not become "or".
	const done = [];
	for (const [pattern, english] of PHRASES) text = text.replace(pattern, (match, ...groups) => {
		done.push(english.replace('$1', typeof groups[0] === 'string' ? groups[0] : ''));
		return `\u0001${done.length - 1}\u0002`;
	});
	text = text.replace(/(?<![\p{L}\p{N}\u0001-])\p{L}+(?![\p{L}\p{N}\u0002]|-\p{L})/gu, (word, at, whole) => {
		const english = WORDS[word.toLowerCase()];
		if (!english) return word;
		// "Red Bull of", "EA", "NL": a capital inside a sentence is a name, except for colours.
		const starts = at === 0 || /[.!:]\s*$/u.test(whole.slice(0, at));
		return starts || word === word.toLowerCase() || COLOURS[word.toLowerCase()] ? english : word;
	});
	while (/\u0001\d+\u0002/u.test(text)) text = text.replace(/\u0001(\d+)\u0002/gu, (match, index) => done[Number(index)]);
	return text
		.replace(/\b(a)(?= (?:EA|[aeiou](?!ne\b)))/giu, '$1n')
		.replace(/\bin the shape of (?:a )?head\b/giu, 'in the shape of a head')
		.replace(/\bin the shape of (?:a|the) head of\b/giu, 'in the shape of the head of')
		.replace(/\s+([,.!)])/gu, '$1')
		.trim();
};

const sentences = (text) => text.replace(/(^|[.!]\s+)(\p{Ll})/gu, (match, before, letter) => before + letter.toUpperCase());

export const englishRedAlertDescription = (value) => {
	const text = sentences(translate(value));
	return text && !/[.!)]$/u.test(text) ? `${text}.` : text;
};

export const englishRedAlertColour = (value) => {
	const colour = translate(String(value ?? '').toLowerCase()).replace(/\s*\/\s*/gu, '/').replace(/^three colours: /u, '');
	return colour;
};

/** Only names that describe the pill; "La Casa de Papel" and "Red Bull" are left alone. */
export const englishRedAlertName = (value) => {
	const name = String(value ?? '').trim();
	const [first, ...rest] = name.split(/\s+/u);
	const known = COLOURS[first.toLowerCase()] || SHAPES[first.toLowerCase()];
	if (!known) return name;
	const last = translate(rest.join(' ').replace(/\bFarao\b/gu, 'farao'));
	return `${known[0].toUpperCase()}${known.slice(1)} ${last.replace(/^pharaoh$/u, 'Pharaoh')}`.trim();
};
