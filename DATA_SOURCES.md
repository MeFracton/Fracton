# Data sources and licences

Fracton bundles third-party reference content so core information remains available offline. Each source retains its own attribution and licence terms. These sources do not endorse Fracton.

## Canonical reference dataset

The normalized PsychonautWiki, TripSit, and Subjective Effect Index snapshots are kept together in one generated source dataset:

- Canonical dataset: `fracton-site/src/generated/reference-data.json`
- Rebuild/migration command: `cd fracton-site && npm run build:reference`
- Source refresh scripts: `fracton-site/scripts/sync-psychonautwiki.mjs`, `sync-tripsit.mjs`, and `sync-effectindex.mjs`

Each sync updates only its own source section. The JSON files under `fracton-site/public/` are smaller browser/runtime projections generated from that canonical data; they are not a second source of truth. Generated substance-page shells and hand-authored MDX are separate presentation/content layers.

## PsychonautWiki

PsychonautWiki supplies normalized substance names, aliases, classes, dose ranges, timing, tolerance, categorized interaction names for the separate combinations system, and reagent text where those fields are available.

- Source: https://psychonautwiki.org/
- API: https://api.psychonautwiki.org/
- Licence: Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)
- Licence text: https://creativecommons.org/licenses/by-sa/4.0/
- Refresh script: `fracton-site/scripts/sync-psychonautwiki.mjs`
- Canonical section: `fracton-site/src/generated/reference-data.json` (`sources.psychonautwiki`)
- Bundled snapshot: `fracton-site/public/psychonautwiki-substances.json`
- Bundled interaction snapshot: `fracton-site/public/psychonautwiki-interactions.json`

Redistributions that include adapted PsychonautWiki content must preserve attribution and comply with the ShareAlike terms.

## Chemical structures

The substance pages bundle SMILES strings and basic identifiers resolved from PubChem. The browser uses `smiles-drawer` to render those strings as inline SVG on desktop; no structure images are downloaded or requested. Broad or multi-compound entries are left without a structure rather than being represented by a misleading single molecule.

- Resolver: `fracton-site/scripts/sync-chemical-structures.mjs`
- Sync command: `cd fracton-site && npm run sync:structures`
- Bundled SMILES: `fracton-site/src/generated/chemical-structures.json`
- Renderer: `smiles-drawer` (MIT)
- Source records: https://pubchem.ncbi.nlm.nih.gov/

## TripSit

TripSit supplies substance descriptions, aliases, categories, dose or timing fields where available, precautions, and the TripSit combination matrix.

- Source project: https://tripsit.me/
- Data repository: https://github.com/TripSit/drugs
- Terms recorded by the bundled snapshot: TripSit non-commercial attribution terms
- Refresh script: `fracton-site/scripts/sync-tripsit.mjs`
- Canonical section: `fracton-site/src/generated/reference-data.json` (`sources.tripsit`)
- Bundled snapshot: `fracton-site/public/tripsit-substances.json`
- Bundled combination snapshot: `fracton-site/public/tripsit-combinations.json`

TripSit material must remain attributed and must not be presented as endorsing Fracton. Confirm the current upstream terms before any commercial distribution because they are not represented here as a standard SPDX software licence.

## Subjective Effect Index / EffectIndex

Effect explainer pages, contributor information, and locally bundled media come from the Subjective Effect Index published through EffectIndex.

- Source: https://www.effectindex.com/
- Repository: https://github.com/josikinzz/EffectIndex2.0
- Licence: Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)
- Licence text: https://creativecommons.org/licenses/by-nc-sa/4.0/
- Refresh script: `fracton-site/scripts/sync-effectindex.mjs`
- Canonical section: `fracton-site/src/generated/reference-data.json` (`sources.effectindex`)
- Bundled snapshot: `fracton-site/public/effectindex-effects.json`
- Bundled media: `fracton-site/public/images/effectindex/`

Effect HTML is allowlist-sanitized during import and again during page generation. Rendered pages permit only locally bundled EffectIndex media.

## Public drug-checking samples

The Samples page is a separate public reference feed. It imports records from configured drug-checking services, keeps the original source/date/location and claimed-versus-detected fields where available, and serves locally cached images through the sample gateway.

- Source configuration and import logic: `fracton-site/scripts/live-samples-gateway.mjs`
- Sync command: `cd fracton-site && npm run sync:samples`
- Persisted import store: `fracton-site/data/live-samples/records.json`
- Sync state and run history: `fracton-site/data/live-samples/sync-state.json`
- Local image cache: `fracton-site/public/live-samples/images/`

These records describe published results and do not establish the contents of a user's own sample. The sample feed is not connected to the private journal and contains no journal entries.

Samples → Stats uses explicit source capabilities and separates individual tested results, selected warnings, and published aggregates. Source availability, overlap rules, report provenance, endpoint research and refresh instructions are documented in [the Samples statistics documentation](fracton-site/docs/sample-statistics.md). Get Your Drugs Tested and original-only DrugsData/EcstasyData records use the same canonical store as statistics-only imports, without images or feed cards. KnowYourStuffNZ annual figures remain separate report series. WEDINOS, EUDA/TEDI and Toronto import limitations are documented; listing an unavailable source does not imply it contributes records.

## Fracton-authored material

Fracton-authored material includes hand-authored substance prose, custom source citations, and application copy unless a page says otherwise. Combination ratings and pair guidance come only from the bundled TripSit and PsychonautWiki data. Fracton's own code and text are licensed under Apache-2.0 (see LICENSE and NOTICE). Data from the sources above keeps its own licence.

## Refresh and local overrides

Bundled snapshots ship with the static app. A successful in-app refresh writes the new PsychonautWiki or TripSit snapshot to IndexedDB and verifies the write before reporting success; it does not overwrite the bundled build data. Settings reports added, removed, updated, dose, timing, and TripSit combination changes, including an explicit no-changes result. **Use bundled data** removes the device-local snapshot and returns to the build-provided version. Older localStorage snapshots migrate automatically when read. A failed refresh leaves the existing readable snapshot available.

User-authored custom dose and timing values are stored separately from source snapshots and continue to take priority after a source refresh.

## In-app attribution

Substance, combination, and effect pages expose a `Sources & licences` row where applicable. The expanded view includes source links, licence wording, snapshot information, refresh time, and the statement that upstream projects do not endorse Fracton.
