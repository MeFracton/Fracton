// Same extractor for the published photos and the user's in-memory crop.
// No image or feature vector from the user is sent to the server.
export const SIZE = 144;
const ANGLES = 48;
const RINGS = 7;
const OFFSET = 3 + ANGLES;
export const BYTES = OFFSET + ANGLES * RINGS;
const cosine = Array.from({ length: ANGLES }, (_, i) => Math.cos(i * 2 * Math.PI / ANGLES));
const sine = cosine.map((_, i) => Math.sin(i * 2 * Math.PI / ANGLES));
const limit = (x, low, high) => Math.max(low, Math.min(high, x));

function quantile(hist, count, fraction) {
	let remaining = count * fraction;
	for (let i = 0; i < hist.length; i++) if ((remaining -= hist[i]) <= 0) return i;
	return hist.length - 1;
}

// Estimate the lighting gradient across a plain background. Edge medians
// ignore small distractions near the corners. Only the mask uses this model,
// so the background never supplies the colour used to rank the pill.
function backgroundSlope(rgba, width, height, channel) {
	const hist = new Uint32Array(256);
	function median(offset, stride, length) {
		hist.fill(0);
		for (let i=0; i<length; i++) hist[rgba[4*(offset+i*stride)+channel]]++;
		return quantile(hist,length,.5);
	}
	const left = median(0,width,height), right = median(width-1,width,height);
	const top = median(0,1,width), bottom = median((height-1)*width,1,width);
	return [(right-left)/(width-1), (bottom-top)/(height-1)];
}

// Ignore solid black padding on a lighter frame. Keep the original coordinates
// so the editor still draws the outline over the right part of the photo.
function trimBars(rgba, width, height) {
	function inset(offset, step, stride, length, depth) {
		for (let i=0; i<depth/4; i++) {
			let high = 0, low = 255;
			for (let j=0; j<length; j++) {
				const v = rgba[(offset + i*step + j*stride)*4 + 1];
				high = Math.max(high,v);
				low = Math.min(low,v);
			}
			if (high > 16) return i && low > 20 ? i+1 : 0;
		}
		return 0;
	}
	const top = inset(0,width,1,width,height);
	const bottom = inset(width*(height-1),-width,1,width,height);
	const left = inset(0,1,width,height,width);
	const right = inset(width-1,-1,width,height,width);
	return {top,left,w:width-left-right,h:height-top-bottom};
}

export function describe(rgba, width, height) {
	if (width < 24 || height < 24 || rgba.length !== width*height*4) return null;
	const {top,left,w,h} = trimBars(rgba,width,height);
	if (w === width && h === height) return segment(rgba,width,height);
	const crop = new Uint8Array(w*h*4);
	for (let y=0; y<h; y++) {
		const start = ((y+top)*width+left)*4;
		crop.set(rgba.subarray(start,start+w*4),y*w*4);
	}
	const region = segment(crop,w,h);
	return region && {...region,x:region.x+left,y:region.y+top};
}

