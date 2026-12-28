/**
 * Journal sync through an encrypted file the user keeps in a folder they
 * already sync themselves (OneDrive, Dropbox, iCloud Drive, Syncthing, …).
 * Fracton never sends the journal anywhere: it only reads and writes that file.
 *
 * - The file holds the journal and substance colours, encrypted with the
 *   vault's Argon2id + AES-GCM primitives and a sync passphrase.
 * - Merging is three-way: each device remembers a fingerprint of every item at
 *   its last sync, so edits and deletions carry over instead of coming back.
 *   With an encrypted journal those fingerprints are sealed too.
 * - The file lists removed items, so a stale copy (two devices saving at once,
 *   a cloud service keeping the older version) can't delete or revert anything.
 * - Where the File System Access API exists (Chromium browsers, the Windows
 *   desktop app) the file is linked once and synced automatically. Elsewhere
 *   the user opens the file and saves the updated copy by hand.
 */
import { Capacitor } from '@capacitor/core';
import { passphraseCrypto, vault } from '../crypto/vault';
import { journalStore, normalizeJournal, type JournalDataLike, type JournalExperienceLike } from '../journal/store';
import { journalImportExport } from '../journal/import-export';
import { DELETED_EXPERIENCES_KEY, deletedExperiences, editedTimes, mergeItemFields, sameValue } from '../journal/edit-history';
import { substanceColors } from '../preferences/substance-colors';

export const SYNC_FILE_FORMAT = 'fracton-sync';
export const SYNC_FILE_NAME = 'fracton-sync.fracton';
const STATE_KEY = 'dosing.sync.v1';
const DB_NAME = 'fracton-sync';
const DB_STORE = 'kv';
/** The file sits in someone else's cloud, where it can be guessed at offline, so it needs more than the journal lock. */
export const SYNC_MIN_PASSPHRASE_LENGTH = 8;

type Cipher = { nonce: string; ciphertext: string };
type Kdf = { algo: 'argon2id'; salt: string; m: number; t: number; p: number };
interface SyncFile { format: typeof SYNC_FILE_FORMAT; version: 1; kdf: Kdf; cipher: Cipher }
interface SyncPayload {
	journal: JournalDataLike;
	substanceColors: Record<string, string>;
	updatedAt: string;
	/** Item keys removed after the file held them. Missing in files from older app versions. */
	gone?: string[];
}

export type SyncMode = 'linked' | 'manual';
export type SyncPhase = 'off' | 'idle' | 'syncing' | 'needs-permission' | 'needs-passphrase' | 'locked' | 'error';

interface StoredState {
	mode: SyncMode;
	fileName: string;
	salt: string;
	kdf: Pick<Kdf, 'm' | 't' | 'p'>;
	lastSyncAt: string | null;
	lastFileModified: number | null;
	// Legacy or fallback copy when IndexedDB is unavailable; steady-state lives in IndexedDB.
	base?: Record<string, string> | null;
}

export interface SyncStatus {
	phase: SyncPhase;
	mode: SyncMode | null;
	fileName: string;
	lastSyncAt: string | null;
	message: string;
	linkedSupported: boolean;
}

// Helpers

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const stable = (value: unknown): string => {
	if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
	if (isRecord(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
	return JSON.stringify(value ?? null);
};
/** FNV-1a fingerprint of the canonical JSON; enough to notice a change. */
const fingerprint = (value: unknown): string => {
	const text = stable(value);
	let hash = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0).toString(36) + ':' + text.length.toString(36);
};

const readState = (): StoredState | null => {
	try {
		const parsed = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
		return isRecord(parsed) && typeof parsed.salt === 'string' ? parsed as unknown as StoredState : null;
	} catch { return null; }
};
const writeState = (state: StoredState | null) => {
	try {
		if (state) localStorage.setItem(STATE_KEY, JSON.stringify(state));
		else localStorage.removeItem(STATE_KEY);
	} catch {}
};

const openDb = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
	if (typeof indexedDB === 'undefined') {
		reject(new Error('IndexedDB is unavailable.'));
		return;
	}
	const request = indexedDB.open(DB_NAME, 1);
	request.onupgradeneeded = () => {
		if (!request.result.objectStoreNames.contains(DB_STORE)) request.result.createObjectStore(DB_STORE);
	};
	request.onsuccess = () => resolve(request.result);
	request.onerror = () => reject(request.error);
	request.onblocked = () => reject(new Error('IndexedDB is blocked.'));
});
const idb = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> => {
	const db = await openDb();
	try {
		return await new Promise<T>((resolve, reject) => {
			const request = run(db.transaction(DB_STORE, mode).objectStore(DB_STORE));
			request.onsuccess = () => resolve(request.result as T);
			request.onerror = () => reject(request.error);
		});
	} finally { db.close(); }
};
const idbGet = <T>(key: string) => idb<T | undefined>('readonly', (store) => store.get(key)).catch(() => undefined);
const idbSet = (key: string, value: unknown) => idb('readwrite', (store) => store.put(value, key));
const idbClear = () => idb('readwrite', (store) => store.clear()).catch(() => undefined);

