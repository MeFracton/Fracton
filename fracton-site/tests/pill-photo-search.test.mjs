import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createLiveSamplesHandler } from '../scripts/live-samples-gateway.mjs';
import { buildLibrary } from '../scripts/pill-library.mjs';
import { describe, searchLibrary, similarSamples, unpack, PACKED_BYTES } from '../src/lib/pill-vision.mjs';

function swatch(angle = 0, colour = [205,83,104], offset = 0) {
	const rgba = Buffer.alloc(144*144*4);
	for (let i=0; i<144*144; i++) {
		const x = i%144 - 72 - offset, y = Math.floor(i/144) - 72;
		const a = x*Math.cos(angle) - y*Math.sin(angle);
		const b = y*Math.cos(angle) + x*Math.sin(angle);
		const inside = (a/47)**4 + (b/29)**4 < 1;
		const logo = Math.abs(b + a*.25) < 3 && a > -25 && a < 25;
		rgba.set(inside ? [...colour.map(c=>c-(logo?40:0)),255] : [15,16,19,255], i*4);
	}
	return rgba;
}

test('photo search rejects flat images and heavily clipped pills', () => {
	assert.equal(describe(new Uint8Array(144*144*4),144,144),null);
	assert.equal(describe(swatch(0,undefined,68),144,144),null);
});

function litTablet({ gradient = false, tilted = false, round = false } = {}) {
	const pixels = Buffer.alloc(144*144*4);
	for (let i=0; i<144*144; i++) {
		const x = i%144 - 72, y = Math.floor(i/144) - 72;
		const background = gradient ? Math.round(158+x*.8+y*.2) : 0;
		const u = tilted ? x*.82 : x;
		const inside = round ? x*x+y*y < 42**2
			: Math.abs(u) < (y < -12 ? 24 : 38) && Math.abs(y) < 52;
		const mark = Math.abs(u-y*.6) < 4 && Math.abs(y) < 23;
		const colour = tilted ? [121,158,121] : [105,178,71];
		pixels.set(inside ? [...colour.map(c=>c-(mark?38:0)),255] : [background,background,background,255],i*4);
	}
	return describe(pixels,144,144);
}

test('a gradient behind the tablet does not change the outline, colour or sampled markings', () => {
	const dark = litTablet(), uneven = litTablet({gradient:true});
	assert.deepEqual(uneven.vector,dark.vector);
	assert.ok(uneven.profile.every((radius,i)=>Math.abs(radius-dark.profile[i]) < 1));
});

test('black padding is ignored while the outline stays in image coordinates', () => {
	const pixels = swatch();
	for (let i=0; i<pixels.length; i+=4) if (pixels[i]===15) pixels.fill(230,i,i+3);
	const original = describe(pixels,144,144);
	const padded = describe(Buffer.concat([Buffer.alloc(144*16*4),pixels]),144,160);
	assert.deepEqual(padded.vector,original.vector);
	assert.equal(padded.y,original.y+16);
});

test('report search combines faces, excludes itself and uses names only for visual matches', () => {
	const front = {vector:litTablet().vector};
	const back = {vector:describe(swatch(),144,144).vector};
	const unrelated = {vector:describe(swatch(0,[40,55,218]),144,144).vector};
	const source = {id:'source',title:'Étoile Blue (MDMA)',views:[back,front]};
	const records = [
		source,
		{id:'other',title:'Circle',views:[back]},
		{id:'partial',title:'Etoile Star',views:[front]},
		{id:'same',title:'Etoile',views:[front,back]},
		{id:'unrelated',title:source.title,views:[unrelated]},
	];
	assert.deepEqual(similarSamples(records,source).map(m=>m.record.id),['same','partial','other']);
});

test('an angled, washed-out photo favours the matching silhouette over an exact colour match', () => {
	const candidates = [
		{id:'circle',views:[{vector:litTablet({round:true, tilted:true}).vector}]},
		{id:'shaped',views:[{vector:litTablet().vector}]},
	];
	const query = litTablet({gradient:true,tilted:true}).vector;
	assert.equal(searchLibrary(candidates,query)[0]?.record.id,'shaped');
});

