import { Capacitor } from '@capacitor/core';

// ── Vault overview ────────────────────────────────────────────────
// Passphrase → Argon2id(256-bit salt, m=64MiB, t=3, p=1) → AES key
// Journal is encrypted with AES-256-GCM (96-bit random nonce, 128-bit auth tag).
// Blob format persisted in IndexedDB (with localStorage fallback):
//   { v, savedAt?, kdf: {algo, salt, m, t, p}, cipher: {algo, nonce, ciphertext} }
//
// Once unlocked, the plaintext JSON is mirrored in memory so existing reads
// stay synchronous. Writes update the mirror immediately and return an
// awaitable promise for the encrypted persistence operation.
//
// Key caching (for "remember forever" / "remember for X days"):
//   - native  : raw 32-byte key b64'd into capacitor-secure-storage-plugin
//               (Android Keystore-backed).
//   - web     : CryptoKey stored in IndexedDB as a non-extractable key.

export type LockMode = 'cold-start' | 'background' | 'remember-forever' | 'remember-days';

export interface VaultMeta {
	mode: LockMode;
	rememberDays?: number;
	cachedUntil?: number;
	createdAt: number;
	notifRichTitles?: boolean;
}

export interface VaultBlob {
	v: 1;
	savedAt?: number;
	kdf: { algo: 'argon2id'; salt: string; m: number; t: number; p: number };
	cipher: { algo: 'aes-256-gcm'; nonce: string; ciphertext: string };
}

export interface LockoutState {
	failedAttempts: number;
	retryAfter: number;
}

export interface JournalLike {
	experiences: unknown[];
	[k: string]: unknown;
}

export interface VaultWriteState {
	status: 'idle' | 'saving' | 'saved' | 'error';
	pending: number;
	savedAt?: number;
	error?: string;
}

export const MIN_VAULT_PASSPHRASE_LENGTH = 4;
export const MAX_VAULT_PASSPHRASE_LENGTH = 256;

const BLOB_KEY = 'dosing.journal.vault.v1';
// The encrypted journal lives in IndexedDB; localStorage caps out around 5 MB and base64
// adds a third on top. This small flag stays behind so isEnabled() can answer synchronously.
const BLOB_PRESENT_KEY = 'dosing.journal.vault.present';
const VAULT_REV_KEY = 'dosing.vault.rev';
const META_KEY = 'dosing.vault.meta';
const LOCKOUT_KEY = 'dosing.vault.lockout';
const LEGACY_JOURNAL_KEY = 'dosing.journal.v1';
const SECURE_CACHED_KEY = 'dosing.vault.cached-key';
const LEGACY_SESSION_CACHED_KEY = 'dosing.vault.session-key';
const IDB_NAME = 'dosing-vault';
const IDB_VERSION = 2;
const IDB_STORE = 'keys';
const IDB_CACHED_KEY = 'cached-aes-key';
const IDB_BLOB_STORE = 'blob';
const IDB_BLOB_KEY = 'vault-blob';

const ARGON = { m: 65536, t: 3, p: 1, hashLength: 32 };
const ARGON_LIMITS = { minM: 8192, maxM: 131072, minT: 1, maxT: 6, minP: 1, maxP: 4 };
const LOCKOUT_SCHEDULE_MS = [60_000, 5 * 60_000, 15 * 60_000, 30 * 60_000, 60 * 60_000];

let cachedKey: CryptoKey | null = null;
let rawKeyBytes: Uint8Array | null = null;
let plaintextMirror: JournalLike | null = null;
// Last successful commit for rolling back a failed optimistic write.
let committedMirror: JournalLike | null = null;
let disableInProgress = false;
let lastWriteError: Error | null = null;
let pendingWrites = 0;
let writeState: VaultWriteState = { status: 'idle', pending: 0 };

export const newPassphraseError = (passphrase: string): 'passphrase-too-short' | 'passphrase-too-long' | null => {
	const length = Array.from(passphrase).length;
	if (length < MIN_VAULT_PASSPHRASE_LENGTH || !passphrase.trim()) return 'passphrase-too-short';
	if (length > MAX_VAULT_PASSPHRASE_LENGTH) return 'passphrase-too-long';
	return null;
};

