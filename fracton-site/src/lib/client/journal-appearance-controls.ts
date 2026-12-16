/**
 * Wires the Journal appearance controls (settings page and onboarding):
 * the two style selectors, the "on every page" switch, and their live
 * previews, which redraw whenever a choice changes.
 */
import { activeBarPreference } from '../preferences/active-bar';
import { journalAppearance, type JournalAppearanceSetting, type TimingStyle } from '../preferences/journal-appearance';
import { renderActiveBarPreview, renderActiveNowPreview, renderActiveSidePreview, renderExperiencePreview, renderWidgetPreview } from '../journal/appearance-preview';
import { barDisplay, widgetDisplay } from '../preferences/active-display';
import { liveActivityPreference } from '../preferences/live-activity';

const SELECTORS: Record<JournalAppearanceSetting, string> = {
	activeNow: 'data-appearance-active-now',
	experience: 'data-appearance-experience',
};

export function syncJournalAppearance(root: ParentNode = document) {
	for (const [setting, attribute] of Object.entries(SELECTORS) as Array<[JournalAppearanceSetting, string]>) {
		const current = journalAppearance.get(setting);
		root.querySelectorAll<HTMLButtonElement>(`[${attribute}]`).forEach((button) => {
			const active = button.getAttribute(attribute) === current;
			button.classList.toggle('is-active', active);
			button.setAttribute('aria-selected', String(active));
			button.tabIndex = active ? 0 : -1;
		});
	}
	const cardShown = journalAppearance.isCardShown();
	root.querySelectorAll<HTMLElement>('[data-appearance-active-now-card]').forEach((toggle) => {
		toggle.setAttribute('aria-checked', String(cardShown));
	});
	root.querySelectorAll<HTMLElement>('[data-appearance-card-wrap]').forEach((wrap) => {
		wrap.hidden = !cardShown;
	});
	root.querySelectorAll<HTMLElement>('[data-appearance-active-bar]').forEach((toggle) => {
		toggle.setAttribute('aria-checked', String(activeBarPreference.isEnabled()));
	});
	root.querySelectorAll<HTMLElement>('[data-appearance-preview]').forEach((holder) => {
		const kind = holder.dataset.appearancePreview;
		if (kind === 'activeNow') void renderActiveNowPreview(holder, journalAppearance.get('activeNow'));
		else if (kind === 'experience') void renderExperiencePreview(holder, journalAppearance.get('experience'));
		else if (kind === 'bar') renderActiveBarPreview(holder);
		else if (kind === 'side') renderActiveSidePreview(holder);
		else if (kind === 'widget') renderWidgetPreview(holder);
	});
	root.querySelectorAll<HTMLElement>('[data-appearance-bar-preview-wrap]').forEach((wrap) => {
		wrap.dataset.enabled = String(activeBarPreference.isEnabled());
	});
}

export function bindJournalAppearance() {
	const runtime = window as typeof window & { __dosingJournalAppearanceBound?: boolean };
	if (runtime.__dosingJournalAppearanceBound) return;
	runtime.__dosingJournalAppearanceBound = true;
	document.addEventListener('click', (event) => {
		const target = event.target instanceof Element ? event.target : null;
		if (!target) return;
		// Previews: +N opens the list, the widget opens into its card.
		const expand = target.closest<HTMLElement>('[data-preview-expand]');
		const holder = expand?.closest<HTMLElement>('[data-appearance-preview]');
		if (holder) {
			holder.dataset.expanded = String(holder.dataset.expanded !== 'true');
			syncJournalAppearance();
			return;
		}
		for (const [setting, attribute] of Object.entries(SELECTORS) as Array<[JournalAppearanceSetting, string]>) {
			const button = target.closest<HTMLButtonElement>(`[${attribute}]`);
			if (button) {
				journalAppearance.set(setting, button.getAttribute(attribute) as TimingStyle);
				return;
			}
		}
		if (target.closest('[data-appearance-active-now-card]')) {
			journalAppearance.setCardShown(!journalAppearance.isCardShown());
			return;
		}
		if (target.closest('[data-appearance-active-bar]')) activeBarPreference.setEnabled(!activeBarPreference.isEnabled());
	});
	const resync = () => syncJournalAppearance();
	window.addEventListener(journalAppearance.event, resync);
	window.addEventListener(activeBarPreference.event, resync);
	for (const name of [barDisplay.event, widgetDisplay.event, liveActivityPreference.event]) window.addEventListener(name, resync);
	window.addEventListener('dosing:theme-mode-changed', resync);
	window.addEventListener('dosing:accent-changed', resync);
}
