import { alertVisit, groupSampleAlerts } from '../lib/sample-alerts.mjs';
import { readStorageText, writeStorageText } from '../lib/client/storage.ts';
import { knownAlertFeed, loadAlertFeed, topicPath, topicSlug } from '../lib/client/sample-alert-feed.js';
import { WARNING_CARD_ICON, warningCardHtml } from '../lib/warning-card.mjs';

const VISIT_KEY = 'dosing.sampleAlertsVisit.v2';
/** Photos on the tile of a danger. */
const PHOTOS = 2;

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const samples = (count) => `${count} ${count === 1 ? 'sample' : 'samples'}`;

/** The ids that are new since the last visit. */
const freshAlerts = (alerts) => {
	let saved = null;
	try { saved = JSON.parse(readStorageText(VISIT_KEY)); } catch { /* Starts again as a first visit. */ }
	const visit = alertVisit(saved, alerts.map(({ record }) => record.id));
	writeStorageText(VISIT_KEY, JSON.stringify(visit.saved));
	return visit.fresh;
};

/** Loads the alerts with a message and a way to try again. What was loaded before shows at once. */
const alertLoader = (root, show, signal) => {
	const status = root.querySelector('[data-alerts-status]');
	const retry = root.querySelector('[data-alerts-retry]');
	const load = async () => {
		retry.hidden = true;
		status.hidden = false;
		status.textContent = 'Loading alerts…';
		try {
			const feed = knownAlertFeed() || await loadAlertFeed();
			if (!signal.aborted) show(feed);
		} catch (error) {
			if (signal.aborted) return;
			console.error('[alerts]', error);
			status.hidden = false;
			status.textContent = 'Couldn’t load the alerts. Check your connection and try again.';
			retry.hidden = false;
		}
	};
	retry.addEventListener('click', load, { signal });
	return load;
};