export const isSupportedVaultKdf = (params: Pick<VaultBlob['kdf'], 'm' | 't' | 'p'>): boolean => {
	const memorySize = Number(params.m);
	const iterations = Number(params.t);
	const parallelism = Number(params.p);
	return Number.isInteger(memorySize) && memorySize >= ARGON_LIMITS.minM && memorySize <= ARGON_LIMITS.maxM
		&& Number.isInteger(iterations) && iterations >= ARGON_LIMITS.minT && iterations <= ARGON_LIMITS.maxT
		&& Number.isInteger(parallelism) && parallelism >= ARGON_LIMITS.minP && parallelism <= ARGON_LIMITS.maxP;
};

const requireValidNewPassphrase = (passphrase: string): void => {
	const error = newPassphraseError(passphrase);
	if (error) throw new Error(error);
};

// Storage helpers

const readJson = <T,>(key: string): T | null => {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : null;
	} catch { return null; }
};
const writeJson = (key: string, value: unknown): void => {
	const serialized = JSON.stringify(value);
	try {
		localStorage.setItem(key, serialized);
		if (localStorage.getItem(key) !== serialized) throw new Error('Stored value could not be verified.');
	} catch (error) {
		const cause = error instanceof Error ? error : new Error(String(error));
		const storageError = new Error(`Fracton could not save journal data. ${cause.message}`);
		if (typeof window !== 'undefined') {
			window.dispatchEvent(new CustomEvent('dosing:storage-error', { detail: { message: storageError.message } }));
		}
		throw storageError;
	}
};

const readMeta = (): VaultMeta | null => readJson<VaultMeta>(META_KEY);
const writeMeta = (meta: VaultMeta): void => writeJson(META_KEY, meta);

const readLockout = (): LockoutState => {
	const ls = readJson<LockoutState>(LOCKOUT_KEY);
	return ls ?? { failedAttempts: 0, retryAfter: 0 };
};
const writeLockout = (ls: LockoutState): void => writeJson(LOCKOUT_KEY, ls);
const clearLockout = (): void => { try { localStorage.removeItem(LOCKOUT_KEY); } catch {} };

// Encoding

const bytesToB64 = (bytes: Uint8Array): string => {
	let binary = '';
	for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
	return btoa(binary);
};
const b64ToBytes = (s: string): Uint8Array => {
	const binary = atob(s);
	const out = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
	return out;
};

// Argon2id + AES

const deriveRawKey = async (
	passphrase: string,
	salt: Uint8Array,
	params: Pick<VaultBlob['kdf'], 'm' | 't' | 'p'> = ARGON,
): Promise<Uint8Array> => {
	const memorySize = Number(params.m);
	const iterations = Number(params.t);
	const parallelism = Number(params.p);
	if (!isSupportedVaultKdf({ m: memorySize, t: iterations, p: parallelism })) {
		throw new Error('invalid-vault-kdf');
	}
	const { argon2id } = await import('hash-wasm');
	const rawHex = await argon2id({
		password: passphrase,
		salt,
		parallelism,
		iterations,
		memorySize,
		hashLength: ARGON.hashLength,
		outputType: 'hex',
	});
	const bytes = new Uint8Array(ARGON.hashLength);
	for (let i = 0; i < ARGON.hashLength; i++) bytes[i] = parseInt(rawHex.slice(i * 2, i * 2 + 2), 16);
	return bytes;
};

const importAesKey = async (raw: Uint8Array): Promise<CryptoKey> => {
	return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
};

const encryptJson = async (key: CryptoKey, data: unknown): Promise<{ nonce: Uint8Array; ciphertext: Uint8Array }> => {
	const nonce = crypto.getRandomValues(new Uint8Array(12));
	const plaintext = new TextEncoder().encode(JSON.stringify(data));
	const ciphertext = new Uint8Array(
		await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce as BufferSource }, key, plaintext as BufferSource),
	);
	return { nonce, ciphertext };
};

const decryptJson = async (key: CryptoKey, blob: VaultBlob): Promise<unknown> => {
	const plaintext = await crypto.subtle.decrypt(
		{ name: 'AES-GCM', iv: b64ToBytes(blob.cipher.nonce) as BufferSource },
		key,
		b64ToBytes(blob.cipher.ciphertext) as BufferSource,
	);
	return JSON.parse(new TextDecoder().decode(plaintext));
};

// Secure-storage cache (native)

const isNative = (): boolean => {
	try { return Capacitor.isNativePlatform(); } catch { return false; }
};