test('photo search rotates and recentres, ranks both faces, filters and deduplicates reports', () => {
	const face = describe(swatch(),144,144).vector;
	const other = describe(swatch(.3,[70,180,216]),144,144).vector;
	const candidates = [
		{id:'a',title:'Logo',views:[{vector:other},{vector:face}]},
		{id:'b',title:'Blue',views:[{vector:other}]},
	];
	const query = describe(swatch(1.48,[195,80,100],9),144,144).vector;
	const found = searchLibrary(candidates,query);
	assert.equal(found[0].record.id,'a');
	assert.equal(found[0].side,1);
	assert.equal(found.length,1);
	assert.equal(searchLibrary(candidates,query,'blue').length,0);
	assert.equal(searchLibrary(candidates,query,'LOG').length,1);
});

test('Trimbos alerts with a two-face photo remain searchable when the form is missing', async t => {
	const dir = await mkdtemp(join(tmpdir(),'fracton-trimbos-'));
	t.after(()=>rm(dir,{recursive:true,force:true}));
	const out = join(dir,'index');
	await mkdir(join(dir,'trimbos'));
	const face = {input:swatch(),raw:{width:144,height:144,channels:4}};
	await sharp({create:{width:288,height:144,channels:4,background:'black'}})
		.composite([{...face,left:0,top:0},{...face,left:144,top:0}])
		.png().toFile(join(dir,'trimbos','both.png'));
	const alert = {id:'a',sourceId:'trimbos',title:'Example',form:'',imageType:'photo',
		imageLocalPath:'/live-samples/images/trimbos/both.png',imageLayout:'side-by-side'};
	const records = [alert,{...alert,id:'b',form:'powder'},{...alert,id:'c',imageLayout:''}];
	assert.equal((await buildLibrary({records},out,dir)).count,1);
	const {parts} = JSON.parse(await readFile(join(out,'manifest.json'),'utf8'));
	const bytes = await readFile(join(out,parts[0].hash+'.bin'));
	const [entry] = unpack(new Uint8Array(bytes).buffer);
	assert.equal(entry.views.length,2);
});

test('public index has no image payload and only replaces changed periods after a sync', async t => {
	const dir = await mkdtemp(join(tmpdir(),'fracton-photo-index-'));
	t.after(()=>rm(dir,{recursive:true,force:true}));
	const out=join(dir,'index');
	await mkdir(join(dir,'test'));
	await sharp(swatch(),{raw:{width:144,height:144,channels:4}}).png().toFile(join(dir,'test','face.png'));
	const entry = {id:'sample1',title:'Example',form:'tablet',imageType:'photo',
		imageLocalPath:'/live-samples/images/test/face.png', date:'2024-01-05'};
	const records = [entry,{...entry,id:'sample2',date:'2025-11-15'},
		{...entry,id:'structure',imageType:'chemical-structure'},{...entry,id:'powder',form:'powder'},
		{...entry,id:'aggregate',statisticsOnly:true}];
	const load = async () => JSON.parse(await readFile(join(out,'manifest.json'),'utf8'));
	const generate = () => buildLibrary({records,generatedAt:'2026-01-01'},out,dir);
	assert.equal((await generate()).count,2);
	const initial = await load();
	assert.equal((await generate()).rebuilt,0);
	records.push({...entry,id:'sample3',date:'2025-12-01',form:'pills (MDMA)'});
	assert.equal((await generate()).rebuilt,1);
	const latest = await load();
	assert.equal(latest.count,3);
	assert.equal(latest.parts[1].hash,initial.parts[1].hash);
	assert.notEqual(latest.parts[0].hash,initial.parts[0].hash);
	const data = await readFile(join(out,latest.parts[0].hash+'.bin'));
	assert.equal(data.length, 4 + data.readUInt32LE(0) + 2*PACKED_BYTES);
	const bytes = new Uint8Array(data);
	assert.equal(unpack(bytes.buffer).length,2);
	assert.throws(()=>unpack(bytes.slice(0,-2).buffer));
	await assert.rejects(buildLibrary({records:[]},out,dir));
	assert.deepEqual(await load(),latest);
});

test('the public photo index endpoint rejects uploads and invalid part names', async () => {
	const handler=createLiveSamplesHandler();
	for (const [method,suffix,status] of [['POST','',405],['GET','?part=unknown',400]]) {
		const response={setHeader(){}, end(){}};
		await handler({method,headers:{},url:'/api/live-samples/pill-index'+suffix},response);
		assert.equal(response.statusCode,status);
	}
});
