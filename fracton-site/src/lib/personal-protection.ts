import { vault, type JournalLike } from './crypto/vault';

const GLOBAL_PROTECT_KEY = 'dosing.substancePersonalProtection.v2';
const LEGACY_PROTECT_KEY = 'dosing.substancePersonalProtection.v1';
const NOTES_KEY = 'dosing.substanceNotes.v1';
const OVERRIDES_KEY = 'dosing.substanceOverrides.v1';
const VAULT_KEY = 'substancePersonal';
const PROTECTION_EVENT = 'dosing:substance-personal-protection-changed';
const PERSONAL_EVENT = 'dosing:substance-personal-changed';
const PW_EVENT = 'dosing:psychonautwiki-data-changed';

type AnyRecord = Record<string, any>;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
};

const writeJson = (key: string, value: unknown) => {
  localStorage.setItem(key, JSON.stringify(value));
};

const migrateLegacyProtectionFlag = () => {
  const legacy = readJson<AnyRecord>(LEGACY_PROTECT_KEY, {});
  if (legacy && typeof legacy === 'object' && Object.values(legacy).some(Boolean)) {
    localStorage.setItem(GLOBAL_PROTECT_KEY, 'true');
  }
  try { localStorage.removeItem(LEGACY_PROTECT_KEY); } catch {}
};

const readProtectedSection = () => {
  const journal: JournalLike = vault.readJournal();
  const stored = journal[VAULT_KEY];
  const section: AnyRecord = stored && typeof stored === 'object' && !Array.isArray(stored)
    ? clone(stored as AnyRecord)
    : { version: 1, substances: {} };
  section.version = 1;
  section.substances ||= {};
  return { journal, section };
};

const publish = (enabled: boolean) => {
  window.dispatchEvent(new CustomEvent(PROTECTION_EVENT, { detail: { enabled } }));
  window.dispatchEvent(new CustomEvent(PERSONAL_EVENT, { detail: { slug: '' } }));
  window.dispatchEvent(new CustomEvent(PW_EVENT, { detail: { slug: '' } }));
  window.dispatchEvent(new CustomEvent('dosing:journal-changed'));
};

const migrateProtectedDataToPlain = async () => {
  const { journal, section } = readProtectedSection();
  const notes = readJson<AnyRecord>(NOTES_KEY, {});
  const overrides = readJson<AnyRecord>(OVERRIDES_KEY, { version: 1, substances: {} });
  overrides.version = 1;
  overrides.substances ||= {};

  for (const [key, value] of Object.entries(section.substances || {})) {
    const record = value as AnyRecord;
    if (String(record?.notesMarkdown || '').trim()) notes[key] = String(record.notesMarkdown);
    if (record?.routes && Object.keys(record.routes).length) {
      overrides.substances[key] = { routes: clone(record.routes) };
    }
  }

  section.substances = {};
  journal[VAULT_KEY] = section;
  await vault.writeJournal(journal);
  writeJson(NOTES_KEY, notes);
  writeJson(OVERRIDES_KEY, overrides);
  localStorage.setItem(GLOBAL_PROTECT_KEY, 'false');
  publish(false);
};

export const isPersonalProtectionEnabled = () => {
  migrateLegacyProtectionFlag();
  try { return localStorage.getItem(GLOBAL_PROTECT_KEY) === 'true'; }
  catch { return false; }
};

export const setPersonalProtectionEnabled = async (enabled: boolean) => {
  migrateLegacyProtectionFlag();
  if (!vault.isEnabled()) throw new Error('no-vault');
  if (!vault.isUnlocked()) throw new Error('locked');
  if (enabled === isPersonalProtectionEnabled()) return;

  if (!enabled) {
    await migrateProtectedDataToPlain();
    return;
  }

  const { journal, section } = readProtectedSection();
  const notes = readJson<AnyRecord>(NOTES_KEY, {});
  const overrides = readJson<AnyRecord>(OVERRIDES_KEY, { version: 1, substances: {} });
  const keys = new Set([
    ...Object.keys(notes || {}),
    ...Object.keys(overrides?.substances || {}),
  ]);

  for (const key of keys) {
    const current = clone(section.substances[key] || { notesMarkdown: '', routes: {} });
    const notesMarkdown = String(notes?.[key] || current.notesMarkdown || '');
    const routes = {
      ...(current.routes || {}),
      ...(overrides?.substances?.[key]?.routes || {}),
    };
    if (notesMarkdown.trim() || Object.keys(routes).length) {
      section.substances[key] = {
        notesMarkdown,
        routes: clone(routes),
        updatedAt: new Date().toISOString(),
      };
    }
  }

  journal[VAULT_KEY] = section;
  await vault.writeJournal(journal);
  writeJson(NOTES_KEY, {});
  writeJson(OVERRIDES_KEY, { version: 1, substances: {} });
  localStorage.setItem(GLOBAL_PROTECT_KEY, 'true');
  publish(true);
};

// Turning journal encryption off also moves protected Personal values back to normal storage.
if (typeof window !== 'undefined') {
  window.addEventListener('dosing:vault-locked', () => {
    if (vault.isEnabled() || !isPersonalProtectionEnabled()) return;
    void migrateProtectedDataToPlain().catch((error) => {
      console.error('Could not migrate Personal data after disabling Journal encryption', error);
    });
  });
}
