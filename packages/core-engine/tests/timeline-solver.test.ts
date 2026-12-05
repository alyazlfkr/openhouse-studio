import { describe, expect, it } from "vitest";
import {
  CaptionCueSchema,
  TimelineShotSchema,
  createDefaultBrandKit,
  createDefaultProjectState,
  createDefaultPropertySpec,
  type BgmTrack,
  type MediaAsset,
  type VoiceSynthesisResult,
} from "@revs/shared-types";
import { buildProceduralCreativePlan } from "../src/creative-planner.ts";
import {
  buildTimelinePlan,
  computeInvalidation,
  hammingDistanceHex64,
} from "../src/timeline-solver.ts";

function makeAsset(overrides: Partial<MediaAsset> & { id: string; aestheticScore?: number; dHashHex?: string }): MediaAsset {
  return {
    id: overrides.id,
    fileName: overrides.fileName ?? `${overrides.id}.mp4`,
    kind: overrides.kind ?? "video",
    sha256: `sha_${overrides.id}`,
    width: 1080,
    height: 1920,
    durationMs: overrides.durationMs ?? (overrides.kind === "photo" ? 0 : 12_000),
    rotationDeg: 0,
    inferredCategory: overrides.inferredCategory ?? "living",
    analysis: {
      sharpnessScore: 84,
      exposureScore: 82,
      stabilityScore: 88,
      aestheticScore: overrides.aestheticScore ?? 75,
      colorTemperature: "warm",
      dominantHex: "#9C7A54",
      motionKind: overrides.kind === "photo" ? "photo-motion" : "steady-move",
      dHashHex: overrides.dHashHex ?? "0000000000000000",
      safeZones: {
        top: { busyness: 0.2, luminance: 0.3, recommendedTextTone: "light" },
        upper: { busyness: 0.2, luminance: 0.3, recommendedTextTone: "light" },
        center: { busyness: 0.5, luminance: 0.5, recommendedTextTone: "light" },
        lower: { busyness: 0.2, luminance: 0.3, recommendedTextTone: "light" },
      },
      bestWindowStartMs: 400,
      bestWindowEndMs: overrides.durationMs ? Math.max(1000, overrides.durationMs - 400) : 11_000,
      focalPoint: { x: 0.5, y: 0.5 },
    },
  };
}

const SAMPLE_BGM: BgmTrack = {
  id: "promo-drive-01",
  title: "Promo Drive",
  mood: "promo-drive",
  bpm: 120,
  durationMs: 30_000,
  urlOrPath: "/bgm/promo-drive.wav",
  // Beats every 500ms
  beatTimestampsMs: Array.from({ length: 60 }, (_, i) => i * 500),
  license: "CC0",
};