const isStringMap = (value: unknown): value is Record<string, string> => (
	isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string')
);

/*
 * The per-item fingerprint baseline from the last sync. Short entries could be guessed from
 * their fingerprints, so with an encrypted journal it is stored sealed by the journal key,
 * like the sync key, and never in plain text. A plaintext journal keeps it in IndexedDB.
 */
const readBase = async (state: StoredState): Promise<Record<string, string> | null> => {
	const legacy = isStringMap(state.base) ? state.base : null;
	const plain = legacy ?? await idbGet<unknown>('base');
	if (isStringMap(plain)) {
		// Older copy (localStorage, or from before the journal was encrypted): move it to where it belongs.
		if (legacy || vault.isEnabled()) await storeBase(plain);
		const current = readState();
		if (legacy && current && current.salt === state.salt && current.base !== undefined) {
			const { base: _migrated, ...rest } = current;
			writeState(rest);
		}
		return plain;
	}
	if (!vault.isEnabled() || !vault.isUnlocked()) return null;
	const sealed = await idbGet<{ nonce: string; ciphertext: string }>('sealedBase');
	if (!sealed) return null;
	try {
		const opened = await vault.unseal(sealed);
		return isStringMap(opened) ? opened : null;
	} catch { return null; }
};

/** Store the baseline: sealed with an encrypted journal (dropped while it is locked), plain otherwise. */
const storeBase = async (base: Record<string, string> | null): Promise<boolean> => {
	try {
		if (vault.isEnabled()) {
			const sealed = base && vault.isUnlocked() ? await vault.seal(base).catch(() => null) : null;
			await idbSet('sealedBase', sealed);
			await idbSet('base', null);
			return true;
		}
		await idbSet('sealedBase', null);
		await idbSet('base', base);
		return true;
	} catch { return false; }
};

const saveStateWithBase = async (state: StoredState, base: Record<string, string> | null): Promise<void> => {
	const { base: _dropped, ...clean } = state;
	// IndexedDB refused: a plaintext journal may keep the baseline in localStorage instead.
	if (await storeBase(base) || !base || vault.isEnabled()) writeState(clean);
	else writeState({ ...clean, base });
};

/** Seal a plaintext baseline left from before the journal was encrypted. */
const sealPlainBase = async (): Promise<void> => {
	if (!vault.isEnabled() || !vault.isUnlocked()) return;
	const state = readState();
	if (state) await readBase(state);
};

type FileHandle = FileSystemFileHandle & {
	queryPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
	requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
};
type PickerWindow = Window & {
	showOpenFilePicker?: (options?: unknown) => Promise<FileHandle[]>;
	showSaveFilePicker?: (options?: unknown) => Promise<FileHandle>;
};
const pickerTypes = [{ description: 'Fracton sync file', accept: { 'application/octet-stream': ['.fracton'] } }];
// The Android/iOS app's WebView (and Android browsers) may expose the picker
// functions, but they abort without showing a dialog there, so phones use
// manual mode.
export const linkedSyncSupported = (): boolean => typeof window !== 'undefined'
	&& !Capacitor.isNativePlatform()
	&& !/Android/i.test(navigator.userAgent)
	&& typeof (window as PickerWindow).showOpenFilePicker === 'function'
	&& typeof (window as PickerWindow).showSaveFilePicker === 'function'
	&& typeof indexedDB !== 'undefined';

