import { z } from "zod";

export const CANVAS_WIDTH = 1080 as const;
export const CANVAS_HEIGHT = 1920 as const;
export const CANVAS_FPS = 30 as const;

export const ProjectKindSchema = z.enum(["reel", "carousel", "flyer"]);
export type ProjectKind = z.infer<typeof ProjectKindSchema>;

export const AspectRatioPresetSchema = z.enum(["9:16", "4:5", "16:9"]);
export type AspectRatioPreset = z.infer<typeof AspectRatioPresetSchema>;

export const ASPECT_RATIO_DIMENSIONS = {
  "9:16": { width: 1080, height: 1920 },
  "4:5": { width: 1080, height: 1350 },
  "16:9": { width: 1920, height: 1080 },
} as const;

export function resolveAspectRatioDimensions(ratio?: AspectRatioPreset): {
  width: number;
  height: number;
} {
  const dims =
    ASPECT_RATIO_DIMENSIONS[ratio ?? "9:16"] ?? ASPECT_RATIO_DIMENSIONS["9:16"];
  return { width: dims.width, height: dims.height };
}

export const REEL_EXPORT_QUALITIES = ["1080p", "720p"] as const;
export const ReelExportQualitySchema = z.enum(REEL_EXPORT_QUALITIES);
export type ReelExportQuality = z.infer<typeof ReelExportQualitySchema>;

export function isReelExportQuality(value: unknown): value is ReelExportQuality {
  return value === "1080p" || value === "720p";
}

export const REEL_EXPORT_DIMENSIONS: Record<
  ReelExportQuality,
  Record<AspectRatioPreset, { readonly width: number; readonly height: number }>
> = {
  "1080p": {
    "9:16": { width: 1080, height: 1920 },
    "4:5": { width: 1080, height: 1350 },
    "16:9": { width: 1920, height: 1080 },
  },
  "720p": {
    "9:16": { width: 720, height: 1280 },
    "4:5": { width: 720, height: 900 },
    "16:9": { width: 1280, height: 720 },
  },
} as const;

/**
 * Resolves strictly even (`% 2 === 0`, H.264/AVC YUV420p-safe) pixel dimensions for reel video export.
 * Defaults to `"9:16"` and `"1080p"`, falling back safely on unknown runtime keys.
 */
export function resolveReelExportDimensions(
  ratio?: AspectRatioPreset,
  quality: ReelExportQuality = "1080p",
): {
  width: number;
  height: number;
} {
  const safeQuality: ReelExportQuality = isReelExportQuality(quality) ? quality : "1080p";
  const qualityTable = REEL_EXPORT_DIMENSIONS[safeQuality];
  const safeRatio: AspectRatioPreset =
    ratio && Object.prototype.hasOwnProperty.call(qualityTable, ratio) ? ratio : "9:16";
  const dims = qualityTable[safeRatio];
  return {
    width: dims.width - (dims.width % 2),
    height: dims.height - (dims.height % 2),
  };
}

export const CaptionStyleSchema = z.enum(["sentence", "karaoke"]);
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

export const LocaleIdSchema = z.enum(["id-ID", "en-US"]);
export type LocaleId = z.infer<typeof LocaleIdSchema>;

export const CreativeArchetypeSchema = z.enum([
  "scroll-stopper-promo",
  "architectural-luxury",
  "lifestyle-commute",
  "investor-spec",
  "photo-to-reel",
]);
export type CreativeArchetype = z.infer<typeof CreativeArchetypeSchema>;

export const LookIdSchema = z.enum([
  "luxury-editorial",
  "clean-modern",
  "flash-promo",
]);
export type LookId = z.infer<typeof LookIdSchema>;

export const ColorGradePresetSchema = z.enum([
  "original",
  "airy-daylight",
  "golden-hour",
  "architectural-crisp",
  "warm-editorial",
]);
export type ColorGradePreset = z.infer<typeof ColorGradePresetSchema>;

export const ShotFitModeSchema = z.enum(["cover", "frosted-contain"]);
export type ShotFitMode = z.infer<typeof ShotFitModeSchema>;

export const CreativeProviderSchema = z.enum([
  "offline",
  "gemini",
  "openai",
  "anthropic",
  "openrouter",
]);
export type CreativeProvider = z.infer<typeof CreativeProviderSchema>;

export const DesignBlockTypeSchema = z.enum([
  "hook-classic",
  "hook-split",
  "price-card",
  "spec-chips",
  "big-number",
  "checklist",
  "location-pin",
  "headline-stack",
  "promo-badge",
  "agent-end-card",
  "no-text",
]);
export type DesignBlockType = z.infer<typeof DesignBlockTypeSchema>;

export const CaptionSizePresetSchema = z.enum(["off", "small", "medium", "large"]);
export type CaptionSizePreset = z.infer<typeof CaptionSizePresetSchema>;

