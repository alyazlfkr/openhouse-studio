import {
  base64ToBytes,
  concatWavSegments,
  sliceWavSegment,
} from "@revs/ai-providers";
import { applyHookVariantToScenes } from "@revs/core-engine";
import type {
  BgmTrack,
  CaptionCue,
  LocaleId,
  ProjectState,
  SoundFxPreset,
  VoiceSynthesisResult,
} from "@revs/shared-types";
import {
  deriveProjectSoundFxEvents,
  renderMasteredAudioPcm,
} from "@revs/web-media";
import { getBgmTrackById } from "../../../../assets/bgm/catalog.ts";

const PREVIEW_SAMPLE_RATE = 24_000;
const MAX_CACHED_BUFFERS = 4;

export interface AudioAuditionOptions {
  bgmTrackId: string;
  customBgmTrack?: BgmTrack;
  bgmVolume: number;
  soundFxPreset?: SoundFxPreset;
  captionCues: CaptionCue[];
  voiceResult?: VoiceSynthesisResult;
  project?: ProjectState;
  bgmOnly?: boolean;
  onDuckingChange?: (isDucked: boolean, gainLevel: number) => void;
  onStop?: () => void;
}

export interface TimelinePlaybackOptions {
  endMs?: number;
  muted?: boolean;
}

function resolveProjectTotalDurationMs(project: ProjectState): number {
  if (project.shots.length > 0) {
    return Math.max(1000, project.shots[project.shots.length - 1].timelineEndMs);
  }
  return Math.max(
    1000,
    project.scenes.reduce((sum, s) => sum + Math.max(500, s.durationMs), 0),
  );
}

function resolveProjectVoiceWavBytes(project: ProjectState): Uint8Array | undefined {
  const b64 = project.voiceResult?.audioBase64;
  if (!b64 || b64.length === 0) return undefined;

  let masterBytes: Uint8Array;
  try {
    masterBytes = base64ToBytes(b64);
  } catch {
    return undefined;
  }

  if (!project.enableAbHooks) {
    return masterBytes;
  }

  const hookTiming = project.voiceResult?.hookVariantTimings?.[project.activeHookId];
  if (!hookTiming?.audioBase64) {
    return masterBytes;
  }

  const hookScene =
    project.scenes.find((s) => s.beatRole === "hook") ?? project.scenes[0];
  const hookSceneTiming = hookScene
    ? project.voiceResult?.sceneTimings.find((t) => t.sceneId === hookScene.id)
    : undefined;

  if (!hookSceneTiming) {
    return masterBytes;
  }

  try {
    const hookBytes = base64ToBytes(hookTiming.audioBase64);
    const totalMs = project.voiceResult?.totalDurationMs ?? 0;
    const parts: Uint8Array[] = [];
    if (hookSceneTiming.startMs > 20) {
      parts.push(sliceWavSegment(masterBytes, 0, hookSceneTiming.startMs));
    }
    parts.push(hookBytes);
    if (totalMs > hookSceneTiming.endMs + 20) {
      parts.push(sliceWavSegment(masterBytes, hookSceneTiming.endMs, totalMs));
    }
    return concatWavSegments(parts);
  } catch {
    return masterBytes;
  }
}

function computeTimelineAudioSignature(
  project: ProjectState,
  totalDurationMs: number,
): string {
  const sceneHash = project.scenes
    .map((s) => `${s.id}:${s.blockType}:${Math.round(s.durationMs)}`)
    .join(",");
  const shotHash = project.shots
    .map((sh) => `${sh.sceneId}:${Math.round(sh.timelineStartMs)}-${Math.round(sh.timelineEndMs)}`)
    .join(",");

  return [
    project.bgmTrackId,
    project.customBgmTrack?.id ?? "",
    project.customBgmTrack?.urlOrPath ?? "",
    project.bgmVolume.toFixed(3),
    project.soundFxPreset ?? "subtle",
    project.lookId,
    project.voiceResult?.cacheKey ?? "",
    project.enableAbHooks ? project.activeHookId : "master",
    Math.round(totalDurationMs),
    sceneHash,
    shotHash,
  ].join("|");
}