// Three-way merge

type Items = Map<string, unknown>;
const ROOT = 'root';
const expMeta = (experience: JournalExperienceLike) => {
	const { entries: _entries, checkIns: _checkIns, ...meta } = experience;
	return meta;
};
const collect = (journal: JournalDataLike): Items => {
	const items: Items = new Map();
	// The deleted-experience list is merged on its own (a union), not as part of the root.
	const { experiences, [DELETED_EXPERIENCES_KEY]: _deleted, ...root } = journal;
	items.set(ROOT, root);
	for (const experience of experiences) {
		items.set(`x:${experience.id}`, expMeta(experience));
		for (const entry of experience.entries || []) items.set(`e:${experience.id}:${entry.id}`, entry);
		for (const checkIn of experience.checkIns || []) items.set(`c:${experience.id}:${(checkIn as { id: string }).id}`, checkIn);
	}
	return items;
};
export const fingerprints = (journal: JournalDataLike): Record<string, string> => {
	const result: Record<string, string> = {};
	for (const [key, value] of collect(journal)) result[key] = fingerprint(value);
	return result;
};

/** Both sides' deleted experiences, newest time per id, without the ones still kept. */
const mergedDeletions = (local: JournalDataLike, remote: JournalDataLike, kept: JournalExperienceLike[]) => {
	const deleted: Record<string, string> = { ...deletedExperiences(remote) };
	for (const [id, at] of Object.entries(deletedExperiences(local))) if (!deleted[id] || at > deleted[id]) deleted[id] = at;
	for (const experience of kept) delete deleted[experience.id];
	return deleted;
};
const withDeletions = (journal: JournalDataLike, deleted: Record<string, string>): JournalDataLike => {
	const { [DELETED_EXPERIENCES_KEY]: _old, ...rest } = journal;
	return Object.keys(deleted).length ? { ...rest, experiences: journal.experiences, [DELETED_EXPERIENCES_KEY]: deleted } : { ...rest, experiences: journal.experiences };
};

export interface MergeOptions {
	/** The last sync time: fields edited on both sides after it count as conflicts. */
	since?: string | null;
	conflicts?: { count: number };
	/** Every item key the remote file has held. Unknown for files from older app versions. */
	remoteKnown?: Set<string> | null;
}

/** True when a field differs and this device's edit of it is newer: the other copy is stale there. */
const localHasNewerEdit = (local: unknown, remote: unknown): boolean => {
	if (!isRecord(local) || !isRecord(remote)) return false;
	const localTimes = editedTimes(local);
	const remoteTimes = editedTimes(remote);
	return Object.keys({ ...local, ...remote }).some((key) => key !== '_edited'
		&& !sameValue(local[key], remote[key])
		&& Boolean(localTimes[key]) && localTimes[key] > (remoteTimes[key] || ''));
};

/* Merge local and remote against the fingerprints from the last sync.
   Changed on one side: that side wins. Changed on both: field by field, so edits to
   different fields both survive; the same field keeps the newer edit.
   Removed on one side and untouched on the other: removed. */
