# Curated CC0 Background Music Catalog

All background music presets in **Real Estate Video Studio** are **CC0 / Ad-Safe** and designed specifically for `9:16` property reels with automatic vocal ducking and beat-synced cuts.

| Track ID | Title | Mood | BPM | Best For |
| :--- | :--- | :--- | ---: | :--- |
| `luxury-calm-01` | Golden Ridge Piano | `luxury-calm` | 84 | Villas, architectural homes, editorial tours |
| `modern-upbeat-01` | Skyline Daylight | `modern-upbeat` | 112 | City apartments, commute stories, modern clusters |
| `warm-acoustic-01` | Courtyard Morning | `warm-acoustic` | 96 | Family residences, photo-to-reel tours |
| `promo-drive-01` | Open House Pulse | `promo-drive` | 124 | Flash promos, launch hooks, high-retention reels |

## Browser Preview Synthesis & Beat-Sync

- Every track entry in `catalog.ts` provides an exact `beatTimestampsMs` grid used by `@revs/core-engine`'s `buildTimelinePlan` when **Beat-Sync** is enabled.
- In standalone Web Playground and live preview modes, `apps/studio-ui/src/lib/web-audio-mixer.ts` synthesizes warm chord progressions and rhythmic pulse directly through the Web Audio API with live **VO + BGM Auto-Ducking**—requiring zero external audio CDN requests and guaranteeing zero broken media links.
