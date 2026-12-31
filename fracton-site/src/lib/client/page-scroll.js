/** The part of the page that scrolls around this element. */
export const pageScroller = (element) => {
	for (let parent = element.parentElement; parent; parent = parent.parentElement) {
		if (parent.scrollHeight > parent.clientHeight + 1 && /auto|scroll/u.test(getComputedStyle(parent).overflowY)) return parent;
	}
	return document.scrollingElement;
};

/** Goes back to a place on the page as soon as it is long enough again, unless someone scrolls first. */
export const restorePageScroll = (shell, top, pageSignal) => {
	const tabs = shell.querySelector('[data-samples-viewport]') || shell;
	const ended = new AbortController();
	const started = performance.now();
	let there = 0;
	const end = () => { ended.abort(); tabs.style.transition = ''; };
	for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(name, end, { passive: true, signal: ended.signal });
	pageSignal.addEventListener('abort', end, { once: true, signal: ended.signal });
	// The tabs grow to the height of the open one with an animation.
	tabs.style.transition = 'none';
	const step = () => {
		if (ended.signal.aborted) return;
		const scroller = pageScroller(tabs);
		// Instant: on desktop the page scrolls smoothly by itself.
		if (Math.abs(scroller.scrollTop - top) > 1) { scroller.scrollTo({ top, behavior: 'instant' }); there = 0; } else there += 1;
		// A tab that opens late can still move it.
		if (there > 12 || performance.now() - started > 5000) end();
		else requestAnimationFrame(step);
	};
	step();
};
