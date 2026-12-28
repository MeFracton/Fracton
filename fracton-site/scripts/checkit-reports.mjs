// Reads the checkit! Vienna warning reports (PDF, in German).
//
// Everything is matched by its position on the page: a photo belongs to the text beside it, and a
// table result to the "submitted as" cell on its own line. When that is not certain, the photo or
// the "submitted as" is left out instead of guessed.

import { sameFoundSubstance } from '../src/lib/sample-tags.mjs';

const LINE_TOLERANCE = 2.5;
const PAGE_HEADER_Y = 760;
const PAGE_FOOTER_Y = 58;

const clean = (value) => String(value ?? '').replace(/[\u00a0\u202f]/g, ' ').replace(/[‐‑]/g, '-').replace(/\s+/g, ' ').trim();

const joinItems = (items) => clean(items.map((item, index) => {
	const previous = items[index - 1];
	return (previous && item.x - (previous.x + previous.width) > 1.2 ? ' ' : '') + item.text;
}).join(''));

/** Text items → lines from top to bottom; each keeps its items, so a table line can be cut in two. */
export const linesFrom = (items) => {
	const lines = [];
	for (const item of [...items].sort((left, right) => right.y - left.y)) {
		if (!item.text) continue;
		const line = lines.at(-1);
		if (line && Math.abs(line.y - item.y) <= LINE_TOLERANCE) line.items.push(item);
		else lines.push({ y: item.y, items: [item] });
	}
	return lines.flatMap((line) => {
		line.items.sort((left, right) => left.x - right.x);
		const filled = line.items.filter((item) => item.text.trim());
		return filled.length ? [{ y: line.y, x: filled[0].x, items: line.items, text: joinItems(line.items) }] : [];
	});
};

const part = (line, from, to = Infinity) => {
	const items = line.items.filter((item) => item.x >= from && item.x < to);
	const filled = items.filter((item) => item.text.trim());
	return { x: filled[0]?.x ?? 0, text: joinItems(items) };
};

const CLAIM_HEADING = /^Als\s+(.+?)\s+zur\s+Analyse\s+(?:abgegeben|gebracht)$/iu;
const OTHER_HEADING = /^(?:Weitere\s+)?zur\s+Analyse\s+abgegebene/iu;
const END = /^(?:Kurzinformation|Please\s+note|Beachte\s*:|checkit!\s+ist\s+eine|Weitere\s+Quellen)/iu;
const TABLE_HEADER = /^(?:Zur\s+Analyse\s+(?:gebracht|abgegeben)|Abgegeben)\s+als\s*:?\s+tats/iu;
const CARD_START = /^(?:Logo|Abgegeben\s+als|Zur\s+Analyse\s+(?:gebracht|abgegeben)\s+als)\s*:/iu;
const BULLET = /^[•\uf0b7·▪-]\s*(?=\S)/u;
const FIELDS = [
	['claim', /^(?:Abgegeben\s+als|Zur\s+Analyse\s+(?:gebracht|abgegeben)\s+als)\s*:/iu],
	['other', /^(?:Abgegeben\s+am|Kaufort)\s*:/iu],
	['logo', /^Logo\s*:/iu],
	['back', /^R(?:ü|u|u\u0308)ckseite\s*:/iu],
	['colour', /^Farbe\s*:/iu],
	['size', /^(?:L(?:ä|a|a\u0308)nge(?:\s*x\s*Breite)?|Durchmesser|Breite)\s*:/iu],
	['thickness', /^Dicke\s*:/iu],
	['weight', /^Gewicht\s*:/iu],
	['contents', /^(?:Inhaltsstoff\s*e?|Wirkstoff\s*e?|Inhalt)(?:\s*\/\s*\w+)?\s*:/iu],
];

