import type {
  BgmTrack,
  CaptionCue,
  CreativeArchetype,
  InvalidationFlags,
  KenBurnsMove,
  MediaAsset,
  ProjectState,
  RoomCategory,
  Scene,
  SceneBeatRole,
  TimelineShot,
  VoiceSynthesisResult,
} from "@revs/shared-types";
import { stripVocalCues } from "./locale-packs/index.ts";

export interface BuildTimelinePlanInput {
  scenes: Scene[];
  assets: MediaAsset[];
  archetype: CreativeArchetype;
  beatSyncEnabled: boolean;
  bgmTrack?: BgmTrack;
  voiceResult?: VoiceSynthesisResult;
}

export interface TimelinePlanResult {
  shots: TimelineShot[];
  captionCues: CaptionCue[];
}

const KEN_BURNS_CYCLE: readonly KenBurnsMove[] = [
  "push-in",
  "pan-right",
  "pull-out",
  "pan-left",
  "drift-focus",
];

const PREFERRED_ROOMS_BY_ROLE: Record<SceneBeatRole, RoomCategory[]> = {
  "cold-open": ["facade", "pool", "living", "outdoor"],
  hook: ["facade", "living", "pool", "outdoor"],
  "hero-space": ["living", "pool", "kitchen", "bedroom"],
  specs: ["bedroom", "kitchen", "bathroom", "floorplan", "living"],
  "location-lifestyle": ["outdoor", "facility", "facade", "pool"],
  "promo-proof": ["facade", "living", "pool", "kitchen"],
  "cta-end-card": ["facade", "outdoor", "living", "pool"],
};

export const JUMP_CUT_DHASH_THRESHOLD = 10;
export const DEFAULT_PUNCH_IN_SCALE = 1.14;

/**
 * Computes bitwise Hamming distance between two hexadecimal 64-bit dHash strings.
 * Returns `Infinity` if either hash is empty or malformed.
 */
export function hammingDistanceHex64(hexA?: string, hexB?: string): number {
  if (!hexA || !hexB) return Number.POSITIVE_INFINITY;
  const cleanA = hexA.trim().replace(/^0x/i, "");
  const cleanB = hexB.trim().replace(/^0x/i, "");
  if (!/^[0-9a-f]+$/i.test(cleanA) || !/^[0-9a-f]+$/i.test(cleanB)) {
    return Number.POSITIVE_INFINITY;
  }

  let xor = BigInt(`0x${cleanA}`) ^ BigInt(`0x${cleanB}`);
  let distance = 0;
  while (xor > 0n) {
    xor &= xor - 1n;
    distance += 1;
  }
  return distance;
}

function getAestheticScore(asset: MediaAsset): number {
  return asset.analysis?.aestheticScore ?? 65;
}

function getAssetQualityScore(
  asset: MediaAsset,
  beatRole: SceneBeatRole,
  archetype: CreativeArchetype,
  usageCount: number
): number {
  let score = getAestheticScore(asset);
  const preferredRooms = PREFERRED_ROOMS_BY_ROLE[beatRole];
  const roomIdx = preferredRooms.indexOf(asset.inferredCategory);
  if (roomIdx >= 0) {
    score += 22 - roomIdx * 4;
  }

  if (asset.analysis?.motionKind === "shaky") {
    score -= 28;
  } else if (asset.analysis?.motionKind === "steady-move") {
    score += 6;
  }

  if (archetype === "photo-to-reel" && asset.kind === "photo") {
    score += 14;
  } else if (archetype !== "photo-to-reel" && asset.kind === "video") {
    score += 8;
  }

  // Strongly encourage visual variety across shots
  score -= usageCount * 26;
  return score;
}

function findHeroColdOpenAsset(assets: MediaAsset[], archetype: CreativeArchetype): MediaAsset | undefined {
  if (archetype !== "architectural-luxury" && archetype !== "lifestyle-commute") {
    return undefined;
  }
  const eligible = assets
    .filter((a) => (a.analysis?.aestheticScore ?? 0) >= 82 && a.analysis?.motionKind !== "shaky")
    .sort((a, b) => getAestheticScore(b) - getAestheticScore(a));
  return eligible[0];
}

