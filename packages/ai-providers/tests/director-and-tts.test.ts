import { describe, expect, it } from "vitest";
import {
  createDefaultPropertySpec,
  type MediaAsset,
  type VoiceConfig,
} from "@revs/shared-types";
import {
  DirectorHallucinationError,
  FakeCreativeDirectorAdapter,
  FakeTtsAdapter,
  GEMINI_CREATIVE_FALLBACK,
  GEMINI_CREATIVE_PRIMARY,
  GEMINI_TTS_FALLBACK,
  GEMINI_TTS_PRIMARY,
  GeminiCreativeDirectorAdapter,
  GeminiTtsAdapter,
  ProviderInvocationError,
  UncertainReceiptBlockedError,
  buildCompactDirectorPrompt,
  buildDeterministicCreativePlan,
  createSilenceSamples,
  createToneSamples,
  decodeWavPcm16,
  extractNormalizedWavFromGeminiAudioResponse,
  normalizeDirectorResult,
  validateDirectorOutputAgainstSpec,
  type CreativeDirectorRequest,
  type GeminiGenerateContentClient,
} from "../src/index.ts";

function makeSampleRequest(): CreativeDirectorRequest {
  const propertySpec = createDefaultPropertySpec({
    title: "Cluster Navapark Modern Tropical",
    propertyType: "House",
    listingMode: "sale",
    location: "BSD City, Tangerang",
    priceDisplay: "Rp 2,5 Miliar",
    priceNumeric: 2_500_000_000,
    installmentDisplay: "Cicilan 12 Juta/bln",
    landAreaSqm: 120,
    buildingAreaSqm: 145,
    bedrooms: 4,
    bathrooms: 3,
    carports: 2,
    certificate: "SHM",
    highlights: ["Plafon double height 6 meter", "Taman belakang privat"],
    facilities: ["Clubhouse", "One-gate security 24 jam"],
    accessPoints: [{ label: "Tol Serbaraja", minutes: 5 }],
    promoText: "Free BPHTB",
    agentName: "Nadia Pratama",
  });

  const assets: MediaAsset[] = [
    {
      id: "asset-1",
      fileName: "facade.mp4",
      kind: "video",
      sha256: "abc123",
      width: 1080,
      height: 1920,
      durationMs: 6000,
      fps: 30,
      rotationDeg: 0,
      inferredCategory: "facade",
    },
    {
      id: "asset-2",
      fileName: "living.jpg",
      kind: "photo",
      sha256: "def456",
      width: 1080,
      height: 1920,
      durationMs: 0,
      rotationDeg: 0,
      inferredCategory: "living",
    },
  ];

  return {
    projectId: "proj-bsd-01",
    propertySpec,
    assets,
    locale: "id-ID",
    archetype: "architectural-luxury",
    lookId: "luxury-editorial",
    enableAbHooks: true,
  };
}

