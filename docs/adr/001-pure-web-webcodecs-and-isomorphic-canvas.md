# ADR 001: 100% Client-Side WebCodecs + `mp4-muxer` + IndexedDB & Isomorphic Canvas2D

- **Status**: Accepted
- **Date**: 2026-12-05
- **Scope**: `apps/studio-ui`, `packages/canvas-compositor`, `packages/web-media`

---

## Context

OpenHouse Studio serves independent property agents and marketers who need to convert smartphone walkthrough videos, property photos, and WhatsApp listing texts into `1080×1920` `9:16` vertical property ads in minutes:

1. **Zero-Friction Distribution**: Asking non-technical property agents to download an 80–120 MB unsigned desktop installer (`.exe` / `.dmg`), bypass Windows SmartScreen or macOS Gatekeeper quarantine warnings, or install FFmpeg kills adoption before they ever make their first reel.
2. **Zero Server Cost & Total Client Privacy**: Uploading multi-hundred-megabyte raw `4K` smartphone walkthroughs of private homes to cloud render farms breaks the interactive editing loop, incurs ongoing GPU/egress hosting bills that contradict an open-source MIT studio, and raises privacy concerns for unpublished listings.
3. **1:1 Visual Parity Between Live Preview and Exported MP4**: Every design block, glass/ceramic card, adaptive WCAG palette, WhatsApp QR vector (`agent-end-card`), Ken Burns camera move, and per-word caption highlight rendered in the live `9:16` Cinema Well must match the exported `1080×1920` MP4 pixel-for-pixel.

We evaluated four architectures before committing to a **100% Pure Client-Side Web App** powered by **WebCodecs + `mp4-muxer` + Canvas2D + IndexedDB**.

---

## Alternatives Considered

### 1. Electron / Tauri Desktop App
- **Pros**: Direct filesystem access, native FFmpeg subprocesses, OS keychain storage.
- **Why rejected**:
  - **Installer Friction**: 80–120 MB downloads plus Windows SmartScreen / macOS Gatekeeper signing requirements (`EV` code signing certificates + Apple notarization fees) create a massive barrier for an open-source MIT project and non-technical property agents.
  - **Dual-Stack Maintenance**: Maintaining separate IPC bridges, custom byte-range media protocols, OS-specific packaging pipelines (`electron-builder`), and SQLite persistence duplicates effort when modern browsers natively expose hardware H.264/AAC encoding (`WebCodecs`), local binary persistence (`IndexedDB`), and `URL.createObjectURL` media decoding.

### 2. Cloud GPU / Serverless Video Render Farm (Remotion Lambda, Cloud FFmpeg Workers)
- **Pros**: Works identically on low-end mobile devices without relying on browser codecs.
- **Why rejected**:
  - **Recurring Infrastructure Cost**: Per-minute GPU/Lambda rendering and S3/R2 video storage costs make a free, zero-server-cost MIT studio impossible to host sustainably without paywalls or watermarks.
  - **Upload Bottleneck & Privacy**: Uploading raw home walkthrough videos over residential/mobile networks slows iteration and sends unpublished property interiors to third-party servers.

### 3. `ffmpeg.wasm` in Browser
- **Pros**: Familiar FFmpeg filter graphs inside WebAssembly.
- **Why rejected**:
  - **Bundle Weight & COOP/COEP Friction**: Multi-threaded `ffmpeg.wasm` downloads ~25–30 MB of WASM binaries and requires `SharedArrayBuffer` (`Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` headers), which cannot be set cleanly on static hosts like GitHub Pages without fragile service-worker shims.
  - **Software-Only Encoding Speed**: Single-threaded WASM `libx264` is dramatically slower at `1080×1920` than native browser hardware-accelerated WebCodecs `VideoEncoder`.
  - **Preview/Export Drift**: Using FFmpeg `drawtext`/`libass` for export while rendering Canvas2D in preview guarantees visual drift.

### 4. Server-Side Headless Browser / Native Canvas Bindings (`node-canvas`, Puppeteer)
- **Pros**: Familiar server pipeline.
- **Why rejected**:
  - Requires backend compute, native C++ build toolchains (`node-gyp`), and video uploads, losing all zero-server-cost and local-first privacy benefits.

---

## Decision

We adopt a **100% Client-Side Browser Architecture** built around **Isomorphic Canvas2D (`@revs/canvas-compositor`) + WebCodecs + `mp4-muxer` + Web Audio + IndexedDB (`@revs/web-media`)**:

