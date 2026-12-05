import {
  STANDARD_WAV_SAMPLE_RATE,
  base64ToBytes,
  concatWavSegments,
  decodeWavPcm16,
  generateUniqueId,
  sliceWavSegment,
} from "@revs/ai-providers";
import {
  renderCarouselSlideFrame,
  renderFlyerPosterFrame,
  renderStudioPreviewFrame,
  resolveDefaultTransitionStyle,
  type CanvasImageSourceLike,
  type CanvasLike2D,
  type CarouselSeamlessMode,
  type CarouselSecondaryMediaInput,
} from "@revs/canvas-compositor";
import {
  applyHookVariantToScenes,
  buildCarouselDeck,
  buildFlyerConfig,
} from "@revs/core-engine";
import {
  CANVAS_FPS,
  CAROUSEL_FORMAT_DIMENSIONS,
  ExportArtifactSummarySchema,
  FLYER_FORMAT_DIMENSIONS,
  isReelExportQuality,
  resolveAspectRatioDimensions,
  resolveReelExportDimensions,
  type BgmTrack,
  type CaptionCue,
  type CarouselSlide,
  type ExportArtifactSummary,
  type ExportOptions,
  type ExportProgressEvent,
  type FlyerFormatPreset,
  type FocalPoint,
  type HookMp4PathsMap,
  type HookVariantId,
  type LocaleId,
  type MediaAsset,
  type PreferredEncoder,
  type ProjectState,
  type ReelExportQuality,
  type RoomCategory,
  type Scene,
  type TimelineShot,
} from "@revs/shared-types";
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { getBuiltinBgmTrack, renderMasteredAudioPcm } from "./browser-audio.ts";
import { blobsToMultiPageJpegPdfBlob, createMinimalValidJpegBytes } from "./pdf-writer.ts";
import { deriveProjectSoundFxEvents } from "./sound-design.ts";
import { computeCrc32 } from "./zip-writer.ts";

export interface RawEncodedVideoChunkInput {
  data: Uint8Array;
  type: "key" | "delta";
  timestampUs: number;
  durationUs: number;
  meta?: EncodedVideoChunkMetadata;
}

export interface RawEncodedAudioChunkInput {
  data: Uint8Array;
  type: "key" | "delta";
  timestampUs: number;
  durationUs: number;
  meta?: EncodedAudioChunkMetadata;
}

export interface MuxEncodedChunksConfig {
  width: number;
  height: number;
  fps: number;
  audio?: {
    sampleRate: number;
    numberOfChannels: number;
  };
}

export interface BrowserExportFile {
  fileName: string;
  mimeType: string;
  blob: Blob;
  byteLength: number;
  variant:
    | "master"
    | "A"
    | "B"
    | "C"
    | "clean"
    | "caption"
    | "cover"
    | "srt"
    | "carousel-4x5"
    | "carousel-9x16"
    | "carousel-pdf"
    | "flyer-png"
    | "flyer-4x5"
    | "flyer-1x1"
    | "flyer-9x16"
    | "flyer-pdf";
}

export interface BrowserExportBundle {
  masterMp4?: BrowserExportFile;
  hookMp4s?: Partial<Record<HookVariantId, BrowserExportFile>>;
  cleanNoTextMp4?: BrowserExportFile;
  socialCaptionTxt?: BrowserExportFile;
  coverPosterJpg?: BrowserExportFile;
  subtitlesSrt?: BrowserExportFile;
  carousel4x5Jpgs?: BrowserExportFile[];
  carousel9x16Jpgs?: BrowserExportFile[];
  carouselPdf?: BrowserExportFile;
  flyerPng?: BrowserExportFile;
  flyer4x5Jpg?: BrowserExportFile;
  flyer1x1Jpg?: BrowserExportFile;
  flyer9x16Jpg?: BrowserExportFile;
  flyerPdf?: BrowserExportFile;
  files: BrowserExportFile[];
  summary: ExportArtifactSummary;
  encoderUsed: string;
}

export interface RenderCoverPosterBlobParams {
  project: ProjectState;
  quality?: number;
  mediaByAssetId?: Map<string, LoadedMediaEntry>;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
}

export interface RenderCarouselExportFilesParams {
  project: ProjectState;
  include4x5?: boolean;
  include9x16?: boolean;
  includePdf?: boolean;
  quality?: number;
  mediaByAssetId?: Map<string, LoadedMediaEntry>;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
}

export interface RenderCarouselExportFilesResult {
  files: BrowserExportFile[];
  jpg4x5: BrowserExportFile[];
  jpg9x16: BrowserExportFile[];
  pdfFile?: BrowserExportFile;
}

export interface RenderFlyerExportFilesParams {
  project: ProjectState;
  includePng?: boolean;
  include4x5?: boolean;
  include1x1?: boolean;
  include9x16?: boolean;
  includePdf?: boolean;
  quality?: number;
  mediaByAssetId?: Map<string, LoadedMediaEntry>;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
}

export interface RenderFlyerExportFilesResult {
  files: BrowserExportFile[];
  pngFile?: BrowserExportFile;
  jpg4x5?: BrowserExportFile;
  jpg1x1?: BrowserExportFile;
  jpg9x16?: BrowserExportFile;
  pdfFile?: BrowserExportFile;
}

export interface ExportProjectBundleInBrowserInput {
  project: ProjectState;
  options: Omit<ExportOptions, "outputDir"> & { outputDir?: string };
  bgmTrack?: BgmTrack;
  jobId?: string;
  signal?: AbortSignal;
  onProgress?: (event: ExportProgressEvent) => void;
}

// Minimal valid AVCDecoderConfigurationRecord (High profile L4.0, 4-byte NAL length)
const DEFAULT_AVC_DECODER_DESCRIPTION = new Uint8Array([
  0x01, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x28, 0x01, 0x00, 0x04, 0x68,
  0xee, 0x3c, 0x80,
]);

// Standard AAC-LC 48kHz stereo AudioSpecificConfig (objectType=2, freqIdx=3, ch=2)
const DEFAULT_AAC_DECODER_DESCRIPTION = new Uint8Array([0x11, 0x90]);

/**
 * Returns `true` when the browser supports full hardware-accelerated WebCodecs
 * (`VideoEncoder`, `VideoFrame`, `AudioEncoder`, `AudioData`) for in-browser MP4 export.
 */
export function isWebCodecsSupported(): boolean {
  return (
    typeof globalThis.VideoEncoder === "function" &&
    typeof globalThis.VideoFrame === "function" &&
    typeof globalThis.AudioEncoder === "function" &&
    typeof globalThis.AudioData === "function"
  );
}

/**
 * Formats the project's social caption & hashtags into a ready-to-paste `.txt` string.
 */
export function formatSocialCaptionTxt(project: ProjectState): string {
  const body = project.socialCaptionText.trim();
  const tags = project.hashtags
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t}`))
    .join(" ");

  if (body && tags) {
    return `${body}\n\n${tags}\n`;
  }
  if (body) {
    return `${body}\n`;
  }
  if (tags) {
    return `${tags}\n`;
  }
  return `${project.propertySpec.title || project.name}\n`;
}

function formatSrtTimestamp(ms: number): string {
  const clamped = Math.max(0, Math.round(ms));
  const hours = Math.floor(clamped / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1000);
  const millis = clamped % 1000;
  return (
    `${String(hours).padStart(2, "0")}:` +
    `${String(minutes).padStart(2, "0")}:` +
    `${String(seconds).padStart(2, "0")},` +
    `${String(millis).padStart(3, "0")}`
  );
}

/**
 * Formats caption cues into a standard SubRip (`.srt`) subtitle file string
 * (`HH:MM:SS,mmm --> HH:MM:SS,mmm`). Returns `""` when no non-empty cues exist.
 */
export function formatSubtitlesSrt(cues: readonly CaptionCue[]): string {
  const valid = cues
    .map((cue) => {
      const startMs = Math.max(0, Math.round(cue.startMs));
      const endMs = cue.endMs > cue.startMs ? Math.round(cue.endMs) : startMs + 1;
      return {
        text: cue.text.trim(),
        startMs,
        endMs,
      };
    })
    .filter((cue) => cue.text.length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  if (valid.length === 0) {
    return "";
  }

  return `${valid
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startMs)} --> ${formatSrtTimestamp(cue.endMs)}\n${cue.text}`,
    )
    .join("\n\n")}\n`;
}

/**
 * Pure helper that muxes raw H.264 (`avc`) video chunks and optional AAC (`aac`) audio chunks
 * into a `+faststart` (`in-memory`) ISO-BMFF `.mp4` byte array via `mp4-muxer`.
 * Works identically in browsers and Node/Vitest.
 */
export function muxEncodedChunksToMp4(
  videoChunks: readonly RawEncodedVideoChunkInput[],
  audioChunks: readonly RawEncodedAudioChunkInput[],
  config: MuxEncodedChunksConfig,
): Uint8Array {
  const hasAudio = Boolean(config.audio && audioChunks.length > 0);
  const target = new ArrayBufferTarget();

  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width: config.width,
      height: config.height,
      frameRate: config.fps,
    },
    ...(hasAudio && config.audio
      ? {
          audio: {
            codec: "aac",
            numberOfChannels: config.audio.numberOfChannels,
            sampleRate: config.audio.sampleRate,
          },
        }
      : {}),
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  for (let i = 0; i < videoChunks.length; i += 1) {
    const chunk = videoChunks[i];
    const meta: EncodedVideoChunkMetadata | undefined =
      chunk.meta ??
      (i === 0
        ? {
            decoderConfig: {
              codec: "avc1.640028",
              codedWidth: config.width,
              codedHeight: config.height,
              description: DEFAULT_AVC_DECODER_DESCRIPTION,
            },
          }
        : undefined);

    muxer.addVideoChunkRaw(
      chunk.data,
      chunk.type,
      chunk.timestampUs,
      chunk.durationUs,
      meta,
    );
  }

  if (hasAudio && config.audio) {
    for (let i = 0; i < audioChunks.length; i += 1) {
      const chunk = audioChunks[i];
      const meta: EncodedAudioChunkMetadata | undefined =
        chunk.meta ??
        (i === 0
          ? {
              decoderConfig: {
                codec: "mp4a.40.2",
                sampleRate: config.audio.sampleRate,
                numberOfChannels: config.audio.numberOfChannels,
                description: DEFAULT_AAC_DECODER_DESCRIPTION,
              },
            }
          : undefined);

      muxer.addAudioChunkRaw(
        chunk.data,
        chunk.type,
        chunk.timestampUs,
        chunk.durationUs,
        meta,
      );
    }
  }

  muxer.finalize();
  return new Uint8Array(target.buffer);
}