export const mergeJournals = (local: JournalDataLike, remote: JournalDataLike, base: Record<string, string> | null, options: MergeOptions = {}): JournalDataLike => {
	const since = options.since ?? null;
	const conflicts = options.conflicts ?? { count: 0 };
	const remoteKnown = options.remoteKnown ?? null;
	// Missing from the remote only counts as removed when the remote once held it.
	const remoteRemoved = (key: string) => !remoteKnown || remoteKnown.has(key);
	const localCount = local.experiences.length;
	const remoteCount = remote.experiences.length;
	// No shared history, or one side is empty (new device, cleared browser): combine everything instead of
	// treating it as deletions, except experiences a device recorded as deleted. Only real saves record
	// deletions, so a journal that failed to load can't wipe the other side.
	if (!base || !localCount || !remoteCount) {
		const combined = normalizeJournal(journalImportExport.merge(local, remote).data);
		const deleted = { ...deletedExperiences(remote), ...deletedExperiences(local) };
		const experiences = combined.experiences.filter((experience) => !deleted[experience.id]);
		return normalizeJournal(withDeletions({ ...combined, experiences }, mergedDeletions(local, remote, experiences)));
	}

	const L = collect(local);
	const R = collect(remote);
	const pick = (key: string): unknown => {
		const l = L.get(key);
		const r = R.get(key);
		const b = base[key];
		if (l !== undefined && r !== undefined) {
			const lf = fingerprint(l);
			const rf = fingerprint(r);
			if (lf === rf) return l;
			// The remote changed it; a stale copy (older edit times) must not undo this device's newer edit.
			if (lf === b) return isRecord(l) && isRecord(r) && localHasNewerEdit(l, r) ? mergeItemFields(l, r, since, { count: 0 }) : r;
			if (rf === b) return l;
			// Both changed: keep each side's own field edits instead of one whole version.
			const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
			return key !== ROOT && isObject(l) && isObject(r) ? mergeItemFields(l, r, since, conflicts) : l;
		}
		if (l !== undefined) return b !== undefined && fingerprint(l) === b && remoteRemoved(key) ? undefined : l;
		if (r !== undefined) return b !== undefined && fingerprint(r) === b ? undefined : r;
		return undefined;
	};

	const order: string[] = [];
	for (const experience of [...local.experiences, ...remote.experiences]) if (!order.includes(experience.id)) order.push(experience.id);
	const childKeys = (prefix: 'e' | 'c', id: string) => {
		const keys: string[] = [];
		for (const source of [L, R]) for (const key of source.keys()) if (key.startsWith(`${prefix}:${id}:`) && !keys.includes(key)) keys.push(key);
		return keys;
	};

	const experiences: JournalExperienceLike[] = [];
	for (const id of order) {
		const entries = childKeys('e', id).map(pick).filter((value) => value !== undefined) as JournalExperienceLike['entries'];
		const checkIns = childKeys('c', id).map(pick).filter((value) => value !== undefined) as JournalExperienceLike['checkIns'];
		let meta = pick(`x:${id}`) as Record<string, unknown> | undefined;
		// An experience removed on one device keeps living if the other added
		// to it since; its last known details are used.
		if (!meta && (entries?.length || checkIns?.length)) meta = (L.get(`x:${id}`) ?? R.get(`x:${id}`)) as Record<string, unknown> | undefined;
		if (!meta) continue;
		experiences.push({ ...(meta as JournalExperienceLike), entries, checkIns });
	}
	const root = (pick(ROOT) ?? L.get(ROOT) ?? {}) as Record<string, unknown>;
	return normalizeJournal(withDeletions({ ...root, experiences }, mergedDeletions(local, remote, experiences)));
};

// File and key access

const parseSyncFile = (text: string): SyncFile | null => {
	if (!text.trim()) return null;
	let parsed: unknown;
	try { parsed = JSON.parse(text); } catch { throw new Error('That file is not a Fracton sync file.'); }
	if (!isRecord(parsed) || parsed.format !== SYNC_FILE_FORMAT || !isRecord(parsed.kdf) || !isRecord(parsed.cipher)) throw new Error('That file is not a Fracton sync file.');
	const kdf = parsed.kdf as Kdf;
	// Weaker settings than the app writes would mean someone changed the file.
	if (!passphraseCrypto.isDefaultStrengthKdf(kdf)) throw new Error('This sync file uses unsupported encryption settings.');
	return parsed as unknown as SyncFile;
};

// With an encrypted journal the sync key is saved sealed by the journal key, so locking
// the journal also locks the sync file. A plaintext journal keeps a non-extractable key.
let sessionKey: CryptoKey | null = null;
const getKey = async (): Promise<CryptoKey | null> => {
	if (vault.isEnabled() && !vault.isUnlocked()) { sessionKey = null; return null; }
	if (sessionKey) return sessionKey;
	if (vault.isEnabled()) {
		const sealed = await idbGet<{ nonce: string; ciphertext: string }>('sealedKey');
		if (!sealed) {
			// An unsealed key from before the journal was encrypted would outlive every lock.
			if (await idbGet<CryptoKey>('key')) await idbSet('key', null).catch(() => {});
			return null;
		}
		try {
			const opened = await vault.unseal(sealed) as { raw?: unknown };
			if (typeof opened?.raw === 'string') sessionKey = await passphraseCrypto.importKey(opened.raw);
		} catch { return null; }
		return sessionKey;
	}
	const stored = await idbGet<CryptoKey>('key');
	if (stored) sessionKey = stored;
	return sessionKey;
};
const storeKey = async (raw: string): Promise<CryptoKey> => {
	const key = await passphraseCrypto.importKey(raw);
	sessionKey = key;
	try {
		if (vault.isEnabled()) {
			await idbSet('key', null);
			if (vault.isUnlocked()) await idbSet('sealedKey', await vault.seal({ raw }));
		} else {
			await idbSet('sealedKey', null);
			await idbSet('key', key);
		}
	} catch {}
	return key;
};
const forgetKey = async () => {
	sessionKey = null;
	await idbSet('key', null).catch(() => {});
	await idbSet('sealedKey', null).catch(() => {});
};
if (typeof window !== 'undefined') window.addEventListener('dosing:vault-locked', () => { sessionKey = null; });

