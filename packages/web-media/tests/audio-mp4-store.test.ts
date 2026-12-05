import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  STANDARD_WAV_SAMPLE_RATE,
  base64ToBytes,
  concatWavSegments,
  createSilenceSamples,
  createToneSamples,
  decodeWavPcm16,
  encodePcm16Wav,
  synthesizeSpeechLikeSegmentWav,
} from "@revs/ai-providers";
import {
  ASPECT_RATIO_DIMENSIONS,
  AspectRatioPresetSchema,
  CANVAS_FPS,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CaptionStyleSchema,
  ColorGradePresetSchema,
  CreativeProviderSchema,
  ExportArtifactSummarySchema,
  ExportOptionsSchema,
  ProjectKindSchema,
  ProjectSummarySchema,
  ShotFitModeSchema,
  TimelineShotSchema,
  VoiceProviderSchema,
  createDefaultBrandKit,
  createDefaultProjectState,
  resolveAspectRatioDimensions,
  type BgmMood,
  type CaptionCue,
  type Scene,
} from "@revs/shared-types";
import { createRecordingContext2D } from "@revs/canvas-compositor";
import {
  BUILTIN_BGM_TRACKS,
  BrowserProjectStore,
  REVS_INDEXEDDB_VERSION,
  applyHookTimingDelta,
  bundleExportFilesToZipBlob,
  computeCrc32,
  createMinimalValidPngBytes,
  createZipArchive,
  decodeCompressedAudioToWav,
  decodeUploadedBgmFile,
  decodeUploadedVoiceFile,
  deriveProjectSoundFxEvents,
  detectBeatsFromPcm,
  exportProjectBundleInBrowser,
  formatSocialCaptionTxt,
  formatSubtitlesSrt,
  isWebCodecsSupported,
  mixSoundFxIntoStereo,
  muxEncodedChunksToMp4,
  parseJpegDimensions,
  renderCarouselExportFiles,
  renderCoverPosterBlob,
  renderFlyerExportFiles,
  renderMasteredAudioPcm,
  resolveSceneBounds,
  selectSupportedAvcConfig,
  synthesizeProceduralBgmStereo,
} from "../src/index.ts";

function makeScene(id: string, index: number, text: string): Scene {
  return {
    id,
    index,
    beatRole: index === 0 ? "hook" : "hero-space",
    spokenText: text,
    normalizedSpokenText: text,
    blockType: "headline-stack",
    textZone: "lower",
    entranceMotion: "fade-rise",
    provenance: "ai-director",
    durationMs: 2000,
  };
}

function findAsciiBoxOffset(bytes: Uint8Array, boxFourCc: string): number {
  const target = Array.from(boxFourCc).map((c) => c.charCodeAt(0));
  for (let i = 0; i <= bytes.length - 4; i += 1) {
    if (
      bytes[i] === target[0] &&
      bytes[i + 1] === target[1] &&
      bytes[i + 2] === target[2] &&
      bytes[i + 3] === target[3]
    ) {
      return i;
    }
  }
  return -1;
}

function computeRmsRange(samples: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / count);
}