function pcmChannelsToAudioBuffer(
  ctx: AudioContext,
  channels: Float32Array[],
  sampleRateHz: number,
): AudioBuffer {
  const left = channels[0] ?? new Float32Array(1);
  const right = channels[1] ?? left;
  const frameCount = Math.max(1, Math.min(left.length, right.length));
  const buffer = ctx.createBuffer(2, frameCount, sampleRateHz);
  buffer.copyToChannel(new Float32Array(left.subarray(0, frameCount)), 0);
  buffer.copyToChannel(new Float32Array(right.subarray(0, frameCount)), 1);
  return buffer;
}

/**
 * Browser Web Audio API studio mixer backed by the real multi-instrument BGM,
 * sidechain auto-ducking, and frame-locked micro-SFX DSP engine (`@revs/web-media`).
 * Gracefully no-ops in headless Node/Vitest environments without `AudioContext`.
 */
export class WebAudioMixer {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();

  // Live CinemaStage timeline playback state
  private timelineSource: AudioBufferSourceNode | null = null;
  private timelineGain: GainNode | null = null;
  private timelineRequestId = 0;
  private timelineMuted = false;

  // AudioConsole audition state
  private auditionSource: AudioBufferSourceNode | null = null;
  private auditionGain: GainNode | null = null;
  private auditionRequestId = 0;
  private duckTimer: ReturnType<typeof setInterval> | null = null;
  private autoStopTimer: ReturnType<typeof setTimeout> | null = null;
  private isPlaying = false;
  private bgmBaseVolume = 0.24;
  private startedAtMs = 0;
  private onDuckingChange?: (isDucked: boolean, gainLevel: number) => void;
  private onStop?: () => void;

  get active(): boolean {
    return this.isPlaying;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private cacheBuffer(key: string, buffer: AudioBuffer): void {
    if (this.bufferCache.has(key)) {
      this.bufferCache.delete(key);
    }
    this.bufferCache.set(key, buffer);
    if (this.bufferCache.size > MAX_CACHED_BUFFERS) {
      const oldestKey = this.bufferCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.bufferCache.delete(oldestKey);
      }
    }
  }

  private async getOrRenderTimelineBuffer(
    ctx: AudioContext,
    project: ProjectState,
    totalDurationMs: number,
  ): Promise<AudioBuffer> {
    const cacheKey = computeTimelineAudioSignature(project, totalDurationMs);
    const cached = this.bufferCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const effectiveScenes =
      project.enableAbHooks && project.hookVariants.length > 0
        ? applyHookVariantToScenes(project.scenes, project.hookVariants, project.activeHookId)
        : project.scenes;

    const bgmTrack = project.customBgmTrack ?? getBgmTrackById(project.bgmTrackId);
    const voiceWavBytes = resolveProjectVoiceWavBytes(project);
    const soundFxEvents = deriveProjectSoundFxEvents(
      { ...project, scenes: effectiveScenes },
      project.soundFxPreset ?? "subtle",
    );

    const channels = await renderMasteredAudioPcm({
      voiceWavBytes,
      bgmTrack,
      bgmVolume: project.bgmVolume,
      totalDurationMs,
      sampleRateHz: PREVIEW_SAMPLE_RATE,
      soundFxEvents,
    });

    const buffer = pcmChannelsToAudioBuffer(ctx, channels, PREVIEW_SAMPLE_RATE);
    this.cacheBuffer(cacheKey, buffer);
    return buffer;
  }

  setBgmVolume(volume: number): void {
    this.bgmBaseVolume = Math.max(0, Math.min(1, volume));
  }

  setMuted(muted: boolean): void {
    this.timelineMuted = muted;
    if (this.timelineGain && this.ctx) {
      try {
        this.timelineGain.gain.setTargetAtTime(
          muted ? 0 : 1,
          this.ctx.currentTime,
          0.02,
        );
      } catch {
        this.timelineGain.gain.value = muted ? 0 : 1;
      }
    }
  }