function pickBestAsset(
  assets: MediaAsset[],
  beatRole: SceneBeatRole,
  archetype: CreativeArchetype,
  usageMap: Map<string, number>,
  avoidAssetId?: string,
  avoidDHash?: string
): MediaAsset {
  const ranked = [...assets].sort((a, b) => {
    let scoreA = getAssetQualityScore(a, beatRole, archetype, usageMap.get(a.id) ?? 0);
    let scoreB = getAssetQualityScore(b, beatRole, archetype, usageMap.get(b.id) ?? 0);

    if (avoidAssetId && a.id === avoidAssetId) scoreA -= 80;
    if (avoidAssetId && b.id === avoidAssetId) scoreB -= 80;

    if (avoidDHash) {
      if (hammingDistanceHex64(a.analysis?.dHashHex, avoidDHash) <= JUMP_CUT_DHASH_THRESHOLD) {
        scoreA -= 65;
      }
      if (hammingDistanceHex64(b.analysis?.dHashHex, avoidDHash) <= JUMP_CUT_DHASH_THRESHOLD) {
        scoreB -= 65;
      }
    }

    return scoreB - scoreA;
  });

  return ranked[0];
}

function computeSourceWindow(
  asset: MediaAsset,
  shotDurationMs: number,
  offsetMs = 0
): { sourceStartMs: number; sourceEndMs: number } {
  const safeShotDuration =
    Number.isFinite(shotDurationMs) && shotDurationMs > 0 ? shotDurationMs : 1000;
  if (
    asset.kind === "photo" ||
    !Number.isFinite(asset.durationMs) ||
    asset.durationMs <= 0
  ) {
    return { sourceStartMs: 0, sourceEndMs: Math.round(Math.max(1000, safeShotDuration)) };
  }

  const bestStart = asset.analysis?.bestWindowStartMs ?? 0;
  const bestEnd = asset.analysis?.bestWindowEndMs ?? asset.durationMs;
  const maxValidStart = Math.max(0, asset.durationMs - safeShotDuration);

  let start = bestStart + offsetMs;
  if (start + safeShotDuration > bestEnd && offsetMs === 0) {
    start = Math.min(bestStart, maxValidStart);
  }
  start = Math.max(0, Math.min(start, maxValidStart));
  const end = Math.min(asset.durationMs, start + safeShotDuration);
  const minWindow = Math.min(200, asset.durationMs);

  return {
    sourceStartMs: Math.round(start),
    sourceEndMs: Math.round(Math.min(asset.durationMs, Math.max(start + minWindow, end))),
  };
}

function snapToNearestBeat(
  targetMs: number,
  beatTimestampsMs: number[],
  minAllowedMs: number,
  maxAllowedMs: number,
  toleranceMs = 260
): number {
  let best = targetMs;
  let bestDiff = toleranceMs + 1;

  for (const beat of beatTimestampsMs) {
    if (beat < minAllowedMs || beat > maxAllowedMs) continue;
    const diff = Math.abs(beat - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = beat;
    }
  }
  return Math.round(best);
}

