<a href="https://fracton.me"><img src=".github/images/banner.webp" alt="Fracton. Use drugs more safely." width="100%" /></a>

<h3 align="center">
  <a href="https://fracton.me">Open Fracton</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/MeFracton/Fracton/releases/latest">Download</a>
  &nbsp;·&nbsp;
  <a href="#run-it-yourself">Build it</a>
  &nbsp;·&nbsp;
  <a href="./DATA_SOURCES.md">Sources</a>
</h3>

<p align="center">
  <a href="https://github.com/MeFracton/Fracton/releases/latest"><img src="https://img.shields.io/github/v/release/MeFracton/Fracton?style=flat-square&label=release&color=2b7fc4" alt="Latest release" /></a>
  <a href="https://github.com/MeFracton/Fracton/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/MeFracton/Fracton/ci.yml?branch=main&style=flat-square&label=tests" alt="Test status" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/licence-Apache--2.0-2b7fc4?style=flat-square" alt="Apache 2.0 licence" /></a>
</p>

Fracton is a free drug reference and journal. Look up doses, check combinations, browse lab results from drug-checking services, and keep track of what you took and when. It works offline and you don't need an account.

<img src=".github/images/phones.webp" alt="Four phone screens: MDMA doses, tested pills, an experience timeline and monthly spending" width="100%" />

## Get it

<table>
  <tr><td><b>Web</b></td><td><a href="https://fracton.me">fracton.me</a>. Add it to your home screen to use it offline.</td></tr>
  <tr><td><b>Android</b></td><td><a href="https://github.com/MeFracton/Fracton/releases/latest">Download the APK</a>. Android 7 or newer.</td></tr>
  <tr><td><b>Windows</b></td><td><a href="https://github.com/MeFracton/Fracton/releases/latest">Download the installer</a>, as <code>.exe</code> or <code>.msi</code>. It isn't signed, so Windows shows a warning the first time.</td></tr>
  <tr><td><b>iPhone</b></td><td>Open <a href="https://fracton.me">fracton.me</a> in Safari, tap Share, then Add to Home Screen.</td></tr>
</table>

## What's in it

### Substances

More than 750 substances with doses and timing per route, effects, tolerance, reagent tests and other names. PsychonautWiki, TripSit and SubstanceWiki don't always agree, so you can switch between them and see how far apart they are. You can also save your own values.

### Combinations

Pick what you're taking and see the warning for every pair. TripSit and PsychonautWiki ratings are shown separately.

### Samples

Over 20,000 published lab results from services such as Saferparty in Zurich, Energy Control and Drugchecking Berlin. See what something was sold as, what was actually in it, where and when it was tested, and a photo if there is one. Pills with the same logo are put together, so you can see how often they were what they should be.

<img src=".github/images/samples.webp" alt="The Pills tab of Samples on desktop: a photo of each pill design and how many contained only MDMA in the last year" width="100%" />

### Journal

Log doses and follow them on a timeline, with notes, check-ins and costs. There's a calendar, plus charts for consumption, spending and tolerance.

<img src=".github/images/journal.webp" alt="The journal on desktop, with a list of experiences next to a calendar" width="100%" />

## Your journal is yours

- It's stored on your device. There is no Fracton server that keeps it.
- No accounts, ads or tracking.
- You can lock it with a password. It's then encrypted with AES-256-GCM, with a key made by Argon2id.
- To use it on more than one device, sync an encrypted file through a folder you already share, like Nextcloud or Syncthing.

Clearing your browser data or losing your phone also loses the journal, so make a backup now and then. The [privacy policy](https://fracton.me/privacy/) has the details.

## Run it yourself

You need Node.js 22.12 or newer.

```bash
git clone https://github.com/MeFracton/Fracton.git
cd Fracton/fracton-site
npm install
npm run dev
```

Then open [localhost:4321](http://localhost:4321). The sample archive isn't in this repository because it's over 2 GB.

The website, Windows app and mobile apps all come from the same code, built with Astro, React, Tauri and Capacitor. The [developer README](./fracton-site/README.md) covers the other commands, the project layout and building the apps.

Found a bug or a wrong value? [Open an issue](https://github.com/MeFracton/Fracton/issues). For a wrong value, include a link to the source.

## Credits and licence

The information comes from [PsychonautWiki](https://psychonautwiki.org), [TripSit](https://tripsit.me), SubstanceWiki, the [Subjective Effect Index](https://effectindex.com) and public drug-checking services. They aren't affiliated with Fracton. Their content keeps its own licence, listed in [DATA_SOURCES.md](./DATA_SOURCES.md).

Fracton's code is under the [Apache License 2.0](./LICENSE). You can use and change it, as long as you keep the [NOTICE](./NOTICE) file and credit Fracton.
