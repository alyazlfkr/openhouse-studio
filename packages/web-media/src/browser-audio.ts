import {
  STANDARD_WAV_SAMPLE_RATE,
  alignAudioToScenesAndWords,
  base64ToBytes,
  bytesToBase64,
  decodeWavPcm16,
  downmixToMonoPcm16,
  encodePcm16Wav,
  isWavBuffer,
  normalizeWavToStandard48kMono,
  resampleMonoPcm16,
} from "@revs/ai-providers";
import {
  BgmTrackSchema,
  VoiceSynthesisResultSchema,
  type BgmMood,
  type BgmTrack,
  type HookVariant,
  type Scene,
  type VoiceSynthesisResult,
} from "@revs/shared-types";
import { hashBlobSha256 } from "./sha256.ts";
import { mixSoundFxIntoStereo, type SoundFxEvent } from "./sound-design.ts";

const TWO_PI = Math.PI * 2;
const MAX_MASTERED_DURATION_MS = 600_000;
const SIN_LUT_SIZE = 4096;
const SIN_LUT_MASK = SIN_LUT_SIZE - 1;
const SIN_LUT = new Float32Array(SIN_LUT_SIZE);
for (let i = 0; i < SIN_LUT_SIZE; i += 1) {
  SIN_LUT[i] = Math.sin((i / SIN_LUT_SIZE) * TWO_PI);
}

function fastSin(phaseCycles: number): number {
  const scaled = phaseCycles * SIN_LUT_SIZE;
  const idx = Math.floor(scaled) & SIN_LUT_MASK;
  return SIN_LUT[idx];
}

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildBeatGrid(bpm: number, durationMs: number): number[] {
  const beatMs = 60_000 / bpm;
  const beats: number[] = [];
  for (let t = 0; t < durationMs; t += beatMs) {
    beats.push(Math.round(t));
  }
  return beats;
}

/**
 * Built-in CC0 multi-instrument procedural BGM catalog for 100% offline/client-side
 * browser playback & export.
 */
export const BUILTIN_BGM_TRACKS: readonly BgmTrack[] = [
  {
    id: "luxury-calm-01",
    title: "Atelier Glass — Warm FM Rhodes & Strings (CC0)",
    mood: "luxury-calm",
    bpm: 84,
    durationMs: 32_000,
    urlOrPath: "procedural://luxury-calm-01",
    beatTimestampsMs: buildBeatGrid(84, 32_000),
    license: "CC0",
  },
  {
    id: "modern-upbeat-01",
    title: "City Skyline — Studio Rhodes Groove (CC0)",
    mood: "modern-upbeat",
    bpm: 108,
    durationMs: 32_000,
    urlOrPath: "procedural://modern-upbeat-01",
    beatTimestampsMs: buildBeatGrid(108, 32_000),
    license: "CC0",
  },
  {
    id: "warm-acoustic-01",
    title: "Sunday Courtyard — Nylon Acoustic & Bass (CC0)",
    mood: "warm-acoustic",
    bpm: 94,
    durationMs: 32_000,
    urlOrPath: "procedural://warm-acoustic-01",
    beatTimestampsMs: buildBeatGrid(94, 32_000),
    license: "CC0",
  },
  {
    id: "promo-drive-01",
    title: "Flash Launch — Energetic Studio Pulse (CC0)",
    mood: "promo-drive",
    bpm: 122,
    durationMs: 32_000,
    urlOrPath: "procedural://promo-drive-01",
    beatTimestampsMs: buildBeatGrid(122, 32_000),
    license: "CC0",
  },
] as const;

export function getBuiltinBgmTrack(trackId?: string): BgmTrack {
  return BUILTIN_BGM_TRACKS.find((t) => t.id === trackId) ?? BUILTIN_BGM_TRACKS[0];
}

function getBrowserAudioContextCtor(): (new () => AudioContext) | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function getBrowserOfflineAudioContextCtor():
  | (new (numberOfChannels: number, length: number, sampleRate: number) => OfflineAudioContext)
  | null {
  const g = globalThis as unknown as {
    OfflineAudioContext?: new (
      numberOfChannels: number,
      length: number,
      sampleRate: number,
    ) => OfflineAudioContext;
    webkitOfflineAudioContext?: new (
      numberOfChannels: number,
      length: number,
      sampleRate: number,
    ) => OfflineAudioContext;
  };
  return g.OfflineAudioContext ?? g.webkitOfflineAudioContext ?? null;
}

/**
 * Decodes WAV or compressed audio bytes (MP3, AAC/M4A, OGG, WebM) into a standard
 * 48kHz mono 16-bit PCM WAV buffer.
 * - WAV inputs take a pure-TS fast path (works identically in Node and browsers).
 * - Compressed inputs decode via `OfflineAudioContext` / `AudioContext` `decodeAudioData`.
 */
export async function decodeCompressedAudioToWav(audioBytes: Uint8Array): Promise<Uint8Array> {
  let wavDecodeError: unknown = null;
  if (isWavBuffer(audioBytes)) {
    try {
      return normalizeWavToStandard48kMono(audioBytes);
    } catch (err) {
      // 24-bit PCM, 32-bit IEEE float, and WAVE_FORMAT_EXTENSIBLE WAVs fall through to decodeAudioData
      wavDecodeError = err;
    }
  }

  const arrayBuffer = audioBytes.buffer.slice(
    audioBytes.byteOffset,
    audioBytes.byteOffset + audioBytes.byteLength,
  ) as ArrayBuffer;

  const OfflineCtxCtor = getBrowserOfflineAudioContextCtor();
  if (OfflineCtxCtor) {
    const offlineCtx = new OfflineCtxCtor(1, 1, STANDARD_WAV_SAMPLE_RATE);
    const decoded = await offlineCtx.decodeAudioData(arrayBuffer);
    if (decoded.length === 0 || !Number.isFinite(decoded.sampleRate) || decoded.sampleRate <= 0) {
      return encodePcm16Wav(new Int16Array(0), STANDARD_WAV_SAMPLE_RATE, 1);
    }
    const monoFloat = mixAudioBufferToMonoFloat(decoded);
    const monoPcm16 = float32ToInt16(monoFloat);
    const resampled = resampleMonoPcm16(
      monoPcm16,
      decoded.sampleRate,
      STANDARD_WAV_SAMPLE_RATE,
    );
    return encodePcm16Wav(resampled, STANDARD_WAV_SAMPLE_RATE, 1);
  }

  const AudioCtxCtor = getBrowserAudioContextCtor();
  if (!AudioCtxCtor) {
    if (wavDecodeError instanceof Error) {
      throw new Error(
        `${wavDecodeError.message} (AudioContext is unavailable in this environment for fallback decoding.)`,
      );
    }
    throw new Error(
      "AudioContext is unavailable in this environment to decode non-WAV audio files.",
    );
  }
  const audioCtx = new AudioCtxCtor();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    if (decoded.length === 0 || !Number.isFinite(decoded.sampleRate) || decoded.sampleRate <= 0) {
      return encodePcm16Wav(new Int16Array(0), STANDARD_WAV_SAMPLE_RATE, 1);
    }
    const monoFloat = mixAudioBufferToMonoFloat(decoded);
    const monoPcm16 = float32ToInt16(monoFloat);
    const resampled = resampleMonoPcm16(
      monoPcm16,
      decoded.sampleRate,
      STANDARD_WAV_SAMPLE_RATE,
    );
    return encodePcm16Wav(resampled, STANDARD_WAV_SAMPLE_RATE, 1);
  } finally {
    await audioCtx.close().catch(() => undefined);
  }
}

function float32ToInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const raw = Number.isFinite(samples[i]) ? samples[i] : 0;
    const clamped = Math.max(-1, Math.min(1, raw));
    out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return out;
}

function mixAudioBufferToMonoFloat(buffer: AudioBuffer): Float32Array {
  const length = buffer.length;
  const channels = Math.max(1, buffer.numberOfChannels);
  if (channels === 1) {
    return new Float32Array(buffer.getChannelData(0));
  }
  const mono = new Float32Array(length);
  const scale = 1 / channels;
  for (let ch = 0; ch < channels; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      mono[i] += data[i] * scale;
    }
  }
  return mono;
}

/**
 * Decodes an uploaded voice file (`.ogg`, `.m4a`, `.mp3`, `.wav`, or browser mic recording)
 * via browser `AudioContext.decodeAudioData` (with direct pure-TS WAV decoding fallback),
 * resamples to 48kHz mono 16-bit PCM WAV, and aligns to `scenes` (and optional `hookVariants`).
 */
export async function decodeUploadedVoiceFile(
  file: Blob,
  scenes: Scene[],
  hookVariants?: HookVariant[],
): Promise<VoiceSynthesisResult> {
  if (scenes.length === 0) {
    throw new Error("decodeUploadedVoiceFile requires at least one scene");
  }

  const [cacheKey, rawArrayBuffer] = await Promise.all([
    hashBlobSha256(file),
    file.arrayBuffer(),
  ]);
  const rawBytes = new Uint8Array(rawArrayBuffer);
  const wav48k = await decodeCompressedAudioToWav(rawBytes);

  const aligned = alignAudioToScenesAndWords({
    wavBuffer: wav48k,
    scenes,
    hookVariants: hookVariants && hookVariants.length > 0 ? hookVariants : undefined,
  });

  return VoiceSynthesisResultSchema.parse({
    cacheKey,
    modelUsed: "uploaded-voice",
    audioFormat: "wav",
    sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
    totalDurationMs: aligned.totalDurationMs,
    audioBase64: bytesToBase64(wav48k),
    sceneTimings: aligned.sceneTimings,
    ...(aligned.hookVariantTimings ? { hookVariantTimings: aligned.hookVariantTimings } : {}),
    captionCues: aligned.captionCues,
    timingMode: aligned.timingMode,
  });
}

