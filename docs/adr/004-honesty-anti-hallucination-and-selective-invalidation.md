# ADR 004: Honesty, Anti-Hallucination, Selective Invalidation DAG & WCAG Contrast Guardrails

- **Status**: Accepted
- **Date**: 2026-12-05
- **Scope**: `packages/core-engine`, `packages/ai-providers`, `packages/canvas-compositor`, `apps/studio-ui`, `design-system/MASTER.md`

---

## Context

Real estate advertising carries strict legal, financial, accessibility, and reputational stakes:
1. **Private agent notes leak easily**: Property agents routinely copy-paste listing sheets from WhatsApp or internal CRMs that end with private sections like `## Internal notes`, `## Catatan internal`, owner phone numbers, commission splits, or bottom-line negotiation prices.
2. **Hallucinated numbers are unacceptable**: An LLM that invents a `"Diskon 10%"`, `"Cashback Rp 50 Juta"`, or misstates `"Rp 2,5 Miliar"` as `"Rp 2,1 Miliar"` exposes the brokerage to false-advertising complaints.
3. **Misleading motion graphics erode trust**: Animating a headline price with a slot-machine count-up (`Rp 0` → `Rp 1,4 M` → `Rp 2,5 M`) causes viewers pausing or scrubbing a reel to screenshot a fake lower price.
4. **Dishonest timing claims break user expectations**: Claiming "exact word-level sync" when captions are merely proportional character-rate estimates misleads users debugging caption drift.
5. **Over-invalidation wastes Free-Tier TTS quota**: Re-synthesizing voiceover every time an agent tweaks their logo color, BGM volume, Look preset, caption size, or shot trim burns daily Gemini TTS quota unnecessarily.
6. **Classic Neumorphism fails accessibility**: Washed-out monochrome inputs and low-contrast labels make studio forms painful to read and prone to data-entry mistakes (e.g., mistyping a property price or WhatsApp number).

---

## Decision

We enforce **six core Honesty & Anti-Hallucination Invariants**, a **3-Layer Selective Invalidation DAG**, and **mathematically verified Tactile Neumorphic WCAG AA/AAA UI Contrast Guardrails**.

### 1. Mandatory `## Internal notes` Cutoff (`packages/core-engine/src/smart-intake.ts`)
- `stripInternalNotes(rawText)` runs at the very entry point of both `parsePropertyListingText()` and `normalizePropertySpec()`.
- Any heading or delimiter matching `## Internal notes`, `## Catatan internal`, `## Private notes`, `## Catatan tim`, `--- internal`, or `Internal notes:` immediately truncates the string at that index before any regex extraction, warning evaluation, AI prompt serialization, IndexedDB persistence, or `rawSourceText` storage. Private notes can never reach Gemini or the rendered video.

### 2. Non-Blocking Conflict & Vagueness Warnings (`packages/core-engine/src/smart-intake.ts`)
- `evaluateSpecWarnings()` inspects parsed listings and surfaces structured `IntakeWarning` items without blocking creative flow:
  - `MISSING_PRICE` / `MISSING_LOCATION`: Alerts when core buyer anchors are absent.
  - `PRICE_CONFLICT`: Detects multiple distinct primary prices differing by `> 2%` in the listing text (while intelligently filtering out secondary context like `cicilan`, `DP`, `booking fee`, `cashback`, `HOA`, or monthly rent figures) so agents verify which headline price belongs on screen.
  - `VAGUE_PROMO`: Flags generic promo hype (e.g., `"promo menarik"`, `"special offer"`) that lacks concrete numeric/benefit proof (such as `DP 0%`, `Free BPHTB`, or `$10K closing credit`).

### 3. Post-LLM Anti-Hallucination Validator (`packages/ai-providers/src/gemini-director.ts`)
- Every `CreativePlanResult` returned by `gemini-4-hydrogen`, `gemini-3.8-flash`, or the offline fallback passes through `validateDirectorOutputAgainstSpec(plan, propertySpec)`.
- The validator extracts localized monetary figures (`Rp`, `IDR`, `$`, `USD`, `Miliar`, `Juta`, `Million`, `k`, plus installment/cashback/discount phrases) and percentage discounts across all scenes and A/B hook variants, cross-checking every value against the canonical numbers present in `PropertySpec`.
- Any ungrounded monetary figure or invented discount throws `DirectorHallucinationError` (`code: "DIRECTOR_HALLUCINATION_REJECTED"`), guaranteeing hallucinated prices never enter studio state.

### 4. Verbatim Copy Guard (`isApprovedCopy`) & No-Fake-Price Count-Up Guard (`canAnimateCountUp`)
Defined in `packages/core-engine/src/art-director.ts`:
- **`isApprovedCopy(candidate, approvedSources)`**: Performs normalized contiguous-substring matching (case-, quote-, and whitespace-insensitive) to verify on-screen overlay copy originates verbatim from approved intake or script sources.
- **`canAnimateCountUp(valueText)`**: Controls whether a `big-number` design block may animate with a numeric count-up transition. It **strictly returns `false`** for:
  - Any currency, price, or monetary suffix (`Rp`, `IDR`, `$`, `USD`, `€`, `£`, `Juta`, `Miliar`, `Ribu`, `cicilan`, `DP`, `/bln`, `/mo`, `k`, `m`, `b`),
  - Any range or approximation (`-`, `–`, `~`, `s/d`, `mulai`, `from`, `starting`, `approx`, `+`), and
  - Multi-number strings.
  - Count-up animation is permitted **only** on single, exact non-monetary property facts (e.g., `4` bedrooms, `240` m², `5` min to MRT). Prices always appear immediately at their true value.