const nativeSetCachedRaw = async (raw: Uint8Array): Promise<void> => {
	const { SecureStoragePlugin } = await import('capacitor-secure-storage-plugin');
	await SecureStoragePlugin.set({ key: SECURE_CACHED_KEY, value: bytesToB64(raw) });
};
const nativeGetCachedRaw = async (): Promise<Uint8Array | null> => {
	try {
		const { SecureStoragePlugin } = await import('capacitor-secure-storage-plugin');
		const { value } = await SecureStoragePlugin.get({ key: SECURE_CACHED_KEY });
		return value ? b64ToBytes(value) : null;
	} catch { return null; }
};
const nativeClearCachedRaw = async (): Promise<void> => {
	try {
		const { SecureStoragePlugin } = await import('capacitor-secure-storage-plugin');
		await SecureStoragePlugin.remove({ key: SECURE_CACHED_KEY });
	} catch {}
};

// IndexedDB cache (web)

const openIdb = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
	const req = indexedDB.open(IDB_NAME, IDB_VERSION);
	req.onupgradeneeded = () => {
		const db = req.result;
		if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
		if (!db.objectStoreNames.contains(IDB_BLOB_STORE)) db.createObjectStore(IDB_BLOB_STORE);
	};
	req.onsuccess = () => resolve(req.result);
	req.onerror = () => reject(req.error);
	// Another tab on the previous version holds the database open. Without this the request
	// never settles and every read of the journal would wait for that tab to close.
	req.onblocked = () => reject(new Error('vault-idb-blocked'));
});

const idbReadBlob = async (): Promise<VaultBlob | null> => {
	const db = await openIdb();
	try {
		return await new Promise<VaultBlob | null>((resolve, reject) => {
			const tx = db.transaction(IDB_BLOB_STORE, 'readonly');
			const req = tx.objectStore(IDB_BLOB_STORE).get(IDB_BLOB_KEY);
			req.onsuccess = () => resolve((req.result as VaultBlob) ?? null);
			req.onerror = () => reject(req.error);
		});
	} finally { db.close(); }
};

const idbWriteBlob = async (blob: VaultBlob): Promise<void> => {
	const db = await openIdb();
	try {
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(IDB_BLOB_STORE, 'readwrite');
			tx.objectStore(IDB_BLOB_STORE).put(blob, IDB_BLOB_KEY);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
			tx.onabort = () => reject(tx.error);
		});
	} finally { db.close(); }
};

const idbDeleteBlob = async (): Promise<void> => {
	try {
		const db = await openIdb();
		try {
			await new Promise<void>((resolve, reject) => {
				const tx = db.transaction(IDB_BLOB_STORE, 'readwrite');
				tx.objectStore(IDB_BLOB_STORE).delete(IDB_BLOB_KEY);
				tx.oncomplete = () => resolve();
				tx.onerror = () => reject(tx.error);
			});
		} finally { db.close(); }
	} catch {}
};

let blobCache: VaultBlob | null = null;
let blobLoaded = false;
let lastBlobSavedAt = 0;

const nextBlobSavedAt = (previous?: number): number => {
	const floor = Math.max(
		lastBlobSavedAt,
		typeof previous === 'number' && Number.isFinite(previous) ? previous : 0,
	);
	lastBlobSavedAt = Math.max(Date.now(), floor + 1);
	return lastBlobSavedAt;
};

const bumpVaultRev = (): void => {
	try {
		const current = Number(localStorage.getItem(VAULT_REV_KEY) || '0');
		const next = Math.max(Date.now(), Number.isFinite(current) ? current + 1 : 1);
		localStorage.setItem(VAULT_REV_KEY, String(next));
	} catch {}
};

const markBlobPresent = (present: boolean): void => {
	try {
		if (present) localStorage.setItem(BLOB_PRESENT_KEY, '1');
		else localStorage.removeItem(BLOB_PRESENT_KEY);
	} catch {}
};

const blobTimestamp = (blob: VaultBlob | null): number =>
	blob && typeof blob.savedAt === 'number' && Number.isFinite(blob.savedAt) ? blob.savedAt : 0;

/*
 * Reads the encrypted journal, moving an older or newer-fallback localStorage copy into
 * IndexedDB on the way. The localStorage copy is only dropped once the IndexedDB copy has
 * been read back and verified, so a failed migration leaves the journal where it was.
 */
