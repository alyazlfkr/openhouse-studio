import type {
  CaptionCue,
  HookVariant,
  HookVariantId,
  HookVariantTimingsMap,
  Scene,
  SceneTiming,
  TimingMode,
  WordTimestamp,
} from "@revs/shared-types";
import { bytesToBase64, computeSha256Hex } from "./binary-utils.ts";
import { decodeWavPcm16, downmixToMonoPcm16, sliceWavSegment } from "./wav-utils.ts";

export interface ComputeTtsCacheKeyInput {
  normalizedScript: string;
  hookScripts?: string[];
  voiceName: string;
  stylePrompt: string;
  model: string;
}

export function computeTtsCacheKey(input: ComputeTtsCacheKeyInput): string {
  const payload = JSON.stringify({
    model: input.model.trim(),
    voiceName: input.voiceName.trim(),
    stylePrompt: input.stylePrompt.trim(),
    normalizedScript: input.normalizedScript.trim().replace(/\s+/g, " "),
    hookScripts: (input.hookScripts ?? []).map((h) => h.trim().replace(/\s+/g, " ")),
  });
  return computeSha256Hex(payload);
}

export function stripVocalActingCues(text: string): string {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface AlignAudioInput {
  wavBuffer: Uint8Array;
  scenes: Scene[];
  hookVariants?: HookVariant[];
  minPauseMs?: number;
  maxWordsPerCue?: number;
}

export interface AlignAudioResult {
  sceneTimings: SceneTiming[];
  hookVariantTimings?: HookVariantTimingsMap;
  captionCues: CaptionCue[];
  timingMode: TimingMode;
  totalDurationMs: number;
  sampleRateHz: number;
  detectedPauseCount: number;
}

interface EnergyFrame {
  startMs: number;
  endMs: number;
  midMs: number;
  rms: number;
}

interface PauseCandidate {
  startMs: number;
  endMs: number;
  midMs: number;
  durationMs: number;
}

interface SegmentSpec {
  kind: "scene" | "hook";
  id: string;
  hookId?: HookVariantId;
  cleanText: string;
  weight: number;
}

function computeRmsFrames(
  mono: Int16Array,
  sampleRateHz: number,
  frameMs = 20,
  hopMs = 10
): EnergyFrame[] {
  const frameLen = Math.max(1, Math.round((frameMs / 1000) * sampleRateHz));
  const hopLen = Math.max(1, Math.round((hopMs / 1000) * sampleRateHz));
  const frames: EnergyFrame[] = [];

  for (let start = 0; start < mono.length; start += hopLen) {
    const end = Math.min(mono.length, start + frameLen);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const normalized = mono[i] / 32768;
      sumSq += normalized * normalized;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    const startMs = (start / sampleRateHz) * 1000;
    const endMs = (end / sampleRateHz) * 1000;
    frames.push({
      startMs,
      endMs,
      midMs: (startMs + endMs) / 2,
      rms,
    });
    if (end >= mono.length) break;
  }

  return frames;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

function detectSpeechBoundsAndPauses(
  frames: EnergyFrame[],
  totalDurationMs: number,
  minPauseMs: number
): {
  speechStartMs: number;
  speechEndMs: number;
  hasSpeech: boolean;
  silenceThreshold: number;
  pauses: PauseCandidate[];
} {
  if (frames.length === 0 || totalDurationMs <= 0) {
    return {
      speechStartMs: 0,
      speechEndMs: Math.max(0, totalDurationMs),
      hasSpeech: false,
      silenceThreshold: 0.005,
      pauses: [],
    };
  }

  const rmsValues = frames.map((f) => f.rms);
  const p95 = percentile(rmsValues, 0.95);
  let maxRms = 0;
  for (let i = 0; i < rmsValues.length; i += 1) {
    if (rmsValues[i] > maxRms) {
      maxRms = rmsValues[i];
    }
  }
  const referenceLevel = Math.max(p95, maxRms * 0.75);

  if (referenceLevel < 0.004) {
    return {
      speechStartMs: 0,
      speechEndMs: totalDurationMs,
      hasSpeech: false,
      silenceThreshold: 0.004,
      pauses: [],
    };
  }

  const silenceThreshold = Math.max(0.004, referenceLevel * 0.085);

  let firstSpeechIdx = -1;
  let lastSpeechIdx = -1;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].rms >= silenceThreshold) {
      if (firstSpeechIdx === -1) firstSpeechIdx = i;
      lastSpeechIdx = i;
    }
  }

  if (firstSpeechIdx === -1 || lastSpeechIdx === -1) {
    return {
      speechStartMs: 0,
      speechEndMs: totalDurationMs,
      hasSpeech: false,
      silenceThreshold,
      pauses: [],
    };
  }

  const speechStartMs = Math.max(0, Math.round(frames[firstSpeechIdx].startMs));
  const speechEndMs = Math.min(totalDurationMs, Math.round(frames[lastSpeechIdx].endMs));

  const pauses: PauseCandidate[] = [];
  let silentRunStart: number | null = null;

  for (let i = firstSpeechIdx; i <= lastSpeechIdx; i++) {
    const isSilent = frames[i].rms < silenceThreshold;
    if (isSilent && silentRunStart === null) {
      silentRunStart = i;
    } else if (!isSilent && silentRunStart !== null) {
      const startMs = frames[silentRunStart].startMs;
      const endMs = frames[i - 1].endMs;
      const durationMs = endMs - startMs;
      if (durationMs >= minPauseMs) {
        pauses.push({
          startMs: Math.round(startMs),
          endMs: Math.round(endMs),
          midMs: Math.round((startMs + endMs) / 2),
          durationMs: Math.round(durationMs),
        });
      }
      silentRunStart = null;
    }
  }

  return {
    speechStartMs,
    speechEndMs,
    hasSpeech: true,
    silenceThreshold,
    pauses,
  };
}

