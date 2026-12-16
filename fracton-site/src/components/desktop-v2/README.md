# Fracton desktop-v2 UI

This directory is reserved for the future desktop-only Fracton application. It
does not replace or share implementation files with the existing Astro/vanilla
mobile application.

- React components belong in `src/components/desktop-v2/`.
- Generated shadcn primitives belong in `src/components/desktop-v2/ui/`.
- Desktop-only helpers and the React entry boundary belong in
  `src/lib/desktop-v2/`.
- Tailwind and shadcn tokens/utilities belong in
  `src/styles/desktop-v2/tailwind.css`.

Generated utility classes use the `desktop:` prefix. When tooltips are added,
wrap the desktop app with the generated `TooltipProvider`.

## Loading a future desktop component

Use `DesktopV2Host.astro` only from a future desktop route/layout. It loads the
isolated stylesheet and a tiny vanilla bootstrap. The bootstrap checks
`(min-width: 50rem)` with `matchMedia()` and dynamically imports
`src/lib/desktop-v2/entry.tsx` only when that condition matches. Keep future
React/shadcn imports below that dynamic-import boundary; mobile browsers then
do not download the React/shadcn graph. The host is intentionally not imported
by the landing page or any existing mobile route.

The root `components.json` is configured for the shadcn CLI. Running, for
example, `npx shadcn add ...` from this package writes generated UI components
under `src/components/desktop-v2/ui/` and keeps its CSS entry point in the
desktop-v2 stylesheet.
