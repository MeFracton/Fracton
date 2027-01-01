// Build immutable, calendar-grouped downloads from public, persisted samples only.
// This process never accepts user images or runs visual searches.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { sampleShareCode } from '../src/lib/live-sample-utils.mjs';
import { pillPhotoFiles } from '../src/lib/pill-reference.mjs';
import { PILL_DESIGN_CODES, UNCLEAR_PILLS } from '../src/lib/pill-design-codes.mjs';
import { LOOKS_VERSION } from '../src/lib/pill-looks.mjs';
import { logoOf } from '../src/lib/pill-names.mjs';
import { describe, SIZE, packVector, unpack } from '../src/lib/pill-vision.mjs';
import { NAMING_RULE, nameNewPills } from './pill-naming.mjs';
import { sortNewPills } from './pill-sorting.mjs';
import { readTone } from './pill-tone.mjs';
import { readSampleStore, LIVE_SAMPLE_PUBLIC_IMAGE_DIRECTORY, LIVE_SAMPLE_STORE_DIRECTORY } from './live-sample-storage.mjs';

export const directory = join(LIVE_SAMPLE_STORE_DIRECTORY, 'pill-index');
const hash = data => createHash('sha256').update(data).digest('hex');
const atomicWrite = async (path, data) => {
	const temp = path + '.tmp-' + process.pid;
	await writeFile(temp, data);
	await rename(temp, path);
};

function reference(r) {
	const files = pillPhotoFiles(r);
	if (!files.length) return;
	return {
		id: sampleShareCode(r.id), title: r.title || 'Tablet', date: r.date, place: r.location, source: r.sourceLabel,
		files, split: r.imageLayout === 'side-by-side', revision: r.contentHash,
	};
}

async function makeEntry(record, images) {
	const { files, split, revision, ...meta } = record;
	const views = [], tones = [];
	let missing = false;
	for (const file of files) {
		try {
			const image = sharp(join(images, file), { limitInputPixels: 40000000 }).rotate().flatten({ background: 'white' });
			const { data, info } = await image.resize(SIZE * (split ? 2 : 1), SIZE, { fit: 'inside' })
				.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
			const halves = split && info.width > info.height * 1.55 ? 2 : 1;
			for (let side = 0; side < halves; side++) {
				const width = Math.floor(info.width / halves), height = info.height;
				const pixels = halves === 1 ? data : await sharp(data, {raw: info})
					.extract({left:side*width,top:0,width,height}).raw().toBuffer();
				const face = describe(pixels, width, height);
				if (!face) continue;
				views.push({vector:packVector(face.vector), file});
				const tone = readTone(pixels, width, height, face);
				if (tone) tones.push(tone);
				if (views.length === 2) break;
			}
		} catch (error) {
			if (error.message.includes('missing') || error.code === 'ENOENT') missing = true;
			else console.warn('[pill photos] Skipping unreadable public photo', file, error.message);
		}
		if (views.length === 2) break;
	}
	return { meta, views, tones, missing };
}

// Each pack starts with a little endian JSON length and the public metadata.
// The remaining bytes are visual fingerprints. The images stay on the server.
async function pack(group, images) {
	const entries = [];
	for (let pos = 0; pos < group.length; pos += 5) {
		entries.push(...await Promise.all(group.slice(pos, pos+5).map(r => makeEntry(r, images))));
	}
	const parts = [], rows = [];
	for (const {meta, views} of entries) {
		if (!views.length) continue;
		rows.push({...meta, files:views.map(v => v.file)});
		for (const view of views) parts.push(view.vector);
	}
	const header = Buffer.from(JSON.stringify(rows));
	const size = Buffer.alloc(4);
	size.writeUInt32LE(header.length);
	return {
		bytes: Buffer.concat([size,header,...parts]), count:rows.length, missing:entries.filter(e => e.missing).length,
		tones: Object.fromEntries(entries.filter(e => e.tones.length).map(e => [e.meta.id, e.tones])),
	};
}

const sortedByPerson = new Map(Object.values(PILL_DESIGN_CODES).flatMap(designs => designs.flatMap(([,codes],index) => codes.split(' ').map(code => [code,index+1]))));

// Which design of its name each photo is, so the photo search can tell "Louis Vuitton 1" and "Louis Vuitton 2" apart.
function designsOf(entries, numbers) {
	const designs = {};
	for (const {id} of entries) {
		const number = sortedByPerson.get(id) || numbers[id];
		if (number) (designs[number] ||= []).push(id);
	}
	return Object.fromEntries(Object.entries(designs).map(([number,ids]) => [number,ids.join(' ')]));
}