export const SafeZonePlatformSchema = z.enum([
  "none",
  "instagram-reels",
  "tiktok",
  "youtube-shorts",
]);
export type SafeZonePlatform = z.infer<typeof SafeZonePlatformSchema>;

export const CameraMotionKindSchema = z.enum([
  "steady-move",
  "steady-hold",
  "dynamic-pan",
  "shaky",
  "photo-motion",
]);
export type CameraMotionKind = z.infer<typeof CameraMotionKindSchema>;

export const KenBurnsMoveSchema = z.enum([
  "push-in",
  "pull-out",
  "pan-left",
  "pan-right",
  "drift-focus",
]);
export type KenBurnsMove = z.infer<typeof KenBurnsMoveSchema>;

export const RoomCategorySchema = z.enum([
  "facade",
  "living",
  "kitchen",
  "bedroom",
  "bathroom",
  "pool",
  "outdoor",
  "facility",
  "floorplan",
  "other",
]);
export type RoomCategory = z.infer<typeof RoomCategorySchema>;

export const TextZoneBandSchema = z.enum(["top", "upper", "center", "lower"]);
export type TextZoneBand = z.infer<typeof TextZoneBandSchema>;

export const EntranceMotionSchema = z.enum([
  "fade-rise",
  "mask-reveal",
  "pop-spring",
  "slide-editorial",
]);
export type EntranceMotion = z.infer<typeof EntranceMotionSchema>;

export const ListingModeSchema = z.enum(["sale", "rent"]);
export type ListingMode = z.infer<typeof ListingModeSchema>;

export const AccessPointSchema = z.object({
  label: z.string(),
  minutes: z.number().nonnegative().optional(),
  distanceKm: z.number().nonnegative().optional(),
});
export type AccessPoint = z.infer<typeof AccessPointSchema>;

export const PropertySpecSchema = z.object({
  title: z.string(),
  propertyType: z.string(),
  listingMode: ListingModeSchema,
  location: z.string(),
  priceDisplay: z.string(),
  priceNumeric: z.number().nonnegative().optional(),
  installmentDisplay: z.string().optional(),
  landAreaSqm: z.number().nonnegative().optional(),
  buildingAreaSqm: z.number().nonnegative().optional(),
  areaSqft: z.number().nonnegative().optional(),
  bedrooms: z.number().int().nonnegative().optional(),
  bathrooms: z.number().int().nonnegative().optional(),
  carports: z.number().int().nonnegative().optional(),
  certificate: z.string().optional(),
  highlights: z.array(z.string()),
  facilities: z.array(z.string()),
  accessPoints: z.array(AccessPointSchema),
  promoText: z.string().optional(),
  agentName: z.string().optional(),
  agentPhoneWhatsapp: z.string().optional(),
  rawSourceText: z.string().optional(),
});
export type PropertySpec = z.infer<typeof PropertySpecSchema>;

export const IntakeWarningSchema = z.object({
  code: z.string(),
  severity: z.enum(["info", "warning"]),
  message: z.string(),
  field: z.string().optional(),
});
export type IntakeWarning = z.infer<typeof IntakeWarningSchema>;

export const BrandSurfaceStyleSchema = z.enum([
  "glass-dark",
  "glass-light",
  "editorial-warm",
]);
export type BrandSurfaceStyle = z.infer<typeof BrandSurfaceStyleSchema>;

export const WatermarkPositionSchema = z.enum([
  "top-left",
  "top-right",
  "none",
]);
export type WatermarkPosition = z.infer<typeof WatermarkPositionSchema>;

export const BrandKitSchema = z.object({
  id: z.string(),
  name: z.string(),
  agencyName: z.string(),
  primaryColor: z.string(),
  accentColor: z.string(),
  surfaceStyle: BrandSurfaceStyleSchema,
  headingFont: z.string(),
  bodyFont: z.string(),
  logoDataUrl: z.string().optional(),
  agentName: z.string(),
  agentRole: z.string().optional(),
  agentWhatsapp: z.string(),
  agentPhotoDataUrl: z.string().optional(),
  showWhatsappQr: z.boolean(),
  watermarkPosition: WatermarkPositionSchema,
});
export type BrandKit = z.infer<typeof BrandKitSchema>;

export const SafeZoneMetricSchema = z.object({
  busyness: z.number().min(0).max(1),
  luminance: z.number().min(0).max(1),
  recommendedTextTone: z.enum(["light", "dark"]),
});
export type SafeZoneMetric = z.infer<typeof SafeZoneMetricSchema>;

export const SafeZoneMapSchema = z.object({
  top: SafeZoneMetricSchema,
  upper: SafeZoneMetricSchema,
  center: SafeZoneMetricSchema,
  lower: SafeZoneMetricSchema,
});
export type SafeZoneMap = Record<TextZoneBand, SafeZoneMetric>;

export const FocalPointSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});
export type FocalPoint = z.infer<typeof FocalPointSchema>;

