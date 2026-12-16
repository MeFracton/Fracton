/// <reference types="@capawesome/capacitor-android-edge-to-edge-support" />

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'me.fracton.app',
  appName: 'Fracton',
  // Native packages use a staged copy of the web build. The staging step
  // intentionally omits server-owned live-sample media (about 1.9 GB).
  webDir: 'dist-capacitor',
  server: {
    // Capacitor appends this path to the local WebView origin, so it must be
    // root-relative to produce http://localhost/substances/index.html.
    appStartPath: '/substances/index.html',
  },
  plugins: {
    // Disable @capacitor/app's built-in back-button handler. It registers an
    // always-enabled OnBackPressedCallback that eats the back press at the root
    // (canGoBack=false, no JS backButton listener) without exiting the activity,
    // which makes the app impossible to exit via back from home. MainActivity's
    // webViewBackCallback handles everything we need and correctly falls through
    // to Android's default finish() when there's no WebView history.
    App: {
      disableBackButtonHandler: true,
    },
    SystemBars: {
      insetsHandling: 'css',
    },
    EdgeToEdge: {
      backgroundColor: '#11161c',
      statusBarColor: '#11161c',
      navigationBarColor: '#11161c',
    },
  },
};

export default config;
