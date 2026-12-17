import { buildExperienceReport, createExperienceFiles, type ExportFormat } from './experience-export';
import { prepareFileShare, isShareCancelled, type PreparedFileShare } from './experience-file-share';
import type { JournalExperienceLike } from './store';

interface ShareOptions {
	experience: JournalExperienceLike;
	page: HTMLElement;
	beforeCapture: (signal: AbortSignal) => Promise<void>;
	trigger: HTMLElement;
	onOpen: () => void;
	onClose: () => void;
}

const reason = (error: unknown) => {
	const message = (error as { message?: string } | null)?.message?.trim();
	return message ? ` (${message})` : '';
};

let closeCurrent: (() => void) | null = null;
let hideTimer = 0;
export const closeExperienceShare = () => closeCurrent?.();

export function openExperienceShare(options: ShareOptions) {
	if (closeCurrent) return;
	const dialog = document.querySelector<HTMLElement>('[data-exp-share-modal]');
	if (!dialog) return;
	window.clearTimeout(hideTimer);
	const status = dialog.querySelector<HTMLElement>('[data-exp-share-status]')!;
	const preview = dialog.querySelector<HTMLElement>('[data-exp-share-preview]')!;
	const downloads = dialog.querySelector<HTMLElement>('[data-exp-share-downloads]')!;
	const send = dialog.querySelector<HTMLButtonElement>('[data-exp-share-send]')!;
	const choices = [...dialog.querySelectorAll<HTMLButtonElement>('[data-exp-share-format]')];
	const report = buildExperienceReport(options.experience);
	const labels = { markdown: 'Markdown', image: 'image', pdf: 'PDF' };
	const listeners = new AbortController();
	let generation = new AbortController();
	let prepared: PreparedFileShare | null = null;
	let urls: string[] = [];
	let open = true;
	let sharing = false;
	const release = (clearContents = true) => {
		prepared?.dispose();
		prepared = null;
		urls.forEach((url) => URL.revokeObjectURL(url));
		urls = [];
		if (clearContents) {
			preview.replaceChildren();
			preview.hidden = true;
			downloads.replaceChildren();
		}
	};
	const close = () => {
		if (!open) return;
		open = false;
		generation.abort();
		listeners.abort();
		// Keep the sheet's size stable throughout its shared closing animation.
		release(false);
		dialog.classList.remove('is-open');
		hideTimer = window.setTimeout(() => { dialog.hidden = true; release(); }, 300);
		closeCurrent = null;
		options.onClose();
		if (options.trigger.isConnected) options.trigger.focus({ preventScroll: true });
	};
	closeCurrent = close;
	const prepare = async (format: ExportFormat) => {
		generation.abort();
		generation = new AbortController();
		const { signal } = generation;
		release();
		send.hidden = false;
		send.disabled = true;
		send.textContent = `Share ${labels[format]}`;
		choices.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.expShareFormat === format)));
		status.textContent = `Preparing ${labels[format]}…`;
		try {
			if (format !== 'markdown') await options.beforeCapture(signal);
			signal.throwIfAborted();
			const files = await createExperienceFiles(report, format, options.experience, options.page, signal);
			const next = await prepareFileShare(files, report.title, format === 'markdown' ? report.markdown : undefined, signal);
			if (signal.aborted || !open) { next.dispose(); return; }
			prepared = next;
			send.hidden = !next.share;
			send.disabled = !next.share;
			status.textContent = files.length > 1
				? `${files.length} images ready. This long page is split into sections.`
				: next.share ? `${labels[format] === 'image' ? 'Image' : labels[format]} ready to share.` : 'Ready. Save your export below.';
			files.forEach((file, index) => {
				if (next.isNative && format !== 'image') return;
				const url = URL.createObjectURL(file);
				urls.push(url);
				if (!next.isNative) {
					const link = document.createElement('a');
					link.href = url;
					link.download = file.name;
					link.textContent = `Save ${file.name}`;
					downloads.append(link);
				}
				if (format === 'image' && index === 0) {
					const image = document.createElement('img');
					image.src = url;
					image.alt = `First page of ${report.title}`;
					preview.append(image);
					preview.hidden = false;
				}
			});
		} catch (error) {
			if (signal.aborted || !open) return;
			console.error('Experience export failed', error);
			status.textContent = `Could not prepare this export${reason(error)}. Choose the format again to retry.`;
		}
	};
	dialog.querySelectorAll('[data-exp-share-close]').forEach((button) => button.addEventListener('click', close, { signal: listeners.signal }));
	dialog.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') { event.preventDefault(); close(); return; }
		if (event.key !== 'Tab') return;
		const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex="0"]')]
			.filter((element) => !element.hidden && element.getClientRects().length);
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
		else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
	}, { signal: listeners.signal });
	choices.forEach((button) => button.addEventListener('click', () => void prepare(button.dataset.expShareFormat as ExportFormat), { signal: listeners.signal }));
	send.addEventListener('click', () => {
		if (sharing || !prepared?.share) return;
		sharing = true;
		send.disabled = true;
		choices.forEach((button) => { button.disabled = true; });
		// Call immediately on the click, before awaiting anything.
		let sharingTask: Promise<'shared' | 'cancelled'>;
		try { sharingTask = prepared.share(); } catch (error) { sharingTask = Promise.reject(error); }
		void sharingTask.then((result) => {
			if (open) status.textContent = result === 'cancelled' ? 'Ready when you are.' : 'Export handed to your share sheet.';
		}).catch((error) => {
			if (!isShareCancelled(error)) console.error('Experience share failed', error);
			if (open) status.textContent = isShareCancelled(error) ? 'Ready when you are.' : `Could not open sharing${reason(error)}. Try again.`;
		}).finally(() => {
			sharing = false;
			if (open) {
				send.disabled = !prepared?.share;
				choices.forEach((button) => { button.disabled = false; });
			}
		});
	}, { signal: listeners.signal });
	choices.forEach((button) => { button.disabled = false; });
	dialog.hidden = false;
	options.onOpen();
	window.requestAnimationFrame(() => {
		if (!open) return;
		dialog.classList.add('is-open');
		choices[0]?.focus({ preventScroll: true });
	});
	void prepare('markdown');
}