const decryptPayload = async (key: CryptoKey, file: SyncFile): Promise<SyncPayload> => {
	let payload: unknown;
	try { payload = await passphraseCrypto.decrypt(key, file.cipher); } catch { throw new Error('wrong-passphrase'); }
	if (!isRecord(payload)) throw new Error('The sync file is damaged.');
	return {
		journal: normalizeJournal(payload.journal),
		substanceColors: isRecord(payload.substanceColors) ? payload.substanceColors as Record<string, string> : {},
		updatedAt: String(payload.updatedAt || ''),
		...(Array.isArray(payload.gone) ? { gone: payload.gone.filter((key): key is string => typeof key === 'string') } : {}),
	};
};

const buildFile = async (key: CryptoKey, state: StoredState, payload: SyncPayload): Promise<string> => {
	const file: SyncFile = { format: SYNC_FILE_FORMAT, version: 1, kdf: { algo: 'argon2id', salt: state.salt, ...state.kdf }, cipher: await passphraseCrypto.encrypt(key, payload) };
	return JSON.stringify(file);
};

const getHandle = () => idbGet<FileHandle>('handle');
const permission = async (handle: FileHandle, ask: boolean): Promise<boolean> => {
	if (!handle.queryPermission) return true;
	if (await handle.queryPermission({ mode: 'readwrite' }) === 'granted') return true;
	if (!ask || !handle.requestPermission) return false;
	return await handle.requestPermission({ mode: 'readwrite' }) === 'granted';
};

// Status

let status: SyncStatus = { phase: 'off', mode: null, fileName: '', lastSyncAt: null, message: '', linkedSupported: false };
const setStatus = (next: Partial<SyncStatus>) => {
	const state = readState();
	status = { ...status, mode: state?.mode ?? null, fileName: state?.fileName ?? '', lastSyncAt: state?.lastSyncAt ?? null, linkedSupported: linkedSyncSupported(), ...next };
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dosing:sync-status', { detail: status }));
};
export const getSyncStatus = (): SyncStatus => {
	if (status.phase === 'off' && readState()) setStatus({ phase: 'idle' });
	else if (!readState()) status = { ...status, phase: 'off', mode: null, fileName: '', lastSyncAt: null, linkedSupported: linkedSyncSupported() };
	return status;
};

/** The journal can only be read when it is plaintext or its vault is unlocked on this page. */
const journalReadable = (): boolean => {
	if (!vault.isEnabled()) return true;
	return vault.isUnlocked() && Boolean((window as Window & { dosingVault?: unknown }).dosingVault);
};

// Core sync

/** Edits made to the same field on both devices since the last sync: the newer one was kept. */
const conflictMessage = (count: number, done: string) => count
	? `${done} ${count === 1 ? 'One field was' : `${count} fields were`} edited on both devices since the last sync; the newer edit was kept.`
	: done;

let applyingOwnWrite = false;