### 5. Honest `measured` vs `estimated` Timing Labels (`packages/shared-types`, `packages/ai-providers`, `packages/core-engine`)
- Every `VoiceSynthesisResult` and `CaptionCue` carries an explicit `timingMode: "measured" | "estimated"`:
  - `measured`: Scene/cue boundaries derived from actual RMS acoustic energy analysis of synthesized or uploaded 48 kHz WAV audio (`alignAudioToScenesAndWords`).
  - `estimated`: Pre-synthesis heuristic pacing derived from archetype words-per-second cadences (`estimateSpeechDurationMs`) or proportional fallback splits when silence boundaries are absent.
- The UI and export pipeline never misrepresent heuristic estimates as frame-accurate measured speech alignment.

### 6. Three-Layer Selective Invalidation DAG (`computeInvalidation` in `packages/core-engine/src/timeline-solver.ts`)
To make visual iteration instant and preserve Free-Tier TTS quota, `computeInvalidation(prev, next)` partitions every `ProjectState` mutation into three strict dependency tiers:

```mermaid
flowchart TD
    L1["<b>Layer 1: Speech & Voice Inputs</b><br/>locale · voiceConfig · scene spokenText / vocalActingCue<br/>enableAbHooks (if missing audio) · hook variant speech"]
    L2["<b>Layer 2: Editorial Timeline Inputs</b><br/>archetype · beatSyncEnabled · bgmTrackId (when beat-synced)<br/>assets · scene durations/roles · voiceResult.cacheKey"]
    L3["<b>Layer 3: Visual, Mix & Polish Inputs</b><br/>lookId · brandKit · bgmVolume · captionSize · safeZonePlatform<br/>activeHookId · shot pin/trim · caption edits · headline/blockType/textZone · social caption"]

    V["voiceStale = true<br/>(Re-run TTS)"]
    T["timelineStale = true<br/>(Re-solve shots locally)"]
    E["exportStale = true<br/>(Re-export MP4 locally)"]

    L1 --> V
    L1 --> T
    L1 --> E
    L2 --> T
    L2 --> E
    L3 --> E
```

- **Guaranteed Invariant**: Changing `lookId`, `brandKit`, `bgmTrackId`, `bgmVolume`, `captionSize`, `safeZonePlatform`, `activeHookId`, shot trims, or overlay headlines/design blocks **NEVER** sets `voiceStale = true`. Cached IndexedDB audio (`voiceResult`) remains valid and zero Gemini API calls are spent while polishing visuals or music.

### 7. Tactile Neumorphic WCAG AA/AAA UI Contrast Guardrails ([`design-system/MASTER.md`](../../design-system/MASTER.md))
Honest, error-free real estate editing also depends on legible studio controls — not only on-video contrast (`>= 4.5:1` adaptive overlays in `@revs/canvas-compositor`), but across the entire web studio UI:
- **High-Contrast Input Wells**: Eliminates classic neumorphism's low-contrast form flaw by placing all editable fields inside `#F9F8F5` input wells bounded by `1px solid #C6C2B6` with `#1A1917` ink (**16.54:1 AAA**) and explicit `<label htmlFor>` tags in `#57534E` (**6.52:1 AA+** on `#EFEDE7` raised ceramic cards).
- **Verified Surface & Accent Pairings**: Primary ink `#1A1917` maintains **12.45:1 – 16.54:1 AAA** across all ceramic surfaces (`#DCD9D0`, `#E8E6DF`, `#EFEDE7`, `#F9F8F5`); validation errors (`#B91C1C` on `#EFEDE7`, **5.53:1 AA**) always pair with an icon and `role="alert"`; hardware LED dots (`#15803D`, `#B45309`, `#B91C1C`) are never color-only and always include text/sr-only labels.
- **Reduced Motion & Focus Visibility**: All controls enforce a dual-ring `:focus-visible` outline (`0 0 0 2px #E8E6DF, 0 0 0 4px #D94E28`), zero layout-shifting hover scale, and a mandatory `@media (prefers-reduced-motion: reduce)` override.

---

## Consequences

### Positive
- **Brokerage-Safe Output**: Private internal notes are stripped before parsing, conflicting prices are surfaced early, invented AI numbers are hard-rejected, and fake intermediate prices never flash on screen.
- **Zero-Waste Iterative Editing**: Agents can switch Looks, tweak Brand Kit colors, adjust BGM volume, resize captions, or test `Hook A / B / C` freely without re-triggering TTS synthesis.
- **Accessible Tactile Craft**: Combining Soft UI Evolution contrast guardrails ([`design-system/MASTER.md`](../../design-system/MASTER.md)) with deterministic compositor checks makes both the studio UI and exported `9:16` videos WCAG AA/AAA compliant.
- **Auditable Correctness**: Every invariant above is implemented as a pure, exported TypeScript function with dedicated regression tests in `packages/core-engine/tests/` and `packages/ai-providers/tests/`.

### Trade-offs & Mitigations
- **Strict Hallucination Rejection on Creative Rephrasing**: Occasionally an LLM may format a valid price differently (e.g., `"2,5 M"` vs `"Rp 2.500.000.000"`). `validateDirectorOutputAgainstSpec()` normalizes Indonesian and US decimal/thousand conventions and magnitude multipliers (`miliar`, `juta`, `million`, `k`) into canonical numeric values before comparing, avoiding false rejections while still catching genuine price inventions.
