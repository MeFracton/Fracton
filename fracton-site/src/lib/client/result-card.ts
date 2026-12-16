import { escapeHtml } from './html';

interface JournalExperienceCardOptions {
	title: string;
	stripeStyle: string;
	summaryHtml: string;
	tag?: 'div' | 'button';
	contentTag?: 'div' | 'span';
	className?: string;
	attributes?: Record<string, string | boolean>;
	selected?: boolean;
	selectionIndicator?: boolean;
}

const safeClasses = (value = '') => value
	.split(/\s+/)
	.filter((part) => /^[a-zA-Z0-9_-]+$/.test(part));

const renderAttributes = (attributes: Record<string, string | boolean> = {}): string => Object.entries(attributes)
	.filter(([name, value]) => /^(?:data|aria)-[a-z0-9-]+$/.test(name) && value !== false)
	.map(([name, value]) => value === true ? name : `${name}="${escapeHtml(value)}"`)
	.join(' ');

const CHEVRON = '<span class="dosing-result-card__chevron" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6" /></svg></span>';
const SELECTION = '<span class="wizard-experience-item__selection" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 12 4 4 8-9" /></svg></span>';

export const renderJournalExperienceCard = ({
	title,
	stripeStyle,
	summaryHtml,
	tag = 'div',
	contentTag = 'div',
	className = '',
	attributes = {},
	selected = false,
	selectionIndicator = false,
}: JournalExperienceCardOptions): string => {
	const classes = [
		'dosing-result-card',
		'dosing-result-card--journal',
		'journal-experience',
		'journal-experience--list',
		...safeClasses(className),
		...(selected ? ['is-selected'] : []),
	].join(' ');
	const attrs = renderAttributes({ ...attributes, ...(selectionIndicator ? { 'aria-pressed': selected } : {}) });
	const type = tag === 'button' ? ' type="button"' : '';
	const trailing = selectionIndicator ? SELECTION : CHEVRON;

	return `<${tag}${type} class="${classes}"${attrs ? ` ${attrs}` : ''}><${contentTag} class="journal-experience__stripe" style="${escapeHtml(stripeStyle)}" aria-hidden="true"></${contentTag}><${contentTag} class="journal-experience__body"><${contentTag} class="journal-experience__header"><${contentTag} class="journal-experience__name dosing-result-card__title">${escapeHtml(title)}</${contentTag}></${contentTag}>${summaryHtml}</${contentTag}>${trailing}</${tag}>`;
};

export const resultCards = { renderJournalExperience: renderJournalExperienceCard };
