/**
 * The desktop More pop-up (desktop-v2/SettingsPopup.tsx) shows the More pages in a frame.
 * AppLayout marks that frame with data-settings-frame; markup with data-more-phone-only is
 * left out there, and data-more-desktop-only shows only there.
 */
export const inSettingsFrame = (): boolean => typeof window !== 'undefined'
	&& window.parent !== window
	&& document.documentElement.hasAttribute('data-settings-frame');

/** Sends something to the app behind the pop-up. */
export const tellSettingsPopup = (type: string, detail?: unknown): void => {
	try {
		const parentWindow = window.parent as Window & typeof globalThis;
		parentWindow.dispatchEvent(new parentWindow.CustomEvent(type, { detail }));
	} catch {
		// The pop-up is gone; nothing to tell.
	}
};

const isTauri = (): boolean => '__TAURI_INTERNALS__' in window
	|| window.location.protocol === 'tauri:'
	|| /(?:^|\.)tauri\.localhost$/i.test(window.location.hostname);
const isNativeApp = (): boolean => Boolean((window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
const isInstalledPwa = (): boolean => window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

/** Installed (web app, Android or desktop app) rather than a page in a browser tab: only then does the start screen apply. */
export const isInstalledApp = (): boolean => isTauri() || isNativeApp() || isInstalledPwa();
/** Whether "Check for updates" can do anything: a page in a tab is always the newest, and the desktop app has no checker. */
export const canCheckForUpdates = (): boolean => !isTauri() && (isNativeApp() || isInstalledPwa());
