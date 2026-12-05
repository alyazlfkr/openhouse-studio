# ADR 003: Zero-ML Browser Computer Vision (`90×160` Canvas2D Cover-Crop)

- **Status**: Accepted
- **Date**: 2026-12-05
- **Scope**: `packages/web-media`, `packages/core-engine/src/timeline-solver.ts`, `packages/core-engine/src/art-director.ts`

---

## Context

Automatic property video editing requires visual understanding of every raw clip and photo:
- Which clips are sharp, well-exposed, and stable vs. shaky handheld pans?
- Which segment inside a 10-second clip is the cleanest usable window (`bestWindowStartMs..bestWindowEndMs`)?
- Are two consecutive shots nearly identical angles that would create an amateur **jump cut**?
- Which vertical band (`top`, `upper`, `center`, `lower`) of the `9:16` frame is visually calmest for placing text overlays, and should that text be light or dark?
- What is the clip's color temperature (`warm` / `neutral` / `cool`) and dominant hex color so overlays harmonize with the room?
- Where is the architectural focal point (`focalPoint: { x, y }`) so still-photo Ken Burns zooms toward the room's subject instead of a blank wall?

Shipping Python, PyTorch, OpenCV, ONNX Runtime Web, or multi-megabyte WebGPU vision weights into a static web app would bloat initial page load by tens or hundreds of megabytes, break low-end laptops, and complicate licensing. Conversely, uploading raw smartphone walkthrough videos to cloud Vision APIs would destroy privacy, burn Free-Tier Gemini quota, and stall over residential upload links.

---

## Decision

We implement a **Zero-ML, 100% Client-Side Browser Computer Vision Engine** in pure TypeScript (`packages/web-media`) backed by native browser `<video>` / `<img>` decoding and `90×160` `9:16` cover-crop Canvas2D extraction — with **zero server video uploads** and **zero FFmpeg/ML dependencies**.

### 1. Browser `<video>` / `<img>` + `90×160` `9:16` Cover-Crop Extraction (`packages/web-media/src/pixel-cv.ts`)
When a user drops or selects local `.mp4`, `.mov`, `.webm`, `.jpg`, `.png`, or `.webp` `File` objects, `ingestBrowserFiles()` analyzes every asset directly in browser memory:
- **Zero Upload, Instant Object URL**: Reads files locally via `URL.createObjectURL(file)` and hashes content with Web Crypto `crypto.subtle.digest("SHA-256")` (falling back to pure-TS `sha256BytesHex`).
- **Cover-Crop Parity (Never Letterboxed)**: Uses an `OffscreenCanvas` (or hidden `<canvas>` with `{ willReadFrequently: true }`) sized to `CV_FRAME_WIDTH = 90` × `CV_FRAME_HEIGHT = 160` (`drawCoverCropped`), matching the exact `9:16` cover-crop geometry used during live preview and final `1080×1920` WebCodecs export.
- **Bounded Frame Sampling**: Photos decode 1 frame; videos seek an offscreen `<video>` element across evenly spaced timestamps up to `DEFAULT_MAX_SAMPLE_FRAMES = 16` frames (`57,600` RGBA bytes/frame — `< 1 MB` total per clip) and immediately detach the video `src` after extraction so browser memory stays clean.
- **In-Memory Multi-View Derivation (`analyzeRgbaFrameSequence`)**: From those `90×160` RGBA8888 frames, we derive:
  - Rec.709 grayscale luminance (`0.2126 R + 0.7152 G + 0.0722 B`) via `rgbaToLuma()` at `90×160`, and
  - Bilinear-resampled `96×96` grayscale frames (`GRAY_FRAME_SIZE = 96`) via `resampleGrayBilinear()` for optical flow and perceptual hashing.

### 2. Pure-TS 3-Level Pyramidal Lucas-Kanade Optical Flow (`packages/web-media/src/optical-flow.ts`)
To distinguish cinematic walkthrough glides from shaky handheld footage with zero OpenCV/WASM:
- Builds a 3-level Gaussian-averaged image pyramid (`96×96` → `48×48` → `24×24`).
- Runs a **coarse SAD integer block-translation search** at the coarsest level to capture large camera sweeps cleanly.
- Refines displacement coarse-to-fine using **iterative Lucas-Kanade** across a `5×5` grid of local patches, rejecting flat or aperture-problem patches (`det < 250 || trace < 60`), and aggregates patch vectors via **median** filtering for outlier robustness against moving people or ceiling fans.
- Classifies camera motion into `steady-hold`, `steady-move`, `dynamic-pan`, or `shaky` (photos receive `photo-motion` with `stabilityScore: 100`) and computes a `0..100` `stabilityScore` from RMS jitter and directional consistency.

