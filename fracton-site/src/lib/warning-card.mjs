/** Icon and markup shared by WarningCard.astro and the cards that scripts draw. */
export const WARNING_CARD_ICON = '<svg class="dosely-warning-card__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4.2M12 16.8h.01"/></svg>';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/**
 * `body` and `footer` are HTML: escape anything that is not your own copy.
 * `tone` is the rank, explained in warning-cards.css.
 * With an `href` the whole card is a link.
 * @param {{ label: string, body?: string, footer?: string, href?: string, tone?: 'info' | 'caution' | 'warn' | 'danger', className?: string, role?: string }} options
 */
export const warningCardHtml = ({ label, body = '', footer = '', href = '', tone = 'caution', className = '', role = '' }) => {
	const tag = href ? 'a' : 'article';
	return `
	<${tag}${href ? ` href="${escapeHtml(href)}"` : ''} class="dosely-warning-card dosely-warning-card--${tone}${href ? ' dosely-warning-card--link' : ''}${className ? ` ${className}` : ''}"${role ? ` role="${role}"` : ''} data-warning-card>
		<span class="dosely-warning-card__head">${WARNING_CARD_ICON}<span class="dosely-warning-card__label">${escapeHtml(label)}</span></span>
		${body ? `<p>${body}</p>` : ''}
		${footer ? `<span class="dosely-warning-card__footer">${footer}</span>` : ''}
		${href ? '<svg class="dosely-warning-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>' : ''}
	</${tag}>`;
};
