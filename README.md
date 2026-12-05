<p align="center">
  <a href="https://alyazlfkr.github.io/openhouse-studio/">
    <img src="assets/brand/openhouse-social-preview.jpg" alt="OpenHouse Studio — Real estate Reels, Carousel E-Brochures &amp; Single Flyers right in your browser" width="100%" />
  </a>
</p>

# OpenHouse Studio

**100% Client-Side Real Estate Reel, Carousel & Flyer Studio** — MIT Licensed. · [**Launch Live Web App →**](https://alyazlfkr.github.io/openhouse-studio/)

Turn raw smartphone walkthrough clips, property photos, floorplans, and messy WhatsApp or brochure listing texts into studio-grade **Video Reels**, **Editorial Carousels & Multi-Page PDF E-Brochures**, and **Single-Page Property Flyers** — **directly in the browser** with **zero installation**, **zero server cost**, and **zero media uploads**.

Built with a **Crisp Porcelain Soft-Tactile Design System** ([`design-system/MASTER.md`](./design-system/MASTER.md)), **WebCodecs + `mp4-muxer` + Isomorphic Canvas2D + IndexedDB v2 (`mediaBlobs`)**, **Multi-Provider BYOK AI Hub**, and a **100% offline deterministic zero-key mode**.

[![Live Demo](https://img.shields.io/badge/Demo-GitHub%20Pages-C4411D.svg)](https://alyazlfkr.github.io/openhouse-studio/)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D.svg)](./LICENSE)
[![Pure Client-Side Web](https://img.shields.io/badge/Runtime-100%25%20Browser%20Client--Side-18181B.svg)](#monorepo-architecture)
[![React 19](https://img.shields.io/badge/React-19-61DAFB.svg)](https://react.dev/)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178C6.svg)](https://www.typescriptlang.org/)
[![WebCodecs + mp4-muxer](https://img.shields.io/badge/Export-WebCodecs%20%2B%20mp4--muxer-3F3F46.svg)](#three-pillar-creative-suite)

---

## Ringkasan Cepat (Bahasa Indonesia)

**OpenHouse Studio** adalah suite kreatif properti **3-pilar** yang berjalan **100% client-side di browser** (berlisensi **MIT**, bersih tanpa branding portal) agar agen properti dapat membuat materi pemasaran siap tayang dalam hitungan menit — **tanpa instalasi aplikasi, tanpa biaya server, dan tanpa mengunggah file klien ke server**:

- **Video Reel Studio (`9:16`, `4:5`, `16:9`)** — render MP4 H.264/AAC 30fps langsung di browser via **WebCodecs + `mp4-muxer`** (dengan fallback `MediaRecorder`), lengkap dengan subtitle karaoke, variasi Hook A/B/C, 5 preset grading warna, musik sinkron beat, `Subtitles.srt`, dan `Cover-Poster.jpg`.
- **Carousel & E-Brosur Studio (`4:5`, `9:16`)** — 8 tata letak editorial bergaya Pinterest, sampul split mulus **`S1↔S2`**, 8 palet warna kurasi + 3 pemilih warna kustom, ekspor e-brosur **`%PDF-1.4` multi-halaman**, dan arsip PKZIP `.zip`.
- **Single Flyer / Poster Studio (`4:5`, `1:1`, `9:16`)** — 9 tata letak poster satu halaman bergaya Pinterest, 6 tag kampanye, skala teks `Ringkas / Standar / Besar`, kode QR WhatsApp otomatis, serta ekspor **PNG lossless**, **JPG**, dan **PDF 1 halaman**.
- **Hub AI Multi-Penyedia (BYOK) + Mode Offline** — mendukung **Gemini, OpenAI, Anthropic (Claude), ElevenLabs, dan OpenRouter / Ollama** dengan estimasi biaya & kredit langsung, kalkulator simulasi **KPR**, serta mode deterministik offline tanpa kunci API.
- **Dwibahasa `ID / EN` & Privasi Lokal** — penyimpanan lokal **IndexedDB v2 (`mediaBlobs`)**, *undo/redo* penuh, serta ekspor/impor cadangan proyek `.openhouse.json` (tetap kompatibel dengan file `.propreel.json` lama).

---

## Three-Pillar Creative Suite

### 1. Video Reel Studio (`9:16` · `4:5` · `16:9`)
- **In-Browser 30fps MP4 Export**: Hardware-accelerated **WebCodecs** H.264/AAC encoding (`mp4-muxer` `+faststart` ISO-BMFF in memory) with automatic **`MediaRecorder`** fallback on unsupported browsers.
- **Complete Reel Deliverable Pack**: `Master-Ad.mp4`, A/B/C opening hook variants (`Hook-A.mp4`, `Hook-B.mp4`, `Hook-C.mp4`), `Clean-NoText.mp4`, `Subtitles.srt`, `Cover-Poster.jpg`, and `Caption-Sosmed.txt` with ready-to-paste hashtags.
- **Motion Typography & Art Direction**: 3 distinct visual looks (`Atelier Magazine`, `Bento Glass HUD`, `Kinetic Swiss`), 11 anti-clone `DesignBlockType`s, interactive subject focal-point picker, phrase-cut B-roll sync, and **5 color grading presets** (`Original`, `Airy Daylight`, `Golden Hour`, `Architectural Crisp`, `Warm Editorial`).
- **Captions & Audio Mastering**: **Karaoke word-highlight** or clean sentence captions, Reels/TikTok/Shorts safe-zone HUD, browser microphone recording / WhatsApp voice-note upload, 4 built-in CC0 procedural BGM tracks with beat-grid snapping, transition sound FX, and `OfflineAudioContext` sidechain auto-ducking.

### 2. Carousel & E-Brochure Studio (`4:5` · `9:16`)
- **8 Pinterest-Inspired Editorial Layouts**: `Hero Editorial Band`, `Magazine Split Header`, `Color-Block Inset`, `Polaroid Amenity Grid` (up to 4 room photos), `Icon Dock Showcase`, `Angled Bento Card`, `Blueprint & KPR Sheet`, and `Advisor Split CTA`.
- **Seamless `S1↔S2` Split Cover**: Continuously spans Slide 1's hero image across Slides 1 and 2 for swipeable Instagram and TikTok photo carousels.
- **Color & Text Controls**: **8 curated theme palettes** (`Editorial Ivory`, `Bold Colorblock`, `Atmospheric Luxe`, `Botanical Estate`, `Emerald Champagne`, `Sunset Architect`, `Olive Horizon`, `Monochrome Noir`) + **3 custom color pickers** (Paper/Surface, Primary Block, Accent/Pill) with Brand Kit sync and `Compact / Standard / Bold` text scale.
- **Pure-Browser Packaging**: Exports high-res `4:5` (`1080×1350`) and `9:16` (`1080×1920`) slides, a shareable multi-page **`%PDF-1.4` E-Brochure** for WhatsApp, and a bundled **PKZIP `.zip`** archive — zero external server dependencies.

### 3. Single Flyer / Poster Studio (`4:5` · `1:1` · `9:16`)
- **9 Pinterest-Inspired One-Sheet Layouts**: `Sky Pedestal Cards`, `Weekend Icon Trio`, `Vertical Ribbon Footer`, `Payment Milestone Pillars`, `Glass Feature Sidebar`, `Minimal Corner Overlap`, `Triptych Stat Bar`, `Arch Edge Pills`, and `Aerial Pin Callouts`.
- **6 Campaign Tags**: `Just Listed`, `Open House`, `Hot Promo`, `For Rent`, `Investment Plan`, and `Just Sold` (fully localized in `EN` and `ID`).
- **Interactive Controls & Export**: Lossless **`PNG`**, multi-ratio **`JPG`** (`4:5`, `1:1`, `9:16`), and **1-Page `PDF`** exports plus `.zip` batch pack, offline **`wa.me` WhatsApp QR code**, agency Brand Kit footer, clickable hero focal point, and **`Compact / Standard / Bold`** text scale.

---

## Multi-Provider BYOK AI Hub & Smart Tools

- **Bring Your Own Keys (Client-Direct)**: Connect **Google Gemini**, **OpenAI** (including **Whisper** word-level subtitle alignment), **Anthropic (Claude)** via direct CORS requests, **ElevenLabs** (with cloned voice sync & live credit balance), and **OpenRouter / Groq / Ollama** (custom OpenAI-compatible & local endpoints). Keys are stored only in your browser's `localStorage` and never pass through a proxy server.
- **Zero-Key Offline Deterministic Mode**: Every pillar — smart listing intake, CV clip scoring, storyboard planning, demo synth voice, carousel layout generation, flyer design, and full MP4/PNG/JPG/PDF/ZIP export — runs out of the box with **zero API keys**.
- **Live Cost & Credit Estimator**: Estimates token counts, ElevenLabs character credits, USD, and IDR (`1 USD ≈ Rp 16.200`) per project before running vision tagging, storyboard generation, or TTS.
- **WhatsApp Smart Listing Intake & Anti-Hallucination Guardrails**: Parses Indonesian (`id-ID`) and English (`en-US`) listings (`Rp 6,8 M`, `LT 420 / LB 310`, `4 KT 4 KM`, `SHM`, access minutes), automatically strips `## Internal notes` / `## Catatan internal`, flags `PRICE_CONFLICT` / `VAGUE_PROMO`, rejects invented AI prices (`DirectorHallucinationError`), and preserves verified copy.
- **Built-In KPR Mortgage Calculator**: Instant inline down-payment, interest rate, and tenor estimator that applies formatted monthly installments directly to the listing.
- **Bilingual `ID / EN`, Persistence & Backups**: Independent app UI language and video script/voice locale switching; **IndexedDB v2** local storage with dedicated binary **`mediaBlobs`** store; **Undo / Redo** (`Ctrl+Z` / `Ctrl+Shift+Z`); project cloning across Reel, Carousel, and Flyer workspaces; and portable **`.openhouse.json`** backup export/import (backward-compatible with legacy `.propreel.json` backups).

---

## Monorepo Architecture

All 5 shared workspace packages are **100% browser-isomorphic** (zero Node-only runtime dependencies such as `node:fs`, `node:crypto`, FFmpeg binaries, or native bindings) and run identically in modern browsers and Vitest:

```mermaid
flowchart TB
    subgraph App["Pure Client-Side Web Application"]
        UI["apps/studio-ui<br/>React 19 · Tailwind CSS v4 · Zustand<br/>Reel · Carousel & PDF · Single Flyer Studios<br/>2-Zone Soft-Tactile Deck · Live Canvas Stage"]
    end

    subgraph Packages["5 Browser-Isomorphic Workspace Packages"]
        TYPES["packages/shared-types<br/>@revs/shared-types<br/>Zod Schemas · ProjectState · PropertySpec<br/>CarouselDeck · FlyerConfig · ExportSummary"]
        ENGINE["packages/core-engine<br/>@revs/core-engine<br/>Smart Intake · 5 Archetypes · Art Director<br/>Timeline Solver · Carousel/Flyer Builders · Invalidation DAG"]
        CANVAS["packages/canvas-compositor<br/>@revs/canvas-compositor<br/>Isomorphic CanvasLike2D · 11 Reel Blocks<br/>8 Carousel Layouts · 9 Flyer Layouts · WA QR · Captions"]
        AI["packages/ai-providers<br/>@revs/ai-providers<br/>BYOK: Gemini · OpenAI · Anthropic · ElevenLabs · OpenRouter/Ollama<br/>QuotaAndRetryGuard · Cost Estimator · KPR Calc · SHA-256 Cache"]
        MEDIA["packages/web-media<br/>@revs/web-media<br/>90x160 Browser CV · WebCodecs + mp4-muxer Exporter<br/>OfflineAudioContext Ducking · %PDF-1.4 & PKZIP Builders<br/>IndexedDB v2 (mediaBlobs) · .openhouse.json Backups"]
    end

    UI --> TYPES
    UI --> ENGINE
    UI --> CANVAS
    UI --> AI
    UI --> MEDIA

    ENGINE --> TYPES
    CANVAS --> TYPES
    AI --> TYPES
    MEDIA --> TYPES
    MEDIA --> ENGINE
    MEDIA --> CANVAS
    MEDIA --> AI
```

---

## Bundled Typography & Design System

OpenHouse Studio ships **100% self-hosted offline SIL OFL-1.1 `.woff2` font packages** via Fontsource (zero external CDN font requests):

- **`Cormorant Variable`** — editorial display serif for luxury villas & magazine layouts
- **`Instrument Serif`** — classic architectural editorial serif
- **`Outfit Variable`** — geometric display headings for UI & modern templates
- **`Plus Jakarta Sans Variable`** — crisp UI body copy and bilingual metadata
- **`Space Grotesk Variable`** — bold Swiss-style promo headlines
- **`JetBrains Mono Variable`** — `tabular-nums` timecodes, specs, prices, and cost readouts

The UI follows [`design-system/MASTER.md`](./design-system/MASTER.md): **Crisp Airy Porcelain** soft-tactile surfaces (`#F2F1ED` chassis, `#FAF9F7` raised cards, `#E6E4DD` recessed tracks, `#FFFFFF` pure-white input wells), **Studio Terracotta** (`#C4411D`) AA/AAA-verified accents, AAA primary ink (`#18181B`), keyboard focus rings, and full `prefers-reduced-motion` support.

---

## Key Engineering Highlights

| Capability | Implementation Details |
| :--- | :--- |
| **Isomorphic Canvas2D Compositor (`@revs/canvas-compositor`)** | One deterministic TypeScript drawing engine targets browser `CanvasRenderingContext2D` (live preview), `OffscreenCanvasRenderingContext2D` (export frames), `RecordingContext2D` (safe-zone assertions), and software pixel tests — ensuring 1:1 parity between preview and exported MP4/PNG/JPG/PDF. |
| **WebCodecs + `mp4-muxer` (`@revs/web-media`)** | Encodes `30fps` `9:16` / `4:5` / `16:9` frames with hardware `VideoEncoder` (H.264) + 48 kHz stereo `AudioEncoder` (AAC), muxing `+faststart` `.mp4` blobs in memory with automatic `MediaRecorder` fallback. |
| **Pure-TS `%PDF-1.4` & PKZIP Writers** | Generates single-page Flyer PDFs, multi-page Carousel E-Brochure PDFs, and `.zip` deliverable bundles directly inside the browser with zero server round-trips. |
| **Zero-ML Browser Computer Vision** | Analyzes local `<video>` / `<img>` files via offscreen `90×160` Canvas2D frames: Laplacian sharpness, exposure, 8×8×8 color temperature, 4-band Sobel text-zone busyness, focal-point salience, 64-bit dHash jump-cut detection, and 3-level pyramidal Lucas-Kanade optical flow. |
| **Two-Bucket Free-Tier Quota & BYOK Cache** | Supports default two-bucket Gemini quota conservation (`gemini-4-hydrogen` / `gemini-3.8-flash-tts` cascades) alongside OpenAI, Anthropic, ElevenLabs, and OpenRouter/Ollama, fenced by `QuotaAndRetryGuard` and pure-TS SHA-256 caching. |
| **IndexedDB v2 (`mediaBlobs`) & History** | Stores project state and large binary media blobs locally in IndexedDB v2 with full undo/redo snapshots and portable `.openhouse.json` backup files (backward-compatible with `.propreel.json`). |
| **Honesty & Selective Invalidation DAG** | Enforces `## Internal notes` cutoff, `PRICE_CONFLICT` warnings, `isApprovedCopy` verbatim checks, non-animated price integrity (`canAnimateCountUp: false`), and selective invalidation so visual edits keep cached voiceovers intact. |

---

## Quickstart

### Prerequisites
- **Node.js `>= 20.0.0`** (tested on Node 22 LTS) — **no FFmpeg, Python, or native C++ build tools required**
- A modern browser (**Chrome 94+ / Edge 94+ / Safari 16.4+**) for hardware-accelerated WebCodecs MP4 export (older browsers fall back to `MediaRecorder`)
- *(Optional)* Your own API key for Gemini, OpenAI, Anthropic, ElevenLabs, or OpenRouter / local Ollama in **AI Hub** (the built-in *Villa Lumina* demo projects and deterministic offline engine work with zero keys)

### Local Development & Verification

```bash
# 1. Clone the repository
git clone https://github.com/alyazlfkr/openhouse-studio.git
cd openhouse-studio

# 2. Install workspace dependencies
npm install

# 3. Launch OpenHouse Studio locally (Vite dev server)
npm run dev

# 4. Typecheck the entire monorepo
npm run typecheck

# 5. Run the full Vitest test suite
npm test

# 6. Build the production static bundle (outputs to apps/studio-ui/dist)
npm run build
```

### Static Deployment (Zero Server Cost)

OpenHouse Studio builds into a **100% static client-side bundle** (`apps/studio-ui/dist`, configured with `base: "./"`):

- **GitHub Pages (Automated)**: Push to `main` or trigger **Actions → Deploy Static Web App to GitHub Pages** ([`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)).
- **Vercel**: Import repository → Build Command `npm run build` → Output Directory `apps/studio-ui/dist`.
- **Cloudflare Pages**: Connect repository → Build Command `npm run build` → Build Output Directory `apps/studio-ui/dist`.

---

## Architecture Decision Records (ADRs)

Deep-dive technical rationale lives in [`docs/adr/`](./docs/adr/):

1. **[ADR 001: 100% Client-Side WebCodecs + `mp4-muxer` + IndexedDB & Isomorphic Canvas2D](./docs/adr/001-pure-web-webcodecs-and-isomorphic-canvas.md)**
2. **[ADR 002: Two-Bucket Free-Tier Gemini Quota Architecture](./docs/adr/002-two-bucket-free-tier-gemini-quota-architecture.md)**
3. **[ADR 003: Zero-ML Browser Computer Vision (`90×160` Canvas2D Cover-Crop)](./docs/adr/003-zero-ml-single-decode-local-cv.md)**
4. **[ADR 004: Honesty, Anti-Hallucination, Selective Invalidation DAG & WCAG Contrast Guardrails](./docs/adr/004-honesty-anti-hallucination-and-selective-invalidation.md)**

---

## License

Released under the **[MIT License](./LICENSE)**. Built from scratch as a 100% cleanroom, unbranded open-source web studio with CC0 demo assets, procedural CC0 BGM tracks, and bundled SIL OFL-1.1 typography (`Cormorant Variable`, `Instrument Serif`, `Outfit Variable`, `Plus Jakarta Sans Variable`, `Space Grotesk Variable`, `JetBrains Mono Variable`).
