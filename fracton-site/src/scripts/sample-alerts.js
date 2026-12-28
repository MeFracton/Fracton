import { sampleShareCode } from '../lib/live-sample-utils.mjs';
import { warningCardHtml } from '../lib/warning-card.mjs';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const formatDay = (date) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${String(date).slice(0, 10)}T00:00:00Z`));

/**
 * The Alerts tab on the Samples page. The server makes the alerts after each refresh; they
 * are loaded once the tab is opened, and the country filter stays on this device.
 */
export const bindSampleAlerts = ({ panel, shell, loadAlerts, countryFor, photosFor, openRecord, signal }) => {
	const status = panel.querySelector('[data-alerts-status]');
	const retry = panel.querySelector('[data-alerts-retry]');
	const body = panel.querySelector('[data-alerts-body]');
	const countrySelect = panel.querySelector('[data-alerts-country]');
	let state = 'idle';
	let records = [];
	let swapsByCountry = {};
	const alerts = new Map();

	const card = (record) => {
		const alert = alerts.get(record);
		const country = countryFor(record);
		const place = String(record.location || '').split(/\s*\(|\s+Analyse\b/u)[0].trim();
		const holder = document.createElement('div');
		holder.innerHTML = warningCardHtml({
			label: alert.label,
			body: escapeHtml(alert.text),
			footer: escapeHtml(`${['trimbos', 'checkit'].includes(record.sourceId) ? 'Published' : 'Tested'} ${formatDay(record.date)} · ${place && place !== country.label ? `${place}, ` : ''}${country.label}`),
			href: `${window.location.pathname}?tab=alerts&sample=${sampleShareCode(record.id)}`,
			tone: alert.level === 'danger' ? 'danger' : 'warn',
			className: 'sample-alert',
		}).trim();
		const element = holder.firstElementChild;
		element.dataset.liveRecordId = record.id;
		// The link is for sharing and new tabs; a tap opens the sheet here. PageFrame.astro leaves it alone.
		element.dataset.opensInPlace = '';
		element.addEventListener('click', (event) => {
			if (event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
			event.preventDefault();
			openRecord(record);
		});
		const photos = photosFor(record);
		if (photos.length) {
			const image = document.createElement('img');
			image.className = 'sample-alert__photo';
			image.alt = '';
			image.loading = 'lazy';
			image.decoding = 'async';
			image.referrerPolicy = 'no-referrer';
			let index = 0;
			image.addEventListener('error', () => {
				index += 1;
				if (index < photos.length) image.src = photos[index];
				else {
					image.remove();
					element.classList.remove('sample-alert--photo');
				}
			});
			// Trimbos puts both sides of the pill next to each other: show the first one, not the gap between them.
			if (record.sourceId === 'trimbos') image.style.objectPosition = 'left';
			image.src = photos[0];
			element.classList.add('sample-alert--photo');
			element.prepend(image);
		}
		return element;
	};

	const render = () => {
		const key = countrySelect.value;
		const shown = key ? records.filter((record) => countryFor(record).key === key) : records;
		let total = 0;
		for (const level of ['danger', 'strong']) {
			const matching = shown.filter((record) => alerts.get(record)?.level === level);
			const section = panel.querySelector(`[data-alerts-section="${level}"]`);
			section.hidden = !matching.length;
			section.querySelector('[data-alerts-count]').textContent = String(matching.length);
			section.querySelector('[data-alerts-list]').replaceChildren(...matching.map(card));
			total += matching.length;
		}
		const swaps = swapsByCountry[key] || [];
		const section = panel.querySelector('[data-alerts-section="swaps"]');
		section.hidden = !swaps.length;
		section.querySelector('[data-alerts-list]').replaceChildren(...swaps.map((swap) => {
			const row = document.createElement('li');
			const found = swap.found.map(({ name, count }) => `${name} (${count})`).join(' or ');
			row.innerHTML = `<strong>${escapeHtml(swap.name)}</strong><span>Something else in ${swap.count} results, mostly ${escapeHtml(found)}</span>`;
			return row;
		}));
		status.hidden = total > 0;
		status.textContent = `No alerts${key ? ` from ${countrySelect.selectedOptions[0].textContent}` : ''} in the last 3 months. That doesn’t mean everything is safe.`;
	};

	const load = async () => {
		if (state === 'loading' || state === 'ready') return;
		state = 'loading';
		retry.hidden = true;
		status.hidden = false;
		status.textContent = 'Loading alerts…';
		try {
			const feed = await loadAlerts();
			if (signal.aborted) return;
			records = feed.alerts.map(({ record }) => record);
			feed.alerts.forEach(({ record, alert }) => alerts.set(record, alert));
			swapsByCountry = feed.swaps;
			countrySelect.append(...feed.countries.map(({ key, label }) => new Option(label, key)));
			state = 'ready';
			body.hidden = false;
			render();
		} catch {
			if (signal.aborted) return;
			state = 'failed';
			status.textContent = 'Couldn’t load the alerts. Check your connection and try again.';
			retry.hidden = false;
		}
	};

	countrySelect.addEventListener('change', render);
	retry.addEventListener('click', load);
	const loadWhenOpen = () => { if (shell.dataset.activeTab === 'alerts' && state === 'idle') void load(); };
	const observer = new MutationObserver(loadWhenOpen);
	observer.observe(shell, { attributes: true, attributeFilter: ['data-active-tab'] });
	signal.addEventListener('abort', () => observer.disconnect(), { once: true });
	loadWhenOpen();
};
