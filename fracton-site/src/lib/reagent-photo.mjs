import { parseReagentColorStages } from './reagent-colors.js';
import { calibratedColour } from './reagent-calibration.mjs';

// Keep source text, including explicit negative tests. The UI palette is
// illustrative and is never used as calibrated reference RGB.
export function reagentIndex(entries) {
	return entries.flatMap(entry => {
		const rows = entry.reagents?.results;
		if (!Array.isArray(rows) || !rows.length) return [];
		return [{
			slug: entry.pwSlug || entry.slug,
			title: entry.title || entry.name,
			tests: rows.filter(r => r?.name).map(r => [r.name, r.description || '', r.isPositive === true]),
		}];
	});
}

function compareRow(row, family) {
	const [, text, positive] = row;
	const stages = positive ? parseReagentColorStages(text) : [];
	const at = stages.findIndex(stage => stage.colors.some(c => c.family === family));
	let note = 'No comparable colour in this reference.';
	if (at >= 0) note = stages.length > 1
		? 'Colour listed in stage ' + (at + 1) + ' of ' + stages.length + '.'
		: 'Colour listed in the reference.';
	else if (stages.length) note = 'This colour is not listed.';
	else if (!positive) note = 'A still photo cannot establish a negative test.';
	return { text: text || 'No description available.', mentioned: at >= 0, note };
}

export function compareReading(entry, { reagent, family }) {
	const rows = entry?.tests.filter(([name]) => name === reagent).map(row => compareRow(row, family)) || [];
	if (!rows.length) return { text: 'No reference for this reagent.', mentioned: false };
	const descriptions = [...new Set(rows.map(row => row.text))];
	if (descriptions.length === 1) return rows[0];
	return {
		text: descriptions.join(' · '),
		mentioned: rows.some(row => row.mentioned),
		note: 'The source gives different descriptions. Review both.',
	};
}

export function sharedReferences(index, currentSlug, readings) {
	if (!readings.length) return [];
	return index.filter(entry => entry.slug !== currentSlug &&
		readings.every(reading => compareReading(entry, reading).mentioned))
		.sort((a,b) => a.title.localeCompare(b.title, 'en', {numeric:true}));
}

const linear = v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
const encode = v => v <= .0031308 ? 12.92*v : 1.055*v**(1/2.4)-.055;
const channels = [0,1,2];

function patchStats(pixels) {
	const rgb = channels.map(c => pixels.map(p => p[c]).sort((a,b) => a-b));
	const percentile = (a,q) => a[Math.floor((a.length-1)*q)];
	const spread = Math.max(...rgb.map(a => percentile(a,.85)-percentile(a,.15)));
	return { pixels, rgb:rgb.map(a => percentile(a,.5)), spread };
}

// Estimate the centre of a small patch robustly. Reject edges, empty
// pixels and large reflections rather than averaging different colours.
export function readPatch({data,width,height}, x, y, radius) {
	const pixels = [], core = [];
	let area = 0;
	for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) {
		if (i*i + j*j > radius*radius) continue;
		area++;
		const u = Math.round(x)+i, v = Math.round(y)+j;
		if (u < 0 || u >= width || v < 0 || v >= height) continue;
		const k = 4*(v*width+u);
		if (data[k+3] < 250) continue;
		const pixel = [data[k],data[k+1],data[k+2]];
		pixels.push(pixel);
		if (i*i+j*j <= radius*radius/4) core.push(pixel);
	}
	if (pixels.length < Math.max(9,area*.85)) return null;
	return {...patchStats(pixels), core};
}

// A tap on a white tile can clip a printed letter. Discard very dark
// pixels only when the remaining majority is a smooth white reference.
function referencePatch(patch) {
	if (!patch?.pixels || patch.spread <= 36) return patch;
	const light = patch.pixels.filter(p => Math.min(...p) >= 130);
	if (light.length < Math.max(9,patch.pixels.length*.55)) return patch;
	const candidate = patchStats(light);
	return candidate.spread <= 26 ? candidate : patch;
}

export function referenceError(patch) {
	patch = referencePatch(patch);
	if (!patch || patch.spread > 36) return 'Pick a smooth white area away from edges and reflections.';
	const min = Math.min(...patch.rgb), max = Math.max(...patch.rgb);
	const dim = min >= 88 && max/min <= 1.12 && patch.spread <= 14;
	if (!dim && (min < 116 || max/min > 1.35 || (min < 130 && max/min > 1.25))) return 'That area looks dark or tinted. Try a white spot in the same light.';
	if (min >= 252 || (max >= 252 && min < 237)) return 'The white area is overexposed. Try softer, more even light.';
	return '';
}

// Approximate local white balance in linear sRGB. OKLab hue bands are
// broad colour names, not chemical decision thresholds or probabilities.
const lut = Array.from({length:256},(_,i) => linear(i/255));
function colourAt(pixel, gains) {
	const r = lut[pixel[0]]*gains[0], g = lut[pixel[1]]*gains[1], b = lut[pixel[2]]*gains[2];
	const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b);
	const m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b);
	const s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
	const L = .2104542553*l + .793617785*m - .0040720468*s;
	const a = 1.9779984951*l - 2.428592205*m + .4505937099*s;
	const z = .0259040371*l + .7827717662*m - .808675766*s;
	const chroma = Math.hypot(a,z);
	const hue = (Math.atan2(z,a)*180/Math.PI + 360)%360;
	return { L, chroma, hue, r, g, b };
}