/**
 * Triggers a client-side file download of any generated `Blob` (MP4 or caption TXT)
 * directly from browser memory without touching any server.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === "undefined" || typeof URL === "undefined") {
    throw new Error("triggerBlobDownload requires a browser DOM environment.");
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

function buildEffectiveShots(project: ProjectState, scenes: Scene[]): TimelineShot[] {
  if (project.shots.length > 0) {
    return [...project.shots].sort((a, b) => a.timelineStartMs - b.timelineStartMs);
  }

  const fallbackAsset = project.assets[0];
  let cursorMs = 0;
  return scenes.map((scene, idx) => {
    const durMs = Math.max(1000, scene.durationMs);
    const shot: TimelineShot = {
      id: `fallback_shot_${idx + 1}`,
      sceneId: scene.id,
      assetId: fallbackAsset?.id ?? "",
      kind: fallbackAsset?.kind ?? "photo",
      timelineStartMs: cursorMs,
      timelineEndMs: cursorMs + durMs,
      sourceStartMs: 0,
      sourceEndMs: durMs,
      punchIn: 1,
      kenBurns: "push-in",
      transitionIn: idx === 0 ? "cut" : "dissolve",
      pinned: false,
    };
    cursorMs += durMs;
    return shot;
  });
}

function resolveTotalDurationMs(shots: TimelineShot[], scenes: Scene[]): number {
  const fromShots = shots.reduce(
    (max, s) =>
      Number.isFinite(s.timelineEndMs) && s.timelineEndMs > max ? s.timelineEndMs : max,
    0,
  );
  if (Number.isFinite(fromShots) && fromShots > 0) return fromShots;
  const fromScenes = scenes.reduce((sum, s) => {
    const dur = Number.isFinite(s.durationMs) ? Math.max(500, s.durationMs) : 2000;
    return sum + dur;
  }, 0);
  return Number.isFinite(fromScenes) ? Math.max(1000, fromScenes) : 1000;
}

export function resolveSceneBounds(
  project: ProjectState,
  scenes: Scene[],
  shots: TimelineShot[],
): Array<{ scene: Scene; startMs: number; endMs: number }> {
  const voiceTimings = project.voiceResult?.sceneTimings;
  if (voiceTimings && voiceTimings.length > 0) {
    const byVoiceSceneId = new Map<string, { startMs: number; endMs: number }>();
    for (const timing of voiceTimings) {
      byVoiceSceneId.set(timing.sceneId, { startMs: timing.startMs, endMs: timing.endMs });
    }
    const allMatchedById = scenes.every((scene) => byVoiceSceneId.has(scene.id));
    if (allMatchedById) {
      return scenes.map((scene) => {
        const matched = byVoiceSceneId.get(scene.id)!;
        return { scene, startMs: matched.startMs, endMs: matched.endMs };
      });
    }
    if (voiceTimings.length === scenes.length) {
      return scenes.map((scene, idx) => {
        const matched = byVoiceSceneId.get(scene.id) ?? voiceTimings[idx];
        return { scene, startMs: matched.startMs, endMs: matched.endMs };
      });
    }
  }

  const bySceneId = new Map<string, { startMs: number; endMs: number }>();
  for (const shot of shots) {
    const existing = bySceneId.get(shot.sceneId);
    if (!existing) {
      bySceneId.set(shot.sceneId, { startMs: shot.timelineStartMs, endMs: shot.timelineEndMs });
    } else {
      existing.startMs = Math.min(existing.startMs, shot.timelineStartMs);
      existing.endMs = Math.max(existing.endMs, shot.timelineEndMs);
    }
  }

  let cursor = 0;
  return scenes.map((scene) => {
    const matched = bySceneId.get(scene.id);
    if (matched) {
      cursor = Math.max(cursor, matched.endMs);
      return { scene, startMs: matched.startMs, endMs: matched.endMs };
    }
    const startMs = cursor;
    const safeDur = Number.isFinite(scene.durationMs) ? Math.max(1000, scene.durationMs) : 2000;
    const endMs = cursor + safeDur;
    cursor = endMs;
    return { scene, startMs, endMs };
  });
}

function resolveMasterVoiceWavBytes(project: ProjectState): Uint8Array | undefined {
  const b64 = project.voiceResult?.audioBase64;
  if (!b64 || b64.length === 0) return undefined;
  try {
    return base64ToBytes(b64);
  } catch {
    return undefined;
  }
}

interface ResolvedHookVoiceVariant {
  voiceBytes?: Uint8Array;
  hookSceneId?: string;
  hookStartMs: number;
  hookEndMs: number;
  deltaMs: number;
}

function measureWavDurationMs(wavBytes: Uint8Array): number | null {
  try {
    const decoded = decodeWavPcm16(wavBytes);
    if (
      decoded.channels <= 0 ||
      !Number.isFinite(decoded.sampleRateHz) ||
      decoded.sampleRateHz <= 0
    ) {
      return null;
    }
    const frameCount = Math.floor(decoded.samples.length / decoded.channels);
    return Math.round((frameCount / decoded.sampleRateHz) * 1000);
  } catch {
    return null;
  }
}

function resolveHookVoiceVariant(
  project: ProjectState,
  hookId: HookVariantId,
  masterWavBytes?: Uint8Array,
): ResolvedHookVoiceVariant {
  const hookTiming = project.voiceResult?.hookVariantTimings?.[hookId];
  const hookScene =
    project.scenes.find((s) => s.beatRole === "hook") ?? project.scenes[0];
  const hookSceneTiming = hookScene
    ? project.voiceResult?.sceneTimings.find((t) => t.sceneId === hookScene.id)
    : undefined;

  if (!hookTiming?.audioBase64 || !masterWavBytes || !hookScene || !hookSceneTiming) {
    return {
      voiceBytes: masterWavBytes,
      hookSceneId: hookScene?.id,
      hookStartMs: hookSceneTiming?.startMs ?? 0,
      hookEndMs: hookSceneTiming?.endMs ?? 0,
      deltaMs: 0,
    };
  }

  try {
    const hookBytes = base64ToBytes(hookTiming.audioBase64);
    const totalMs = project.voiceResult?.totalDurationMs ?? 0;
    const parts: Uint8Array[] = [];
    if (hookSceneTiming.startMs > 20) {
      parts.push(sliceWavSegment(masterWavBytes, 0, hookSceneTiming.startMs));
    }
    parts.push(hookBytes);
    if (totalMs > hookSceneTiming.endMs + 20) {
      parts.push(sliceWavSegment(masterWavBytes, hookSceneTiming.endMs, totalMs));
    }
    const spliced = concatWavSegments(parts);
    const masterHookDurationMs = Math.max(0, hookSceneTiming.endMs - hookSceneTiming.startMs);
    const metaHookDurationMs = Math.max(0, hookTiming.endMs - hookTiming.startMs);
    const measuredHookDurationMs = measureWavDurationMs(hookBytes);
    const actualHookDurationMs =
      measuredHookDurationMs !== null && measuredHookDurationMs > 0
        ? measuredHookDurationMs
        : metaHookDurationMs;
    const rawDelta = actualHookDurationMs - masterHookDurationMs;
    const deltaMs = Number.isFinite(rawDelta) ? Math.round(rawDelta) : 0;

    return {
      voiceBytes: spliced,
      hookSceneId: hookScene.id,
      hookStartMs: hookSceneTiming.startMs,
      hookEndMs: hookSceneTiming.endMs,
      deltaMs,
    };
  } catch {
    return {
      voiceBytes: masterWavBytes,
      hookSceneId: hookScene.id,
      hookStartMs: hookSceneTiming.startMs,
      hookEndMs: hookSceneTiming.endMs,
      deltaMs: 0,
    };
  }
}

export function applyHookTimingDelta(params: {
  project: ProjectState;
  scenes: Scene[];
  shots: TimelineShot[];
  hookSceneId?: string;
  hookStartMs: number;
  hookEndMs: number;
  deltaMs: number;
}): { project: ProjectState; scenes: Scene[]; shots: TimelineShot[] } {
  const { project, scenes, shots, hookSceneId, hookStartMs, hookEndMs, deltaMs } = params;
  if (!hookSceneId || !Number.isFinite(deltaMs) || deltaMs === 0) {
    return { project, scenes, shots };
  }

  const adjustedScenes = scenes.map((scene) =>
    scene.id === hookSceneId
      ? {
          ...scene,
          durationMs: Math.max(
            500,
            (Number.isFinite(scene.durationMs) ? scene.durationMs : 2000) + deltaMs,
          ),
        }
      : scene,
  );

  // Offset shots: adjust the last shot belonging to the hook scene, then shift all following shots.
  let lastHookShotIdx = -1;
  for (let i = 0; i < shots.length; i += 1) {
    if (shots[i].sceneId === hookSceneId) {
      lastHookShotIdx = i;
    }
  }
  let appliedShotDelta = deltaMs;
  const adjustedShots = shots.map((shot, idx) => {
    if (idx === lastHookShotIdx) {
      const nextEnd = Math.max(shot.timelineStartMs + 200, shot.timelineEndMs + deltaMs);
      appliedShotDelta = nextEnd - shot.timelineEndMs;
      return {
        ...shot,
        timelineEndMs: nextEnd,
        sourceEndMs:
          shot.kind === "photo"
            ? Math.max(shot.sourceStartMs + 200, shot.sourceEndMs + appliedShotDelta)
            : shot.sourceEndMs,
      };
    }
    if (
      (lastHookShotIdx >= 0 && idx > lastHookShotIdx) ||
      (lastHookShotIdx < 0 && shot.timelineStartMs >= hookEndMs)
    ) {
      const nextStart = Math.max(0, shot.timelineStartMs + appliedShotDelta);
      const dur = Math.max(100, shot.timelineEndMs - shot.timelineStartMs);
      return {
        ...shot,
        timelineStartMs: nextStart,
        timelineEndMs: nextStart + dur,
      };
    }
    return shot;
  });

  const oldHookSpan = Math.max(1, hookEndMs - hookStartMs);
  const newHookEndMs = Math.max(hookStartMs + 200, hookEndMs + deltaMs);
  const newHookSpan = Math.max(1, newHookEndMs - hookStartMs);
  const effectiveDelta = newHookEndMs - hookEndMs;

  const adjustedVoiceResult = project.voiceResult
    ? (() => {
        const hookTimingIdx = project.voiceResult.sceneTimings.findIndex(
          (t) => t.sceneId === hookSceneId,
        );
        const sceneTimings = project.voiceResult.sceneTimings.map((timing, idx) => {
          if (timing.sceneId === hookSceneId) {
            return {
              ...timing,
              endMs: Math.max(timing.startMs + 200, timing.endMs + effectiveDelta),
            };
          }
          if (
            (hookTimingIdx >= 0 && idx > hookTimingIdx) ||
            (hookTimingIdx < 0 && timing.startMs >= hookEndMs)
          ) {
            const startMs = Math.max(0, timing.startMs + effectiveDelta);
            const span = Math.max(100, timing.endMs - timing.startMs);
            return {
              ...timing,
              startMs,
              endMs: startMs + span,
            };
          }
          return timing;
        });
        return {
          ...project.voiceResult,
          totalDurationMs: Math.max(200, project.voiceResult.totalDurationMs + effectiveDelta),
          sceneTimings,
        };
      })()
    : undefined;

  const scaleHookTime = (t: number): number =>
    Math.max(
      hookStartMs,
      Math.round(hookStartMs + ((t - hookStartMs) / oldHookSpan) * newHookSpan),
    );

  const adjustedCaptionCues = project.captionCues.map((cue) => {
    if (cue.sceneId === hookSceneId) {
      const startMs = scaleHookTime(cue.startMs);
      const endMs = Math.max(startMs + 50, scaleHookTime(cue.endMs));
      const words = cue.words?.map((w) => {
        const ws = scaleHookTime(w.startMs);
        const we = Math.max(ws, scaleHookTime(w.endMs));
        return { ...w, startMs: ws, endMs: we };
      });
      return { ...cue, startMs, endMs, ...(words ? { words } : {}) };
    }
    if (cue.startMs >= hookEndMs) {
      const startMs = Math.max(0, cue.startMs + effectiveDelta);
      const endMs = Math.max(startMs + 50, cue.endMs + effectiveDelta);
      const words = cue.words?.map((w) => {
        const ws = Math.max(0, w.startMs + effectiveDelta);
        const we = Math.max(ws, w.endMs + effectiveDelta);
        return { ...w, startMs: ws, endMs: we };
      });
      return { ...cue, startMs, endMs, ...(words ? { words } : {}) };
    }
    return cue;
  });

  return {
    project: {
      ...project,
      captionCues: adjustedCaptionCues,
      ...(adjustedVoiceResult ? { voiceResult: adjustedVoiceResult } : {}),
    },
    scenes: adjustedScenes,
    shots: adjustedShots,
  };
}

export interface LoadedMediaEntry {
  kind: "photo" | "video";
  element: HTMLImageElement | HTMLVideoElement;
  width: number;
  height: number;
}

function releaseVideoElement(video: HTMLVideoElement): void {
  try {
    video.pause();
    video.removeAttribute("src");
    video.load();
  } catch {
    // Ignore media element release errors
  }
}

function createExportCanvas2D(
  width: number,
  height: number,
  label: string,
): {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
} {
  if (typeof OffscreenCanvas !== "undefined") {
    try {
      const offscreen = new OffscreenCanvas(width, height);
      const ctx = offscreen.getContext("2d");
      if (ctx) {
        return { canvas: offscreen, ctx };
      }
    } catch {
      // Fall through cleanly to HTMLCanvasElement
    }
  }
  if (typeof document !== "undefined") {
    const el = document.createElement("canvas");
    el.width = width;
    el.height = height;
    const ctx = el.getContext("2d");
    if (ctx) {
      return { canvas: el, ctx };
    }
  }
  throw new Error(`Could not acquire 2D canvas context for ${label}.`);
}

function isExportCancelledError(err: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted) || (err instanceof Error && err.message === "Export cancelled");
}

async function loadImageFromUrl(
  url: string,
  signal?: AbortSignal,
  timeoutMs = 10_000,
): Promise<HTMLImageElement | null> {
  if (typeof Image === "undefined" || signal?.aborted) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;

    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };
    const onAbort = () => finish(null);
    const timer = setTimeout(() => finish(null), timeoutMs);

    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        finish(img);
      } else {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    signal?.addEventListener("abort", onAbort, { once: true });
    img.src = url;
  });
}

async function loadVideoFromUrl(
  url: string,
  signal?: AbortSignal,
  timeoutMs = 12_000,
): Promise<HTMLVideoElement | null> {
  if (typeof document === "undefined" || signal?.aborted) return null;
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";
    let settled = false;

    const cleanup = () => {
      video.removeEventListener("loadeddata", onLoaded);
      video.removeEventListener("error", onError);
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = (result: HTMLVideoElement | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!result) {
        releaseVideoElement(video);
      }
      resolve(result);
    };
    const onLoaded = () => finish(video.readyState >= 2 ? video : null);
    const onError = () => finish(null);
    const onAbort = () => finish(null);
    const timer = setTimeout(() => {
      finish(video.readyState >= 2 ? video : null);
    }, timeoutMs);

    video.addEventListener("loadeddata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    video.src = url;
    video.load();
  });
}

async function seekVideoForFrame(video: HTMLVideoElement, timeSec: number): Promise<void> {
  const maxTime =
    Number.isFinite(video.duration) && video.duration > 0 ? video.duration - 0.02 : timeSec;
  const target = Math.max(0, Math.min(Math.max(0, maxTime), timeSec));
  if (Math.abs(video.currentTime - target) < 0.015 && video.readyState >= 2) {
    return;
  }
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener("seeked", onReady);
      video.removeEventListener("canplay", onReady);
      clearTimeout(timer);
      resolve();
    };
    const onReady = () => finish();
    const timer = setTimeout(finish, 400);
    video.addEventListener("seeked", onReady, { once: true });
    if (video.readyState < 2) {
      video.addEventListener("canplay", onReady, { once: true });
    }
    try {
      const seekTarget =
        Math.abs(video.currentTime - target) < 0.0005 && video.readyState < 2
          ? target + 0.001 <= Math.max(0, maxTime)
            ? target + 0.001
            : Math.max(0, target - 0.001)
          : target;
      video.currentTime = seekTarget;
    } catch {
      finish();
    }
  });
}

async function preloadProjectMedia(
  project: ProjectState,
  signal?: AbortSignal,
): Promise<{
  mediaByAssetId: Map<string, LoadedMediaEntry>;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
}> {
  const mediaByAssetId = new Map<string, LoadedMediaEntry>();

  for (const asset of project.assets) {
    if (signal?.aborted) {
      disposeLoadedMedia(mediaByAssetId);
      throw new Error("Export cancelled");
    }
    if (!asset.previewUrl) continue;
    if (asset.kind === "photo") {
      const img = await loadImageFromUrl(asset.previewUrl, signal);
      if (img) {
        mediaByAssetId.set(asset.id, {
          kind: "photo",
          element: img,
          width: img.naturalWidth || asset.width,
          height: img.naturalHeight || asset.height,
        });
      }
    } else {
      const video = await loadVideoFromUrl(asset.previewUrl, signal);
      if (video) {
        mediaByAssetId.set(asset.id, {
          kind: "video",
          element: video,
          width: video.videoWidth || asset.width,
          height: video.videoHeight || asset.height,
        });
      }
    }
  }

  if (signal?.aborted) {
    disposeLoadedMedia(mediaByAssetId);
    throw new Error("Export cancelled");
  }

  const logoImg = project.brandKit.logoDataUrl
    ? await loadImageFromUrl(project.brandKit.logoDataUrl, signal)
    : null;
  const agentImg = project.brandKit.agentPhotoDataUrl
    ? await loadImageFromUrl(project.brandKit.agentPhotoDataUrl, signal)
    : null;

  return {
    mediaByAssetId,
    logoImage: (logoImg ?? undefined) as CanvasImageSourceLike | undefined,
    agentPhotoImage: (agentImg ?? undefined) as CanvasImageSourceLike | undefined,
  };
}

function disposeLoadedMedia(mediaByAssetId: Map<string, LoadedMediaEntry>): void {
  for (const entry of mediaByAssetId.values()) {
    if (entry.kind === "video") {
      releaseVideoElement(entry.element as HTMLVideoElement);
    }
  }
}

export const DEFAULT_1080P_VIDEO_BITRATE_BPS = 6_000_000;
export const DEFAULT_720P_VIDEO_BITRATE_BPS = 4_200_000;
export const REEL_720P_BITRATE_RATIO = 0.7;
const MEDIA_RECORDER_1080P_BITRATE_BPS = 5_000_000;
const AVC_LEVEL_31_MAX_MACROBLOCKS = 3_600;
const AVC_LEVEL_31_MAX_MB_PER_SEC = 108_000;
const PIXELS_720P_MAX = 1280 * 720;

/**
 * Normalizes an optional reel export quality preset to `"1080p"` or `"720p"` (default `"1080p"`).
 */
