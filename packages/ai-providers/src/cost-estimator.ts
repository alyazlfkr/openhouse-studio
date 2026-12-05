import { stripVocalActingCues } from "./audio-aligner.ts";
import {
  ANTHROPIC_CREATIVE_MODELS,
  CUSTOM_ENDPOINT_PRESETS,
  ELEVENLABS_MODELS,
  OPENAI_CREATIVE_MODELS,
  OPENAI_TRANSCRIBE_MODELS,
  OPENAI_TTS_MODELS,
  isLocalEndpoint,
} from "./byok-providers.ts";
import { GEMINI_CREATIVE_PRIMARY, GEMINI_TTS_PRIMARY } from "./models.ts";
import { defaultVisionModelForProvider, type VisionProviderId } from "./vision-analyzer.ts";

export const DEFAULT_USD_TO_IDR = 16_200;

export type ModelPricingKind = "llm" | "tts" | "transcribe";

export type ModelPricingProvider =
  | "gemini"
  | "openai"
  | "anthropic"
  | "elevenlabs"
  | "openrouter"
  | "groq"
  | "local"
  | "custom";

export interface ModelPricingInfo {
  id: string;
  displayName: string;
  provider: ModelPricingProvider;
  kind: ModelPricingKind;
  inputUsdPer1M?: number;
  outputUsdPer1M?: number;
  usdPer1kChars?: number;
  creditsPerChar?: number;
  usdPerMinute?: number;
  freeTierAvailable?: boolean;
  isLocalFree?: boolean;
  isFallbackEstimate?: boolean;
}