function segmentHasSpeechEnergy(
  frames: EnergyFrame[],
  startMs: number,
  endMs: number,
  silenceThreshold: number
): boolean {
  for (const frame of frames) {
    if (frame.endMs < startMs) continue;
    if (frame.startMs > endMs) break;
    if (frame.rms >= silenceThreshold) return true;
  }
  return false;
}

function computeTextWeight(cleanText: string): number {
  const words = cleanText.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 1;
  const charCount = cleanText.replace(/\s+/g, "").length;
  const punctuationCount = (cleanText.match(/[.,!?;:]/g) ?? []).length;
  return Math.max(1, charCount + words.length * 1.5 + punctuationCount * 2);
}

function selectOptimalPausesDp(
  pauses: PauseCandidate[],
  expectedBoundariesMs: number[],
  activeDurationMs: number
): PauseCandidate[] | null {
  const K = expectedBoundariesMs.length;
  const M = pauses.length;
  if (K === 0) return [];
  if (M < K) return null;

  let maxPauseDur = 1;
  for (let i = 0; i < pauses.length; i += 1) {
    if (pauses[i].durationMs > maxPauseDur) {
      maxPauseDur = pauses[i].durationMs;
    }
  }
  const normSpan = Math.max(1, activeDurationMs);

  // dp[i][j] = min cost selecting (i+1) pauses with i-th boundary assigned to pause j
  const dp: number[][] = Array.from({ length: K }, () => Array<number>(M).fill(Infinity));
  const parent: number[][] = Array.from({ length: K }, () => Array<number>(M).fill(-1));

  const pauseCost = (boundaryIdx: number, pauseIdx: number): number => {
    const p = pauses[pauseIdx];
    const distNorm = Math.abs(p.midMs - expectedBoundariesMs[boundaryIdx]) / normSpan;
    const durationBonus = 0.08 * (1 - p.durationMs / maxPauseDur);
    return distNorm + durationBonus;
  };

  for (let j = 0; j <= M - K; j++) {
    dp[0][j] = pauseCost(0, j);
  }

  for (let i = 1; i < K; i++) {
    for (let j = i; j <= M - (K - i); j++) {
      let bestPrevCost = Infinity;
      let bestPrevIdx = -1;
      for (let prev = i - 1; prev < j; prev++) {
        if (dp[i - 1][prev] < bestPrevCost) {
          bestPrevCost = dp[i - 1][prev];
          bestPrevIdx = prev;
        }
      }
      if (bestPrevIdx !== -1) {
        dp[i][j] = bestPrevCost + pauseCost(i, j);
        parent[i][j] = bestPrevIdx;
      }
    }
  }

  let bestEndIdx = -1;
  let bestTotalCost = Infinity;
  for (let j = K - 1; j < M; j++) {
    if (dp[K - 1][j] < bestTotalCost) {
      bestTotalCost = dp[K - 1][j];
      bestEndIdx = j;
    }
  }

  if (bestEndIdx === -1 || !Number.isFinite(bestTotalCost)) {
    return null;
  }

  const chosen: PauseCandidate[] = new Array(K);
  let cursor = bestEndIdx;
  for (let i = K - 1; i >= 0; i--) {
    chosen[i] = pauses[cursor];
    cursor = parent[i][cursor];
  }

  return chosen;
}

