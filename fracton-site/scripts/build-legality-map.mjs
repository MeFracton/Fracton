#!/usr/bin/env node
// Builds the zoomable legality map: Natural Earth 1:50m countries (public domain, via the world-atlas package),
// simplified and projected once into a 1000-unit-wide frame. Writes public/maps/world.json, which the
// substance page fetches when its Legality tab is opened. Run with `npm run build:legality-map`.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { presimplify, simplify, quantile } from 'topojson-simplify';
import { geoNaturalEarth1, geoPath } from 'd3-geo';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const outFile = path.join(root, 'public', 'maps', 'world.json');
// The small name/code list the country setting uses (onboarding and More), without the shapes.
const namesFile = path.join(root, 'src', 'generated', 'countries.json');

// Natural Earth shortens some names; use the full names dose.wiki and people use.
const RENAME = {
	'United States of America': 'United States',
	Czechia: 'Czech Republic',
	'Cabo Verde': 'Cape Verde',
	'Dominican Rep.': 'Dominican Republic',
	'São Tomé and Principe': 'Sao Tome and Principe',
	'Marshall Is.': 'Marshall Islands',
	'N. Mariana Is.': 'Northern Mariana Islands',
	'U.S. Virgin Is.': 'U.S. Virgin Islands',
	'British Virgin Is.': 'British Virgin Islands',
	'S. Geo. and the Is.': 'South Georgia and the South Sandwich Islands',
	'Br. Indian Ocean Ter.': 'British Indian Ocean Territory',
	'Pitcairn Is.': 'Pitcairn Islands',
	'Falkland Is.': 'Falkland Islands',
	'Cayman Is.': 'Cayman Islands',
	'Turks and Caicos Is.': 'Turks and Caicos Islands',
	eSwatini: 'Eswatini',
	'S. Sudan': 'South Sudan',
	'Solomon Is.': 'Solomon Islands',
	'St. Vin. and Gren.': 'Saint Vincent and the Grenadines',
	'St. Kitts and Nevis': 'Saint Kitts and Nevis',
	'Cook Is.': 'Cook Islands',
	'W. Sahara': 'Western Sahara',
	Macedonia: 'North Macedonia',
	'St. Pierre and Miquelon': 'Saint Pierre and Miquelon',
	'Wallis and Futuna Is.': 'Wallis and Futuna',
	'Fr. Polynesia': 'French Polynesia',
	'Fr. S. Antarctic Lands': 'French Southern Territories',
	'Eq. Guinea': 'Equatorial Guinea',
	'Faeroe Is.': 'Faroe Islands',
	'N. Cyprus': 'Northern Cyprus',
	"Côte d'Ivoire": 'Ivory Coast',
	'Dem. Rep. Congo': 'Democratic Republic of the Congo',
	'Central African Rep.': 'Central African Republic',
	'Bosnia and Herz.': 'Bosnia and Herzegovina',
	'Indian Ocean Ter.': 'Australian Indian Ocean Territories',
	'Heard I. and McDonald Is.': 'Heard Island and McDonald Islands',
	'Ashmore and Cartier Is.': 'Ashmore and Cartier Islands',
	'Antigua and Barb.': 'Antigua and Barbuda',
};
// Countries whose overseas parts would frame far too wide: frame the mainland (lon/lat box) instead.
const MAINLAND = {
	France: [[-5, 42], [8.5, 51.2]],
	Netherlands: [[3.3, 50.7], [7.3, 53.6]],
	Norway: [[4.5, 57.9], [31, 71.2]],
	'United States': [[-125, 24.5], [-66.9, 49.4]],
	Denmark: [[8, 54.5], [12.7, 57.8]],
	Portugal: [[-9.6, 36.9], [-6.1, 42.2]],
	Spain: [[-9.4, 36], [3.4, 43.8]],
	Chile: [[-75.7, -55.9], [-66.4, -17.5]],
	Russia: [[27, 41], [180, 77]],
	'New Zealand': [[166, -47.5], [178.6, -34.3]],
	Ecuador: [[-81, -5], [-75.2, 1.5]],
};

