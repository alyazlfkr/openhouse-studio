import type { ProjectState, SoundFxPreset } from "@revs/shared-types";

export type SoundFxKind = "sub-swell" | "airy-whoosh" | "felt-tick" | "glass-shimmer";

export interface SoundFxEvent {
  timeMs: number;
  kind: SoundFxKind;
  gain: number;
  durationMs: number;
  pan?: number;
}

const TWO_PI = Math.PI * 2;

/**
 * Deterministic fast PRNG (Mulberry32) so SFX renders are 100% reproducible
 * across browsers, tests, and repeated exports.
 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

interface ResolvedSceneSpan {
  index: number;
  startMs: number;
  endMs: number;
  blockType: ProjectState["scenes"][number]["blockType"];
  specPairCount: number;
  listItemCount: number;
}

function resolveSceneSpans(project: ProjectState): ResolvedSceneSpan[] {
  const timingById = new Map<string, { startMs: number; endMs: number }>();
  if (project.voiceResult?.sceneTimings) {
    for (const timing of project.voiceResult.sceneTimings) {
      timingById.set(timing.sceneId, {
        startMs: timing.startMs,
        endMs: timing.endMs,
      });
    }
  }

  const spans: ResolvedSceneSpan[] = [];
  let cursorMs = 0;

  for (let i = 0; i < project.scenes.length; i += 1) {
    const scene = project.scenes[i];
    const measured = timingById.get(scene.id);
    const startMs = measured ? measured.startMs : cursorMs;
    const endMs = measured
      ? Math.max(measured.endMs, measured.startMs + 100)
      : startMs + Math.max(100, scene.durationMs);
    cursorMs = endMs;

    spans.push({
      index: i,
      startMs,
      endMs,
      blockType: scene.blockType,
      specPairCount: scene.specPairs?.length ?? 0,
      listItemCount: scene.listItems?.length ?? 0,
    });
  }

  return spans;
}

/**
 * Derives deterministic, frame-locked micro-SFX cues from a project's scenes and shots.
 */
export function deriveProjectSoundFxEvents(
  project: ProjectState,
  preset?: SoundFxPreset,
): SoundFxEvent[] {
  const effectivePreset: SoundFxPreset = preset ?? project.soundFxPreset ?? "subtle";
  if (effectivePreset === "off") {
    return [];
  }

  const gainScale = effectivePreset === "crisp" ? 1.45 : 1.0;
  const spans = resolveSceneSpans(project);
  if (spans.length === 0 && project.shots.length === 0) {
    return [];
  }

  const events: SoundFxEvent[] = [];
  const sceneCutTimesMs: number[] = [];

  // Opening hook bloom at 0ms
  events.push({
    timeMs: 0,
    kind: "sub-swell",
    gain: Number((0.14 * gainScale).toFixed(4)),
    durationMs: 620,
    pan: 0,
  });

  for (let i = 0; i < spans.length; i += 1) {
    const span = spans[i];

    // Airy whoosh centered -70ms before each scene boundary cut
    if (i > 0) {
      sceneCutTimesMs.push(span.startMs);
      events.push({
        timeMs: Math.max(0, Math.round(span.startMs - 70)),
        kind: "airy-whoosh",
        gain: Number((0.12 * gainScale).toFixed(4)),
        durationMs: 260,
        pan: i % 2 === 1 ? -0.32 : 0.32,
      });
    }

    // Sub-swell accent on price-card / promo-badge reveals (avoid duplicating 0ms bloom)
    if (
      (span.blockType === "price-card" || span.blockType === "promo-badge") &&
      span.startMs > 80
    ) {
      events.push({
        timeMs: Math.round(span.startMs),
        kind: "sub-swell",
        gain: Number((0.14 * gainScale).toFixed(4)),
        durationMs: 520,
        pan: 0,
      });
    }

    // Felt-tick micro-clicks synced to staggered spec-chips & checklist entrances
    if (span.blockType === "spec-chips" || span.blockType === "checklist") {
      const rawCount =
        span.blockType === "spec-chips" ? span.specPairCount : span.listItemCount;
      const tickCount = Math.min(4, Math.max(1, rawCount > 0 ? rawCount : 3));
      for (let idx = 0; idx < tickCount; idx += 1) {
        const tickTimeMs = Math.round(span.startMs + 160 + idx * 110);
        if (tickTimeMs < span.endMs - 40) {
          events.push({
            timeMs: tickTimeMs,
            kind: "felt-tick",
            gain: Number((0.08 * gainScale).toFixed(4)),
            durationMs: 42,
            pan: Number((-0.24 + idx * 0.16).toFixed(2)),
          });
        }
      }
    }

    // Glass-shimmer flourish at agent-end-card entrance
    if (span.blockType === "agent-end-card") {
      events.push({
        timeMs: Math.round(span.startMs + 120),
        kind: "glass-shimmer",
        gain: Number((0.1 * gainScale).toFixed(4)),
        durationMs: 880,
        pan: 0,
      });
    }
  }

  // Subtle intra-scene micro-swish on rapid cuts for flash-promo / clean-modern looks
  if (project.lookId === "flash-promo" || project.lookId === "clean-modern") {
    const swishBaseGain = project.lookId === "flash-promo" ? 0.095 : 0.072;
    let swishIdx = 0;
    for (const shot of project.shots) {
      const cutMs = shot.timelineStartMs;
      if (cutMs <= 140) continue;
      const nearSceneBoundary = sceneCutTimesMs.some((t) => Math.abs(t - cutMs) < 110);
      if (nearSceneBoundary) continue;

      events.push({
        timeMs: Math.max(0, Math.round(cutMs - 55)),
        kind: "airy-whoosh",
        gain: Number((swishBaseGain * gainScale).toFixed(4)),
        durationMs: 185,
        pan: swishIdx % 2 === 0 ? 0.28 : -0.28,
      });
      swishIdx += 1;
    }
  }

  events.sort((a, b) => a.timeMs - b.timeMs);
  return events;
}