export const MODEL_PRICING_CATALOG: Record<string, ModelPricingInfo> = {
  // Gemini Creative
  "gemini-4-hydrogen": {
    id: "gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    provider: "gemini",
    kind: "llm",
    inputUsdPer1M: 1.5,
    outputUsdPer1M: 7.5,
    freeTierAvailable: true,
  },
  "gemini-4-neon": {
    id: "gemini-4-neon",
    displayName: "Gemini 4 Neon",
    provider: "gemini",
    kind: "llm",
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
  },
  "gemini-4-carbon": {
    id: "gemini-4-carbon",
    displayName: "Gemini 4 Carbon",
    provider: "gemini",
    kind: "llm",
    inputUsdPer1M: 4.0,
    outputUsdPer1M: 20.0,
  },
  "gemini-3.8-flash": {
    id: "gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    provider: "gemini",
    kind: "llm",
    inputUsdPer1M: 0.75,
    outputUsdPer1M: 3.75,
    freeTierAvailable: true,
  },
  "gemini-3.5-flash-lite": {
    id: "gemini-3.5-flash-lite",
    displayName: "Gemini 3.5 Flash-Lite",
    provider: "gemini",
    kind: "llm",
    inputUsdPer1M: 0.1,
    outputUsdPer1M: 0.4,
    freeTierAvailable: true,
  },

  // Gemini TTS
  "gemini-3.8-flash-tts": {
    id: "gemini-3.8-flash-tts",
    displayName: "Gemini 3.8 Flash TTS",
    provider: "gemini",
    kind: "tts",
    inputUsdPer1M: 0.5,
    outputUsdPer1M: 9.0,
    freeTierAvailable: true,
  },
  "gemini-3.8-flash-lite-tts": {
    id: "gemini-3.8-flash-lite-tts",
    displayName: "Gemini 3.8 Flash-Lite TTS",
    provider: "gemini",
    kind: "tts",
    inputUsdPer1M: 0.5,
    outputUsdPer1M: 6.0,
    freeTierAvailable: true,
  },

  // OpenAI Creative
  "gpt-6.2-sol": {
    id: "gpt-6.2-sol",
    displayName: "GPT-6.2 Sol",
    provider: "openai",
    kind: "llm",
    inputUsdPer1M: 2.0,
    outputUsdPer1M: 10.0,
  },
  "gpt-6.2-astra": {
    id: "gpt-6.2-astra",
    displayName: "GPT-6.2 Astra",
    provider: "openai",
    kind: "llm",
    inputUsdPer1M: 8.0,
    outputUsdPer1M: 40.0,
  },
  "gpt-6.1-terra": {
    id: "gpt-6.1-terra",
    displayName: "GPT-6.1 Terra",
    provider: "openai",
    kind: "llm",
    inputUsdPer1M: 1.0,
    outputUsdPer1M: 5.0,
  },
  "gpt-6-luna": {
    id: "gpt-6-luna",
    displayName: "GPT-6 Luna",
    provider: "openai",
    kind: "llm",
    inputUsdPer1M: 0.1,
    outputUsdPer1M: 0.5,
  },

  // OpenAI Audio
  "gpt-4o-mini-tts": {
    id: "gpt-4o-mini-tts",
    displayName: "GPT Mini TTS",
    provider: "openai",
    kind: "tts",
    inputUsdPer1M: 0.6,
    outputUsdPer1M: 12.0,
  },
  "tts-1-hd": {
    id: "tts-1-hd",
    displayName: "TTS-1 HD",
    provider: "openai",
    kind: "tts",
    usdPer1kChars: 0.03,
  },
  "gpt-transcribe": {
    id: "gpt-transcribe",
    displayName: "GPT Transcribe",
    provider: "openai",
    kind: "transcribe",
    usdPerMinute: 0.0045,
  },
  "whisper-1": {
    id: "whisper-1",
    displayName: "Whisper v1",
    provider: "openai",
    kind: "transcribe",
    usdPerMinute: 0.006,
  },

  // Anthropic
  "claude-sonnet-5-5": {
    id: "claude-sonnet-5-5",
    displayName: "Claude Sonnet 5.5",
    provider: "anthropic",
    kind: "llm",
    inputUsdPer1M: 2.0,
    outputUsdPer1M: 10.0,
  },
  "claude-opus-5-5": {
    id: "claude-opus-5-5",
    displayName: "Claude Opus 5.5",
    provider: "anthropic",
    kind: "llm",
    inputUsdPer1M: 4.0,
    outputUsdPer1M: 20.0,
  },
  "claude-haiku-5-5": {
    id: "claude-haiku-5-5",
    displayName: "Claude Haiku 5.5",
    provider: "anthropic",
    kind: "llm",
    inputUsdPer1M: 0.1,
    outputUsdPer1M: 0.5,
  },
  "claude-sonnet-4-6": {
    id: "claude-sonnet-4-6",
    displayName: "Claude Sonnet 4.6",
    provider: "anthropic",
    kind: "llm",
    inputUsdPer1M: 3.0,
    outputUsdPer1M: 15.0,
  },

  // ElevenLabs
  eleven_v4: {
    id: "eleven_v4",
    displayName: "Eleven v4",
    provider: "elevenlabs",
    kind: "tts",
    creditsPerChar: 1.0,
    usdPer1kChars: 0.08,
  },
  eleven_v4_turbo: {
    id: "eleven_v4_turbo",
    displayName: "Eleven v4 Turbo",
    provider: "elevenlabs",
    kind: "tts",
    creditsPerChar: 0.5,
    usdPer1kChars: 0.04,
  },
  eleven_v3: {
    id: "eleven_v3",
    displayName: "Eleven v3",
    provider: "elevenlabs",
    kind: "tts",
    creditsPerChar: 1.0,
    usdPer1kChars: 0.08,
  },
  eleven_flash_v2_5: {
    id: "eleven_flash_v2_5",
    displayName: "Eleven Flash v2.5",
    provider: "elevenlabs",
    kind: "tts",
    creditsPerChar: 0.5,
    usdPer1kChars: 0.04,
  },
  eleven_turbo_v2_5: {
    id: "eleven_turbo_v2_5",
    displayName: "Eleven Turbo v2.5",
    provider: "elevenlabs",
    kind: "tts",
    creditsPerChar: 0.5,
    usdPer1kChars: 0.04,
  },
  eleven_multilingual_v2: {
    id: "eleven_multilingual_v2",
    displayName: "Multilingual v2",
    provider: "elevenlabs",
    kind: "tts",
    creditsPerChar: 1.0,
    usdPer1kChars: 0.08,
  },

  // OpenRouter / Groq
  "anthropic/claude-sonnet-5.5": {
    id: "anthropic/claude-sonnet-5.5",
    displayName: "Claude Sonnet 5.5",
    provider: "openrouter",
    kind: "llm",
    inputUsdPer1M: 2.0,
    outputUsdPer1M: 10.0,
  },
  "openai/gpt-6.2-sol": {
    id: "openai/gpt-6.2-sol",
    displayName: "GPT-6.2 Sol",
    provider: "openrouter",
    kind: "llm",
    inputUsdPer1M: 2.0,
    outputUsdPer1M: 10.0,
  },
  "google/gemini-4-hydrogen": {
    id: "google/gemini-4-hydrogen",
    displayName: "Gemini 4 Hydrogen",
    provider: "openrouter",
    kind: "llm",
    inputUsdPer1M: 1.5,
    outputUsdPer1M: 7.5,
  },
  "deepseek/deepseek-v4.1-flash": {
    id: "deepseek/deepseek-v4.1-flash",
    displayName: "DeepSeek V4.1 Flash",
    provider: "openrouter",
    kind: "llm",
    inputUsdPer1M: 0.14,
    outputUsdPer1M: 0.28,
  },
  "qwen/qwen3.8-27b": {
    id: "qwen/qwen3.8-27b",
    displayName: "Qwen 3.8 27B",
    provider: "openrouter",
    kind: "llm",
    inputUsdPer1M: 0.12,
    outputUsdPer1M: 0.36,
  },
  "openai/gpt-oss-120b": {
    id: "openai/gpt-oss-120b",
    displayName: "GPT-OSS 120B",
    provider: "groq",
    kind: "llm",
    inputUsdPer1M: 0.33,
    outputUsdPer1M: 0.71,
  },
  "openai/gpt-oss-20b": {
    id: "openai/gpt-oss-20b",
    displayName: "GPT-OSS 20B",
    provider: "groq",
    kind: "llm",
    inputUsdPer1M: 0.17,
    outputUsdPer1M: 0.36,
  },
};

