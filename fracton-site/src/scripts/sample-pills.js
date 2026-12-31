import { isPillColour } from '../lib/pill-colours.mjs';
import { bindColourChips } from '../lib/client/pill-colour-chips.js';
import { knownPillList, loadPill, loadPillList, pillPath, reloadPillList, searchPills } from '../lib/client/pill-designs.js';
import { count, day, escapeHtml, groupMatches, matchedPillCard, photo, pillCard, plural, resultCard, viewPhoto } from '../lib/client/pill-tiles.js';
import { liveSamplesServer } from '../lib/client/live-samples-server.ts';
import { pageScroller, restorePageScroll } from '../lib/client/page-scroll.js';
import { bindTabSwipe } from '../lib/client/tab-swipe.ts';
import { showPillStats } from './pill-stats.js';

const CARDS = 48;
const ALIKE = 12;
const CHEVRON = '<svg class="sample-alert__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

/** Makes links that open a result here; the address is for sharing and new tabs. */
const sampleLinks = (root, page) => ({ code }, className) => {
	const link = document.createElement('a');
	link.className = className;
	link.href = `${page}&sample=${code}`;
	link.dataset.opensInPlace = '';
	link.addEventListener('click', (event) => {
		if (event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		const note = (link.closest('section') || root).querySelector('[data-pills-open-note]') || root.querySelector('[data-pills-open-note]');
		note.textContent = '';
		link.setAttribute('aria-busy', 'true');
		root.querySelector('[data-live-samples]').dispatchEvent(new CustomEvent('dosing:open-sample', { detail: { code, done: (worked) => {
			link.removeAttribute('aria-busy');
			if (!worked) note.textContent = 'Couldn’t open this result. Check your connection and try again.';
		} } }));
	});
	return link;
};

/** For a pill without a known logo: what its photo finds. It needs the photo index (about 7 MB, then kept on the device). */
const showSimilar = (root, code, signal) => {
	const box = root.querySelector('[data-pills-similar]');
	box.innerHTML = `<div class="samples-bar"><p class="samples-bar__title"><strong>Looks similar</strong><span data-similar-about>Compared by photo. A similar look says nothing about what is in a pill.</span></p></div>
		<p class="sample-pills__open-note" data-pills-open-note role="status"></p>
		<p class="sample-pills__alike-status" role="status">Comparing photos…</p>
		<button type="button" class="sample-pills__more" data-similar-retry hidden>Try again</button>
		<ul class="sample-pills__grid"></ul>
		<button type="button" class="sample-pills__more" data-similar-more hidden>Show more</button>
		<a class="sample-pills__more" data-similar-browse href="${import.meta.env.BASE_URL}samples/?tab=pills" hidden>Browse all pills</a>`;
	const [status, retry, grid, more] = ['[role="status"]:not([data-pills-open-note])', '[data-similar-retry]', 'ul', '[data-similar-more]'].map((selector) => box.querySelector(selector));
	const sampleLink = sampleLinks(root, pillPath('', code));
	let cards = [];
	const add = () => {
		const at = grid.children.length;
		for (const card of cards.slice(at, at + ALIKE)) { const item = document.createElement('li'); item.append(card()); grid.append(item); }
		more.hidden = grid.children.length >= cards.length;
		return at;
	};
	more.addEventListener('click', () => { const at = add(); grid.children[at]?.querySelector('a').focus({ preventScroll: true }); });
	const search = async () => {
		retry.hidden = true;
		status.textContent = 'Comparing photos…';
		try {
			const [found, pills] = await Promise.all([
				import('../lib/client/pill-results.js').then(({ findLookAlikes }) => findLookAlikes(liveSamplesServer(), [code], signal)),
				loadPillList().catch(() => []),
			]);
			if (signal.aborted) return;
			const [source] = found.sources;
			if (source && !box.querySelector('.sample-pills__source')) {
				const link = sampleLink({ code }, 'sample-alert sample-pills__source');
				link.append(viewPhoto(source, 0, 'sample-alert__photo'));
				link.insertAdjacentHTML('beforeend', `<span class="sample-alert__text"><strong>${escapeHtml(source.title)}</strong><small>${escapeHtml([source.source, source.place, day(source.date)].filter(Boolean).join(' · '))}</small></span>${CHEVRON}`);
				box.prepend(link);
			}
			cards = groupMatches(found.matches, pills).map((group) => () => (group.pill ? matchedPillCard(group) : resultCard(sampleLink({ code: group.match.record.id }, ''), group.match)));
			status.textContent = cards.length ? '' : found.sources.length ? 'No other tested pill has a logo that clearly looks like this.' : 'This photo can’t be compared with others.';
			box.querySelector('[data-similar-browse]').hidden = Boolean(cards.length);
			add();
		} catch {
			if (signal.aborted) return;
			status.textContent = 'Couldn’t compare the photos. Check your connection and try again.';
			retry.hidden = false;
		}
	};
	retry.addEventListener('click', search);
	void search();
};

const ENOUGH = 5;

const SORTS = {
	results: (a, b) => b.results - a.results,
	// One odd pill doesn't make a design strong: by the average, and designs with a few results first. mg of 2C-B and MDMA don't compare.
	strong: (a, b) => (b.substance === 'MDMA') - (a.substance === 'MDMA') || (b.results >= ENOUGH) - (a.results >= ENOUGH) || (b.usual || 0) - (a.usual || 0),
	latest: (a, b) => b.latest.localeCompare(a.latest),
};

const showList = (root, pills, signal) => {
	const view = root.querySelector('[data-pills-list-view]');
	const input = root.querySelector('[data-pills-search]');
	const grid = root.querySelector('[data-pills-grid]');
	const more = root.querySelector('[data-pills-more]');
	const total = root.querySelector('[data-pills-count]');
	const totalResults = root.querySelector('[data-pills-count-results]');
	const order = root.querySelector('[data-pills-sort]');
	const reload = root.querySelector('[data-pills-reload]');
	// Kept in this history entry, so Back returns to the same place in the list.
	const saved = history.state?.samplePills || {};
	let sort = SORTS[saved.sort] ? saved.sort : 'results';
	order.value = sort;
	let shown = [];
	const card = (pill) => {
		const item = document.createElement('li');
		item.append(pillCard(pill, photo(pill.photos, 'sample-pills__card-photo'), sort === 'strong'));
		return item;
	};
	const add = (amount) => {
		const at = grid.children.length;
		grid.append(...shown.slice(at, at + amount).map(card));
		more.hidden = grid.children.length >= shown.length;
		return at;
	};
	const update = (amount = CARDS) => {
		shown = searchPills(pills, input.value).sort((a, b) => SORTS[sort](a, b) || b.results - a.results || a.name.localeCompare(b.name));
		total.textContent = shown.length ? plural(shown.length, 'pill', 'pills') : 'No pills found';
		totalResults.textContent = shown.length ? plural(shown.reduce((sum, { results }) => sum + results, 0), 'result', 'results') : 'The labs in Fracton haven’t tested a pill with that name.';
		grid.replaceChildren();
		add(amount);
	};
	if (saved.query) input.value = saved.query;
	view.hidden = false;
	update(saved.shown || CARDS);
	if (saved.scroll) restorePageScroll(root.closest('[data-samples-shell]'), saved.scroll, signal);
	input.addEventListener('input', () => update(), { signal });
	order.addEventListener('change', () => { sort = order.value; update(); }, { signal });
	reload.addEventListener('click', async () => {
		reload.disabled = true;
		try {
			const fresh = await reloadPillList();
			if (signal.aborted) return;
			pills = fresh;
			update(Math.max(CARDS, grid.children.length));
		} catch {
			totalResults.textContent = 'Couldn’t reload. Check your connection and try again.';
		} finally { reload.disabled = false; }
	}, { signal });
	more.addEventListener('click', () => { const at = add(CARDS); grid.children[at]?.querySelector('a').focus({ preventScroll: true }); }, { signal });
	grid.addEventListener('click', (event) => {
		if (!event.target.closest('a')) return;
		history.replaceState({ ...history.state, samplePills: { query: input.value, sort, shown: grid.children.length, scroll: pageScroller(root).scrollTop } }, '');
	}, { capture: true, signal });
};

/** Loads with a message and a way to try again. */
const loader = (root, text, load, signal) => {
	const message = root.querySelector('[data-pills-message]');
	const status = root.querySelector('[data-pills-status]');
	const retry = root.querySelector('[data-pills-retry]');
	const run = async () => {
		retry.hidden = true;
		status.textContent = text;
		try {
			const show = await load();
			if (signal.aborted) return;
			message.hidden = true;
			show();
		} catch (error) {
			if (signal.aborted) return;
			console.error('[pills]', error);
			message.hidden = false;
			if (error.message === 'missing') status.textContent = 'There are no lab results for this pill.';
			else if (error.message === 'old server') status.textContent = 'Pill pages aren’t available yet. Try again later.';
			else {
				status.textContent = 'Couldn’t load the results. Check your connection and try again.';
				retry.hidden = false;
			}
		}
	};
	retry.addEventListener('click', run, { signal });
	return run;
};

const bindList = (root, signal) => {
	const shell = root.closest('[data-samples-shell]');
	let started = false;
	const load = loader(root, 'Loading pills…', async () => { const pills = knownPillList() || await loadPillList(); return () => showList(root, pills, signal); }, signal);
	const loadWhenOpen = () => { if (started || shell.dataset.activeTab !== 'pills') return; started = true; void load(); };
	const observer = new MutationObserver(loadWhenOpen);
	observer.observe(shell, { attributes: true, attributeFilter: ['data-active-tab'] });
	signal.addEventListener('abort', () => observer.disconnect(), { once: true });
	loadWhenOpen();
};

/** The tabs of one pill, which slide like those of the Samples page. */
const bindTabs = (root, tabs, home, signal) => {
	const viewport = root.querySelector('[data-samples-viewport]');
	const panels = [...root.querySelectorAll('[data-pills-panel]')];
	const active = () => root.dataset.activeTab;
	const fit = () => requestAnimationFrame(() => {
		if (signal.aborted) return;
		// At least the rest of the screen, so a swipe also works below a short list.
		const nav = getComputedStyle(document.documentElement).getPropertyValue('--mobile-bottom-nav-space').trim();
		const below = (Number.parseFloat(nav) || 0) * (nav.endsWith('rem') ? Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 : 1);
		const rest = (window.visualViewport?.height || window.innerHeight) - viewport.getBoundingClientRect().top - pageScroller(root).scrollTop - below;
		viewport.style.height = `${Math.ceil(Math.max(panels.find((panel) => panel.dataset.pillsPanel === active()).firstElementChild.offsetHeight, rest))}px`;
	});
	const open = (tab) => {
		const next = tabs.includes(tab) ? tab : home;
		const moved = next !== active();
		root.dataset.activeTab = next;
		for (const button of root.querySelectorAll('[data-pills-tab]')) { const chosen = button.dataset.pillsTab === next; button.setAttribute('aria-selected', String(chosen)); button.tabIndex = chosen ? 0 : -1; }
		for (const panel of panels) { const chosen = panel.dataset.pillsPanel === next; panel.style.transform = ''; panel.setAttribute('aria-hidden', String(!chosen)); panel.inert = !chosen; }
		if (moved) pageScroller(root).scrollTo({ top: 0, behavior: 'instant' });
		const url = new URL(location.href);
		if (next === home) url.searchParams.delete('tab');
		else url.searchParams.set('tab', next);
		if (url.href !== location.href) history.replaceState(history.state, '', url);
		fit();
	};
	for (const button of root.querySelectorAll('[data-pills-tab]')) button.addEventListener('click', () => open(button.dataset.pillsTab));
	root.querySelector('.journal-tabs').addEventListener('keydown', (event) => {
		const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		if (!step) return;
		event.preventDefault();
		open(tabs[(tabs.indexOf(active()) + step + tabs.length) % tabs.length]);
		root.querySelector(`[data-pills-tab="${active()}"]`).focus();
	});
	bindTabSwipe({
		shell: root,
		viewport,
		tabOrder: tabs,
		getPanel: (tab) => panels.find((panel) => panel.dataset.pillsPanel === tab) || null,
		getActiveTab: active,
		setActiveTab: open,
		shouldIgnoreTarget: (target) => target instanceof Element && !target.closest('.live-sample-card__hitarea') && Boolean(target.closest('input, select, button, .dosely-segmented-control, .sample-stat-detail__chart')),
	});
	const observer = new ResizeObserver(fit);
	// The panel itself is as high as the tallest one so far.
	for (const panel of panels) observer.observe(panel.firstElementChild);
	// Rows above the panels that appear once the pill is there.
	for (const row of root.querySelectorAll('[data-pills-designs], [data-pills-colours]')) observer.observe(row);
	signal.addEventListener('abort', () => observer.disconnect(), { once: true });
	window.addEventListener('resize', fit, { signal });
	const asked = new URLSearchParams(location.search);
	open(asked.get('tab') || (asked.has('sample') ? 'samples' : home));
};

/** "Louis Vuitton 1", "2" and so on, each with a photo, to switch between. `all` is the page with every result of the name. */
const showDesigns = (root, { slug, all, designs, unsorted }) => {
	const row = root.querySelector('[data-pills-designs]');
	const about = document.createElement('p');
	about.textContent = `${count(designs.length)} different pills ${designs.length === 1 ? 'has' : 'have'} this name.${slug === all && unsorted ? ` ${plural(unsorted, 'result', 'results')} without a clear photo ${unsorted === 1 ? 'is' : 'are'} only here.` : ''}`;
	const list = document.createElement('ul');
	for (const design of [{ slug: all }, ...designs]) {
		const link = document.createElement('a');
		// Takes the place of this page, so Back goes to where someone came from.
		link.dataset.astroHistory = 'replace';
		link.dataset.design = design.slug;
		link.href = pillPath(design.slug);
		if (design.slug === slug) link.setAttribute('aria-current', 'page');
		if (design.number) link.append(photo(design.photos, 'sample-pills__design-photo'));
		else link.insertAdjacentHTML('beforeend', '<span class="sample-pills__design-photo">All</span>');
		link.insertAdjacentHTML('beforeend', design.number ? `<strong>${design.number}</strong><span>${escapeHtml(design.look)}</span>` : '<span>All of them</span>');
		link.addEventListener('click', () => {
			const here = new URLSearchParams(location.search);
			const url = new URL(pillPath(design.slug, '', here.get('colour') || ''), location.href);
			if (here.get('tab')) url.searchParams.set('tab', here.get('tab'));
			link.href = url.pathname + url.search;
		});
		const item = document.createElement('li');
		item.append(link);
		list.append(item);
	}
	const before = row.querySelector('ul')?.scrollLeft;
	row.replaceChildren(about, list);
	row.hidden = false;
	const current = list.querySelector('[aria-current]');
	list.scrollLeft = before ?? (current ? current.offsetLeft - list.offsetLeft - (list.clientWidth - current.offsetWidth) / 2 : 0);
};

const bindPill = (root, signal) => {
	const params = new URLSearchParams(location.search);
	const slug = params.get('pill') || '';
	const like = /^[a-z0-9]{1,20}$/u.test(params.get('like') || '') ? params.get('like') : '';
	// The list is a tab of the Samples page.
	if (!slug && !like) { location.replace(`${import.meta.env.BASE_URL}samples/?tab=pills`); return; }
	const title = root.querySelector('[data-pills-title]');
	const share = root.querySelector('[data-share-path]');
	let colour = slug && isPillColour(params.get('colour') || '') ? params.get('colour') : '';
	const describe = (name, about = '') => {
		title.textContent = name;
		root.querySelector('[data-pills-subtitle]').textContent = about;
		document.title = document.title.replace(/^[^|–-]*/u, `${name} `);
		Object.assign(share.dataset, { sharePath: pillPath(slug, like, colour), shareTitle: slug ? `${name} pills` : name });
		share.title = `Share ${name}`;
		share.setAttribute('aria-label', share.title);
	};
	// To where someone came from: a sample, the list, a photo search. A page opened by its link goes to the list.
	root.querySelector('[data-pills-back]').addEventListener('click', () => window.__dosingBack(`${import.meta.env.BASE_URL}samples/?tab=pills`));

	if (!slug) {
		root.querySelector('.journal-tabs').hidden = true;
		describe('Similar pills');
		bindTabs(root, ['similar'], 'similar', signal);
		showSimilar(root, like, signal);
		return;
	}

	const facts = ({ usual, measured, substance, results }) => [usual ? `${measured === 1 ? '' : 'avg '}${count(usual)} mg ${substance}` : '', plural(typeof results === 'number' ? results : results.length, 'lab result', 'lab results')].filter(Boolean).join(' · ');
	const known = knownPillList()?.find((pill) => pill.slug === slug);
	describe(known?.name || 'Pill', known && facts(known));
	// The other designs are known from the list, so their row doesn't have to wait for this pill.
	const family = known?.of || slug;
	const siblings = (knownPillList() || []).filter((pill) => pill.of === family).map((pill) => ({ ...pill, number: Number(pill.slug.slice(family.length + 1)) })).sort((a, b) => a.number - b.number);
	if (siblings.length) showDesigns(root, { slug, all: family, designs: siblings, unsorted: 0 });
	bindTabs(root, ['stats', 'samples'], 'stats', signal);
	void loader(root, 'Loading statistics…', async () => {
		const pill = await loadPill(slug);
		return () => {
			if (pill.designs) showDesigns(root, { slug, all: pill.of.slug, designs: pill.designs, unsorted: pill.of.results - pill.designs.reduce((sum, { results }) => sum + results, 0) });
			const counts = {};
			for (const { colours = [] } of pill.results) for (const each of colours) counts[each] = (counts[each] || 0) + 1;
			if (!counts[colour]) colour = '';
			let stats = null;
			const choose = (chosen) => {
				colour = chosen;
				const url = new URL(location.href);
				if (colour) url.searchParams.set('colour', colour);
				else url.searchParams.delete('colour');
				if (url.href !== location.href) history.replaceState(history.state, '', url);
				share.dataset.sharePath = pillPath(slug, '', colour);
				draw(counts, colour);
				stats?.showColour(colour);
				root.querySelector('[data-live-samples]').dispatchEvent(new CustomEvent('dosing:pill-colour', { detail: colour }));
			};
			const draw = bindColourChips(root.querySelector('[data-pills-colours]'), choose, signal);
			choose(colour);
			describe(pill.name, facts(pill));
			stats = showPillStats(root, pill, signal, colour, choose);
		};
	}, signal)();
};

const bind = () => {
	for (const [selector, start] of [['[data-sample-pill-list]', bindList], ['[data-sample-pills]', bindPill]]) {
		const root = document.querySelector(selector);
		if (!root || root.dataset.bound === 'true') continue;
		root.dataset.bound = 'true';
		const lifetime = new AbortController();
		document.addEventListener('astro:before-swap', () => lifetime.abort(), { once: true });
		start(root, lifetime.signal);
	}
};

export const installSamplePills = () => {
	if (window.__dosingSamplePillsInstalled) { bind(); return; }
	window.__dosingSamplePillsInstalled = true;
	document.addEventListener('astro:page-load', bind);
	bind();
};