export const AssetAnalysisSchema = z.object({
  sharpnessScore: z.number().min(0).max(100),
  exposureScore: z.number().min(0).max(100),
  stabilityScore: z.number().min(0).max(100),
  aestheticScore: z.number().min(0).max(100),
  colorTemperature: z.enum(["warm", "neutral", "cool"]),
  dominantHex: z.string(),
  motionKind: CameraMotionKindSchema,
  dHashHex: z.string(),
  safeZones: SafeZoneMapSchema,
  bestWindowStartMs: z.number().nonnegative(),
  bestWindowEndMs: z.number().nonnegative(),
  focalPoint: FocalPointSchema,
});
export type AssetAnalysis = z.infer<typeof AssetAnalysisSchema>;

export const MediaAssetSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  filePath: z.string().optional(),
  previewUrl: z.string().optional(),
  kind: z.enum(["video", "photo"]),
  sha256: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  durationMs: z.number().nonnegative(),
  fps: z.number().positive().optional(),
  rotationDeg: z.number(),
  inferredCategory: RoomCategorySchema,
  analysis: AssetAnalysisSchema.optional(),
});
export type MediaAsset = z.infer<typeof MediaAssetSchema>;

export const SceneBeatRoleSchema = z.enum([
  "cold-open",
  "hook",
  "hero-space",
  "specs",
  "location-lifestyle",
  "promo-proof",
  "cta-end-card",
]);
export type SceneBeatRole = z.infer<typeof SceneBeatRoleSchema>;

export const SceneProvenanceSchema = z.enum([
  "intake",
  "ai-director",
  "user-edited",
]);
export type SceneProvenance = z.infer<typeof SceneProvenanceSchema>;

export const SpecPairSchema = z.object({
  label: z.string(),
  value: z.string(),
});
export type SpecPair = z.infer<typeof SpecPairSchema>;

export const SceneSchema = z.object({
  id: z.string(),
  index: z.number().int().nonnegative(),
  beatRole: SceneBeatRoleSchema,
  spokenText: z.string(),
  normalizedSpokenText: z.string(),
  vocalActingCue: z.string().optional(),
  headlineText: z.string().optional(),
  subheadlineText: z.string().optional(),
  kickerText: z.string().optional(),
  badgeText: z.string().optional(),
  listItems: z.array(z.string()).optional(),
  specPairs: z.array(SpecPairSchema).optional(),
  blockType: DesignBlockTypeSchema,
  textZone: TextZoneBandSchema,
  entranceMotion: EntranceMotionSchema,
  provenance: SceneProvenanceSchema,
  durationMs: z.number().positive(),
});
export type Scene = z.infer<typeof SceneSchema>;

export const CarouselSlideRoleSchema = z.enum([
  "hook-cover",
  "hero-space",
  "spec-card",
  "signature-room",
  "location-access",
  "floorplan-kpr",
  "cta-card",
]);
export type CarouselSlideRole = z.infer<typeof CarouselSlideRoleSchema>;

export const CarouselFormatPresetSchema = z.enum(["4:5", "9:16"]);
export type CarouselFormatPreset = z.infer<typeof CarouselFormatPresetSchema>;

export const CAROUSEL_THEME_PACKS = [
  "editorial-ivory",
  "bold-colorblock",
  "atmospheric-luxe",
  "botanical-estate",
  "emerald-champagne",
  "sunset-architect",
  "olive-horizon",
  "monochrome-noir",
] as const;

export const CarouselThemePackSchema = z.enum(CAROUSEL_THEME_PACKS);
export type CarouselThemePack = z.infer<typeof CarouselThemePackSchema>;

export const GRAPHIC_TEXT_SCALES = ["compact", "standard", "bold"] as const;
export const GraphicTextScaleSchema = z.enum(GRAPHIC_TEXT_SCALES);
export type GraphicTextScale = z.infer<typeof GraphicTextScaleSchema>;

export const CAROUSEL_SLIDE_LAYOUTS = [
  "hero-editorial-band",
  "magazine-split-header",
  "color-block-inset",
  "polaroid-amenity-grid",
  "icon-dock-showcase",
  "angled-bento-card",
  "blueprint-kpr-sheet",
  "advisor-split-cta",
] as const;

export const CarouselSlideLayoutSchema = z.enum(CAROUSEL_SLIDE_LAYOUTS);
export type CarouselSlideLayout = z.infer<typeof CarouselSlideLayoutSchema>;

export const CAROUSEL_FORMAT_DIMENSIONS = {
  "4:5": { width: 1080, height: 1350 },
  "9:16": { width: 1080, height: 1920 },
} as const;

export function resolveCarouselFormatDimensions(fmt?: CarouselFormatPreset): {
  width: number;
  height: number;
} {
  const dims =
    CAROUSEL_FORMAT_DIMENSIONS[fmt ?? "4:5"] ?? CAROUSEL_FORMAT_DIMENSIONS["4:5"];
  return { width: dims.width, height: dims.height };
}