// Pills with a photo that no design of their name clearly fits: maybe a new design for pill-design-codes.mjs.
function reportUnsorted(entries, numbers, names) {
	const unsorted = new Map(), unclear = new Set(UNCLEAR_PILLS.split(' '));
	for (const {id,title} of entries) {
		const slug = sortedByPerson.has(id) || unclear.has(id) || numbers[id] ? '' : logoOf(id,title,names[id])?.slug;
		if (slug && Object.hasOwn(PILL_DESIGN_CODES,slug)) unsorted.set(slug,[...(unsorted.get(slug) || []),id]);
	}
	if (unsorted.size) console.log('[pill photos] Not sorted into a design yet:',[...unsorted].map(([slug,ids]) => slug+' ('+ids.join(' ')+')').join(', '));
}

export async function buildLibrary(store, out = directory, images = process.env.LIVE_SAMPLES_IMAGE_DIR || LIVE_SAMPLE_PUBLIC_IMAGE_DIRECTORY) {
	await mkdir(out,{recursive:true});
	const manifest = join(out,'manifest.json');
	const previous = await readFile(manifest, 'utf8').then(JSON.parse).catch(() => null);
	// The colours of the photos and the numbers of new pills, which the server adds to the samples.
	const looksPath = join(out,'looks.json');
	const known = await readFile(looksPath, 'utf8').then(JSON.parse).then(looks => looks.version === LOOKS_VERSION ? looks : null).catch(() => null);
	const tones = {};
	const groups = new Map();
	for (const record of store.records) {
		const entry = reference(record);
		if (!entry) continue;
		const period = /^\d{4}-\d{2}/.test(entry.date) && entry.date >= '2020' ? entry.date.slice(0,4)+'-'+Math.ceil(Number(entry.date.slice(5,7))/6) : 'older';
		if (!groups.has(period)) groups.set(period, []);
		groups.get(period).push(entry);
	}
	const parts = [];
	let count = 0, missing = 0, rebuilt = 0;
	for (const [period, group] of [...groups].sort(([a],[b]) => b.localeCompare(a))) {
		group.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
		// Re-extract outlines on the next sync when the background model changes.
		const key = hash('pill-index-v3:'+JSON.stringify(group));
		let part = known && previous?.parts.find(p => p.key === key && !p.missing);
		if (!part || (await stat(join(out,part.hash+'.bin')).catch(()=>null))?.size !== part.bytes) {
			const data = await pack(group,images);
			part = { key, hash:hash(data.bytes), bytes:data.bytes.length, count:data.count, missing:data.missing };
			await atomicWrite(join(out,part.hash+'.bin'),data.bytes);
			Object.assign(tones, data.tones);
			console.log('[pill photos]',period,part.count,'indexed,',part.missing,'with missing images');
			rebuilt++;
		} else for (const {id} of group) if (known.tones[id]) tones[id] = known.tones[id];
		parts.push(part);
		count += part.count;
		missing += part.missing;
	}
	if (!count || (missing && previous && count < previous.count * .9)) throw Error('Photo library incomplete. Previous edition retained.');
	const entries = [];
	for (const part of parts) {
		const bytes = await readFile(join(out,part.hash+'.bin'));
		entries.push(...unpack(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)));
	}
	// An empty name is a pill that was looked at without finding one, so the next time is quick.
	const names = nameNewPills(entries, known?.namingRule === NAMING_RULE ? known.names : {});
	const looks = { version:LOOKS_VERSION, asOf:store.generatedAt, tones, namingRule:NAMING_RULE, names, designs:sortNewPills(entries, names) };
	const named = Object.fromEntries(Object.entries(names).filter(([,name]) => name));
	const current = { version:1, asOf:store.generatedAt, count, parts, names:named, designs:designsOf(entries, looks.designs) };
	console.log('[pill photos]',Object.keys(named).length,'pills named by their photo');
	// A scheduled import can finish while the very first startup index is building.
	const published = await readFile(manifest, 'utf8').then(JSON.parse).catch(() => null);
	if (published?.asOf > current.asOf) return { count:published.count, superseded:true };
	await atomicWrite(looksPath, JSON.stringify(looks));
	await atomicWrite(manifest, JSON.stringify(current));
	reportUnsorted(entries, looks.designs, names);
	// Keep old versions for in-flight downloads during a sync.
	const active = new Set(parts.map(p=>p.hash+'.bin'));
	for (const name of await readdir(out)) {
		if (!/^[a-f0-9]{64}\.bin$/.test(name) || active.has(name)) continue;
		const path = join(out,name);
		if ((await stat(path)).mtimeMs < Date.now()-7*86400000) await unlink(path).catch(()=>{});
	}
	return { count, rebuilt, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	console.log(await buildLibrary(await readSampleStore()));
}