### 3. 64-Bit Horizontal dHash & Automated Jump-Cut Repair (`packages/web-media/src/dhash.ts`, `packages/core-engine/src/timeline-solver.ts`)
- Box-averages the midpoint `96×96` grayscale frame to `9×8` (`downsampleGrayTo9x8`) and compares adjacent horizontal luminance (`gray[x] > gray[x + 1]`) into a 64-bit `BigInt` formatted as a 16-character lowercase hex fingerprint (`dHashHex`).
- Computes bitwise Hamming distance (`0..64`) via a nibble popcount table (`hammingDistanceHex`).
- In `@revs/core-engine`, `repairJumpCuts()` checks consecutive shots against `JUMP_CUT_DHASH_THRESHOLD = 10`:
  - First attempts to swap/reorder a non-colliding asset of suitable room category;
  - When a similar angle must appear consecutively (e.g., limited footage), applies a subtle punch-in crop (`DEFAULT_PUNCH_IN_SCALE = 1.14`, rendered smoothly by `@revs/canvas-compositor`) so the cut reads as an intentional editorial punch-in rather than a jarring jump cut.

### 4. Calm Text-Zone, Color-Temperature & Salience Extraction (`packages/web-media/src/pixel-cv.ts`)
From the exact same `90×160` RGBA frames:
- **Sharpness & Exposure**: Discrete 2D Laplacian variance (`computeSharpnessScore`) + luminance histogram clipping/flatness penalties (`computeExposureScore`).
- **Composite Aesthetic Score**:
  ```text
  aestheticScore = 0.35 * sharpness + 0.30 * exposure + 0.25 * stability + 0.10 * saturation
  ```
  Peak aesthetic shots (`>= 82` for Cold Opens, `>= 85` for `luxury-editorial` `no-text` breathing moments) are automatically surfaced by `@revs/core-engine`.
- **4-Band Safe-Zone Busyness (`computeSafeZones`)**: Divides the `9:16` frame into `top` (0–22%), `upper` (22–45%), `center` (45–72%), and `lower` (72–100%). Computes normalized Sobel gradient magnitude for `busyness` (`0..1`) and mean luminance for `recommendedTextTone` (`< 0.55` → `light`, else `dark`). `pickCalmestTextZone()` in `art-director.ts` places design blocks over the visually quietest band.
- **Color Profile (`computeColorProfileFromRgba`)**: Quantizes RGB into an `8×8×8` (512-bin) midtone-weighted histogram to extract `dominantHex` and classifies `colorTemperature` (`warm` / `neutral` / `cool`) via `(meanR - meanB) / (meanR + meanG + meanB)`. `computeAdaptivePalette()` blends clip warmth with the agent's `BrandKit` while enforcing WCAG AA (`>= 4.5:1`) text contrast.
- **Focal-Point Salience (`computeFocalPointFromRgba`)**: Combines squared Sobel edge energy, local luma contrast, and chroma into a normalized `{ x, y }` center of interest so `computeKenBurnsTransform()` zooms smoothly toward architectural detail.
- **Best Temporal Window (`selectBestWindow`)**: Trims settling jitter at clip start/end and picks the highest-scoring contiguous window combining sharpness, exposure, and low optical-flow acceleration.

---

## Consequences

### Positive
- **Zero Server Video Uploads**: Raw listing footage never leaves the user's browser tab — faster than any cloud upload and 100% private.
- **Zero ML / Binary Bloat**: Entire CV engine is a few kilobytes of gzipped pure TypeScript with zero WASM/ONNX/FFmpeg downloads.
- **Fast & Memory-Light**: Sampling up to 16 `90×160` frames uses `< 1 MB` per clip and executes in milliseconds on standard laptops.
- **100% Deterministic & Unit-Testable**: `analyzeRgbaFrameSequence()`, `estimateCameraMotion()`, `computeDHashFromGrayFrame()`, and `inferRoomCategory()` are pure functions verified directly in Vitest (`packages/web-media/tests/cv-and-classifier.test.ts`).

### Trade-offs & Mitigations
- **Semantic Room Classification**: Without a vision neural net, initial room categorization (`facade`, `living`, `kitchen`, `bedroom`, `bathroom`, `pool`, `outdoor`, `facility`, `floorplan`, `other`) uses bilingual filename/folder heuristics (`inferRoomCategory` in `packages/web-media/src/room-classifier.ts`, recognizing Indonesian & English terms like `fasad`, `ruang_tamu`, `kamar_mandi`, `dapur`, `kolam_renang`, `denah`). Agents can reassign any shot's room tag or clip directly in `01 Media` or `03 Scenes`.
- **Browser Video Codec Decode Compatibility**: Safari and modern Chromium decode H.264/MP4, WebM, and hardware HEVC `.mov` natively; if an exotic container fails browser decode, `ingestBrowserFiles()` degrades gracefully with safe default `AssetAnalysis` metrics rather than crashing intake.
- **Low-Resolution Approximation**: `90×160` / `96×96` discards micro-texture sensor noise. For real estate editorial decisions (global camera shake, broad busyness zones, dominant lighting warmth, jump-cut similarity), low-resolution spatial statistics are *more* robust and far faster than full-resolution pixels.
