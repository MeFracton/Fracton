import { substanceTabsPreference } from '../lib/preferences/substance-tabs';

const NAV_SELECTOR = '.dosing-tab-nav';
const BUTTON_SELECTOR = '[data-dosing-tab]';
const STATE_KEY = '__dosingTabSelections';
const RESTORE_DATASET_KEY = 'dosingTabHistoryRestoring';
const PRIMED_DATASET_KEY = 'dosingTabHistoryPrimed';
const RESTORE_TIMEOUT_MS = 2000;

const asNav = (value) => value instanceof HTMLElement && value.matches(NAV_SELECTOR) ? value : null;
const buttonsForNav = (nav) => Array.from(nav?.querySelectorAll(BUTTON_SELECTOR) || [])
	.filter((button) => button instanceof HTMLButtonElement && !button.hidden);

const normalizeState = (value) => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

const navKey = (nav, pathname = window.location.pathname) => {
	const firstButton = buttonsForNav(nav)[0];
	return [
		pathname,
		nav.getAttribute('aria-label') || '',
		firstButton?.id || '',
	].join('\u0000');
};

const matchingTab = (nav, value) => {
	const requested = String(value || '').trim();
	if (!requested) return '';
	return buttonsForNav(nav).find((button) => String(button.dataset.dosingTab || '').toLowerCase() === requested.toLowerCase())?.dataset.dosingTab || '';
};

const storedTab = (nav, state = window.history.state, pathname = window.location.pathname) => {
	const selections = normalizeState(normalizeState(state)[STATE_KEY]);
	return matchingTab(nav, selections[navKey(nav, pathname)]);
};