export const CarouselSlideSchema = z.object({
  id: z.string(),
  index: z.number().int().nonnegative(),
  role: CarouselSlideRoleSchema,
  slideLayout: CarouselSlideLayoutSchema.optional(),
  assetId: z.string().optional(),
  secondaryAssetIds: z.array(z.string()).optional(),
  kickerText: z.string().optional(),
  headlineText: z.string(),
  subheadlineText: z.string().optional(),
  badgeText: z.string().optional(),
  specPairs: z.array(SpecPairSchema).optional(),
  listItems: z.array(z.string()).optional(),
  blockType: DesignBlockTypeSchema,
  textZone: TextZoneBandSchema,
  fitMode: ShotFitModeSchema.optional(),
  focalPoint: FocalPointSchema.optional(),
  provenance: SceneProvenanceSchema,
});
export type CarouselSlide = z.infer<typeof CarouselSlideSchema>;

export const CarouselDeckConfigSchema = z.object({
  enabled: z.boolean(),
  previewFormat: CarouselFormatPresetSchema,
  themePack: CarouselThemePackSchema.optional(),
  textScale: GraphicTextScaleSchema.optional(),
  customPaperColor: z.string().optional(),
  customBlockColor: z.string().optional(),
  customAccentColor: z.string().optional(),
  showBrandFooterBar: z.boolean().optional(),
  seamlessSplitPair: z.boolean(),
  showSlideCounter: z.boolean(),
  showSwipeHint: z.boolean(),
  slides: z.array(CarouselSlideSchema),
});
export type CarouselDeckConfig = z.infer<typeof CarouselDeckConfigSchema>;

export const FlyerFormatPresetSchema = z.enum(["4:5", "1:1", "9:16"]);
export type FlyerFormatPreset = z.infer<typeof FlyerFormatPresetSchema>;

