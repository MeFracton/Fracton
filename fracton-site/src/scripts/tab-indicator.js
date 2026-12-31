/* One underline per tab bar that slides between tabs (and follows a swipe),
   instead of each tab growing and shrinking its own underline. */
const bound = new WeakMap();

const bindNav = (nav) => {
	if (bound.has(nav)) return;
	const indicator = document.createElement('span');
	indicator.className = 'dosing-tab-nav__indicator';
	indicator.setAttribute('aria-hidden', 'true');
	nav.append(indicator);
	nav.classList.add('has-tab-indicator');

	const buttonFor = (tab) => nav.querySelector(`[data-dosing-tab="${CSS.escape(String(tab || ''))}"]`);
	const selectedButton = () => nav.querySelector('[role="tab"][aria-selected="true"]');
	const inset = () => parseFloat(getComputedStyle(document.documentElement).fontSize || '16') * 0.4;
	const boxFor = (button) => {
		const edge = inset();
		return { left: button.offsetLeft + edge, width: Math.max(0, button.offsetWidth - edge * 2) };
	};
	const place = (box, animate = true) => {
		indicator.classList.toggle('is-instant', !animate);
		indicator.style.width = `${box.width}px`;
		indicator.style.transform = `translate3d(${box.left}px, 0, 0)`;
	};
	let placed = false;
	const placeOnSelected = (animate = true) => {
		const button = selectedButton();
		// Only when it changes: this also runs when `hidden` is set, even to what it was.
		const hide = !button || button.hidden;
		if (indicator.hidden !== hide) indicator.hidden = hide;
		if (hide) return;
		place(boxFor(button), animate && placed);
		placed = true;
	};

	const observer = new MutationObserver(() => placeOnSelected());
	observer.observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'hidden'] });
	const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => placeOnSelected(false)) : null;
	resizeObserver?.observe(nav);

	// During a swipe the bar sits between the current tab and the one being dragged in.
	const onDrag = (event) => {
		const detail = event.detail || {};
		if (!(event.target instanceof Node) || !event.target.contains(nav)) return;
		if (detail.progress == null) {
			placeOnSelected();
			return;
		}
		const from = buttonFor(detail.from);
		const to = buttonFor(detail.to);
		if (!from || !to) return;
		const a = boxFor(from);
		const b = boxFor(to);
		const t = Math.max(0, Math.min(1, detail.progress));
		place({ left: a.left + (b.left - a.left) * t, width: a.width + (b.width - a.width) * t }, false);
	};
	document.addEventListener('dosing:tab-drag', onDrag);

	placeOnSelected(false);
	bound.set(nav, () => {
		observer.disconnect();
		resizeObserver?.disconnect();
		document.removeEventListener('dosing:tab-drag', onDrag);
	});
};

export const bindTabIndicators = (root = document) => {
	root.querySelectorAll('.dosing-tab-nav').forEach((nav) => {
		if (nav instanceof HTMLElement) bindNav(nav);
	});
};

let installed = false;
export const installTabIndicators = () => {
	if (installed) return;
	installed = true;
	const bind = () => bindTabIndicators(document);
	document.addEventListener('astro:page-load', bind);
	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
	else bind();
};
