/**
 * What's active, outside the app.
 *
 * Android app: hands the active doses (with their phase boundaries) to the
 * native LiveActivity plugin, which keeps an ongoing notification (a Live
 * Update on Android 16) and, when turned on, a small floating widget over
 * other apps. Native code works out the phase and time left by itself, so both
 * stay correct while the WebView sleeps.
 *
 * Web / PWA: a notification that is replaced whenever the phase changes while
 * Fracton is open (browsers can't update it once the page is closed, so it
 * names clock times rather than a countdown), and on desktop browsers that
 * support it, a small always-on-top pop-out window.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { readJournal } from './store';
import { getActiveExperiences, nextPhaseText, type ActiveExperience, type ActiveSubstance } from './active-now';
import { widgetDisplay } from '../preferences/active-display';
import { liveActivityPreference } from '../preferences/live-activity';
import { inSettingsFrame, tellSettingsPopup } from '../client/settings-frame';

interface LiveSubstance {
	name: string;
	dose: string;
	color: string;
	bounds: number[];
	experience: string;
	href: string;
}

interface LiveActivityPlugin {
	update(options: Record<string, unknown>): Promise<void>;
	stop(): Promise<void>;
	status(): Promise<{ overlay: boolean; notifications: boolean }>;
	requestOverlay(): Promise<void>;
	addListener(event: 'open', handler: (data: { path: string }) => void): Promise<PluginListenerHandle>;
}

const LiveActivity = registerPlugin<LiveActivityPlugin>('LiveActivity');
const WEB_TAG = 'fracton-active-now';
const REFRESH_MS = 30_000;

export const isAndroidApp = (): boolean => {
	try { return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'; } catch { return false; }
};
export const supportsWebNotification = (): boolean => !isAndroidApp() && typeof window !== 'undefined' && 'Notification' in window;
export const supportsPopout = (): boolean => !isAndroidApp() && typeof window !== 'undefined' && 'documentPictureInPicture' in window;

export const liveActivityNative = {
	status: () => LiveActivity.status().catch(() => ({ overlay: false, notifications: false })),
	requestOverlay: () => LiveActivity.requestOverlay().catch(() => undefined),
};

/** Resolves any CSS colour (including var(--fracton-accent)) to #rrggbb. */
const toHex = (color: string): string => {
	const probe = document.createElement('span');
	probe.style.color = color;
	probe.style.display = 'none';
	document.body.appendChild(probe);
	const rgb = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g) || ['58', '159', '232'];
	probe.remove();
	return `#${rgb.slice(0, 3).map((part) => Math.round(Number(part)).toString(16).padStart(2, '0')).join('')}`;
};

const readActive = (now = Date.now()): ActiveExperience[] => {
	try { return getActiveExperiences(readJournal(), now); } catch { return []; }
};

const flatten = (experiences: ActiveExperience[]) => experiences.flatMap((experience) => experience.substances.map((substance) => ({ experience, substance })));

const clock = (timestamp: number) => new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });


// Android

// The experience chart the app draws (experience-chart.ts), as plain points for the widget card.
const nativeCharts = async (experiences: ActiveExperience[]) => {
	const [{ prepareChartDoses, findPsychonautWikiRoute, isLiveLoggable }, { sumDoseCurves, combinedPhaseTimeline, interpolateY, isDoseUnknown }, { loadChartIndex }, { substanceKeyFor }, { readSubstanceColors }] = await Promise.all([
		import('./experience-chart'), import('./experience-graph'), import('./active-now-chart'), import('./presentation'), import('../preferences/substance-colors'),
	]);
	const index = await loadChartIndex();
	const colors = readSubstanceColors();
	const journal = readJournal();
	const keyFor = (entry: any) => substanceKeyFor(entry) || String(entry?.substance || '').toLowerCase();
	const round = (value: number) => Math.round(value * 1000) / 1000;
	return experiences.map((active) => {
		const experience = journal.experiences.find((item) => item.id === active.id);
		const doses = prepareChartDoses(experience?.entries || [], {
			routeFor: (entry: any) => findPsychonautWikiRoute(entry, index),
			colorFor: (key: string) => toHex(colors[key] || 'var(--fracton-accent)'),
			substanceKeyFor: keyFor,
		});
		const groups = new Map<string, any[]>();
		for (const dose of doses) groups.set(dose.key, [...(groups.get(dose.key) || []), dose]);
		const substances = [...groups.values()].map((list) => {
			list.sort((a, b) => a.t0 - b.t0);
			const contributions = list.filter((dose) => dose.curve.length && dose.q > 0);
			const data: [number, number][] = sumDoseCurves(contributions.map((dose) => dose.curve), list.map((dose) => dose.t0));
			const step = Math.max(1, Math.ceil(data.length / 240));
			const points = data.filter((_, i) => i % step === 0 || i === data.length - 1).map(([t, y]) => [Math.round(t), round(y)]);
			return {
				name: list[0].entry.substance,
				color: list[0].color,
				points,
				phases: combinedPhaseTimeline(data, contributions.map((dose) => dose.kp)).slice(1).filter((change) => change.phase).map((change) => change.time),
				doses: list.map((dose) => [dose.t0, round(interpolateY(data, dose.t0)), dose.curve.length && !isDoseUnknown(dose.entry) ? 1 : 0]),
				live: contributions.filter((dose) => isLiveLoggable(dose.entry)).map((dose) => [dose.t0, dose.curve[dose.curve.length - 1][0]]),
				start: list[0].t0,
			};
		});
		return { href: active.href, substances };
	});
};

