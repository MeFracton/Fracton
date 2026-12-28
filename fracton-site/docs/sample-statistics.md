# Samples → Stats

Stats extends the existing `data/live-samples/records.json` importer/store. The landing tab uses Journal-style cards; each opens a focused graph page with the shared substance search, central substance colours, shared segmented controls, ECharts runtime and press-and-hold tooltip handler. There is no introductory banner or landing-page filter wall. The four views are tested-sample activity, purity/tablet content, sold-as comparisons and selected warnings. There is no separate “Published totals” page.

## Refresh and production delivery

- `npm run sync:samples` refreshes the existing configured feeds.
- `npm run sync:sample-statistics:gydt` imports the public Get Your Drugs Tested archive.
- `npm run sync:sample-statistics:drugsdata` imports original DrugsData entries only.
- `npm run generate:sample-statistics` regenerates the substance-page statistics and offline Stats projection from the canonical store.
- `npm run sync:euda-statistics` refreshes both the overall and city-level EUDA/TEDI projections from the same four first-party CSV files.
- `npm run sync:euda-statistics -- --dir <folder>` builds the same projection from a local folder containing `tedi25-table-1.csv` through `tedi25-table-4.csv`.
- The DIMS Netherlands 2025 report is represented by the static, provenance-preserving `src/lib/dims-statistics.mjs` module. It is not fetched at runtime and does not depend on the warning feed.
- `npm run build:pwa` runs `ensure:euda-statistics` before building. Existing projections are reused only when both the overall and location files were generated together; incomplete or out-of-sync files are regenerated instead of silently accepted.
- Serve a production PWA build with `npm run serve:pwa -- --port 4321`. For a connected Android device, verify `adb reverse tcp:4321 tcp:4321` and actual HTTP access to `http://localhost:4321/sw.js` from the device.

New archive imports use the existing storage commit/lock, normalized evidence, content hashes and run history. Their original URLs and dataset/record identities remain attached. GYDT and DrugsData remain `statisticsOnly`; their images are not imported into the normal Samples feed. The browser never contacts upstream services to compute statistics.

The generated manifest `public/sample-overview.json` references dictionary-encoded pieces under `public/sample-statistics/`. These are offline transport projections, not another database. Data loads when Stats is opened, with bounded parallel requests.

`public/euda-tedi-stats.json` is the compact overall EUDA/TEDI projection. `public/euda-tedi-location-stats.json` is generated in the same run from the same four tables and preserves reporting-semester country/city rows for location filtering, purity/tablet-content, sold-as outcomes and detected-content frequencies. They are generated rather than hand-edited. Neither file manufactures individual sample rows or reverse-engineers exact counts from rounded percentages.

## Source roles and overlap

`src/lib/sample-sources.mjs` is the shared capability registry. Capabilities describe the public dataset, not every service a laboratory offers.

- **Individual:** Drug Lab France, Energy Control's public pill archive, Get Your Drugs Tested, original DrugsData/EcstasyData results.
- **Warning:** Saferparty/DIZ, Drugchecking Berlin, TripTalks Graz, checkit! Vienna and Trimbos Red Alert. These are selected publications and therefore do not contribute to general impurity, sold-as or market-like rates.
- **Aggregate:** EUDA/TEDI and DIMS Netherlands. These remain identifiable submitted-sample cohorts, with explicit source-only selectors; the default **All locations** view combines comparable source values into one displayed aggregate line.

Identity is `(datasetId, recordId)`, or the explicit upstream pair for a republication. Direct primary records win. Unresolved republications are excluded. DrugsData original-only imports are validated against their Data Source field so syndicated Saferparty/CheckIt/etc. records are not re-counted as new samples.

EUDA/TEDI is treated conservatively because it aggregates participating European drug-checking services. For the current interactive activity, purity/tablet-content and sold-as views, Fracton uses the TEDI aggregate cohort rather than pooling potentially overlapping European individual datasets into it. The selector defaults to **All locations**, with explicit choices for **All TEDI locations**, TEDI countries/cities and **DIMS Netherlands**. In the default All locations view, comparable TEDI and DIMS values are rendered as one aggregate line and the tooltip retains the source breakdown and method. Source-only selections remain separate. Unsupported substances use DIMS snapshots where the report has an explicit figure, otherwise eligible direct results remain a separate fallback. Selected warning statistics remain separate.

