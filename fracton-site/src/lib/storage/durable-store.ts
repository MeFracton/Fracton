export type DurableStorageBackend = 'indexeddb' | 'localStorage';

export interface DurableWriteResult {
	backend: DurableStorageBackend;
}

export interface PersistenceStatus {
	supported: boolean;
	persisted: boolean;
	native: boolean;
}

const DB_NAME = 'dosely-data';
const DB_VERSION = 1;
const STORE_NAME = 'key-value';

const localStorageAvailable = () => typeof localStorage !== 'undefined';

const parseLocalValue = <T>(key: string): T | null => {
	if (!localStorageAvailable()) return null;
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) as T : null;
	} catch {
		return null;
	}
};

const writeLocalValue = (key: string, value: unknown): void => {
	if (!localStorageAvailable()) throw new Error('Local storage is unavailable.');
	const serialized = JSON.stringify(value);
	try {
		localStorage.setItem(key, serialized);
		if (localStorage.getItem(key) !== serialized) throw new Error('Stored value could not be verified.');
	} catch (error) {
		const detail = error instanceof Error && error.message ? ` ${error.message}` : '';
		throw new Error(`Fracton could not save data on this device.${detail}`);
	}
};

const openDatabase = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
	if (typeof indexedDB === 'undefined') {
		reject(new Error('IndexedDB is unavailable.'));
		return;
	}
	const request = indexedDB.open(DB_NAME, DB_VERSION);
	request.onupgradeneeded = () => {
		if (!request.result.objectStoreNames.contains(STORE_NAME)) {
			request.result.createObjectStore(STORE_NAME);
		}
	};
	request.onsuccess = () => resolve(request.result);
	request.onerror = () => reject(request.error || new Error('Could not open IndexedDB.'));
	request.onblocked = () => reject(new Error('IndexedDB is blocked by another open Fracton tab.'));
});

const readIndexedValue = async <T>(key: string): Promise<T | null> => {
	const db = await openDatabase();
	try {
		return await new Promise<T | null>((resolve, reject) => {
			const transaction = db.transaction(STORE_NAME, 'readonly');
			const request = transaction.objectStore(STORE_NAME).get(key);
			request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
			request.onerror = () => reject(request.error || transaction.error || new Error('IndexedDB read failed.'));
			transaction.onabort = () => reject(transaction.error || new Error('IndexedDB read was aborted.'));
		});
	} finally {
		db.close();
	}
};

const writeIndexedValue = async (key: string, value: unknown): Promise<void> => {
	const db = await openDatabase();
	try {
		await new Promise<void>((resolve, reject) => {
			const transaction = db.transaction(STORE_NAME, 'readwrite');
			transaction.objectStore(STORE_NAME).put(value, key);
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error || new Error('IndexedDB write failed.'));
			transaction.onabort = () => reject(transaction.error || new Error('IndexedDB write was aborted.'));
		});
	} finally {
		db.close();
	}

	if (await readIndexedValue(key) == null) {
		throw new Error('IndexedDB write could not be verified.');
	}
};

const fallbackMarkerKey = (key: string) => `${key}.__fallbackAt`;

const hasFallbackMarker = (key: string): boolean => {
	if (!localStorageAvailable()) return false;
	try {
		return localStorage.getItem(fallbackMarkerKey(key)) !== null;
	} catch {
		return false;
	}
};

const clearLocalFallback = (key: string): void => {
	if (!localStorageAvailable()) return;
	try { localStorage.removeItem(key); } catch {}
	try { localStorage.removeItem(fallbackMarkerKey(key)); } catch {}
};

/* Read from IndexedDB, migrating an older or newer-fallback localStorage value. localStorage stays as a fallback. */
export const readDurableJson = async <T>(key: string): Promise<T | null> => {
	if (hasFallbackMarker(key)) {
		const fallback = parseLocalValue<T>(key);
		if (fallback != null) {
			try {
				await writeIndexedValue(key, fallback);
				clearLocalFallback(key);
			} catch {
			}
			return fallback;
		}
		try { localStorage.removeItem(fallbackMarkerKey(key)); } catch {}
	}

	try {
		const stored = await readIndexedValue<T>(key);
		if (stored != null) return stored;
	} catch {
	}

	const legacy = parseLocalValue<T>(key);
	if (legacy == null) return null;
	try {
		await writeIndexedValue(key, legacy);
		clearLocalFallback(key);
	} catch {
	}
	return legacy;
};

/** Writes and verifies a structured value before returning success. */
export const writeDurableJson = async (key: string, value: unknown): Promise<DurableWriteResult> => {
	try {
		await writeIndexedValue(key, value);
		clearLocalFallback(key);
		return { backend: 'indexeddb' };
	} catch (indexedDbError) {
		try {
			writeLocalValue(key, value);
			try { localStorage.setItem(fallbackMarkerKey(key), String(Date.now())); } catch {}
			return { backend: 'localStorage' };
		} catch (localError) {
			const indexedDetail = indexedDbError instanceof Error ? indexedDbError.message : 'IndexedDB failed.';
			const localDetail = localError instanceof Error ? localError.message : 'Local storage failed.';
			throw new Error(`Fracton could not save data. ${indexedDetail} ${localDetail}`);
		}
	}
};

