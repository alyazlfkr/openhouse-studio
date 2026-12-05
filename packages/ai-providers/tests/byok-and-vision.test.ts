import { describe, expect, it } from "vitest";
import {
  createDefaultPropertySpec,
  type MediaAsset,
  type Scene,
  type VoiceConfig,
} from "@revs/shared-types";
import {
  ANTHROPIC_CREATIVE_MODELS,
  AnthropicCreativeDirectorAdapter,
  CUSTOM_ENDPOINT_PRESETS,
  DEFAULT_USD_TO_IDR,
  DirectorHallucinationError,
  ELEVENLABS_CURATED_VOICES,
  ELEVENLABS_MODELS,
  ElevenLabsTtsAdapter,
  GEMINI_CREATIVE_MODELS,
  GEMINI_TTS_MODELS,
  MODEL_PRICING_CATALOG,
  OPENAI_CREATIVE_MODELS,
  OPENAI_TRANSCRIBE_MODELS,
  OPENAI_TTS_MODELS,
  OPENAI_TTS_VOICES,
  OpenAiCompatibleCreativeDirectorAdapter,
  OpenAiTtsAdapter,
  analyzeMediaAssetsWithVision,
  buildDeterministicCreativePlan,
  bytesToBase64,
  calculateMortgageInstallment,
  concatWavSegments,
  convertCharacterAlignmentToWords,
  createToneSamples,
  decodeWavPcm16,
  defaultVisionModelForProvider,
  encodePcm16Wav,
  estimateStudioAiRunCost,
  fetchElevenLabsSubscription,
  fetchOpenAiCompatibleModels,
  formatIdrEstimate,
  formatModelOptionLabel,
  formatUsdEstimate,
  getModelPricing,
  listElevenLabsVoices,
  parsePropertyPriceNumeric,
  transcribeWordTimestampsWithWhisper,
  verifyByokProviderConnection,
  type CreativeDirectorRequest,
  type ElevenLabsCharacterAlignment,
  type ElevenLabsSubscriptionInfo,
  type FetchLike,
  type FetchOpenAiCompatibleModelsResult,
  type MortgageCalculationResult,
  type VisionAssetFrameInput,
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
    projectId: "proj-byok-01",
    propertySpec,
    assets,
    locale: "id-ID",
    archetype: "architectural-luxury",
    lookId: "luxury-editorial",
    enableAbHooks: true,
  };
}

function makeTwoScenes(): Scene[] {
  return [
    {
      id: "scene_1",
      index: 0,
      beatRole: "hook",
      spokenText: "Hunian modern BSD City.",
      normalizedSpokenText: "Hunian modern BSD City.",
      headlineText: "BSD City Modern",
      blockType: "hook-classic",
      textZone: "upper",
      entranceMotion: "fade-rise",
      provenance: "ai-director",
      durationMs: 2200,
    },
    {
      id: "scene_2",
      index: 1,
      beatRole: "specs",
      spokenText: "Empat kamar siap huni.",
      normalizedSpokenText: "Empat kamar siap huni.",
      headlineText: "4 Kamar Tidur",
      blockType: "spec-chips",
      textZone: "lower",
      entranceMotion: "slide-editorial",
      provenance: "ai-director",
      durationMs: 2200,
    },
  ];
}

function buildAlignmentFromText(
  text: string,
  charStepSec = 0.08,
  newlineGapSec = 0.45
): ElevenLabsCharacterAlignment {
  const characters: string[] = [];
  const character_start_times_seconds: number[] = [];
  const character_end_times_seconds: number[] = [];
  let cursor = 0.1;

  for (const ch of text) {
    characters.push(ch);
    const start = cursor;
    const dur = ch === "\n" ? newlineGapSec : ch === " " ? 0.05 : charStepSec;
    const end = start + dur;
    character_start_times_seconds.push(Number(start.toFixed(4)));
    character_end_times_seconds.push(Number(end.toFixed(4)));
    cursor = end;
  }

  return {
    characters,
    character_start_times_seconds,
    character_end_times_seconds,
  };
}

function makeSampleWav24k(segmentCount = 2): Uint8Array {
  const segments: Uint8Array[] = [];
  for (let i = 0; i < segmentCount; i++) {
    segments.push(encodePcm16Wav(createToneSamples(1200, 280 + i * 40, 0.25, 24000), 24000, 1));
  }
  return concatWavSegments(segments, { silenceGapMs: 420, targetSampleRateHz: 24000 });
}

