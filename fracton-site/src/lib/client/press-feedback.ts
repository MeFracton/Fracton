const PRESSABLE_SELECTOR = [
	'button', 'a[href]', 'summary', 'select', 'label',
	'input[type="button"]', 'input[type="submit"]', 'input[type="reset"]',
	'input[type="checkbox"]', 'input[type="radio"]',
	'[role="button"]', '[role="link"]', '[role="tab"]', '[role="menuitem"]',
	'[role="option"]', '[role="checkbox"]', '[role="radio"]', '[role="switch"]',
	'[data-experience-href]', '[data-entry-href]:not([data-entry-href=""])',
	'[data-ripple]', '[onclick]',
].join(',');

type PressFeedbackWindow = Window & { __dosingPressFeedbackInstalled?: boolean };

/** Delegation also covers results and controls rendered after page load. */
export const installPressFeedback = () => {
	if (typeof window === 'undefined') return;
	const runtime = window as PressFeedbackWindow;
	if (runtime.__dosingPressFeedbackInstalled) return;
	runtime.__dosingPressFeedbackInstalled = true;

	const desktop = window.matchMedia('(min-width: 50rem)');
	const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	const active = new Map<HTMLElement, () => void>();
	const pointers = new Map<number, { x: number; y: number; cancel: () => void }>();
	const lastPointerPress = new WeakMap<HTMLElement, number>();
	const enabled = () => {
		const root = document.documentElement;
		return !reducedMotion.matches
			&& !root.hasAttribute('data-reduce-motion')
			&& !root.hasAttribute('data-no-ripple')
			&& !root.hasAttribute('data-browser-mobile-frame')
			&& !root.hasAttribute('data-desktop-v2')
			&& !root.hasAttribute('data-desktop-v2-pending')
			&& (!desktop.matches || root.hasAttribute('data-browser-app-inner') || root.classList.contains('native-capacitor-app'));
	};

	const pressTarget = (event: Event): HTMLElement | null => {
		if (!enabled()) return null;
		// Take the innermost action, so an icon button inside a card only
		// ripples the button. Text entry inside a clickable card stays native.
		for (const node of event.composedPath()) {
			if (!(node instanceof Element)) continue;
			if (node.matches('textarea, [contenteditable]:not([contenteditable="false"])')) return null;
			if (node instanceof HTMLInputElement && !node.matches(PRESSABLE_SELECTOR)) return null;
			if (!(node instanceof HTMLElement) || !node.matches(PRESSABLE_SELECTOR)) continue;
			if (node.closest('[inert], [aria-disabled="true"], [data-ripple="off"], [data-ripple="false"]') || node.matches(':disabled')) return null;
			if (node instanceof HTMLLabelElement) {
				if (!node.control?.matches('input[type="checkbox"]:enabled, input[type="radio"]:enabled')) return null;
			}
			if (node instanceof HTMLInputElement && node.matches('[type="checkbox"], [type="radio"]')) {
				return node.closest('label') || node.labels?.[0] || node;
			}
			return node;
		}
		return null;
	};

	const ripple = (target: HTMLElement, point?: { x: number; y: number }) => {
		active.get(target)?.();
		const rect = target.getBoundingClientRect();
		if (!rect.width || !rect.height || !document.body) return () => {};
		const size = Math.hypot(rect.width, rect.height) * 2;
		const layer = document.createElement('span');
		layer.className = 'dosing-press-ripple';
		layer.setAttribute('aria-hidden', 'true');
		layer.inert = true;
		const wave = document.createElement('span');
		wave.className = 'dosing-press-ripple__wave';
		wave.style.width = wave.style.height = `${size}px`;
		wave.style.marginLeft = wave.style.marginTop = `${-size / 2}px`;
		wave.style.left = `${point ? Math.max(0, Math.min(1, (point.x - rect.left) / rect.width)) * 100 : 50}%`;
		wave.style.top = `${point ? Math.max(0, Math.min(1, (point.y - rect.top) / rect.height)) * 100 : 50}%`;
		layer.append(wave);
		document.body.append(layer);
		// A manual popover layer clips the ripple, so controls keep their own layout and overflow.
		if (typeof layer.showPopover === 'function') {
			layer.setAttribute('popover', 'manual');
			try { layer.showPopover(); } catch { layer.removeAttribute('popover'); }
		}

		let frame = 0;
		let finished = false;
		let animation: Animation | undefined;
		const cancel = () => {
			if (finished) return;
			finished = true;
			window.cancelAnimationFrame(frame);
			animation?.cancel();
			layer.remove();
			if (active.get(target) === cancel) active.delete(target);
		};
		// Colour and corners are read once; only the position updates per frame.
		const style = getComputedStyle(target);
		if (style.visibility === 'hidden') {
			layer.remove();
			return () => {};
		}
		layer.style.color = style.getPropertyValue('--dosing-ripple-color').trim() || style.color;
		layer.style.borderRadius = `${style.borderTopLeftRadius} ${style.borderTopRightRadius} ${style.borderBottomRightRadius} ${style.borderBottomLeftRadius}`;
		let lastBox = '';
		const followControl = () => {
			if (!target.isConnected) return cancel();
			const bounds = target.getBoundingClientRect();
			if (!bounds.width || !bounds.height) return cancel();
			const box = `${bounds.left},${bounds.top},${bounds.width},${bounds.height}`;
			if (box !== lastBox) {
				lastBox = box;
				layer.style.transform = `translate(${bounds.left}px, ${bounds.top}px)`;
				layer.style.width = `${bounds.width}px`;
				layer.style.height = `${bounds.height}px`;
			}
			frame = window.requestAnimationFrame(followControl);
		};
		active.set(target, cancel);
		followControl();
		if (finished) return cancel;
		animation = wave.animate([
			{ transform: 'scale(0)', opacity: 0.16 },
			{ transform: 'scale(1)', opacity: 0 },
		], { duration: 450, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
		animation.finished.then(cancel, cancel);
		return cancel;
	};

	document.addEventListener('pointerdown', (event) => {
		if (!event.isPrimary || event.button !== 0) return;
		const target = pressTarget(event);
		if (!target) return;
		pointers.get(event.pointerId)?.cancel();
		lastPointerPress.set(target, performance.now());
		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, cancel: ripple(target, { x: event.clientX, y: event.clientY }) });
	}, { capture: true, passive: true });
	document.addEventListener('pointermove', (event) => {
		const press = pointers.get(event.pointerId);
		if (!press || Math.hypot(event.clientX - press.x, event.clientY - press.y) < 10) return;
		press.cancel();
		pointers.delete(event.pointerId);
	}, { capture: true, passive: true });
	document.addEventListener('pointercancel', (event) => {
		pointers.get(event.pointerId)?.cancel();
		pointers.delete(event.pointerId);
	}, { capture: true, passive: true });
	document.addEventListener('pointerup', (event) => {
		pointers.delete(event.pointerId);
	}, { capture: true, passive: true });
	document.addEventListener('click', (event) => {
		// Keyboard activation gets a centred ripple. Ignore synthetic clicks and label-forwarded clicks.
		if (!event.isTrusted || event.detail !== 0) return;
		const target = pressTarget(event);
		if (target && performance.now() - (lastPointerPress.get(target) ?? -Infinity) > 700) ripple(target);
	}, { capture: true, passive: true });
	const clear = () => {
		active.forEach((cancel) => cancel());
		pointers.clear();
	};
	document.addEventListener('scroll', clear, { capture: true, passive: true });
	// Clear before the page transition snapshot, so a ripple never freezes on screen.
	document.addEventListener('astro:after-preparation', clear);
	document.addEventListener('astro:before-swap', clear);
	window.addEventListener('blur', clear);
	reducedMotion.addEventListener('change', clear);
	desktop.addEventListener('change', clear);
};
