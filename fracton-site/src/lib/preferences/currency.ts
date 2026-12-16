import { readStorageText, writeStorageText } from '../client/storage';

export interface CurrencyOption {
	code: string;
	symbol: string;
	label: string;
	searchText: string;
}

export const CURRENCY_KEY = 'dosing.currency.v1';

export const FALLBACK_CURRENCY_OPTIONS: CurrencyOption[] = [
	{ code: 'EUR', symbol: '€', label: 'Euro', searchText: 'eur euro €' },
	{ code: 'USD', symbol: '$', label: 'US dollar', searchText: 'usd us dollar $' },
	{ code: 'GBP', symbol: '£', label: 'Pound sterling', searchText: 'gbp pound sterling £' },
	{ code: 'CHF', symbol: 'CHF', label: 'Swiss franc', searchText: 'chf swiss franc' },
	{ code: 'CAD', symbol: '$', label: 'Canadian dollar', searchText: 'cad canadian dollar $' },
	{ code: 'AUD', symbol: '$', label: 'Australian dollar', searchText: 'aud australian dollar $' },
	{ code: 'NZD', symbol: '$', label: 'New Zealand dollar', searchText: 'nzd new zealand dollar $' },
	{ code: 'SEK', symbol: 'kr', label: 'Swedish krona', searchText: 'sek swedish krona kr' },
	{ code: 'NOK', symbol: 'kr', label: 'Norwegian krone', searchText: 'nok norwegian krone kr' },
	{ code: 'DKK', symbol: 'kr', label: 'Danish krone', searchText: 'dkk danish krone kr' },
];

let currencyOptionsPromise: Promise<CurrencyOption[]> | null = null;
let currencyOptionsCache: CurrencyOption[] | null = null;

export const normalizeCurrency = (currency: unknown): string => {
	const code = String(currency ?? '').toUpperCase().trim();
	return /^[A-Z]{3}$/.test(code) ? code : 'EUR';
};

export const decodeCurrencySymbolHex = (hexString: unknown): string => {
	const parts = String(hexString ?? '').split(';').map((part) => part.trim()).filter(Boolean);
	const output: string[] = [];
	for (const part of parts) {
		const codePoint = Number.parseInt(part, 16);
		if (!Number.isFinite(codePoint)) continue;
		try {
			output.push(String.fromCodePoint(codePoint));
		} catch {
			// Ignore invalid code points from the source dataset.
		}
	}
	return output.join('');
};

export const getPreferredCurrency = (overrideKey?: string): string => {
	const override = overrideKey ? readStorageText(overrideKey) : null;
	return normalizeCurrency(override || readStorageText(CURRENCY_KEY));
};

export const setPreferredCurrency = (currency: unknown, overrideKey?: string): string => {
	const normalized = normalizeCurrency(currency);
	writeStorageText(CURRENCY_KEY, normalized);
	if (overrideKey) writeStorageText(overrideKey, normalized);
	if (typeof window !== 'undefined') {
		window.dispatchEvent(new CustomEvent('dosing:currency-changed', { detail: { currency: normalized } }));
	}
	return normalized;
};

export const loadCurrencyOptions = async (): Promise<CurrencyOption[]> => {
	if (currencyOptionsCache) return currencyOptionsCache;
	if (currencyOptionsPromise) return currencyOptionsPromise;
	currencyOptionsPromise = (async () => {
		try {
			const response = await fetch('/world_currencies.json');
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const data = await response.json() as Record<string, Record<string, unknown>>;
			const options = Object.values(data ?? {})
				.map((item) => {
					const code = normalizeCurrency(item?.alpha3);
					const label = String(item?.langEN || code).trim();
					const symbol = decodeCurrencySymbolHex(item?.symbol_hex) || code;
					return { code, symbol, label, searchText: `${code} ${label} ${symbol}`.toLowerCase() };
				})
				.sort((left, right) => left.code.localeCompare(right.code));
			currencyOptionsCache = options.length ? options : FALLBACK_CURRENCY_OPTIONS.map((item) => ({ ...item }));
		} catch {
			currencyOptionsCache = FALLBACK_CURRENCY_OPTIONS.map((item) => ({ ...item }));
		}
		return currencyOptionsCache;
	})();
	return currencyOptionsPromise;
};

const optionsForLookup = (): CurrencyOption[] => currencyOptionsCache || FALLBACK_CURRENCY_OPTIONS;

export const currencySymbolFor = (currency: unknown): string => {
	const code = normalizeCurrency(currency);
	return optionsForLookup().find((item) => item.code === code)?.symbol || code;
};

export const currencyOptionLabel = (currency: unknown): string => {
	const code = normalizeCurrency(currency);
	const option = optionsForLookup().find((item) => item.code === code);
	return option ? `${option.symbol} ${option.code} — ${option.label}` : '€ EUR — Euro';
};

export const currencyPreferences = {
	key: CURRENCY_KEY,
	fallbackOptions: FALLBACK_CURRENCY_OPTIONS,
	normalize: normalizeCurrency,
	get: getPreferredCurrency,
	set: setPreferredCurrency,
	loadOptions: loadCurrencyOptions,
	symbolFor: currencySymbolFor,
	optionLabel: currencyOptionLabel,
};

