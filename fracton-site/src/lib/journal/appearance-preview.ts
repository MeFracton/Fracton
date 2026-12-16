/* Live previews for the Journal appearance settings and onboarding, using the real renderers. */
import { escapeHtml } from '../client/html';
import { barDisplay, widgetDisplay } from '../preferences/active-display';
import { liveActivityPreference } from '../preferences/live-activity';
import { getActiveExperiences, nextPhaseText, renderActiveBarPanel, renderMiniVisual, renderActiveNowCard, renderExperienceBars, summarizeActive } from './active-now';
import { drawExperienceChart, loadChartIndex } from './active-now-chart';
import { findPsychonautWikiRoute } from './experience-chart';
import type { JournalExperienceLike } from './store';
import type { TimingStyle } from '../preferences/journal-appearance';

const PREVIEW_COLORS: Record<string, string> = { mdma: '#ef5350', '2c-b': '#ab47bc' };

const minutes = (value: number) => ({ min: value, max: value, units: 'minutes' });
const timing = (onset: number, comeup: number, peak: number, offset: number) => ({
	onset: minutes(onset), comeup: minutes(comeup), peak: minutes(peak), offset: minutes(offset), total: minutes(onset + comeup + peak + offset),
});

/** A night in progress: MDMA with a redose, and 2C-B. */
export const previewExperience = (now = Date.now()): JournalExperienceLike => {
	const at = (minutesAgo: number) => new Date(now - minutesAgo * 60000).toISOString();
	const mdma = { substance: 'MDMA', substanceSlug: 'mdma', pwSlug: 'mdma', unit: 'mg', roa: 'oral', timing: timing(30, 25, 120, 75) };
	return {
		id: 'appearance-preview',
		name: 'Saturday night',
		entries: [
			{ ...mdma, id: 'preview-1', dose: 100, time: at(150) },
			{ id: 'preview-2', substance: '2C-B', substanceSlug: '2c-b', pwSlug: '2c-b', dose: 15, unit: 'mg', roa: 'oral', time: at(100), timing: timing(30, 70, 75, 180) },
			{ ...mdma, id: 'preview-3', dose: 60, time: at(60) },
		],
	};
};

// Each preview holder keeps its own chart.
let slotCounter = 0;
const slotFor = (holder: HTMLElement, kind: string) => {
	holder.dataset.previewSlot ||= `preview-${kind}-${++slotCounter}`;
	return holder.dataset.previewSlot;
};

/** The Journal's Active now card in the chosen style. */
export async function renderActiveNowPreview(holder: HTMLElement, style: TimingStyle, now = Date.now()) {
	const experience = previewExperience(now);
	const active = getActiveExperiences({ experiences: [experience] }, now, PREVIEW_COLORS);
	holder.innerHTML = renderActiveNowCard(active, now, style, { preview: true });
	const chartHolder = holder.querySelector<HTMLElement>('[data-active-now-chart]');
	if (chartHolder) {
		chartHolder.dataset.chartSlot = slotFor(holder, 'active-now');
		await drawExperienceChart(chartHolder, experience, PREVIEW_COLORS);
	}
}

/** The experience page's timeline (graph or phase bars). */
export async function renderExperiencePreview(holder: HTMLElement, style: TimingStyle, now = Date.now()) {
	const experience = previewExperience(now);
	if (style === 'bars') {
		const index = await loadChartIndex();
		holder.innerHTML = `<div class="appearance-preview__bars">${renderExperienceBars(experience, now, (entry) => ({ fallbackTiming: findPsychonautWikiRoute(entry, index)?.duration || {} }), PREVIEW_COLORS)}</div>`;
		return;
	}
	let chartHolder = holder.querySelector<HTMLElement>('.appearance-preview__chart');
	if (!chartHolder) {
		holder.innerHTML = '<div class="appearance-preview__chart"></div>';
		chartHolder = holder.querySelector<HTMLElement>('.appearance-preview__chart')!;
	}
	chartHolder.dataset.chartSlot = slotFor(holder, 'experience');
	await drawExperienceChart(chartHolder, experience, PREVIEW_COLORS);
}

