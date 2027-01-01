import { unpack } from '../pill-vision.mjs';

// This module only deals in public reference data. Neither the camera input,
// nor the crop, nor a query descriptor ever enters storage or a request.
const DB = 'fracton-pill-index-v1';
async function openCache() {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DB, 1);
		request.onupgradeneeded = () => request.result.createObjectStore('library');
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}
const cached = (db, key) => new Promise((resolve, reject) => {
	const request = db.transaction('library').objectStore('library').get(key);
	request.onsuccess = () => resolve(request.result);
	request.onerror = () => reject(request.error);
});

function publish(db, manifest, parts, previous) {
	return new Promise((resolve, reject) => {
		const tx = db.transaction('library', 'readwrite');
		const store = tx.objectStore('library');
		tx.oncomplete = resolve;
		tx.onabort = () => reject(tx.error);
		const active = new Set(manifest.parts.map(p => p.hash));
		for (const part of previous?.parts || []) if (!active.has(part.hash)) store.delete(part.hash);
		// Commit the entire edition atomically, retaining working data on failure.
		for (const [hash,buffer] of parts) store.put(buffer,hash);
		store.put(manifest,'manifest');
	});
}

async function download(url, signal) {
	const timeout = new AbortController();
	const cancel = () => timeout.abort();
	signal.addEventListener('abort',cancel,{once:true});
	const timer = setTimeout(cancel, url.includes('?') ? 30000 : 6500);
	try {
		const response = await fetch(url, { signal:timeout.signal, credentials:'omit', referrerPolicy:'no-referrer', cache:'no-store' });
		if (!response.ok) throw Error('Index unavailable');
		return await response.arrayBuffer();
	} finally {
		clearTimeout(timer);
		signal.removeEventListener('abort',cancel);
	}
}

export async function loadLibrary(apiBase, signal, progress) {
	const url = apiBase + '/api/live-samples/pill-index';
	const db = await openCache().catch(() => null);
	const previous = db && await cached(db,'manifest').catch(() => null);

	async function load(manifest, offline) {
		if (manifest?.version !== 1 || !manifest.count || !manifest.parts?.length) throw Error('Incompatible library');
		const records = [];
		// "Louis Vuitton 1" or "2": the designs of a name.
		const numbers = new Map(Object.entries(manifest.designs || {}).flatMap(([number,codes]) => codes.split(' ').map(code => [code,Number(number)])));
		// Logos read from the photo, of pills without a name.
		const logos = manifest.names || {};
		const updates = new Map();
		let next = 0;
		const readPart = async () => {
			while (next < manifest.parts.length) {
				if (signal.aborted) throw Error('Closed');
				const part = manifest.parts[next++];
				if (!/^[a-f0-9]{64}$/.test(part.hash)) throw Error('Invalid pack');
				let buffer = db && await cached(db,part.hash).catch(() => null);
				if (buffer?.byteLength !== part.bytes) {
					if (offline) throw Error('Incomplete library');
					buffer = await download(url+'?part='+part.hash,signal);
					if (buffer.byteLength !== part.bytes) throw Error('Incomplete pack');
					if (globalThis.crypto?.subtle) {
						const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));
						if (Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('') !== part.hash) throw Error('Corrupt pack');
					}
					updates.set(part.hash,buffer);
				}
				records.push(...unpack(buffer).map(record => ({...record, pillLogo:logos[record.id], pillNumber:numbers.get(record.id)})));
				progress(records.length,manifest.count);
			}
		};
		const jobs = await Promise.allSettled(Array.from({length:3},readPart));
		if (jobs.some(r=>r.status==='rejected') || records.length !== manifest.count) throw Error('Incomplete library');
		if (db && !offline) await publish(db,manifest,updates,previous).catch(()=>{});
		return { records, asOf:manifest.asOf, offline };
	}

	try {
		const manifest = JSON.parse(new TextDecoder().decode(await download(url,signal)));
		return await load(manifest,false);
	} catch (error) {
		if (signal.aborted || !previous) throw error;
		return await load(previous,true);
	} finally {
		db?.close();
	}
}