/**
 * Pure-TS browser auto-BPM & beat grid detector using 50-240Hz low-band onset flux,
 * autocorrelation over [74..148] BPM, and optimal phase offset alignment.
 */
export function detectBeatsFromPcm(
  monoSamples: Float32Array,
  sampleRateHz: number,
): { bpm: number; beatTimestampsMs: number[] } {
  if (monoSamples.length === 0 || sampleRateHz <= 0) {
    return { bpm: 100, beatTimestampsMs: [] };
  }

  const totalDurationMs = (monoSamples.length / sampleRateHz) * 1000;
  const hopSamples = Math.max(1, Math.round(sampleRateHz * 0.02)); // 20ms hop
  const hopSec = hopSamples / sampleRateHz;
  const numFrames = Math.floor(monoSamples.length / hopSamples);

  if (numFrames < 8) {
    const fallbackBpm = 100;
    return {
      bpm: fallbackBpm,
      beatTimestampsMs: buildBeatGrid(fallbackBpm, totalDurationMs),
    };
  }

  // 1-pole highpass (50Hz) + 1-pole lowpass (240Hz) for kick/low-end transient focus
  const hpAlpha = Math.exp((-TWO_PI * 50) / sampleRateHz);
  const lpAlpha = 1 - Math.exp((-TWO_PI * 240) / sampleRateHz);

  const energy = new Float32Array(numFrames);
  let prevIn = 0;
  let hpOut = 0;
  let lpOut = 0;

  for (let frame = 0; frame < numFrames; frame += 1) {
    const start = frame * hopSamples;
    const end = Math.min(monoSamples.length, start + hopSamples);
    let sumSq = 0;
    for (let i = start; i < end; i += 1) {
      const x = monoSamples[i];
      hpOut = hpAlpha * (hpOut + x - prevIn);
      prevIn = x;
      lpOut += lpAlpha * (hpOut - lpOut);
      sumSq += lpOut * lpOut;
    }
    energy[frame] = Math.sqrt(sumSq / Math.max(1, end - start));
  }

  // Half-wave rectified onset flux (retain frame 0 energy so an onset at t=0 registers)
  const flux = new Float32Array(numFrames);
  let maxFlux = 0;
  flux[0] = energy[0];
  maxFlux = flux[0];
  for (let f = 1; f < numFrames; f += 1) {
    const diff = energy[f] - energy[f - 1];
    flux[f] = diff > 0 ? diff : 0;
    if (flux[f] > maxFlux) maxFlux = flux[f];
  }

  if (maxFlux < 1e-6) {
    const fallbackBpm = 100;
    return {
      bpm: fallbackBpm,
      beatTimestampsMs: buildBeatGrid(fallbackBpm, totalDurationMs),
    };
  }

  // Normalize flux and softly trim low background noise
  const invMax = 1 / maxFlux;
  for (let f = 0; f < numFrames; f += 1) {
    const norm = flux[f] * invMax;
    flux[f] = norm > 0.04 ? norm : 0;
  }

  const evalAutocorr = (lagF: number): number => {
    const lagInt = Math.floor(lagF);
    const frac = lagF - lagInt;
    const limit = numFrames - lagInt - 1;
    if (limit <= 2) return 0;
    let sum = 0;
    for (let i = 0; i < limit; i += 1) {
      const delayed = flux[i + lagInt] * (1 - frac) + flux[i + lagInt + 1] * frac;
      sum += flux[i] * delayed;
    }
    return sum / limit;
  };

  let bestBpm = 100;
  let bestScore = -1;

  for (let candidateBpm = 74; candidateBpm <= 148; candidateBpm += 1) {
    const lagF = 60 / (candidateBpm * hopSec);
    const primary = evalAutocorr(lagF);
    const doubleLag = lagF * 2;
    const harmonic = doubleLag < numFrames - 2 ? evalAutocorr(doubleLag) : 0;

    // Very subtle perceptual tempo prior around 110 BPM to break exact ties
    const prior = 1 - 0.04 * Math.pow((candidateBpm - 110) / 40, 2);
    const score = (primary + 0.35 * harmonic) * prior;

    if (score > bestScore) {
      bestScore = score;
      bestBpm = candidateBpm;
    }
  }

  // Find optimal beat phase offset at 0.5-frame (10ms) resolution
  const periodFrames = 60 / (bestBpm * hopSec);
  let bestOffset = 0;
  let bestPhaseScore = -1;

  for (let offset = 0; offset < periodFrames; offset += 0.5) {
    let phaseScore = 0;
    let count = 0;
    for (let pos = offset; pos < numFrames; pos += periodFrames) {
      const idx = Math.round(pos);
      if (idx >= 0 && idx < numFrames) {
        const leftNeighbor = idx > 0 ? flux[idx - 1] * 0.35 : 0;
        const rightNeighbor = idx + 1 < numFrames ? flux[idx + 1] * 0.35 : 0;
        phaseScore += flux[idx] + leftNeighbor + rightNeighbor;
        count += 1;
      }
    }
    if (count > 0) {
      const avg = phaseScore / count;
      if (avg > bestPhaseScore) {
        bestPhaseScore = avg;
        bestOffset = offset;
      }
    }
  }

  const periodMs = 60_000 / bestBpm;
  const firstBeatMs = bestOffset * hopSec * 1000;
  const beatTimestampsMs: number[] = [];

  for (let t = firstBeatMs; t < totalDurationMs; t += periodMs) {
    const rounded = Math.max(0, Math.round(t));
    if (
      beatTimestampsMs.length === 0 ||
      rounded > beatTimestampsMs[beatTimestampsMs.length - 1]
    ) {
      beatTimestampsMs.push(rounded);
    }
  }

  if (beatTimestampsMs.length === 0) {
    beatTimestampsMs.push(0);
  }

  return {
    bpm: bestBpm,
    beatTimestampsMs,
  };
}

function deriveTrackTitle(fileName?: string): string {
  if (!fileName) return "Custom Music Track";
  const base = fileName.replace(/^.*[/\\]/, "").replace(/\.[^.]+$/, "");
  const cleaned = base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : "Custom Music Track";
}

function inferMoodFromBpm(bpm: number): BgmMood {
  if (bpm < 92) return "luxury-calm";
  if (bpm < 104) return "warm-acoustic";
  if (bpm < 118) return "modern-upbeat";
  return "promo-drive";
}

/**
 * Decodes a user-uploaded custom BGM file (WAV via pure-TS decoder, MP3/M4A/OGG via
 * browser `AudioContext.decodeAudioData`), automatically extracts tempo & beat timestamps,
 * and returns a validated `BgmTrack` ready for beat-sync editing and mastered export.
 */
export async function decodeUploadedBgmFile(
  file: Blob,
  fileName?: string,
): Promise<BgmTrack> {
  const [hash, rawArrayBuffer] = await Promise.all([
    hashBlobSha256(file),
    file.arrayBuffer(),
  ]);
  const rawBytes = new Uint8Array(rawArrayBuffer);

  let monoFloat: Float32Array | null = null;
  let sampleRateHz: number = STANDARD_WAV_SAMPLE_RATE;
  let durationMs = 100;
  let wavDecodeError: unknown = null;

  if (isWavBuffer(rawBytes)) {
    try {
      const decoded = decodeWavPcm16(rawBytes);
      if (decoded.channels > 0 && Number.isFinite(decoded.sampleRateHz) && decoded.sampleRateHz > 0) {
        const mono16 = downmixToMonoPcm16(decoded.samples, decoded.channels);
        monoFloat = new Float32Array(mono16.length);
        for (let i = 0; i < mono16.length; i += 1) {
          monoFloat[i] = mono16[i] / 32768;
        }
        sampleRateHz = decoded.sampleRateHz;
        durationMs =
          mono16.length > 0
            ? Math.max(100, Math.round((mono16.length / sampleRateHz) * 1000))
            : 100;
      } else {
        monoFloat = new Float32Array(0);
        sampleRateHz = STANDARD_WAV_SAMPLE_RATE;
        durationMs = 100;
      }
    } catch (err) {
      // 24-bit PCM / 32-bit IEEE float / extensible WAVs fall through to browser decodeAudioData
      wavDecodeError = err;
    }
  }

  if (monoFloat === null) {
    const OfflineCtxCtor = getBrowserOfflineAudioContextCtor();
    const AudioCtxCtor = getBrowserAudioContextCtor();
    if (OfflineCtxCtor) {
      const offlineCtx = new OfflineCtxCtor(1, 1, STANDARD_WAV_SAMPLE_RATE);
      const decoded = await offlineCtx.decodeAudioData(rawArrayBuffer.slice(0));
      monoFloat = decoded.length > 0 ? mixAudioBufferToMonoFloat(decoded) : new Float32Array(0);
      sampleRateHz =
        Number.isFinite(decoded.sampleRate) && decoded.sampleRate > 0
          ? decoded.sampleRate
          : STANDARD_WAV_SAMPLE_RATE;
      durationMs =
        decoded.length > 0 && Number.isFinite(decoded.duration)
          ? Math.max(100, Math.round(decoded.duration * 1000))
          : 100;
    } else if (AudioCtxCtor) {
      const audioCtx = new AudioCtxCtor();
      try {
        const decoded = await audioCtx.decodeAudioData(rawArrayBuffer.slice(0));
        monoFloat = decoded.length > 0 ? mixAudioBufferToMonoFloat(decoded) : new Float32Array(0);
        sampleRateHz =
          Number.isFinite(decoded.sampleRate) && decoded.sampleRate > 0
            ? decoded.sampleRate
            : STANDARD_WAV_SAMPLE_RATE;
        durationMs =
          decoded.length > 0 && Number.isFinite(decoded.duration)
            ? Math.max(100, Math.round(decoded.duration * 1000))
            : 100;
      } finally {
        await audioCtx.close().catch(() => undefined);
      }
    } else if (wavDecodeError instanceof Error) {
      throw new Error(
        `${wavDecodeError.message} (AudioContext is unavailable in this environment for fallback decoding.)`,
      );
    } else {
      throw new Error(
        "AudioContext is unavailable in this environment to decode non-WAV BGM files.",
      );
    }
  }

  const { bpm, beatTimestampsMs } = detectBeatsFromPcm(monoFloat, sampleRateHz);

  let urlOrPath: string;
  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    urlOrPath = URL.createObjectURL(file);
  } else {
    const mime =
      file.type && file.type.length > 0
        ? file.type
        : isWavBuffer(rawBytes)
          ? "audio/wav"
          : "audio/mpeg";
    urlOrPath = `data:${mime};base64,${bytesToBase64(rawBytes)}`;
  }

  return BgmTrackSchema.parse({
    id: `custom-bgm-${hash.slice(0, 12)}`,
    title: deriveTrackTitle(fileName),
    mood: inferMoodFromBpm(bpm),
    bpm,
    durationMs,
    urlOrPath,
    beatTimestampsMs,
    license: "user-upload",
  });
}