// Estimate a plain background from the border, then find the dominant
// compact component. The threshold is chosen from the image, not its hue.
function segment(rgba, width, height) {
	const n = width * height;
	if (width < 24 || height < 24 || rgba.length !== n * 4) return null;
	const border = [];
	const channels = [0, 1, 2].map(() => new Uint32Array(256));
	for (let i = 0; i < n; i++) {
		if (i >= width * 2 && i < n - width * 2 && i % width >= 2 && i % width < width - 2) continue;
		border.push(i);
		for (let j = 0; j < 3; j++) channels[j][rgba[4*i+j]]++;
	}
	const [red, green, blue] = channels.map(hist => quantile(hist, border.length, .5));
	const [dr,dg,db] = [0,1,2].map(c => backgroundSlope(rgba,width,height,c));
	const distance = new Uint8Array(n);
	const edge = new Uint32Array(256);
	const hist = new Uint32Array(256);
	let sum = 0;
	for (let i = 0; i < n; i++) {
		const x = i%width - (width-1)/2, y = Math.floor(i/width) - (height-1)/2;
		const r = rgba[4*i] - red - dr[0]*x - dr[1]*y;
		const g = rgba[4*i+1] - green - dg[0]*x - dg[1]*y;
		const b = rgba[4*i+2] - blue - db[0]*x - db[1]*y;
		// Chromatic differences survive mild changes in illumination.
		const d = Math.min(255, Math.round(Math.sqrt((r*r + g*g + b*b) / 3 +
			((r-g)**2 + (b-g)**2 + (r-b)**2) / 2)));
		distance[i] = d;
		hist[d]++;
		sum += d;
	}
	for (const i of border) edge[distance[i]]++;
	let split = 0, bestVariance = 0, count = 0, total = 0;
	for (let k = 0; k < 255; k++) {
		count += hist[k];
		total += k * hist[k];
		if (!count || count === n) continue;
		const variance = (total*n - sum*count)**2 / (count * (n-count));
		if (variance > bestVariance) { bestVariance = variance; split = k; }
	}
	const floor = quantile(edge, border.length, .72);
	const threshold = Math.max(12, floor * 1.15, split);
	const mask = new Uint8Array(n);
	for (let i = 0; i < n; i++) mask[i] = distance[i] > threshold ? 1 : 0;
	const queue = new Int32Array(n);
	let component = null, quality = 0;
	for (let i = 0; i < n; i++) {
		if (!mask[i]) continue;
		let end = 1, xSum = 0, ySum = 0;
		queue[0] = i;
		mask[i] = 0;
		for (let j = 0; j < end; j++) {
			const p = queue[j], x = p % width;
			xSum += x;
			ySum += Math.floor(p / width);
			for (const q of [p-width, p+width, x ? p-1 : -1, x < width-1 ? p+1 : -1]) {
				if (mask[q]) { queue[end++] = q; mask[q] = 0; }
			}
		}
		if (end < Math.max(130, n * .016)) continue;
		const off = Math.hypot(xSum/end/width - .5, ySum/end/height - .5);
		const score = end * Math.max(0, 1 - off * 1.9);
		if (score > quality) {
			component = { x: xSum/end, y: ySum/end, pixels: queue.slice(0, end) };
			quality = score;
		}
	}
	if (!component) return null;
	const { x, y, pixels } = component;
	const radius = Math.sqrt(pixels.length / Math.PI);
	const radial = new Float32Array(ANGLES);
	for (const c of channels) c.fill(0);
	let clipped = 0;
	// Flood fill consumed the mask. Restore only the winning component so
	// samples at a notch or rim cannot include the surface behind the tablet.
	mask.fill(0);
	for (const p of pixels) {
		mask[p] = 1;
		const dx = p % width - x, dy = Math.floor(p/width) - y;
		if (p % width === 0 || p % width === width-1 || p < width || p >= n-width) clipped++;
		const angle = (Math.round(Math.atan2(dy, dx) * ANGLES / (2*Math.PI)) + ANGLES) % ANGLES;
		radial[angle] = Math.max(radial[angle], Math.hypot(dx, dy));
		for (let j = 0; j < 3; j++) channels[j][rgba[4*p+j]]++;
	}
	const vector = new Uint8Array(BYTES);
	channels.forEach((c,j) => { vector[j] = quantile(c, pixels.length, .5); });
	const profile = new Float32Array(ANGLES);
	let area = 0;
	for (let i = 0; i < ANGLES; i++) {
		const near = (radial[(i + ANGLES-1) % ANGLES] + radial[(i+1) % ANGLES]) * .5;
		profile[i] = .5 + (radial[i] ? .65 * radial[i] + .35 * near : near);
		area += Math.PI * profile[i]**2 / ANGLES;
		vector[3+i] = limit(Math.round(profile[i] / radius * 112), 0, 255);
	}
	if (pixels.length / area < .69 || clipped > radius * 1.1 || pixels.length > .87*n) return null;

	// Radial, locally normalized relief samples capture embossed markings without
	// tying the descriptor to a particular orientation or photo scale.
	const values = new Float32Array(ANGLES * RINGS);
	for (let i = 0; i < ANGLES; i++) {
		for (let k = 0; k < RINGS; k++) {
			const f = (k + 1) / (RINGS + .7);
			const r = f * profile[i];
			const sx = x + cosine[i]*r, sy = y + sine[i]*r;
			const half = Math.max(1, Math.round(radius * .035));
			let light = 0, samples = 0;
			for (let yy = Math.max(0,Math.round(sy)-half); yy <= Math.min(height-1,Math.round(sy)+half); yy++) {
				for (let xx = Math.max(0,Math.round(sx)-half); xx <= Math.min(width-1,Math.round(sx)+half); xx++) {
					const pixel = yy*width + xx;
					if (!mask[pixel]) continue;
					const p = 4*pixel;
					light += (rgba[p] + 2*rgba[p+1] + rgba[p+2]) / 4;
					samples++;
				}
			}
			values[i*RINGS+k] = samples ? light/samples : k ? values[i*RINGS+k-1]
				: (vector[0]+2*vector[1]+vector[2])/4;
		}
	}
	let power = 0;
	const detail = values.map((value, i) => {
		const step = RINGS * (i % RINGS < 3 ? 4 : 2);
		const left = values[(i + values.length-step) % values.length];
		const right = values[(i+step) % values.length];
		const prev = i % RINGS ? values[i-1] : value;
		const next = i % RINGS < RINGS-1 ? values[i+1] : value;
		const v = value - (left + right + prev + next)/4;
		power += v*v;
		return v;
	});
	const scale = 38 / Math.max(4, Math.sqrt(power / values.length));
	detail.forEach((v, i) => { vector[OFFSET+i] = limit(Math.round(v*scale)+128, 0, 255); });
	return { vector, x, y, profile, radius };
}

