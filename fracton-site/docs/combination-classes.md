# Combination class review

The review covers all 776 catalog records, all 31 [TripSit matrix keys](../public/tripsit-combinations.json), embedded records and the explicit targets in the [PsychonautWiki snapshot](../public/psychonautwiki-interactions.json) (PW). Both source snapshots are dated December 16, 2026. The baseline is the local engine immediately after the [amphetamine review](combination-review.md). The [reviewed identifiers](../src/lib/combinations/classes.ts) control combination matching only. Browse tags, substance pages, raw source records and the Unrated wording are unchanged.

## What changed in the app

The tables below cover 312 distinct records. They include 78 retained mappings, 148 existing mappings restricted to warnings, 15 new assignments, 9 removals including one picker correction, 4 exclusions for insufficient evidence, 41 additional PW-only members and 17 direct entries. The remaining 464 catalog records have no class assignment in either version. Some have their own PW article and can still supply a warning.

The shorthand for reviewing the former TripSit assignments is below. These lists concern class membership only.

- **Remove** 25B-NBOH, 25C-NBOH, 25E-NBOH, 25I-NBOH, 25CN-NBOH, C30-NBOMe, 2C-B-FLY, Tramadol.
- **Withhold pending evidence** 25I-NBF, 25I-NBMD, 2C-B-AN, Aceburic acid.

- The engine now resolves a single reviewed TripSit class or formulation per identity. It no longer assigns ratings just because a new record has an opioid or benzodiazepine tag or a familiar chemical suffix. Direct matrix and embedded entries still take priority. The separate PW lookup reads only targets explicitly listed by a source article. A class match never imports that article’s unrelated interactions into another substance.
- **KEEP** permits the existing source classification, subject to the pair exceptions below. **LIMIT** retains warnings but withholds borrowed TripSit statuses beginning with “Low Risk.” **ADD** is a new limited assignment. **REMOVE** drops an incorrect category. **UNSURE** withholds a class where transfer lacks support. **PW only** means that the group is used only when an article names it. A drug can also have direct ratings. This conservative policy is a Fracton decision. Neither source defines these review buckets.
- Limited mappings preserve applicable Caution, Unsafe, Dangerous and Unknown records. The review does not promote any warning to another severity. Two substances in the same class do not automatically get a rating. Missing information can leave a pair unrated even where the pharmacology suggests a serious hazard.
- A named PW pair wins over a general statement in the same article. If the opposite article gives a stronger class warning, the detail page and badges show both scopes. The journal includes the stronger warning in the severity calculation. Eleven pairs do this, including MDMA with 25I-NBOMe. For equally severe PW class matches, a specific family such as Opioids takes precedence over Depressants. When both sources use a class, the mapping names both sources.
- A common name alone no longer makes a substance appear in the combination picker. Salvinorin A and MDA share “Sally.” Only MDA has applicable records. “Mushrooms” now also resolves to PW’s psilocybin mushroom record. The singular PW target “SSRI” resolves to the same reviewed members as “SSRIs.”

## Measured effects in this snapshot

| Check | Result |
|---|---:|
| Unordered pairs tested in both orders | 300,700 |
| Pairs with a changed source status or additional warning | 26,074 |
| Pairs with at least one rating, before → after | 25,778 → 22,783 |
| Newly rated pairs | 9,566 |
| Previously rated pairs now unrated | 12,561 |
| Previously rated pairs whose highest severity increased | 47 |
| Previously matched direct ratings lost | 0 |
| Selection-order discrepancies in rating or scope | 0 |
| Picker entries, before → after | 378 → 418 |

Of the 12,561 pairs now unrated, 11,779 had Low Risk as their highest rating, 527 had Caution or equivalent, 79 had Unsafe and 176 had Dangerous. The 255 lost Unsafe or Dangerous ratings all came from extending a class to a different or poorly characterized drug. This is a material coverage loss. It does not show decreased pharmacological risk.

