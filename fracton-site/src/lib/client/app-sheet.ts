import { escapeHtml } from './html';

/**
 * A bottom sheet built on demand with the shared sheet chrome (bottom-sheets.css): backdrop, panel,
 * header with a title and a close button. Closes on the backdrop, the close button, Escape, Android
 * Back and browser Back, and removes itself afterwards.
 */
export type AppSheet = { overlay: HTMLElement; panel: HTMLElement; body: HTMLElement; title: HTMLElement; close: () => void };

const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M18 6 6 18M6 6l12 12" /></svg>';
const OPEN_ATTR = 'data-app-sheet-open';
let openCount = 0;
let sheetId = 0;

export function openAppSheet(options: {
	title: string;
	/** Extra markup before the title, e.g. a country code tag. */
	titlePrefixHtml?: string;
	className?: string;
	onClose?: () => void;
	/** A tap on the dimmed background; return true when it was handled and the sheet should stay open. */
	onBackdropTap?: (event: MouseEvent) => boolean;
}): AppSheet {
	sheetId += 1;
	const titleId = `app-sheet-title-${sheetId}`;
	const overlay = document.createElement('div');
	overlay.className = `dosing-sheet-overlay dosing-sheet-overlay--partial app-sheet ${options.className || ''}`.trim();
	overlay.setAttribute('role', 'dialog');
	overlay.setAttribute('aria-modal', 'true');
	overlay.setAttribute('aria-labelledby', titleId);
	overlay.innerHTML = `<div class="dosing-sheet-backdrop" data-app-sheet-dismiss></div>
		<div class="dosing-sheet-panel app-sheet__panel">
			<div class="dosing-sheet-header app-sheet__header">
				${options.titlePrefixHtml || ''}<h2 class="dosing-sheet-title app-sheet__title" id="${titleId}">${escapeHtml(options.title)}</h2>
				<button type="button" class="dosing-sheet-close" aria-label="Close" data-app-sheet-dismiss>${CLOSE_ICON}</button>
			</div>
			<div class="app-sheet__body"></div>
		</div>`;
	const panel = overlay.querySelector<HTMLElement>('.app-sheet__panel')!;
	const body = overlay.querySelector<HTMLElement>('.app-sheet__body')!;
	const title = overlay.querySelector<HTMLElement>('.app-sheet__title')!;
	const controller = new AbortController();
	const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
	let closed = false;

	const close = () => {
		if (closed) return;
		closed = true;
		controller.abort();
		overlay.classList.remove('is-open');
		openCount = Math.max(0, openCount - 1);
		if (!openCount) document.documentElement.removeAttribute(OPEN_ATTR);
		window.setTimeout(() => overlay.remove(), 320);
		previousFocus?.focus({ preventScroll: true });
		options.onClose?.();
	};

	overlay.querySelectorAll('[data-app-sheet-dismiss]').forEach((node) => node.addEventListener('click', (event) => {
		if (node.classList.contains('dosing-sheet-backdrop') && options.onBackdropTap?.(event as MouseEvent)) return;
		close();
	}));
	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		event.stopImmediatePropagation();
		close();
	}, { signal: controller.signal, capture: true });
	// Android Back (app) and browser Back close this sheet before anything under it.
	window.addEventListener('dosing:back-request', (event) => {
		event.preventDefault();
		event.stopImmediatePropagation();
		close();
	}, { signal: controller.signal, capture: true });
	document.addEventListener('astro:before-swap', close, { signal: controller.signal, once: true });

	document.body.appendChild(overlay);
	openCount += 1;
	document.documentElement.setAttribute(OPEN_ATTR, '');
	(window as typeof window & { __dosingSyncOverlayHistory?: () => void }).__dosingSyncOverlayHistory?.();
	requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('is-open')));
	return { overlay, panel, body, title, close };
}
