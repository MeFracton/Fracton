import { bindTabSwipe } from '../lib/client/tab-swipe';

const DECLARED_TABS_SELECTOR = '[data-sliding-tabs]';

const asElement = (value) => value instanceof HTMLElement ? value : null;

/* Shared horizontal tab behaviour for detail pages. Pages give their tab order, aliases and page-specific work. */
export const bindSlidingTabs = (shell, options = {}) => {
	if (!(shell instanceof HTMLElement)) return null;
	if (shell.__dosingSlidingTabsController) return shell.__dosingSlidingTabsController;

	const viewport = asElement(shell.querySelector('[data-dosing-viewport]'));
	const tabButtons = Array.from(shell.querySelectorAll('[data-dosing-tab]')).filter((button) => button instanceof HTMLButtonElement);
	const panels = Array.from(shell.querySelectorAll('[data-dosing-panel]')).filter((panel) => panel instanceof HTMLElement);
	if (!viewport || !tabButtons.length || !panels.length) return null;

	const panelByTab = new Map(panels.map((panel) => [panel.dataset.dosingPanel || '', panel]));
	const visibleButtons = tabButtons.filter((button) => !button.hidden);
	const visibleTabs = new Set(visibleButtons.map((button) => button.dataset.dosingTab || '').filter(Boolean));
	const buttonTabs = visibleButtons.map((button) => button.dataset.dosingTab || '').filter(Boolean);
	const requestedOrder = Array.isArray(options.tabOrder) && options.tabOrder.length ? options.tabOrder : buttonTabs;
	const tabOrder = Array.from(new Set(requestedOrder.filter((tab) => panelByTab.has(tab) && visibleTabs.has(tab))));
	if (!tabOrder.length) return null;

	const aliases = options.aliases && typeof options.aliases === 'object' ? options.aliases : {};
	const normalizeTab = (value) => aliases[value] || value;
	const defaultTab = tabOrder.includes(options.defaultTab) ? options.defaultTab : tabOrder[0];
	const hashMap = options.hashMap && typeof options.hashMap === 'object' ? options.hashMap : {};
	const hashForTab = (tab) => String(hashMap[tab] || tab);
	const tabForHash = (value) => {
		const raw = String(value || '').replace(/^#/, '').trim().toLowerCase();
		if (!raw) return defaultTab;
		const mapped = Object.entries(hashMap).find(([, hash]) => String(hash || '').toLowerCase() === raw)?.[0] || raw;
		return normalizeTab(mapped);
	};
	const tabNav = asElement(shell.querySelector(options.tabNavSelector || '.journal-tabs'));
	const eventName = options.eventName || 'dosing:tab-change';
	const preparationRadius = Math.max(1, Math.floor(Number(options.preparationRadius) || 1));
	const cleanups = [];
	let activeTab = defaultTab;
	let destroyed = false;
	let viewportHeightFrame = 0;
	let viewportHeightTimer = 0;
	let panelMotionTimer = 0;
	let panelPreparationIdle = 0;
	let panelPreparationTimer = 0;
	let hasPreparedInitialPanels = false;

	const prepareNearbyPanels = () => {
		panelPreparationIdle = 0;
		panelPreparationTimer = 0;
		const activeIndex = tabOrder.indexOf(activeTab);
		for (let index = activeIndex - preparationRadius; index <= activeIndex + preparationRadius; index += 1) {
			const panel = panelByTab.get(tabOrder[index]);
			if (panel) panel.dataset.dosingPanelPrepared = 'true';
		}
	};

	const scheduleNearbyPanelPreparation = () => {
		if (panelPreparationIdle && typeof window.cancelIdleCallback === 'function') {
			window.cancelIdleCallback(panelPreparationIdle);
			panelPreparationIdle = 0;
		}
		if (panelPreparationTimer) {
			window.clearTimeout(panelPreparationTimer);
			panelPreparationTimer = 0;
		}
		if (typeof window.requestIdleCallback === 'function') {
			panelPreparationIdle = window.requestIdleCallback(prepareNearbyPanels, { timeout: 600 });
		} else {
			panelPreparationTimer = window.setTimeout(prepareNearbyPanels, 32);
		}
	};

	const applyViewportHeight = () => {
		// Compact layouts keep the active panel in normal flow, so it grows on its own when a disclosure opens.
		if (window.matchMedia?.('(max-width: 63.999rem)')?.matches) {
			viewport.style.removeProperty('height');
			return;
		}
		if (shell.classList.contains('dosing-substance-page--desktop-reference')
			&& window.matchMedia?.('(min-width: 50rem)')?.matches) {
			viewport.style.removeProperty('height');
			return;
		}
		const activePanel = panelByTab.get(activeTab);
		if (activePanel) viewport.style.height = `${activePanel.scrollHeight}px`;
	};

	const scheduleViewportHeightSync = () => {
		if (viewportHeightFrame) cancelAnimationFrame(viewportHeightFrame);
		if (viewportHeightTimer) window.clearTimeout(viewportHeightTimer);
		const commit = () => {
			viewportHeightTimer = 0;
			viewportHeightFrame = requestAnimationFrame(() => {
				viewportHeightFrame = 0;
				applyViewportHeight();
			});
		};
		const panelIsMoving = shell.classList.contains('is-switching-tabs')
			&& !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
		if (panelIsMoving) viewportHeightTimer = window.setTimeout(commit, 340);
		else commit();
	};

	const syncViewportHeight = () => {
		if (shell.classList.contains('is-switching-tabs')) {
			scheduleViewportHeightSync();
			return;
		}
		applyViewportHeight();
	};

	const syncPanelPositions = () => {
		const activeIndex = tabOrder.indexOf(activeTab);
		shell.style.setProperty('--tab-active-index', String(activeIndex));
		tabOrder.forEach((tab, index) => {
			const panel = panelByTab.get(tab);
			if (!panel) return;
			panel.style.setProperty('--tab-panel-index', String(index));
			panel.style.setProperty('--tab-panel-offset', `${(index - activeIndex) * 100}%`);
		});
	};

	const clearMotionPanels = () => {
		if (panelMotionTimer) {
			window.clearTimeout(panelMotionTimer);
			panelMotionTimer = 0;
		}
		panels.forEach((panel) => delete panel.dataset.dosingPanelMoving);
		shell.classList.remove('is-switching-tabs');
	};

	const markMotionPanels = (tabs, clearAfterTransition = true) => {
		if (panelMotionTimer) {
			window.clearTimeout(panelMotionTimer);
			panelMotionTimer = 0;
		}
		const movingTabs = new Set(tabs.filter(Boolean));
		shell.classList.add('is-switching-tabs');
		panels.forEach((panel) => {
			if (movingTabs.has(panel.dataset.dosingPanel || '')) panel.dataset.dosingPanelMoving = 'true';
			else delete panel.dataset.dosingPanelMoving;
		});
		if (!clearAfterTransition) return;
		panelMotionTimer = window.setTimeout(() => {
			panelMotionTimer = 0;
			panels.forEach((panel) => delete panel.dataset.dosingPanelMoving);
			shell.classList.remove('is-switching-tabs');
			scheduleNearbyPanelPreparation();
		}, 340);
	};

	const scrollActiveTabIntoView = (button, behavior = 'smooth') => {
		if (!tabNav || !button || typeof tabNav.scrollTo !== 'function') return;
		const maxScrollLeft = Math.max(0, tabNav.scrollWidth - tabNav.clientWidth);
		const targetScrollLeft = button.offsetLeft - (tabNav.clientWidth - button.offsetWidth) / 2;
		tabNav.scrollTo({
			left: Math.max(0, Math.min(maxScrollLeft, targetScrollLeft)),
			behavior,
		});
	};

	const syncLocationHash = () => {
		const next = new URL(window.location.href);
		next.hash = (options.preserveDefaultHash || activeTab !== defaultTab) ? hashForTab(activeTab) : '';
		history.replaceState(history.state, '', next);
	};

	const dispatchTabChange = () => {
		const eventDetail = { tab: activeTab, shell, controller, syncViewportHeight };
		window.dispatchEvent(new CustomEvent(eventName, { detail: eventDetail }));
		if (typeof options.onChange === 'function') options.onChange(activeTab, eventDetail);
	};

	const setActiveTab = (value, changeOptions = {}) => {
		if (destroyed) return activeTab;
		const previousTab = activeTab;
		const normalized = normalizeTab(value);
		activeTab = tabOrder.includes(normalized) ? normalized : defaultTab;
		const animate = changeOptions.animate !== false;
		if (animate) markMotionPanels([previousTab, activeTab]);
		else clearMotionPanels();
		shell.dataset.activeTab = activeTab;
		syncPanelPositions();

		let activeButton = null;
		tabButtons.forEach((button) => {
			const isActive = button.dataset.dosingTab === activeTab;
			button.setAttribute('aria-selected', String(isActive));
			button.tabIndex = isActive ? 0 : -1;
			if (isActive) activeButton = button;
		});
		panels.forEach((panel) => panel.setAttribute('aria-hidden', String(panel.dataset.dosingPanel !== activeTab)));
		// Prepare the visible panel and its neighbours first; later ones after motion settles.
		if (!hasPreparedInitialPanels) {
			hasPreparedInitialPanels = true;
			prepareNearbyPanels();
		}
		// Don't force a layout read in the tap handler; let the slide start first.
		scheduleViewportHeightSync();
		if (changeOptions.scrollTab !== false) scrollActiveTabIntoView(activeButton, changeOptions.scrollBehavior || 'smooth');

		if (changeOptions.dispatchChange !== false) dispatchTabChange();
		if (changeOptions.updateHash !== false) syncLocationHash();
		return activeTab;
	};

	tabButtons.forEach((button) => {
		const onPointerDown = () => markMotionPanels([activeTab, button.dataset.dosingTab || defaultTab]);
		const onClick = () => setActiveTab(button.dataset.dosingTab || defaultTab);
		const onKeyDown = (event) => {
			if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
			const enabled = tabButtons.filter((item) => !item.disabled && !item.hidden);
			const currentIndex = enabled.indexOf(button);
			if (currentIndex < 0 || enabled.length < 2) return;
			let nextIndex = currentIndex;
			if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % enabled.length;
			else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + enabled.length) % enabled.length;
			else if (event.key === 'Home') nextIndex = 0;
			else if (event.key === 'End') nextIndex = enabled.length - 1;
			else return;
			event.preventDefault();
			const nextButton = enabled[nextIndex];
			markMotionPanels([activeTab, nextButton.dataset.dosingTab || defaultTab]);
			setActiveTab(nextButton.dataset.dosingTab || defaultTab);
			nextButton.focus();
		};
		button.addEventListener('pointerdown', onPointerDown, { passive: true });
		button.addEventListener('click', onClick);
		button.addEventListener('keydown', onKeyDown);
		cleanups.push(() => {
			button.removeEventListener('pointerdown', onPointerDown);
			button.removeEventListener('click', onClick);
			button.removeEventListener('keydown', onKeyDown);
		});
	});

	if (options.syncHashChanges) {
		const onHashChange = () => {
			const nextTab = tabForHash(window.location.hash);
			if (tabOrder.includes(nextTab)) setActiveTab(nextTab, { updateHash: false, scrollTab: false });
		};
		window.addEventListener('hashchange', onHashChange);
		cleanups.push(() => window.removeEventListener('hashchange', onHashChange));
	}

	const nestedScrollSelector = '[data-sliding-tab-scroll], .dosing-dose-card .dosing-source-controls, .dosing-dose-card .dosing-route-controls, .dosing-graph-card .dosing-route-controls, .dosing-timing-route-controls';

	const asEventElement = (target) => {
		if (target instanceof Element) return target;
		return target?.parentElement instanceof Element ? target.parentElement : null;
	};

	// Source and route rows are both swipeable pill lists.
	const pillsSelector = '.dosing-route-pills, .dosing-source-pills';

	const getNestedScrollSurface = (target) => {
		const element = asEventElement(target);
		const control = element?.closest(nestedScrollSelector);
		if (!control) return null;
		const surface = element.closest(pillsSelector) || control.querySelector(pillsSelector);
		if (!(surface instanceof HTMLElement)) return null;
		// Only claim the gesture for a real inner scroller. Short route lists
		// should leave horizontal swipes available to the surrounding tab page.
		return surface.scrollWidth > surface.clientWidth + 1 ? surface : null;
	};

	const configureNestedScrollSurface = (surface) => {
		if (!(surface instanceof HTMLElement)) return;
		surface.style.touchAction = 'pan-x pan-y';
		surface.style.overflowX = 'auto';
		surface.style.overflowY = 'hidden';
		surface.style.overscrollBehaviorX = 'contain';
		surface.querySelectorAll('button').forEach((button) => {
			if (button instanceof HTMLElement) button.style.touchAction = 'pan-x pan-y';
		});
		const control = surface.closest(nestedScrollSelector);
		if (control instanceof HTMLElement) {
			control.style.touchAction = 'pan-x pan-y';
			control.style.overscrollBehavior = 'contain';
		}
		const panel = surface.closest('[data-dosing-panel]');
		if (panel instanceof HTMLElement) panel.style.touchAction = 'pan-x pan-y';
		viewport.style.touchAction = 'pan-x pan-y';
	};

	// A marked nested scroller needs both axes allowed on its ancestors so it can take horizontal movement.
	const nestedScrollPanel = panels.find((panel) => panel.querySelector(nestedScrollSelector));
	viewport.style.touchAction = nestedScrollPanel ? 'pan-x pan-y' : 'pan-y';
	if (nestedScrollPanel) nestedScrollPanel.style.touchAction = 'pan-x pan-y';
	shell.querySelectorAll(nestedScrollSelector).forEach((control) => {
		if (!(control instanceof HTMLElement)) return;
		const surface = control.matches(pillsSelector) ? control : control.querySelector(pillsSelector);
		if (surface instanceof HTMLElement) configureNestedScrollSurface(surface);
	});
	const swipeController = bindTabSwipe({
		shell,
		viewport,
		tabOrder,
		getPanel: (tab) => panelByTab.get(tab) || null,
		getActiveTab: () => activeTab,
		setActiveTab,
		getNestedScrollSurface,
		// Maps and other surfaces that use horizontal drags themselves.
		shouldIgnoreTarget: (target) => target instanceof Element && Boolean(target.closest('[data-no-tab-swipe]')),
		onGestureStart: (activeIndex) => {
			markMotionPanels([
				tabOrder[activeIndex - 1],
				tabOrder[activeIndex],
				tabOrder[activeIndex + 1],
			], false);
		},
		onGestureEnd: (activeIndex, nextIndex) => {
			if (activeIndex === nextIndex) markMotionPanels([activeTab]);
		},
	});
	cleanups.push(() => swipeController.destroy());

	let resizeObserver = null;
	if (typeof ResizeObserver === 'function') {
		resizeObserver = new ResizeObserver(scheduleViewportHeightSync);
		panels.forEach((panel) => resizeObserver.observe(panel));
	}
	const onResize = () => scheduleViewportHeightSync();
	window.addEventListener('resize', onResize);
	cleanups.push(() => {
		resizeObserver?.disconnect();
		window.removeEventListener('resize', onResize);
	});

	const controller = {
		setActiveTab,
		syncViewportHeight,
		get activeTab() { return activeTab; },
		destroy() {
			if (destroyed) return;
			destroyed = true;
			if (viewportHeightFrame) cancelAnimationFrame(viewportHeightFrame);
			if (viewportHeightTimer) window.clearTimeout(viewportHeightTimer);
			if (panelMotionTimer) window.clearTimeout(panelMotionTimer);
			if (panelPreparationIdle && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(panelPreparationIdle);
			if (panelPreparationTimer) window.clearTimeout(panelPreparationTimer);
			shell.classList.remove('is-switching-tabs');
			cleanups.splice(0).forEach((cleanup) => cleanup());
			delete shell.__dosingSlidingTabsController;
		},
	};
	shell.__dosingSlidingTabsController = controller;
	const onBeforeSwap = () => controller.destroy();
	document.addEventListener('astro:before-swap', onBeforeSwap, { once: true });
	cleanups.push(() => document.removeEventListener('astro:before-swap', onBeforeSwap));

	// Restore the URL tab as initial state, so there is no visible slide on load.
	shell.dataset.dosingTabsRestoring = 'true';
	setActiveTab(tabForHash(window.location.hash), {
		updateHash: false,
		scrollTab: true,
		scrollBehavior: 'auto',
		animate: false,
	});
	requestAnimationFrame(() => {
		if (destroyed) return;
		const activeButton = tabButtons.find((button) => button.dataset.dosingTab === activeTab);
		scrollActiveTabIntoView(activeButton, 'auto');
		delete shell.dataset.dosingTabsRestoring;
	});
	return controller;
};

const splitDeclaration = (value) => String(value || '')
	.split(',')
	.map((item) => item.trim())
	.filter(Boolean);

const parseAliases = (value) => Object.fromEntries(splitDeclaration(value)
	.map((item) => item.split(':').map((part) => part.trim()))
	.filter(([alias, target]) => alias && target));

/* Bind every page shell that declares sliding tabs, independent of page modules, so one failure cannot break the tabs. */
export const bindDeclaredSlidingTabs = (root = document) => {
	const shells = [];
	if (root instanceof HTMLElement && root.matches(DECLARED_TABS_SELECTOR)) shells.push(root);
	if (typeof root.querySelectorAll === 'function') shells.push(...root.querySelectorAll(DECLARED_TABS_SELECTOR));
	return Array.from(new Set(shells)).map((shell) => bindSlidingTabs(shell, {
		tabOrder: splitDeclaration(shell.dataset.slidingTabOrder),
		aliases: parseAliases(shell.dataset.slidingTabAliases),
	})).filter(Boolean);
};

export const installDeclaredSlidingTabs = () => {
	const runtime = window;
	if (runtime.__dosingDeclaredSlidingTabsInstalled) {
		bindDeclaredSlidingTabs(document);
		return;
	}
	runtime.__dosingDeclaredSlidingTabsInstalled = true;
	const bind = () => bindDeclaredSlidingTabs(document);
	document.addEventListener('astro:page-load', bind);
	bind();
};
