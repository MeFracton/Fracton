import { writeStorageJson } from '../client/storage';
import { normalizeJournalCheckIn, normalizeJournalSummary, type JournalCheckInLike, type JournalSummaryLike } from './check-ins';
import { recordJournalEdits } from './edit-history';

export const JOURNAL_KEY = 'dosing.journal.v1';

export interface JournalEntryLike {
	id: string;
	[key: string]: unknown;
}

export interface JournalExperienceLike {
	id: string;
	name: string;
	entries?: JournalEntryLike[];
	checkIns?: JournalCheckInLike[];
	summary?: JournalSummaryLike | null;
	[key: string]: unknown;
}

export interface JournalDataLike {
	experiences: JournalExperienceLike[];
	[key: string]: unknown;
}

interface JournalVaultLike {
	isEnabled(): boolean;
	isUnlocked(): boolean;
	readJournal(): unknown;
	writeJournal(data: JournalDataLike): void | Promise<void>;
}

const getVault = (): JournalVaultLike | undefined => {
	if (typeof window === 'undefined') return undefined;
	return (window as Window & { dosingVault?: JournalVaultLike }).dosingVault;
};

let cachedMode: 'plaintext' | 'vault' | null = null;
let cachedPlaintextRaw: string | null = null;
let cachedJournal: JournalDataLike | null = null;
let cacheEventsBound = false;
// The journal as last read or saved, kept as text so in-place edits to the cache can't change it.
// Saves compare against it to record edit times and deletions for sync.
let savedBaseline: string | null = null;

const clearJournalCache = (): void => {
	cachedMode = null;
	cachedPlaintextRaw = null;
	cachedJournal = null;
	savedBaseline = null;
};

const rememberBaseline = (journal: JournalDataLike) => {
	try { savedBaseline = JSON.stringify(journal); } catch { savedBaseline = null; }
};

const bindCacheInvalidation = (): void => {
	if (typeof window === 'undefined' || cacheEventsBound) return;
	cacheEventsBound = true;
	window.addEventListener('dosing:vault-unlocked', clearJournalCache);
	window.addEventListener('dosing:vault-locked', clearJournalCache);
	window.addEventListener('dosing:vault-ready', clearJournalCache);
	window.addEventListener('dosing:journal-changed', (event) => {
		if (!(event instanceof CustomEvent) || event.detail?.cacheValid !== true) clearJournalCache();
	});
};

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(
	value && typeof value === 'object' && !Array.isArray(value),
);

const asText = (value: unknown): string => value == null ? '' : String(value).trim();

const normalizeEntryTime = (value: unknown): unknown => {
	if (typeof value === 'number' && Number.isFinite(value)) {
		const milliseconds = Math.abs(value) < 100_000_000_000 ? value * 1000 : value;
		const date = new Date(milliseconds);
		return Number.isFinite(date.getTime()) ? date.toISOString() : String(value);
	}
	if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim())) {
		const numeric = Number(value);
		if (Number.isFinite(numeric)) return normalizeEntryTime(numeric);
	}
	return value == null ? '' : String(value);
};

const normalizeJournalEntry = (value: unknown): JournalEntryLike | null => {
	if (!isRecord(value)) return null;
	const id = asText(value.id);
	if (!id) return null;
	const substance = asText(value.substance);
	const substanceSlug = asText(value.substanceSlug) || substance.toLowerCase().replace(/\s+/g, '-');
	return {
		...value,
		id,
		time: normalizeEntryTime(value.time),
		substance,
		substanceSlug,
		substanceHref: asText(value.substanceHref),
		pwSlug: asText(value.pwSlug) || substanceSlug,
		isPwOnly: Boolean(value.isPwOnly),
		roa: asText(value.roa),
		roaIsCustom: Boolean(value.roaIsCustom),
		dose: value.dose === undefined ? null : value.dose,
		unit: asText(value.unit),
		// Fields the Journal wizard writes; older imports get the same shape.
		timing: isRecord(value.timing) ? value.timing : null,
		timingSource: value.timingSource == null ? null : asText(value.timingSource) || null,
		liveLogEnabled: Boolean(value.liveLogEnabled),
		moneySpent: isRecord(value.moneySpent) ? value.moneySpent : null,
		notes: value.notes == null ? '' : String(value.notes),
	};
};