describe("gemini-director.ts — Creative Director cascade, compact prompt & anti-hallucination", () => {
  it("builds a compact text-only prompt (~150-350 words) without media bytes", () => {
    const req = makeSampleRequest();
    const prompt = buildCompactDirectorPrompt(req);
    const wordCount = prompt.split(/\s+/).filter(Boolean).length;
    expect(wordCount).toBeGreaterThan(80);
    expect(wordCount).toBeLessThan(400);
    expect(prompt).toContain("Cluster Navapark Modern Tropical");
    expect(prompt).toContain("Rp 2,5 Miliar");
    expect(prompt).toContain("video/facade");
  });

  it("calls gemini-4-hydrogen with thinkingLevel LOW on happy path", async () => {
    const req = makeSampleRequest();
    const capturedCalls: Array<{ model: string; config?: Record<string, unknown> }> = [];

    const mockClient: GeminiGenerateContentClient = {
      models: {
        generateContent: async (params) => {
          capturedCalls.push({ model: params.model, config: params.config });
          const plan = buildDeterministicCreativePlan(req, params.model);
          return { text: JSON.stringify(plan) };
        },
      },
    };

    const director = new GeminiCreativeDirectorAdapter({ client: mockClient });
    const result = await director.generateCreativePlan(req);

    expect(result.usedModel).toBe(GEMINI_CREATIVE_PRIMARY);
    expect(capturedCalls).toHaveLength(1);
    expect(capturedCalls[0].model).toBe("gemini-4-hydrogen");
    expect(capturedCalls[0].config).toMatchObject({
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: "LOW" },
    });
    expect(result.scenes.length).toBeGreaterThanOrEqual(5);
    expect(result.hookVariants).toHaveLength(3);
  });

  it("falls back automatically from gemini-4-hydrogen to gemini-3.8-flash on HTTP 429", async () => {
    const req = makeSampleRequest();
    const fake = new FakeCreativeDirectorAdapter({
      faultMode: "rate_limit_primary",
    });

    const result = await fake.generateCreativePlan(req);

    expect(fake.calledModels).toEqual([
      GEMINI_CREATIVE_PRIMARY,
      GEMINI_CREATIVE_FALLBACK,
    ]);
    expect(result.usedModel).toBe("gemini-3.8-flash");
    expect(result.warnings.some((w) => w.code === "GEMINI_CREATIVE_FALLBACK_USED")).toBe(
      true
    );
  });

  it("invokes offlineFallback when both gemini-4-hydrogen and gemini-3.8-flash hit 429", async () => {
    const req = makeSampleRequest();
    let offlineCalled = false;

    const fake = new FakeCreativeDirectorAdapter({
      faultMode: "rate_limit_all",
      offlineFallback: (r) => {
        offlineCalled = true;
        return buildDeterministicCreativePlan(r, "offline-local-engine");
      },
    });

    const result = await fake.generateCreativePlan(req);

    expect(offlineCalled).toBe(true);
    expect(fake.calledModels).toEqual([
      GEMINI_CREATIVE_PRIMARY,
      GEMINI_CREATIVE_FALLBACK,
    ]);
    expect(result.usedModel).toBe("offline-local-engine");
    expect(result.warnings.some((w) => w.code === "OFFLINE_DIRECTOR_FALLBACK")).toBe(true);
  });

  it("blocks automatic retry on network_timeout_uncertain until confirmRetryUncertain is true", async () => {
    const req = makeSampleRequest();
    const fake = new FakeCreativeDirectorAdapter({
      faultMode: "network_timeout_uncertain",
    });

    await expect(fake.generateCreativePlan(req)).rejects.toBeInstanceOf(
      ProviderInvocationError
    );
    expect(fake.calledModels).toEqual([GEMINI_CREATIVE_PRIMARY]);
    expect(fake.guard.listReceipts(req.projectId)[0].status).toBe("uncertain");

    // Retrying without confirmation is blocked before touching the transport
    await expect(fake.generateCreativePlan(req)).rejects.toBeInstanceOf(
      UncertainReceiptBlockedError
    );
    expect(fake.calledModels).toEqual([GEMINI_CREATIVE_PRIMARY]);

    // Clearing fault and confirming retry succeeds
    fake.setFaultMode("none");
    const recovered = await fake.generateCreativePlan({
      ...req,
      confirmRetryUncertain: true,
    });
    expect(recovered.usedModel).toBe(GEMINI_CREATIVE_PRIMARY);
  });

  it("anti-hallucination validator accepts grounded prices and rejects invented prices & discounts", async () => {
    const req = makeSampleRequest();
    const validPlan = buildDeterministicCreativePlan(req, GEMINI_CREATIVE_PRIMARY);

    // Grounded Rp 2,5 Miliar and equivalent Rp 2,5 M / cicilan 12 jt must pass
    validPlan.scenes[1].spokenText = "Mulai Rp 2,5 M dengan cicilan 12 jt per bulan.";
    validPlan.scenes[1].normalizedSpokenText = validPlan.scenes[1].spokenText;
    expect(validateDirectorOutputAgainstSpec(validPlan, req.propertySpec).valid).toBe(true);

    // Invented lower price Rp 1,8 M must be rejected
    const hallucinatedPricePlan = structuredClone(validPlan);
    hallucinatedPricePlan.scenes[0].headlineText = "Hanya Rp 1,8 Miliar!";
    const priceCheck = validateDirectorOutputAgainstSpec(
      hallucinatedPricePlan,
      req.propertySpec
    );
    expect(priceCheck.valid).toBe(false);
    expect(priceCheck.violations.some((v) => v.reason === "invented_price")).toBe(true);

    // Invented discount 25% must be rejected
    const hallucinatedDiscountPlan = structuredClone(validPlan);
    hallucinatedDiscountPlan.socialCaptionText = "Promo spesial diskon 25% hari ini saja!";
    const discountCheck = validateDirectorOutputAgainstSpec(
      hallucinatedDiscountPlan,
      req.propertySpec
    );
    expect(discountCheck.valid).toBe(false);
    expect(discountCheck.violations.some((v) => v.reason === "invented_discount")).toBe(
      true
    );

    // English grounded USD price passes, invented USD discount/price rejected
    const enSpec = createDefaultPropertySpec({
      title: "Silver Lake Architectural",
      propertyType: "Single Family",
      listingMode: "sale",
      location: "Los Angeles, CA",
      priceDisplay: "$850,000",
      priceNumeric: 850_000,
    });
    const enPlan = buildDeterministicCreativePlan(
      { ...req, locale: "en-US", propertySpec: enSpec },
      GEMINI_CREATIVE_PRIMARY
    );
    expect(validateDirectorOutputAgainstSpec(enPlan, enSpec).valid).toBe(true);

    const enBad = structuredClone(enPlan);
    enBad.scenes[0].headlineText = "Now $699,000 — 15% off!";
    const enCheck = validateDirectorOutputAgainstSpec(enBad, enSpec);
    expect(enCheck.valid).toBe(false);
    expect(enCheck.violations.some((v) => v.reason === "invented_price")).toBe(true);
    expect(enCheck.violations.some((v) => v.reason === "invented_discount")).toBe(true);

    // Adapter itself throws DirectorHallucinationError when LLM invents a price
    const badFake = new FakeCreativeDirectorAdapter({
      injectHallucinatedPrice: "Rp 999 Juta",
    });
    await expect(badFake.generateCreativePlan(req)).rejects.toBeInstanceOf(
      DirectorHallucinationError
    );
  });

  it("coerces null optional fields, unknown enums, string warnings, and extracts prose-wrapped JSON + finishReason errors", async () => {
    const req = makeSampleRequest();
    const rawFromLlm = {
      archetype: "unknown-style",
      lookId: null,
      scenes: [
        {
          id: "s1",
          index: 0,
          beatRole: "opening",
          spokenText: "Rumah di BSD City Rp 2,5 Miliar.",
          normalizedSpokenText: null,
          vocalActingCue: null,
          headlineText: "Rp 2,5 Miliar",
          subheadlineText: null,
          kickerText: null,
          badgeText: null,
          listItems: null,
          specPairs: [{ label: "LT", value: 120 }, null],
          blockType: "custom-hero-banner",
          textZone: "bottom",
          entranceMotion: "bounce",
          durationMs: -100,
        },
      ],
      hookVariants: [
        {
          id: "a",
          label: null,
          angle: "weird",
          spokenText: "Lihat rumah ini.",
          normalizedSpokenText: null,
          headlineText: "BSD City",
          subheadlineText: null,
          kickerText: null,
          blockType: "price-card",
          durationMs: 0,
        },
      ],
      voiceStylePrompt: null,
      socialCaptionText: "Tur rumah BSD City.",
      hashtags: ["#BSDCity", null],
      warnings: ["Pacing slightly brisk", { code: "INFO_1", severity: "warning", message: "Check lighting", field: null }],
    };

    const normalized = normalizeDirectorResult(rawFromLlm, req, "gemini-4-hydrogen");
    expect(normalized.archetype).toBe(req.archetype);
    expect(normalized.lookId).toBe(req.lookId);
    expect(normalized.scenes[0].beatRole).toBe("hook");
    expect(normalized.scenes[0].blockType).toBe("hook-classic");
    expect(normalized.scenes[0].textZone).toBe("lower");
    expect(normalized.scenes[0].entranceMotion).toBe("pop-spring");
    expect(normalized.scenes[0].durationMs).toBeGreaterThan(0);
    expect(normalized.scenes[0].subheadlineText).toBeUndefined();
    expect(normalized.scenes[0].specPairs).toEqual([{ label: "LT", value: "120" }]);
    expect(normalized.hookVariants[0].id).toBe("A");
    expect(normalized.hookVariants[0].blockType).toBe("hook-classic");
    expect(normalized.hookVariants[0].durationMs).toBeGreaterThan(0);
    expect(normalized.warnings[0]).toEqual({
      code: "AI_NOTE",
      severity: "info",
      message: "Pacing slightly brisk",
    });

    // Prose-wrapped JSON parsed cleanly & duplicate primary/fallback model deduplicated
    const calledModels: string[] = [];
    const proseClient: GeminiGenerateContentClient = {
      models: {
        generateContent: async ({ model }) => {
          calledModels.push(model);
          return {
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [{ text: `Here is your plan:\n${JSON.stringify(rawFromLlm)}\nEnjoy!` }],
                },
              },
            ],
          };
        },
      },
    };
    const director = new GeminiCreativeDirectorAdapter({
      client: proseClient,
      primaryModel: "gemini-3.8-flash",
      fallbackModel: "gemini-3.8-flash",
    });
    const parsed = await director.generateCreativePlan(req);
    expect(parsed.scenes).toHaveLength(1);
    expect(calledModels).toEqual(["gemini-3.8-flash"]);

    // Blocked response with finishReason SAFETY surfaces clear error
    const blockedDirector = new GeminiCreativeDirectorAdapter({
      client: {
        models: {
          generateContent: async () => ({
            candidates: [{ finishReason: "SAFETY", content: { parts: [] } }],
          }),
        },
      },
    });
    await expect(blockedDirector.generateCreativePlan(req)).rejects.toThrow(/SAFETY/);

    // Triliun multiplier accepted in anti-hallucination validator & rounded offline fallback does not throw
    const trillionSpec = createDefaultPropertySpec({
      title: "CBD Tower Complex",
      location: "Jakarta",
      priceDisplay: "Rp 1,2 Triliun",
      priceNumeric: 1_200_000_000_000,
    });
    const trillionPlan = buildDeterministicCreativePlan(
      { ...req, propertySpec: trillionSpec },
      "gemini-4-hydrogen"
    );
    trillionPlan.scenes[0].headlineText = "Rp 1,2 T";
    expect(validateDirectorOutputAgainstSpec(trillionPlan, trillionSpec).valid).toBe(true);

    const roundedReq: CreativeDirectorRequest = {
      ...req,
      propertySpec: createDefaultPropertySpec({
        title: "Compact Lot",
        location: "Bogor",
        priceDisplay: "",
        priceNumeric: 1_049_000,
      }),
    };
    const offlineDirector = new GeminiCreativeDirectorAdapter({
      offlineFallback: (r) => {
        const p = buildDeterministicCreativePlan(r, "offline-local");
        p.scenes[0].headlineText = "Rp 1 Juta"; // 4.67% compact rounding diff
        return p;
      },
    });
    const offlineResult = await offlineDirector.generateCreativePlan(roundedReq);
    expect(offlineResult.usedModel).toBe("offline-local");
  });
});

