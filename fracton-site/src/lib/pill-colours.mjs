/**
 * The colours of a pill, for the colour filter. What the lab wrote goes first; for the rest the server reads the
 * photo (scripts/pill-tone.mjs). A pill between two colours, such as salmon, has both, so either choice finds it.
 */
import { logoInTitle } from './pill-names.mjs';

/** In the order the filter shows equal counts. `hex` is the dot in front of the name. */
export const PILL_COLOURS = [
	{ value: 'pink', label: 'Pink', hex: '#f48fb8' },
	{ value: 'red', label: 'Red', hex: '#dc3f45' },
	{ value: 'orange', label: 'Orange', hex: '#ee8434' },
	{ value: 'yellow', label: 'Yellow', hex: '#e8cf3f' },
	{ value: 'green', label: 'Green', hex: '#5fae5b' },
	{ value: 'blue', label: 'Blue', hex: '#4a90d9' },
	{ value: 'purple', label: 'Purple', hex: '#9a63c4' },
	{ value: 'brown', label: 'Brown & beige', hex: '#a88462' },
	{ value: 'grey', label: 'Grey & black', hex: '#808489' },
	{ value: 'white', label: 'White', hex: '#f4f3ee' },
];
const known = new Map(PILL_COLOURS.map((colour) => [colour.value, colour]));
export const isPillColour = (value) => known.has(value);
export const pillColourLabel = (value) => known.get(value)?.label || '';
/** For in a sentence: "red", "brown or beige". */
export const pillColourWord = (value) => pillColourLabel(value).toLowerCase().replace(' & ', ' or ');

const WORDS = { roze: 'pink', salmon: 'pink', peach: 'orange', gold: 'yellow', turquoise: 'blue', lavender: 'purple', lilac: 'purple', violet: 'purple', beige: 'brown', cream: 'brown', bronze: 'brown', black: 'grey', gray: 'grey', silver: 'grey' };
/** "pink / purple" or "Blue and purple" as colours; "multicoloured" says nothing. */
export const coloursInWords = (text) => [...new Set((String(text || '').toLowerCase().match(/[a-z]+/gu) || []).map((word) => WORDS[word] || word).filter(isPillColour))].slice(0, 3);

/** One name for a lightness, colourfulness (OKLab, both 0-100) and hue. Set by eye on about 9,500 photos and checked with the 1,278 pills whose lab wrote the colour. */
const nameOf = (light, strength, angle) => {
	const hue = (((angle + 40) % 360) + 360) % 360 - 40;
	const pale = light >= 74 ? 'white' : 'grey';
	if (strength < 2) return light >= 71 ? 'white' : 'grey';
	if (hue >= 283 || hue < -26) return strength < 3.2 ? pale : hue < -26 && light >= 70 && strength >= 12 ? 'pink' : 'purple';
	if (hue >= 205) return strength < 2.8 ? pale : hue > 277 && strength > 4 ? 'purple' : 'blue';
	if (hue >= 115) return strength < 2.2 || (strength < 3 && light >= 80) ? pale : 'green';
	if (hue >= 62) {
		if (strength < 2.6 || (strength < 3 && light >= 78)) return light >= 74 ? 'white' : 'grey';
		if (light >= 82 && strength >= 3.6 && hue > 84) return 'yellow';
		return strength < 5.2 || (light < 46 && strength < 9) ? 'brown' : 'yellow';
	}
	if (strength < 2.8) return pale;
	if (hue >= 33) return strength < 7 || (light < 47 && strength < 9) ? 'brown' : 'orange';
	if (hue >= 23) {
		if (strength < 5) return 'brown';
		if (light < 60) return strength < 7 ? 'brown' : 'red';
		if (hue < 29) return strength >= 14 ? 'red' : 'pink';
		return strength >= 9 ? 'orange' : 'pink';
	}
	if (hue >= 13) {
		if (strength < 4.2 && light < 66) return 'brown';
		if (light < 62) return strength < 6 ? 'brown' : 'red';
		return strength >= 16 ? 'red' : 'pink';
	}
	if (strength < 4 && light < 56) return 'brown';
	if (light >= 47) return 'pink';
	return hue < -12 || strength < 6 ? 'purple' : 'red';
};
/** The colour of a tone ([lightness, a, b]) and, when a little other light would change that, the colour next to it. */
export const coloursOfTone = ([light, a, b]) => {
	const strength = Math.hypot(a, b);
	const hue = Math.atan2(b, a) * 180 / Math.PI;
	const first = nameOf(light, strength, hue);
	const turn = Math.min(30, 4 + 7 / Math.max(1, strength));
	const near = [[3, 0, 0], [-3, 0, 0], [0, 0.6, 0], [0, -0.6, 0], [0, 0, turn], [0, 0, -turn], ...(strength < 2.4 ? [[9, 0, 0], [-9, 0, 0]] : [])];
	const others = new Map();
	for (const [lighter, stronger, turned] of near) {
		const name = nameOf(light + lighter, Math.max(0, strength + stronger), hue + turned);
		if (name !== first) others.set(name, (others.get(name) || 0) + 1);
	}
	const [second] = [...others].sort((x, y) => y[1] - x[1]);
	return second ? [first, second[0]] : [first];
};
/** The tones of both sides together: some pills have another colour on the back. */
export const coloursOfTones = (tones = []) => {
	const sides = tones.map(coloursOfTone);
	return [...new Set([...sides.map(([first]) => first), ...sides.flatMap(([, second]) => second || [])])].slice(0, 3);
};

const cache = new WeakMap();
/** The colours of a sample, main one first; none when nobody wrote it down and there is no clear photo. */
export const pillColours = (record) => {
	let colours = cache.get(record);
	if (!colours) {
		colours = [record.colour, logoInTitle(record.title)?.colour, record.photoColours].map(coloursInWords).find(({ length }) => length) || [];
		cache.set(record, colours);
	}
	return colours;
};
