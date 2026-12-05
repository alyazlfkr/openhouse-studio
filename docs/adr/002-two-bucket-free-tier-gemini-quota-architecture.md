# ADR 002: Two-Bucket Free-Tier Gemini Quota Architecture

- **Status**: Accepted
- **Date**: 2026-12-05
- **Scope**: `packages/ai-providers`, `packages/core-engine`, `packages/web-media/src/indexeddb-store.ts`, `apps/studio-ui`

---

## Context

Many AI video tools fail in practice on Google AI Studio's **Free Tier** — especially in a 100% client-side browser app where users bring their own free API key — because they make chatty, multi-step API calls per project:

- Uploading video frames or clips to a multimodal Vision LLM for every asset (5–15 calls + massive token payloads),
- Running separate LLM calls for intake parsing, script drafting, A/B hooks, social captions, and design layout (4–6 calls),
- Calling TTS per scene and per hook variant separately (8–12 TTS calls per reel), and
- Automatically retrying transient network errors in tight loops.

Under Free-Tier RPM (requests per minute) and RPD (requests per day) caps, a single user generating one property reel can trigger cascading HTTP `429 RESOURCE_EXHAUSTED` errors, leaving them with half-finished audio and wasted daily quota.

---

## Decision

We split all intelligence and generation work into **Zero-API Local Browser Computation + Two Strictly Bounded Free-Tier Gemini Buckets**, implemented in browser-isomorphic `packages/ai-providers` using `@google/genai` (zero `node:crypto` or `node:fs` dependencies):

```mermaid
flowchart LR
    B0["Bucket 0: Local Browser Zero-API<br/>Canvas2D 90x160 CV · Smart Intake<br/>Timeline Solver · Art Director<br/>Canvas2D · WebCodecs + mp4-muxer<br/><b>0 API calls</b>"]

    B1["Bucket 1: Creative Direction<br/><b>1 compact JSON call / project</b><br/>Primary: gemini-4-hydrogen (thinking: low)<br/>429 Fallback: gemini-3.8-flash<br/>Offline Fallback: @revs/core-engine"]

    B2["Bucket 2: Single-Shot Voiceover<br/><b>1 TTS call / project</b><br/>Primary: gemini-3.8-flash-tts<br/>429 Fallback: gemini-3.8-flash-lite-tts<br/>Offline Alt: WA Voice Note Upload"]

    GUARD["QuotaAndRetryGuard<br/>Provider Receipt Fencing<br/>Pure-TS SHA-256 + IndexedDB ttsCache<br/>No Blind Retry on Uncertain"]

    B0 --> B1 --> B2
    B1 -. fenced by .-> GUARD
    B2 -. fenced by .-> GUARD
```

### Bucket 0 — Zero-API Local Browser Intelligence (0 Calls)
- Raw media decoding, `9:16` `90×160` cover-crop quality scoring, 3-level pyramidal Lucas-Kanade stability, 64-bit dHash jump-cut detection, 4-band safe-zone busyness, and color temperature run 100% locally in the browser via `@revs/web-media`.
- WhatsApp/brochure listing text parsing (`parsePropertyListingText`), timeline beat-syncing, and anti-clone art direction run deterministically in `@revs/core-engine`.
- **No video frames or raw media bytes are ever uploaded to Gemini.** Only compact JSON summaries of `PropertySpec` and CV scores enter Bucket 1.

### Bucket 1 — 1-Call Creative Direction (`gemini-4-hydrogen` → `gemini-3.8-flash`)
Defined in `packages/ai-providers/src/models.ts` and `packages/ai-providers/src/gemini-director.ts`:
- **Primary**: `gemini-4-hydrogen` configured via `@google/genai` with `responseMimeType: "application/json"` and `thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }` for low-latency structured ad direction.
- **Single-Call Output**: One request produces the complete `CreativePlanResult`: scene-by-scene spoken narration (with vocal acting cues), display headlines/specs, **all 3 A/B/C Hook Variants**, voice style direction, social media caption, and hashtags.
- **Automatic `429` Cascade**: If `gemini-4-hydrogen` returns HTTP `429` or `RESOURCE_EXHAUSTED`, `GeminiCreativeDirectorAdapter` automatically cascades once to `gemini-3.8-flash` and appends an informational `GEMINI_CREATIVE_FALLBACK_USED` warning.
- **Offline Deterministic Fallback**: If no API key is configured or both free-tier models exhaust quota, the adapter falls back seamlessly to `@revs/core-engine`'s deterministic `buildCreativePlan()` (annotated with `OFFLINE_DIRECTOR_FALLBACK`).

