import {
  CURATED_FREE_GEMINI_MODELS,
  ELEVENLABS_CURATED_VOICES,
  GEMINI_CREATIVE_PRIMARY,
  GEMINI_TTS_PRIMARY,
  type ByokProviderId,
  type ElevenLabsSubscriptionInfo,
  type ElevenLabsVoiceOption,
  type FreeGeminiModelInfo,
} from "@revs/ai-providers";
import {
  applyHookVariantToScenes,
  buildCarouselDeck,
  buildFlyerConfig,
  buildProceduralCreativePlan,
  buildTimelinePlan,
  computeInvalidation,
  directSceneDesign,
  hammingDistanceHex64,
  JUMP_CUT_DHASH_THRESHOLD,
  normalizePropertySpec,
  normalizeSpokenText,
  parsePropertyListingText,
} from "@revs/core-engine";
import {
  createDefaultProjectState,
  type AspectRatioPreset,
  type AssetAnalysis,
  type BrandKit,
  type CaptionCue,
  type CaptionSizePreset,
  type CaptionStyle,
  type CarouselDeckConfig,
  type CarouselSlide,
  type ColorGradePreset,
  type CreativeArchetype,
  type CreativeProvider,
  type DesignBlockType,
  type ExportArtifactSummary,
  type ExportOptions,
  type ExportProgressEvent,
  type FlyerConfig,
  type FocalPoint,
  type HookVariantId,
  type IntakeWarning,
  type KenBurnsMove,
  type LocaleId,
  type LookId,
  type MediaAsset,
  type ProjectKind,
  type ProjectState,
  type ProjectSummary,
  type PropertySpec,
  type ReelExportQuality,
  type RoomCategory,
  type SafeZonePlatform,
  type Scene,
  type ShotFitMode,
  type SoundFxPreset,
  type TimelineShot,
  type VoiceConfig,
} from "@revs/shared-types";
import {
  bundleExportFilesToZipBlob,
  decodeUploadedBgmFile,
  formatSocialCaptionTxt,
  renderCarouselExportFiles,
  renderFlyerExportFiles,
  triggerBlobDownload,
  type BrowserExportBundle,
  type BrowserExportFile,
} from "@revs/web-media";
import { create } from "zustand";
import { getBgmTrackById } from "../../../../assets/bgm/catalog.ts";
import { DEMO_VILLA_SPEC } from "../../../../assets/demo-project/demo-villa.ts";
import { getUiCopy, type UiLanguage } from "../lib/i18n.ts";
import {
  acquireScreenWakeLock,
  shareFilesWithFallback,
  type ScreenWakeLockHandle,
  type ShareFilesOutcome,
} from "../lib/pwa.ts";
import {
  createCleanDemoVillaProject,
  deriveProjectMeta,
  getCustomBgmBlobKey,
  loadUiPrefs,
  parseProjectBackupJson,
  playPreviewAudioUrl,
  saveUiPrefs,
  slugifyFileName,
  stopPreviewAudioUrl,
  storageGet,
  storageSet,
  studioBridge,
  type ByokSettings,
  type ByokVoiceProvider,
  type ProjectCardMeta,
  type VoiceSynthesisResultWithFallback,
} from "../lib/studio-bridge.ts";
import { studioAudioMixer } from "../lib/web-audio-mixer.ts";

export type StudioMode = "media" | "concept" | "scenes" | "audio" | "export";
export type StudioWorkspace = "home" | "reel" | "carousel" | "flyer";
export type CarouselStep = "intake" | "design" | "export";
export type FlyerStep = "intake" | "design" | "export";
export type StudioDrawer = null | "projects" | "brand-kit" | "gemini-api";
export type SaveState = "saved" | "saving" | "unsaved" | "error";
export type VoiceTone = "warm" | "calm" | "energetic";
export type ScenePacingMode = "calm" | "balanced" | "fast";

export const STUDIO_MODES: readonly StudioMode[] = [
  "media",
  "concept",
  "scenes",
  "audio",
  "export",
] as const;

export const CAROUSEL_STEPS: readonly CarouselStep[] = [
  "intake",
  "design",
  "export",
] as const;

export const FLYER_STEPS: readonly FlyerStep[] = [
  "intake",
  "design",
  "export",
] as const;

export interface LookPalette {
  headline: string;
  label: string;
  support: string;
  captions: string;
  accent: string;
  locationTag: string;
  tagText: string;
  pin: string;
}

export interface LookStyleSettings {
  palette: LookPalette;
  headlineFont: string;
  labelFont: string;
  captionFont: string;
}

export const DEFAULT_LOOK_STYLES: Record<LookId, LookStyleSettings> = {
  "luxury-editorial": {
    palette: {
      headline: "#FFFFFF",
      label: "#EBD5C5",
      support: "#EFECE6",
      captions: "#FFFFFF",
      accent: "#C88A65",
      locationTag: "#1A1917",
      tagText: "#F9F8F5",
      pin: "#C88A65",
    },
    headlineFont: "Cormorant Variable",
    labelFont: "Plus Jakarta Sans Variable",
    captionFont: "Plus Jakarta Sans Variable",
  },
  "clean-modern": {
    palette: {
      headline: "#FFFFFF",
      label: "#A7F3D0",
      support: "#ECFDF5",
      captions: "#FFFFFF",
      accent: "#10B981",
      locationTag: "#0F172A",
      tagText: "#FFFFFF",
      pin: "#10B981",
    },
    headlineFont: "Outfit Variable",
    labelFont: "Plus Jakarta Sans Variable",
    captionFont: "Plus Jakarta Sans Variable",
  },
  "flash-promo": {
    palette: {
      headline: "#FFFFFF",
      label: "#FED7AA",
      support: "#FFF7ED",
      captions: "#FFFFFF",
      accent: "#EA580C",
      locationTag: "#9A3412",
      tagText: "#FFFFFF",
      pin: "#FB923C",
    },
    headlineFont: "Space Grotesk Variable",
    labelFont: "Plus Jakarta Sans Variable",
    captionFont: "Plus Jakarta Sans Variable",
  },
};

export interface ConceptDraft {
  mode: "ai" | "script";
  storyAngle: CreativeArchetype;
  briefNotes: string;
  pastedScript: string;
  targetSeconds: 15 | 30 | 45;
}

export interface PronunciationRule {
  from: string;
  to: string;
}

export interface StudioToast {
  id: number;
  kind: "info" | "success" | "warning" | "error";
  message: string;
}

interface PersistedUiPrefs {
  uiLanguage: UiLanguage;
  creativeModel: string;
  ttsModel: string;
  lookStyles: Record<LookId, LookStyleSettings>;
}

const DEMO_SCHEMA_VERSION_KEY = "propreel.demo_schema_version";
const DEMO_SCHEMA_VERSION = "v9";

const DEFAULT_UI_PREFS: PersistedUiPrefs = {
  uiLanguage: "en",
  creativeModel: GEMINI_CREATIVE_PRIMARY,
  ttsModel: GEMINI_TTS_PRIMARY,
  lookStyles: DEFAULT_LOOK_STYLES,
};

const DESIGN_BLOCK_CYCLE: readonly DesignBlockType[] = [
  "headline-stack",
  "big-number",
  "price-card",
  "spec-chips",
  "location-pin",
  "checklist",
  "promo-badge",
  "hook-classic",
  "hook-split",
  "agent-end-card",
  "no-text",
];

function getTotalDurationMs(project: ProjectState): number {
  if (project.shots.length > 0) {
    return Math.max(1000, project.shots[project.shots.length - 1].timelineEndMs);
  }
  return Math.max(
    1000,
    project.scenes.reduce((sum, s) => sum + s.durationMs, 0),
  );
}

export function getSceneStartMs(project: ProjectState, sceneId: string): number {
  return getSceneTiming(project, sceneId).startMs;
}

export function getSceneTiming(
  project: ProjectState,
  sceneId: string,
): { startMs: number; endMs: number; durationMs: number } {
  const sceneShots = project.shots.filter((s) => s.sceneId === sceneId);
  if (sceneShots.length > 0) {
    const startMs = sceneShots[0].timelineStartMs;
    const endMs = sceneShots[sceneShots.length - 1].timelineEndMs;
    return {
      startMs,
      endMs,
      durationMs: Math.max(500, endMs - startMs),
    };
  }
  let cursor = 0;
  for (const sc of project.scenes) {
    if (sc.id === sceneId) {
      const durationMs = Math.max(500, sc.durationMs);
      return { startMs: cursor, endMs: cursor + durationMs, durationMs };
    }
    cursor += sc.durationMs;
  }
  return { startMs: 0, endMs: 3000, durationMs: 3000 };
}

export function getSettledSceneTimeMs(project: ProjectState, sceneId: string): number {
  const seg = getSceneTiming(project, sceneId);
  return seg.startMs + Math.min(900, Math.round(seg.durationMs * 0.5));
}

function mergeInvalidation(prev: ProjectState, candidate: ProjectState): ProjectState {
  const delta = computeInvalidation(prev, candidate);
  const extraExportStale =
    prev.soundFxPreset !== candidate.soundFxPreset ||
    prev.customBgmTrack?.id !== candidate.customBgmTrack?.id ||
    prev.customBgmTrack?.urlOrPath !== candidate.customBgmTrack?.urlOrPath;
  const extraReasons: string[] = [];
  if (prev.soundFxPreset !== candidate.soundFxPreset) {
    extraReasons.push("sound-fx-preset-changed");
  }
  if (prev.customBgmTrack?.id !== candidate.customBgmTrack?.id) {
    extraReasons.push("custom-bgm-changed");
  }
  return {
    ...candidate,
    updatedAt: new Date().toISOString(),
    invalidationState: {
      voiceStale: prev.invalidationState.voiceStale || delta.voiceStale,
      timelineStale: prev.invalidationState.timelineStale || delta.timelineStale,
      exportStale: prev.invalidationState.exportStale || delta.exportStale || extraExportStale,
      reasons: Array.from(
        new Set([...prev.invalidationState.reasons, ...delta.reasons, ...extraReasons]),
      ),
    },
  };
}

const MAX_TRACKED_VOICE_CACHE_KEYS = 50;
const voiceSceneTextsByCacheKey = new Map<string, Map<string, string>>();

function recordVoiceSceneTexts(cacheKey: string, scenes: readonly Scene[]): void {
  if (!cacheKey) return;
  if (voiceSceneTextsByCacheKey.size >= MAX_TRACKED_VOICE_CACHE_KEYS) {
    const oldestKey = voiceSceneTextsByCacheKey.keys().next().value;
    if (oldestKey !== undefined) {
      voiceSceneTextsByCacheKey.delete(oldestKey);
    }
  }
  voiceSceneTextsByCacheKey.set(
    cacheKey,
    new Map(scenes.map((sc) => [sc.id, sc.normalizedSpokenText])),
  );
}

function voiceTimingsMatchScenes(
  scenes: Scene[],
  voiceResult: ProjectState["voiceResult"],
  opts?: { voiceStale?: boolean; baseScenes?: readonly Scene[] },
): boolean {
  if (!voiceResult || opts?.voiceStale === true) return false;
  if (voiceResult.sceneTimings.length !== scenes.length) return false;
  if (!scenes.every((sc, i) => voiceResult.sceneTimings[i]?.sceneId === sc.id)) return false;

  const recordedTexts = voiceSceneTextsByCacheKey.get(voiceResult.cacheKey);
  if (recordedTexts) {
    const compareScenes = opts?.baseScenes ?? scenes;
    if (compareScenes.length !== recordedTexts.size) return false;
    for (const sc of compareScenes) {
      if (recordedTexts.get(sc.id) !== sc.normalizedSpokenText) {
        return false;
      }
    }
  }
  return true;
}

function isUneditedDemoSpec(spec: PropertySpec, locale: LocaleId): boolean {
  const ref = DEMO_VILLA_SPEC[locale];
  return (
    spec.title.trim() === ref.title.trim() &&
    spec.priceDisplay.trim() === ref.priceDisplay.trim() &&
    spec.location.trim() === ref.location.trim()
  );
}

function isDemoProjectUnedited(project: ProjectState): boolean {
  return (
    !project.scenes.some(
      (s) => s.provenance === "user-edited" || s.provenance === "ai-director",
    ) &&
    !(project.carouselDeck?.slides.some((sl) => sl.provenance === "user-edited") ?? false) &&
    project.flyerConfig?.provenance !== "user-edited" &&
    isUneditedDemoSpec(project.propertySpec, project.locale)
  );
}

function hasCreativeKeyForProvider(byok: ByokSettings, provider: CreativeProvider): boolean {
  switch (provider) {
    case "gemini":
      return Boolean(byok.geminiApiKey.trim());
    case "openai":
      return Boolean(byok.openaiApiKey.trim());
    case "anthropic":
      return Boolean(byok.anthropicApiKey.trim());
    case "openrouter":
      return (
        Boolean(byok.openrouterApiKey.trim()) ||
        /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
          byok.openrouterBaseUrl.trim(),
        )
      );
    case "offline":
      return false;
  }
}

function isDirectorFallbackWarningCode(code: string): boolean {
  return (
    code === "AI_DIRECTOR_FALLBACK_DEMO" ||
    code === "OFFLINE_DIRECTOR_FALLBACK" ||
    /FALLBACK|DIRECTOR_ERROR|PROVIDER_ERROR/i.test(code)
  );
}

function createDefaultAssetAnalysis(asset: MediaAsset, focalPoint: FocalPoint): AssetAnalysis {
  const defaultZone = {
    busyness: 0.35,
    luminance: 0.42,
    recommendedTextTone: "light" as const,
  };
  return {
    sharpnessScore: 72,
    exposureScore: 76,
    stabilityScore: asset.kind === "photo" ? 100 : 80,
    aestheticScore: 78,
    colorTemperature: "neutral",
    dominantHex: "#1E293B",
    motionKind: asset.kind === "photo" ? "photo-motion" : "steady-move",
    dHashHex: "0000000000000000",
    safeZones: {
      top: { ...defaultZone },
      upper: { ...defaultZone },
      center: { ...defaultZone },
      lower: { ...defaultZone },
    },
    bestWindowStartMs: 0,
    bestWindowEndMs: asset.kind === "photo" ? 0 : Math.max(0, asset.durationMs),
    focalPoint: {
      x: Math.max(0, Math.min(1, focalPoint.x)),
      y: Math.max(0, Math.min(1, focalPoint.y)),
    },
  };
}

function healCarouselDeckAssets(
  deck: CarouselDeckConfig | undefined,
  remainingAssets: MediaAsset[],
): CarouselDeckConfig | undefined {
  if (!deck) return undefined;
  const validIds = new Set(remainingAssets.map((a) => a.id));
  const nonFloorplan = remainingAssets.filter((a) => a.inferredCategory !== "floorplan");
  const floorplans = remainingAssets.filter((a) => a.inferredCategory === "floorplan");
  const generalPool = nonFloorplan.length > 0 ? nonFloorplan : remainingAssets;

  const usageCount = new Map<string, number>();
  for (const slide of deck.slides) {
    if (slide.assetId && validIds.has(slide.assetId)) {
      usageCount.set(slide.assetId, (usageCount.get(slide.assetId) ?? 0) + 1);
    }
  }

  let changed = false;
  const nextSlides = deck.slides.map((slide) => {
    let nextAssetId = slide.assetId;
    let nextFocalPoint = slide.focalPoint;
    let slideChanged = false;

    if (nextAssetId && !validIds.has(nextAssetId)) {
      slideChanged = true;
      const pool =
        slide.role === "floorplan-kpr" && floorplans.length > 0 ? floorplans : generalPool;
      const replacement = [...pool].sort((a, b) => {
        const diff = (usageCount.get(a.id) ?? 0) - (usageCount.get(b.id) ?? 0);
        if (diff !== 0) return diff;
        return (b.analysis?.aestheticScore ?? 65) - (a.analysis?.aestheticScore ?? 65);
      })[0];
      nextAssetId = replacement?.id;
      if (replacement) {
        usageCount.set(replacement.id, (usageCount.get(replacement.id) ?? 0) + 1);
      }
      nextFocalPoint = replacement?.analysis?.focalPoint
        ? { ...replacement.analysis.focalPoint }
        : undefined;
    }

    let nextSecondary = slide.secondaryAssetIds;
    if (slide.secondaryAssetIds && slide.secondaryAssetIds.length > 0) {
      const targetLen = Math.min(slide.secondaryAssetIds.length, remainingAssets.length);
      const filtered: string[] = [];
      const seen = new Set<string>();
      for (const id of slide.secondaryAssetIds) {
        if (validIds.has(id) && !seen.has(id)) {
          seen.add(id);
          filtered.push(id);
        }
      }
      if (filtered.length !== slide.secondaryAssetIds.length) {
        slideChanged = true;
        if (nextAssetId && !seen.has(nextAssetId) && filtered.length < targetLen) {
          seen.add(nextAssetId);
          filtered.push(nextAssetId);
        }
        for (const candidate of [...nonFloorplan, ...floorplans]) {
          if (filtered.length >= targetLen) break;
          if (!seen.has(candidate.id)) {
            seen.add(candidate.id);
            filtered.push(candidate.id);
          }
        }
        nextSecondary = filtered.length > 0 ? filtered : undefined;
      }
    }

    if (!slideChanged) return slide;
    changed = true;
    return {
      ...slide,
      assetId: nextAssetId,
      focalPoint: nextFocalPoint,
      secondaryAssetIds: nextSecondary,
    };
  });

  if (!changed) return deck;
  return {
    ...deck,
    slides: nextSlides,
  };
}

const MIN_SHOT_DURATION_MS = 800;
const MAX_SHOTS_PER_SCENE = 4;
const PUNCH_IN_FALLBACK_SCALE = 1.14;
const KEN_BURNS_MOVES: readonly KenBurnsMove[] = [
  "push-in",
  "pan-right",
  "pull-out",
  "pan-left",
  "drift-focus",
];

let shotIdCounter = 1;

function nextShotId(sceneId: string): string {
  const id = `shot_${sceneId}_${shotIdCounter}`;
  shotIdCounter += 1;
  return id;
}

function getFirstShotIdForScene(project: ProjectState, sceneId: string | null): string | null {
  if (!sceneId) return project.shots[0]?.id ?? null;
  return project.shots.find((sh) => sh.sceneId === sceneId)?.id ?? null;
}

function pickAlternateKenBurns(avoid?: KenBurnsMove, seed = 0): KenBurnsMove {
  const baseIdx = avoid
    ? (KEN_BURNS_MOVES.indexOf(avoid) + 1) % KEN_BURNS_MOVES.length
    : Math.abs(seed) % KEN_BURNS_MOVES.length;
  const candidate = KEN_BURNS_MOVES[(baseIdx + Math.max(0, seed)) % KEN_BURNS_MOVES.length];
  if (candidate === avoid) {
    return KEN_BURNS_MOVES[(KEN_BURNS_MOVES.indexOf(candidate) + 1) % KEN_BURNS_MOVES.length];
  }
  return candidate;
}

function computeShotSourceWindow(
  asset: MediaAsset,
  shotDurationMs: number,
  offsetMs = 0,
): { sourceStartMs: number; sourceEndMs: number } {
  const safeDur = Math.max(MIN_SHOT_DURATION_MS, Math.round(shotDurationMs));
  if (asset.kind === "photo" || asset.durationMs <= 0) {
    return { sourceStartMs: 0, sourceEndMs: safeDur };
  }
  const bestStart = asset.analysis?.bestWindowStartMs ?? 0;
  const maxStart = Math.max(0, asset.durationMs - safeDur);
  const start = Math.max(0, Math.min(bestStart + offsetMs, maxStart));
  const end = Math.min(asset.durationMs, start + safeDur);
  return {
    sourceStartMs: Math.round(start),
    sourceEndMs: Math.round(Math.max(start + 200, end)),
  };
}

function syncShotSourceToDuration(
  shot: TimelineShot,
  newDurationMs: number,
  asset?: MediaAsset,
): { sourceStartMs: number; sourceEndMs: number } {
  const safeDur = Math.max(MIN_SHOT_DURATION_MS, Math.round(newDurationMs));
  if (shot.kind === "photo" || !asset || asset.durationMs <= 0) {
    const start = Math.max(0, Math.round(shot.sourceStartMs));
    return { sourceStartMs: start, sourceEndMs: start + safeDur };
  }
  let start = Math.max(0, Math.round(shot.sourceStartMs));
  let end = Math.min(asset.durationMs, start + safeDur);
  if (end - start < safeDur && asset.durationMs >= safeDur) {
    start = Math.max(0, Math.round(asset.durationMs - safeDur));
    end = Math.round(asset.durationMs);
  }
  return {
    sourceStartMs: start,
    sourceEndMs: Math.round(Math.max(start + 200, end)),
  };
}

function distributeDurationsWithMinimum(
  weights: number[],
  totalMs: number,
  minMs: number,
): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const roundedTotal = Math.max(1, Math.round(totalMs));
  if (n === 1) return [roundedTotal];

  const effectiveMin = Math.min(minMs, Math.floor(roundedTotal / n));
  const safeWeights = weights.map((w) => Math.max(0.001, w));
  const locked = new Array<boolean>(n).fill(false);
  const values = new Array<number>(n).fill(0);

  while (true) {
    let lockedSum = 0;
    let unlockedWeightSum = 0;
    for (let i = 0; i < n; i += 1) {
      if (locked[i]) {
        lockedSum += effectiveMin;
      } else {
        unlockedWeightSum += safeWeights[i];
      }
    }
    const available = Math.max(0, roundedTotal - lockedSum);
    let newlyLocked = false;
    let unlockedCount = 0;
    for (let i = 0; i < n; i += 1) {
      if (!locked[i]) unlockedCount += 1;
    }

    for (let i = 0; i < n; i += 1) {
      if (locked[i]) {
        values[i] = effectiveMin;
        continue;
      }
      const share =
        unlockedWeightSum > 0
          ? (available * safeWeights[i]) / unlockedWeightSum
          : available / Math.max(1, unlockedCount);
      if (share < effectiveMin) {
        locked[i] = true;
        values[i] = effectiveMin;
        newlyLocked = true;
      } else {
        values[i] = share;
      }
    }
    if (!newlyLocked) break;
  }

  const floored = values.map((v, i) =>
    locked[i] ? effectiveMin : Math.max(effectiveMin, Math.floor(v)),
  );
  let remainder = roundedTotal - floored.reduce((a, b) => a + b, 0);
  const fracOrder = values
    .map((v, i) => ({ i, frac: v - floored[i], locked: locked[i] }))
    .sort((a, b) => Number(a.locked) - Number(b.locked) || b.frac - a.frac);

  for (let k = 0; remainder > 0 && k < fracOrder.length; k += 1) {
    floored[fracOrder[k].i] += 1;
    remainder -= 1;
  }
  for (let k = fracOrder.length - 1; remainder < 0 && k >= 0; k -= 1) {
    const idx = fracOrder[k].i;
    if (floored[idx] > effectiveMin) {
      floored[idx] -= 1;
      remainder += 1;
    }
  }
  return floored;
}

function getTargetShotCountForScene(
  durationMs: number,
  mode: ScenePacingMode,
  assetCount: number,
): number {
  const maxFit = Math.max(1, Math.min(MAX_SHOTS_PER_SCENE, Math.floor(durationMs / MIN_SHOT_DURATION_MS)));
  if (mode === "calm" || assetCount < 2) {
    return 1;
  }
  if (mode === "balanced") {
    return durationMs >= 3300 ? Math.min(2, maxFit) : 1;
  }
  // mode === "fast"
  if (durationMs >= 4800) {
    return Math.min(3, maxFit);
  }
  if (durationMs >= 2600) {
    return Math.min(2, maxFit);
  }
  return 1;
}

function pickDistinctAssetForCut(opts: {
  assets: MediaAsset[];
  usageCount: Map<string, number>;
  avoidAdjacentIds: Set<string>;
  avoidSceneAssetIds: Set<string>;
  avoidRoomCategories: Set<RoomCategory>;
  avoidDHashes: string[];
}): MediaAsset | undefined {
  const {
    assets,
    usageCount,
    avoidAdjacentIds,
    avoidSceneAssetIds,
    avoidRoomCategories,
    avoidDHashes,
  } = opts;
  if (assets.length === 0) return undefined;
  if (assets.length === 1) return assets[0];

  let bestAsset = assets[0];
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const asset of assets) {
    let score = asset.analysis?.aestheticScore ?? 70;
    const uses = usageCount.get(asset.id) ?? 0;
    score -= uses * 32;

    if (avoidAdjacentIds.has(asset.id)) {
      score -= 220;
    }
    if (avoidSceneAssetIds.has(asset.id)) {
      score -= 130;
    }
    if (avoidRoomCategories.has(asset.inferredCategory)) {
      score -= 36;
    }
    for (const dHash of avoidDHashes) {
      if (hammingDistanceHex64(asset.analysis?.dHashHex, dHash) <= JUMP_CUT_DHASH_THRESHOLD) {
        score -= 75;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestAsset = asset;
    }
  }

  return bestAsset;
}

function layoutShotsAcrossWindow(
  shots: TimelineShot[],
  startMs: number,
  endMs: number,
  assetsById: Map<string, MediaAsset>,
  weights?: number[],
): TimelineShot[] {
  if (shots.length === 0) return [];
  const totalSpan = Math.max(MIN_SHOT_DURATION_MS, Math.round(endMs - startMs));
  const effectiveWeights =
    weights && weights.length === shots.length
      ? weights
      : shots.map((sh) => Math.max(MIN_SHOT_DURATION_MS, sh.timelineEndMs - sh.timelineStartMs));
  const durations = distributeDurationsWithMinimum(effectiveWeights, totalSpan, MIN_SHOT_DURATION_MS);

  let cursor = Math.round(startMs);
  return shots.map((shot, idx) => {
    const dur = durations[idx];
    const nextStart = cursor;
    const nextEnd = idx === shots.length - 1 ? Math.round(endMs) : cursor + dur;
    cursor = nextEnd;
    const actualSpan = Math.max(200, nextEnd - nextStart);
    const asset = assetsById.get(shot.assetId);
    const { sourceStartMs, sourceEndMs } = syncShotSourceToDuration(shot, actualSpan, asset);
    return {
      ...shot,
      timelineStartMs: nextStart,
      timelineEndMs: nextEnd,
      sourceStartMs,
      sourceEndMs,
    };
  });
}

