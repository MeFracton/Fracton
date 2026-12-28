import assert from 'node:assert/strict';
import test from 'node:test';
import { journalStore } from '../src/lib/journal/store.ts';
import { journalSync } from '../src/lib/sync/journal-sync.ts';

const setup = (t) => {
	const items = new Map();
	globalThis.localStorage = {
		getItem: key => items.get(key) ?? null,
		setItem: (key, value) => items.set(key, value),
		removeItem: key => items.delete(key),
	};
	items.set(journalStore.key, JSON.stringify({ experiences: [{ id: 'one', name: 'Before', entries: [{ id: 'first', notes: 'old' }] }] }));
	t.after(() => {
		journalStore.invalidate();
		delete globalThis.localStorage;
		delete globalThis.indexedDB;
		delete globalThis.window;
	});
	return items;
};

test('a failed save clears even an in-place edit to the journal cache', async t => {
	const items = setup(t);
	const doc = journalStore.read();
	doc.experiences[0].name = 'After';
	globalThis.localStorage.setItem = () => { throw new Error('device full'); };
	assert.equal(await journalStore.writeDurably(doc), false);
	assert.equal(journalStore.read().experiences[0].name, 'Before');
	assert.equal(JSON.parse(items.get(journalStore.key)).experiences[0].name, 'Before');
});

const editLocal = async () => {
	const doc = structuredClone(journalStore.read());
	doc.experiences[0].entries[0].notes = 'edited';
	doc.experiences[0].entries.push({ id: 'second', notes: 'added' });
	assert.equal(await journalStore.writeDurably(doc), true);
};
const checkLocal = () => assert.deepEqual(journalStore.read().experiences[0].entries.map(e => e.notes), ['edited', 'added']);

test('failed close leaves the previous linked baseline intact and a retry keeps local edits', async t => {
	const items = setup(t);
	const db = new Map();
	const request = result => {
		const req = { result };
		queueMicrotask(() => req.onsuccess());
		return req;
	};
	const store = { get: key => request(db.get(key)), put: (v, k) => request(db.set(k, v)) };
	globalThis.indexedDB = { open: () => request({ close() {}, transaction: () => ({ objectStore: () => store }) }) };
	let contents = '';
	let fail = false;
	const handle = {
		name: 'test.fracton',
		getFile: async () => new File([contents], 'test.fracton'),
		createWritable: async () => {
			let pending;
			return {
				write: async text => { pending = text; },
				close: async () => { if (fail) throw new Error('disk full'); contents = pending; },
				abort: async () => {},
			};
		},
	};
	globalThis.window = Object.assign(new EventTarget(), { showSaveFilePicker: async () => handle });
	await journalSync.pickFile('new');
	await journalSync.finishLinking('test sync passphrase');
	assert.equal(journalSync.status().phase, 'idle', journalSync.status().message);
	const baseline = items.get('dosing.sync.v1');
	assert.equal('base' in JSON.parse(baseline), false);
	assert.ok(db.get('base') && typeof db.get('base') === 'object');
	const first = contents;
	await editLocal();
	fail = true;
	await journalSync.syncNow();
	assert.equal(journalSync.status().phase, 'error');
	assert.equal(items.get('dosing.sync.v1'), baseline);
	assert.equal(contents, first);
	fail = false;
	await journalSync.syncNow();
	assert.equal(journalSync.status().phase, 'idle');
	assert.notEqual(contents, first);
	checkLocal();
});

test('legacy sync baseline in localStorage migrates into IndexedDB on next sync without losing deletion history', async t => {
	const items = setup(t);
	const db = new Map();
	const request = result => {
		const req = { result };
		queueMicrotask(() => req.onsuccess());
		return req;
	};
	const store = { get: key => request(db.get(key)), put: (v, k) => request(db.set(k, v)) };
	globalThis.indexedDB = { open: () => request({ close() {}, transaction: () => ({ objectStore: () => store }) }) };
	let contents = '';
	const handle = {
		name: 'legacy.fracton',
		getFile: async () => new File([contents], 'legacy.fracton'),
		createWritable: async () => {
			let pending;
			return {
				write: async text => { pending = text; },
				close: async () => { contents = pending; },
				abort: async () => {},
			};
		},
	};
	globalThis.window = Object.assign(new EventTarget(), { showSaveFilePicker: async () => handle });

	await journalSync.pickFile('new');
	await journalSync.finishLinking('legacy migration pass');
	const savedBase = db.get('base');
	assert.ok(savedBase && typeof savedBase === 'object');

	// Simulate an existing user upgrading from a build that stored `base` in localStorage only.
	db.delete('base');
	const legacyState = { ...JSON.parse(items.get('dosing.sync.v1')), base: savedBase };
	items.set('dosing.sync.v1', JSON.stringify(legacyState));

	// Delete the single entry locally and sync; the migrated baseline must keep the deletion.
	const doc = structuredClone(journalStore.read());
	doc.experiences[0].entries = [];
	assert.equal(await journalStore.writeDurably(doc), true);

	await journalSync.syncNow();
	assert.equal(journalSync.status().phase, 'idle', journalSync.status().message);
	assert.equal(journalStore.read().experiences[0].entries.length, 0);
	assert.equal('base' in JSON.parse(items.get('dosing.sync.v1')), false);
	assert.ok(db.get('base') && typeof db.get('base') === 'object');
});

test('reopening the old manual file after cancelling a download does not undo new edits', async t => {
	setup(t);
	const passphrase = 'manual test passphrase';
	const first = await journalSync.syncManually(null, passphrase);
	const file = new File([first.blob], first.fileName);
	await editLocal();
	await journalSync.syncManually(file, passphrase);
	await journalSync.syncManually(file, passphrase);
	checkLocal();
});
