import { readStorageText, writeStorageText, removeStorage } from '../client/storage';
import COUNTRIES from '../../generated/countries.json';

/**
 * The person's country, used only to open the Legality map on it. Stays on the device.
 * Not set: the phone's region (from its language setting) is used when we know the country.
 * 'none': the person chose not to set one; the map then opens on the last country they checked,
 * or on the whole world.
 */
export const HOME_COUNTRY_KEY = 'dosing.homeCountry.v1';
export const HOME_COUNTRY_EVENT = 'dosing:home-country-changed';
const LAST_COUNTRY_KEY = 'dosing.legality.lastCountry.v1';
const NONE = 'none';

export type Country = { c: string; n: string };
export const countries: Country[] = COUNTRIES as Country[];
const byCode = new Map(countries.map((country) => [country.c, country]));

export const countryByCode = (code: string | null | undefined): Country | null => (code ? byCode.get(code.toUpperCase()) || null : null);

/** The country from the phone's or browser's region setting, e.g. nl-NL → Netherlands. */
export function deviceCountry(): Country | null {
	if (typeof navigator === 'undefined') return null;
	const tags = [...(navigator.languages || []), navigator.language, Intl.DateTimeFormat().resolvedOptions().locale];
	for (const tag of tags) {
		if (!tag) continue;
		try {
			// Only a region the settings name (nl-NL), never one guessed from the language alone (nl).
			const country = countryByCode(new Intl.Locale(tag).region || null);
			if (country) return country;
		} catch {}
	}
	return null;
}

/** 'device': not set, using the phone's region. 'chosen': picked by the person. 'none': chose not to set one. */
export type HomeCountryState = { country: Country | null; source: 'device' | 'chosen' | 'none' };

export function getHomeCountry(): HomeCountryState {
	const stored = readStorageText(HOME_COUNTRY_KEY);
	if (stored === NONE) return { country: null, source: 'none' };
	const chosen = countryByCode(stored);
	if (chosen) return { country: chosen, source: 'chosen' };
	return { country: deviceCountry(), source: 'device' };
}

/** A country code, null to go back to the phone's region, or 'none' for no country. */
export function setHomeCountry(code: string | null): void {
	if (code === null) removeStorage(HOME_COUNTRY_KEY);
	else writeStorageText(HOME_COUNTRY_KEY, code === NONE ? NONE : code.toUpperCase());
	if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HOME_COUNTRY_EVENT));
}

export const getLastCountry = (): string | null => readStorageText(LAST_COUNTRY_KEY);
export const setLastCountry = (code: string): void => { writeStorageText(LAST_COUNTRY_KEY, code); };

