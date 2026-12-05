# OpenHouse Studio — Design System Master Specification

> **Status:** Authoritative Source of Truth (`design-system/MASTER.md`)  
> **Product:** OpenHouse Studio — Pure Web-Based Real Estate Creative Suite (`1080×1920` 9:16 Live Preview & Browser Export)  
> **Aesthetic Direction:** **Crisp Airy Porcelain Soft-Tactile Studio** (Warm bright porcelain surfaces, quiet soft depth, high-contrast pure-white typing wells, modern geometric headings, and generous breathing room)  
> **Differentiation Mandate:** 100% distinct from corporate blue/yellow property portals and generic dark-SaaS `slate-950` AI templates.

---

## 1. Color System & Semantic Tokens

### 1.1 Crisp Porcelain Surface Palette

| Token | Hex | Role | Usage |
|---|---|---|---|
| `--bg-chassis` | `#F2F1ED` | Base Canvas | Root application background, top navigation bar, drawer backdrop chassis. |
| `--surface-raised` | `#FAF9F7` | Airy Soft Tactile Card | Main console cards, active segmented buttons, elevated controls. |
| `--surface-recessed` | `#E6E4DD` | Light Recessed Track | 5-step top navigation track, segmented switches, cinema stage frame. |
| `--surface-input` | `#FFFFFF` | Pure-White Input Well | All `<input>`, `<textarea>`, `<select>` fields with `1.5px solid #D0CCC2`. |
| `--border-input` | `#D0CCC2` | Crisp Input Border | Clear `1.5px` boundary around every typing field. |
| `--border-subtle` | `#E2DFD7` | Quiet Divider | Subtle `1px` rules inside spacious cards (avoid nested recessed boxes!). |
| `--cinema-bezel` | `#18181B` | Phone Preview Bezel | Clean `2px` matte frame around the live `9:16` video canvas. |

### 1.2 AAA High-Contrast Ink Hierarchy

| Token | Hex | Contrast vs `#FAF9F7` | Role |
|---|---|---|---|
| `--ink-primary` | `#18181B` | **17.5:1 (AAA)** | Headings, body copy, input text, active labels. |
| `--ink-secondary` | `#3F3F46` | **10.2:1 (AAA)** | Form labels, subtitles, descriptions, inactive tab labels. |
| `--ink-faint` | `#68655E` | **5.5:1 (AA+)** | Placeholders, secondary metadata, muted icons. |

### 1.3 Accents & Status Signals

| Token | Hex | Role | Usage |
|---|---|---|---|
| `--accent-primary` | `#D94E28` | Studio Terracotta | Primary CTA buttons, active playhead, focus ring, selected highlight. |
| `--accent-hover` | `#BE3F1C` | Terracotta Hover | Hover state on primary buttons and accent text links. |
| `--accent-soft` | `#FCEBE6` | Soft Terracotta Tint | Selected card wash, active layout chip background. |
| `--accent-ink-on-soft` | `#9A3412` | Deep Terracotta Ink | High-contrast text on `--accent-soft` fills. |
| `--led-ready` | `#15803D` | Ready Status | Step ready, AI connected, export complete. |
| `--led-caution` | `#B45309` | Attention Status | Needs key or voice refresh. |
| `--led-danger` | `#B91C1C` | Danger / Error | Validation errors, destructive actions. |

---

## 2. Quiet Soft-Tactile Elevation & Spacing

- `--neu-raised: -6px -6px 16px rgba(255, 255, 255, 0.92), 6px 8px 20px rgba(140, 135, 124, 0.16);`
- `--neu-raised-sm: -3px -3px 8px rgba(255, 255, 255, 0.90), 3px 4px 10px rgba(140, 135, 124, 0.14);`
- `--neu-inset: inset 2px 2px 5px rgba(140, 135, 124, 0.22), inset -2px -2px 5px rgba(255, 255, 255, 0.86);`
- **No Nested Shadow Clutter:** Inside `.neu-raised` cards, use `28px` padding (`p-7`), `space-y-6`, and subtle `1px solid var(--border-subtle)` dividers. Do not wrap every sub-control in heavy `.neu-inset` boxes.
- **2-Zone Deck Proportions:**
  - Top Bar height: `68px`
  - `.studio-deck`: `max-width: 1380px; gap: 36px; padding: 28px 32px 56px;`
  - `--cinema-well-width: 376px;`

---

## 3. Comfortable 16px Typography System

### 3.1 Font Pairing
- **UI Headings (`.font-display`):** `Outfit` (`500`, `600`, `700`) — clean, geometric, friendly, and effortless to scan.
- **UI Body & Inputs (`body`, `.neu-input`):** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`).
- **Timecode Only (`.font-mono-tabular`):** `JetBrains Mono` (`tabular-nums`).
- **Luxury Video Canvas Only (`.font-canvas-serif`):** `Fraunces` — strictly reserved for the Luxury Editorial video canvas and look sample, never for technical UI headers.

### 3.2 Strict Modular Type Scale
Zero micro-text (`text-[10px]`, `text-[11px]`, `text-[13px]` are banned across all UI components):
- **Page Heading:** `text-2xl` (`24px`, `Outfit`, `600`)
- **Section Heading:** `text-xl` (`20px`) or `text-lg` (`18px`, `Outfit`, `600`)
- **Body & Form Inputs:** `text-base` (`16px`, `line-height: 1.6`, input `min-height: 46px`, `padding: 10px 14px`)
- **Labels, Buttons, Hints, Track Items:** `text-sm` (`14px`, `font-weight: 600` for labels/buttons, sentence-case, `letter-spacing: 0`)
- **Primary CTAs:** `15px`, `min-height: 46px`, `padding: 10px 20px`
- **Small Badges / Pills Only:** `text-xs` (`12px`)

---

## 4. Plain Human UX Principles

1. **Zero Developer Jargon:** Never surface internal names like `CV 91`, `IndexedDB`, `localStorage`, `QuotaAndRetryGuard`, `Single-Shot`, or raw model IDs on primary surfaces. Use plain human words (`Media`, `Style`, `Scenes`, `Voice`, `Export`, `Steady`, `Photo motion`, `AI Ready`).
2. **Progressive Disclosure Over Form Walls:**
   - **Media:** 3 segmented tabs (`Essentials` with 5 spacious fields, `Paste listing`, `Extra details`) inside one calm card.
   - **Scenes:** Interactive storyboard strip on top + ONE calm scene card showing only the 3 essentials (`Voiceover script`, `On-screen text`, and interactive `Visual Layout` icon chips), with secondary controls tucked inside a native `<details>` disclosure (`More scene options`).
3. **Instant Live Feedback:** Clicking a Look card, Layout chip, or swapping a clip triggers `auditionScene(...)` so the user watches the update animate directly on the 9:16 phone preview.
4. **Accessibility & Motion:** Explicit `<label htmlFor>` on every field, visible `:focus-visible` focus rings (`--focus-ring`), `≥40–46px` interactive targets, and `@media (prefers-reduced-motion: reduce)`.