## DIMS Netherlands (2025)

The source is `TRI-41-034_Jaarbericht-DIMS-2025-1.pdf`, supplied with permission from DIMS/Trimbos. The report describes 17,259 visitors and 17,585 submitted samples at Dutch DIMS test locations. Its sample-mix shares are kept as reported (48% ecstasy tablets, 12% MDMA powder, 10% 3-MMC, 6% cocaine, 5% speed, 5% 2C-B, 3% ketamine, 2% GHB, 1% LSD and 8% other); counts are not reconstructed from those rounded percentages.

The report states that content/concentration values use the base form. Fracton retains each original value and basis and derives a comparison value only for the following quantitative measurements:

| Measurement | Original DIMS value/basis | Derived comparison basis | Factor |
| --- | --- | --- | --- |
| MDMA tablet content | 155 mg/tablet, MDMA base | anhydrous MDMA·HCl equivalent | ×1.188661 |
| Cocaine purity | 76%, cocaine base | anhydrous cocaine·HCl equivalent | ×1.120181 |
| Amphetamine purity | 49%, amphetamine base | anhydrous amphetamine sulfate equivalent (2:1) | ×1.362665 |
| Ketamine purity | 80%, ketamine base | anhydrous ketamine·HCl equivalent | ×1.153361 |

The converted display values are derived, not DIMS-published values. Source details and tooltips expose the original value, basis and factor. LSD (86 µg/blotter), 2C-B (12 mg/tablet) and GHB (465 mg/ml) remain on their reported parent/base or concentration basis; no arbitrary salt conversion is applied. Conversions are never applied to sample shares, sold-as rates, detection frequencies or contamination percentages. Caffeine is not converted.

Other explicitly numeric DIMS findings are available as compact source snapshots: MDMA tablets average 155 mg with 24% in the stated 176–210 mg band and 6% above 210 mg; 3-MMC sold-as samples were about 3% 3-MMC, 76% 2-MMC and 5% NEP; 7% of cocaine samples contained procaine, 3% levamisole and 18% cutting agents; 10% of 2C-B samples had additional contamination; and 6% of LSD samples contained no LSD. Approximate wording is retained. Chart-only historical values and unlabelled bars are omitted.

Where the units and measure are comparable, the default All locations detail graph shows one `EUDA/TEDI + DIMS aggregate` series. Activity counts are added by source. Content, purity and concentration values use the published TEDI measurement weighting; because the DIMS report does not provide a comparable measurement denominator, a combined point containing both sources uses an equal-source mean and says so in the method text and tooltip. DIMS publishes a yearly report, not semester or quarter observations. To place its annual figure on the TEDI timeline, the same annual value is allocated to both `2025 H1` and `2025 H2`; count values are split equally between those two positions. Hover text explicitly marks this as an equal-half annual allocation. The **All TEDI locations** and **DIMS Netherlands** choices keep each source on its own.

Do not use political EU membership as an overlap rule. TEDI is a European drug-checking network and future releases can include European countries outside the EU. Truly non-European datasets such as Canadian or New Zealand services can be considered later as separate cohorts, provided their denominators and methodology remain explicit and they are not presented as part of TEDI.

## Graphs and denominators