const CHEVRON_SVG = '<svg class="active-bar__chevron" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m8 5 5 5-5 5"></path></svg>';
/** Previews never navigate: links in shared markup become plain text. */
const unlink = (html: string) => html.replace(/<a class="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, '<span class="$1">$2</span>');

/* The bar above the bottom menu, from the same summary and markup as the real bar. */
export function renderActiveBarPreview(holder: HTMLElement, now = Date.now()) {
	const active = getActiveExperiences({ experiences: [previewExperience(now)] }, now, PREVIEW_COLORS);
	const display = barDisplay.get();
	const summary = summarizeActive(active, now, display);
	if (!summary) { holder.innerHTML = ''; return; }
	const expanded = holder.dataset.expanded === 'true';
	holder.innerHTML = `<div class="active-bar active-bar--preview"${expanded ? ' data-expanded' : ''} style="--active-color: ${escapeHtml(summary.color)}">
		<div class="active-bar__panel"${expanded ? '' : ' hidden'}>${unlink(renderActiveBarPanel(active, now, display.panel))}</div>
		<div class="active-bar__row">
			<span class="active-bar__main">
				<span class="active-bar__visual">${summary.visual}</span>
				<span class="active-bar__text">${escapeHtml(summary.text)}</span>
				${CHEVRON_SVG}
			</span>
			<button type="button" class="active-bar__extra" data-preview-expand aria-expanded="${expanded}" aria-label="Show more about what is active">${summary.more}</button>
		</div>
	</div>`;
	const chartHolder = holder.querySelector<HTMLElement>('[data-active-now-chart]');
	if (expanded && chartHolder) {
		chartHolder.dataset.chartSlot = slotFor(holder, 'bar-panel');
		void drawExperienceChart(chartHolder, previewExperience(now), PREVIEW_COLORS);
	}
}

/** The desktop app's form of the bar: the block under the sidebar navigation (desktop-v2/ActiveNow.tsx). */
export function renderActiveSidePreview(holder: HTMLElement, now = Date.now()) {
	const active = getActiveExperiences({ experiences: [previewExperience(now)] }, now, PREVIEW_COLORS);
	const summary = summarizeActive(active, now, barDisplay.get());
	if (!summary) { holder.innerHTML = ''; return; }
	holder.innerHTML = `<span class="dv2-active-side" style="--active-color: ${escapeHtml(summary.color)}">
		<span class="dv2-active-side__label">${summary.visual}Active now</span>
		<span class="dv2-active-side__text">${escapeHtml(summary.text)}</span>
		${summary.extra > 0 ? `<span class="dv2-active-side__extra">+${summary.extra} more</span>` : ''}
	</span>`;
}

/* The floating widget (Android app), drawn like the native one (live/LiveWidget.java). Tap it to see its card. */
export function renderWidgetPreview(holder: HTMLElement, now = Date.now()) {
	const active = getActiveExperiences({ experiences: [previewExperience(now)] }, now, PREVIEW_COLORS);
	const summary = summarizeActive(active, now, widgetDisplay.get());
	if (!summary) { holder.innerHTML = ''; return; }
	const live = liveActivityPreference.get();
	const expanded = holder.dataset.expanded === 'true' && live.widgetTap === 'expand';
	const substances = active.flatMap((experience) => experience.substances).sort((a, b) => b.endsAt - a.endsAt);
	// The card it opens into has its own choice: graph (default) or phase bars.
	const cardPicture = widgetDisplay.get().panel === 'bars' ? 'bar' : 'graph';
	const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	if (expanded) {
		holder.innerHTML = `<div class="live-widget-preview live-widget-preview--card" style="opacity: ${live.widgetOpacity / 100}">
			<div class="live-widget-preview__head"><span>Active now</span><button type="button" class="live-widget-preview__close" data-preview-expand aria-label="Make smaller">✕</button></div>
			${substances.map((substance) => `<div class="live-widget-preview__row" style="--active-color: ${escapeHtml(substance.color)}">
				<div class="live-widget-preview__row-head"><span class="active-bar__dot"></span><strong>${escapeHtml(substance.name)}</strong><span>${escapeHtml(substance.doseText)}</span></div>
				<p>${[substance.phase, nextPhaseText(substance, now), `ends around ${clock(substance.endsAt)}`].filter(Boolean).join(' · ')}</p>
				<span class="live-widget-preview__picture live-widget-preview__picture--${cardPicture}">${renderMiniVisual(substance, cardPicture, now)}</span>
			</div>`).join('')}
			<div class="live-widget-preview__actions"><span class="live-widget-preview__open">Open Fracton</span></div>
		</div>`;
		return;
	}
	holder.innerHTML = `<button type="button" class="live-widget-preview live-widget-preview--${live.widgetSize}" data-preview-expand aria-label="Widget preview. ${live.widgetTap === 'expand' ? 'Tap to see what it opens into.' : 'Tapping it opens Fracton.'}" style="--active-color: ${escapeHtml(summary.color)}; opacity: ${live.widgetOpacity / 100}">
		<span class="active-bar__visual">${summary.visual}</span>
		${summary.text ? `<span class="live-widget-preview__text">${escapeHtml(summary.text)}</span>` : ''}
		${summary.extra > 0 ? `<span class="live-widget-preview__extra">+${summary.extra}</span>` : ''}
	</button>`;
}
