import { TOGGLEABLE_SOURCES } from '../preferences/sources';
import { SOURCE_INFO, SOURCE_INFO_DIALOG_ID } from '../source-badges';
import { escapeHtml } from './html';

/**
 * Fills the shared source info dialog. Any `button[data-source-info]` opens it: a source badge
 * names one source, the "?" next to a source switch names every source in that switch.
 * info-dialog.ts does the opening, closing, focus and Back handling.
 */
type SourceKey = keyof typeof SOURCE_INFO;

const ARROW = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3h7v7M13 3 5 11M11 8v5H3V5h5" /></svg>';
const CHEVRON = '<svg class="source-info__chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>';

const isSourceKey = (key: string): key is SourceKey => Object.hasOwn(SOURCE_INFO, key);

const link = (href: string, label: string) =>
	`<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}${ARROW}</a>`;

/** The page's own "Sources & licences" row knows this substance's page and how old the data is. */
const pageDetails = (key: SourceKey) => {
	const row = document.querySelector<HTMLElement>(`[data-source-snapshot][data-source-id="${key}"]`);
	const refreshed = new Date(row?.querySelector<HTMLTimeElement>('[data-source-snapshot-date]')?.dateTime || '');
	return {
		href: row?.dataset.sourcePage || '',
		refreshed: Number.isNaN(refreshed.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(refreshed),
	};
};

const sourceBodyHtml = (key: SourceKey) => {
	const info = SOURCE_INFO[key];
	const page = pageDetails(key);
	const licence = info.licence
		? info.licence.href ? link(info.licence.href, info.licence.label) : escapeHtml(info.licence.label)
		: '';
	const rows = [
		['Used for', info.usedFor ? escapeHtml(info.usedFor) : ''],
		['Keep in mind', info.limits ? escapeHtml(info.limits) : ''],
		['Data from', escapeHtml(page.refreshed)],
		['Licence', licence],
	].filter(([, value]) => value);
	return `<p class="source-info__about">${escapeHtml(info.about)}</p>
		${rows.length ? `<dl class="source-info__facts">${rows.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
		${info.home ? `<p class="source-info__visit">${page.href ? link(page.href, `See this substance on ${info.label}`) : link(info.home, `Visit ${info.label}`)}</p>` : ''}`;
};

/** One source in full, or several as rows with the active one first and open. */
export const sourceInfoHtml = (keys: string[], active = ''): string => {
	const known = [...new Set(keys)].filter(isSourceKey);
	if (known.length === 1) return `<div class="source-info">${sourceBodyHtml(known[0])}</div>`;
	const ordered = [...known].sort((left, right) => Number(right === active) - Number(left === active));
	return `<div class="source-info source-info--list">${ordered.map((key) => `
		<details class="source-info__source"${key === active ? ' open' : ''}>
			<summary>
				<span class="source-badge source-badge--${key}">${escapeHtml(SOURCE_INFO[key].label)}</span>
				${key === active ? '<span class="source-info__active">Showing now</span>' : ''}
				${CHEVRON}
			</summary>
			${sourceBodyHtml(key)}
		</details>`).join('')}</div>`;
};

const fillDialog = (trigger: HTMLElement) => {
	const dialog = document.getElementById(SOURCE_INFO_DIALOG_ID);
	const body = dialog?.querySelector<HTMLElement>('[data-source-info-body]');
	const title = dialog?.querySelector<HTMLElement>('.dosing-info-dialog__title');
	if (!dialog || !body || !title) return;
	const { sourceInfo = '', sourceInfoActive = '', sourceInfoWhy = '', sourceInfoComparison = '', sourceInfoNote = '', sourceInfoNoteTitle = '' } = trigger.dataset;
	const keys = sourceInfo.split(' ').filter(isSourceKey);
	if (!keys.length) return;
	const several = keys.length > 1;
	const difference = [['Why the doses differ', sourceInfoWhy], ['How the difference is measured', sourceInfoComparison]]
		.filter(([, text]) => text)
		.map(([heading, text]) => `<section class="source-info__difference"><h3>${heading}</h3><p>${escapeHtml(text)}</p></section>`)
		.join('');
	// What the source says about the values beside this badge comes first.
	const note = sourceInfoNote
		? `<section class="source-info__note"><h3>${escapeHtml(sourceInfoNoteTitle)}</h3><p>${escapeHtml(sourceInfoNote)}</p></section>` : '';
	title.textContent = several ? 'About these sources' : `About ${SOURCE_INFO[keys[0]].label}`;
	body.innerHTML = `
		${note}
		${sourceInfoHtml(keys, sourceInfoActive || keys[0])}
		${difference}
		${keys.some((key) => TOGGLEABLE_SOURCES.some((source) => source.id === key))
			? '<p class="source-info__settings"><a href="/more/#sources" data-source-info-settings>Choose which sources Fracton shows</a></p>' : ''}`;
	body.scrollTop = 0;
	if (body.parentElement) body.parentElement.scrollTop = 0;
};

const installSourceInfo = () => {
	const runtime = window as Window & { __dosingSourceInfoInstalled?: boolean; __dosingInfoDialogCloseOpen?: () => boolean; __dosingClearOverlayHistoryForNavigation?: () => void };
	if (runtime.__dosingSourceInfoInstalled) return;
	runtime.__dosingSourceInfoInstalled = true;
	// Capture, so the text is in place before info-dialog.ts opens the dialog.
	document.addEventListener('click', (event) => {
		if (!(event.target instanceof Element)) return;
		const trigger = event.target.closest<HTMLElement>('button[data-source-info]');
		if (trigger) fillDialog(trigger);
		else if (event.target.closest('[data-source-info-settings]')) {
			const root = document.documentElement;
			// On desktop the settings open as a pop-up on this page, which the dialog would cover.
			if (root.hasAttribute('data-desktop-v2')) runtime.__dosingInfoDialogCloseOpen?.();
			// Elsewhere the page changes and takes the dialog with it. Drop the dialog's Back step first,
			// or closing it would step Back in the browser history and undo the navigation.
			else {
				runtime.__dosingClearOverlayHistoryForNavigation?.();
				root.removeAttribute('data-info-dialog-open');
			}
		}
	}, { capture: true });
};

export const sourceInfo = { install: installSourceInfo };