- EUDA/TEDI points are reporting semesters. `6 months` means the latest reported semester, `1 year` means the latest two reported semesters, and `All time` means all supplied semesters.
- The location/source selector defaults to `All locations`. Users can select all aggregate sources, all TEDI locations, a TEDI country, an individual reported TEDI city, or DIMS Netherlands. Source scopes are explicit so a DIMS-only or TEDI-only view cannot be mistaken for a geographic filter.
- Activity uses TEDI submitted-sample counts in TEDI-only and geographic views; the default All locations line adds the DIMS submitted-sample count. Changing city participation means these figures describe samples submitted to participating services, not total drug use or market share.
- Purity/tablet content uses TEDI's published city-level means weighted by the corresponding published measurement `n`. MDMA supports separate tablet-content and powder-purity modes. Fracton does not invent medians or individual distributions from aggregate means.
- The **Distribution** mode uses the supplied Table 2 purity bands (`0.0% to 19.9%` through `80.0% to 100%`) and Table 3 MDMA tablet-content bands (`0.0 to 99.9 mg` through `300 to 1000 mg`). Each band is aggregated using its published `n.deciles` measurement denominator. Rounded band percentages are not reverse-engineered into counts. Location and timeframe filters apply to the same city/semester rows where available.
- The generated TEDI projection also preserves Table 2/3 service-setting fields and their `n.service` denominator. They are retained for future analysis but are not exposed as extra controls until they add clear user value.
- The additional **Detected contents** mode uses TEDI Table 4. It shows the percentage of submitted samples in which each substance was identified. A sample can contain several substances, so percentages can total more than 100%; this is intentionally rendered as a ranked frequency bar chart, not a pie/donut chart.
- Sold-as detail uses TEDI's published expected-substance percentages weighted by the eligible city-level denominator. Rounded percentages are never converted back into exact sample counts.
- The EUDA sold-as outcome columns are mutually exclusive. When a source row has `N.adulteration`, an empty outcome cell is treated as 0% for that row so the aggregate keeps one shared denominator instead of comparing three different subsets.
- Tooltips expose point values and denominators, and location-backed points show the number of reporting locations where relevant. DIMS points include an explicit notice that they come from a yearly report, are not real semester/quarter data, and are allocated equally to H1/H2 only for timeline comparison.
- DIMS annual snapshots disclose their own submitted-sample/visitor cohort and report-specific denominators. The default aggregate line preserves those source denominators and does not merge DIMS into direct-result denominators; source-only selections remain available for reading each cohort independently.
- TEDI values are labelled **reported purity/content** because the public TEDI schema does not define one universal base-versus-salt convention. DIMS-derived values carry an explicit converted-equivalent label and retain their original base-form value.
- Warnings remain selected-publication counts/trends only. They must never be interpreted as the prevalence of a substance, impurity or mis-selling outcome in the general tested population.

## Supplied EUDA/TEDI bundle

The project owner supplied the four source CSV tables on 10 September 2026 after the automated environment could not reliably retrieve the bundle itself:

- `tedi25-table-1.csv` — city/semester totals, mean purity/content and sample counts by major sold-as category.
- `tedi25-table-2.csv` — detailed purity, adulteration and service-setting data for supported categories except MDMA tablets.
- `tedi25-table-3.csv` — MDMA tablet-content distributions and sold-as outcomes.
- `tedi25-table-4.csv` — identified-substance frequencies by sold-as category.

The generator consumes the structured fields directly and validates that activity, detailed measurement/outcome rows, detected-content rows and both distribution-band sets are present before accepting a projection. The current projection is version 3. Table 4 keeps semester/location-level detected-substance data; its denominator is the submitted-sample total for the corresponding city and sold-as cohort, and a sample may contribute multiple identified substances.

## Other researched sources

- **WEDINOS:** useful individual identification/misrepresentation data when a stable import route is available.
- **Get Your Drugs Tested:** sold-as/detected/date/location/test-strip data; currently statistics-only. FTIR estimates are not treated as quantitative purity.
- **DrugsData/EcstasyData:** useful historical original records, with syndicated upstream records excluded to prevent duplication.
- **Toronto Drug Checking Service / KnowYourStuffNZ:** useful non-TEDI aggregate or individual cohorts for a later expansion. Keep these geographically and methodologically separate rather than silently pooling them into European TEDI values. The KnowYourStuffNZ Pill Library is intentionally a Samples-only individual feed; its published dose estimates are not quantitative statistics.

## Validation coverage

Existing `tests/sample-overview.test.mjs` covers source eligibility, denominators, thresholds, upstream deduplication, quantities, date filters, aggregate overlap and transport/storage preservation. `tests/dims-statistics.test.mjs` covers DIMS provenance, original/derived values, factors and report denominators. `tests/euda-tedi-projection.test.mjs` covers projection v3, Table 2/3 bands, service fields and `n.deciles` weighting. `tests/euda-tedi-display.test.mjs` covers the combined All locations line, equal-half annual alignment, location scopes and state-mode availability. The EUDA renderer keeps the warning cohort separate and relies only on structured aggregate rows for TEDI-backed views.
