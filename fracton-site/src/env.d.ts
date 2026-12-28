/// <reference path="../.astro/types.d.ts" />

// Types for the Android JavascriptInterface bridge and the back gesture handlers set from MainActivity.java.
interface Window {
  dosingApp: typeof import('./lib/client/app-runtime').dosingApp;
  __dosingAppReadyQueue: Array<(app: typeof import('./lib/client/app-runtime').dosingApp) => void>;
  whenDosingAppReady(callback: (app: typeof import('./lib/client/app-runtime').dosingApp) => void): void;
  __dosingAppRuntimeEventsBound?: boolean;
  dosingNotifications?: typeof import('./lib/notifications/notifications').notifications;
  dosingVault?: typeof import('./lib/crypto/vault').vault;
  dosingPwData?: typeof import('./lib/pw-local').pwLocal;
  dosingTripSitData?: typeof import('./lib/tripsit-local').tripSitLocal;
  dosingSubstanceWikiData?: typeof import('./lib/substancewiki-local').substanceWikiLocal;
  dosingCombinations?: typeof import('./lib/combinations/engine').combinationEngine
    & Pick<typeof import('./lib/combinations/pair-order'), 'comparePairs' | 'sourceOrder'>;
  dosingCombinationData?: typeof import('./lib/combinations/data').combinationData;
  dosingBindHoldTooltip?: (chart: unknown) => void;
  dosingSearch?: typeof import('./lib/search/dosing-search').dosingSearch;
  __dosingBack?(fallbackHref?: string): boolean;
  __dosingSyncAndroidBackHandler?(): void;
  __dosingOnboardingBackHandler?: EventListener;
  __dosingPwUserDataDialogBackHandler?: EventListener;
  __dosingOpenJournalUnlock?: typeof import('./scripts/substance-personal-tab.js').openSettingsUnlock;
  __dosingJournalImportModalClose?: () => void;

  /** Android JavascriptInterface injected by MainActivity.java */
  NativeSystemBarsBridge?: {
    /* Set system bar colours and light/dark icons. */
    setColors(colorHex: string, darkTheme: boolean): void;
    /* Turns the native back callback on or off. Off when there is no back history, so Android shows the exit animation. */
    setBackEnabled(enabled: boolean): void;
    /* Whether the WebView has back history (WebView.canGoBack()). */
    getCanGoBack(): boolean;
  };

  /* Android 14+ predictive back started. swipeEdge: 0 = left edge, 1 = right edge. */
  __nativeBackStart?(swipeEdge: number): void;

  /* Back gesture progress, 0 to 1 (Android 14+). */
  __nativeBackProgress?(progress: number): void;

  /* Back gesture cancelled (Android 14+). */
  __nativeBackCancel?(): void;

  /* Back committed, by gesture or button (all Android versions, when the callback is on). */
  __nativeBackCommit?(): boolean;
}