function renderSubSwell(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durSamples: number,
  gain: number,
  pan: number,
  sampleRateHz: number,
  rng: () => number,
): void {
  const totalLen = Math.min(left.length, right.length);
  const endSample = Math.min(totalLen, startSample + durSamples);
  if (endSample <= startSample) return;

  const panAngle = (clamp(pan, -1, 1) + 1) * (Math.PI * 0.25);
  const gainL = Math.cos(panAngle) * gain;
  const gainR = Math.sin(panAngle) * gain;

  let phase = 0;
  let airLp = 0;
  const invDur = 1 / Math.max(1, durSamples);
  const invSr = 1 / sampleRateHz;

  for (let i = startSample; i < endSample; i += 1) {
    const n = i - startSample;
    const u = n * invDur;

    // Smooth bloom envelope: gentle rise peaking at ~42%, lush tail decay
    const rise = u < 0.42 ? Math.sin((u / 0.42) * (Math.PI * 0.5)) : 1;
    const fall = u >= 0.42 ? Math.pow(1 - (u - 0.42) / 0.58, 1.65) : 1;
    const env = rise * fall;

    // Warm sub sweep 46Hz -> 66Hz
    const freq = 46 + 20 * u * (2 - u);
    phase += TWO_PI * freq * invSr;
    const sub = Math.sin(phase) * 0.86 + Math.sin(phase * 2) * 0.14;

    // Soft filtered breath air layer
    const white = rng() * 2 - 1;
    airLp += 0.08 * (white - airLp);
    const air = (white - airLp) * 0.09 * Math.sin(u * Math.PI);

    const sample = (sub + air) * env;
    left[i] += sample * gainL;
    right[i] += sample * gainR;
  }
}

function renderAiryWhoosh(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durSamples: number,
  gain: number,
  pan: number,
  sampleRateHz: number,
  rng: () => number,
): void {
  const totalLen = Math.min(left.length, right.length);
  const endSample = Math.min(totalLen, startSample + durSamples);
  if (endSample <= startSample) return;

  const invDur = 1 / Math.max(1, durSamples);
  const panStart = clamp(pan - 0.35, -0.9, 0.9);
  const panEnd = clamp(pan + 0.35, -0.9, 0.9);

  // Two-channel state-variable bandpass filters for wide stereo air motion
  let lowL = 0;
  let bandL = 0;
  let lowR = 0;
  let bandR = 0;
  const qDamp = 0.52;

  for (let i = startSample; i < endSample; i += 1) {
    const n = i - startSample;
    const u = n * invDur;

    // Bell envelope peaking slightly past center (cut anticipation)
    const env = Math.sin(Math.pow(u, 0.85) * Math.PI);

    // Bandpass sweep 360Hz -> 2100Hz -> 520Hz
    const cutoffHz =
      u < 0.52
        ? 360 + (2100 - 360) * Math.sin((u / 0.52) * (Math.PI * 0.5))
        : 520 + (2100 - 520) * Math.cos(((u - 0.52) / 0.48) * (Math.PI * 0.5));

    const f = Math.min(0.68, 2 * Math.sin((Math.PI * cutoffHz) / sampleRateHz));
    const nL = rng() * 2 - 1;
    const nR = rng() * 2 - 1;

    const highL = nL - lowL - qDamp * bandL;
    bandL += f * highL;
    lowL += f * bandL;

    const highR = nR - lowR - qDamp * bandR;
    bandR += f * highR;
    lowR += f * bandR;

    const curPan = panStart + (panEnd - panStart) * u;
    const panAngle = (curPan + 1) * (Math.PI * 0.25);
    const gL = Math.cos(panAngle) * gain * env * 1.35;
    const gR = Math.sin(panAngle) * gain * env * 1.35;

    left[i] += bandL * gL;
    right[i] += bandR * gR;
  }
}