export const FLYER_FORMAT_DIMENSIONS = {
  "4:5": { width: 1080, height: 1350 },
  "1:1": { width: 1080, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
} as const;

export function resolveFlyerFormatDimensions(fmt?: FlyerFormatPreset): {
  width: number;
  height: number;
} {
  const dims =
    FLYER_FORMAT_DIMENSIONS[fmt ?? "4:5"] ?? FLYER_FORMAT_DIMENSIONS["4:5"];
  return { width: dims.width, height: dims.height };
}

export const FLYER_CAMPAIGN_TAGS = [
  "just-listed",
  "open-house",
  "hot-promo",
  "for-rent",
  "investment-plan",
  "just-sold",
] as const;

export const FlyerCampaignTagSchema = z.enum(FLYER_CAMPAIGN_TAGS);
export type FlyerCampaignTag = z.infer<typeof FlyerCampaignTagSchema>;

export const FLYER_LAYOUT_IDS = [
  "sky-pedestal-cards",
  "weekend-icon-trio",
  "vertical-ribbon-footer",
  "payment-milestone-pillars",
  "glass-feature-sidebar",
  "minimal-corner-overlap",
  "triptych-stat-bar",
  "arch-edge-pills",
  "aerial-pin-callouts",
] as const;

export const FlyerLayoutIdSchema = z.enum(FLYER_LAYOUT_IDS);
export type FlyerLayoutId = z.infer<typeof FlyerLayoutIdSchema>;

export const FlyerPinCalloutSchema = z.object({
  label: z.string(),
  timeOrDistance: z.string(),
});
export type FlyerPinCallout = z.infer<typeof FlyerPinCalloutSchema>;

export const FlyerConfigSchema = z.object({
  enabled: z.boolean(),
  layoutId: FlyerLayoutIdSchema,
  format: FlyerFormatPresetSchema,
  campaignTag: FlyerCampaignTagSchema,
  themePack: CarouselThemePackSchema.optional(),
  textScale: GraphicTextScaleSchema.optional(),
  customPaperColor: z.string().optional(),
  customBlockColor: z.string().optional(),
  customAccentColor: z.string().optional(),
  primaryAssetId: z.string().optional(),
  secondaryAssetIds: z.array(z.string()).optional(),
  kickerText: z.string().optional(),
  headlineText: z.string(),
  subheadlineText: z.string().optional(),
  priceText: z.string().optional(),
  installmentText: z.string().optional(),
  badgeText: z.string().optional(),
  ctaText: z.string().optional(),
  specPairs: z.array(SpecPairSchema).optional(),
  featureItems: z.array(z.string()).optional(),
  pinCallouts: z.array(FlyerPinCalloutSchema).optional(),
  showBrandFooter: z.boolean().optional(),
  showWhatsappQr: z.boolean().optional(),
  fitMode: ShotFitModeSchema.optional(),
  focalPoint: FocalPointSchema.optional(),
  provenance: SceneProvenanceSchema,
});
export type FlyerConfig = z.infer<typeof FlyerConfigSchema>;

export const HookVariantIdSchema = z.enum(["A", "B", "C"]);
export type HookVariantId = z.infer<typeof HookVariantIdSchema>;

export const HookAngleSchema = z.enum(["price", "location", "lifestyle"]);
export type HookAngle = z.infer<typeof HookAngleSchema>;

export const HookBlockTypeSchema = z.enum([
  "hook-classic",
  "hook-split",
  "promo-badge",
]);
export type HookBlockType = z.infer<typeof HookBlockTypeSchema>;

export const HookVariantSchema = z.object({
  id: HookVariantIdSchema,
  label: z.string(),
  angle: HookAngleSchema,
  spokenText: z.string(),
  normalizedSpokenText: z.string(),
  vocalActingCue: z.string().optional(),
  headlineText: z.string(),
  subheadlineText: z.string().optional(),
  kickerText: z.string().optional(),
  blockType: HookBlockTypeSchema,
  durationMs: z.number().positive(),
});
export type HookVariant = z.infer<typeof HookVariantSchema>;

export const TimelineShotSchema = z.object({
  id: z.string(),
  sceneId: z.string(),
  assetId: z.string(),
  kind: z.enum(["video", "photo"]),
  timelineStartMs: z.number().nonnegative(),
  timelineEndMs: z.number().nonnegative(),
  sourceStartMs: z.number().nonnegative(),
  sourceEndMs: z.number().nonnegative(),
  punchIn: z.number().positive(),
  kenBurns: KenBurnsMoveSchema.optional(),
  fitMode: ShotFitModeSchema.optional(),
  focalPoint: FocalPointSchema.optional(),
  transitionIn: z.enum(["cut", "dissolve"]),
  pinned: z.boolean(),
});
export type TimelineShot = z.infer<typeof TimelineShotSchema>;

export const WordTimestampSchema = z.object({
  word: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
});
export type WordTimestamp = z.infer<typeof WordTimestampSchema>;

export const TimingModeSchema = z.enum(["measured", "estimated"]);
export type TimingMode = z.infer<typeof TimingModeSchema>;

export const CaptionCueSchema = z.object({
  id: z.string(),
  sceneId: z.string(),
  text: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  timingMode: TimingModeSchema,
  words: z.array(WordTimestampSchema).optional(),
});
export type CaptionCue = z.infer<typeof CaptionCueSchema>;

export const CreativePlanResultSchema = z.object({
  archetype: CreativeArchetypeSchema,
  lookId: LookIdSchema,
  scenes: z.array(SceneSchema),
  hookVariants: z.array(HookVariantSchema),
  voiceStylePrompt: z.string(),
  socialCaptionText: z.string(),
  hashtags: z.array(z.string()),
  warnings: z.array(IntakeWarningSchema),
  usedModel: z.string(),
});
export type CreativePlanResult = z.infer<typeof CreativePlanResultSchema>;

export const VoiceProviderSchema = z.enum([
  "gemini",
  "elevenlabs",
  "openai",
  "upload",
  "fake",
]);
export type VoiceProvider = z.infer<typeof VoiceProviderSchema>;

export const SpeakingPaceSchema = z.enum(["relaxed", "standard", "energetic"]);
export type SpeakingPace = z.infer<typeof SpeakingPaceSchema>;

export const VoiceConfigSchema = z.object({
  provider: VoiceProviderSchema,
  model: z.string(),
  voiceName: z.string(),
  stylePrompt: z.string(),
  speakingPace: SpeakingPaceSchema,
  uploadedAudioPath: z.string().optional(),
});
export type VoiceConfig = z.infer<typeof VoiceConfigSchema>;

export const SceneTimingSchema = z.object({
  sceneId: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
});
export type SceneTiming = z.infer<typeof SceneTimingSchema>;

export const HookVariantTimingSchema = z.object({
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  audioPath: z.string().optional(),
  audioBase64: z.string().optional(),
});
export type HookVariantTiming = z.infer<typeof HookVariantTimingSchema>;

export const HookVariantTimingsMapSchema = z.object({
  A: HookVariantTimingSchema.optional(),
  B: HookVariantTimingSchema.optional(),
  C: HookVariantTimingSchema.optional(),
});
export type HookVariantTimingsMap = Partial<Record<HookVariantId, HookVariantTiming>>;

export const VoiceSynthesisResultSchema = z.object({
  cacheKey: z.string(),
  modelUsed: z.string(),
  audioFormat: z.literal("wav"),
  sampleRateHz: z.number().int().positive(),
  totalDurationMs: z.number().nonnegative(),
  audioPath: z.string().optional(),
  audioBase64: z.string().optional(),
  sceneTimings: z.array(SceneTimingSchema),
  hookVariantTimings: HookVariantTimingsMapSchema.optional(),
  captionCues: z.array(CaptionCueSchema),
  timingMode: TimingModeSchema,
  fallbackReason: z.string().optional(),
});
export type VoiceSynthesisResult = z.infer<typeof VoiceSynthesisResultSchema>;

export const ProviderReceiptSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  stage: z.enum(["creative-director", "tts"]),
  provider: VoiceProviderSchema,
  model: z.string(),
  status: z.enum(["pending", "succeeded", "failed", "uncertain"]),
  requestHash: z.string(),
  createdAt: z.string(),
  completedAt: z.string().optional(),
  errorMessage: z.string().optional(),
});
export type ProviderReceipt = z.infer<typeof ProviderReceiptSchema>;

