# SubstanceWiki Public API Pull Guide

Fracton integration notes and copyable commands for the public SubstanceWiki / Drug.Community API. Checked against OpenAPI 0.3.0 on 2026-09-29. The endpoint contract can change: fetch `openapi.json` and `data/manifest` before each sync rather than hard-coding the current release ID or counts.

## Entry points

- API base: `https://substance.wiki/api`
- Same API on the other host: `https://drug.community/api`
- Interactive docs: `https://substance.wiki/api/docs`
- Machine-readable OpenAPI: `https://substance.wiki/api/openapi.json`
- Public contract: read-only `GET` endpoints returning JSON; the OpenAPI document declares no authentication scheme.

In Windows PowerShell, call `curl.exe` explicitly. `curl` by itself may resolve to PowerShell's web-request alias.

## Basic PowerShell pulls

These write JSON responses to the current directory. Profile and chemistry names are URL-encoded by curl.

```powershell
$api = 'https://substance.wiki/api'

curl.exe --fail --silent --show-error "$api/openapi.json" --output '.\substancewiki-openapi.json'
curl.exe --fail --silent --show-error "$api/data/manifest" --output '.\substancewiki-manifest.json'

curl.exe --fail --silent --show-error --get --data-urlencode 'name=MDMA' `
  "$api/info" --output '.\substancewiki-mdma-profile.json'
curl.exe --fail --silent --show-error "$api/substance/MDMA" `
  --output '.\substancewiki-mdma-chemistry.json'

curl.exe --fail --silent --show-error "$api/data/bootstrap" --output '.\substancewiki-bootstrap.json'
curl.exe --fail --silent --show-error "$api/data/effects" --output '.\substancewiki-effects.json'
curl.exe --fail --silent --show-error "$api/data/combinations" --output '.\substancewiki-combinations.json'
```

`/data/effects` is large. For one effect's observations, use the paginated endpoint instead:

```powershell
curl.exe --fail --silent --show-error --get `
  --data-urlencode 'drug=lsd' --data-urlencode 'offset=0' --data-urlencode 'limit=25' `
  "$api/data/effects/open-eye-visuals/evidence" --output '.\substancewiki-lsd-open-eye-visuals-page-0.json'
```

For corpus-level associations, `effect_id` is optional and must be the ontology's UUIDv5 when supplied. Without it, the endpoint returns a page of all associations.

```powershell
curl.exe --fail --silent --show-error --get `
  --data-urlencode 'offset=0' --data-urlencode 'limit=100' `
  "$api/data/effect-associations" --output '.\substancewiki-effect-associations-page-0.json'
```

## Download and verify a pinned release

`data/manifest` includes `release.id` and a per-dataset relative URL, SHA-256, and byte count. Use these release URLs for reproducible snapshots. This PowerShell block downloads every dataset listed in the current release and verifies each file before use.

```powershell
$api = 'https://substance.wiki/api'
$manifest = Get-Content -LiteralPath '.\substancewiki-manifest.json' -Raw | ConvertFrom-Json
$releaseId = $manifest.release.id
$datasetNames = @(
  'bootstrap', 'effects', 'mentions', 'combinations',
  'intensity-spectra', 'global-search', 'subjective-effects-meta', 'effect-landscape'
)

foreach ($datasetName in $datasetNames) {
  $dataset = $manifest.release.datasets.PSObject.Properties[$datasetName].Value
  if (-not $dataset) { throw "Dataset '$datasetName' is absent from release $releaseId." }

  $target = ".\substancewiki-$datasetName.json"
  $url = "https://substance.wiki$($dataset.url)"
  curl.exe --fail --silent --show-error $url --output $target
  if ($LASTEXITCODE -ne 0) { throw "Download failed: $url" }

  $actualHash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($actualHash -ne $dataset.sha256.ToLowerInvariant()) {
    throw "SHA-256 mismatch for $target (release $releaseId)."
  }
  Write-Output "Verified $target ($($dataset.bytes) bytes)"
}
```

Available immutable dataset names: `bootstrap`, `effects`, `mentions`, `combinations`, `intensity-spectra`, `global-search`, `subjective-effects-meta`, `effect-landscape`. The current `bootstrap` is about 3.9 MB, `effects` about 17 MB, and `mentions` about 12.7 MB. Sizes change; read them from the manifest.

## Public endpoint inventory

All paths below are relative to `https://substance.wiki/api`. Every listed operation is `GET`.