export function resolveReelExportQuality(quality?: ReelExportQuality): ReelExportQuality {
  return isReelExportQuality(quality) ? quality : "1080p";
}

/**
 * Resolves the target H.264/AVC video bitrate (bps) for a reel export quality preset.
 * Scales proportionally (`0.7x`) for `"720p"` (e.g. `4.2 Mbps` vs `6.0 Mbps` at `"1080p"`)
 * so mobile MP4 files encode faster, consume less memory, and share cleanly over WhatsApp.
 */
export function resolveReelVideoBitrate(
  quality: ReelExportQuality = "1080p",
  base1080pBitrateBps: number = DEFAULT_1080P_VIDEO_BITRATE_BPS,
): number {
  const safeQuality = resolveReelExportQuality(quality);
  const safeBase =
    Number.isFinite(base1080pBitrateBps) && base1080pBitrateBps > 0
      ? base1080pBitrateBps
      : DEFAULT_1080P_VIDEO_BITRATE_BPS;
  return safeQuality === "720p"
    ? Math.round(safeBase * REEL_720P_BITRATE_RATIO)
    : Math.round(safeBase);
}

function supportsAvcLevel31(width: number, height: number, fps: number): boolean {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(fps) ||
    width <= 0 ||
    height <= 0 ||
    fps <= 0
  ) {
    return false;
  }
  const macroblocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return (
    macroblocks <= AVC_LEVEL_31_MAX_MACROBLOCKS &&
    macroblocks * fps <= AVC_LEVEL_31_MAX_MB_PER_SEC
  );
}

const AVC_CANDIDATE_PROFILES: readonly { codec: string; bitrate: number }[] = [
  { codec: "avc1.64002a", bitrate: 6_000_000 }, // High Profile Level 4.2
  { codec: "avc1.640032", bitrate: 6_000_000 }, // High Profile Level 5.0
  { codec: "avc1.4d002a", bitrate: 5_500_000 }, // Main Profile Level 4.2
  { codec: "avc1.42e02a", bitrate: 5_000_000 }, // Constrained Baseline Level 4.2
  { codec: "avc1.640029", bitrate: 5_500_000 }, // High Profile Level 4.1
  { codec: "avc1.640028", bitrate: 5_000_000 }, // High Profile Level 4.0
  { codec: "avc1.420028", bitrate: 4_500_000 }, // Baseline Profile Level 4.0
];

const AVC_720P_CANDIDATE_PROFILES: readonly { codec: string; bitrate: number }[] = [
  { codec: "avc1.64001f", bitrate: 6_000_000 }, // High Profile Level 3.1 (native 720p@30fps)
  { codec: "avc1.640028", bitrate: 6_000_000 }, // High Profile Level 4.0
  { codec: "avc1.640029", bitrate: 6_000_000 }, // High Profile Level 4.1
  { codec: "avc1.64002a", bitrate: 6_000_000 }, // High Profile Level 4.2
  { codec: "avc1.640032", bitrate: 6_000_000 }, // High Profile Level 5.0
  { codec: "avc1.4d001f", bitrate: 5_500_000 }, // Main Profile Level 3.1
  { codec: "avc1.4d0028", bitrate: 5_500_000 }, // Main Profile Level 4.0
  { codec: "avc1.4d002a", bitrate: 5_500_000 }, // Main Profile Level 4.2
  { codec: "avc1.42e01f", bitrate: 5_000_000 }, // Constrained Baseline Level 3.1
  { codec: "avc1.42e02a", bitrate: 5_000_000 }, // Constrained Baseline Level 4.2
  { codec: "avc1.42001f", bitrate: 4_500_000 }, // Baseline Profile Level 3.1
  { codec: "avc1.420028", bitrate: 4_500_000 }, // Baseline Profile Level 4.0
];

export async function selectSupportedAvcConfig(
  width: number,
  height: number,
  fps: number,
  preferredEncoder: PreferredEncoder = "auto",
  quality?: ReelExportQuality,
): Promise<VideoEncoderConfig> {
  const effectiveQuality: ReelExportQuality =
    quality !== undefined
      ? resolveReelExportQuality(quality)
      : width * height <= PIXELS_720P_MAX
        ? "720p"
        : "1080p";
  const profiles =
    effectiveQuality === "720p" && supportsAvcLevel31(width, height, fps)
      ? AVC_720P_CANDIDATE_PROFILES
      : AVC_CANDIDATE_PROFILES;

  const accelOrder: readonly HardwareAcceleration[] =
    preferredEncoder === "software"
      ? ["prefer-software"]
      : preferredEncoder === "hardware"
        ? ["prefer-hardware"]
        : ["prefer-hardware", "no-preference", "prefer-software"];

  const candidates: VideoEncoderConfig[] = [];
  for (const hardwareAcceleration of accelOrder) {
    for (const profile of profiles) {
      candidates.push({
        codec: profile.codec,
        width,
        height,
        bitrate: resolveReelVideoBitrate(effectiveQuality, profile.bitrate),
        framerate: fps,
        hardwareAcceleration,
        avc: { format: "avc" },
      });
    }
  }

  for (const cfg of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support?.supported) {
        return cfg;
      }
    } catch {
      // Try next profile
    }
  }

  throw new Error(
    `No supported WebCodecs H.264/AVC encoder configuration for ${width}x${height}@${fps}fps (preferredEncoder=${preferredEncoder}).`,
  );
}

async function drawProjectFrameAtMs(params: {
  ctx: CanvasLike2D;
  currentMs: number;
  project: ProjectState;
  sceneBounds: Array<{ scene: Scene; startMs: number; endMs: number }>;
  shots: TimelineShot[];
  assetsById: Map<string, MediaAsset>;
  mediaByAssetId: Map<string, LoadedMediaEntry>;
  includeOverlays: boolean;
  outputWidth?: number;
  outputHeight?: number;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
}): Promise<void> {
  const {
    ctx,
    currentMs,
    project,
    sceneBounds,
    shots,
    assetsById,
    mediaByAssetId,
    includeOverlays,
    logoImage,
    agentPhotoImage,
  } = params;

  let shotIndex = shots.findIndex(
    (s) => currentMs >= s.timelineStartMs && currentMs < s.timelineEndMs,
  );
  if (shotIndex < 0 && shots.length > 0) {
    shotIndex = shots.length - 1;
  }
  const activeShot = shotIndex >= 0 ? shots[shotIndex] : undefined;
  const prevShot = shotIndex > 0 ? shots[shotIndex - 1] : undefined;
  const activeSceneBound =
    sceneBounds.find((b) => currentMs >= b.startMs && currentMs < b.endMs) ??
    sceneBounds[sceneBounds.length - 1];

  const asset = activeShot ? assetsById.get(activeShot.assetId) : undefined;
  const loadedMedia = activeShot ? mediaByAssetId.get(activeShot.assetId) : undefined;

  const shotDurationMs = activeShot
    ? Math.max(1, activeShot.timelineEndMs - activeShot.timelineStartMs)
    : 1000;
  const shotElapsedMs = activeShot ? Math.max(0, currentMs - activeShot.timelineStartMs) : 0;
  const shotProgress = Math.max(0, Math.min(1, shotElapsedMs / shotDurationMs));

  if (loadedMedia?.kind === "video" && activeShot) {
    const sourceTimeMs = activeShot.sourceStartMs + shotElapsedMs;
    await seekVideoForFrame(loadedMedia.element as HTMLVideoElement, sourceTimeMs / 1000);
  }

  const isSceneBoundary = Boolean(prevShot && activeShot && prevShot.sceneId !== activeShot.sceneId);
  const transition = resolveDefaultTransitionStyle(
    project.lookId,
    isSceneBoundary,
    activeShot?.transitionIn,
  );

  let outgoingMediaSource: CanvasImageSourceLike | undefined;
  let outgoingMediaWidth: number | undefined;
  let outgoingMediaHeight: number | undefined;
  let outgoingKenBurnsMove: TimelineShot["kenBurns"] | undefined;
  let outgoingKenBurnsProgress: number | undefined;
  let outgoingFocalPoint: { x: number; y: number } | undefined;
  let outgoingPunchIn: number | undefined;
  let transitionStyle: ReturnType<typeof resolveDefaultTransitionStyle>["style"] | undefined;
  let transitionProgress: number | undefined;

  if (prevShot && transition.durationMs > 0 && shotElapsedMs < transition.durationMs) {
    const prevAsset = assetsById.get(prevShot.assetId);
    const prevMedia = mediaByAssetId.get(prevShot.assetId);
    if (prevMedia?.kind === "video" && prevMedia.element !== loadedMedia?.element) {
      await seekVideoForFrame(prevMedia.element as HTMLVideoElement, prevShot.sourceEndMs / 1000);
    }
    if (prevMedia) {
      outgoingMediaSource = prevMedia.element as unknown as CanvasImageSourceLike;
      outgoingMediaWidth = prevMedia.width ?? prevAsset?.width;
      outgoingMediaHeight = prevMedia.height ?? prevAsset?.height;
      outgoingKenBurnsMove = prevShot.kenBurns ?? "push-in";
      outgoingKenBurnsProgress = 1;
      outgoingFocalPoint =
        prevShot.focalPoint ?? prevAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 };
      outgoingPunchIn = prevShot.punchIn ?? 1;
      transitionStyle = transition.style;
      transitionProgress = shotElapsedMs / transition.durationMs;
    }
  }

  const activeScene = activeSceneBound?.scene ?? null;
  const safeZoneMetric =
    activeScene && asset?.analysis?.safeZones
      ? asset.analysis.safeZones[activeScene.textZone]
      : undefined;
  // Render in logical 1080p aspect-ratio coordinates so fixed-px typography, watermark,
  // captions, safe bounds, and transitions remain visually identical when scaled to 720p.
  const { width: logicalWidth, height: logicalHeight } = resolveAspectRatioDimensions(
    project.aspectRatio,
  );
  const outputWidth = params.outputWidth ?? logicalWidth;
  const outputHeight = params.outputHeight ?? logicalHeight;
  const needsScale = outputWidth !== logicalWidth || outputHeight !== logicalHeight;

  if (needsScale) {
    ctx.save();
    if ("imageSmoothingEnabled" in ctx) {
      (ctx as unknown as CanvasRenderingContext2D).imageSmoothingEnabled = true;
    }
    if ("imageSmoothingQuality" in ctx) {
      (ctx as unknown as CanvasRenderingContext2D).imageSmoothingQuality = "high";
    }
    ctx.scale(outputWidth / logicalWidth, outputHeight / logicalHeight);
  }

  try {
    renderStudioPreviewFrame(ctx, {
      width: logicalWidth,
      height: logicalHeight,
      currentMs,
      scene: activeScene,
      sceneStartMs: activeSceneBound?.startMs ?? 0,
      sceneDurationMs: activeSceneBound
        ? Math.max(1, activeSceneBound.endMs - activeSceneBound.startMs)
        : activeScene?.durationMs,
      brandKit: project.brandKit,
      lookId: project.lookId,
      colorGrade: project.colorGrade,
      fitMode: activeShot?.fitMode,
      isFloorplan: asset?.inferredCategory === "floorplan",
      propertySpec: project.propertySpec,
      captionCues: project.captionCues,
      captionSize: project.captionSize,
      captionStyle: project.captionStyle ?? "karaoke",
      safeZonePlatform: "none",
      safeZoneMetric,
      cleanNoText: !includeOverlays,
      logoImage,
      agentPhotoImage,
      mediaSource: loadedMedia
        ? (loadedMedia.element as unknown as CanvasImageSourceLike)
        : null,
      mediaWidth: loadedMedia?.width ?? asset?.width,
      mediaHeight: loadedMedia?.height ?? asset?.height,
      kenBurnsMove: activeShot?.kenBurns ?? "push-in",
      kenBurnsProgress: shotProgress,
      focalPoint: activeShot?.focalPoint ?? asset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 },
      punchIn: activeShot?.punchIn ?? 1,
      outgoingMediaSource,
      outgoingMediaWidth,
      outgoingMediaHeight,
      outgoingKenBurnsMove,
      outgoingKenBurnsProgress,
      outgoingFocalPoint,
      outgoingPunchIn,
      transitionStyle,
      transitionProgress,
      placeholderTitle: project.propertySpec.title || project.name,
      placeholderRoomLabel: asset?.inferredCategory,
      backdropDominantHex: asset?.analysis?.dominantHex,
    });
  } finally {
    if (needsScale) {
      ctx.restore();
    }
  }
}