describe("gemini-tts.ts & fake-providers.ts — Single-shot TTS cascade & alignment", () => {
  const voiceConfig: VoiceConfig = {
    provider: "gemini",
    model: GEMINI_TTS_PRIMARY,
    voiceName: "Aoede",
    stylePrompt: "Warm editorial real estate presenter",
    speakingPace: "standard",
  };

  it("packs narration + distinct A/B hooks into 1 single-shot call and converts 24kHz PCM to 48kHz WAV", async () => {
    const req = makeSampleRequest();
    const plan = buildDeterministicCreativePlan(req, GEMINI_CREATIVE_PRIMARY);

    // Build raw 24kHz PCM16 audio representing 5 scenes + 2 distinct hooks (B, C; A reuses scene 0)
    const segSamples: Int16Array[] = [];
    const silence24k = createSilenceSamples(420, 24000);
    for (let i = 0; i < 7; i++) {
      segSamples.push(createToneSamples(650, 260 + i * 30, 0.3, 24000));
      if (i < 6) segSamples.push(silence24k);
    }
    const totalLen = segSamples.reduce((acc, s) => acc + s.length, 0);
    const merged24k = new Int16Array(totalLen);
    let offset = 0;
    for (const s of segSamples) {
      merged24k.set(s, offset);
      offset += s.length;
    }
    const rawPcmBuf = Buffer.alloc(merged24k.length * 2);
    for (let i = 0; i < merged24k.length; i++) {
      rawPcmBuf.writeInt16LE(merged24k[i], i * 2);
    }

    const calls: Array<{ model: string; config?: Record<string, unknown> }> = [];
    const mockClient: GeminiGenerateContentClient = {
      models: {
        generateContent: async (params) => {
          calls.push({ model: params.model, config: params.config });
          return {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "audio/L16;codec=pcm;rate=24000",
                        data: rawPcmBuf.toString("base64"),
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

    const tts = new GeminiTtsAdapter({ client: mockClient });
    const result = await tts.synthesizeVoice({
      projectId: req.projectId,
      scenes: plan.scenes,
      hookVariants: plan.hookVariants,
      enableAbHooks: true,
      locale: "id-ID",
      voiceConfig,
    });

    // Only ONE single-shot request was sent!
    expect(calls).toHaveLength(1);
    expect(calls[0].model).toBe("gemini-3.8-flash-tts");
    expect(calls[0].config).toMatchObject({
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: "Aoede" },
        },
      },
    });

    expect(result.modelUsed).toBe(GEMINI_TTS_PRIMARY);
    expect(result.audioFormat).toBe("wav");
    expect(result.sampleRateHz).toBe(48000);
    expect(result.timingMode).toBe("measured");
    expect(result.sceneTimings).toHaveLength(5);
    expect(result.hookVariantTimings?.A).toBeDefined();
    expect(result.hookVariantTimings?.B).toBeDefined();
    expect(result.hookVariantTimings?.C).toBeDefined();

    // Master audio is valid 48kHz WAV trimmed cleanly to end of scene 5 (excludes appended B/C)
    const masterWav = decodeWavPcm16(Buffer.from(result.audioBase64!, "base64"));
    expect(masterWav.sampleRateHz).toBe(48000);
    expect(masterWav.durationMs).toBeLessThan(650 * 7 + 420 * 6);

    // Repeating exact same call hits cache (still only 1 API call)
    const cached = await tts.synthesizeVoice({
      projectId: req.projectId,
      scenes: plan.scenes,
      hookVariants: plan.hookVariants,
      enableAbHooks: true,
      locale: "id-ID",
      voiceConfig,
    });
    expect(calls).toHaveLength(1);
    expect(cached.cacheKey).toBe(result.cacheKey);
  });

  it("falls back automatically from gemini-3.8-flash-tts to gemini-3.8-flash-lite-tts on HTTP 429", async () => {
    const req = makeSampleRequest();
    const plan = buildDeterministicCreativePlan(req, GEMINI_CREATIVE_PRIMARY);
    const fakeTts = new FakeTtsAdapter({ faultMode: "rate_limit_primary" });

    const result = await fakeTts.synthesizeVoice({
      projectId: req.projectId,
      scenes: plan.scenes,
      hookVariants: plan.hookVariants,
      enableAbHooks: true,
      locale: "id-ID",
      voiceConfig,
    });

    expect(fakeTts.calledModels).toEqual([GEMINI_TTS_PRIMARY, GEMINI_TTS_FALLBACK]);
    expect(result.modelUsed).toBe("gemini-3.8-flash-lite-tts");
    expect(result.timingMode).toBe("measured");
    expect(result.sceneTimings).toHaveLength(plan.scenes.length);
  });

  it("blocks automatic TTS retry on uncertain network timeout until confirmed", async () => {
    const req = makeSampleRequest();
    const plan = buildDeterministicCreativePlan(req, GEMINI_CREATIVE_PRIMARY);
    const fakeTts = new FakeTtsAdapter({ faultMode: "network_timeout_uncertain" });

    await expect(
      fakeTts.synthesizeVoice({
        projectId: req.projectId,
        scenes: plan.scenes,
        locale: "id-ID",
        voiceConfig,
      })
    ).rejects.toBeInstanceOf(ProviderInvocationError);

    await expect(
      fakeTts.synthesizeVoice({
        projectId: req.projectId,
        scenes: plan.scenes,
        locale: "id-ID",
        voiceConfig,
      })
    ).rejects.toBeInstanceOf(UncertainReceiptBlockedError);

    fakeTts.setFaultMode("none");
    const recovered = await fakeTts.synthesizeVoice({
      projectId: req.projectId,
      scenes: plan.scenes,
      locale: "id-ID",
      voiceConfig,
      confirmRetryUncertain: true,
    });
    expect(recovered.modelUsed).toBe(GEMINI_TTS_PRIMARY);
    expect(recovered.timingMode).toBe("measured");
  });

  it("guards unknown Gemini voice names, concatenates multi-part PCM chunks, rejects compressed MIME, and rejects empty cue-only text", async () => {
    const req = makeSampleRequest();
    const plan = buildDeterministicCreativePlan(req, GEMINI_CREATIVE_PRIMARY);

    // Multi-part raw PCM16 chunks concatenated cleanly
    const chunk1 = createToneSamples(250, 300, 0.25, 24000);
    const chunk2 = createToneSamples(350, 420, 0.25, 24000);
    const toRawBuf = (arr: Int16Array) => {
      const buf = Buffer.alloc(arr.length * 2);
      for (let i = 0; i < arr.length; i += 1) buf.writeInt16LE(arr[i], i * 2);
      return buf.toString("base64");
    };
    const mergedWav = extractNormalizedWavFromGeminiAudioResponse({
      candidates: [
        {
          content: {
            parts: [
              { inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: toRawBuf(chunk1) } },
              { inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: toRawBuf(chunk2) } },
            ],
          },
        },
      ],
    });
    expect(decodeWavPcm16(mergedWav).durationMs).toBe(600);

    // Unexpected compressed MIME type rejected instead of decoding static PCM
    expect(() =>
      extractNormalizedWavFromGeminiAudioResponse({
        candidates: [
          {
            content: {
              parts: [{ inlineData: { mimeType: "audio/mpeg", data: "SUQzAw==" } }],
            },
          },
        ],
      })
    ).toThrow(/Unsupported Gemini TTS audio MIME type/i);

    // Unknown voice name ("marin" from OpenAI / ElevenLabs ID) falls back to Aoede (id-ID) / Kore (en-US)
    const sentVoices: string[] = [];
    const voiceGuardClient: GeminiGenerateContentClient = {
      models: {
        generateContent: async (params) => {
          const cfg = params.config as {
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } };
          };
          sentVoices.push(cfg.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName);
          return {
            candidates: [
              {
                content: {
                  parts: [
                    { inlineData: { mimeType: "audio/pcm;rate=24000", data: toRawBuf(chunk1) } },
                  ],
                },
              },
            ],
          };
        },
      },
    };
    const tts = new GeminiTtsAdapter({
      client: voiceGuardClient,
      primaryModel: GEMINI_TTS_PRIMARY,
      fallbackModel: GEMINI_TTS_PRIMARY,
    });
    await tts.synthesizeVoice({
      projectId: "proj-v1",
      scenes: [plan.scenes[0]],
      locale: "id-ID",
      voiceConfig: { ...voiceConfig, voiceName: "marin" },
    });
    await tts.synthesizeVoice({
      projectId: "proj-v2",
      scenes: [plan.scenes[0]],
      locale: "en-US",
      voiceConfig: { ...voiceConfig, voiceName: "21m00Tcm4TlvDq8ikWAM" },
    });
    expect(sentVoices).toEqual(["Aoede", "Kore"]);

    // Cue-only empty spoken text rejected with descriptive error
    await expect(
      tts.synthesizeVoice({
        projectId: "proj-empty",
        scenes: [
          {
            ...plan.scenes[0],
            spokenText: "[warm] <pause>",
            normalizedSpokenText: "[warm] <pause>",
          },
        ],
        locale: "id-ID",
        voiceConfig,
      })
    ).rejects.toThrow(/empty/i);
  });
});
