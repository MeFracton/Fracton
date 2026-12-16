import { readStorageJson, readStorageText, removeStorage, writeStorageJson, writeStorageText } from '../client/storage';
import { favourites, recentSubstances } from '../favourites';
import { isPersonalProtectionEnabled } from '../personal-protection';
import { accentPreferences } from '../preferences/accent';
import { currencyPreferences } from '../preferences/currency';
import { themePreferences } from '../preferences/theme';
import type { JournalDataLike } from './store';

const NOTES_KEY = 'dosing.substanceNotes.v1';
const OVERRIDES_KEY = 'dosing.substanceOverrides.v1';
const VAULT_KEY = 'substancePersonal';

type PersonalRecord = { notesMarkdown?: string; routes?: Record<string, unknown> };
type PersonalSection = { version: 1; substances: Record<string, PersonalRecord> };

const record = (value: unknown): Record<string, unknown> =>
	value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const validKey = (value: string) => /^[a-z0-9-]+$/.test(value);

const personalSection = (value: unknown): PersonalSection => ({
	version: 1,
	substances: Object.fromEntries(Object.entries(record(record(value).substances))
		.filter(([slug]) => validKey(slug))
		.map(([slug, entry]) => {
			const item = record(entry);
			const routes = Object.fromEntries(Object.entries(record(item.routes))
				.filter(([route, patch]) => validKey(route) && Object.keys(record(patch)).length > 0));
			return [slug, {
				...(typeof item.notesMarkdown === 'string' ? { notesMarkdown: item.notesMarkdown } : {}),
				...(Object.keys(routes).length ? { routes } : {}),
			}];
		})),
});

const readPersonal = (journal: JournalDataLike): PersonalSection => {
	if (isPersonalProtectionEnabled()) return personalSection(journal[VAULT_KEY]);
	const notes = record(readStorageJson(NOTES_KEY, {}));
	const overrides = record(record(readStorageJson(OVERRIDES_KEY, {})).substances);
	const slugs = new Set([...Object.keys(notes), ...Object.keys(overrides)]);
	return personalSection({ substances: Object.fromEntries([...slugs].map((slug) => [slug, {
		notesMarkdown: notes[slug],
		routes: record(overrides[slug]).routes,
	}])) });
};

const mergePersonal = (current: JournalDataLike, incoming: JournalDataLike, replace: boolean): PersonalSection => {
	const existing = readPersonal(current);
	if (!Object.hasOwn(incoming, VAULT_KEY)) return existing;
	const imported = personalSection(incoming[VAULT_KEY]);
	if (replace) return imported;
	for (const [slug, value] of Object.entries(imported.substances)) {
		const prior = existing.substances[slug];
		existing.substances[slug] = {
			notesMarkdown: prior?.notesMarkdown || value.notesMarkdown,
			routes: { ...value.routes, ...prior?.routes },
		};
	}
	return existing;
};

const writePersonal = (section: PersonalSection): void => {
	if (isPersonalProtectionEnabled()) return;
	const notes = Object.fromEntries(Object.entries(section.substances)
		.filter(([, item]) => item.notesMarkdown?.trim())
		.map(([slug, item]) => [slug, item.notesMarkdown]));
	const substances = Object.fromEntries(Object.entries(section.substances)
		.filter(([, item]) => Object.keys(item.routes || {}).length)
		.map(([slug, item]) => [slug, { routes: item.routes }]));
	const previous = readStorageText(NOTES_KEY);
	if (!writeStorageJson(NOTES_KEY, notes)) throw new Error('Personal notes could not be saved.');
	if (!writeStorageJson(OVERRIDES_KEY, { version: 1, substances })) {
		if (previous === null) removeStorage(NOTES_KEY);
		else writeStorageText(NOTES_KEY, previous);
		throw new Error('Personal values could not be saved.');
	}
	window.dispatchEvent(new CustomEvent('dosing:substance-personal-changed', { detail: { slug: '' } }));
	window.dispatchEvent(new CustomEvent('dosing:psychonautwiki-data-changed', { detail: { slug: '' } }));
};

const portablePath = (value: unknown): string => {
	const path = text(value);
	if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return '';
	try {
		const url = new URL(path, 'https://fracton.me');
		return url.origin === 'https://fracton.me' ? url.pathname + url.search + url.hash : '';
	} catch {
		return '';
	}
};

const readPreferences = () => ({
	theme: themePreferences.getMode(),
	accent: accentPreferences.get(),
	currency: currencyPreferences.get(),
	favourites: favourites.read(),
	recentSubstances: recentSubstances.read(),
});

const applyPreferences = (value: unknown, replace: boolean): void => {
	const imported = record(value);
	if (Array.isArray(imported.favourites)) {
		const entries = imported.favourites.map(record).map((item) => ({
			url: portablePath(item.url),
			title: text(item.title),
			tagline: text(item.tagline),
			tags: Array.isArray(item.tags) ? item.tags.map(text).filter(Boolean) : [],
		})).filter((item) => item.url && item.title);
		const all = replace ? entries : [...favourites.read(), ...entries];
		const merged = [];
		const seen = new Set<string>();
		for (const item of all) {
			const key = favourites.normalizeHref(item.url);
			if (seen.has(key)) continue;
			seen.add(key);
			merged.push(item);
		}
		if (!writeStorageJson(favourites.key, merged)) throw new Error('Favourites could not be saved.');
		window.dispatchEvent(new CustomEvent('dosing:favourites-changed'));
	}
	if (Array.isArray(imported.recentSubstances)) {
		const entries = imported.recentSubstances.map(record).map((item) => ({
			href: portablePath(item.href),
			title: text(item.title),
			viewedAt: text(item.viewedAt),
		})).filter((item) => /^\/substances\/[^/]+\/$/.test(item.href) && item.title);
		const all = replace ? entries : [...recentSubstances.read(), ...entries];
		const seen = new Set<string>();
		const merged = all.sort((a, b) => text(b.viewedAt).localeCompare(text(a.viewedAt)))
			.filter((item) => {
				if (!item.href || seen.has(item.href)) return false;
				seen.add(item.href);
				return true;
			})
			.slice(0, recentSubstances.limit);
		if (!writeStorageJson(recentSubstances.key, merged)) throw new Error('Recently viewed substances could not be saved.');
		window.dispatchEvent(new CustomEvent('dosing:recent-substances-changed'));
	}
	const theme = imported.theme;
	if ((theme === 'system' || theme === 'light' || theme === 'dark') &&
		(replace || !readStorageText(themePreferences.keys.mode) && !readStorageText(themePreferences.keys.theme))) {
		themePreferences.setMode(theme);
	}
	const accent = imported.accent;
	if (accentPreferences.isValid(accent) && (replace || !readStorageText(accentPreferences.key))) {
		accentPreferences.set(accent);
	}
	const currency = text(imported.currency).toUpperCase();
	if (/^[A-Z]{3}$/.test(currency) && (replace || !readStorageText(currencyPreferences.key))) currencyPreferences.set(currency);
};

export const journalTransfer = {
	attachPersonal: (journal: JournalDataLike): JournalDataLike => ({ ...journal, [VAULT_KEY]: readPersonal(journal) }),
	preparePersonal: (next: JournalDataLike, current: JournalDataLike, incoming: JournalDataLike, replace: boolean) => {
		const section = mergePersonal(current, incoming, replace);
		if (isPersonalProtectionEnabled()) next[VAULT_KEY] = section;
		else delete next[VAULT_KEY];
		return Object.hasOwn(incoming, VAULT_KEY) ? section : null;
	},
	writePersonal,
	readPreferences,
	applyPreferences,
};
