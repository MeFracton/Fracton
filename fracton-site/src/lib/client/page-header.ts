import { escapeHtml } from './html';

const BACK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M19 12H5M12 5l-7 7 7 7" /></svg>';

export interface PageHeaderOptions {
	title: string;
	subtitle?: string;
	backHref?: string;
	backLabel?: string;
	backDataAttr?: string;
	className?: string;
	actionsHtml?: string;
}

const safeClassNames = (value = '') => value
	.split(/\s+/)
	.filter((part) => /^[a-zA-Z0-9_-]+$/.test(part))
	.join(' ');

const dataAttribute = (name?: string) => name && /^data-[a-z0-9-]+$/.test(name) ? ` ${name}` : '';

export const renderPageHeaderInner = ({
	title,
	subtitle,
	backHref,
	backLabel = 'Back',
	backDataAttr,
	actionsHtml = '',
}: PageHeaderOptions): string => {
	const backAttributes = `${dataAttribute(backDataAttr)} aria-label="${escapeHtml(backLabel)}"`;
	const backControl = backHref
		? `<a class="dosing-page-header__back app-page-header__back exp-back-btn dosing-back-btn" href="${escapeHtml(backHref)}"${backAttributes}>${BACK_ICON}</a>`
		: `<button type="button" class="dosing-page-header__back app-page-header__back exp-back-btn dosing-back-btn"${backAttributes}>${BACK_ICON}</button>`;
	const subtitleHtml = subtitle
		? `<p class="dosing-page-header__subtitle app-page-header__subtitle dosing-title-aliases">${escapeHtml(subtitle)}</p>`
		: '';

	return `${backControl}<div class="dosing-page-header__title-block app-page-header__title-block dosing-title-block"><h1 class="dosing-page-header__title app-page-header__title exp-title">${escapeHtml(title)}</h1>${subtitleHtml}</div>${actionsHtml}`;
};

export const renderPageHeader = (options: PageHeaderOptions): string => {
	const extraClass = safeClassNames(options.className);
	return `<header class="dosing-page-header app-page-header exp-header dosing-generated-header${extraClass ? ` ${extraClass}` : ''}" data-page-transition="slide"><div class="dosing-page-header__inner app-page-header__inner exp-header__inner">${renderPageHeaderInner(options)}</div></header>`;
};

export const pageHeader = { render: renderPageHeader, renderInner: renderPageHeaderInner };
