export interface TabSwipeOptions {
	shell: HTMLElement;
	viewport: HTMLElement;
	tabOrder: readonly string[];
	getPanel(tab: string): HTMLElement | null;
	getActiveTab(): string;
	setActiveTab(tab: string): void;
	canStart?(): boolean;
	shouldIgnoreTarget?(target: EventTarget | null): boolean;
	getNestedScrollSurface?(target: EventTarget | null): HTMLElement | null;
	onGestureStart?(activeIndex: number): void;
	onGestureEnd?(activeIndex: number, nextIndex: number): void;
}

export interface TabSwipeController {
	destroy(): void;
}

const controllers = new WeakMap<HTMLElement, TabSwipeController>();

/* Finger tracking and release for horizontal tab pages. Pages own their content, URL state and activation. */
export const bindTabSwipe = (options: TabSwipeOptions): TabSwipeController => {
	const existing = controllers.get(options.viewport);
	if (existing) return existing;

	const { shell, viewport, tabOrder } = options;
	const panelByTab = new Map(
		tabOrder
			.map((tab) => [tab, options.getPanel(tab)] as const)
			.filter((entry): entry is readonly [string, HTMLElement] => entry[1] instanceof HTMLElement),
	);
	let dragging = false;
	let axisLocked: 'x' | 'y' | null = null;
	let startX = 0;
	let startY = 0;
	let startTime = 0;
	let currentDx = 0;
	let viewportWidth = 1;
	let nestedScrollSurface: HTMLElement | null = null;
	let nestedScrollStartX = 0;
	let nestedScrollStartY = 0;
	let nestedScrollStartLeft = 0;
	let nestedScrollAxis: 'x' | 'y' | null = null;

	const activeTab = () => {
		const current = options.getActiveTab();
		return tabOrder.includes(current) ? current : tabOrder[0];
	};

	const clearNestedScroll = () => {
		nestedScrollSurface = null;
		nestedScrollAxis = null;
	};

	// Lets the tab bar's underline follow the finger (tab-indicator.js).
	const announceDrag = (detail: { from?: string; to?: string; progress: number | null }) => {
		shell.dispatchEvent(new CustomEvent('dosing:tab-drag', { bubbles: true, detail }));
	};

	const clearDrag = () => {
		if (shell.classList.contains('is-dragging')) announceDrag({ progress: null });
		shell.classList.remove('is-dragging');
		panelByTab.forEach((panel) => {
			panel.style.removeProperty('transform');
		});
	};

	const applyDrag = (dx: number) => {
		const activeIndex = tabOrder.indexOf(activeTab());
		shell.classList.add('is-dragging');
		for (let index = activeIndex - 1; index <= activeIndex + 1; index += 1) {
			const panel = panelByTab.get(tabOrder[index]);
			if (!panel) continue;
			const offset = ((index - activeIndex) * viewportWidth) + dx;
			panel.style.transform = `translate3d(${offset}px, 0, 0)`;
		}
		const neighbour = tabOrder[activeIndex + (dx < 0 ? 1 : -1)];
		if (neighbour) announceDrag({ from: tabOrder[activeIndex], to: neighbour, progress: Math.abs(dx) / viewportWidth });
	};

	const onTouchStart = (event: TouchEvent) => {
		if (event.touches.length !== 1 || options.canStart?.() === false) return;
		if (options.shouldIgnoreTarget?.(event.target)) return;
		const nestedSurface = options.getNestedScrollSurface?.(event.target);
		if (nestedSurface) {
			nestedScrollSurface = nestedSurface;
			nestedScrollStartX = event.touches[0].clientX;
			nestedScrollStartY = event.touches[0].clientY;
			nestedScrollStartLeft = nestedSurface.scrollLeft;
			nestedScrollAxis = null;
			dragging = false;
			axisLocked = null;
			return;
		}

		clearNestedScroll();
		dragging = true;
		axisLocked = null;
		startX = event.touches[0].clientX;
		startY = event.touches[0].clientY;
		startTime = Date.now();
		currentDx = 0;
		viewportWidth = viewport.clientWidth || 1;
		options.onGestureStart?.(tabOrder.indexOf(activeTab()));
	};

	const onTouchMove = (event: TouchEvent) => {
		if (nestedScrollSurface) {
			if (event.touches.length !== 1) return;
			const dx = event.touches[0].clientX - nestedScrollStartX;
			const dy = event.touches[0].clientY - nestedScrollStartY;
			if (nestedScrollAxis === null) {
				const absX = Math.abs(dx);
				const absY = Math.abs(dy);
				if (absX < 6 && absY < 6) return;
				if (absX >= 6 && absX >= absY) nestedScrollAxis = 'x';
				else if (absY >= 10 && absY > absX * 1.4) {
					clearNestedScroll();
					return;
				} else return;
			}
			if (nestedScrollAxis === 'x') {
				const maxScrollLeft = Math.max(0, nestedScrollSurface.scrollWidth - nestedScrollSurface.clientWidth);
				nestedScrollSurface.scrollLeft = Math.max(0, Math.min(maxScrollLeft, nestedScrollStartLeft - dx));
				event.preventDefault();
			}
			return;
		}
		if (!dragging || event.touches.length !== 1) return;

		const dx = event.touches[0].clientX - startX;
		const dy = event.touches[0].clientY - startY;
		if (axisLocked === null) {
			const absX = Math.abs(dx);
			const absY = Math.abs(dy);
			if (absX < 6 && absY < 6) return;
			if (absX >= 6 && absX >= absY) axisLocked = 'x';
			else if (absY >= 10 && absY > absX * 1.4) axisLocked = 'y';
			else return;
		}
		if (axisLocked !== 'x') return;

		const activeIndex = tabOrder.indexOf(activeTab());
		let clamped = dx;
		if (activeIndex === 0 && clamped > 0) clamped *= 0.25;
		if (activeIndex === tabOrder.length - 1 && clamped < 0) clamped *= 0.25;
		currentDx = clamped;
		applyDrag(clamped);
		event.preventDefault();
	};

	const endDrag = () => {
		if (nestedScrollSurface) {
			clearNestedScroll();
			return;
		}
		if (!dragging) return;
		const wasHorizontal = axisLocked === 'x';
		const elapsed = Date.now() - startTime;
		dragging = false;
		axisLocked = null;
		clearDrag();
		if (!wasHorizontal) {
			currentDx = 0;
			return;
		}

		const activeIndex = tabOrder.indexOf(activeTab());
		const distanceThreshold = Math.max(48, viewportWidth * 0.2);
		const isFlick = elapsed < 300 && Math.abs(currentDx) > 40;
		let nextIndex = activeIndex;
		if ((currentDx < -distanceThreshold || (isFlick && currentDx < 0)) && activeIndex < tabOrder.length - 1) nextIndex += 1;
		else if ((currentDx > distanceThreshold || (isFlick && currentDx > 0)) && activeIndex > 0) nextIndex -= 1;
		if (nextIndex !== activeIndex) options.setActiveTab(tabOrder[nextIndex]);
		options.onGestureEnd?.(activeIndex, nextIndex);
		currentDx = 0;
	};

	viewport.addEventListener('touchstart', onTouchStart, { passive: true });
	viewport.addEventListener('touchmove', onTouchMove, { passive: false });
	viewport.addEventListener('touchend', endDrag);
	viewport.addEventListener('touchcancel', endDrag);

	let controller: TabSwipeController;
	const onBeforeSwap = () => controller.destroy();
	controller = {
		destroy() {
			document.removeEventListener('astro:before-swap', onBeforeSwap);
			clearNestedScroll();
			clearDrag();
			viewport.removeEventListener('touchstart', onTouchStart);
			viewport.removeEventListener('touchmove', onTouchMove);
			viewport.removeEventListener('touchend', endDrag);
			viewport.removeEventListener('touchcancel', endDrag);
			controllers.delete(viewport);
		},
	};
	controllers.set(viewport, controller);
	document.addEventListener('astro:before-swap', onBeforeSwap, { once: true });
	return controller;
};

export const tabSwipe = { bind: bindTabSwipe };
