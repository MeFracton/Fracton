type FabMenuRuntime = Window & {
	__dosingSyncOverlayHistory?: () => void;
	__dosingSyncAndroidBackHandler?: () => void;
};

export const bindFabMenu = (root: HTMLElement) => {
	if (root.dataset.fabMenuBound === 'true') return;
	const toggle = root.querySelector<HTMLButtonElement>('[data-fab-menu-toggle]');
	const menu = root.querySelector<HTMLElement>('[role="menu"]');
	const items = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-fab-menu-action]'));
	if (!toggle || !menu || !items.length) return;
	root.dataset.fabMenuBound = 'true';

	const controller = new AbortController();
	const { signal } = controller;
	const runtime = window as FabMenuRuntime;
	const label = toggle.getAttribute('aria-label') || 'Add';
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	let open = false;
	let selectionTimer = 0;
	const syncMenuOverflow = () => {
		const gap = Number.parseFloat(getComputedStyle(menu).rowGap) || 0;
		const contentHeight = items.reduce((height, item) => height + item.offsetHeight, 0) + gap * (items.length - 1);
		menu.classList.toggle('is-scrollable', contentHeight > menu.clientHeight + 1);
	};

	const setOpen = (next: boolean, restoreFocus = false) => {
		window.clearTimeout(selectionTimer);
		selectionTimer = 0;
		open = next;
		root.classList.toggle('is-open', open);
		if (open) syncMenuOverflow();
		toggle.setAttribute('aria-expanded', String(open));
		toggle.setAttribute('aria-label', open ? 'Close add menu' : label);
		if (!open && menu.contains(document.activeElement)) toggle.focus({ preventScroll: true });
		menu.inert = !open;
		menu.setAttribute('aria-hidden', String(!open));
		items.forEach((item) => { item.tabIndex = open ? 0 : -1; });
		document.documentElement.toggleAttribute('data-fab-menu-open', open);
		// Let the overlay observer handle closing, so selecting an action can
		// open its sheet or navigate in the same task without racing history.back().
		if (open) runtime.__dosingSyncOverlayHistory?.();
		runtime.__dosingSyncAndroidBackHandler?.();
		if (restoreFocus) toggle.focus({ preventScroll: true });
	};

	toggle.addEventListener('click', (event) => {
		setOpen(!open);
		if (open && !event.detail) items[0].focus({ preventScroll: true });
	}, { signal });
	root.querySelector('[data-fab-menu-dismiss]')?.addEventListener('click', () => setOpen(false, true), { signal });
	items.forEach((item) => item.addEventListener('click', () => {
		if (!open || selectionTimer) return;
		selectionTimer = window.setTimeout(() => {
			setOpen(false);
			root.dispatchEvent(new CustomEvent('dosing:fab-menu-select', { bubbles: true, detail: { value: item.dataset.fabMenuAction } }));
		}, reducedMotion.matches ? 0 : 100);
	}, { signal }));

	root.addEventListener('keydown', (event) => {
		const index = items.indexOf(document.activeElement as HTMLButtonElement);
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!open) setOpen(true);
			const next = index < 0 ? (event.key === 'ArrowDown' ? 0 : items.length - 1)
				: (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
			items[next].focus({ preventScroll: true });
		} else if (open && (event.key === 'Home' || event.key === 'End')) {
			event.preventDefault();
			items[event.key === 'Home' ? 0 : items.length - 1].focus({ preventScroll: true });
		}
	}, { signal });
	document.addEventListener('keydown', (event) => {
		if (event.defaultPrevented || !open || event.key !== 'Escape') return;
		event.preventDefault();
		setOpen(false, true);
	}, { signal });
	document.addEventListener('focusin', (event) => {
		if (open && event.target instanceof Node && !root.contains(event.target)) setOpen(false);
	}, { signal });
	window.addEventListener('dosing:back-request', (event) => {
		if (event.defaultPrevented || !open) return;
		event.preventDefault();
		setOpen(false, true);
	}, { signal });
	window.addEventListener('resize', () => {
		if (open && !root.getClientRects().length) setOpen(false);
		else if (open) syncMenuOverflow();
	}, { signal });
	const visibility = new MutationObserver(() => {
		if (open && root.hidden) setOpen(false);
	});
	visibility.observe(root, { attributes: true, attributeFilter: ['hidden'] });
	document.addEventListener('astro:before-swap', () => {
		setOpen(false);
		visibility.disconnect();
		controller.abort();
	}, { once: true, signal });
};