function renderFeltTick(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durSamples: number,
  gain: number,
  pan: number,
  sampleRateHz: number,
  rng: () => number,
): void {
  const totalLen = Math.min(left.length, right.length);
  const endSample = Math.min(totalLen, startSample + durSamples);
  if (endSample <= startSample) return;

  const panAngle = (clamp(pan, -1, 1) + 1) * (Math.PI * 0.25);
  const gainL = Math.cos(panAngle) * gain;
  const gainR = Math.sin(panAngle) * gain;

  const invSr = 1 / sampleRateHz;
  let tapPhase = 0;
  let bodyPhase = 0;
  let lpNoise = 0;

  for (let i = startSample; i < endSample; i += 1) {
    const t = (i - startSample) * invSr;
    const attack = t < 0.0012 ? t / 0.0012 : 1;

    // Fast pitched felt/wood transient
    const tapFreq = 620 + 830 * Math.exp(-t * 320);
    tapPhase += TWO_PI * tapFreq * invSr;
    const tap = Math.sin(tapPhase) * Math.exp(-t * 145);

    // Warm damped body resonance
    bodyPhase += TWO_PI * 410 * invSr;
    const body = Math.sin(bodyPhase) * 0.55 * Math.exp(-t * 95);

    // Tiny filtered felt brush burst
    const rawNoise = rng() * 2 - 1;
    lpNoise += 0.28 * (rawNoise - lpNoise);
    const felt = lpNoise * 0.35 * Math.exp(-t * 360);

    const sample = (tap * 0.65 + body + felt) * attack;
    left[i] += sample * gainL;
    right[i] += sample * gainR;
  }
}

function renderGlassShimmer(
  left: Float32Array,
  right: Float32Array,
  startSample: number,
  durSamples: number,
  gain: number,
  pan: number,
  sampleRateHz: number,
): void {
  const totalLen = Math.min(left.length, right.length);
  const endSample = Math.min(totalLen, startSample + durSamples);
  if (endSample <= startSample) return;

  const panBias = clamp(pan, -1, 1);
  const biasL = Math.cos(((panBias + 1) * Math.PI) * 0.25);
  const biasR = Math.sin(((panBias + 1) * Math.PI) * 0.25);

  // Warm fifth + major-9th crystalline harmonics (C6, G6, C7, D7)
  const freqs = [1046.5, 1567.98, 2093.0, 2349.32];
  const weights = [0.42, 0.32, 0.16, 0.1];
  const detunes = [-0.0022, 0.0028, -0.0034, 0.0041];
  const invSr = 1 / sampleRateHz;
  const durSec = Math.max(0.1, durSamples * invSr);

  for (let i = startSample; i < endSample; i += 1) {
    const t = (i - startSample) * invSr;
    const u = t / durSec;

    // Gentle chime bloom and lush tail
    const attack = t < 0.025 ? t / 0.025 : 1;
    const decay = Math.exp(-t * 3.8) * (1 - u * 0.25);
    const env = attack * decay;

    // Subtle stereo chorus shimmer motion
    const modL = 0.85 + 0.15 * Math.sin(TWO_PI * 4.2 * t);
    const modR = 0.85 + 0.15 * Math.cos(TWO_PI * 4.5 * t);

    let sL = 0;
    let sR = 0;
    for (let h = 0; h < freqs.length; h += 1) {
      const f = freqs[h];
      const w = weights[h];
      const d = detunes[h];
      const pL = TWO_PI * f * t;
      const pR = TWO_PI * f * (1 + d) * t;
      sL += Math.sin(pL) * w;
      sR += Math.sin(pR) * w;
    }

    left[i] += sL * env * modL * gain * biasL * 1.25;
    right[i] += sR * env * modR * gain * biasR * 1.25;
  }
}

/**
 * Mixes synthesized stereo cinematic micro-SFX directly into `[left, right]` Float32Arrays.
 */
export function mixSoundFxIntoStereo(
  left: Float32Array,
  right: Float32Array,
  events: readonly SoundFxEvent[],
  sampleRateHz: number,
): void {
  if (events.length === 0 || left.length === 0 || right.length === 0) {
    return;
  }

  for (let idx = 0; idx < events.length; idx += 1) {
    const ev = events[idx];
    if (ev.gain <= 0 || ev.durationMs <= 0) continue;

    const startSample = Math.max(0, Math.round((ev.timeMs / 1000) * sampleRateHz));
    const durSamples = Math.max(1, Math.round((ev.durationMs / 1000) * sampleRateHz));
    if (startSample >= left.length) continue;

    const pan = ev.pan ?? 0;
    const seed =
      ((idx + 1) * 2654435761) ^
      (Math.round(ev.timeMs) * 1597334677) ^
      (ev.kind.charCodeAt(0) * 3812015801);
    const rng = createSeededRng(seed);

    switch (ev.kind) {
      case "sub-swell":
        renderSubSwell(left, right, startSample, durSamples, ev.gain, pan, sampleRateHz, rng);
        break;
      case "airy-whoosh":
        renderAiryWhoosh(left, right, startSample, durSamples, ev.gain, pan, sampleRateHz, rng);
        break;
      case "felt-tick":
        renderFeltTick(left, right, startSample, durSamples, ev.gain, pan, sampleRateHz, rng);
        break;
      case "glass-shimmer":
        renderGlassShimmer(left, right, startSample, durSamples, ev.gain, pan, sampleRateHz);
        break;
    }
  }
}