function hueFamily({hue,L,chroma}) {
	if (hue < 35) return L > .71 && chroma < .20 ? 'pink' : 'red';
	if (hue < (L >= .80 && chroma >= .08 ? 76 : 82)) return L < .605 && chroma < .16 ? 'brown' : 'orange';
	if (hue < 116) return 'yellow';
	if (hue < 177) return 'green';
	if (hue < 215) return null;
	if (hue < 285) return 'blue';
	if (hue < 321 || (hue < 337 && L < .62)) return 'purple';
	return 'pink';
}

// A grainy reaction can vary greatly in brightness across a tiny area.
// Check the actual pixel colours before accepting its median. Avoid taking
// a colour halfway between two unrelated hues or between a drop and a tile.
function patchQuality(patch, gains, centre) {
	const {pixels, spread} = patch;
	if (!pixels?.length) return spread <= 55 ? 'even' : 'mixed';
	const family = hueFamily(centre);
	let similar = 0, conflicting = 0, dark = 0, sameFamily = 0, shadows = 0;
	for (const pixel of pixels) {
		const colour = colourAt(pixel,gains);
		const {L, chroma, hue} = colour;
		if (L < .31 && chroma < .03) dark++;
		if (L < .16) shadows++;
		if (L < .16 || chroma < .028) continue;
		const diff = Math.abs(hue-centre.hue);
		const angle = Math.min(diff,360-diff);
		if (angle <= 32) similar++;
		if (hueFamily(colour) === family) sameFamily++;
		if (angle > 55) conflicting++;
	}
	if (centre.chroma < .024 && centre.L < .29) return dark >= pixels.length*.78 ? 'even' : 'mixed';
	if (conflicting > pixels.length*.10) return 'mixed';
	// Hue alone cannot separate e.g. orange and brown. Require local
	// support for the brightness-dependent name as well.
	if (similar >= pixels.length*.55 && sameFamily >= pixels.length*(spread > 55 ? .70 : .55)) return 'even';
	// Deep shadows can split a grainy drop. Only discount them when
	// nearly all of the remaining pixels and the centre agree on a hue.
	if (shadows <= pixels.length*.35 && similar >= (pixels.length-shadows)*.65
		&& sameFamily >= (pixels.length-shadows)*.90 && conflicting <= pixels.length*.03
		&& centre.chroma >= .05 && ['blue','green','purple'].includes(family)) return 'even';
	return sameFamily >= pixels.length*.40 ? 'grainy' : 'mixed';
}

export function readReaction(white, patch) {
	white = referencePatch(white);
	const error = referenceError(white);
	if (error) return { error };
	if (!patch) return {error:'Pick a spot inside the photo, away from edges.'};
	const dim = Math.min(...white.rgb) < 116;
	// A dim reference may be grey. Limit gain and require the raw and
	// corrected hue families to agree before accepting a reading.
	const gains = white.rgb.map(channel => (dim ? .5 : 1)/lut[channel]);
	const centre = colourAt(patch.rgb,gains);
	const {L, chroma, r, g, b} = centre;
	if (Math.max(r,g,b) > 1.35) return {error:'Lighting differs between the two spots. Pick a closer white reference.'};
	const rgb = [r,g,b].map(x => Math.round(encode(Math.min(1,x))*255));
	if (Math.max(...patch.rgb) < 12 || L < .16) return {error:'Too dark to read. A black area can hide other colours.'};
	if ((L > .90 && chroma < .065) || (chroma < .035 && L >= .29)) return {error:'Too pale or neutral to read. A photo cannot show whether a colour change occurred.'};
	let family;
	if (chroma < .024 && L < .29) {
		const brightest = Math.max(...rgb);
		if (brightest - Math.min(...rgb) > .23*brightest) return {error:'Too dark to distinguish a hue from black.'};
		family = 'black';
	}
	else if (chroma < .035 || (L < .25 && chroma < .05)) return {error:'Too little colour to distinguish a dark hue from black.'};
	else family = hueFamily(centre);
	if (!family) return {error:'Between blue and green. Check the original reaction against the kit chart.'};
	if (dim && (chroma < .05 || hueFamily(colourAt(patch.rgb,[1,1,1])) !== family)) {
		return {error:'Too dim to read reliably. Try a brighter white area.'};
	}
	const quality = patchQuality(patch,gains,centre);
	if (quality !== 'even') {
		// Zoom into the tap only if the smaller region independently agrees
		// with the full patch. Never scan nearby wells for a stronger colour.
		const core = patch.core;
		if (quality === 'grainy' && core?.length >= 9 && !['brown','orange'].includes(family)) {
			const inner = readReaction(white,patchStats(core));
			if (inner.family === family) return inner;
		}
		return {error:'Uneven colour or glare. Try a smaller spot inside the reaction.'};
	}
	if (family !== 'black') family = calibratedColour(centre, family);
	if (family === '?') return {error:'The colour is unclear. Compare the sampled shade with your kit chart or try another spot.', rgb};
	const name = family === 'black' ? 'Near black' : family[0].toUpperCase()+family.slice(1);
	return { family, name, rgb };
}