async function encodeVariantWithWebCodecs(params: {
  project: ProjectState;
  scenes: Scene[];
  shots: TimelineShot[];
  totalDurationMs: number;
  includeOverlays: boolean;
  audioChannels: Float32Array[];
  mediaByAssetId: Map<string, LoadedMediaEntry>;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
  preferredEncoder?: PreferredEncoder;
  quality?: ReelExportQuality;
  signal?: AbortSignal;
  onFrameProgress?: (fraction: number) => void;
}): Promise<{ blob: Blob; encoderUsed: string }> {
  const exportQuality = resolveReelExportQuality(params.quality);
  const { width, height } = resolveReelExportDimensions(params.project.aspectRatio, exportQuality);
  const fps = CANVAS_FPS;
  const frameDurationUs = Math.round(1_000_000 / fps);
  const totalFrames = Math.max(1, Math.ceil((params.totalDurationMs / 1000) * fps));

  const { canvas, ctx } = createExportCanvas2D(width, height, "WebCodecs MP4 export");

  const audioConfig: AudioEncoderConfig = {
    codec: "mp4a.40.2",
    numberOfChannels: 2,
    sampleRate: STANDARD_WAV_SAMPLE_RATE,
    bitrate: 192_000,
  };
  let audioSupported = false;
  try {
    audioSupported = (await AudioEncoder.isConfigSupported(audioConfig)).supported === true;
  } catch {
    audioSupported = false;
  }

  const videoConfig = await selectSupportedAvcConfig(
    width,
    height,
    fps,
    params.preferredEncoder ?? "auto",
    exportQuality,
  );
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: "avc",
      width,
      height,
      frameRate: fps,
    },
    ...(audioSupported
      ? {
          audio: {
            codec: "aac",
            numberOfChannels: 2,
            sampleRate: STANDARD_WAV_SAMPLE_RATE,
          },
        }
      : {}),
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  let encodeError: Error | null = null;
  let videoChunkCount = 0;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk, meta);
        videoChunkCount += 1;
      } catch (err) {
        if (!encodeError) {
          encodeError = err instanceof Error ? err : new Error(String(err));
        }
      }
    },
    error: (err) => {
      if (!encodeError) {
        encodeError = err instanceof Error ? err : new Error(String(err));
      }
    },
  });

  let audioEncoder: AudioEncoder | null = null;
  if (audioSupported) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addAudioChunk(chunk, meta);
        } catch (err) {
          if (!encodeError) {
            encodeError = err instanceof Error ? err : new Error(String(err));
          }
        }
      },
      error: (err) => {
        if (!encodeError) {
          encodeError = err instanceof Error ? err : new Error(String(err));
        }
      },
    });
  }

  const assetsById = new Map<string, MediaAsset>();
  for (const a of params.project.assets) {
    assetsById.set(a.id, a);
  }
  const sceneBounds = resolveSceneBounds(params.project, params.scenes, params.shots);

  try {
    videoEncoder.configure(videoConfig);
    if (audioEncoder) {
      audioEncoder.configure(audioConfig);
    }

    // 1. Render & encode all 30fps video frames
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx += 1) {
      if (params.signal?.aborted) {
        throw new Error("Export cancelled");
      }
      if (encodeError) {
        throw encodeError;
      }
      if (videoEncoder.state !== "configured") {
        throw new Error(`VideoEncoder entered unexpected state "${videoEncoder.state}".`);
      }

      const currentMs = (frameIdx / fps) * 1000;
      await drawProjectFrameAtMs({
        ctx: ctx as unknown as CanvasLike2D,
        currentMs,
        project: params.project,
        sceneBounds,
        shots: params.shots,
        assetsById,
        mediaByAssetId: params.mediaByAssetId,
        includeOverlays: params.includeOverlays,
        outputWidth: width,
        outputHeight: height,
        logoImage: params.logoImage,
        agentPhotoImage: params.agentPhotoImage,
      });

      // Backpressure guard so memory stays flat on long reels
      while (videoEncoder.encodeQueueSize > 8) {
        if (params.signal?.aborted) {
          throw new Error("Export cancelled");
        }
        if (encodeError) {
          throw encodeError;
        }
        if (videoEncoder.state !== "configured") {
          throw new Error(`VideoEncoder entered unexpected state "${videoEncoder.state}".`);
        }
        await new Promise((r) => setTimeout(r, 8));
      }

      if (params.signal?.aborted) {
        throw new Error("Export cancelled");
      }
      if (encodeError) {
        throw encodeError;
      }
      if (videoEncoder.state !== "configured") {
        throw new Error(`VideoEncoder entered unexpected state "${videoEncoder.state}".`);
      }

      const frame = new VideoFrame(canvas as CanvasImageSource, {
        timestamp: frameIdx * frameDurationUs,
        duration: frameDurationUs,
      });
      try {
        const isKeyFrame = frameIdx % (fps * 2) === 0;
        videoEncoder.encode(frame, { keyFrame: isKeyFrame });
      } finally {
        frame.close();
      }

      if (frameIdx % 6 === 0 || frameIdx === totalFrames - 1) {
        params.onFrameProgress?.((frameIdx + 1) / totalFrames);
      }
    }

    // 2. Encode mastered stereo 48kHz PCM in 1024-sample AAC frames
    if (audioEncoder && params.audioChannels.length >= 2) {
      const left = params.audioChannels[0];
      const right = params.audioChannels[1];
      const totalSamples = Math.min(left.length, right.length);
      const chunkFrames = 1024;

      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (params.signal?.aborted) {
          throw new Error("Export cancelled");
        }
        if (encodeError) {
          throw encodeError;
        }
        if (audioEncoder.state !== "configured") {
          throw new Error(`AudioEncoder entered unexpected state "${audioEncoder.state}".`);
        }

        while (audioEncoder.encodeQueueSize > 32) {
          if (params.signal?.aborted) {
            throw new Error("Export cancelled");
          }
          if (encodeError) {
            throw encodeError;
          }
          if (audioEncoder.state !== "configured") {
            throw new Error(`AudioEncoder entered unexpected state "${audioEncoder.state}".`);
          }
          await new Promise((r) => setTimeout(r, 8));
        }

        if (params.signal?.aborted) {
          throw new Error("Export cancelled");
        }
        if (encodeError) {
          throw encodeError;
        }
        if (audioEncoder.state !== "configured") {
          throw new Error(`AudioEncoder entered unexpected state "${audioEncoder.state}".`);
        }

        const framesThisChunk = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(framesThisChunk * 2);
        planar.set(left.subarray(offset, offset + framesThisChunk), 0);
        planar.set(right.subarray(offset, offset + framesThisChunk), framesThisChunk);

        const audioData = new AudioData({
          format: "f32-planar",
          sampleRate: STANDARD_WAV_SAMPLE_RATE,
          numberOfFrames: framesThisChunk,
          numberOfChannels: 2,
          timestamp: Math.round((offset / STANDARD_WAV_SAMPLE_RATE) * 1_000_000),
          data: planar,
        });
        try {
          audioEncoder.encode(audioData);
        } finally {
          audioData.close();
        }
      }
    }

    await videoEncoder.flush();
    if (audioEncoder) {
      await audioEncoder.flush();
    }
    if (params.signal?.aborted) {
      throw new Error("Export cancelled");
    }
    if (encodeError) {
      throw encodeError;
    }
    if (videoChunkCount === 0) {
      throw new Error(
        `WebCodecs VideoEncoder produced 0 video chunks for ${videoConfig.codec} (${width}x${height}).`,
      );
    }

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: "video/mp4" });
    return {
      blob,
      encoderUsed: `webcodecs-${videoConfig.codec}${audioSupported ? "+mp4a.40.2" : ""}`,
    };
  } finally {
    try {
      if (videoEncoder.state !== "closed") {
        videoEncoder.close();
      }
    } catch {
      // Ignore encoder close errors during teardown
    }
    if (audioEncoder) {
      try {
        if (audioEncoder.state !== "closed") {
          audioEncoder.close();
        }
      } catch {
        // Ignore encoder close errors during teardown
      }
    }
  }
}

async function encodeVariantWithMediaRecorder(params: {
  project: ProjectState;
  scenes: Scene[];
  shots: TimelineShot[];
  totalDurationMs: number;
  includeOverlays: boolean;
  audioChannels: Float32Array[];
  mediaByAssetId: Map<string, LoadedMediaEntry>;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
  quality?: ReelExportQuality;
  signal?: AbortSignal;
  onFrameProgress?: (fraction: number) => void;
}): Promise<{ blob: Blob; encoderUsed: string }> {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error(
      "Browser export requires WebCodecs (Chrome/Edge/Safari 16.4+) or MediaRecorder.",
    );
  }

  const exportQuality = resolveReelExportQuality(params.quality);
  const { width, height } = resolveReelExportDimensions(params.project.aspectRatio, exportQuality);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas context for MediaRecorder fallback.");
  }

  const stream = canvas.captureStream(CANVAS_FPS);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let audioStarted = false;
  let recorder: MediaRecorder | null = null;
  let stopped: Promise<Blob> | null = null;
  let chosenMime = "";
  let caughtError = false;

  try {
    const AudioCtxCtor =
      (globalThis as unknown as { AudioContext?: new () => AudioContext }).AudioContext;
    const audioFrameCount =
      params.audioChannels.length >= 2
        ? Math.min(params.audioChannels[0].length, params.audioChannels[1].length)
        : 0;
    if (AudioCtxCtor && audioFrameCount > 0) {
      audioCtx = new AudioCtxCtor();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => undefined);
      }
      const dest = audioCtx.createMediaStreamDestination();
      const buf = audioCtx.createBuffer(2, audioFrameCount, STANDARD_WAV_SAMPLE_RATE);
      buf.copyToChannel(new Float32Array(params.audioChannels[0].subarray(0, audioFrameCount)), 0);
      buf.copyToChannel(new Float32Array(params.audioChannels[1].subarray(0, audioFrameCount)), 1);
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = buf;
      audioSource.connect(dest);
      for (const track of dest.stream.getAudioTracks()) {
        stream.addTrack(track);
      }
    }

    const preferredMimes =
      exportQuality === "720p"
        ? [
            "video/mp4;codecs=avc1.64001f,mp4a.40.2",
            "video/mp4;codecs=avc1.640028,mp4a.40.2",
            "video/mp4;codecs=avc1.4d001f,mp4a.40.2",
            "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
            "video/mp4;codecs=avc1.64002a,mp4a.40.2",
            "video/mp4;codecs=avc1.640032,mp4a.40.2",
            "video/mp4;codecs=avc1.4d002a,mp4a.40.2",
            "video/mp4;codecs=avc1.42E02A,mp4a.40.2",
            "video/mp4",
            "video/webm;codecs=vp9,opus",
            "video/webm;codecs=vp8,opus",
            "video/webm",
          ]
        : [
            "video/mp4;codecs=avc1.64002a,mp4a.40.2",
            "video/mp4;codecs=avc1.640032,mp4a.40.2",
            "video/mp4;codecs=avc1.4d002a,mp4a.40.2",
            "video/mp4;codecs=avc1.42E02A,mp4a.40.2",
            "video/mp4",
            "video/webm;codecs=vp9,opus",
            "video/webm;codecs=vp8,opus",
            "video/webm",
          ];
    chosenMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";

    const videoBitsPerSecond = resolveReelVideoBitrate(
      exportQuality,
      MEDIA_RECORDER_1080P_BITRATE_BPS,
    );
    const activeRecorder = new MediaRecorder(
      stream,
      chosenMime ? { mimeType: chosenMime, videoBitsPerSecond } : undefined,
    );
    recorder = activeRecorder;

    const chunks: BlobPart[] = [];
    activeRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    stopped = new Promise<Blob>((resolve, reject) => {
      let settled = false;
      activeRecorder.onerror = (ev) => {
        if (settled) return;
        settled = true;
        const eventErr = (ev as unknown as { error?: unknown }).error;
        reject(
          eventErr instanceof Error
            ? eventErr
            : new Error(`MediaRecorder failed while recording (${chosenMime || "default"}).`),
        );
      };
      activeRecorder.onstop = () => {
        if (settled) return;
        settled = true;
        const resultBlob = new Blob(chunks, { type: chosenMime || "video/webm" });
        if (resultBlob.size === 0) {
          reject(
            new Error(
              `MediaRecorder produced an empty 0-byte video (${chosenMime || "default"}).`,
            ),
          );
          return;
        }
        resolve(resultBlob);
      };
    });

    const assetsById = new Map<string, MediaAsset>();
    for (const a of params.project.assets) assetsById.set(a.id, a);
    const sceneBounds = resolveSceneBounds(params.project, params.scenes, params.shots);

    if (params.signal?.aborted) {
      throw new Error("Export cancelled");
    }

    // Paint frame 0 before starting capture so recording never opens on a blank frame.
    await drawProjectFrameAtMs({
      ctx: ctx as unknown as CanvasLike2D,
      currentMs: 0,
      project: params.project,
      sceneBounds,
      shots: params.shots,
      assetsById,
      mediaByAssetId: params.mediaByAssetId,
      includeOverlays: params.includeOverlays,
      outputWidth: width,
      outputHeight: height,
      logoImage: params.logoImage,
      agentPhotoImage: params.agentPhotoImage,
    });

    activeRecorder.start(250);
    if (audioSource) {
      try {
        audioSource.start(0);
        audioStarted = true;
      } catch {
        audioStarted = false;
      }
    }

    const startWall = performance.now();
    const totalDurationMs = Math.max(500, params.totalDurationMs);

    while (true) {
      if (params.signal?.aborted) {
        throw new Error("Export cancelled");
      }
      const elapsedMs = performance.now() - startWall;
      const clampedMs = Math.min(totalDurationMs, elapsedMs);

      await drawProjectFrameAtMs({
        ctx: ctx as unknown as CanvasLike2D,
        currentMs: clampedMs,
        project: params.project,
        sceneBounds,
        shots: params.shots,
        assetsById,
        mediaByAssetId: params.mediaByAssetId,
        includeOverlays: params.includeOverlays,
        outputWidth: width,
        outputHeight: height,
        logoImage: params.logoImage,
        agentPhotoImage: params.agentPhotoImage,
      });

      params.onFrameProgress?.(Math.min(1, clampedMs / totalDurationMs));
      if (elapsedMs >= totalDurationMs) {
        break;
      }
      await new Promise((r) => setTimeout(r, Math.round(1000 / CANVAS_FPS)));
    }
  } catch (err) {
    caughtError = true;
    throw err;
  } finally {
    if (caughtError && stopped) {
      void stopped.catch(() => undefined);
    }
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    if (audioSource && audioStarted) {
      try {
        audioSource.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    }
    await audioCtx?.close().catch(() => undefined);
  }

  const blob = await stopped!;
  return {
    blob,
    encoderUsed: `mediarecorder-${chosenMime || "default"}`,
  };
}