describe("browser-audio.ts — Uploaded voice decoding & mastered PCM auto-ducking", () => {
  it("decodes an uploaded WAV Blob, normalizes to 48kHz mono, and aligns to scenes", async () => {
    const scenes = [
      makeScene("s1", 0, "Rumah tropis modern di BSD City."),
      makeScene("s2", 1, "Taman belakang luas dan ruang keluarga lega."),
      makeScene("s3", 2, "Jadwalkan survei pribadi lewat WhatsApp hari ini."),
    ];

    const segs = scenes.map((s) =>
      synthesizeSpeechLikeSegmentWav(s.normalizedSpokenText, {
        sampleRateHz: 24000,
        msPerWord: 180,
      }),
    );
    const wav24k = concatWavSegments(segs, {
      silenceGapMs: 420,
      targetSampleRateHz: 24000,
    });
    const voiceBlob = new Blob([new Uint8Array(wav24k)], { type: "audio/wav" });

    const result = await decodeUploadedVoiceFile(voiceBlob, scenes);

    expect(result.modelUsed).toBe("uploaded-voice");
    expect(result.audioFormat).toBe("wav");
    expect(result.sampleRateHz).toBe(STANDARD_WAV_SAMPLE_RATE);
    expect(result.timingMode).toBe("measured");
    expect(result.sceneTimings).toHaveLength(3);
    expect(result.captionCues.length).toBeGreaterThanOrEqual(3);
    expect(result.cacheKey).toMatch(/^[0-9a-f]{64}$/);

    const decodedMaster = decodeWavPcm16(base64ToBytes(result.audioBase64!));
    expect(decodedMaster.sampleRateHz).toBe(48000);
    expect(decodedMaster.channels).toBe(1);
  });

  it("decodeCompressedAudioToWav normalizes WAV inputs in Node and decodes compressed bytes via OfflineAudioContext", async () => {
    // 1. WAV fast path (24kHz stereo -> 48kHz mono PCM16 WAV)
    const mono24k = createToneSamples(250, 440, 0.5, 24_000);
    const stereo24k = new Int16Array(mono24k.length * 2);
    for (let i = 0; i < mono24k.length; i += 1) {
      stereo24k[i * 2] = mono24k[i];
      stereo24k[i * 2 + 1] = mono24k[i];
    }
    const wav24kStereo = encodePcm16Wav(stereo24k, 24_000, 2);

    const normalized = await decodeCompressedAudioToWav(wav24kStereo);
    const parsed = decodeWavPcm16(normalized);
    expect(parsed.sampleRateHz).toBe(STANDARD_WAV_SAMPLE_RATE);
    expect(parsed.channels).toBe(1);
    expect(parsed.samples.length).toBeGreaterThanOrEqual(11_500);

    // 2. Compressed non-WAV path using mocked OfflineAudioContext
    const origOffline = (globalThis as Record<string, unknown>).OfflineAudioContext;
    class MockOfflineAudioContext {
      async decodeAudioData(): Promise<AudioBuffer> {
        const sr = 24_000;
        const len = 6_000;
        const ch0 = new Float32Array(len).fill(0.25);
        const ch1 = new Float32Array(len).fill(0.25);
        return {
          sampleRate: sr,
          length: len,
          duration: len / sr,
          numberOfChannels: 2,
          getChannelData: (ch: number) => (ch === 0 ? ch0 : ch1),
        } as unknown as AudioBuffer;
      }
    }
    (globalThis as Record<string, unknown>).OfflineAudioContext = MockOfflineAudioContext;
    try {
      const fakeMp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00]);
      const decodedWav = await decodeCompressedAudioToWav(fakeMp3Bytes);
      const parsedMp3 = decodeWavPcm16(decodedWav);
      expect(parsedMp3.sampleRateHz).toBe(STANDARD_WAV_SAMPLE_RATE);
      expect(parsedMp3.channels).toBe(1);
      expect(parsedMp3.samples.length).toBeCloseTo(12_000, -2);
    } finally {
      if (origOffline === undefined) {
        delete (globalThis as Record<string, unknown>).OfflineAudioContext;
      } else {
        (globalThis as Record<string, unknown>).OfflineAudioContext = origOffline;
      }
    }
  });

  it("renders mastered stereo PCM with smooth BGM auto-ducking and peak limiting", async () => {
    // 1s silence followed by 1s loud voice tone -> BGM should duck during second half
    const silentSec = createSilenceSamples(1000, STANDARD_WAV_SAMPLE_RATE);
    const voiceSec = createToneSamples(1000, 320, 0.55, STANDARD_WAV_SAMPLE_RATE);
    const combined = new Int16Array(silentSec.length + voiceSec.length);
    combined.set(silentSec, 0);
    combined.set(voiceSec, silentSec.length);
    const voiceWav = encodePcm16Wav(combined, STANDARD_WAV_SAMPLE_RATE, 1);

    const bgmOnly = await renderMasteredAudioPcm({
      bgmTrack: BUILTIN_BGM_TRACKS[0],
      bgmVolume: 0.6,
      totalDurationMs: 2000,
      sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
    });

    const mixed = await renderMasteredAudioPcm({
      voiceWavBytes: voiceWav,
      bgmTrack: BUILTIN_BGM_TRACKS[0],
      bgmVolume: 0.6,
      totalDurationMs: 2000,
      sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
    });

    expect(mixed).toHaveLength(2);
    expect(mixed[0].length).toBe(96_000);
    expect(mixed[1].length).toBe(96_000);

    // Every sample respects soft limiter bounds [-1, 1]
    let maxAbs = 0;
    for (let i = 0; i < mixed[0].length; i += 1) {
      maxAbs = Math.max(maxAbs, Math.abs(mixed[0][i]), Math.abs(mixed[1][i]));
    }
    expect(maxAbs).toBeGreaterThan(0.2);
    expect(maxAbs).toBeLessThanOrEqual(1);

    // Verify BGM residual during voice window is ducked relative to un-ducked BGM
    const voiceResidualStart = 60_000;
    const voiceResidualEnd = 84_000;
    const bgmOnlyRms = computeRmsRange(bgmOnly[0], voiceResidualStart, voiceResidualEnd);
    const residualDiff = new Float32Array(voiceResidualEnd - voiceResidualStart);
    for (let i = 0; i < residualDiff.length; i += 1) {
      const idx = voiceResidualStart + i;
      const pureVoice = (combined[idx] / 32768) * 0.92;
      residualDiff[i] = mixed[0][idx] - pureVoice;
    }
    const duckedBgmRms = computeRmsRange(residualDiff, 0, residualDiff.length);
    expect(bgmOnlyRms).toBeGreaterThan(0.01);
    expect(duckedBgmRms).toBeLessThan(bgmOnlyRms * 0.6);
  });

  it("synthesizes rich stereo multi-instrument BGM across all 4 moods cleanly and quickly", () => {
    const moods: BgmMood[] = [
      "luxury-calm",
      "modern-upbeat",
      "warm-acoustic",
      "promo-drive",
    ];
    const bpms: Record<BgmMood, number> = {
      "luxury-calm": 84,
      "modern-upbeat": 108,
      "warm-acoustic": 94,
      "promo-drive": 122,
    };

    for (const mood of moods) {
      const startMs = performance.now();
      const [left, right] = synthesizeProceduralBgmStereo(
        mood,
        5000,
        STANDARD_WAV_SAMPLE_RATE,
        bpms[mood],
      );
      const elapsedMs = performance.now() - startMs;

      expect(left.length).toBe(240_000);
      expect(right.length).toBe(240_000);
      expect(elapsedMs).toBeLessThan(1500);

      let maxAbs = 0;
      let diffSq = 0;
      let energySq = 0;
      for (let i = 0; i < left.length; i += 1) {
        const l = left[i];
        const r = right[i];
        maxAbs = Math.max(maxAbs, Math.abs(l), Math.abs(r));
        energySq += l * l + r * r;
        const d = l - r;
        diffSq += d * d;
      }

      const rms = Math.sqrt(energySq / (left.length * 2));
      const sideRms = Math.sqrt(diffSq / left.length);

      expect(maxAbs).toBeGreaterThan(0.08);
      expect(maxAbs).toBeLessThanOrEqual(1);
      expect(rms).toBeGreaterThan(0.03);
      expect(sideRms).toBeGreaterThan(0.002); // genuine stereo width (L !== R)
    }
  });

  it("derives cinematic SFX events for subtle/crisp presets and mixes stereo SFX without clipping", async () => {
    const project = createDefaultProjectState({
      lookId: "flash-promo",
      soundFxPreset: "subtle",
      scenes: [
        {
          ...makeScene("s-hook", 0, "Hunian tropis modern siap huni."),
          blockType: "hook-classic",
          durationMs: 2200,
        },
        {
          ...makeScene("s-price", 1, "Harga spesial mulai dua koma lima miliar."),
          blockType: "price-card",
          durationMs: 2000,
        },
        {
          ...makeScene("s-specs", 2, "Empat kamar tidur, tiga kamar mandi, carport dua mobil."),
          blockType: "spec-chips",
          specPairs: [
            { label: "KT", value: "4" },
            { label: "KM", value: "3" },
            { label: "LT", value: "160m²" },
          ],
          durationMs: 2200,
        },
        {
          ...makeScene("s-cta", 3, "Hubungi kami sekarang untuk jadwal survei."),
          blockType: "agent-end-card",
          durationMs: 2000,
        },
      ],
      shots: [
        {
          id: "shot-1",
          sceneId: "s-hook",
          assetId: "a1",
          kind: "photo",
          timelineStartMs: 0,
          timelineEndMs: 1100,
          sourceStartMs: 0,
          sourceEndMs: 1100,
          punchIn: 1.05,
          transitionIn: "cut",
          pinned: false,
        },
        {
          id: "shot-2",
          sceneId: "s-hook",
          assetId: "a2",
          kind: "photo",
          timelineStartMs: 1100,
          timelineEndMs: 2200,
          sourceStartMs: 0,
          sourceEndMs: 1100,
          punchIn: 1.05,
          transitionIn: "cut",
          pinned: false,
        },
      ],
    });

    expect(deriveProjectSoundFxEvents(project, "off")).toEqual([]);

    const subtleEvents = deriveProjectSoundFxEvents(project, "subtle");
    const crispEvents = deriveProjectSoundFxEvents(project, "crisp");

    const kinds = new Set(subtleEvents.map((e) => e.kind));
    expect(kinds.has("sub-swell")).toBe(true);
    expect(kinds.has("airy-whoosh")).toBe(true);
    expect(kinds.has("felt-tick")).toBe(true);
    expect(kinds.has("glass-shimmer")).toBe(true);
    expect(crispEvents.length).toBe(subtleEvents.length);
    expect(crispEvents[0].gain).toBeGreaterThan(subtleEvents[0].gain);

    // Direct stereo mix check
    const totalSamples = Math.round(9 * STANDARD_WAV_SAMPLE_RATE);
    const left = new Float32Array(totalSamples);
    const right = new Float32Array(totalSamples);
    mixSoundFxIntoStereo(left, right, crispEvents, STANDARD_WAV_SAMPLE_RATE);

    let maxAbs = 0;
    let sumSq = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      maxAbs = Math.max(maxAbs, Math.abs(left[i]), Math.abs(right[i]));
      sumSq += left[i] * left[i] + right[i] * right[i];
    }
    expect(Math.sqrt(sumSq / (totalSamples * 2))).toBeGreaterThan(0.002);
    expect(maxAbs).toBeLessThanOrEqual(1);

    // End-to-end mastered render with SFX events
    const mastered = await renderMasteredAudioPcm({
      bgmTrack: BUILTIN_BGM_TRACKS[1],
      bgmVolume: 0.35,
      totalDurationMs: 4000,
      sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
      soundFxEvents: subtleEvents,
    });
    expect(mastered).toHaveLength(2);
    let masteredPeak = 0;
    for (let i = 0; i < mastered[0].length; i += 1) {
      masteredPeak = Math.max(masteredPeak, Math.abs(mastered[0][i]), Math.abs(mastered[1][i]));
    }
    expect(masteredPeak).toBeGreaterThan(0.05);
    expect(masteredPeak).toBeLessThanOrEqual(1);
  });

  it("detects ~120 BPM and monotonic beat timestamps from a synthetic 120 BPM kick-pulse PCM signal", () => {
    const sampleRate = 24_000;
    const durationSec = 8;
    const totalSamples = sampleRate * durationSec;
    const mono = new Float32Array(totalSamples);

    const beatIntervalSamples = Math.round(sampleRate * 0.5); // 120 BPM = 500ms
    const kickLen = Math.round(sampleRate * 0.14);

    for (let beatStart = 0; beatStart < totalSamples; beatStart += beatIntervalSamples) {
      let phase = 0;
      for (let i = 0; i < kickLen && beatStart + i < totalSamples; i += 1) {
        const t = i / sampleRate;
        const freq = 52 + 88 * Math.exp(-t * 32);
        phase += (2 * Math.PI * freq) / sampleRate;
        mono[beatStart + i] += Math.sin(phase) * Math.exp(-t * 16) * 0.85;
      }
    }

    const detected = detectBeatsFromPcm(mono, sampleRate);
    expect(Math.abs(detected.bpm - 120)).toBeLessThanOrEqual(4);
    expect(detected.beatTimestampsMs.length).toBeGreaterThanOrEqual(12);
    for (let i = 1; i < detected.beatTimestampsMs.length; i += 1) {
      expect(detected.beatTimestampsMs[i]).toBeGreaterThan(detected.beatTimestampsMs[i - 1]);
    }
  });

  it("decodes an uploaded WAV Blob into a validated user-upload BgmTrack with auto-detected beats", async () => {
    const sampleRate = 24_000;
    const durationSec = 6;
    const totalSamples = sampleRate * durationSec;
    const pcm = new Int16Array(totalSamples);
    const beatIntervalSamples = Math.round(sampleRate * 0.5); // 120 BPM
    const kickLen = Math.round(sampleRate * 0.12);

    for (let beatStart = 0; beatStart < totalSamples; beatStart += beatIntervalSamples) {
      let phase = 0;
      for (let i = 0; i < kickLen && beatStart + i < totalSamples; i += 1) {
        const t = i / sampleRate;
        const freq = 55 + 85 * Math.exp(-t * 30);
        phase += (2 * Math.PI * freq) / sampleRate;
        const sample = Math.sin(phase) * Math.exp(-t * 18) * 0.8;
        pcm[beatStart + i] = Math.round(sample * 32767);
      }
    }

    const wavBytes = encodePcm16Wav(pcm, sampleRate, 1);
    const blob = new Blob([new Uint8Array(wavBytes)], { type: "audio/wav" });

    const track = await decodeUploadedBgmFile(blob, "sunset_house_mix_120.wav");
    expect(track.license).toBe("user-upload");
    expect(track.title).toBe("sunset house mix 120");
    expect(Math.abs(track.bpm - 120)).toBeLessThanOrEqual(4);
    expect(track.durationMs).toBeGreaterThanOrEqual(5900);
    expect(track.beatTimestampsMs.length).toBeGreaterThanOrEqual(8);
    expect(track.urlOrPath.length).toBeGreaterThan(0);
  });
});