  /**
   * Plays a warm spoken voice sample via browser `speechSynthesis` (in `id-ID` or `en-US`),
   * falling back cleanly to a single soft Rhodes chord when `speechSynthesis` is absent.
   */
  playVoiceSampleTone(voiceName: string, locale: LocaleId = "en-US"): void {
    if (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof SpeechSynthesisUtterance !== "undefined"
    ) {
      try {
        const synth = window.speechSynthesis;
        synth.cancel();
        const text =
          locale === "id-ID"
            ? "Selamat datang di Villa Lumina Ubud, hunian modern dengan kolam infinity menghadap lembah hijau."
            : "Welcome to Villa Lumina Ubud, an architectural sanctuary with a private infinity pool overlooking the valley.";
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = locale;
        utterance.rate = 1.0;

        const seed = voiceName.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
        utterance.pitch = 0.94 + ((seed % 5) * 0.03);

        const voices = synth.getVoices();
        if (voices.length > 0) {
          const langPrefix = locale.toLowerCase().slice(0, 2);
          const matching = voices.filter((v) =>
            v.lang.toLowerCase().startsWith(langPrefix),
          );
          if (matching.length > 0) {
            utterance.voice = matching[seed % matching.length];
          }
        }
        synth.speak(utterance);
        return;
      } catch {
        // Fall through cleanly to soft Rhodes chord fallback
      }
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    void renderMasteredAudioPcm({
      bgmTrack: getBgmTrackById("luxury-calm-01"),
      bgmVolume: 0.45,
      totalDurationMs: 1100,
      sampleRateHz: PREVIEW_SAMPLE_RATE,
    })
      .then((channels) => {
        if (!this.ctx) return;
        const buf = pcmChannelsToAudioBuffer(this.ctx, channels, PREVIEW_SAMPLE_RATE);
        const src = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();
        const now = this.ctx.currentTime;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.65, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
        src.buffer = buf;
        src.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(now);
      })
      .catch(() => undefined);
  }

  /**
   * Starts frame-accurate stereo playback of the full mastered timeline mix
   * (Voiceover + Multi-Instrument BGM with auto-ducking + Cinematic SFX)
   * synchronized with CinemaStage's playhead.
   */
  async startTimelinePlayback(
    project: ProjectState,
    startMs: number,
    options?: TimelinePlaybackOptions,
  ): Promise<void> {
    if (this.isPlaying) {
      this.stop();
    }
    this.stopTimelinePlayback();

    const ctx = this.ensureContext();
    if (!ctx) return;

    const requestId = ++this.timelineRequestId;
    this.timelineMuted = Boolean(options?.muted);

    const totalDurationMs = resolveProjectTotalDurationMs(project);
    let buffer: AudioBuffer;
    try {
      buffer = await this.getOrRenderTimelineBuffer(ctx, project, totalDurationMs);
    } catch {
      return;
    }

    // Abort cleanly if stopped or superseded while synthesizing
    if (this.timelineRequestId !== requestId || !this.ctx) {
      return;
    }

    const offsetSec = Math.max(0, startMs / 1000);
    if (offsetSec >= buffer.duration - 0.02) {
      return;
    }

    const remainingSec = Math.max(0.02, buffer.duration - offsetSec);
    const durationSec =
      options?.endMs !== undefined && options.endMs > startMs
        ? Math.min(remainingSec, (options.endMs - startMs) / 1000)
        : undefined;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(this.timelineMuted ? 0 : 1, this.ctx.currentTime);
    gain.connect(this.ctx.destination);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.onended = () => {
      if (this.timelineSource === source) {
        try {
          source.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        this.timelineSource = null;
      }
      if (this.timelineGain === gain) {
        try {
          gain.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        this.timelineGain = null;
      }
    };

    this.timelineGain = gain;
    this.timelineSource = source;

    try {
      if (durationSec !== undefined && durationSec > 0) {
        source.start(0, offsetSec, durationSec);
      } else {
        source.start(0, offsetSec);
      }
    } catch {
      this.stopTimelinePlayback();
    }
  }

  /**
   * Stops and disconnects any active CinemaStage timeline playback cleanly.
   */
  stopTimelinePlayback(): void {
    this.timelineRequestId += 1;
    if (this.timelineSource) {
      this.timelineSource.onended = null;
      try {
        this.timelineSource.stop();
      } catch {
        // Ignore if already stopped
      }
      try {
        this.timelineSource.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.timelineSource = null;
    }
    if (this.timelineGain) {
      try {
        this.timelineGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.timelineGain = null;
    }
  }

  /**
   * Auditions either a single BGM track (`bgmOnly: true`) or the full mastered
   * Voiceover + Multi-Instrument BGM + SFX mix in AudioConsole.
   */
  async startAudition(options: AudioAuditionOptions): Promise<boolean> {
    this.stopTimelinePlayback();
    this.stop();

    const ctx = this.ensureContext();
    if (!ctx) return false;

    const requestId = ++this.auditionRequestId;
    this.isPlaying = true;
    this.bgmBaseVolume = Math.max(0, Math.min(1, options.bgmVolume));
    this.onDuckingChange = options.onDuckingChange;
    this.onStop = options.onStop;

    const track =
      options.customBgmTrack &&
      (options.customBgmTrack.id === options.bgmTrackId || !options.bgmOnly)
        ? options.customBgmTrack
        : getBgmTrackById(options.bgmTrackId);

    const maxAuditionMs = options.bgmOnly
      ? 10_000
      : Math.min(22_000, Math.max(8_000, options.voiceResult?.totalDurationMs ?? 12_000));

    let voiceWavBytes: Uint8Array | undefined;
    if (!options.bgmOnly) {
      if (options.project) {
        voiceWavBytes = resolveProjectVoiceWavBytes(options.project);
      } else if (options.voiceResult?.audioBase64) {
        try {
          voiceWavBytes = base64ToBytes(options.voiceResult.audioBase64);
        } catch {
          voiceWavBytes = undefined;
        }
      }
    }

    const soundFxEvents =
      !options.bgmOnly && options.project
        ? deriveProjectSoundFxEvents(
            options.project,
            options.soundFxPreset ?? options.project.soundFxPreset ?? "subtle",
          ).filter((ev) => ev.timeMs < maxAuditionMs)
        : [];

    let channels: Float32Array[];
    try {
      channels = await renderMasteredAudioPcm({
        voiceWavBytes,
        bgmTrack: track,
        bgmVolume: options.bgmOnly ? Math.max(0.32, this.bgmBaseVolume) : this.bgmBaseVolume,
        totalDurationMs: maxAuditionMs,
        sampleRateHz: PREVIEW_SAMPLE_RATE,
        soundFxEvents,
      });
    } catch {
      if (this.auditionRequestId === requestId) {
        this.stop();
      }
      return false;
    }

    if (!this.isPlaying || this.auditionRequestId !== requestId || !this.ctx) {
      return false;
    }

    const buffer = pcmChannelsToAudioBuffer(this.ctx, channels, PREVIEW_SAMPLE_RATE);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(1, this.ctx.currentTime);
    gain.connect(this.ctx.destination);

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.onended = () => {
      if (this.auditionSource === source) {
        this.stop();
      }
    };

    this.auditionGain = gain;
    this.auditionSource = source;
    this.startedAtMs = performance.now();
    try {
      source.start(0);
    } catch {
      this.stop();
      return false;
    }

    if (!options.bgmOnly) {
      const cues = options.captionCues;
      this.duckTimer = setInterval(() => {
        if (!this.isPlaying) return;
        const elapsedMs = performance.now() - this.startedAtMs;
        const activeCue =
          cues.length > 0
            ? cues.find((c) => elapsedMs >= c.startMs && elapsedMs <= c.endMs)
            : elapsedMs % 4000 < 2400
              ? {
                  id: "sim",
                  sceneId: "sim",
                  text: "VO",
                  startMs: 0,
                  endMs: 2400,
                  timingMode: "estimated" as const,
                }
              : undefined;

        const isDucked = Boolean(activeCue);
        const level = isDucked ? this.bgmBaseVolume * 0.24 : this.bgmBaseVolume;
        this.onDuckingChange?.(isDucked, level);
      }, 120);
    }

    this.autoStopTimer = setTimeout(() => {
      this.stop();
    }, maxAuditionMs + 150);

    return true;
  }

  stop(): void {
    const wasPlaying = this.isPlaying;
    this.isPlaying = false;
    this.auditionRequestId += 1;

    if (this.duckTimer) {
      clearInterval(this.duckTimer);
      this.duckTimer = null;
    }
    if (this.autoStopTimer) {
      clearTimeout(this.autoStopTimer);
      this.autoStopTimer = null;
    }
    if (this.auditionSource) {
      this.auditionSource.onended = null;
      try {
        this.auditionSource.stop();
      } catch {
        // Ignore if already stopped
      }
      try {
        this.auditionSource.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.auditionSource = null;
    }
    if (this.auditionGain) {
      try {
        this.auditionGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.auditionGain = null;
    }

    this.onDuckingChange?.(false, this.bgmBaseVolume);
    if (wasPlaying) {
      this.onStop?.();
    }
  }
}

export const studioAudioMixer = new WebAudioMixer();
