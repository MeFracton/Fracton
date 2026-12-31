# Samples → Stats

The tab is a menu of four categories, always in the order of `src/lib/sample-stat-views.mjs`: **What's in it**, **Strength**, **Warnings** and **Tested samples**. It has the substance search, the location list and one Journal-style card per category with its key figure for the last year. Nothing else belongs on the tab: a subject lives in one place.

A card opens its category (`/samples/statistics/?view=…`), which holds everything about it: the graph, the key figures (also the one on the card), the sections from `src/lib/sample-insights.mjs`, all numbers in a table, and its sources. `SAMPLE_STAT_VIEWS[].sections` decides which section belongs to which category; each belongs to exactly one. Without a substance, What's in it shows all substances together, with what turns up next to (or instead of) each drug, and Strength shows the MDMA graph (different drugs have no shared average) above the lists for every substance. With a substance or source chosen, the same page narrows to it. `buildSampleCategory` works out a whole page; `src/scripts/sample-stat-sections.js` draws the sections: lists with more than six rows start with five and a "Show all" button (outcomes only from nine rows, because the most notable drugs come last), and on wide screens every section goes in the shortest of two columns. Every section names its source, period and number of samples.

## The dataset on the server

The numbers are not part of the app. The server makes them from what it has stored and serves them in small files, so new numbers need no new version of the app.

What they are made from:

