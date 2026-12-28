import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compareReading, readPatch, readReaction, referenceError, sharedReferences, reagentIndex } from '../src/lib/reagent-photo.mjs';
import { classifyColour, scales } from '../src/lib/reagent-calibration.mjs';

const solid = (...rgb) => ({rgb, spread:0});
const white = solid(235,235,235);
const reading = (reagent,family) => ({reagent,family});

test('spot selection ignores sparse reflections but rejects mixed patches and transparency', () => {
	const data = new Uint8ClampedArray(21*21*4);
	const raw = {data,width:21,height:21};
	const sample = () => readPatch(raw,10,10,6);
	assert.equal(sample(), null);
	for (let i=0; i<data.length; i+=4) data.set([80,36,140,255],i);
	data.set([255,255,255,255],(10*21+10)*4);
	assert.deepEqual(sample().rgb, [80,36,140]);
	assert.equal(readReaction(white,sample()).family,'purple');
	assert.equal(readPatch(raw,0,0,6),null);
	for (let i=0; i<10*21*4; i+=4) data.set([242,211,57,255],i);
	assert.ok(readReaction(white,sample()).error);
	assert.ok(referenceError(sample()));
});

test('reference adjustment preserves broad colour families under a modest lighting tint', () => {
	const warm = solid(242,219,192);
	for (const [family,rgb] of Object.entries({
		blue:[23,59,122], purple:[114,79,163], green:[75,155,104], yellow:[225,195,67],
		orange:[215,119,50], red:[201,76,76], pink:[212,119,166], brown:[138,90,59], black:[32,32,32],
	})) {
		const tinted = rgb.map((v,i)=>Math.round(v*warm.rgb[i]/255));
		assert.equal(readReaction(warm,solid(...tinted)).family,family);
	}
});

test('grains of the same colour survive brightness variation, mixed hues do not', () => {
	const spot = (light,dark) => {
		const data = new Uint8ClampedArray(13*13*4);
		for (let i=0; i<169; i++) data.set([...(i%3 ? light : dark),255],4*i);
		const patch = readPatch({width:13,height:13,data},6,6,6);
		assert.ok(patch.spread > 55);
		return readReaction(white,patch);
	};
	assert.equal(spot([82,170,60],[28,78,27]).family,'green');
	assert.ok(spot([82,170,60],[107,45,165]).error);
	assert.ok(spot([218,130,44],[92,57,18]).error);
});

test('a dark printed edge can be ignored only when smooth white pixels dominate', () => {
	const pixels = n => Array.from({length:100},(_,i) => i<n ? [204,212,219] : [0,2,3]);
	const ref = n => ({rgb:[196,204,209],spread:218,pixels:pixels(n)});
	assert.equal(referenceError(ref(65)),'');
	assert.equal(readReaction(ref(65),solid(44,107,181)).family,'blue');
	assert.ok(referenceError(ref(45)));
});

test('dim references require strong stable colours and near-black tints are withheld', () => {
	const dim = solid(95,96,89);
	assert.equal(readReaction(dim,solid(30,54,110)).family,'blue');
	assert.equal(readReaction(solid(99,101,91),solid(55,69,45)).family,'green');
	assert.ok(readReaction(dim,solid(85,77,69)).error);
	assert.ok(readReaction(solid(144,170,161),solid(18,8,7)).error);
});

test('uncertain pale tints can show a swatch without supplying a reference colour', () => {
	for (const [tile,drop] of [
		[[192,185,166],[171,137,144]], [[178,174,171],[143,123,133]],
		[[196,206,227],[168,165,134]],
	]) {
		const result = readReaction(solid(...tile),solid(...drop));
		assert.ok(result.error);
		assert.equal(result.rgb.length,3);
		assert.equal(result.family,undefined);
	}
});

test('shadows in a blue patch do not override evidence of a conflicting hue', () => {
	const pixels = Array.from({length:100},(_,i) =>
		i<32 ? [4,5,7] : i<96 ? [20,85,155] : [138,138,138]);
	const spot = {pixels,rgb:[20,85,155],spread:145};
	assert.equal(readReaction(white,spot).family,'blue');
	pixels.fill([200,90,30],70);
	assert.ok(readReaction(white,spot).error);
});

test('a consistent centre can recover a tiny spot, never a conflicting outer colour', () => {
	const data = new Uint8ClampedArray(21*21*4);
	const tap = outside => {
		for (let x=0;x<21;x++) for (let y=0;y<21;y++) {
			const color = Math.hypot(x-10,y-10) <= 8 ? [75,155,104] : outside;
			data.set([...color,255],4*(21*y+x));
		}
		return readReaction(white,readPatch({width:21,height:21,data},10,10,10));
	};
	assert.equal(tap([225,225,225]).family,'green');
	assert.ok(tap([100,40,155]).error);
});

test('the colour model can abstain but never relabel, and counts a photo only once', () => {
	const point = [1,359,65,13];
	const other = group => [group,1,65,13,'red'];
	const samePlate = [other(1),other(2),other(2)];
	assert.equal(classifyColour(point,'pink',samePlate,scales),'pink');
	const independent = [...samePlate,other(3)];
	assert.equal(classifyColour(point,'pink',independent,scales),'?');
	assert.equal(classifyColour(point,'red',independent,scales),'red');
});

test('unreadable conditions do not produce a colour or a negative test', () => {
	for (const bad of [null,solid(80,90,80),solid(254,180,185),solid(210,160,50),solid(255,255,255)]) assert.ok(referenceError(bad));
	for (const bad of [null,solid(1,1,1),solid(221,220,218),solid(125,124,122),solid(0,200,200),solid(22,21,30)]) {
		assert.ok(readReaction(white,bad).error);
		assert.equal(readReaction(white,bad).family,undefined);
	}
});

test('references require the selected reagent and a positive description for each colour, including alternate reports', () => {
	const first = reading('A','purple'), second = reading('B','blue');
	const entry = {title:'Example',slug:'example',tests:[['A','orange > violet',true],['B','no blue change',false]]};
	const both = {title:'Both',slug:'both',tests:[...entry.tests,['B','dark blue',true]]};
	const missing = {title:'Missing',slug:'missing',tests:[['A','purple',true]]};
	assert.match(compareReading(entry,first).note,/stage 2/);
	assert.equal(compareReading(entry,second).mentioned,false);
	assert.equal(compareReading(entry,reading('C','purple')).mentioned,false);
	assert.match(compareReading(both,second).text,/no blue change.*dark blue/);
	const index = [entry,missing,both];
	assert.deepEqual(sharedReferences(index,'example',[first]),[both,missing]);
	assert.deepEqual(sharedReferences(index,'example',[first,second]),[both]);
	assert.deepEqual(sharedReferences(index,'both',[first,second]),[]);
	assert.deepEqual(sharedReferences(index,'example',[]),[]);
});

test('bundled and refreshed reference formats use the same local comparison', async () => {
	const data = JSON.parse(await readFile(new URL('../public/psychonautwiki-substances.json',import.meta.url)));
	const fresh = Object.values(data.entries);
	const index = reagentIndex(fresh);
	assert.ok(index.length>100);
	const page = fresh.find(entry => entry.pwSlug==='mdma');
	const expected = index.find(entry => entry.slug==='mdma');
	assert.deepEqual(reagentIndex([{name:page.title,slug:page.pwSlug,reagents:page.reagents}]),[expected]);
	assert.equal(compareReading(expected,reading('Marquis','purple')).mentioned,true);
	assert.equal(compareReading(expected,reading('Marquis','black')).mentioned,true);
	assert.equal(compareReading(expected,reading('Robadope','pink')).mentioned,false);
});
