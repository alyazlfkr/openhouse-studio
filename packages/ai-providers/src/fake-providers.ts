import type {
  CreativePlanResult,
  HookVariant,
  Scene,
  VoiceSynthesisResult,
} from "@revs/shared-types";
import { stripVocalActingCues } from "./audio-aligner.ts";
import { bytesToBase64 } from "./binary-utils.ts";
import {
  GeminiCreativeDirectorAdapter,
  type CreativeDirectorRequest,
  type GeminiGenerateContentClient,
} from "./gemini-director.ts";
import {
  GeminiTtsAdapter,
  prepareSingleShotTtsPrompt,
  type TtsSynthesisRequest,
} from "./gemini-tts.ts";
import {
  GEMINI_CREATIVE_FALLBACK,
  GEMINI_CREATIVE_PRIMARY,
  GEMINI_TTS_FALLBACK,
  GEMINI_TTS_PRIMARY,
} from "./models.ts";
import { QuotaAndRetryGuard } from "./retry-guard.ts";
import {
  STANDARD_WAV_SAMPLE_RATE,
  concatWavSegments,
  createSilenceSamples,
  createToneSamples,
  encodePcm16Wav,
} from "./wav-utils.ts";

export type FaultInjectionMode =
  | "none"
  | "rate_limit_primary"
  | "rate_limit_all"
  | "network_timeout_uncertain"
  | "invalid_key";

export interface FakeCreativeDirectorOptions {
  faultMode?: FaultInjectionMode;
  guard?: QuotaAndRetryGuard;
  offlineFallback?: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>;
  injectHallucinatedPrice?: string;
}

export interface FakeTtsOptions {
  faultMode?: FaultInjectionMode;
  guard?: QuotaAndRetryGuard;
  silenceGapMs?: number;
  continuousSpeechWithoutPauses?: boolean;
  msPerWord?: number;
}