function computeSceneWindows(
  scenes: Scene[],
  archetype: CreativeArchetype,
  voiceResult?: VoiceSynthesisResult
): Array<{ scene: Scene; startMs: number; endMs: number }> {
  const voiceTimingBySceneId = new Map(
    (voiceResult?.sceneTimings ?? []).map((t) => [t.sceneId, t])
  );

  const windows: Array<{ scene: Scene; startMs: number; endMs: number }> = [];
  let cursorMs = 0;

  const safeRawDurations = scenes.map((scene) =>
    typeof scene.durationMs === "number" &&
    Number.isFinite(scene.durationMs) &&
    scene.durationMs > 0
      ? scene.durationMs
      : 3000
  );
  const defaultMaxPerScene = archetype === "architectural-luxury" ? 4800 : 4200;
  const totalSafeRawMs = safeRawDurations.reduce((sum, d) => sum + d, 0);
  const hasScaledUnvoicedTarget =
    !(voiceResult?.sceneTimings && voiceResult.sceneTimings.length > 0) &&
    (safeRawDurations.some((d) => d > defaultMaxPerScene) ||
      totalSafeRawMs > scenes.length * 4400);

  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const measured = voiceTimingBySceneId.get(scene.id);
    if (
      measured &&
      Number.isFinite(measured.startMs) &&
      Number.isFinite(measured.endMs) &&
      measured.endMs > measured.startMs
    ) {
      const startMs = Math.max(cursorMs, Math.round(measured.startMs));
      const endMs = Math.max(startMs + 500, Math.round(measured.endMs));
      windows.push({ scene, startMs, endMs });
      cursorMs = endMs;
      continue;
    }

    // Apply archetype dynamic pacing curve when unvoiced unless scenes were explicitly
    // scaled (e.g. 30s/45s target duration) or manually duration-edited by the user.
    let duration = safeRawDurations[i];
    const preserveExplicitDuration =
      hasScaledUnvoicedTarget || scene.provenance === "user-edited";
    if (!preserveExplicitDuration) {
      if (
        scene.beatRole === "cold-open" ||
        (archetype === "architectural-luxury" && scene.beatRole === "hero-space")
      ) {
        duration = Math.max(3500, Math.min(4500, duration));
      } else if (archetype === "scroll-stopper-promo" && scene.beatRole !== "cta-end-card") {
        duration = Math.max(1500, Math.min(3400, duration));
      } else if (scene.beatRole === "cta-end-card") {
        duration = Math.max(3000, Math.min(4200, duration));
      }
    } else {
      duration = Math.max(500, Math.min(60_000, duration));
    }

    const startMs = cursorMs;
    const endMs = Math.round(startMs + Math.max(500, duration));
    windows.push({ scene, startMs, endMs });
    cursorMs = endMs;
  }

  return windows;
}

function shouldSplitIntoFastCuts(
  scene: Scene,
  sceneDurationMs: number,
  archetype: CreativeArchetype,
  beatSyncEnabled: boolean,
  assetCount: number
): boolean {
  if (assetCount < 2) return false;
  if (scene.beatRole === "cold-open" || scene.beatRole === "cta-end-card") return false;
  if (archetype === "architectural-luxury" && scene.beatRole === "hero-space") return false;

  if (archetype === "scroll-stopper-promo") {
    return sceneDurationMs >= 2600;
  }
  if (beatSyncEnabled && (archetype === "investor-spec" || archetype === "lifestyle-commute")) {
    return sceneDurationMs >= 3200;
  }
  return false;
}

function splitSceneIntoShotRanges(
  startMs: number,
  endMs: number,
  beatSyncEnabled: boolean,
  bgmTrack?: BgmTrack
): Array<{ startMs: number; endMs: number }> {
  const duration = endMs - startMs;
  const targetCutMs = 1550; // center of 1300-1800ms fast-cut range
  const count = Math.max(2, Math.round(duration / targetCutMs));
  const rawStep = duration / count;
  const beats = beatSyncEnabled && bgmTrack ? bgmTrack.beatTimestampsMs : [];

  const cutPoints: number[] = [startMs];
  for (let i = 1; i < count; i += 1) {
    const rawCut = startMs + rawStep * i;
    const prevCut = cutPoints[cutPoints.length - 1];
    const minCut = prevCut + 1300;
    const maxCut = endMs - 1300 * (count - i);

    if (maxCut <= minCut) {
      cutPoints.push(Math.round(rawCut));
      continue;
    }

    const clamped = Math.max(minCut, Math.min(maxCut, rawCut));
    const snapped =
      beats.length > 0 ? snapToNearestBeat(clamped, beats, minCut, maxCut, 260) : Math.round(clamped);
    cutPoints.push(snapped);
  }
  cutPoints.push(endMs);

  const ranges: Array<{ startMs: number; endMs: number }> = [];
  for (let i = 0; i < cutPoints.length - 1; i += 1) {
    ranges.push({ startMs: cutPoints[i], endMs: cutPoints[i + 1] });
  }
  return ranges;
}