let lastNativePayload = '';
let nativeSync = 0;
const syncNative = async (experiences: ActiveExperience[]) => {
	const settings = liveActivityPreference.get();
	const items = flatten(experiences);
	if (!items.length || (!settings.notification && !settings.widget)) {
		if (lastNativePayload !== 'stopped') void LiveActivity.stop().catch(() => undefined);
		lastNativePayload = 'stopped';
		return;
	}
	const run = ++nativeSync;
	const charts = settings.widget ? await nativeCharts(experiences).catch(() => []) : [];
	if (run !== nativeSync) return;
	const root = document.documentElement;
	const payload = {
		substances: items.map(({ experience, substance }) => ({
			name: substance.name,
			dose: substance.doseText,
			color: toHex(substance.color),
			bounds: substance.bounds,
			experience: experience.name,
			href: experience.href,
		})),
		charts,
		notification: settings.notification,
		widget: settings.widget,
		lockScreenNames: settings.lockScreenNames,
		widgetSize: settings.widgetSize,
		widgetOpacity: settings.widgetOpacity,
		widgetTap: settings.widgetTap,
		widgetDisplay: widgetDisplay.get(),
		theme: root.dataset.theme === 'light' ? 'light' : root.hasAttribute('data-black') ? 'black' : 'dark',
		accent: toHex('var(--fracton-accent)'),
	};
	const key = JSON.stringify(payload);
	if (key === lastNativePayload) return;
	lastNativePayload = key;
	void LiveActivity.update(payload).catch(() => undefined);
};

const nativePath = (href: string): string => {
	const url = new URL(href, location.origin);
	if (!url.pathname.endsWith('.html')) url.pathname = `${url.pathname.replace(/\/?$/, '/')}index.html`;
	return `${url.pathname}${url.search}`;
};

// Web

let lastWebBody = '';
const webSummary = (experiences: ActiveExperience[], now: number) => {
	const items = flatten(experiences).map((item) => item.substance).sort((a, b) => b.endsAt - a.endsAt);
	const main = items[0];
	const title = `${main.name} · ${main.phase}`;
	const lines = items.map((substance) => `${substance.name}: ${substance.phase.toLowerCase()}${substance.nextAt ? ` until ${clock(substance.nextAt)}` : ''}, ends around ${clock(substance.endsAt)}`);
	return { title, body: lines.join('\n'), href: experiences.length === 1 ? experiences[0].href : '/journal/' };
};

const webRegistration = async () => {
	try { return 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined; } catch { return undefined; }
};

let pageNotification: Notification | null = null;
const syncWeb = async (experiences: ActiveExperience[], now: number) => {
	if (!supportsWebNotification()) return;
	const enabled = liveActivityPreference.get().notification && Notification.permission === 'granted';
	const registration = await webRegistration();
	if (!enabled || !experiences.length) {
		if (lastWebBody) {
			lastWebBody = '';
			pageNotification?.close();
			(await registration?.getNotifications({ tag: WEB_TAG }))?.forEach((item) => item.close());
		}
		return;
	}
	const { title, body, href } = webSummary(experiences, now);
	if (`${title}\n${body}` === lastWebBody) return;
	lastWebBody = `${title}\n${body}`;
	const options: NotificationOptions = { body, tag: WEB_TAG, silent: true, requireInteraction: true, icon: '/pwa-192x192.png?v=3', data: { href } };
	if (registration) {
		await registration.showNotification(title, options).catch(() => undefined);
		return;
	}
	// No service worker (dev server, some browsers): a page notification works while Fracton is open.
	pageNotification?.close();
	pageNotification = new Notification(title, options);
	pageNotification.onclick = () => { window.focus(); location.assign(href); };
};

/** Turns the notification on, asking for permission first where needed. */
export async function enableLiveNotification(): Promise<boolean> {
	if (isAndroidApp()) {
		try {
			const { LocalNotifications } = await import('@capacitor/local-notifications');
			const result = await LocalNotifications.requestPermissions();
			if (result.display !== 'granted') return false;
		} catch { /* the native side shows the notification if it can */ }
	} else if (supportsWebNotification()) {
		const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
		if (permission !== 'granted') return false;
	} else return false;
	liveActivityPreference.set({ notification: true });
	return true;
}

// Pop-out (desktop browsers)

type PipWindow = Window & { document: Document };
let popout: PipWindow | null = null;