const loadBlob = async (): Promise<VaultBlob | null> => {
	if (blobLoaded) return blobCache;
	let idbBlob: VaultBlob | null = null;
	let readFailed = false;
	try { idbBlob = await idbReadBlob(); } catch { idbBlob = null; readFailed = true; }
	const localBlob = readJson<VaultBlob>(BLOB_KEY);

	let stored: VaultBlob | null = idbBlob;
	if (localBlob) {
		const sameCiphertext = Boolean(idbBlob && idbBlob.cipher?.ciphertext === localBlob.cipher?.ciphertext);
		const localTs = blobTimestamp(localBlob);
		const idbTs = blobTimestamp(idbBlob);
		// Prefer localStorage if IndexedDB is empty/unreadable, if localStorage has a newer fallback
		// timestamp, or if both lack timestamps with different ciphertexts (pre-timestamp fallback).
		const localWins = !idbBlob || (!sameCiphertext && (localTs > idbTs || (localTs === 0 && idbTs === 0)));
		if (localWins) {
			try {
				await idbWriteBlob(localBlob);
				const verified = await idbReadBlob();
				if (
					verified?.cipher?.ciphertext === localBlob.cipher?.ciphertext
					&& blobTimestamp(verified) === localTs
				) {
					markBlobPresent(true);
					try { localStorage.removeItem(BLOB_KEY); } catch {}
				}
			} catch {
				// Still readable from localStorage, so keep using it.
			}
			stored = localBlob;
			readFailed = false;
		} else {
			// IndexedDB already holds the same or newer blob; remove the stale localStorage copy.
			try { localStorage.removeItem(BLOB_KEY); } catch {}
		}
	}
	// A failed read is never remembered as "there is no vault": the journal may be sitting in
	// IndexedDB behind a temporary error, and the next attempt should go and look again.
	if (readFailed) return null;
	if (stored) lastBlobSavedAt = Math.max(lastBlobSavedAt, blobTimestamp(stored));
	blobCache = stored;
	blobLoaded = true;
	if (stored) markBlobPresent(true);
	return stored;
};

const saveBlob = async (blob: VaultBlob): Promise<void> => {
	const nextBlob: VaultBlob = { ...blob, savedAt: nextBlobSavedAt(blob.savedAt) };
	try {
		await idbWriteBlob(nextBlob);
		markBlobPresent(true);
		// A copy from before the move would shadow this one on the next read.
		try { localStorage.removeItem(BLOB_KEY); } catch {}
	} catch (error) {
		// IndexedDB refused (private window, no quota): fall back so the write is not lost.
		writeJson(BLOB_KEY, nextBlob);
		markBlobPresent(true);
		console.warn('vault: stored the journal in localStorage because IndexedDB refused', error);
	}
	bumpVaultRev();
	blobCache = nextBlob;
	blobLoaded = true;
};

const clearStoredBlob = async (): Promise<void> => {
	await idbDeleteBlob();
	try { localStorage.removeItem(BLOB_KEY); } catch {}
	markBlobPresent(false);
	bumpVaultRev();
	blobCache = null;
	blobLoaded = true;
};

