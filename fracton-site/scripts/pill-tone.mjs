/** The pill's own colour in a photo: not its shadow, the table or the colour of the light. For the colour filter. */
import { coloursOfTone } from '../src/lib/pill-colours.mjs';

const linear = Float32Array.from({ length: 256 }, (_, value) => (value / 255 > .04045 ? ((value / 255 + .055) / 1.055) ** 2.4 : value / 255 / 12.92));
/** Linear red, green and blue as OKLab: lightness, green to red, blue to yellow. */
const oklab = (r, g, b) => {
	const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
	const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
	const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
	return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
};
const quantile = (values, share = .5) => (values.length ? Float64Array.from(values).sort()[Math.floor(share * (values.length - 1))] : 0);
const ANGLES = 48;

/** `face` is what describe() of pill-vision.mjs found in the same pixels. [lightness, a, b] times 100, or null when unsure. */
export const readTone = (rgba, width, height, { x: centerX, y: centerY, profile }) => {
	const light = (at) => [linear[rgba[4 * at]], linear[rgba[4 * at + 1]], linear[rgba[4 * at + 2]]];
	const edge = [];
	for (let x = 0; x < width; x++) for (const y of [2, 3, height - 4, height - 3]) edge.push(light(y * width + x));
	for (let y = 0; y < height; y++) for (const x of [2, 3, width - 4, width - 3]) edge.push(light(y * width + x));
	const behind = [0, 1, 2].map((channel) => quantile(edge.map((pixel) => pixel[channel])));
	const table = oklab(...behind);
	// Paper and scanners are neutral, so a tint of a light background is the light's and not the pill's.
	const cast = table[0] > .5 && Math.hypot(table[1], table[2]) < .035 ? behind.map((value) => (behind[0] + behind[1] + behind[2]) / 3 / Math.max(.02, value)) : [1, 1, 1];
	/** How far a pixel is from being the table, only darker. */
	const own = ([lightness, a, b]) => { const share = lightness / Math.max(.05, table[0]); return Math.hypot(a - table[1] * share, b - table[2] * share); };

	const inside = [];
	for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
		const [dx, dy] = [x - centerX, y - centerY];
		const angle = (Math.round(Math.atan2(dy, dx) * ANGLES / (2 * Math.PI)) + ANGLES) % ANGLES;
		if (Math.hypot(dx, dy) > profile[angle] * .88) continue;
		const pixel = light(y * width + x);
		inside.push([...oklab(...pixel), ...pixel]);
	}
	const pill = inside.filter((pixel) => own(pixel) > .022 || pixel[0] > table[0] + .04);
	const enough = pill.length > inside.length * .22;
	let used = enough ? pill : inside;
	let unsure = !enough && table[0] > .45;
	// In a dim photo the lit part of the table can be taken for the pill. Then a compact spot near the middle has a colour of its own.
	if (Math.hypot(quantile(used.map((pixel) => pixel[1])), quantile(used.map((pixel) => pixel[2]))) < .045) {
		const spot = [];
		let [sumX, sumY, squares] = [0, 0, 0];
		for (let y = 6; y < height - 6; y++) for (let x = 6; x < width - 6; x++) {
			const pixel = light(y * width + x);
			const lab = oklab(...pixel);
			if (own(lab) < .045) continue;
			spot.push([...lab, ...pixel]);
			sumX += x; sumY += y; squares += x * x + y * y;
		}
		const size = spot.length;
		if (size > width * height * .008) {
			const [middleX, middleY] = [sumX / size, sumY / size];
			const spread = Math.sqrt(Math.max(0, squares / size - middleX * middleX - middleY * middleY));
			if (spread < Math.sqrt(size / Math.PI) * 1.05 + 1.5 && Math.hypot(middleX - width / 2, middleY - height / 2) < Math.max(width, height) * .3) { used = spot; unsure = false; }
		}
	}
	if (!used.length) return null;
	// Without the darkest and brightest: shadows in the logo and shine.
	const lightness = used.map((pixel) => pixel[0]);
	const [low, high] = [quantile(lightness, .3), quantile(lightness, .92)];
	const middle = used.filter((pixel) => pixel[0] >= low && pixel[0] <= high);
	const tone = oklab(...[3, 4, 5].map((channel) => quantile(middle.map((pixel) => pixel[channel])) * cast[channel - 3]));
	const rounded = [Math.round(tone[0] * 1000) / 10, Math.round(tone[1] * 10000) / 100, Math.round(tone[2] * 10000) / 100];
	// "Grey" that differs from a light table only by being darker can be the shadow of a pale pill.
	return unsure && coloursOfTone(rounded)[0] === 'grey' ? null : rounded;
};