describe("byok-providers.ts — Catalogs & Creative Director adapters", () => {
  it("exports latest 2026 curated catalogs for Gemini, OpenAI, Anthropic, ElevenLabs, and custom endpoints", () => {
    expect(GEMINI_CREATIVE_MODELS).toEqual([
      "gemini-4-hydrogen",
      "gemini-4-neon",
      "gemini-4-carbon",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
    ]);
    expect(GEMINI_TTS_MODELS).toEqual([
      "gemini-3.8-flash-tts",
      "gemini-3.8-flash-lite-tts",
    ]);
    expect(OPENAI_CREATIVE_MODELS).toEqual([
      "gpt-6.2-sol",
      "gpt-6.2-astra",
      "gpt-6.1-terra",
      "gpt-6-luna",
    ]);
    expect(OPENAI_TRANSCRIBE_MODELS).toEqual(["gpt-transcribe", "whisper-1"]);
    expect(ANTHROPIC_CREATIVE_MODELS).toEqual([
      "claude-sonnet-5-5",
      "claude-opus-5-5",
      "claude-haiku-5-5",
      "claude-sonnet-4-6",
    ]);
    expect(ELEVENLABS_MODELS).toEqual([
      "eleven_v4",
      "eleven_v4_turbo",
      "eleven_v3",
      "eleven_flash_v2_5",
      "eleven_turbo_v2_5",
      "eleven_multilingual_v2",
    ]);
    expect(ELEVENLABS_CURATED_VOICES.map((v) => v.name)).toEqual([
      "Rachel",
      "Adam",
      "Bella",
      "Antoni",
      "Josh",
    ]);
    expect(ELEVENLABS_CURATED_VOICES[0].voiceId).toBe("21m00Tcm4TlvDq8ikWAM");
    expect(OPENAI_TTS_MODELS).toEqual(["gpt-4o-mini-tts", "tts-1-hd"]);
    expect(OPENAI_TTS_VOICES).toEqual([
      "marin",
      "cedar",
      "nova",
      "alloy",
      "onyx",
      "shimmer",
    ]);
    expect(CUSTOM_ENDPOINT_PRESETS.map((p) => p.id)).toEqual([
      "openrouter",
      "groq",
      "ollama",
    ]);
    expect(CUSTOM_ENDPOINT_PRESETS[0].defaultModel).toBe("anthropic/claude-sonnet-5.5");
    expect(CUSTOM_ENDPOINT_PRESETS[1].defaultModel).toBe("openai/gpt-oss-120b");
    expect(CUSTOM_ENDPOINT_PRESETS[2].url).toBe("http://localhost:11434/v1");
    expect(defaultVisionModelForProvider("gemini")).toBe("gemini-4-hydrogen");
    expect(defaultVisionModelForProvider("openai")).toBe("gpt-6.1-terra");
    expect(defaultVisionModelForProvider("anthropic")).toBe("claude-sonnet-5-5");
    expect(defaultVisionModelForProvider("openrouter")).toBe("anthropic/claude-sonnet-5.5");
  });

  it("OpenAiCompatibleCreativeDirectorAdapter handles OpenAI, OpenRouter headers, hallucination rejection, and offline fallback", async () => {
    const req = makeSampleRequest();
    const validPlan = buildDeterministicCreativePlan(req, "gpt-6.2-sol");

    // 1. OpenAI happy path with markdown fenced JSON
    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};
    const openAiFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          model: "gpt-6.2-sol",
          choices: [
            {
              message: {
                content: "```json\n" + JSON.stringify(validPlan) + "\n```",
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const openAiAdapter = new OpenAiCompatibleCreativeDirectorAdapter({
      apiKey: "sk-test-openai",
      model: "gpt-6.2-sol",
      fetchFn: openAiFetch,
    });
    const plan = await openAiAdapter.generateCreativePlan(req);
    expect(capturedUrl).toBe("https://api.openai.com/v1/chat/completions");
    expect(capturedHeaders["Authorization"]).toBe("Bearer sk-test-openai");
    expect(capturedHeaders["HTTP-Referer"]).toBeUndefined();
    expect(plan.usedModel).toBe("gpt-6.2-sol");
    expect(plan.scenes.length).toBeGreaterThanOrEqual(5);

    // 2. OpenRouter custom baseUrl includes HTTP-Referer & X-Title: OpenHouse Studio
    let routerHeaders: Record<string, string> = {};
    let routerUrl = "";
    const routerFetch: FetchLike = async (input, init) => {
      routerUrl = String(input);
      routerHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          model: "anthropic/claude-sonnet-5.5",
          choices: [{ message: { content: JSON.stringify(validPlan) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const routerAdapter = new OpenAiCompatibleCreativeDirectorAdapter({
      apiKey: "sk-or-test",
      model: "anthropic/claude-sonnet-5.5",
      baseUrl: "https://openrouter.ai/api/v1/",
      fetchFn: routerFetch,
    });
    const routerPlan = await routerAdapter.generateCreativePlan(req);
    expect(routerUrl).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(routerHeaders["Authorization"]).toBe("Bearer sk-or-test");
    expect(routerHeaders["X-Title"]).toBe("OpenHouse Studio");
    expect(routerHeaders["HTTP-Referer"]).toBeTruthy();
    expect(routerPlan.usedModel).toBe("anthropic/claude-sonnet-5.5");

    // 3. Rejects hallucinated price with DirectorHallucinationError (never swallowed by offlineFallback)
    const badPlan = structuredClone(validPlan);
    badPlan.scenes[0].headlineText = "Hanya Rp 950 Juta Hari Ini!";
    const hallucinationFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(badPlan) } }],
        }),
        { status: 200 }
      );

    const hallucinationAdapter = new OpenAiCompatibleCreativeDirectorAdapter({
      apiKey: "sk-test",
      fetchFn: hallucinationFetch,
      offlineFallback: (r) => buildDeterministicCreativePlan(r, "offline-engine"),
    });
    await expect(hallucinationAdapter.generateCreativePlan(req)).rejects.toBeInstanceOf(
      DirectorHallucinationError
    );

    // 4. Falls back to offlineFallback when network fails
    const failingFetch: FetchLike = async () => {
      throw new TypeError("Failed to fetch");
    };
    const fallbackAdapter = new OpenAiCompatibleCreativeDirectorAdapter({
      apiKey: "sk-test",
      fetchFn: failingFetch,
      offlineFallback: (r) => buildDeterministicCreativePlan(r, "offline-local"),
    });
    const fallbackResult = await fallbackAdapter.generateCreativePlan(req);
    expect(fallbackResult.usedModel).toBe("offline-local");
    expect(
      fallbackResult.warnings.some((w) => w.code === "OFFLINE_DIRECTOR_FALLBACK")
    ).toBe(true);
  });

  it("AnthropicCreativeDirectorAdapter sends required browser CORS headers, parses JSON, and rejects hallucinations", async () => {
    const req = makeSampleRequest();
    const validPlan = buildDeterministicCreativePlan(req, "claude-sonnet-5-5");

    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};
    const anthropicFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          model: "claude-sonnet-5-5",
          content: [
            {
              type: "text",
              text: "```json\n" + JSON.stringify(validPlan) + "\n```",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const adapter = new AnthropicCreativeDirectorAdapter({
      apiKey: "sk-ant-test-key",
      model: "claude-sonnet-5-5",
      fetchFn: anthropicFetch,
    });
    const result = await adapter.generateCreativePlan(req);

    expect(capturedUrl).toBe("https://api.anthropic.com/v1/messages");
    expect(capturedHeaders["x-api-key"]).toBe("sk-ant-test-key");
    expect(capturedHeaders["anthropic-version"]).toBe("2023-06-01");
    expect(capturedHeaders["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(capturedHeaders["content-type"]).toBe("application/json");
    expect(result.usedModel).toBe("claude-sonnet-5-5");
    expect(result.scenes.length).toBeGreaterThanOrEqual(5);

    // Rejects hallucinated discount
    const badPlan = structuredClone(validPlan);
    badPlan.socialCaptionText = "Promo spesial diskon 30% terbatas!";
    const badFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          content: [{ type: "text", text: JSON.stringify(badPlan) }],
        }),
        { status: 200 }
      );
    const badAdapter = new AnthropicCreativeDirectorAdapter({
      apiKey: "sk-ant-test-key",
      fetchFn: badFetch,
    });
    await expect(badAdapter.generateCreativePlan(req)).rejects.toBeInstanceOf(
      DirectorHallucinationError
    );
  });
});

describe("byok-providers.ts — ElevenLabs voices, alignment & TTS", () => {
  it("listElevenLabsVoices sorts cloned/personal voices before premade voices", async () => {
    let capturedUrl = "";
    let capturedApiKey = "";
    const mockFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedApiKey = ((init?.headers ?? {}) as Record<string, string>)["xi-api-key"];
      return new Response(
        JSON.stringify({
          voices: [
            {
              voice_id: "premade-1",
              name: "Adam",
              category: "premade",
              preview_url: "https://cdn.example.com/adam.mp3",
              labels: { accent: "american" },
            },
            {
              voice_id: "cloned-1",
              name: "Nadia Agent Clone",
              category: "cloned",
              preview_url: "https://cdn.example.com/nadia.mp3",
              labels: { accent: "indonesian" },
            },
            {
              voice_id: "premade-2",
              name: "Bella",
              category: "premade",
            },
            {
              voice_id: "gen-1",
              name: "Budi Custom Voice",
              category: "generated",
            },
          ],
        }),
        { status: 200 }
      );
    };

    const voices = await listElevenLabsVoices("xi-test-key", mockFetch);
    expect(capturedUrl).toBe("https://api.elevenlabs.io/v1/voices");
    expect(capturedApiKey).toBe("xi-test-key");
    expect(voices).toHaveLength(4);
    // Cloned & generated voices MUST appear before premade voices
    expect(voices[0].category).not.toBe("premade");
    expect(voices[1].category).not.toBe("premade");
    expect(voices[2].category).toBe("premade");
    expect(voices[3].category).toBe("premade");
    expect(voices.slice(0, 2).map((v) => v.voiceId)).toEqual(["gen-1", "cloned-1"]);
  });

  it("convertCharacterAlignmentToWords builds clean millisecond word timestamps", () => {
    const alignment = buildAlignmentFromText("Hunian modern\nBSD City.", 0.05, 0.3);
    const words = convertCharacterAlignmentToWords(alignment);

    expect(words.map((w) => w.word)).toEqual(["Hunian", "modern", "BSD", "City."]);
    for (let i = 0; i < words.length; i++) {
      expect(words[i].startMs).toBeGreaterThanOrEqual(0);
      expect(words[i].endMs).toBeGreaterThan(words[i].startMs);
      if (i > 0) {
        expect(words[i].startMs).toBeGreaterThanOrEqual(words[i - 1].endMs);
      }
    }
    // Pause after newline between "modern" and "BSD" is reflected in gap
    expect(words[2].startMs - words[1].endMs).toBeGreaterThanOrEqual(250);
  });

  it("ElevenLabsTtsAdapter uses /with-timestamps exact word alignment and decodes audio cleanly", async () => {
    const scenes = makeTwoScenes();
    const expectedText = "Hunian modern BSD City.\n\nEmpat kamar siap huni.";
    const alignment = buildAlignmentFromText(expectedText, 0.06, 0.35);
    const wavBytes24k = makeSampleWav24k(2);

    let capturedUrl = "";
    let capturedKey = "";
    let decodeCalled = false;

    const mockFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedKey = ((init?.headers ?? {}) as Record<string, string>)["xi-api-key"];
      return new Response(
        JSON.stringify({
          audio_base64: bytesToBase64(new Uint8Array([0x49, 0x44, 0x33, 0x03])), // fake mp3 bytes
          alignment,
        }),
        { status: 200 }
      );
    };

    const voiceConfig: VoiceConfig = {
      provider: "gemini",
      model: "eleven_multilingual_v2",
      voiceName: "21m00Tcm4TlvDq8ikWAM",
      stylePrompt: "Warm Indonesian presenter",
      speakingPace: "standard",
    };

    const adapter = new ElevenLabsTtsAdapter({
      apiKey: "xi-secret",
      fetchFn: mockFetch,
      decodeAudioBytes: async (_bytes, mimeType) => {
        decodeCalled = true;
        expect(mimeType).toBe("audio/mpeg");
        return wavBytes24k;
      },
    });

    const result = await adapter.synthesizeVoice({
      projectId: "proj-el-1",
      scenes,
      locale: "id-ID",
      voiceConfig,
    });

    expect(decodeCalled).toBe(true);
    expect(capturedUrl).toBe(
      "https://api.elevenlabs.io/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM/with-timestamps?output_format=mp3_44100_128"
    );
    expect(capturedKey).toBe("xi-secret");
    expect(result.audioFormat).toBe("wav");
    expect(result.sampleRateHz).toBe(48000);
    expect(result.timingMode).toBe("measured");
    expect(result.sceneTimings).toHaveLength(2);
    expect(result.captionCues).toHaveLength(2);
    expect(result.captionCues[0].timingMode).toBe("measured");
    expect(result.captionCues[0].words?.map((w) => w.word)).toEqual([
      "Hunian",
      "modern",
      "BSD",
      "City.",
    ]);
    expect(result.captionCues[1].words?.map((w) => w.word)).toEqual([
      "Empat",
      "kamar",
      "siap",
      "huni.",
    ]);

    // When alignment is absent and audio_base64 is already WAV, defaults to normalizeWavToStandard48kMono + finalizeVoiceSynthesisFromWav
    const fallbackFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          audio_base64: bytesToBase64(wavBytes24k),
        }),
        { status: 200 }
      );
    const fallbackAdapter = new ElevenLabsTtsAdapter({
      apiKey: "xi-secret",
      fetchFn: fallbackFetch,
    });
    const fallbackResult = await fallbackAdapter.synthesizeVoice({
      projectId: "proj-el-2",
      scenes,
      locale: "id-ID",
      voiceConfig,
    });
    expect(fallbackResult.sampleRateHz).toBe(48000);
    expect(fallbackResult.sceneTimings).toHaveLength(2);
    expect(decodeWavPcm16(Buffer.from(fallbackResult.audioBase64!, "base64")).sampleRateHz).toBe(
      48000
    );
  });
});

