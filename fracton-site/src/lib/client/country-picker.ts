import { openAppSheet } from './app-sheet';
import { escapeHtml } from './html';
import { countries, deviceCountry, getHomeCountry, setHomeCountry, HOME_COUNTRY_EVENT } from '../preferences/home-country';

const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>';
const NO_COUNTRY_NOTE = 'The map opens on the whole world, then on the last country you checked';

/** Opens the "Your country" sheet. Resolves true when the person picked something. */
export function openCountryPicker(): Promise<boolean> {
	return new Promise((resolve) => {
		let picked = false;
		const sheet = openAppSheet({ title: 'Your country', className: 'country-picker', onClose: () => resolve(picked) });
		const state = getHomeCountry();
		const device = deviceCountry();
		const current = state.source === 'none' ? 'none' : state.source === 'device' ? 'device' : state.country?.c || '';

		const row = (value: string, name: string, note = '', search = '') => `
			<button type="button" class="country-picker__row" data-country-value="${escapeHtml(value)}"${search ? ` data-country-search="${escapeHtml(search)}"` : ''} aria-pressed="${value === current}">
				<span class="country-picker__text"><span class="country-picker__name">${escapeHtml(name)}</span>${note ? `<span class="country-picker__note">${escapeHtml(note)}</span>` : ''}</span>
				<span class="country-picker__radio" aria-hidden="true"></span>
			</button>`;

		sheet.body.innerHTML = `
			<label class="dosing-local-search__field country-picker__search">
				<span class="dosing-local-search__icon" aria-hidden="true">${SEARCH_ICON}</span>
				<input class="dosing-local-search__input" type="search" inputmode="search" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Search countries" aria-label="Search countries" data-country-search-input />
			</label>
			<div class="country-picker__list">
				<div class="country-picker__group" data-country-suggested>
					<span class="dosely-section-label">Suggested</span>
					${device ? row('device', device.n, 'From your device’s region') : ''}
					${row('none', 'Don’t set a country', NO_COUNTRY_NOTE)}
				</div>
				<div class="country-picker__group">
					<span class="dosely-section-label">All countries</span>
					${countries.map((country) => row(country.c, country.n, '', country.n.toLowerCase())).join('')}
					<p class="country-picker__empty" data-country-empty hidden>No country matches.</p>
				</div>
			</div>`;

		const input = sheet.body.querySelector<HTMLInputElement>('[data-country-search-input]')!;
		const suggested = sheet.body.querySelector<HTMLElement>('[data-country-suggested]')!;
		const empty = sheet.body.querySelector<HTMLElement>('[data-country-empty]')!;
		const rows = Array.from(sheet.body.querySelectorAll<HTMLElement>('[data-country-search]'));
		input.addEventListener('input', () => {
			const query = input.value.trim().toLowerCase();
			suggested.hidden = Boolean(query);
			let shown = 0;
			for (const item of rows) {
				item.hidden = Boolean(query) && !item.dataset.countrySearch!.includes(query);
				if (!item.hidden) shown += 1;
			}
			empty.hidden = shown > 0;
		});
		sheet.body.addEventListener('click', (event) => {
			const button = (event.target as Element).closest<HTMLElement>('[data-country-value]');
			if (!button) return;
			const value = button.dataset.countryValue!;
			// The device's own country stays "from your device's region", so it follows the device if that changes.
			setHomeCountry(value === 'device' || (device && value === device.c && state.source !== 'chosen') ? null : value);
			picked = true;
			sheet.close();
		});
		// Open on the current choice.
		requestAnimationFrame(() => {
			const selected = sheet.body.querySelector<HTMLElement>('[aria-pressed="true"]');
			if (selected && !suggested.contains(selected)) selected.scrollIntoView({ block: 'center' });
		});
	});
}

/** Shows the current country in every settings row (More, onboarding). */
function renderCountrySettings(): void {
	const state = getHomeCountry();
	document.querySelectorAll<HTMLElement>('[data-country-setting]').forEach((button) => {
		const name = button.querySelector('[data-country-setting-name]');
		const note = button.querySelector('[data-country-setting-note]');
		if (name) name.textContent = state.country && state.source !== 'none' ? state.country.n : 'Not set';
		if (note) note.textContent = state.source === 'none' || !state.country
			? NO_COUNTRY_NOTE
			: state.source === 'device' ? 'From your device’s region' : 'Chosen by you';
	});
}

let listening = false;
/** Binds the settings rows that open the picker, and keeps them up to date. */
export function bindCountrySetting(root: ParentNode): void {
	root.querySelectorAll<HTMLButtonElement>('[data-country-setting]').forEach((button) => {
		if (button.dataset.countryBound === 'true') return;
		button.dataset.countryBound = 'true';
		button.addEventListener('click', () => { void openCountryPicker(); });
	});
	if (!listening) {
		listening = true;
		window.addEventListener(HOME_COUNTRY_EVENT, renderCountrySettings);
	}
	renderCountrySettings();
}