// -----------------------------------------------------------------------------
// Multi-Instrument Studio BGM Synthesizer + Stereo Room Reverb
// -----------------------------------------------------------------------------

interface ChordVoicing {
  rootHz: number;
  fifthHz: number;
  notesHz: readonly number[];
  pluckHz: readonly number[];
}

const STUDIO_CHORD_PROGRESSIONS: Record<BgmMood, readonly ChordVoicing[]> = {
  "luxury-calm": [
    {
      rootHz: 110.0, // A2
      fifthHz: 164.81, // E3
      notesHz: [220.0, 261.63, 329.63, 392.0, 493.88], // Am9
      pluckHz: [523.25, 659.25, 783.99, 987.77],
    },
    {
      rootHz: 87.31, // F2
      fifthHz: 130.81, // C3
      notesHz: [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
      pluckHz: [523.25, 659.25, 783.99, 880.0],
    },
    {
      rootHz: 98.0, // G2
      fifthHz: 146.83, // D3
      notesHz: [196.0, 246.94, 293.66, 392.0, 440.0], // G6/9
      pluckHz: [587.33, 659.25, 783.99, 880.0],
    },
    {
      rootHz: 82.41, // E2
      fifthHz: 123.47, // B2
      notesHz: [164.81, 196.0, 246.94, 329.63, 392.0], // Em7
      pluckHz: [493.88, 587.33, 659.25, 783.99],
    },
  ],
  "modern-upbeat": [
    {
      rootHz: 130.81, // C3
      fifthHz: 196.0, // G3
      notesHz: [261.63, 329.63, 392.0, 493.88], // Cmaj7
      pluckHz: [523.25, 659.25, 783.99, 987.77],
    },
    {
      rootHz: 110.0, // A2
      fifthHz: 164.81, // E3
      notesHz: [220.0, 261.63, 329.63, 392.0], // Am7
      pluckHz: [523.25, 659.25, 783.99, 880.0],
    },
    {
      rootHz: 87.31, // F2
      fifthHz: 130.81, // C3
      notesHz: [174.61, 220.0, 261.63, 329.63], // Fmaj7
      pluckHz: [523.25, 659.25, 698.46, 880.0],
    },
    {
      rootHz: 98.0, // G2
      fifthHz: 146.83, // D3
      notesHz: [196.0, 246.94, 293.66, 392.0], // G6
      pluckHz: [587.33, 783.99, 880.0, 987.77],
    },
  ],
  "warm-acoustic": [
    {
      rootHz: 98.0, // G2
      fifthHz: 146.83, // D3
      notesHz: [196.0, 246.94, 293.66, 392.0], // G
      pluckHz: [293.66, 392.0, 493.88, 587.33],
    },
    {
      rootHz: 73.42, // D2
      fifthHz: 110.0, // A2
      notesHz: [146.83, 220.0, 293.66, 369.99], // D
      pluckHz: [293.66, 369.99, 440.0, 587.33],
    },
    {
      rootHz: 82.41, // E2
      fifthHz: 123.47, // B2
      notesHz: [164.81, 246.94, 329.63, 392.0], // Em7
      pluckHz: [329.63, 392.0, 493.88, 659.25],
    },
    {
      rootHz: 65.41, // C2
      fifthHz: 98.0, // G2
      notesHz: [130.81, 196.0, 261.63, 329.63], // Cadd9
      pluckHz: [261.63, 329.63, 392.0, 523.25],
    },
  ],
  "promo-drive": [
    {
      rootHz: 146.83, // D3
      fifthHz: 110.0, // A2
      notesHz: [293.66, 349.23, 440.0, 523.25], // Dm7
      pluckHz: [587.33, 698.46, 880.0, 1046.5],
    },
    {
      rootHz: 116.54, // Bb2
      fifthHz: 174.61, // F3
      notesHz: [233.08, 293.66, 349.23, 440.0], // Bbmaj7
      pluckHz: [466.16, 587.33, 698.46, 880.0],
    },
    {
      rootHz: 130.81, // C3
      fifthHz: 196.0, // G3
      notesHz: [261.63, 329.63, 392.0, 523.25], // C
      pluckHz: [523.25, 659.25, 783.99, 1046.5],
    },
    {
      rootHz: 110.0, // A2
      fifthHz: 164.81, // E3
      notesHz: [220.0, 261.63, 329.63, 440.0], // Am7
      pluckHz: [440.0, 523.25, 659.25, 880.0],
    },
  ],
};

function stampMonoKernel(
  left: Float32Array,
  right: Float32Array,
  kernel: Float32Array,
  startSample: number,
  gainL: number,
  gainR: number,
): void {
  if (startSample >= left.length) return;
  const startIdx = startSample < 0 ? -startSample : 0;
  const endIdx = Math.min(kernel.length, left.length - startSample);
  for (let i = startIdx; i < endIdx; i += 1) {
    const s = kernel[i];
    const outIdx = startSample + i;
    left[outIdx] += s * gainL;
    right[outIdx] += s * gainR;
  }
}

function stampStereoKernel(
  left: Float32Array,
  right: Float32Array,
  kL: Float32Array,
  kR: Float32Array,
  startSample: number,
  gain: number,
): void {
  if (startSample >= left.length) return;
  const startIdx = startSample < 0 ? -startSample : 0;
  const endIdx = Math.min(kL.length, left.length - startSample);
  for (let i = startIdx; i < endIdx; i += 1) {
    const outIdx = startSample + i;
    left[outIdx] += kL[i] * gain;
    right[outIdx] += kR[i] * gain;
  }
}

/**
 * Voice 1 — Warm 2-Operator FM Rhodes Electric Piano stereo chord kernel.
 * Fast metallic tine decay + warm fundamental sustain + subtle stereo detune/chorus.
 * Synthesized at half-rate (Nyquist >= 12kHz, well above the warm FM Rhodes spectrum)
 * and linearly upsampled for 2x faster studio rendering.
 */
function buildFmRhodesChordKernel(
  notesHz: readonly number[],
  durationSamples: number,
  sampleRateHz: number,
  tineBrightness: number,
  sustainDecayRate: number,
): [Float32Array, Float32Array] {
  const halfLen = (durationSamples >> 1) + 2;
  const hL = new Float32Array(halfLen);
  const hR = new Float32Array(halfLen);
  const lut = SIN_LUT;
  const mask = SIN_LUT_MASK;
  const halfSr = sampleRateHz * 0.5;
  const lutScale = SIN_LUT_SIZE / halfSr;
  const invHalfSr = 1 / halfSr;

  const noteCount = notesHz.length;
  const baseWeight = 1 / Math.max(1, Math.sqrt(noteCount));
  const tineDecayMul = Math.exp(-14.5 * invHalfSr);
  const tineStartLut = tineBrightness * SIN_LUT_SIZE;

  for (let n = 0; n < noteCount; n += 1) {
    const f = notesHz[n];
    const spread = noteCount > 1 ? (n / (noteCount - 1)) * 2 - 1 : 0;
    const detune = 0.0014 + n * 0.00025;
    const stepL = f * (1 - detune * 0.5) * lutScale;
    const stepR = f * (1 + detune * 0.5) * lutScale;
    const stepMod = f * (n >= 2 ? 3.0 : 2.0) * lutScale;
    const panAngle = (spread * 0.42 + 1) * (Math.PI * 0.25);
    const wL = Math.cos(panAngle) * baseWeight;
    const wR = Math.sin(panAngle) * baseWeight;

    // Offset initial phase so (p + fmOffset) is always positive for fast bitwise masking
    let pL = SIN_LUT_SIZE * 4;
    let pR = SIN_LUT_SIZE * 4;
    let pMod = 0;
    let tineEnv = tineStartLut;

    for (let i = 0; i < halfLen; i += 1) {
      const fmOffset = lut[(pMod | 0) & mask] * tineEnv;
      const idxL = ((pL + fmOffset) | 0) & mask;
      const idxR = ((pR + fmOffset) | 0) & mask;
      hL[i] += (lut[idxL] + 0.14 * lut[(idxL << 1) & mask]) * wL;
      hR[i] += (lut[idxR] + 0.14 * lut[(idxR << 1) & mask]) * wR;
      pL += stepL;
      pR += stepR;
      pMod += stepMod;
      tineEnv *= tineDecayMul;
    }
  }

  // Apply chord attack/sustain/release envelope + gentle stereo tremolo in one pass
  const attackHalf = Math.max(1, Math.round(halfSr * 0.008));
  const invAttack = 1 / attackHalf;
  const releaseHalf = Math.min(Math.floor(halfLen * 0.2), Math.round(halfSr * 0.08));
  const invRelease = releaseHalf > 0 ? 1 / releaseHalf : 0;
  const releaseStart = Math.max(0, halfLen - releaseHalf);
  const bodyDecayMul = Math.exp(-sustainDecayRate * invHalfSr);
  const tremStep = 3.1 * lutScale;
  let bodyEnv = 1;
  let pTrem = 0;

  for (let i = 0; i < halfLen; i += 1) {
    let env = bodyEnv;
    if (i < attackHalf) {
      env *= i * invAttack;
    } else if (i > releaseStart && releaseHalf > 0) {
      env *= (halfLen - i) * invRelease;
    }
    const trem = 0.94 + 0.06 * lut[(pTrem | 0) & mask];
    hL[i] *= env * trem;
    hR[i] *= env * (1.88 - trem);
    bodyEnv *= bodyDecayMul;
    pTrem += tremStep;
  }

  const kL = new Float32Array(durationSamples);
  const kR = new Float32Array(durationSamples);
  for (let i = 0; i < durationSamples; i += 1) {
    const h = i >> 1;
    if ((i & 1) === 0) {
      kL[i] = hL[h];
      kR[i] = hR[h];
    } else {
      kL[i] = 0.5 * (hL[h] + hL[h + 1]);
      kR[i] = 0.5 * (hR[h] + hR[h + 1]);
    }
  }

  return [kL, kR];
}

/**
 * Voice 2 — Karplus-Strong physical plucked acoustic/nylon string kernel.
 * Uses deterministic seeded burst + ring-buffer delay line with two-point lowpass damping.
 */
function buildKarplusStrongPluckKernel(
  freqHz: number,
  durationSamples: number,
  sampleRateHz: number,
  damping: number,
  seed: number,
): Float32Array {
  const out = new Float32Array(durationSamples);
  const delayLen = Math.max(8, Math.round(sampleRateHz / Math.max(60, freqHz)));
  const ring = new Float32Array(delayLen);
  const rng = createSeededRng(seed);

  // Warm nylon pluck excitation: filtered deterministic noise + gentle triangle body
  let lp = 0;
  for (let i = 0; i < delayLen; i += 1) {
    const white = rng() * 2 - 1;
    lp += 0.38 * (white - lp);
    const tri = 1 - Math.abs((i / delayLen) * 2 - 1) * 2;
    ring[i] = lp * 0.68 + tri * 0.32;
  }

  // Remove DC offset from initial excitation
  let mean = 0;
  for (let i = 0; i < delayLen; i += 1) mean += ring[i];
  mean /= delayLen;
  for (let i = 0; i < delayLen; i += 1) ring[i] -= mean;

  let ptr = 0;
  const halfDamp = 0.5 * damping;
  const fadeOutSamples = Math.min(Math.floor(durationSamples * 0.18), Math.round(sampleRateHz * 0.06));
  const invFadeOut = fadeOutSamples > 0 ? 1 / fadeOutSamples : 0;
  const fadeStart = durationSamples - fadeOutSamples;

  for (let i = 0; i < durationSamples; i += 1) {
    const prevPtr = ptr === 0 ? delayLen - 1 : ptr - 1;
    const sample = ring[ptr];
    ring[ptr] = (sample + ring[prevPtr]) * halfDamp;
    ptr += 1;
    if (ptr === delayLen) ptr = 0;

    let env = 1;
    if (i < 48) {
      env = i * (1 / 48);
    } else if (i > fadeStart && fadeOutSamples > 0) {
      env = (durationSamples - i) * invFadeOut;
    }
    out[i] = sample * env;
  }

  return out;
}

/**
 * Voice 3A — Warm Lush Stereo Pad Bar Kernel (continuous smooth bed with crossfade).
 * Synthesized at half-rate (Nyquist >= 12kHz, far above the <1.2kHz pad harmonics)
 * and linearly upsampled for 2x faster DSP with identical warm smoothness.
 */
function buildWarmPadKernel(
  notesHz: readonly number[],
  durationSamples: number,
  sampleRateHz: number,
): [Float32Array, Float32Array] {
  const halfLen = (durationSamples >> 1) + 2;
  const hL = new Float32Array(halfLen);
  const hR = new Float32Array(halfLen);
  const lut = SIN_LUT;
  const mask = SIN_LUT_MASK;
  const halfSr = sampleRateHz * 0.5;
  const lutScale = SIN_LUT_SIZE / halfSr;

  const count = Math.min(4, notesHz.length);
  for (let n = 0; n < count; n += 1) {
    const f = notesHz[n] * lutScale;
    const stepL = f * (1 - 0.0028 - n * 0.0004);
    const stepR = f * (1 + 0.0028 + n * 0.0004);
    let pL = 0;
    let pR = 0;
    for (let i = 0; i < halfLen; i += 1) {
      const idxL = (pL | 0) & mask;
      const idxR = (pR | 0) & mask;
      hL[i] += lut[idxL] + 0.18 * lut[(idxL << 1) & mask];
      hR[i] += lut[idxR] + 0.18 * lut[(idxR << 1) & mask];
      pL += stepL;
      pR += stepR;
    }
  }

  const fadeHalf = Math.min(Math.floor(halfLen * 0.12), Math.round(halfSr * 0.14));
  const invFade = fadeHalf > 0 ? 1 / fadeHalf : 0;
  const fadeEndStart = halfLen - fadeHalf;
  const norm = 0.85 / Math.max(1, count);
  const breathStep = 0.35 * lutScale;
  let pBreath = 0;

  for (let i = 0; i < halfLen; i += 1) {
    let env = norm;
    if (i < fadeHalf) {
      env *= i * invFade;
    } else if (i > fadeEndStart && fadeHalf > 0) {
      env *= (halfLen - i) * invFade;
    }
    const g = env * (0.88 + 0.12 * lut[(pBreath | 0) & mask]);
    hL[i] *= g;
    hR[i] *= g;
    pBreath += breathStep;
  }

  const kL = new Float32Array(durationSamples);
  const kR = new Float32Array(durationSamples);
  for (let i = 0; i < durationSamples; i += 1) {
    const h = i >> 1;
    if ((i & 1) === 0) {
      kL[i] = hL[h];
      kR[i] = hR[h];
    } else {
      kL[i] = 0.5 * (hL[h] + hL[h + 1]);
      kR[i] = 0.5 * (hR[h] + hR[h + 1]);
    }
  }

  return [kL, kR];
}

/**
 * Voice 3B — Warm Sub / Upright Bass Note Kernel.
 */
function buildWarmBassKernel(
  freqHz: number,
  durationSamples: number,
  sampleRateHz: number,
  decayRate: number,
): Float32Array {
  const out = new Float32Array(durationSamples);
  const lut = SIN_LUT;
  const mask = SIN_LUT_MASK;
  const invSr = 1 / sampleRateHz;
  const attackSamples = Math.max(1, Math.round(sampleRateHz * 0.012));
  const invAttack = 1 / attackSamples;
  const releaseSamples = Math.min(Math.floor(durationSamples * 0.2), Math.round(sampleRateHz * 0.05));
  const invRelease = releaseSamples > 0 ? 1 / releaseSamples : 0;
  const releaseStart = durationSamples - releaseSamples;

  const step = freqHz * (SIN_LUT_SIZE * invSr);
  const decayMul = Math.exp(-decayRate * invSr);
  const harmDecayMul = Math.exp(-(decayRate * 2.6) * invSr);
  let p = 0;
  let env = 1;
  let harmEnv = 0.26;

  for (let i = 0; i < durationSamples; i += 1) {
    let amp = env;
    if (i < attackSamples) amp *= i * invAttack;
    else if (i > releaseStart && releaseSamples > 0) amp *= (durationSamples - i) * invRelease;

    const idx = (p | 0) & mask;
    out[i] = (lut[idx] + lut[(idx << 1) & mask] * harmEnv) * amp;
    p += step;
    env *= decayMul;
    harmEnv *= harmDecayMul;
  }

  return out;
}

/**
 * Voice 4 — Organic Percussion Kernels (deterministic, zero Math.random()).
 */
function buildKickKernel(sampleRateHz: number, punchy: boolean): Float32Array {
  const len = Math.round(sampleRateHz * 0.22);
  const out = new Float32Array(len);
  const invSr = 1 / sampleRateHz;
  let phase = 0;
  const startHz = punchy ? 135 : 118;
  const endHz = punchy ? 46 : 48;
  const pitchDecay = punchy ? 34 : 26;
  const ampDecay = punchy ? 14 : 11;

  for (let i = 0; i < len; i += 1) {
    const t = i * invSr;
    const attack = t < 0.0025 ? t / 0.0025 : 1;
    const freq = endHz + (startHz - endHz) * Math.exp(-t * pitchDecay);
    phase += freq * invSr;
    const body = fastSin(phase) * Math.exp(-t * ampDecay);
    const click = fastSin(t * 280) * Math.exp(-t * 120) * (punchy ? 0.16 : 0.06);
    out[i] = (body + click) * attack;
  }
  return out;
}

function buildRimshotKernel(sampleRateHz: number, crisp: boolean): Float32Array {
  const len = Math.round(sampleRateHz * 0.11);
  const out = new Float32Array(len);
  const invSr = 1 / sampleRateHz;
  const rng = createSeededRng(0x51a7c0de);
  let hpPrev = 0;
  let hpOut = 0;

  for (let i = 0; i < len; i += 1) {
    const t = i * invSr;
    const white = rng() * 2 - 1;
    hpOut = 0.72 * (hpOut + white - hpPrev);
    hpPrev = white;

    const rimTone =
      fastSin(t * 760) * 0.45 * Math.exp(-t * 95) +
      fastSin(t * 1420) * 0.25 * Math.exp(-t * 140);
    const brush = hpOut * (crisp ? 0.65 : 0.42) * Math.exp(-t * (crisp ? 34 : 46));
    out[i] = rimTone + brush;
  }
  return out;
}

function buildShakerKernel(sampleRateHz: number, seed: number, tight: boolean): Float32Array {
  const len = Math.round(sampleRateHz * (tight ? 0.055 : 0.085));
  const out = new Float32Array(len);
  const invSr = 1 / sampleRateHz;
  const rng = createSeededRng(seed);
  let hpPrev = 0;
  let hpOut = 0;
  let lpOut = 0;

  for (let i = 0; i < len; i += 1) {
    const t = i * invSr;
    const white = rng() * 2 - 1;
    // Highpass ~4kHz then gentle tame
    hpOut = 0.82 * (hpOut + white - hpPrev);
    hpPrev = white;
    lpOut += 0.58 * (hpOut - lpOut);

    const attack = t < 0.004 ? t / 0.004 : 1;
    const decay = Math.exp(-t * (tight ? 68 : 42));
    out[i] = lpOut * attack * decay;
  }
  return out;
}

/**
 * Fast 3-Comb + 1-Allpass Stereo Room Reverb + Warm 1-Pole Tape Filter.
 * Operates in-place on [left, right] with ~20% wet diffuse tail and prime stereo delays.
 */
function applyStereoRoomReverbAndWarmth(
  left: Float32Array,
  right: Float32Array,
  sampleRateHz: number,
  wetMix: number,
): void {
  const len = left.length;
  const scale = sampleRateHz / 48000;

  // Mutually prime comb delay lengths for L & R (~28ms - 43ms)
  const combLenL1 = Math.max(64, Math.round(1361 * scale));
  const combLenL2 = Math.max(64, Math.round(1699 * scale));
  const combLenL3 = Math.max(64, Math.round(2053 * scale));

  const combLenR1 = Math.max(64, Math.round(1423 * scale));
  const combLenR2 = Math.max(64, Math.round(1747 * scale));
  const combLenR3 = Math.max(64, Math.round(2111 * scale));

  const apLenL = Math.max(32, Math.round(331 * scale));
  const apLenR = Math.max(32, Math.round(353 * scale));

  const cL1 = new Float32Array(combLenL1);
  const cL2 = new Float32Array(combLenL2);
  const cL3 = new Float32Array(combLenL3);
  const cR1 = new Float32Array(combLenR1);
  const cR2 = new Float32Array(combLenR2);
  const cR3 = new Float32Array(combLenR3);
  const apL = new Float32Array(apLenL);
  const apR = new Float32Array(apLenR);

  let pL1 = 0;
  let pL2 = 0;
  let pL3 = 0;
  let pR1 = 0;
  let pR2 = 0;
  let pR3 = 0;
  let pApL = 0;
  let pApR = 0;

  let dampL1 = 0;
  let dampL2 = 0;
  let dampL3 = 0;
  let dampR1 = 0;
  let dampR2 = 0;
  let dampR3 = 0;

  // Warm 1-pole tape lowpass (~8.2kHz at 48kHz)
  const tapeAlpha = Math.min(0.95, 1 - Math.exp((-TWO_PI * 8200) / sampleRateHz));
  let tapeL = 0;
  let tapeR = 0;

  const fb1 = 0.74;
  const fb2 = 0.71;
  const fb3 = 0.68;
  const damp = 0.35;
  const oneMinusDamp = 1 - damp;
  const apGain = 0.5;
  const dryMix = 1 - wetMix * 0.32;

  // Smooth intro fade-in (0.35s) and musical outro cadence fade-out (0.55s) + soft ceiling
  const fadeInSamples = Math.min(Math.floor(len / 6), Math.round(sampleRateHz * 0.35));
  const fadeOutSamples = Math.min(Math.floor(len / 4), Math.round(sampleRateHz * 0.55));
  const invFadeIn = fadeInSamples > 0 ? 1 / fadeInSamples : 0;
  const invFadeOut = fadeOutSamples > 0 ? 1 / fadeOutSamples : 0;
  const fadeOutStart = len - fadeOutSamples;
  const masterTrim = 0.78;

  for (let i = 0; i < len; i += 1) {
    const inL = left[i];
    const inR = right[i];
    // Cross-feed slightly for cohesive studio room reflections
    const revInL = inL * 0.75 + inR * 0.25;
    const revInR = inR * 0.75 + inL * 0.25;

    const oL1 = cL1[pL1];
    dampL1 = oL1 * oneMinusDamp + dampL1 * damp;
    cL1[pL1] = revInL + dampL1 * fb1;
    pL1 += 1;
    if (pL1 === combLenL1) pL1 = 0;

    const oL2 = cL2[pL2];
    dampL2 = oL2 * oneMinusDamp + dampL2 * damp;
    cL2[pL2] = revInL + dampL2 * fb2;
    pL2 += 1;
    if (pL2 === combLenL2) pL2 = 0;

    const oL3 = cL3[pL3];
    dampL3 = oL3 * oneMinusDamp + dampL3 * damp;
    cL3[pL3] = revInL + dampL3 * fb3;
    pL3 += 1;
    if (pL3 === combLenL3) pL3 = 0;

    const oR1 = cR1[pR1];
    dampR1 = oR1 * oneMinusDamp + dampR1 * damp;
    cR1[pR1] = revInR + dampR1 * fb1;
    pR1 += 1;
    if (pR1 === combLenR1) pR1 = 0;

    const oR2 = cR2[pR2];
    dampR2 = oR2 * oneMinusDamp + dampR2 * damp;
    cR2[pR2] = revInR + dampR2 * fb2;
    pR2 += 1;
    if (pR2 === combLenR2) pR2 = 0;

    const oR3 = cR3[pR3];
    dampR3 = oR3 * oneMinusDamp + dampR3 * damp;
    cR3[pR3] = revInR + dampR3 * fb3;
    pR3 += 1;
    if (pR3 === combLenR3) pR3 = 0;

    const combSumL = (oL1 + oL2 + oL3) * 0.3333;
    const combSumR = (oR1 + oR2 + oR3) * 0.3333;

    const apBufL = apL[pApL];
    const diffL = -combSumL * apGain + apBufL;
    apL[pApL] = combSumL + apBufL * apGain;
    pApL += 1;
    if (pApL === apLenL) pApL = 0;

    const apBufR = apR[pApR];
    const diffR = -combSumR * apGain + apBufR;
    apR[pApR] = combSumR + apBufR * apGain;
    pApR += 1;
    if (pApR === apLenR) pApR = 0;

    const mixedL = inL * dryMix + diffL * wetMix;
    const mixedR = inR * dryMix + diffR * wetMix;

    tapeL += tapeAlpha * (mixedL - tapeL);
    tapeR += tapeAlpha * (mixedR - tapeR);

    let fade = masterTrim;
    if (i < fadeInSamples) {
      const u = i * invFadeIn;
      fade *= u * u * (3 - 2 * u);
    } else if (i >= fadeOutStart && fadeOutSamples > 0) {
      const u = (len - 1 - i) * invFadeOut;
      fade *= u * u * (3 - 2 * u);
    }

    const sL = tapeL * fade;
    const sR = tapeR * fade;
    left[i] = Math.abs(sL) > 0.78 ? Math.tanh(sL * 1.08) * 0.9 : sL;
    right[i] = Math.abs(sR) > 0.78 ? Math.tanh(sR * 1.08) * 0.9 : sR;
  }
}

/**
 * Pure-TS CC0 Multi-Instrument Studio DSP + Stereo Room Reverb BGM synthesizer.
 * Renders warm FM Rhodes, Karplus-Strong plucked acoustic strings, warm bassline,
 * lush pad bed, and organic percussion groove with deterministic zero-dependency DSP.
 */
export function synthesizeProceduralBgmStereo(
  mood: BgmMood,
  durationMs: number,
  sampleRateHz: number = STANDARD_WAV_SAMPLE_RATE,
  bpm = 96,
): [Float32Array, Float32Array] {
  const safeSampleRate =
    Number.isFinite(sampleRateHz) && sampleRateHz > 0
      ? Math.round(sampleRateHz)
      : STANDARD_WAV_SAMPLE_RATE;
  const safeDurationMs = Number.isFinite(durationMs)
    ? Math.max(0, Math.min(MAX_MASTERED_DURATION_MS, durationMs))
    : 1000;
  const totalSamples = Math.max(1, Math.round((safeDurationMs / 1000) * safeSampleRate));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  if (safeDurationMs <= 0) {
    return [left, right];
  }
  sampleRateHz = safeSampleRate;

  const chords = STUDIO_CHORD_PROGRESSIONS[mood] ?? STUDIO_CHORD_PROGRESSIONS["luxury-calm"];
  const clampedBpm = Number.isFinite(bpm) ? Math.max(60, Math.min(160, bpm)) : 96;
  const beatSec = 60 / clampedBpm;
  const beatSamples = Math.max(1, Math.round(beatSec * sampleRateHz));
  const barSamples = beatSamples * 4;
  const halfBeatSamples = Math.max(1, Math.round(beatSamples * 0.5));
  const sixteenthSamples = Math.max(1, Math.round(beatSamples * 0.25));

  const isLuxury = mood === "luxury-calm";
  const isModern = mood === "modern-upbeat";
  const isAcoustic = mood === "warm-acoustic";
  const isPromo = mood === "promo-drive";

  const numBars = Math.ceil(totalSamples / barSamples);
  const usedChordCount = Math.min(chords.length, Math.max(1, numBars));

  // Pre-compute per-chord studio instrument kernels once (only for chords used)
  const rhodesDur = isLuxury || isAcoustic ? Math.round(beatSamples * 3.1) : Math.round(beatSamples * 1.95);
  const rhodesTine = isPromo ? 0.34 : isModern ? 0.28 : isLuxury ? 0.22 : 0.16;
  const rhodesDecay = isPromo ? 2.6 : isModern ? 2.1 : 1.05;

  const rhodesKernels: [Float32Array, Float32Array][] = [];
  const padOverlap = Math.round(sampleRateHz * 0.12);
  const padKernels: [Float32Array, Float32Array][] = [];
  const bassDurLong = Math.round(beatSamples * 2.05);
  const bassDurShort = Math.round(beatSamples * 1.05);
  const bassDecay = isPromo ? 3.2 : isModern ? 2.4 : 1.5;
  const bassRootKernels: Float32Array[] = [];
  const bassFifthKernels: Float32Array[] = [];

  for (let c = 0; c < usedChordCount; c += 1) {
    const chord = chords[c];
    rhodesKernels.push(
      buildFmRhodesChordKernel(chord.notesHz, rhodesDur, sampleRateHz, rhodesTine, rhodesDecay),
    );
    padKernels.push(buildWarmPadKernel(chord.notesHz, barSamples + padOverlap, sampleRateHz));
    bassRootKernels.push(
      buildWarmBassKernel(
        chord.rootHz,
        isPromo ? bassDurShort : bassDurLong,
        sampleRateHz,
        bassDecay,
      ),
    );
    bassFifthKernels.push(
      buildWarmBassKernel(chord.fifthHz, bassDurShort, sampleRateHz, bassDecay + 0.5),
    );
  }

  // Pre-compute Karplus-Strong plucked string kernels per unique pitch in used chords
  const pluckDur = Math.round(sampleRateHz * (isAcoustic ? 1.15 : isLuxury ? 1.05 : 0.72));
  const pluckDamping = isAcoustic ? 0.9962 : isLuxury ? 0.9968 : 0.9945;
  const pluckCache = new Map<number, Float32Array>();
  for (let c = 0; c < usedChordCount; c += 1) {
    for (let p = 0; p < chords[c].pluckHz.length; p += 1) {
      const hz = chords[c].pluckHz[p];
      if (!pluckCache.has(hz)) {
        pluckCache.set(
          hz,
          buildKarplusStrongPluckKernel(
            hz,
            pluckDur,
            sampleRateHz,
            pluckDamping,
            Math.round(hz * 100) + c * 97 + p * 31,
          ),
        );
      }
    }
  }

  // Pre-compute organic percussion kernels
  const kickKernel = buildKickKernel(sampleRateHz, isPromo || isModern);
  const rimKernel = buildRimshotKernel(sampleRateHz, isPromo);
  const shakerKernelL = buildShakerKernel(sampleRateHz, 0x13579bdf, isPromo || isModern);
  const shakerKernelR = buildShakerKernel(sampleRateHz, 0x2468ace1, isPromo || isModern);

  // Stamp one full 4-bar cycle once, then tile-overlap across the full duration
  const cycleSamples = barSamples * chords.length;
  const tailSamples = Math.max(rhodesDur, pluckDur, padOverlap);
  const useCycleTiling = numBars > chords.length;
  const targetL = useCycleTiling
    ? new Float32Array(Math.min(totalSamples, cycleSamples + tailSamples))
    : left;
  const targetR = useCycleTiling
    ? new Float32Array(Math.min(totalSamples, cycleSamples + tailSamples))
    : right;
  const stampBars = useCycleTiling ? chords.length : numBars;

  for (let bar = 0; bar < stampBars; bar += 1) {
    const barStart = bar * barSamples;
    if (barStart >= targetL.length) break;
    const chordIdx = bar % chords.length;
    const chord = chords[chordIdx];

    // 1. Soft Lush Pad Bed (continuous smooth harmonic energy across the whole track)
    const padGain = isLuxury ? 0.145 : isAcoustic ? 0.095 : isModern ? 0.105 : 0.09;
    stampStereoKernel(
      targetL,
      targetR,
      padKernels[chordIdx][0],
      padKernels[chordIdx][1],
      barStart,
      padGain,
    );

    // 2. Warm FM Rhodes Electric Piano
    const [rL, rR] = rhodesKernels[chordIdx];
    if (isLuxury) {
      stampStereoKernel(targetL, targetR, rL, rR, barStart, 0.24);
      // Gentle answer touch on beat 3 (softly voiced)
      stampStereoKernel(targetL, targetR, rL, rR, barStart + beatSamples * 2, 0.11);
    } else if (isModern) {
      stampStereoKernel(targetL, targetR, rL, rR, barStart, 0.22);
      stampStereoKernel(targetL, targetR, rL, rR, barStart + Math.round(beatSamples * 1.5), 0.14);
      stampStereoKernel(targetL, targetR, rL, rR, barStart + beatSamples * 3, 0.15);
    } else if (isAcoustic) {
      stampStereoKernel(targetL, targetR, rL, rR, barStart, 0.12);
    } else {
      // promo-drive: energetic syncopated Rhodes stabs
      stampStereoKernel(targetL, targetR, rL, rR, barStart, 0.2);
      stampStereoKernel(targetL, targetR, rL, rR, barStart + Math.round(beatSamples * 0.75), 0.13);
      stampStereoKernel(targetL, targetR, rL, rR, barStart + beatSamples * 2, 0.18);
      stampStereoKernel(targetL, targetR, rL, rR, barStart + Math.round(beatSamples * 3.5), 0.14);
    }

    // 3. Karplus-Strong Physical Plucked Acoustic Strings
    const plucks = chord.pluckHz;
    if (isAcoustic) {
      // Rich 8th-note fingerpicked acoustic arpeggio across stereo
      const arpOrder = [0, 1, 2, 3, 1, 2, 3, 2];
      const arpPans = [-0.34, 0.22, -0.18, 0.36, -0.26, 0.16, -0.12, 0.3];
      for (let step = 0; step < 8; step += 1) {
        const hz = plucks[arpOrder[step] % plucks.length];
        const k = pluckCache.get(hz)!;
        const swing = step % 2 === 1 ? Math.round(sixteenthSamples * 0.14) : 0;
        const pos = barStart + step * halfBeatSamples + swing;
        const pan = arpPans[step];
        const angle = (pan + 1) * (Math.PI * 0.25);
        const accent = step === 0 || step === 4 ? 0.24 : 0.17;
        stampMonoKernel(targetL, targetR, k, pos, Math.cos(angle) * accent, Math.sin(angle) * accent);
      }
    } else if (isLuxury) {
      // Delicate upper-register shimmer plucks on beats 2 & 3.5
      const accents = [
        { beat: 1.0, idx: 0, pan: -0.35, gain: 0.11 },
        { beat: 2.5, idx: 2, pan: 0.35, gain: 0.1 },
        { beat: 3.5, idx: 3, pan: -0.2, gain: 0.085 },
      ];
      for (const a of accents) {
        const k = pluckCache.get(plucks[a.idx % plucks.length])!;
        const angle = (a.pan + 1) * (Math.PI * 0.25);
        stampMonoKernel(
          targetL,
          targetR,
          k,
          barStart + Math.round(beatSamples * a.beat),
          Math.cos(angle) * a.gain,
          Math.sin(angle) * a.gain,
        );
      }
    } else if (isModern) {
      // Crisp melodic pluck counter-accents
      const accents = [
        { beat: 0.5, idx: 1, pan: 0.3, gain: 0.12 },
        { beat: 2.0, idx: 3, pan: -0.3, gain: 0.13 },
        { beat: 3.5, idx: 2, pan: 0.25, gain: 0.11 },
      ];
      for (const a of accents) {
        const k = pluckCache.get(plucks[a.idx % plucks.length])!;
        const angle = (a.pan + 1) * (Math.PI * 0.25);
        stampMonoKernel(
          targetL,
          targetR,
          k,
          barStart + Math.round(beatSamples * a.beat),
          Math.cos(angle) * a.gain,
          Math.sin(angle) * a.gain,
        );
      }
    } else {
      // promo-drive: bright syncopated pluck riff
      const riff = [0, 2, 1, 3, 2, 3, 1, 2];
      for (let step = 0; step < 8; step += 1) {
        const k = pluckCache.get(plucks[riff[step] % plucks.length])!;
        const pos = barStart + step * halfBeatSamples;
        const pan = step % 2 === 0 ? -0.28 : 0.28;
        const angle = (pan + 1) * (Math.PI * 0.25);
        const accent = step % 2 === 0 ? 0.17 : 0.12;
        stampMonoKernel(targetL, targetR, k, pos, Math.cos(angle) * accent, Math.sin(angle) * accent);
      }
    }

    // 4. Warm Bassline following chord roots & fifths
    const bassRoot = bassRootKernels[chordIdx];
    const bassFifth = bassFifthKernels[chordIdx];
    if (isLuxury) {
      stampMonoKernel(targetL, targetR, bassRoot, barStart, 0.14, 0.14);
      stampMonoKernel(targetL, targetR, bassFifth, barStart + beatSamples * 2, 0.095, 0.095);
    } else if (isAcoustic) {
      stampMonoKernel(targetL, targetR, bassRoot, barStart, 0.15, 0.15);
      stampMonoKernel(targetL, targetR, bassFifth, barStart + beatSamples * 2, 0.115, 0.115);
      stampMonoKernel(targetL, targetR, bassRoot, barStart + beatSamples * 3, 0.09, 0.09);
    } else if (isModern) {
      stampMonoKernel(targetL, targetR, bassRoot, barStart, 0.16, 0.16);
      stampMonoKernel(targetL, targetR, bassRoot, barStart + Math.round(beatSamples * 1.5), 0.12, 0.12);
      stampMonoKernel(targetL, targetR, bassFifth, barStart + beatSamples * 2.5, 0.12, 0.12);
    } else {
      // promo-drive: energetic driving bassline
      stampMonoKernel(targetL, targetR, bassRoot, barStart, 0.17, 0.17);
      stampMonoKernel(targetL, targetR, bassRoot, barStart + beatSamples, 0.13, 0.13);
      stampMonoKernel(targetL, targetR, bassFifth, barStart + beatSamples * 2, 0.15, 0.15);
      stampMonoKernel(targetL, targetR, bassRoot, barStart + Math.round(beatSamples * 3.5), 0.13, 0.13);
    }

    // 5. Organic Percussion Groove (kick, brushed rimshot/snare, swung stereo shaker/hat)
    if (isLuxury) {
      // Soft architectural heartbeat kick on 1 & gentle ghost on 3
      stampMonoKernel(targetL, targetR, kickKernel, barStart, 0.11, 0.11);
      stampMonoKernel(targetL, targetR, kickKernel, barStart + beatSamples * 2, 0.07, 0.07);
      // Feathery 8th stereo shaker
      for (let s = 0; s < 8; s += 1) {
        const swing = s % 2 === 1 ? Math.round(sixteenthSamples * 0.18) : 0;
        const pos = barStart + s * halfBeatSamples + swing;
        const g = s % 2 === 0 ? 0.032 : 0.022;
        stampMonoKernel(targetL, targetR, s % 2 === 0 ? shakerKernelL : shakerKernelR, pos, g * 1.2, g * 0.8);
      }
    } else if (isAcoustic) {
      // Warm acoustic groove: kick on 1 & 2.5, gentle rim on 3, warm swung 8th shaker
      stampMonoKernel(targetL, targetR, kickKernel, barStart, 0.14, 0.14);
      stampMonoKernel(targetL, targetR, kickKernel, barStart + Math.round(beatSamples * 2.5), 0.1, 0.1);
      stampMonoKernel(targetL, targetR, rimKernel, barStart + beatSamples * 2, 0.075, 0.085);
      for (let s = 0; s < 8; s += 1) {
        const swing = s % 2 === 1 ? Math.round(sixteenthSamples * 0.2) : 0;
        const pos = barStart + s * halfBeatSamples + swing;
        const g = s % 2 === 0 ? 0.048 : 0.032;
        if (s % 2 === 0) {
          stampMonoKernel(targetL, targetR, shakerKernelL, pos, g * 1.25, g * 0.75);
        } else {
          stampMonoKernel(targetL, targetR, shakerKernelR, pos, g * 0.75, g * 1.25);
        }
      }
    } else if (isModern) {
      // Modern upbeat: kick 1 & 2.5, brushed rimshot backbeats 2 & 4, swung 16th stereo shaker
      stampMonoKernel(targetL, targetR, kickKernel, barStart, 0.17, 0.17);
      stampMonoKernel(targetL, targetR, kickKernel, barStart + Math.round(beatSamples * 2.5), 0.14, 0.14);
      stampMonoKernel(targetL, targetR, rimKernel, barStart + beatSamples, 0.12, 0.13);
      stampMonoKernel(targetL, targetR, rimKernel, barStart + beatSamples * 3, 0.125, 0.115);
      for (let s = 0; s < 16; s += 1) {
        const swing = s % 2 === 1 ? Math.round(sixteenthSamples * 0.18) : 0;
        const pos = barStart + s * sixteenthSamples + swing;
        const g = s % 4 === 0 ? 0.055 : s % 2 === 0 ? 0.04 : 0.025;
        if (s % 2 === 0) {
          stampMonoKernel(targetL, targetR, shakerKernelL, pos, g * 1.25, g * 0.75);
        } else {
          stampMonoKernel(targetL, targetR, shakerKernelR, pos, g * 0.75, g * 1.25);
        }
      }
    } else {
      // promo-drive: 4-on-the-floor kick, crisp backbeat rimshot on 2 & 4, driving 16th hats
      for (let b = 0; b < 4; b += 1) {
        stampMonoKernel(targetL, targetR, kickKernel, barStart + b * beatSamples, 0.19, 0.19);
      }
      stampMonoKernel(targetL, targetR, rimKernel, barStart + beatSamples, 0.145, 0.155);
      stampMonoKernel(targetL, targetR, rimKernel, barStart + beatSamples * 3, 0.155, 0.145);
      for (let s = 0; s < 16; s += 1) {
        const swing = s % 2 === 1 ? Math.round(sixteenthSamples * 0.12) : 0;
        const pos = barStart + s * sixteenthSamples + swing;
        const g = s % 4 === 2 ? 0.068 : s % 2 === 0 ? 0.045 : 0.03;
        if (s % 2 === 0) {
          stampMonoKernel(targetL, targetR, shakerKernelL, pos, g * 1.22, g * 0.78);
        } else {
          stampMonoKernel(targetL, targetR, shakerKernelR, pos, g * 0.78, g * 1.22);
        }
      }
    }
  }

  if (useCycleTiling) {
    const cycleLen = targetL.length;
    for (let offset = 0; offset < totalSamples; offset += cycleSamples) {
      const copyLen = Math.min(cycleLen, totalSamples - offset);
      for (let i = 0; i < copyLen; i += 1) {
        left[offset + i] += targetL[i];
        right[offset + i] += targetR[i];
      }
    }
  }

  // Master Stereo Room Reverb + Warm Tape Filter + Intro/Outro Fades & Soft Ceiling
  const wetMix = isLuxury ? 0.24 : isAcoustic ? 0.21 : isModern ? 0.18 : 0.15;
  applyStereoRoomReverbAndWarmth(left, right, sampleRateHz, wetMix);

  return [left, right];
}

export interface RenderMasteredAudioInput {
  voiceWavBytes?: Uint8Array;
  bgmTrack?: BgmTrack;
  bgmVolume: number;
  totalDurationMs: number;
  sampleRateHz?: number;
  soundFxEvents?: readonly SoundFxEvent[];
}

function decodeVoiceToMonoFloat(
  voiceWavBytes: Uint8Array,
  targetSampleRateHz: number,
  targetLength: number,
): Float32Array | null {
  try {
    const decoded = decodeWavPcm16(voiceWavBytes);
    if (
      decoded.channels <= 0 ||
      !Number.isFinite(decoded.sampleRateHz) ||
      decoded.sampleRateHz <= 0 ||
      decoded.samples.length === 0
    ) {
      return null;
    }
    const mono16 = downmixToMonoPcm16(decoded.samples, decoded.channels);
    if (mono16.length === 0) {
      return null;
    }
    const resampled16 = resampleMonoPcm16(mono16, decoded.sampleRateHz, targetSampleRateHz);
    const out = new Float32Array(targetLength);
    const copyLen = Math.min(targetLength, resampled16.length);
    for (let i = 0; i < copyLen; i += 1) {
      const sample = resampled16[i] / 32768;
      out[i] = Number.isFinite(sample) ? sample : 0;
    }
    return out;
  } catch {
    return null;
  }
}

function decodeWavBytesToLoopedStereo(
  wavBytes: Uint8Array,
  totalSamples: number,
  sampleRateHz: number,
): [Float32Array, Float32Array] {
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const decoded = decodeWavPcm16(wavBytes);
  if (
    decoded.channels <= 0 ||
    !Number.isFinite(decoded.sampleRateHz) ||
    decoded.sampleRateHz <= 0 ||
    decoded.samples.length === 0
  ) {
    return [left, right];
  }

  const frameCount = Math.floor(decoded.samples.length / decoded.channels);
  if (frameCount <= 0) {
    return [left, right];
  }

  const srcL = new Float32Array(frameCount);
  const srcR = new Float32Array(frameCount);

  if (decoded.channels >= 2) {
    for (let i = 0; i < frameCount; i += 1) {
      srcL[i] = decoded.samples[i * decoded.channels] / 32768;
      srcR[i] = decoded.samples[i * decoded.channels + 1] / 32768;
    }
  } else {
    for (let i = 0; i < frameCount; i += 1) {
      const s = decoded.samples[i] / 32768;
      srcL[i] = s;
      srcR[i] = s;
    }
  }

  const ratio = decoded.sampleRateHz / sampleRateHz;
  for (let i = 0; i < totalSamples; i += 1) {
    const srcIdx = Math.floor(i * ratio) % frameCount;
    left[i] = srcL[srcIdx];
    right[i] = srcR[srcIdx];
  }
  return [left, right];
}

async function loadOrSynthesizeBgmStereo(
  bgmTrack: BgmTrack | undefined,
  totalDurationMs: number,
  sampleRateHz: number,
): Promise<[Float32Array, Float32Array]> {
  const totalSamples = Math.max(1, Math.round((totalDurationMs / 1000) * sampleRateHz));

  // Pure-TS data:audio/wav;base64 fallback (works even without AudioContext)
  if (bgmTrack?.urlOrPath && /^data:audio\/wav;base64,/i.test(bgmTrack.urlOrPath)) {
    try {
      const b64 = bgmTrack.urlOrPath.slice(bgmTrack.urlOrPath.indexOf(",") + 1);
      const rawBytes = base64ToBytes(b64);
      if (isWavBuffer(rawBytes)) {
        return decodeWavBytesToLoopedStereo(rawBytes, totalSamples, sampleRateHz);
      }
    } catch {
      // Fall through cleanly
    }
  }

  // If the BGM track points to a real HTTP/blob/data URL in a browser, fetch & decode it
  if (
    bgmTrack?.urlOrPath &&
    /^(https?:|blob:|data:|\/)/i.test(bgmTrack.urlOrPath) &&
    typeof fetch === "function"
  ) {
    try {
      const res = await fetch(bgmTrack.urlOrPath);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        const rawBytes = new Uint8Array(buf);
        if (isWavBuffer(rawBytes)) {
          try {
            return decodeWavBytesToLoopedStereo(rawBytes, totalSamples, sampleRateHz);
          } catch {
            // Fall through to browser decodeAudioData for 24-bit / float / extensible WAVs
          }
        }
        const AudioCtxCtor = getBrowserAudioContextCtor();
        if (AudioCtxCtor) {
          const audioCtx = new AudioCtxCtor();
          try {
            const decoded = await audioCtx.decodeAudioData(buf.slice(0));
            const left = new Float32Array(totalSamples);
            const right = new Float32Array(totalSamples);
            if (decoded.length === 0 || !Number.isFinite(decoded.sampleRate) || decoded.sampleRate <= 0) {
              return [left, right];
            }
            const srcL = decoded.getChannelData(0);
            const srcR = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : srcL;
            if (srcL.length === 0) {
              return [left, right];
            }
            const ratio = decoded.sampleRate / sampleRateHz;
            for (let i = 0; i < totalSamples; i += 1) {
              const srcIdx = Math.floor(i * ratio) % srcL.length;
              left[i] = srcL[srcIdx];
              right[i] = srcR[srcIdx];
            }
            return [left, right];
          } finally {
            await audioCtx.close().catch(() => undefined);
          }
        }
      }
    } catch {
      // Fall through to procedural CC0 synthesis
    }
  }

  return synthesizeProceduralBgmStereo(
    bgmTrack?.mood ?? "luxury-calm",
    totalDurationMs,
    sampleRateHz,
    bgmTrack?.bpm ?? 92,
  );
}

