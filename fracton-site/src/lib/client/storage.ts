export const readStorageJson = <T>(key: string, fallback: T): T => {
	if (typeof localStorage === 'undefined') return fallback;
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) as T : fallback;
	} catch {
		return fallback;
	}
};

export const writeStorageJson = (key: string, value: unknown): boolean => {
	if (typeof localStorage === 'undefined') return false;
	try {
		localStorage.setItem(key, JSON.stringify(value));
		return true;
	} catch {
		return false;
	}
};

export const readStorageText = (key: string): string | null => {
	if (typeof localStorage === 'undefined') return null;
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
};

export const writeStorageText = (key: string, value: string): boolean => {
	if (typeof localStorage === 'undefined') return false;
	try {
		localStorage.setItem(key, value);
		return true;
	} catch {
		return false;
	}
};

export const removeStorage = (key: string): boolean => {
	if (typeof localStorage === 'undefined') return false;
	try {
		localStorage.removeItem(key);
		return true;
	} catch {
		return false;
	}
};