/** Merge the local journal with a sync payload and save locally if anything changed. */
const mergeAndSave = async (
	state: StoredState,
	base: Record<string, string> | null,
	remote: SyncPayload | null,
	conflicts = { count: 0 },
): Promise<SyncPayload> => {
	const local = normalizeJournal(journalStore.read());
	const remoteKeys = remote ? Object.keys(fingerprints(remote.journal)) : [];
	const remoteKnown = remote?.gone ? new Set([...remoteKeys, ...remote.gone]) : null;
	const merged = remote ? mergeJournals(local, remote.journal, base, { since: state.lastSyncAt, conflicts, remoteKnown }) : local;
	const colors = { ...(remote?.substanceColors || {}), ...substanceColors.read() };
	if (fingerprint(merged) !== fingerprint(local)) {
		applyingOwnWrite = true;
		try {
			if (!await journalStore.writeDurably(merged)) throw new Error('The journal could not be saved on this device.');
		} finally { applyingOwnWrite = false; }
	}
	if (remote && Object.keys(remote.substanceColors).some((key) => !(key in substanceColors.read()))) substanceColors.write(colors);
	const kept = new Set(Object.keys(fingerprints(merged)));
	const known = new Set([...(remote?.gone || []), ...remoteKeys, ...Object.keys(base || {}), ...Object.keys(fingerprints(local))]);
	const gone = [...known].filter((key) => key !== ROOT && !kept.has(key));
	return { journal: merged, substanceColors: colors, updatedAt: new Date().toISOString(), gone };
};

let running: Promise<void> | null = null;

/** Sync with the linked file. `interactive` may ask for file permission. */
export const syncNow = (options: { interactive?: boolean } = {}): Promise<void> => {
	if (running) return running;
	// Tabs of the same browser take turns, so two never write the file at once.
	const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
	const once = (run: () => Promise<void>) => locks ? locks.request('fracton-sync-file', run) as unknown as Promise<void> : run();
	running = once(async () => {
		const state = readState();
		if (!state) return setStatus({ phase: 'off', message: '' });
		if (state.mode !== 'linked') return setStatus({ phase: 'idle', message: 'Open your sync file to sync this device.' });
		if (!journalReadable()) return setStatus({ phase: 'locked', message: 'Unlock your journal to sync.' });
		const key = await getKey();
		if (!key) return setStatus({ phase: 'needs-passphrase', message: 'Enter your sync passphrase to continue.' });
		const handle = await getHandle();
		if (!handle) return setStatus({ phase: 'error', message: 'The sync file link was lost. Choose the file again.' });
		if (!await permission(handle, Boolean(options.interactive))) return setStatus({ phase: 'needs-permission', message: 'Allow Fracton to use the sync file again.' });
		setStatus({ phase: 'syncing', message: 'Syncing…' });
		try {
			const file = await handle.getFile();
			const parsed = parseSyncFile(await file.text());
			// A file synced before and empty now is still downloading (or was emptied elsewhere): never overwrite it.
			if (!parsed && state.lastSyncAt) return setStatus({ phase: 'error', message: 'The sync file is empty right now, maybe still downloading. Fracton will try again.' });
			if (parsed && parsed.kdf.salt !== state.salt) {
				// The file was recreated with another passphrase on a different device.
				await forgetKey();
				await saveStateWithBase({ ...state, salt: parsed.kdf.salt, kdf: { m: parsed.kdf.m, t: parsed.kdf.t, p: parsed.kdf.p } }, null);
				return setStatus({ phase: 'needs-passphrase', message: 'The sync file has a new passphrase. Enter it to continue.' });
			}
			const remote = parsed ? await decryptPayload(key, parsed) : null;
			const base = await readBase(state);
			const conflicts = { count: 0 };
			const result = await mergeAndSave(state, base, remote, conflicts);
			const remoteSame = remote && fingerprint(remote.journal) === fingerprint(result.journal) && fingerprint(remote.substanceColors) === fingerprint(result.substanceColors);
			let modified = file.lastModified;
			if (!remoteSame) {
				const contents = await buildFile(key, state, result);
				const writable = await handle.createWritable();
				try {
					await writable.write(contents);
					await writable.close();
				} catch (error) {
					await writable.abort?.().catch(() => {});
					throw error;
				}
				modified = await handle.getFile().then((saved) => saved.lastModified, () => modified);
			}
			// A failed write must leave the previous shared history intact for the retry.
			const current = readState();
			if (current?.mode !== 'linked' || current.salt !== state.salt) return;
			await saveStateWithBase({ ...state, lastSyncAt: result.updatedAt, lastFileModified: modified }, fingerprints(result.journal));
			setStatus({ phase: 'idle', message: conflictMessage(conflicts.count, 'Up to date.') });
		} catch (error) {
			const message = error instanceof Error && error.message === 'wrong-passphrase'
				? 'The saved passphrase no longer opens this sync file. Enter it again.'
				: `Sync failed. ${error instanceof Error ? error.message : ''}`.trim();
			if (error instanceof Error && error.message === 'wrong-passphrase') await forgetKey();
			setStatus({ phase: error instanceof Error && error.message === 'wrong-passphrase' ? 'needs-passphrase' : 'error', message });
		}
	}).finally(() => { running = null; });
	return running;
};