describe("byok-providers.ts — OpenAI TTS & Whisper word-level alignment", () => {
  it("transcribeWordTimestampsWithWhisper sends FormData with timestamp_granularities[]=word and maps exact cues", async () => {
    const scenes = makeTwoScenes();
    const wavBytes = makeSampleWav24k(2);

    let capturedUrl = "";
    let capturedAuth = "";
    let capturedFormData: FormData | null = null;

    const mockFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedAuth = ((init?.headers ?? {}) as Record<string, string>)["Authorization"];
      capturedFormData = init?.body as FormData;
      return new Response(
        JSON.stringify({
          text: "Hunian modern BSD City. Empat kamar siap huni.",
          duration: 3.6,
          words: [
            { word: "Hunian", start: 0.1, end: 0.45 },
            { word: "modern", start: 0.48, end: 0.85 },
            { word: "BSD", start: 0.88, end: 1.15 },
            { word: "City.", start: 1.18, end: 1.55 },
            { word: "Empat", start: 2.05, end: 2.4 },
            { word: "kamar", start: 2.42, end: 2.75 },
            { word: "siap", start: 2.78, end: 3.05 },
            { word: "huni.", start: 3.08, end: 3.45 },
          ],
        }),
        { status: 200 }
      );
    };

    const aligned = await transcribeWordTimestampsWithWhisper({
      apiKey: "sk-whisper-test",
      audioBytes: wavBytes,
      fileName: "voice.wav",
      mimeType: "audio/wav",
      locale: "id-ID",
      scenes,
      fetchFn: mockFetch,
    });

    expect(capturedUrl).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect(capturedAuth).toBe("Bearer sk-whisper-test");
    expect(capturedFormData).toBeInstanceOf(FormData);
    expect(capturedFormData!.get("model")).toBe("gpt-transcribe");
    expect(capturedFormData!.get("response_format")).toBe("verbose_json");
    expect(capturedFormData!.get("timestamp_granularities[]")).toBe("word");
    expect(capturedFormData!.get("language")).toBe("id");

    expect(aligned.usedModel).toBe("gpt-transcribe");
    expect(aligned.timingMode).toBe("measured");
    expect(aligned.words).toHaveLength(8);
    expect(aligned.sceneTimings).toHaveLength(2);
    expect(aligned.sceneTimings[0].startMs).toBe(0);
    expect(aligned.sceneTimings[0].endMs).toBe(1800); // midpoint of 1550..2050
    expect(aligned.sceneTimings[1].startMs).toBe(1800);
    expect(aligned.captionCues).toHaveLength(2);
    expect(aligned.captionCues[0].timingMode).toBe("measured");
    expect(aligned.captionCues[0].text).toBe("Hunian modern BSD City.");
    expect(aligned.captionCues[1].text).toBe("Empat kamar siap huni.");
  });

  it("transcribeWordTimestampsWithWhisper automatically falls back from gpt-transcribe to whisper-1 on HTTP 400/422 or empty words", async () => {
    const scenes = makeTwoScenes();
    const wavBytes = makeSampleWav24k(2);

    // Case A: HTTP 400 on gpt-transcribe (e.g. timestamp_granularities unsupported) -> retries once with whisper-1
    const triedModels400: string[] = [];
    const fetch400Fallback: FetchLike = async (_input, init) => {
      const fd = init?.body as FormData;
      const model = String(fd.get("model"));
      triedModels400.push(model);
      if (model === "gpt-transcribe") {
        return new Response(
          JSON.stringify({
            error: { message: "timestamp_granularities is not supported for gpt-transcribe" },
          }),
          { status: 400 }
        );
      }
      return new Response(
        JSON.stringify({
          text: "Hunian modern BSD City. Empat kamar siap huni.",
          duration: 3.5,
          words: [
            { word: "Hunian", start: 0.1, end: 0.45 },
            { word: "modern", start: 0.48, end: 0.85 },
            { word: "BSD", start: 0.88, end: 1.15 },
            { word: "City.", start: 1.18, end: 1.55 },
            { word: "Empat", start: 2.0, end: 2.35 },
            { word: "kamar", start: 2.38, end: 2.7 },
            { word: "siap", start: 2.75, end: 3.0 },
            { word: "huni.", start: 3.05, end: 3.4 },
          ],
        }),
        { status: 200 }
      );
    };

    const res400 = await transcribeWordTimestampsWithWhisper({
      apiKey: "sk-whisper-fallback",
      audioBytes: wavBytes,
      locale: "id-ID",
      scenes,
      fetchFn: fetch400Fallback,
    });
    expect(triedModels400).toEqual(["gpt-transcribe", "whisper-1"]);
    expect(res400.usedModel).toBe("whisper-1");
    expect(res400.words).toHaveLength(8);
    expect(res400.sceneTimings).toHaveLength(2);

    // Case B: HTTP 200 on gpt-transcribe with empty words[] and no usable segments -> retries once with whisper-1
    const triedModelsEmpty: string[] = [];
    const fetchEmptyFallback: FetchLike = async (_input, init) => {
      const fd = init?.body as FormData;
      const model = String(fd.get("model"));
      triedModelsEmpty.push(model);
      if (model === "gpt-transcribe") {
        return new Response(
          JSON.stringify({
            text: "Hunian modern BSD City. Empat kamar siap huni.",
            words: [],
            segments: [],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          text: "Hunian modern BSD City. Empat kamar siap huni.",
          duration: 3.2,
          words: [
            { word: "Hunian", start: 0.05, end: 0.4 },
            { word: "modern", start: 0.42, end: 0.8 },
            { word: "BSD", start: 0.82, end: 1.1 },
            { word: "City.", start: 1.12, end: 1.45 },
            { word: "Empat", start: 1.85, end: 2.15 },
            { word: "kamar", start: 2.18, end: 2.5 },
            { word: "siap", start: 2.52, end: 2.85 },
            { word: "huni.", start: 2.88, end: 3.15 },
          ],
        }),
        { status: 200 }
      );
    };

    const resEmpty = await transcribeWordTimestampsWithWhisper({
      apiKey: "sk-whisper-fallback",
      audioBytes: wavBytes,
      locale: "id-ID",
      scenes,
      fetchFn: fetchEmptyFallback,
    });
    expect(triedModelsEmpty).toEqual(["gpt-transcribe", "whisper-1"]);
    expect(resEmpty.usedModel).toBe("whisper-1");
    expect(resEmpty.words).toHaveLength(8);
  });

  it("OpenAiTtsAdapter synthesizes normalized 48kHz WAV and optionally refines alignment via Whisper", async () => {
    const scenes = makeTwoScenes();
    const wavBytes24k = makeSampleWav24k(2);
    const calledUrls: string[] = [];

    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      calledUrls.push(url);

      if (url.endsWith("/audio/speech")) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(body.model).toBe("gpt-4o-mini-tts");
        expect(body.voice).toBe("marin");
        expect(body.response_format).toBe("wav");
        expect(typeof body.instructions).toBe("string");
        return new Response(new Uint8Array(wavBytes24k), {
          status: 200,
          headers: { "Content-Type": "audio/wav" },
        });
      }

      if (url.endsWith("/audio/transcriptions")) {
        return new Response(
          JSON.stringify({
            duration: 2.82,
            words: [
              { word: "Hunian", start: 0.05, end: 0.35 },
              { word: "modern", start: 0.38, end: 0.7 },
              { word: "BSD", start: 0.72, end: 0.95 },
              { word: "City.", start: 0.98, end: 1.2 },
              { word: "Empat", start: 1.65, end: 1.95 },
              { word: "kamar", start: 1.98, end: 2.25 },
              { word: "siap", start: 2.28, end: 2.52 },
              { word: "huni.", start: 2.55, end: 2.8 },
            ],
          }),
          { status: 200 }
        );
      }

      return new Response("Not found", { status: 404 });
    };

    const adapter = new OpenAiTtsAdapter({
      apiKey: "sk-openai-tts",
      enableWhisperAlignment: true,
      fetchFn: mockFetch,
    });

    const result = await adapter.synthesizeVoice({
      projectId: "proj-oai-tts",
      scenes,
      locale: "id-ID",
      voiceConfig: {
        provider: "gemini",
        model: "gpt-4o-mini-tts",
        voiceName: "marin",
        stylePrompt: "Confident real-estate presenter",
        speakingPace: "energetic",
      },
    });

    expect(calledUrls).toEqual([
      "https://api.openai.com/v1/audio/speech",
      "https://api.openai.com/v1/audio/transcriptions",
    ]);
    expect(result.audioFormat).toBe("wav");
    expect(result.sampleRateHz).toBe(48000);
    expect(result.timingMode).toBe("measured");
    expect(result.captionCues[0].words?.[0]).toEqual({
      word: "Hunian",
      startMs: 50,
      endMs: 350,
    });
  });

  it("verifyByokProviderConnection checks connectivity and reports errors cleanly", async () => {
    const okFetch: FetchLike = async () => new Response(JSON.stringify({ data: [] }), { status: 200 });
    const anthropicRes = await verifyByokProviderConnection({
      provider: "anthropic",
      apiKey: "sk-ant-ok",
      fetchFn: async (url, init) => {
        expect(String(url)).toBe("https://api.anthropic.com/v1/models");
        expect(
          ((init?.headers ?? {}) as Record<string, string>)[
            "anthropic-dangerous-direct-browser-access"
          ]
        ).toBe("true");
        return okFetch(url, init);
      },
    });
    expect(anthropicRes.ok).toBe(true);

    const badRes = await verifyByokProviderConnection({
      provider: "elevenlabs",
      apiKey: "xi-bad",
      fetchFn: async () =>
        new Response(JSON.stringify({ detail: { message: "Invalid API key" } }), {
          status: 401,
        }),
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.detail).toContain("Invalid API key");
  });
});