export const removeDurableValue = async (key: string): Promise<void> => {
	clearLocalFallback(key);
	try {
		const db = await openDatabase();
		try {
			await new Promise<void>((resolve, reject) => {
				const transaction = db.transaction(STORE_NAME, 'readwrite');
				transaction.objectStore(STORE_NAME).delete(key);
				transaction.oncomplete = () => resolve();
				transaction.onerror = () => reject(transaction.error || new Error('IndexedDB delete failed.'));
				transaction.onabort = () => reject(transaction.error || new Error('IndexedDB delete was aborted.'));
			});
		} finally {
			db.close();
		}
	} catch {
	}
};

const isNativeApp = (): boolean => {
	try {
		return Boolean((window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
	} catch {
		return false;
	}
};

export const isInstalledWebApp = (): boolean => {
	if (typeof window === 'undefined') return false;
	try {
		return Boolean(
			(typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
			|| (navigator as Navigator & { standalone?: boolean }).standalone === true,
		);
	} catch {
		return false;
	}
};

export const getPersistenceStatus = async (): Promise<PersistenceStatus> => {
	const native = typeof window !== 'undefined' && isNativeApp();
	if (native) return { supported: true, persisted: true, native: true };
	const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
	if (!storage || typeof storage.persisted !== 'function') {
		return { supported: false, persisted: false, native: false };
	}
	try {
		return { supported: typeof storage.persist === 'function', persisted: await storage.persisted(), native: false };
	} catch {
		return { supported: false, persisted: false, native: false };
	}
};

export const requestPersistentStorage = async (): Promise<PersistenceStatus> => {
	const current = await getPersistenceStatus();
	if (current.native || current.persisted || !current.supported) return current;
	try {
		const persisted = await navigator.storage.persist();
		return { supported: true, persisted, native: false };
	} catch {
		return { supported: true, persisted: false, native: false };
	}
};

/**
 * How this browser decides on persistent storage:
 * - 'native': the Android/iOS app keeps data in private app storage.
 * - 'prompt': Firefox asks the user with its own permission prompt.
 * - 'automatic': Chrome, Edge and Safari never ask. They grant or refuse on
 *   their own (installed apps, sites used often), so a request button can only
 *   end in a refusal the user cannot do anything about.
 * - 'unsupported': no persistent-storage API.
 */
export type PersistenceMode = 'native' | 'prompt' | 'automatic' | 'unsupported';

export const getPersistenceMode = (status: PersistenceStatus): PersistenceMode => {
	if (status.native) return 'native';
	if (!status.supported) return 'unsupported';
	const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
	return /Firefox\//.test(ua) && !/Seamonkey/i.test(ua) ? 'prompt' : 'automatic';
};

const browserName = () => {
	const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
	if (/Edg\//.test(ua)) return 'Edge';
	if (/Chrome\/|CriOS/.test(ua)) return 'Chrome';
	if (/Safari\//.test(ua)) return 'Safari';
	return 'Your browser';
};

/** One plain sentence describing the current state and what, if anything, the user can do. */
export const describePersistence = (status: PersistenceStatus): string => {
	const mode = getPersistenceMode(status);
	if (mode === 'native') return 'The app keeps your data in its own private storage, so the system won’t clear it to free up space.';
	if (status.persisted) return 'On. Your browser won’t clear Fracton’s data to free up space.';
	if (mode === 'unsupported') return 'This browser has no storage protection. Your data is kept, but the browser may clear it when the device runs low on space. Keep a backup or set up sync.';
	if (mode === 'prompt') return 'Off. Turn it on and Firefox will ask whether Fracton may keep its data.';
	const name = browserName();
	const how = name === 'Safari'
		? 'Safari turns it on by itself for apps added to the Home Screen or Dock'
		: `${name} turns it on by itself, usually for installed apps and sites you use often`;
	return `Off for now. ${how}; there’s no setting for it. Until then, keep a backup or set up sync.`;
};

let silentRequest: Promise<PersistenceStatus> | null = null;

/**
 * Asks quietly where the browser decides on its own. Never call this in
 * 'prompt' mode outside a user action, since Firefox would show its prompt.
 */
export const requestPersistenceSilently = (): Promise<PersistenceStatus> => {
	silentRequest ??= getPersistenceStatus().then((status) =>
		getPersistenceMode(status) === 'automatic' && !status.persisted ? requestPersistentStorage() : status,
	).catch(() => getPersistenceStatus());
	return silentRequest;
};
