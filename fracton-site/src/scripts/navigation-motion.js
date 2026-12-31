const navigationMotionWindow = window;

if (!navigationMotionWindow.__dosingNavigationMotionInit) {
	navigationMotionWindow.__dosingNavigationMotionInit = true;

	const sectionRoots = new Set(['/journal', '/combinations', '/substances', '/samples', '/more']);
	const substanceReturnStorageKey = 'dosing.substanceReturn.v1';
	const pageBackControlSelector = [
		'[data-dosing-back]',
		'.app-page-header__back',
		'.exp-back-btn',
		'.dosing-back-btn',
		'.exp-back-link',
	].join(',');
	let pendingIntent = null;
	let pendingIntentTimer = 0;

	const normalizePathname = (pathname) => {
		const normalized = String(pathname || '/')
			.replace(/\/index\.html$/i, '')
			.replace(/\/+$/, '');
		return normalized || '/';
	};

	const isNativeApp = () =>
		document.documentElement.classList.contains('native-capacitor-app')
		|| navigationMotionWindow.Capacitor?.isNativePlatform?.() === true;

	const isSubstanceDetailPath = (pathname = window.location.pathname) => {
		const normalized = normalizePathname(pathname);
		return normalized.startsWith('/substances/') && normalized !== '/substances';
	};

	const hasActiveHomeSearch = () => {
		if (!document.body?.classList.contains('home-search-active')) return false;
		const input = document.querySelector('[data-inline-search][data-variant="home"] [data-search-input]');
		return input instanceof HTMLInputElement && Boolean(input.value.trim());
	};

	const hasNativeBackOverlay = () =>
		hasActiveHomeSearch()
		|| document.body?.classList.contains('tag-detail-search-active')
		|| document.documentElement.hasAttribute('data-combo-picker-open')
		|| document.documentElement.hasAttribute('data-journal-wizard-open')
		|| document.documentElement.hasAttribute('data-journal-import-modal-open')
		|| document.documentElement.hasAttribute('data-exp-tutorial-open')
		|| document.documentElement.hasAttribute('data-exp-modal-open')
		|| document.documentElement.hasAttribute('data-fab-menu-open')
		|| document.documentElement.hasAttribute('data-info-dialog-open')
		|| document.documentElement.hasAttribute('data-more-vault-modal-open')
		|| document.documentElement.hasAttribute('data-personal-editor-open')
		|| document.documentElement.hasAttribute('data-dosing-user-data-dialog-open')
		|| document.documentElement.hasAttribute('data-onboarding-open')
		|| document.documentElement.hasAttribute('data-storage-persistence-prompt-open')
		|| document.documentElement.hasAttribute('data-desktop-more-open')
		|| document.documentElement.hasAttribute('data-donation-dialog-open')
		|| document.documentElement.hasAttribute('data-live-sample-open')
		|| document.documentElement.hasAttribute('data-pill-search-open')
		|| document.documentElement.hasAttribute('data-reagent-photo-open')
		|| document.documentElement.hasAttribute('data-samples-filters-open')
		|| document.documentElement.hasAttribute('data-app-sheet-open');

	// Android Back in the app goes through __nativeBackCommit straight to the active sheet; in a browser it comes through history.
	const overlayHistoryStateKey = '__dosingOverlayHistory';
	const overlayHistoryDepthKey = '__dosingOverlayHistoryDepth';
	// Stays when the page is left with the sheet open: the entry below is the same page without it.
	const overPageKey = '__dosingOverPage';
	let overlayHistoryEntryActive = false;
	let overlayHistoryDepth = 0;
	let overlayHistoryTraversalPending = false;
	let pageSwitching = false;

	const isBrowserOverlayHistory = () => !isNativeApp();
	const readOverlayHistoryDepth = (state = window.history.state) => {
		if (!state || typeof state !== 'object' || !state[overlayHistoryStateKey]) return 0;
		const depth = Number(state[overlayHistoryDepthKey]);
		return Number.isFinite(depth) && depth > 0 ? Math.floor(depth) : 1;
	};

	const stripOverlayHistoryState = () => {
		const state = window.history.state;
		if (!state || typeof state !== 'object' || !state[overlayHistoryStateKey]) return;
		const nextState = { ...state };
		delete nextState[overlayHistoryStateKey];
		delete nextState[overlayHistoryDepthKey];
		window.history.replaceState(nextState, '', window.location.href);
		overlayHistoryDepth = 0;
	};

	const pushOverlayHistoryEntry = (forceNewStep = false) => {
		if (!isBrowserOverlayHistory()) return false;
		const state = window.history.state;
		const currentHref = window.location.href;
		const currentDepth = readOverlayHistoryDepth(state);
		if (forceNewStep && currentDepth > 0) {
			const nextDepth = currentDepth + 1;
			window.history.pushState(
				{
					...(state && typeof state === 'object' ? state : {}),
					[overlayHistoryStateKey]: currentHref,
					[overlayHistoryDepthKey]: nextDepth,
				},
				'',
				window.location.href,
			);
			overlayHistoryEntryActive = true;
			overlayHistoryDepth = nextDepth;
			return true;
		}
		if (overlayHistoryEntryActive && currentDepth > 0) {
			overlayHistoryDepth = currentDepth;
			return false;
		}
		if (state && typeof state === 'object' && state[overlayHistoryStateKey] === currentHref) {
			overlayHistoryEntryActive = true;
			overlayHistoryDepth = currentDepth;
			return false;
		}
		if (state && typeof state === 'object' && state[overlayHistoryStateKey]) stripOverlayHistoryState();
		window.history.pushState(
			{
				...(state && typeof state === 'object' ? state : {}),
				[overlayHistoryStateKey]: currentHref,
				[overlayHistoryDepthKey]: 1,
				[overPageKey]: true,
			},
			'',
			window.location.href,
		);
		overlayHistoryEntryActive = true;
		overlayHistoryDepth = 1;
		return true;
	};

	const tabInAddress = (href) => {
		const url = new URL(href, window.location.href);
		return `${url.searchParams.get('tab') || ''}${url.hash}`;
	};

	const removeOverlayHistoryEntry = () => {
		if (!isBrowserOverlayHistory()) return;
		const state = window.history.state;
		if (!state || typeof state !== 'object' || !state[overlayHistoryStateKey]) return;
		// Choosing another tab closes a search. Going back here would undo that choice, so keep the entry
		// as a normal step: Back then returns to the search tab.
		if (tabInAddress(String(state[overlayHistoryStateKey])) !== tabInAddress(window.location.href)) {
			overlayHistoryEntryActive = false;
			stripOverlayHistoryState();
			return;
		}
		const depth = readOverlayHistoryDepth(state);
		overlayHistoryEntryActive = false;
		overlayHistoryDepth = 0;
		overlayHistoryTraversalPending = true;
		window.history.go(-depth);
	};

	const syncBrowserOverlayHistory = () => {
		if (!isBrowserOverlayHistory()) {
			overlayHistoryEntryActive = false;
			return;
		}
		if (pageSwitching) return;
		if (hasNativeBackOverlay()) {
			pushOverlayHistoryEntry();
			return;
		}
		if (overlayHistoryEntryActive) removeOverlayHistoryEntry();
		else stripOverlayHistoryState();
	};
	// Overlays call this right after opening; the observer is a fallback.
	navigationMotionWindow.__dosingSyncOverlayHistory = syncBrowserOverlayHistory;
	// Back to a page that was left with its sheet open. The sheet takes its old entry again, or closing it
	// would leave the page in the history twice.
	navigationMotionWindow.__dosingReuseOverlayEntry = () => {
		const state = window.history.state;
		if (!isBrowserOverlayHistory() || !state?.[overPageKey]) return false;
		window.history.replaceState({ ...state, [overlayHistoryStateKey]: window.location.href, [overlayHistoryDepthKey]: 1 }, '', window.location.href);
		return true;
	};
	// Navigating from an open overlay must not carry its history entry to the next page.
	const clearOverlayHistoryForNavigation = () => {
		if (!isBrowserOverlayHistory()) return false;
		overlayHistoryEntryActive = false;
		overlayHistoryDepth = 0;
		overlayHistoryTraversalPending = false;

		const state = window.history.state;
		if (!state || typeof state !== 'object' || !state[overlayHistoryStateKey]) return false;
		const nextState = { ...state };
		delete nextState[overlayHistoryStateKey];
		delete nextState[overlayHistoryDepthKey];
		window.history.replaceState(nextState, '', window.location.href);
		return true;
	};
	navigationMotionWindow.__dosingClearOverlayHistoryForNavigation = clearOverlayHistoryForNavigation;
	// A sheet stays open until the next page swaps in. Adding or removing its entry meanwhile races with
	// the router's own entry: the address stays on the old page and Back skips it.
	const pausePageOverlayHistory = (event) => {
		if (event.navigationType !== 'traverse') clearOverlayHistoryForNavigation();
		pageSwitching = true;
	};
	for (const name of ['astro:after-swap', 'astro:page-load']) {
		document.addEventListener(name, () => { pageSwitching = false; });
	}
	navigationMotionWindow.__dosingPushOverlayHistoryStep = () => {
		if (!hasNativeBackOverlay()) return false;
		return pushOverlayHistoryEntry(true);
	};
	navigationMotionWindow.__dosingRequestOverlayBack = () => {
		if (!isBrowserOverlayHistory() || !hasNativeBackOverlay()) return false;
		if (readOverlayHistoryDepth() < 1) return false;
		window.history.back();
		return true;
	};

	const overlayHistoryObserver = new MutationObserver(() => {
		syncBrowserOverlayHistory();
	});
	overlayHistoryObserver.observe(document.documentElement, {
		subtree: true,
		attributes: true,
		attributeFilter: [
			'class',
			'data-combo-picker-open',
			'data-journal-wizard-open',
			'data-journal-import-modal-open',
			'data-exp-tutorial-open',
			'data-exp-modal-open',
			'data-fab-menu-open',
			'data-info-dialog-open',
			'data-more-vault-modal-open',
			'data-personal-editor-open',
			'data-dosing-user-data-dialog-open',
			'data-onboarding-open',
			'data-storage-persistence-prompt-open',
			'data-desktop-more-open',
			'data-donation-dialog-open',
			'data-live-sample-open',
			'data-pill-search-open',
			'data-reagent-photo-open',
			'data-samples-filters-open',
			'data-app-sheet-open',
		],
	});
	syncBrowserOverlayHistory();

	const consumeOverlayPopState = (event) => {
		if (!isBrowserOverlayHistory()) return false;
		const nextDepth = readOverlayHistoryDepth(event.state);
		if (overlayHistoryTraversalPending) {
			overlayHistoryTraversalPending = false;
			overlayHistoryEntryActive = nextDepth > 0;
			overlayHistoryDepth = nextDepth;
			return true;
		}
		if (!overlayHistoryEntryActive || !hasNativeBackOverlay()) return false;

		const previousDepth = Math.max(1, overlayHistoryDepth);
		const direction = nextDepth < previousDepth ? 'back' : 'forward';
		const steps = Math.max(1, Math.abs(previousDepth - nextDepth));
		overlayHistoryEntryActive = nextDepth > 0;
		overlayHistoryDepth = nextDepth;
		const navigationRequest = new CustomEvent(
			direction === 'back' ? 'dosing:back-request' : 'dosing:forward-request',
			{
			cancelable: true,
			detail: { source: 'browser-history', direction, overlay: true, steps },
			},
		);
		const handled = !window.dispatchEvent(navigationRequest);
		if (!handled) return false;
		window.queueMicrotask(() => {
			syncBrowserOverlayHistory();
			// Only the top layer closed: the sheet under it has a new entry, without its own address.
			if (overlayHistoryEntryActive) window.dispatchEvent(new CustomEvent('dosing:overlay-entry-restored'));
		});
		return true;
	};

	// PwaBackBootstrap registers before the router and delegates here; this listener is a fallback.
	navigationMotionWindow.__dosingOverlayHistoryRuntime = {
		consumePopState: consumeOverlayPopState,
	};
	if (!navigationMotionWindow.__dosingEarlyOverlayPopstateBound) {
		window.addEventListener('popstate', (event) => {
			if (!consumeOverlayPopState(event)) return;
			event.preventDefault();
			event.stopImmediatePropagation();
		}, { capture: true });
	}

	const getSection = (pathname) => {
		const normalized = normalizePathname(pathname);
		if (normalized === '/journal' || normalized.startsWith('/journal/')) return '/journal';
		if (normalized === '/combinations' || normalized.startsWith('/combinations/')) return '/combinations';
		if (
			normalized === '/substances'
			|| normalized.startsWith('/substances/')
			|| normalized === '/tags'
			|| normalized.startsWith('/tags/')
		) {
			return '/substances';
		}
		if (normalized === '/more' || normalized.startsWith('/more/')) return '/more';
		return null;
	};

	const readIntent = (sourceElement) => {
		if (!(sourceElement instanceof Element)) return null;
		const explicitIntent = sourceElement.closest('[data-transition]')?.getAttribute('data-transition');
		if (explicitIntent) return explicitIntent;
		return sourceElement.closest(pageBackControlSelector) ? 'back' : null;
	};

	const rememberNamedIntent = (intent) => {
		window.clearTimeout(pendingIntentTimer);
		pendingIntent = intent;
		pendingIntentTimer = window.setTimeout(() => {
			pendingIntent = null;
		}, 1000);
	};

	const rememberIntent = (target) => {
		rememberNamedIntent(readIntent(target));
	};

	const readSubstanceReturnHref = () => {
		try {
			const raw = window.sessionStorage.getItem(substanceReturnStorageKey);
			const parsed = raw ? JSON.parse(raw) : null;
			if (parsed?.returnUrl && parsed?.substanceUrl) {
				const current = new URL(window.location.href);
				const expectedSubstance = new URL(parsed.substanceUrl, window.location.href);
				if (normalizePathname(current.pathname) === normalizePathname(expectedSubstance.pathname)) {
					return parsed.returnUrl;
				}
			}
		} catch {}
		return null;
	};

	const navigateSubstanceBack = () => {
		const returnHref = readSubstanceReturnHref();
		try {
			window.sessionStorage.removeItem(substanceReturnStorageKey);
		} catch {}

		rememberNamedIntent('back');
		if (returnHref) {
			// A stored return route is written right before a pushed substance navigation, so the source page is the previous entry.
			window.history.back();
			return true;
		}

		const fallbackHref = '/substances/';
		if (typeof window.__dosingNav === 'function') {
			window.__dosingNav(fallbackHref, { history: 'replace', transition: 'back' });
			return true;
		}

		window.location.assign(fallbackHref);
		return true;
	};

	// Some links call navigate() themselves, so the clicked control is not always known.
	document.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		rememberIntent(event.target);
	}, { capture: true, passive: true });

	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		rememberIntent(event.target);
	}, { capture: true });

	// A stored return route proves an in-app push; a cold-start deep link falls back to the parent page.
	document.addEventListener('click', (event) => {
		if (!isNativeApp()) return;
		if (!(event.target instanceof Element)) return;
		if (!event.target.closest('[data-dosing-back]')) return;
		if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
		if (event.button !== 0) return;

		event.preventDefault();
		event.stopImmediatePropagation();
		navigateSubstanceBack();
	}, { capture: true });

	// Same fallback for Android Back; sheets and overlays take Back first.
	window.addEventListener('dosing:back-request', (event) => {
		if (!isNativeApp() || !isSubstanceDetailPath() || hasNativeBackOverlay()) return;
		if (event.defaultPrevented) return;
		event.preventDefault();
		navigateSubstanceBack();
	});

	document.addEventListener('astro:before-preparation', (event) => {
		pausePageOverlayHistory(event);
		const explicitIntent = readIntent(event.sourceElement) || pendingIntent;
		window.clearTimeout(pendingIntentTimer);
		pendingIntent = null;

		// History traversal and every top-left Back control use the same reverse animation.
		if (event.direction === 'back' || explicitIntent === 'back') {
			event.direction = 'back';
			return;
		}

		const fromPath = normalizePathname(event.from?.pathname || window.location.pathname);
		const toPath = normalizePathname(event.to?.pathname || fromPath);
		const fromSection = getSection(fromPath);
		const toSection = getSection(toPath);

		const isTopLevelSectionSwitch = Boolean(
			toSection
			&& sectionRoots.has(toPath)
			&& fromSection !== toSection
		);

		// Top-level destinations crossfade; deeper pages slide.
		event.direction = explicitIntent === 'tab'
			|| isTopLevelSectionSwitch
			|| fromPath === toPath
			? 'tab'
			: 'push';
	});
}