describe("mp4-exporter.ts — mp4-muxer faststart ISO-BMFF muxing & bundle export", () => {
  it("muxes raw H.264 video + AAC audio chunks into a valid +faststart MP4 via mp4-muxer", () => {
    const frameDurationUs = Math.round(1_000_000 / CANVAS_FPS);
    const fakeKeyFrame = new Uint8Array([0x00, 0x00, 0x00, 0x05, 0x65, 0x88, 0x84, 0x21, 0xa0]);
    const fakeDeltaFrame = new Uint8Array([0x00, 0x00, 0x00, 0x04, 0x41, 0x9a, 0x22, 0x10]);
    const fakeAacFrame = new Uint8Array([0x21, 0x10, 0x04, 0x60, 0x8c, 0x1c]);

    const videoChunks = Array.from({ length: 10 }, (_, idx) => ({
      data: idx === 0 ? fakeKeyFrame : fakeDeltaFrame,
      type: (idx === 0 ? "key" : "delta") as "key" | "delta",
      timestampUs: idx * frameDurationUs,
      durationUs: frameDurationUs,
    }));

    const aacDurationUs = Math.round((1024 / 48000) * 1_000_000);
    const audioChunks = Array.from({ length: 15 }, (_, idx) => ({
      data: fakeAacFrame,
      type: "key" as const,
      timestampUs: idx * aacDurationUs,
      durationUs: aacDurationUs,
    }));

    const mp4Bytes = muxEncodedChunksToMp4(videoChunks, audioChunks, {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      fps: CANVAS_FPS,
      audio: {
        sampleRate: 48000,
        numberOfChannels: 2,
      },
    });

    expect(mp4Bytes.byteLength).toBeGreaterThan(512);

    const ftypOffset = findAsciiBoxOffset(mp4Bytes, "ftyp");
    const moovOffset = findAsciiBoxOffset(mp4Bytes, "moov");
    const mdatOffset = findAsciiBoxOffset(mp4Bytes, "mdat");
    const avc1Offset = findAsciiBoxOffset(mp4Bytes, "avc1");
    const mp4aOffset = findAsciiBoxOffset(mp4Bytes, "mp4a");

    expect(ftypOffset).toBe(4);
    expect(moovOffset).toBeGreaterThan(ftypOffset);
    expect(mdatOffset).toBeGreaterThan(moovOffset); // fastStart: moov precedes mdat!
    expect(avc1Offset).toBeGreaterThan(0);
    expect(mp4aOffset).toBeGreaterThan(0);
    expect(typeof isWebCodecsSupported()).toBe("boolean");
  });

  it("formats social caption text and exports Caption-Sosmed.txt bundle cleanly", async () => {
    const project = createDefaultProjectState({
      name: "BSD Tropical Villa",
      socialCaptionText: "Villa tropis 2 lantai siap huni di BSD City.",
      hashtags: ["PropertiBSD", "#RumahDijual"],
    });

    const formatted = formatSocialCaptionTxt(project);
    expect(formatted).toContain("Villa tropis 2 lantai");
    expect(formatted).toContain("#PropertiBSD #RumahDijual");

    const events: string[] = [];
    const bundle = await exportProjectBundleInBrowser({
      project,
      options: {
        includeMaster: false,
        includeAbHooks: false,
        includeCleanNoText: false,
        includeSocialCaptionTxt: true,
      },
      onProgress: (ev) => events.push(ev.stage),
    });

    expect(bundle.socialCaptionTxt?.fileName).toBe("Caption-Sosmed.txt");
    expect(bundle.socialCaptionTxt?.byteLength).toBeGreaterThan(20);
    expect(await bundle.socialCaptionTxt!.blob.text()).toBe(formatted);
    expect(bundle.summary.verified).toBe(true);
    expect(events[0]).toBe("preparing");
    expect(events[events.length - 1]).toBe("completed");
  });

  it("validates new visual/provider/cover schemas and exports Cover-Poster.jpg centered in Instagram 4:5 grid safe zone", async () => {
    expect(ColorGradePresetSchema.options).toEqual([
      "original",
      "airy-daylight",
      "golden-hour",
      "architectural-crisp",
      "warm-editorial",
    ]);
    expect(ShotFitModeSchema.options).toEqual(["cover", "frosted-contain"]);
    expect(CreativeProviderSchema.options).toEqual([
      "offline",
      "gemini",
      "openai",
      "anthropic",
      "openrouter",
    ]);
    expect(VoiceProviderSchema.options).toEqual([
      "gemini",
      "elevenlabs",
      "openai",
      "upload",
      "fake",
    ]);

    const parsedOptions = ExportOptionsSchema.parse({
      outputDir: "/tmp/out",
      includeMaster: false,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: true,
      includeCoverPoster: true,
    });
    expect(parsedOptions.includeCoverPoster).toBe(true);

    const parsedSummary = ExportArtifactSummarySchema.parse({
      coverPosterJpgPath: "Cover-Poster.jpg",
      encoderUsed: "webcodecs",
      durationMs: 12_000,
      verified: true,
    });
    expect(parsedSummary.coverPosterJpgPath).toBe("Cover-Poster.jpg");

    // Mock OffscreenCanvas to verify renderCoverPosterBlob & bundle integration in Node
    const origOffscreen = (globalThis as Record<string, unknown>).OffscreenCanvas;
    let recordedCtx: ReturnType<typeof createRecordingContext2D> | null = null;
    let capturedConvertOpts: { type?: string; quality?: number } | undefined;

    class MockOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        recordedCtx = createRecordingContext2D(this.width, this.height);
        return recordedCtx;
      }
      async convertToBlob(opts?: { type?: string; quality?: number }) {
        capturedConvertOpts = opts;
        return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])], {
          type: opts?.type ?? "image/jpeg",
        });
      }
    }

    (globalThis as Record<string, unknown>).OffscreenCanvas = MockOffscreenCanvas;
    try {
      const project = createDefaultProjectState({
        name: "Kemang Architectural Villa",
        colorGrade: "golden-hour",
        scenes: [
          {
            ...makeScene("hook-1", 0, "Hunian tropis modern di Kemang Selatan."),
            beatRole: "hook",
            blockType: "hook-classic",
            headlineText: "Villa Tropis Kemang",
            textZone: "upper",
          },
        ],
      });

      const directBlob = await renderCoverPosterBlob({ project });
      expect(directBlob.type).toBe("image/jpeg");
      expect(capturedConvertOpts).toEqual({ type: "image/jpeg", quality: 0.92 });
      expect(recordedCtx).not.toBeNull();

      // Settled headline should sit cleanly inside Instagram 4:5 profile grid safe zone y:[285..1635]
      const headlineCall = recordedCtx!.textCalls.find(
        (c) => c.fontSize >= 50 && c.text.toLowerCase().includes("tropis"),
      );
      expect(headlineCall).toBeDefined();
      expect(headlineCall!.box.top).toBeGreaterThanOrEqual(285);
      expect(headlineCall!.box.bottom).toBeLessThanOrEqual(1635);

      // Full bundle integration with includeCoverPoster: true
      const bundle = await exportProjectBundleInBrowser({
        project,
        options: {
          includeMaster: false,
          includeAbHooks: false,
          includeCleanNoText: false,
          includeSocialCaptionTxt: true,
          includeCoverPoster: true,
        },
      });

      expect(bundle.coverPosterJpg?.fileName).toBe("Cover-Poster.jpg");
      expect(bundle.coverPosterJpg?.variant).toBe("cover");
      expect(bundle.coverPosterJpg?.mimeType).toBe("image/jpeg");
      expect(bundle.summary.coverPosterJpgPath).toBe("Cover-Poster.jpg");
      expect(bundle.files.some((f) => f.fileName === "Cover-Poster.jpg")).toBe(true);
    } finally {
      if (origOffscreen === undefined) {
        delete (globalThis as Record<string, unknown>).OffscreenCanvas;
      } else {
        (globalThis as Record<string, unknown>).OffscreenCanvas = origOffscreen;
      }
    }
  });
});


describe("indexeddb-store.ts — BrowserProjectStore persistence with memory fallback", () => {
  it("persists projects, brand kits, and TTS cache with automatic revision tracking", async () => {
    const store = new BrowserProjectStore({ forceMemory: true });
    expect(store.storageMode).toBe("memory");

    const p1 = createDefaultProjectState({ id: "proj-1", name: "Navapark BSD" });
    const saved1 = await store.saveProject(p1);
    expect(saved1.revision).toBe(1);

    const saved2 = await store.saveProject({ ...p1, name: "Navapark BSD Updated" });
    expect(saved2.revision).toBe(2);

    const loaded = await store.loadProject("proj-1");
    expect(loaded?.name).toBe("Navapark BSD Updated");
    expect(loaded?.revision).toBe(2);

    const summaries = await store.listProjects();
    expect(summaries).toHaveLength(1);
    expect(summaries[0].id).toBe("proj-1");

    const kit = createDefaultBrandKit({ id: "kit-luxury", name: "Gold Atelier" });
    await store.saveBrandKit(kit);
    expect((await store.listBrandKits()).map((k) => k.id)).toEqual(["kit-luxury"]);

    await store.setCachedTts("sha-key-1", {
      cacheKey: "sha-key-1",
      modelUsed: "gemini-3.8-flash-tts",
      audioFormat: "wav",
      sampleRateHz: 48000,
      totalDurationMs: 2500,
      audioBase64: "UklGRg==",
      sceneTimings: [{ sceneId: "s1", startMs: 0, endMs: 2500 }],
      captionCues: [],
      timingMode: "measured",
    });

    const cached = await store.getCachedTts("sha-key-1");
    expect(cached?.modelUsed).toBe("gemini-3.8-flash-tts");

    expect((await store.deleteProject("proj-1")).deleted).toBe(true);
    expect(await store.loadProject("proj-1")).toBeNull();
    expect((await store.deleteBrandKit("kit-luxury")).deleted).toBe(true);

    await store.clearAll();
    expect(await store.getCachedTts("sha-key-1")).toBeNull();
  });

  it("preserves projectKind ('carousel', 'reel', 'flyer', and undefined) in BrowserProjectStore.listProjects()", async () => {
    expect(ProjectKindSchema.options).toEqual(["reel", "carousel", "flyer"]);

    const store = new BrowserProjectStore({ forceMemory: true });
    const carouselProject = createDefaultProjectState({
      id: "proj-carousel-1",
      name: "Kemang Villa E-Brochure",
      projectKind: "carousel",
    });
    const reelProject = createDefaultProjectState({
      id: "proj-reel-1",
      name: "Kemang Villa Tour Reel",
      projectKind: "reel",
    });
    const flyerProject = createDefaultProjectState({
      id: "proj-flyer-1",
      name: "Kemang Villa One-Sheet Poster",
      projectKind: "flyer",
    });
    const legacyProject = createDefaultProjectState({
      id: "proj-legacy-1",
      name: "Legacy Listing",
    });

    expect(carouselProject.projectKind).toBe("carousel");
    expect(reelProject.projectKind).toBe("reel");
    expect(flyerProject.projectKind).toBe("flyer");
    expect(legacyProject.projectKind).toBeUndefined();

    await store.saveProject(carouselProject);
    await store.saveProject(reelProject);
    await store.saveProject(flyerProject);
    await store.saveProject(legacyProject);

    const summaries = await store.listProjects();
    expect(summaries).toHaveLength(4);
    for (const summary of summaries) {
      expect(() => ProjectSummarySchema.parse(summary)).not.toThrow();
    }

    const byId = new Map(summaries.map((s) => [s.id, s]));
    expect(byId.get("proj-carousel-1")?.projectKind).toBe("carousel");
    expect(byId.get("proj-reel-1")?.projectKind).toBe("reel");
    expect(byId.get("proj-flyer-1")?.projectKind).toBe("flyer");
    expect(byId.get("proj-legacy-1")?.projectKind).toBeUndefined();
  });
});

