import { prefetch } from 'astro:prefetch';
import { escapeHtml } from './html';
import { renderDoseRangeChart } from './dose-range-chart';
import { pageHeader } from './page-header';
import { resultCards } from './result-card';
import { readStorageJson, readStorageText, removeStorage, writeStorageJson, writeStorageText } from './storage';
import { favourites, recentSubstances, syncFavouriteToggles } from '../favourites';
import { journalStore } from '../journal/store';
import { journalRedoses } from '../journal/redoses';
import { convertDoseAmount } from '../dose-units.mjs';
import { classifyDoseTier, parseDoseTierBound } from '../dose-source-values.mjs';
import { aboveLastTier } from '../dose-scale.mjs';
import {
	CHECK_IN_ENJOYMENT_OPTIONS,
	CHECK_IN_INTENSITY_OPTIONS,
	createJournalCheckInId,
	normalizeCheckInEnjoyment,
	normalizeCheckInIntensity,
	normalizeJournalCheckIn,
	normalizeJournalSummary,
	sortCheckInsChronologically,
} from '../journal/check-ins';
import { journalImportExport } from '../journal/import-export';
import { journalTransfer } from '../journal/transfer';
import { encryptedBackup } from '../journal/encrypted-backup';
import { journalSync } from '../sync/journal-sync';
import { liveLog } from '../journal/live-log';
import { experienceTutorial } from '../journal/experience-tutorial';
import { experienceGraph } from '../journal/experience-graph';
import { experienceChart } from '../journal/experience-chart';
import { journalPresentation } from '../journal/presentation';
import { timing } from '../journal/timing';
import { effectCatalog } from '../effect-catalog';
import { accentPreferences } from '../preferences/accent';
import { vault } from '../crypto/vault';
import { currencyPreferences } from '../preferences/currency';
import { substanceColors } from '../preferences/substance-colors';
import { themePreferences } from '../preferences/theme';
import { combinationAtoms } from '../combinations/atoms';
import { combinationData } from '../combinations/data';
import { combinationEntryCheck } from '../combinations/entry-check';
import { comparePairs, sourceOrder } from '../combinations/pair-order';
import { warningCardHtml } from '../warning-card.mjs';
import { combinationEngine } from '../combinations/engine';
import { notifications } from '../notifications/notifications';
import { pwLocal } from '../pw-local';
import { tripSitLocal } from '../tripsit-local';
import { substanceWikiClient } from '../substancewiki-client.mjs';
import { substanceWikiLocal } from '../substancewiki-local';
import { tabSwipe } from './tab-swipe';
import { expandableFab } from './expandable-fab';
import { infoDialogs } from './info-dialog';
import { sourceInfo } from './source-info';
import { startApkUpdateChecks } from './apk-update';
import { installPressFeedback } from './press-feedback';
import { saveFile } from './save-file';
import { calendarPreferences } from '../preferences/calendar';
import { substanceTabsPreference } from '../preferences/substance-tabs';

export const dosingApp = {
	html: { escape: escapeHtml },
	doseRangeChart: { render: renderDoseRangeChart },
	pageHeader,
	resultCards,
	storage: { readJson: readStorageJson, writeJson: writeStorageJson, readText: readStorageText, writeText: writeStorageText, remove: removeStorage },
	favourites,
	recentSubstances,
	journal: journalStore,
	journalRedoses,
	doseUnits: { convert: convertDoseAmount },
	doseSourceValues: { parseTierBound: parseDoseTierBound, classifyTier: classifyDoseTier, aboveLastTier },
	journalCheckIns: {
		intensityOptions: CHECK_IN_INTENSITY_OPTIONS,
		enjoymentOptions: CHECK_IN_ENJOYMENT_OPTIONS,
		createId: createJournalCheckInId,
		normalizeIntensity: normalizeCheckInIntensity,
		normalizeEnjoyment: normalizeCheckInEnjoyment,
		normalize: normalizeJournalCheckIn,
		normalizeSummary: normalizeJournalSummary,
		sort: sortCheckInsChronologically,
	},
	journalImportExport,
	journalTransfer,
	encryptedBackup,
	journalSync,
	liveLog,
	experienceTutorial,
	experienceGraph,
	experienceChart,
	journalPresentation,
	timing,
	effectCatalog,
	accent: accentPreferences,
	currency: currencyPreferences,
	substanceColors,
	theme: themePreferences,
	combinationAtoms,
	combinations: combinationEngine,
	combinationData,
	combinationEntryCheck,
	warningCardHtml,
	notifications,
	psychonautWiki: pwLocal,
	tripSit: tripSitLocal,
	substanceWiki: substanceWikiClient,
	tabSwipe,
	expandableFab,
	infoDialogs,
	saveFile,
	calendar: calendarPreferences,
};

