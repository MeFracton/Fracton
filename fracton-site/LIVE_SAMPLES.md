# Imported sample results

The Samples tab displays a persisted copy of first-party drug-checking results. The browser does not contact the publishers during normal browsing, and user traffic does not fan out into equivalent upstream traffic.

Configured first-party sources:

- [Saferparty / DIZ Zurich warning archive](https://www.saferparty.ch/warnungen-archiv)
- [Drugchecking Berlin current warnings](https://drugchecking.berlin/aktuelle-warnungen)
- [Drug Lab France public results](https://druglab.fr/resultats/)
- [TripTalks Graz warning archive](https://triptalks.at/warnungen/graz/)
- [Energy Control pill table](https://energycontrol.org/analisis-de-sustancias/tabla-de-pastillas/)
- [Trimbos Red Alert blacklist](https://drugsredalert.nl/zwartelijst/)
- [KnowYourStuffNZ Pill Library](https://knowyourstuff.nz/pill-library/) — individual published pill entries

## Pill photo search

The gateway builds a visual index from its own persisted records and public photos. It starts an initial build when the index is missing. Every non-dry-run sample sync refreshes the index, including scheduled imports. Deploy the gateway, sync script and shared extractor together. Keep the existing server data and photos. The generated index lives under `data/live-samples/pill-index/` and stays out of the app bundle and Git. For diagnostics, `npm run generate:pill-index` checks the local copy without contacting a publisher.

The index covers usable tablet photos, including both faces where available. It excludes illustrations, aggregate entries and photos without a usable outline. The extractor ignores black padding, estimates uneven lighting from the image edges and samples colour and surface detail inside the detected tablet. The device checks the indexed views by colour and outline, then compares surface detail on a shortlist of up to 360 views. It accounts for rotation and moderate tilt and shows up to 36 distinct reports. Appearance alone cannot establish identity or dose.

A tablet report with a known logo links to the page of that design. Any other tablet report with a photo has “Find pills that look like this”, which uses the same index. It searches each indexed face, excludes the current report and keeps the best match per other report. Shared words in reported names can improve a visual match’s rank only after it passes the visual checks. Searches from a personal photo use visual matching alone unless the user enters a name filter.

- `GET /api/live-samples/pill-index` returns the current manifest. The gateway publishes it after writing the parts.
- `GET /api/live-samples/pill-index?part=<hash>` returns compact descriptors, report labels, share codes and public image paths. Each part covers a date range. No photos are embedded.
- On opening photo search, the device checks for changes and saves a complete edition in IndexedDB. A failed refresh leaves the previous edition available. Online, public previews load as results come into view. Offline, the device shows text results. Opening a report explicitly requests its public sample code.
- The browser decodes and matches the user's image locally. The app does not upload or persist the selected image, the crop, its descriptor or the name filter.

## Alerts

A find is red (`level: danger`) only when the amount people normally take can be deadly, such as PMMA, nitazenes or synthetic cannabinoids. Everything else that is not what it was sold as, or is much stronger than usual, is yellow (`different` or `strong`), whichever lab found it. An opened sample and a pill's page use the same rules.

The Alerts tab is made on the server. After every sync `prepareSampleAlerts` applies the rules in `src/lib/sample-alerts.mjs` to the last three months of results and saves `data/live-samples/alerts.json`, which stays out of Git. It is made again when the records or the rules change, so a new rule reaches installed apps without an app update.

- `GET /api/live-samples/alerts` returns the alerts with their records, the countries with recent results, and the substances that often turned out to be something else, per country. Each alert has a `topic`: the tab shows one tile per topic, and `/samples/alerts/?topic=pmma` shows its warning with all its samples as on the Samples tab. Which ones are new since the last visit is kept on the device only.
- The country filter runs on the device and is not sent to the server.

Drug Lab France only answers searches that carry the code its results page gives every visitor, so the importer reads that page first.

It publishes a result with a stock picture and adds the real photo days or weeks later. Every sync therefore also looks at its stored samples of the last 120 days without a photo, and updates the ones that have one by now. Other stored samples are never read again.

## Pill pages

**Samples > Pills** lists every pill design (the logo a lab wrote down) and `/samples/pills/?pill=punisher` shows all results of one. The server makes both from the synced samples in `src/lib/sample-pills.mjs`; the page only draws them.

- `GET /api/live-samples?view=pills` returns the list, `GET /api/live-samples?view=pill&pill=<slug>` one design with a small row per result. Its Stats tab uses that; its Samples tab is the normal list with `&pill=<slug>` added, so search and filters work the same.
- `src/lib/pill-names.mjs` puts spellings and languages of one logo together ("Faraón" and "Pharaoh") and says which names are no logo ("Otros"). A new name needs no change; add it there when it means a logo that already has a page, after comparing the labs' photos, and use a name labs use.
- `src/lib/pill-photo-names.mjs` names pills by share code when the lab gave no name or a wrong one, read from the photo by a person. It isn't filled in automatically: a plain round pill matches any round logo.
- Labs use some names for pills that look nothing alike. `src/lib/pill-design-codes.mjs` has the designs of each such name, sorted by eye by share code: they become "Louis Vuitton 1", "Louis Vuitton 2" and so on, each with its own page. Split a name only when the outline or the pressed-in picture clearly differs, never for a colour. The numbers are in links people share, so don't change or reuse one; a new design goes at the end of its name. `/samples/pills/?pill=louis-vuitton` keeps all results of the name, also those without a clear photo.
- New samples of those names are sorted when the photo index is made: `scripts/pill-sorting.mjs` compares their photo with the ones sorted by eye and only gives a number when one design fits much better than the others. Leaving out every sorted pill in turn, 74% got the right number, 0.3% a wrong one and the rest none. To correct one, add its share code to the right design, or to `UNCLEAR_PILLS` when the photo doesn't show it.
- A pill's colour is what the lab wrote, otherwise what its name says ("Pink Louis Vuitton"), otherwise what `scripts/pill-tone.mjs` read from the photo (`src/lib/pill-colours.mjs` has the borders between the colours). A pill between two colours has both. Compared with 1,278 pills whose lab wrote a colour, that one is among the colours read from the photo for 84%; most others are neighbours, such as pink and red.
- The numbers and colours read from photos are in `data/live-samples/pill-index/looks.json`, made together with the photo index. Raise `LOOKS_VERSION` in `src/lib/pill-looks.mjs` when all photos must be read again.
- `/samples/pills/?like=<share code>` is for a pill without a known logo: it compares that sample's photo on the device (see Pill photo search) and only shows a match when the pressed-in logo fits too, not just the outline.
- A tile shows the share of the last year's results that contained only what these pills usually are, or of all results when fewer than three are that recent. The page itself opens on all time. Results where nothing was identified don't count.
- The strength is the average of the last two years, or of all results when fewer than three are that recent.

## Tested-sample statistics

**Samples > Stats** reads a dataset the server makes from the stored records, EUDA/TEDI's tables and the yearly reports. [docs/sample-statistics.md](docs/sample-statistics.md) describes its files, how it is updated and how sources are combined. The rest of this section is about the statistics on substance pages.

The site also builds a separate statistics projection from the stored records. Its source allowlist is intentionally independent from the live-feed source list and currently includes only the broad-coverage datasets from [Drug Lab France](https://druglab.fr/resultats/) and [Energy Control](https://energycontrol.org/analisis-de-sustancias/tabla-de-pastillas/). Warning-only sources remain available in the Samples feed but are explicitly ineligible for these summaries. The KYSNZ aggregate report source (`knowyourstuff`) and the individual Pill Library source (`knowyourstuff-pill-library`) remain separate; the Pill Library is Samples-only and its estimated-dose text is never projected into quantitative statistics. Add a source by opting it into `SAMPLE_STATISTICS_SOURCE_CONFIG` in `src/lib/sample-statistics.mjs` only after confirming that its dataset is complete enough for population-style summaries.

`npm run generate:sample-statistics` reads `data/live-samples/records.json` and writes `src/generated/sample-statistics.json`. A normal `npm run sync:samples` run regenerates that projection after persisted records are updated. The default window is one year from the newest eligible result; the UI also offers three months, six months, and all available data. Amount metrics use pill/tablet/capsule records with a reported mg-equivalent amount, while purity metrics use records with a reported percentage. Missing measurements are excluded.

Every card labels its figures as based on tested samples, not the overall drug market, and shows the sample count plus observed result-date range. The values describe the selected datasets and should not be interpreted as a representative estimate of all drugs in circulation.

The importer follows the publishers' own archive, API, and individual result pages. It retains the upstream URL and source identifier, translates source fields into the English UI, keeps source-provided sample images, and uses an exact ChEBI structure SVG (with the NCI renderer as a secondary fallback) only when a sample visual is unavailable. The KnowYourStuffNZ Pill Library importer uses each published Airtable record ID as its stable source identity, preserves sold-as and substances-found fields, pill weight, tags, and explicitly labelled estimated-dose text, and retains KYSNZ's caveat that testing establishes presence rather than purity or concentration. Drug Lab France illustration media is deliberately excluded; records with an identifiable substance receive a local structure asset, while records without one use the shared no-image placeholder. checkit! Vienna publishes PDF reports; `scripts/checkit-reports.mjs` reads them by text and picture position, so each result keeps its own claim and photos. A result that cannot be read with certainty is left out and named in the sync log. Its record date is the publication date. The reports only contain strong, unexpected or worrying results, so the source is excluded from statistics.

What a sample contained is read in one place, for new imports and for stored records alike: `src/lib/sample-record-format.mjs` corrects a record, `sample-headlines.mjs` makes German headlines English and `sample-reported-names.mjs` turns the publisher's text into substances, amounts and what it was sold as. The laboratory's own list always goes before the headline. Reading a record twice gives the same result, and the server rebuilds its corrected copy when one of these files changes.

## Local storage

The portable local dataset lives in:

- `data/live-samples/records.json` — normalized records and source metadata;
- `data/live-samples/sync-state.json` — per-source run statistics and recent failures;
- `data/live-samples/statistics/` — the dataset behind Samples > Stats, made from the records and `data/statistics/` after every sync;
- `public/live-samples/images/<source>/` — downloaded image copies addressed by deterministic paths.

The storage layer is filesystem-based for local development. On release, the same importer can run as a server-side job with `data/live-samples` on a persistent volume and the image directory on object storage/CDN; the UI reads the same local-key fields either way.

## Synchronization

Run the controlled importer from the site directory:

```text
npm run sync:samples
npm run sync:samples -- --source=druglab
npm run sync:samples -- --sources=saferparty,drugchecking-berlin
npm run sync:samples -- --source=knowyourstuff-pill-library
npm run sync:samples -- --full
npm run sync:samples -- --dry-run
npm run sync:samples -- --refresh-images
npm run sync:samples -- --repair-structures
```

After a source has been imported once, the default is incremental. Newest-first archives scan through a six-month overlap window, Energy Control requests only the overlapping month range, and records whose source IDs are already stored are skipped before detail enrichment, media import, or update checks. The first import and `--full` inspect the complete available history; `--refresh-images` is also an explicit request to revisit existing records. A database-backed deployment can replace the JSON implementation while keeping the importer and storage interface unchanged.

Each imported entry has a stable source identity where the publisher provides one, a deterministic content hash, first-seen and last-checked timestamps, original image URL(s), local image path(s), and an import state. Upserts are keyed by the equivalent of `UNIQUE(source, source_id)`. The importer writes records and sync state atomically, uses a sync lock, retries transient Windows/OneDrive rename errors, and retains a record with an explicit unavailable-media warning when both the source visual and structure fallback fail.

`--repair-structures` does not crawl the publishers. It retries only persisted records whose source visual was unavailable, resolving exact structure names through ChEBI and saving the resulting SVG locally. It is safe to run repeatedly and is useful after a temporary upstream image/API outage.

`--upgrade-structures` upgrades older persisted PubChem/NCI structure fallbacks to local ChEBI SVGs where an exact structure is available, reusing an existing local 500px PubChem asset when appropriate. The browser uses the compact `public/live-sample-dose-profiles.json` index for card dose classification, so it does not parse the full reference indexes while opening the sample feed.

Every run reports entries inspected, new/updated/unchanged records, downloaded images, structure fallbacks, and failures with source-entry context. The status endpoint exposes the same information:

```text
GET /api/live-samples/status
```

## Local API

Astro mounts `scripts/live-samples-gateway.mjs` at same-origin routes during development. The page can also point at a separate gateway with `PUBLIC_LIVE_SAMPLES_API_URL`; normal browsing always uses the persisted dataset:

```text
GET /api/live-samples?substance=MDMA&scope=all&limit=300&offset=0
```

Responses identify `storage: "local-persisted"`, include `total`, `offset`, and `nextOffset` for progressive loading, and expose local image paths to the client. Original source URLs remain in the record for attribution and verification. The Drug Lab detail route also reads the imported record rather than fetching the source page on demand.

The list also filters and sorts, so the page never has to load every sample: `forms` (`tablet,powder,other`), `tags`, `countries`, `from` and `to` (`2026-01-31`), `photos=1` and `sort` (`oldest` or `substance`). The answer then says `filtered: true`; without it (an older server) the page filters by itself. `view=index` returns one small row per sample instead, from which the page counts what each filter option gives. Both sides use `src/lib/sample-filters.mjs`.

The release server must run the gateway or an equivalent server endpoint and reverse-proxy the `/api/live-samples*` routes. A static-only deployment is not sufficient for the importer or persistent dataset.

## Release server layout

fracton.me installs new versions by itself, see [docs/website-updates.md](docs/website-updates.md). This is how to run it elsewhere.

The current implementation is filesystem-backed rather than SQL-backed. The simplest release deployment is therefore a small Node gateway with a persistent volume:

1. Build the Astro app with `npm run build:pwa` and deploy `dist/` to the web server or CDN.
2. Copy or sync `data/live-samples/` to a persistent server directory. It must survive deploys and restarts; do not keep it only inside an ephemeral container layer.
3. Keep `public/live-samples/images/` on persistent storage as well. It can remain a local mounted directory, or the storage adapter can map the same local keys to object storage/CDN URLs later.
4. Run `LIVE_SAMPLES_PORT=4323 node scripts/live-samples-gateway.mjs` as a long-running service, or use `npm run serve:pwa` for the local production PWA server. The built-in scheduler runs only when `LIVE_SAMPLES_AUTO_SYNC=1`. Its defaults are one minute after startup and every 24 hours thereafter. The same setting applies to Astro development. Set `LIVE_SAMPLES_SYNC_INTERVAL_HOURS` to change the interval. An external scheduler can also run `npm run sync:samples`. Both paths update the photo index and the statistics. The gateway needs `data/statistics/`, `src/lib/`, `scripts/` and `public/substance-search.json` from the same version, and makes the statistics itself when they are missing.
5. Reverse-proxy `/api/live-samples`, `/api/live-samples/*`, and `/live-samples/images/*` from the public domain to the gateway/storage. If the API is on another hostname, set `PUBLIC_LIVE_SAMPLES_API_URL` to that origin when building the frontend.

Capacitor packages intentionally omit `public/live-samples/`. Native WebViews
use the public server API instead; the gateway allows Capacitor's standard
`http://localhost` (Android) and `capacitor://localhost` (iOS) origins by
default. Add any custom native scheme or hostname through
`LIVE_SAMPLES_CORS_ORIGINS`.

The browser then requests, for example, `https://fracton.me/api/live-samples?...`; the gateway reads the server-side persisted copy, while the sync worker is the only process that contacts upstream sources. For a multi-instance release, move the records/state tables to PostgreSQL and the image keys to S3-compatible object storage, retaining the same source identity, hash, and local-key fields.