export const BgmMoodSchema = z.enum([
  "luxury-calm",
  "modern-upbeat",
  "warm-acoustic",
  "promo-drive",
]);
export type BgmMood = z.infer<typeof BgmMoodSchema>;

export const SoundFxPresetSchema = z.enum(["off", "subtle", "crisp"]);
export type SoundFxPreset = z.infer<typeof SoundFxPresetSchema>;

export const BgmTrackSchema = z.object({
  id: z.string(),
  title: z.string(),
  mood: BgmMoodSchema,
  bpm: z.number().positive(),
  durationMs: z.number().positive(),
  urlOrPath: z.string(),
  beatTimestampsMs: z.array(z.number().nonnegative()),
  license: z.enum(["CC0", "user-upload"]),
});
export type BgmTrack = z.infer<typeof BgmTrackSchema>;

export const PreferredEncoderSchema = z.enum(["auto", "hardware", "software"]);
export type PreferredEncoder = z.infer<typeof PreferredEncoderSchema>;

export const ExportOptionsSchema = z.object({
  outputDir: z.string(),
  includeMaster: z.boolean(),
  includeAbHooks: z.boolean(),
  includeCleanNoText: z.boolean(),
  includeSocialCaptionTxt: z.boolean(),
  includeCoverPoster: z.boolean().optional(),
  includeSubtitlesSrt: z.boolean().optional(),
  includeCarousel4x5: z.boolean().optional(),
  includeCarousel9x16: z.boolean().optional(),
  includeCarouselPdf: z.boolean().optional(),
  includeFlyerPng: z.boolean().optional(),
  includeFlyer4x5: z.boolean().optional(),
  includeFlyer1x1: z.boolean().optional(),
  includeFlyer9x16: z.boolean().optional(),
  includeFlyerPdf: z.boolean().optional(),
  preferredEncoder: PreferredEncoderSchema.optional(),
  quality: ReelExportQualitySchema.optional(),
});
export type ExportOptions = z.infer<typeof ExportOptionsSchema>;

export const HookMp4PathsMapSchema = z.object({
  A: z.string().optional(),
  B: z.string().optional(),
  C: z.string().optional(),
});
export type HookMp4PathsMap = Partial<Record<HookVariantId, string>>;

export const ExportArtifactSummarySchema = z.object({
  masterMp4Path: z.string().optional(),
  hookMp4Paths: HookMp4PathsMapSchema.optional(),
  cleanNoTextMp4Path: z.string().optional(),
  socialCaptionTxtPath: z.string().optional(),
  coverPosterJpgPath: z.string().optional(),
  subtitlesSrtPath: z.string().optional(),
  carousel4x5Count: z.number().int().nonnegative().optional(),
  carousel9x16Count: z.number().int().nonnegative().optional(),
  carouselPdfPath: z.string().optional(),
  flyerPngPath: z.string().optional(),
  flyer4x5JpgPath: z.string().optional(),
  flyer1x1JpgPath: z.string().optional(),
  flyer9x16JpgPath: z.string().optional(),
  flyerPdfPath: z.string().optional(),
  encoderUsed: z.string(),
  quality: ReelExportQualitySchema.optional(),
  durationMs: z.number().nonnegative(),
  verified: z.boolean(),
});
export type ExportArtifactSummary = z.infer<typeof ExportArtifactSummarySchema>;

export const ExportProgressEventSchema = z.object({
  jobId: z.string(),
  stage: z.enum([
    "preparing",
    "rendering-frames",
    "encoding",
    "muxing",
    "verifying",
    "completed",
    "failed",
    "cancelled",
  ]),
  progress: z.number().min(0).max(1),
  message: z.string(),
  currentVariant: z.enum(["master", "A", "B", "C", "clean"]).optional(),
  summary: ExportArtifactSummarySchema.optional(),
  errorMessage: z.string().optional(),
});
export type ExportProgressEvent = z.infer<typeof ExportProgressEventSchema>;

export const InvalidationFlagsSchema = z.object({
  voiceStale: z.boolean(),
  timelineStale: z.boolean(),
  exportStale: z.boolean(),
  reasons: z.array(z.string()),
});
export type InvalidationFlags = z.infer<typeof InvalidationFlagsSchema>;