| Path | What it returns / pull use |
|---|---|
| `/healthz` | Backend readiness. |
| `/info?name=MDMA` | One published drug profile by canonical name or unambiguous alias. |
| `/substance/MDMA` | Resolved chemical identity record: aliases, components, resolution status/confidence, identifiers, properties, and structure where available. |
| `/data/bootstrap` | Bulk profile snapshot plus effect and mention metadata. Current response top-level keys: `drugs`, `effectsMeta`, `mentionMeta`. |
| `/data/effects` | Effect ontology/index and substance-to-effect summaries. Current top-level keys include `ontology`, `drugEffects`, `effectsMeta`, `effectsIndex`, `legacyEffects`, and resolution metadata. Large response. |
| `/data/effect-landscape` | Ontology-level effect landscape and aggregate methodology. |
| `/data/effect-associations?effect_id={uuidv5}&offset=0&limit=100` | Paginated statistical co-reporting associations. `effect_id` is optional; `offset` defaults to 0 (max 1,000,000), `limit` defaults to 100 (max 500). |
| `/data/effects/{effectSlug}/evidence?drug={drugSlug}&model={model}&offset=0&limit=25` | Paginated underlying observations for an effect. `drug` and `model` are optional; `offset` max 10,000; `limit` defaults to 25 (max 50). |
| `/data/subjective-effects/meta` | Source, extraction, deduplication, and coverage metadata for the subjective-effect corpus. |
| `/graph/neighborhood/substance/{key}?limit=50` | One-hop graph neighborhood for a substance. `key` is the public substance slug; `limit` defaults to 50 (max 100). `entityType` is `substance` or `effect`. |
| `/graph/neighborhood/effect/{key}?limit=50` | One-hop graph neighborhood for an effect slug. |
| `/data/combinations` | Published combination/report records, with component identities and report/effect summaries. Absence from this collection does not mean a combination is safe. |
| `/data/intensity-spectra` | Published qualitative intensity spectra. |
| `/data/global-search` | Search index, including drug/effect entries, component aliases, and effect-label ambiguity metadata. |
| `/data/mentions` | Indexed drug and effect mentions. |
| `/data/manifest` | Publication metadata, source hashes, counts, and current immutable release information. |
| `/data/releases/{releaseId}/{dataset}` | One immutable dataset from a release. Get the valid `releaseId` and dataset names from `data/manifest`. |

Example graph pull:

```powershell
curl.exe --fail --silent --show-error "$api/graph/neighborhood/substance/lsd?limit=25" `
  --output '.\substancewiki-lsd-neighborhood.json'
```

## Fields useful to Fracton

### `/info?name=...` profile

Common response fields include `drug_name`, `alternative_names`, `categories`, `chemical_class`, `psychoactive_class`, `dosages`, `duration`, `duration_curves`, `half_life`, `tolerance`, `interactions`, `subjective_effects`, `addiction_potential`, `notes`, and `citations`.

- `dosages.routes_of_administration[]` contains `route`, `units`, `dose_ranges` (threshold/light/common/strong/heavy), and route notes. Dose range values may be text such as `75–125 mg`; parse conservatively and keep the original value.
- `duration_curves[]` contains a route/method and numeric `onset`, `peak`, `offset`, `after_effects`, and `total_duration` ranges with units and source reference.
- `interactions` groups named entries into `dangerous`, `unsafe`, and `caution` arrays. Preserve these source labels and notes; don't convert them into another source's rating scale automatically.
- `citations[]` commonly has `name` and `reference` URL fields.

Profiles are free-form at the API schema level, and individual fields can be absent. Treat fields as optional.

### `/data/effects`

`drugEffects[drugSlug].effects[]` commonly has an effect slug/name, domain, parent, report/count fields, source samples, a concept ID, and `doseSummary[]`. Inspect records before relying on a field name across all entries. The evidence endpoint provides paginated observations and total report/observation counts.

### `/data/combinations`

Combination records commonly include a slug/name, `components[]`, `reports`, `count`, `topEffects[]`, and `samples[]`. Use `reports` for the number of reports. `count` can count effect mentions, so label it accordingly if shown. Preserve the combination's exact component identities when matching to Fracton's canonical substance pages.

### `/data/manifest`

Useful fields include `schemaVersion`, `completedAt`, `counts`, `sources`, `release.id`, `release.generatedAt`, and `release.datasets[dataset].sha256/bytes/url`. Store the release ID and fetched time with any Fracton snapshot.

## Fracton handling notes

- Prefer pinned release snapshots for the offline bundle. Use focused profile/evidence endpoints for inspection or detail views.
- A compact Fracton projection can keep profile aliases and normalized route data, per-substance effect summaries, and pair report counts without bundling every large index or observation excerpt.
- Map records to Fracton pages with validated canonical identifiers and reviewed aliases. Do not create duplicate pages from a slug match alone, especially for mixtures and multi-component records.
- Keep empirical report counts separate from TripSit/PsychonautWiki interaction assessments. The API describes co-reporting as observational, not causality or prevalence; missing pairs and effects carry no safety implication.
- Retain the publication release ID, SHA-256, fetch date, attribution, and source links in generated output so the bundle can be traced back to its exact upstream data.

## Official references

- API docs: <https://substance.wiki/api/docs>
- OpenAPI JSON: <https://substance.wiki/api/openapi.json>
- Current manifest: <https://substance.wiki/api/data/manifest>
- Source site: <https://substance.wiki/>
