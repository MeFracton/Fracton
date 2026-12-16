const DEFAULT_COLLAPSE_SCROLL_THRESHOLD = 12;

const measureExpandedWidth = (fab: HTMLButtonElement) => {
	const clone = fab.cloneNode(true);
	if (!(clone instanceof HTMLButtonElement)) return 0;

	clone.classList.remove('is-collapsed');
	clone.removeAttribute('data-bound');
	clone.setAttribute('aria-hidden', 'true');
	clone.style.position = 'fixed';
	clone.style.left = '-10000px';
	clone.style.top = '0';
	clone.style.visibility = 'hidden';
	clone.style.pointerEvents = 'none';
	clone.style.transform = 'none';
	clone.style.transition = 'none';
	clone.style.width = 'max-content';
	clone.style.maxWidth = 'none';
	clone.style.height = 'auto';
	clone.style.overflow = 'visible';
	document.body.appendChild(clone);
	const width = Math.ceil(clone.getBoundingClientRect().width) + 4;
	clone.remove();
	return width;
};

const getScrollTop = (scrollContainer: HTMLElement | null) => {
	const mainFrameScroll = scrollContainer instanceof HTMLElement ? scrollContainer.scrollTop : 0;
	const pageScroll = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
	return Math.max(mainFrameScroll, pageScroll);
};

/* Shared Add FAB behaviour. Returns a cleanup; page swaps are handled too. */
export const bindExpandableFab = (
	fab: unknown,
	options: { collapseThreshold?: number } = {},
) => {
	if (!(fab instanceof HTMLButtonElement)) return () => {};

	const collapseThreshold = Number.isFinite(options.collapseThreshold)
		? Number(options.collapseThreshold)
		: DEFAULT_COLLAPSE_SCROLL_THRESHOLD;
	let scrollContainer: HTMLElement | null = null;
	let stateRaf = 0;
	let metricsRaf = 0;
	let destroyed = false;

	const syncFabState = () => {
		if (destroyed || !fab.isConnected) return;
		fab.classList.toggle('is-collapsed', getScrollTop(scrollContainer) > collapseThreshold);
	};

	const syncFabMetrics = () => {
		if (destroyed || !fab.isConnected) return;
		fab.style.setProperty('--fab-expanded-width', `${measureExpandedWidth(fab)}px`);
	};

	const scheduleFabStateSync = () => {
		if (destroyed || stateRaf) return;
		stateRaf = window.requestAnimationFrame(() => {
			stateRaf = 0;
			syncFabState();
		});
	};

	const bindScrollContainer = () => {
		const next = document.querySelector('.fracton-main-frame');
		if (scrollContainer && scrollContainer !== next) {
			scrollContainer.removeEventListener('scroll', scheduleFabStateSync);
		}
		if (next instanceof HTMLElement && scrollContainer !== next) {
			next.addEventListener('scroll', scheduleFabStateSync, { passive: true });
		}
		scrollContainer = next instanceof HTMLElement ? next : null;
	};

	const onResize = () => {
		bindScrollContainer();
		scheduleFabStateSync();
		syncFabMetrics();
	};

	const cleanup = () => {
		if (destroyed) return;
		destroyed = true;
		if (stateRaf) window.cancelAnimationFrame(stateRaf);
		if (metricsRaf) window.cancelAnimationFrame(metricsRaf);
		stateRaf = 0;
		metricsRaf = 0;
		window.removeEventListener('scroll', scheduleFabStateSync);
		window.removeEventListener('resize', onResize);
		if (scrollContainer) scrollContainer.removeEventListener('scroll', scheduleFabStateSync);
		scrollContainer = null;
		document.removeEventListener('astro:before-swap', cleanup);
	};

	bindScrollContainer();
	syncFabState();
	metricsRaf = window.requestAnimationFrame(() => {
		metricsRaf = 0;
		syncFabMetrics();
	});
	window.addEventListener('scroll', scheduleFabStateSync, { passive: true });
	window.addEventListener('resize', onResize);
	document.addEventListener('astro:before-swap', cleanup, { once: true });

	return cleanup;
};

export const expandableFab = { bind: bindExpandableFab };
