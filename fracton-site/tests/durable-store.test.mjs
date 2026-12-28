import assert from 'node:assert/strict';
import test from 'node:test';
import { readDurableJson, removeDurableValue, writeDurableJson } from '../src/lib/storage/durable-store.ts';
import { buildNotificationTitle } from '../src/lib/notifications/notifications.ts';

class MemoryStorage {
	values = new Map();
	getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
	setItem(key, value) { this.values.set(String(key), String(value)); }
	removeItem(key) { this.values.delete(String(key)); }
}

test('durable-store prefers a newer localStorage fallback over stale IndexedDB data and heals IndexedDB', async (t) => {
	const local = new MemoryStorage();
	const stores = new Map();
	let failIdbWrites = false;

	const fakeIndexedDB = {
		open: () => {
			const req = {};
			queueMicrotask(() => {
				const db = {
					objectStoreNames: { contains: (name) => stores.has(name) },
					createObjectStore: (name) => { if (!stores.has(name)) stores.set(name, new Map()); },
					close() {},
					transaction: (storeName) => {
						const map = stores.get(storeName) ?? new Map();
						stores.set(storeName, map);
						const tx = {};
						tx.objectStore = () => ({
							get: (key) => {
								const r = { result: map.get(key) };
								queueMicrotask(() => { r.onsuccess?.(); tx.oncomplete?.(); });
								return r;
							},
							put: (value, key) => {
								const r = {};
								queueMicrotask(() => {
									if (failIdbWrites) {
										tx.error = new Error('transient idb failure');
										r.error = tx.error;
										r.onerror?.();
										tx.onerror?.();
										return;
									}
									map.set(key, structuredClone(value));
									r.onsuccess?.();
									tx.oncomplete?.();
								});
								return r;
							},
							delete: (key) => {
								const r = {};
								queueMicrotask(() => {
									map.delete(key);
									r.onsuccess?.();
									tx.oncomplete?.();
								});
								return r;
							},
						});
						return tx;
					},
				};
				req.result = db;
				req.onupgradeneeded?.();
				req.onsuccess?.();
			});
			return req;
		},
	};

	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
	Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: fakeIndexedDB });
	t.after(() => {
		delete globalThis.localStorage;
		delete globalThis.indexedDB;
	});

	const key = 'dosely.pw.snapshot.test';
	assert.deepEqual(await writeDurableJson(key, { version: 1 }), { backend: 'indexeddb' });
	assert.equal(local.getItem(key), null);

	// Transient IndexedDB write failure falls back to localStorage with a freshness marker.
	failIdbWrites = true;
	assert.deepEqual(await writeDurableJson(key, { version: 2 }), { backend: 'localStorage' });
	assert.ok(local.getItem(key));
	assert.ok(local.getItem(`${key}.__fallbackAt`));

	// Once IndexedDB recovers, readDurableJson returns version 2, heals IndexedDB, and cleans up localStorage.
	failIdbWrites = false;
	assert.deepEqual(await readDurableJson(key), { version: 2 });
	assert.equal(local.getItem(key), null);
	assert.equal(local.getItem(`${key}.__fallbackAt`), null);
	assert.deepEqual(await readDurableJson(key), { version: 2 });

	// Removing cleans up both IndexedDB and any localStorage fallback + marker.
	failIdbWrites = true;
	await writeDurableJson(key, { version: 3 });
	failIdbWrites = false;
	await removeDurableValue(key);
	assert.equal(local.getItem(key), null);
	assert.equal(local.getItem(`${key}.__fallbackAt`), null);
	assert.equal(await readDurableJson(key), null);
});

test('notification titles obey vault metadata when the vault blob lives in IndexedDB', (t) => {
	const local = new MemoryStorage();
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
	t.after(() => {
		delete globalThis.localStorage;
	});

	// Plaintext rich-titles preference was previously enabled, then user migrated vault to IndexedDB.
	local.setItem('dosing.notifications.richTitles.v1', 'true');
	local.setItem('dosing.journal.vault.present', '1');
	local.setItem('dosing.vault.meta', JSON.stringify({ mode: 'cold-start', createdAt: 1, notifRichTitles: false }));

	assert.equal(buildNotificationTitle('MDMA', 'peak').title, 'Session update');

	local.setItem('dosing.vault.meta', JSON.stringify({ mode: 'cold-start', createdAt: 1, notifRichTitles: true }));
	assert.equal(buildNotificationTitle('MDMA', 'peak').title, 'MDMA: Peak reached');

	// Without a vault, plaintext preference controls title visibility.
	local.removeItem('dosing.journal.vault.present');
	assert.equal(buildNotificationTitle('MDMA', 'peak').title, 'MDMA: Peak reached');
	local.setItem('dosing.notifications.richTitles.v1', 'false');
	assert.equal(buildNotificationTitle('MDMA', 'peak').title, 'Session update');
});