const urlTab = (nav, url, state = window.history.state) => {
	try {
		const queryTab = matchingTab(nav, url.searchParams.get('tab'));
		if (queryTab) return queryTab;
	} catch {}

	try {
		const rawHash = decodeURIComponent(String(url.hash || '').replace(/^#/, ''));
		const hashTab = matchingTab(nav, rawHash);
		if (hashTab) return hashTab;
	} catch {}

	return storedTab(nav, state, url.pathname);
};

const locationTab = (nav, state = window.history.state) => urlTab(nav, window.location, state);

const selectedButton = (nav) => buttonsForNav(nav).find((button) => button.getAttribute('aria-selected') === 'true') || null;

const controlledPanel = (button, doc = document) => {
	const id = button?.getAttribute('aria-controls') || '';
	if (!id) return null;
	return doc.getElementById(id);
};

// The incoming document is primed before the swap; inactive panels become inert.
const syncPanelInteractivity = (nav) => {
	buttonsForNav(nav).forEach((button) => {
		const panel = controlledPanel(button);
		if (!(panel instanceof HTMLElement)) return;
		const inactive = panel.getAttribute('aria-hidden') === 'true';
		if ('inert' in panel) panel.inert = inactive;
		else if (inactive) panel.setAttribute('inert', '');
		else panel.removeAttribute('inert');
	});
};

const navReady = (nav, expected) => {
	if (!expected) return true;
	const button = buttonsForNav(nav).find((candidate) => candidate.dataset.dosingTab === expected);
	if (!button || button.getAttribute('aria-selected') !== 'true') return false;
	const panelId = button.getAttribute('aria-controls');
	if (!panelId) return true;
	const panel = controlledPanel(button);
	if (!(panel instanceof HTMLElement)) return false;
	return !panel.hidden && panel.getAttribute('aria-hidden') !== 'true';
};

const centerSelectedTab = (nav) => {
	const button = selectedButton(nav);
	if (!button || typeof nav.scrollTo !== 'function') return;
	const maxScrollLeft = Math.max(0, nav.scrollWidth - nav.clientWidth);
	const targetScrollLeft = button.offsetLeft - (nav.clientWidth - button.offsetWidth) / 2;
	nav.scrollTo({
		left: Math.max(0, Math.min(maxScrollLeft, targetScrollLeft)),
		behavior: 'auto',
	});
};

const rememberSelection = (nav) => {
	const button = selectedButton(nav);
	const tab = button?.dataset.dosingTab || '';
	if (!tab) return;

	const current = normalizeState(window.history.state);
	const selections = { ...normalizeState(current[STATE_KEY]) };
	const key = navKey(nav);
	if (selections[key] === tab) return;
	selections[key] = tab;

	try {
		window.history.replaceState({ ...current, [STATE_KEY]: selections }, '', window.location.href);
	} catch {}
};

const liveNavs = () => Array.from(document.querySelectorAll(NAV_SELECTOR)).filter((nav) => nav instanceof HTMLElement);

const destinationUrl = (event) => {
	try {
		if (event?.to instanceof URL) return event.to;
		if (event?.to) return new URL(String(event.to), window.location.href);
	} catch {}
	return new URL(window.location.href);
};

const primeDocumentTab = (doc, nav, expected) => {
	if (!(doc instanceof Document) || !(nav instanceof HTMLElement) || !expected) return false;
	const buttons = buttonsForNav(nav);
	const activeButton = buttons.find((button) => button.dataset.dosingTab === expected);
	if (!activeButton) return false;

	buttons.forEach((button) => {
		const active = button === activeButton;
		button.setAttribute('aria-selected', String(active));
		button.tabIndex = active ? 0 : -1;
		const panel = controlledPanel(button, doc);
		if (!(panel instanceof HTMLElement)) return;
		panel.hidden = false;
		panel.setAttribute('aria-hidden', String(!active));
		if ('inert' in panel) panel.inert = !active;
		else if (active) panel.removeAttribute('inert');
		else if (panel.hasAttribute('inert')) panel.setAttribute('inert', '');
	});

	// Each tab page exposes its tab on the nearest data-active-tab shell; set it in the incoming document.
	const shell = nav.closest('[data-active-tab]');
	if (shell instanceof HTMLElement) shell.dataset.activeTab = expected;
	return true;
};

const primeIncomingDocument = (doc, url, state) => {
	if (!(doc instanceof Document)) return false;
	// Apply hidden/reordered phone substance tabs before priming or swapping onto screen.
	substanceTabsPreference.apply(doc);
	let primed = false;
	const navs = Array.from(doc.querySelectorAll(NAV_SELECTOR)).filter((nav) => nav instanceof HTMLElement);
	for (const nav of navs) {
		const expected = urlTab(nav, url, state);
		if (!expected) continue;
		const selected = selectedButton(nav)?.dataset.dosingTab || '';
		if (expected === selected) continue;
		primed = primeDocumentTab(doc, nav, expected) || primed;
	}
	if (primed) doc.documentElement.dataset[RESTORE_DATASET_KEY] = 'true';
	return primed;
};

export const installTabHistoryRestore = () => {
	const runtime = window;
	if (runtime.__dosingTabHistoryRuntime) {
		runtime.__dosingTabHistoryRuntime.sync();
		return runtime.__dosingTabHistoryRuntime;
	}

	const root = document.documentElement;
	let restoring = false;
	let waitingForPageLoad = false;
	let restoreState = window.history.state;
	let restoreDeadline = 0;
	let restoreFrame = 0;
	let clearFrame = 0;
	let documentUrlKey = `${window.location.pathname}${window.location.search}${window.location.hash}`;
	let applyingRestore = false;

	const cancelRestoreFrame = () => {
		if (!restoreFrame) return;
		window.cancelAnimationFrame(restoreFrame);
		restoreFrame = 0;
	};

	const cancelClearFrame = () => {
		if (!clearFrame) return;
		window.cancelAnimationFrame(clearFrame);
		clearFrame = 0;
	};

	const finishRestore = () => {
		cancelRestoreFrame();
		cancelClearFrame();
		liveNavs().forEach(centerSelectedTab);
		clearFrame = window.requestAnimationFrame(() => {
			clearFrame = window.requestAnimationFrame(() => {
				clearFrame = 0;
				restoring = false;
				waitingForPageLoad = false;
				delete document.documentElement.dataset[RESTORE_DATASET_KEY];
				delete document.documentElement.dataset[PRIMED_DATASET_KEY];
				liveNavs().forEach(rememberSelection);
			});
		});
	};

	const scheduleRestorePass = () => {
		if (!restoring || waitingForPageLoad || restoreFrame) return;
		restoreFrame = window.requestAnimationFrame(() => {
			restoreFrame = 0;
			restorePass();
		});
	};

	const restorePass = () => {
		if (!restoring || waitingForPageLoad) return;
		const navs = liveNavs();
		let pending = false;

		for (const nav of navs) {
			syncPanelInteractivity(nav);
			const expected = locationTab(nav, restoreState);
			if (!expected || navReady(nav, expected)) {
				centerSelectedTab(nav);
				continue;
			}

			pending = true;
			const button = buttonsForNav(nav).find((candidate) => candidate.dataset.dosingTab === expected);
			if (!button || applyingRestore) continue;

			// Use the page's own controller once bound; the DOM was already primed, so nothing visibly changes.
			applyingRestore = true;
			try { button.click(); }
			finally { applyingRestore = false; }
		}

		if (!pending || performance.now() >= restoreDeadline) {
			finishRestore();
			return;
		}
		scheduleRestorePass();
	};

	const beginRestore = ({ state = window.history.state, waitForPageLoad = false } = {}) => {
		cancelRestoreFrame();
		cancelClearFrame();
		restoring = true;
		waitingForPageLoad = waitForPageLoad;
		restoreState = state;
		restoreDeadline = performance.now() + RESTORE_TIMEOUT_MS;

		// Leave the outgoing page untouched so Astro can animate it out.
		if (waitForPageLoad) delete document.documentElement.dataset[RESTORE_DATASET_KEY];
		else document.documentElement.dataset[RESTORE_DATASET_KEY] = 'true';

		if (!waitingForPageLoad) restorePass();
	};

	const hasMismatch = (state = window.history.state) => liveNavs().some((nav) => {
		const expected = locationTab(nav, state);
		return Boolean(expected && !navReady(nav, expected));
	});

	const sync = () => {
		if (restoring) {
			scheduleRestorePass();
			return;
		}
		liveNavs().forEach(syncPanelInteractivity);
		if (hasMismatch()) {
			beginRestore();
			return;
		}
		// The page's own script can already be on the right tab. TabNav.astro hid the panels before first paint,
		// and nothing else shows them again.
		if (!clearFrame && liveNavs().length) {
			delete document.documentElement.dataset[RESTORE_DATASET_KEY];
			delete document.documentElement.dataset[PRIMED_DATASET_KEY];
		}
		liveNavs().forEach((nav) => {
			rememberSelection(nav);
			centerSelectedTab(nav);
		});
	};

	const mutationObserver = new MutationObserver((mutations) => {
		if (restoring) {
			scheduleRestorePass();
			return;
		}

		// Store tabs chosen by page controllers, including swipes, before checking for mismatches.
		for (const mutation of mutations) {
			if (mutation.type !== 'attributes' || mutation.attributeName !== 'aria-selected') continue;
			const button = mutation.target;
			if (!(button instanceof HTMLButtonElement) || !button.matches(BUTTON_SELECTOR) || button.getAttribute('aria-selected') !== 'true') continue;
			const nav = asNav(button.closest(NAV_SELECTOR));
			if (nav) rememberSelection(nav);
		}

		liveNavs().forEach(syncPanelInteractivity);
		if (hasMismatch()) beginRestore();
	});

	mutationObserver.observe(document.documentElement, {
		subtree: true,
		childList: true,
		attributes: true,
		attributeFilter: ['aria-selected', 'aria-hidden', 'data-active-tab'],
	});

	window.addEventListener('popstate', (event) => {
		const targetUrlKey = `${window.location.pathname}${window.location.search}${window.location.hash}`;
		beginRestore({
			state: event.state,
			waitForPageLoad: targetUrlKey !== documentUrlKey,
		});
	});

	// Prime the requested tab in the parsed document before the swap, so pages open on the right tab.
	document.addEventListener('astro:before-swap', (event) => {
		const newDocument = event?.newDocument;
		if (!(newDocument instanceof Document)) return;
		const to = destinationUrl(event);
		// A followed link still has the page being left in history.state. Its remembered tab isn't for the new
		// page, which can share the address (/samples/ and /samples/?tab=stats).
		const followed = event.navigationType === 'push';
		const state = followed ? null : restoring ? restoreState : window.history.state;
		const primed = primeIncomingDocument(newDocument, to, state);
		if (!primed && !followed) return;
		// Also without a tab to restore: the page is swapped in before its address, so wait for both.
		beginRestore({ state, waitForPageLoad: true });
		if (!primed) return;
		newDocument.documentElement.dataset[RESTORE_DATASET_KEY] = 'true';
		newDocument.documentElement.dataset[PRIMED_DATASET_KEY] = 'true';
	});

	window.addEventListener('pageshow', (event) => {
		if (!event.persisted) return;
		documentUrlKey = `${window.location.pathname}${window.location.search}${window.location.hash}`;
		beginRestore({ state: window.history.state });
	});

	document.addEventListener('astro:page-load', () => {
		documentUrlKey = `${window.location.pathname}${window.location.search}${window.location.hash}`;
		if (restoring) {
			waitingForPageLoad = false;
			restoreDeadline = performance.now() + RESTORE_TIMEOUT_MS;
			restorePass();
			return;
		}
		sync();
	});

	const api = { sync, beginRestore, primeIncomingDocument };
	runtime.__dosingTabHistoryRuntime = api;
	sync();
	return api;
};