describe("zip-writer.ts & SRT / Aspect-Ratio Export", () => {
  it("validates aspect ratio, captionStyle, focalPoint, and SRT export schemas", () => {
    expect(AspectRatioPresetSchema.options).toEqual(["9:16", "4:5", "16:9"]);
    expect(CaptionStyleSchema.options).toEqual(["sentence", "karaoke"]);
    expect(ASPECT_RATIO_DIMENSIONS).toEqual({
      "9:16": { width: 1080, height: 1920 },
      "4:5": { width: 1080, height: 1350 },
      "16:9": { width: 1920, height: 1080 },
    });
    expect(resolveAspectRatioDimensions()).toEqual({ width: 1080, height: 1920 });
    expect(resolveAspectRatioDimensions("4:5")).toEqual({ width: 1080, height: 1350 });
    expect(resolveAspectRatioDimensions("16:9")).toEqual({ width: 1920, height: 1080 });

    const shot = TimelineShotSchema.parse({
      id: "shot-fp",
      sceneId: "s1",
      assetId: "a1",
      kind: "photo",
      timelineStartMs: 0,
      timelineEndMs: 2000,
      sourceStartMs: 0,
      sourceEndMs: 2000,
      punchIn: 1,
      focalPoint: { x: 0.25, y: 0.75 },
      transitionIn: "cut",
      pinned: false,
    });
    expect(shot.focalPoint).toEqual({ x: 0.25, y: 0.75 });

    const defaultProj = createDefaultProjectState();
    expect(defaultProj.aspectRatio).toBeUndefined();
    expect(defaultProj.captionStyle).toBeUndefined();

    const customProj = createDefaultProjectState({
      aspectRatio: "16:9",
      captionStyle: "karaoke",
    });
    expect(customProj.aspectRatio).toBe("16:9");
    expect(customProj.captionStyle).toBe("karaoke");

    const parsedExportOpts = ExportOptionsSchema.parse({
      outputDir: "/tmp/out",
      includeMaster: false,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: true,
      includeSubtitlesSrt: true,
    });
    expect(parsedExportOpts.includeSubtitlesSrt).toBe(true);

    const parsedSummary = ExportArtifactSummarySchema.parse({
      subtitlesSrtPath: "Subtitles.srt",
      encoderUsed: "webcodecs",
      durationMs: 5000,
      verified: true,
    });
    expect(parsedSummary.subtitlesSrtPath).toBe("Subtitles.srt");
  });

  it("computes standard IEEE 802.3 CRC-32 and writes valid PKZIP STORE archives with UTF-8 flag", async () => {
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    expect(computeCrc32(new Uint8Array(0))).toBe(0x00000000);
    expect(computeCrc32(encoder.encode("123456789"))).toBe(0xcbf43926);

    const fileA = encoder.encode("Hello Kemang Villa!\n");
    const fileB = new Uint8Array([0x00, 0x01, 0x02, 0xfe, 0xff]);
    const zipBytes = createZipArchive([
      { fileName: "Caption-Sosmed.txt", data: fileA, modifiedAt: new Date(2026, 5, 15, 10, 30, 0) },
      { fileName: "Subtitles.srt", data: fileB, modifiedAt: new Date(2026, 5, 15, 10, 30, 0) },
    ]);

    const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);

    // Local File Header #1 signature, UTF-8 flag (0x0800), STORE method (0x0000), CRC-32
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(6, true)).toBe(0x0800);
    expect(view.getUint16(8, true)).toBe(0x0000);
    expect(view.getUint32(14, true)).toBe(computeCrc32(fileA));
    const name1Len = view.getUint16(26, true);
    const name1 = decoder.decode(zipBytes.subarray(30, 30 + name1Len));
    expect(name1).toBe("Caption-Sosmed.txt");
    const payload1 = zipBytes.subarray(30 + name1Len, 30 + name1Len + fileA.byteLength);
    expect(payload1).toEqual(fileA);

    // End of Central Directory Record (EOCD) at tail (22 bytes)
    const eocdOffset = zipBytes.byteLength - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);

    const cdOffset = view.getUint32(eocdOffset + 16, true);
    expect(view.getUint32(cdOffset, true)).toBe(0x02014b50);
    expect(view.getUint16(cdOffset + 8, true)).toBe(0x0800);
    expect(view.getUint16(cdOffset + 10, true)).toBe(0x0000);

    // Inspect both entry names in central directory
    const parsedNames: string[] = [];
    let cursor = cdOffset;
    for (let i = 0; i < 2; i += 1) {
      expect(view.getUint32(cursor, true)).toBe(0x02014b50);
      const nLen = view.getUint16(cursor + 28, true);
      parsedNames.push(decoder.decode(zipBytes.subarray(cursor + 46, cursor + 46 + nLen)));
      cursor += 46 + nLen;
    }
    expect(parsedNames).toEqual(["Caption-Sosmed.txt", "Subtitles.srt"]);

    // bundleExportFilesToZipBlob produces a valid application/zip Blob
    const zipBlob = await bundleExportFilesToZipBlob([
      { fileName: "Caption-Sosmed.txt", blob: new Blob([fileA], { type: "text/plain" }) },
      { fileName: "Subtitles.srt", blob: new Blob([fileB], { type: "application/x-subrip" }) },
    ]);
    expect(zipBlob.type).toBe("application/zip");
    expect(zipBlob.size).toBe(zipBytes.byteLength);
    const blobBytes = new Uint8Array(await zipBlob.arrayBuffer());
    const blobView = new DataView(blobBytes.buffer);
    expect(blobView.getUint32(0, true)).toBe(0x04034b50);
    expect(blobView.getUint32(blobBytes.byteLength - 22, true)).toBe(0x06054b50);
  });

  it("formats standard SubRip .srt captions and emits Subtitles.srt ONLY when includeSubtitlesSrt is true", async () => {
    expect(formatSubtitlesSrt([])).toBe("");
    expect(
      formatSubtitlesSrt([
        {
          id: "blank",
          sceneId: "s1",
          text: "   ",
          startMs: 0,
          endMs: 1000,
          timingMode: "estimated",
        },
      ]),
    ).toBe("");

    const cues: CaptionCue[] = [
      {
        id: "c2",
        sceneId: "s2",
        text: "Private infinity pool with marble deck.",
        startMs: 3661_250,
        endMs: 3665_500,
        timingMode: "measured",
      },
      {
        id: "c1",
        sceneId: "s1",
        text: "Tropical villa in Kemang Selatan.",
        startMs: 0,
        endMs: 2450,
        timingMode: "measured",
      },
    ];

    const srt = formatSubtitlesSrt(cues);
    expect(srt).toBe(
      "1\n00:00:00,000 --> 00:00:02,450\nTropical villa in Kemang Selatan.\n\n" +
        "2\n01:01:01,250 --> 01:01:05,500\nPrivate infinity pool with marble deck.\n",
    );

    const project = createDefaultProjectState({
      name: "Kemang Villa",
      aspectRatio: "4:5",
      captionStyle: "karaoke",
      socialCaptionText: "Villa tropis modern di Kemang.",
      captionCues: cues,
    });

    // Default without includeSubtitlesSrt omits Subtitles.srt
    const defaultBundle = await exportProjectBundleInBrowser({
      project,
      options: {
        includeMaster: false,
        includeAbHooks: false,
        includeCleanNoText: false,
        includeSocialCaptionTxt: true,
      },
    });
    expect(defaultBundle.subtitlesSrt).toBeUndefined();
    expect(defaultBundle.summary.subtitlesSrtPath).toBeUndefined();
    expect(defaultBundle.files.map((f) => f.fileName)).toEqual(["Caption-Sosmed.txt"]);

    // With includeSubtitlesSrt: true emits Subtitles.srt
    const srtBundle = await exportProjectBundleInBrowser({
      project,
      options: {
        includeMaster: false,
        includeAbHooks: false,
        includeCleanNoText: false,
        includeSocialCaptionTxt: true,
        includeSubtitlesSrt: true,
      },
    });
    expect(srtBundle.subtitlesSrt?.fileName).toBe("Subtitles.srt");
    expect(srtBundle.subtitlesSrt?.mimeType).toBe("application/x-subrip");
    expect(srtBundle.subtitlesSrt?.variant).toBe("srt");
    expect(srtBundle.summary.subtitlesSrtPath).toBe("Subtitles.srt");
    expect(await srtBundle.subtitlesSrt!.blob.text()).toBe(srt);
    expect(srtBundle.files.map((f) => f.fileName)).toEqual(["Caption-Sosmed.txt", "Subtitles.srt"]);
  });
});