/**
 * Pure-TS stereo PCM mixer with RMS envelope sidechain auto-ducking,
 * optional cinematic micro-SFX bus with gentle voice-clearance ducking,
 * and soft tanh peak limiting.
 */
function mixAndMasterPureTs(
  voiceMono: Float32Array | null,
  bgmStereo: [Float32Array, Float32Array] | null,
  sfxStereo: [Float32Array, Float32Array] | null,
  bgmVolume: number,
  sampleRateHz: number,
  totalSamples: number,
): [Float32Array, Float32Array] {
  const outL = new Float32Array(totalSamples);
  const outR = new Float32Array(totalSamples);
  const clampedBgmVol = Number.isFinite(bgmVolume) ? Math.max(0, Math.min(1, bgmVolume)) : 0;

  // Smooth attack (25ms) / release (220ms) envelope follower coefficients
  const attackCoeff = Math.exp(-1 / Math.max(1, sampleRateHz * 0.025));
  const releaseCoeff = Math.exp(-1 / Math.max(1, sampleRateHz * 0.22));
  const duckThreshold = 0.028;
  const duckFloor = 0.24; // Duck BGM to 24% during active speech
  let env = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const v = voiceMono ? voiceMono[i] : 0;
    const absV = Math.abs(v);
    env =
      absV > env
        ? attackCoeff * env + (1 - attackCoeff) * absV
        : releaseCoeff * env + (1 - releaseCoeff) * absV;

    let duckGain = 1;
    let sfxDuckGain = 1;
    if (voiceMono && env > duckThreshold) {
      const excess = Math.min(1, (env - duckThreshold) / 0.12);
      duckGain = 1 - excess * (1 - duckFloor);
      // Light ducking protection for SFX so transitions stay crisp without muddying speech
      sfxDuckGain = 1 - excess * 0.32;
    }

    const bgmGain = clampedBgmVol * duckGain;
    const bL = bgmStereo ? bgmStereo[0][i] * bgmGain : 0;
    const bR = bgmStereo ? bgmStereo[1][i] * bgmGain : 0;

    const sL = sfxStereo ? sfxStereo[0][i] * sfxDuckGain : 0;
    const sR = sfxStereo ? sfxStereo[1][i] * sfxDuckGain : 0;

    // Gentle soft limiter around -1.5 dBFS ceiling (~0.84)
    const rawL = v * 0.92 + bL + sL;
    const rawR = v * 0.92 + bR + sR;
    outL[i] = Math.abs(rawL) > 0.8 ? Math.tanh(rawL * 1.1) * 0.92 : rawL;
    outR[i] = Math.abs(rawR) > 0.8 ? Math.tanh(rawR * 1.1) * 0.92 : rawR;
  }

  return [outL, outR];
}

