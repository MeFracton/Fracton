type InfoDialogWindow = Window & {
	__dosingInfoDialogsInstalled?: boolean;
	__dosingInfoDialogCloseOpen?: () => boolean;
	__dosingSyncOverlayHistory?: () => void;
};

const DIALOG_SELECTOR = 'dialog[data-info-dialog]';

const asDialog = (value: unknown): HTMLDialogElement | null =>
	value instanceof HTMLDialogElement ? value : null;

const installInfoDialogs = () => {
	if (typeof window === 'undefined') return;
	const runtime = window as InfoDialogWindow;
	if (runtime.__dosingInfoDialogsInstalled) return;
	runtime.__dosingInfoDialogsInstalled = true;

	const openDialogs = () => Array.from(document.querySelectorAll(DIALOG_SELECTOR))
		.filter((dialog): dialog is HTMLDialogElement => dialog instanceof HTMLDialogElement && dialog.open);

	const syncRootState = () => {
		document.documentElement.toggleAttribute('data-info-dialog-open', openDialogs().length > 0);
	};

	const focusTargets = new WeakMap<HTMLDialogElement, HTMLElement>();
	const pendingCloseCleanup = new WeakMap<HTMLDialogElement, () => void>();

	const finishClose = (dialog: HTMLDialogElement) => {
		pendingCloseCleanup.get(dialog)?.();
		pendingCloseCleanup.delete(dialog);
		dialog.classList.remove('is-open');
		syncRootState();
		const previous = focusTargets.get(dialog);
		focusTargets.delete(dialog);
		previous?.setAttribute('aria-expanded', 'false');
		if (previous?.isConnected) {
			try { previous.focus({ preventScroll: true }); } catch { previous.focus(); }
		}
		runtime.__dosingSyncOverlayHistory?.();
	};

	const closeDialog = (dialog: HTMLDialogElement) => {
		if (!dialog.open && !dialog.hasAttribute('open')) return false;
		if (pendingCloseCleanup.has(dialog)) return true;
		dialog.classList.remove('is-open');

		let timer = 0;
		let settled = false;
		const cleanup = () => {
			dialog.removeEventListener('transitionend', onTransitionEnd);
			if (timer) window.clearTimeout(timer);
		};
		const complete = () => {
			if (settled) return;
			settled = true;
			cleanup();
			pendingCloseCleanup.delete(dialog);
			if (dialog.open && typeof dialog.close === 'function') {
				// Keep the native dialog open until its opacity/transform transition
				// finishes, then let the close event perform focus/history cleanup.
				dialog.close();
			} else {
				dialog.removeAttribute('open');
				finishClose(dialog);
			}
		};
		const onTransitionEnd = (event: TransitionEvent) => {
			if (event.target === dialog && event.propertyName === 'transform' && !event.pseudoElement) complete();
		};
		dialog.addEventListener('transitionend', onTransitionEnd);
		pendingCloseCleanup.set(dialog, cleanup);
		if (getComputedStyle(dialog).transitionDuration === '0s') {
			complete();
		} else {
			timer = window.setTimeout(complete, 360);
		}
		return true;
	};

	const bindDialog = (dialog: HTMLDialogElement) => {
		if (dialog.dataset.infoDialogBound === 'true') return;
		dialog.dataset.infoDialogBound = 'true';
		const closeButton = dialog.querySelector<HTMLElement>('[data-info-dialog-close]');
		closeButton?.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			closeDialog(dialog);
		});
		dialog.addEventListener('cancel', (event) => {
			event.preventDefault();
			closeDialog(dialog);
		});
		dialog.addEventListener('close', () => finishClose(dialog));
	};

	const openDialog = (dialog: HTMLDialogElement, trigger: HTMLElement | null = null) => {
		const current = openDialogs().find((candidate) => candidate !== dialog);
		if (current) closeDialog(current);
		pendingCloseCleanup.get(dialog)?.();
		pendingCloseCleanup.delete(dialog);
		bindDialog(dialog);
		if (trigger) focusTargets.set(dialog, trigger);
		trigger?.setAttribute('aria-expanded', 'true');
		try {
			if (typeof dialog.showModal === 'function') dialog.showModal();
			else dialog.setAttribute('open', '');
		} catch {
			dialog.setAttribute('open', '');
		}
		document.documentElement.setAttribute('data-info-dialog-open', '');
		window.requestAnimationFrame(() => {
			if (!dialog.open || pendingCloseCleanup.has(dialog)) return;
			// Establish the closed position even when showModal and rAF share a frame.
			void dialog.offsetHeight;
			dialog.classList.add('is-open');
		});
		runtime.__dosingSyncOverlayHistory?.();
	};

	runtime.__dosingInfoDialogCloseOpen = () => {
		const dialog = openDialogs().at(-1) || null;
		return dialog ? closeDialog(dialog) : false;
	};

	document.addEventListener('click', (event) => {
		if (!(event.target instanceof Element)) return;

		const trigger = event.target.closest('button[data-info-dialog-open]');
		if (trigger instanceof HTMLElement) {
			const dialog = asDialog(document.getElementById(trigger.dataset.infoDialogOpen || ''));
			if (dialog) {
				event.preventDefault();
				openDialog(dialog, trigger);
			}
			return;
		}

		const dialog = asDialog(event.target.closest(DIALOG_SELECTOR));
		if (dialog && event.target === dialog) closeDialog(dialog);
	});

	window.addEventListener('dosing:back-request', (event) => {
		const dialog = openDialogs().at(-1) || null;
		if (!dialog || event.defaultPrevented) return;
		event.preventDefault();
		closeDialog(dialog);
	}, { capture: true });

	document.addEventListener('astro:before-swap', () => {
		openDialogs().forEach((dialog) => {
			if (dialog.open) dialog.close();
		});
		document.documentElement.removeAttribute('data-info-dialog-open');
	});
};

export const infoDialogs = { install: installInfoDialogs };