// Four bits per normalized relief sample keep the library compact. No photo
// bytes are included. Each named face points to a public Samples preview.
export const PACKED_BYTES = OFFSET + (BYTES-OFFSET)/2;
export function packVector(vector) {
	const bytes = new Uint8Array(PACKED_BYTES);
	bytes.set(vector.subarray(0,OFFSET));
	const nibble = n => Math.min(15, (n + 8) >> 4);
	for (let i=OFFSET, j=OFFSET; i<BYTES; i+=2) {
		bytes[j++] = nibble(vector[i]) | (nibble(vector[i+1]) << 4);
	}
	return bytes;
}

export function unpack(buffer) {
	const bytes = new Uint8Array(buffer);
	const start = 4 + new DataView(buffer).getUint32(0, true);
	const entries = JSON.parse(new TextDecoder().decode(bytes.subarray(4,start)));
	let cursor = start;
	for (const entry of entries) {
		entry.views = entry.files.map(file => {
			if (!/^[a-z0-9-]+\/[\w-]+\.(?:png|webp|avif|jpe?g)$/i.test(file)) throw Error('Invalid public image path');
			const vector = new Uint8Array(BYTES);
			vector.set(bytes.subarray(cursor,cursor+OFFSET));
			cursor += OFFSET;
			for (let i=OFFSET; i<BYTES; i+=2) {
				const pair = bytes[cursor++];
				vector[i] = (pair & 15) << 4;
				vector[i+1] = pair & 240;
			}
			return {vector,file};
		});
	}
	if (cursor !== buffer.byteLength) throw Error('Incomplete library');
	return entries;
}

// A change of lighting can wash out the colour without changing its hue.
// Compare the direction and length of the two opponent-colour vectors separately.
function colour(a, b) {
	const ar = a[0]-a[1], ab = a[2]-(a[0]+a[1])/2;
	const br = b[0]-b[1], bb = b[2]-(b[0]+b[1])/2;
	const x = Math.sqrt(ar*ar+ab*ab), y = Math.sqrt(br*br+bb*bb);
	const hue = Math.sqrt(Math.max(0, 2*(x*y-ar*br-ab*bb)));
	const light = (a[0]+a[1]+a[2]-b[0]-b[1]-b[2])/3;
	const chroma = Math.min(x,y);
	const saturation = (x-y) * (.35 + .45 * Math.max(0,1-chroma/30));
	return Math.sqrt((hue*60/(60+chroma))**2 + saturation**2 + (light*.18)**2);
}

