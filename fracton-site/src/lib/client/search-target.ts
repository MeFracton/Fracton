/**
 * Settings search can link to a setting on another page as `page#anchor`.
 * Scroll that setting into view and let it glow briefly, like results on
 * the More page itself. Targets carry data-more-anchor="anchor".
 */
export const revealSearchTarget = (): void => {
	const anchor = decodeURIComponent(window.location.hash.slice(1));
	if (!anchor || !/^[a-z0-9-]+$/.test(anchor)) return;
	const target = document.querySelector<HTMLElement>(`[data-more-anchor="${anchor}"]`);
	if (!target) return;
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		|| document.documentElement.hasAttribute('data-reduce-motion');
	window.setTimeout(() => {
		target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
		target.classList.remove('is-search-target');
		void target.offsetWidth;
		target.classList.add('is-search-target');
		window.setTimeout(() => target.classList.remove('is-search-target'), 1800);
	}, 350);
	// Leave the URL clean so Back and reloads don't glow again.
	window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
};
