import assert from 'node:assert/strict';
import test from 'node:test';

class MemoryStorage {
	values = new Map();
	failVaultWrites = false;

	getItem(key) {
		return this.values.has(key) ? this.values.get(key) : null;
	}

	setItem(key, value) {
		if (this.failVaultWrites && key === 'dosing.journal.vault.v1') {
			throw new Error('simulated quota failure');
		}
		this.values.set(String(key), String(value));
	}

	removeItem(key) {
		this.values.delete(String(key));
	}
}

const loadFreshVault = async () => import(`../src/lib/crypto/vault.ts?test=${crypto.randomUUID()}`);

test('vault policy rejects weak passphrases and resource-heavy imported KDF settings', async () => {
	const {
		isSupportedVaultKdf,
		newPassphraseError,
		MIN_VAULT_PASSPHRASE_LENGTH,
	} = await loadFreshVault();

	assert.equal(MIN_VAULT_PASSPHRASE_LENGTH, 4);
	assert.equal(newPassphraseError('abc'), 'passphrase-too-short');
	assert.equal(newPassphraseError('abcd'), null);
	assert.equal(newPassphraseError('            '), 'passphrase-too-short');
	assert.equal(newPassphraseError('correct horse battery staple'), null);
	assert.equal(isSupportedVaultKdf({ m: 65536, t: 3, p: 1 }), true);
	assert.equal(isSupportedVaultKdf({ m: 131073, t: 3, p: 1 }), false);
	assert.equal(isSupportedVaultKdf({ m: 65536, t: 7, p: 1 }), false);
	assert.equal(isSupportedVaultKdf({ m: 65536, t: 3, p: 5 }), false);
});

test('cold-start vault keeps raw keys out of Web Storage and exposes awaitable writes', async () => {
	const local = new MemoryStorage();
	const session = new MemoryStorage();
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
	Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });

	try {
		const passphrase = 'four random words stay private';
		const firstModule = await loadFreshVault();
		await assert.rejects(
			firstModule.vault.createVault('abc', 'cold-start'),
			/passphrase-too-short/,
		);
		await firstModule.vault.createVault(passphrase, 'cold-start');

		const write = firstModule.vault.writeJournal({
			experiences: [{ id: 'entry-a', name: 'Awaitable write' }],
		});
		assert.equal(typeof write?.then, 'function');
		assert.equal(firstModule.vault.hasPendingWrites(), true);
		assert.equal(firstModule.vault.getWriteState().status, 'saving');
		await write;
		await firstModule.vault.flushWrites();
		assert.equal(firstModule.vault.hasPendingWrites(), false);
		assert.equal(firstModule.vault.getWriteState().status, 'saved');

		const encrypted = local.getItem('dosing.journal.vault.v1');
		assert.ok(encrypted);
		assert.doesNotMatch(encrypted, /Awaitable write|entry-a/);
		assert.equal(session.getItem('dosing.vault.session-key'), null);

		// Simulate a full page reload with a stale key left by an older release.
		session.setItem('dosing.vault.session-key', 'must-not-be-read');
		const reloadedModule = await loadFreshVault();
		assert.equal(await reloadedModule.vault.tryRestoreFromCache(), false);
		assert.equal(reloadedModule.vault.isUnlocked(), false);
		assert.equal(session.getItem('dosing.vault.session-key'), null);

		await reloadedModule.vault.unlock(passphrase);
		assert.deepEqual(reloadedModule.vault.readJournal().experiences, [
			{ id: 'entry-a', name: 'Awaitable write' },
		]);

		// A failed encrypted commit is observable and retryable.
		local.failVaultWrites = true;
		const originalConsoleError = console.error;
		console.error = () => {};
		try {
			await assert.rejects(
				reloadedModule.vault.writeJournal({ experiences: [{ id: 'entry-b', name: 'Retry me' }] }),
				/simulated quota failure/,
			);
			await assert.rejects(reloadedModule.vault.flushWrites(), /simulated quota failure/);
		} finally {
			console.error = originalConsoleError;
		}
		assert.equal(reloadedModule.vault.getWriteState().status, 'error');
		assert.equal(reloadedModule.vault.readJournal().experiences[0].id, 'entry-a');

		local.failVaultWrites = false;
		await reloadedModule.vault.writeJournal({ experiences: [{ id: 'entry-b', name: 'Retry me' }] });
		await reloadedModule.vault.flushWrites();
		assert.equal(reloadedModule.vault.getWriteState().status, 'saved');
	} finally {
		delete globalThis.localStorage;
		delete globalThis.sessionStorage;
	}
});