/**
 * Renders mastered stereo PCM (`[leftChannel, rightChannel]`) mixing optional voiceover WAV,
 * looped/synthesized multi-instrument BGM, and optional frame-accurate cinematic SFX with
 * smooth envelope auto-ducking & soft limiting.
 * Uses browser `OfflineAudioContext` when available and falls back seamlessly to an
 * equivalent pure-TS PCM mastering engine in Node/Vitest or minimal environments.
 */
export async function renderMasteredAudioPcm(
  input: RenderMasteredAudioInput,
): Promise<Float32Array[]> {
  const sampleRateHz =
    input.sampleRateHz !== undefined &&
    Number.isFinite(input.sampleRateHz) &&
    input.sampleRateHz > 0
      ? Math.round(input.sampleRateHz)
      : STANDARD_WAV_SAMPLE_RATE;
  const rawDurationMs = Number.isFinite(input.totalDurationMs) ? input.totalDurationMs : 1000;
  const totalDurationMs = Math.max(
    100,
    Math.min(MAX_MASTERED_DURATION_MS, Math.round(rawDurationMs)),
  );
  const totalSamples = Math.max(1, Math.round((totalDurationMs / 1000) * sampleRateHz));
  const clampedBgmVol = Number.isFinite(input.bgmVolume)
    ? Math.max(0, Math.min(1, input.bgmVolume))
    : 0;

  const voiceMono =
    input.voiceWavBytes && input.voiceWavBytes.byteLength >= 44
      ? decodeVoiceToMonoFloat(input.voiceWavBytes, sampleRateHz, totalSamples)
      : null;

  const bgmStereo =
    clampedBgmVol > 0.001
      ? await loadOrSynthesizeBgmStereo(input.bgmTrack, totalDurationMs, sampleRateHz)
      : null;

  let sfxStereo: [Float32Array, Float32Array] | null = null;
  if (input.soundFxEvents && input.soundFxEvents.length > 0) {
    const sfxL = new Float32Array(totalSamples);
    const sfxR = new Float32Array(totalSamples);
    mixSoundFxIntoStereo(sfxL, sfxR, input.soundFxEvents, sampleRateHz);
    sfxStereo = [sfxL, sfxR];
  }

  const OfflineCtxCtor = (
    globalThis as unknown as {
      OfflineAudioContext?: new (
        channels: number,
        length: number,
        sampleRate: number,
      ) => OfflineAudioContext;
    }
  ).OfflineAudioContext;

  if (OfflineCtxCtor) {
    try {
      const offline = new OfflineCtxCtor(2, totalSamples, sampleRateHz);

      // Master soft limiter compressor
      const limiter = offline.createDynamicsCompressor();
      limiter.threshold.value = -3;
      limiter.knee.value = 6;
      limiter.ratio.value = 10;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.12;
      limiter.connect(offline.destination);

      if (voiceMono) {
        const voiceBuf = offline.createBuffer(1, totalSamples, sampleRateHz);
        voiceBuf.copyToChannel(new Float32Array(voiceMono), 0);
        const voiceSrc = offline.createBufferSource();
        voiceSrc.buffer = voiceBuf;
        const voiceGain = offline.createGain();
        voiceGain.gain.value = 0.95;
        voiceSrc.connect(voiceGain);
        voiceGain.connect(limiter);
        voiceSrc.start(0);
      }

      if (bgmStereo) {
        const bgmBuf = offline.createBuffer(2, totalSamples, sampleRateHz);
        bgmBuf.copyToChannel(new Float32Array(bgmStereo[0]), 0);
        bgmBuf.copyToChannel(new Float32Array(bgmStereo[1]), 1);
        const bgmSrc = offline.createBufferSource();
        bgmSrc.buffer = bgmBuf;

        const bgmGain = offline.createGain();
        bgmGain.gain.setValueAtTime(clampedBgmVol, 0);

        // Schedule smooth sidechain ducking automation in 40ms frames when voice is present
        if (voiceMono) {
          const hopSamples = Math.max(1, Math.round(sampleRateHz * 0.04));
          for (let start = 0; start < totalSamples; start += hopSamples) {
            const end = Math.min(totalSamples, start + hopSamples);
            let sumSq = 0;
            for (let i = start; i < end; i += 1) {
              sumSq += voiceMono[i] * voiceMono[i];
            }
            const rms = Math.sqrt(sumSq / Math.max(1, end - start));
            const targetGain =
              rms > 0.022 ? clampedBgmVol * 0.25 : clampedBgmVol;
            bgmGain.gain.setTargetAtTime(targetGain, start / sampleRateHz, 0.055);
          }
        }

        bgmSrc.connect(bgmGain);
        bgmGain.connect(limiter);
        bgmSrc.start(0);
      }

      if (sfxStereo) {
        const sfxBuf = offline.createBuffer(2, totalSamples, sampleRateHz);
        sfxBuf.copyToChannel(new Float32Array(sfxStereo[0]), 0);
        sfxBuf.copyToChannel(new Float32Array(sfxStereo[1]), 1);
        const sfxSrc = offline.createBufferSource();
        sfxSrc.buffer = sfxBuf;

        const sfxGain = offline.createGain();
        sfxGain.gain.setValueAtTime(1, 0);

        if (voiceMono) {
          const hopSamples = Math.max(1, Math.round(sampleRateHz * 0.04));
          for (let start = 0; start < totalSamples; start += hopSamples) {
            const end = Math.min(totalSamples, start + hopSamples);
            let sumSq = 0;
            for (let i = start; i < end; i += 1) {
              sumSq += voiceMono[i] * voiceMono[i];
            }
            const rms = Math.sqrt(sumSq / Math.max(1, end - start));
            const targetGain = rms > 0.025 ? 0.68 : 1.0;
            sfxGain.gain.setTargetAtTime(targetGain, start / sampleRateHz, 0.045);
          }
        }

        sfxSrc.connect(sfxGain);
        sfxGain.connect(limiter);
        sfxSrc.start(0);
      }

      const rendered = await offline.startRendering();
      return [
        new Float32Array(rendered.getChannelData(0)),
        new Float32Array(rendered.getChannelData(1)),
      ];
    } catch {
      // Fall through cleanly to pure-TS PCM engine
    }
  }

  return mixAndMasterPureTs(
    voiceMono,
    bgmStereo,
    sfxStereo,
    clampedBgmVol,
    sampleRateHz,
    totalSamples,
  );
}