describe("timeline-solver", () => {
  it("computes exact 64-bit hexadecimal Hamming distance", () => {
    expect(hammingDistanceHex64("0000000000000000", "0000000000000000")).toBe(0);
    expect(hammingDistanceHex64("0000000000000000", "000000000000000f")).toBe(4);
    expect(hammingDistanceHex64("0000000000000000", "ffffffffffffffff")).toBe(64);
  });

  it("selects aestheticScore >= 82 hero clip for Cold Open in luxury/lifestyle archetypes and honors hero holds", () => {
    const assets = [
      makeAsset({ id: "normal", aestheticScore: 72, inferredCategory: "facade", dHashHex: "0000000000000000" }),
      makeAsset({ id: "hero_peak", aestheticScore: 91, inferredCategory: "pool", dHashHex: "ffffffffffffffff" }),
      makeAsset({ id: "kitchen", aestheticScore: 76, inferredCategory: "kitchen", dHashHex: "0f0f0f0f0f0f0f0f" }),
    ];

    const plan = buildProceduralCreativePlan({
      spec: createDefaultPropertySpec({ title: "Villa Senja", location: "Ubud", priceDisplay: "Rp 6,5 M" }),
      assets,
      locale: "id-ID",
      archetype: "architectural-luxury",
      lookId: "luxury-editorial",
      brandKit: createDefaultBrandKit(),
    });

    const timeline = buildTimelinePlan({
      scenes: plan.scenes,
      assets,
      archetype: "architectural-luxury",
      beatSyncEnabled: false,
    });

    expect(timeline.shots.length).toBeGreaterThan(0);
    for (const shot of timeline.shots) {
      expect(() => TimelineShotSchema.parse(shot)).not.toThrow();
    }
    expect(timeline.shots[0].assetId).toBe("hero_peak");
    const coldOpenDur = timeline.shots[0].timelineEndMs - timeline.shots[0].timelineStartMs;
    expect(coldOpenDur).toBeGreaterThanOrEqual(3500);
    expect(coldOpenDur).toBeLessThanOrEqual(4500);

    // Without voiceResult, all caption cues MUST be honestly tagged "estimated"
    expect(timeline.captionCues.length).toBeGreaterThan(0);
    expect(timeline.captionCues.every((c) => c.timingMode === "estimated")).toBe(true);
    for (const cue of timeline.captionCues) {
      expect(() => CaptionCueSchema.parse(cue)).not.toThrow();
    }
  });

  it("creates fast beat-snapped cuts (1300-1800ms) for scroll-stopper-promo when beatSyncEnabled is true", () => {
    const assets = [
      makeAsset({ id: "a1", dHashHex: "0000000000000000", inferredCategory: "facade" }),
      makeAsset({ id: "a2", dHashHex: "ffff0000ffff0000", inferredCategory: "living" }),
      makeAsset({ id: "a3", dHashHex: "0000ffff0000ffff", inferredCategory: "kitchen" }),
      makeAsset({ id: "a4", dHashHex: "f0f0f0f0f0f0f0f0", inferredCategory: "bedroom" }),
    ];

    const plan = buildProceduralCreativePlan({
      spec: createDefaultPropertySpec({
        title: "Cluster Surya",
        location: "Serpong",
        priceDisplay: "Rp 1,9 M",
        promoText: "Free BPHTB",
        bedrooms: 3,
        bathrooms: 2,
      }),
      assets,
      locale: "id-ID",
      archetype: "scroll-stopper-promo",
      lookId: "flash-promo",
      brandKit: createDefaultBrandKit(),
    });

    const timeline = buildTimelinePlan({
      scenes: plan.scenes,
      assets,
      archetype: "scroll-stopper-promo",
      beatSyncEnabled: true,
      bgmTrack: SAMPLE_BGM,
    });

    const hasFastCut = timeline.shots.some((s) => {
      const dur = s.timelineEndMs - s.timelineStartMs;
      return dur >= 1300 && dur <= 1850;
    });
    expect(hasFastCut).toBe(true);
  });

  it("cycles KenBurnsMove variety without adjacent repeats for photo-to-reel assets", () => {
    const photos = [
      makeAsset({ id: "p1", kind: "photo", dHashHex: "0000000000000000" }),
      makeAsset({ id: "p2", kind: "photo", dHashHex: "ffffffff00000000" }),
      makeAsset({ id: "p3", kind: "photo", dHashHex: "00000000ffffffff" }),
      makeAsset({ id: "p4", kind: "photo", dHashHex: "f0f0f0f00f0f0f0f" }),
      makeAsset({ id: "p5", kind: "photo", dHashHex: "0f0f0f0ff0f0f0f0" }),
    ];

    const plan = buildProceduralCreativePlan({
      spec: createDefaultPropertySpec({ title: "Gallery Home", location: "Menteng", priceDisplay: "Rp 8 M" }),
      assets: photos,
      locale: "id-ID",
      archetype: "photo-to-reel",
      lookId: "clean-modern",
      brandKit: createDefaultBrandKit(),
    });

    const timeline = buildTimelinePlan({
      scenes: plan.scenes,
      assets: photos,
      archetype: "photo-to-reel",
      beatSyncEnabled: false,
    });

    const moves = timeline.shots.map((s) => s.kenBurns);
    expect(moves.every(Boolean)).toBe(true);
    for (let i = 1; i < moves.length; i += 1) {
      expect(moves[i]).not.toBe(moves[i - 1]);
    }
    expect(new Set(moves).size).toBeGreaterThanOrEqual(4);
  });

  it("applies 3-step anti-jump-cut repair: clip swap -> source window shift -> punchIn fallback", () => {
    const plan = buildProceduralCreativePlan({
      spec: createDefaultPropertySpec({ title: "Single Clip Test", location: "Jakarta", priceDisplay: "Rp 2 M" }),
      assets: [],
      locale: "id-ID",
      archetype: "investor-spec",
      lookId: "clean-modern",
      brandKit: createDefaultBrandKit(),
    });

    // Case A: Single short clip (cannot swap, cannot shift window >= 1500ms) -> punchIn > 1.0 applied!
    const shortClip = makeAsset({ id: "short_only", durationMs: 3200, dHashHex: "aaaaaaaaaaaaaaaa" });
    const shortTimeline = buildTimelinePlan({
      scenes: plan.scenes.slice(0, 3),
      assets: [shortClip],
      archetype: "investor-spec",
      beatSyncEnabled: false,
    });
    expect(shortTimeline.shots.some((s) => s.punchIn > 1.0)).toBe(true);

    // Case B: Two near-identical dHash clips + one distinct clip -> Step 1 avoids adjacent similar dHash!
    const similarA = makeAsset({ id: "sim_a", dHashHex: "0000000000000000", aestheticScore: 85 });
    const similarB = makeAsset({ id: "sim_b", dHashHex: "0000000000000003", aestheticScore: 84 }); // Hamming distance = 2 <= 10
    const distinctC = makeAsset({ id: "dist_c", dHashHex: "ffffffffffffffff", aestheticScore: 70 });
    const swapTimeline = buildTimelinePlan({
      scenes: plan.scenes.slice(0, 3),
      assets: [similarA, similarB, distinctC],
      archetype: "investor-spec",
      beatSyncEnabled: false,
    });
    const hashMap = new Map([
      ["sim_a", "0000000000000000"],
      ["sim_b", "0000000000000003"],
      ["dist_c", "ffffffffffffffff"],
    ]);
    for (let i = 1; i < swapTimeline.shots.length; i += 1) {
      const prevHash = hashMap.get(swapTimeline.shots[i - 1].assetId);
      const currHash = hashMap.get(swapTimeline.shots[i].assetId);
      const dist = hammingDistanceHex64(prevHash, currHash);
      const repaired = dist > 10 || swapTimeline.shots[i].punchIn > 1.0 ||
        Math.abs(swapTimeline.shots[i].sourceStartMs - swapTimeline.shots[i - 1].sourceStartMs) >= 1500;
      expect(repaired).toBe(true);
    }
  });

  it("preserves measured caption cues and scene timings when voiceResult is supplied", () => {
    const plan = buildProceduralCreativePlan({
      spec: createDefaultPropertySpec({ title: "Measured Home", location: "Kemang", priceDisplay: "Rp 4 M" }),
      assets: [makeAsset({ id: "v1" })],
      locale: "id-ID",
      archetype: "investor-spec",
      lookId: "clean-modern",
      brandKit: createDefaultBrandKit(),
    });

    const voiceResult: VoiceSynthesisResult = {
      cacheKey: "tts_key_1",
      modelUsed: "gemini-3.8-flash-tts",
      audioFormat: "wav",
      sampleRateHz: 48000,
      totalDurationMs: 6000,
      sceneTimings: [
        { sceneId: plan.scenes[0].id, startMs: 0, endMs: 2800 },
        { sceneId: plan.scenes[1].id, startMs: 2800, endMs: 6000 },
      ],
      captionCues: [
        {
          id: "mc_1",
          sceneId: plan.scenes[0].id,
          text: "Measured hook line",
          startMs: 0,
          endMs: 2800,
          timingMode: "measured",
          words: [
            { word: "Measured", startMs: 0, endMs: 900 },
            { word: "hook", startMs: 900, endMs: 1800 },
            { word: "line", startMs: 1800, endMs: 2800 },
          ],
        },
      ],
      timingMode: "measured",
    };

    const timeline = buildTimelinePlan({
      scenes: plan.scenes.slice(0, 2),
      assets: [makeAsset({ id: "v1" })],
      archetype: "investor-spec",
      beatSyncEnabled: false,
      voiceResult,
    });

    expect(timeline.shots[0].timelineEndMs).toBe(2800);
    expect(timeline.shots[1].timelineStartMs).toBe(2800);
    expect(timeline.captionCues[0].timingMode).toBe("measured");
    expect(timeline.captionCues[0].words?.length).toBe(3);
  });

  it("enforces Selective Invalidation DAG: look, brandKit, bgm, captionSize, safeZone, and shot edits NEVER mark voiceStale", () => {
    const base = createDefaultProjectState({
      scenes: [
        {
          id: "s1",
          index: 0,
          beatRole: "hook",
          spokenText: "Rumah strategis di BSD.",
          normalizedSpokenText: "Rumah strategis di BSD.",
          headlineText: "Rp 2,5 M",
          blockType: "hook-split",
          textZone: "upper",
          entranceMotion: "fade-rise",
          provenance: "intake",
          durationMs: 2600,
        },
      ],
      shots: [
        {
          id: "shot_1",
          sceneId: "s1",
          assetId: "a1",
          kind: "video",
          timelineStartMs: 0,
          timelineEndMs: 2600,
          sourceStartMs: 0,
          sourceEndMs: 2600,
          punchIn: 1.0,
          transitionIn: "cut",
          pinned: false,
        },
      ],
    });

    // No changes -> nothing stale
    expect(computeInvalidation(base, structuredClone(base))).toEqual({
      voiceStale: false,
      timelineStale: false,
      exportStale: false,
      reasons: [],
    });

    // Non-voice mutations must NEVER trigger voiceStale
    const nonVoiceVariants = [
      { ...structuredClone(base), lookId: "flash-promo" as const },
      { ...structuredClone(base), colorGrade: "golden-hour" as const },
      { ...structuredClone(base), brandKit: { ...base.brandKit, accentColor: "#FF5500" } },
      { ...structuredClone(base), bgmTrackId: "modern-upbeat-02", bgmVolume: 0.35 },
      { ...structuredClone(base), captionSize: "large" as const },
      { ...structuredClone(base), safeZonePlatform: "tiktok" as const },
      {
        ...structuredClone(base),
        shots: [{ ...base.shots[0], sourceStartMs: 1200, sourceEndMs: 3800, pinned: true }],
      },
      {
        ...structuredClone(base),
        shots: [{ ...base.shots[0], fitMode: "frosted-contain" as const }],
      },
      {
        ...structuredClone(base),
        scenes: [{ ...base.scenes[0], headlineText: "Updated Super Text", blockType: "price-card" as const }],
      },
    ];

    for (const next of nonVoiceVariants) {
      const flags = computeInvalidation(base, next);
      expect(flags.voiceStale).toBe(false);
      expect(flags.exportStale).toBe(true);
    }

    // Explicit reason check for colorGrade and fitMode changes
    const gradeFlags = computeInvalidation(base, {
      ...structuredClone(base),
      colorGrade: "airy-daylight",
    });
    expect(gradeFlags.voiceStale).toBe(false);
    expect(gradeFlags.timelineStale).toBe(false);
    expect(gradeFlags.exportStale).toBe(true);
    expect(gradeFlags.reasons).toContain("color-grade-changed");

    const fitModeFlags = computeInvalidation(base, {
      ...structuredClone(base),
      shots: [{ ...base.shots[0], fitMode: "frosted-contain" }],
    });
    expect(fitModeFlags.voiceStale).toBe(false);
    expect(fitModeFlags.timelineStale).toBe(false);
    expect(fitModeFlags.exportStale).toBe(true);
    expect(fitModeFlags.reasons).toContain("shots-edited");

    // Spoken text edit MUST trigger voiceStale
    const speechEdited = structuredClone(base);
    speechEdited.scenes[0].spokenText = "Rumah baru di BSD siap huni.";
    const speechFlags = computeInvalidation(base, speechEdited);
    expect(speechFlags.voiceStale).toBe(true);
    expect(speechFlags.timelineStale).toBe(true);
    expect(speechFlags.exportStale).toBe(true);

    // Voice config edit MUST trigger voiceStale
    const voiceEdited = structuredClone(base);
    voiceEdited.voiceConfig.voiceName = "Puck";
    expect(computeInvalidation(base, voiceEdited).voiceStale).toBe(true);
  });

  it("guards micro-video durationMs < 200, NaN/<=0 scene duration, cross-asset jump-cut repair, and preserves 45s unvoiced scaling", () => {
    const plan = buildProceduralCreativePlan({
      spec: createDefaultPropertySpec({ title: "Edge Villa", location: "BSD", priceDisplay: "Rp 2 M" }),
      assets: [],
      locale: "id-ID",
      archetype: "scroll-stopper-promo",
      lookId: "flash-promo",
      brandKit: createDefaultBrandKit(),
    });

    // 1. Video shorter than 200ms never gets sourceEndMs > asset.durationMs
    const microVideo = makeAsset({ id: "micro", durationMs: 120 });
    const badDurScenes = [
      { ...plan.scenes[0], durationMs: Number.NaN },
      { ...plan.scenes[1], durationMs: -500 },
    ];
    const microTimeline = buildTimelinePlan({
      scenes: badDurScenes,
      assets: [microVideo],
      archetype: "scroll-stopper-promo",
      beatSyncEnabled: false,
    });
    for (const shot of microTimeline.shots) {
      expect(shot.sourceEndMs).toBeLessThanOrEqual(120);
      expect(Number.isFinite(shot.timelineEndMs)).toBe(true);
      expect(shot.timelineEndMs).toBeGreaterThan(shot.timelineStartMs);
    }

    // 2. Unvoiced 45s scaling on scroll-stopper-promo is preserved (not clamped down to ~17s)
    const fiveScaledScenes = plan.scenes.slice(0, 5).map((s) => ({ ...s, durationMs: 9000 }));
    const assets = [
      makeAsset({ id: "v1", dHashHex: "0000000000000000" }),
      makeAsset({ id: "v2", dHashHex: "ffffffffffffffff" }),
    ];
    const scaledTimeline = buildTimelinePlan({
      scenes: fiveScaledScenes,
      assets,
      archetype: "scroll-stopper-promo",
      beatSyncEnabled: true,
      bgmTrack: SAMPLE_BGM,
    });
    const totalMs = scaledTimeline.shots[scaledTimeline.shots.length - 1].timelineEndMs;
    expect(totalMs).toBe(45_000);
  });
});
