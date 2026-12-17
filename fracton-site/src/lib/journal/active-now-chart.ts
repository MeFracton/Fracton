/* Draws the experience page's graph into the Active now card (graph style) and the appearance previews. */
import { pwLocal } from '../pw-local';
import { readSubstanceColors } from '../preferences/substance-colors';
import { prepareChartDoses, findPsychonautWikiRoute, renderExperienceChart } from './experience-chart';
import { substanceKeyFor } from './presentation';
import { ACTIVE_NOW_ROUTES_EVENT, setActiveNowRoutes } from './active-now';
import type { JournalExperienceLike } from './store';

let indexPromise: Promise<any> | null = null;
/** PsychonautWiki source ranges, the same file the experience page scales doses with. */
export const loadChartIndex = () => {
	if (indexPromise) return indexPromise;
	indexPromise = pwLocal.loadBaseIndex('/psychonautwiki-profiles.json').catch(() => ({ entries: {} }));
	// Active now weighs and times doses like the graph once the ranges are here.
	void indexPromise.then((index) => {
		setActiveNowRoutes((entry) => findPsychonautWikiRoute(entry, index));
		window.dispatchEvent(new CustomEvent(ACTIVE_NOW_ROUTES_EVENT));
	});
	return indexPromise;
};

const accentColor = () => getComputedStyle(document.documentElement).getPropertyValue('--fracton-accent').trim() || '#3b9ae1';

const keyFor = (entry: any) => substanceKeyFor(entry) || String(entry?.substance || '').toLowerCase();

const slots = new Map<string, { element: HTMLElement; chart: any }>();
let mountCounter = 0;

/** Draw the chart for one experience into a holder element. */
export async function drawExperienceChart(holder: HTMLElement, experience: JournalExperienceLike, colors: Record<string, string> = readSubstanceColors()) {
	const id = holder.dataset.chartSlot || experience.id;
	let slot = slots.get(id);
	if (!slot || !slot.element.isConnected && slot.chart?.isDisposed?.()) {
		const element = document.createElement('div');
		element.className = 'active-now__chart-canvas';
		slot = { element, chart: null };
		slots.set(id, slot);
	}
	if (slot.element.parentElement !== holder) holder.replaceChildren(slot.element);
	const index = await loadChartIndex();
	const fallback = accentColor();
	const doses = prepareChartDoses(experience.entries || [], {
		routeFor: (entry: any) => findPsychonautWikiRoute(entry, index),
		colorFor: (key: string) => colors[key] || fallback,
		substanceKeyFor: keyFor,
	});
	// A newer render may have replaced the markup while the index loaded; attach
	// the canvas to this holder if it is still on the page.
	if (holder.isConnected && slot.element.parentElement !== holder) holder.replaceChildren(slot.element);
	if (!slot.element.isConnected) return;
	slot.chart = await renderExperienceChart(slot.element, doses, slot.chart);
}

/** Fill every graph holder the Active now card left in a container. */
export async function mountActiveNowCharts(root: ParentNode, experiences: JournalExperienceLike[]) {
	const holders = root.querySelectorAll<HTMLElement>('[data-active-now-chart]');
	// Separate mounts (phone list, desktop workspace) each keep their own chart.
	const rootKey = root instanceof HTMLElement ? (root.dataset.chartRoot ||= `mount-${++mountCounter}`) : 'document';
	await Promise.all([...holders].map((holder) => {
		holder.dataset.chartSlot ||= `${rootKey}:${holder.dataset.activeNowChart}`;
		const experience = experiences.find((item) => item.id === holder.dataset.activeNowChart);
		return experience ? drawExperienceChart(holder, experience) : null;
	}));
}