/**
 * Renders the settled native 1080p opening hero frame (`1080x1920` for `9:16`,
 * `1080x1350` for `4:5`, `1920x1080` for `16:9`; `entranceProgress: 1`, `revealProgress: 1`,
 * `textZone: "center"` inside Instagram's 4:5 profile grid safe zone `y: [285..1635]`,
 * `captionSize: "off"`, `safeZonePlatform: "none"`) and encodes it as a high-quality JPEG `Blob`
 * for `Cover-Poster.jpg`.
 *
 * Intentionally stays at crisp native 1080p even when video export uses `"720p"` Fast Reel mode,
 * because a single still JPEG thumbnail adds negligible memory/encode cost.
 */
export async function renderCoverPosterBlob(
  params: RenderCoverPosterBlobParams,
): Promise<Blob> {
  const { project } = params;
  const quality = params.quality ?? 0.92;

  const hasOffscreen = typeof OffscreenCanvas !== "undefined";
  const hasDocument = typeof document !== "undefined";
  if (!hasOffscreen && !hasDocument) {
    throw new Error(
      "renderCoverPosterBlob requires a browser Canvas2D environment (OffscreenCanvas or HTMLCanvasElement).",
    );
  }

  let ownedMedia: Map<string, LoadedMediaEntry> | null = null;
  let mediaByAssetId = params.mediaByAssetId;
  let logoImage = params.logoImage;
  let agentPhotoImage = params.agentPhotoImage;

  if (!mediaByAssetId) {
    const preloaded = await preloadProjectMedia(project);
    ownedMedia = preloaded.mediaByAssetId;
    mediaByAssetId = preloaded.mediaByAssetId;
    logoImage = logoImage ?? preloaded.logoImage;
    agentPhotoImage = agentPhotoImage ?? preloaded.agentPhotoImage;
  }

  try {
    const activeScenes =
      project.hookVariants.length > 0
        ? applyHookVariantToScenes(project.scenes, project.hookVariants, project.activeHookId)
        : project.scenes;
    const baseHeroScene =
      activeScenes.find((s) => s.beatRole === "hook") ??
      activeScenes.find((s) => s.blockType !== "no-text") ??
      activeScenes[0] ??
      null;
    const heroScene: Scene | null = baseHeroScene
      ? { ...baseHeroScene, textZone: "center" }
      : null;

    const effectiveShots = buildEffectiveShots(project, activeScenes);
    const heroShot = effectiveShots[0];
    const heroAsset = heroShot
      ? project.assets.find((a) => a.id === heroShot.assetId)
      : project.assets[0];
    const loadedMedia = heroAsset ? mediaByAssetId.get(heroAsset.id) : undefined;

    if (loadedMedia?.kind === "video" && heroShot) {
      await seekVideoForFrame(
        loadedMedia.element as HTMLVideoElement,
        heroShot.sourceStartMs / 1000,
      );
    }

    if (hasDocument && document.fonts?.ready) {
      await document.fonts.ready.catch(() => undefined);
    }

    const { width, height } = resolveAspectRatioDimensions(project.aspectRatio);
    const { canvas, ctx } = createExportCanvas2D(width, height, "Cover-Poster.jpg export");

    renderStudioPreviewFrame(ctx as unknown as CanvasLike2D, {
      width,
      height,
      currentMs: 0,
      scene: heroScene,
      sceneStartMs: 0,
      sceneDurationMs: heroScene?.durationMs ?? 3000,
      entranceProgress: 1,
      revealProgress: 1,
      brandKit: project.brandKit,
      lookId: project.lookId,
      colorGrade: project.colorGrade,
      fitMode: heroShot?.fitMode,
      isFloorplan: heroAsset?.inferredCategory === "floorplan",
      propertySpec: project.propertySpec,
      captionCues: [],
      captionSize: "off",
      captionStyle: project.captionStyle ?? "karaoke",
      safeZonePlatform: "none",
      safeZoneMetric: heroAsset?.analysis?.safeZones?.center,
      cleanNoText: false,
      logoImage,
      agentPhotoImage,
      mediaSource: loadedMedia
        ? (loadedMedia.element as unknown as CanvasImageSourceLike)
        : null,
      mediaWidth: loadedMedia?.width ?? heroAsset?.width,
      mediaHeight: loadedMedia?.height ?? heroAsset?.height,
      kenBurnsMove: heroShot?.kenBurns ?? "push-in",
      kenBurnsProgress: 0.35,
      focalPoint: heroShot?.focalPoint ?? heroAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 },
      punchIn: heroShot?.punchIn ?? 1,
      placeholderTitle: project.propertySpec.title || project.name,
      placeholderRoomLabel: heroAsset?.inferredCategory,
      backdropDominantHex: heroAsset?.analysis?.dominantHex,
    });

    if ("convertToBlob" in canvas && typeof canvas.convertToBlob === "function") {
      return await canvas.convertToBlob({ type: "image/jpeg", quality });
    }

    const htmlCanvas = canvas as HTMLCanvasElement;
    return await new Promise<Blob>((resolve, reject) => {
      htmlCanvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("Failed to encode Cover-Poster.jpg from canvas."));
          }
        },
        "image/jpeg",
        quality,
      );
    });
  } finally {
    if (ownedMedia) {
      disposeLoadedMedia(ownedMedia);
    }
  }
}

async function encodeCanvasToJpegBlob(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  quality: number,
  label: string,
): Promise<Blob> {
  if ("convertToBlob" in canvas && typeof canvas.convertToBlob === "function") {
    return await canvas.convertToBlob({ type: "image/jpeg", quality });
  }

  const htmlCanvas = canvas as HTMLCanvasElement;
  return await new Promise<Blob>((resolve, reject) => {
    htmlCanvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to encode ${label} from canvas.`));
        }
      },
      "image/jpeg",
      quality,
    );
  });
}

async function encodeCanvasToPngBlob(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  label: string,
): Promise<Blob> {
  if ("convertToBlob" in canvas && typeof canvas.convertToBlob === "function") {
    return await canvas.convertToBlob({ type: "image/png" });
  }

  const htmlCanvas = canvas as HTMLCanvasElement;
  return await new Promise<Blob>((resolve, reject) => {
    htmlCanvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to encode ${label} from canvas.`));
        }
      },
      "image/png",
    );
  });
}

function buildPngChunk(chunkType: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = chunkType.charCodeAt(i) & 0xff;
  }
  chunk.set(data, 8);
  const crc = computeCrc32(chunk.subarray(4, 8 + data.byteLength));
  view.setUint32(8 + data.byteLength, crc, false);
  return chunk;
}

/**
 * Pure TypeScript zlib-compressed fixed-Huffman stream for `rawLength` zero bytes.
 * Produces a compact, RFC 1950 + RFC 1951 compliant zlib stream for headless PNG synthesis.
 */
function encodeZlibZeroBytes(rawLength: number): Uint8Array {
  const out: number[] = [0x78, 0x01]; // zlib header: CMF=deflate 32K, FLG=no-dict (checksum valid)
  let bitBuf = 0;
  let bitCount = 0;

  const pushBitsLsb = (value: number, count: number) => {
    bitBuf |= (value & ((1 << count) - 1)) << bitCount;
    bitCount += count;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  const pushBitsMsb = (code: number, count: number) => {
    for (let i = count - 1; i >= 0; i -= 1) {
      pushBitsLsb((code >>> i) & 1, 1);
    }
  };

  // Final block (BFINAL=1), Fixed Huffman (BTYPE=01 -> value 1 in 2 bits)
  pushBitsLsb(1, 1);
  pushBitsLsb(1, 2);

  if (rawLength > 0) {
    // Emit initial literal 0x00 (8-bit fixed Huffman code 00110000 = 48)
    pushBitsMsb(48, 8);
    let remaining = rawLength - 1;

    // Emit max-length backreferences: code 285 (length 258, 8-bit code 11000101 = 197) + dist 0 (1 byte, 5-bit 00000)
    while (remaining >= 258) {
      pushBitsMsb(197, 8);
      pushBitsMsb(0, 5);
      remaining -= 258;
    }

    // Emit remaining literal 0x00 bytes
    for (let i = 0; i < remaining; i += 1) {
      pushBitsMsb(48, 8);
    }
  }

  // End-of-block symbol 256 (7-bit fixed Huffman code 0000000)
  pushBitsMsb(0, 7);

  if (bitCount > 0) {
    out.push(bitBuf & 0xff);
  }

  // Adler-32 of `rawLength` zero bytes: s1 = 1, s2 = rawLength % 65521
  const s1 = 1;
  const s2 = rawLength % 65521;
  const adler32 = ((s2 << 16) | s1) >>> 0;
  out.push(
    (adler32 >>> 24) & 0xff,
    (adler32 >>> 16) & 0xff,
    (adler32 >>> 8) & 0xff,
    adler32 & 0xff,
  );

  return new Uint8Array(out);
}

/**
 * Synthesizes a valid minimal PNG byte buffer (`\x89PNG\r\n\x1a\n` + `IHDR` with exact
 * `width` x `height` + valid zlib `IDAT` + `IEND` with IEEE 802.3 CRC32) for headless
 * Node/Vitest environments where Canvas2D is unavailable.
 */
export function createMinimalValidPngBytes(width = 16, height = 16): Uint8Array {
  const safeWidth = Math.round(width);
  const safeHeight = Math.round(height);
  if (
    !Number.isFinite(safeWidth) ||
    !Number.isFinite(safeHeight) ||
    safeWidth < 1 ||
    safeWidth > 0x7fffffff ||
    safeHeight < 1 ||
    safeHeight > 0x7fffffff
  ) {
    throw new RangeError(
      `Invalid PNG dimensions (${width}x${height}); width and height must be positive integers.`,
    );
  }

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR: width(4) + height(4) + bitDepth(1)=8 + colorType(1)=2(RGB) + comp(0) + filter(0) + interlace(0)
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, safeWidth, false);
  ihdrView.setUint32(4, safeHeight, false);
  ihdrData[8] = 8;
  ihdrData[9] = 2;
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;
  const ihdrChunk = buildPngChunk("IHDR", ihdrData);

  // Each filtered RGB scanline is 1 filter-type byte (0) + width * 3 bytes
  const rawScanlineBytes = safeHeight * (1 + safeWidth * 3);
  const idatChunk = buildPngChunk("IDAT", encodeZlibZeroBytes(rawScanlineBytes));
  const iendChunk = buildPngChunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(
    signature.byteLength + ihdrChunk.byteLength + idatChunk.byteLength + iendChunk.byteLength,
  );
  let offset = 0;
  out.set(signature, offset);
  offset += signature.byteLength;
  out.set(ihdrChunk, offset);
  offset += ihdrChunk.byteLength;
  out.set(idatChunk, offset);
  offset += idatChunk.byteLength;
  out.set(iendChunk, offset);
  return out;
}