export const ProjectStateSchema = z.object({
  id: z.string(),
  name: z.string(),
  projectKind: ProjectKindSchema.optional(),
  locale: LocaleIdSchema,
  archetype: CreativeArchetypeSchema,
  lookId: LookIdSchema,
  colorGrade: ColorGradePresetSchema.optional(),
  creativeProvider: CreativeProviderSchema.optional(),
  aspectRatio: AspectRatioPresetSchema.optional(),
  captionSize: CaptionSizePresetSchema,
  captionStyle: CaptionStyleSchema.optional(),
  safeZonePlatform: SafeZonePlatformSchema,
  beatSyncEnabled: z.boolean(),
  bgmTrackId: z.string(),
  bgmVolume: z.number().min(0).max(1),
  soundFxPreset: SoundFxPresetSchema.optional(),
  customBgmTrack: BgmTrackSchema.optional(),
  enableAbHooks: z.boolean(),
  activeHookId: HookVariantIdSchema,
  propertySpec: PropertySpecSchema,
  brandKit: BrandKitSchema,
  assets: z.array(MediaAssetSchema),
  scenes: z.array(SceneSchema),
  hookVariants: z.array(HookVariantSchema),
  shots: z.array(TimelineShotSchema),
  captionCues: z.array(CaptionCueSchema),
  carouselDeck: CarouselDeckConfigSchema.optional(),
  flyerConfig: FlyerConfigSchema.optional(),
  socialCaptionText: z.string(),
  hashtags: z.array(z.string()),
  voiceConfig: VoiceConfigSchema,
  voiceResult: VoiceSynthesisResultSchema.optional(),
  revision: z.number().int().nonnegative(),
  invalidationState: InvalidationFlagsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectState = z.infer<typeof ProjectStateSchema>;

export const ProjectSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  projectKind: ProjectKindSchema.optional(),
  locale: LocaleIdSchema,
  updatedAt: z.string(),
  revision: z.number().int().nonnegative(),
});
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;

export const RuntimeInfoSchema = z.object({
  platform: z.string(),
  appVersion: z.string(),
  ffmpegAvailable: z.boolean(),
  ffprobeAvailable: z.boolean(),
  hasGeminiApiKey: z.boolean(),
});
export type RuntimeInfo = z.infer<typeof RuntimeInfoSchema>;

export interface StudioIpcContract {
  getRuntimeInfo(): Promise<RuntimeInfo>;
  getApiKeyStatus(): Promise<{ configured: boolean; maskedKey?: string }>;
  setApiKey(apiKey: string): Promise<{ configured: boolean; maskedKey?: string }>;
  clearApiKey(): Promise<{ configured: boolean }>;

  listProjects(): Promise<ProjectSummary[]>;
  loadProject(projectId: string): Promise<ProjectState | null>;
  saveProject(project: ProjectState): Promise<{ revision: number; updatedAt: string }>;
  deleteProject(projectId: string): Promise<{ deleted: boolean }>;

  listBrandKits(): Promise<BrandKit[]>;
  saveBrandKit(brandKit: BrandKit): Promise<BrandKit>;
  deleteBrandKit(brandKitId: string): Promise<{ deleted: boolean }>;

  pickMediaFiles(): Promise<string[]>;
  pickAudioFile(): Promise<string | null>;
  pickOutputDirectory(): Promise<string | null>;
  ingestMediaFiles(projectId: string, filePaths: string[]): Promise<MediaAsset[]>;

  generateCreativePlan(input: {
    projectId: string;
    propertySpec: PropertySpec;
    assets: MediaAsset[];
    locale: LocaleId;
    archetype: CreativeArchetype;
    lookId: LookId;
    enableAbHooks: boolean;
  }): Promise<CreativePlanResult>;

  synthesizeVoice(input: {
    projectId: string;
    scenes: Scene[];
    hookVariants: HookVariant[];
    enableAbHooks: boolean;
    locale: LocaleId;
    voiceConfig: VoiceConfig;
  }): Promise<VoiceSynthesisResult>;

  listProviderReceipts(projectId: string): Promise<ProviderReceipt[]>;

  startExport(input: {
    project: ProjectState;
    options: ExportOptions;
  }): Promise<{ jobId: string }>;
  cancelExport(jobId: string): Promise<{ cancelled: boolean }>;
  onExportProgress(listener: (event: ExportProgressEvent) => void): () => void;
  openPathInExplorer(targetPath: string): Promise<void>;
}