// ISO 3166 alpha-2 codes, matched by English name; these few are named differently.
const CODE_BY_NAME = {
	Åland: 'AX', 'Czech Republic': 'CZ', Congo: 'CG', 'Democratic Republic of the Congo': 'CD', 'Hong Kong': 'HK',
	'Ivory Coast': 'CI', Macao: 'MO', Myanmar: 'MM', Palestine: 'PS', 'Saint Helena': 'SH', 'Saint Kitts and Nevis': 'KN',
	'Saint Lucia': 'LC', 'Saint Pierre and Miquelon': 'PM', 'Saint Vincent and the Grenadines': 'VC',
	'South Georgia and the South Sandwich Islands': 'GS', Vatican: 'VA', 'Heard Island and McDonald Islands': 'HM',
};
const normName = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]/g, '');
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
// Old codes Intl still names (East Germany as "Germany", SU as "Russia"…); never use them.
const RETIRED = new Set(['AN', 'BU', 'CS', 'DD', 'DY', 'FX', 'HV', 'NH', 'RH', 'SU', 'TP', 'UK', 'VD', 'YD', 'YU', 'ZR']);
const codeByNorm = new Map();
for (let a = 65; a < 91; a += 1) for (let b = 65; b < 91; b += 1) {
	const code = String.fromCharCode(a, b);
	let name;
	try { name = regionNames.of(code); } catch { continue; }
	if (name && name !== code && !RETIRED.has(code) && !codeByNorm.has(normName(name))) codeByNorm.set(normName(name), code);
}

let topo = JSON.parse(await fs.readFile(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
topo = presimplify(topo);
// Keep the most significant 10% of points: detailed enough to zoom into, small enough to load fast.
topo = simplify(topo, quantile(topo, 0.1));
const all = feature(topo, topo.objects.countries).features.filter((f) => f.properties.name !== 'Antarctica');
const W = 1000;
const projection = geoNaturalEarth1().fitWidth(W, { type: 'FeatureCollection', features: all });
const toPath = geoPath(projection);
const H = Math.ceil(toPath.bounds({ type: 'FeatureCollection', features: all })[1][1]);
const r1 = (v) => Math.round(v * 10) / 10;
const round = (d) => d.replace(/-?\d+\.\d+/g, (n) => String(r1(parseFloat(n))));

const countries = [];
for (const f of all) {
	const d = toPath(f);
	if (!d) continue;
	const name = RENAME[f.properties.name] || f.properties.name;
	let box = toPath.bounds(f).flat();
	if (MAINLAND[name]) {
		const [[w, s], [e, n]] = MAINLAND[name];
		const [x0, y1] = projection([w, s]);
		const [x1, y0] = projection([e, n]);
		box = [x0, y0, x1, y1];
	}
	const code = CODE_BY_NAME[name] || codeByNorm.get(normName(name)) || '';
	countries.push({ n: name, c: code, d: round(d), b: box.map(r1) });
}
countries.sort((a, b) => a.n.localeCompare(b.n));
await fs.mkdir(path.dirname(outFile), { recursive: true });
await fs.writeFile(outFile, JSON.stringify({ source: 'Natural Earth 1:50m (public domain) via world-atlas', w: W, h: H, countries }));
// Places without a map shape that people can still live in or pick.
const names = countries.filter((c) => c.c).map((c) => ({ c: c.c, n: c.n }));
for (const [c, n] of [['SG', 'Singapore'], ['MT', 'Malta'], ['MU', 'Mauritius'], ['BH', 'Bahrain'], ['MV', 'Maldives'], ['GI', 'Gibraltar'], ['MC', 'Monaco'], ['SM', 'San Marino'], ['LI', 'Liechtenstein'], ['AD', 'Andorra']]) {
	if (!names.some((x) => x.c === c)) names.push({ c, n });
}
names.sort((a, b) => a.n.localeCompare(b.n));
await fs.writeFile(namesFile, JSON.stringify(names));
console.log(`[build-legality-map] ${countries.length} countries, ${(JSON.stringify(countries).length / 1024).toFixed(0)} KB -> ${path.relative(root, outFile)}`);