describe("vision-analyzer.ts — Multimodal Vision Room & Focal-Point Analyzer", () => {
  const sampleFrames: VisionAssetFrameInput[] = [
    {
      assetId: "a-bed",
      fileName: "IMG_001.jpg",
      mimeType: "image/jpeg",
      dataBase64: "AQIDBA==",
    },
    {
      assetId: "a-facade",
      fileName: "IMG_002.jpg",
      mimeType: "image/jpeg",
      dataBase64: "data:image/jpeg;base64,BQYHCA==",
    },
    {
      assetId: "a-kitchen",
      fileName: "IMG_003.jpg",
      mimeType: "image/jpeg",
      dataBase64: "CQoLDA==",
    },
    {
      assetId: "a-weird",
      fileName: "IMG_004.jpg",
      mimeType: "image/jpeg",
      dataBase64: "DQ4PEA==",
    },
  ];

  it("analyzes frames via Gemini, validates categories, clamps focalPoint to [0.05..0.95], and orders walkthrough logically", async () => {
    let capturedUrl = "";
    let capturedBody: Record<string, unknown> = {};

    const mockFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          modelVersion: "gemini-4-hydrogen",
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      recommendedColorGrade: "warm-editorial",
                      insights: [
                        {
                          assetId: "a-bed",
                          inferredCategory: "bedroom",
                          focalPoint: { x: 1.4, y: -0.2 },
                          visualHighlight: "Sunlit master suite with oak flooring",
                          suggestedColorGrade: "warm-editorial",
                        },
                        {
                          assetId: "a-facade",
                          inferredCategory: "facade",
                          focalPoint: { x: 0.52, y: 0.44 },
                          visualHighlight: "Modern tropical double-story facade",
                          suggestedColorGrade: "airy-daylight",
                        },
                        {
                          assetId: "a-kitchen",
                          inferredCategory: "kitchen",
                          focalPoint: { x: 0.01, y: 0.99 },
                          visualHighlight: "Marble island kitchen with pendant lights",
                          suggestedColorGrade: "warm-editorial",
                        },
                        {
                          assetId: "a-weird",
                          inferredCategory: "spaceship_deck",
                          focalPoint: { x: 0.5, y: 0.5 },
                          visualHighlight: "Unclassified accent detail",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    };

    const result = await analyzeMediaAssetsWithVision({
      provider: "gemini",
      apiKey: "gem-test-key",
      frames: sampleFrames,
      locale: "en-US",
      fetchFn: mockFetch,
    });

    expect(capturedUrl).toContain("/models/gemini-4-hydrogen:generateContent");
    expect(JSON.stringify(capturedBody)).toContain("inlineData");
    expect(result.usedModel).toBe("gemini-4-hydrogen");
    expect(result.recommendedColorGrade).toBe("warm-editorial");

    // Focal point clamped strictly to [0.05..0.95]
    const bed = result.insights.find((i) => i.assetId === "a-bed")!;
    expect(bed.focalPoint).toEqual({ x: 0.95, y: 0.05 });
    const kitchen = result.insights.find((i) => i.assetId === "a-kitchen")!;
    expect(kitchen.focalPoint).toEqual({ x: 0.05, y: 0.95 });

    // Unknown category safely normalized to "other"
    const weird = result.insights.find((i) => i.assetId === "a-weird")!;
    expect(weird.inferredCategory).toBe("other");

    // Logical walkthrough ordering: facade -> kitchen -> bedroom -> other
    expect(result.recommendedOrderAssetIds).toEqual([
      "a-facade",
      "a-kitchen",
      "a-bed",
      "a-weird",
    ]);
  });

  it("analyzes frames via OpenAI multimodal image_url payload", async () => {
    let capturedUrl = "";
    let capturedBodyText = "";

    const mockFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedBodyText = String(init?.body);
      return new Response(
        JSON.stringify({
          model: "gpt-6.1-terra",
          choices: [
            {
              message: {
                content: JSON.stringify({
                  insights: [
                    {
                      assetId: "a-bed",
                      inferredCategory: "bedroom",
                      focalPoint: { x: 0.4, y: 0.5 },
                      visualHighlight: "Kamar utama luas dengan jendela besar",
                      suggestedColorGrade: "golden-hour",
                    },
                    {
                      assetId: "a-facade",
                      inferredCategory: "outdoor",
                      focalPoint: { x: 0.5, y: 0.45 },
                      visualHighlight: "Taman depan asri tropis",
                      suggestedColorGrade: "golden-hour",
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 }
      );
    };

    const result = await analyzeMediaAssetsWithVision({
      provider: "openai",
      apiKey: "sk-oai-vision",
      frames: sampleFrames.slice(0, 2),
      locale: "id-ID",
      fetchFn: mockFetch,
    });

    expect(capturedUrl).toBe("https://api.openai.com/v1/chat/completions");
    expect(capturedBodyText).toContain('"model":"gpt-6.1-terra"');
    expect(capturedBodyText).toContain("image_url");
    expect(capturedBodyText).toContain("data:image/jpeg;base64,BQYHCA==");
    expect(result.usedModel).toBe("gpt-6.1-terra");
    expect(result.recommendedColorGrade).toBe("golden-hour");
    expect(result.recommendedOrderAssetIds).toEqual(["a-facade", "a-bed"]);
  });

  it("analyzes frames via Anthropic direct-browser multimodal base64 image blocks", async () => {
    let capturedHeaders: Record<string, string> = {};
    let capturedBodyText = "";

    const mockFetch: FetchLike = async (_input, init) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBodyText = String(init?.body);
      return new Response(
        JSON.stringify({
          model: "claude-sonnet-5-5",
          content: [
            {
              type: "text",
              text:
                "```json\n" +
                JSON.stringify({
                  recommendedColorGrade: "architectural-crisp",
                  insights: [
                    {
                      assetId: "a-bed",
                      inferredCategory: "pool",
                      focalPoint: { x: 0.6, y: 0.55 },
                      visualHighlight: "Private lap pool beside timber deck",
                      suggestedColorGrade: "architectural-crisp",
                    },
                    {
                      assetId: "a-facade",
                      inferredCategory: "living",
                      focalPoint: { x: 0.5, y: 0.48 },
                      visualHighlight: "Double-height living room with travertine wall",
                      suggestedColorGrade: "architectural-crisp",
                    },
                  ],
                }) +
                "\n```",
            },
          ],
        }),
        { status: 200 }
      );
    };

    const result = await analyzeMediaAssetsWithVision({
      provider: "anthropic",
      apiKey: "sk-ant-vision",
      frames: sampleFrames.slice(0, 2),
      locale: "en-US",
      fetchFn: mockFetch,
    });

    expect(capturedHeaders["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(capturedHeaders["x-api-key"]).toBe("sk-ant-vision");
    expect(capturedBodyText).toContain('"model":"claude-sonnet-5-5"');
    expect(capturedBodyText).toContain('"type":"image"');
    expect(capturedBodyText).toContain('"media_type":"image/jpeg"');
    expect(result.usedModel).toBe("claude-sonnet-5-5");
    expect(result.recommendedColorGrade).toBe("architectural-crisp");
    // living comes before pool in walkthrough order
    expect(result.recommendedOrderAssetIds).toEqual(["a-facade", "a-bed"]);
  });
});

describe("cost-estimator.ts — Official 2026 Pricing & Deterministic Cost/Credit Estimator", () => {
  it("exports pricing catalog, baseUrl overrides (Groq vs OpenRouter vs Ollama), fallback estimates, and label formatters", () => {
    expect(DEFAULT_USD_TO_IDR).toBe(16_200);
    expect(MODEL_PRICING_CATALOG["gemini-4-hydrogen"].freeTierAvailable).toBe(true);
    expect(MODEL_PRICING_CATALOG["gpt-6.2-sol"].inputUsdPer1M).toBe(2.0);
    expect(MODEL_PRICING_CATALOG["gpt-6.2-sol"].outputUsdPer1M).toBe(10.0);

    // Groq vs OpenRouter override for qwen/qwen3.8-27b
    const openRouterQwen = getModelPricing("qwen/qwen3.8-27b", "https://openrouter.ai/api/v1");
    expect(openRouterQwen.inputUsdPer1M).toBe(0.12);
    expect(openRouterQwen.outputUsdPer1M).toBe(0.36);

    const groqQwen = getModelPricing("qwen/qwen3.8-27b", "https://api.groq.com/openai/v1");
    expect(groqQwen.inputUsdPer1M).toBe(0.8);
    expect(groqQwen.outputUsdPer1M).toBe(4.0);

    // Local Ollama endpoint -> $0 & isLocalFree
    const localOllama = getModelPricing("qwen3:14b", "http://localhost:11434/v1");
    expect(localOllama.inputUsdPer1M).toBe(0);
    expect(localOllama.outputUsdPer1M).toBe(0);
    expect(localOllama.isLocalFree).toBe(true);

    // Unlisted custom model -> $1.00/$4.00 fallback estimate
    const unlisted = getModelPricing("acme/custom-reel-70b", "https://openrouter.ai/api/v1");
    expect(unlisted.inputUsdPer1M).toBe(1.0);
    expect(unlisted.outputUsdPer1M).toBe(4.0);
    expect(unlisted.isFallbackEstimate).toBe(true);

    // Formatters
    expect(formatModelOptionLabel("gemini-4-hydrogen", "en")).toContain("Free tier");
    expect(formatModelOptionLabel("gemini-4-hydrogen", "id")).toContain("Gratis");
    expect(formatModelOptionLabel("eleven_v4_turbo", "en")).toContain("0.5 cr/char");
    expect(formatModelOptionLabel("qwen3:14b", "id", "http://localhost:11434/v1")).toContain("Rp 0");
    expect(formatUsdEstimate(0)).toBe("$0.00");
    expect(formatUsdEstimate(0.00005)).toBe("<$0.0001");
    expect(formatUsdEstimate(0.0042)).toBe("$0.0042");
    expect(formatUsdEstimate(0.035)).toBe("$0.035");
    expect(formatUsdEstimate(1.5)).toBe("$1.50");
    expect(formatIdrEstimate(0)).toBe("Rp 0");
    expect(formatIdrEstimate(16_200)).toBe("Rp 16.200");
    expect(formatIdrEstimate(1_250_500)).toBe("Rp 1.250.500");
  });

  it("computes ElevenLabs 1.0 vs 0.5 cr/char after stripping [vocal cues] and deduplicating hooks", () => {
    const scenes = [
      { spokenText: "[warm] Rumah modern di BSD City siap huni." },
      { spokenText: "[pause 0.5s] Empat kamar tidur dengan taman privat." },
    ];
    const hookVariants = [
      // Duplicate of scene 1 -> should NOT be double-counted
      { spokenText: "Rumah modern di BSD City siap huni." },
      // Unique hook variant -> SHOULD be counted when enableAbHooks = true
      { spokenText: "[energetic] Cari rumah dua lantai dekat tol?" },
    ];

    const v4 = estimateStudioAiRunCost({
      activeCreativeProvider: "offline",
      activeVoiceProvider: "elevenlabs",
      elevenlabsModel: "eleven_v4",
      assetsCount: 4,
      enableAbHooks: true,
      scenes,
      hookVariants,
    });

    const v4Turbo = estimateStudioAiRunCost({
      activeCreativeProvider: "offline",
      activeVoiceProvider: "elevenlabs",
      elevenlabsModel: "eleven_v4_turbo",
      assetsCount: 4,
      enableAbHooks: true,
      scenes,
      hookVariants,
    });

    const expectedSpoken =
      "Rumah modern di BSD City siap huni. Empat kamar tidur dengan taman privat. Cari rumah dua lantai dekat tol?";
    expect(v4.creative.isOffline).toBe(true);
    expect(v4.creative.estimatedUsd).toBe(0);
    expect(v4.voice.spokenChars).toBe(expectedSpoken.length);
    expect(v4.voice.elevenLabsCredits).toBe(expectedSpoken.length);
    expect(v4.totals.elevenLabsCredits).toBe(expectedSpoken.length);
    expect(v4.voice.ttsUsd).toBeCloseTo((expectedSpoken.length / 1000) * 0.08, 8);

    expect(v4Turbo.voice.elevenLabsCredits).toBe(Math.ceil(expectedSpoken.length * 0.5));
    expect(v4Turbo.voice.ttsUsd).toBeCloseTo((expectedSpoken.length / 1000) * 0.04, 8);
    expect(v4Turbo.totals.reelUsd).toBeCloseTo(v4.totals.reelUsd / 2, 8);
  });

  it("computes OpenAI GPT-6.2 Sol + GPT Mini TTS + gpt-transcribe + GPT-6.1 Terra Vision accurately", () => {
    const scenes = [
      {
        spokenText:
          "Welcome to this architectural tropical residence in BSD City featuring four spacious bedrooms and a private pool.",
      },
      {
        spokenText:
          "Just five minutes from the toll road with double height ceilings and ready to move in today.",
      },
    ];

    const estimate = estimateStudioAiRunCost({
      activeCreativeProvider: "openai",
      openaiCreativeModel: "gpt-6.2-sol",
      activeVoiceProvider: "openai",
      openaiTtsModel: "gpt-4o-mini-tts",
      openaiTranscribeModel: "gpt-transcribe",
      enableWhisperAlignment: true,
      hasOpenAiKey: true,
      visionProvider: "openai",
      assetsCount: 15, // capped at 12 for vision
      propertySpecChars: 760,
      briefChars: 380,
      enableAbHooks: true,
      scenes,
    });

    // Vision: clipCount = 12, input = 350 + 320*12 = 4190, output = 95*12 = 1140, model = gpt-6.1-terra ($1/$5)
    expect(estimate.vision.clipCount).toBe(12);
    expect(estimate.vision.usedModel).toBe("gpt-6.1-terra");
    expect(estimate.vision.inputTokens).toBe(4190);
    expect(estimate.vision.outputTokens).toBe(1140);
    const expectedVisionUsd = (4190 / 1e6) * 1.0 + (1140 / 1e6) * 5.0;
    expect(estimate.vision.estimatedUsd).toBeCloseTo(expectedVisionUsd, 8);

    // Creative: input = 950 + ceil((760+380)/3.8) + 15*35 = 950 + 300 + 525 = 1775, output = 1350, gpt-6.2-sol ($2/$10)
    expect(estimate.creative.usedModel).toBe("gpt-6.2-sol");
    expect(estimate.creative.inputTokens).toBe(1775);
    expect(estimate.creative.outputTokens).toBe(1350);
    const expectedCreativeUsd = (1775 / 1e6) * 2.0 + (1350 / 1e6) * 10.0;
    expect(estimate.creative.estimatedUsd).toBeCloseTo(expectedCreativeUsd, 8);

    // Voice: gpt-4o-mini-tts + gpt-transcribe alignment ($0.0045/min)
    expect(estimate.voice.usedModel).toBe("gpt-4o-mini-tts");
    expect(estimate.voice.alignmentModel).toBe("gpt-transcribe");
    expect(estimate.voice.alignmentUsd).toBeCloseTo(
      estimate.voice.estimatedMinutes * 0.0045,
      8
    );
    expect(estimate.voice.estimatedUsd).toBeCloseTo(
      estimate.voice.ttsUsd + estimate.voice.alignmentUsd,
      8
    );
    expect(estimate.totals.reelUsd).toBeCloseTo(
      estimate.creative.estimatedUsd + estimate.voice.estimatedUsd,
      8
    );
    expect(estimate.totals.fullWithVisionUsd).toBeCloseTo(
      estimate.vision.estimatedUsd + estimate.totals.reelUsd,
      8
    );
    expect(estimate.totals.fullWithVisionIdr).toBe(
      Math.round(estimate.totals.fullWithVisionUsd * DEFAULT_USD_TO_IDR)
    );
  });

  it("marks Gemini freeTierEligible, Ollama local $0, Groq vs OpenRouter rates, and unlisted custom fallback", () => {
    const scenes = [{ spokenText: "Hunian eksklusif dengan desain tropis modern." }];

    // 1. Gemini freeTierEligible across Vision, Creative, and TTS
    const geminiEst = estimateStudioAiRunCost({
      activeCreativeProvider: "gemini",
      geminiCreativeModel: "gemini-4-hydrogen",
      activeVoiceProvider: "gemini",
      geminiTtsModel: "gemini-3.8-flash-tts",
      visionProvider: "gemini",
      assetsCount: 4,
      propertySpecChars: 500,
      scenes,
    });
    expect(geminiEst.vision.freeTierEligible).toBe(true);
    expect(geminiEst.creative.freeTierEligible).toBe(true);
    expect(geminiEst.voice.freeTierEligible).toBe(true);
    expect(geminiEst.voice.inputTokens).toBe(Math.ceil(geminiEst.voice.spokenChars / 4) + 80);
    expect(geminiEst.voice.audioOutputTokens).toBe(
      Math.ceil(geminiEst.voice.estimatedMinutes * 1500)
    );

    // 2. Ollama local -> $0 & isLocalFree: true
    const ollamaEst = estimateStudioAiRunCost({
      activeCreativeProvider: "openrouter",
      openrouterBaseUrl: "http://localhost:11434/v1",
      openrouterModel: "qwen3:14b",
      activeVoiceProvider: "demo",
      visionProvider: "openrouter",
      assetsCount: 3,
      scenes,
    });
    expect(ollamaEst.creative.isLocalFree).toBe(true);
    expect(ollamaEst.vision.isLocalFree).toBe(true);
    expect(ollamaEst.voice.isOffline).toBe(true);
    expect(ollamaEst.totals.fullWithVisionUsd).toBe(0);
    expect(ollamaEst.totals.fullWithVisionIdr).toBe(0);

    // 3. Groq vs OpenRouter rate difference for qwen/qwen3.8-27b
    const orQwenEst = estimateStudioAiRunCost({
      activeCreativeProvider: "openrouter",
      openrouterBaseUrl: "https://openrouter.ai/api/v1",
      openrouterModel: "qwen/qwen3.8-27b",
      activeVoiceProvider: "demo",
      assetsCount: 5,
      propertySpecChars: 600,
      enableAbHooks: false,
    });
    const groqQwenEst = estimateStudioAiRunCost({
      activeCreativeProvider: "openrouter",
      openrouterBaseUrl: "https://api.groq.com/openai/v1",
      openrouterModel: "qwen/qwen3.8-27b",
      activeVoiceProvider: "demo",
      assetsCount: 5,
      propertySpecChars: 600,
      enableAbHooks: false,
    });
    expect(groqQwenEst.creative.estimatedUsd).toBeGreaterThan(orQwenEst.creative.estimatedUsd * 5);

    // 4. Unlisted custom model fallback ($1/$4, isFallbackEstimate: true)
    const fallbackEst = estimateStudioAiRunCost({
      activeCreativeProvider: "openrouter",
      openrouterBaseUrl: "https://openrouter.ai/api/v1",
      openrouterModel: "vendor/unlisted-experimental-model",
      activeVoiceProvider: "demo",
      assetsCount: 2,
      propertySpecChars: 380,
      enableAbHooks: false,
    });
    expect(fallbackEst.creative.isFallbackEstimate).toBe(true);
    const expectedFallbackUsd =
      (fallbackEst.creative.inputTokens / 1e6) * 1.0 +
      (fallbackEst.creative.outputTokens / 1e6) * 4.0;
    expect(fallbackEst.creative.estimatedUsd).toBeCloseTo(expectedFallbackUsd, 8);
  });
});

describe("byok-providers.ts — Live ElevenLabs Subscription & OpenAI-Compatible Model Discovery", () => {
  it("fetchElevenLabsSubscription sends xi-api-key header, computes remainingCredits, and handles errors", async () => {
    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};

    const mockFetch: FetchLike = async (input, init) => {
      capturedUrl = String(input);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          tier: "creator",
          character_count: 18_450,
          character_limit: 100_000,
          next_character_count_reset_unix: 1_780_000_000,
          status: "active",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const info: ElevenLabsSubscriptionInfo = await fetchElevenLabsSubscription({
      apiKey: "  xi-live-key-123  ",
      fetchFn: mockFetch,
    });

    expect(capturedUrl).toBe("https://api.elevenlabs.io/v1/user/subscription");
    expect(capturedHeaders["xi-api-key"]).toBe("xi-live-key-123");
    expect(info).toEqual({
      tier: "creator",
      characterCount: 18_450,
      characterLimit: 100_000,
      remainingCredits: 81_550,
      nextResetUnix: 1_780_000_000,
      status: "active",
    });

    // Clamps remainingCredits at 0 when character_count exceeds character_limit
    const overLimit = await fetchElevenLabsSubscription({
      apiKey: "xi-over",
      fetchFn: async () =>
        new Response(
          JSON.stringify({
            tier: "free",
            character_count: 12_500,
            character_limit: 10_000,
            status: "active",
          }),
          { status: 200 }
        ),
    });
    expect(overLimit.remainingCredits).toBe(0);
    expect(overLimit.nextResetUnix).toBeNull();

    // Missing API key throws clear error
    await expect(
      fetchElevenLabsSubscription({ apiKey: "   ", fetchFn: mockFetch })
    ).rejects.toThrow(/API key/i);

    // Non-OK response surfaces readErrorSnippet detail
    await expect(
      fetchElevenLabsSubscription({
        apiKey: "xi-bad",
        fetchFn: async () =>
          new Response(
            JSON.stringify({ detail: { message: "Unauthorized xi-api-key" } }),
            { status: 401 }
          ),
      })
    ).rejects.toThrow(/Unauthorized xi-api-key/);
  });

  it("fetchOpenAiCompatibleModels parses OpenRouter { data } and falls back to Ollama /api/tags on localhost", async () => {
    // 1. OpenRouter { data } with headers, dedupe, trim, and alphabetical sort
    let routerUrl = "";
    let routerHeaders: Record<string, string> = {};
    const openRouterRes: FetchOpenAiCompatibleModelsResult =
      await fetchOpenAiCompatibleModels({
        baseUrl: "https://openrouter.ai/api/v1/",
        apiKey: "sk-or-live",
        fetchFn: async (input, init) => {
          routerUrl = String(input);
          routerHeaders = (init?.headers ?? {}) as Record<string, string>;
          return new Response(
            JSON.stringify({
              data: [
                { id: "openai/gpt-6.2-sol" },
                { id: "  anthropic/claude-sonnet-5.5  " },
                { id: "openai/gpt-6.2-sol" },
                { id: "" },
                { id: "google/gemini-4-hydrogen" },
              ],
            }),
            { status: 200 }
          );
        },
      });

    expect(routerUrl).toBe("https://openrouter.ai/api/v1/models");
    expect(routerHeaders["Authorization"]).toBe("Bearer sk-or-live");
    expect(routerHeaders["HTTP-Referer"]).toBeTruthy();
    expect(routerHeaders["X-Title"]).toBe("OpenHouse Studio");
    expect(openRouterRes).toEqual({
      models: [
        "anthropic/claude-sonnet-5.5",
        "google/gemini-4-hydrogen",
        "openai/gpt-6.2-sol",
      ],
      endpointUsed: "https://openrouter.ai/api/v1/models",
    });

    // 2. Localhost Ollama /v1/models failure -> automatic fallback to /api/tags
    const calledUrls: string[] = [];
    const ollamaRes = await fetchOpenAiCompatibleModels({
      baseUrl: "http://localhost:11434/v1",
      fetchFn: async (input) => {
        const url = String(input);
        calledUrls.push(url);
        if (url === "http://localhost:11434/v1/models") {
          return new Response("Not Found", { status: 404 });
        }
        if (url === "http://localhost:11434/api/tags") {
          return new Response(
            JSON.stringify({
              models: [
                { name: "qwen3:32b" },
                { name: "gemma3:27b" },
                { name: "qwen3:14b" },
                { name: "gemma3:27b" },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response("Unexpected", { status: 500 });
      },
    });

    expect(calledUrls).toEqual([
      "http://localhost:11434/v1/models",
      "http://localhost:11434/api/tags",
    ]);
    expect(ollamaRes).toEqual({
      models: ["gemma3:27b", "qwen3:14b", "qwen3:32b"],
      endpointUsed: "http://localhost:11434/api/tags",
    });

    // 3. Localhost both /v1/models and /api/tags fail -> throws clear error
    await expect(
      fetchOpenAiCompatibleModels({
        baseUrl: "http://127.0.0.1:11434/v1",
        fetchFn: async () => {
          throw new TypeError("ECONNREFUSED");
        },
      })
    ).rejects.toThrow(/api\/tags/);
  });
});

describe("mortgage-calculator.ts — Price Parser & Deterministic KPR / Mortgage Calculator", () => {
  it("parsePropertyPriceNumeric parses Indonesian and US/English property price formats accurately", () => {
    expect(parsePropertyPriceNumeric("Rp 2,5 M", "id-ID")).toBe(2_500_000_000);
    expect(parsePropertyPriceNumeric("Rp 6,8 Miliar", "id-ID")).toBe(6_800_000_000);
    expect(parsePropertyPriceNumeric("Rp 850 Juta", "id-ID")).toBe(850_000_000);
    expect(parsePropertyPriceNumeric("Rp 950 Jt", "id-ID")).toBe(950_000_000);
    expect(parsePropertyPriceNumeric("Rp 2.500.000.000", "id-ID")).toBe(2_500_000_000);
    expect(parsePropertyPriceNumeric("2.5M", "id-ID")).toBe(2_500_000_000);

    expect(parsePropertyPriceNumeric("$445,000", "en-US")).toBe(445_000);
    expect(parsePropertyPriceNumeric("$1.25M", "en-US")).toBe(1_250_000);
    expect(parsePropertyPriceNumeric("$1.2M", "en-US")).toBe(1_200_000);
    expect(parsePropertyPriceNumeric("$850K", "en-US")).toBe(850_000);

    expect(parsePropertyPriceNumeric("", "id-ID")).toBeNull();
    expect(parsePropertyPriceNumeric("Hubungi Kami", "id-ID")).toBeNull();
    expect(parsePropertyPriceNumeric("-$445,000", "en-US")).toBeNull();
    expect(parsePropertyPriceNumeric("Rp 0", "id-ID")).toBeNull();
  });

  it("calculateMortgageInstallment computes id-ID, en-US, clamping, and 0% interest edge cases", () => {
    // 1. Indonesian KPR (Rp 2,5 M, DP 15%, 5.75% p.a., 20 years)
    const idRes: MortgageCalculationResult = calculateMortgageInstallment({
      propertyPrice: 2_500_000_000,
      downPaymentPct: 15,
      annualInterestPct: 5.75,
      tenorYears: 20,
      locale: "id-ID",
    });

    expect(idRes.downPaymentAmount).toBe(375_000_000);
    expect(idRes.loanPrincipal).toBe(2_125_000_000);
    expect(idRes.totalMonths).toBe(240);
    expect(idRes.monthlyInstallment).toBeCloseTo(14_919_274.54, 1);
    expect(idRes.formattedInstallment).toBe("Cicilan ~Rp 14,9 Jt/bln");
    expect(idRes.formattedDownPayment).toBe("DP 15% (Rp 375 Jt)");

    // Sub-million IDR installment (< 1_000_000 -> Rb/bln) and >= 1_000_000_000 (M/bln)
    const idSmall = calculateMortgageInstallment({
      propertyPrice: 114_000_000,
      downPaymentPct: 0,
      annualInterestPct: 0,
      tenorYears: 10,
      locale: "id-ID",
    });
    expect(idSmall.monthlyInstallment).toBe(950_000);
    expect(idSmall.formattedInstallment).toBe("Cicilan ~Rp 950 Rb/bln");

    const idLarge = calculateMortgageInstallment({
      propertyPrice: 24_000_000_000,
      downPaymentPct: 0,
      annualInterestPct: 0,
      tenorYears: 1,
      locale: "id-ID",
    });
    expect(idLarge.monthlyInstallment).toBe(2_000_000_000);
    expect(idLarge.formattedInstallment).toBe("Cicilan ~Rp 2 M/bln");

    // 2. US Mortgage ($445,000, 15% down, 6.29% APR, 30 years)
    const usRes = calculateMortgageInstallment({
      propertyPrice: 445_000,
      downPaymentPct: 15,
      annualInterestPct: 6.29,
      tenorYears: 30,
      locale: "en-US",
    });
    expect(usRes.downPaymentAmount).toBe(66_750);
    expect(usRes.loanPrincipal).toBe(378_250);
    expect(usRes.totalMonths).toBe(360);
    expect(usRes.monthlyInstallment).toBeCloseTo(2_338.9, 0);
    expect(usRes.formattedInstallment).toBe("Est. $2,339/mo");
    expect(usRes.formattedDownPayment).toBe("15% down ($66,750)");

    // 3. 0% interest edge case + clamping out-of-range inputs
    const zeroInterest = calculateMortgageInstallment({
      propertyPrice: 1_200_000_000,
      downPaymentPct: 20,
      annualInterestPct: 0,
      tenorYears: 10,
      locale: "id-ID",
    });
    expect(zeroInterest.loanPrincipal).toBe(960_000_000);
    expect(zeroInterest.totalMonths).toBe(120);
    expect(zeroInterest.monthlyInstallment).toBe(8_000_000);
    expect(zeroInterest.formattedInstallment).toBe("Cicilan ~Rp 8 Jt/bln");

    const clamped = calculateMortgageInstallment({
      propertyPrice: 1_000_000,
      downPaymentPct: 120, // clamps to 90
      annualInterestPct: -5, // clamps to 0
      tenorYears: 0, // clamps to 1
      locale: "en-US",
    });
    expect(clamped.downPaymentAmount).toBe(900_000);
    expect(clamped.loanPrincipal).toBe(100_000);
    expect(clamped.totalMonths).toBe(12);
    expect(clamped.monthlyInstallment).toBeCloseTo(100_000 / 12, 4);
  });

  it("regression: omits temperature on GPT-6/Claude 5.5/Gemini 4, retries HTTP 400 response_format, catches malformed JSON, hardens TTS/Vision/Cost/Mortgage", async () => {
    const req = makeSampleRequest();
    const validPlan = buildDeterministicCreativePlan(req, "gpt-6.2-sol");

    // 1. OpenAI GPT-6.2 omits temperature; HTTP 400 response_format retries once without response_format
    const seenBodies: Array<Record<string, unknown>> = [];
    const retryAdapter = new OpenAiCompatibleCreativeDirectorAdapter({
      apiKey: "sk-test",
      model: "gpt-6.2-sol",
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        seenBodies.push(body);
        if (seenBodies.length === 1) {
          return new Response(
            JSON.stringify({ error: { message: "response_format json_object not supported" } }),
            { status: 400 }
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(validPlan) } }] }),
          { status: 200 }
        );
      },
    });
    await retryAdapter.generateCreativePlan(req);
    expect(seenBodies).toHaveLength(2);
    expect(seenBodies[0].temperature).toBeUndefined();
    expect(seenBodies[0].response_format).toEqual({ type: "json_object" });
    expect(seenBodies[1].response_format).toBeUndefined();

    // 2. OpenRouter Claude 5.5 skips both temperature and response_format
    let openRouterBody: Record<string, unknown> = {};
    const orAdapter = new OpenAiCompatibleCreativeDirectorAdapter({
      apiKey: "sk-or-test",
      baseUrl: "https://openrouter.ai/api/v1",
      model: "anthropic/claude-sonnet-5.5",
      fetchFn: async (_url, init) => {
        openRouterBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(validPlan) } }] }),
          { status: 200 }
        );
      },
    });
    await orAdapter.generateCreativePlan(req);
    expect(openRouterBody.temperature).toBeUndefined();
    expect(openRouterBody.response_format).toBeUndefined();

    // 3. Anthropic Claude 5.5 omits temperature & falls back cleanly on malformed JSON inside try/catch
    let anthropicBody: Record<string, unknown> = {};
    const antAdapter = new AnthropicCreativeDirectorAdapter({
      apiKey: "sk-ant-test",
      model: "claude-sonnet-5-5",
      fetchFn: async (_url, init) => {
        anthropicBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({ content: [{ type: "text", text: "NOT VALID JSON AT ALL" }] }),
          { status: 200 }
        );
      },
      offlineFallback: (r) => buildDeterministicCreativePlan(r, "offline-fallback"),
    });
    const antFallback = await antAdapter.generateCreativePlan(req);
    expect(anthropicBody.temperature).toBeUndefined();
    expect(antFallback.usedModel).toBe("offline-fallback");
    expect(antFallback.warnings.some((w) => w.code === "OFFLINE_DIRECTOR_FALLBACK")).toBe(true);

    // 4. OpenAiTtsAdapter on tts-1-hd omits instructions, maps marin->nova & cedar->onyx, and keeps paid WAV on Whisper failure
    const wavBytes = makeSampleWav24k(2);
    const ttsBodies: Array<Record<string, unknown>> = [];
    const oaiTts = new OpenAiTtsAdapter({
      apiKey: "sk-oai",
      enableWhisperAlignment: true,
      fetchFn: async (input, init) => {
        const url = String(input);
        if (url.endsWith("/audio/speech")) {
          ttsBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
          return new Response(new Uint8Array(wavBytes), { status: 200 });
        }
        return new Response("Whisper outage", { status: 503 });
      },
    });
    const ttsResMarin = await oaiTts.synthesizeVoice({
      projectId: "p-hd-1",
      scenes: makeTwoScenes(),
      locale: "id-ID",
      voiceConfig: {
        provider: "openai",
        model: "tts-1-hd",
        voiceName: "marin",
        stylePrompt: "Warm",
        speakingPace: "standard",
      },
    });
    await oaiTts.synthesizeVoice({
      projectId: "p-hd-2",
      scenes: makeTwoScenes(),
      locale: "id-ID",
      voiceConfig: {
        provider: "openai",
        model: "tts-1-hd",
        voiceName: "cedar",
        stylePrompt: "Deep",
        speakingPace: "standard",
      },
    });
    expect(ttsBodies[0].voice).toBe("nova");
    expect(ttsBodies[0].instructions).toBeUndefined();
    expect(ttsBodies[1].voice).toBe("onyx");
    expect(ttsResMarin.audioBase64).toBeTruthy();
    expect(ttsResMarin.sceneTimings).toHaveLength(2);

    // 5. Whisper falls back to whisper-1 on HTTP 404
    const whisperTried: string[] = [];
    const whisper404 = await transcribeWordTimestampsWithWhisper({
      apiKey: "sk-oai",
      audioBytes: wavBytes,
      locale: "id-ID",
      scenes: makeTwoScenes(),
      fetchFn: async (_u, init) => {
        const model = String((init?.body as FormData).get("model"));
        whisperTried.push(model);
        if (model === "gpt-transcribe") {
          return new Response("Not found", { status: 404 });
        }
        return new Response(
          JSON.stringify({
            duration: 2.0,
            words: [
              { word: "Hunian", start: 0.1, end: 0.5 },
              { word: "Empat", start: 1.0, end: 1.5 },
            ],
          }),
          { status: 200 }
        );
      },
    });
    expect(whisperTried).toEqual(["gpt-transcribe", "whisper-1"]);
    expect(whisper404.usedModel).toBe("whisper-1");

    // 6. ElevenLabs eleven_v4 omits `style` and decodes `pcm_24000` directly without decodeAudioBytes
    const raw24k = createToneSamples(300, 330, 0.25, 24000);
    const rawPcmBuf = new Uint8Array(raw24k.length * 2);
    const pcmView = new DataView(rawPcmBuf.buffer);
    for (let i = 0; i < raw24k.length; i += 1) pcmView.setInt16(i * 2, raw24k[i], true);
    let elBody: Record<string, unknown> = {};
    const elV4 = new ElevenLabsTtsAdapter({
      apiKey: "xi-key",
      model: "eleven_v4",
      outputFormat: "pcm_24000",
      fetchFn: async (_u, init) => {
        elBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({ audio_base64: bytesToBase64(rawPcmBuf) }),
          { status: 200 }
        );
      },
    });
    const elRes = await elV4.synthesizeVoice({
      projectId: "p-el-v4",
      scenes: makeTwoScenes(),
      locale: "id-ID",
      voiceConfig: {
        provider: "elevenlabs",
        model: "eleven_v4",
        voiceName: "Rachel",
        stylePrompt: "Warm",
        speakingPace: "standard",
      },
    });
    expect((elBody.voice_settings as Record<string, unknown>).style).toBeUndefined();
    expect(decodeWavPcm16(Buffer.from(elRes.audioBase64!, "base64")).durationMs).toBe(300);

    // 7. Local Ollama vision allows empty apiKey, omits Authorization header, and skips mismatched positional insight
    let ollamaHeaders: Record<string, string> = {};
    const localVision = await analyzeMediaAssetsWithVision({
      provider: "openrouter",
      baseUrl: "http://localhost:11434/v1",
      apiKey: "",
      model: "qwen3:14b",
      frames: [
        { assetId: "f1", fileName: "one.jpg", mimeType: "image/jpeg", dataBase64: "AQID" },
        { assetId: "f2", fileName: "two.jpg", mimeType: "image/jpeg", dataBase64: "BAUG" },
      ],
      fetchFn: async (_u, init) => {
        ollamaHeaders = (init?.headers ?? {}) as Record<string, string>;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    // Reordered with conflicting assetId (missing f1) -> f1 MUST NOT steal f2's insight
                    insights: [
                      {
                        assetId: "f2",
                        inferredCategory: "pool",
                        focalPoint: { x: 0.2, y: 0.8 },
                        visualHighlight: "Infinity pool",
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200 }
        );
      },
    });
    expect(ollamaHeaders["Authorization"]).toBeUndefined();
    expect(localVision.insights.find((i) => i.assetId === "f1")?.inferredCategory).toBe("other");
    expect(localVision.insights.find((i) => i.assetId === "f2")?.inferredCategory).toBe("pool");

    // 8. Cost estimator guards NaN and does not mark unknown Gemini TTS model freeTierEligible
    const est = estimateStudioAiRunCost({
      activeCreativeProvider: "openai",
      activeVoiceProvider: "gemini",
      geminiTtsModel: "gemini-unlisted-pro-tts",
      assetsCount: Number.NaN,
      propertySpecChars: Number.NaN,
      briefChars: Number.POSITIVE_INFINITY,
      scenes: [{ spokenText: "Halo properti baru di Jakarta Selatan." }],
    });
    expect(Number.isFinite(est.totals.reelUsd)).toBe(true);
    expect(Number.isFinite(est.totals.fullWithVisionIdr)).toBe(true);
    expect(est.voice.freeTierEligible).toBe(false);
    expect(est.voice.isFallbackEstimate).toBe(true);

    // 9. Mortgage parser: "Rp 1.250 M" = 1.25B (not 1.25T) & unanchored "Unit 2B" = null
    expect(parsePropertyPriceNumeric("Rp 1.250 M", "id-ID")).toBe(1_250_000_000);
    expect(parsePropertyPriceNumeric("Rp 1.500 Juta", "id-ID")).toBe(1_500_000_000);
    expect(parsePropertyPriceNumeric("Unit 2B", "en-US")).toBeNull();
    expect(parsePropertyPriceNumeric("Unit 2B", "id-ID")).toBeNull();
  });
});
