# Self-Hosted Offline Typography Assets

This directory documents the 100% self-hosted offline typography system used across **OpenHouse Studio** (`apps/studio-ui`, `@revs/canvas-compositor`, and `@revs/web-media`).

Zero external font CDNs are used anywhere in the app. All 6 font families are bundled directly as `.woff2` files into `dist/assets/*.woff2` via Fontsource imports in `apps/studio-ui/src/lib/font-loader.ts`.

## Bundled Font Families (SIL Open Font License 1.1)

| Role | Family Name | Package | Weights / Styles | Visual Look / Usage |
| --- | --- | --- | --- | --- |
| Atelier Editorial Serif | **Cormorant Variable** | `@fontsource-variable/cormorant` | 300–700 Normal & True Italic | **Atelier Magazine** (`luxury-editorial`) headlines & italic accents |
| Editorial Alternate Serif | **Instrument Serif** | `@fontsource/instrument-serif` | 400 Normal & True Italic | Brand Kit serif pairing & editorial accent headlines |
| Geometric Display Sans | **Outfit Variable** | `@fontsource-variable/outfit` | 100–900 Variable | **Bento Glass HUD** (`clean-modern`) & Studio display headers |
| Modern UI & Body Sans | **Plus Jakarta Sans Variable** | `@fontsource-variable/plus-jakarta-sans` | 200–800 Variable | Studio UI body copy, captions, labels, and kicker tags |
| Kinetic Swiss Sans | **Space Grotesk Variable** | `@fontsource-variable/space-grotesk` | 300–700 Variable | **Kinetic Swiss** (`flash-promo`) knockout headlines & launch tickets |
| Tabular Specs & Timecodes | **JetBrains Mono Variable** | `@fontsource-variable/jetbrains-mono` | 100–800 Variable | Spec ledgers, `01 / 02 / 03` indices, prices, and timecodes |

## Zero-Network Canvas2D & MP4 Rendering

1. **Vite Offline Bundling**: `apps/studio-ui/src/main.tsx` imports `./lib/font-loader.ts`, bundling every `.woff2` file locally into `dist/assets/`.
2. **Live Canvas Preload**: `CinemaStage.tsx` invokes `ensureStudioFontsLoaded()` on mount and triggers an immediate `<canvas>` repaint once all 8 font specs settle.
3. **Export Guarantee**: `packages/web-media/src/mp4-exporter.ts` awaits `document.fonts.ready` right after media preloading so exported `.mp4` frames render with the exact bundled `.woff2` fonts from frame 0.

See [OFL-LICENSES.md](./OFL-LICENSES.md) for full SIL Open Font License 1.1 attribution and redistribution terms.