const claimName = (value) => clean(value).replace(/[„“”"‚‘’]/gu, '').replace(/\s*\*+$/u, '').trim();

/** One report's pages ({ page, items, images }) → the samples in it, still in German. */
export const parseCheckitPages = (pages) => {
	const samples = [];
	let claim = '';
	let results = false;
	for (const page of pages) {
		const lines = linesFrom(page.items).filter((line) => line.y < PAGE_HEADER_Y && line.y > PAGE_FOOTER_Y);
		const cards = [];
		const tables = [];
		let table = null;
		let card = null;
		let row = null;
		let ended = false;
		const add = (values) => {
			const sample = { page: page.page, claim, contents: '', images: [], ...values };
			samples.push(sample);
			return sample;
		};
		for (const line of lines) {
			if (END.test(line.text)) { ended = true; break; }
			if (/^Kein\s+Foto$/iu.test(line.text)) continue;
			const heading = line.text.match(CLAIM_HEADING);
			if (heading || OTHER_HEADING.test(line.text)) {
				claim = claimName(heading?.[1]);
				results = false;
				table = card = row = null;
				continue;
			}
			if (/^Tats(?:ä|a\u0308)chliche\S*\s+Inhaltsstoff/iu.test(line.text)) {
				results = true;
				table = card = row = null;
				continue;
			}
			if (TABLE_HEADER.test(line.text)) {
				const second = line.items.find((item) => /^\s*tats/iu.test(item.text));
				table = second ? { left: line.x, split: second.x - 4, claims: [], found: [] } : null;
				if (table) tables.push(table);
				card = row = null;
				continue;
			}
			const left = table ? part(line, 0, table.split) : null;
			if (left?.text && left.x < table.left - 12) table = card = row = null;
			else if (left?.text && !(card && /^Kein\s+Foto/iu.test(left.text))) table.claims.push({ y: line.y, text: left.text });
			let cell = table ? part(line, table.split) : { x: line.x, text: line.text };
			if (table && !cell.text) continue;
			if (!table) {
				// A card can start behind a "Kein Foto" note in the photo column.
				const start = line.items.find((item) => /^\s*(?:Logo|Abgegeben)/u.test(item.text));
				const from = start ? start.x : card?.x;
				// A line of running text that crosses the column is not part of the card.
				const crosses = line.items.some((item) => item.x < from - 3 && item.x + item.width > from + 3);
				if (from !== undefined && from - line.x > 20 && !crosses) cell = part(line, from - 3);
				if (card && !cell.text) continue;
			}
			if (CARD_START.test(cell.text) && !(card && !card.contents && /^(?:Logo)/iu.test(cell.text) && card.last === 'claim')) {
				card = add({ kind: 'card', x: cell.x, top: line.y, bottom: line.y, ...(table ? { claim: '' } : {}) });
				cards.push(card);
				table?.found.push(card);
				row = null;
			}
			// In a table the next result follows straight after a card.
			if (card && table && card.contents && !/\+$/u.test(card.contents) && !/^(?:\+|Tablette\s)/iu.test(cell.text) && cell.x <= card.x + 5) card = null;
			if (card) {
				// The text went back to the left margin or left a big gap: the card is over.
				if (cell.x < card.x - 6 || card.bottom - line.y > (FIELDS.some(([, pattern]) => pattern.test(cell.text)) ? 48 : 32)) card = null;
				else {
					card.bottom = line.y;
					const field = FIELDS.find(([, pattern]) => pattern.test(cell.text));
					const text = field ? clean(cell.text.replace(field[1], '')) : cell.text;
					if (field) card.last = field[0];
					if (field?.[0] === 'claim') {
						card.claim = claimName(text);
						card.named = true;
					}
					else if (card.last && card.last !== 'claim') card[card.last] = clean(`${card[card.last] || ''} ${text}`);
					continue;
				}
			}
			if (table) {
				if (FIELDS.some(([, pattern]) => pattern.test(cell.text))) continue;
				if (row && (/\+$/u.test(row.contents) || /^[+(]/u.test(cell.text) || cell.x > row.x + 5)) row.contents = clean(`${row.contents} ${cell.text}`);
				else {
					row = add({ kind: 'row', x: cell.x, top: line.y, claim: '', contents: cell.text });
					table.found.push(row);
				}
				continue;
			}
			if (results && BULLET.test(line.text)) {
				const text = line.items.filter((item) => item.text.trim())[1];
				row = add({ kind: 'bullet', top: line.y, x: text?.x ?? line.x + 10, contents: line.text.replace(BULLET, '') });
			} else if (row?.kind === 'bullet' && line.x >= row.x - 3) row.contents = clean(`${row.contents} ${line.text}`);
			else row = null;
		}
		tables.forEach(placeClaims);
		placeImages(page.images || [], cards);
		if (ended) break;
	}
	return samples;
};

/**
 * The "submitted as" cells sit at the top of the rows they are for, so each result gets the last one at
 * or above its own line. A table that starts differently is not laid out that way: then nothing is said.
 */
const placeClaims = ({ claims, found }) => {
	const cells = [];
	for (const line of claims) {
		const cell = cells.at(-1);
		const near = cell && cell.end - line.y < 17;
		const open = cell && (/[/–-]$/u.test(cell.text) || (cell.text.match(/\(/gu) || []).length > (cell.text.match(/\)/gu) || []).length);
		if (near && (open || /^[(/]/u.test(line.text) || !found.some((sample) => Math.abs(sample.top - line.y) <= 3))) {
			cell.text = `${cell.text} ${line.text}`;
			cell.end = line.y;
		} else cells.push({ y: line.y, end: line.y, text: line.text });
	}
	if (!cells.length || !found.length || cells[0].y < found[0].top - 3) return;
	for (const sample of found) sample.claim ||= claimName(cells.filter((cell) => cell.y >= sample.top - 3).at(-1)?.text);
};

/** A photo belongs to the card that starts beside it; between two cards it belongs to neither. */
const placeImages = (images, cards) => {
	for (const image of images) {
		const beside = cards.filter((card) => image.x + image.width <= card.x + 12);
		const shares = beside.map((card, index) => {
			const top = card.top + 14;
			const floor = beside[index + 1] ? beside[index + 1].top + 14 : Math.min(card.bottom - 10, card.top - 90);
			return { card, share: (Math.min(top, image.y + image.height) - Math.max(floor, image.y)) / image.height };
		}).sort((first, second) => second.share - first.share);
		if (shares[0]?.share >= 0.6) shares[0].card.images.push(image);
	}
	for (const card of cards) card.images.sort((first, second) => first.x - second.x);
};

const AMOUNT = String.raw`(?:ca\.?\s*|~\s*)?(\d+(?:[.,]\d+)?)\s*(mg\s*\/\s*g|mg|µg|μg|ug|%)`;
const AMOUNT_FIRST = new RegExp(String.raw`^${AMOUNT}\s+(.+)$`, 'iu');
const AMOUNT_LAST = new RegExp(String.raw`^(.+?)\s*[(:]?\s*${AMOUNT}\s*\)?$`, 'iu');

const amountOf = (value, unit) => {
	const number = Number(value.replace(',', '.'));
	const plain = unit.toLowerCase().replace(/\s/g, '').replace(/[µμ]/u, 'u');
	return plain === 'mg/g' ? { value: Math.round(number * 10) / 100, unit: '%' } : { value: number, unit: plain };
};

/** Amounts for a broken piece, a drop or half a blotter say nothing about the whole, so only the names stay. */
const PIECE = /bruchst(?:ü|u\u0308)ck|pro\s+tropfen|halbem\s+trip/iu;
const NOTE = /\s*[([](?:n\.\s*q\.|(?:in\s+)?spur(?:en)?|trip|fl(?:ü|u\u0308)ssigkeit|(?:auf\s+)?bruchst(?:ü|u\u0308)ck\w*|beiges\s+pulver)[)\]]/giu;

/** "MDMA (852 mg/g) + 4-CMC (45 mg/g)" → [{ name, value, unit }]; null when an amount cannot be read. */
export const readContents = (value, { piece = false } = {}) => {
	// "N- Ethylpentedron" was cut at the end of a line.
	const whole = clean(value).replace(/([\p{L}\d])-\s+(?=[\p{L}\d])/gu, '$1-')
		// A footnote or page number behind the last result.
		.replace(/(?<=[\p{Ll})])\s+\d{1,2}$/u, '').replace(/\s+[–-]\s+(?:rosa|wei(?:ß|ss)es|beiges)\s+Pulver$/iu, '');
	const isPiece = piece || PIECE.test(whole);
	const found = [];
	const pieces = (isPiece ? whole.split(/\s+bzw\.\s+|\s+(?=\d+\s*mg\s+\S+\s*(?:\/|bezogen))/iu)[0] : whole)
		.replace(/\((\p{L}[^();]*);\s*/gu, '(')
		.replace(/(\p{Ll}(?:in|amol))\s+(?=\p{Lu}\p{Ll}{3})/gu, '$1 + ')
		.replace(/(mg\s*\/\s*g|mg)\)\s+(?=[\dA-Z])/gu, '$1) + ')
		.split(/\s*\+\s*|\s*;\s*|,\s+(?=\D|\d-)|\s+und\s+/u);
	for (const text of pieces.map(clean).filter(Boolean)) {
		const plain = clean(text.replace(NOTE, '').replace(/\s*(?:\/\s*(?:Pille|Tablette|Bruchst(?:ü|u\u0308)cke?)(?:\s*\(gesamt\))?|pro\s+(?:Bruchst(?:ü|u\u0308)ck|Tropfen)|auf\s+halbem\s+Trip)/giu, ''))
			.replace(/\s*\((?:über|unter|ca\.)[^)]*%\)/giu, '');
		const first = plain.match(AMOUNT_FIRST);
		const last = first ? null : plain.match(AMOUNT_LAST);
		const name = clean(first ? first[3] : last ? last[1] : plain).replace(/[*.:]+$/u, '').trim();
		if (!/\p{L}/u.test(name) || /^\(|-$/u.test(name) || name.length < 2 || name.length > 90 || /tropfen/iu.test(name) || /\d\s*(?:mg|µg|μg|ug|%)(?![\p{L}])/iu.test(name)) return null;
		const amount = first ? amountOf(first[1], first[2]) : last ? amountOf(last[2], last[3]) : {};
		found.push({ name, ...(isPiece && amount.unit !== '%' ? {} : amount) });
	}
	return found;
};

/** "Tablette 1: 110 mg MDMA Tablette 2: 127 mg MDMA" are two tested tablets that look the same. */
export const splitTablets = (value) => {
	const text = clean(value);
	const parts = text.split(/\s*Tablette\s+\d+\s*:\s*/iu);
	if (parts.length < 3) return [text];
	const shared = parts[0].trim();
	return parts.slice(1).map((entry) => (shared && !/[A-Za-z]{2}.*\s\S|\s[A-Z]/u.test(entry.replace(/^\d+(?:[.,]\d+)?\s*(?:mg|µg|μg)\s*/iu, '')) ? `${entry} ${shared}` : entry).trim()).filter(Boolean);
};

const NAMES = [
	[/^(?:keine\s+psychoaktive|ohne\s+wirkstoff)/iu, 'No active substance'],
	[/nitazen/iu, 'Nitazenes'],
	[/^nicht\s+näher\s+bestimmte.*cannabinoid/iu, 'Semi-synthetic cannabinoid'],
	[/(?:unbekannt|unidentifiziert)\S*\s+opioid/iu, 'Unidentified opioid'],
	[/^(?:\S+\s+)?unbekannte?\s+substanz/iu, 'Unknown substance'],
	[/^[kc]offein$/iu, 'Caffeine'],
	[/^kokain$/iu, 'Cocaine'],
	[/^diacetylmorphin$/iu, 'Heroin'],
	[/^6-monoace\w*morphin$/iu, '6-Monoacetylmorphine'],
	[/^mephedron\s*(?:[(/]\s*4-MMC\)?)$|^4-MMC\s*[(/]\s*mephedron\)?$|^mephedron$/iu, '4-MMC'],
	[/^N-?ethylpentedron\b|^NEP\b/iu, 'NEP'],
	[/^brephedron\s*\(4-BMC\)$/iu, '4-BMC'],
	[/^(\d-[CMB]MC)\s*\((?:clephedron|clophedron|brephedron)\)?$/iu, '$1'],
	[/^haschisch$/iu, 'Hashish'],
	[/^chinin$/iu, 'Quinine'],
	[/^mefenaminsäure$/iu, 'Mefenamic acid'],
	[/^lidcoain$/iu, 'Lidocaine'],
	[/^iso[\s-]+LSD$/iu, 'iso-LSD'],
	[/^(?:alpha|α)-(P\w+)$/iu, 'alpha-$1'],
	[/^N-methyltryptamin\s*\(NMT\)$|^NMT$/iu, 'N-Methyltryptamine'],
	[/^5-MeO-MIPT$/iu, '5-MeO-MiPT'],
	[/^4-AcO-MET$/iu, '4-AcO-MET'],
	[/^MDMB\s+PINACA$/iu, 'MDMB-PINACA'],
];

/** The German name in a report → the English one. Most only lack the final "e". */
export const englishName = (value) => {
	const name = clean(value);
	for (const [pattern, english] of NAMES) if (pattern.test(name)) return english.includes('$1') ? name.replace(pattern, english) : english;
	const english = name.replace(/fluor(?=meth|amph|eth)/giu, (match) => `${match}o`);
	if (/(?:heroin|phenacetin|pregabalin|psilocin|clindamycin|ritalin)$/iu.test(english)) return english;
	return /(?:\p{L}{2}in|edron|cathinon|ylon|codon|ienon|oron|orphon|aceton|levamisol|phenidat)$/iu.test(english) ? `${english}e` : english;
};

const CLAIMS = [
	[/unbek|^$|^\?+$|^\/$/iu, ''],
	[/cannabis|kraut/iu, 'Cannabis'],
	[/tu[cs]i(?:bi)?\b|pink\s+coca/iu, 'Tucibi'],
	[/haschöl/iu, 'Hash oil'],
	[/haschisch/iu, 'Hashish'],
	[/^magic\s+mushroom/iu, 'Magic mushrooms'],
	[/^benzodiazepine?$/iu, 'Benzodiazepine'],
	[/^opiat$/iu, 'Opiate'],
	[/^wiener\s+hausmischung$/iu, 'Vienna house blend'],
	[/^xtc\b/iu, 'Ecstasy'],
	[/^THC-(?:liquid|pen)/iu, 'THC'],
	[/^CBD-schokolade$/iu, 'CBD chocolate'],
	[/^paper\b/iu, 'Paper'],
];
const FORM_NOTE = /\s*\((?:[^)]*(?:pulver|tablette|flüssig|liquid|trip|bruchstück|cartridge|kraut|nasenspray|blue\s+meth)[^)]*)\)|[\s-]+(?:tablette|pille|pulver|flüssigkeit|liquid|pen)$/giu;

export const englishClaim = (value) => {
	const claim = clean(value);
	for (const [pattern, english] of CLAIMS) if (pattern.test(claim)) return english;
	if (NAMES.some(([pattern]) => pattern.test(claim))) return englishName(claim);
	const [, name, more] = clean(claim.replace(FORM_NOTE, '')).match(/^(.*?)(\s*\(.+\))?$/u);
	return `${englishName(name.replace('®', '').replace(/^XANAX$/u, 'Xanax'))}${more || ''}`;
};

const COLOURS = { blau: 'blue', rosa: 'pink', lila: 'purple', violett: 'purple', gelb: 'yellow', grün: 'green', weiß: 'white', weiss: 'white', grau: 'grey', rot: 'red', braun: 'brown', schwarz: 'black', türkis: 'turquoise', orange: 'orange', beige: 'beige', bunt: 'multicoloured', mehrfarbig: 'multicoloured', dreifarbig: 'three colours', gold: 'gold', silber: 'silver', farblos: 'colourless', gesprenkelt: 'speckled', vergilbt: 'yellowed', rotbraun: 'red-brown' };
/** The words checkit! uses to describe a pill; brand names stay as they are. */
const PILL_WORDS = {
	totenkopf: 'Skull', eule: 'Owl', krümelmonster: 'Cookie Monster', kleeblatt: 'Clover', herz: 'Heart', stern: 'Star', krone: 'Crown', schmetterling: 'Butterfly', geist: 'Ghost', katze: 'Cat', affe: 'Monkey', blitz: 'Lightning', diamant: 'Diamond', erdbeere: 'Strawberry', blume: 'Flower', schildkröte: 'Turtle', delfin: 'Dolphin', granate: 'Grenade', tulpe: 'Tulip', pilz: 'Mushroom', frosch: 'Frog', kirsche: 'Cherry', pferdekopf: 'Horse head', goldbarren: 'Gold bar', dominostein: 'Domino', pistole: 'Pistol', gasmaske: 'Gas mask', maske: 'mask', flasche: 'bottle', pommes: 'fries', greif: 'Griffin', mond: 'moon', halbmond: 'Crescent moon', geldsack: 'Money bag', hase: 'Rabbit', ananas: 'Pineapple', löwe: 'lion', flügel: 'Wings', känguru: 'Kangaroo', bombe: 'bomb', wappen: 'coat of arms', maus: 'Mouse', micky: 'Mickey', pharao: 'Pharaoh', fußabdruck: 'footprint', bruchlinie: 'score line', kreuzscore: 'cross score', glumanda: 'Charmander', shiggy: 'Squirtle', bisasam: 'Bulbasaur', gumba: 'Goomba', wien: 'Vienna', rückseite: 'back', prägung: 'imprint', doppelte: 'double', gestrichelte: 'dashed', gestrichelt: 'dashed', zerbröselt: 'crumbled', form: 'shape', flüssig: 'liquid', radioaktiv: 'radioactive', drei: 'three', zwei: 'two',
};
const colourPattern = Object.keys(COLOURS).join('|');
const englishWords = (value) => clean(String(value ?? '').normalize('NFC'))
	.replace(/\s*\(?kein\s+(?:Bild|Foto)(?:\s+verfügbar)?\)?/giu, '')
	.replace(/(?:vier|4-)blättriges\s+Kleeblatt/giu, 'Four-leaf clover')
	.replace(/Bob\s+der\s+Baumeister/giu, 'Bob the Builder')
	.replace(/Chucky\s+die\s+Mörderpuppe/giu, 'Chucky')
	.replace(/halbe\s+Pille/giu, 'half a pill')
	.replace(/König\s+von\s+Bayern/giu, 'King of Bavaria')
	.replace(new RegExp(`(?<!\\p{L})(hell|dunkel)(?=(?:${colourPattern})(?!\\p{L}))`, 'giu'), (match) => (/^hell/iu.test(match) ? 'light ' : 'dark '))
	.replace(/mehrere\s+Bruchstücke/giu, 'several pieces')
	.replace(/Bruchstücke?/giu, 'broken piece')
	.replace(/Bruchrille/giu, 'score line')
	.replace(/(?<!\p{L})\p{L}+(?!\p{L})/gu, (word) => COLOURS[word.toLowerCase()] || PILL_WORDS[word.toLowerCase()] || word)
	.replace(/\s+und\s+/giu, ' and ')
	.replace(/(\d),(\d)/gu, '$1.$2')
	.replace(/\s*x\s*(?=\d)/giu, ' × ');
const UNTOLD = /^(?:[/\-–?]*|kein(?:e|er|es)?(?:\s+(?:erkennbare?s?\s+)?(?:Logo|Prägung)(?:\s+erkennbar)?)?(?:\s*\|.*)?|(?:unbekannt|nicht\s+bekannt)(?:\s.*)?|.*siehe\s+Fotos?.*|.*nicht\s+(?:erkennbar|bestimmbar).*|(?:mehrere\s+)?Bruchstücke?)$/iu;
const told = (value) => (UNTOLD.test(clean(String(value ?? '').normalize('NFC'))) ? '' : englishWords(value));

const formOf = (sample, claim) => {
	const words = `${sample.claim} ${sample.logo || ''}`;
	if (/flüssig|liquid|tropfen/iu.test(words)) return 'liquid';
	if (/pulver/iu.test(words)) return 'powder';
	if (/LSD|trip\b/iu.test(words) && sample.kind === 'card' && !sample.weight) return 'blotter';
	if (/tablette|pille/iu.test(words) || (sample.kind === 'card' && (sample.weight || sample.thickness)) || claim === 'Ecstasy') return 'tablet';
	return '';
};

/** The file name says which report it is. */
export const checkitReportKey = (documentUrl) => {
	const [, folder, file] = decodeURIComponent(documentUrl).match(/(\d{4}\/\d{2})?\/([^/]+?)(?:\.pdf)?$/iu);
	// The name of a special warning is used again for its next version.
	return isRegularReport(documentUrl) || !folder ? file : `${folder.replace('/', '-')}_${file}`;
};
const isRegularReport = (documentUrl) => /_KW\s?\d/iu.test(documentUrl);

/**
 * Special warnings come out next to the two-weekly reports, so one pill can be in both. The first
 * publication stays, whatever order the reports are imported in.
 */
export const withoutRepeats = (records) => {
	const kept = [];
	const oldestFirst = [...records].sort((first, second) => first.date.localeCompare(second.date) || Number(first.special) - Number(second.special));
	for (const record of oldestFirst) {
		const repeated = kept.some((other) => (other.special || record.special) && other.documentUrl !== record.documentUrl
			&& other.title === record.title && other.detectedText === record.detectedText
			&& (!other.weight || !record.weight || other.weight === record.weight));
		if (!repeated) kept.push(record);
	}
	return kept;
};

/** One report → sample records for the store. `photoUrl(sample, index)` names each photo. */
export const checkitRecords = ({ pages, documentUrl, sourceUrl, date, sourceLabel, photoUrl }) => {
	const report = checkitReportKey(documentUrl);
	const special = !isRegularReport(documentUrl);
	// Special warnings say what a pill was sold as in their first lines instead of in a heading.
	const intro = special ? clean(pages.flatMap((page) => linesFrom(page.items).map((line) => line.text)).join(' ')).match(/\bals\s+(\S+)\s+abgegebenen?\s+Tablette/iu)?.[1] : '';
	const records = [];
	const skipped = [];
	for (const sample of parseCheckitPages(pages)) {
		if (intro && !sample.claim) sample.claim = intro;
		// Two pills side by side on one line cannot be told apart.
		if (/(?:Logo|Inhaltsstoffe?)\s*:/iu.test(`${sample.logo} ${sample.contents}`)) continue;
		const tablets = splitTablets(sample.contents);
		for (const [index, contents] of tablets.entries()) {
			const found = readContents(contents, { piece: /bruchst/iu.test(`${sample.logo || ''} ${sample.claim}`) });
			if (!found?.length) {
				skipped.push(`page ${sample.page}: ${contents || 'no result'}`);
				continue;
			}
			const results = found.map(({ name, ...amount }) => ({ substance: englishName(name), ...amount }))
				.filter((result, at, all) => all.findIndex((other) => other.substance === result.substance) === at);
			const names = results.map(({ substance }) => substance);
			const known = names.filter((name) => !/^(?:unknown substance|no active substance)$/iu.test(name));
			const claim = englishClaim(sample.claim);
			const claimed = claim ? [claim === 'Ecstasy' ? 'MDMA' : claim] : [];
			const measured = results.filter((result) => Number.isFinite(result.value));
			const main = measured[0];
			const other = Boolean(claim) && known.some((name) => !sameFoundSubstance(claimed[0], name));
			const amountText = (result) => (Number.isFinite(result.value) ? `${result.substance}: ${result.value}${result.unit === '%' ? '%' : ` ${result.unit === 'ug' ? 'µg' : result.unit}`}` : result.substance);
			const detectedText = results.map(amountText).join(', ');
			const logo = told(sample.logo);
			const facts = [['Logo', logo], ['Back', told(sample.back)], ['Colour', told(sample.colour)], ['Size', told(sample.size)], ['Thickness', told(sample.thickness)], ['Weight', told(sample.weight)]]
				.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}.`).join(' ');
			const title = logo && sample.kind === 'card' ? logo : [names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', '), claim && known.length && !known.some((name) => sameFoundSubstance(claimed[0], name)) ? `sold as ${claim}` : ''].filter(Boolean).join(' ');
			const id = `${report}:${sample.page}-${Math.round(sample.top)}${tablets.length > 1 ? `-${index + 1}` : ''}`;
			const imageSources = sample.images.map((image, at) => photoUrl(sample.page, image, at));
			records.push({
				id: `checkit:${id}`,
				sourceId: 'checkit',
				sourceRecordId: id,
				sourceLabel,
				sourceUrl,
				title,
				kind: 'sample',
				date,
				location: 'Vienna',
				form: formOf(sample, claim),
				analysisMethod: 'Laboratory analysis',
				claimedText: claim,
				claimedSubstances: claimed,
				detectedText,
				detectedSubstances: names,
				displaySubstance: names.length > 1 ? 'Multiple substances' : names[0],
				colour: told(sample.colour),
				imageUrl: imageSources[0] || '',
				imageSources,
				imageAlt: `${title}, tested by checkit! Vienna`,
				imageType: imageSources.length ? 'photo' : 'none',
				documentUrl,
				documentPage: sample.page,
				sampleDoses: measured,
				sampleDose: main?.value ?? null,
				sampleDoseUnit: main?.unit || '',
				doseSubstance: main?.substance || '',
				composition: detectedText,
				summary: `checkit! Vienna found ${detectedText}${claim ? ` in a sample sold as ${claim}` : ''}.`,
				description: [facts, tablets.length > 1 ? `The report describes ${tablets.length} tablets that look the same; this is number ${index + 1}.` : '', 'checkit! only publishes results that were strong, unexpected or a health concern.'].filter(Boolean).join(' '),
				contaminated: other,
				// Only for the importer: it drops repeats and turns the PDF images into embeddedImages.
				special,
				weight: clean(sample.weight),
				pdfImages: sample.images.map((image, at) => ({ id: imageSources[at], page: sample.page, name: image.name })),
			});
		}
	}
	return { records, skipped };
};

const multiply = (left, right) => [
	left[0] * right[0] + left[2] * right[1], left[1] * right[0] + left[3] * right[1],
	left[0] * right[2] + left[2] * right[3], left[1] * right[2] + left[3] * right[3],
	left[0] * right[4] + left[2] * right[5] + left[4], left[1] * right[4] + left[3] * right[5] + left[5],
];

/** Where each picture is drawn on the page. */
const imageBoxes = ({ fnArray, argsArray }, OPS) => {
	const start = [1, 0, 0, 1, 0, 0];
	const saved = [];
	const boxes = [];
	let matrix = start;
	fnArray.forEach((fn, index) => {
		const args = argsArray[index];
		if (fn === OPS.save) saved.push(matrix);
		else if (fn === OPS.restore) matrix = saved.pop() || start;
		else if (fn === OPS.transform) matrix = multiply(matrix, args);
		else if (fn === OPS.paintFormXObjectBegin) {
			saved.push(matrix);
			if (args?.[0]) matrix = multiply(matrix, args[0]);
		} else if (fn === OPS.paintFormXObjectEnd) matrix = saved.pop() || matrix;
		else if (fn === OPS.paintImageXObject) boxes.push({
			name: args[0],
			x: Math.min(matrix[4], matrix[4] + matrix[0]),
			y: Math.min(matrix[5], matrix[5] + matrix[3]),
			width: Math.abs(matrix[0]),
			height: Math.abs(matrix[3]),
		});
	});
	return boxes;
};

/** An opened PDF → the texts and pictures on each page, with their positions. */
export const readCheckitPages = async (document, OPS, maxPages = 40) => {
	const pages = [];
	for (let number = 1; number <= Math.min(document.numPages, maxPages); number += 1) {
		const page = await document.getPage(number);
		const { items } = await page.getTextContent();
		pages.push({
			page: number,
			items: items.filter((item) => item.str).map((item) => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width })),
			images: imageBoxes(await page.getOperatorList(), OPS),
		});
	}
	return pages;
};