const webSetCachedKey = async (key: CryptoKey): Promise<void> => {
	const db = await openIdb();
	await new Promise<void>((resolve, reject) => {
		const tx = db.transaction(IDB_STORE, 'readwrite');
		tx.objectStore(IDB_STORE).put(key, IDB_CACHED_KEY);
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
	db.close();
};
const webGetCachedKey = async (): Promise<CryptoKey | null> => {
	try {
		const db = await openIdb();
		const result = await new Promise<CryptoKey | null>((resolve, reject) => {
			const tx = db.transaction(IDB_STORE, 'readonly');
			const req = tx.objectStore(IDB_STORE).get(IDB_CACHED_KEY);
			req.onsuccess = () => resolve((req.result as CryptoKey) ?? null);
			req.onerror = () => reject(req.error);
		});
		db.close();
		return result;
	} catch { return null; }
};
const webClearCachedKey = async (): Promise<void> => {
	try {
		const db = await openIdb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(IDB_STORE, 'readwrite');
			tx.objectStore(IDB_STORE).delete(IDB_CACHED_KEY);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
		db.close();
	} catch {}
};

// Cache gate by mode

const shouldCache = (meta: VaultMeta): boolean => {
	if (meta.mode === 'remember-forever') return true;
	if (meta.mode === 'remember-days') {
		return !meta.cachedUntil || Date.now() < meta.cachedUntil;
	}
	return false;
};

const persistKey = async (key: CryptoKey, raw: Uint8Array | null, meta: VaultMeta): Promise<void> => {
	if (!shouldCache(meta)) return;
	if (isNative()) {
		if (!raw) throw new Error('vault-key-unavailable');
		await nativeSetCachedRaw(raw);
	} else {
		await webSetCachedKey(key);
	}
};

const clearPersistedKey = async (): Promise<void> => {
	if (isNative()) await nativeClearCachedRaw();
	else await webClearCachedKey();
};

// Early versions kept the raw AES key in sessionStorage. Never read it; remove it when found.
const clearLegacySessionCachedRaw = (): void => {
	try { sessionStorage.removeItem(LEGACY_SESSION_CACHED_KEY); } catch {}
};

// Lockout

const recordFailedAttempt = (): void => {
	const ls = readLockout();
	const attempts = ls.failedAttempts + 1;
	const retryAfter = attempts >= 3
		? Date.now() + LOCKOUT_SCHEDULE_MS[Math.min(attempts - 3, LOCKOUT_SCHEDULE_MS.length - 1)]
		: 0;
	writeLockout({ failedAttempts: attempts, retryAfter });
};

// Write queue

// One encrypted write at a time; while it runs, keep only the newest pending snapshot.
type PendingPersist = {
	data: JournalLike;
	key: CryptoKey;
	promise: Promise<void>;
	resolve: () => void;
	reject: (reason?: unknown) => void;
};

let writeChain: Promise<void> = Promise.resolve();
let persistDrain: Promise<void> | null = null;
let pendingPersist: PendingPersist | null = null;
const publishWriteState = (next: VaultWriteState): void => {
	writeState = next;
	if (typeof window !== 'undefined') {
		window.dispatchEvent(new CustomEvent('dosing:vault-write-state', { detail: { ...next } }));
	}
};

const publishPersistError = (error: unknown): Error => {
	lastWriteError = error instanceof Error ? error : new Error(String(error));
	publishWriteState({
		status: 'error',
		pending: pendingWrites,
		savedAt: writeState.savedAt,
		error: lastWriteError.message,
	});
	console.error('vault persist failed', lastWriteError);
	if (typeof window !== 'undefined') {
		window.dispatchEvent(new CustomEvent('dosing:storage-error', {
			detail: { message: `Fracton could not finish saving the encrypted journal. ${lastWriteError.message}` },
		}));
	}
	return lastWriteError;
};

const startPersistDrain = (): void => {
	if (persistDrain || !pendingPersist) return;

	const drain = (async () => {
		while (pendingPersist) {
			const task = pendingPersist;
			pendingPersist = null;
			let taskError: Error | null = null;
			try {
				const { nonce, ciphertext } = await encryptJson(task.key, task.data);
				const blob = await loadBlob();
				if (!blob) throw new Error('Encrypted journal storage is missing.');
				const nextBlob: VaultBlob = {
					...blob,
					cipher: {
						...blob.cipher,
						nonce: bytesToB64(nonce),
						ciphertext: bytesToB64(ciphertext),
					},
				};
				await saveBlob(nextBlob);
				if (cachedKey === task.key && plaintextMirror) committedMirror = task.data;
				lastWriteError = null;
				task.resolve();
			} catch (error) {
				if (plaintextMirror === task.data) plaintextMirror = committedMirror;
				taskError = publishPersistError(error);
				task.reject(taskError);
			} finally {
				pendingWrites = Math.max(0, pendingWrites - 1);
				if (pendingPersist) {
					publishWriteState({ status: 'saving', pending: pendingWrites, savedAt: writeState.savedAt });
				} else if (taskError) {
					publishWriteState({
						status: 'error',
						pending: pendingWrites,
						savedAt: writeState.savedAt,
						error: taskError.message,
					});
				} else {
					publishWriteState({ status: 'saved', pending: pendingWrites, savedAt: Date.now() });
				}
			}
		}
	})();
	persistDrain = drain;
	writeChain = drain;
	void drain.then(
		() => {
			if (persistDrain !== drain) return;
			persistDrain = null;
			if (pendingPersist) startPersistDrain();
		},
		() => {
			// Never leave the queue stuck if an unexpected error escapes.
			if (persistDrain === drain) persistDrain = null;
			if (pendingPersist) startPersistDrain();
		},
	);
};

const queuePersist = (data: JournalLike): Promise<void> => {
	if (!cachedKey) return Promise.reject(new Error('Journal locked before the pending write started.'));

	if (pendingPersist) {
		pendingPersist.data = data;
		pendingPersist.key = cachedKey;
		return pendingPersist.promise;
	}

	let resolveTask: () => void = () => {};
	let rejectTask: (reason?: unknown) => void = () => {};
	const promise = new Promise<void>((resolve, reject) => {
		resolveTask = resolve;
		rejectTask = reject;
	});
	pendingPersist = {
		data,
		key: cachedKey,
		promise,
		resolve: resolveTask,
		reject: rejectTask,
	};
	pendingWrites += 1;
	publishWriteState({ status: 'saving', pending: pendingWrites, savedAt: writeState.savedAt });
	// Most callers don't await writeJournal(), so mark the promise handled.
	void promise.catch(() => {});
	startPersistDrain();
	return promise;
};

// Public API

export const vault = {
	minimumPassphraseLength: MIN_VAULT_PASSPHRASE_LENGTH,
	// Don't parse the (possibly large) encrypted journal just to check that a vault exists.
	isEnabled(): boolean {
		try { return localStorage.getItem(BLOB_PRESENT_KEY) === '1' || localStorage.getItem(BLOB_KEY) !== null; }
		catch { return false; }
	},
	/** Loads the encrypted journal into memory; callers that need it already await something. */
	async ready(): Promise<void> { await loadBlob(); },
	isUnlocked(): boolean { return plaintextMirror !== null; },
	// Encrypt other data that must stay as locked as the journal (the sync key, sync history).
	async seal(data: unknown): Promise<{ nonce: string; ciphertext: string }> {
		if (!cachedKey || !plaintextMirror) throw new Error('vault-locked');
		const { nonce, ciphertext } = await encryptJson(cachedKey, data);
		return { nonce: bytesToB64(nonce), ciphertext: bytesToB64(ciphertext) };
	},
	async unseal(cipher: { nonce: string; ciphertext: string }): Promise<unknown> {
		if (!cachedKey || !plaintextMirror) throw new Error('vault-locked');
		return decryptJson(cachedKey, { cipher } as VaultBlob);
	},
	getMeta(): VaultMeta | null { return readMeta(); },
	getLockoutState(): LockoutState { return readLockout(); },
	getWriteState(): VaultWriteState { return { ...writeState }; },
	hasPendingWrites(): boolean { return pendingWrites > 0; },

	async createVault(passphrase: string, mode: LockMode, rememberDays?: number): Promise<void> {
		if (this.isEnabled()) throw new Error('vault-exists');
		// isEnabled() reads a localStorage flag, and localStorage can be cleared on its own
		// (Safari eviction, "clear site data"). Look in IndexedDB too, so an encrypted journal
		// that is still there is never written over by a new one.
		if (await loadBlob()) throw new Error('vault-exists');
		requireValidNewPassphrase(passphrase);
		clearLegacySessionCachedRaw();
		const salt = crypto.getRandomValues(new Uint8Array(32));
		const raw = await deriveRawKey(passphrase, salt);
		const key = await importAesKey(raw);

		const legacy = readJson<JournalLike>(LEGACY_JOURNAL_KEY) ?? { experiences: [] };
		const { nonce, ciphertext } = await encryptJson(key, legacy);

		const blob: VaultBlob = {
			v: 1,
			kdf: { algo: 'argon2id', salt: bytesToB64(salt), ...ARGON },
			cipher: { algo: 'aes-256-gcm', nonce: bytesToB64(nonce), ciphertext: bytesToB64(ciphertext) },
		};
		await saveBlob(blob);

		const meta: VaultMeta = {
			mode,
			rememberDays: mode === 'remember-days' ? rememberDays : undefined,
			cachedUntil: mode === 'remember-days' && rememberDays
				? Date.now() + rememberDays * 86_400_000
				: undefined,
			createdAt: Date.now(),
		};
		writeMeta(meta);

		try { localStorage.removeItem(LEGACY_JOURNAL_KEY); } catch {}

		cachedKey = key;
		rawKeyBytes = raw;
		plaintextMirror = committedMirror = legacy;
		await persistKey(key, raw, meta);
	},

	async unlock(passphrase: string): Promise<void> {
		const blob = await loadBlob();
		if (!blob) throw new Error('no-vault');
		clearLegacySessionCachedRaw();

		const ls = readLockout();
		if (ls.retryAfter > Date.now()) {
			const err = new Error('locked-out');
			(err as Error & { retryAfter?: number }).retryAfter = ls.retryAfter;
			throw err;
		}

		const raw = await deriveRawKey(passphrase, b64ToBytes(blob.kdf.salt), blob.kdf);
		const key = await importAesKey(raw);
		let data: unknown;
		try {
			data = await decryptJson(key, blob);
		} catch {
			recordFailedAttempt();
			throw new Error('wrong-passphrase');
		}

		clearLockout();
		cachedKey = key;
		rawKeyBytes = raw;
		plaintextMirror = committedMirror = data as JournalLike;

		const meta = readMeta();
		if (meta) await persistKey(key, raw, meta);
		bumpVaultRev();
	},

	async tryRestoreFromCache(): Promise<boolean> {
		clearLegacySessionCachedRaw();
		if (cachedKey) return true;
		const blob = await loadBlob();
		if (!blob) return false;

		const meta = readMeta();
		if (!meta) return false;
		if (meta.mode === 'cold-start' || meta.mode === 'background') return false;
		if (meta.mode === 'remember-days' && meta.cachedUntil && Date.now() > meta.cachedUntil) {
			await clearPersistedKey();
			return false;
		}

		let key: CryptoKey | null = null;
		if (isNative()) {
			const raw = await nativeGetCachedRaw();
			if (raw) {
				key = await importAesKey(raw);
				rawKeyBytes = raw;
			}
		} else {
			key = await webGetCachedKey();
		}
		if (!key) return false;

		try {
			const data = await decryptJson(key, blob);
			cachedKey = key;
			plaintextMirror = committedMirror = data as JournalLike;
			return true;
		} catch {
			// Cached key no longer decrypts, probably after a passphrase change.
			await clearPersistedKey();
			cachedKey = null;
			rawKeyBytes = null;
			return false;
		}
	},

	async lock(): Promise<void> {
		await this.flushWrites();
		cachedKey = null;
		rawKeyBytes = null;
		plaintextMirror = committedMirror = null;
		clearLegacySessionCachedRaw();
		await clearPersistedKey();
		bumpVaultRev();
	},

	// Requires an unlocked vault. Returns a clone so callers cannot change the mirror.
	readJournal(): JournalLike {
		if (!this.isEnabled()) {
			return readJson<JournalLike>(LEGACY_JOURNAL_KEY) ?? { experiences: [] };
		}
		if (!plaintextMirror) throw new Error('locked');
		return JSON.parse(JSON.stringify(plaintextMirror)) as JournalLike;
	},

	writeJournal(data: JournalLike): Promise<void> {
		if (disableInProgress) throw new Error('vault-disable-in-progress');
		if (!this.isEnabled()) {
			writeJson(LEGACY_JOURNAL_KEY, data);
			return Promise.resolve();
		}
		if (!plaintextMirror) throw new Error('locked');
		plaintextMirror = JSON.parse(JSON.stringify(data)) as JournalLike;
		return queuePersist(plaintextMirror);
	},

	async flushWrites(): Promise<void> {
		// Wait until the write chain stays stable for a full await.
		let observed: Promise<void>;
		do {
			observed = writeChain;
			try {
				await observed;
			} catch (error) {
				throw error instanceof Error ? error : new Error(String(error));
			}
		} while (observed !== writeChain);
		if (lastWriteError) throw lastWriteError;
	},

	async changePassphrase(oldPass: string, newPass: string): Promise<void> {
		if (!this.isEnabled()) throw new Error('no-vault');
		requireValidNewPassphrase(newPass);
		clearLegacySessionCachedRaw();
		if (!plaintextMirror) await this.unlock(oldPass);
		else {
			const current = await loadBlob();
			// Never re-encrypt against a journal that could not be read.
			if (!current) throw new Error('no-vault');
			const testRaw = await deriveRawKey(oldPass, b64ToBytes(current.kdf.salt), current.kdf);
			const testKey = await importAesKey(testRaw);
			try { await decryptJson(testKey, current); }
			catch { recordFailedAttempt(); throw new Error('wrong-passphrase'); }
		}
		await this.flushWrites();
		const data = plaintextMirror ?? { experiences: [] };

		const salt = crypto.getRandomValues(new Uint8Array(32));
		const newRaw = await deriveRawKey(newPass, salt);
		const newKey = await importAesKey(newRaw);
		const { nonce, ciphertext } = await encryptJson(newKey, data);
		const nextBlob: VaultBlob = {
			v: 1,
			kdf: { algo: 'argon2id', salt: bytesToB64(salt), ...ARGON },
			cipher: { algo: 'aes-256-gcm', nonce: bytesToB64(nonce), ciphertext: bytesToB64(ciphertext) },
		};
		await saveBlob(nextBlob);

		cachedKey = newKey;
		rawKeyBytes = newRaw;
		await clearPersistedKey();
		const meta = readMeta();
		if (meta) await persistKey(newKey, newRaw, meta);
	},

	async setMode(mode: LockMode, rememberDays?: number): Promise<void> {
		const meta = readMeta();
		if (!meta) throw new Error('no-vault');
		const next: VaultMeta = {
			...meta,
			mode,
			rememberDays: mode === 'remember-days' ? rememberDays : undefined,
			cachedUntil: mode === 'remember-days' && rememberDays
				? Date.now() + rememberDays * 86_400_000
				: undefined,
		};
		writeMeta(next);

		await clearPersistedKey();
		if (shouldCache(next) && cachedKey) await persistKey(cachedKey, rawKeyBytes, next);
	},

	async setNotifRichTitles(value: boolean): Promise<void> {
		const meta = readMeta();
		if (!meta) return;
		writeMeta({ ...meta, notifRichTitles: value });
	},

	// Turn the vault off: decrypt the journal back to plain localStorage. Asks for the passphrase again.
	async disableVault(passphrase: string): Promise<void> {
		if (!this.isEnabled()) return;
		clearLegacySessionCachedRaw();
		disableInProgress = true;
		try {
			// Drain pending writes first so one can't recreate the vault afterwards.
			await this.flushWrites();

			const blob = await loadBlob();
			if (!blob) return;
			const raw = await deriveRawKey(passphrase, b64ToBytes(blob.kdf.salt), blob.kdf);
			const key = await importAesKey(raw);
			let data: unknown;
			try { data = await decryptJson(key, blob); }
			catch { recordFailedAttempt(); throw new Error('wrong-passphrase'); }

			writeJson(LEGACY_JOURNAL_KEY, data);
			// Only after the decrypted copy is safely written.
			await clearStoredBlob();
			try {
				localStorage.removeItem(META_KEY);
				localStorage.removeItem(LOCKOUT_KEY);
			} catch {}
			await clearPersistedKey();
			cachedKey = null;
			rawKeyBytes = null;
			plaintextMirror = committedMirror = null;
		} finally {
			disableInProgress = false;
		}
	},
};

export type DosingVault = typeof vault;

/* Argon2id + AES-GCM helpers for other encrypted data (the sync file). Keys are non-extractable. */
export const passphraseCrypto = {
	kdfParams: { m: ARGON.m, t: ARGON.t, p: ARGON.p },
	newSalt: (): string => bytesToB64(crypto.getRandomValues(new Uint8Array(16))),
	deriveKey: async (passphrase: string, saltB64: string, params: Pick<VaultBlob['kdf'], 'm' | 't' | 'p'> = ARGON): Promise<CryptoKey> =>
		importAesKey(await deriveRawKey(passphrase, b64ToBytes(saltB64), params)),
	/** The raw key as base64, for storing it sealed by the vault. */
	deriveRawKey: async (passphrase: string, saltB64: string, params: Pick<VaultBlob['kdf'], 'm' | 't' | 'p'> = ARGON): Promise<string> =>
		bytesToB64(await deriveRawKey(passphrase, b64ToBytes(saltB64), params)),
	importKey: (rawB64: string): Promise<CryptoKey> => importAesKey(b64ToBytes(rawB64)),
	/** New files are never weaker than this. */
	isDefaultStrengthKdf: (params: Pick<VaultBlob['kdf'], 'm' | 't' | 'p'>): boolean =>
		isSupportedVaultKdf(params) && Number(params.m) >= ARGON.m && Number(params.t) >= ARGON.t,
	encrypt: async (key: CryptoKey, data: unknown): Promise<{ nonce: string; ciphertext: string }> => {
		const { nonce, ciphertext } = await encryptJson(key, data);
		return { nonce: bytesToB64(nonce), ciphertext: bytesToB64(ciphertext) };
	},
	decrypt: (key: CryptoKey, cipher: { nonce: string; ciphertext: string }): Promise<unknown> =>
		decryptJson(key, { cipher } as VaultBlob),
	isSupportedKdf: isSupportedVaultKdf,
};
