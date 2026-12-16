import { App } from '@capacitor/app';
import { isAndroidApp } from '../journal/live-activity';
import { GITHUB_RELEASES_URL, GITHUB_REPO_URL } from '../site-links';
import { readStorageJson, writeStorageJson } from './storage';

/**
 * Android app updates. The APK carries its own copy of the web app, so the service-worker
 * updates the installed web app gets never reach it. Instead it asks GitHub for the latest
 * release (the release workflow attaches the APK there) and, when that is newer than the
 * installed version, offers the new APK to download and install over this one.
 */

export type ApkUpdateState = {
	/** The installed version (versionName), e.g. 1.2.0. */
	installed: string;
	/** The latest released version, or '' before the first successful check. */
	latest: string;
	available: boolean;
	/** The APK of the latest release; falls back to the release page. */
	downloadUrl: string;
	checkedAt: number;
};

const CACHE_KEY = 'fracton.apkUpdate.v1';
const DISMISSED_KEY = 'fracton.apkUpdate.dismissed.v1';
const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const LATEST_RELEASE_API = GITHUB_REPO_URL.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases/latest';
export const APK_UPDATE_EVENT = 'dosing:apk-update-state';

const parts = (version: string) => version.replace(/^v/i, '').split(/[-+]/)[0].split('.').map((part) => Number.parseInt(part, 10) || 0);
/** True when version a is newer than b (1.10.0 > 1.9.3). */
export const isNewerVersion = (a: string, b: string): boolean => {
	const left = parts(a);
	const right = parts(b);
	for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
		const difference = (left[index] || 0) - (right[index] || 0);
		if (difference !== 0) return difference > 0;
	}
	return false;
};

let installedVersion: Promise<string> | undefined;
const getInstalledVersion = () => (installedVersion ??= App.getInfo().then((info) => info.version).catch(() => ''));

const readCache = (): ApkUpdateState | null => {
	const cached = readStorageJson<ApkUpdateState | null>(CACHE_KEY, null);
	return cached && typeof cached.latest === 'string' && typeof cached.checkedAt === 'number' ? cached : null;
};

const announce = (state: ApkUpdateState) => {
	window.dispatchEvent(new CustomEvent<ApkUpdateState>(APK_UPDATE_EVENT, { detail: state }));
};

/** The last known state, rechecked against the installed version (an update may have been installed since). */
export const cachedApkUpdate = async (): Promise<ApkUpdateState | null> => {
	if (!isAndroidApp()) return null;
	const cached = readCache();
	if (!cached) return null;
	const installed = await getInstalledVersion();
	return { ...cached, installed, available: Boolean(installed && cached.latest && isNewerVersion(cached.latest, installed)) };
};

let inFlight: Promise<ApkUpdateState> | undefined;

/** Asks GitHub for the latest release. Throws when it can't be reached. */
export const checkApkUpdate = (): Promise<ApkUpdateState> => {
	inFlight ??= (async () => {
		try {
			const installed = await getInstalledVersion();
			const response = await fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
			if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
			const release = await response.json() as { tag_name?: string; assets?: { name?: string; browser_download_url?: string }[] };
			const latest = String(release.tag_name || '').replace(/^v/i, '');
			const apk = release.assets?.find((asset) => /android\.apk$/i.test(asset.name || '') && asset.browser_download_url);
			const state: ApkUpdateState = {
				installed,
				latest,
				available: Boolean(installed && latest && isNewerVersion(latest, installed)),
				downloadUrl: apk?.browser_download_url || GITHUB_RELEASES_URL,
				checkedAt: Date.now(),
			};
			writeStorageJson(CACHE_KEY, state);
			announce(state);
			return state;
		} finally {
			inFlight = undefined;
		}
	})();
	return inFlight;
};

// A notice once per new version, in the same style as the installed web app's update notice.
const showNotice = (state: ApkUpdateState) => {
	if (!state.available || readStorageJson<string>(DISMISSED_KEY, '') === state.latest) return;
	if (!document.body || document.querySelector('[data-apk-update-notice]')) return;
	const gate = document.createElement('div');
	gate.className = 'pwa-update-gate pwa-update-gate--apk';
	gate.dataset.apkUpdateNotice = '';
	gate.setAttribute('data-astro-transition-persist', 'dosing-apk-update-notice');
	gate.hidden = true;
	gate.innerHTML = `
		<div class="pwa-update-gate__backdrop" aria-hidden="true"></div>
		<section class="pwa-update-notice" role="alertdialog" aria-modal="true" aria-labelledby="apk-update-title" aria-describedby="apk-update-message">
			<div class="pwa-update-notice__copy">
				<strong id="apk-update-title"></strong>
				<span id="apk-update-message">Download the new app, then open the file to install it over this one.</span>
			</div>
			<div class="pwa-update-notice__actions">
				<button type="button" class="pwa-update-notice__later" data-apk-update-later>Later</button>
				<a class="pwa-update-notice__apply" data-apk-update-download target="_blank" rel="noopener noreferrer">Download</a>
			</div>
		</section>`;
	(gate.querySelector('#apk-update-title') as HTMLElement).textContent = `Fracton ${state.latest} is available`;
	(gate.querySelector('[data-apk-update-download]') as HTMLAnchorElement).href = state.downloadUrl;
	const close = () => {
		writeStorageJson(DISMISSED_KEY, state.latest);
		gate.classList.remove('is-visible');
		document.documentElement.removeAttribute('data-pwa-update-open');
		window.setTimeout(() => gate.remove(), 240);
	};
	gate.querySelector('[data-apk-update-later]')?.addEventListener('click', close);
	gate.querySelector('[data-apk-update-download]')?.addEventListener('click', close);
	document.body.append(gate);
	gate.hidden = false;
	document.documentElement.setAttribute('data-pwa-update-open', '');
	window.requestAnimationFrame(() => {
		gate.classList.add('is-visible');
		gate.querySelector<HTMLElement>('[data-apk-update-download]')?.focus();
	});
};

/** Builds for an app store (PUBLIC_FRACTON_DISTRIBUTION=fdroid or play) leave updates to that store. */
const STORES: Record<string, string> = { fdroid: 'F-Droid', play: 'Google Play' };
const storeName = STORES[String(import.meta.env.PUBLIC_FRACTON_DISTRIBUTION || '')] || '';

/** On start: check at most once a day, quietly when offline, and offer a newer version once. */
export const startApkUpdateChecks = () => {
	if (!isAndroidApp() || window.__fractonApkUpdateStarted) return;
	window.__fractonApkUpdateStarted = true;
	if (storeName) {
		window.__fractonUpdatesVia = storeName;
		return;
	}
	window.__fractonApkUpdate = { check: checkApkUpdate, cached: cachedApkUpdate };
	const run = async () => {
		const cached = await cachedApkUpdate();
		if (cached) announce(cached);
		if (cached && Date.now() - cached.checkedAt < CHECK_EVERY_MS) {
			showNotice(cached);
			return;
		}
		if (!navigator.onLine) return;
		try {
			showNotice(await checkApkUpdate());
		} catch {
			// GitHub unreachable: try again on the next start.
		}
	};
	if (window.requestIdleCallback) window.requestIdleCallback(() => void run(), { timeout: 8000 });
	else window.setTimeout(() => void run(), 4000);
};

declare global {
	interface Window {
		__fractonApkUpdateStarted?: boolean;
		/** Set when an app store installs the updates, e.g. 'F-Droid'. */
		__fractonUpdatesVia?: string;
		__fractonApkUpdate?: { check: typeof checkApkUpdate; cached: typeof cachedApkUpdate };
	}
}