// A tilt foreshortens one axis. Project the query at a few angles, mapping
// the outline and the embossed detail together. Radius is relative to the
// square root of the area, so it also needs an area correction.
function project(query, axis) {
	const scale = .82;
	const projected = query.slice();
	const step = 2*Math.PI/ANGLES;
	for (let i=0; i<ANGLES; i++) {
		const x = Math.cos(i*step-axis)/scale, y = Math.sin(i*step-axis);
		const angle = ((Math.atan2(y,x)+axis)/step+ANGLES)%ANGLES;
		const j = Math.floor(angle), k = (j+1)%ANGLES, f = angle-j;
		const r = query[3+j]*(1-f)+query[3+k]*f;
		projected[3+i] = Math.min(255,Math.round(r/Math.sqrt((x*x+y*y)*scale)));
		for (let t=0; t<RINGS; t++) {
			const p = OFFSET+t;
			projected[p+i*RINGS] = Math.round(query[p+j*RINGS]*(1-f)+query[p+k*RINGS]*f);
		}
	}
	return projected;
}

function outline(a, b, cutoff) {
	let best = cutoff * ANGLES;
	for (let s = 0; s < ANGLES; s += 2) {
		let error = 0;
		for (let i=0, j=s; i<ANGLES; i+=2, j+=2) {
			if (j===ANGLES) j=0;
			const d = a[3+i]-b[3+j];
			error += d*d*2;
			if (error>=best) break;
		}
		best = Math.min(best,error);
	}
	return best/ANGLES;
}

function compare(a,b,base,tilted = false) {
	let best = Infinity;
	for (let s=0; s<ANGLES; s++) {
		let edge = 0, relief = 0, energy = 0;
		for (let i=0, j=s; i<ANGLES; i++,j++) {
			if (j===ANGLES) j=0;
			const d = a[3+i]-b[3+j];
			// Local changes in radius distinguish corners and notches on
			// tablets with similar overall proportions.
			const slope = a[3+(i+1)%ANGLES]-a[3+(i+ANGLES-1)%ANGLES]
				-b[3+(j+1)%ANGLES]+b[3+(j+ANGLES-1)%ANGLES];
			edge += d*d + .8*slope*slope;
		}
		const shape = Math.sqrt(edge/ANGLES);
		if (shape > best) continue;
		for (let i=OFFSET, j=OFFSET+s*RINGS; i<BYTES; i++,j++) {
			if (j===BYTES) j=OFFSET;
			// The outer ring is particularly sensitive to glare and shadows.
			const weight = (i-OFFSET)%RINGS === RINGS-1 ? .25 : 1;
			relief += weight*(a[i]-b[j])**2;
			energy += weight*((a[i]-128)**2 + (b[j]-128)**2);
		}
		// Scale by contrast so that blurry or blank photos don't win by
		// having less detail. Allow for quantisation noise on smooth faces.
		// Accept a tight fit after tilt correction. A rough fit after
		// stretching is weaker evidence than the same fit without it.
		const penalty = tilted ? Math.min(3,shape*shape/24) : 0;
		best = Math.min(best,shape + penalty + 18*Math.sqrt(relief/(energy + ANGLES*RINGS*8**2)));
	}
	return best + base;
}