| Substance losing a borrowed high-severity warning | Pairs | Why the class was withheld |
|---|---:|---|
| Aceburic acid | 151 | GHB ester hydrolysis is plausible. Human conversion, exposure and timing remain uncertain in the [available evidence summary](https://substance.wiki/drug/aceburic-acid). Prioritize combinations with alcohol, opioids and sedatives for better evidence. |
| 25C-NBOH and 25I-NBOH | 11 each | PW explicitly separates NBOH and NBOMe. Retain the five NBOHs as PW 25x-NBOH targets only. [A human poisoning series](https://pubmed.ncbi.nlm.nih.gov/35343858/) supports concern about serious toxicity. |
| 25B-NBOH, 25E-NBOH and 25CN-NBOH | 13 each | Same distinction. The earlier borrowed warnings included cocaine, amphetamines and DXM. |
| 25I-NBF and 25I-NBMD | 13 each | Different benzyl substitutions. Related receptor activity does not validate the entire NBOMe row. |
| C30-NBOMe | 13 | TripSit’s [profile](../public/tripsit-profiles.json) marks it inactive. The suffix alone assigned a potent hallucinogen rating. |
| 2C-B-FLY | 1 | The rigidified ring system differs from ordinary 2C compounds. Its own PW lithium and tramadol warnings remain. |
| 2C-B-AN | 3 | A [proposed 2C-B precursor](https://pubmed.ncbi.nlm.nih.gov/31943218/) lacks sufficient interaction evidence for its own exposure profile. |

## High-priority findings and evidence

### Opioids, benzodiazepines and respiratory depression

[The FDA warning](https://www.fda.gov/drugs/food-and-drug-administration-overdose-prevention-framework/new-safety-measures-announced-opioid-analgesics-prescription-opioid-cough-products-and) supports retaining opioid warnings with benzodiazepines and alcohol. [Gabapentinoids with opioids](https://www.fda.gov/safety/medical-product-safety-information/neurontin-gralise-horizant-gabapentin-and-lyrica-lyrica-cr-pregabalin-drug-safety-communication) and [Z-drugs with opioids](https://pubmed.ncbi.nlm.nih.gov/33900810/) also warrant concern. A study showing risk cannot create a missing source record. Gabapentin with a reviewed opioid now resolves through PW’s explicit Opioids target. Z-drugs do not inherit TripSit’s benzodiazepine row.

The [WHO review of etazene](https://cdn.who.int/media/docs/default-source/controlled-substances/45th-ecdd/45th-ecdd-annex1-summary-assessments.pdf#page=2) supports adding the previously untagged etodesnitazene. Evidence varies among [fentanyl analogues](https://pubmed.ncbi.nlm.nih.gov/36454497/), [non-fentanyl opioids](https://pubmed.ncbi.nlm.nih.gov/32734307/), [nitazenes](https://pubmed.ncbi.nlm.nih.gov/42509124/) and [U-series compounds](https://pubmed.ncbi.nlm.nih.gov/35142070/). U-51754 has prominent κ activity in vitro. [DPP-26 appears in the INCB opioid list](https://www.incb.org/incb/uploads/documents/Global_Projects_OPIOIDS/INCB.GRIDS.OPIOIDS.NoFOs_list.pdf#page=14), but clinical pair data are scarce. Retaining warnings for these drugs is a class inference. No equal potency, metabolism or respiratory effect is assumed.

The nine missed benzodiazepines have evidence of benzodiazepine action or active metabolites. See [adinazolam](https://pubmed.ncbi.nlm.nih.gov/6148400/), [cinolazepam](https://pubmed.ncbi.nlm.nih.gov/2889679/), [cloxazolam and oxazolam](https://pubmed.ncbi.nlm.nih.gov/2857046/), [ketazolam](https://pubmed.ncbi.nlm.nih.gov/6108335/), [loprazolam](https://pubmed.ncbi.nlm.nih.gov/6132929/), [metaclazepam](https://pubmed.ncbi.nlm.nih.gov/2900514/), [mexazolam](https://pubmed.ncbi.nlm.nih.gov/36097257/) and [ethyl loflazepate, listed as Ronlax](https://pubmed.ncbi.nlm.nih.gov/4042078/). I restricted the new assignments and [less-studied designer benzodiazepines](https://pubmed.ncbi.nlm.nih.gov/36750450/) to warnings. [Etizolam](https://pubmed.ncbi.nlm.nih.gov/32243020/) has functional benzodiazepine-site evidence despite its different scaffold.

### Serotonin toxicity, hypertensive crises and drug clearance

- **Tramadol** has its own TripSit row. The additional opioid fallback could substitute an inappropriate generic estimate when a specific cell was absent. Its named row and PW Opioids membership remain.
- **Methadone, fentanyl, pethidine, tapentadol and related drugs** keep opioid warnings without generic Low Risk claims for SSRIs or MDMA. [Medsafe distinguishes risks by opioid](https://www.medsafe.govt.nz/profs/PUArticles/September2022/Opioids-and-serotonergic%20medicines-risk-of-serotonin-syndrome.html). [Transporter studies](https://pubmed.ncbi.nlm.nih.gov/29210063/) and the [pethidine](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=792fefda-6cc4-4709-b902-fd9787fc310a) and [tapentadol](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=863f3fd3-1e8d-41b0-855f-8f9a29237cda) labels support particular concern with MAOIs. PW’s Dangerous warning is shown first when TripSit reports Caution.
- **Vilazodone** inhibits serotonin reuptake and partially agonizes 5-HT1A receptors. Its [label](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=061efdcc-40ea-4647-8cc8-01cd1ccca68b) supports SSRI warnings with MAOIs. **Lithium with SSRIs** loses its generic Low Risk estimate because [sertraline labeling](https://www.dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=fd8a815e-88b7-4bef-9e32-6dbc735711a3&type=display) flags serotonin syndrome. This does not imply a universal contraindication.
- **Fluvoxamine** can reduce clearance of [caffeine](https://pubmed.ncbi.nlm.nih.gov/16236038/) and [oxidatively metabolized benzodiazepines](https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=d492230c-f56a-4759-ba86-7090b9f44063). The specific exceptions cover caffeine, alprazolam, diazepam, midazolam and triazolam. [Fluoxetine](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=4b8fcce1-abfc-4631-9975-9d66e178dab6) has corresponding exceptions for alprazolam and diazepam. Only low class estimates are withheld. These are not new clinical warnings in the app.
- **Changa** now uses MAOI warnings because the [TripSit profile](../public/tripsit-profiles.json) describes a DMT blend containing MAO-inhibiting plants. The result assumes that composition. **Ayahuasca** has [variable exposure to reversible MAO-A inhibitors](https://pubmed.ncbi.nlm.nih.gov/41788629/). **Selegiline** has [dose-dependent selectivity](https://dailymed.nlm.nih.gov/dailymed/getFile.cfm?name=380d7717-2a79-42f3-a712-efe5e7696ba0&setid=380d7717-2a79-42f3-a712-efe5e7696ba0#page=4). None of these three receives generic low ratings. MAOIs with 5-MeO-DMT remain a priority given [reported toxicity](https://pubmed.ncbi.nlm.nih.gov/15214625/).
- **Serotonin releasers** are selected PW targets only. Evidence includes [MDMA and MDA](https://pubmed.ncbi.nlm.nih.gov/1829838/), [mephedrone and methylone](https://pubmed.ncbi.nlm.nih.gov/22169943/), [5-APB and 6-APB](https://pubmed.ncbi.nlm.nih.gov/32875347/), [5-MAPB](https://pubmed.ncbi.nlm.nih.gov/27193726/), [fenfluramine](https://pubmed.ncbi.nlm.nih.gov/9225308/), [PMA, PMMA and 4-MTA](https://pubmed.ncbi.nlm.nih.gov/24862256/), [5-IT](https://pubmed.ncbi.nlm.nih.gov/26362361/), [5-MeO-αMT](https://pubmed.ncbi.nlm.nih.gov/17223101/) and the studies cited in the [earlier review](combination-review.md). Preclinical results support a mechanism, not the clinical severity of a pair. 4-MTA and 5-IT do not inherit an entire MAOI row on the strength of laboratory data. This leaves gaps such as 4-MTA with individual SSRIs.

### Psychedelics, dissociatives and formulations

- [NBOMes](https://pubmed.ncbi.nlm.nih.gov/28097528/) and NBOHs now resolve separately. [2C and FLY studies](https://pubmed.ncbi.nlm.nih.gov/30188017/) do not establish clinical MAO inhibition for every member. The 2C-T, DOx, NBOMe and 5-MeO families retain specific class warnings without extrapolating low ratings. [5-MeO-DiPT](https://pubmed.ncbi.nlm.nih.gov/17382495/) illustrates why individual transporter effects can matter.
- [Esketamine](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=d81a6a79-a74a-44b7-822c-0dfa3036eaed) is the S enantiomer of ketamine. Sedation and blood pressure concerns support limited ketamine warnings. This does not extend to other arylcyclohexylamines. [Psilocin](https://pubmed.ncbi.nlm.nih.gov/39257234/) is the active metabolite of psilocybin, supporting limited mushroom warnings. Amanita species remain separate.
- [GBL and 1,4-butanediol](https://pubmed.ncbi.nlm.nih.gov/25843781/) have evidence of GHB conversion. The latter gets warnings only because of different metabolism. DXM polistirex retains the DXM mapping, Marinol retains THC and crack retains cocaine. None of these mappings asserts equal time courses.

## Scope of the review

The following inventory records each class assignment, removed assignment and source-only identity. “Before” and “After” show the TripSit lookup, including first-generation antihistamines, for which the current matrix has no row. The PW column lists permitted incoming class targets. A match still requires a source article explicitly naming that class. A dash means no assignment in that column. The reasons use family-level evidence unless a compound-specific finding is given above.

The catalog has no reviewed SNRI or tricyclic antidepressant members. Named rules remain for future exact identifiers. Tianeptine is not assigned the general tricyclic interaction profile. Broad PW terms such as Stimulants, Dissociatives, Psychedelics and Deliriants remain unmatched rather than applying a new blanket rule. Other unresolved targets include grapefruit, hormonal birth control, ritonavir, protease inhibitors, ALDH2 inhibitors, hepatotoxic drugs and CYP2C19 substrates. These require additional catalog entries or a different level of medication detail. The review does not validate the accuracy of templated source statements, establish dosages or model individual metabolism.

### GHB/GBL (4)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| 1,4-Butanediol | LIMIT | GHB/GBL | GHB/GBL | Depressants | GHB precursor with distinct metabolism. |
| GBL | KEEP | GHB/GBL | GHB/GBL | Depressants | Rapid conversion to GHB supports the shared row. |
| GHB | KEEP | GHB/GBL | GHB/GBL | Depressants | GHB is a named member of the combined source row. |
| Aceburic acid | UNSURE | GHB/GBL | — | — | GHB release in humans is insufficiently characterized. |

### NBOMes (24)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| 25B-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25C-NBOH | REMOVE | NBOMes | — | 25x-NBOH | Hydroxybenzyl compound with its own PW target. |
| 25C-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25D-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25E-NBOH | REMOVE | NBOMes | — | 25x-NBOH | Hydroxybenzyl compound with its own PW target. |
| 25I-NBOH | REMOVE | NBOMes | — | 25x-NBOH | Hydroxybenzyl compound with its own PW target. |
| 25I-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25N-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25B-NBOH | REMOVE | NBOMes | — | 25x-NBOH | Hydroxybenzyl compound with its own PW target. |
| 25E-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25G-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25H-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25I-NBF | UNSURE | NBOMes | — | — | Fluorobenzyl analogue, distinct from NBOMe. |
| 25I-NBMD | UNSURE | NBOMes | — | — | Methylenedioxybenzyl analogue, distinct from NBOMe. |
| 25iP-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25P-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25T-2-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 25T-4-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 2C-B-FLY-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| C30-NBOMe | REMOVE | NBOMes | — | — | Source marks this entry inactive. |
| 25CN-NBOH | REMOVE | NBOMes | — | 25x-NBOH | Hydroxybenzyl compound with its own PW target. |
| 25T-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 2C-T-4-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |
| 2C-T-7-NBOMe | LIMIT | NBOMes | NBOMes | 25x-NBOMe | N-methoxybenzyl phenethylamine. Toxicity inferred at family level. |

### 2C-x (14)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| 2C-B | KEEP | 2C-x | 2C-x | 2C-x | Classic 2C psychedelic phenethylamine. |
| 2C-B-FLY | REMOVE | 2C-x | — | — | Rigidified FLY analogue. PW still lists lithium and tramadol. |
| 2C-C | KEEP | 2C-x | 2C-x | 2C-x | Classic 2C psychedelic phenethylamine. |
| 2C-D | KEEP | 2C-x | 2C-x | 2C-x | Classic 2C psychedelic phenethylamine. |
| 2C-E | KEEP | 2C-x | 2C-x | 2C-x | Classic 2C psychedelic phenethylamine. |
| 2C-I | KEEP | 2C-x | 2C-x | 2C-x | Classic 2C psychedelic phenethylamine. |
| 2C-P | KEEP | 2C-x | 2C-x | 2C-x | Classic 2C psychedelic phenethylamine. |
| 2C-B-AN | UNSURE | 2C-x | — | — | Proposed prodrug, clinical equivalence uncertain. |
| 2C-G | LIMIT | 2C-x | 2C-x | 2C-x | Less-studied 2C phenethylamine. Family inference only. |
| 2C-G-5 | LIMIT | 2C-x | 2C-x | 2C-x | Less-studied 2C phenethylamine. Family inference only. |
| 2C-IP | LIMIT | 2C-x | 2C-x | 2C-x | Less-studied 2C phenethylamine. Family inference only. |
| 2C-N | LIMIT | 2C-x | 2C-x | 2C-x | Less-studied 2C phenethylamine. Family inference only. |
| 2C-EF | LIMIT | 2C-x | 2C-x | 2C-x | Less-studied 2C phenethylamine. Family inference only. |
| 2C-F (2,5-dimethoxy-4-fluorophenethylamine) | LIMIT | 2C-x | 2C-x | 2C-x | Less-studied 2C phenethylamine. Family inference only. |

### 2C-T-x (5)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| 2C-T | LIMIT | 2C-T-x | 2C-T-x | 2C-T-x | Thio-substituted 2C. Use the specific family only. |
| 2C-T-2 | LIMIT | 2C-T-x | 2C-T-x | 2C-T-x | Thio-substituted 2C. Use the specific family only. |
| 2C-T-21 | LIMIT | 2C-T-x | 2C-T-x | 2C-T-x | Thio-substituted 2C. Use the specific family only. |
| 2C-T-7 | LIMIT | 2C-T-x | 2C-T-x | 2C-T-x | Thio-substituted 2C. Use the specific family only. |
| 2C-T-4 | LIMIT | 2C-T-x | 2C-T-x | 2C-T-x | Thio-substituted 2C. Use the specific family only. |

### Additional PW targets (46)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| 4-FA | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| 4-FMA | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| 5-APB | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| 5-MAPB | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| 6-APB | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| Alcohol | DIRECT | Alcohol | Alcohol | Depressants | CNS depression supports explicit PW targets only. |
| Baclofen | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| Carisoprodol | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| Eszopiclone | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| F-Phenibut | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| Gabapentin | PW only | — | — | Depressants | CNS depressant, PW names opioids explicitly. |
| MDA | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| MDMA | DIRECT | MDMA | MDMA | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| Mephedrone | DIRECT | Mephedrone | Mephedrone | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| Methaqualone | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| Methylone | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| Mirtazapine | PW only | — | — | Antidepressants | Antidepressant with no generic SSRI substitution. |
| Pentobarbital | PW only | — | — | Barbiturates, Depressants | Barbiturate CNS depression, no benzodiazepine substitution. |
| Phenibut | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| Phenobarbital | PW only | — | — | Barbiturates, Depressants | Sedative barbiturate, outside the benzodiazepine family. |
| PMA | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| PMMA | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| Pregabalin | DIRECT | Pregabalin | Pregabalin | Depressants | Own TripSit row plus CNS depressant effects. |
| Secobarbital | PW only | — | — | Barbiturates, Depressants | Barbiturate CNS depression, no benzodiazepine substitution. |
| Zolpidem | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| Zopiclone | PW only | — | — | Depressants | CNS depression supports explicit PW targets only. |
| ΑMT | DIRECT | aMT | aMT | Serotonin releasers | α-Methyltryptamine, named aMT row and serotonin release. |
| 4-CMC | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| 4-EMC | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| 4-MEC | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| 4-MTA | PW only | — | — | Serotonin releasers | Serotonin release and experimental MAO-A inhibition. |
| 5-IT | PW only | — | — | Serotonin releasers | Monoamine release and [in vitro MAO inhibition](https://pubmed.ncbi.nlm.nih.gov/24115740/). |
| 5-MeO-αMT | PW only | — | — | Serotonin releasers | Monoamine release in vitro. Do not equate to 5-MeO-DMT. |
| Allobarbital | PW only | — | — | Barbiturates, Depressants | Barbiturate CNS depression, no benzodiazepine substitution. |
| Amobarbital | PW only | — | — | Barbiturates, Depressants | Barbiturate CNS depression, no benzodiazepine substitution. |
| Barbital | PW only | — | — | Barbiturates, Depressants | Barbiturate CNS depression, no benzodiazepine substitution. |
| Bupropion | PW only | — | — | Antidepressants | Antidepressant with no generic SSRI substitution. |
| Chloral hydrate | PW only | — | — | Depressants | Chloral hydrate is a sedative hypnotic. |
| Hexobarbital | PW only | — | — | Barbiturates, Depressants | Barbiturate CNS depression, no benzodiazepine substitution. |
| Methedrone | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| Sonata | PW only | — | — | Depressants | Zaleplon is a nonbenzodiazepine hypnotic. |
| Thiopental | PW only | — | — | Barbiturates, Depressants | Barbiturate CNS depression, no benzodiazepine substitution. |
| Trazodone | PW only | — | — | Antidepressants | Antidepressant with no generic SSRI substitution. |
| 4-Chloroamphetamine (4-CA, PCA) | PW only | — | — | Serotonin releasers | Experimental evidence of serotonin release. No generic stimulant assignment. |
| Fenfluramine | PW only | — | — | Serotonin releasers | Serotonin release through SERT. |
| Phentermine+Fenfluramine (Phen/Fen, Fen-Phen) | PW only | — | — | Serotonin releasers | Fenfluramine component releases serotonin. |

### 5-MeO-xxT (11)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| 5-MeO-DALT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| 5-MeO-DiPT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | Additional SERT activity in vitro. |
| 5-MeO-DMT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | Severe interaction reported with harmaline. |
| 5-MeO-MiPT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| 5-MeO-DPT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| 5-MeO-EiPT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| 5-MeO-MALT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| 5-MeO-MET | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| 5-MeO-NIPT | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| 5-MeO-PYR-T | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-methoxytryptamine, variable serotonergic pharmacology. |
| Indapex | LIMIT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-xxT | 5-MeO-TMT, very limited human interaction evidence. |

### Opioids (82)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Acetylfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Buprenorphine | KEEP | Opioids | Opioids | Opioids, Depressants | Partial μ agonism still permits serious sedative interactions. |
| Codeine | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Desomorphine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Dextropropoxyphene | LIMIT | Opioids | Opioids | Opioids, Depressants | Cardiac conduction risk limits transfer of general estimates. |
| Dihydrocodeine | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Ethylmorphine | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Fentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Potent μ agonist, serotonergic interaction reports. |
| Heroin | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Hydrocodone | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Hydromorphone | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Kratom | LIMIT | Opioids | Opioids | Opioids, Depressants | Variable alkaloid mixture with opioid activity. |
| Methadone | LIMIT | Opioids | Opioids | Opioids, Depressants | Serotonergic effects and cardiac risks differ from morphine. |
| Morphine | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| O-Desmethyltramadol | LIMIT | Opioids | Opioids | Opioids, Depressants | Active opioid metabolite, distinct from tramadol itself. |
| Oxycodone | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Oxymorphone | KEEP | Opioids | Opioids | Opioids, Depressants | Established μ opioid effects, including respiratory depression. |
| Pethidine | LIMIT | Opioids | Opioids | Opioids, Depressants | Serotonin uptake inhibition makes MAOI and SSRI interactions critical. |
| Sufentanil | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Tapentadol | LIMIT | Opioids | Opioids | Opioids, Depressants | μ agonism and norepinephrine uptake inhibition, MAOI restriction. |
| Tianeptine | LIMIT | Opioids | Opioids | Antidepressants, Opioids, Depressants | [μ agonist with respiratory toxicity](https://pubmed.ncbi.nlm.nih.gov/42177839/). |
| Tramadol | REMOVE | Opioids | Tramadol | Opioids, Depressants | Use the named row, which includes seizure and serotonin hazards. |
| U-47700 | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| 4-Fluorobutyrfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| 4-MeO-Butyrfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| 6-MDDM | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Acrylfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| AH-7921 | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Benzodioxole-Fentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Bromadol | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Butyrfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Clonitazene | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Cyclopentyl-Fentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Dextromoramide | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Dipipanone | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Etodesnitazene | ADD | — | Opioids | Opioids, Depressants | Etazene is an opioid agonist despite an empty catalog class. |
| Furanylfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Isomethadone | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Ketobemidone | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Methiodone | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Methoxyacetyl-Fentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Morpheridine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| MT-45 | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Nicomorphine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Opium | LIMIT | Opioids | Opioids | Opioids, Depressants | Mixture of opioid alkaloids with variable exposure. |
| Parafluorofentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Pentazocine | LIMIT | Opioids | Opioids | Opioids, Depressants | Mixed agonist and antagonist activity. |
| PST | LIMIT | Opioids | Opioids | Opioids, Depressants | Poppy tea varies in morphine and codeine content. |
| Tetrahydrofuran-Fentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Tilidine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| U-49900 | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid receptor activity with poorly characterized human outcomes. |
| U-51754 | LIMIT | Opioids | Opioids | Opioids, Depressants | Prominent κ agonism complicates the μ agonist comparison. |
| Valerylfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| 4-Methoxybutyrfentanyl | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| 4Cl-iBF (p-Chloro-isobutyrylfentanyl) | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| 6-Monoacetylmorphine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| 7-Hydroxymitragynine (7-OH) | LIMIT | Opioids | Opioids | Opioids, Depressants | Active kratom alkaloid with μ receptor effects. |
| Acetorphine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Acetyldihydrocodeine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Alfentanil | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Beta-meprodine | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Bezitramide (Burgodin) | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Butorphanol | LIMIT | Opioids | Opioids | Opioids, Depressants | Mixed agonist and antagonist activity. |
| Carfentanil | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Cychlorphine | LIMIT | Opioids | Opioids | Opioids, Depressants | [Analytically confirmed overdose](https://pubmed.ncbi.nlm.nih.gov/42481906/), pair data sparse. |
| DPP-26 | LIMIT | Opioids | Opioids | Opioids, Depressants | Listed as an opioid by INCB, clinical evidence sparse. |
| Etonitazene | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Isotonitazene | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Isotonitazepyne (N-pyrrolidino isotonitazene, iso-pyne) | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Lean (Promethazine+Codeine, Purple Drank) | LIMIT | Opioids | Opioids | Opioids, Depressants | Codeine and promethazine contribute to sedation. |
| Levomethorphan | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Lofentanil | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| MGM-15 | LIMIT | Opioids | Opioids | Opioids, Depressants | [Preclinical μ and δ agonism](https://pubmed.ncbi.nlm.nih.gov/24345467/). |
| Metonitazene | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Mitragynine | LIMIT | Opioids | Opioids | Opioids, Depressants | [Metabolism to active opioid compounds](https://pubmed.ncbi.nlm.nih.gov/34783240/) varies. |
| N-Desethylprotonitazene (NDP) | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Protonitazene | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Remifentanil (Ultiva) | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| SR-14968 | LIMIT | Opioids | Opioids | Opioids, Depressants | [Experimental μ agonist](https://pubmed.ncbi.nlm.nih.gov/39333403/), preclinical evidence. |
| SR-17018 | LIMIT | Opioids | Opioids | Opioids, Depressants | [Experimental μ agonist](https://pubmed.ncbi.nlm.nih.gov/39333403/), preclinical evidence. |
| Spirochlorphine (R-6890, SPC) | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |
| Dipyanone | LIMIT | Opioids | Opioids | Opioids, Depressants | Opioid class suggests additive respiratory depression, exact transfer uncertain. |

### Benzodiazepines (71)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Alprazolam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Bromazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Clonazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Clonazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Deschloroetizolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Diazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Diclazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Etizolam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Thienodiazepine with benzodiazepine-site activity. |
| Flualprazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Flubromazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Flubromazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Flunitrazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Flunitrazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Lorazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Metizolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Midazolam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Nifoxipam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Pyrazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Temazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| 3-OH-Phenazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Adinazolam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Active benzodiazepine metabolites support sedative warnings. |
| Bentazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Bromazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Brotizolam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Camazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Cinolazepam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine hypnotic missing its tag. |
| Clobazam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Cloniprazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Clonazepam prodrug, uncertain onset. |
| Clorazepate | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Clotiazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Cloxazolam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Active benzodiazepine metabolites mediate sedation. |
| Delorazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Desmethylflunitrazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Estazolam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Fluclotizolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Flurazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Flutazolam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Flutoprazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Halazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Ketazolam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine anxiolytic with active metabolites. |
| Librium | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Loprazolam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Hypnotic benzodiazepine missing its tag. |
| Lormetazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Meclonazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Medazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Metaclazepam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine anxiolytic with variable sedation. |
| Mexazolam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Active metabolite modulates GABA-A receptors. |
| Nimetazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Nitemazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Nitrazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Nitrazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Nordazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Norflurazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Oxazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Oxazolam | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine activity depends on metabolism. |
| Phenazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Pinazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Prazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Quazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Rilmazafone | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Prodrug of active benzodiazepine metabolites. |
| Ronlax | ADD | — | Benzodiazepines | Depressants, Benzodiazepines | Ethyl loflazepate, a long-acting benzodiazepine. |
| Tetrazepam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Triazolam | KEEP | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site positive modulation of GABA-A receptors. |
| Zolazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Veterinary benzodiazepine, frequently co-formulated with tiletamine. |
| Avizafone | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Diazepam prodrug, different activation kinetics. |
| Clobromazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Flubrotizolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Fluetizolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Fosazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Gidazepam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |
| Phenazolam | LIMIT | Benzodiazepines | Benzodiazepines | Depressants, Benzodiazepines | Benzodiazepine-site sedation plausible, human pair evidence limited. |

### Amphetamines (5)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Amphetamine | KEEP | Amphetamines | Amphetamines | Amphetamines | Reviewed active amphetamine or prodrug. Prior exceptions retained. |
| Dextroamphetamine | KEEP | Amphetamines | Amphetamines | Amphetamines | Reviewed active amphetamine or prodrug. Prior exceptions retained. |
| Lisdexamfetamine | KEEP | Amphetamines | Amphetamines | Amphetamines | Reviewed active amphetamine or prodrug. Prior exceptions retained. |
| Methamphetamine | KEEP | Amphetamines | Amphetamines | Amphetamines | Reviewed active amphetamine or prodrug. Prior exceptions retained. |
| Adderall (mixed amphetamine salts; MAS) | KEEP | Amphetamines | Amphetamines | Amphetamines | Reviewed active amphetamine or prodrug. Prior exceptions retained. |

### MAOIs (6)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Ayahuasca | LIMIT | MAOIs | MAOIs | MAOIs | Variable blend with reversible MAO-A inhibition. |
| Changa | ADD | — | MAOIs | MAOIs | The catalog description includes an MAO-inhibiting component. |
| Moclobemide | KEEP | MAOIs | MAOIs | Antidepressants, MAOIs | Reversible MAO-A inhibitor. |
| Phenelzine | KEEP | MAOIs | MAOIs | Antidepressants, MAOIs | Irreversible nonselective MAOI. |
| Tranylcypromine | KEEP | MAOIs | MAOIs | Antidepressants, MAOIs | Irreversible nonselective MAOI. |
| Selegiline | LIMIT | MAOIs | MAOIs | MAOIs | MAO-B selectivity depends on dose and formulation. |

### Other named records (13)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Caffeine | DIRECT | Caffeine | Caffeine | — | Named substance. No new class substitution. |
| Cannabis | DIRECT | Cannabis | Cannabis | — | Named substance. No new class substitution. |
| Cocaine | DIRECT | Cocaine | Cocaine | — | Named substance. No new class substitution. |
| Dextromethorphan | DIRECT | Dextromethorphan | Dextromethorphan | — | Named substance. No new class substitution. |
| DMT | DIRECT | DMT | DMT | — | Named substance. No new class substitution. |
| Ketamine | DIRECT | Ketamine | Ketamine | — | Named substance. No new class substitution. |
| LSD | DIRECT | LSD | LSD | — | Named substance. No new class substitution. |
| Mescaline | DIRECT | Mescaline | Mescaline | — | Named substance. No new class substitution. |
| Methoxetamine | DIRECT | MXE | MXE | — | Named substance. No new class substitution. |
| Nitrous | DIRECT | Nitrous | Nitrous | — | Named substance. No new class substitution. |
| PCP | DIRECT | PCP | PCP | — | Named substance. No new class substitution. |
| Salvinorin A | REMOVE | — | — | — | No class assignment. Shared nickname no longer counts as coverage. |
| Lithium | DIRECT | Lithium | Lithium | — | Named substance. No new class substitution. |

### First-generation antihistamines (8)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Diphenhydramine | KEEP | First-generation antihistamines | First-generation antihistamines | Antihistamines | Named matrix row plus PW antihistamine target. |
| Promethazine | KEEP | First-generation antihistamines | First-generation antihistamines | Antihistamines | Sedating H1 antagonist. No diphenhydramine substitution. |
| Cyclizine | KEEP | First-generation antihistamines | First-generation antihistamines | Antihistamines | Sedating H1 antagonist. No diphenhydramine substitution. |
| Dimenhydrinate | KEEP | First-generation antihistamines | First-generation antihistamines | Antihistamines | Sedating H1 antagonist. No diphenhydramine substitution. |
| Doxylamine | KEEP | First-generation antihistamines | First-generation antihistamines | Antihistamines | Sedating H1 antagonist. No diphenhydramine substitution. |
| Hydroxyzine | KEEP | First-generation antihistamines | First-generation antihistamines | Antihistamines | Sedating H1 antagonist. No diphenhydramine substitution. |
| Chlorpheniramine (Chlorpheniramine Maleate) | KEEP | First-generation antihistamines | First-generation antihistamines | Antihistamines | Sedating H1 antagonist. No diphenhydramine substitution. |
| Cyproheptadine | ADD | — | First-generation antihistamines | Antihistamines | [Sedating H1 antihistamine with antiserotonergic activity](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=50b3abc0-d86a-e8f5-e063-6394a90ad25e). |

### DOx (9)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| DOB | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DOC | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DOI | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DOM | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DOET | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DOIP | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DON | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DOPR | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |
| DOEF | LIMIT | DOx | DOx | DOx | Psychedelic dimethoxyamphetamine. Avoid ordinary stimulant estimates. |

### Mushrooms (3)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Psilocin | ADD | — | Mushrooms | — | The active metabolite of psilocybin. |
| Psilocybin mushrooms | KEEP | Mushrooms | Mushrooms | — | Named mushroom entry. Also resolves PW’s Mushrooms target. |
| Truffles | KEEP | Mushrooms | Mushrooms | — | Psilocybin-containing sclerotia. |

### SSRIs (7)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Citalopram | KEEP | SSRIs | SSRIs | SSRIs, Antidepressants | Selective serotonin reuptake inhibition. Lithium exception applies. |
| Escitalopram | KEEP | SSRIs | SSRIs | SSRIs, Antidepressants | Selective serotonin reuptake inhibition. Lithium exception applies. |
| Fluoxetine | KEEP | SSRIs | SSRIs | SSRIs, Antidepressants | SSRI with specific alprazolam, diazepam and lithium exceptions. |
| Fluvoxamine | KEEP | SSRIs | SSRIs | SSRIs, Antidepressants | SSRI with specific caffeine, benzodiazepine and lithium exceptions. |
| Paroxetine | KEEP | SSRIs | SSRIs | SSRIs, Antidepressants | Selective serotonin reuptake inhibition. Lithium exception applies. |
| Sertraline | KEEP | SSRIs | SSRIs | SSRIs, Antidepressants | Selective serotonin reuptake inhibition. Lithium exception applies. |
| Vilazodone | ADD | — | SSRIs | SSRIs, Antidepressants | Serotonin reuptake inhibition plus partial 5-HT1A agonism. |

### Cannabis (1)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Marinol | KEEP | Cannabis | Cannabis | — | Dronabinol is delta-9-THC. Formulation and duration differ. |

### Cocaine (1)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| Crack (Cocaine) | KEEP | Cocaine | Cocaine | — | Cocaine base. Retain the earlier correction. |

### Dextromethorphan (1)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| DXM Polistirex | KEEP | Dextromethorphan | Dextromethorphan | — | Extended-release form of dextromethorphan. |

### Ketamine (1)

| Substance | Decision | Before | After | PW targets | Mechanism or reason |
|---|---|---|---|---|---|
| S-Ketamine (Esketamine) | ADD | — | Ketamine | — | S enantiomer. Sedation and blood pressure concerns transfer. |
