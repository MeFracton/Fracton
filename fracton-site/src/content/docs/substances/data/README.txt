# Substance Structured Data

This folder is for optional local structured substance data only.

Source-backed substance pages are rendered by the native Astro route from the
canonical snapshots in `src/generated/reference-data.json` and the derived
runtime projections in `public/`. The application has no runtime content
collection; long-form source material is represented by the maintained source
snapshots and Fracton application components.

## Keep In YAML

- `id`
- `name`
- `sidebar_display_title`
- `aliases`
- `class`
- `categories`
- `confidence`
- `timeline`
- `routes`
- `sidebar_media`
- `sources`
- other short structured facts used by infoboxes or search

## Do Not Keep In YAML

- overview paragraphs
- warning paragraphs
- clinical notes prose
- harm reduction prose
- toxicity explanations
- long-form section text

Keep source prose in the maintained source snapshots; do not duplicate it in
these local YAML overrides.

## Editing Rules

- Keep one YAML file per substance.
- Keep values compact and structured.
- Do not duplicate body prose here.
- Rebuild the site after edits.
- Keep sources in `sources:` as CSL-like objects and let Citation.js format AMA output.
- For mutable web sources, keep the canonical `URL` and add `archiveURL` when you have a saved archive.

Example source shape:

```yml
sources:
  - id: "liechti-2014"
    type: article-journal
    title: Example title
    author:
      - given: Matthias E.
        family: Liechti
    issued:
      year: 2014
    container-title: Journal of Psychopharmacology
    volume: 28
    issue: 9
    page: 847-856
    DOI: 10.xxxx/xxxxx
    URL: https://example.com
    archiveURL: https://web.archive.org/web/20260101010101/https://example.com
    citationOverride:
```
