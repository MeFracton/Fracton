/**
 * The ongoing notification (More › Notifications) and the "Outside the app"
 * settings on the Journal appearance page: the floating widget (Android app) and the pop-out window
 * (desktop browsers). Each card only shows where it can work.
 */
import { liveActivityPreference } from '../preferences/live-activity';
import { enableLiveNotification, isAndroidApp, liveActivityNative, openActivePopout, supportsPopout, supportsWebNotification } from '../journal/live-activity';

const WEB_INFO = 'One notification shows what is active, its phase and when the next one starts. It keeps up while Fracton is open and goes away when it’s over. It includes substance names. Click it to open the experience.';

let overlayGranted = false;

const sync = () => {
	const settings = liveActivityPreference.get();
	document.querySelectorAll('[data-live-notification]').forEach((toggle) => toggle.setAttribute('aria-checked', String(settings.notification)));
	document.querySelectorAll('[data-live-lock-names]').forEach((toggle) => toggle.setAttribute('aria-checked', String(settings.lockScreenNames)));
	// More › Notifications: the ongoing notification, only where it can work.
	document.querySelectorAll<HTMLElement>('[data-live-notification-section]').forEach((section) => {
		section.hidden = !(isAndroidApp() || supportsWebNotification());
		section.querySelectorAll<HTMLElement>('[data-live-notification-card]').forEach((card) => { card.hidden = section.hidden; });
	});
	// Browsers show the notification as it is; only the Android app writes a separate lock-screen version.
	const android = isAndroidApp();
	document.querySelectorAll<HTMLElement>('[data-live-lock-names-row]').forEach((row) => { row.hidden = !android; });
	document.querySelectorAll<HTMLElement>('[data-live-notification-info]').forEach((info) => {
		if (!android && info.textContent !== WEB_INFO) info.textContent = WEB_INFO;
	});
	document.querySelectorAll('[data-live-widget]').forEach((toggle) => toggle.setAttribute('aria-checked', String(settings.widget)));
	document.querySelectorAll<HTMLElement>('[data-live-widget-permission]').forEach((permission) => {
		permission.hidden = !(isAndroidApp() && settings.widget && !overlayGranted);
	});
	// Journal appearance: each card only where it can work.
	const section = document.querySelector<HTMLElement>('[data-live-section]');
	if (!section) return;
	const notificationCard = section.querySelector<HTMLElement>('[data-live-notification-card]');
	const widgetCard = section.querySelector<HTMLElement>('[data-live-widget-card]');
	const popoutCard = section.querySelector<HTMLElement>('[data-live-popout-card]');
	if (widgetCard) widgetCard.hidden = !android;
	if (popoutCard) popoutCard.hidden = !supportsPopout();
	section.hidden = [widgetCard, popoutCard].every((card) => !card || card.hidden);
};

const refreshOverlay = async () => {
	if (!isAndroidApp()) return;
	overlayGranted = (await liveActivityNative.status()).overlay;
	sync();
};

export function bindLiveActivitySettings() {
	sync();
	void refreshOverlay();
	const runtime = window as typeof window & { __dosingLiveSettingsBound?: boolean };
	if (runtime.__dosingLiveSettingsBound) return;
	runtime.__dosingLiveSettingsBound = true;
	window.addEventListener(liveActivityPreference.event, sync);
	// Coming back from Android's overlay setting.
	document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshOverlay(); });
	document.addEventListener('click', async (event) => {
		const target = event.target instanceof Element ? event.target : null;
		if (!target?.closest('[data-live-section], [data-live-page]')) return;
		if (target.closest('[data-live-lock-names]')) {
			liveActivityPreference.set({ lockScreenNames: !liveActivityPreference.get().lockScreenNames });
			return;
		}
		if (target.closest('[data-live-notification]')) {
			const blocked = document.querySelector<HTMLElement>('[data-live-notification-blocked]');
			if (liveActivityPreference.get().notification) {
				liveActivityPreference.set({ notification: false });
				if (blocked) blocked.hidden = true;
				return;
			}
			const ok = await enableLiveNotification();
			if (blocked) blocked.hidden = ok;
			return;
		}
		if (target.closest('[data-live-widget]')) {
			const on = !liveActivityPreference.get().widget;
			liveActivityPreference.set({ widget: on });
			if (on) {
				await refreshOverlay();
				if (!overlayGranted) await liveActivityNative.requestOverlay();
			}
			return;
		}
		if (target.closest('[data-live-widget-allow]')) {
			await liveActivityNative.requestOverlay();
			return;
		}
		if (target.closest('[data-live-popout]')) void openActivePopout();
	});
}