function buildProportionalBoundaries(
  segments: SegmentSpec[],
  totalDurationMs: number
): Array<{ startMs: number; endMs: number }> {
  const totalWeight = segments.reduce((sum, s) => sum + s.weight, 0);
  const bounds: Array<{ startMs: number; endMs: number }> = [];
  let cumulative = 0;

  for (let i = 0; i < segments.length; i++) {
    const startMs =
      i === 0 ? 0 : bounds[i - 1].endMs;
    cumulative += segments[i].weight;
    const endMs =
      i === segments.length - 1
        ? totalDurationMs
        : Math.max(startMs, Math.min(totalDurationMs, Math.round((cumulative / totalWeight) * totalDurationMs)));
    bounds.push({ startMs, endMs });
  }

  return bounds;
}

function findActiveSpeechRangeInSlice(
  frames: EnergyFrame[],
  sliceStartMs: number,
  sliceEndMs: number,
  silenceThreshold: number
): { startMs: number; endMs: number } {
  let firstMs: number | null = null;
  let lastMs: number | null = null;

  for (const frame of frames) {
    if (frame.endMs < sliceStartMs) continue;
    if (frame.startMs > sliceEndMs) break;
    if (frame.rms >= silenceThreshold) {
      if (firstMs === null) {
        firstMs = Math.max(sliceStartMs, Math.round(frame.startMs));
      }
      lastMs = Math.min(sliceEndMs, Math.round(frame.endMs));
    }
  }

  if (firstMs !== null && lastMs !== null && lastMs > firstMs) {
    return { startMs: firstMs, endMs: lastMs };
  }
  return { startMs: sliceStartMs, endMs: sliceEndMs };
}

function buildWordTimestamps(
  words: string[],
  startMs: number,
  endMs: number
): WordTimestamp[] {
  if (words.length === 0) return [];
  const span = Math.max(0, endMs - startMs);
  const weights = words.map((w) => {
    const bareLen = w.replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, "").length;
    const hasTrailingPause = /[.,!?;:]$/.test(w) ? 1.5 : 0;
    return Math.max(1, bareLen) + hasTrailingPause;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const result: WordTimestamp[] = [];
  let acc = 0;
  for (let i = 0; i < words.length; i++) {
    const wStart = i === 0 ? startMs : result[i - 1].endMs;
    acc += weights[i];
    const wEnd =
      i === words.length - 1
        ? endMs
        : Math.max(wStart, Math.min(endMs, Math.round(startMs + (acc / totalWeight) * span)));
    result.push({
      word: words[i],
      startMs: wStart,
      endMs: wEnd,
    });
  }

  return result;
}

function buildCaptionCuesForScene(
  scene: Scene,
  sceneStartMs: number,
  sceneEndMs: number,
  activeStartMs: number,
  activeEndMs: number,
  timingMode: TimingMode,
  maxWordsPerCue: number
): CaptionCue[] {
  const cleanText = stripVocalActingCues(scene.spokenText || scene.normalizedSpokenText);
  const words = cleanText.split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return [];
  }

  const clampedStart = Math.max(sceneStartMs, Math.min(activeStartMs, sceneEndMs));
  const clampedEnd = Math.max(clampedStart, Math.min(activeEndMs, sceneEndMs));
  const allWordTimestamps = buildWordTimestamps(words, clampedStart, clampedEnd);

  const cues: CaptionCue[] = [];
  const chunkLimit = Math.max(1, maxWordsPerCue);
  let chunkIdx = 0;

  for (let i = 0; i < allWordTimestamps.length; i += chunkLimit) {
    const slice = allWordTimestamps.slice(i, i + chunkLimit);
    const cueStart = slice[0].startMs;
    const cueEnd = slice[slice.length - 1].endMs;
    cues.push({
      id: `cue_${scene.id}_${chunkIdx}`,
      sceneId: scene.id,
      text: slice.map((w) => w.word).join(" "),
      startMs: cueStart,
      endMs: cueEnd,
      timingMode,
      words: slice,
    });
    chunkIdx++;
  }

  return cues;
}