### Bucket 2 — 1-Call Single-Shot Studio Voiceover (`gemini-3.8-flash-tts` → `gemini-3.8-flash-lite-tts`)
Defined in `packages/ai-providers/src/gemini-tts.ts` and `packages/ai-providers/src/audio-aligner.ts`:
- **Single-Shot Packing**: `prepareSingleShotTtsPrompt()` concatenates all scene narrations separated by `---` (~0.6s pause directives) — and when `enableAbHooks` is enabled, deduplicates the active hook and appends only the remaining alternative hook lines into the **same single TTS request**.
- **Automatic `429` Cascade**: Primary `gemini-3.8-flash-tts` cascades automatically to `gemini-3.8-flash-lite-tts` on HTTP `429`. Seven curated bilingual voice presets (`Aoede`, `Kore`, `Puck`, `Charon`, `Leda`, `Fenrir`, `Zephyr`) tailor vocal acting for `id-ID` and `en-US`.
- **48 kHz Normalization & Local RMS Alignment**: Returned inline PCM16/WAV audio is decoded in pure TypeScript (`base64ToBytes` / `wav-utils.ts`), normalized to standard 48 kHz mono WAV, and passed to `alignAudioToScenesAndWords()` to detect inter-block silence pauses via RMS energy frames — slicing master audio and individual `Hook-A/B/C` audio segments locally in browser memory with zero additional API calls.
- **Pure-TS SHA-256 Content-Addressed Caching**: `computeTtsCacheKey()` hashes `(model, voiceName, stylePrompt, normalizedScript, hookScripts)` using pure-TypeScript synchronous SHA-256 (`packages/ai-providers/src/binary-utils.ts`, zero `node:crypto`) and persists results in `BrowserProjectStore`'s IndexedDB `ttsCache` (`packages/web-media/src/indexeddb-store.ts`), ensuring re-clicks, page reloads, or visual-only edits cost **0 TTS calls**.
- **Zero-Quota Voice Alternative**: Agents can bypass AI TTS completely by dropping a WhatsApp voice note (`.ogg`, `.m4a`, `.mp3`, `.wav`), decoded locally in the browser via `decodeUploadedVoiceFile()` (`AudioContext.decodeAudioData` + pure-TS WAV fallback).

### `QuotaAndRetryGuard` Receipt Fencing (`packages/ai-providers/src/retry-guard.ts`)
To prevent silent quota burn when browser connections drop mid-request:
- Every outbound Gemini call records a `pending` `ProviderReceipt` keyed by `(projectId, stage, requestHash)` before dispatching.
- `classifyProviderError()` strictly partitions failures:
  - **`quota_exceeded` (HTTP `429` / `RESOURCE_EXHAUSTED`)** → receipt `failed`, `eligibleForFallback: true` (triggers the next model in the cascade).
  - **`client_error` (HTTP `400/401/403`, invalid API key)** → receipt `failed`, `eligibleForFallback: false`, safe to retry after user fixes credentials.
  - **`uncertain_network` (timeouts, HTTP `408`/`504`, `ECONNRESET`, `ETIMEDOUT`, `AbortError`, unknown post-dispatch failures)** → receipt **`uncertain`**, `blocksAutoRetry: true`.
- Any subsequent attempt with the same `requestHash` while the latest receipt is `uncertain` or `pending` throws `UncertainReceiptBlockedError` (`UNCERTAIN_RECEIPT_RETRY_BLOCKED`) unless the user explicitly passes `confirmRetryUncertain: true`.

---

## Consequences

### Positive
- **Predictable 2-Call Budget**: Producing a full narrated property ad with 3 A/B hook variants consumes at most **1 text call + 1 TTS call** — well within Google AI Studio Free Tier limits.
- **100% Browser-Isomorphic `@revs/ai-providers`**: Replacing Node `Buffer` and `node:crypto` with pure-TS `computeSha256Hex`, `bytesToBase64`, and `base64ToBytes` lets the exact same provider module run natively in Vite browser bundles and Vitest.
- **Zero Blind Retry Loops**: Network hiccups after request dispatch cannot silently double-burn daily free-tier RPD.
- **Graceful Degradation**: Every feature remains functional offline or without an API key via `@revs/core-engine` + browser WhatsApp voice-note upload.

### Trade-offs & Mitigations
- **Pause-Based Single-Shot Alignment Sensitivity**: Because all scenes are synthesized in one audio stream, dramatic pauses inside a single sentence could confuse naive silence splitting. `alignAudioToScenesAndWords()` mitigates this by ranking detected pause candidates against proportional word-weight targets, capping cue word counts, and honestly labeling alignment confidence via `TimingMode` (`measured` vs `estimated`).
- **Curated Model Discovery**: `listAvailableFreeGeminiModels()` queries the Gemini Models API directly from the browser when a key is present, filtering out non-free/non-text models (`imagen`, `veo`, `embedding`, `live`, `native-audio`, legacy `gemini-1.*`/`2.0`) and pinning the 4 curated primary/fallback models at the top of the selector.