function makeFaultError(mode: FaultInjectionMode, model: string): Error & {
  status?: number;
  code?: string;
} {
  if (mode === "rate_limit_primary" || mode === "rate_limit_all") {
    const err = new Error(`429 RESOURCE_EXHAUSTED: Free-tier quota reached for ${model}`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = 429;
    err.code = "RESOURCE_EXHAUSTED";
    return err;
  }

  if (mode === "invalid_key") {
    const err = new Error("401 UNAUTHENTICATED: API key invalid") as Error & {
      status?: number;
      code?: string;
    };
    err.status = 401;
    err.code = "UNAUTHENTICATED";
    return err;
  }

  const err = new Error(
    `Request timed out after dispatch for ${model} (ETIMEDOUT)`
  ) as Error & { status?: number; code?: string };
  err.name = "TimeoutError";
  err.code = "ETIMEDOUT";
  return err;
}

export function buildDeterministicCreativePlan(
  req: CreativeDirectorRequest,
  usedModel = "deterministic-offline-director",
  injectHallucinatedPrice?: string
): CreativePlanResult {
  const s = req.propertySpec;
  const isId = req.locale === "id-ID";
  const priceText = injectHallucinatedPrice ?? (s.priceDisplay || (isId ? "Hubungi agen" : "Contact agent"));
  const locationText = s.location || (isId ? "Lokasi Strategis" : "Prime Location");
  const titleText = s.title || s.propertyType;

  const specPairs: Array<{ label: string; value: string }> = [];
  if (s.bedrooms !== undefined) {
    specPairs.push({ label: isId ? "KT" : "Beds", value: String(s.bedrooms) });
  }
  if (s.bathrooms !== undefined) {
    specPairs.push({ label: isId ? "KM" : "Baths", value: String(s.bathrooms) });
  }
  if (s.buildingAreaSqm !== undefined) {
    specPairs.push({ label: isId ? "LB" : "Build", value: `${s.buildingAreaSqm} m2` });
  } else if (s.areaSqft !== undefined) {
    specPairs.push({ label: "Area", value: `${s.areaSqft} sqft` });
  }
  if (s.landAreaSqm !== undefined) {
    specPairs.push({ label: "LT", value: `${s.landAreaSqm} m2` });
  }

  const firstHighlight =
    s.highlights[0] ?? (isId ? "Tata ruang terang alami" : "Sun-drenched open layout");
  const firstAccess = s.accessPoints[0]
    ? s.accessPoints[0].minutes !== undefined
      ? isId
        ? `${s.accessPoints[0].minutes} menit ke ${s.accessPoints[0].label}`
        : `${s.accessPoints[0].minutes} min to ${s.accessPoints[0].label}`
      : s.accessPoints[0].label
    : locationText;

  const scenes: Scene[] = isId
    ? [
        {
          id: "scene_1",
          index: 0,
          beatRole: "hook",
          spokenText: `[energetic] Lihat ${titleText} di ${locationText} dengan harga ${priceText}.`,
          normalizedSpokenText: `Lihat ${titleText} di ${locationText} dengan harga ${priceText}.`,
          vocalActingCue: "energetic",
          headlineText: priceText,
          subheadlineText: locationText,
          kickerText: s.propertyType.toUpperCase(),
          blockType: "hook-classic",
          textZone: "upper",
          entranceMotion: "pop-spring",
          provenance: "ai-director",
          durationMs: 3200,
        },
        {
          id: "scene_2",
          index: 1,
          beatRole: "hero-space",
          spokenText: `[warm] Ruang utamanya menonjolkan ${firstHighlight} yang terasa lega sejak langkah pertama.`,
          normalizedSpokenText: `Ruang utamanya menonjolkan ${firstHighlight} yang terasa lega sejak langkah pertama.`,
          vocalActingCue: "warm",
          headlineText: firstHighlight,
          blockType: "headline-stack",
          textZone: "lower",
          entranceMotion: "fade-rise",
          provenance: "ai-director",
          durationMs: 3600,
        },
        {
          id: "scene_3",
          index: 2,
          beatRole: "specs",
          spokenText: `[clear] Spesifikasi lengkap siap pakai untuk kebutuhan keluarga modern.`,
          normalizedSpokenText: `Spesifikasi lengkap siap pakai untuk kebutuhan keluarga modern.`,
          vocalActingCue: "clear",
          headlineText: "Spesifikasi Unit",
          specPairs: specPairs.length > 0 ? specPairs : [{ label: "Tipe", value: s.propertyType }],
          blockType: "spec-chips",
          textZone: "lower",
          entranceMotion: "slide-editorial",
          provenance: "ai-director",
          durationMs: 3400,
        },
        {
          id: "scene_4",
          index: 3,
          beatRole: "location-lifestyle",
          spokenText: `[warm] Akses harian sangat praktis, ${firstAccess}.`,
          normalizedSpokenText: `Akses harian sangat praktis, ${firstAccess}.`,
          vocalActingCue: "warm",
          headlineText: locationText,
          subheadlineText: firstAccess,
          blockType: "location-pin",
          textZone: "upper",
          entranceMotion: "mask-reveal",
          provenance: "ai-director",
          durationMs: 3200,
        },
        {
          id: "scene_5",
          index: 4,
          beatRole: "cta-end-card",
          spokenText: `[confident] Jadwalkan kunjungan pribadi Anda lewat WhatsApp sekarang.`,
          normalizedSpokenText: `Jadwalkan kunjungan pribadi Anda lewat WhatsApp sekarang.`,
          vocalActingCue: "confident",
          headlineText: "Jadwalkan Survei Unit",
          subheadlineText: s.agentName ?? "Property Advisor",
          blockType: "agent-end-card",
          textZone: "center",
          entranceMotion: "fade-rise",
          provenance: "ai-director",
          durationMs: 3000,
        },
      ]
    : [
        {
          id: "scene_1",
          index: 0,
          beatRole: "hook",
          spokenText: `[energetic] Step inside ${titleText} in ${locationText}, listed at ${priceText}.`,
          normalizedSpokenText: `Step inside ${titleText} in ${locationText}, listed at ${priceText}.`,
          vocalActingCue: "energetic",
          headlineText: priceText,
          subheadlineText: locationText,
          kickerText: s.propertyType.toUpperCase(),
          blockType: "hook-classic",
          textZone: "upper",
          entranceMotion: "pop-spring",
          provenance: "ai-director",
          durationMs: 3200,
        },
        {
          id: "scene_2",
          index: 1,
          beatRole: "hero-space",
          spokenText: `[warm] Inside, ${firstHighlight} anchors the living space with crisp natural light.`,
          normalizedSpokenText: `Inside, ${firstHighlight} anchors the living space with crisp natural light.`,
          vocalActingCue: "warm",
          headlineText: firstHighlight,
          blockType: "headline-stack",
          textZone: "lower",
          entranceMotion: "fade-rise",
          provenance: "ai-director",
          durationMs: 3600,
        },
        {
          id: "scene_3",
          index: 2,
          beatRole: "specs",
          spokenText: `[clear] Thoughtfully proportioned specs built for effortless everyday living.`,
          normalizedSpokenText: `Thoughtfully proportioned specs built for effortless everyday living.`,
          vocalActingCue: "clear",
          headlineText: "Property Specs",
          specPairs: specPairs.length > 0 ? specPairs : [{ label: "Type", value: s.propertyType }],
          blockType: "spec-chips",
          textZone: "lower",
          entranceMotion: "slide-editorial",
          provenance: "ai-director",
          durationMs: 3400,
        },
        {
          id: "scene_4",
          index: 3,
          beatRole: "location-lifestyle",
          spokenText: `[warm] Daily commute stays effortless with ${firstAccess}.`,
          normalizedSpokenText: `Daily commute stays effortless with ${firstAccess}.`,
          vocalActingCue: "warm",
          headlineText: locationText,
          subheadlineText: firstAccess,
          blockType: "location-pin",
          textZone: "upper",
          entranceMotion: "mask-reveal",
          provenance: "ai-director",
          durationMs: 3200,
        },
        {
          id: "scene_5",
          index: 4,
          beatRole: "cta-end-card",
          spokenText: `[confident] Message on WhatsApp to book your private tour today.`,
          normalizedSpokenText: `Message on WhatsApp to book your private tour today.`,
          vocalActingCue: "confident",
          headlineText: "Book a Private Tour",
          subheadlineText: s.agentName ?? "Property Advisor",
          blockType: "agent-end-card",
          textZone: "center",
          entranceMotion: "fade-rise",
          provenance: "ai-director",
          durationMs: 3000,
        },
      ];

  const hookVariants: HookVariant[] = [
    {
      id: "A",
      label: isId ? "Angle Harga" : "Price Angle",
      angle: "price",
      spokenText: scenes[0].spokenText,
      normalizedSpokenText: scenes[0].normalizedSpokenText,
      vocalActingCue: "energetic",
      headlineText: priceText,
      subheadlineText: locationText,
      kickerText: isId ? "HARGA RESMI" : "LISTED AT",
      blockType: "hook-classic",
      durationMs: 3200,
    },
    ...(req.enableAbHooks
      ? ([
          {
            id: "B",
            label: isId ? "Angle Lokasi" : "Location Angle",
            angle: "location",
            spokenText: isId
              ? `[warm] Cari ${s.propertyType} dengan akses ${firstAccess}? Ini unitnya.`
              : `[warm] Looking for a ${s.propertyType} just ${firstAccess}? Look here.`,
            normalizedSpokenText: isId
              ? `Cari ${s.propertyType} dengan akses ${firstAccess}? Ini unitnya.`
              : `Looking for a ${s.propertyType} just ${firstAccess}? Look here.`,
            vocalActingCue: "warm",
            headlineText: locationText,
            subheadlineText: firstAccess,
            kickerText: isId ? "AKSES STRATEGIS" : "PRIME ACCESS",
            blockType: "hook-split",
            durationMs: 3000,
          },
          {
            id: "C",
            label: isId ? "Angle Gaya Hidup" : "Lifestyle Angle",
            angle: "lifestyle",
            spokenText: isId
              ? `[intimate] Rasakan ruang dengan ${firstHighlight} di jantung ${locationText}.`
              : `[intimate] Experience ${firstHighlight} right in the heart of ${locationText}.`,
            normalizedSpokenText: isId
              ? `Rasakan ruang dengan ${firstHighlight} di jantung ${locationText}.`
              : `Experience ${firstHighlight} right in the heart of ${locationText}.`,
            vocalActingCue: "intimate",
            headlineText: firstHighlight,
            subheadlineText: locationText,
            kickerText: isId ? "GAYA HIDUP" : "LIFESTYLE",
            blockType: "promo-badge",
            durationMs: 3000,
          },
        ] as HookVariant[])
      : []),
  ];

  return {
    archetype: req.archetype,
    lookId: req.lookId,
    scenes,
    hookVariants,
    voiceStylePrompt: isId
      ? "Presenter properti modern yang hangat, jelas, dan percaya diri."
      : "Warm, articulate modern real estate host with confident pacing.",
    socialCaptionText: isId
      ? `${titleText} di ${locationText} — ${priceText}. ${firstHighlight}. Hubungi WhatsApp untuk jadwal survei.`
      : `${titleText} in ${locationText} — ${priceText}. ${firstHighlight}. Message on WhatsApp to book a private showing.`,
    hashtags: isId
      ? ["#PropertiIndonesia", "#RumahDijual", "#RealEstateReels", "#TourRumah"]
      : ["#RealEstateReels", "#HomeTour", "#PropertyListing", "#Architecture"],
    warnings: [],
    usedModel,
  };
}

export class FakeCreativeDirectorAdapter {
  private faultMode: FaultInjectionMode;
  readonly guard: QuotaAndRetryGuard;
  private readonly offlineFallback?: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>;
  private readonly injectHallucinatedPrice?: string;
  readonly calledModels: string[] = [];

  constructor(options?: FakeCreativeDirectorOptions) {
    this.faultMode = options?.faultMode ?? "none";
    this.guard = options?.guard ?? new QuotaAndRetryGuard();
    this.offlineFallback = options?.offlineFallback;
    this.injectHallucinatedPrice = options?.injectHallucinatedPrice;
  }

  setFaultMode(mode: FaultInjectionMode): void {
    this.faultMode = mode;
  }

  async generateCreativePlan(req: CreativeDirectorRequest): Promise<CreativePlanResult> {
    const fakeClient: GeminiGenerateContentClient = {
      models: {
        generateContent: async ({ model }) => {
          this.calledModels.push(model);

          if (this.faultMode === "rate_limit_primary" && model === GEMINI_CREATIVE_PRIMARY) {
            throw makeFaultError("rate_limit_primary", model);
          }
          if (this.faultMode === "rate_limit_all") {
            throw makeFaultError("rate_limit_all", model);
          }
          if (this.faultMode === "invalid_key") {
            throw makeFaultError("invalid_key", model);
          }
          if (this.faultMode === "network_timeout_uncertain") {
            throw makeFaultError("network_timeout_uncertain", model);
          }

          const plan = buildDeterministicCreativePlan(
            req,
            model,
            this.injectHallucinatedPrice
          );
          return {
            text: JSON.stringify(plan),
          };
        },
      },
    };

    const director = new GeminiCreativeDirectorAdapter({
      client: fakeClient,
      guard: this.guard,
      offlineFallback: this.offlineFallback,
      primaryModel: GEMINI_CREATIVE_PRIMARY,
      fallbackModel: GEMINI_CREATIVE_FALLBACK,
    });

    return director.generateCreativePlan(req);
  }
}

export function synthesizeSpeechLikeSegmentWav(
  text: string,
  options?: {
    baseFreqHz?: number;
    msPerWord?: number;
    sampleRateHz?: number;
  }
): Uint8Array {
  const sampleRateHz = options?.sampleRateHz ?? STANDARD_WAV_SAMPLE_RATE;
  const msPerWord = options?.msPerWord ?? 240;
  const baseFreqHz = options?.baseFreqHz ?? 260;

  const clean = stripVocalActingCues(text);
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = Math.max(2, words.length);
  const totalSpeechMs = Math.max(480, wordCount * msPerWord);

  // Build modulated continuous voiced speech (small 25ms intra-word dips so scene silence >= 160ms stands out cleanly)
  const parts: Int16Array[] = [];
  const perWordMs = Math.max(120, Math.round(totalSpeechMs / wordCount));

  for (let i = 0; i < wordCount; i++) {
    const freq = baseFreqHz + ((i * 37) % 110);
    const voicedMs = Math.max(95, perWordMs - 25);
    parts.push(createToneSamples(voicedMs, freq, 0.3, sampleRateHz));
    if (i < wordCount - 1) {
      parts.push(createSilenceSamples(25, sampleRateHz));
    }
  }

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const merged = new Int16Array(totalLen);
  let cursor = 0;
  for (const part of parts) {
    merged.set(part, cursor);
    cursor += part.length;
  }

  return encodePcm16Wav(merged, sampleRateHz, 1);
}

export class FakeTtsAdapter {
  private faultMode: FaultInjectionMode;
  readonly guard: QuotaAndRetryGuard;
  private readonly silenceGapMs: number;
  private readonly continuousSpeechWithoutPauses: boolean;
  private readonly msPerWord: number;
  private readonly cache = new Map<string, VoiceSynthesisResult>();
  readonly calledModels: string[] = [];

  constructor(options?: FakeTtsOptions) {
    this.faultMode = options?.faultMode ?? "none";
    this.guard = options?.guard ?? new QuotaAndRetryGuard();
    this.silenceGapMs = options?.silenceGapMs ?? 450;
    this.continuousSpeechWithoutPauses =
      options?.continuousSpeechWithoutPauses ?? false;
    this.msPerWord = options?.msPerWord ?? 220;
  }

  setFaultMode(mode: FaultInjectionMode): void {
    this.faultMode = mode;
  }

  async synthesizeVoice(request: TtsSynthesisRequest): Promise<VoiceSynthesisResult> {
    const prepared = prepareSingleShotTtsPrompt(request);

    const fakeClient: GeminiGenerateContentClient = {
      models: {
        generateContent: async ({ model }) => {
          this.calledModels.push(model);

          if (this.faultMode === "rate_limit_primary" && model === GEMINI_TTS_PRIMARY) {
            throw makeFaultError("rate_limit_primary", model);
          }
          if (this.faultMode === "rate_limit_all") {
            throw makeFaultError("rate_limit_all", model);
          }
          if (this.faultMode === "invalid_key") {
            throw makeFaultError("invalid_key", model);
          }
          if (this.faultMode === "network_timeout_uncertain") {
            throw makeFaultError("network_timeout_uncertain", model);
          }

          const allTexts = [
            ...request.scenes.map((s) => s.normalizedSpokenText || s.spokenText),
            ...prepared.appendedHooks.map((h) => h.normalizedSpokenText || h.spokenText),
          ];

          const segmentWavs = allTexts.map((txt, idx) =>
            synthesizeSpeechLikeSegmentWav(txt, {
              baseFreqHz: 240 + (idx % 5) * 35,
              msPerWord: this.msPerWord,
              sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
            })
          );

          const combinedWav = concatWavSegments(segmentWavs, {
            silenceGapMs: this.continuousSpeechWithoutPauses ? 0 : this.silenceGapMs,
            targetSampleRateHz: STANDARD_WAV_SAMPLE_RATE,
          });

          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "audio/wav",
                        data: bytesToBase64(combinedWav),
                      },
                    },
                  ],
                },
              },
            ],
          };
        },
      },
    };

    const tts = new GeminiTtsAdapter({
      client: fakeClient,
      guard: this.guard,
      primaryModel: GEMINI_TTS_PRIMARY,
      fallbackModel: GEMINI_TTS_FALLBACK,
      cache: this.cache,
    });

    return tts.synthesizeVoice(request);
  }
}

export class FakeAiProviders {
  readonly director: FakeCreativeDirectorAdapter;
  readonly tts: FakeTtsAdapter;
  readonly guard: QuotaAndRetryGuard;

  constructor(options?: {
    faultMode?: FaultInjectionMode;
    guard?: QuotaAndRetryGuard;
    offlineFallback?: FakeCreativeDirectorOptions["offlineFallback"];
  }) {
    this.guard = options?.guard ?? new QuotaAndRetryGuard();
    this.director = new FakeCreativeDirectorAdapter({
      faultMode: options?.faultMode,
      guard: this.guard,
      offlineFallback: options?.offlineFallback,
    });
    this.tts = new FakeTtsAdapter({
      faultMode: options?.faultMode,
      guard: this.guard,
    });
  }

  setFaultMode(mode: FaultInjectionMode): void {
    this.director.setFaultMode(mode);
    this.tts.setFaultMode(mode);
  }
}