const normalizeJournalExperience = (value: unknown): JournalExperienceLike | null => {
	if (!isRecord(value)) return null;
	const id = asText(value.id);
	const name = asText(value.name);
	if (!id || !name) return null;
	const normalized: JournalExperienceLike = {
		...value,
		id,
		name,
		entries: Array.isArray(value.entries)
			? value.entries.map(normalizeJournalEntry).filter((entry): entry is JournalEntryLike => entry !== null)
			: [],
		checkIns: Array.isArray(value.checkIns)
			? value.checkIns
				.map((checkIn, index) => normalizeJournalCheckIn(checkIn, `checkin-${id}-${index}`))
				.filter((checkIn): checkIn is JournalCheckInLike => checkIn !== null)
			: [],
	};
	if (value.summary !== undefined) normalized.summary = normalizeJournalSummary(value.summary);
	return normalized;
};

export const normalizeJournal = (value: unknown): JournalDataLike => {
	const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};
	const experiences = Array.isArray(data.experiences)
		? data.experiences.map(normalizeJournalExperience).filter((entry): entry is JournalExperienceLike => entry !== null)
		: [];
	// Keep unknown fields: PsychonautWiki exports carry colours, custom units and metadata that must survive a round trip.
	const normalized: JournalDataLike = { experiences };
	for (const [key, field] of Object.entries(data)) {
		if (key !== 'experiences') normalized[key] = field;
	}
	return normalized;
};

export const readJournal = (): JournalDataLike => {
	bindCacheInvalidation();
	const vault = getVault();
	if (vault?.isEnabled()) {
		if (!vault.isUnlocked()) {
			clearJournalCache();
			return { experiences: [] };
		}
		if (cachedMode === 'vault' && cachedJournal) return cachedJournal;
		try {
			cachedJournal = normalizeJournal(vault.readJournal());
			rememberBaseline(cachedJournal);
			cachedMode = 'vault';
			cachedPlaintextRaw = null;
			return cachedJournal;
		} catch {
			return { experiences: [] };
		}
	}
	if (typeof localStorage === 'undefined') return { experiences: [] };
	try {
		const raw = localStorage.getItem(JOURNAL_KEY);
		if (cachedMode === 'plaintext' && cachedJournal && raw === cachedPlaintextRaw) return cachedJournal;
		cachedJournal = normalizeJournal(raw ? JSON.parse(raw) : {});
		rememberBaseline(cachedJournal);
		cachedMode = 'plaintext';
		cachedPlaintextRaw = raw;
		return cachedJournal;
	} catch {
		return { experiences: [] };
	}
};

/** The last read or saved journal; reads it first if nothing is cached. Null when it can't be read. */
const baselineForWrite = (): JournalDataLike | null => {
	if (savedBaseline === null) readJournal();
	if (savedBaseline === null) return null;
	try { return JSON.parse(savedBaseline) as JournalDataLike; } catch { return null; }
};

export const writeJournal = (data: JournalDataLike): boolean => {
	// The cached journal from read() is already normalised, so skip rebuilding it before the vault write.
	const normalized = recordJournalEdits(baselineForWrite(), data === cachedJournal ? data : normalizeJournal(data));
	const vault = getVault();
	if (vault?.isEnabled()) {
		if (!vault.isUnlocked()) return false;
		try {
			vault.writeJournal(normalized);
		} catch {
			return false;
		}
	} else if (!writeStorageJson(JOURNAL_KEY, normalized)) {
		return false;
	}
	cachedJournal = normalized;
	rememberBaseline(normalized);
	cachedMode = vault?.isEnabled() ? 'vault' : 'plaintext';
	cachedPlaintextRaw = cachedMode === 'plaintext' ? JSON.stringify(normalized) : null;
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dosing:journal-changed', { detail: { cacheValid: true } }));
	return true;
};

/* Persist before reporting success. Use for flows that navigate, close or export right after a write. */
export const writeJournalDurably = async (data: JournalDataLike): Promise<boolean> => {
	const normalized = recordJournalEdits(baselineForWrite(), data === cachedJournal ? data : normalizeJournal(data));
	const vault = getVault();
	if (vault?.isEnabled()) {
		if (!vault.isUnlocked()) return false;
		try {
			await vault.writeJournal(normalized);
		} catch {
			return false;
		}
	} else if (!writeStorageJson(JOURNAL_KEY, normalized)) {
		return false;
	}
	cachedJournal = normalized;
	rememberBaseline(normalized);
	cachedMode = vault?.isEnabled() ? 'vault' : 'plaintext';
	cachedPlaintextRaw = cachedMode === 'plaintext' ? JSON.stringify(normalized) : null;
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('dosing:journal-changed', { detail: { cacheValid: true } }));
	return true;
};

export const journalStore = {
	key: JOURNAL_KEY,
	normalize: normalizeJournal,
	invalidate: clearJournalCache,
	read: readJournal,
	write: writeJournal,
	writeDurably: writeJournalDurably,
};