function applyPacingToProject(
  project: ProjectState,
  mode: ScenePacingMode,
  opts?: { onlySceneId?: string },
): ProjectState {
  if (project.scenes.length === 0 || project.assets.length === 0) {
    return project;
  }

  const assetById = new Map(project.assets.map((a) => [a.id, a]));
  const onlySceneId = opts?.onlySceneId;

  // Compute authoritative contiguous scene windows from current shots or scene durations
  const sceneWindows: Array<{ scene: Scene; startMs: number; endMs: number; durationMs: number }> = [];
  let cursor = 0;
  for (const scene of project.scenes) {
    const existing = project.shots.filter((sh) => sh.sceneId === scene.id);
    const rawDuration =
      existing.length > 0
        ? Math.max(MIN_SHOT_DURATION_MS, existing[existing.length - 1].timelineEndMs - existing[0].timelineStartMs)
        : Math.max(MIN_SHOT_DURATION_MS, Math.round(scene.durationMs));
    const startMs = cursor;
    const endMs = cursor + rawDuration;
    cursor = endMs;
    sceneWindows.push({ scene, startMs, endMs, durationMs: rawDuration });
  }

  // Seed asset usage counts from untouched scenes + pinned shots so new auto cuts prefer unused clips
  const usageCount = new Map<string, number>();
  for (const shot of project.shots) {
    if (!assetById.has(shot.assetId)) continue;
    const isUntouched = onlySceneId !== undefined && shot.sceneId !== onlySceneId;
    if (isUntouched || shot.pinned) {
      usageCount.set(shot.assetId, (usageCount.get(shot.assetId) ?? 0) + 1);
    }
  }

  const nextShots: TimelineShot[] = [];

  for (let sIdx = 0; sIdx < sceneWindows.length; sIdx += 1) {
    const { scene, startMs, endMs, durationMs } = sceneWindows[sIdx];
    const existing = project.shots.filter(
      (sh) => sh.sceneId === scene.id && assetById.has(sh.assetId),
    );

    if (onlySceneId !== undefined && scene.id !== onlySceneId) {
      // Preserve untouched scenes' exact shots (keeping contiguous window)
      if (existing.length > 0) {
        const laidOut = layoutShotsAcrossWindow(existing, startMs, endMs, assetById);
        nextShots.push(...laidOut);
      }
      continue;
    }

    const pinnedShots = existing.filter((sh) => sh.pinned);
    const targetCount = getTargetShotCountForScene(durationMs, mode, project.assets.length);
    const prevTimelineShot = nextShots[nextShots.length - 1];
    const nextScene = sceneWindows[sIdx + 1]?.scene;
    const nextSceneExistingFirst = nextScene
      ? project.shots.find((sh) => sh.sceneId === nextScene.id && assetById.has(sh.assetId))
      : undefined;

    if (pinnedShots.length >= targetCount) {
      const laidOut = layoutShotsAcrossWindow(pinnedShots, startMs, endMs, assetById);
      nextShots.push(...laidOut);
      continue;
    }

    // Build the scene's shot list preserving pinned shots first, then filling to targetCount
    const keptShots: TimelineShot[] = [];
    if (pinnedShots.length > 0) {
      // Keep pinned shots and, if we need more shots up to targetCount, retain existing unpinned shots in order
      const unpinnedNeeded = Math.max(0, targetCount - pinnedShots.length);
      let unpinnedKept = 0;
      for (const sh of existing) {
        if (sh.pinned) {
          keptShots.push({ ...sh });
        } else if (unpinnedKept < unpinnedNeeded) {
          keptShots.push({ ...sh });
          unpinnedKept += 1;
        }
      }
    } else if (existing.length > 0) {
      // No pinned shots: take up to targetCount existing shots, swapping first if it collides across boundary
      for (let i = 0; i < Math.min(existing.length, targetCount); i += 1) {
        keptShots.push({ ...existing[i] });
      }
      if (
        keptShots.length > 0 &&
        prevTimelineShot &&
        keptShots[0].assetId === prevTimelineShot.assetId &&
        project.assets.length >= 2
      ) {
        const prevAsset = assetById.get(prevTimelineShot.assetId);
        const avoidAdj = new Set<string>([prevTimelineShot.assetId]);
        if (targetCount === 1 && nextSceneExistingFirst) {
          avoidAdj.add(nextSceneExistingFirst.assetId);
        }
        const replacement = pickDistinctAssetForCut({
          assets: project.assets,
          usageCount,
          avoidAdjacentIds: avoidAdj,
          avoidSceneAssetIds: new Set(keptShots.slice(1).map((s) => s.assetId)),
          avoidRoomCategories: prevAsset ? new Set([prevAsset.inferredCategory]) : new Set(),
          avoidDHashes: prevAsset?.analysis?.dHashHex ? [prevAsset.analysis.dHashHex] : [],
        });
        if (replacement) {
          keptShots[0] = {
            ...keptShots[0],
            assetId: replacement.id,
            kind: replacement.kind,
            kenBurns:
              replacement.kind === "photo"
                ? pickAlternateKenBurns(prevTimelineShot.kenBurns, sIdx)
                : undefined,
            punchIn: 1.0,
          };
        }
      }
      for (const sh of keptShots) {
        usageCount.set(sh.assetId, (usageCount.get(sh.assetId) ?? 0) + 1);
      }
    }

    // Add additional visually distinct shots until keptShots.length === targetCount
    while (keptShots.length < targetCount) {
      const localPrev = keptShots[keptShots.length - 1] ?? prevTimelineShot;
      const isLastInScene = keptShots.length === targetCount - 1;
      const avoidAdjacentIds = new Set<string>();
      if (localPrev) avoidAdjacentIds.add(localPrev.assetId);
      if (isLastInScene && nextSceneExistingFirst) {
        avoidAdjacentIds.add(nextSceneExistingFirst.assetId);
      }

      const avoidSceneAssetIds = new Set<string>(keptShots.map((s) => s.assetId));
      const avoidRoomCategories = new Set<RoomCategory>();
      for (const s of keptShots) {
        const a = assetById.get(s.assetId);
        if (a) avoidRoomCategories.add(a.inferredCategory);
      }
      const avoidDHashes: string[] = [];
      const localPrevAsset = localPrev ? assetById.get(localPrev.assetId) : undefined;
      if (localPrevAsset?.analysis?.dHashHex) {
        avoidDHashes.push(localPrevAsset.analysis.dHashHex);
      }
      if (isLastInScene && nextSceneExistingFirst) {
        const nextAsset = assetById.get(nextSceneExistingFirst.assetId);
        if (nextAsset?.analysis?.dHashHex) {
          avoidDHashes.push(nextAsset.analysis.dHashHex);
        }
      }

      const chosen = pickDistinctAssetForCut({
        assets: project.assets,
        usageCount,
        avoidAdjacentIds,
        avoidSceneAssetIds,
        avoidRoomCategories,
        avoidDHashes,
      });
      if (!chosen) break;

      const sameAsPrev = localPrev?.assetId === chosen.id;
      const prevUses = usageCount.get(chosen.id) ?? 0;
      usageCount.set(chosen.id, prevUses + 1);

      const estDuration = Math.max(MIN_SHOT_DURATION_MS, Math.round(durationMs / targetCount));
      const { sourceStartMs, sourceEndMs } = computeShotSourceWindow(
        chosen,
        estDuration,
        prevUses > 0 ? prevUses * 1200 : 0,
      );

      keptShots.push({
        id: nextShotId(scene.id),
        sceneId: scene.id,
        assetId: chosen.id,
        kind: chosen.kind,
        timelineStartMs: startMs,
        timelineEndMs: endMs,
        sourceStartMs,
        sourceEndMs,
        punchIn: sameAsPrev && (localPrev?.punchIn ?? 1.0) <= 1.05 ? PUNCH_IN_FALLBACK_SCALE : 1.0,
        kenBurns:
          chosen.kind === "photo"
            ? pickAlternateKenBurns(localPrev?.kenBurns, keptShots.length + sIdx)
            : undefined,
        transitionIn:
          keptShots.length === 0
            ? startMs === 0
              ? "cut"
              : "dissolve"
            : "cut",
        pinned: false,
      });
    }

    // Use equal weights when auto-splitting/re-pacing unpinned shots so cuts feel rhythmic
    const equalWeights =
      pinnedShots.length === 0 ? keptShots.map(() => 1) : undefined;
    const laidOut = layoutShotsAcrossWindow(
      keptShots,
      startMs,
      endMs,
      assetById,
      equalWeights,
    );
    nextShots.push(...laidOut);
  }

  return {
    ...project,
    shots: nextShots,
  };
}

function rescaleSceneDurationInProject(
  prev: ProjectState,
  sceneId: string,
  requestedDurationMs: number,
): ProjectState {
  const assetById = new Map(prev.assets.map((a) => [a.id, a]));
  const targetSceneShots = prev.shots.filter((sh) => sh.sceneId === sceneId);
  const minSceneDuration = Math.max(1000, targetSceneShots.length * MIN_SHOT_DURATION_MS);
  const clampedDuration = Math.max(minSceneDuration, Math.round(requestedDurationMs));

  const nextScenes = prev.scenes.map((sc) =>
    sc.id === sceneId
      ? { ...sc, durationMs: clampedDuration, provenance: "user-edited" as const }
      : sc,
  );

  const nextShots: TimelineShot[] = [];
  let cursor = 0;

  for (const scene of nextScenes) {
    const existing = prev.shots.filter((sh) => sh.sceneId === scene.id);
    if (existing.length === 0) {
      cursor += Math.max(MIN_SHOT_DURATION_MS, Math.round(scene.durationMs));
      continue;
    }

    const span =
      scene.id === sceneId
        ? clampedDuration
        : Math.max(
            existing.length * MIN_SHOT_DURATION_MS,
            existing[existing.length - 1].timelineEndMs - existing[0].timelineStartMs,
          );

    const laidOut = layoutShotsAcrossWindow(existing, cursor, cursor + span, assetById);
    nextShots.push(...laidOut);
    cursor += span;
  }

  return {
    ...prev,
    scenes: nextScenes,
    shots: nextShots,
  };
}

export function ensureProjectCarouselDeck(project: ProjectState): CarouselDeckConfig {
  if (project.carouselDeck && project.carouselDeck.slides.length > 0) {
    return project.carouselDeck;
  }
  return buildCarouselDeck({
    propertySpec: project.propertySpec,
    assets: project.assets,
    locale: project.locale,
    lookId: project.lookId,
  });
}

function withEnsuredCarouselDeck(project: ProjectState): ProjectState {
  if (project.carouselDeck && project.carouselDeck.slides.length > 0) {
    return project;
  }
  return {
    ...project,
    carouselDeck: ensureProjectCarouselDeck(project),
  };
}

export function ensureProjectFlyerConfig(project: ProjectState): FlyerConfig {
  if (project.flyerConfig) {
    return project.flyerConfig;
  }
  return buildFlyerConfig({
    propertySpec: project.propertySpec,
    assets: project.assets,
    locale: project.locale,
    lookId: project.lookId,
  });
}

function withEnsuredFlyerConfig(project: ProjectState): ProjectState {
  if (project.flyerConfig) {
    return project;
  }
  return {
    ...project,
    flyerConfig: ensureProjectFlyerConfig(project),
  };
}

function withEnsuredDecks(project: ProjectState): ProjectState {
  return withEnsuredFlyerConfig(withEnsuredCarouselDeck(project));
}

const FLYER_COPY_FIELDS = new Set<keyof FlyerConfig>([
  "campaignTag",
  "kickerText",
  "headlineText",
  "subheadlineText",
  "priceText",
  "installmentText",
  "badgeText",
  "ctaText",
  "specPairs",
  "featureItems",
  "pinCallouts",
]);

function createHydratedDemoProject(
  locale: LocaleId,
  pacingMode: ScenePacingMode = "balanced",
  kind: ProjectKind = "reel",
): ProjectState {
  const demo = createCleanDemoVillaProject(locale, kind);
  const hydrated = withEnsuredDecks(applyPacingToProject(demo, pacingMode));
  if (kind === "carousel") {
    return {
      ...hydrated,
      id: "demo-villa-carousel",
      name: "Villa Lumina — Carousel",
      projectKind: "carousel",
    };
  }
  if (kind === "flyer") {
    return {
      ...hydrated,
      id: "demo-villa-flyer",
      name:
        locale === "id-ID"
          ? "Villa Lumina — Brosur Satu Halaman"
          : "Villa Lumina — Single Flyer",
      projectKind: "flyer",
    };
  }
  return {
    ...hydrated,
    projectKind: "reel",
  };
}

function snapUnpinnedShotCutsToBeats(
  project: ProjectState,
  beatTimestampsMs: readonly number[],
): ProjectState {
  if (!project.beatSyncEnabled || beatTimestampsMs.length === 0 || project.shots.length < 2) {
    return project;
  }

  const assetById = new Map(project.assets.map((a) => [a.id, a]));
  const nextShots = project.shots.map((sh) => ({ ...sh }));
  let changed = false;

  for (let i = 0; i < nextShots.length - 1; i += 1) {
    const left = nextShots[i];
    const right = nextShots[i + 1];
    if (left.sceneId !== right.sceneId || left.pinned || right.pinned) {
      continue;
    }

    const minCut = left.timelineStartMs + MIN_SHOT_DURATION_MS;
    const maxCut = right.timelineEndMs - MIN_SHOT_DURATION_MS;
    if (maxCut < minCut) continue;

    const currentCut = left.timelineEndMs;
    let bestBeat = currentCut;
    let bestDiff = 261;

    for (const beat of beatTimestampsMs) {
      if (beat < minCut || beat > maxCut) continue;
      const diff = Math.abs(beat - currentCut);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestBeat = Math.round(beat);
      }
    }

    if (bestBeat !== currentCut) {
      const leftDur = bestBeat - left.timelineStartMs;
      const rightDur = right.timelineEndMs - bestBeat;
      const leftSource = syncShotSourceToDuration(left, leftDur, assetById.get(left.assetId));
      const rightSource = syncShotSourceToDuration(right, rightDur, assetById.get(right.assetId));

      nextShots[i] = {
        ...left,
        timelineEndMs: bestBeat,
        sourceStartMs: leftSource.sourceStartMs,
        sourceEndMs: leftSource.sourceEndMs,
      };
      nextShots[i + 1] = {
        ...right,
        timelineStartMs: bestBeat,
        sourceStartMs: rightSource.sourceStartMs,
        sourceEndMs: rightSource.sourceEndMs,
      };
      changed = true;
    }
  }

  return changed ? { ...project, shots: nextShots } : project;
}

function rebuildTimelinePreservingPinned(
  project: ProjectState,
  pacingMode: ScenePacingMode = "balanced",
  opts?: { preserveAllSceneShots?: boolean },
): ProjectState {
  const bgmTrack = project.customBgmTrack ?? getBgmTrackById(project.bgmTrackId);
  const effectiveScenes = project.enableAbHooks
    ? applyHookVariantToScenes(project.scenes, project.hookVariants, project.activeHookId)
    : project.scenes;

  const effectiveVoiceResult = voiceTimingsMatchScenes(effectiveScenes, project.voiceResult, {
    voiceStale: project.invalidationState.voiceStale,
    baseScenes: project.scenes,
  })
    ? project.voiceResult
    : undefined;

  const built = buildTimelinePlan({
    scenes: effectiveScenes,
    assets: project.assets,
    archetype: project.archetype,
    beatSyncEnabled: project.beatSyncEnabled,
    bgmTrack,
    voiceResult: effectiveVoiceResult,
  });

  const assetById = new Map(project.assets.map((a) => [a.id, a]));
  const existingShotsByScene = new Map<string, TimelineShot[]>();
  for (const existing of project.shots) {
    if (!assetById.has(existing.assetId)) continue;
    const list = existingShotsByScene.get(existing.sceneId) ?? [];
    list.push(existing);
    existingShotsByScene.set(existing.sceneId, list);
  }

  const builtShotsByScene = new Map<string, TimelineShot[]>();
  for (const shot of built.shots) {
    const list = builtShotsByScene.get(shot.sceneId) ?? [];
    list.push(shot);
    builtShotsByScene.set(shot.sceneId, list);
  }

  const mergedShots: TimelineShot[] = [];
  let cursor = 0;

  for (const scene of effectiveScenes) {
    const builtForScene = builtShotsByScene.get(scene.id) ?? [];
    const existingForScene = existingShotsByScene.get(scene.id) ?? [];
    const pinnedForScene = existingForScene.filter((s) => s.pinned);

    const builtSpan =
      builtForScene.length > 0
        ? Math.max(
            MIN_SHOT_DURATION_MS,
            builtForScene[builtForScene.length - 1].timelineEndMs -
              builtForScene[0].timelineStartMs,
          )
        : Math.max(MIN_SHOT_DURATION_MS, Math.round(scene.durationMs));

    const existingSpan =
      existingForScene.length > 0
        ? Math.max(
            MIN_SHOT_DURATION_MS,
            existingForScene[existingForScene.length - 1].timelineEndMs -
              existingForScene[0].timelineStartMs,
          )
        : builtSpan;

    if (opts?.preserveAllSceneShots && existingForScene.length > 0) {
      const targetSpan = Math.max(existingForScene.length * MIN_SHOT_DURATION_MS, existingSpan);
      const laidOut = layoutShotsAcrossWindow(
        existingForScene,
        cursor,
        cursor + targetSpan,
        assetById,
      );
      mergedShots.push(...laidOut);
      cursor += targetSpan;
      continue;
    }

    if (pinnedForScene.length > 0) {
      const targetSpan = Math.max(pinnedForScene.length * MIN_SHOT_DURATION_MS, builtSpan);
      const laidOut = layoutShotsAcrossWindow(
        existingForScene,
        cursor,
        cursor + targetSpan,
        assetById,
      );
      mergedShots.push(...laidOut);
      cursor += targetSpan;
      continue;
    }

    if (builtForScene.length > 0) {
      const laidOut = layoutShotsAcrossWindow(
        builtForScene,
        cursor,
        cursor + builtSpan,
        assetById,
      );
      mergedShots.push(...laidOut);
      cursor += builtSpan;
    }
  }

  const recombined: ProjectState = {
    ...project,
    shots: mergedShots,
    captionCues: built.captionCues,
  };

  const applyFloorplanFitDefaults = (proj: ProjectState): ProjectState => {
    const floorplanIds = new Set(
      proj.assets.filter((a) => a.inferredCategory === "floorplan").map((a) => a.id),
    );
    if (floorplanIds.size === 0) return proj;
    let changed = false;
    const adjustedShots = proj.shots.map((sh) => {
      if (floorplanIds.has(sh.assetId) && !sh.fitMode) {
        changed = true;
        return { ...sh, fitMode: "frosted-contain" as const };
      }
      return sh;
    });
    return changed ? { ...proj, shots: adjustedShots } : proj;
  };

  if (opts?.preserveAllSceneShots) {
    return applyFloorplanFitDefaults(recombined);
  }

  const paced = applyPacingToProject(recombined, pacingMode);
  const beatSnapped = snapUnpinnedShotCutsToBeats(paced, bgmTrack.beatTimestampsMs);
  return applyFloorplanFitDefaults(beatSnapped);
}

function isAnyByokKeyConfigured(byok: ByokSettings): boolean {
  return Boolean(
    byok.geminiApiKey ||
      byok.openaiApiKey ||
      byok.anthropicApiKey ||
      byok.elevenlabsApiKey ||
      byok.openrouterApiKey,
  );
}

function cloneDemoVillaSpec(locale: LocaleId): PropertySpec {
  const src = DEMO_VILLA_SPEC[locale];
  return {
    ...src,
    highlights: [...src.highlights],
    facilities: [...src.facilities],
    accessPoints: src.accessPoints.map((ap) => ({ ...ap })),
  };
}

function pickFallbackCreativeProvider(byok: ByokSettings): CreativeProvider {
  if (byok.geminiApiKey) return "gemini";
  if (byok.openaiApiKey) return "openai";
  if (byok.anthropicApiKey) return "anthropic";
  if (byok.openrouterApiKey) return "openrouter";
  return "offline";
}

function pickFallbackVoiceProvider(byok: ByokSettings): ByokVoiceProvider {
  if (byok.geminiApiKey) return "gemini";
  if (byok.elevenlabsApiKey) return "elevenlabs";
  if (byok.openaiApiKey) return "openai";
  return "demo";
}

function summarizeProject(p: ProjectState): ProjectSummary {
  return {
    id: p.id,
    name: p.name,
    projectKind: p.projectKind ?? "reel",
    locale: p.locale,
    updatedAt: p.updatedAt,
    revision: p.revision,
  };
}

function makeConceptFromProject(p: ProjectState): ConceptDraft {
  const rawSec = Math.round(p.scenes.reduce((sum, s) => sum + s.durationMs, 0) / 1000);
  const targetSeconds: 15 | 30 | 45 = rawSec <= 20 ? 15 : rawSec >= 38 ? 45 : 30;
  return {
    mode: "ai",
    storyAngle: p.archetype,
    briefNotes: p.propertySpec.promoText ?? "",
    pastedScript: p.scenes.map((s) => s.spokenText).join("\n\n"),
    targetSeconds,
  };
}

