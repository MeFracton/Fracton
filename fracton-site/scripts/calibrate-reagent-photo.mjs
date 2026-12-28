// Run from fracton-site with node scripts/calibrate-reagent-photo.mjs.
// This is an offline fit on visually annotated public photos, with no user
// data or downloads. URLs in the CSV are for provenance only.
//
// Coordinates refer to the image centred and scaled to fit 300 x 228.
// The sampling canvas uses the original image, longest side capped at
// 1800 px, and the default 1.8% spot radius. '?' = ambiguous, '-' = neutral.
// 'original' predates calibration. 'previous' is the first trained version.
// 'dev', 'hold', 'fresh' and 'external' were reviewed during development.
// 'reserve' was held back for the first expanded fit. All subsequent
// comparisons are retrospective. Optional retries used Small spot (0.9%)
// and are never substituted into single-tap results. A blank refined result
// means the original image was unavailable for replay.
// Sources are public gallery images or DOI#encoded-path-in-archive.
// Labels describe visible colours only, with no verified chemical identity.
import { readFileSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert';
import { classifyColour, examples as bundled, scales as settings } from '../src/lib/reagent-calibration.mjs';

const file = new URL('./reagent-photo-evaluation.csv',import.meta.url);
const [header,...lines] = readFileSync(file,'utf8').trim().split(/\r?\n/);
const keys = header.split(',');
const rows = lines.map(line => {
	const fields = line.split(',');
	if (fields.length !== keys.length) throw Error('Expected unquoted fields with no commas.');
	return Object.fromEntries(keys.map((key,i) => [key,fields[i]]));
});

// Features are the actual patch used by the reader, before the uncertainty
// check. No photo URLs, coordinates or chemical names ship in JS.
const train = rows.filter(r => ['dev','external'].includes(r.split) && r.trainPrior);
const examples = train.map(r => [+r.group,+r.trainH,+r.trainL,+r.trainC,r.label]);
const prior = train.map(r => r.trainPrior);
const trainingGroups = new Set(train.map(r => r.group));
if (rows.some(r => r.split === 'reserve' && trainingGroups.has(r.group))) throw Error('Reserved group in training');
if (process.argv.includes('--print-examples')) {
	console.log(examples.map(row => '\t'+JSON.stringify(row)+',').join('\n'));
}

function evaluate(scales) {
	let correct = 0, wrong = 0, ambiguousCalls = 0, abstained = 0;
	examples.forEach((point,i) => {
		// Passing the group number with the observation excludes all of
		// that group's readings from the neighbours for this fold.
		const predicted = scales ? classifyColour(point,prior[i],examples,scales) : prior[i];
		const label = point[4];
		if (label === '?') ambiguousCalls += Number(predicted !== '?');
		else if (label === predicted) correct++;
		else if (predicted === '?') abstained++;
		else wrong++;
	});
	// Penalise a wrong colour more heavily than leaving the spot unread.
	const score = correct - 3*wrong - .6*ambiguousCalls;
	return {scales,correct,wrong,ambiguousCalls,abstained,score};
}

// Quantised OKLCH patches from the warm lighting regression in reagent-photo.test.mjs.
// Keep only fits that recognise each of the clear synthetic colours.
const controls = [
	[260,37,12,'blue'], [300,51,13,'purple'], [155,63,11,'green'], [95,82,14,'yellow'],
	[52,67,14,'orange'], [23,59,16,'red'], [349,69,13,'pink'], [52,52,8,'brown'],
];
const grid = [];
for (const h of [6,8,9,10,11,12]) for (const l of [6,8,10,12,14,16]) {
	for (const c of [3,4,5,6,7,8]) for (const min of [1.1,1.25,1.5,1.75,2]) {
		const scales = [h,l,c,min];
		if (controls.every(([H,L,C,label]) => classifyColour([null,H,L,C],label,examples,scales) === label)) {
			grid.push(evaluate(scales));
		}
	}
}
const best = grid.sort((a,b)=>b.score-a.score)[0];
console.log('Training patches, rules only',evaluate(null));
console.log('Best group cross-validation',best);
deepStrictEqual(examples,bundled);
deepStrictEqual(best.scales,settings);

// Summarise the saved whole-reader comparison, including unreadable spots.
// Excluding each group at prediction time prevents counting self-matches.
function summary(set,key) {
	const named = set.filter(r => !['?','-'].includes(r.label));
	const correct = named.filter(r => r[key] === r.label).length;
	const unread = named.filter(r => r[key] === 'unread').length;
	const calls = label => set.filter(r => r.label === label && r[key] !== 'unread').length;
	return {key,correct,wrong:named.length-correct-unread,unread,neutralCalls:calls('-'),ambiguousCalls:calls('?')};
}
for (const [name,set] of Object.entries({
	previous:rows.filter(r => r.original),
	external:rows.filter(r => r.split === 'external'),
	reserve:rows.filter(r => r.split === 'reserve'),
})) {
	console.log(name,new Set(set.map(r => r.photo)).size,'photos,',set.length,'spots');
	console.table(['previous','updatedRules','updatedWithGroupExcluded'].map(key => summary(set,key)));
}
console.log('Separate manual retries',summary(rows.filter(r => r.retrySmallSpot),'retrySmallSpot'));
const replay = rows.filter(r => r.refinedWithGroupExcluded);
for (const set of [replay.filter(r => r.original),replay]) {
	console.log('Paired replay',new Set(set.map(r => r.photo)).size,'photos,',set.length,'spots');
	console.table(['updatedWithGroupExcluded','refinedWithGroupExcluded'].map(key => summary(set,key)));
}