export function getModelPricing(modelId: string, baseUrl?: string): ModelPricingInfo {
  const cleanId = modelId.trim();
  const cleanUrl = baseUrl?.trim() ?? "";

  if (cleanUrl && isLocalEndpoint(cleanUrl)) {
    const known = MODEL_PRICING_CATALOG[cleanId];
    return {
      id: cleanId || "local-model",
      displayName: known?.displayName ?? (cleanId || "Local Model"),
      provider: "local",
      kind: "llm",
      inputUsdPer1M: 0,
      outputUsdPer1M: 0,
      isLocalFree: true,
    };
  }

  if (
    cleanId.toLowerCase() === "qwen/qwen3.8-27b" &&
    cleanUrl.toLowerCase().includes("groq.com")
  ) {
    return {
      ...MODEL_PRICING_CATALOG["qwen/qwen3.8-27b"],
      provider: "groq",
      inputUsdPer1M: 0.8,
      outputUsdPer1M: 4.0,
    };
  }

  const direct = MODEL_PRICING_CATALOG[cleanId];
  if (direct) {
    return { ...direct };
  }

  const lowerId = cleanId.toLowerCase();
  for (const [key, entry] of Object.entries(MODEL_PRICING_CATALOG)) {
    if (key.toLowerCase() === lowerId) {
      return { ...entry };
    }
  }

  return {
    id: cleanId || "custom-model",
    displayName: cleanId || "Custom Model",
    provider: "custom",
    kind: "llm",
    inputUsdPer1M: 1.0,
    outputUsdPer1M: 4.0,
    isFallbackEstimate: true,
  };
}