// Setup

export const passphraseProblem = (passphrase: string): string | null =>
	Array.from(passphrase).length < SYNC_MIN_PASSPHRASE_LENGTH || !passphrase.trim() ? `Use at least ${SYNC_MIN_PASSPHRASE_LENGTH} characters. A few random words work well.` : null;

export type PickedFile = { kind: 'new' | 'existing'; fileName: string };
let pendingHandle: FileHandle | null = null;
let pendingFile: SyncFile | null = null;

/** Step 1 (linked mode): let the user create or choose the sync file. */
export const pickSyncFile = async (kind: 'new' | 'existing'): Promise<PickedFile | null> => {
	const picker = window as PickerWindow;
	try {
		const handle = kind === 'new'
			? await picker.showSaveFilePicker!({ suggestedName: SYNC_FILE_NAME, types: pickerTypes })
			: (await picker.showOpenFilePicker!({ types: pickerTypes, multiple: false }))[0];
		if (!await permission(handle, true)) throw new Error('Fracton needs permission to read and write the sync file.');
		const parsed = parseSyncFile(await (await handle.getFile()).text());
		pendingHandle = handle;
		pendingFile = parsed;
		return { kind: parsed ? 'existing' : 'new', fileName: handle.name };
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') return null;
		throw error;
	}
};

/** Step 2 (linked mode): unlock or create the file with the passphrase, then sync. */
export const finishLinking = async (passphrase: string): Promise<void> => {
	if (!pendingHandle) throw new Error('Choose a sync file first.');
	const existing = pendingFile;
	const salt = existing ? existing.kdf.salt : passphraseCrypto.newSalt();
	const kdf = existing ? { m: existing.kdf.m, t: existing.kdf.t, p: existing.kdf.p } : passphraseCrypto.kdfParams;
	if (!existing) { const problem = passphraseProblem(passphrase); if (problem) throw new Error(problem); }
	const raw = await passphraseCrypto.deriveRawKey(passphrase, salt, kdf);
	if (existing) {
		try { await decryptPayload(await passphraseCrypto.importKey(raw), existing); } catch { throw new Error('That passphrase does not open this sync file.'); }
	}
	await idbSet('handle', pendingHandle);
	await storeKey(raw);
	await saveStateWithBase({ mode: 'linked', fileName: pendingHandle.name, salt, kdf, lastSyncAt: null, lastFileModified: null }, null);
	pendingHandle = null;
	pendingFile = null;
	await syncNow({ interactive: true });
};

/** Re-enter the passphrase for an already linked file. */
export const unlockLinked = async (passphrase: string): Promise<void> => {
	const state = readState();
	const handle = await getHandle();
	if (!state || !handle) throw new Error('Choose a sync file first.');
	await permission(handle, true);
	const parsed = parseSyncFile(await (await handle.getFile()).text());
	const raw = await passphraseCrypto.deriveRawKey(passphrase, parsed?.kdf.salt ?? state.salt, parsed ? parsed.kdf : state.kdf);
	if (parsed) { try { await decryptPayload(await passphraseCrypto.importKey(raw), parsed); } catch { throw new Error('That passphrase does not open this sync file.'); } }
	await storeKey(raw);
	await syncNow({ interactive: true });
};