function formatRoomCategoryLabel(category: RoomCategory | undefined, locale: LocaleId): string {
  const isId = locale === "id-ID";
  switch (category) {
    case "facade":
      return isId ? "Fasad" : "Facade";
    case "pool":
      return isId ? "Kolam" : "Pool";
    case "living":
      return isId ? "Ruang Tamu" : "Living";
    case "kitchen":
      return isId ? "Dapur" : "Kitchen";
    case "bedroom":
      return isId ? "Kamar" : "Bedroom";
    case "bathroom":
      return isId ? "Kamar Mandi" : "Bath";
    case "outdoor":
      return isId ? "Taman" : "Outdoor";
    case "facility":
      return isId ? "Fasilitas" : "Amenities";
    case "floorplan":
      return isId ? "Denah" : "Floorplan";
    default:
      return isId ? "Interior" : "Interior";
  }
}

/**
 * Renders the project's property carousel slides as high-resolution `4:5` (`1080x1350`)
 * and/or `9:16` (`1080x1920`) JPEG files and optionally packages the `4:5` slides into
 * a multi-page `E-Brochure-Carousel.pdf` (`%PDF-1.4`) entirely client-side.
 *
 * Supports Seamless Split Pair continuity across Slide 1 (`left-half`) and Slide 2
 * (`right-half`, sampling Slide 1's hero asset & focal point). In headless Node/Vitest
 * without Canvas2D, synthesizes valid minimal JPEG bytes so PDF & bundle flows remain
 * fully testable offline.
 */
export async function renderCarouselExportFiles(
  params: RenderCarouselExportFilesParams,
): Promise<RenderCarouselExportFilesResult> {
  const { project } = params;
  const include4x5 = params.include4x5 === true;
  const include9x16 = params.include9x16 === true;
  const includePdf = params.includePdf === true;
  const quality = params.quality ?? 0.92;

  if (!include4x5 && !include9x16 && !includePdf) {
    return { files: [], jpg4x5: [], jpg9x16: [] };
  }

  const deck =
    project.carouselDeck && project.carouselDeck.slides.length > 0
      ? project.carouselDeck
      : buildCarouselDeck({
          propertySpec: project.propertySpec,
          assets: project.assets,
          locale: project.locale,
          lookId: project.lookId,
        });

  if (deck.slides.length === 0) {
    return { files: [], jpg4x5: [], jpg9x16: [] };
  }

  const hasOffscreen = typeof OffscreenCanvas !== "undefined";
  const hasDocument = typeof document !== "undefined";
  const canRenderCanvas = hasOffscreen || hasDocument;

  let ownedMedia: Map<string, LoadedMediaEntry> | null = null;
  let mediaByAssetId = params.mediaByAssetId;
  let logoImage = params.logoImage;
  let agentPhotoImage = params.agentPhotoImage;

  if (!mediaByAssetId) {
    const preloaded = await preloadProjectMedia(project);
    ownedMedia = preloaded.mediaByAssetId;
    mediaByAssetId = preloaded.mediaByAssetId;
    logoImage = logoImage ?? preloaded.logoImage;
    agentPhotoImage = agentPhotoImage ?? preloaded.agentPhotoImage;
  }

  try {
    if (hasDocument && document.fonts?.ready) {
      await document.fonts.ready.catch(() => undefined);
    }

    const assetsById = new Map<string, MediaAsset>();
    for (const asset of project.assets) {
      assetsById.set(asset.id, asset);
    }

    const useSeamlessPair = deck.seamlessSplitPair && deck.slides.length >= 2;
    const slide0 = deck.slides[0];

    const renderSlideBlob = async (
      slide: CarouselSlide,
      slideIndex: number,
      width: number,
      height: number,
      fileName: string,
    ): Promise<Blob> => {
      if (!canRenderCanvas) {
        const fallbackBytes = createMinimalValidJpegBytes(width, height);
        return new Blob([fallbackBytes.slice().buffer], { type: "image/jpeg" });
      }

      let seamlessMode: CarouselSeamlessMode = "none";
      let effectiveAssetId = slide.assetId;
      let effectiveFocalPoint: FocalPoint | undefined = slide.focalPoint;

      if (useSeamlessPair && slideIndex === 0) {
        seamlessMode = "left-half";
      } else if (useSeamlessPair && slideIndex === 1) {
        seamlessMode = "right-half";
        effectiveAssetId = slide0.assetId ?? slide.assetId;
        effectiveFocalPoint = slide0.focalPoint ?? slide.focalPoint;
      }

      const asset = effectiveAssetId ? assetsById.get(effectiveAssetId) : undefined;
      const loadedMedia = asset ? mediaByAssetId?.get(asset.id) : undefined;

      if (loadedMedia?.kind === "video") {
        const seekTimeSec = (asset?.analysis?.bestWindowStartMs ?? 0) / 1000;
        await seekVideoForFrame(loadedMedia.element as HTMLVideoElement, seekTimeSec);
      }

      const effectiveLayout =
        slide.slideLayout ??
        (slide.role === "signature-room" ? "polaroid-amenity-grid" : undefined);

      let secondaryMediaSources: CarouselSecondaryMediaInput[] | undefined;
      const explicitSecondaryIds =
        slide.secondaryAssetIds && slide.secondaryAssetIds.length > 0
          ? Array.from(new Set(slide.secondaryAssetIds.filter((id) => Boolean(id)))).slice(0, 4)
          : [];
      const fallbackSecondaryIds =
        explicitSecondaryIds.length === 0 && effectiveLayout === "polaroid-amenity-grid"
          ? [
              ...project.assets.filter((a) => a.inferredCategory !== "floorplan"),
              ...project.assets.filter((a) => a.inferredCategory === "floorplan"),
            ]
              .map((a) => a.id)
              .filter((id, idx, arr) => arr.indexOf(id) === idx)
              .slice(0, 4)
          : [];
      const resolvedSecondaryIds =
        explicitSecondaryIds.length > 0 ? explicitSecondaryIds : fallbackSecondaryIds;

      if (resolvedSecondaryIds.length > 0) {
        secondaryMediaSources = [];
        for (const secId of resolvedSecondaryIds) {
          const secAsset = assetsById.get(secId);
          const secMedia = mediaByAssetId?.get(secId);
          if (secMedia?.kind === "video" && secMedia.element !== loadedMedia?.element) {
            const seekSec = (secAsset?.analysis?.bestWindowStartMs ?? 0) / 1000;
            await seekVideoForFrame(secMedia.element as HTMLVideoElement, seekSec);
          }
          secondaryMediaSources.push({
            source: secMedia ? (secMedia.element as unknown as CanvasImageSourceLike) : null,
            width: secMedia?.width ?? secAsset?.width,
            height: secMedia?.height ?? secAsset?.height,
            label: formatRoomCategoryLabel(secAsset?.inferredCategory, project.locale),
            dominantHex: secAsset?.analysis?.dominantHex,
          });
        }
      }

      const { canvas, ctx } = createExportCanvas2D(width, height, `${fileName} export`);

      renderCarouselSlideFrame(ctx as unknown as CanvasLike2D, {
        width,
        height,
        slide,
        slideIndex,
        totalSlides: deck.slides.length,
        locale: project.locale,
        brandKit: project.brandKit,
        lookId: project.lookId,
        themePack: deck.themePack,
        textScale: deck.textScale,
        customPaperColor: deck.customPaperColor,
        customBlockColor: deck.customBlockColor,
        customAccentColor: deck.customAccentColor,
        showBrandFooterBar: deck.showBrandFooterBar,
        propertySpec: project.propertySpec,
        colorGrade: project.colorGrade,
        mediaSource: loadedMedia
          ? (loadedMedia.element as unknown as CanvasImageSourceLike)
          : null,
        mediaWidth: loadedMedia?.width ?? asset?.width,
        mediaHeight: loadedMedia?.height ?? asset?.height,
        secondaryMediaSources,
        focalPoint: effectiveFocalPoint ?? asset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 },
        isFloorplan: asset?.inferredCategory === "floorplan",
        seamlessMode,
        showSlideCounter: deck.showSlideCounter,
        showSwipeHint: deck.showSwipeHint,
        logoImage,
        agentPhotoImage,
        backdropDominantHex: asset?.analysis?.dominantHex,
      });

      return await encodeCanvasToJpegBlob(canvas, quality, fileName);
    };

    const files: BrowserExportFile[] = [];
    const jpg4x5: BrowserExportFile[] = [];
    const jpg9x16: BrowserExportFile[] = [];
    let pdfFile: BrowserExportFile | undefined;

    const dims4x5 = CAROUSEL_FORMAT_DIMENSIONS["4:5"];
    const dims9x16 = CAROUSEL_FORMAT_DIMENSIONS["9:16"];

    let internal4x5: BrowserExportFile[] = [];
    if (include4x5 || includePdf) {
      internal4x5 = [];
      for (let idx = 0; idx < deck.slides.length; idx += 1) {
        const slide = deck.slides[idx];
        const padded = String(idx + 1).padStart(2, "0");
        const fileName = `Carousel-4x5-${padded}.jpg`;
        const blob = await renderSlideBlob(slide, idx, dims4x5.width, dims4x5.height, fileName);
        internal4x5.push({
          fileName,
          mimeType: blob.type || "image/jpeg",
          blob,
          byteLength: blob.size,
          variant: "carousel-4x5",
        });
      }

      if (include4x5) {
        jpg4x5.push(...internal4x5);
        files.push(...internal4x5);
      }
    }

    if (include9x16) {
      for (let idx = 0; idx < deck.slides.length; idx += 1) {
        const slide = deck.slides[idx];
        const padded = String(idx + 1).padStart(2, "0");
        const fileName = `Carousel-9x16-${padded}.jpg`;
        const blob = await renderSlideBlob(slide, idx, dims9x16.width, dims9x16.height, fileName);
        const entry: BrowserExportFile = {
          fileName,
          mimeType: blob.type || "image/jpeg",
          blob,
          byteLength: blob.size,
          variant: "carousel-9x16",
        };
        jpg9x16.push(entry);
        files.push(entry);
      }
    }

    if (includePdf && internal4x5.length > 0) {
      const pdfBlob = await blobsToMultiPageJpegPdfBlob(
        internal4x5.map((entry, idx) => ({
          blob: entry.blob,
          widthPx: dims4x5.width,
          heightPx: dims4x5.height,
          pageTitle: deck.slides[idx]?.headlineText,
        })),
        {
          title: project.propertySpec.title.trim() || project.name,
        },
      );
      pdfFile = {
        fileName: "E-Brochure-Carousel.pdf",
        mimeType: "application/pdf",
        blob: pdfBlob,
        byteLength: pdfBlob.size,
        variant: "carousel-pdf",
      };
      files.push(pdfFile);
    }

    return {
      files,
      jpg4x5,
      jpg9x16,
      ...(pdfFile ? { pdfFile } : {}),
    };
  } finally {
    if (ownedMedia) {
      disposeLoadedMedia(ownedMedia);
    }
  }
}

/**
 * Renders the project's Single Flyer / One-Sheet Poster as lossless `.png` (matching
 * `flyer.format`), high-resolution `4:5` (`1080x1350`), `1:1` (`1080x1080`), and/or
 * `9:16` (`1080x1920`) JPEG posters, and an optional 1-page `Flyer-OneSheet.pdf`
 * (`%PDF-1.4`) entirely client-side.
 *
 * In headless Node/Vitest without Canvas2D, synthesizes valid minimal PNG and JPEG
 * bytes matching exact dimensions so PDF & ZIP bundle flows remain fully testable.
 */