const renderPopout = (win: PipWindow) => {
	const now = Date.now();
	const items = flatten(readActive(now)).map((item) => item.substance).sort((a, b) => b.endsAt - a.endsAt);
	const root = document.documentElement;
	win.document.documentElement.dataset.theme = root.dataset.theme || 'dark';
	win.document.documentElement.toggleAttribute('data-black', root.hasAttribute('data-black'));
	const body = win.document.body;
	if (!items.length) {
		body.innerHTML = '<p class="pop__empty">Nothing is active right now.</p>';
		return;
	}
	body.innerHTML = `<main class="pop">${items.map((substance) => `
		<div class="pop__row" style="--c:${toHex(substance.color)}">
			<span class="pop__dot"></span>
			<span class="pop__name">${substance.name.replace(/[<&>]/g, '')}</span>
			<span class="pop__phase">${[substance.phase, nextPhaseText(substance, now)].filter(Boolean).join(' · ')}</span>
			<span class="pop__bar">${substance.segments.map((segment) => `<i data-state="${segment.state}" style="flex:${segment.widthPct}"></i>`).join('')}<b style="left:${substance.markerPct}%"></b></span>
		</div>`).join('')}
		<button type="button" class="pop__open">Open Fracton</button>
	</main>`;
	body.querySelector('.pop__open')?.addEventListener('click', () => { window.focus(); });
};

const POPOUT_CSS = `
:root{color-scheme:dark;--bg:#11161c;--text:#eef0f2;--muted:#9aa0a8;--line:#2b313b}
:root[data-black]{--bg:#000;--line:#222830}
:root[data-theme=light]{color-scheme:light;--bg:#f6f7f9;--text:#11161c;--muted:#5b6470;--line:#d9dde3}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:500 13px/1.3 'IBM Plex Sans',system-ui,sans-serif}
.pop{display:grid;gap:10px;padding:12px}.pop__row{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;align-items:center}
.pop__dot{width:8px;height:8px;border-radius:50%;background:var(--c)}.pop__name{font-weight:600}
.pop__phase{grid-column:2;color:var(--muted);font-size:12px}
.pop__bar{grid-column:2;position:relative;display:flex;gap:2px;height:5px;margin-top:4px}
.pop__bar i{border-radius:3px;background:var(--c);opacity:.22}.pop__bar i[data-state=past]{opacity:.55}.pop__bar i[data-state=now]{opacity:1}
.pop__bar b{position:absolute;top:-3px;width:2px;height:11px;border-radius:1px;background:var(--text);transform:translateX(-1px)}
.pop__open{justify-self:start;border:1px solid var(--line);background:transparent;color:var(--text);font:inherit;padding:5px 10px;border-radius:8px;cursor:pointer}
.pop__empty{margin:0;padding:14px;color:var(--muted)}`;

/** Opens the always-on-top pop-out (must run from a click). */
export async function openActivePopout(): Promise<boolean> {
	// Only the main window may open one, and it has to outlive the More pop-up's frame.
	if (inSettingsFrame()) { tellSettingsPopup('fracton:settings-frame-popout'); return true; }
	const api = (window as typeof window & { documentPictureInPicture?: { requestWindow(options: { width: number; height: number }): Promise<PipWindow> } }).documentPictureInPicture;
	if (!api) return false;
	if (popout && !popout.closed) { popout.focus(); return true; }
	const count = Math.max(1, flatten(readActive()).length);
	const win = await api.requestWindow({ width: 300, height: Math.min(360, 64 + count * 58) });
	const style = win.document.createElement('style');
	style.textContent = POPOUT_CSS;
	win.document.head.append(style);
	win.document.title = 'Active now · Fracton';
	popout = win;
	renderPopout(win);
	const timer = window.setInterval(() => renderPopout(win), REFRESH_MS);
	win.addEventListener('pagehide', () => { window.clearInterval(timer); popout = null; });
	return true;
}

// Init

let started = false;
/** Keeps notification, widget and pop-out in step with the journal. Safe to call on every page. */
export function initLiveActivity() {
	if (started || typeof window === 'undefined') return;
	started = true;
	const sync = () => {
		const now = Date.now();
		const experiences = readActive(now);
		if (isAndroidApp()) void syncNative(experiences);
		else void syncWeb(experiences, now);
		if (popout && !popout.closed) renderPopout(popout);
	};
	for (const name of ['dosing:journal-changed', 'dosing:vault-unlocked', 'dosing:vault-locked', 'dosing:vault-ready', liveActivityPreference.event, widgetDisplay.event, 'dosing:theme-mode-changed', 'dosing:accent-changed', 'dosing:substance-colors-changed']) {
		window.addEventListener(name, () => window.requestAnimationFrame(sync));
	}
	document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
	window.setInterval(sync, REFRESH_MS);
	if (isAndroidApp()) {
		// Tapping the notification or the widget opens the experience it shows.
		void LiveActivity.addListener('open', ({ path }) => {
			if (path) location.assign(nativePath(path));
		}).catch(() => undefined);
	}
	sync();
}