describe("renderCarouselExportFiles & Carousel/PDF bundle export", () => {
  it("exports Carousel-4x5-01..N.jpg, Carousel-9x16-01..N.jpg, and valid %PDF-1.4 E-Brochure-Carousel.pdf", async () => {
    const project = createDefaultProjectState({
      name: "Kemang Architectural Villa",
      locale: "id-ID",
      lookId: "luxury-editorial",
      propertySpec: {
        title: "Villa Tropis Modern Kemang Selatan",
        propertyType: "Villa",
        listingMode: "sale",
        location: "Kemang Selatan, Jakarta Selatan",
        priceDisplay: "Rp 8,9 Miliar",
        priceNumeric: 8_900_000_000,
        landAreaSqm: 320,
        buildingAreaSqm: 410,
        bedrooms: 4,
        bathrooms: 4,
        carports: 2,
        certificate: "SHM",
        highlights: [
          "Private infinity pool dengan dek kayu ulin",
          "Living room double-height penuh cahaya alami",
          "Dapur bersih & kotor marmer impor",
        ],
        facilities: ["One-gate security 24 jam", "Clubhouse & taman bermain"],
        accessPoints: [
          { label: "Tol JORR TB Simatupang", minutes: 7 },
          { label: "MRT Cipete Raya", minutes: 9 },
        ],
        promoText: "Free BPHTB + Smart Home",
      },
      assets: [
        {
          id: "a_facade",
          fileName: "facade.jpg",
          kind: "photo",
          sha256: "1".repeat(64),
          width: 1920,
          height: 1080,
          durationMs: 0,
          rotationDeg: 0,
          inferredCategory: "facade",
        },
        {
          id: "a_pool",
          fileName: "pool.jpg",
          kind: "photo",
          sha256: "2".repeat(64),
          width: 1920,
          height: 1080,
          durationMs: 0,
          rotationDeg: 0,
          inferredCategory: "pool",
        },
        {
          id: "a_living",
          fileName: "living.jpg",
          kind: "photo",
          sha256: "3".repeat(64),
          width: 1920,
          height: 1080,
          durationMs: 0,
          rotationDeg: 0,
          inferredCategory: "living",
        },
      ],
    });

    const result = await renderCarouselExportFiles({
      project,
      include4x5: true,
      include9x16: true,
      includePdf: true,
    });

    const slideCount = result.jpg4x5.length;
    expect(slideCount).toBeGreaterThanOrEqual(6);
    expect(result.jpg9x16).toHaveLength(slideCount);
    expect(result.pdfFile).toBeDefined();
    expect(result.files).toHaveLength(slideCount * 2 + 1);

    // Verify 4:5 JPEG files and dimensions
    for (let i = 0; i < slideCount; i += 1) {
      const padded = String(i + 1).padStart(2, "0");
      const f45 = result.jpg4x5[i];
      expect(f45.fileName).toBe(`Carousel-4x5-${padded}.jpg`);
      expect(f45.mimeType).toBe("image/jpeg");
      expect(f45.variant).toBe("carousel-4x5");
      expect(f45.byteLength).toBeGreaterThan(0);
      const dims45 = parseJpegDimensions(new Uint8Array(await f45.blob.arrayBuffer()));
      expect(dims45).toEqual({ width: 1080, height: 1350, components: 3 });

      const f916 = result.jpg9x16[i];
      expect(f916.fileName).toBe(`Carousel-9x16-${padded}.jpg`);
      expect(f916.mimeType).toBe("image/jpeg");
      expect(f916.variant).toBe("carousel-9x16");
      expect(f916.byteLength).toBeGreaterThan(0);
      const dims916 = parseJpegDimensions(new Uint8Array(await f916.blob.arrayBuffer()));
      expect(dims916).toEqual({ width: 1080, height: 1920, components: 3 });
    }

    // Verify valid %PDF-1.4 E-Brochure-Carousel.pdf
    expect(result.pdfFile!.fileName).toBe("E-Brochure-Carousel.pdf");
    expect(result.pdfFile!.mimeType).toBe("application/pdf");
    expect(result.pdfFile!.variant).toBe("carousel-pdf");
    const pdfBytes = new Uint8Array(await result.pdfFile!.blob.arrayBuffer());
    const pdfLatin1 = new TextDecoder("latin1").decode(pdfBytes);
    expect(pdfLatin1.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdfLatin1).toContain(`/Count ${slideCount}`);
    expect(pdfLatin1).toContain("/Filter /DCTDecode");
    expect(pdfLatin1.trimEnd().endsWith("%%EOF")).toBe(true);

    // PDF-only mode generates E-Brochure-Carousel.pdf internally without pushing Carousel-4x5-*.jpg into files
    const pdfOnly = await renderCarouselExportFiles({
      project,
      include4x5: false,
      include9x16: false,
      includePdf: true,
    });
    expect(pdfOnly.jpg4x5).toHaveLength(0);
    expect(pdfOnly.jpg9x16).toHaveLength(0);
    expect(pdfOnly.pdfFile?.fileName).toBe("E-Brochure-Carousel.pdf");
    expect(pdfOnly.files.map((f) => f.fileName)).toEqual(["E-Brochure-Carousel.pdf"]);

    // Full bundle wiring via exportProjectBundleInBrowser
    const bundle = await exportProjectBundleInBrowser({
      project,
      options: {
        includeMaster: false,
        includeAbHooks: false,
        includeCleanNoText: false,
        includeSocialCaptionTxt: true,
        includeCarousel4x5: true,
        includeCarousel9x16: true,
        includeCarouselPdf: true,
      },
    });
    expect(bundle.carousel4x5Jpgs).toHaveLength(slideCount);
    expect(bundle.carousel9x16Jpgs).toHaveLength(slideCount);
    expect(bundle.carouselPdf?.fileName).toBe("E-Brochure-Carousel.pdf");
    expect(bundle.summary.carousel4x5Count).toBe(slideCount);
    expect(bundle.summary.carousel9x16Count).toBe(slideCount);
    expect(bundle.summary.carouselPdfPath).toBe("E-Brochure-Carousel.pdf");
    expect(bundle.summary.verified).toBe(true);

    // Default bundle without carousel flags leaves carousel outputs untouched / undefined
    const defaultBundle = await exportProjectBundleInBrowser({
      project,
      options: {
        includeMaster: false,
        includeAbHooks: false,
        includeCleanNoText: false,
        includeSocialCaptionTxt: true,
      },
    });
    expect(defaultBundle.carousel4x5Jpgs).toBeUndefined();
    expect(defaultBundle.carousel9x16Jpgs).toBeUndefined();
    expect(defaultBundle.carouselPdf).toBeUndefined();
    expect(defaultBundle.summary.carousel4x5Count).toBeUndefined();
    expect(defaultBundle.summary.carousel9x16Count).toBeUndefined();
    expect(defaultBundle.summary.carouselPdfPath).toBeUndefined();
    expect(defaultBundle.files.map((f) => f.fileName)).toEqual(["Caption-Sosmed.txt"]);
  });

  it("applies seamless split pair across Slide 1 (left-half) and Slide 2 (right-half) when rendering on canvas", async () => {
    const origOffscreen = (globalThis as Record<string, unknown>).OffscreenCanvas;
    const recordedContexts: Array<ReturnType<typeof createRecordingContext2D>> = [];

    class MockCarouselOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        const ctx = createRecordingContext2D(this.width, this.height);
        recordedContexts.push(ctx);
        return ctx;
      }
      async convertToBlob(opts?: { type?: string }) {
        return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
          type: opts?.type ?? "image/jpeg",
        });
      }
    }

    (globalThis as Record<string, unknown>).OffscreenCanvas = MockCarouselOffscreenCanvas;
    try {
      const heroAssetId = "hero_facade";
      const project = createDefaultProjectState({
        name: "Seamless Split Villa",
        locale: "en-US",
        assets: [
          {
            id: heroAssetId,
            fileName: "facade.jpg",
            kind: "photo",
            sha256: "a".repeat(64),
            width: 2400,
            height: 1350,
            durationMs: 0,
            rotationDeg: 0,
            inferredCategory: "facade",
          },
          {
            id: "room_living",
            fileName: "living.jpg",
            kind: "photo",
            sha256: "b".repeat(64),
            width: 1920,
            height: 1080,
            durationMs: 0,
            rotationDeg: 0,
            inferredCategory: "living",
          },
        ],
      });

      const fakeHeroEl = { width: 2400, height: 1350 } as unknown as HTMLImageElement;
      const fakeLivingEl = { width: 1920, height: 1080 } as unknown as HTMLImageElement;
      const mediaMap = new Map([
        [heroAssetId, { kind: "photo" as const, element: fakeHeroEl, width: 2400, height: 1350 }],
        ["room_living", { kind: "photo" as const, element: fakeLivingEl, width: 1920, height: 1080 }],
      ]);

      const res = await renderCarouselExportFiles({
        project,
        include4x5: true,
        include9x16: false,
        includePdf: false,
        mediaByAssetId: mediaMap,
      });

      expect(res.jpg4x5.length).toBeGreaterThanOrEqual(6);
      expect(recordedContexts.length).toBe(res.jpg4x5.length);

      const slide1Draw = recordedContexts[0].ops.find((op) => op.type === "drawImage");
      const slide2Draw = recordedContexts[1].ops.find((op) => op.type === "drawImage");
      expect(slide1Draw?.type).toBe("drawImage");
      expect(slide2Draw?.type).toBe("drawImage");
      if (slide1Draw?.type === "drawImage" && slide2Draw?.type === "drawImage") {
        expect(slide2Draw.args[0]).toBeCloseTo(slide1Draw.args[0] - 1080, 6);
        expect(slide2Draw.args[1]).toBeCloseTo(slide1Draw.args[1], 6);
        expect(slide2Draw.args[2]).toBeCloseTo(slide1Draw.args[2], 6);
        expect(slide2Draw.args[3]).toBeCloseTo(slide1Draw.args[3], 6);
      }

      // Verify customPaperColor, customBlockColor, customAccentColor on carouselDeck are forwarded to canvas export
      recordedContexts.length = 0;
      const customColorProject = createDefaultProjectState({
        ...project,
        carouselDeck: {
          enabled: true,
          previewFormat: "4:5",
          themePack: "botanical-estate",
          customPaperColor: "#18181B",
          customBlockColor: "#11423B",
          customAccentColor: "#5FA827",
          showBrandFooterBar: true,
          seamlessSplitPair: false,
          showSlideCounter: true,
          showSwipeHint: true,
          slides: [
            {
              id: "cslide_1",
              index: 0,
              role: "spec-card",
              slideLayout: "color-block-inset",
              assetId: heroAssetId,
              kickerText: "CUSTOM THEME",
              headlineText: "Botanical Villa",
              blockType: "headline-stack",
              textZone: "lower",
              provenance: "user-edited",
            },
          ],
        },
      });
      await renderCarouselExportFiles({
        project: customColorProject,
        include4x5: true,
        include9x16: false,
        includePdf: false,
        mediaByAssetId: mediaMap,
      });
      expect(recordedContexts).toHaveLength(1);
      expect(
        recordedContexts[0].ops.some((op) => op.type === "fillRect" && op.fillStyle === "#18181B"),
      ).toBe(true);
      expect(
        recordedContexts[0].ops.some((op) => op.type === "fillRect" && op.fillStyle === "#11423B"),
      ).toBe(true);
      expect(
        recordedContexts[0].textCalls.some((c) => c.fillStyle === "#5FA827"),
      ).toBe(true);
    } finally {
      if (origOffscreen === undefined) {
        delete (globalThis as Record<string, unknown>).OffscreenCanvas;
      } else {
        (globalThis as Record<string, unknown>).OffscreenCanvas = origOffscreen;
      }
    }
  });
});