function generateId(prefix: string): string {
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID === "function") {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultBrandKit(overrides?: Partial<BrandKit>): BrandKit {
  return {
    id: overrides?.id ?? "brand-default",
    name: overrides?.name ?? "Editorial Atelier",
    agencyName: overrides?.agencyName ?? "Atelier Property Realty",
    primaryColor: overrides?.primaryColor ?? "#111827",
    accentColor: overrides?.accentColor ?? "#D4AF37",
    surfaceStyle: overrides?.surfaceStyle ?? "glass-dark",
    headingFont: overrides?.headingFont ?? "Playfair Display",
    bodyFont: overrides?.bodyFont ?? "Plus Jakarta Sans",
    logoDataUrl: overrides?.logoDataUrl,
    agentName: overrides?.agentName ?? "Nadia Pratama",
    agentRole: overrides?.agentRole ?? "Senior Property Advisor",
    agentWhatsapp: overrides?.agentWhatsapp ?? "+62 812-3456-7890",
    agentPhotoDataUrl: overrides?.agentPhotoDataUrl,
    showWhatsappQr: overrides?.showWhatsappQr ?? false,
    watermarkPosition: overrides?.watermarkPosition ?? "top-left",
  };
}

export function createDefaultPropertySpec(overrides?: Partial<PropertySpec>): PropertySpec {
  return {
    title: overrides?.title ?? "",
    propertyType: overrides?.propertyType ?? "House",
    listingMode: overrides?.listingMode ?? "sale",
    location: overrides?.location ?? "",
    priceDisplay: overrides?.priceDisplay ?? "",
    priceNumeric: overrides?.priceNumeric,
    installmentDisplay: overrides?.installmentDisplay,
    landAreaSqm: overrides?.landAreaSqm,
    buildingAreaSqm: overrides?.buildingAreaSqm,
    areaSqft: overrides?.areaSqft,
    bedrooms: overrides?.bedrooms,
    bathrooms: overrides?.bathrooms,
    carports: overrides?.carports,
    certificate: overrides?.certificate,
    highlights: overrides?.highlights ?? [],
    facilities: overrides?.facilities ?? [],
    accessPoints: overrides?.accessPoints ?? [],
    promoText: overrides?.promoText,
    agentName: overrides?.agentName,
    agentPhoneWhatsapp: overrides?.agentPhoneWhatsapp,
    rawSourceText: overrides?.rawSourceText,
  };
}

export function createDefaultProjectState(overrides?: Partial<ProjectState>): ProjectState {
  const now = new Date().toISOString();
  const locale: LocaleId = overrides?.locale ?? "id-ID";

  return {
    id: overrides?.id ?? generateId("proj"),
    name: overrides?.name ?? "Untitled Property Reel",
    projectKind: overrides?.projectKind,
    locale,
    archetype: overrides?.archetype ?? "architectural-luxury",
    lookId: overrides?.lookId ?? "luxury-editorial",
    colorGrade: overrides?.colorGrade,
    creativeProvider: overrides?.creativeProvider,
    aspectRatio: overrides?.aspectRatio,
    captionSize: overrides?.captionSize ?? "medium",
    captionStyle: overrides?.captionStyle,
    safeZonePlatform: overrides?.safeZonePlatform ?? "instagram-reels",
    beatSyncEnabled: overrides?.beatSyncEnabled ?? true,
    bgmTrackId: overrides?.bgmTrackId ?? "luxury-calm-01",
    bgmVolume: overrides?.bgmVolume ?? 0.22,
    soundFxPreset: overrides?.soundFxPreset ?? "subtle",
    customBgmTrack: overrides?.customBgmTrack,
    enableAbHooks: overrides?.enableAbHooks ?? true,
    activeHookId: overrides?.activeHookId ?? "A",
    propertySpec: overrides?.propertySpec ?? createDefaultPropertySpec(),
    brandKit: overrides?.brandKit ?? createDefaultBrandKit(),
    assets: overrides?.assets ?? [],
    scenes: overrides?.scenes ?? [],
    hookVariants: overrides?.hookVariants ?? [],
    shots: overrides?.shots ?? [],
    captionCues: overrides?.captionCues ?? [],
    carouselDeck: overrides?.carouselDeck,
    flyerConfig: overrides?.flyerConfig,
    socialCaptionText: overrides?.socialCaptionText ?? "",
    hashtags: overrides?.hashtags ?? [],
    voiceConfig: overrides?.voiceConfig ?? {
      provider: "gemini",
      model: "gemini-3.8-flash-tts",
      voiceName: locale === "id-ID" ? "Aoede" : "Kore",
      stylePrompt:
        locale === "id-ID"
          ? "Warm, articulate Indonesian real estate presenter with confident pacing."
          : "Warm, articulate modern luxury real estate host with confident pacing.",
      speakingPace: "standard",
    },
    voiceResult: overrides?.voiceResult,
    revision: overrides?.revision ?? 0,
    invalidationState: overrides?.invalidationState ?? {
      voiceStale: false,
      timelineStale: false,
      exportStale: false,
      reasons: [],
    },
    createdAt: overrides?.createdAt ?? now,
    updatedAt: overrides?.updatedAt ?? now,
  };
}