function repairJumpCuts(shots: TimelineShot[], assets: MediaAsset[]): TimelineShot[] {
  if (shots.length <= 1) return shots;
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const repaired = shots.map((s) => ({ ...s }));

  for (let i = 1; i < repaired.length; i += 1) {
    const prev = repaired[i - 1];
    const curr = repaired[i];
    const prevAsset = assetById.get(prev.assetId);
    const currAsset = assetById.get(curr.assetId);
    if (!prevAsset || !currAsset) continue;

    const sameAsset = prev.assetId === curr.assetId;
    const dHashDist = hammingDistanceHex64(
      prevAsset.analysis?.dHashHex,
      currAsset.analysis?.dHashHex
    );
    const visuallySimilar = dHashDist <= JUMP_CUT_DHASH_THRESHOLD;

    if (!sameAsset && !visuallySimilar) {
      continue;
    }

    const shotDuration = Math.max(500, curr.timelineEndMs - curr.timelineStartMs);

    // Step 1: Try swapping to an alternative visually distinct asset
    const alternative = assets
      .filter((candidate) => {
        if (candidate.id === prev.assetId || candidate.id === curr.assetId) return false;
        const distFromPrev = hammingDistanceHex64(
          prevAsset.analysis?.dHashHex,
          candidate.analysis?.dHashHex
        );
        return distFromPrev > JUMP_CUT_DHASH_THRESHOLD;
      })
      .sort((a, b) => getAestheticScore(b) - getAestheticScore(a))[0];

    if (alternative) {
      const nextWindow = computeSourceWindow(alternative, shotDuration, 0);
      curr.assetId = alternative.id;
      curr.kind = alternative.kind;
      curr.sourceStartMs = nextWindow.sourceStartMs;
      curr.sourceEndMs = nextWindow.sourceEndMs;
      if (alternative.kind === "video") {
        curr.kenBurns = undefined;
      } else if (!curr.kenBurns) {
        curr.kenBurns = KEN_BURNS_CYCLE[i % KEN_BURNS_CYCLE.length];
      }
      continue;
    }

    // Step 2: If the SAME video asset repeats with room >= 1500ms away, shift source window
    if (sameAsset && currAsset.kind === "video" && currAsset.durationMs >= shotDuration + 1500) {
      const afterPrevStart = prev.sourceEndMs + 1500;
      const beforePrevStart = prev.sourceStartMs - shotDuration - 1500;

      if (afterPrevStart + shotDuration <= currAsset.durationMs) {
        curr.sourceStartMs = Math.round(afterPrevStart);
        curr.sourceEndMs = Math.round(afterPrevStart + shotDuration);
        continue;
      }
      if (beforePrevStart >= 0) {
        curr.sourceStartMs = Math.round(beforePrevStart);
        curr.sourceEndMs = Math.round(beforePrevStart + shotDuration);
        continue;
      }
    }

    // Step 3: Editorial punch-in fallback to mask jump cut with distinct framing scale
    curr.punchIn = prev.punchIn <= 1.05 ? DEFAULT_PUNCH_IN_SCALE : 1.0;
    if (curr.punchIn === 1.0 && prev.punchIn === 1.0) {
      curr.punchIn = DEFAULT_PUNCH_IN_SCALE;
    }
  }

  return repaired;
}

function buildCaptionCues(
  sceneWindows: Array<{ scene: Scene; startMs: number; endMs: number }>,
  voiceResult?: VoiceSynthesisResult
): CaptionCue[] {
  if (voiceResult && voiceResult.captionCues.length > 0) {
    return voiceResult.captionCues.map((cue) => ({
      ...cue,
      timingMode: cue.timingMode ?? voiceResult.timingMode,
      words: cue.words ? cue.words.map((w) => ({ ...w })) : undefined,
    }));
  }

  const cues: CaptionCue[] = [];
  let cueCounter = 1;

  for (const { scene, startMs, endMs } of sceneWindows) {
    const cleanText = stripVocalCues(scene.spokenText);
    if (!cleanText) continue;

    // Split longer narration into concise subtitle chunks (~9 words max per cue)
    const words = cleanText.split(/\s+/).filter(Boolean);
    const maxWordsPerCue = 9;
    const chunks: string[] = [];
    for (let i = 0; i < words.length; i += maxWordsPerCue) {
      chunks.push(words.slice(i, i + maxWordsPerCue).join(" "));
    }

    const totalWords = Math.max(1, words.length);
    const spanMs = Math.max(300, endMs - startMs);
    let chunkCursor = startMs;

    for (let c = 0; c < chunks.length; c += 1) {
      const chunkText = chunks[c];
      const chunkWordCount = chunkText.split(/\s+/).filter(Boolean).length;
      const chunkEnd =
        c === chunks.length - 1
          ? endMs
          : Math.round(chunkCursor + (spanMs * chunkWordCount) / totalWords);

      cues.push({
        id: `cue_${cueCounter}`,
        sceneId: scene.id,
        text: chunkText,
        startMs: Math.round(chunkCursor),
        endMs: Math.max(Math.round(chunkCursor) + 250, Math.round(chunkEnd)),
        timingMode: "estimated",
      });
      cueCounter += 1;
      chunkCursor = chunkEnd;
    }
  }

  return cues;
}