export function alignAudioToScenesAndWords(input: AlignAudioInput): AlignAudioResult {
  const decoded = decodeWavPcm16(input.wavBuffer);
  const mono = downmixToMonoPcm16(decoded.samples, decoded.channels);
  const totalDurationMs = decoded.durationMs;
  const minPauseMs = input.minPauseMs ?? 160;
  const maxWordsPerCue = input.maxWordsPerCue ?? 9;

  const hookVariants = input.hookVariants ?? [];
  const segments: SegmentSpec[] = [
    ...input.scenes.map((scene) => {
      const cleanText = stripVocalActingCues(
        scene.normalizedSpokenText || scene.spokenText
      );
      return {
        kind: "scene" as const,
        id: scene.id,
        cleanText,
        weight: computeTextWeight(cleanText),
      };
    }),
    ...hookVariants.map((hook) => {
      const cleanText = stripVocalActingCues(
        hook.normalizedSpokenText || hook.spokenText
      );
      return {
        kind: "hook" as const,
        id: `hook_${hook.id}`,
        hookId: hook.id,
        cleanText,
        weight: computeTextWeight(cleanText),
      };
    }),
  ];

  if (segments.length === 0) {
    return {
      sceneTimings: [],
      captionCues: [],
      timingMode: "estimated",
      totalDurationMs,
      sampleRateHz: decoded.sampleRateHz,
      detectedPauseCount: 0,
    };
  }

  const frames = computeRmsFrames(mono, decoded.sampleRateHz);
  const { speechStartMs, speechEndMs, hasSpeech, silenceThreshold, pauses } =
    detectSpeechBoundsAndPauses(frames, totalDurationMs, minPauseMs);

  let segmentBounds: Array<{ startMs: number; endMs: number }>;
  let timingMode: TimingMode = "estimated";

  if (segments.length === 1) {
    segmentBounds = [{ startMs: 0, endMs: totalDurationMs }];
    timingMode = hasSpeech && totalDurationMs > 0 ? "measured" : "estimated";
  } else if (hasSpeech && pauses.length >= segments.length - 1) {
    const activeDurationMs = Math.max(1, speechEndMs - speechStartMs);
    const totalWeight = segments.reduce((sum, s) => sum + s.weight, 0);

    const expectedBoundariesMs: number[] = [];
    let cumulative = 0;
    for (let i = 0; i < segments.length - 1; i++) {
      cumulative += segments[i].weight;
      expectedBoundariesMs.push(
        speechStartMs + (cumulative / totalWeight) * activeDurationMs
      );
    }

    const selected = selectOptimalPausesDp(
      pauses,
      expectedBoundariesMs,
      activeDurationMs
    );

    let validMeasured = false;
    let candidateBounds: Array<{ startMs: number; endMs: number }> = [];

    if (selected && selected.length === segments.length - 1) {
      candidateBounds = [];
      let prevBoundary = 0;
      for (let i = 0; i < segments.length; i++) {
        const endBoundary =
          i === segments.length - 1 ? totalDurationMs : selected[i].midMs;
        candidateBounds.push({ startMs: prevBoundary, endMs: endBoundary });
        prevBoundary = endBoundary;
      }

      const exactPauseCountMatch = pauses.length === segments.length - 1;
      const allMonotonicAndActive = candidateBounds.every((b) => {
        const dur = b.endMs - b.startMs;
        return (
          dur >= 100 &&
          segmentHasSpeechEnergy(frames, b.startMs, b.endMs, silenceThreshold)
        );
      });

      const maxDeviationRatio = selected.reduce((maxDev, pause, idx) => {
        const dev = Math.abs(pause.midMs - expectedBoundariesMs[idx]) / activeDurationMs;
        return Math.max(maxDev, dev);
      }, 0);

      if (
        allMonotonicAndActive &&
        (exactPauseCountMatch || maxDeviationRatio <= 0.35)
      ) {
        validMeasured = true;
      }
    }

    if (validMeasured) {
      segmentBounds = candidateBounds;
      timingMode = "measured";
    } else {
      segmentBounds = buildProportionalBoundaries(segments, totalDurationMs);
      timingMode = "estimated";
    }
  } else {
    segmentBounds = buildProportionalBoundaries(segments, totalDurationMs);
    timingMode = "estimated";
  }

  const sceneTimings: SceneTiming[] = [];
  const captionCues: CaptionCue[] = [];
  const hookVariantTimings: HookVariantTimingsMap = {};

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const bound = segmentBounds[i];
    if (seg.kind === "scene") {
      const scene = input.scenes[i];
      sceneTimings.push({
        sceneId: scene.id,
        startMs: bound.startMs,
        endMs: bound.endMs,
      });

      const activeRange = hasSpeech
        ? findActiveSpeechRangeInSlice(
            frames,
            bound.startMs,
            bound.endMs,
            silenceThreshold
          )
        : bound;

      const cues = buildCaptionCuesForScene(
        scene,
        bound.startMs,
        bound.endMs,
        activeRange.startMs,
        activeRange.endMs,
        timingMode,
        maxWordsPerCue
      );
      captionCues.push(...cues);
    } else if (seg.hookId) {
      const slicedWav = sliceWavSegment(input.wavBuffer, bound.startMs, bound.endMs);
      hookVariantTimings[seg.hookId] = {
        startMs: bound.startMs,
        endMs: bound.endMs,
        audioBase64: bytesToBase64(slicedWav),
      };
    }
  }

  return {
    sceneTimings,
    ...(hookVariants.length > 0 ? { hookVariantTimings } : {}),
    captionCues,
    timingMode,
    totalDurationMs,
    sampleRateHz: decoded.sampleRateHz,
    detectedPauseCount: pauses.length,
  };
}