describe("renderFlyerExportFiles & Single Flyer PNG/JPG/PDF/ZIP export", () => {
  it("builds spec-valid minimal PNG bytes with exact IHDR dimensions, valid CRC32 chunks, and inflatable zlib IDAT", () => {
    const png = createMinimalValidPngBytes(1080, 1350);
    // Standard 8-byte PNG signature
    expect(Array.from(png.subarray(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    const decoder = new TextDecoder("ascii");
    const chunks: Array<{ type: string; data: Uint8Array }> = [];
    let offset = 8;
    while (offset < png.byteLength) {
      const length = view.getUint32(offset, false);
      const type = decoder.decode(png.subarray(offset + 4, offset + 8));
      const data = png.subarray(offset + 8, offset + 8 + length);
      const storedCrc = view.getUint32(offset + 8 + length, false);
      const computedCrc = computeCrc32(png.subarray(offset + 4, offset + 8 + length));
      expect(storedCrc, `CRC32 mismatch on ${type}`).toBe(computedCrc);
      chunks.push({ type, data });
      offset += 12 + length;
    }

    expect(chunks.map((c) => c.type)).toEqual(["IHDR", "IDAT", "IEND"]);
    const ihdrView = new DataView(
      chunks[0].data.buffer,
      chunks[0].data.byteOffset,
      chunks[0].data.byteLength,
    );
    expect(ihdrView.getUint32(0, false)).toBe(1080);
    expect(ihdrView.getUint32(4, false)).toBe(1350);

    const inflated = inflateSync(chunks[1].data);
    expect(inflated.byteLength).toBe(1350 * (1 + 1080 * 3));
  });

  it("exports valid PNG, 4:5/1:1/9:16 JPGs, 1-page %PDF-1.4 Flyer-OneSheet.pdf, and bundles into PKZIP", async () => {
    const project = createDefaultProjectState({
      name: "Ubud Green Ridge Poster",
      projectKind: "flyer",
      locale: "id-ID",
      lookId: "luxury-editorial",
      propertySpec: {
        title: "Villa Lumina — Ubud Green Ridge",
        propertyType: "Villa",
        listingMode: "sale",
        location: "Ubud, Bali",
        priceDisplay: "Rp 6,8 M",
        priceNumeric: 6_800_000_000,
        landAreaSqm: 420,
        buildingAreaSqm: 310,
        bedrooms: 4,
        bathrooms: 4,
        carports: 2,
        certificate: "SHM",
        highlights: [
          "Infinity Pool 14m view lembah",
          "Ruang keluarga double-height jati",
        ],
        facilities: ["Smart Security 24/7"],
        accessPoints: [
          { label: "Sentra Ubud", minutes: 7 },
          { label: "Campuhan Ridge", minutes: 12 },
        ],
        promoText: "Free Biaya AJB",
      },
      assets: [
        {
          id: "f_facade",
          fileName: "facade.jpg",
          kind: "photo",
          sha256: "1".repeat(64),
          width: 1920,
          height: 1080,
          durationMs: 0,
          rotationDeg: 0,
          inferredCategory: "facade",
        },
        {
          id: "f_pool",
          fileName: "pool.jpg",
          kind: "photo",
          sha256: "2".repeat(64),
          width: 1920,
          height: 1080,
          durationMs: 0,
          rotationDeg: 0,
          inferredCategory: "pool",
        },
        {
          id: "f_living",
          fileName: "living.jpg",
          kind: "photo",
          sha256: "3".repeat(64),
          width: 1920,
          height: 1080,
          durationMs: 0,
          rotationDeg: 0,
          inferredCategory: "living",
        },
      ],
    });

    const result = await renderFlyerExportFiles({
      project,
      includePng: true,
      include4x5: true,
      include1x1: true,
      include9x16: true,
      includePdf: true,
    });

    expect(result.files).toHaveLength(5);
    expect(result.pngFile?.fileName).toBe("Poster-4x5.png");
    expect(result.pngFile?.mimeType).toBe("image/png");
    expect(result.pngFile?.variant).toBe("flyer-png");
    const pngBytes = new Uint8Array(await result.pngFile!.blob.arrayBuffer());
    expect(Array.from(pngBytes.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);

    expect(result.jpg4x5?.fileName).toBe("Poster-4x5.jpg");
    expect(result.jpg4x5?.variant).toBe("flyer-4x5");
    const bytes4x5 = new Uint8Array(await result.jpg4x5!.blob.arrayBuffer());
    expect([bytes4x5[0], bytes4x5[1]]).toEqual([0xff, 0xd8]);
    expect(parseJpegDimensions(bytes4x5)).toEqual({ width: 1080, height: 1350, components: 3 });

    expect(result.jpg1x1?.fileName).toBe("Poster-1x1.jpg");
    expect(result.jpg1x1?.variant).toBe("flyer-1x1");
    const bytes1x1 = new Uint8Array(await result.jpg1x1!.blob.arrayBuffer());
    expect([bytes1x1[0], bytes1x1[1]]).toEqual([0xff, 0xd8]);
    expect(parseJpegDimensions(bytes1x1)).toEqual({ width: 1080, height: 1080, components: 3 });

    expect(result.jpg9x16?.fileName).toBe("Poster-9x16.jpg");
    expect(result.jpg9x16?.variant).toBe("flyer-9x16");
    const bytes9x16 = new Uint8Array(await result.jpg9x16!.blob.arrayBuffer());
    expect([bytes9x16[0], bytes9x16[1]]).toEqual([0xff, 0xd8]);
    expect(parseJpegDimensions(bytes9x16)).toEqual({ width: 1080, height: 1920, components: 3 });

    expect(result.pdfFile?.fileName).toBe("Flyer-OneSheet.pdf");
    expect(result.pdfFile?.mimeType).toBe("application/pdf");
    expect(result.pdfFile?.variant).toBe("flyer-pdf");
    const pdfLatin1 = new TextDecoder("latin1").decode(
      new Uint8Array(await result.pdfFile!.blob.arrayBuffer()),
    );
    expect(pdfLatin1.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdfLatin1).toContain("/Count 1");
    expect(pdfLatin1).toContain("/Filter /DCTDecode");
    expect(pdfLatin1.trimEnd().endsWith("%%EOF")).toBe(true);

    // Bundle all 5 flyer files cleanly into PKZIP archive
    const zipBlob = await bundleExportFilesToZipBlob(result.files);
    expect(zipBlob.type).toBe("application/zip");
    const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
    const zipView = new DataView(zipBytes.buffer);
    expect(zipView.getUint32(0, true)).toBe(0x04034b50);
    const eocdOffset = zipBytes.byteLength - 22;
    expect(zipView.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(zipView.getUint16(eocdOffset + 8, true)).toBe(5);

    // PDF-only mode on 1:1 flyer creates only Flyer-OneSheet.pdf matching 1:1 dimensions
    const squarePdfOnly = await renderFlyerExportFiles({
      project: {
        ...project,
        flyerConfig: {
          enabled: true,
          layoutId: "triptych-stat-bar",
          format: "1:1",
          campaignTag: "just-listed",
          headlineText: "Square Villa Poster",
          provenance: "user-edited",
        },
      },
      includePdf: true,
    });
    expect(squarePdfOnly.files.map((f) => f.fileName)).toEqual(["Flyer-OneSheet.pdf"]);
    const squarePdfText = new TextDecoder("latin1").decode(
      new Uint8Array(await squarePdfOnly.pdfFile!.blob.arrayBuffer()),
    );
    expect(squarePdfText).toContain("/Width 1080 /Height 1080");

    // Full bundle wiring via exportProjectBundleInBrowser
    const bundle = await exportProjectBundleInBrowser({
      project,
      options: {
        includeMaster: false,
        includeAbHooks: false,
        includeCleanNoText: false,
        includeSocialCaptionTxt: true,
        includeFlyerPng: true,
        includeFlyer4x5: true,
        includeFlyer1x1: true,
        includeFlyer9x16: true,
        includeFlyerPdf: true,
      },
    });
    expect(bundle.flyerPng?.fileName).toBe("Poster-4x5.png");
    expect(bundle.flyer4x5Jpg?.fileName).toBe("Poster-4x5.jpg");
    expect(bundle.flyer1x1Jpg?.fileName).toBe("Poster-1x1.jpg");
    expect(bundle.flyer9x16Jpg?.fileName).toBe("Poster-9x16.jpg");
    expect(bundle.flyerPdf?.fileName).toBe("Flyer-OneSheet.pdf");
    expect(bundle.summary.flyerPngPath).toBe("Poster-4x5.png");
    expect(bundle.summary.flyer4x5JpgPath).toBe("Poster-4x5.jpg");
    expect(bundle.summary.flyer1x1JpgPath).toBe("Poster-1x1.jpg");
    expect(bundle.summary.flyer9x16JpgPath).toBe("Poster-9x16.jpg");
    expect(bundle.summary.flyerPdfPath).toBe("Flyer-OneSheet.pdf");
    expect(bundle.summary.verified).toBe(true);
  });

  it("renders flyer through OffscreenCanvas with custom palette & secondary assets when Canvas2D is available", async () => {
    const origOffscreen = (globalThis as Record<string, unknown>).OffscreenCanvas;
    const recordedContexts: Array<ReturnType<typeof createRecordingContext2D>> = [];
    const convertTypes: string[] = [];

    class MockFlyerOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        const ctx = createRecordingContext2D(this.width, this.height);
        recordedContexts.push(ctx);
        return ctx;
      }
      async convertToBlob(opts?: { type?: string }) {
        const mime = opts?.type ?? "image/png";
        convertTypes.push(mime);
        const bytes =
          mime === "image/png"
            ? createMinimalValidPngBytes(this.width, this.height)
            : new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
        return new Blob([bytes.slice().buffer], { type: mime });
      }
    }

    (globalThis as Record<string, unknown>).OffscreenCanvas = MockFlyerOffscreenCanvas;
    try {
      const fakeImg = { width: 1920, height: 1080 } as unknown as HTMLImageElement;
      const mediaMap = new Map([
        ["a1", { kind: "photo" as const, element: fakeImg, width: 1920, height: 1080 }],
        ["a2", { kind: "photo" as const, element: fakeImg, width: 1920, height: 1080 }],
        ["a3", { kind: "photo" as const, element: fakeImg, width: 1920, height: 1080 }],
      ]);
      const project = createDefaultProjectState({
        name: "Canvas Flyer Test",
        projectKind: "flyer",
        assets: [
          { id: "a1", fileName: "1.jpg", kind: "photo", sha256: "1".repeat(64), width: 1920, height: 1080, durationMs: 0, rotationDeg: 0, inferredCategory: "facade" },
          { id: "a2", fileName: "2.jpg", kind: "photo", sha256: "2".repeat(64), width: 1920, height: 1080, durationMs: 0, rotationDeg: 0, inferredCategory: "pool" },
          { id: "a3", fileName: "3.jpg", kind: "photo", sha256: "3".repeat(64), width: 1920, height: 1080, durationMs: 0, rotationDeg: 0, inferredCategory: "living" },
        ],
        flyerConfig: {
          enabled: true,
          layoutId: "triptych-stat-bar",
          format: "1:1",
          campaignTag: "open-house",
          customPaperColor: "#18181B",
          customBlockColor: "#11423B",
          customAccentColor: "#5FA827",
          primaryAssetId: "a1",
          secondaryAssetIds: ["a2", "a3"],
          headlineText: "Botanical Villa Showcase",
          provenance: "user-edited",
        },
      });

      const res = await renderFlyerExportFiles({
        project,
        includePng: true,
        include1x1: true,
        mediaByAssetId: mediaMap,
      });

      expect(res.pngFile?.fileName).toBe("Poster-1x1.png");
      expect(res.jpg1x1?.fileName).toBe("Poster-1x1.jpg");
      expect(convertTypes).toEqual(["image/png", "image/jpeg"]);
      expect(recordedContexts).toHaveLength(2);
      expect(recordedContexts[0].ops.filter((op) => op.type === "drawImage").length).toBeGreaterThanOrEqual(3);
      expect(recordedContexts[0].ops.some((op) => op.type === "fillRect" && op.fillStyle === "#18181B")).toBe(true);
      expect(recordedContexts[0].textCalls.every((c) => c.fontSize >= 26)).toBe(true);
    } finally {
      if (origOffscreen === undefined) {
        delete (globalThis as Record<string, unknown>).OffscreenCanvas;
      } else {
        (globalThis as Record<string, unknown>).OffscreenCanvas = origOffscreen;
      }
    }
  });
});

describe("Audit regression guards — mediaBlobs store, export integrity, AVC matrix, hook delta & audio safety", () => {
  it("supports putMediaBlob / getMediaBlob / deleteMediaBlob in memory mode and bumps DB version to 2", async () => {
    expect(REVS_INDEXEDDB_VERSION).toBe(2);
    const store = new BrowserProjectStore({ forceMemory: true });
    expect(await store.getMediaBlob("missing")).toBeNull();

    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    const blob = new Blob([payload], { type: "image/jpeg" });
    await store.putMediaBlob("asset-key-1", blob);

    const loaded = await store.getMediaBlob("asset-key-1");
    expect(loaded).not.toBeNull();
    expect(new Uint8Array(await loaded!.arrayBuffer())).toEqual(payload);

    await store.deleteMediaBlob("asset-key-1");
    expect(await store.getMediaBlob("asset-key-1")).toBeNull();
  });

  it("falls back to memory when indexedDB.open throws SecurityError and surfaces QuotaExceededError on readwrite commit", async () => {
    const origIdb = (globalThis as Record<string, unknown>).indexedDB;
    try {
      // 1. Synchronous SecurityError on open -> switches to memory fallback
      (globalThis as Record<string, unknown>).indexedDB = {
        open() {
          throw new Error("SecurityError: private mode");
        },
      };
      const privateStore = new BrowserProjectStore();
      await privateStore.putMediaBlob("k1", new Blob(["ok"], { type: "text/plain" }));
      expect(privateStore.storageMode).toBe("memory");
      expect(await (await privateStore.getMediaBlob("k1"))?.text()).toBe("ok");

      // 2. Successful open (verifies mediaBlobs store creation) + commit-time QuotaExceededError
      const createdStores: string[] = [];
      (globalThis as Record<string, unknown>).indexedDB = {
        open(_name: string, version: number) {
          expect(version).toBe(2);
          const req: Record<string, unknown> = {};
          const fakeDb = {
            objectStoreNames: {
              contains: (s: string) => createdStores.includes(s),
            },
            createObjectStore: (s: string) => {
              createdStores.push(s);
            },
            close: () => undefined,
            transaction: (_storeName: string, _mode: string) => {
              const tx: Record<string, unknown> = {
                error: Object.assign(new Error("Quota exceeded"), { name: "QuotaExceededError" }),
                objectStore: () => ({
                  put: () => {
                    const putReq: Record<string, unknown> = { result: "k-big" };
                    queueMicrotask(() => {
                      (putReq.onsuccess as (() => void) | undefined)?.();
                      queueMicrotask(() => {
                        (tx.onabort as (() => void) | undefined)?.();
                      });
                    });
                    return putReq;
                  },
                }),
              };
              return tx;
            },
          };
          req.result = fakeDb;
          queueMicrotask(() => {
            (req.onupgradeneeded as (() => void) | undefined)?.();
            (req.onsuccess as (() => void) | undefined)?.();
          });
          return req;
        },
      };
      const quotaStore = new BrowserProjectStore();
      await expect(
        quotaStore.putMediaBlob("k-big", new Blob(["huge"], { type: "application/octet-stream" })),
      ).rejects.toThrow(/quota/i);
      expect(createdStores).toContain("mediaBlobs");
    } finally {
      if (origIdb === undefined) {
        delete (globalThis as Record<string, unknown>).indexedDB;
      } else {
        (globalThis as Record<string, unknown>).indexedDB = origIdb;
      }
    }
  });

  it("marks summary.verified=false and encoderUsed='canvas2d' when 0 files are exported", async () => {
    const project = createDefaultProjectState({ name: "Empty Export" });
    const bundle = await exportProjectBundleInBrowser({
      project,
      options: {
        includeMaster: false,
        includeAbHooks: false,
        includeCleanNoText: false,
        includeSocialCaptionTxt: false,
      },
    });
    expect(bundle.files).toHaveLength(0);
    expect(bundle.summary.verified).toBe(false);
    expect(bundle.encoderUsed).toBe("canvas2d");
    expect(bundle.summary.encoderUsed).toBe("canvas2d");
  });

  it("selectSupportedAvcConfig honors L4.2/5.0/4.1/4.0 avc format, preferredEncoder, and throws when unsupported", async () => {
    const origVideoEncoder = (globalThis as Record<string, unknown>).VideoEncoder;
    try {
      const seen: VideoEncoderConfig[] = [];
      (globalThis as Record<string, unknown>).VideoEncoder = {
        isConfigSupported: async (cfg: VideoEncoderConfig) => {
          seen.push(cfg);
          return {
            supported:
              cfg.codec === "avc1.4d002a" && cfg.hardwareAcceleration === "prefer-software",
          };
        },
      };

      const swCfg = await selectSupportedAvcConfig(1080, 1920, 30, "software");
      expect(swCfg.codec).toBe("avc1.4d002a");
      expect(swCfg.hardwareAcceleration).toBe("prefer-software");
      expect((swCfg as VideoEncoderConfig & { avc?: { format: string } }).avc).toEqual({
        format: "avc",
      });
      expect(seen.every((c) => c.hardwareAcceleration === "prefer-software")).toBe(true);

      await expect(selectSupportedAvcConfig(1080, 1920, 30, "hardware")).rejects.toThrow(
        /no supported webcodecs/i,
      );
    } finally {
      if (origVideoEncoder === undefined) {
        delete (globalThis as Record<string, unknown>).VideoEncoder;
      } else {
        (globalThis as Record<string, unknown>).VideoEncoder = origVideoEncoder;
      }
    }
  });

  it("maps resolveSceneBounds by sceneId after reordering and offsets post-hook shots/bounds/captions via applyHookTimingDelta", () => {
    const s1 = makeScene("s1", 0, "Hook A");
    const s2 = makeScene("s2", 1, "Living room");
    const s3 = makeScene("s3", 2, "Contact us");
    const project = createDefaultProjectState({
      name: "Reorder Test",
      scenes: [s1, s2, s3],
      captionCues: [
        { id: "c1", sceneId: "s1", text: "Hook A", startMs: 0, endMs: 2000, timingMode: "measured" },
        { id: "c2", sceneId: "s2", text: "Living", startMs: 2000, endMs: 4500, timingMode: "measured" },
        { id: "c3", sceneId: "s3", text: "CTA", startMs: 4500, endMs: 6500, timingMode: "measured" },
      ],
      voiceResult: {
        cacheKey: "0".repeat(64),
        modelUsed: "test",
        audioFormat: "wav",
        sampleRateHz: 48000,
        totalDurationMs: 6500,
        sceneTimings: [
          { sceneId: "s1", startMs: 0, endMs: 2000 },
          { sceneId: "s2", startMs: 2000, endMs: 4500 },
          { sceneId: "s3", startMs: 4500, endMs: 6500 },
        ],
        captionCues: [],
        timingMode: "measured",
      },
    });

    const reorderedBounds = resolveSceneBounds(project, [s3, s1, s2], []);
    expect(reorderedBounds.map((b) => [b.scene.id, b.startMs, b.endMs])).toEqual([
      ["s3", 4500, 6500],
      ["s1", 0, 2000],
      ["s2", 2000, 4500],
    ]);

    const shifted = applyHookTimingDelta({
      project,
      scenes: [s1, s2, s3],
      shots: [
        {
          id: "sh1",
          sceneId: "s1",
          assetId: "a1",
          kind: "photo",
          timelineStartMs: 0,
          timelineEndMs: 2000,
          sourceStartMs: 0,
          sourceEndMs: 2000,
          punchIn: 1,
          kenBurns: "push-in",
          transitionIn: "cut",
          pinned: false,
        },
        {
          id: "sh2",
          sceneId: "s2",
          assetId: "a2",
          kind: "photo",
          timelineStartMs: 2000,
          timelineEndMs: 4500,
          sourceStartMs: 0,
          sourceEndMs: 2500,
          punchIn: 1,
          kenBurns: "push-in",
          transitionIn: "dissolve",
          pinned: false,
        },
      ],
      hookSceneId: "s1",
      hookStartMs: 0,
      hookEndMs: 2000,
      deltaMs: 750,
    });
    expect(shifted.shots[0].timelineEndMs).toBe(2750);
    expect(shifted.shots[1].timelineStartMs).toBe(2750);
    expect(shifted.shots[1].timelineEndMs).toBe(5250);
    expect(shifted.project.captionCues[0].endMs).toBe(2750);
    expect(shifted.project.captionCues[1].startMs).toBe(2750);
    expect(shifted.project.voiceResult!.sceneTimings[1].startMs).toBe(2750);
  });

  it("handles corrupt voice WAV, NaN duration/volume, and 24-bit WAV fallback via decodeAudioData without NaN or crash", async () => {
    const corruptVoice = new Uint8Array(64).fill(0xab);
    const mixed = await renderMasteredAudioPcm({
      voiceWavBytes: corruptVoice,
      bgmVolume: Number.NaN,
      totalDurationMs: Number.NaN,
      sampleRateHz: 24_000,
    });
    expect(mixed).toHaveLength(2);
    expect(mixed[0].length).toBe(24_000);
    expect(mixed[0].every((s) => Number.isFinite(s))).toBe(true);

    // 24-bit WAV header falls through decodeWavPcm16 into OfflineAudioContext.decodeAudioData
    const origOffline = (globalThis as Record<string, unknown>).OfflineAudioContext;
    let fallbackCalled = false;
    (globalThis as Record<string, unknown>).OfflineAudioContext = class {
      async decodeAudioData(): Promise<AudioBuffer> {
        fallbackCalled = true;
        const ch0 = new Float32Array(1200).fill(0.1);
        return {
          sampleRate: 48_000,
          length: 1200,
          duration: 1200 / 48_000,
          numberOfChannels: 1,
          getChannelData: () => ch0,
        } as unknown as AudioBuffer;
      }
    };
    try {
      // RIFF....WAVE with bitsPerSample=24 (rejected by PCM16 pure-TS decoder)
      const wav24 = new Uint8Array(44);
      wav24.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
      wav24.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
      wav24.set([0x66, 0x6d, 0x74, 0x20], 12); // fmt 
      const view = new DataView(wav24.buffer);
      view.setUint32(4, 36, true);
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true); // PCM
      view.setUint16(22, 1, true); // mono
      view.setUint32(24, 48_000, true);
      view.setUint16(34, 24, true); // 24-bit
      wav24.set([0x64, 0x61, 0x74, 0x61], 36); // data
      view.setUint32(40, 0, true);

      const out = await decodeCompressedAudioToWav(wav24);
      expect(fallbackCalled).toBe(true);
      expect(decodeWavPcm16(out).samples.length).toBe(1200);
    } finally {
      if (origOffline === undefined) {
        delete (globalThis as Record<string, unknown>).OfflineAudioContext;
      } else {
        (globalThis as Record<string, unknown>).OfflineAudioContext = origOffline;
      }
    }
  });

  it("falls back safely when flyerConfig has a corrupt format key", async () => {
    const project = createDefaultProjectState({
      name: "Corrupt Flyer Format",
      projectKind: "flyer",
      flyerConfig: {
        enabled: true,
        layoutId: "arch-edge-pills",
        format: "bad:key" as unknown as "4:5",
        campaignTag: "just-listed",
        headlineText: "Villa Sari",
        provenance: "user-edited",
      },
    });
    const res = await renderFlyerExportFiles({
      project,
      includePng: true,
      includePdf: true,
    });
    expect(res.pngFile?.fileName).toBe("Poster-4x5.png");
    expect(res.pdfFile?.fileName).toBe("Flyer-OneSheet.pdf");
    expect(res.files.every((f) => f.byteLength > 0)).toBe(true);
  });

  it("retries WebCodecs once forcing software encoding on runtime failure and does not retry when aborted", async () => {
    const g = globalThis as Record<string, unknown>;
    const origVE = g.VideoEncoder;
    const origVF = g.VideoFrame;
    const origAE = g.AudioEncoder;
    const origAD = g.AudioData;
    const origOC = g.OffscreenCanvas;
    const origEVC = g.EncodedVideoChunk;

    const configuredAccels: Array<string | undefined> = [];
    let closedFrames = 0;

    class MockEncodedVideoChunk {
      type: "key" | "delta";
      timestamp: number;
      duration: number;
      byteLength: number;
      private readonly raw: Uint8Array;
      constructor(init: { type: "key" | "delta"; timestamp: number; duration: number; data: Uint8Array }) {
        this.type = init.type;
        this.timestamp = init.timestamp;
        this.duration = init.duration;
        this.raw = init.data;
        this.byteLength = init.data.byteLength;
      }
      copyTo(dest: ArrayBufferView | ArrayBuffer) {
        if (dest instanceof ArrayBuffer) {
          new Uint8Array(dest).set(this.raw);
        } else {
          new Uint8Array(dest.buffer, dest.byteOffset, dest.byteLength).set(this.raw);
        }
      }
    }

    class MockOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return createRecordingContext2D(this.width, this.height);
      }
    }

    class MockVideoFrame {
      close() {
        closedFrames += 1;
      }
    }

    class MockAudioData {
      close() {
        // noop
      }
    }

    class MockAudioEncoder {
      state: CodecState = "unconfigured";
      encodeQueueSize = 0;
      static async isConfigSupported() {
        return { supported: false };
      }
      configure() {
        this.state = "configured";
      }
      encode() {
        // noop
      }
      async flush() {
        // noop
      }
      close() {
        this.state = "closed";
      }
    }

    class MockVideoEncoder {
      state: CodecState = "unconfigured";
      encodeQueueSize = 0;
      private readonly init: {
        output: (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => void;
        error: (err: Error) => void;
      };
      private currentAccel?: string;
      private currentCodec = "avc1.64002a";
      private emittedCount = 0;

      constructor(init: {
        output: (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => void;
        error: (err: Error) => void;
      }) {
        this.init = init;
      }

      static async isConfigSupported(cfg: VideoEncoderConfig) {
        return { supported: cfg.codec === "avc1.64002a" };
      }

      configure(cfg: VideoEncoderConfig) {
        this.currentAccel = cfg.hardwareAcceleration;
        this.currentCodec = cfg.codec;
        configuredAccels.push(cfg.hardwareAcceleration);
        this.state = "configured";
      }

      encode() {
        if (this.currentAccel === "prefer-hardware") {
          this.state = "closed";
          throw new Error("Simulated HW EncodingError");
        }
        const raw = new Uint8Array([0x00, 0x00, 0x00, 0x02, 0x65, 0x88]);
        const isFirst = this.emittedCount === 0;
        const chunk = new MockEncodedVideoChunk({
          type: isFirst ? "key" : "delta",
          timestamp: this.emittedCount * 33_333,
          duration: 33_333,
          data: raw,
        }) as unknown as EncodedVideoChunk;
        const meta = isFirst
          ? ({
              decoderConfig: {
                codec: this.currentCodec,
                codedWidth: 1080,
                codedHeight: 1920,
                description: new Uint8Array([
                  0x01, 0x64, 0x00, 0x2a, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x2a, 0x01,
                  0x00, 0x04, 0x68, 0xee, 0x3c, 0x80,
                ]),
              },
            } as EncodedVideoChunkMetadata)
          : undefined;
        this.emittedCount += 1;
        this.init.output(chunk, meta);
      }

      async flush() {
        // noop
      }

      close() {
        this.state = "closed";
      }
    }

    g.EncodedVideoChunk = MockEncodedVideoChunk;
    g.OffscreenCanvas = MockOffscreenCanvas;
    g.VideoFrame = MockVideoFrame;
    g.AudioData = MockAudioData;
    g.AudioEncoder = MockAudioEncoder;
    g.VideoEncoder = MockVideoEncoder;

    try {
      const project = createDefaultProjectState({
        name: "SW Fallback Test",
        scenes: [makeScene("s1", 0, "Hello")],
      });
      project.scenes[0].durationMs = 100;
      const bundle = await exportProjectBundleInBrowser({
        project,
        options: {
          includeMaster: true,
          includeAbHooks: false,
          includeCleanNoText: false,
          includeSocialCaptionTxt: false,
          preferredEncoder: "hardware",
        },
      });
      expect(configuredAccels).toEqual(["prefer-hardware", "prefer-software"]);
      expect(bundle.masterMp4?.byteLength).toBeGreaterThan(0);
      expect(bundle.summary.verified).toBe(true);
      expect(closedFrames).toBeGreaterThan(0);

      // Aborted signal rethrows immediately without retrying software
      configuredAccels.length = 0;
      const controller = new AbortController();
      controller.abort();
      await expect(
        exportProjectBundleInBrowser({
          project,
          options: {
            includeMaster: true,
            includeAbHooks: false,
            includeCleanNoText: false,
            includeSocialCaptionTxt: false,
            preferredEncoder: "hardware",
          },
          signal: controller.signal,
        }),
      ).rejects.toThrow(/cancelled/i);
      expect(configuredAccels).toHaveLength(0);
    } finally {
      const restore = (k: string, v: unknown) => {
        if (v === undefined) delete g[k];
        else g[k] = v;
      };
      restore("VideoEncoder", origVE);
      restore("VideoFrame", origVF);
      restore("AudioEncoder", origAE);
      restore("AudioData", origAD);
      restore("OffscreenCanvas", origOC);
      restore("EncodedVideoChunk", origEVC);
    }
  });
});
