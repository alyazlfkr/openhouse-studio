import { describe, expect, it } from "vitest";
import type { HookVariant, Scene } from "@revs/shared-types";
import {
  STANDARD_WAV_SAMPLE_RATE,
  alignAudioToScenesAndWords,
  base64ToBytes,
  bytesToBase64,
  computeSha256Hex,
  computeTtsCacheKey,
  concatWavSegments,
  createToneSamples,
  decodeWavPcm16,
  encodePcm16Wav,
  normalizeRawPcm16BufferToWav,
  resampleMonoPcm16,
  sliceWavSegment,
  synthesizeSpeechLikeSegmentWav,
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

describe("wav-utils.ts — Pure-TS 16-bit PCM WAV codec", () => {
  it("round-trips PCM16 samples with exact header and duration", () => {
    const samples = createToneSamples(500, 440, 0.35, STANDARD_WAV_SAMPLE_RATE);
    const wav = encodePcm16Wav(samples, STANDARD_WAV_SAMPLE_RATE, 1);

    const decoded = decodeWavPcm16(wav);
    expect(decoded.sampleRateHz).toBe(48000);
    expect(decoded.channels).toBe(1);
    expect(decoded.bitsPerSample).toBe(16);
    expect(decoded.durationMs).toBe(500);
    expect(decoded.samples.length).toBe(samples.length);
    expect(decoded.samples[100]).toBe(samples[100]);
  });

  it("decodes WAV files containing extra metadata chunks before data", () => {
    const samples = createToneSamples(200, 300, 0.25, 24000);
    const baseWav = encodePcm16Wav(samples, 24000, 1);
    // Insert a 12-byte JUNK chunk (8-byte header + 4-byte body) between fmt (offset 36) and data
    const junkChunk = Buffer.alloc(12);
    junkChunk.write("JUNK", 0, 4, "ascii");
    junkChunk.writeUInt32LE(4, 4);

    const beforeData = baseWav.subarray(0, 36);
    const dataChunk = baseWav.subarray(36);
    const withJunk = Buffer.concat([beforeData, junkChunk, dataChunk]);
    withJunk.writeUInt32LE(withJunk.length - 8, 4);

    const decoded = decodeWavPcm16(withJunk);
    expect(decoded.sampleRateHz).toBe(24000);
    expect(decoded.durationMs).toBe(200);
    expect(decoded.samples.length).toBe(samples.length);
  });

  it("concatenates and slices WAV segments cleanly", () => {
    const seg1 = encodePcm16Wav(createToneSamples(400, 300, 0.3, 48000), 48000, 1);
    const seg2 = encodePcm16Wav(createToneSamples(600, 500, 0.3, 24000), 24000, 1);

    const merged = concatWavSegments([seg1, seg2], {
      silenceGapMs: 250,
      targetSampleRateHz: 48000,
    });
    const decodedMerged = decodeWavPcm16(merged);
    expect(decodedMerged.sampleRateHz).toBe(48000);
    expect(decodedMerged.durationMs).toBe(1250);

    const slice = sliceWavSegment(merged, 650, 1250);
    const decodedSlice = decodeWavPcm16(slice);
    expect(decodedSlice.durationMs).toBe(600);
  });

  it("normalizes raw 24kHz PCM16 bytes to 48kHz mono WAV", () => {
    const raw24k = createToneSamples(300, 440, 0.3, 24000);
    const rawBuf = Buffer.alloc(raw24k.length * 2);
    for (let i = 0; i < raw24k.length; i++) {
      rawBuf.writeInt16LE(raw24k[i], i * 2);
    }

    const wav48k = normalizeRawPcm16BufferToWav(rawBuf, 24000, 1, 48000);
    const decoded = decodeWavPcm16(wav48k);
    expect(decoded.sampleRateHz).toBe(48000);
    expect(decoded.channels).toBe(1);
    expect(decoded.durationMs).toBe(300);
  });

  it("rejects WAV with 0 channels or 0 sampleRateHz, decodes data-before-fmt WAV, and validates resampleMonoPcm16", () => {
    const valid = encodePcm16Wav(createToneSamples(100, 440, 0.2, 24000), 24000, 1);

    const zeroCh = new Uint8Array(valid);
    new DataView(zeroCh.buffer).setUint16(22, 0, true);
    expect(() => decodeWavPcm16(zeroCh)).toThrow(/channel/i);

    const zeroRate = new Uint8Array(valid);
    new DataView(zeroRate.buffer).setUint32(24, 0, true);
    expect(() => decodeWavPcm16(zeroRate)).toThrow(/sample rate/i);

    // Build WAV with `data` chunk appearing before `fmt ` chunk
    const riffHeader = valid.subarray(0, 12);
    const fmtChunk = valid.subarray(12, 36);
    const dataChunk = valid.subarray(36);
    const swapped = new Uint8Array(riffHeader.length + dataChunk.length + fmtChunk.length);
    swapped.set(riffHeader, 0);
    swapped.set(dataChunk, riffHeader.length);
    swapped.set(fmtChunk, riffHeader.length + dataChunk.length);
    const decodedSwapped = decodeWavPcm16(swapped);
    expect(decodedSwapped.sampleRateHz).toBe(24000);
    expect(decodedSwapped.channels).toBe(1);
    expect(decodedSwapped.durationMs).toBe(100);

    // resampleMonoPcm16 guards invalid sample rates and returns empty array for 0 samples
    expect(() => resampleMonoPcm16(new Int16Array([1, 2]), 0, 48000)).toThrow(/sample rate/i);
    expect(() => resampleMonoPcm16(new Int16Array([1, 2]), 24000, -1)).toThrow(/sample rate/i);
    expect(resampleMonoPcm16(new Int16Array(0), 24000, 48000)).toHaveLength(0);
  });
});

describe("audio-aligner.ts — Silence boundary detection & cache hashing", () => {
  it("verifies pure-TS SHA-256 and Base64 utilities match standard vectors without Node Buffer", () => {
    expect(computeSha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    );
    expect(computeSha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );

    for (const size of [0, 1, 2, 3, 4, 17, 255, 4097]) {
      const original = new Uint8Array(size);
      for (let i = 0; i < size; i += 1) {
        original[i] = (i * 37 + 13) & 0xff;
      }
      const b64 = bytesToBase64(original);
      const roundTripped = base64ToBytes(b64);
      expect(roundTripped).toEqual(original);
    }
  });

  it("computes deterministic SHA-256 content-addressed TTS cache keys", () => {
    const key1 = computeTtsCacheKey({
      normalizedScript: "Hello   world",
      hookScripts: ["Hook B"],
      voiceName: "Aoede",
      stylePrompt: "Warm",
      model: "gemini-3.8-flash-tts",
    });
    const key2 = computeTtsCacheKey({
      normalizedScript: "Hello world",
      hookScripts: ["Hook B"],
      voiceName: "Aoede",
      stylePrompt: "Warm",
      model: "gemini-3.8-flash-tts",
    });
    const keyDifferentVoice = computeTtsCacheKey({
      normalizedScript: "Hello world",
      hookScripts: ["Hook B"],
      voiceName: "Puck",
      stylePrompt: "Warm",
      model: "gemini-3.8-flash-tts",
    });

    expect(key1).toMatch(/^[a-f0-9]{64}$/);
    expect(key1).toBe(key2);
    expect(key1).not.toBe(keyDifferentVoice);
  });

  it("measures monotonic scene and bundled hook boundaries when silence pauses exist", () => {
    const scenes = [
      makeScene("s1", 0, "[energetic] Rumah modern dua lantai di BSD City."),
      makeScene("s2", 1, "[warm] Ruang tamu tinggi dengan cahaya matahari penuh sepanjang pagi."),
      makeScene("s3", 2, "[confident] Hubungi WhatsApp sekarang untuk jadwal survei."),
    ];
    const extraHook: HookVariant = {
      id: "B",
      label: "Location",
      angle: "location",
      spokenText: "[warm] Cuma lima menit dari gerbang tol utama.",
      normalizedSpokenText: "Cuma lima menit dari gerbang tol utama.",
      headlineText: "5 Menit ke Tol",
      blockType: "hook-split",
      durationMs: 2000,
    };

    const segWavs = [
      synthesizeSpeechLikeSegmentWav(scenes[0].normalizedSpokenText, { msPerWord: 180 }),
      synthesizeSpeechLikeSegmentWav(scenes[1].normalizedSpokenText, { msPerWord: 180 }),
      synthesizeSpeechLikeSegmentWav(scenes[2].normalizedSpokenText, { msPerWord: 180 }),
      synthesizeSpeechLikeSegmentWav(extraHook.normalizedSpokenText, { msPerWord: 180 }),
    ];

    const bundledWav = concatWavSegments(segWavs, {
      silenceGapMs: 420,
      targetSampleRateHz: 48000,
    });

    const aligned = alignAudioToScenesAndWords({
      wavBuffer: bundledWav,
      scenes,
      hookVariants: [extraHook],
    });

    expect(aligned.timingMode).toBe("measured");
    expect(aligned.detectedPauseCount).toBe(3);
    expect(aligned.sceneTimings).toHaveLength(3);

    for (let i = 0; i < aligned.sceneTimings.length; i++) {
      const cur = aligned.sceneTimings[i];
      expect(cur.endMs).toBeGreaterThan(cur.startMs);
      if (i > 0) {
        expect(cur.startMs).toBeGreaterThanOrEqual(aligned.sceneTimings[i - 1].endMs);
      }
    }

    // Hook B aligned cleanly after scene 3 with playable sliced WAV base64
    expect(aligned.hookVariantTimings?.B).toBeDefined();
    expect(aligned.hookVariantTimings!.B!.startMs).toBeGreaterThanOrEqual(
      aligned.sceneTimings[2].endMs
    );
    expect(aligned.hookVariantTimings!.B!.endMs).toBeGreaterThan(
      aligned.hookVariantTimings!.B!.startMs
    );
    const hookWavBytes = Buffer.from(aligned.hookVariantTimings!.B!.audioBase64!, "base64");
    expect(decodeWavPcm16(hookWavBytes).durationMs).toBeGreaterThan(400);

    // Captions & words are monotonic and stripped of vocal cues
    expect(aligned.captionCues.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < aligned.captionCues.length; i++) {
      const cue = aligned.captionCues[i];
      expect(cue.timingMode).toBe("measured");
      expect(cue.text).not.toContain("[energetic]");
      expect(cue.text).not.toContain("[warm]");
      expect(cue.endMs).toBeGreaterThanOrEqual(cue.startMs);
      if (i > 0) {
        expect(cue.startMs).toBeGreaterThanOrEqual(aligned.captionCues[i - 1].startMs);
      }
      if (cue.words) {
        for (let w = 0; w < cue.words.length; w++) {
          expect(cue.words[w].endMs).toBeGreaterThanOrEqual(cue.words[w].startMs);
          if (w > 0) {
            expect(cue.words[w].startMs).toBeGreaterThanOrEqual(cue.words[w - 1].endMs);
          }
        }
      }
    }
  });

  it("honestly tags timingMode as estimated when audio has no pauses between scenes", () => {
    const scenes = [
      makeScene("s1", 0, "First scene spoken continuously without break."),
      makeScene("s2", 1, "Second scene runs directly after the first."),
      makeScene("s3", 2, "Third scene finishes the continuous narration."),
    ];

    // Pure uninterrupted tone -> 0 internal pauses
    const continuousWav = encodePcm16Wav(createToneSamples(3000, 320, 0.3, 48000), 48000, 1);

    const aligned = alignAudioToScenesAndWords({
      wavBuffer: continuousWav,
      scenes,
    });

    expect(aligned.timingMode).toBe("estimated");
    expect(aligned.sceneTimings).toHaveLength(3);
    expect(aligned.sceneTimings[0].startMs).toBe(0);
    expect(aligned.sceneTimings[2].endMs).toBe(3000);
    expect(aligned.sceneTimings[1].startMs).toBe(aligned.sceneTimings[0].endMs);
    expect(aligned.captionCues.every((c) => c.timingMode === "estimated")).toBe(true);
  });
});
