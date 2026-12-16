/**
 * Wires every ActiveDisplaySettings block ([data-display-target="bar" |
 * "widget"]) and the widget's own size / opacity / tap choices and the
 * notification's lock-screen switch.
 */
import { barDisplay, widgetDisplay, type ActiveField, type ActiveLead, type ActivePanel, type ActiveVisual } from '../preferences/active-display';
import { liveActivityPreference, type WidgetSize, type WidgetTap } from '../preferences/live-activity';

const prefFor = (target: string | undefined) => (target === 'widget' ? widgetDisplay : barDisplay);

const markSegment = (buttons: NodeListOf<HTMLElement>, attribute: string, current: string) => {
	buttons.forEach((button) => {
		const active = button.getAttribute(attribute) === current;
		button.classList.toggle('is-active', active);
		button.setAttribute('aria-selected', String(active));
		button.tabIndex = active ? 0 : -1;
	});
};

export function syncActiveDisplay(root: ParentNode = document) {
	root.querySelectorAll<HTMLElement>('[data-display-target]').forEach((block) => {
		const display = prefFor(block.dataset.displayTarget).get();
		markSegment(block.querySelectorAll('[data-display-visual]'), 'data-display-visual', display.visual);
		markSegment(block.querySelectorAll('[data-display-lead]'), 'data-display-lead', display.lead);
		markSegment(block.querySelectorAll('[data-display-panel]'), 'data-display-panel', display.panel);
		block.querySelectorAll<HTMLElement>('[data-display-field]').forEach((row) => {
			const on = display.fields.includes(row.dataset.displayField as ActiveField);
			row.setAttribute('aria-checked', String(on));
			// The last detail left can't be turned off.
			row.setAttribute('aria-disabled', String(on && display.fields.length === 1));
		});
		block.querySelector('[data-display-extra]')?.setAttribute('aria-checked', String(display.extra));
	});
	const live = liveActivityPreference.get();
	markSegment(root.querySelectorAll('[data-widget-size]'), 'data-widget-size', live.widgetSize);
	markSegment(root.querySelectorAll('[data-widget-opacity]'), 'data-widget-opacity', String(live.widgetOpacity));
	markSegment(root.querySelectorAll('[data-widget-tap]'), 'data-widget-tap', live.widgetTap);
	// The card choice only matters when a tap opens the card.
	root.querySelectorAll<HTMLElement>('[data-widget-panel-card]').forEach((card) => { card.hidden = live.widgetTap === 'open'; });
}

export function bindActiveDisplay() {
	syncActiveDisplay();
	const runtime = window as typeof window & { __dosingActiveDisplayBound?: boolean };
	if (runtime.__dosingActiveDisplayBound) return;
	runtime.__dosingActiveDisplayBound = true;
	document.addEventListener('click', (event) => {
		const target = event.target instanceof Element ? event.target : null;
		if (!target) return;
		const block = target.closest<HTMLElement>('[data-display-target]');
		if (block) {
			const pref = prefFor(block.dataset.displayTarget);
			const visual = target.closest<HTMLElement>('[data-display-visual]');
			if (visual) return pref.set({ visual: visual.dataset.displayVisual as ActiveVisual });
			const lead = target.closest<HTMLElement>('[data-display-lead]');
			if (lead) return pref.set({ lead: lead.dataset.displayLead as ActiveLead });
			const panel = target.closest<HTMLElement>('[data-display-panel]');
			if (panel) return pref.set({ panel: panel.dataset.displayPanel as ActivePanel });
			const field = target.closest<HTMLElement>('[data-display-field]');
			if (field) return pref.toggleField(field.dataset.displayField as ActiveField);
			if (target.closest('[data-display-extra]')) return pref.set({ extra: !pref.get().extra });
		}
		const size = target.closest<HTMLElement>('[data-widget-size]');
		if (size) return liveActivityPreference.set({ widgetSize: size.dataset.widgetSize as WidgetSize });
		const opacity = target.closest<HTMLElement>('[data-widget-opacity]');
		if (opacity) return liveActivityPreference.set({ widgetOpacity: Number(opacity.dataset.widgetOpacity) });
		const tap = target.closest<HTMLElement>('[data-widget-tap]');
		if (tap) return liveActivityPreference.set({ widgetTap: tap.dataset.widgetTap as WidgetTap });
	});
	const resync = () => syncActiveDisplay();
	for (const name of [barDisplay.event, widgetDisplay.event, liveActivityPreference.event]) window.addEventListener(name, resync);
}