export const installDosingAppRuntime = (): typeof dosingApp => {
	if (typeof window === 'undefined') return dosingApp;
	window.dosingApp = dosingApp;
	window.dosingNotifications = notifications;
	// Every page reads the journal through this; don't depend on a page that
	// happens to include the More settings to set it.
	window.dosingVault ||= vault;
	window.dosingPwData = pwLocal;
	window.dosingTripSitData = tripSitLocal;
	window.dosingSubstanceWikiData = substanceWikiLocal;
	window.dosingCombinations = { ...combinationEngine, comparePairs, sourceOrder };
	window.dosingCombinationData = combinationData;
	infoDialogs.install();
	sourceInfo.install();
	installPressFeedback();
	if (!window.__dosingAppRuntimeEventsBound) {
		window.__dosingAppRuntimeEventsBound = true;
		const clearCombinationData = () => combinationData.clear();
		window.addEventListener('dosing:favourites-changed', () => syncFavouriteToggles());
		window.addEventListener('dosing:favourites-changed', combinationData.clearPairCache);
		window.addEventListener('dosing:tripsit-data-changed', clearCombinationData);
		window.addEventListener('dosing:psychonautwiki-data-changed', clearCombinationData);
		document.addEventListener('astro:before-swap', (event) => {
			const nextDoc = (event as Event & { newDocument?: Document }).newDocument;
			if (nextDoc) substanceTabsPreference.apply(nextDoc);
		});
		window.addEventListener(substanceTabsPreference.event, () => substanceTabsPreference.apply(document));
		window.addEventListener('pageshow', (event) => {
			if (event.persisted) substanceTabsPreference.apply(document);
		});
		window.addEventListener('storage', (event) => {
			if (event.key === favourites.key) {
				syncFavouriteToggles();
				combinationData.clearPairCache();
			}
			if (event.key === 'dosing.tripsit.snapshot.v1' || event.key === 'dosing.psychonautwiki.snapshot.v1') {
				clearCombinationData();
			}
			if (event.key === accentPreferences.key) {
				const accent = accentPreferences.apply();
				window.dispatchEvent(new CustomEvent('dosing:accent-changed', { detail: { accent } }));
			}
		});
		window.addEventListener('online', () => {
			document.querySelectorAll<HTMLButtonElement>('[data-combination-retry]').forEach((button) => button.click());
		});
		journalSync.startAutoSync();
		// Android app only: offer a newer APK from the GitHub releases.
		startApkUpdateChecks();
		// Warm the combination data (~830 KB) when idle, but not while Samples is loading.
		const onSamples = () => /^\/samples(\/|\/index\.html)?$/.test(window.location.pathname);
		const preload = () => {
			if (onSamples()) {
				document.addEventListener('astro:page-load', schedulePreload, { once: true });
				return;
			}
			void combinationData.load().catch(() => {});
		};
		function schedulePreload() {
			if (window.requestIdleCallback) window.requestIdleCallback(preload, { timeout: 6000 });
			else window.setTimeout(preload, 2500);
		}
		schedulePreload();
		// Fetch the main sections' pages when idle, so a tab-bar or sidebar click
		// swaps instantly instead of waiting a full server round trip.
		const prefetchSections = () => {
			for (const href of ['/substances/', '/samples/', '/combinations/', '/journal/', '/more/']) {
				if (window.location.pathname !== href) prefetch(href);
			}
		};
		if (window.requestIdleCallback) window.requestIdleCallback(prefetchSections, { timeout: 4000 });
		else window.setTimeout(prefetchSections, 1500);
	}
	const readyQueue = window.__dosingAppReadyQueue?.splice(0) ?? [];
	for (const callback of readyQueue) {
		try {
			callback(dosingApp);
		} catch (error) {
			console.error('Dosing app runtime callback failed', error);
		}
	}
	window.dispatchEvent(new CustomEvent('dosing:runtime-ready'));
	return dosingApp;
};