export async function renderFlyerExportFiles(
  params: RenderFlyerExportFilesParams,
): Promise<RenderFlyerExportFilesResult> {
  const { project } = params;
  const includePng = params.includePng === true;
  const include4x5 = params.include4x5 === true;
  const include1x1 = params.include1x1 === true;
  const include9x16 = params.include9x16 === true;
  const includePdf = params.includePdf === true;
  const quality = params.quality ?? 0.92;

  if (!includePng && !include4x5 && !include1x1 && !include9x16 && !includePdf) {
    return { files: [] };
  }

  const flyer =
    project.flyerConfig ??
    buildFlyerConfig({
      propertySpec: project.propertySpec,
      assets: project.assets,
      locale: project.locale,
      lookId: project.lookId,
    });

  const hasOffscreen = typeof OffscreenCanvas !== "undefined";
  const hasDocument = typeof document !== "undefined";
  const canRenderCanvas = hasOffscreen || hasDocument;

  let ownedMedia: Map<string, LoadedMediaEntry> | null = null;
  let mediaByAssetId = params.mediaByAssetId;
  let logoImage = params.logoImage;
  let agentPhotoImage = params.agentPhotoImage;

  if (!mediaByAssetId) {
    const preloaded = await preloadProjectMedia(project);
    ownedMedia = preloaded.mediaByAssetId;
    mediaByAssetId = preloaded.mediaByAssetId;
    logoImage = logoImage ?? preloaded.logoImage;
    agentPhotoImage = agentPhotoImage ?? preloaded.agentPhotoImage;
  }

  try {
    if (hasDocument && document.fonts?.ready) {
      await document.fonts.ready.catch(() => undefined);
    }

    const assetsById = new Map<string, MediaAsset>();
    for (const asset of project.assets) {
      assetsById.set(asset.id, asset);
    }

    const primaryAsset =
      (flyer.primaryAssetId ? assetsById.get(flyer.primaryAssetId) : undefined) ??
      project.assets.find((a) => a.inferredCategory !== "floorplan") ??
      project.assets[0];
    const loadedPrimary = primaryAsset ? mediaByAssetId?.get(primaryAsset.id) : undefined;

    if (canRenderCanvas && loadedPrimary?.kind === "video") {
      const seekSec = (primaryAsset?.analysis?.bestWindowStartMs ?? 0) / 1000;
      await seekVideoForFrame(loadedPrimary.element as HTMLVideoElement, seekSec);
    }

    const explicitSecondaryIds =
      flyer.secondaryAssetIds && flyer.secondaryAssetIds.length > 0
        ? Array.from(new Set(flyer.secondaryAssetIds))
            .filter((id) => Boolean(id) && id !== primaryAsset?.id)
            .slice(0, 4)
        : [];
    const fallbackSecondaryIds =
      explicitSecondaryIds.length === 0
        ? [
            ...project.assets.filter(
              (a) => a.id !== primaryAsset?.id && a.inferredCategory !== "floorplan",
            ),
            ...project.assets.filter(
              (a) => a.id !== primaryAsset?.id && a.inferredCategory === "floorplan",
            ),
          ]
            .map((a) => a.id)
            .filter((id, idx, arr) => arr.indexOf(id) === idx)
            .slice(0, 4)
        : [];
    const resolvedSecondaryIds =
      explicitSecondaryIds.length > 0 ? explicitSecondaryIds : fallbackSecondaryIds;

    let secondaryMediaSources: CarouselSecondaryMediaInput[] | undefined;
    if (resolvedSecondaryIds.length > 0) {
      secondaryMediaSources = [];
      for (const secId of resolvedSecondaryIds) {
        const secAsset = assetsById.get(secId);
        const secMedia = mediaByAssetId?.get(secId);
        if (canRenderCanvas && secMedia?.kind === "video" && secMedia.element !== loadedPrimary?.element) {
          const seekSec = (secAsset?.analysis?.bestWindowStartMs ?? 0) / 1000;
          await seekVideoForFrame(secMedia.element as HTMLVideoElement, seekSec);
        }
        secondaryMediaSources.push({
          source: secMedia ? (secMedia.element as unknown as CanvasImageSourceLike) : null,
          width: secMedia?.width ?? secAsset?.width,
          height: secMedia?.height ?? secAsset?.height,
          label: formatRoomCategoryLabel(secAsset?.inferredCategory, project.locale),
          dominantHex: secAsset?.analysis?.dominantHex,
        });
      }
    }

    const resolveSafeFlyerFormat = (rawFormat: FlyerFormatPreset): FlyerFormatPreset =>
      rawFormat in FLYER_FORMAT_DIMENSIONS ? rawFormat : "4:5";

    const renderPosterBlob = async (
      format: FlyerFormatPreset,
      mime: "image/png" | "image/jpeg",
      fileName: string,
    ): Promise<Blob> => {
      const safeFormat = resolveSafeFlyerFormat(format);
      const dims = FLYER_FORMAT_DIMENSIONS[safeFormat] ?? FLYER_FORMAT_DIMENSIONS["4:5"];
      if (!canRenderCanvas) {
        if (mime === "image/png") {
          const pngBytes = createMinimalValidPngBytes(dims.width, dims.height);
          return new Blob([pngBytes.slice().buffer], { type: "image/png" });
        }
        const jpgBytes = createMinimalValidJpegBytes(dims.width, dims.height);
        return new Blob([jpgBytes.slice().buffer], { type: "image/jpeg" });
      }

      const { canvas, ctx } = createExportCanvas2D(dims.width, dims.height, `${fileName} export`);

      renderFlyerPosterFrame(ctx as unknown as CanvasLike2D, {
        width: dims.width,
        height: dims.height,
        flyer: { ...flyer, format: safeFormat },
        locale: project.locale,
        brandKit: project.brandKit,
        lookId: project.lookId,
        propertySpec: project.propertySpec,
        colorGrade: project.colorGrade,
        mediaSource: loadedPrimary
          ? (loadedPrimary.element as unknown as CanvasImageSourceLike)
          : null,
        mediaWidth: loadedPrimary?.width ?? primaryAsset?.width,
        mediaHeight: loadedPrimary?.height ?? primaryAsset?.height,
        secondaryMediaSources,
        focalPoint: flyer.focalPoint ?? primaryAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 },
        isFloorplan: primaryAsset?.inferredCategory === "floorplan",
        logoImage,
        agentPhotoImage,
        backdropDominantHex: primaryAsset?.analysis?.dominantHex,
      });

      if (mime === "image/png") {
        return await encodeCanvasToPngBlob(canvas, fileName);
      }
      return await encodeCanvasToJpegBlob(canvas, quality, fileName);
    };

    const files: BrowserExportFile[] = [];
    let pngFile: BrowserExportFile | undefined;
    let jpg4x5: BrowserExportFile | undefined;
    let jpg1x1: BrowserExportFile | undefined;
    let jpg9x16: BrowserExportFile | undefined;
    let pdfFile: BrowserExportFile | undefined;

    if (includePng) {
      const pngFormat = resolveSafeFlyerFormat(flyer.format);
      const fileName = `Poster-${pngFormat.replace(":", "x")}.png`;
      const blob = await renderPosterBlob(pngFormat, "image/png", fileName);
      pngFile = {
        fileName,
        mimeType: blob.type || "image/png",
        blob,
        byteLength: blob.size,
        variant: "flyer-png",
      };
      files.push(pngFile);
    }

    if (include4x5) {
      const fileName = "Poster-4x5.jpg";
      const blob = await renderPosterBlob("4:5", "image/jpeg", fileName);
      jpg4x5 = {
        fileName,
        mimeType: blob.type || "image/jpeg",
        blob,
        byteLength: blob.size,
        variant: "flyer-4x5",
      };
      files.push(jpg4x5);
    }

    if (include1x1) {
      const fileName = "Poster-1x1.jpg";
      const blob = await renderPosterBlob("1:1", "image/jpeg", fileName);
      jpg1x1 = {
        fileName,
        mimeType: blob.type || "image/jpeg",
        blob,
        byteLength: blob.size,
        variant: "flyer-1x1",
      };
      files.push(jpg1x1);
    }

    if (include9x16) {
      const fileName = "Poster-9x16.jpg";
      const blob = await renderPosterBlob("9:16", "image/jpeg", fileName);
      jpg9x16 = {
        fileName,
        mimeType: blob.type || "image/jpeg",
        blob,
        byteLength: blob.size,
        variant: "flyer-9x16",
      };
      files.push(jpg9x16);
    }

    if (includePdf) {
      const pdfFormat = resolveSafeFlyerFormat(flyer.format);
      const pdfDims = FLYER_FORMAT_DIMENSIONS[pdfFormat] ?? FLYER_FORMAT_DIMENSIONS["4:5"];
      const existingJpgForFormat =
        pdfFormat === "4:5"
          ? jpg4x5?.blob
          : pdfFormat === "1:1"
            ? jpg1x1?.blob
            : jpg9x16?.blob;
      const pdfSourceJpg =
        existingJpgForFormat ??
        (await renderPosterBlob(
          pdfFormat,
          "image/jpeg",
          `Poster-${pdfFormat.replace(":", "x")}.jpg`,
        ));

      const pdfBlob = await blobsToMultiPageJpegPdfBlob(
        [
          {
            blob: pdfSourceJpg,
            widthPx: pdfDims.width,
            heightPx: pdfDims.height,
            pageTitle: flyer.headlineText,
          },
        ],
        {
          title: project.propertySpec.title.trim() || flyer.headlineText || project.name,
        },
      );
      pdfFile = {
        fileName: "Flyer-OneSheet.pdf",
        mimeType: "application/pdf",
        blob: pdfBlob,
        byteLength: pdfBlob.size,
        variant: "flyer-pdf",
      };
      files.push(pdfFile);
    }

    return {
      files,
      ...(pngFile ? { pngFile } : {}),
      ...(jpg4x5 ? { jpg4x5 } : {}),
      ...(jpg1x1 ? { jpg1x1 } : {}),
      ...(jpg9x16 ? { jpg9x16 } : {}),
      ...(pdfFile ? { pdfFile } : {}),
    };
  } finally {
    if (ownedMedia) {
      disposeLoadedMedia(ownedMedia);
    }
  }
}

/**
 * 100% In-Browser 30fps `.mp4` Exporter supporting `"1080p"` (default) and mobile-friendly
 * `"720p"` Fast Reel quality presets via `mp4-muxer` + WebCodecs (`VideoEncoder` H.264 AVC +
 * `AudioEncoder` `mp4a.40.2`) + `@revs/canvas-compositor`, with automatic `MediaRecorder`
 * fallback on older browsers.
 *
 * When `options.quality === "720p"`, frames are composited in logical 1080p coordinates under
 * a uniform `2/3` canvas scale directly onto a 720p backing canvas (`720x1280`, `720x900`, or
 * `1280x720`) so typography, watermarks, captions, safe zones, and transitions match 1080p
 * identically while reducing RAM and encoding cost. Still exports (`Cover-Poster.jpg`,
 * Carousel, Flyer) remain at crisp native 1080p resolution.
 *
 * Produces real downloadable `Blob`s for `Master-Ad.mp4`, `Hook-A/B/C.mp4`,
 * `Clean-NoText.mp4`, and `Caption-Sosmed.txt` entirely in browser memory.
 */