export function buildTimelinePlan(input: BuildTimelinePlanInput): TimelinePlanResult {
  const { scenes, assets, archetype, beatSyncEnabled, bgmTrack, voiceResult } = input;
  const sceneWindows = computeSceneWindows(scenes, archetype, voiceResult);
  const captionCues = buildCaptionCues(sceneWindows, voiceResult);

  if (assets.length === 0 || scenes.length === 0) {
    return { shots: [], captionCues };
  }

  const heroColdOpenAsset = findHeroColdOpenAsset(assets, archetype);
  const usageMap = new Map<string, number>();
  const rawShots: TimelineShot[] = [];
  let shotCounter = 1;
  let lastPhotoKenBurnsIndex = -1;
  let prevAssetId: string | undefined;
  let prevDHash: string | undefined;

  for (let sIdx = 0; sIdx < sceneWindows.length; sIdx += 1) {
    const { scene, startMs, endMs } = sceneWindows[sIdx];
    const sceneDuration = endMs - startMs;

    const ranges = shouldSplitIntoFastCuts(
      scene,
      sceneDuration,
      archetype,
      beatSyncEnabled,
      assets.length
    )
      ? splitSceneIntoShotRanges(startMs, endMs, beatSyncEnabled, bgmTrack)
      : [{ startMs, endMs }];

    for (let rIdx = 0; rIdx < ranges.length; rIdx += 1) {
      const range = ranges[rIdx];
      const shotDuration = Math.max(500, range.endMs - range.startMs);

      let chosenAsset: MediaAsset;
      if (sIdx === 0 && rIdx === 0 && heroColdOpenAsset) {
        chosenAsset = heroColdOpenAsset;
      } else {
        chosenAsset = pickBestAsset(
          assets,
          scene.beatRole,
          archetype,
          usageMap,
          prevAssetId,
          prevDHash
        );
      }

      const prevUses = usageMap.get(chosenAsset.id) ?? 0;
      usageMap.set(chosenAsset.id, prevUses + 1);

      const sourceOffset = prevUses > 0 ? prevUses * 1800 : 0;
      const { sourceStartMs, sourceEndMs } = computeSourceWindow(
        chosenAsset,
        shotDuration,
        sourceOffset
      );

      let kenBurns: KenBurnsMove | undefined;
      if (chosenAsset.kind === "photo") {
        lastPhotoKenBurnsIndex = (lastPhotoKenBurnsIndex + 1) % KEN_BURNS_CYCLE.length;
        kenBurns = KEN_BURNS_CYCLE[lastPhotoKenBurnsIndex];
      }

      const transitionIn: "cut" | "dissolve" =
        rawShots.length === 0
          ? "cut"
          : archetype === "architectural-luxury" ||
              archetype === "photo-to-reel" ||
              scene.beatRole === "cta-end-card"
            ? "dissolve"
            : "cut";

      rawShots.push({
        id: `shot_${shotCounter}`,
        sceneId: scene.id,
        assetId: chosenAsset.id,
        kind: chosenAsset.kind,
        timelineStartMs: range.startMs,
        timelineEndMs: range.endMs,
        sourceStartMs,
        sourceEndMs,
        punchIn: 1.0,
        kenBurns,
        transitionIn,
        pinned: false,
      });

      shotCounter += 1;
      prevAssetId = chosenAsset.id;
      prevDHash = chosenAsset.analysis?.dHashHex;
    }
  }

  const repairedShots = repairJumpCuts(rawShots, assets);

  // Enforce photo Ken Burns non-repetition across adjacent photo shots after any swaps
  let lastKb: KenBurnsMove | undefined;
  for (let i = 0; i < repairedShots.length; i += 1) {
    const shot = repairedShots[i];
    if (shot.kind === "photo") {
      if (!shot.kenBurns || shot.kenBurns === lastKb) {
        const currentIdx = shot.kenBurns ? KEN_BURNS_CYCLE.indexOf(shot.kenBurns) : i;
        shot.kenBurns = KEN_BURNS_CYCLE[(currentIdx + 1) % KEN_BURNS_CYCLE.length];
      }
      lastKb = shot.kenBurns;
    } else {
      shot.kenBurns = undefined;
      lastKb = undefined;
    }
  }

  return { shots: repairedShots, captionCues };
}