/* Manual mode: merge an opened sync file (or start a new one) and return it for the user to save. */
export const syncManually = async (file: File | null, passphrase: string): Promise<{ blob: Blob; fileName: string }> => {
	if (!journalReadable()) throw new Error('Unlock your journal first.');
	const parsed = file ? parseSyncFile(await file.text()) : null;
	if (file && !parsed) throw new Error('That file is empty.');
	if (!parsed) { const problem = passphraseProblem(passphrase); if (problem) throw new Error(problem); }
	const previous = readState();
	const salt = parsed ? parsed.kdf.salt : passphraseCrypto.newSalt();
	const kdf = parsed ? { m: parsed.kdf.m, t: parsed.kdf.t, p: parsed.kdf.p } : passphraseCrypto.kdfParams;
	const key = await passphraseCrypto.deriveKey(passphrase, salt, kdf);
	let remote: SyncPayload | null = null;
	if (parsed) { try { remote = await decryptPayload(key, parsed); } catch { throw new Error('That passphrase does not open this sync file.'); } }
	const history = previous?.salt === salt ? previous : null;
	const base = history ? await readBase(history) : null;
	const state: StoredState = { mode: 'manual', fileName: file?.name || SYNC_FILE_NAME, salt, kdf, lastSyncAt: history?.lastSyncAt ?? null, lastFileModified: null };
	const conflicts = { count: 0 };
	const result = await mergeAndSave(state, base, remote, conflicts);
	const text = await buildFile(key, state, result);
	// A download can be cancelled. Only the file we actually opened is confirmed.
	await saveStateWithBase({ ...state, lastSyncAt: remote ? result.updatedAt : null }, remote ? fingerprints(remote.journal) : null);
	setStatus({ phase: 'idle', message: conflictMessage(conflicts.count, 'Merged. Save the updated file over the old one in your synced folder.') });
	return { blob: new Blob([text], { type: 'application/octet-stream' }), fileName: state.fileName };
};

/** Forget the sync file, key and history on this device. The file itself is untouched. */
export const disconnectSync = async (): Promise<void> => {
	sessionKey = null;
	await idbClear();
	writeState(null);
	setStatus({ phase: 'off', message: 'Sync is off on this device. Your sync file was not changed.' });
};

// Automatic sync

let started = false;
/** Keep a linked file in step: on start, after journal edits, on focus, and every minute. */
export const startAutoSync = (): void => {
	if (started || typeof window === 'undefined') return;
	started = true;
	let timer = 0;
	const later = (delay: number) => {
		window.clearTimeout(timer);
		timer = window.setTimeout(() => { if (readState()?.mode === 'linked') void syncNow(); }, delay);
	};
	const checkFile = async () => {
		const state = readState();
		if (state?.mode !== 'linked' || running || document.hidden) return;
		const handle = await getHandle();
		if (!handle || !await permission(handle, false)) return;
		try { if ((await handle.getFile()).lastModified !== state.lastFileModified) void syncNow(); } catch {}
	};
	window.addEventListener('dosing:journal-changed', () => { if (!applyingOwnWrite) later(2500); });
	window.addEventListener('dosing:vault-unlocked', () => { void sealPlainBase(); later(500); });
	window.addEventListener('dosing:vault-ready', () => void sealPlainBase());
	window.addEventListener('focus', () => void checkFile());
	document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkFile(); });
	window.setInterval(() => void checkFile(), 60_000);
	later(1500);
};

/**
 * The sync key is sealed with the journal key, so a new journal passphrase would leave the
 * sealed copy unopenable and sync would quietly stop. Run the passphrase change through
 * this: the key is read out first and sealed again afterwards.
 */
const aroundPassphraseChange = async (change: () => Promise<void>): Promise<void> => {
	let raw: string | null = null;
	const state = readState();
	const base = state && vault.isEnabled() && vault.isUnlocked() ? await readBase(state) : null;
	if (vault.isEnabled() && vault.isUnlocked()) {
		const sealed = await idbGet<{ nonce: string; ciphertext: string }>('sealedKey');
		if (sealed) {
			try {
				const opened = await vault.unseal(sealed) as { raw?: unknown };
				if (typeof opened?.raw === 'string') raw = opened.raw;
			} catch { raw = null; }
		}
	}
	await change();
	if (raw) await storeKey(raw);
	if (base) await storeBase(base);
};

export const journalSync = {
	status: getSyncStatus,
	aroundPassphraseChange,
	linkedSupported: linkedSyncSupported,
	pickFile: pickSyncFile,
	finishLinking,
	unlockLinked,
	syncNow,
	syncManually,
	disconnect: disconnectSync,
	startAutoSync,
	passphraseProblem,
	fileName: SYNC_FILE_NAME,
};