/** How alike the pressed-in logos are at the turn where two pills fit best: 1 is the same, 0 has nothing in common. */
function logoLikeness(a, b) {
	let best = Infinity, likeness = 0;
	for (let s=0; s<ANGLES; s++) {
		let edge = 0, both = 0, first = 0, second = 0;
		for (let i=0; i<ANGLES; i++) edge += (a[3+i]-b[3+(i+s)%ANGLES])**2;
		const shape = Math.sqrt(edge/ANGLES);
		if (shape > best) continue;
		for (let i=OFFSET, j=OFFSET+s*RINGS; i<BYTES; i++,j++) {
			if (j===BYTES) j=OFFSET;
			const weight = (i-OFFSET)%RINGS === RINGS-1 ? .25 : 1;
			const x = a[i]-128, y = b[j]-128;
			both += weight*x*y;
			first += weight*x*x;
			second += weight*y*y;
		}
		const like = both/Math.sqrt(first*second+1);
		const score = shape + 18*Math.sqrt(Math.max(0,1-like));
		if (score < best) { best = score; likeness = like; }
	}
	return likeness;
}

/**
 * Whether a match shares more than its outline: any two plain round pills fit each other. Measured on 400 pills
 * with a known logo: 93% of what passes has that logo (72% without this check), and 73% of the right ones pass.
 */
export function sharesLogo(source, {record, score}) {
	if (score <= 13) return true;
	return score <= 26 && source.views.some(a => record.views.some(b => logoLikeness(a.vector,b.vector) >= .3));
}

function logoWords(title) {
	const tokens = title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
		.replace(/\([^)]*\)/g,' ').match(/[\p{L}\p{N}]+/gu) || [];
	return new Set(tokens.filter(t => t.length > 1 &&
		!/^(?:the|de|la|no|sin|logo|tablet|pill|mdma|ecstasy|xtc|unknown|unidentified|untitled|result|red|blue|green|yellow|white|black|pink|orange|purple|round)$/.test(t)));
}

function nameBonus(words, title) {
	if (!words?.size) return 0;
	const other = logoWords(title);
	let shared = 0;
	for (const word of words) if (other.has(word)) shared++;
	return 6*shared/Math.max(words.size,other.size);
}

export function searchLibrary(records, query, marking = '', source = null, limit = 36) {
	const term = marking.trim().toLowerCase();
	const words = source && logoWords(source.title);
	const projections = [query, ...Array.from({length:6}, (_,i)=>project(query,i*Math.PI/6))];
	const shortlist = [];
	for (const record of records) {
		if (record.id === source?.id) continue;
		if (term && !record.title.toLowerCase().includes(term)) continue;
		for (let side=0; side<record.views.length; side++) {
			const vector = record.views[side].vector;
			const distance = colour(query, vector);
			if (distance > 48) continue;
			let error = 26**2, view = query;
			for (const projection of projections) {
				const next = outline(projection, vector, error);
				if (next < error) { error = next; view = projection; }
			}
			if (error >= 26**2) continue;
			const base = distance * .08;
			shortlist.push({record, side, base, view, score: Math.sqrt(error) + base});
		}
	}
	shortlist.sort((a,b)=>a.score-b.score);
	const best = new Map();
	for (const {record,side,base,view} of shortlist.slice(0, 360)) {
		const vector = record.views[side].vector;
		// The quick outline pass can favour a tilt that misaligns the logo.
		// Always check the original and charge a small cost for distortion.
		let visual = compare(query,vector,base);
		if (view !== query) visual = Math.min(visual,compare(view,vector,base,true));
		if (visual > 42) continue;
		const score = visual - nameBonus(words,record.title);
		const prior = best.get(record.id);
		if (!prior || score < prior.score) best.set(record.id,{record,side,score});
	}
	return [...best.values()].sort((a,b)=>a.score-b.score).slice(0,limit);
}

// Each reference side competes independently. A plain back should not dilute
// a strong front match, and a report should only occupy one result card.
export function similarSamples(records, source) {
	const best = new Map();
	for (const {vector} of source.views) {
		for (const match of searchLibrary(records,vector,'',source)) {
			const prior = best.get(match.record.id);
			if (!prior || match.score < prior.score) best.set(match.record.id,match);
		}
	}
	return [...best.values()].sort((a,b)=>a.score-b.score).slice(0,36);
}