/** Adds photos of different samples to the tile, and tries the next sample when one doesn't load. */
const addPhotos = (holder, entries, photosFor) => {
	const titles = new Set();
	const queue = entries.map(({ record }) => ({ record, sources: photosFor(record) })).filter(({ record, sources }) => {
		const title = String(record.title || record.id).toLowerCase();
		if (!sources.length || titles.has(title)) return false;
		titles.add(title);
		return true;
	});
	const addNext = () => {
		const next = queue.shift();
		if (!next) return;
		const image = document.createElement('img');
		Object.assign(image, { alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' });
		// Trimbos puts both sides of the pill next to each other: show the first one, not the gap between them.
		if (next.record.sourceId === 'trimbos') image.style.objectPosition = 'left';
		image.addEventListener('error', () => {
			next.sources.shift();
			if (next.sources[0]) image.src = next.sources[0];
			else { image.remove(); addNext(); }
		});
		[image.src] = next.sources;
		holder.append(image);
	};
	for (let index = 0; index < PHOTOS; index += 1) addNext();
};

/**
 * The Alerts tab on the Samples page: a tile for each danger, which opens the page of that danger.
 * The server makes the alerts after each refresh; they are loaded once the tab is opened.
 */
export const bindSampleAlerts = ({ panel, shell, countryFor, photosFor, signal }) => {
	const status = panel.querySelector('[data-alerts-status]');
	const body = panel.querySelector('[data-alerts-body]');
	const countrySelect = panel.querySelector('[data-alerts-country]');
	let feed = null;
	let fresh = new Set();

	const tile = ({ topic, entries }, level) => {
		const item = document.createElement('li');
		const link = document.createElement('a');
		link.className = `alert-tile alert-tile--${level === 'danger' ? 'danger' : 'warn'}`;
		link.href = topicPath(topic, countrySelect.value);
		const newCount = entries.filter(({ record }) => fresh.has(record.id)).length;
		link.innerHTML = `<span class="alert-tile__photos"></span>
			<span class="alert-tile__name">${WARNING_CARD_ICON}<strong>${escapeHtml(topic).replace(/\S+-\S+/gu, '<span>$&</span>')}</strong></span>
			<span class="alert-tile__count">${samples(entries.length)}${newCount ? `, ${newCount} new` : ''}</span>`;
		addPhotos(link.firstElementChild, entries, photosFor);
		item.append(link);
		return item;
	};

	const render = () => {
		const key = countrySelect.value;
		const shown = key ? feed.alerts.filter(({ record }) => countryFor(record).key === key) : feed.alerts;
		for (const level of ['danger', 'different']) {
			const matching = shown.filter(({ alert }) => (alert.level === 'danger') === (level === 'danger'));
			const section = panel.querySelector(`[data-alerts-section="${level}"]`);
			section.hidden = !matching.length;
			section.querySelector('[data-alerts-count]').textContent = samples(matching.length);
			section.querySelector('[data-alerts-list]').replaceChildren(...groupSampleAlerts(matching).map((group) => tile(group, level)));
		}
		const swaps = feed.swaps[key] || [];
		const section = panel.querySelector('[data-alerts-section="swaps"]');
		section.hidden = !swaps.length;
		section.querySelector('[data-alerts-list]').replaceChildren(...swaps.map((swap) => {
			const item = document.createElement('li');
			const found = swap.found.map(({ name, count }) => `${name} (${count})`).join(' or ');
			item.innerHTML = `<strong>${escapeHtml(swap.name)}</strong><span>Something else in ${swap.count} results, mostly ${escapeHtml(found)}</span>`;
			return item;
		}));
		status.hidden = shown.length > 0;
		status.textContent = `No alerts${key ? ` from ${countrySelect.selectedOptions[0].textContent}` : ''} in the last 3 months. That doesn’t mean everything is safe.`;
	};

	const load = alertLoader(panel, (loaded) => {
		feed = loaded;
		fresh = freshAlerts(feed.alerts);
		countrySelect.append(...feed.countries.map(({ key, label }) => new Option(label, key)));
		// Kept in this history entry, so Back returns to the same tiles.
		const chosen = history.state?.sampleAlertsCountry;
		if (feed.countries.some(({ key }) => key === chosen)) countrySelect.value = chosen;
		body.hidden = false;
		render();
	}, signal);

	countrySelect.addEventListener('change', () => {
		history.replaceState({ ...history.state, sampleAlertsCountry: countrySelect.value }, '');
		render();
	});
	let started = false;
	const loadWhenOpen = () => { if (started || shell.dataset.activeTab !== 'alerts') return; started = true; void load(); };
	const observer = new MutationObserver(loadWhenOpen);
	observer.observe(shell, { attributes: true, attributeFilter: ['data-active-tab'] });
	signal.addEventListener('abort', () => observer.disconnect(), { once: true });
	loadWhenOpen();
};

/** The page of one danger: what it does, and every sample it was found in as on the Samples tab. */
export const bindAlertTopic = ({ root, countryFor, sampleTile, signal }) => {
	const params = new URLSearchParams(location.search);
	const slug = params.get('topic') || '';
	const overview = `${import.meta.env.BASE_URL}samples/?tab=alerts`;
	if (!slug) { location.replace(overview); return; }
	const title = root.querySelector('.app-page-header__title');
	const subtitle = root.querySelector('.app-page-header__subtitle');
	const status = root.querySelector('[data-alerts-status]');
	const banner = root.querySelector('[data-alert-banner]');
	const list = root.querySelector('[data-live-results]');
	const countryWrap = root.querySelector('[data-alert-country-wrap]');
	const countrySelect = root.querySelector('[data-alerts-country]');
	const share = root.querySelector('[data-share-path]');
	root.querySelector('.app-page-header__back').addEventListener('click', () => window.__dosingBack(overview));

	void alertLoader(root, (feed) => {
		const [group] = groupSampleAlerts(feed.alerts.filter(({ alert }) => topicSlug(alert.topic) === slug));
		if (!group) {
			title.textContent = 'Alerts';
			status.textContent = 'Labs haven’t reported this in the last 3 months. That doesn’t mean it is gone.';
			root.querySelector('[data-alert-all]').hidden = false;
			return;
		}
		status.hidden = true;
		const { topic, about, entries } = group;
		title.textContent = topic;
		document.title = document.title.replace(/^[^|–-]*/u, `${topic} `);
		Object.assign(share.dataset, { sharePath: topicPath(topic), shareTitle: `${topic} alerts` });
		share.title = `Share ${topic}`;
		share.setAttribute('aria-label', share.title);
		banner.innerHTML = warningCardHtml({ label: topic, body: escapeHtml(about), tone: entries[0].alert.level === 'danger' ? 'danger' : 'warn' });

		const fresh = freshAlerts(feed.alerts);
		const countries = new Map(entries.map(({ record }) => { const { key, label } = countryFor(record); return [key, label]; }));
		countrySelect.append(...[...countries].sort((a, b) => a[1].localeCompare(b[1])).map(([key, label]) => new Option(label, key)));
		if (countries.has(params.get('country'))) countrySelect.value = params.get('country');
		countryWrap.hidden = countries.size < 2;

		const part = (heading, shown) => {
			const section = document.createElement('section');
			if (heading) section.innerHTML = `<h2 class="sample-alerts__heading">${heading} <span>${samples(shown.length)}</span></h2>`;
			const grid = document.createElement('div');
			grid.className = 'live-sample-month__grid';
			grid.append(...shown.map(sampleTile));
			section.append(grid);
			return section;
		};
		const render = () => {
			const key = countrySelect.value;
			const shown = key ? entries.filter(({ record }) => countryFor(record).key === key) : entries;
			const isNew = ({ record }) => fresh.has(record.id);
			const added = shown.filter(isNew);
			subtitle.textContent = samples(shown.length);
			list.replaceChildren(...(added.length && added.length < shown.length
				? [part('New since your last visit', added), part('Earlier', shown.filter((entry) => !isNew(entry)))]
				: [part('', shown)]));
		};
		countrySelect.addEventListener('change', () => {
			const url = new URL(location.href);
			if (countrySelect.value) url.searchParams.set('country', countrySelect.value);
			else url.searchParams.delete('country');
			history.replaceState(history.state, '', url);
			render();
		});
		render();
	}, signal)();
};
