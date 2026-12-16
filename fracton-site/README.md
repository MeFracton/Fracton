# Fracton app

The Astro project behind the website, the installable web app (PWA), the Windows desktop app (Tauri) and the Android and iOS apps (Capacitor). All of them are built from `src/`.

## Getting started

Run everything from this folder. Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run dev:pwa` | Dev server with the service worker on |
| `npm run dev:pwa:android` | Serve the dev site to a USB-connected Android phone through `adb reverse` |
| `npm run check` | TypeScript check |
| `npm test` | Tests |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run desktop:dev` | Run the desktop app against the dev server |
| `npm run desktop:build` | Build the Windows installers |
| `npm run cap:sync` | Build and copy the site into the Android and iOS projects |
| `npm run android:apk` | Build an Android APK |
| `npm run cap:open:android` / `cap:open:ios` | Open the native project in Android Studio or Xcode |

### Source data

| Command | What it does |
| --- | --- |
| `npm run sync:pw` | Refresh the PsychonautWiki snapshot |
| `npm run sync:tripsit` | Refresh the TripSit snapshot |
| `npm run sync:substancewiki` | Import published SubstanceWiki profiles |
| `npm run sync:effectindex` | Refresh the Subjective Effect Index explainers |
| `npm run sync:samples` | Import public drug-checking samples |
| `npm run build:reference` | Rebuild `src/generated/reference-data.json` |
| `npm run generate:sample-statistics` | Rebuild the sample statistics |

Review the diff after every sync before committing it.

## Layout

| Area | Path |
| --- | --- |
| Pages | `src/pages/` |
| Components | `src/components/` (desktop app: `src/components/desktop-v2/`) |
| Journal storage and encryption | `src/lib/journal/`, `src/lib/crypto/vault.ts` |
| Sync | `src/lib/sync/journal-sync.ts` |
| Source data | `src/generated/reference-data.json` |
| Runtime data | `public/*.json` |
| Samples | `src/components/SamplesPage.astro`, `src/scripts/substance-live-samples.js`, `data/live-samples/` |
| Astro, Capacitor and Tauri config | `astro.config.mjs`, `capacitor.config.ts`, `src-tauri/tauri.conf.json` |
| Native projects | `android/`, `ios/`, `src-tauri/` |

## Storage

The journal is kept in browser or WebView storage on the device. With encryption on, it is stored as a single Argon2id + AES-256-GCM vault; the decrypted copy only exists in memory while the journal is unlocked. Refreshed source snapshots go to IndexedDB. Android app data is excluded from Android cloud backup and device transfer.

## Substance data rule

Files under `src/content/docs/substances/data/` are written by hand. Sync scripts must never overwrite them; they only write to `src/generated/` and `public/`.

## Desktop app

The desktop window opens `/substances/`, which mounts the desktop workspace. It uses the same build as the mobile apps but leaves out the local sample image store. Samples and their images are loaded from `https://fracton.me`, so the sample gateway has to allow the Tauri origins.

`npm run desktop:dev` reuses a dev server already running on port 4322 or 4321, or starts one on 4322.

## Android

The Android app supports predictive back. `MainActivity.java` registers one back callback that is only enabled while the WebView can go back, so the system's own back-to-home animation still plays on the first page. The swipe progress drives a card animation on the page through `window.__nativeBack*` functions.

Release signing reads the keystore from the `FRACTON_KEYSTORE_PATH` environment variable and its related variables. No keys are stored in this repository.
