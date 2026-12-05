import { describe, expect, it } from "vitest";
import {
  AssetAnalysisSchema,
  BgmTrackSchema,
  BrandKitSchema,
  CANVAS_FPS,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CaptionCueSchema,
  CreativePlanResultSchema,
  ExportArtifactSummarySchema,
  ExportOptionsSchema,
  ExportProgressEventSchema,
  HookVariantSchema,
  MediaAssetSchema,
  ProjectStateSchema,
  PropertySpecSchema,
  ProviderReceiptSchema,
  SceneSchema,
  TimelineShotSchema,
  VoiceSynthesisResultSchema,
  createDefaultBrandKit,
  createDefaultProjectState,
  createDefaultPropertySpec,
  resolveAspectRatioDimensions,
  resolveCarouselFormatDimensions,
  resolveFlyerFormatDimensions,
  type AspectRatioPreset,
  type CarouselFormatPreset,
  type FlyerFormatPreset,
  type SafeZoneMap,
  type StudioIpcContract,
} from "../src/index.ts";

describe("@revs/shared-types schemas and defaults", () => {
  it("exports canonical vertical video canvas constants", () => {
    expect(CANVAS_WIDTH).toBe(1080);
    expect(CANVAS_HEIGHT).toBe(1920);
    expect(CANVAS_FPS).toBe(30);
  });

  it("creates valid default brand kit, property spec, and project state", () => {
    const brandKit = createDefaultBrandKit();
    expect(BrandKitSchema.parse(brandKit)).toEqual(brandKit);

    const propertySpec = createDefaultPropertySpec({
      title: "Villa Tropis Modern BSD",
      location: "BSD City, Tangerang",
      priceDisplay: "Rp 3,2 Miliar",
      bedrooms: 4,
      bathrooms: 3,
    });
    expect(PropertySpecSchema.parse(propertySpec)).toEqual(propertySpec);

    const project = createDefaultProjectState({
      id: "proj-test-01",
      name: "BSD Tropical Tour",
      propertySpec,
      brandKit,
    });
    const parsed = ProjectStateSchema.parse(project);
    expect(parsed).toEqual(project);
    expect(parsed.activeHookId).toBe("A");
    expect(parsed.revision).toBe(0);
    expect(parsed.invalidationState.reasons).toEqual([]);
  });

  it("round-trips a fully populated project state with analysis, scenes, hooks, timeline, captions, and voice result", () => {
    const safeZones: SafeZoneMap = {
      top: { busyness: 0.25, luminance: 0.3, recommendedTextTone: "light" },
      upper: { busyness: 0.35, luminance: 0.4, recommendedTextTone: "light" },
      center: { busyness: 0.72, luminance: 0.65, recommendedTextTone: "dark" },
      lower: { busyness: 0.2, luminance: 0.22, recommendedTextTone: "light" },
    };

    const analysis = AssetAnalysisSchema.parse({
      sharpnessScore: 86,
      exposureScore: 81,
      stabilityScore: 92,
      aestheticScore: 88,
      colorTemperature: "warm",
      dominantHex: "#D8C6B2",
      motionKind: "steady-move",
      dHashHex: "f0a1b2c3d4e5f607",
      safeZones,
      bestWindowStartMs: 1200,
      bestWindowEndMs: 4800,
      focalPoint: { x: 0.52, y: 0.44 },
    });

    const asset = MediaAssetSchema.parse({
      id: "asset-1",
      fileName: "living-room.mp4",
      filePath: "C:/media/living-room.mp4",
      kind: "video",
      sha256: "abc123def456",
      width: 1080,
      height: 1920,
      durationMs: 8000,
      fps: 30,
      rotationDeg: 0,
      inferredCategory: "living",
      analysis,
    });

    const scene = SceneSchema.parse({
      id: "scene-1",
      index: 0,
      beatRole: "hook",
      spokenText: "Rumah dua lantai di BSD mulai tiga koma dua miliar.",
      normalizedSpokenText: "Rumah dua lantai di BSD mulai tiga koma dua miliar.",
      vocalActingCue: "warm and inviting",
      headlineText: "Rp 3,2 M di BSD City",
      subheadlineText: "4 KT • 3 KM • SHM",
      kickerText: "EXCLUSIVE LISTING",
      badgeText: "FREE BPHTB",
      listItems: ["Smart Door Lock", "Double Carport"],
      specPairs: [
        { label: "LT", value: "120 m²" },
        { label: "LB", value: "165 m²" },
      ],
      blockType: "hook-classic",
      textZone: "upper",
      entranceMotion: "fade-rise",
      provenance: "ai-director",
      durationMs: 3600,
    });

    const hookVariant = HookVariantSchema.parse({
      id: "A",
      label: "Price Angle",
      angle: "price",
      spokenText: "Cuma tiga koma dua miliar dapat rumah sebesar ini di BSD.",
      normalizedSpokenText: "Cuma tiga koma dua miliar dapat rumah sebesar ini di BSD.",
      headlineText: "3,2 M Dapat Rumah Seluas Ini?",
      subheadlineText: "Cluster Premium BSD City",
      kickerText: "HARGA PERDANA",
      blockType: "hook-split",
      durationMs: 3200,
    });

    const shot = TimelineShotSchema.parse({
      id: "shot-1",
      sceneId: scene.id,
      assetId: asset.id,
      kind: "video",
      timelineStartMs: 0,
      timelineEndMs: 3600,
      sourceStartMs: 1200,
      sourceEndMs: 4800,
      punchIn: 1.04,
      kenBurns: "push-in",
      transitionIn: "cut",
      pinned: false,
    });

    const cue = CaptionCueSchema.parse({
      id: "cue-1",
      sceneId: scene.id,
      text: "Rumah dua lantai di BSD",
      startMs: 0,
      endMs: 1800,
      timingMode: "measured",
      words: [
        { word: "Rumah", startMs: 0, endMs: 420 },
        { word: "dua", startMs: 420, endMs: 740 },
        { word: "lantai", startMs: 740, endMs: 1180 },
        { word: "di", startMs: 1180, endMs: 1360 },
        { word: "BSD", startMs: 1360, endMs: 1800 },
      ],
    });

    const voiceResult = VoiceSynthesisResultSchema.parse({
      cacheKey: "voice-cache-001",
      modelUsed: "gemini-2.5-flash-preview-tts",
      audioFormat: "wav",
      sampleRateHz: 24000,
      totalDurationMs: 3600,
      audioPath: "C:/tmp/voice.wav",
      sceneTimings: [{ sceneId: scene.id, startMs: 0, endMs: 3600 }],
      hookVariantTimings: {
        A: { startMs: 0, endMs: 3200, audioPath: "C:/tmp/hook-a.wav" },
      },
      captionCues: [cue],
      timingMode: "measured",
    });

    const plan = CreativePlanResultSchema.parse({
      archetype: "architectural-luxury",
      lookId: "luxury-editorial",
      scenes: [scene],
      hookVariants: [hookVariant],
      voiceStylePrompt: "Warm architectural host",
      socialCaptionText: "Tour singkat rumah tropis modern di BSD City.",
      hashtags: ["#BSDCity", "#RumahDijual", "#PropertyTour"],
      warnings: [
        {
          code: "MISSING_FLOORPLAN",
          severity: "info",
          message: "No floorplan image detected; skipped floorplan beat.",
        },
      ],
      usedModel: "gemini-2.5-flash",
    });

    const project = createDefaultProjectState({
      id: "proj-full-01",
      assets: [asset],
      scenes: plan.scenes,
      hookVariants: plan.hookVariants,
      shots: [shot],
      captionCues: [cue],
      socialCaptionText: plan.socialCaptionText,
      hashtags: plan.hashtags,
      voiceResult,
      revision: 3,
      invalidationState: {
        voiceStale: false,
        timelineStale: false,
        exportStale: true,
        reasons: ["Look updated"],
      },
    });

    const serialized = JSON.stringify(project);
    const roundTripped = ProjectStateSchema.parse(JSON.parse(serialized));
    expect(roundTripped).toEqual(project);
  });

  it("validates provider receipt, bgm track, export options, progress, and artifact summary schemas", () => {
    const receipt = ProviderReceiptSchema.parse({
      id: "rcpt-1",
      projectId: "proj-1",
      stage: "tts",
      provider: "gemini",
      model: "gemini-2.5-flash-preview-tts",
      status: "succeeded",
      requestHash: "hash-xyz",
      createdAt: "2026-01-01T00:00:00.000Z",
      completedAt: "2026-01-01T00:00:04.000Z",
    });
    expect(receipt.status).toBe("succeeded");

    const bgm = BgmTrackSchema.parse({
      id: "luxury-calm-01",
      title: "Glass Atrium",
      mood: "luxury-calm",
      bpm: 96,
      durationMs: 60000,
      urlOrPath: "/audio/glass-atrium.wav",
      beatTimestampsMs: [0, 625, 1250, 1875],
      license: "CC0",
    });
    expect(bgm.license).toBe("CC0");

    const options = ExportOptionsSchema.parse({
      outputDir: "C:/exports/bsd-reel",
      includeMaster: true,
      includeAbHooks: true,
      includeCleanNoText: true,
      includeSocialCaptionTxt: true,
      preferredEncoder: "auto",
    });
    expect(options.includeMaster).toBe(true);

    const summary = ExportArtifactSummarySchema.parse({
      masterMp4Path: "C:/exports/bsd-reel/master.mp4",
      hookMp4Paths: {
        A: "C:/exports/bsd-reel/hook-A.mp4",
        B: "C:/exports/bsd-reel/hook-B.mp4",
      },
      cleanNoTextMp4Path: "C:/exports/bsd-reel/clean.mp4",
      socialCaptionTxtPath: "C:/exports/bsd-reel/caption.txt",
      encoderUsed: "libx264",
      durationMs: 24500,
      verified: true,
    });
    expect(summary.verified).toBe(true);

    const progress = ExportProgressEventSchema.parse({
      jobId: "job-1",
      stage: "completed",
      progress: 1,
      message: "Export verified",
      currentVariant: "master",
      summary,
    });
    expect(progress.summary?.masterMp4Path).toContain("master.mp4");
  });

  it("rejects invalid enum values and out-of-range metrics", () => {
    expect(() =>
      ProjectStateSchema.parse({
        ...createDefaultProjectState(),
        locale: "fr-FR",
      })
    ).toThrow();

    expect(() =>
      ProjectStateSchema.parse({
        ...createDefaultProjectState(),
        bgmVolume: 1.5,
      })
    ).toThrow();
  });

  it("exposes StudioIpcContract as a usable TypeScript interface", () => {
    const checkContractShape = (api: StudioIpcContract): boolean =>
      typeof api.getRuntimeInfo === "function" &&
      typeof api.saveProject === "function" &&
      typeof api.startExport === "function";

    expect(typeof checkContractShape).toBe("function");
  });

  it("defaults voiceConfig.model to gemini-3.8-flash-tts, supports fallbackReason, and guards corrupt dimension keys", () => {
    const project = createDefaultProjectState();
    expect(project.voiceConfig.model).toBe("gemini-3.8-flash-tts");

    const voice = VoiceSynthesisResultSchema.parse({
      cacheKey: "fallback-key",
      modelUsed: "demo-synth-tts-fallback",
      audioFormat: "wav",
      sampleRateHz: 48000,
      totalDurationMs: 1200,
      sceneTimings: [],
      captionCues: [],
      timingMode: "estimated",
      fallbackReason: "HTTP 401: Invalid API key",
    });
    expect(voice.fallbackReason).toBe("HTTP 401: Invalid API key");

    expect(resolveAspectRatioDimensions("corrupt" as unknown as AspectRatioPreset)).toEqual({
      width: 1080,
      height: 1920,
    });
    expect(resolveCarouselFormatDimensions("corrupt" as unknown as CarouselFormatPreset)).toEqual({
      width: 1080,
      height: 1350,
    });
    expect(resolveFlyerFormatDimensions("corrupt" as unknown as FlyerFormatPreset)).toEqual({
      width: 1080,
      height: 1350,
    });
  });
});