function applyPronunciationRules(text: string, rules: PronunciationRule[]): string {
  let out = text;
  for (const rule of rules) {
    const trimmed = rule.from.trim();
    if (!trimmed) continue;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\b${escaped}\\b`, "gi"), rule.to.trim() || trimmed);
  }
  return out;
}

export interface StudioStoreState {
  initialized: boolean;
  activeWorkspace: StudioWorkspace;
  activeMode: StudioMode;
  activeCarouselStep: CarouselStep;
  activeFlyerStep: FlyerStep;
  activeDrawer: StudioDrawer;
  saveState: SaveState;
  uiLanguage: UiLanguage;
  webCodecsSupported: boolean;

  projects: ProjectSummary[];
  projectMeta: Record<string, ProjectCardMeta>;
  activeProject: ProjectState;
  selectedSceneId: string | null;
  selectedShotId: string | null;
  selectedCarouselSlideId: string | null;
  scenePacingMode: ScenePacingMode;

  undoStack: ProjectState[];
  redoStack: ProjectState[];
  canUndo: boolean;
  canRedo: boolean;

  concept: ConceptDraft;
  sceneTextModes: Record<string, "headline" | "checklist">;

  voiceTone: VoiceTone;
  speakingSpeed: number;
  pronunciationRules: PronunciationRule[];
  previewingTrackId: string | null;
  previewingVoiceName: string | null;
  lastPlanModel: string | null;

  lookStyles: Record<LookId, LookStyleSettings>;
  creativeModel: string;
  ttsModel: string;
  availableModels: FreeGeminiModelInfo[];

  isPlaying: boolean;
  currentTimeMs: number;
  auditionEndMs: number | null;
  muted: boolean;

  apiKeyConfigured: boolean;
  maskedApiKey?: string;
  apiConnectionStatus: "demo" | "connected" | "error";
  byok: ByokSettings;
  elevenLabsVoices: ElevenLabsVoiceOption[];
  elevenLabsQuota: ElevenLabsSubscriptionInfo | null;
  customEndpointModels: string[];

  intakeWarnings: IntakeWarning[];
  mediaScanProgress: { completed: number; total: number; fileName: string } | null;
  angleSeed: number;
  busyMessage: string | null;
  toast: StudioToast | null;

  exportProgress: ExportProgressEvent | null;
  lastExportSummary: ExportArtifactSummary | null;
  lastExportBundle: BrowserExportBundle | null;
  lastCarouselFiles: BrowserExportFile[];
  lastFlyerFiles: BrowserExportFile[];
  isExporting: boolean;
  isExportingFlyer: boolean;
  isAuditioningAudio: boolean;
  isAudioDucked: boolean;

  // Lifecycle & Projects
  bootstrap: () => Promise<void>;
  openProject: (projectId: string) => Promise<void>;
  openProjectInWorkspace: (projectId: string, ws: ProjectKind) => Promise<void>;
  createNewProject: () => Promise<void>;
  createNewReelProject: () => Promise<void>;
  createNewCarouselProject: () => Promise<void>;
  createNewFlyerProject: (name?: string) => Promise<void>;
  duplicateProject: (projectId: string) => Promise<void>;
  duplicateProjectAsKind: (projectId: string, targetKind: ProjectKind) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  renameProject: (projectId: string, nextName: string) => Promise<void>;
  exportProjectBackup: (projectId?: string) => Promise<void>;
  importProjectBackup: (fileOrJson: File | string) => Promise<void>;
  loadDemoProject: (locale?: LocaleId, kind?: ProjectKind) => Promise<void>;
  undo: () => void;
  redo: () => void;

  // Navigation & Drawers
  setWorkspace: (ws: StudioWorkspace) => void;
  setCarouselStep: (step: CarouselStep) => void;
  setCarouselStepByIndex: (index1Based: number) => void;
  setFlyerStep: (step: FlyerStep) => void;
  setFlyerStepByIndex: (index1Based: number) => void;
  setMode: (mode: StudioMode) => void;
  setModeByIndex: (index1Based: number) => void;
  setDrawer: (drawer: StudioDrawer) => void;
  showToast: (kind: StudioToast["kind"], message: string) => void;
  clearToast: () => void;

  // Settings, API & Brand Kit
  setUiLanguage: (lang: UiLanguage) => void;
  switchStudioLanguage: (lang: UiLanguage) => void;
  setLocale: (locale: LocaleId) => void;
  saveApiKey: (apiKey: string) => Promise<boolean>;
  testApiKeyConnection: () => Promise<boolean>;
  clearApiKey: () => void;
  updateByok: (patch: Partial<ByokSettings>) => void;
  saveProviderKey: (provider: ByokProviderId, apiKey: string) => void;
  clearProviderKey: (provider: ByokProviderId) => void;
  testProviderKey: (provider: ByokProviderId) => Promise<boolean>;
  refreshElevenLabsVoices: () => Promise<ElevenLabsVoiceOption[]>;
  refreshElevenLabsQuota: () => Promise<void>;
  fetchCustomModels: () => Promise<string[]>;
  updateLookPaletteColor: (lookId: LookId, role: keyof LookPalette, hex: string) => void;
  resetLookPalette: (lookId: LookId) => void;
  updateLookFonts: (
    lookId: LookId,
    patch: Partial<Pick<LookStyleSettings, "headlineFont" | "labelFont" | "captionFont">>,
  ) => void;
  updateBrandKit: (patch: Partial<BrandKit>) => void;

  // 01 Media
  setProjectName: (name: string) => void;
  addBrowserMediaFiles: (files: File[]) => Promise<void>;
  removeAsset: (assetId: string) => void;
  updateAssetCategory: (assetId: string, category: RoomCategory) => void;
  analyzeAssetsWithVision: () => Promise<void>;
  importKnowledgeFile: (file: File) => Promise<void>;
  parseWaListingText: (rawText: string) => IntakeWarning[];
  updatePropertySpec: (patch: Partial<PropertySpec>) => void;

  // 02 Concept
  setLookId: (lookId: LookId) => void;
  setColorGrade: (grade: ColorGradePreset) => void;
  setAspectRatio: (ratio: AspectRatioPreset) => void;
  setCaptionStyle: (style: CaptionStyle) => void;
  setArchetype: (archetype: CreativeArchetype) => void;
  updateConcept: (patch: Partial<ConceptDraft>) => void;
  toggleAbHooks: (enabled: boolean) => void;
  craftStoryboard: (options?: { nextAngle?: boolean }) => Promise<void>;

  // 03 Scenes (Master-Detail & Interactive Storyboard)
  selectScene: (sceneId: string, seekCinema?: boolean) => void;
  auditionScene: (sceneId: string) => void;
  clearAudition: () => void;
  setActiveHookId: (hookId: HookVariantId) => void;
  updateScene: (sceneId: string, patch: Partial<Scene>) => void;
  resizeSceneDuration: (sceneId: string, durationMs: number) => void;
  addScene: () => void;
  removeScene: (sceneId: string) => void;
  moveScene: (sceneId: string, direction: "up" | "down") => void;
  reorderScenes: (fromIndex: number, toIndex: number) => void;
  duplicateScene: (sceneId: string) => void;
  assignAssetToScene: (sceneId: string, assetId: string) => void;
  cycleSceneDesign: (sceneId: string) => void;
  rematchFootage: () => void;
  setSceneTextMode: (sceneId: string, mode: "headline" | "checklist") => void;
  swapShotAsset: (shotId: string, newAssetId: string) => void;
  updateShot: (shotId: string, patch: Partial<TimelineShot>) => void;
  updateShotFitMode: (shotId: string, fitMode: ShotFitMode) => void;
  updateShotFocalPoint: (shotId: string, focalPoint: FocalPoint | undefined) => void;
  trimShotSource: (shotId: string, sourceStartMs: number, sourceEndMs: number) => void;
  updateShotKenBurns: (shotId: string, move: KenBurnsMove) => void;
  togglePinShot: (shotId: string) => void;
  setScenePacingMode: (mode: ScenePacingMode) => void;
  selectShot: (shotId: string, audition?: boolean) => void;
  addShotToScene: (sceneId: string, splitRatio?: number) => void;
  removeShotFromScene: (shotId: string) => void;
  reorderShotsInScene: (sceneId: string, fromShotIndex: number, toShotIndex: number) => void;
  adjustCutBetweenShots: (leftShotId: string, rightShotId: string, newCutTimelineMs: number) => void;
  resetSceneShotsToAuto: (sceneId: string) => void;

  // 04 Audio
  updateVoiceConfig: (patch: Partial<VoiceConfig>) => void;
  setVoiceTone: (tone: VoiceTone) => void;
  setSpeakingSpeed: (speed: number) => void;
  addPronunciationRule: (from: string, to: string) => void;
  removePronunciationRule: (index: number) => void;
  generateVoiceover: () => Promise<void>;
  uploadBrowserVoiceNote: (file: Blob, labelName?: string) => Promise<void>;
  previewVoiceSample: (voiceName: string, previewUrl?: string) => void;
  setBgmTrackId: (trackId: string) => void;
  setBgmVolume: (volume: number) => void;
  setBeatSyncEnabled: (enabled: boolean) => void;
  setSoundFxPreset: (preset: SoundFxPreset) => void;
  uploadCustomBgm: (file: File | Blob, fileName?: string) => Promise<void>;
  clearCustomBgm: () => void;
  previewBgmTrack: (trackId: string) => Promise<void>;
  toggleAudioAudition: () => Promise<void>;

  // Carousel Studio
  selectCarouselSlide: (slideId: string) => void;
  updateCarouselDeckConfig: (patch: Partial<Omit<CarouselDeckConfig, "slides">>) => void;
  regenerateCarouselDeck: () => void;
  updateCarouselSlide: (slideId: string, patch: Partial<CarouselSlide>) => void;
  addCarouselSlide: (afterSlideId?: string) => void;
  duplicateCarouselSlide: (slideId: string) => void;
  removeCarouselSlide: (slideId: string) => void;
  reorderCarouselSlide: (fromIndex: number, toIndex: number) => void;
  exportCarouselQuick: (kind: "pdf" | "zip-all") => Promise<void>;
  exportCarouselBundle: (options: {
    include4x5: boolean;
    include9x16: boolean;
    includePdf: boolean;
  }) => Promise<BrowserExportFile[]>;
  downloadCarouselZip: () => Promise<void>;

  // Single Flyer / Poster Studio
  updateFlyerConfig: (patch: Partial<FlyerConfig>, markUserEdited?: boolean) => void;
  regenerateFlyerConfig: () => void;
  exportFlyerBundle: (opts?: {
    includePng?: boolean;
    include4x5?: boolean;
    include1x1?: boolean;
    include9x16?: boolean;
    includePdf?: boolean;
    includeCaptionTxt?: boolean;
  }) => Promise<BrowserExportFile[]>;
  exportFlyerQuick: (kind: "png" | "jpg" | "pdf") => Promise<void>;
  downloadFlyerFile: (file: BrowserExportFile) => void;
  downloadFlyerZip: () => Promise<void>;

  // 05 Export & Cinema Stage Transport
  setIsPlaying: (playing: boolean) => void;
  togglePlayback: () => void;
  setCurrentTimeMs: (ms: number) => void;
  setMuted: (muted: boolean) => void;
  setCaptionSize: (size: CaptionSizePreset) => void;
  cycleCaptionSize: () => void;
  setSafeZonePlatform: (platform: SafeZonePlatform) => void;
  toggleSafeZoneHud: () => void;
  updateCaptionCue: (cueId: string, patch: Partial<CaptionCue>) => void;
  updateSocialCaption: (captionText: string, hashtags?: string[]) => void;
  startExport: (
    options: Omit<ExportOptions, "outputDir"> & {
      outputDir?: string;
      quality?: ReelExportQuality;
    },
  ) => Promise<void>;
  cancelExport: () => void;
  downloadExportFile: (file: BrowserExportFile) => void;
  downloadAllExportFiles: () => void;
  downloadAllExportZip: () => Promise<void>;
  shareExportFiles: (
    files: readonly BrowserExportFile[],
    options?: { title?: string; text?: string },
  ) => Promise<ShareFilesOutcome>;
}

let toastCounter = 1;
let activeExportAbort: AbortController | null = null;

export const useStudioStore = create<StudioStoreState>((set, get) => {
  const initialDemo = createHydratedDemoProject("id-ID", "balanced");
  const initialPrefs = loadUiPrefs<PersistedUiPrefs>(DEFAULT_UI_PREFS);
  const initialByok = studioBridge.getByokSettings();
  const initialAnyConfigured = isAnyByokKeyConfigured(initialByok);
  const initialGeminiStatus = studioBridge.getApiKeyStatus();

  const persistPrefs = () => {
    const s = get();
    saveUiPrefs<PersistedUiPrefs>({
      uiLanguage: s.uiLanguage,
      creativeModel: s.creativeModel,
      ttsModel: s.ttsModel,
      lookStyles: s.lookStyles,
    });
  };

  let saveTokenCounter = 0;
  let latestGlobalSaveToken = 0;
  const latestSaveTokenByProject = new Map<string, number>();
  const deletedProjectIds = new Set<string>();

  let busyTokenCounter = 0;
  let activeBusyToken = 0;
  const inFlightActions = new Set<string>();

  const setBusy = (message: string): number => {
    busyTokenCounter += 1;
    activeBusyToken = busyTokenCounter;
    set({ busyMessage: message });
    return activeBusyToken;
  };

  const clearBusy = (token: number): void => {
    if (activeBusyToken === token) {
      activeBusyToken = 0;
      set({ busyMessage: null });
    }
  };

  const persistQuietly = (project: ProjectState) => {
    if (deletedProjectIds.has(project.id)) return;
    saveTokenCounter += 1;
    const token = saveTokenCounter;
    latestGlobalSaveToken = token;
    latestSaveTokenByProject.set(project.id, token);
    set({ saveState: "saving" });
    void studioBridge
      .saveProject(project)
      .then(({ revision, updatedAt }) => {
        if (deletedProjectIds.has(project.id)) {
          if (latestGlobalSaveToken === token) {
            set({ saveState: "saved" });
          }
          return;
        }
        const isLatestForProject = latestSaveTokenByProject.get(project.id) === token;
        const isLatestGlobal = latestGlobalSaveToken === token;
        if (!isLatestForProject && !isLatestGlobal) {
          return;
        }
        set((state) => {
          if (deletedProjectIds.has(project.id)) {
            return isLatestGlobal ? { saveState: "saved" } : state;
          }
          const updatedSummary: ProjectSummary = {
            id: project.id,
            name: project.name,
            projectKind: project.projectKind ?? "reel",
            locale: project.locale,
            revision,
            updatedAt,
          };
          const others = state.projects.filter((p) => p.id !== project.id);
          return {
            ...(isLatestGlobal ? { saveState: "saved" as const } : {}),
            ...(isLatestForProject
              ? {
                  projects: [updatedSummary, ...others],
                  projectMeta: {
                    ...state.projectMeta,
                    [project.id]: deriveProjectMeta(project),
                  },
                }
              : {}),
          };
        });
      })
      .catch(() => {
        if (latestGlobalSaveToken === token) {
          set({ saveState: "error" });
        }
      });
  };

  const MAX_UNDO_SNAPSHOTS = 30;
  const UNDO_COALESCE_WINDOW_MS = 320;
  let lastUndoActionKey: string | undefined;
  let lastUndoTimestamp = 0;

  const resetUndoTracking = () => {
    lastUndoActionKey = undefined;
    lastUndoTimestamp = 0;
  };

  const buildClearedHistory = (): Pick<
    StudioStoreState,
    "undoStack" | "redoStack" | "canUndo" | "canRedo"
  > => {
    resetUndoTracking();
    return {
      undoStack: [],
      redoStack: [],
      canUndo: false,
      canRedo: false,
    };
  };

  const computeNextUndoState = (
    state: StudioStoreState,
    prevProject: ProjectState,
    actionKey?: string,
  ): Pick<StudioStoreState, "undoStack" | "redoStack" | "canUndo" | "canRedo"> => {
    const now = Date.now();
    if (
      actionKey &&
      actionKey === lastUndoActionKey &&
      now - lastUndoTimestamp <= UNDO_COALESCE_WINDOW_MS &&
      state.undoStack.length > 0
    ) {
      lastUndoTimestamp = now;
      return {
        undoStack: state.undoStack,
        redoStack: [],
        canUndo: state.undoStack.length > 0,
        canRedo: false,
      };
    }
    lastUndoActionKey = actionKey;
    lastUndoTimestamp = now;
    const nextUndo = [...state.undoStack, structuredClone(prevProject)].slice(
      -MAX_UNDO_SNAPSHOTS,
    );
    return {
      undoStack: nextUndo,
      redoStack: [],
      canUndo: nextUndo.length > 0,
      canRedo: false,
    };
  };

  const pushUndoSnapshot = (prevProject: ProjectState, actionKey?: string) => {
    set((state) => computeNextUndoState(state, prevProject, actionKey));
  };

  const commitProject = (
    updater: (prev: ProjectState) => ProjectState,
    opts?: {
      rebuildTimeline?: boolean;
      preserveAllSceneShots?: boolean;
      clearVoiceStale?: boolean;
      undoActionKey?: string;
      skipUndo?: boolean;
    },
  ) => {
    let projectToPersist: ProjectState | null = null;
    set((state) => {
      const prev = state.activeProject;
      let next = updater(prev);
      if (next === prev && !opts?.rebuildTimeline && !opts?.clearVoiceStale) {
        return state;
      }
      next = mergeInvalidation(prev, next);
      if (opts?.clearVoiceStale) {
        next = {
          ...next,
          invalidationState: {
            ...next.invalidationState,
            voiceStale: false,
            timelineStale: false,
          },
        };
      }
      if (opts?.rebuildTimeline) {
        const beforeRebuild = next;
        next = rebuildTimelinePreservingPinned(next, state.scenePacingMode, {
          preserveAllSceneShots: opts.preserveAllSceneShots,
        });
        if (next.shots !== beforeRebuild.shots || next.captionCues !== beforeRebuild.captionCues) {
          next = {
            ...next,
            invalidationState: {
              ...next.invalidationState,
              exportStale: true,
            },
          };
        }
      }
      const historyPatch = opts?.skipUndo
        ? {}
        : computeNextUndoState(state, prev, opts?.undoActionKey);
      projectToPersist = next;
      const total = getTotalDurationMs(next);
      const nextSelected =
        state.selectedSceneId && next.scenes.some((sc) => sc.id === state.selectedSceneId)
          ? state.selectedSceneId
          : (next.scenes[0]?.id ?? null);
      const currentShotStillValid =
        state.selectedShotId &&
        next.shots.some(
          (sh) => sh.id === state.selectedShotId && sh.sceneId === nextSelected,
        );
      const nextSelectedShot = currentShotStillValid
        ? state.selectedShotId
        : getFirstShotIdForScene(next, nextSelected);
      const nextCarouselSlides = next.carouselDeck?.slides ?? [];
      const nextSelectedCarouselSlide =
        state.selectedCarouselSlideId &&
        nextCarouselSlides.some((sl) => sl.id === state.selectedCarouselSlideId)
          ? state.selectedCarouselSlideId
          : (nextCarouselSlides[0]?.id ?? null);
      return {
        ...historyPatch,
        activeProject: next,
        selectedSceneId: nextSelected,
        selectedShotId: nextSelectedShot,
        selectedCarouselSlideId: nextSelectedCarouselSlide,
        currentTimeMs: Math.min(state.currentTimeMs, Math.max(0, total)),
      };
    });
    if (projectToPersist) {
      persistQuietly(projectToPersist);
    }
  };
  void pushUndoSnapshot;

  return {
    initialized: false,
    activeWorkspace: "home",
    activeMode: "media",
    activeCarouselStep: "design",
    activeFlyerStep: "intake",
    activeDrawer: null,
    saveState: "saved",
    uiLanguage: initialPrefs.uiLanguage,
    webCodecsSupported: studioBridge.webCodecsSupported,

    projects: [summarizeProject(initialDemo)],
    projectMeta: {
      [initialDemo.id]: deriveProjectMeta(initialDemo),
    },
    activeProject: initialDemo,
    selectedSceneId: initialDemo.scenes[0]?.id ?? null,
    selectedShotId: getFirstShotIdForScene(initialDemo, initialDemo.scenes[0]?.id ?? null),
    selectedCarouselSlideId: initialDemo.carouselDeck?.slides[0]?.id ?? null,
    scenePacingMode: "balanced",

    undoStack: [],
    redoStack: [],
    canUndo: false,
    canRedo: false,

    concept: makeConceptFromProject(initialDemo),
    sceneTextModes: {},

    voiceTone: "warm",
    speakingSpeed: 1.0,
    pronunciationRules: [
      { from: "SHM", to: "S H M" },
      { from: "LT / LB", to: "luas tanah dan luas bangunan" },
    ],
    previewingTrackId: null,
    previewingVoiceName: null,
    lastPlanModel: "demo-offline-planner",

    lookStyles: {
      ...DEFAULT_LOOK_STYLES,
      ...initialPrefs.lookStyles,
    },
    creativeModel: initialByok.geminiCreativeModel || initialPrefs.creativeModel || GEMINI_CREATIVE_PRIMARY,
    ttsModel: initialByok.geminiTtsModel || GEMINI_TTS_PRIMARY,
    availableModels: [...CURATED_FREE_GEMINI_MODELS],

    isPlaying: false,
    currentTimeMs: initialDemo.scenes[0]
      ? getSettledSceneTimeMs(initialDemo, initialDemo.scenes[0].id)
      : 0,
    auditionEndMs: null,
    muted: false,

    apiKeyConfigured: initialAnyConfigured,
    maskedApiKey: initialGeminiStatus.maskedKey,
    apiConnectionStatus: initialAnyConfigured ? "connected" : "demo",
    byok: initialByok,
    elevenLabsVoices: [...ELEVENLABS_CURATED_VOICES],
    elevenLabsQuota: null,
    customEndpointModels: [],

    intakeWarnings: [],
    mediaScanProgress: null,
    angleSeed: 0,
    busyMessage: null,
    toast: null,

    exportProgress: null,
    lastExportSummary: null,
    lastExportBundle: null,
    lastCarouselFiles: [],
    lastFlyerFiles: [],
    isExporting: false,
    isExportingFlyer: false,
    isAuditioningAudio: false,
    isAudioDucked: false,

    showToast(kind, message) {
      toastCounter += 1;
      set({ toast: { id: toastCounter, kind, message } });
    },

    clearToast() {
      set({ toast: null });
    },

    async bootstrap() {
      deletedProjectIds.clear();
      const byok = studioBridge.getByokSettings();
      const keyStatus = studioBridge.getApiKeyStatus();
      const anyConfigured = isAnyByokKeyConfigured(byok);

      let active = get().activeProject;
      let projects: ProjectSummary[] = [summarizeProject(active)];
      const mergedMeta: Record<string, ProjectCardMeta> = {
        ...get().projectMeta,
        [active.id]: deriveProjectMeta(active),
      };
      let storageFailed = false;

      try {
        const [projectList, metaMap] = await Promise.all([
          studioBridge.listProjects(),
          studioBridge.getProjectMetaMap(),
        ]);
        Object.assign(mergedMeta, metaMap);
        projects = [...projectList];

        const needsDemoMigration =
          storageGet(DEMO_SCHEMA_VERSION_KEY) !== DEMO_SCHEMA_VERSION;
        const demoKindsById: Readonly<Record<string, ProjectKind>> = {
          "demo-villa-lumina": "reel",
          "demo-villa-carousel": "carousel",
          "demo-villa-flyer": "flyer",
        };

        if (projectList.length > 0) {
          const migratedById = new Map<string, ProjectState>();
          if (needsDemoMigration) {
            for (const summary of projectList) {
              const demoKind = demoKindsById[summary.id];
              if (!demoKind) continue;
              const existingDemo = await studioBridge.loadProject(summary.id);
              if (existingDemo && isDemoProjectUnedited(existingDemo)) {
                const refreshed = createHydratedDemoProject(
                  existingDemo.locale,
                  get().scenePacingMode,
                  demoKind,
                );
                await studioBridge.saveProject(refreshed);
                migratedById.set(refreshed.id, refreshed);
                mergedMeta[refreshed.id] = deriveProjectMeta(refreshed);
                projects = projects.map((p) =>
                  p.id === refreshed.id ? summarizeProject(refreshed) : p,
                );
              }
            }
            storageSet(DEMO_SCHEMA_VERSION_KEY, DEMO_SCHEMA_VERSION);
          }

          const firstId = projectList[0].id;
          const loaded = migratedById.get(firstId) ?? (await studioBridge.loadProject(firstId));
          if (loaded) {
            active = loaded;
          }
        } else {
          await studioBridge.saveProject(active);
          if (active.id === "demo-villa-lumina") {
            storageSet(DEMO_SCHEMA_VERSION_KEY, DEMO_SCHEMA_VERSION);
          }
          projects = [summarizeProject(active)];
          mergedMeta[active.id] = deriveProjectMeta(active);
        }
      } catch {
        storageFailed = true;
      }

      active = withEnsuredDecks(active);

      set({
        ...buildClearedHistory(),
        initialized: true,
        saveState: storageFailed ? "error" : "saved",
        activeWorkspace: "home",
        activeMode: "media",
        activeCarouselStep: "design",
        activeFlyerStep: "intake",
        webCodecsSupported: studioBridge.webCodecsSupported,
        byok,
        creativeModel: byok.geminiCreativeModel || GEMINI_CREATIVE_PRIMARY,
        ttsModel: byok.geminiTtsModel || GEMINI_TTS_PRIMARY,
        apiKeyConfigured: anyConfigured,
        maskedApiKey: keyStatus.maskedKey,
        apiConnectionStatus: anyConfigured ? "connected" : "demo",
        projects,
        projectMeta: mergedMeta,
        activeProject: active,
        selectedSceneId: active.scenes[0]?.id ?? null,
        selectedShotId: getFirstShotIdForScene(active, active.scenes[0]?.id ?? null),
        selectedCarouselSlideId: active.carouselDeck?.slides[0]?.id ?? null,
        currentTimeMs: active.scenes[0]
          ? getSettledSceneTimeMs(active, active.scenes[0].id)
          : 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
        concept: makeConceptFromProject(active),
      });

      if (storageFailed) {
        get().showToast("warning", getUiCopy(get().uiLanguage).toasts.storageFallbackWarning);
      }
    },

    async openProject(projectId) {
      studioAudioMixer.stopTimelinePlayback();
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      const loaded = await studioBridge.loadProject(projectId);
      if (!loaded) return;
      const hydrated = withEnsuredDecks(loaded);
      const naturalWorkspace: ProjectKind =
        hydrated.projectKind === "carousel"
          ? "carousel"
          : hydrated.projectKind === "flyer"
            ? "flyer"
            : "reel";
      set({
        ...buildClearedHistory(),
        activeProject: hydrated,
        activeWorkspace: naturalWorkspace,
        ...(naturalWorkspace === "carousel" ? { activeCarouselStep: "design" as const } : {}),
        ...(naturalWorkspace === "flyer"
          ? { activeFlyerStep: (hydrated.assets.length > 0 ? "design" : "intake") as FlyerStep }
          : {}),
        selectedSceneId: hydrated.scenes[0]?.id ?? null,
        selectedShotId: getFirstShotIdForScene(hydrated, hydrated.scenes[0]?.id ?? null),
        selectedCarouselSlideId: hydrated.carouselDeck?.slides[0]?.id ?? null,
        concept: makeConceptFromProject(hydrated),
        activeDrawer: null,
        currentTimeMs: hydrated.scenes[0]
          ? getSettledSceneTimeMs(hydrated, hydrated.scenes[0].id)
          : 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        intakeWarnings: [],
        lastExportSummary: null,
        lastExportBundle: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
      });
    },

    async openProjectInWorkspace(projectId, ws) {
      studioAudioMixer.stopTimelinePlayback();
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      const loaded = await studioBridge.loadProject(projectId);
      const target =
        loaded ?? (get().activeProject.id === projectId ? get().activeProject : null);
      if (!target) return;
      const hydrated = withEnsuredDecks(target);
      set({
        ...buildClearedHistory(),
        activeProject: hydrated,
        activeWorkspace: ws,
        ...(ws === "carousel" ? { activeCarouselStep: "design" as const } : {}),
        ...(ws === "flyer"
          ? { activeFlyerStep: (hydrated.assets.length > 0 ? "design" : "intake") as FlyerStep }
          : {}),
        selectedSceneId: hydrated.scenes[0]?.id ?? null,
        selectedShotId: getFirstShotIdForScene(hydrated, hydrated.scenes[0]?.id ?? null),
        selectedCarouselSlideId: hydrated.carouselDeck?.slides[0]?.id ?? null,
        concept: makeConceptFromProject(hydrated),
        activeDrawer: null,
        currentTimeMs: hydrated.scenes[0]
          ? getSettledSceneTimeMs(hydrated, hydrated.scenes[0].id)
          : 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        intakeWarnings: [],
        lastExportSummary: null,
        lastExportBundle: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
      });
    },

    async createNewProject() {
      studioAudioMixer.stopTimelinePlayback();
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      const current = get().activeProject;
      const fresh = withEnsuredDecks(
        createDefaultProjectState({
          name: "Untitled Property Reel",
          projectKind: "reel",
          locale: current.locale,
          brandKit: current.brandKit,
          voiceConfig: {
            provider: "gemini",
            model: get().byok.geminiTtsModel || GEMINI_TTS_PRIMARY,
            voiceName: current.locale === "id-ID" ? "Aoede" : "Kore",
            stylePrompt:
              current.locale === "id-ID"
                ? "Presenter properti hangat, artikulatif, dan natural."
                : "Warm, articulate real estate presenter with calm confidence.",
            speakingPace: "standard",
          },
        }),
      );
      await studioBridge.saveProject(fresh);
      set((state) => ({
        ...buildClearedHistory(),
        activeProject: fresh,
        activeWorkspace: "reel",
        selectedSceneId: null,
        selectedShotId: null,
        selectedCarouselSlideId: fresh.carouselDeck?.slides[0]?.id ?? null,
        scenePacingMode: "balanced",
        concept: makeConceptFromProject(fresh),
        activeMode: "media",
        activeDrawer: null,
        currentTimeMs: 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        intakeWarnings: [],
        lastExportSummary: null,
        lastExportBundle: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
        projects: [summarizeProject(fresh), ...state.projects.filter((p) => p.id !== fresh.id)],
        projectMeta: {
          ...state.projectMeta,
          [fresh.id]: deriveProjectMeta(fresh),
        },
      }));
    },

    async createNewReelProject() {
      await get().createNewProject();
      set({
        activeWorkspace: "reel",
        activeMode: "media",
        activeDrawer: null,
      });
    },

    async createNewCarouselProject() {
      studioAudioMixer.stopTimelinePlayback();
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      const current = get().activeProject;
      const fresh = withEnsuredDecks(
        createDefaultProjectState({
          name: "Untitled Property Carousel",
          projectKind: "carousel",
          locale: current.locale,
          brandKit: current.brandKit,
          voiceConfig: {
            provider: "gemini",
            model: get().byok.geminiTtsModel || GEMINI_TTS_PRIMARY,
            voiceName: current.locale === "id-ID" ? "Aoede" : "Kore",
            stylePrompt:
              current.locale === "id-ID"
                ? "Presenter properti hangat, artikulatif, dan natural."
                : "Warm, articulate real estate presenter with calm confidence.",
            speakingPace: "standard",
          },
        }),
      );
      await studioBridge.saveProject(fresh);
      set((state) => ({
        ...buildClearedHistory(),
        activeProject: fresh,
        activeWorkspace: "carousel",
        activeCarouselStep: "intake",
        selectedSceneId: null,
        selectedShotId: null,
        selectedCarouselSlideId: fresh.carouselDeck?.slides[0]?.id ?? null,
        scenePacingMode: "balanced",
        concept: makeConceptFromProject(fresh),
        activeMode: "media",
        activeDrawer: null,
        currentTimeMs: 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        intakeWarnings: [],
        lastExportSummary: null,
        lastExportBundle: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
        projects: [summarizeProject(fresh), ...state.projects.filter((p) => p.id !== fresh.id)],
        projectMeta: {
          ...state.projectMeta,
          [fresh.id]: deriveProjectMeta(fresh),
        },
      }));
    },

    async createNewFlyerProject(name) {
      studioAudioMixer.stopTimelinePlayback();
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      const current = get().activeProject;
      const resolvedName =
        name?.trim() ||
        (current.locale === "id-ID" ? "Flyer Properti Baru" : "Untitled Property Flyer");
      const fresh = withEnsuredDecks(
        createDefaultProjectState({
          name: resolvedName,
          projectKind: "flyer",
          locale: current.locale,
          brandKit: current.brandKit,
          voiceConfig: {
            provider: "gemini",
            model: get().byok.geminiTtsModel || GEMINI_TTS_PRIMARY,
            voiceName: current.locale === "id-ID" ? "Aoede" : "Kore",
            stylePrompt:
              current.locale === "id-ID"
                ? "Presenter properti hangat, artikulatif, dan natural."
                : "Warm, articulate real estate presenter with calm confidence.",
            speakingPace: "standard",
          },
        }),
      );
      await studioBridge.saveProject(fresh);
      set((state) => ({
        ...buildClearedHistory(),
        activeProject: fresh,
        activeWorkspace: "flyer",
        activeFlyerStep: "intake",
        selectedSceneId: null,
        selectedShotId: null,
        selectedCarouselSlideId: fresh.carouselDeck?.slides[0]?.id ?? null,
        scenePacingMode: "balanced",
        concept: makeConceptFromProject(fresh),
        activeMode: "media",
        activeDrawer: null,
        currentTimeMs: 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        intakeWarnings: [],
        lastExportSummary: null,
        lastExportBundle: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
        projects: [summarizeProject(fresh), ...state.projects.filter((p) => p.id !== fresh.id)],
        projectMeta: {
          ...state.projectMeta,
          [fresh.id]: deriveProjectMeta(fresh),
        },
      }));
    },

    async duplicateProject(projectId) {
      const source =
        get().activeProject.id === projectId
          ? get().activeProject
          : await studioBridge.loadProject(projectId);
      if (!source) return;
      const now = new Date().toISOString();
      const copyId = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const cloned: ProjectState = {
        ...structuredClone(source),
        id: copyId,
        name: `${source.name} (Copy)`,
        projectKind: source.projectKind ?? "reel",
        revision: 0,
        createdAt: now,
        updatedAt: now,
      };
      await studioBridge.saveProject(cloned);
      set((state) => ({
        projects: [summarizeProject(cloned), ...state.projects],
        projectMeta: {
          ...state.projectMeta,
          [cloned.id]: deriveProjectMeta(cloned),
        },
      }));
      const isId = get().uiLanguage === "id";
      get().showToast(
        "success",
        isId ? `Menduplikasi "${source.name}".` : `Duplicated "${source.name}".`,
      );
    },

    async duplicateProjectAsKind(projectId, targetKind) {
      studioAudioMixer.stopTimelinePlayback();
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      const source =
        get().activeProject.id === projectId
          ? get().activeProject
          : await studioBridge.loadProject(projectId);
      if (!source) return;

      const now = new Date().toISOString();
      const copyId = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const baseName =
        source.name
          .replace(
            /\s*(?:\((?:Carousel|Reel|Flyer)\)|—\s*(?:Flyer|Single Flyer|Brosur Satu Halaman))\s*$/i,
            "",
          )
          .trim() ||
        source.name.trim() ||
        "Untitled Property";
      const nextName =
        targetKind === "carousel"
          ? `${baseName} (Carousel)`
          : targetKind === "flyer"
            ? `${baseName} — Flyer`
            : `${baseName} (Reel)`;
      const sourceClone = structuredClone(source);
      const clonedFlyerConfig =
        targetKind === "flyer"
          ? buildFlyerConfig({
              propertySpec: sourceClone.propertySpec,
              assets: sourceClone.assets,
              locale: sourceClone.locale,
              lookId: sourceClone.lookId,
              existingFlyer: sourceClone.flyerConfig,
              preserveUserEdited: true,
            })
          : sourceClone.flyerConfig;
      const cloned: ProjectState = withEnsuredDecks({
        ...sourceClone,
        id: copyId,
        name: nextName,
        projectKind: targetKind,
        propertySpec: sourceClone.propertySpec,
        assets: sourceClone.assets,
        brandKit: sourceClone.brandKit,
        scenes: sourceClone.scenes,
        carouselDeck: sourceClone.carouselDeck,
        flyerConfig: clonedFlyerConfig,
        revision: 0,
        createdAt: now,
        updatedAt: now,
      });

      const { revision, updatedAt } = await studioBridge.saveProject(cloned);
      const savedProject: ProjectState = {
        ...cloned,
        revision,
        updatedAt,
      };
      const [projects, metaMap] = await Promise.all([
        studioBridge.listProjects(),
        studioBridge.getProjectMetaMap(),
      ]);
      const firstSceneId = savedProject.scenes[0]?.id ?? null;

      set((state) => ({
        ...buildClearedHistory(),
        activeProject: savedProject,
        activeWorkspace: targetKind,
        ...(targetKind === "carousel"
          ? { activeCarouselStep: "design" as const }
          : targetKind === "flyer"
            ? {
                activeFlyerStep: (savedProject.assets.length > 0
                  ? "design"
                  : "intake") as FlyerStep,
              }
            : { activeMode: (savedProject.scenes.length > 0 ? "scenes" : "media") as StudioMode }),
        selectedSceneId: firstSceneId,
        selectedShotId: getFirstShotIdForScene(savedProject, firstSceneId),
        selectedCarouselSlideId: savedProject.carouselDeck?.slides[0]?.id ?? null,
        concept: makeConceptFromProject(savedProject),
        activeDrawer: null,
        currentTimeMs: firstSceneId
          ? getSettledSceneTimeMs(savedProject, firstSceneId)
          : 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        intakeWarnings: [],
        lastExportSummary: null,
        lastExportBundle: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
        projects,
        projectMeta: {
          ...state.projectMeta,
          ...metaMap,
          [savedProject.id]: deriveProjectMeta(savedProject),
        },
      }));

      const isId = get().uiLanguage === "id";
      get().showToast(
        "success",
        targetKind === "carousel"
          ? isId
            ? `Salinan Carousel baru dibuat: "${savedProject.name}".`
            : `Created separate Carousel project: "${savedProject.name}".`
          : targetKind === "flyer"
            ? isId
              ? `Salinan Single Flyer baru dibuat: "${savedProject.name}".`
              : `Created separate Single Flyer project: "${savedProject.name}".`
            : isId
              ? `Salinan Video Reel baru dibuat: "${savedProject.name}".`
              : `Created separate Video Reel project: "${savedProject.name}".`,
      );
    },

    async deleteProject(projectId) {
      const copy = getUiCopy(get().uiLanguage);
      deletedProjectIds.add(projectId);
      saveTokenCounter += 1;
      latestSaveTokenByProject.set(projectId, saveTokenCounter);

      const wasActive = get().activeProject.id === projectId;
      if (wasActive) {
        studioAudioMixer.stopTimelinePlayback();
        if (studioAudioMixer.active) {
          studioAudioMixer.stop();
        }
        stopPreviewAudioUrl();
        activeExportAbort?.abort();
      }

      await studioBridge.deleteProject(projectId);

      const currentState = get();
      const remaining = currentState.projects.filter((p) => p.id !== projectId);
      const nextMeta = { ...currentState.projectMeta };
      delete nextMeta[projectId];

      if (!wasActive) {
        set({
          projects: remaining,
          projectMeta: nextMeta,
        });
        get().showToast("info", copy.toasts.projectDeleted);
        return;
      }

      let replacement: ProjectState | null = null;
      for (const summary of remaining) {
        const candidate = await studioBridge.loadProject(summary.id);
        if (candidate) {
          replacement = withEnsuredDecks(candidate);
          break;
        }
      }

      if (replacement) {
        const prevWorkspace = get().activeWorkspace;
        const naturalWorkspace: ProjectKind =
          replacement.projectKind === "carousel"
            ? "carousel"
            : replacement.projectKind === "flyer"
              ? "flyer"
              : "reel";
        const nextWorkspace: StudioWorkspace =
          prevWorkspace === "home" ? "home" : naturalWorkspace;
        const firstSceneId = replacement.scenes[0]?.id ?? null;
        set({
          ...buildClearedHistory(),
          projects: remaining,
          projectMeta: nextMeta,
          activeProject: replacement,
          activeWorkspace: nextWorkspace,
          ...(nextWorkspace === "carousel" ? { activeCarouselStep: "design" as const } : {}),
          ...(nextWorkspace === "flyer"
            ? {
                activeFlyerStep: (replacement.assets.length > 0
                  ? "design"
                  : "intake") as FlyerStep,
              }
            : {}),
          selectedSceneId: firstSceneId,
          selectedShotId: getFirstShotIdForScene(replacement, firstSceneId),
          selectedCarouselSlideId: replacement.carouselDeck?.slides[0]?.id ?? null,
          concept: makeConceptFromProject(replacement),
          currentTimeMs: firstSceneId
            ? getSettledSceneTimeMs(replacement, firstSceneId)
            : 0,
          auditionEndMs: null,
          isPlaying: false,
          isAuditioningAudio: false,
          isAudioDucked: false,
          previewingTrackId: null,
          previewingVoiceName: null,
          intakeWarnings: [],
          exportProgress: null,
          lastExportSummary: null,
          lastExportBundle: null,
          lastCarouselFiles: [],
          lastFlyerFiles: [],
          isExportingFlyer: false,
        });
      } else {
        const prevProject = get().activeProject;
        const blank = withEnsuredDecks(
          createDefaultProjectState({
            name:
              prevProject.locale === "id-ID" ? "Reel Properti Baru" : "Untitled Property Reel",
            projectKind: "reel",
            locale: prevProject.locale,
            brandKit: prevProject.brandKit,
            voiceConfig: {
              provider: "gemini",
              model: get().byok.geminiTtsModel || GEMINI_TTS_PRIMARY,
              voiceName: prevProject.locale === "id-ID" ? "Aoede" : "Kore",
              stylePrompt:
                prevProject.locale === "id-ID"
                  ? "Presenter properti hangat, artikulatif, dan natural."
                  : "Warm, articulate real estate presenter with calm confidence.",
              speakingPace: "standard",
            },
          }),
        );
        deletedProjectIds.delete(blank.id);
        set({
          ...buildClearedHistory(),
          projects: [],
          projectMeta: {},
          activeProject: blank,
          activeWorkspace: "home",
          activeMode: "media",
          activeCarouselStep: "intake",
          activeFlyerStep: "intake",
          selectedSceneId: null,
          selectedShotId: null,
          selectedCarouselSlideId: blank.carouselDeck?.slides[0]?.id ?? null,
          scenePacingMode: "balanced",
          concept: makeConceptFromProject(blank),
          currentTimeMs: 0,
          auditionEndMs: null,
          isPlaying: false,
          isAuditioningAudio: false,
          isAudioDucked: false,
          previewingTrackId: null,
          previewingVoiceName: null,
          intakeWarnings: [],
          exportProgress: null,
          lastExportSummary: null,
          lastExportBundle: null,
          lastCarouselFiles: [],
          lastFlyerFiles: [],
          isExportingFlyer: false,
        });
      }

      get().showToast("info", copy.toasts.projectDeleted);
    },

    async renameProject(projectId, nextName) {
      const trimmed = nextName.trim();
      if (!trimmed) return;
      const isActive = get().activeProject.id === projectId;
      const target = isActive
        ? get().activeProject
        : await studioBridge.loadProject(projectId);
      if (!target) return;

      const updated: ProjectState = {
        ...target,
        name: trimmed,
        updatedAt: new Date().toISOString(),
      };
      const { revision, updatedAt } = await studioBridge.saveProject(updated);
      const savedProject: ProjectState = {
        ...updated,
        revision,
        updatedAt,
      };
      const projects = await studioBridge.listProjects();
      set((state) => ({
        ...(isActive ? { activeProject: savedProject } : {}),
        projects,
        projectMeta: {
          ...state.projectMeta,
          [savedProject.id]: deriveProjectMeta(savedProject),
        },
      }));
    },

    async exportProjectBackup(projectId) {
      const targetId = projectId ?? get().activeProject.id;
      const target =
        targetId === get().activeProject.id
          ? get().activeProject
          : await studioBridge.loadProject(targetId);
      if (!target) return;
      const isId = get().uiLanguage === "id";
      const copy = getUiCopy(get().uiLanguage);
      try {
        studioBridge.downloadProjectBackup(target);
        get().showToast(
          "success",
          isId
            ? `Cadangan JSON "${target.name}" berhasil diekspor.`
            : `Exported "${target.name}" backup JSON.`,
        );
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error ? err.message : copy.toasts.backupReadError,
        );
      }
    },

    async importProjectBackup(fileOrJson) {
      const copy = getUiCopy(get().uiLanguage);
      try {
        const rawText =
          typeof fileOrJson === "string" ? fileOrJson : await fileOrJson.text();
        const parsed = parseProjectBackupJson(rawText);

        studioAudioMixer.stopTimelinePlayback();
        if (studioAudioMixer.active) {
          studioAudioMixer.stop();
        }
        stopPreviewAudioUrl();

        const cleanedParsed = await studioBridge.rehydrateProjectMedia(parsed, {
          stripMissingBlobs: true,
        });

        const existingList = await studioBridge.listProjects();
        const idExists =
          existingList.some((p) => p.id === cleanedParsed.id) ||
          get().projects.some((p) => p.id === cleanedParsed.id) ||
          get().activeProject.id === cleanedParsed.id;

        const now = new Date().toISOString();
        const resolvedId = idExists
          ? `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
          : cleanedParsed.id;
        deletedProjectIds.delete(resolvedId);

        const imported: ProjectState = withEnsuredDecks({
          ...cleanedParsed,
          id: resolvedId,
          updatedAt: now,
        });
        const { revision, updatedAt } = await studioBridge.saveProject(imported);
        const savedProject: ProjectState = {
          ...imported,
          revision,
          updatedAt,
        };
        const [projects, metaMap] = await Promise.all([
          studioBridge.listProjects(),
          studioBridge.getProjectMetaMap(),
        ]);
        const firstSceneId = savedProject.scenes[0]?.id ?? null;
        const targetWorkspace: ProjectKind =
          savedProject.projectKind === "carousel"
            ? "carousel"
            : savedProject.projectKind === "flyer"
              ? "flyer"
              : "reel";

        set((state) => ({
          ...buildClearedHistory(),
          activeProject: savedProject,
          activeWorkspace: targetWorkspace,
          ...(targetWorkspace === "carousel"
            ? { activeCarouselStep: "design" as const }
            : targetWorkspace === "flyer"
              ? {
                  activeFlyerStep: (savedProject.assets.length > 0
                    ? "design"
                    : "intake") as FlyerStep,
                }
              : {
                  activeMode: (savedProject.scenes.length > 0 ? "scenes" : "media") as StudioMode,
                }),
          projects,
          projectMeta: {
            ...state.projectMeta,
            ...metaMap,
            [savedProject.id]: deriveProjectMeta(savedProject),
          },
          selectedSceneId: firstSceneId,
          selectedShotId: getFirstShotIdForScene(savedProject, firstSceneId),
          selectedCarouselSlideId: savedProject.carouselDeck?.slides[0]?.id ?? null,
          concept: makeConceptFromProject(savedProject),
          activeDrawer: null,
          currentTimeMs: firstSceneId
            ? getSettledSceneTimeMs(savedProject, firstSceneId)
            : 0,
          auditionEndMs: null,
          isPlaying: false,
          isAuditioningAudio: false,
          isAudioDucked: false,
          previewingTrackId: null,
          previewingVoiceName: null,
          intakeWarnings: [],
          exportProgress: null,
          lastExportSummary: null,
          lastExportBundle: null,
          lastCarouselFiles: [],
          lastFlyerFiles: [],
          isExportingFlyer: false,
        }));
        get().showToast("success", copy.projectsDrawer.importSuccessToast);
      } catch {
        get().showToast("error", copy.projectsDrawer.importErrorToast);
      }
    },

    undo() {
      const state = get();
      if (state.undoStack.length === 0) return;
      const previous = state.undoStack[state.undoStack.length - 1];
      const nextUndoStack = state.undoStack.slice(0, -1);
      const nextRedoStack = [
        ...state.redoStack,
        structuredClone(state.activeProject),
      ].slice(-MAX_UNDO_SNAPSHOTS);

      resetUndoTracking();

      const restored = structuredClone(previous);
      const total = getTotalDurationMs(restored);
      const nextSelectedScene =
        state.selectedSceneId && restored.scenes.some((sc) => sc.id === state.selectedSceneId)
          ? state.selectedSceneId
          : (restored.scenes[0]?.id ?? null);
      const currentShotValid =
        state.selectedShotId &&
        restored.shots.some(
          (sh) => sh.id === state.selectedShotId && sh.sceneId === nextSelectedScene,
        );
      const nextSelectedShot = currentShotValid
        ? state.selectedShotId
        : getFirstShotIdForScene(restored, nextSelectedScene);
      const restoredCarouselSlides = restored.carouselDeck?.slides ?? [];
      const nextSelectedCarouselSlide =
        state.selectedCarouselSlideId &&
        restoredCarouselSlides.some((sl) => sl.id === state.selectedCarouselSlideId)
          ? state.selectedCarouselSlideId
          : (restoredCarouselSlides[0]?.id ?? null);

      set({
        activeProject: restored,
        undoStack: nextUndoStack,
        redoStack: nextRedoStack,
        canUndo: nextUndoStack.length > 0,
        canRedo: nextRedoStack.length > 0,
        selectedSceneId: nextSelectedScene,
        selectedShotId: nextSelectedShot,
        selectedCarouselSlideId: nextSelectedCarouselSlide,
        currentTimeMs: Math.min(state.currentTimeMs, Math.max(0, total)),
        auditionEndMs: null,
      });
      persistQuietly(restored);
      get().showToast(
        "info",
        state.uiLanguage === "id" ? "Perubahan diurungkan." : "Undid last change.",
      );
    },

    redo() {
      const state = get();
      if (state.redoStack.length === 0) return;
      const nextSnapshot = state.redoStack[state.redoStack.length - 1];
      const nextRedoStack = state.redoStack.slice(0, -1);
      const nextUndoStack = [
        ...state.undoStack,
        structuredClone(state.activeProject),
      ].slice(-MAX_UNDO_SNAPSHOTS);

      resetUndoTracking();

      const restored = structuredClone(nextSnapshot);
      const total = getTotalDurationMs(restored);
      const nextSelectedScene =
        state.selectedSceneId && restored.scenes.some((sc) => sc.id === state.selectedSceneId)
          ? state.selectedSceneId
          : (restored.scenes[0]?.id ?? null);
      const currentShotValid =
        state.selectedShotId &&
        restored.shots.some(
          (sh) => sh.id === state.selectedShotId && sh.sceneId === nextSelectedScene,
        );
      const nextSelectedShot = currentShotValid
        ? state.selectedShotId
        : getFirstShotIdForScene(restored, nextSelectedScene);
      const restoredCarouselSlides = restored.carouselDeck?.slides ?? [];
      const nextSelectedCarouselSlide =
        state.selectedCarouselSlideId &&
        restoredCarouselSlides.some((sl) => sl.id === state.selectedCarouselSlideId)
          ? state.selectedCarouselSlideId
          : (restoredCarouselSlides[0]?.id ?? null);

      set({
        activeProject: restored,
        undoStack: nextUndoStack,
        redoStack: nextRedoStack,
        canUndo: nextUndoStack.length > 0,
        canRedo: nextRedoStack.length > 0,
        selectedSceneId: nextSelectedScene,
        selectedShotId: nextSelectedShot,
        selectedCarouselSlideId: nextSelectedCarouselSlide,
        currentTimeMs: Math.min(state.currentTimeMs, Math.max(0, total)),
        auditionEndMs: null,
      });
      persistQuietly(restored);
      get().showToast(
        "info",
        state.uiLanguage === "id" ? "Perubahan diulangi." : "Redid change.",
      );
    },

    async loadDemoProject(localeOverride, kind = "reel") {
      studioAudioMixer.stopTimelinePlayback();
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      const locale = localeOverride ?? get().activeProject.locale;
      const demo = createHydratedDemoProject(locale, "balanced", kind);
      deletedProjectIds.delete(demo.id);
      const { revision, updatedAt } = await studioBridge.saveProject(demo);
      const savedDemo: ProjectState = {
        ...demo,
        revision,
        updatedAt,
      };
      if (kind === "reel") {
        storageSet(DEMO_SCHEMA_VERSION_KEY, DEMO_SCHEMA_VERSION);
      }
      const [projects, metaMap] = await Promise.all([
        studioBridge.listProjects(),
        studioBridge.getProjectMetaMap(),
      ]);
      set((state) => ({
        ...buildClearedHistory(),
        activeProject: savedDemo,
        activeWorkspace: kind,
        ...(kind === "carousel" ? { activeCarouselStep: "design" as const } : {}),
        ...(kind === "flyer" ? { activeFlyerStep: "design" as const } : {}),
        selectedSceneId: savedDemo.scenes[0]?.id ?? null,
        selectedShotId: getFirstShotIdForScene(savedDemo, savedDemo.scenes[0]?.id ?? null),
        selectedCarouselSlideId: savedDemo.carouselDeck?.slides[0]?.id ?? null,
        scenePacingMode: "balanced",
        concept: makeConceptFromProject(savedDemo),
        activeDrawer: null,
        currentTimeMs: savedDemo.scenes[0]
          ? getSettledSceneTimeMs(savedDemo, savedDemo.scenes[0].id)
          : 0,
        auditionEndMs: null,
        isPlaying: false,
        isAuditioningAudio: false,
        previewingTrackId: null,
        intakeWarnings: [],
        lastExportSummary: null,
        lastExportBundle: null,
        lastCarouselFiles: [],
        lastFlyerFiles: [],
        isExportingFlyer: false,
        projects,
        projectMeta: {
          ...state.projectMeta,
          ...metaMap,
          [savedDemo.id]: deriveProjectMeta(savedDemo),
        },
      }));
      const isId = get().uiLanguage === "id";
      get().showToast(
        "success",
        kind === "carousel"
          ? isId
            ? "Memuat proyek demo Carousel Villa Lumina."
            : "Loaded Villa Lumina Carousel demo project."
          : kind === "flyer"
            ? isId
              ? "Memuat proyek demo Single Flyer Villa Lumina."
              : "Loaded Villa Lumina Single Flyer demo project."
            : isId
              ? "Memuat proyek demo Video Reel Villa Lumina."
              : "Loaded Villa Lumina CC0 demo project.",
      );
    },

    setWorkspace(ws) {
      if (ws !== "reel") {
        studioAudioMixer.stopTimelinePlayback();
        if (studioAudioMixer.active) {
          studioAudioMixer.stop();
        }
      }
      set((state) => {
        const stopPatch =
          ws !== "reel"
            ? {
                isPlaying: false,
                auditionEndMs: null,
                isAuditioningAudio: false,
                previewingTrackId: null,
              }
            : {};
        if (ws === "carousel") {
          const hydrated = withEnsuredCarouselDeck(state.activeProject);
          const slides = hydrated.carouselDeck?.slides ?? [];
          const validSlideId =
            state.selectedCarouselSlideId &&
            slides.some((sl) => sl.id === state.selectedCarouselSlideId)
              ? state.selectedCarouselSlideId
              : (slides[0]?.id ?? null);
          return {
            ...stopPatch,
            activeWorkspace: ws,
            ...(hydrated !== state.activeProject ? { activeProject: hydrated } : {}),
            selectedCarouselSlideId: validSlideId,
          };
        }
        if (ws === "flyer") {
          const hydrated = withEnsuredFlyerConfig(state.activeProject);
          return {
            ...stopPatch,
            activeWorkspace: ws,
            ...(hydrated !== state.activeProject ? { activeProject: hydrated } : {}),
          };
        }
        return {
          ...stopPatch,
          activeWorkspace: ws,
        };
      });
    },

    setCarouselStep(step) {
      if (get().isPlaying || get().activeWorkspace !== "carousel") {
        studioAudioMixer.stopTimelinePlayback();
      }
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      set((state) => {
        const hydrated = withEnsuredCarouselDeck(state.activeProject);
        const slides = hydrated.carouselDeck?.slides ?? [];
        const validSlideId =
          state.selectedCarouselSlideId &&
          slides.some((sl) => sl.id === state.selectedCarouselSlideId)
            ? state.selectedCarouselSlideId
            : (slides[0]?.id ?? null);
        return {
          activeWorkspace: "carousel",
          activeCarouselStep: step,
          isPlaying: false,
          auditionEndMs: null,
          isAuditioningAudio: false,
          previewingTrackId: null,
          ...(hydrated !== state.activeProject ? { activeProject: hydrated } : {}),
          selectedCarouselSlideId: validSlideId,
        };
      });
    },

    setCarouselStepByIndex(index1Based) {
      const target = CAROUSEL_STEPS[index1Based - 1];
      if (target) {
        get().setCarouselStep(target);
      }
    },

    setFlyerStep(step) {
      if (get().isPlaying || get().activeWorkspace !== "flyer") {
        studioAudioMixer.stopTimelinePlayback();
      }
      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }
      set((state) => {
        const hydrated = withEnsuredFlyerConfig(state.activeProject);
        return {
          activeWorkspace: "flyer",
          activeFlyerStep: step,
          isPlaying: false,
          auditionEndMs: null,
          isAuditioningAudio: false,
          previewingTrackId: null,
          ...(hydrated !== state.activeProject ? { activeProject: hydrated } : {}),
        };
      });
    },

    setFlyerStepByIndex(index1Based) {
      const target = FLYER_STEPS[index1Based - 1];
      if (target) {
        get().setFlyerStep(target);
      }
    },

    setMode(mode) {
      if (studioAudioMixer.active && mode !== "audio" && mode !== "export") {
        studioAudioMixer.stop();
      }
      set({
        activeWorkspace: "reel",
        activeMode: mode,
        isAuditioningAudio: false,
      });
    },

    setModeByIndex(index1Based) {
      const target = STUDIO_MODES[index1Based - 1];
      if (target) {
        get().setMode(target);
      }
    },

    setDrawer(drawer) {
      set((state) => ({
        activeDrawer: state.activeDrawer === drawer ? null : drawer,
      }));
    },

    setUiLanguage(lang) {
      set({ uiLanguage: lang });
      persistPrefs();
    },

    switchStudioLanguage(lang) {
      get().setUiLanguage(lang);
      get().setLocale(lang === "id" ? "id-ID" : "en-US");
    },

    setLocale(locale) {
      const current = get().activeProject;
      if (current.locale === locale) return;

      const hasUserEditedScenes = current.scenes.some((s) => s.provenance === "user-edited");
      const hasAiDirectorScenes = current.scenes.some((s) => s.provenance === "ai-director");
      const hasProtectedScenes = hasUserEditedScenes || hasAiDirectorScenes;
      const defaultVoiceForLocale = locale === "id-ID" ? "Aoede" : "Kore";

      if (!hasProtectedScenes) {
        const seed = get().angleSeed;
        const defaultDemoRoles = new Set([
          "",
          "Konsultan Properti Senior",
          "Senior Property Advisor",
        ]);

        commitProject(
          (prev) => {
            const isDemoVilla =
              prev.id === "demo-villa-lumina" ||
              prev.id === "demo-villa-carousel" ||
              prev.id === "demo-villa-flyer";
            const nextSpec =
              isDemoVilla && isUneditedDemoSpec(prev.propertySpec, prev.locale)
                ? cloneDemoVillaSpec(locale)
                : prev.propertySpec;

            const defaultDemoFlyerNames = new Set([
              "Villa Lumina — Single Flyer",
              "Villa Lumina — Brosur Satu Halaman",
            ]);
            const nextName =
              prev.id === "demo-villa-flyer" && defaultDemoFlyerNames.has(prev.name)
                ? locale === "id-ID"
                  ? "Villa Lumina — Brosur Satu Halaman"
                  : "Villa Lumina — Single Flyer"
                : prev.name;

            const shouldUpdateRole =
              isDemoVilla &&
              defaultDemoRoles.has((prev.brandKit.agentRole ?? "").trim());

            const nextBrandKit: BrandKit = shouldUpdateRole
              ? {
                  ...prev.brandKit,
                  agentRole:
                    locale === "id-ID"
                      ? "Konsultan Properti Senior"
                      : "Senior Property Advisor",
                }
              : prev.brandKit;

            const plan = buildProceduralCreativePlan({
              spec: nextSpec,
              assets: prev.assets,
              locale,
              archetype: prev.archetype,
              lookId: prev.lookId,
              brandKit: nextBrandKit,
              angleSeed: seed,
            });
            const directedScenes = directSceneDesign(
              plan.scenes,
              prev.assets,
              nextBrandKit,
              prev.lookId,
            );

            const syncedCarouselDeck = buildCarouselDeck({
              propertySpec: nextSpec,
              assets: prev.assets,
              locale,
              lookId: prev.lookId,
              existingDeck: prev.carouselDeck,
              preserveUserEdited: true,
            });

            const syncedFlyerConfig = buildFlyerConfig({
              propertySpec: nextSpec,
              assets: prev.assets,
              locale,
              lookId: prev.lookId,
              existingFlyer: prev.flyerConfig,
              preserveUserEdited: true,
            });

            return {
              ...prev,
              name: nextName,
              locale,
              propertySpec: nextSpec,
              brandKit: nextBrandKit,
              scenes: directedScenes,
              hookVariants: plan.hookVariants,
              carouselDeck: syncedCarouselDeck,
              flyerConfig: syncedFlyerConfig,
              socialCaptionText: plan.socialCaptionText,
              hashtags: plan.hashtags,
              voiceConfig: {
                ...prev.voiceConfig,
                voiceName:
                  prev.voiceConfig.provider === "elevenlabs" ||
                  prev.voiceConfig.provider === "openai"
                    ? prev.voiceConfig.voiceName
                    : defaultVoiceForLocale,
                stylePrompt: plan.voiceStylePrompt || prev.voiceConfig.stylePrompt,
              },
            };
          },
          { rebuildTimeline: true },
        );

        const nextProject = get().activeProject;
        set({
          concept: makeConceptFromProject(nextProject),
          selectedSceneId: nextProject.scenes[0]?.id ?? null,
          selectedShotId: getFirstShotIdForScene(
            nextProject,
            nextProject.scenes[0]?.id ?? null,
          ),
          selectedCarouselSlideId:
            get().selectedCarouselSlideId &&
            nextProject.carouselDeck?.slides.some((sl) => sl.id === get().selectedCarouselSlideId)
              ? get().selectedCarouselSlideId
              : (nextProject.carouselDeck?.slides[0]?.id ?? null),
          currentTimeMs: nextProject.scenes[0]
            ? getSettledSceneTimeMs(nextProject, nextProject.scenes[0].id)
            : 0,
          auditionEndMs: null,
          isPlaying: false,
        });
        return;
      }

      // Preserve user-edited and paid ai-director scenes while recomputing normalizedSpokenText for the new locale
      const rules = get().pronunciationRules;
      commitProject((prev) => {
        const renormalizedScenes = prev.scenes.map((sc) => ({
          ...sc,
          normalizedSpokenText: normalizeSpokenText(
            applyPronunciationRules(sc.spokenText, rules),
            locale,
          ),
        }));
        const plan = buildProceduralCreativePlan({
          spec: prev.propertySpec,
          assets: prev.assets,
          locale,
          archetype: prev.archetype,
          lookId: prev.lookId,
          brandKit: prev.brandKit,
          angleSeed: get().angleSeed,
        });
        const syncedCarouselDeck = buildCarouselDeck({
          propertySpec: prev.propertySpec,
          assets: prev.assets,
          locale,
          lookId: prev.lookId,
          existingDeck: prev.carouselDeck,
          preserveUserEdited: true,
        });
        const syncedFlyerConfig = buildFlyerConfig({
          propertySpec: prev.propertySpec,
          assets: prev.assets,
          locale,
          lookId: prev.lookId,
          existingFlyer: prev.flyerConfig,
          preserveUserEdited: true,
        });
        return {
          ...prev,
          locale,
          scenes: renormalizedScenes,
          carouselDeck: syncedCarouselDeck,
          flyerConfig: syncedFlyerConfig,
          socialCaptionText: plan.socialCaptionText,
          hashtags: plan.hashtags,
          voiceConfig: {
            ...prev.voiceConfig,
            voiceName:
              prev.voiceConfig.provider === "elevenlabs" ||
              prev.voiceConfig.provider === "openai"
                ? prev.voiceConfig.voiceName
                : defaultVoiceForLocale,
          },
        };
      });

      const isIdToast = get().uiLanguage === "id" || locale === "id-ID";
      get().showToast(
        "info",
        hasAiDirectorScenes && hasUserEditedScenes
          ? isIdToast
            ? "Bahasa diubah. Adegan AI Director dan editan manual tetap dipertahankan."
            : "Language switched. Your AI Director and manually edited scenes were preserved."
          : hasAiDirectorScenes
            ? isIdToast
              ? "Bahasa diubah. Adegan hasil AI Director tetap dipertahankan."
              : "Language switched. Your AI Director scenes were preserved."
            : isIdToast
              ? "Bahasa diubah ke Indonesia. Adegan yang Anda edit manual tetap dipertahankan."
              : "Switched to English. Your manually edited scenes were preserved.",
      );
    },

    async saveApiKey(apiKey) {
      const copy = getUiCopy(get().uiLanguage);
      const isId = get().uiLanguage === "id";
      const trimmed = apiKey.trim();
      if (!trimmed) {
        get().clearApiKey();
        return false;
      }
      const busyToken = setBusy(
        isId ? "Memverifikasi kunci API Gemini..." : "Verifying Gemini API key...",
      );
      try {
        const verification = await studioBridge.verifyProviderKey("gemini", trimmed);
        if (!verification.ok) {
          const byok = studioBridge.getByokSettings();
          set({
            byok,
            apiKeyConfigured: isAnyByokKeyConfigured(byok),
            apiConnectionStatus: "error",
          });
          get().showToast(
            "error",
            verification.detail
              ? `${verification.message} (${verification.detail})`
              : verification.message || copy.toasts.geminiKeyVerifyFailed,
          );
          return false;
        }

        const res = await studioBridge.setApiKey(trimmed);
        const byok = studioBridge.getByokSettings();
        const anyConfigured = isAnyByokKeyConfigured(byok);
        set({
          byok,
          creativeModel: byok.geminiCreativeModel || GEMINI_CREATIVE_PRIMARY,
          ttsModel: byok.geminiTtsModel || GEMINI_TTS_PRIMARY,
          apiKeyConfigured: anyConfigured,
          maskedApiKey: res.maskedKey,
          apiConnectionStatus: anyConfigured ? "connected" : "error",
          availableModels: res.models,
        });
        get().showToast("success", copy.toasts.geminiKeySaved);
        return res.configured;
      } catch (err) {
        const byok = studioBridge.getByokSettings();
        set({
          byok,
          apiKeyConfigured: isAnyByokKeyConfigured(byok),
          apiConnectionStatus: "error",
        });
        get().showToast(
          "error",
          err instanceof Error ? err.message : copy.toasts.geminiKeyVerifyFailed,
        );
        return false;
      } finally {
        clearBusy(busyToken);
      }
    },

    async testApiKeyConnection() {
      const copy = getUiCopy(get().uiLanguage);
      const isId = get().uiLanguage === "id";
      const status = studioBridge.getApiKeyStatus();
      const apiKey = studioBridge.getByokSettings().geminiApiKey.trim();
      if (!status.configured || !apiKey) {
        set({ apiConnectionStatus: isAnyByokKeyConfigured(get().byok) ? "connected" : "demo" });
        get().showToast("warning", copy.toasts.geminiKeyRequired);
        return false;
      }
      const busyToken = setBusy(
        isId ? "Menguji koneksi kunci API Gemini..." : "Testing Gemini API connection...",
      );
      try {
        const verification = await studioBridge.verifyProviderKey("gemini", apiKey);
        if (!verification.ok) {
          set({ apiConnectionStatus: "error" });
          get().showToast(
            "error",
            verification.detail
              ? `${verification.message} (${verification.detail})`
              : verification.message || copy.toasts.geminiKeyVerifyFailed,
          );
          return false;
        }

        const models = await studioBridge.listFreeModels();
        set({
          availableModels: models,
          apiConnectionStatus: models.length > 0 ? "connected" : "error",
        });
        get().showToast(
          "success",
          isId
            ? `Terhubung (${models.length} model gratis siap digunakan).`
            : `Connected (${models.length} free-tier models ready).`,
        );
        return true;
      } catch {
        set({ apiConnectionStatus: "error" });
        get().showToast("error", copy.toasts.geminiKeyUnreachable);
        return false;
      } finally {
        clearBusy(busyToken);
      }
    },

    clearApiKey() {
      const copy = getUiCopy(get().uiLanguage);
      studioBridge.clearApiKey();
      const byok = studioBridge.getByokSettings();
      const anyConfigured = isAnyByokKeyConfigured(byok);
      set({
        byok,
        apiKeyConfigured: anyConfigured,
        maskedApiKey: undefined,
        apiConnectionStatus: anyConfigured ? "connected" : "demo",
        availableModels: [...CURATED_FREE_GEMINI_MODELS],
      });
      get().showToast(
        "info",
        anyConfigured ? copy.toasts.geminiKeyCleared : copy.toasts.geminiKeyClearedDemo,
      );
    },

    updateByok(patch) {
      const next = studioBridge.updateByokSettings(patch);
      const anyConfigured = isAnyByokKeyConfigured(next);
      const geminiStatus = studioBridge.getApiKeyStatus();
      const modelsChanged =
        patch.geminiCreativeModel !== undefined || patch.geminiTtsModel !== undefined;
      set({
        byok: next,
        creativeModel: next.geminiCreativeModel || GEMINI_CREATIVE_PRIMARY,
        ttsModel: next.geminiTtsModel || GEMINI_TTS_PRIMARY,
        apiKeyConfigured: anyConfigured,
        maskedApiKey: geminiStatus.maskedKey,
        apiConnectionStatus: anyConfigured ? "connected" : "demo",
      });
      if (modelsChanged) {
        persistPrefs();
      }
    },

    saveProviderKey(provider, apiKey) {
      const trimmed = apiKey.trim();
      if (!trimmed) {
        get().clearProviderKey(provider);
        return;
      }
      const current = get().byok;
      const patch: Partial<ByokSettings> = {};
      switch (provider) {
        case "gemini":
          patch.geminiApiKey = trimmed;
          if (current.activeCreativeProvider === "offline") patch.activeCreativeProvider = "gemini";
          if (current.activeVoiceProvider === "demo") patch.activeVoiceProvider = "gemini";
          break;
        case "openai":
          patch.openaiApiKey = trimmed;
          if (current.activeCreativeProvider === "offline") patch.activeCreativeProvider = "openai";
          if (current.activeVoiceProvider === "demo") patch.activeVoiceProvider = "openai";
          break;
        case "anthropic":
          patch.anthropicApiKey = trimmed;
          if (current.activeCreativeProvider === "offline") {
            patch.activeCreativeProvider = "anthropic";
          }
          break;
        case "elevenlabs":
          patch.elevenlabsApiKey = trimmed;
          if (current.activeVoiceProvider === "demo") patch.activeVoiceProvider = "elevenlabs";
          break;
        case "openrouter":
          patch.openrouterApiKey = trimmed;
          if (current.activeCreativeProvider === "offline") {
            patch.activeCreativeProvider = "openrouter";
          }
          break;
      }
      get().updateByok(patch);
      if (provider === "elevenlabs") {
        void get().refreshElevenLabsQuota();
      }
      const isId = get().uiLanguage === "id";
      get().showToast(
        "success",
        isId
          ? `Kunci API ${provider} tersimpan lokal di browser Anda.`
          : `Saved ${provider} API key locally in your browser.`,
      );
    },

    clearProviderKey(provider) {
      const current = get().byok;
      const cleared: ByokSettings = {
        ...current,
        ...(provider === "gemini" ? { geminiApiKey: "" } : {}),
        ...(provider === "openai" ? { openaiApiKey: "" } : {}),
        ...(provider === "anthropic" ? { anthropicApiKey: "" } : {}),
        ...(provider === "elevenlabs" ? { elevenlabsApiKey: "" } : {}),
        ...(provider === "openrouter" ? { openrouterApiKey: "" } : {}),
      };

      const patch: Partial<ByokSettings> = {
        ...(provider === "gemini" ? { geminiApiKey: "" } : {}),
        ...(provider === "openai" ? { openaiApiKey: "" } : {}),
        ...(provider === "anthropic" ? { anthropicApiKey: "" } : {}),
        ...(provider === "elevenlabs" ? { elevenlabsApiKey: "" } : {}),
        ...(provider === "openrouter" ? { openrouterApiKey: "" } : {}),
      };

      if (current.activeCreativeProvider === provider) {
        patch.activeCreativeProvider = pickFallbackCreativeProvider(cleared);
      }
      if (current.activeVoiceProvider === provider) {
        patch.activeVoiceProvider = pickFallbackVoiceProvider(cleared);
      }

      get().updateByok(patch);
      if (provider === "gemini") {
        set({ availableModels: [...CURATED_FREE_GEMINI_MODELS] });
      }
      if (provider === "elevenlabs") {
        set({ elevenLabsVoices: [...ELEVENLABS_CURATED_VOICES], elevenLabsQuota: null });
      }
      const isId = get().uiLanguage === "id";
      get().showToast(
        "info",
        isId ? `Kunci API ${provider} dihapus.` : `Cleared ${provider} API key.`,
      );
    },

    async testProviderKey(provider) {
      const byok = get().byok;
      const keyMap: Record<ByokProviderId, string> = {
        gemini: byok.geminiApiKey,
        openai: byok.openaiApiKey,
        anthropic: byok.anthropicApiKey,
        elevenlabs: byok.elevenlabsApiKey,
        openrouter: byok.openrouterApiKey,
      };
      const apiKey = keyMap[provider];
      const baseUrl = provider === "openrouter" ? byok.openrouterBaseUrl : undefined;
      const isId = get().uiLanguage === "id";
      const busyToken = setBusy(
        isId ? `Menguji koneksi ${provider}...` : `Testing ${provider} connection...`,
      );
      try {
        const res = await studioBridge.verifyProviderKey(provider, apiKey, baseUrl);
        set({
          apiConnectionStatus: res.ok
            ? "connected"
            : isAnyByokKeyConfigured(get().byok)
              ? "error"
              : "demo",
        });
        get().showToast(
          res.ok ? "success" : "error",
          res.detail ? `${res.message} (${res.detail})` : res.message,
        );
        return res.ok;
      } catch (err) {
        set({ apiConnectionStatus: "error" });
        get().showToast(
          "error",
          err instanceof Error
            ? err.message
            : isId
              ? `Gagal memverifikasi ${provider}.`
              : `Failed to verify ${provider}.`,
        );
        return false;
      } finally {
        clearBusy(busyToken);
      }
    },

    async refreshElevenLabsVoices() {
      const apiKey = get().byok.elevenlabsApiKey.trim();
      if (!apiKey) {
        const curated = [...ELEVENLABS_CURATED_VOICES];
        set({ elevenLabsVoices: curated });
        return curated;
      }
      const isId = get().uiLanguage === "id";
      const busyToken = setBusy(
        isId ? "Mengambil daftar suara ElevenLabs Anda..." : "Fetching your ElevenLabs voices...",
      );
      try {
        const voices = await studioBridge.listElevenLabsVoices(apiKey);
        const nextList = voices.length > 0 ? voices : [...ELEVENLABS_CURATED_VOICES];
        set({ elevenLabsVoices: nextList });
        void get().refreshElevenLabsQuota();
        get().showToast(
          "success",
          isId
            ? `${nextList.length} suara ElevenLabs dimuat.`
            : `Loaded ${nextList.length} ElevenLabs voices.`,
        );
        return nextList;
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error
            ? err.message
            : isId
              ? "Gagal mengambil daftar suara ElevenLabs."
              : "Could not fetch ElevenLabs voices.",
        );
        return get().elevenLabsVoices;
      } finally {
        clearBusy(busyToken);
      }
    },

    async refreshElevenLabsQuota() {
      const apiKey = get().byok.elevenlabsApiKey.trim();
      if (!apiKey) {
        set({ elevenLabsQuota: null });
        return;
      }
      try {
        const quota = await studioBridge.fetchElevenLabsQuota();
        set({ elevenLabsQuota: quota });
      } catch {
        // Non-fatal quota lookup failure
      }
    },

    async fetchCustomModels() {
      const byok = get().byok;
      try {
        const models = await studioBridge.fetchCustomEndpointModels(
          byok.openrouterBaseUrl,
          byok.openrouterApiKey,
        );
        set({ customEndpointModels: models });
        if (models.length > 0) {
          get().showToast("success", `Found ${models.length} model(s) on endpoint.`);
        } else {
          get().showToast("info", "Endpoint responded with 0 models.");
        }
        return models;
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error ? err.message : "Could not fetch models from endpoint.",
        );
        return get().customEndpointModels;
      }
    },

    updateLookPaletteColor(lookId, role, hex) {
      set((state) => ({
        lookStyles: {
          ...state.lookStyles,
          [lookId]: {
            ...state.lookStyles[lookId],
            palette: {
              ...state.lookStyles[lookId].palette,
              [role]: hex,
            },
          },
        },
      }));
      persistPrefs();
      // Sync primary accent to BrandKit without invalidating voiceover!
      if (role === "accent" && get().activeProject.lookId === lookId) {
        commitProject((prev) => ({
          ...prev,
          brandKit: { ...prev.brandKit, accentColor: hex },
        }));
      }
    },

    resetLookPalette(lookId) {
      set((state) => ({
        lookStyles: {
          ...state.lookStyles,
          [lookId]: structuredClone(DEFAULT_LOOK_STYLES[lookId]),
        },
      }));
      persistPrefs();
      if (get().activeProject.lookId === lookId) {
        commitProject((prev) => ({
          ...prev,
          brandKit: {
            ...prev.brandKit,
            accentColor: DEFAULT_LOOK_STYLES[lookId].palette.accent,
          },
        }));
      }
      get().showToast("info", getUiCopy(get().uiLanguage).toasts.paletteReset);
    },

    updateLookFonts(lookId, patch) {
      set((state) => ({
        lookStyles: {
          ...state.lookStyles,
          [lookId]: {
            ...state.lookStyles[lookId],
            ...patch,
          },
        },
      }));
      persistPrefs();
      if (get().activeProject.lookId === lookId) {
        commitProject((prev) => ({
          ...prev,
          brandKit: {
            ...prev.brandKit,
            ...(patch.headlineFont ? { headingFont: patch.headlineFont } : {}),
            ...(patch.labelFont ? { bodyFont: patch.labelFont } : {}),
          },
        }));
      }
    },

    updateBrandKit(patch) {
      commitProject(
        (prev) => ({
          ...prev,
          brandKit: { ...prev.brandKit, ...patch },
          flyerConfig: buildFlyerConfig({
            propertySpec: prev.propertySpec,
            assets: prev.assets,
            locale: prev.locale,
            lookId: prev.lookId,
            existingFlyer: prev.flyerConfig,
            preserveUserEdited: true,
          }),
        }),
        { undoActionKey: "updateBrandKit" },
      );
      void studioBridge.saveBrandKit(get().activeProject.brandKit).catch(() => undefined);
    },

    setProjectName(name) {
      commitProject((prev) => {
        const nextSpec: PropertySpec = { ...prev.propertySpec, title: name };
        return {
          ...prev,
          name,
          propertySpec: nextSpec,
          flyerConfig: buildFlyerConfig({
            propertySpec: nextSpec,
            assets: prev.assets,
            locale: prev.locale,
            lookId: prev.lookId,
            existingFlyer: prev.flyerConfig,
            preserveUserEdited: true,
          }),
        };
      });
    },

    async addBrowserMediaFiles(files) {
      if (files.length === 0) return;
      const originProjectId = get().activeProject.id;
      const isId = get().uiLanguage === "id";
      const copy = getUiCopy(get().uiLanguage);
      const busyToken = setBusy(
        isId
          ? `Memindai ${files.length} file media secara lokal di browser...`
          : `Scanning ${files.length} media file(s) locally in browser...`,
      );
      set({
        mediaScanProgress: { completed: 0, total: files.length, fileName: files[0].name },
      });
      try {
        const ingested = await studioBridge.ingestBrowserFiles(files, (completed, total, fileName) => {
          if (get().activeProject.id === originProjectId) {
            set({ mediaScanProgress: { completed, total, fileName } });
          }
        });
        if (get().activeProject.id !== originProjectId) {
          return;
        }
        if (ingested.length === 0) {
          get().showToast("warning", copy.toasts.noSupportedMedia);
          return;
        }
        commitProject(
          (prev) => {
            const nextAssets = [...prev.assets, ...ingested];
            return {
              ...prev,
              assets: nextAssets,
              carouselDeck: buildCarouselDeck({
                propertySpec: prev.propertySpec,
                assets: nextAssets,
                locale: prev.locale,
                lookId: prev.lookId,
                existingDeck: prev.carouselDeck,
                preserveUserEdited: true,
              }),
              flyerConfig: buildFlyerConfig({
                propertySpec: prev.propertySpec,
                assets: nextAssets,
                locale: prev.locale,
                lookId: prev.lookId,
                existingFlyer: prev.flyerConfig,
                preserveUserEdited: true,
              }),
            };
          },
          { rebuildTimeline: true },
        );
        get().showToast(
          "success",
          isId
            ? `${ingested.length} klip dianalisis lokal di perangkat tanpa unggah ke server.`
            : `Analyzed ${ingested.length} clip(s) on-device with zero server upload.`,
        );
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error ? err.message : copy.toasts.mediaScanError,
          );
        }
      } finally {
        clearBusy(busyToken);
        set({ mediaScanProgress: null });
      }
    },

    removeAsset(assetId) {
      commitProject(
        (prev) => {
          const nextAssets = prev.assets.filter((a) => a.id !== assetId);
          return {
            ...prev,
            assets: nextAssets,
            carouselDeck: healCarouselDeckAssets(prev.carouselDeck, nextAssets),
            flyerConfig: buildFlyerConfig({
              propertySpec: prev.propertySpec,
              assets: nextAssets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingFlyer: prev.flyerConfig,
              preserveUserEdited: true,
            }),
          };
        },
        { rebuildTimeline: true },
      );
    },

    updateAssetCategory(assetId, category) {
      commitProject(
        (prev) => ({
          ...prev,
          assets: prev.assets.map((a) =>
            a.id === assetId ? { ...a, inferredCategory: category } : a,
          ),
          shots:
            category === "floorplan"
              ? prev.shots.map((sh) =>
                  sh.assetId === assetId ? { ...sh, fitMode: "frosted-contain" as const } : sh,
                )
              : prev.shots,
        }),
        { rebuildTimeline: true },
      );
      if (category === "floorplan") {
        let projectToPersist: ProjectState | null = null;
        set((state) => {
          const needsFit = state.activeProject.shots.some(
            (sh) => sh.assetId === assetId && sh.fitMode !== "frosted-contain",
          );
          if (!needsFit) return state;
          const nextProject: ProjectState = {
            ...state.activeProject,
            shots: state.activeProject.shots.map((sh) =>
              sh.assetId === assetId ? { ...sh, fitMode: "frosted-contain" as const } : sh,
            ),
          };
          projectToPersist = nextProject;
          return { activeProject: nextProject };
        });
        if (projectToPersist) {
          persistQuietly(projectToPersist);
        }
      }
    },

    async analyzeAssetsWithVision() {
      if (inFlightActions.has("analyzeAssetsWithVision")) return;
      const copy = getUiCopy(get().uiLanguage);
      const isId = get().uiLanguage === "id";
      const project = get().activeProject;
      if (project.assets.length === 0) {
        get().showToast("warning", copy.toasts.noAssetsForVision);
        return;
      }
      const originProjectId = project.id;
      inFlightActions.add("analyzeAssetsWithVision");
      const busyToken = setBusy(
        isId
          ? `Menganalisis ${project.assets.length} klip dengan AI Vision...`
          : `Analyzing ${project.assets.length} clips with AI Vision...`,
      );
      try {
        const result = await studioBridge.analyzeAssetsWithVision(project.assets, project.locale);
        if (get().activeProject.id !== originProjectId) {
          return;
        }
        const byId = new Map(result.insights.map((ins) => [ins.assetId, ins]));

        commitProject(
          (prev) => {
            const updatedAssets = prev.assets.map((asset) => {
              const insight = byId.get(asset.id);
              if (!insight) return asset;
              const safeFocalPoint: FocalPoint = {
                x: Math.max(0, Math.min(1, insight.focalPoint.x)),
                y: Math.max(0, Math.min(1, insight.focalPoint.y)),
              };
              return {
                ...asset,
                inferredCategory: insight.inferredCategory,
                analysis: asset.analysis
                  ? {
                      ...asset.analysis,
                      focalPoint: safeFocalPoint,
                    }
                  : createDefaultAssetAnalysis(asset, safeFocalPoint),
              };
            });

            const orderIndex = new Map(
              result.recommendedOrderAssetIds.map((id, idx) => [id, idx]),
            );
            const orderedAssets =
              orderIndex.size > 0
                ? [...updatedAssets].sort((a, b) => {
                    const idxA = orderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
                    const idxB = orderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;
                    return idxA - idxB;
                  })
                : updatedAssets;

            const floorplanIds = new Set(
              orderedAssets.filter((a) => a.inferredCategory === "floorplan").map((a) => a.id),
            );

            const syncedCarouselDeck = buildCarouselDeck({
              propertySpec: prev.propertySpec,
              assets: orderedAssets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingDeck: prev.carouselDeck,
              preserveUserEdited: true,
            });
            const syncedFlyerConfig = buildFlyerConfig({
              propertySpec: prev.propertySpec,
              assets: orderedAssets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingFlyer: prev.flyerConfig,
              preserveUserEdited: true,
            });

            const unpinned: ProjectState = {
              ...prev,
              assets: orderedAssets,
              carouselDeck: syncedCarouselDeck,
              flyerConfig: syncedFlyerConfig,
              ...(result.recommendedColorGrade
                ? { colorGrade: result.recommendedColorGrade }
                : {}),
              shots: prev.shots.map((sh) => ({
                ...sh,
                pinned: false,
                ...(floorplanIds.has(sh.assetId) ? { fitMode: "frosted-contain" as const } : {}),
              })),
            };
            return rebuildTimelinePreservingPinned(unpinned, get().scenePacingMode);
          },
          { rebuildTimeline: false },
        );

        get().showToast(
          "success",
          isId
            ? `${result.insights.length} klip diberi label via ${result.usedModel} dan adegan dicocokkan ulang.`
            : `Tagged ${result.insights.length} clip(s) via ${result.usedModel} and re-matched scenes.`,
        );
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error ? err.message : copy.toasts.visionFailed,
          );
        }
      } finally {
        inFlightActions.delete("analyzeAssetsWithVision");
        clearBusy(busyToken);
      }
    },

    async importKnowledgeFile(file) {
      const isId = get().uiLanguage === "id";
      const copy = getUiCopy(get().uiLanguage);
      try {
        const text = await file.text();
        const warnings = get().parseWaListingText(text);
        get().showToast(
          warnings.length > 0 ? "warning" : "success",
          isId
            ? `Brosur "${file.name}" berhasil dibaca (${warnings.length} catatan).`
            : `Parsed brochure "${file.name}" (${warnings.length} notice${warnings.length === 1 ? "" : "s"}).`,
        );
      } catch {
        get().showToast("error", copy.toasts.fileReadError);
      }
    },

    parseWaListingText(rawText) {
      const parsed = parsePropertyListingText(rawText, get().activeProject.locale);
      const normalizedRes = normalizePropertySpec(parsed.spec, get().activeProject.locale);
      const normalized = normalizedRes.spec;
      const mergedWarnings: IntakeWarning[] = [...parsed.warnings];
      for (const w of normalizedRes.warnings) {
        if (!mergedWarnings.some((e) => e.code === w.code && e.message === w.message)) {
          mergedWarnings.push(w);
        }
      }
      commitProject((prev) => ({
        ...prev,
        name: normalized.title || prev.name,
        propertySpec: normalized,
        brandKit: {
          ...prev.brandKit,
          ...(normalized.agentName ? { agentName: normalized.agentName } : {}),
          ...(normalized.agentPhoneWhatsapp
            ? { agentWhatsapp: normalized.agentPhoneWhatsapp }
            : {}),
        },
        carouselDeck: buildCarouselDeck({
          propertySpec: normalized,
          assets: prev.assets,
          locale: prev.locale,
          lookId: prev.lookId,
          existingDeck: prev.carouselDeck,
          preserveUserEdited: true,
        }),
        flyerConfig: buildFlyerConfig({
          propertySpec: normalized,
          assets: prev.assets,
          locale: prev.locale,
          lookId: prev.lookId,
          existingFlyer: prev.flyerConfig,
          preserveUserEdited: true,
        }),
      }));
      set({ intakeWarnings: mergedWarnings });
      return mergedWarnings;
    },

    updatePropertySpec(patch) {
      commitProject(
        (prev) => {
          const nextSpec: PropertySpec = { ...prev.propertySpec, ...patch };
          return {
            ...prev,
            name: patch.title !== undefined && patch.title.trim() ? patch.title : prev.name,
            propertySpec: nextSpec,
            flyerConfig: buildFlyerConfig({
              propertySpec: nextSpec,
              assets: prev.assets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingFlyer: prev.flyerConfig,
              preserveUserEdited: true,
            }),
          };
        },
        { undoActionKey: "updatePropertySpec" },
      );
    },

    setLookId(lookId) {
      const style = get().lookStyles[lookId];
      commitProject((prev) => ({
        ...prev,
        lookId,
        brandKit: style
          ? {
              ...prev.brandKit,
              accentColor: style.palette.accent,
              headingFont: style.headlineFont,
              bodyFont: style.labelFont,
            }
          : prev.brandKit,
        scenes: directSceneDesign(prev.scenes, prev.assets, prev.brandKit, lookId),
        flyerConfig: buildFlyerConfig({
          propertySpec: prev.propertySpec,
          assets: prev.assets,
          locale: prev.locale,
          lookId,
          existingFlyer: prev.flyerConfig,
          preserveUserEdited: true,
        }),
      }));
      const targetId = get().selectedSceneId ?? get().activeProject.scenes[0]?.id;
      if (targetId) {
        get().auditionScene(targetId);
      }
    },

    setColorGrade(grade) {
      commitProject((prev) => ({
        ...prev,
        colorGrade: grade,
      }));
    },

    setAspectRatio(ratio) {
      commitProject((prev) => ({
        ...prev,
        aspectRatio: ratio,
      }));
    },

    setCaptionStyle(style) {
      commitProject((prev) => ({
        ...prev,
        captionStyle: style,
      }));
    },

    setArchetype(archetype) {
      set((state) => ({
        concept: { ...state.concept, storyAngle: archetype },
      }));
      commitProject((prev) => ({
        ...prev,
        archetype,
      }));
    },

    updateConcept(patch) {
      set((state) => ({
        concept: { ...state.concept, ...patch },
      }));
      if (patch.storyAngle) {
        commitProject((prev) => ({
          ...prev,
          archetype: patch.storyAngle!,
        }));
      }
    },

    toggleAbHooks(enabled) {
      commitProject(
        (prev) => ({
          ...prev,
          enableAbHooks: enabled,
          activeHookId: enabled ? prev.activeHookId : "A",
        }),
        { rebuildTimeline: true },
      );
    },

    async craftStoryboard(options) {
      if (inFlightActions.has("craftStoryboard")) return;
      const state = get();
      const project = state.activeProject;
      const concept = state.concept;
      const isId = state.uiLanguage === "id";
      const copy = getUiCopy(state.uiLanguage);

      // Mode: User pasted their own script lines
      if (concept.mode === "script") {
        const trimmedScript = concept.pastedScript.trim();
        if (!trimmedScript) {
          get().showToast("warning", copy.toasts.emptyPastedScript);
          return;
        }
        const paragraphs = trimmedScript
          .split(/\n{2,}|\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        if (paragraphs.length === 0) {
          get().showToast("warning", copy.toasts.emptyPastedScript);
          return;
        }
        const perSceneMs = Math.max(
          2200,
          Math.round((concept.targetSeconds * 1000) / Math.max(1, paragraphs.length)),
        );
        const roles: Scene["beatRole"][] = [
          "hook",
          "hero-space",
          "specs",
          "location-lifestyle",
          "cta-end-card",
        ];
        const customScenes: Scene[] = paragraphs.map((line, idx) => {
          const isSingle = paragraphs.length === 1;
          const isLast = !isSingle && idx === paragraphs.length - 1;
          const beatRole: Scene["beatRole"] = isSingle
            ? "hook"
            : isLast
              ? "cta-end-card"
              : (roles[idx] ?? "hero-space");
          const ruled = applyPronunciationRules(line, state.pronunciationRules);
          return {
            id: `scene_custom_${idx + 1}`,
            index: idx,
            beatRole,
            spokenText: line,
            normalizedSpokenText: normalizeSpokenText(ruled, project.locale),
            headlineText:
              idx === 0
                ? project.propertySpec.priceDisplay || project.propertySpec.title || "Property Tour"
                : isLast
                  ? project.brandKit.agentName || "Book Private Viewing"
                  : line.slice(0, 48),
            subheadlineText:
              idx === 0 ? project.propertySpec.location : isLast ? project.brandKit.agencyName : "",
            blockType:
              idx === 0 ? "hook-classic" : isLast ? "agent-end-card" : "headline-stack",
            textZone: idx === 0 ? "upper" : isLast ? "center" : "lower",
            entranceMotion: "fade-rise",
            provenance: "user-edited",
            durationMs: perSceneMs,
          };
        });

        const directed = directSceneDesign(
          customScenes,
          project.assets,
          project.brandKit,
          project.lookId,
        );

        commitProject(
          (prev) => ({
            ...prev,
            scenes: directed,
            hookVariants: [],
            activeHookId: "A",
            carouselDeck: buildCarouselDeck({
              propertySpec: prev.propertySpec,
              assets: prev.assets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingDeck: prev.carouselDeck,
              preserveUserEdited: true,
            }),
            flyerConfig: buildFlyerConfig({
              propertySpec: prev.propertySpec,
              assets: prev.assets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingFlyer: prev.flyerConfig,
              preserveUserEdited: true,
            }),
          }),
          { rebuildTimeline: true },
        );
        const nextAfterScript = get().activeProject;
        set({
          activeWorkspace: "reel",
          activeMode: "scenes",
          selectedSceneId: directed[0]?.id ?? null,
          selectedShotId: getFirstShotIdForScene(nextAfterScript, directed[0]?.id ?? null),
          currentTimeMs: directed[0]
            ? getSettledSceneTimeMs(nextAfterScript, directed[0].id)
            : 0,
          auditionEndMs: null,
          isPlaying: false,
          lastPlanModel: "user-script",
        });
        get().showToast(
          "success",
          isId
            ? `Berhasil menyusun ${directed.length} adegan dari naskah Anda.`
            : `Built ${directed.length}-scene storyboard from your script.`,
        );
        return;
      }

      const originProjectId = project.id;
      const nextSeed = options?.nextAngle ? state.angleSeed + 1 : state.angleSeed;
      const activeProvider = state.byok.activeCreativeProvider;
      const triedLiveProvider =
        activeProvider !== "offline" && hasCreativeKeyForProvider(state.byok, activeProvider);
      inFlightActions.add("craftStoryboard");
      const busyToken = setBusy(
        triedLiveProvider
          ? isId
            ? `Menyusun storyboard melalui ${activeProvider}...`
            : `Crafting storyboard via ${activeProvider}...`
          : isId
            ? "Menyusun storyboard (Perencana offline Mode Demo)..."
            : "Crafting storyboard (Demo Mode offline planner)...",
      );

      try {
        const plan = await studioBridge.generateCreativePlan({
          projectId: project.id,
          propertySpec: {
            ...project.propertySpec,
            promoText: concept.briefNotes.trim() || project.propertySpec.promoText,
          },
          assets: project.assets,
          brandKit: project.brandKit,
          locale: project.locale,
          archetype: concept.storyAngle,
          lookId: project.lookId,
          enableAbHooks: project.enableAbHooks,
          angleSeed: nextSeed,
          creativeModel: state.byok.geminiCreativeModel || state.creativeModel,
          creativeProvider: activeProvider,
        });

        if (get().activeProject.id !== originProjectId) {
          return;
        }

        const latestRules = get().pronunciationRules;
        // Scale scene durations proportionally to requested target duration (15s / 30s / 45s)
        const rawTotalMs = plan.scenes.reduce((sum, s) => sum + s.durationMs, 0);
        const targetMs = concept.targetSeconds * 1000;
        const scale = rawTotalMs > 0 ? Math.max(0.55, Math.min(1.85, targetMs / rawTotalMs)) : 1;
        const scaledScenes = plan.scenes.map((sc, idx) => ({
          ...sc,
          index: idx,
          durationMs: Math.max(1800, Math.round((sc.durationMs * scale) / 100) * 100),
          normalizedSpokenText: normalizeSpokenText(
            applyPronunciationRules(sc.spokenText, latestRules),
            project.locale,
          ),
        }));

        const planWarnings = plan.warnings ?? [];
        const fallbackWarnings = planWarnings.filter((w) =>
          isDirectorFallbackWarningCode(w.code),
        );
        const baseWarnings = get().intakeWarnings.filter(
          (w) => !isDirectorFallbackWarningCode(w.code),
        );
        const mergedWarnings: IntakeWarning[] = [...baseWarnings];
        for (const w of planWarnings) {
          if (!mergedWarnings.some((e) => e.code === w.code && e.message === w.message)) {
            mergedWarnings.push(w);
          }
        }

        commitProject(
          (prev) => ({
            ...prev,
            archetype: concept.storyAngle,
            scenes: scaledScenes,
            hookVariants: plan.hookVariants,
            carouselDeck: buildCarouselDeck({
              propertySpec: prev.propertySpec,
              assets: prev.assets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingDeck: prev.carouselDeck,
              preserveUserEdited: true,
            }),
            flyerConfig: buildFlyerConfig({
              propertySpec: prev.propertySpec,
              assets: prev.assets,
              locale: prev.locale,
              lookId: prev.lookId,
              existingFlyer: prev.flyerConfig,
              preserveUserEdited: true,
            }),
            socialCaptionText: plan.socialCaptionText,
            hashtags: plan.hashtags,
            voiceConfig: {
              ...prev.voiceConfig,
              stylePrompt: plan.voiceStylePrompt || prev.voiceConfig.stylePrompt,
            },
          }),
          { rebuildTimeline: true },
        );

        const nextAfterAi = get().activeProject;
        set({
          angleSeed: nextSeed,
          intakeWarnings: mergedWarnings,
          activeWorkspace: "reel",
          activeMode: "scenes",
          selectedSceneId: scaledScenes[0]?.id ?? null,
          selectedShotId: getFirstShotIdForScene(nextAfterAi, scaledScenes[0]?.id ?? null),
          currentTimeMs: scaledScenes[0]
            ? getSettledSceneTimeMs(nextAfterAi, scaledScenes[0].id)
            : 0,
          auditionEndMs: null,
          isPlaying: false,
          lastPlanModel: plan.usedModel,
        });

        const usedFallback =
          fallbackWarnings.length > 0 ||
          (triedLiveProvider && plan.usedModel === "demo-offline-planner");
        if (usedFallback) {
          const reason = fallbackWarnings[0]?.message?.trim();
          const providerLabel = activeProvider !== "offline" ? activeProvider : "AI";
          get().showToast(
            "warning",
            reason
              ? isId
                ? `AI ${providerLabel} beralih ke Perencana Offline: ${reason}`
                : `Live ${providerLabel} fell back to Offline Planner: ${reason}`
              : isId
                ? `AI ${providerLabel} tidak tersedia — memakai Perencana Offline (${scaledScenes.length} adegan).`
                : `Live ${providerLabel} unavailable — used Offline Planner (${scaledScenes.length} scenes).`,
          );
        } else {
          const modelNote =
            plan.usedModel === "demo-offline-planner"
              ? copy.toasts.offlineDemoPlanner
              : plan.usedModel;
          get().showToast(
            "success",
            isId
              ? `Storyboard siap melalui ${modelNote} (${scaledScenes.length} adegan).`
              : `Storyboard ready via ${modelNote} (${scaledScenes.length} scenes).`,
          );
        }
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error ? err.message : copy.toasts.storyboardFailed,
          );
        }
      } finally {
        inFlightActions.delete("craftStoryboard");
        clearBusy(busyToken);
      }
    },

    selectScene(sceneId, seekCinema = true) {
      const project = get().activeProject;
      const settledMs = getSettledSceneTimeMs(project, sceneId);
      set({
        selectedSceneId: sceneId,
        selectedShotId: getFirstShotIdForScene(project, sceneId),
        ...(seekCinema
          ? { currentTimeMs: settledMs, isPlaying: false, auditionEndMs: null }
          : {}),
      });
    },

    auditionScene(sceneId) {
      const project = get().activeProject;
      if (!project.scenes.some((sc) => sc.id === sceneId)) return;
      const seg = getSceneTiming(project, sceneId);
      const auditionEndMs = seg.startMs + Math.min(1150, Math.round(seg.durationMs * 0.65));
      set({
        selectedSceneId: sceneId,
        selectedShotId: getFirstShotIdForScene(project, sceneId),
        currentTimeMs: seg.startMs,
        auditionEndMs,
        isPlaying: true,
      });
    },

    clearAudition() {
      set({ auditionEndMs: null });
    },

    setActiveHookId(hookId) {
      commitProject(
        (prev) => ({
          ...prev,
          activeHookId: hookId,
        }),
        { rebuildTimeline: true },
      );
    },

    updateScene(sceneId, patch) {
      const rules = get().pronunciationRules;
      commitProject(
        (prev) => {
          const updated: ProjectState = {
            ...prev,
            scenes: prev.scenes.map((sc) => {
              if (sc.id !== sceneId) return sc;
              const nextSpoken = patch.spokenText !== undefined ? patch.spokenText : sc.spokenText;
              const nextNorm =
                patch.spokenText !== undefined
                  ? normalizeSpokenText(applyPronunciationRules(nextSpoken, rules), prev.locale)
                  : (patch.normalizedSpokenText ?? sc.normalizedSpokenText);
              return {
                ...sc,
                ...patch,
                spokenText: nextSpoken,
                normalizedSpokenText: nextNorm,
                provenance: "user-edited",
              };
            }),
          };
          if (patch.durationMs !== undefined) {
            return rescaleSceneDurationInProject(updated, sceneId, patch.durationMs);
          }
          return updated;
        },
        { rebuildTimeline: false },
      );
    },

    resizeSceneDuration(sceneId, durationMs) {
      commitProject(
        (prev) => {
          if (!prev.scenes.some((sc) => sc.id === sceneId)) return prev;
          return rescaleSceneDurationInProject(prev, sceneId, durationMs);
        },
        { undoActionKey: `resizeSceneDuration:${sceneId}` },
      );
    },

    addScene() {
      const id = `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      commitProject(
        (prev) => {
          const isId = prev.locale === "id-ID";
          const insertIdx = Math.max(0, prev.scenes.length - 1);
          const spoken = isId
            ? "[warm] Detail ruang yang nyaman untuk aktivitas keluarga setiap hari."
            : "[warm] Thoughtful spatial details crafted for effortless everyday living.";
          const newScene: Scene = {
            id,
            index: insertIdx,
            beatRole: "hero-space",
            spokenText: spoken,
            normalizedSpokenText: normalizeSpokenText(spoken, prev.locale),
            headlineText: isId ? "Detail Ruang Utama" : "Architectural Detail",
            subheadlineText: prev.propertySpec.location || "",
            blockType: "headline-stack",
            textZone: "lower",
            entranceMotion: "fade-rise",
            provenance: "user-edited",
            durationMs: 3200,
          };
          const copy = [...prev.scenes];
          copy.splice(insertIdx, 0, newScene);
          return {
            ...prev,
            scenes: copy.map((sc, i) => ({ ...sc, index: i })),
          };
        },
        { rebuildTimeline: true },
      );
      const afterAdd = get().activeProject;
      set({
        selectedSceneId: id,
        selectedShotId: getFirstShotIdForScene(afterAdd, id),
        currentTimeMs: getSettledSceneTimeMs(afterAdd, id),
        isPlaying: false,
        auditionEndMs: null,
      });
    },

    removeScene(sceneId) {
      if (get().activeProject.scenes.length <= 1) {
        get().showToast("warning", getUiCopy(get().uiLanguage).toasts.needOneScene);
        return;
      }
      commitProject(
        (prev) => ({
          ...prev,
          scenes: prev.scenes
            .filter((sc) => sc.id !== sceneId)
            .map((sc, i) => ({ ...sc, index: i })),
        }),
        { rebuildTimeline: true },
      );
    },

    moveScene(sceneId, direction) {
      const scenes = get().activeProject.scenes;
      const idx = scenes.findIndex((s) => s.id === sceneId);
      if (idx < 0) return;
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= scenes.length) return;
      get().reorderScenes(idx, targetIdx);
    },

    reorderScenes(fromIndex, toIndex) {
      const prevLen = get().activeProject.scenes.length;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        fromIndex >= prevLen ||
        toIndex < 0 ||
        toIndex >= prevLen
      ) {
        return;
      }
      commitProject(
        (prev) => {
          const copy = [...prev.scenes];
          const [moved] = copy.splice(fromIndex, 1);
          if (!moved) return prev;
          copy.splice(toIndex, 0, moved);
          return {
            ...prev,
            scenes: copy.map((sc, i) => ({ ...sc, index: i })),
          };
        },
        { rebuildTimeline: true, preserveAllSceneShots: true },
      );
      const selected = get().selectedSceneId;
      if (selected) {
        const settledMs = getSettledSceneTimeMs(get().activeProject, selected);
        set({ currentTimeMs: settledMs, isPlaying: false, auditionEndMs: null });
      }
    },

    duplicateScene(sceneId) {
      const state = get();
      const idx = state.activeProject.scenes.findIndex((s) => s.id === sceneId);
      if (idx < 0) return;
      const clonedId = `scene_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      commitProject(
        (prev) => {
          const srcIdx = prev.scenes.findIndex((s) => s.id === sceneId);
          if (srcIdx < 0) return prev;
          const sourceScene = prev.scenes[srcIdx];
          const clonedScene: Scene = {
            ...structuredClone(sourceScene),
            id: clonedId,
            index: srcIdx + 1,
            provenance: "user-edited",
          };
          const nextScenes = [...prev.scenes];
          nextScenes.splice(srcIdx + 1, 0, clonedScene);

          const sourceShots = prev.shots.filter((sh) => sh.sceneId === sceneId);
          const nextShots =
            sourceShots.length > 0
              ? [
                  ...prev.shots,
                  ...sourceShots.map((sh) => ({
                    ...structuredClone(sh),
                    id: nextShotId(clonedId),
                    sceneId: clonedId,
                    pinned: true,
                  })),
                ]
              : prev.shots;

          return {
            ...prev,
            scenes: nextScenes.map((sc, i) => ({ ...sc, index: i })),
            shots: nextShots,
          };
        },
        { rebuildTimeline: true, preserveAllSceneShots: true },
      );
      const nextProject = get().activeProject;
      set({
        selectedSceneId: clonedId,
        selectedShotId: getFirstShotIdForScene(nextProject, clonedId),
        currentTimeMs: getSettledSceneTimeMs(nextProject, clonedId),
        isPlaying: false,
        auditionEndMs: null,
      });
    },

    assignAssetToScene(sceneId, assetId) {
      commitProject((prev) => {
        const asset = prev.assets.find((a) => a.id === assetId);
        const scene = prev.scenes.find((s) => s.id === sceneId);
        if (!asset || !scene) return prev;

        const sceneShots = prev.shots.filter((sh) => sh.sceneId === sceneId);
        if (sceneShots.length > 0) {
          const activeShotId = get().selectedShotId;
          const targetShot =
            sceneShots.find((sh) => sh.id === activeShotId) ?? sceneShots[0];
          return {
            ...prev,
            shots: prev.shots.map((shot) => {
              if (shot.id !== targetShot.id) return shot;
              const span = Math.max(MIN_SHOT_DURATION_MS, shot.timelineEndMs - shot.timelineStartMs);
              const { sourceStartMs, sourceEndMs } = computeShotSourceWindow(asset, span, 0);
              return {
                ...shot,
                assetId: asset.id,
                kind: asset.kind,
                sourceStartMs,
                sourceEndMs,
                kenBurns: asset.kind === "photo" ? (shot.kenBurns ?? "push-in") : undefined,
                pinned: true,
              };
            }),
          };
        }

        const seg = getSceneTiming(prev, sceneId);
        const span = Math.max(MIN_SHOT_DURATION_MS, seg.durationMs);
        const { sourceStartMs, sourceEndMs } = computeShotSourceWindow(asset, span, 0);
        const createdShot: TimelineShot = {
          id: nextShotId(sceneId),
          sceneId,
          assetId: asset.id,
          kind: asset.kind,
          timelineStartMs: seg.startMs,
          timelineEndMs: seg.endMs,
          sourceStartMs,
          sourceEndMs,
          punchIn: 1.0,
          kenBurns: asset.kind === "photo" ? "push-in" : undefined,
          transitionIn: seg.startMs === 0 ? "cut" : "dissolve",
          pinned: true,
        };
        return {
          ...prev,
          shots: [...prev.shots, createdShot].sort((a, b) => a.timelineStartMs - b.timelineStartMs),
        };
      });
    },

    cycleSceneDesign(sceneId) {
      commitProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((sc) => {
          if (sc.id !== sceneId) return sc;
          const currIdx = DESIGN_BLOCK_CYCLE.indexOf(sc.blockType);
          const nextBlock = DESIGN_BLOCK_CYCLE[(currIdx + 1) % DESIGN_BLOCK_CYCLE.length];
          return {
            ...sc,
            blockType: nextBlock,
            provenance: "user-edited",
          };
        }),
      }));
      get().auditionScene(sceneId);
    },

    rematchFootage() {
      commitProject(
        (prev) => {
          const unpinned = prev.shots.map((s) => ({ ...s, pinned: false }));
          return rebuildTimelinePreservingPinned(
            { ...prev, shots: unpinned },
            get().scenePacingMode,
          );
        },
        { rebuildTimeline: false },
      );
      get().showToast("info", getUiCopy(get().uiLanguage).toasts.rematchedFootage);
    },

    setSceneTextMode(sceneId, mode) {
      set((state) => ({
        sceneTextModes: { ...state.sceneTextModes, [sceneId]: mode },
      }));
      if (mode === "checklist") {
        const scene = get().activeProject.scenes.find((s) => s.id === sceneId);
        if (scene && scene.blockType !== "checklist") {
          get().updateScene(sceneId, {
            blockType: "checklist",
            listItems:
              scene.listItems && scene.listItems.length > 0
                ? scene.listItems
                : get().activeProject.propertySpec.highlights.slice(0, 3),
          });
        }
      }
    },

    swapShotAsset(shotId, newAssetId) {
      commitProject((prev) => {
        const asset = prev.assets.find((a) => a.id === newAssetId);
        if (!asset) return prev;
        return {
          ...prev,
          shots: prev.shots.map((shot) => {
            if (shot.id !== shotId) return shot;
            const span = Math.max(MIN_SHOT_DURATION_MS, shot.timelineEndMs - shot.timelineStartMs);
            const { sourceStartMs, sourceEndMs } = computeShotSourceWindow(asset, span, 0);
            return {
              ...shot,
              assetId: asset.id,
              kind: asset.kind,
              sourceStartMs,
              sourceEndMs,
              kenBurns: asset.kind === "photo" ? (shot.kenBurns ?? "push-in") : undefined,
              pinned: true,
            };
          }),
        };
      });
    },

    updateShot(shotId, patch) {
      commitProject((prev) => ({
        ...prev,
        shots: prev.shots.map((shot) =>
          shot.id === shotId
            ? {
                ...shot,
                ...patch,
                id: shot.id,
                sceneId: shot.sceneId,
              }
            : shot,
        ),
      }));
    },

    updateShotFitMode(shotId, fitMode) {
      commitProject((prev) => ({
        ...prev,
        shots: prev.shots.map((shot) =>
          shot.id === shotId ? { ...shot, fitMode, pinned: true } : shot,
        ),
      }));
    },

    updateShotFocalPoint(shotId, focalPoint) {
      const clamped: FocalPoint | undefined = focalPoint
        ? {
            x: Math.max(0.05, Math.min(0.95, Number(focalPoint.x.toFixed(4)))),
            y: Math.max(0.05, Math.min(0.95, Number(focalPoint.y.toFixed(4)))),
          }
        : undefined;
      commitProject(
        (prev) => ({
          ...prev,
          shots: prev.shots.map((shot) =>
            shot.id === shotId ? { ...shot, focalPoint: clamped } : shot,
          ),
        }),
        { undoActionKey: `updateShotFocalPoint:${shotId}` },
      );
    },

    trimShotSource(shotId, sourceStartMs, sourceEndMs) {
      commitProject(
        (prev) => ({
          ...prev,
          shots: prev.shots.map((shot) =>
            shot.id === shotId
              ? {
                  ...shot,
                  sourceStartMs: Math.max(0, Math.round(sourceStartMs)),
                  sourceEndMs: Math.max(Math.round(sourceStartMs) + 500, Math.round(sourceEndMs)),
                  pinned: true,
                }
              : shot,
          ),
        }),
        { undoActionKey: `trimShotSource:${shotId}` },
      );
    },

    updateShotKenBurns(shotId, move) {
      commitProject((prev) => ({
        ...prev,
        shots: prev.shots.map((shot) =>
          shot.id === shotId ? { ...shot, kenBurns: move, pinned: true } : shot,
        ),
      }));
    },

    togglePinShot(shotId) {
      commitProject((prev) => ({
        ...prev,
        shots: prev.shots.map((shot) =>
          shot.id === shotId ? { ...shot, pinned: !shot.pinned } : shot,
        ),
      }));
    },

    setScenePacingMode(mode) {
      set({ scenePacingMode: mode });
      commitProject((prev) => applyPacingToProject(prev, mode));
    },

    selectShot(shotId, audition = true) {
      const project = get().activeProject;
      const shot = project.shots.find((sh) => sh.id === shotId);
      if (!shot) return;
      if (audition !== false) {
        set({
          selectedShotId: shot.id,
          selectedSceneId: shot.sceneId,
          currentTimeMs: shot.timelineStartMs,
          auditionEndMs: Math.min(shot.timelineEndMs, shot.timelineStartMs + 1100),
          isPlaying: true,
        });
      } else {
        set({
          selectedShotId: shot.id,
          selectedSceneId: shot.sceneId,
        });
      }
    },

    addShotToScene(sceneId, splitRatio) {
      const state = get();
      const prevProject = state.activeProject;
      const scene = prevProject.scenes.find((sc) => sc.id === sceneId);
      if (!scene || prevProject.assets.length === 0) return;

      const existingSceneShots = prevProject.shots.filter((sh) => sh.sceneId === sceneId);
      if (existingSceneShots.length >= MAX_SHOTS_PER_SCENE) {
        get().showToast("info", getUiCopy(get().uiLanguage).toasts.maxShotsPerScene);
        return;
      }

      const sceneSeg = getSceneTiming(prevProject, sceneId);
      const sceneDur = sceneSeg.endMs - sceneSeg.startMs;
      if (existingSceneShots.length > 0 && sceneDur < (existingSceneShots.length + 1) * MIN_SHOT_DURATION_MS) {
        get().showToast("warning", getUiCopy(get().uiLanguage).toasts.sceneTooShortForShot);
        return;
      }

      let createdShotId: string | null = null;

      commitProject((prev) => {
        const assetById = new Map(prev.assets.map((a) => [a.id, a]));
        const sceneShots = prev.shots.filter((sh) => sh.sceneId === sceneId);
        if (sceneShots.length >= MAX_SHOTS_PER_SCENE) return prev;

        const usageCount = new Map<string, number>();
        for (const sh of prev.shots) {
          usageCount.set(sh.assetId, (usageCount.get(sh.assetId) ?? 0) + 1);
        }

        if (sceneShots.length === 0) {
          const seg = getSceneTiming(prev, sceneId);
          const chosen = prev.assets[0];
          const span = Math.max(MIN_SHOT_DURATION_MS, seg.durationMs);
          const { sourceStartMs, sourceEndMs } = computeShotSourceWindow(chosen, span, 0);
          const freshId = nextShotId(sceneId);
          createdShotId = freshId;
          const freshShot: TimelineShot = {
            id: freshId,
            sceneId,
            assetId: chosen.id,
            kind: chosen.kind,
            timelineStartMs: seg.startMs,
            timelineEndMs: seg.endMs,
            sourceStartMs,
            sourceEndMs,
            punchIn: 1.0,
            kenBurns: chosen.kind === "photo" ? "push-in" : undefined,
            transitionIn: seg.startMs === 0 ? "cut" : "dissolve",
            pinned: true,
          };
          return {
            ...prev,
            shots: [...prev.shots, freshShot].sort((a, b) => a.timelineStartMs - b.timelineStartMs),
          };
        }

        const sceneStart = sceneShots[0].timelineStartMs;
        const sceneEnd = sceneShots[sceneShots.length - 1].timelineEndMs;
        const totalSceneDur = sceneEnd - sceneStart;
        if (totalSceneDur < (sceneShots.length + 1) * MIN_SHOT_DURATION_MS) {
          return prev;
        }

        // Determine which shot to split and at what cut point
        let targetShotIdx = 0;
        let requestedCutMs: number | null = null;

        if (splitRatio !== undefined && Number.isFinite(splitRatio)) {
          const clampedRatio = Math.max(0.05, Math.min(0.95, splitRatio));
          const sceneCutMs = Math.round(sceneStart + totalSceneDur * clampedRatio);
          const containingIdx = sceneShots.findIndex(
            (sh) => sceneCutMs >= sh.timelineStartMs && sceneCutMs <= sh.timelineEndMs,
          );
          targetShotIdx = containingIdx >= 0 ? containingIdx : sceneShots.length - 1;
          requestedCutMs = sceneCutMs;
        } else {
          const activeShotIdx = sceneShots.findIndex((sh) => sh.id === state.selectedShotId);
          const activeShot = activeShotIdx >= 0 ? sceneShots[activeShotIdx] : undefined;
          if (
            activeShot &&
            activeShot.timelineEndMs - activeShot.timelineStartMs >= MIN_SHOT_DURATION_MS * 2
          ) {
            targetShotIdx = activeShotIdx;
          } else {
            let longestIdx = 0;
            let longestDur = -1;
            for (let i = 0; i < sceneShots.length; i += 1) {
              const dur = sceneShots[i].timelineEndMs - sceneShots[i].timelineStartMs;
              if (dur > longestDur) {
                longestDur = dur;
                longestIdx = i;
              }
            }
            targetShotIdx = longestIdx;
          }
        }

        const targetShot = sceneShots[targetShotIdx];
        const targetDur = targetShot.timelineEndMs - targetShot.timelineStartMs;
        const globalTargetIdx = prev.shots.findIndex((sh) => sh.id === targetShot.id);
        const rightNeighbor = prev.shots[globalTargetIdx + 1];

        const avoidAdjacentIds = new Set<string>([targetShot.assetId]);
        if (rightNeighbor) {
          avoidAdjacentIds.add(rightNeighbor.assetId);
        }
        const avoidSceneAssetIds = new Set<string>(sceneShots.map((sh) => sh.assetId));
        const avoidRoomCategories = new Set<RoomCategory>();
        for (const sh of sceneShots) {
          const a = assetById.get(sh.assetId);
          if (a) avoidRoomCategories.add(a.inferredCategory);
        }
        const avoidDHashes: string[] = [];
        const targetAsset = assetById.get(targetShot.assetId);
        if (targetAsset?.analysis?.dHashHex) avoidDHashes.push(targetAsset.analysis.dHashHex);
        const rightAsset = rightNeighbor ? assetById.get(rightNeighbor.assetId) : undefined;
        if (rightAsset?.analysis?.dHashHex) avoidDHashes.push(rightAsset.analysis.dHashHex);

        const chosenAsset =
          pickDistinctAssetForCut({
            assets: prev.assets,
            usageCount,
            avoidAdjacentIds,
            avoidSceneAssetIds,
            avoidRoomCategories,
            avoidDHashes,
          }) ?? prev.assets[0];

        const sameAsset = chosenAsset.id === targetShot.assetId;
        const newShotId = nextShotId(sceneId);
        createdShotId = newShotId;

        const baseNewShot: TimelineShot = {
          id: newShotId,
          sceneId,
          assetId: chosenAsset.id,
          kind: chosenAsset.kind,
          timelineStartMs: targetShot.timelineStartMs,
          timelineEndMs: targetShot.timelineEndMs,
          sourceStartMs: 0,
          sourceEndMs: MIN_SHOT_DURATION_MS,
          punchIn:
            sameAsset && targetShot.punchIn <= 1.05 ? PUNCH_IN_FALLBACK_SCALE : 1.0,
          kenBurns:
            chosenAsset.kind === "photo"
              ? pickAlternateKenBurns(targetShot.kenBurns, sceneShots.length)
              : undefined,
          transitionIn: "cut",
          pinned: true,
        };

        let nextSceneShots: TimelineShot[];

        if (targetDur >= MIN_SHOT_DURATION_MS * 2) {
          const minCut = targetShot.timelineStartMs + MIN_SHOT_DURATION_MS;
          const maxCut = targetShot.timelineEndMs - MIN_SHOT_DURATION_MS;
          const rawCut =
            requestedCutMs !== null
              ? requestedCutMs
              : Math.round((targetShot.timelineStartMs + targetShot.timelineEndMs) / 2);
          const cutMs = Math.max(minCut, Math.min(maxCut, rawCut));

          const leftDur = cutMs - targetShot.timelineStartMs;
          const rightDur = targetShot.timelineEndMs - cutMs;
          const leftSource = syncShotSourceToDuration(
            targetShot,
            leftDur,
            assetById.get(targetShot.assetId),
          );
          const rightSource = computeShotSourceWindow(
            chosenAsset,
            rightDur,
            sameAsset ? leftDur : 0,
          );

          const leftHalf: TimelineShot = {
            ...targetShot,
            timelineEndMs: cutMs,
            sourceStartMs: leftSource.sourceStartMs,
            sourceEndMs: leftSource.sourceEndMs,
            pinned: true,
          };
          const rightHalf: TimelineShot = {
            ...baseNewShot,
            timelineStartMs: cutMs,
            timelineEndMs: targetShot.timelineEndMs,
            sourceStartMs: rightSource.sourceStartMs,
            sourceEndMs: rightSource.sourceEndMs,
          };

          nextSceneShots = [...sceneShots];
          nextSceneShots.splice(targetShotIdx, 1, leftHalf, rightHalf);
        } else {
          // Target shot itself is < 1600ms, but scene has room for another >= 800ms shot: insert & rebalance
          const inserted: TimelineShot[] = [];
          const weights: number[] = [];
          for (let i = 0; i < sceneShots.length; i += 1) {
            const sh = sceneShots[i];
            const dur = Math.max(MIN_SHOT_DURATION_MS, sh.timelineEndMs - sh.timelineStartMs);
            if (i === targetShotIdx) {
              inserted.push({ ...sh, pinned: true });
              inserted.push(baseNewShot);
              weights.push(Math.max(MIN_SHOT_DURATION_MS, dur / 2));
              weights.push(Math.max(MIN_SHOT_DURATION_MS, dur / 2));
            } else {
              inserted.push(sh);
              weights.push(dur);
            }
          }
          nextSceneShots = layoutShotsAcrossWindow(
            inserted,
            sceneStart,
            sceneEnd,
            assetById,
            weights,
          );
        }

        let replaced = false;
        const nextShots: TimelineShot[] = [];
        for (const sh of prev.shots) {
          if (sh.sceneId === sceneId) {
            if (!replaced) {
              nextShots.push(...nextSceneShots);
              replaced = true;
            }
          } else {
            nextShots.push(sh);
          }
        }

        return {
          ...prev,
          shots: nextShots,
        };
      });

      if (createdShotId) {
        set({
          selectedSceneId: sceneId,
          selectedShotId: createdShotId,
        });
      }
    },

    removeShotFromScene(shotId) {
      let neighborShotId: string | null = null;
      let targetSceneId: string | null = null;

      commitProject((prev) => {
        const targetShot = prev.shots.find((sh) => sh.id === shotId);
        if (!targetShot) return prev;
        const siblings = prev.shots.filter((sh) => sh.sceneId === targetShot.sceneId);
        if (siblings.length < 2) return prev;

        const idx = siblings.findIndex((sh) => sh.id === shotId);
        if (idx < 0) return prev;

        const assetById = new Map(prev.assets.map((a) => [a.id, a]));
        const absorbPrev = idx > 0;
        const neighborIdx = absorbPrev ? idx - 1 : idx + 1;
        const neighbor = siblings[neighborIdx];
        neighborShotId = neighbor.id;
        targetSceneId = targetShot.sceneId;

        const mergedStart = absorbPrev ? neighbor.timelineStartMs : targetShot.timelineStartMs;
        const mergedEnd = absorbPrev ? targetShot.timelineEndMs : neighbor.timelineEndMs;
        const mergedDur = Math.max(MIN_SHOT_DURATION_MS, mergedEnd - mergedStart);
        const mergedSource = syncShotSourceToDuration(
          neighbor,
          mergedDur,
          assetById.get(neighbor.assetId),
        );

        const updatedNeighbor: TimelineShot = {
          ...neighbor,
          timelineStartMs: mergedStart,
          timelineEndMs: mergedEnd,
          sourceStartMs: mergedSource.sourceStartMs,
          sourceEndMs: mergedSource.sourceEndMs,
        };

        const nextShots = prev.shots
          .filter((sh) => sh.id !== shotId)
          .map((sh) => (sh.id === neighbor.id ? updatedNeighbor : sh));

        return {
          ...prev,
          shots: nextShots,
        };
      });

      if (neighborShotId && targetSceneId) {
        set({
          selectedSceneId: targetSceneId,
          selectedShotId: neighborShotId,
        });
      }
    },

    reorderShotsInScene(sceneId, fromShotIndex, toShotIndex) {
      commitProject((prev) => {
        const siblings = prev.shots.filter((sh) => sh.sceneId === sceneId);
        if (
          fromShotIndex === toShotIndex ||
          fromShotIndex < 0 ||
          fromShotIndex >= siblings.length ||
          toShotIndex < 0 ||
          toShotIndex >= siblings.length
        ) {
          return prev;
        }

        const sceneStart = siblings[0].timelineStartMs;
        const sceneEnd = siblings[siblings.length - 1].timelineEndMs;
        const reordered = [...siblings];
        const [moved] = reordered.splice(fromShotIndex, 1);
        if (!moved) return prev;
        reordered.splice(toShotIndex, 0, moved);

        let cursor = sceneStart;
        const retimed = reordered.map((sh, i) => {
          const dur = Math.max(MIN_SHOT_DURATION_MS, sh.timelineEndMs - sh.timelineStartMs);
          const nextStart = cursor;
          const nextEnd = i === reordered.length - 1 ? sceneEnd : cursor + dur;
          cursor = nextEnd;
          return {
            ...sh,
            timelineStartMs: nextStart,
            timelineEndMs: nextEnd,
            pinned: true,
          };
        });

        let replaced = false;
        const nextShots: TimelineShot[] = [];
        for (const sh of prev.shots) {
          if (sh.sceneId === sceneId) {
            if (!replaced) {
              nextShots.push(...retimed);
              replaced = true;
            }
          } else {
            nextShots.push(sh);
          }
        }

        return {
          ...prev,
          shots: nextShots,
        };
      });
    },

    adjustCutBetweenShots(leftShotId, rightShotId, newCutTimelineMs) {
      commitProject((prev) => {
        const leftIdx = prev.shots.findIndex((sh) => sh.id === leftShotId);
        const rightIdx = prev.shots.findIndex((sh) => sh.id === rightShotId);
        if (leftIdx < 0 || rightIdx !== leftIdx + 1) return prev;

        const leftShot = prev.shots[leftIdx];
        const rightShot = prev.shots[rightIdx];
        if (leftShot.sceneId !== rightShot.sceneId) return prev;

        const minCut = leftShot.timelineStartMs + MIN_SHOT_DURATION_MS;
        const maxCut = rightShot.timelineEndMs - MIN_SHOT_DURATION_MS;
        if (maxCut < minCut) return prev;

        const clampedCut = Math.max(minCut, Math.min(maxCut, Math.round(newCutTimelineMs)));
        const assetById = new Map(prev.assets.map((a) => [a.id, a]));
        const leftDur = clampedCut - leftShot.timelineStartMs;
        const rightDur = rightShot.timelineEndMs - clampedCut;

        const leftSource = syncShotSourceToDuration(
          leftShot,
          leftDur,
          assetById.get(leftShot.assetId),
        );
        const rightSource = syncShotSourceToDuration(
          rightShot,
          rightDur,
          assetById.get(rightShot.assetId),
        );

        const nextShots = [...prev.shots];
        nextShots[leftIdx] = {
          ...leftShot,
          timelineEndMs: clampedCut,
          sourceStartMs: leftSource.sourceStartMs,
          sourceEndMs: leftSource.sourceEndMs,
          pinned: true,
        };
        nextShots[rightIdx] = {
          ...rightShot,
          timelineStartMs: clampedCut,
          sourceStartMs: rightSource.sourceStartMs,
          sourceEndMs: rightSource.sourceEndMs,
          pinned: true,
        };

        return {
          ...prev,
          shots: nextShots,
        };
      }, { undoActionKey: `adjustCut:${leftShotId}:${rightShotId}` });
    },

    resetSceneShotsToAuto(sceneId) {
      const mode = get().scenePacingMode;
      commitProject((prev) => {
        if (!prev.scenes.some((sc) => sc.id === sceneId)) return prev;
        const unpinned: ProjectState = {
          ...prev,
          shots: prev.shots.map((sh) =>
            sh.sceneId === sceneId ? { ...sh, pinned: false } : sh,
          ),
        };
        return applyPacingToProject(unpinned, mode, { onlySceneId: sceneId });
      });
      const updated = get();
      if (updated.selectedSceneId === sceneId) {
        set({
          selectedShotId: getFirstShotIdForScene(updated.activeProject, sceneId),
        });
      }
    },

    updateVoiceConfig(patch) {
      commitProject((prev) => ({
        ...prev,
        voiceConfig: { ...prev.voiceConfig, ...patch },
      }));
    },

    setVoiceTone(tone) {
      const paceMap: Record<VoiceTone, VoiceConfig["speakingPace"]> = {
        warm: "standard",
        calm: "relaxed",
        energetic: "energetic",
      };
      const promptMap: Record<VoiceTone, string> = {
        warm: "Warm, articulate editorial property host with natural phrasing.",
        calm: "Serene, measured luxury architectural narrator with unhurried poise.",
        energetic: "Crisp, upbeat short-form presenter with punchy opening momentum.",
      };
      set({ voiceTone: tone });
      get().updateVoiceConfig({
        speakingPace: paceMap[tone],
        stylePrompt: promptMap[tone],
      });
    },

    setSpeakingSpeed(speed) {
      const clamped = Math.max(0.8, Math.min(1.25, Number(speed.toFixed(2))));
      const pace: VoiceConfig["speakingPace"] =
        clamped >= 1.1 ? "energetic" : clamped <= 0.92 ? "relaxed" : "standard";
      set({ speakingSpeed: clamped });
      get().updateVoiceConfig({ speakingPace: pace });
    },

    addPronunciationRule(from, to) {
      if (!from.trim() || !to.trim()) return;
      const nextRules = [...get().pronunciationRules, { from: from.trim(), to: to.trim() }];
      set({ pronunciationRules: nextRules });
      commitProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((sc) => ({
          ...sc,
          normalizedSpokenText: normalizeSpokenText(
            applyPronunciationRules(sc.spokenText, nextRules),
            prev.locale,
          ),
        })),
      }));
    },

    removePronunciationRule(index) {
      const nextRules = get().pronunciationRules.filter((_, i) => i !== index);
      set({ pronunciationRules: nextRules });
      commitProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((sc) => ({
          ...sc,
          normalizedSpokenText: normalizeSpokenText(
            applyPronunciationRules(sc.spokenText, nextRules),
            prev.locale,
          ),
        })),
      }));
    },

    async generateVoiceover() {
      if (inFlightActions.has("generateVoiceover")) return;
      const state = get();
      const project = state.activeProject;
      const isId = state.uiLanguage === "id";
      const copy = getUiCopy(state.uiLanguage);
      if (project.scenes.length === 0) {
        get().showToast("warning", copy.toasts.noScenesForVoice);
        return;
      }

      const originProjectId = project.id;
      const byok = state.byok;
      const effectiveVoiceProvider: VoiceConfig["provider"] =
        byok.activeVoiceProvider === "elevenlabs" && byok.elevenlabsApiKey
          ? "elevenlabs"
          : byok.activeVoiceProvider === "openai" && byok.openaiApiKey
            ? "openai"
            : byok.activeVoiceProvider === "gemini" && byok.geminiApiKey
              ? "gemini"
              : "fake";

      const effectiveModel =
        effectiveVoiceProvider === "elevenlabs"
          ? byok.elevenlabsModel
          : effectiveVoiceProvider === "openai"
            ? byok.openaiTtsModel
            : byok.geminiTtsModel || GEMINI_TTS_PRIMARY;

      const effectiveVoiceName =
        effectiveVoiceProvider === "elevenlabs"
          ? byok.elevenlabsVoiceId
          : effectiveVoiceProvider === "openai"
            ? byok.openaiVoiceName
            : project.voiceConfig.voiceName;

      inFlightActions.add("generateVoiceover");
      const busyToken = setBusy(
        effectiveVoiceProvider !== "fake"
          ? isId
            ? `Membuat suara ${effectiveVoiceName} via ${effectiveVoiceProvider}...`
            : `Synthesizing ${effectiveVoiceName} via ${effectiveVoiceProvider}...`
          : isId
            ? "Membuat WAV voiceover demo secara lokal..."
            : "Synthesizing demo voiceover WAV locally...",
      );

      try {
        const result: VoiceSynthesisResultWithFallback = await studioBridge.synthesizeVoice({
          projectId: project.id,
          scenes: project.scenes,
          hookVariants: project.hookVariants,
          enableAbHooks: project.enableAbHooks,
          locale: project.locale,
          voiceConfig: {
            ...project.voiceConfig,
            provider: effectiveVoiceProvider,
            model: effectiveModel,
            voiceName: effectiveVoiceName,
          },
        });

        if (get().activeProject.id !== originProjectId) {
          return;
        }

        recordVoiceSceneTexts(result.cacheKey, project.scenes);
        commitProject(
          (prev) => ({
            ...prev,
            voiceResult: result,
            captionCues: result.captionCues,
          }),
          { rebuildTimeline: true, clearVoiceStale: true },
        );

        const fallbackReason = result.fallbackReason?.trim();
        if (fallbackReason || result.modelUsed === "demo-synth-tts-fallback") {
          const providerLabel =
            effectiveVoiceProvider !== "fake" ? effectiveVoiceProvider : byok.activeVoiceProvider;
          get().showToast(
            "warning",
            fallbackReason
              ? isId
                ? `Suara ${providerLabel} gagal (${fallbackReason}). Menggunakan suara Demo Synth sementara.`
                : `Live ${providerLabel} voice failed (${fallbackReason}). Fell back to Demo Synth voice.`
              : isId
                ? `Suara ${providerLabel} tidak tersedia. Menggunakan suara Demo Synth sementara.`
                : `Live ${providerLabel} voice unavailable. Fell back to Demo Synth voice.`,
          );
        } else if (result.modelUsed.startsWith("demo-")) {
          get().showToast("success", copy.toasts.demoVoiceReady);
        } else {
          get().showToast(
            "success",
            isId
              ? `Voiceover siap melalui ${result.modelUsed}.`
              : `Voiceover ready via ${result.modelUsed}.`,
          );
        }
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error ? err.message : copy.toasts.voiceFailed,
          );
        }
      } finally {
        inFlightActions.delete("generateVoiceover");
        clearBusy(busyToken);
      }
    },

    async uploadBrowserVoiceNote(file, labelName) {
      const state = get();
      const project = state.activeProject;
      const isId = state.uiLanguage === "id";
      const copy = getUiCopy(state.uiLanguage);
      if (project.scenes.length === 0) {
        get().showToast("warning", copy.toasts.noScenesForVoiceUpload);
        return;
      }
      const originProjectId = project.id;
      const displayName =
        labelName || (file instanceof File ? file.name : "mic-recording.webm");
      const busyToken = setBusy(
        isId
          ? `Mendekode & menyelaraskan "${displayName}" ke adegan...`
          : `Decoding & aligning "${displayName}" to scenes...`,
      );

      try {
        const result = await studioBridge.decodeUploadedVoice({
          file,
          scenes: project.scenes,
          hookVariants: project.enableAbHooks ? project.hookVariants : undefined,
          locale: project.locale,
        });

        if (get().activeProject.id !== originProjectId) {
          return;
        }

        recordVoiceSceneTexts(result.cacheKey, project.scenes);
        commitProject(
          (prev) => ({
            ...prev,
            voiceConfig: {
              ...prev.voiceConfig,
              provider: "upload",
              uploadedAudioPath: displayName,
            },
            voiceResult: result,
            captionCues: result.captionCues,
          }),
          { rebuildTimeline: true, clearVoiceStale: true },
        );

        get().showToast(
          "success",
          isId
            ? `"${displayName}" berhasil diselaraskan ke ${project.scenes.length} adegan.`
            : `Aligned "${displayName}" across ${project.scenes.length} scenes.`,
        );
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error ? err.message : copy.toasts.voiceDecodeError,
          );
        }
      } finally {
        clearBusy(busyToken);
      }
    },

    previewVoiceSample(voiceName, previewUrl) {
      if (get().previewingVoiceName === voiceName) {
        stopPreviewAudioUrl();
        set({ previewingVoiceName: null });
        return;
      }
      stopPreviewAudioUrl();
      if (previewUrl && previewUrl.trim().length > 0) {
        set({ previewingVoiceName: voiceName });
        const started = playPreviewAudioUrl(previewUrl, () => {
          if (get().previewingVoiceName === voiceName) {
            set({ previewingVoiceName: null });
          }
        });
        if (!started) {
          set({ previewingVoiceName: null });
        }
        return;
      }
      set({ previewingVoiceName: voiceName });
      studioAudioMixer.playVoiceSampleTone(voiceName, get().activeProject.locale);
      setTimeout(() => {
        if (get().previewingVoiceName === voiceName) {
          set({ previewingVoiceName: null });
        }
      }, 850);
    },

    setBgmTrackId(trackId) {
      commitProject(
        (prev) => ({
          ...prev,
          bgmTrackId: trackId,
          customBgmTrack:
            prev.customBgmTrack && prev.customBgmTrack.id === trackId
              ? prev.customBgmTrack
              : undefined,
        }),
        { rebuildTimeline: prevHasBeatSync(get().activeProject) },
      );
    },

    setBgmVolume(volume) {
      const clamped = Math.max(0, Math.min(1, volume));
      studioAudioMixer.setBgmVolume(clamped);
      commitProject(
        (prev) => ({
          ...prev,
          bgmVolume: clamped,
        }),
        { undoActionKey: "setBgmVolume" },
      );
    },

    setBeatSyncEnabled(enabled) {
      commitProject(
        (prev) => ({
          ...prev,
          beatSyncEnabled: enabled,
        }),
        { rebuildTimeline: true },
      );
    },

    setSoundFxPreset(preset) {
      commitProject((prev) => ({
        ...prev,
        soundFxPreset: preset,
      }));
    },

    async uploadCustomBgm(file, fileName) {
      const originProjectId = get().activeProject.id;
      const isId = get().uiLanguage === "id";
      const copy = getUiCopy(get().uiLanguage);
      const displayName =
        fileName || (file instanceof File ? file.name : "custom-music.wav");
      const busyToken = setBusy(
        isId
          ? `Menganalisis tempo & ketukan untuk "${displayName}"...`
          : `Analyzing tempo & beats for "${displayName}"...`,
      );

      try {
        const track = await decodeUploadedBgmFile(file, displayName);
        await studioBridge.putMediaBlob(getCustomBgmBlobKey(track.id), file, track.urlOrPath);

        if (get().activeProject.id !== originProjectId) {
          return;
        }

        // Preserve any previous custom BGM blob: URL so undoStack snapshots stay playable.
        commitProject(
          (prev) => {
            const updated: ProjectState = {
              ...prev,
              customBgmTrack: track,
              bgmTrackId: track.id,
            };
            return prev.beatSyncEnabled
              ? snapUnpinnedShotCutsToBeats(updated, track.beatTimestampsMs)
              : updated;
          },
          { rebuildTimeline: false },
        );

        get().showToast(
          "success",
          isId
            ? `"${track.title}" dimuat (${track.bpm} BPM · ${track.beatTimestampsMs.length} ketukan terdeteksi).`
            : `Loaded "${track.title}" (${track.bpm} BPM · ${track.beatTimestampsMs.length} beats detected).`,
        );
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error ? err.message : copy.toasts.bgmDecodeError,
          );
        }
      } finally {
        clearBusy(busyToken);
      }
    },

    clearCustomBgm() {
      const prevCustom = get().activeProject.customBgmTrack;
      if (prevCustom && get().previewingTrackId === prevCustom.id && studioAudioMixer.active) {
        studioAudioMixer.stop();
        set({ previewingTrackId: null });
      }
      // Do NOT revoke prevCustom.urlOrPath before commitProject snapshots it into undoStack.
      commitProject(
        (prev) => ({
          ...prev,
          customBgmTrack: undefined,
          bgmTrackId: "luxury-calm-01",
        }),
        { rebuildTimeline: prevHasBeatSync(get().activeProject) },
      );
      get().showToast("info", getUiCopy(get().uiLanguage).toasts.resetCustomBgm);
    },

    async previewBgmTrack(trackId) {
      if (get().previewingTrackId === trackId && studioAudioMixer.active) {
        studioAudioMixer.stop();
        set({ previewingTrackId: null, isAuditioningAudio: false });
        return;
      }
      const project = get().activeProject;
      const customTrack =
        project.customBgmTrack && project.customBgmTrack.id === trackId
          ? project.customBgmTrack
          : undefined;
      set({ previewingTrackId: trackId, isAuditioningAudio: false });
      try {
        const started = await studioAudioMixer.startAudition({
          bgmTrackId: trackId,
          customBgmTrack: customTrack,
          bgmVolume: Math.max(0.25, project.bgmVolume),
          captionCues: [],
          bgmOnly: true,
          onStop: () => set({ previewingTrackId: null }),
        });
        if (!started && get().previewingTrackId === trackId) {
          set({ previewingTrackId: null });
        }
      } catch (err) {
        set({ previewingTrackId: null, isAuditioningAudio: false });
        get().showToast(
          "error",
          err instanceof Error
            ? err.message
            : getUiCopy(get().uiLanguage).toasts.bgmPreviewError,
        );
      }
    },

    async toggleAudioAudition() {
      if (studioAudioMixer.active && get().isAuditioningAudio) {
        studioAudioMixer.stop();
        set({ isAuditioningAudio: false, isAudioDucked: false });
        return;
      }

      const project = get().activeProject;
      set({ isAuditioningAudio: true, previewingTrackId: null });
      try {
        const started = await studioAudioMixer.startAudition({
          bgmTrackId: project.bgmTrackId,
          customBgmTrack: project.customBgmTrack,
          bgmVolume: project.bgmVolume,
          soundFxPreset: project.soundFxPreset ?? "subtle",
          captionCues: project.captionCues,
          voiceResult: project.voiceResult,
          project,
          onDuckingChange: (isDucked) => set({ isAudioDucked: isDucked }),
          onStop: () => set({ isAuditioningAudio: false, isAudioDucked: false }),
        });

        if (!started) {
          set({ isAuditioningAudio: false, isAudioDucked: false });
        }
      } catch (err) {
        set({ isAuditioningAudio: false, isAudioDucked: false });
        get().showToast(
          "error",
          err instanceof Error
            ? err.message
            : getUiCopy(get().uiLanguage).toasts.audioAuditionError,
        );
      }
    },

    // 05 Carousel
    selectCarouselSlide(slideId) {
      const deck = ensureProjectCarouselDeck(get().activeProject);
      if (!deck.slides.some((sl) => sl.id === slideId)) return;
      set({ selectedCarouselSlideId: slideId });
    },

    updateCarouselDeckConfig(patch) {
      commitProject((prev) => {
        const deck = ensureProjectCarouselDeck(prev);
        return {
          ...prev,
          carouselDeck: {
            ...deck,
            ...patch,
            slides: deck.slides,
          },
        };
      });
    },

    regenerateCarouselDeck() {
      commitProject((prev) => {
        const existing = prev.carouselDeck;
        const rebuilt = buildCarouselDeck({
          propertySpec: prev.propertySpec,
          assets: prev.assets,
          locale: prev.locale,
          lookId: prev.lookId,
          existingDeck: existing,
          preserveUserEdited: false,
        });
        const nextDeck: CarouselDeckConfig = existing
          ? {
              enabled: existing.enabled,
              previewFormat: existing.previewFormat,
              themePack: existing.themePack ?? rebuilt.themePack,
              customPaperColor: existing.customPaperColor,
              customBlockColor: existing.customBlockColor,
              customAccentColor: existing.customAccentColor,
              showBrandFooterBar: existing.showBrandFooterBar ?? rebuilt.showBrandFooterBar,
              seamlessSplitPair: existing.seamlessSplitPair,
              showSlideCounter: existing.showSlideCounter,
              showSwipeHint: existing.showSwipeHint,
              slides: rebuilt.slides,
            }
          : rebuilt;
        return {
          ...prev,
          carouselDeck: nextDeck,
        };
      });
      const nextProject = get().activeProject;
      const firstSlideId = nextProject.carouselDeck?.slides[0]?.id ?? null;
      const slideCount = nextProject.carouselDeck?.slides.length ?? 0;
      set({ selectedCarouselSlideId: firstSlideId });
      get().showToast(
        "success",
        get().uiLanguage === "id"
          ? `Deck carousel dibuat ulang (${slideCount} slide).`
          : `Regenerated carousel deck (${slideCount} slides).`,
      );
    },

    updateCarouselSlide(slideId, patch) {
      const hasFocalPointPatch = "focalPoint" in patch;
      const clampedFocalPoint: FocalPoint | undefined =
        hasFocalPointPatch && patch.focalPoint
          ? {
              x: Math.max(0.05, Math.min(0.95, Number(patch.focalPoint.x.toFixed(4)))),
              y: Math.max(0.05, Math.min(0.95, Number(patch.focalPoint.y.toFixed(4)))),
            }
          : undefined;
      const patchKeys = Object.keys(patch);
      const isFocalOnlyDrag = patchKeys.length === 1 && hasFocalPointPatch;

      commitProject(
        (prev) => {
          const deck = ensureProjectCarouselDeck(prev);
          if (!deck.slides.some((sl) => sl.id === slideId)) return prev;
          return {
            ...prev,
            carouselDeck: {
              ...deck,
              slides: deck.slides.map((slide) => {
                if (slide.id !== slideId) return slide;
                return {
                  ...slide,
                  ...patch,
                  id: slide.id,
                  index: slide.index,
                  ...(hasFocalPointPatch ? { focalPoint: clampedFocalPoint } : {}),
                  provenance: "user-edited" as const,
                };
              }),
            },
          };
        },
        isFocalOnlyDrag
          ? { undoActionKey: `updateCarouselSlideFocal:${slideId}` }
          : undefined,
      );
    },

    addCarouselSlide(afterSlideId) {
      const newId = `cslide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      commitProject((prev) => {
        const deck = ensureProjectCarouselDeck(prev);
        const isId = prev.locale === "id-ID";
        const afterIdx = afterSlideId
          ? deck.slides.findIndex((sl) => sl.id === afterSlideId)
          : -1;
        const lastSlideIsCta = deck.slides[deck.slides.length - 1]?.role === "cta-card";
        const insertIdx =
          afterIdx >= 0
            ? afterIdx + 1
            : lastSlideIsCta && deck.slides.length > 0
              ? deck.slides.length - 1
              : deck.slides.length;

        const usedAssetCounts = new Map<string, number>();
        for (const sl of deck.slides) {
          if (sl.assetId) {
            usedAssetCounts.set(sl.assetId, (usedAssetCounts.get(sl.assetId) ?? 0) + 1);
          }
        }
        const nonFloorplan = prev.assets.filter((a) => a.inferredCategory !== "floorplan");
        const candidatePool = nonFloorplan.length > 0 ? nonFloorplan : prev.assets;
        const chosenAsset = [...candidatePool].sort((a, b) => {
          const usesDiff = (usedAssetCounts.get(a.id) ?? 0) - (usedAssetCounts.get(b.id) ?? 0);
          if (usesDiff !== 0) return usesDiff;
          return (b.analysis?.aestheticScore ?? 65) - (a.analysis?.aestheticScore ?? 65);
        })[0];

        const newSlide: CarouselSlide = {
          id: newId,
          index: insertIdx,
          role: "signature-room",
          slideLayout: "angled-bento-card",
          assetId: chosenAsset?.id,
          kickerText: isId ? "Ruang Unggulan" : "Signature Space",
          headlineText: isId ? "Detail Ruang & Interior" : "Architectural Interior Detail",
          subheadlineText: prev.propertySpec.location || undefined,
          blockType: "headline-stack",
          textZone: "lower",
          focalPoint: chosenAsset?.analysis?.focalPoint
            ? { ...chosenAsset.analysis.focalPoint }
            : undefined,
          provenance: "user-edited",
        };

        const copy = [...deck.slides];
        copy.splice(insertIdx, 0, newSlide);
        return {
          ...prev,
          carouselDeck: {
            ...deck,
            slides: copy.map((sl, i) => ({ ...sl, index: i })),
          },
        };
      });
      set({ selectedCarouselSlideId: newId });
    },

    duplicateCarouselSlide(slideId) {
      const currentDeck = ensureProjectCarouselDeck(get().activeProject);
      if (!currentDeck.slides.some((sl) => sl.id === slideId)) return;
      const clonedId = `cslide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      commitProject((prev) => {
        const deck = ensureProjectCarouselDeck(prev);
        const srcIdx = deck.slides.findIndex((sl) => sl.id === slideId);
        if (srcIdx < 0) return prev;
        const source = deck.slides[srcIdx];
        const cloned: CarouselSlide = {
          ...structuredClone(source),
          id: clonedId,
          index: srcIdx + 1,
          provenance: "user-edited",
        };
        const nextSlides = [...deck.slides];
        nextSlides.splice(srcIdx + 1, 0, cloned);
        return {
          ...prev,
          carouselDeck: {
            ...deck,
            slides: nextSlides.map((sl, i) => ({ ...sl, index: i })),
          },
        };
      });
      set({ selectedCarouselSlideId: clonedId });
    },

    removeCarouselSlide(slideId) {
      const currentDeck = ensureProjectCarouselDeck(get().activeProject);
      if (currentDeck.slides.length <= 2) {
        get().showToast(
          "warning",
          get().uiLanguage === "id"
            ? "Carousel membutuhkan minimal 2 slide."
            : "A carousel deck needs at least 2 slides.",
        );
        return;
      }
      const removeIdx = currentDeck.slides.findIndex((sl) => sl.id === slideId);
      if (removeIdx < 0) return;

      const remainingAfter = currentDeck.slides.filter((sl) => sl.id !== slideId);
      const fallbackSlideId =
        remainingAfter[Math.min(removeIdx, remainingAfter.length - 1)]?.id ?? null;

      commitProject((prev) => {
        const deck = ensureProjectCarouselDeck(prev);
        if (deck.slides.length <= 2) return prev;
        const nextSlides = deck.slides
          .filter((sl) => sl.id !== slideId)
          .map((sl, i) => ({ ...sl, index: i }));
        return {
          ...prev,
          carouselDeck: {
            ...deck,
            slides: nextSlides,
          },
        };
      });

      if (get().selectedCarouselSlideId === slideId || !get().selectedCarouselSlideId) {
        set({ selectedCarouselSlideId: fallbackSlideId });
      }
    },

    reorderCarouselSlide(fromIndex, toIndex) {
      const slidesLen = ensureProjectCarouselDeck(get().activeProject).slides.length;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        fromIndex >= slidesLen ||
        toIndex < 0 ||
        toIndex >= slidesLen
      ) {
        return;
      }
      commitProject((prev) => {
        const deck = ensureProjectCarouselDeck(prev);
        const copy = [...deck.slides];
        const [moved] = copy.splice(fromIndex, 1);
        if (!moved) return prev;
        copy.splice(toIndex, 0, moved);
        return {
          ...prev,
          carouselDeck: {
            ...deck,
            slides: copy.map((sl, i) => ({ ...sl, index: i })),
          },
        };
      });
    },

    async exportCarouselQuick(kind) {
      if (inFlightActions.has("exportCarouselQuick")) return;
      const project = get().activeProject;
      const originProjectId = project.id;
      const isId = get().uiLanguage === "id";
      inFlightActions.add("exportCarouselQuick");
      const busyToken = setBusy(
        kind === "pdf"
          ? isId
            ? "Menyusun E-Brosur PDF carousel..."
            : "Rendering carousel PDF e-brochure..."
          : isId
            ? "Mengemas semua slide carousel & PDF (.zip)..."
            : "Packaging all carousel slides & PDF (.zip)...",
      );
      let wakeLock: ScreenWakeLockHandle | null = null;
      try {
        wakeLock = await acquireScreenWakeLock();
        const result = await studioBridge.exportCarouselQuickPack(project, kind);
        if (get().activeProject.id !== originProjectId) return;
        get().showToast(
          "success",
          kind === "pdf"
            ? isId
              ? `E-Brosur PDF siap: ${result.fileName}`
              : `Downloaded PDF e-brochure: ${result.fileName}`
            : isId
              ? `Paket carousel siap (${result.fileCount} file): ${result.fileName}`
              : `Downloaded carousel pack (${result.fileCount} files): ${result.fileName}`,
        );
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error
              ? err.message
              : isId
                ? "Gagal mengekspor paket carousel."
                : "Could not export carousel pack.",
          );
        }
      } finally {
        if (wakeLock) {
          await wakeLock.release().catch(() => undefined);
        }
        inFlightActions.delete("exportCarouselQuick");
        clearBusy(busyToken);
      }
    },

    async exportCarouselBundle(options) {
      const isId = get().uiLanguage === "id";
      if (!options.include4x5 && !options.include9x16 && !options.includePdf) {
        get().showToast(
          "warning",
          isId
            ? "Pilih minimal satu format ekspor carousel (4:5, 9:16, atau PDF)."
            : "Select at least one carousel format (4:5, 9:16, or PDF) to render.",
        );
        return [];
      }
      if (get().isExporting || inFlightActions.has("exportCarouselBundle")) {
        return get().lastCarouselFiles;
      }

      const project = withEnsuredCarouselDeck(get().activeProject);
      const originProjectId = project.id;
      inFlightActions.add("exportCarouselBundle");
      set({ isExporting: true });
      const busyToken = setBusy(
        isId
          ? "Merender paket slide carousel & PDF..."
          : "Rendering carousel slides & PDF pack...",
      );

      let wakeLock: ScreenWakeLockHandle | null = null;
      try {
        wakeLock = await acquireScreenWakeLock();
        const result = await renderCarouselExportFiles({
          project,
          include4x5: options.include4x5,
          include9x16: options.include9x16,
          includePdf: options.includePdf,
        });
        if (get().activeProject.id !== originProjectId) {
          return [];
        }
        set({
          lastCarouselFiles: result.files,
        });
        get().showToast(
          "success",
          isId
            ? `Paket carousel siap (${result.files.length} file).`
            : `Carousel pack ready (${result.files.length} files).`,
        );
        return result.files;
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error
              ? err.message
              : isId
                ? "Gagal merender paket carousel."
                : "Could not render carousel pack.",
          );
        }
        return [];
      } finally {
        if (wakeLock) {
          await wakeLock.release().catch(() => undefined);
        }
        inFlightActions.delete("exportCarouselBundle");
        set({ isExporting: false });
        clearBusy(busyToken);
      }
    },

    async downloadCarouselZip() {
      const isId = get().uiLanguage === "id";
      let files = get().lastCarouselFiles;
      if (files.length === 0) {
        files = await get().exportCarouselBundle({
          include4x5: true,
          include9x16: true,
          includePdf: true,
        });
      }
      if (files.length === 0) return;

      const project = get().activeProject;
      const baseName = project.name || project.propertySpec.title || "openhouse";
      try {
        if (typeof document !== "undefined") {
          await studioBridge.downloadExportBundleZip(files, `${baseName}-carousel`);
        } else {
          await bundleExportFilesToZipBlob(files);
        }
        get().showToast(
          "success",
          isId
            ? `Mengunduh paket ZIP carousel (${files.length} file)...`
            : `Downloading carousel ZIP pack (${files.length} files)...`,
        );
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error
            ? err.message
            : isId
              ? "Gagal membuat arsip ZIP carousel."
              : "Could not create carousel ZIP archive.",
        );
      }
    },

    // Single Flyer / Poster Studio
    updateFlyerConfig(patch, markUserEdited) {
      const hasFocalPointPatch = "focalPoint" in patch;
      const clampedFocalPoint: FocalPoint | undefined =
        hasFocalPointPatch && patch.focalPoint
          ? {
              x: Math.max(0.05, Math.min(0.95, Number(patch.focalPoint.x.toFixed(4)))),
              y: Math.max(0.05, Math.min(0.95, Number(patch.focalPoint.y.toFixed(4)))),
            }
          : undefined;
      const patchKeys = Object.keys(patch) as Array<keyof FlyerConfig>;
      const isFocalOnlyDrag = patchKeys.length === 1 && hasFocalPointPatch;
      const touchesCopyField = patchKeys.some((k) => FLYER_COPY_FIELDS.has(k));

      commitProject(
        (prev) => {
          const current = ensureProjectFlyerConfig(prev);
          const nextProvenance =
            markUserEdited === true
              ? ("user-edited" as const)
              : markUserEdited === false
                ? (patch.provenance ?? current.provenance)
                : (patch.provenance ?? (touchesCopyField ? "user-edited" : current.provenance));

          return {
            ...prev,
            flyerConfig: {
              ...current,
              ...patch,
              ...(hasFocalPointPatch ? { focalPoint: clampedFocalPoint } : {}),
              provenance: nextProvenance,
            },
          };
        },
        isFocalOnlyDrag ? { undoActionKey: "updateFlyerFocal" } : undefined,
      );
    },

    regenerateFlyerConfig() {
      commitProject((prev) => {
        const rebuilt = buildFlyerConfig({
          propertySpec: prev.propertySpec,
          assets: prev.assets,
          locale: prev.locale,
          lookId: prev.lookId,
          existingFlyer: prev.flyerConfig,
          preserveUserEdited: false,
        });
        return {
          ...prev,
          flyerConfig: rebuilt,
        };
      });
      get().showToast(
        "success",
        get().uiLanguage === "id"
          ? "Teks flyer dibuat ulang dari data listing."
          : "Regenerated flyer copy from listing details.",
      );
    },

    async exportFlyerBundle(opts) {
      const isId = get().uiLanguage === "id";
      const includePng = opts?.includePng ?? true;
      const include4x5 = opts?.include4x5 ?? true;
      const include1x1 = opts?.include1x1 ?? true;
      const include9x16 = opts?.include9x16 ?? true;
      const includePdf = opts?.includePdf ?? true;
      const includeCaptionTxt = opts?.includeCaptionTxt ?? true;

      if (
        !includePng &&
        !include4x5 &&
        !include1x1 &&
        !include9x16 &&
        !includePdf &&
        !includeCaptionTxt
      ) {
        get().showToast(
          "warning",
          isId
            ? "Pilih minimal satu format ekspor poster flyer."
            : "Select at least one flyer export deliverable to render.",
        );
        return [];
      }

      if (get().isExportingFlyer || inFlightActions.has("exportFlyerBundle")) {
        return get().lastFlyerFiles;
      }

      const project = withEnsuredFlyerConfig(get().activeProject);
      const originProjectId = project.id;
      inFlightActions.add("exportFlyerBundle");
      set({ isExportingFlyer: true });
      const busyToken = setBusy(
        isId
          ? "Merender paket poster flyer..."
          : "Rendering single flyer poster pack...",
      );

      let wakeLock: ScreenWakeLockHandle | null = null;
      try {
        wakeLock = await acquireScreenWakeLock();
        const result = await renderFlyerExportFiles({
          project,
          includePng,
          include4x5,
          include1x1,
          include9x16,
          includePdf,
        });
        if (get().activeProject.id !== originProjectId) {
          return [];
        }
        const files: BrowserExportFile[] = [...result.files];
        if (includeCaptionTxt) {
          const captionText = formatSocialCaptionTxt(project);
          const captionBlob = new Blob([captionText], { type: "text/plain;charset=utf-8" });
          files.push({
            fileName: "Caption-Sosmed.txt",
            mimeType: "text/plain;charset=utf-8",
            blob: captionBlob,
            byteLength: captionBlob.size,
            variant: "caption",
          });
        }

        set({
          lastFlyerFiles: files,
        });
        get().showToast(
          "success",
          isId
            ? `Paket flyer siap (${files.length} file).`
            : `Flyer pack ready (${files.length} files).`,
        );
        return files;
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error
              ? err.message
              : isId
                ? "Gagal merender paket flyer."
                : "Could not render flyer pack.",
          );
        }
        return [];
      } finally {
        if (wakeLock) {
          await wakeLock.release().catch(() => undefined);
        }
        inFlightActions.delete("exportFlyerBundle");
        set({ isExportingFlyer: false });
        clearBusy(busyToken);
      }
    },

    async exportFlyerQuick(kind) {
      const isId = get().uiLanguage === "id";
      if (get().isExportingFlyer || inFlightActions.has("exportFlyerQuick")) return;

      const project = withEnsuredFlyerConfig(get().activeProject);
      const originProjectId = project.id;
      const format = project.flyerConfig!.format;
      inFlightActions.add("exportFlyerQuick");
      set({ isExportingFlyer: true });
      const busyToken = setBusy(
        kind === "png"
          ? isId
            ? "Merender poster PNG..."
            : "Rendering lossless PNG poster..."
          : kind === "pdf"
            ? isId
              ? "Menyusun flyer PDF 1 halaman..."
              : "Rendering 1-page PDF flyer..."
            : isId
              ? "Merender poster JPG..."
              : "Rendering JPG poster...",
      );

      let wakeLock: ScreenWakeLockHandle | null = null;
      try {
        wakeLock = await acquireScreenWakeLock();
        const result = await renderFlyerExportFiles({
          project,
          includePng: kind === "png",
          include4x5: kind === "jpg" && format === "4:5",
          include1x1: kind === "jpg" && format === "1:1",
          include9x16: kind === "jpg" && format === "9:16",
          includePdf: kind === "pdf",
        });
        if (get().activeProject.id !== originProjectId) return;
        const rendered = result.files[0];
        if (!rendered) {
          throw new Error(
            isId ? "Gagal menghasilkan file poster." : "No flyer deliverable was rendered.",
          );
        }

        set((state) => ({
          lastFlyerFiles: [
            ...state.lastFlyerFiles.filter((f) => f.fileName !== rendered.fileName),
            rendered,
          ],
        }));

        if (typeof document !== "undefined") {
          triggerBlobDownload(rendered.blob, rendered.fileName);
        }

        get().showToast(
          "success",
          isId
            ? `Poster siap diunduh: ${rendered.fileName}`
            : `Poster ready: ${rendered.fileName}`,
        );
      } catch (err) {
        if (get().activeProject.id === originProjectId) {
          get().showToast(
            "error",
            err instanceof Error
              ? err.message
              : isId
                ? "Gagal mengekspor poster flyer."
                : "Could not export flyer poster.",
          );
        }
      } finally {
        if (wakeLock) {
          await wakeLock.release().catch(() => undefined);
        }
        inFlightActions.delete("exportFlyerQuick");
        set({ isExportingFlyer: false });
        clearBusy(busyToken);
      }
    },

    downloadFlyerFile(file) {
      const isId = get().uiLanguage === "id";
      try {
        if (typeof document !== "undefined") {
          triggerBlobDownload(file.blob, file.fileName);
        }
        get().showToast(
          "success",
          isId ? `Mengunduh ${file.fileName}` : `Downloading ${file.fileName}`,
        );
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error ? err.message : "Browser download unavailable.",
        );
      }
    },

    async downloadFlyerZip() {
      const isId = get().uiLanguage === "id";
      let files = get().lastFlyerFiles;
      if (files.length === 0) {
        files = await get().exportFlyerBundle();
      }
      if (files.length === 0) return;

      const project = get().activeProject;
      const slug = slugifyFileName(
        project.name || project.propertySpec.title || project.id || "openhouse",
      );
      const zipFileName = `${slug}-flyer-pack.zip`;
      try {
        const zipBlob = await bundleExportFilesToZipBlob(files);
        if (typeof document !== "undefined") {
          triggerBlobDownload(zipBlob, zipFileName);
        }
        get().showToast(
          "success",
          isId
            ? `Mengunduh paket ZIP flyer (${files.length} file): ${zipFileName}`
            : `Downloading flyer ZIP pack (${files.length} files): ${zipFileName}`,
        );
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error
            ? err.message
            : isId
              ? "Gagal membuat arsip ZIP flyer."
              : "Could not create flyer ZIP archive.",
        );
      }
    },

    setIsPlaying(playing) {
      set(playing ? { isPlaying: true } : { isPlaying: false, auditionEndMs: null });
    },

    togglePlayback() {
      const state = get();
      const total = getTotalDurationMs(state.activeProject);
      if (!state.isPlaying && state.currentTimeMs >= total - 80) {
        set({ currentTimeMs: 0, isPlaying: true, auditionEndMs: null });
      } else {
        set({ isPlaying: !state.isPlaying, auditionEndMs: null });
      }
    },

    setCurrentTimeMs(ms) {
      const total = getTotalDurationMs(get().activeProject);
      set({ currentTimeMs: Math.max(0, Math.min(total, ms)) });
    },

    setMuted(muted) {
      set({ muted });
    },

    setCaptionSize(size) {
      commitProject((prev) => ({
        ...prev,
        captionSize: size,
      }));
    },

    cycleCaptionSize() {
      const order: CaptionSizePreset[] = ["off", "small", "medium", "large"];
      const curr = get().activeProject.captionSize;
      const next = order[(order.indexOf(curr) + 1) % order.length];
      get().setCaptionSize(next);
    },

    setSafeZonePlatform(platform) {
      commitProject((prev) => ({
        ...prev,
        safeZonePlatform: platform,
      }));
    },

    toggleSafeZoneHud() {
      const curr = get().activeProject.safeZonePlatform;
      get().setSafeZonePlatform(curr === "none" ? "instagram-reels" : "none");
    },

    updateCaptionCue(cueId, patch) {
      commitProject((prev) => ({
        ...prev,
        captionCues: prev.captionCues.map((c) => (c.id === cueId ? { ...c, ...patch } : c)),
      }));
    },

    updateSocialCaption(captionText, hashtags) {
      commitProject((prev) => ({
        ...prev,
        socialCaptionText: captionText,
        ...(hashtags ? { hashtags } : {}),
      }));
    },

    async startExport(options) {
      if (get().isExporting || inFlightActions.has("startExport")) return;
      const isId = get().uiLanguage === "id";
      const copy = getUiCopy(get().uiLanguage);
      const project = get().activeProject;
      const originProjectId = project.id;
      const wantsVideo =
        options.includeMaster || options.includeAbHooks || options.includeCleanNoText;
      const wantsCarousel =
        options.includeCarousel4x5 === true ||
        options.includeCarousel9x16 === true ||
        options.includeCarouselPdf === true;
      const wantsFlyer =
        options.includeFlyerPng === true ||
        options.includeFlyer4x5 === true ||
        options.includeFlyer1x1 === true ||
        options.includeFlyer9x16 === true ||
        options.includeFlyerPdf === true;
      if (project.scenes.length === 0 && (wantsVideo || (!wantsCarousel && !wantsFlyer))) {
        get().showToast("warning", copy.toasts.noScenesForExport);
        return;
      }

      if (studioAudioMixer.active) {
        studioAudioMixer.stop();
      }

      inFlightActions.add("startExport");
      activeExportAbort = new AbortController();
      set({
        isPlaying: false,
        isAuditioningAudio: false,
        isExporting: true,
        exportProgress: {
          jobId: "starting",
          stage: "preparing",
          progress: 0.02,
          message: isId
            ? "Menyiapkan pengekspor MP4 lokal di browser..."
            : "Initializing in-browser MP4 exporter...",
        },
      });

      let wakeLock: ScreenWakeLockHandle | null = null;
      try {
        wakeLock = await acquireScreenWakeLock();
        const quality: ReelExportQuality = options.quality ?? "1080p";
        const bundle = await studioBridge.exportBundle({
          project,
          options: {
            ...options,
            quality,
          },
          signal: activeExportAbort.signal,
          onProgress: (event) => {
            if (get().activeProject.id === originProjectId) {
              set({ exportProgress: event });
            }
          },
        });

        if (get().activeProject.id !== originProjectId) {
          return;
        }

        let updatedProject: ProjectState | null = null;
        set((state) => {
          const nextProj: ProjectState = {
            ...state.activeProject,
            invalidationState: {
              ...state.activeProject.invalidationState,
              exportStale: false,
            },
          };
          updatedProject = nextProj;
          return {
            lastExportBundle: bundle,
            lastExportSummary: bundle.summary,
            activeProject: nextProj,
          };
        });

        if (updatedProject) {
          persistQuietly(updatedProject);
        }
        get().showToast(
          "success",
          isId
            ? `Berhasil mengekspor ${bundle.files.length} file lokal via ${bundle.encoderUsed}.`
            : `Exported ${bundle.files.length} file(s) locally via ${bundle.encoderUsed}.`,
        );
      } catch (err) {
        const isCancelled = err instanceof Error && err.message === "Export cancelled";
        const msg = isCancelled
          ? copy.toasts.exportCancelled
          : err instanceof Error
            ? err.message
            : copy.toasts.exportFailed;
        if (get().activeProject.id === originProjectId) {
          set({
            exportProgress: {
              jobId: "error",
              stage: isCancelled ? "cancelled" : "failed",
              progress: 0,
              message: msg,
              errorMessage: msg,
            },
          });
          get().showToast(isCancelled ? "info" : "error", msg);
        }
      } finally {
        if (wakeLock) {
          await wakeLock.release().catch(() => undefined);
        }
        inFlightActions.delete("startExport");
        activeExportAbort = null;
        set({ isExporting: false });
      }
    },

    cancelExport() {
      activeExportAbort?.abort();
    },

    downloadExportFile(file) {
      const isId = get().uiLanguage === "id";
      const copy = getUiCopy(get().uiLanguage);
      try {
        studioBridge.downloadExportFile(file);
        get().showToast(
          "success",
          isId ? `Mengunduh ${file.fileName}` : `Downloading ${file.fileName}`,
        );
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error ? err.message : copy.toasts.downloadUnavailable,
        );
      }
    },

    downloadAllExportFiles() {
      const isId = get().uiLanguage === "id";
      const bundle = get().lastExportBundle;
      if (!bundle || bundle.files.length === 0) return;
      bundle.files.forEach((file, idx) => {
        setTimeout(() => {
          try {
            studioBridge.downloadExportFile(file);
          } catch {
            // Ignore in headless environments
          }
        }, idx * 240);
      });
      get().showToast(
        "success",
        isId
          ? `Mengunduh ${bundle.files.length} file hasil ekspor...`
          : `Downloading ${bundle.files.length} exported files...`,
      );
    },

    async downloadAllExportZip() {
      const isId = get().uiLanguage === "id";
      const copy = getUiCopy(get().uiLanguage);
      const bundle = get().lastExportBundle;
      const project = get().activeProject;
      if (!bundle || bundle.files.length === 0) return;
      try {
        await studioBridge.downloadExportBundleZip(
          bundle.files,
          project.name || project.propertySpec.title || "openhouse",
        );
        get().showToast(
          "success",
          isId
            ? `Mengunduh paket ZIP (${bundle.files.length} file)...`
            : `Downloading ZIP bundle (${bundle.files.length} files)...`,
        );
      } catch (err) {
        get().showToast(
          "error",
          err instanceof Error ? err.message : copy.toasts.zipError,
        );
      }
    },

    async shareExportFiles(files, options) {
      const copy = getUiCopy(get().uiLanguage);
      if (files.length === 0) {
        return "unsupported";
      }
      if (typeof File === "undefined") {
        get().showToast("info", copy.export.shareUnsupportedToast);
        return "unsupported";
      }

      const fileObjs = files.map(
        (f) =>
          new File([f.blob], f.fileName, {
            type: f.mimeType || f.blob.type || "application/octet-stream",
          }),
      );
      const title = options?.title?.trim() || undefined;
      const text = options?.text?.trim() || undefined;
      const outcome = await shareFilesWithFallback({
        files: fileObjs,
        ...(title ? { title } : {}),
        ...(text ? { text } : {}),
      });

      if (outcome === "shared") {
        get().showToast("success", copy.export.sharedToast);
      } else if (outcome === "unsupported") {
        get().showToast("info", copy.export.shareUnsupportedToast);
      } else if (outcome === "error") {
        get().showToast("warning", copy.export.shareFailedToast);
      }
      return outcome;
    },
  };
});

function prevHasBeatSync(project: ProjectState): boolean {
  return project.beatSyncEnabled;
}