export async function exportProjectBundleInBrowser(
  input: ExportProjectBundleInBrowserInput,
): Promise<BrowserExportBundle> {
  const { project, options, signal, onProgress } = input;
  const jobId = input.jobId ?? generateUniqueId("export");

  const emit = (
    stage: ExportProgressEvent["stage"],
    progress: number,
    message: string,
    extra?: Partial<ExportProgressEvent>,
  ) => {
    onProgress?.({
      jobId,
      stage,
      progress: Math.max(0, Math.min(1, progress)),
      message,
      ...extra,
    });
  };

  if (signal?.aborted) {
    emit("cancelled", 0, "Export cancelled before start");
    throw new Error("Export cancelled");
  }

  const useWebCodecs = isWebCodecsSupported();
  emit(
    "preparing",
    0.04,
    useWebCodecs
      ? "Preparing in-browser WebCodecs H.264 + AAC MP4 exporter..."
      : "Preparing browser MediaRecorder fallback exporter...",
  );

  const bgmTrack = input.bgmTrack ?? getBuiltinBgmTrack(project.bgmTrackId);
  const masterVoiceBytes = resolveMasterVoiceWavBytes(project);

  const hookIds: HookVariantId[] = options.includeAbHooks
    ? (["A", "B", "C"] as const).filter((id) =>
        project.hookVariants.some((h) => h.id === id),
      )
    : [];

  interface VariantJob {
    key: "master" | "clean" | HookVariantId;
    fileName: string;
    includeOverlays: boolean;
    scenes: Scene[];
    voiceVariant: ResolvedHookVoiceVariant;
  }

  const jobs: VariantJob[] = [];
  if (options.includeMaster) {
    const useActiveHookOnMaster =
      project.enableAbHooks &&
      project.activeHookId !== "A" &&
      project.hookVariants.some((h) => h.id === project.activeHookId);
    const masterScenes = useActiveHookOnMaster
      ? applyHookVariantToScenes(project.scenes, project.hookVariants, project.activeHookId)
      : project.scenes;
    const masterVoiceVariant: ResolvedHookVoiceVariant = useActiveHookOnMaster
      ? resolveHookVoiceVariant(project, project.activeHookId, masterVoiceBytes)
      : { voiceBytes: masterVoiceBytes, hookStartMs: 0, hookEndMs: 0, deltaMs: 0 };
    jobs.push({
      key: "master",
      fileName: "Master-Ad.mp4",
      includeOverlays: true,
      scenes: masterScenes,
      voiceVariant: masterVoiceVariant,
    });
  }

  for (const hookId of hookIds) {
    jobs.push({
      key: hookId,
      fileName: `Hook-${hookId}.mp4`,
      includeOverlays: true,
      scenes: applyHookVariantToScenes(project.scenes, project.hookVariants, hookId),
      voiceVariant: resolveHookVoiceVariant(project, hookId, masterVoiceBytes),
    });
  }

  if (options.includeCleanNoText) {
    jobs.push({
      key: "clean",
      fileName: "Clean-NoText.mp4",
      includeOverlays: false,
      scenes: project.scenes,
      voiceVariant: { voiceBytes: masterVoiceBytes, hookStartMs: 0, hookEndMs: 0, deltaMs: 0 },
    });
  }

  const { mediaByAssetId, logoImage, agentPhotoImage } = await preloadProjectMedia(project, signal);

  // Ensure bundled self-hosted .woff2 fonts are ready before frame 0 renders
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }

  try {
    const files: BrowserExportFile[] = [];
    let masterMp4: BrowserExportFile | undefined;
    let cleanNoTextMp4: BrowserExportFile | undefined;
    let hookMp4s: Partial<Record<HookVariantId, BrowserExportFile>> | undefined;
    let socialCaptionTxt: BrowserExportFile | undefined;
    let coverPosterJpg: BrowserExportFile | undefined;
    let subtitlesSrt: BrowserExportFile | undefined;
    let carousel4x5Jpgs: BrowserExportFile[] | undefined;
    let carousel9x16Jpgs: BrowserExportFile[] | undefined;
    let carouselPdf: BrowserExportFile | undefined;
    let flyerPng: BrowserExportFile | undefined;
    let flyer4x5Jpg: BrowserExportFile | undefined;
    let flyer1x1Jpg: BrowserExportFile | undefined;
    let flyer9x16Jpg: BrowserExportFile | undefined;
    let flyerPdf: BrowserExportFile | undefined;

    const exportQuality = resolveReelExportQuality(options.quality);
    const { width: exportWidth, height: exportHeight } = resolveReelExportDimensions(
      project.aspectRatio,
      exportQuality,
    );
    let encoderUsed =
      jobs.length === 0
        ? "canvas2d"
        : useWebCodecs
          ? exportQuality === "720p"
            ? "webcodecs-avc1.64001f+mp4a.40.2"
            : "webcodecs-avc1.64002a+mp4a.40.2"
          : "mediarecorder-fallback";
    let maxDurationMs = 0;

    const totalJobs = Math.max(1, jobs.length);
    for (let i = 0; i < jobs.length; i += 1) {
      if (signal?.aborted) {
        emit("cancelled", i / totalJobs, "Export cancelled");
        throw new Error("Export cancelled");
      }

      const job = jobs[i];
      const jobBase = 0.08 + (i / totalJobs) * 0.84;
      const jobSpan = 0.84 / totalJobs;
      const baseShots = buildEffectiveShots(project, job.scenes);
      const synced = applyHookTimingDelta({
        project,
        scenes: job.scenes,
        shots: baseShots,
        hookSceneId: job.voiceVariant.hookSceneId,
        hookStartMs: job.voiceVariant.hookStartMs,
        hookEndMs: job.voiceVariant.hookEndMs,
        deltaMs: job.voiceVariant.deltaMs,
      });
      const jobProject = synced.project;
      const jobScenes = synced.scenes;
      const effectiveShots = synced.shots;
      const totalDurationMs = resolveTotalDurationMs(effectiveShots, jobScenes);
      maxDurationMs = Math.max(maxDurationMs, totalDurationMs);

      emit(
        "rendering-frames",
        jobBase,
        `Rendering ${job.fileName} (${exportWidth}x${exportHeight} @ ${CANVAS_FPS}fps)...`,
        { currentVariant: job.key },
      );

      const masteredAudio = await renderMasteredAudioPcm({
        voiceWavBytes: job.voiceVariant.voiceBytes,
        bgmTrack: project.customBgmTrack ?? bgmTrack,
        bgmVolume: project.bgmVolume,
        totalDurationMs,
        sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
        soundFxEvents: job.includeOverlays
          ? deriveProjectSoundFxEvents(
              { ...jobProject, scenes: jobScenes, shots: effectiveShots },
              project.soundFxPreset ?? "subtle",
            )
          : [],
      });

      const encodeParams = {
        project: jobProject,
        scenes: jobScenes,
        shots: effectiveShots,
        totalDurationMs,
        includeOverlays: job.includeOverlays,
        audioChannels: masteredAudio,
        mediaByAssetId,
        logoImage,
        agentPhotoImage,
        quality: exportQuality,
        signal,
        onFrameProgress: (fraction: number) => {
          emit(
            fraction < 0.85 ? "encoding" : "muxing",
            jobBase + fraction * jobSpan,
            `Encoding ${job.fileName} (${Math.round(fraction * 100)}%)...`,
            { currentVariant: job.key },
          );
        },
      };

      let encoded: { blob: Blob; encoderUsed: string };
      if (useWebCodecs) {
        const requestedEncoder: PreferredEncoder = options.preferredEncoder ?? "auto";
        try {
          encoded = await encodeVariantWithWebCodecs({
            ...encodeParams,
            preferredEncoder: requestedEncoder,
          });
        } catch (primaryErr) {
          if (isExportCancelledError(primaryErr, signal)) {
            throw primaryErr;
          }
          let lastErr: unknown = primaryErr;
          let recovered: { blob: Blob; encoderUsed: string } | null = null;
          if (requestedEncoder !== "software") {
            try {
              recovered = await encodeVariantWithWebCodecs({
                ...encodeParams,
                preferredEncoder: "software",
              });
            } catch (swErr) {
              if (isExportCancelledError(swErr, signal)) {
                throw swErr;
              }
              lastErr = swErr;
            }
          }
          if (recovered) {
            encoded = recovered;
          } else if (typeof MediaRecorder !== "undefined") {
            encoded = await encodeVariantWithMediaRecorder(encodeParams);
          } else {
            throw lastErr;
          }
        }
      } else {
        encoded = await encodeVariantWithMediaRecorder(encodeParams);
      }

      encoderUsed = encoded.encoderUsed;
      const isWebm = encoded.blob.type.includes("webm");
      const finalFileName = isWebm ? job.fileName.replace(/\.mp4$/i, ".webm") : job.fileName;

      const fileEntry: BrowserExportFile = {
        fileName: finalFileName,
        mimeType: encoded.blob.type || "video/mp4",
        blob: encoded.blob,
        byteLength: encoded.blob.size,
        variant: job.key,
      };
      files.push(fileEntry);

      if (job.key === "master") {
        masterMp4 = fileEntry;
      } else if (job.key === "clean") {
        cleanNoTextMp4 = fileEntry;
      } else {
        hookMp4s = { ...(hookMp4s ?? {}), [job.key]: fileEntry };
      }
    }

    if (options.includeSocialCaptionTxt) {
      const captionContent = formatSocialCaptionTxt(project);
      const captionBlob = new Blob([captionContent], { type: "text/plain;charset=utf-8" });
      socialCaptionTxt = {
        fileName: "Caption-Sosmed.txt",
        mimeType: "text/plain;charset=utf-8",
        blob: captionBlob,
        byteLength: captionBlob.size,
        variant: "caption",
      };
      files.push(socialCaptionTxt);
    }

    if (options.includeCoverPoster) {
      const coverBlob = await renderCoverPosterBlob({
        project,
        quality: 0.92,
        mediaByAssetId,
        logoImage,
        agentPhotoImage,
      });
      coverPosterJpg = {
        fileName: "Cover-Poster.jpg",
        mimeType: coverBlob.type || "image/jpeg",
        blob: coverBlob,
        byteLength: coverBlob.size,
        variant: "cover",
      };
      files.push(coverPosterJpg);
    }

    if (options.includeSubtitlesSrt === true) {
      const srtCues: CaptionCue[] =
        project.captionCues.length > 0
          ? project.captionCues
          : resolveSceneBounds(
              project,
              project.scenes,
              buildEffectiveShots(project, project.scenes),
            )
              .filter((b) => b.scene.spokenText.trim().length > 0)
              .map((b, idx) => ({
                id: `srt_cue_${idx + 1}`,
                sceneId: b.scene.id,
                text: b.scene.spokenText.trim(),
                startMs: b.startMs,
                endMs: b.endMs,
                timingMode: "estimated" as const,
              }));
      const srtContent = formatSubtitlesSrt(srtCues);
      if (srtContent.length > 0) {
        const srtBlob = new Blob([srtContent], { type: "application/x-subrip" });
        subtitlesSrt = {
          fileName: "Subtitles.srt",
          mimeType: "application/x-subrip",
          blob: srtBlob,
          byteLength: srtBlob.size,
          variant: "srt",
        };
        files.push(subtitlesSrt);
      }
    }

    const wantCarousel4x5 = options.includeCarousel4x5 === true;
    const wantCarousel9x16 = options.includeCarousel9x16 === true;
    const wantCarouselPdf = options.includeCarouselPdf === true;
    if (wantCarousel4x5 || wantCarousel9x16 || wantCarouselPdf) {
      const carouselResult = await renderCarouselExportFiles({
        project,
        include4x5: wantCarousel4x5,
        include9x16: wantCarousel9x16,
        includePdf: wantCarouselPdf,
        quality: 0.92,
        mediaByAssetId,
        logoImage,
        agentPhotoImage,
      });
      files.push(...carouselResult.files);
      if (wantCarousel4x5 && carouselResult.jpg4x5.length > 0) {
        carousel4x5Jpgs = carouselResult.jpg4x5;
      }
      if (wantCarousel9x16 && carouselResult.jpg9x16.length > 0) {
        carousel9x16Jpgs = carouselResult.jpg9x16;
      }
      if (wantCarouselPdf && carouselResult.pdfFile) {
        carouselPdf = carouselResult.pdfFile;
      }
    }

    const wantFlyerPng = options.includeFlyerPng === true;
    const wantFlyer4x5 = options.includeFlyer4x5 === true;
    const wantFlyer1x1 = options.includeFlyer1x1 === true;
    const wantFlyer9x16 = options.includeFlyer9x16 === true;
    const wantFlyerPdf = options.includeFlyerPdf === true;
    if (wantFlyerPng || wantFlyer4x5 || wantFlyer1x1 || wantFlyer9x16 || wantFlyerPdf) {
      const flyerResult = await renderFlyerExportFiles({
        project,
        includePng: wantFlyerPng,
        include4x5: wantFlyer4x5,
        include1x1: wantFlyer1x1,
        include9x16: wantFlyer9x16,
        includePdf: wantFlyerPdf,
        quality: 0.92,
        mediaByAssetId,
        logoImage,
        agentPhotoImage,
      });
      files.push(...flyerResult.files);
      if (flyerResult.pngFile) flyerPng = flyerResult.pngFile;
      if (flyerResult.jpg4x5) flyer4x5Jpg = flyerResult.jpg4x5;
      if (flyerResult.jpg1x1) flyer1x1Jpg = flyerResult.jpg1x1;
      if (flyerResult.jpg9x16) flyer9x16Jpg = flyerResult.jpg9x16;
      if (flyerResult.pdfFile) flyerPdf = flyerResult.pdfFile;
    }

    const hookMp4Paths: HookMp4PathsMap | undefined = hookMp4s
      ? Object.fromEntries(
          Object.entries(hookMp4s).map(([id, entry]) => [id, entry?.fileName]),
        )
      : undefined;

    const summary = ExportArtifactSummarySchema.parse({
      ...(masterMp4 ? { masterMp4Path: masterMp4.fileName } : {}),
      ...(hookMp4Paths ? { hookMp4Paths } : {}),
      ...(cleanNoTextMp4 ? { cleanNoTextMp4Path: cleanNoTextMp4.fileName } : {}),
      ...(socialCaptionTxt ? { socialCaptionTxtPath: socialCaptionTxt.fileName } : {}),
      ...(coverPosterJpg ? { coverPosterJpgPath: coverPosterJpg.fileName } : {}),
      ...(subtitlesSrt ? { subtitlesSrtPath: subtitlesSrt.fileName } : {}),
      ...(carousel4x5Jpgs ? { carousel4x5Count: carousel4x5Jpgs.length } : {}),
      ...(carousel9x16Jpgs ? { carousel9x16Count: carousel9x16Jpgs.length } : {}),
      ...(carouselPdf ? { carouselPdfPath: carouselPdf.fileName } : {}),
      ...(flyerPng ? { flyerPngPath: flyerPng.fileName } : {}),
      ...(flyer4x5Jpg ? { flyer4x5JpgPath: flyer4x5Jpg.fileName } : {}),
      ...(flyer1x1Jpg ? { flyer1x1JpgPath: flyer1x1Jpg.fileName } : {}),
      ...(flyer9x16Jpg ? { flyer9x16JpgPath: flyer9x16Jpg.fileName } : {}),
      ...(flyerPdf ? { flyerPdfPath: flyerPdf.fileName } : {}),
      encoderUsed,
      ...(jobs.length > 0 ? { quality: exportQuality } : {}),
      durationMs: maxDurationMs,
      verified: files.length > 0 && files.every((f) => f.byteLength > 0),
    });

    emit(
      "completed",
      1,
      jobs.length === 0
        ? "Browser export bundle ready for download."
        : "Browser MP4 export bundle ready for download.",
      { summary },
    );

    return {
      ...(masterMp4 ? { masterMp4 } : {}),
      ...(hookMp4s ? { hookMp4s } : {}),
      ...(cleanNoTextMp4 ? { cleanNoTextMp4 } : {}),
      ...(socialCaptionTxt ? { socialCaptionTxt } : {}),
      ...(coverPosterJpg ? { coverPosterJpg } : {}),
      ...(subtitlesSrt ? { subtitlesSrt } : {}),
      ...(carousel4x5Jpgs ? { carousel4x5Jpgs } : {}),
      ...(carousel9x16Jpgs ? { carousel9x16Jpgs } : {}),
      ...(carouselPdf ? { carouselPdf } : {}),
      ...(flyerPng ? { flyerPng } : {}),
      ...(flyer4x5Jpg ? { flyer4x5Jpg } : {}),
      ...(flyer1x1Jpg ? { flyer1x1Jpg } : {}),
      ...(flyer9x16Jpg ? { flyer9x16Jpg } : {}),
      ...(flyerPdf ? { flyerPdf } : {}),
      files,
      summary,
      encoderUsed,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    if (signal?.aborted || errorMessage === "Export cancelled") {
      emit("cancelled", 0, "Export cancelled", { errorMessage });
    } else {
      emit("failed", 0, `Export failed: ${errorMessage}`, { errorMessage });
    }
    throw err;
  } finally {
    disposeLoadedMedia(mediaByAssetId);
  }
}