function formatRatePer1M(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

export function formatModelOptionLabel(
  modelId: string,
  lang: "en" | "id",
  baseUrl?: string
): string {
  const pricing = getModelPricing(modelId, baseUrl);

  if (pricing.isLocalFree) {
    return lang === "id"
      ? `${pricing.displayName} — Lokal (Rp 0)`
      : `${pricing.displayName} — Local ($0)`;
  }

  if (pricing.creditsPerChar !== undefined) {
    const crStr = pricing.creditsPerChar === 1 ? "1" : String(pricing.creditsPerChar);
    const usdStr =
      pricing.usdPer1kChars !== undefined
        ? ` (~$${pricing.usdPer1kChars.toFixed(2)}/1K)`
        : "";
    return lang === "id"
      ? `${pricing.displayName} — ${crStr} kr/kar${usdStr}`
      : `${pricing.displayName} — ${crStr} cr/char${usdStr}`;
  }

  if (pricing.usdPerMinute !== undefined) {
    const unit = lang === "id" ? "mnt" : "min";
    return `${pricing.displayName} — $${pricing.usdPerMinute.toFixed(4)}/${unit}`;
  }

  if (pricing.usdPer1kChars !== undefined) {
    const unit = lang === "id" ? "1K kar" : "1K chars";
    return `${pricing.displayName} — $${pricing.usdPer1kChars.toFixed(3)}/${unit}`;
  }

  if (
    pricing.kind === "tts" &&
    pricing.inputUsdPer1M !== undefined &&
    pricing.outputUsdPer1M !== undefined
  ) {
    const rateSummary = `${formatRatePer1M(pricing.inputUsdPer1M)} in · ${formatRatePer1M(pricing.outputUsdPer1M)} audio/1M`;
    if (pricing.freeTierAvailable) {
      return lang === "id"
        ? `${pricing.displayName} — Gratis / ${rateSummary}`
        : `${pricing.displayName} — Free tier / ${rateSummary}`;
    }
    return `${pricing.displayName} — ${rateSummary}`;
  }

  const inStr = formatRatePer1M(pricing.inputUsdPer1M ?? 0);
  const outStr = formatRatePer1M(pricing.outputUsdPer1M ?? 0);

  if (pricing.freeTierAvailable) {
    return lang === "id"
      ? `${pricing.displayName} — Gratis (${inStr}/${outStr} per 1M)`
      : `${pricing.displayName} — Free tier (${inStr}/${outStr} per 1M)`;
  }

  if (pricing.isFallbackEstimate) {
    return `${pricing.displayName} — Est. ~${inStr}/${outStr} per 1M`;
  }

  return `${pricing.displayName} — ${inStr}/${outStr} per 1M`;
}

export function formatUsdEstimate(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) {
    return "$0.00";
  }
  if (usd < 0.0001) {
    return "<$0.0001";
  }
  if (usd < 0.01) {
    return `$${usd.toFixed(4)}`;
  }
  if (usd < 1) {
    return `$${usd.toFixed(3)}`;
  }
  return `$${usd.toFixed(2)}`;
}

