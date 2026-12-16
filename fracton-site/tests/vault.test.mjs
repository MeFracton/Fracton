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