function stableJson(value: unknown): string {
  return JSON.stringify(value);
}

function extractSceneSpeechSignature(scenes: Scene[]): string {
  return stableJson(
    scenes.map((s) => ({
      id: s.id,
      spokenText: s.spokenText,
      normalizedSpokenText: s.normalizedSpokenText,
      vocalActingCue: s.vocalActingCue ?? "",
    }))
  );
}

function extractSceneVisualSignature(scenes: Scene[]): string {
  return stableJson(
    scenes.map((s) => ({
      id: s.id,
      headlineText: s.headlineText ?? "",
      subheadlineText: s.subheadlineText ?? "",
      kickerText: s.kickerText ?? "",
      badgeText: s.badgeText ?? "",
      listItems: s.listItems ?? [],
      specPairs: s.specPairs ?? [],
      blockType: s.blockType,
      textZone: s.textZone,
      entranceMotion: s.entranceMotion,
    }))
  );
}

function extractSceneDurationSignature(scenes: Scene[]): string {
  return stableJson(scenes.map((s) => ({ id: s.id, durationMs: s.durationMs, beatRole: s.beatRole })));
}

/**
 * Selective Invalidation DAG:
 * - Voice synthesis is invalidated ONLY when spoken copy, locale, voiceConfig, or A/B hook speech changes.
 * - Look, BrandKit, BGM, captionSize, safeZonePlatform, visual overlay edits, and shot edits NEVER mark `voiceStale = true`.
 */