export function formatIdrEstimate(idr: number): string {
  const rounded = Math.round(idr);
  if (!Number.isFinite(rounded) || rounded <= 0) {
    return "Rp 0";
  }
  return `Rp ${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export type CostEstimateCreativeProvider =
  | "offline"
  | "gemini"
  | "openai"
  | "anthropic"
  | "openrouter";

export type CostEstimateVoiceProvider =
  | "demo"
  | "gemini"
  | "elevenlabs"
  | "openai"
  | "upload";

export interface CostEstimateTextSegment {
  spokenText: string;
  normalizedSpokenText?: string;
}

export interface StudioAiCostEstimateInput {
  activeCreativeProvider: CostEstimateCreativeProvider;
  activeVoiceProvider: CostEstimateVoiceProvider;
  visionProvider?: VisionProviderId | null;

  geminiCreativeModel?: string;
  geminiTtsModel?: string;
  openaiCreativeModel?: string;
  anthropicCreativeModel?: string;
  openrouterBaseUrl?: string;
  openrouterModel?: string;
  visionModel?: string;
  elevenlabsModel?: string;
  openaiTtsModel?: string;
  openaiTranscribeModel?: string;

  enableWhisperAlignment?: boolean;
  hasOpenAiKey?: boolean;

  assetsCount: number;
  propertySpecChars?: number;
  briefChars?: number;
  enableAbHooks?: boolean;
  scenes?: readonly CostEstimateTextSegment[];
  hookVariants?: readonly CostEstimateTextSegment[];

  usdToIdrRate?: number;
}

export interface VisionCostEstimate {
  provider: VisionProviderId | null;
  clipCount: number;
  usedModel: string;
  displayName: string;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
  estimatedIdr: number;
  freeTierEligible: boolean;
  isLocalFree: boolean;
  isFallbackEstimate: boolean;
}

export interface CreativeCostEstimate {
  provider: CostEstimateCreativeProvider;
  isOffline: boolean;
  usedModel: string;
  displayName: string;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
  estimatedIdr: number;
  freeTierEligible: boolean;
  isLocalFree: boolean;
  isFallbackEstimate: boolean;
}

export interface VoiceCostEstimate {
  provider: CostEstimateVoiceProvider;
  isOffline: boolean;
  usedModel: string;
  displayName: string;
  spokenChars: number;
  wordCount: number;
  estimatedMinutes: number;
  inputTokens: number;
  audioOutputTokens: number;
  elevenLabsCredits: number;
  ttsUsd: number;
  alignmentUsd: number;
  alignmentModel?: string;
  estimatedUsd: number;
  estimatedIdr: number;
  freeTierEligible: boolean;
  isLocalFree: boolean;
  isFallbackEstimate: boolean;
}

export interface StudioAiCostTotals {
  reelUsd: number;
  reelIdr: number;
  fullWithVisionUsd: number;
  fullWithVisionIdr: number;
  elevenLabsCredits: number;
}

export interface StudioAiCostEstimate {
  usdToIdrRate: number;
  vision: VisionCostEstimate;
  creative: CreativeCostEstimate;
  voice: VoiceCostEstimate;
  totals: StudioAiCostTotals;
}

function collectSpokenMetrics(
  scenes: readonly CostEstimateTextSegment[] = [],
  hookVariants: readonly CostEstimateTextSegment[] = [],
  enableAbHooks = false
): { spokenChars: number; wordCount: number; estimatedMinutes: number } {
  const parts: string[] = [];
  const seenLower = new Set<string>();

  for (const scene of scenes) {
    const clean = stripVocalActingCues(scene.normalizedSpokenText || scene.spokenText);
    if (clean.length > 0) {
      parts.push(clean);
      seenLower.add(clean.toLowerCase());
    }
  }

  if (enableAbHooks) {
    for (const hook of hookVariants) {
      const clean = stripVocalActingCues(hook.normalizedSpokenText || hook.spokenText);
      const lower = clean.toLowerCase();
      if (clean.length > 0 && !seenLower.has(lower)) {
        parts.push(clean);
        seenLower.add(lower);
      }
    }
  }

  const combined = parts.join(" ").trim();
  const spokenChars = combined.length;
  const wordCount = spokenChars > 0 ? combined.split(/\s+/).filter(Boolean).length : 0;
  const estimatedMinutes = spokenChars > 0 ? Math.max(0.15, wordCount / 142) : 0;

  return { spokenChars, wordCount, estimatedMinutes };
}

function resolveVisionModel(input: StudioAiCostEstimateInput, provider: VisionProviderId): string {
  if (input.visionModel?.trim()) {
    return input.visionModel.trim();
  }
  switch (provider) {
    case "gemini":
      return input.geminiCreativeModel?.trim() || defaultVisionModelForProvider("gemini");
    case "openai":
      return defaultVisionModelForProvider("openai");
    case "anthropic":
      return input.anthropicCreativeModel?.trim() || defaultVisionModelForProvider("anthropic");
    case "openrouter":
      return input.openrouterModel?.trim() || defaultVisionModelForProvider("openrouter");
  }
}

function resolveCreativeModel(
  input: StudioAiCostEstimateInput
): { model: string; baseUrl?: string } {
  switch (input.activeCreativeProvider) {
    case "gemini":
      return {
        model: input.geminiCreativeModel?.trim() || GEMINI_CREATIVE_PRIMARY,
      };
    case "openai":
      return {
        model: input.openaiCreativeModel?.trim() || OPENAI_CREATIVE_MODELS[0],
      };
    case "anthropic":
      return {
        model: input.anthropicCreativeModel?.trim() || ANTHROPIC_CREATIVE_MODELS[0],
      };
    case "openrouter":
      return {
        model: input.openrouterModel?.trim() || CUSTOM_ENDPOINT_PRESETS[0].defaultModel,
        baseUrl: input.openrouterBaseUrl,
      };
    case "offline":
      return { model: "offline-deterministic" };
  }
}

function safeNonNegativeNumber(value: number | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

export function estimateStudioAiRunCost(
  input: StudioAiCostEstimateInput
): StudioAiCostEstimate {
  const usdToIdrRate =
    typeof input.usdToIdrRate === "number" &&
    Number.isFinite(input.usdToIdrRate) &&
    input.usdToIdrRate > 0
      ? input.usdToIdrRate
      : DEFAULT_USD_TO_IDR;

  const assetsCount = Math.floor(safeNonNegativeNumber(input.assetsCount, 0));

  // 1. Vision
  const clipCount = Math.min(assetsCount, 12);
  let vision: VisionCostEstimate;
  if (!input.visionProvider || clipCount === 0) {
    vision = {
      provider: input.visionProvider ?? null,
      clipCount,
      usedModel: "",
      displayName: "Off",
      inputTokens: 0,
      outputTokens: 0,
      estimatedUsd: 0,
      estimatedIdr: 0,
      freeTierEligible: false,
      isLocalFree: false,
      isFallbackEstimate: false,
    };
  } else {
    const usedModel = resolveVisionModel(input, input.visionProvider);
    const baseUrl =
      input.visionProvider === "openrouter" ? input.openrouterBaseUrl : undefined;
    const pricing = getModelPricing(usedModel, baseUrl);
    const inputTokens = 350 + 320 * clipCount;
    const outputTokens = 95 * clipCount;
    const estimatedUsd = pricing.isLocalFree
      ? 0
      : (inputTokens / 1_000_000) * (pricing.inputUsdPer1M ?? 0) +
        (outputTokens / 1_000_000) * (pricing.outputUsdPer1M ?? 0);

    vision = {
      provider: input.visionProvider,
      clipCount,
      usedModel,
      displayName: pricing.displayName,
      inputTokens,
      outputTokens,
      estimatedUsd,
      estimatedIdr: Math.round(estimatedUsd * usdToIdrRate),
      freeTierEligible: Boolean(pricing.freeTierAvailable),
      isLocalFree: Boolean(pricing.isLocalFree),
      isFallbackEstimate: Boolean(pricing.isFallbackEstimate),
    };
  }

  // 2. Creative Director
  let creative: CreativeCostEstimate;
  if (input.activeCreativeProvider === "offline") {
    creative = {
      provider: "offline",
      isOffline: true,
      usedModel: "offline-deterministic",
      displayName: "Offline Template",
      inputTokens: 0,
      outputTokens: 0,
      estimatedUsd: 0,
      estimatedIdr: 0,
      freeTierEligible: false,
      isLocalFree: false,
      isFallbackEstimate: false,
    };
  } else {
    const { model: usedModel, baseUrl } = resolveCreativeModel(input);
    const pricing = getModelPricing(usedModel, baseUrl);
    const propertySpecChars = safeNonNegativeNumber(input.propertySpecChars, 0);
    const briefChars = safeNonNegativeNumber(input.briefChars, 0);
    const inputTokens =
      950 + Math.ceil((propertySpecChars + briefChars) / 3.8) + assetsCount * 35;
    const outputTokens = input.enableAbHooks ? 1350 : 950;
    const estimatedUsd = pricing.isLocalFree
      ? 0
      : (inputTokens / 1_000_000) * (pricing.inputUsdPer1M ?? 0) +
        (outputTokens / 1_000_000) * (pricing.outputUsdPer1M ?? 0);

    creative = {
      provider: input.activeCreativeProvider,
      isOffline: false,
      usedModel,
      displayName: pricing.displayName,
      inputTokens,
      outputTokens,
      estimatedUsd,
      estimatedIdr: Math.round(estimatedUsd * usdToIdrRate),
      freeTierEligible: Boolean(pricing.freeTierAvailable),
      isLocalFree: Boolean(pricing.isLocalFree),
      isFallbackEstimate: Boolean(pricing.isFallbackEstimate),
    };
  }

  // 3. Voice + Optional Transcription Alignment
  const { spokenChars, wordCount, estimatedMinutes } = collectSpokenMetrics(
    input.scenes,
    input.hookVariants,
    Boolean(input.enableAbHooks)
  );

  let voiceUsedModel = "";
  let voiceDisplayName = "";
  let voiceInputTokens = 0;
  let voiceAudioOutputTokens = 0;
  let elevenLabsCredits = 0;
  let ttsUsd = 0;
  let voiceFreeTierEligible = false;
  let voiceIsLocalFree = false;
  let voiceIsFallbackEstimate = false;
  let voiceIsOffline = false;

  switch (input.activeVoiceProvider) {
    case "demo": {
      voiceIsOffline = true;
      voiceUsedModel = "demo-synth-tts";
      voiceDisplayName = "Demo Synth";
      ttsUsd = 0;
      elevenLabsCredits = 0;
      break;
    }
    case "elevenlabs": {
      voiceUsedModel = input.elevenlabsModel?.trim() || ELEVENLABS_MODELS[0];
      const pricing = getModelPricing(voiceUsedModel);
      const isKnownTts = !pricing.isFallbackEstimate && pricing.kind === "tts";
      const creditsPerChar = isKnownTts ? (pricing.creditsPerChar ?? 1.0) : 1.0;
      const usdPer1kChars = isKnownTts ? (pricing.usdPer1kChars ?? 0.08) : 0.08;
      voiceDisplayName = pricing.displayName;
      elevenLabsCredits = Math.ceil(spokenChars * creditsPerChar);
      ttsUsd = (spokenChars / 1000) * usdPer1kChars;
      voiceFreeTierEligible = false;
      voiceIsFallbackEstimate = !isKnownTts;
      break;
    }
    case "gemini": {
      voiceUsedModel = input.geminiTtsModel?.trim() || GEMINI_TTS_PRIMARY;
      const pricing = getModelPricing(voiceUsedModel);
      const isKnownTts = !pricing.isFallbackEstimate && pricing.kind === "tts";
      voiceDisplayName = pricing.displayName;
      voiceInputTokens = spokenChars > 0 ? Math.ceil(spokenChars / 4) + 80 : 0;
      voiceAudioOutputTokens = spokenChars > 0 ? Math.ceil(estimatedMinutes * 1500) : 0;
      const inRate = isKnownTts ? (pricing.inputUsdPer1M ?? 0.5) : 0.5;
      const outRate = isKnownTts ? (pricing.outputUsdPer1M ?? 9.0) : 9.0;
      ttsUsd =
        (voiceInputTokens / 1_000_000) * inRate +
        (voiceAudioOutputTokens / 1_000_000) * outRate;
      voiceFreeTierEligible = isKnownTts && Boolean(pricing.freeTierAvailable);
      voiceIsFallbackEstimate = !isKnownTts;
      break;
    }
    case "openai": {
      voiceUsedModel = input.openaiTtsModel?.trim() || OPENAI_TTS_MODELS[0];
      const pricing = getModelPricing(voiceUsedModel);
      const isKnownTts = !pricing.isFallbackEstimate && pricing.kind === "tts";
      voiceDisplayName = pricing.displayName;
      if (
        /^tts-1(?:-hd)?$/i.test(voiceUsedModel) ||
        (isKnownTts && pricing.usdPer1kChars !== undefined)
      ) {
        const ratePer1k = isKnownTts
          ? (pricing.usdPer1kChars ?? 0.03)
          : voiceUsedModel.toLowerCase() === "tts-1"
            ? 0.015
            : 0.03;
        ttsUsd = (spokenChars / 1000) * ratePer1k;
      } else {
        voiceInputTokens = spokenChars > 0 ? Math.ceil(spokenChars / 4) + 60 : 0;
        voiceAudioOutputTokens = spokenChars > 0 ? Math.ceil(estimatedMinutes * 1250) : 0;
        const inRate = isKnownTts ? (pricing.inputUsdPer1M ?? 0.6) : 0.6;
        const outRate = isKnownTts ? (pricing.outputUsdPer1M ?? 12.0) : 12.0;
        ttsUsd =
          (voiceInputTokens / 1_000_000) * inRate +
          (voiceAudioOutputTokens / 1_000_000) * outRate;
      }
      voiceFreeTierEligible = false;
      voiceIsFallbackEstimate = !isKnownTts;
      break;
    }
    case "upload": {
      voiceUsedModel = "user-upload";
      voiceDisplayName = "Uploaded Voice";
      ttsUsd = 0;
      voiceIsOffline = true;
      break;
    }
  }

  let alignmentUsd = 0;
  let alignmentModel: string | undefined;
  const shouldEstimateAlignment =
    (input.activeVoiceProvider === "openai" || input.activeVoiceProvider === "upload") &&
    Boolean(input.enableWhisperAlignment) &&
    Boolean(input.hasOpenAiKey) &&
    estimatedMinutes > 0;

  if (shouldEstimateAlignment) {
    alignmentModel = input.openaiTranscribeModel?.trim() || OPENAI_TRANSCRIBE_MODELS[0];
    const alignPricing = getModelPricing(alignmentModel);
    const ratePerMinute =
      alignPricing.usdPerMinute ?? (alignmentModel === "whisper-1" ? 0.006 : 0.0045);
    alignmentUsd = estimatedMinutes * ratePerMinute;
    if (input.activeVoiceProvider === "upload") {
      voiceIsOffline = false;
    }
  }

  const voiceEstimatedUsd = safeNonNegativeNumber(ttsUsd + alignmentUsd, 0);
  const voice: VoiceCostEstimate = {
    provider: input.activeVoiceProvider,
    isOffline: voiceIsOffline,
    usedModel: voiceUsedModel,
    displayName: voiceDisplayName,
    spokenChars,
    wordCount,
    estimatedMinutes,
    inputTokens: voiceInputTokens,
    audioOutputTokens: voiceAudioOutputTokens,
    elevenLabsCredits,
    ttsUsd,
    alignmentUsd,
    ...(alignmentModel ? { alignmentModel } : {}),
    estimatedUsd: voiceEstimatedUsd,
    estimatedIdr: Math.round(voiceEstimatedUsd * usdToIdrRate),
    freeTierEligible: voiceFreeTierEligible,
    isLocalFree: voiceIsLocalFree,
    isFallbackEstimate: voiceIsFallbackEstimate,
  };

  // 4. Totals
  const reelUsd = safeNonNegativeNumber(creative.estimatedUsd + voice.estimatedUsd, 0);
  const reelIdr = Math.round(reelUsd * usdToIdrRate);
  const fullWithVisionUsd = safeNonNegativeNumber(vision.estimatedUsd + reelUsd, 0);
  const fullWithVisionIdr = Math.round(fullWithVisionUsd * usdToIdrRate);

  return {
    usdToIdrRate,
    vision,
    creative,
    voice,
    totals: {
      reelUsd,
      reelIdr,
      fullWithVisionUsd,
      fullWithVisionIdr,
      elevenLabsCredits: voice.elevenLabsCredits,
    },
  };
}
