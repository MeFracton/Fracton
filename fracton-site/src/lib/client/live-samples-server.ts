/** The apps have no server of their own and ask fracton.me. In development everything is answered locally. */
const inApp = () => {
	const runtime = window as any;
	return Boolean(runtime.Capacitor?.isNativePlatform?.() || runtime.__TAURI_INTERNALS__ || location.protocol === 'tauri:' || /(?:^|\.)tauri\.localhost$/i.test(location.hostname));
};
export const liveSamplesServer = () => (!import.meta.env?.DEV && inApp() ? 'https://fracton.me' : '');
