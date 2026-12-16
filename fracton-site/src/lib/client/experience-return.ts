/**
 * Back from an experience page (or a settings sub-page such as Journal
 * appearance) returns to the page it was opened from, like the system back
 * gesture does.
 *
 * The experience header's back control links to /journal/, which is right
 * when the experience was opened from the Journal but not when it was opened
 * from the "Active now" bar on another page. In-app navigations into an
 * experience are remembered here, and the back control then steps back in
 * history instead. A cold start or deep link has nothing remembered and keeps
 * the /journal/ link.
 */
const STORAGE_KEY = 'dosing.experienceReturn.v2';
const RETURN_PATHS = [
	/^\/journal\/experience(\/|\/index\.html)?$/,
	/^\/more\/journal-appearance(\/[a-z-]+)?(\/|\/index\.html)?$/,
];
const returnsBack = (pathname: string) => RETURN_PATHS.some((pattern) => pattern.test(pathname));
const BACK_CONTROLS = '.dosing-back-btn, .exp-back-link';

const routeOf = (url: URL) => `${url.pathname.replace(/\/index\.html$/, '/')}${url.search}`;

/** Page → the page it was last opened from, in this tab. */
const read = (): Record<string, string> => {
	try {
		const parsed = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '{}');
		return parsed && typeof parsed === 'object' ? parsed : {};
	} catch {
		return {};
	}
};
const write = (map: Record<string, string>) => {
	try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch {}
};

export function initExperienceReturn() {
	const runtime = window as typeof window & { __dosingExperienceReturnInit?: boolean };
	if (runtime.__dosingExperienceReturnInit) return;
	runtime.__dosingExperienceReturnInit = true;

	document.addEventListener('astro:before-preparation', (event) => {
		const { from, to, direction } = event as Event & { from?: URL; to?: URL; direction?: string };
		if (!from || !to || direction === 'back') return;
		if (!returnsBack(to.pathname) || routeOf(from) === routeOf(to)) return;
		write({ ...read(), [routeOf(to)]: routeOf(from) });
	});

	// Capture on window so this runs before the app's own link handling.
	window.addEventListener('click', (event) => {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
		const target = event.target instanceof Element ? event.target : null;
		if (!target?.closest(BACK_CONTROLS)) return;
		const here = new URL(window.location.href);
		if (!returnsBack(here.pathname)) return;
		const saved = read();
		if (!saved[routeOf(here)] || window.history.length < 2) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		delete saved[routeOf(here)];
		write(saved);
		window.history.back();
	}, { capture: true });
}