export function computeInvalidation(prev: ProjectState, next: ProjectState): InvalidationFlags {
  let voiceStale = false;
  let timelineStale = false;
  let exportStale = false;
  const reasons: string[] = [];

  // --- Layer 1: Voice-invalidating changes ---
  if (prev.locale !== next.locale) {
    voiceStale = true;
    timelineStale = true;
    exportStale = true;
    reasons.push("locale-changed");
  }

  if (stableJson(prev.voiceConfig) !== stableJson(next.voiceConfig)) {
    voiceStale = true;
    timelineStale = true;
    exportStale = true;
    reasons.push("voice-config-changed");
  }

  if (extractSceneSpeechSignature(prev.scenes) !== extractSceneSpeechSignature(next.scenes)) {
    voiceStale = true;
    timelineStale = true;
    exportStale = true;
    reasons.push("scene-speech-changed");
  }

  if (prev.enableAbHooks !== next.enableAbHooks && next.enableAbHooks) {
    const hasAllHookAudio = Boolean(
      next.voiceResult?.hookVariantTimings?.A &&
        next.voiceResult?.hookVariantTimings?.B &&
        next.voiceResult?.hookVariantTimings?.C
    );
    if (!hasAllHookAudio) {
      voiceStale = true;
      exportStale = true;
      reasons.push("ab-hooks-enabled");
    }
  }

  if (next.enableAbHooks) {
    const prevHooksSpeech = stableJson(
      prev.hookVariants.map((h) => ({
        id: h.id,
        spokenText: h.spokenText,
        normalizedSpokenText: h.normalizedSpokenText,
        vocalActingCue: h.vocalActingCue ?? "",
      }))
    );
    const nextHooksSpeech = stableJson(
      next.hookVariants.map((h) => ({
        id: h.id,
        spokenText: h.spokenText,
        normalizedSpokenText: h.normalizedSpokenText,
        vocalActingCue: h.vocalActingCue ?? "",
      }))
    );
    if (prevHooksSpeech !== nextHooksSpeech) {
      voiceStale = true;
      exportStale = true;
      reasons.push("hook-variant-speech-changed");
    }
  }

  // --- Layer 2: Timeline-invalidating changes (NEVER invalidate voice) ---
  if (prev.archetype !== next.archetype) {
    timelineStale = true;
    exportStale = true;
    reasons.push("archetype-changed");
  }

  if (prev.beatSyncEnabled !== next.beatSyncEnabled) {
    timelineStale = true;
    exportStale = true;
    reasons.push("beat-sync-toggled");
  }

  if (prev.bgmTrackId !== next.bgmTrackId) {
    if (next.beatSyncEnabled) {
      timelineStale = true;
    }
    exportStale = true;
    reasons.push("bgm-track-changed");
  }

  if (stableJson(prev.assets) !== stableJson(next.assets)) {
    timelineStale = true;
    exportStale = true;
    reasons.push("assets-changed");
  }

  if (extractSceneDurationSignature(prev.scenes) !== extractSceneDurationSignature(next.scenes)) {
    timelineStale = true;
    exportStale = true;
    reasons.push("scene-timing-changed");
  }

  if (prev.voiceResult?.cacheKey !== next.voiceResult?.cacheKey) {
    timelineStale = true;
    exportStale = true;
    reasons.push("voice-result-updated");
  }

  // --- Layer 3: Export-only visual/mix/edit changes (NEVER invalidate voice or timeline) ---
  if (prev.lookId !== next.lookId) {
    exportStale = true;
    reasons.push("look-changed");
  }

  if ((prev.colorGrade ?? "original") !== (next.colorGrade ?? "original")) {
    exportStale = true;
    reasons.push("color-grade-changed");
  }

  if (stableJson(prev.brandKit) !== stableJson(next.brandKit)) {
    exportStale = true;
    reasons.push("brand-kit-changed");
  }

  if (prev.bgmVolume !== next.bgmVolume) {
    exportStale = true;
    reasons.push("bgm-volume-changed");
  }

  if (prev.captionSize !== next.captionSize) {
    exportStale = true;
    reasons.push("caption-size-changed");
  }

  if (prev.aspectRatio !== next.aspectRatio) {
    exportStale = true;
    reasons.push("aspect-ratio-changed");
  }

  if (prev.captionStyle !== next.captionStyle) {
    exportStale = true;
    reasons.push("caption-style-changed");
  }

  if (prev.safeZonePlatform !== next.safeZonePlatform) {
    exportStale = true;
    reasons.push("safe-zone-changed");
  }

  if (prev.activeHookId !== next.activeHookId) {
    exportStale = true;
    reasons.push("active-hook-switched");
  }

  if (stableJson(prev.shots) !== stableJson(next.shots)) {
    exportStale = true;
    reasons.push("shots-edited");
  }

  const focalPointChanged =
    prev.shots.length === next.shots.length &&
    prev.shots.some(
      (shot, idx) =>
        shot.focalPoint?.x !== next.shots[idx]?.focalPoint?.x ||
        shot.focalPoint?.y !== next.shots[idx]?.focalPoint?.y
    );
  if (focalPointChanged) {
    exportStale = true;
    reasons.push("shot-focal-point-changed");
  }

  if (stableJson(prev.captionCues) !== stableJson(next.captionCues)) {
    exportStale = true;
    reasons.push("captions-edited");
  }

  if (extractSceneVisualSignature(prev.scenes) !== extractSceneVisualSignature(next.scenes)) {
    exportStale = true;
    reasons.push("scene-design-edited");
  }

  if (
    prev.socialCaptionText !== next.socialCaptionText ||
    stableJson(prev.hashtags) !== stableJson(next.hashtags)
  ) {
    exportStale = true;
    reasons.push("social-caption-edited");
  }

  if (stableJson(prev.carouselDeck) !== stableJson(next.carouselDeck)) {
    exportStale = true;
    reasons.push("carousel-edited");
  }

  if (stableJson(prev.flyerConfig) !== stableJson(next.flyerConfig)) {
    exportStale = true;
    reasons.push("flyer_changed");
  }

  return {
    voiceStale,
    timelineStale,
    exportStale,
    reasons,
  };
}