1. **Single Isomorphic `CanvasLike2D` Compositor (`packages/canvas-compositor/src/context.ts`)**:
   - Every visual layer — all 11 `DesignBlockType`s, agency watermark, Ken Burns motion (`computeKenBurnsTransform`), per-word highlighted captions (`off | small | medium | large`), safe-zone HUD (`instagram-reels | tiktok | youtube-shorts`), and offline `qrcode` WhatsApp vector matrices — draws strictly against `CanvasLike2D`.
   - The exact same `renderStudioPreviewFrame()` function drives:
     - **Live `60fps` Preview**: Browser `CanvasRenderingContext2D` inside the persistent right-hand `9:16` Cinema Well (`apps/studio-ui`),
     - **Export Frame Rendering**: `OffscreenCanvasRenderingContext2D` (or offscreen `HTMLCanvasElement`) feeding `VideoFrame` directly into WebCodecs (`packages/web-media/src/mp4-exporter.ts`),
     - **Deterministic Geometry Tests**: `createRecordingContext2D()` asserting in Vitest that every rendered text call stays strictly inside `SAFE_BOUNDS` (`x: [72..1008]`, `y: [220..1680]`), and
     - **Headless Pixel Tests**: `createSoftwareContext2D()` / `renderOverlayToRgbaBuffer()` for zero-native-binding RGBA assertions.

2. **Hardware-Accelerated WebCodecs + `mp4-muxer` Export (`packages/web-media/src/mp4-exporter.ts`)**:
   - `exportProjectBundleInBrowser()` probes `isWebCodecsSupported()` and selects the best supported H.264 profile (`avc1.640028` High L4.0 `prefer-hardware` → software fallback → `avc1.420028` Baseline L4.0) paired with 48 kHz stereo AAC (`mp4a.40.2`, 192 kbps).
   - Frames render deterministically at `1080×1920` `30fps` with encoder queue backpressure (`videoEncoder.encodeQueueSize > 8`) so browser memory stays flat on long reels.
   - `mp4-muxer` (`ArrayBufferTarget`, `fastStart: "in-memory"`, `firstTimestampBehavior: "offset"`) muxes encoded H.264 + AAC chunks into standards-compliant `+faststart` `.mp4` `Blob`s for `Master-Ad.mp4`, `Hook-A/B/C.mp4`, `Clean-NoText.mp4`, plus `Caption-Sosmed.txt`, downloaded directly via `triggerBlobDownload()`.
   - **Graceful `MediaRecorder` Fallback**: On browsers without full WebCodecs support, `encodeVariantWithMediaRecorder()` automatically captures the exact same Canvas2D + Web Audio stream into `video/mp4` or `video/webm`.
   - **Pure Muxer Unit Testability**: `muxEncodedChunksToMp4()` is exported as a pure function verified in Vitest (`packages/web-media/tests/`) without needing a browser GPU.

3. **In-Browser Audio Mastering (`packages/web-media/src/browser-audio.ts`)**:
   - `renderMasteredAudioPcm()` mixes voiceover (Gemini TTS or uploaded WhatsApp voice notes decoded via `AudioContext.decodeAudioData`) with 4 built-in CC0 procedural BGM tracks (`BUILTIN_BGM_TRACKS`) using `OfflineAudioContext` with 40ms RMS sidechain auto-ducking and a soft dynamics limiter, falling back cleanly to a pure-TS PCM mastering engine in Node/Vitest.

4. **Local-First Persistence via IndexedDB (`packages/web-media/src/indexeddb-store.ts`)**:
   - `BrowserProjectStore` persists `projects`, `brandKits`, and content-addressed `ttsCache` inside IndexedDB (`revs-studio-db`), with automatic fallback to an isolated in-memory store in Vitest or restricted private-browsing contexts.

5. **Static Hosting Compatibility**:
   - `apps/studio-ui/vite.config.ts` builds with `base: "./"` into `apps/studio-ui/dist` with zero required custom response headers (no `COOP`/`COEP` needed), enabling 1-click deployment to GitHub Pages, Vercel, or Cloudflare Pages.

---

## Consequences

### Positive
- **Zero Installation & Instant Sharing**: Property agents open a link and export real `.mp4` reels immediately on Windows, macOS, or Chromebooks.
- **Zero Ongoing Server Cost**: Static CDN hosting costs $0/month; all CV, compositing, audio mastering, and H.264 encoding execute on the user's own CPU/GPU.
- **Strict 1:1 Visual Parity**: Live `9:16` Cinema Well preview and exported MP4 share 100% of `@revs/canvas-compositor`.
- **Fast, Dependency-Free CI**: `npm ci && npm run typecheck && npm test && npm run build` runs in seconds on plain `ubuntu-latest` with zero FFmpeg, Electron, or `node-gyp` dependencies.

### Trade-offs & Mitigations
- **Browser Codec Support Differences**: WebCodecs (`VideoEncoder` + `AudioEncoder`) is supported in Chrome 94+, Edge 94+, and Safari 16.4+, while some older or Firefox builds have partial AAC/H.264 encoder support. We mitigate this by probing `VideoEncoder.isConfigSupported()` / `AudioEncoder.isConfigSupported()` across profiles and falling back automatically to `MediaRecorder`.
- **In-Memory Blob Ceiling**: `fastStart: "in-memory"` holds the final MP4 in browser RAM. Because vertical real estate reels are 15–60 seconds (`~10–45 MB` at `5–6 Mbps`), memory usage remains lightweight and releases immediately after Blob download.
- **Client-Side API Key Handling**: Without a backend proxy, optional Gemini API keys stay local to the user's browser storage and are sent directly from the browser to Google's Gemini API via `@google/genai` (never to any studio server). The full studio remains usable with zero API key via the deterministic offline engine and voice-note upload.