test('unlock rejects imported KDF work factors above the safety cap before deriving', async () => {
	const local = new MemoryStorage();
	const session = new MemoryStorage();
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });
	Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });

	try {
		const module = await loadFreshVault();
		await module.vault.createVault('another long private passphrase', 'cold-start');
		const blob = JSON.parse(local.getItem('dosing.journal.vault.v1'));
		blob.kdf.m = 131073;
		local.setItem('dosing.journal.vault.v1', JSON.stringify(blob));

		const reloadedModule = await loadFreshVault();
		await assert.rejects(reloadedModule.vault.unlock('another long private passphrase'), /invalid-vault-kdf/);
	} finally {
		delete globalThis.localStorage;
		delete globalThis.sessionStorage;
	}
});

test('newer localStorage fallback vault blob wins over a stale IndexedDB copy and heals IndexedDB', async () => {
	const local = new MemoryStorage();
	const session = new MemoryStorage();
	const stores = new Map();
	let failIdbWrites = false;

	const fakeIndexedDB = {
		open: () => {
			const req = {};
			queueMicrotask(() => {
				const db = {
					objectStoreNames: { contains: (name) => stores.has(name) },
					createObjectStore: (name) => {
						if (!stores.has(name)) stores.set(name, new Map());
					},
					close() {},
					transaction: (storeName) => {
						const map = stores.get(storeName) ?? new Map();
						stores.set(storeName, map);
						const tx = {};
						tx.objectStore = () => ({
							get: (key) => {
								const r = { result: map.get(key) };
								queueMicrotask(() => {
									r.onsuccess?.();
									tx.oncomplete?.();
								});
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
	Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });
	Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: fakeIndexedDB });

	const originalWarn = console.warn;
	console.warn = () => {};
	try {
		const passphrase = 'fallback precedence test pass';
		const first = await loadFreshVault();
		await first.vault.createVault(passphrase, 'cold-start');
		await first.vault.writeJournal({ experiences: [{ id: 'v1', name: 'Older IDB' }] });
		await first.vault.flushWrites();

		// Steady state: stored in IndexedDB, removed from localStorage, rev bumped.
		assert.equal(local.getItem('dosing.journal.vault.present'), '1');
		assert.equal(local.getItem('dosing.journal.vault.v1'), null);
		const revBeforeFallback = local.getItem('dosing.vault.rev');
		assert.ok(revBeforeFallback);

		// Simulate transient IndexedDB failure on the next write: falls back to localStorage while stale copy remains in IDB.
		failIdbWrites = true;
		await first.vault.writeJournal({ experiences: [{ id: 'v2', name: 'Newer Fallback' }] });
		await first.vault.flushWrites();
		assert.ok(local.getItem('dosing.journal.vault.v1'));
		assert.notEqual(local.getItem('dosing.vault.rev'), revBeforeFallback);

		// IndexedDB recovers before next reload: reload must prefer the newer fallback blob, heal IDB, and drop localStorage copy.
		failIdbWrites = false;
		const reloaded = await loadFreshVault();
		await reloaded.vault.unlock(passphrase);
		assert.deepEqual(reloaded.vault.readJournal().experiences, [{ id: 'v2', name: 'Newer Fallback' }]);
		assert.equal(local.getItem('dosing.journal.vault.v1'), null);

		// A third reload confirms the healed IndexedDB copy persists without localStorage.
		const third = await loadFreshVault();
		await third.vault.unlock(passphrase);
		assert.deepEqual(third.vault.readJournal().experiences, [{ id: 'v2', name: 'Newer Fallback' }]);

		// Locking bumps the revision token so SettingsPopup knows vault state changed.
		const revBeforeLock = local.getItem('dosing.vault.rev');
		await third.vault.lock();
		assert.notEqual(local.getItem('dosing.vault.rev'), revBeforeLock);
	} finally {
		console.warn = originalWarn;
		delete globalThis.localStorage;
		delete globalThis.sessionStorage;
		delete globalThis.indexedDB;
	}
});