| Input | Where | How it is updated |
| --- | --- | --- |
| Separate results and warnings | `data/live-samples/records.json` (server only) | `npm run sync:samples`, also on the server's own schedule; `npm run sync:sample-statistics:gydt` / `:drugsdata` for the statistics-only archives |
| EUDA/TEDI tables | `data/statistics/tedi.json` | Download the four CSV tables from the [TEDI source data page](https://www.euda.europa.eu/data/repository/drug-checking-data-trans-european-drugs-information-tedi-network-source-data_en) and run `npm run sync:euda-statistics -- --dir <folder>`. EUDA refuses scripted downloads. |
| Dutch yearly report (DIMS) | `data/statistics/dims.json` | By hand, from the report |
| Yearly reports with only totals (KnowYourStuffNZ) | `data/statistics/yearly-reports.json` | By hand |

`scripts/generate-sample-statistics.mjs` turns those into the dataset. It runs after every sample refresh and after a TEDI import; `node scripts/generate-sample-statistics.mjs --dataset` runs only this step, for example after editing the Dutch report. The gateway also starts it when the dataset is missing or has an older shape (`STATISTICS_FORMAT`), so a new deployment needs no extra step.

```
data/live-samples/statistics/
  current.json              the version in use
  <version>/
    overview.json           cards of the tab, sources, places, samples per place and half-year, the Dutch report
    categories/<view>.json  a category without a substance or place, every button worked out
    drugs/<key>.json        one substance: its rows in the tables, and the results and warnings that name it
    places/<country>.json   the tables of one country; places/tedi.json has every TEDI country
    services/<id>.json      all results of one service
```

A version is written completely before `current.json` points to it, and the version before it is kept. `/api/live-samples/statistics?file=drugs/mdma` serves a file (compressed, with an ETag, five minutes fresh); 404 means there are no results. `src/lib/sample-statistics-dataset.mjs` writes and reads the files, and `src/scripts/sample-statistics-store.js` loads them: every choice needs the overview and one file more, except **All laboratories**, which needs one per laboratory. What was opened before is kept in Cache Storage and still opens without a connection.

The tables (`detail`, `contents`, `activity`) name their columns. Results are encoded by `encodeSampleStatistics`. Adding a field is fine; raise `STATISTICS_FORMAT` only when older apps can no longer read a file, because they then say they need another version.

The statistics on substance pages (`src/generated/sample-statistics.json`) are separate and still part of the build.

## One result per substance

A graph or list never shows two services next to each other for the same thing. `standardiseStatistics` in `src/lib/sample-combined.mjs` makes one set of tables: TEDI's rows per city and half-year, plus rows of the same shape made from the results other services publish one by one. Those carry a `source`; only **Sources & details** names them.

No sample may count twice, and several services are TEDI members. Being a member does not say whether a service's numbers are in the tables, so the tables decide, per country and half-year:

- A service's results are added only where TEDI has nothing from its country in that half-year. Samples and outcomes are checked per country, strength per country and substance. Energy Control and Drug Lab France are both in TEDI (Spain, France), so they only fill gaps and the months after TEDI's last tables.
- Substances without a TEDI table (3-MMC, LSD, 2C-B, …) always come from the services themselves.
- Results from before TEDI's first half-year (2018 H2) are not added to its tables.
- Months TEDI has not published yet only have a few services. They are drawn lighter or open, with a note, and the last year is counted back from TEDI's last half-year so they cannot push it out.
- DrugsData is American and stopped publishing in 2024. It counts, and a note says so where it is a real part of the total.
- The Dutch report counts in the number of samples, in what people hand in and in what else was found, by its number of samples. Its **average strength is not averaged in**: it does not say how many samples were measured. It is a row in the list per country and a key figure instead.

`src/lib/sample-sources.mjs` is the shared capability registry. Capabilities describe the public dataset, not every service a laboratory offers.

- **Individual:** Drug Lab France, Energy Control's public pill archive (no "sold as", so it has no outcomes), Get Your Drugs Tested, original DrugsData/EcstasyData results.
- **Warning:** Saferparty/DIZ, Drugchecking Berlin, TripTalks Graz, checkit! Vienna and Trimbos Red Alert. They choose what they publish, so they count in **Warnings** and never in averages, rates or what else was in it.
- **Aggregate:** EUDA/TEDI and DIMS Netherlands.
- **Only totals:** KnowYourStuffNZ's seasons run from April to March and do not fit in half-years. They are listed under the sources as not counted.

Choosing a source or place in the list narrows everything to it: **All EUDA/TEDI locations** is only what TEDI reports, a service only its own results, a country or city every row from there.

Identity is `(datasetId, recordId)`, or the explicit upstream pair for a republication. Direct primary records win. Unresolved republications are excluded. DrugsData original-only imports are validated against their Data Source field so syndicated Saferparty/CheckIt/etc. records are not re-counted as new samples.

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

The yearly number of samples is split equally over `2025 H1` and `2025 H2`, so other years look lower; a note under the graph says why. Percentages of what was found are weighed by the sample mix times the number of samples, an estimate the page mentions. When DIMS itself is chosen, or is the only source for a substance, its figures are shown as reported and no line is drawn.

Do not use political EU membership as an overlap rule. TEDI is a European drug-checking network and future releases can include European countries outside the EU; the tables decide.

## Graphs and denominators

- EUDA/TEDI points are reporting semesters. `6 months` means the latest reported semester, `1 year` means the latest two reported semesters, and `All time` means all supplied semesters.
- `src/lib/sample-labels.mjs` turns the names laboratories write (spellings, brand names, doses, mixtures, "Not Specified") into substances once, before anything is counted. Vague names such as "dope" or "tusi" are never judged as right or wrong; "dope" only counts as something else for substances that are not opioids. City names that the tables spell two ways are joined in `decodeEudaLocations`.
- Statistics only read the user's substance colours. Looking at them never saves a colour.
- Activity uses submitted-sample counts. Changing city participation means these figures describe samples submitted to participating services, not total drug use or market share.
- Purity/tablet content uses TEDI's published city-level means weighted by the corresponding published measurement `n`. MDMA supports separate tablet-content and powder-purity modes. Fracton does not invent medians or individual distributions from aggregate means.
- The **Spread** mode uses the supplied Table 2 purity bands (`0.0% to 19.9%` through `80.0% to 100%`) and Table 3 MDMA tablet-content bands (`0.0 to 99.9 mg` through `300 to 1000 mg`). Each band is aggregated using its published `n.deciles` measurement denominator. Rounded band percentages are not reverse-engineered into counts. Location and timeframe filters apply to the same city/semester rows where available.
- `tedi.json` also keeps Table 2/3 service-setting fields and their `n.service` denominator. They are not part of the dataset until a page shows them.
- The additional **What else was in it** mode uses TEDI Table 4. It shows the percentage of submitted samples in which each other substance was identified; names for the same substance are joined and the drug itself is left out. A sample can contain several substances, so percentages can total more than 100%; this is intentionally rendered as a ranked frequency bar chart, not a pie/donut chart.
- Sold-as detail uses TEDI's published expected-substance percentages weighted by the eligible city-level denominator. Rounded percentages are never converted back into exact sample counts.
- The EUDA sold-as outcome columns are mutually exclusive. When a source row has `N.adulteration`, an empty outcome cell is treated as 0% for that row so the aggregate keeps one shared denominator instead of comparing three different subsets.
- Tooltips show the value, the number of samples and the number of places of a point.
- Rates need at least 20 samples and averages at least 5 measurements. For substances without a TEDI table the page picks months, quarters, half-years or years, whichever is the finest step with enough results. Outcomes and swaps from separate results use the last three years, measured strength the last twelve months, both counted back from the newest result of the service.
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

Existing `tests/sample-overview.test.mjs` covers source eligibility, denominators, thresholds, upstream deduplication, quantities, date filters, aggregate overlap and transport/storage preservation. `tests/sample-insights.test.mjs` covers substance names, the sections and cards, the overlap rule per country and half-year, one result per drug, warning-only services and minimum sample numbers. `tests/sample-stats-tab.test.mjs` checks that a page made from its few files equals one made from everything, the size and content of the files, how a new version is put in use, the four categories and shortened lists. `tests/sample-statistics-store.test.mjs` covers loading, names in links and offline copies, `tests/live-sample-gateway.test.mjs` the server route, `tests/dims-statistics.test.mjs` the Dutch report, and `tests/euda-tedi-projection.test.mjs` the TEDI tables.
