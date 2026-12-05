import {
  CreativePlanResultSchema,
  VoiceSynthesisResultSchema,
  type CaptionCue,
  type CreativePlanResult,
  type HookVariant,
  type HookVariantTimingsMap,
  type IntakeWarning,
  type LocaleId,
  type Scene,
  type SceneTiming,
  type VoiceSynthesisResult,
  type WordTimestamp,
} from "@revs/shared-types";
import { computeTtsCacheKey, stripVocalActingCues } from "./audio-aligner.ts";
import { base64ToBytes, bytesToBase64 } from "./binary-utils.ts";
import {
  DirectorHallucinationError,
  buildCompactDirectorPrompt,
  normalizeDirectorResult,
  parseJsonFromLlmResponseText,
  validateDirectorOutputAgainstSpec,
  type CreativeDirectorRequest,
} from "./gemini-director.ts";
import {
  finalizeVoiceSynthesisFromWav,
  prepareSingleShotTtsPrompt,
  type TtsSynthesisRequest,
} from "./gemini-tts.ts";
import {
  DEFAULT_AI_TIMEOUT_MS,
  DEFAULT_VERIFY_TIMEOUT_MS,
  fetchWithTimeout,
  supportsTemperatureParam,
} from "./http-utils.ts";
import {
  STANDARD_WAV_SAMPLE_RATE,
  decodeWavPcm16,
  isWavBuffer,
  normalizeRawPcm16BufferToWav,
  normalizeWavToStandard48kMono,
  sliceWavSegment,
} from "./wav-utils.ts";

export { parseJsonFromLlmResponseText };

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

export type ByokProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "elevenlabs"
  | "openrouter";

export const OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1" as const;
export const OPENROUTER_DEFAULT_BASE_URL = "https://openrouter.ai/api/v1" as const;
export const ANTHROPIC_DEFAULT_BASE_URL = "https://api.anthropic.com/v1" as const;
export const ELEVENLABS_DEFAULT_BASE_URL = "https://api.elevenlabs.io/v1" as const;
export const GEMINI_DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta" as const;

export const OPENAI_CREATIVE_MODELS = [
  "gpt-6.2-sol",
  "gpt-6.2-astra",
  "gpt-6.1-terra",
  "gpt-6-luna",
] as const;
export type OpenAiCreativeModelId = (typeof OPENAI_CREATIVE_MODELS)[number];

export const ANTHROPIC_CREATIVE_MODELS = [
  "claude-sonnet-5-5",
  "claude-opus-5-5",
  "claude-haiku-5-5",
  "claude-sonnet-4-6",
] as const;
export type AnthropicCreativeModelId = (typeof ANTHROPIC_CREATIVE_MODELS)[number];

export const ELEVENLABS_MODELS = [
  "eleven_v4",
  "eleven_v4_turbo",
  "eleven_v3",
  "eleven_flash_v2_5",
  "eleven_turbo_v2_5",
  "eleven_multilingual_v2",
] as const;
export type ElevenLabsModelId = (typeof ELEVENLABS_MODELS)[number];

export interface CustomEndpointPreset {
  id: "openrouter" | "groq" | "ollama";
  label: string;
  url: string;
  defaultModel: string;
  suggestedModels: readonly string[];
}

export const CUSTOM_ENDPOINT_PRESETS: readonly CustomEndpointPreset[] = [
  {
    id: "openrouter",
    label: "OpenRouter",
    url: "https://openrouter.ai/api/v1",
    defaultModel: "anthropic/claude-sonnet-5.5",
    suggestedModels: [
      "anthropic/claude-sonnet-5.5",
      "openai/gpt-6.2-sol",
      "google/gemini-4-hydrogen",
      "deepseek/deepseek-v4.1-flash",
      "qwen/qwen3.8-27b",
    ],
  },
  {
    id: "groq",
    label: "Groq",
    url: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-120b",
    suggestedModels: [
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
      "qwen/qwen3.8-27b",
    ],
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    url: "http://localhost:11434/v1",
    defaultModel: "qwen3:14b",
    suggestedModels: ["qwen3:14b", "qwen3:32b", "gemma3:27b"],
  },
] as const;

export interface ElevenLabsVoiceOption {
  voiceId: string;
  name: string;
  category: string;
  previewUrl?: string;
  labels?: Record<string, string>;
}

export const ELEVENLABS_CURATED_VOICES: readonly ElevenLabsVoiceOption[] = [
  {
    voiceId: "21m00Tcm4TlvDq8ikWAM",
    name: "Rachel",
    category: "premade",
    labels: { accent: "american", gender: "female", description: "calm" },
  },
  {
    voiceId: "pNInz6obpgDQGcFmaJgB",
    name: "Adam",
    category: "premade",
    labels: { accent: "american", gender: "male", description: "deep" },
  },
  {
    voiceId: "EXAVITQu4vr4xnSDxMaL",
    name: "Bella",
    category: "premade",
    labels: { accent: "american", gender: "female", description: "warm" },
  },
  {
    voiceId: "ErXwobaYiN019PkySvjV",
    name: "Antoni",
    category: "premade",
    labels: { accent: "american", gender: "male", description: "well-rounded" },
  },
  {
    voiceId: "TxGEqnHWrfWFTfGW9XjX",
    name: "Josh",
    category: "premade",
    labels: { accent: "american", gender: "male", description: "young" },
  },
] as const;

export const OPENAI_TTS_MODELS = ["gpt-4o-mini-tts", "tts-1-hd"] as const;
export type OpenAiTtsModelId = (typeof OPENAI_TTS_MODELS)[number];

export const OPENAI_TRANSCRIBE_MODELS = ["gpt-transcribe", "whisper-1"] as const;
export type OpenAiTranscribeModelId = (typeof OPENAI_TRANSCRIBE_MODELS)[number];

export const OPENAI_TTS_VOICES = [
  "marin",
  "cedar",
  "nova",
  "alloy",
  "onyx",
  "shimmer",
] as const;
export type OpenAiTtsVoiceId = (typeof OPENAI_TTS_VOICES)[number];

export function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function resolveFetch(fetchFn?: FetchLike): FetchLike {
  if (fetchFn) return fetchFn;
  if (typeof globalThis.fetch === "function") {
    return globalThis.fetch.bind(globalThis);
  }
  throw new Error("No fetch implementation available in this environment.");
}

function resolveReferer(siteUrl?: string): string {
  if (siteUrl && siteUrl.trim().length > 0) {
    return siteUrl.trim();
  }
  const loc = (globalThis as { location?: { origin?: string } }).location;
  if (loc?.origin && /^https?:\/\//i.test(loc.origin)) {
    return loc.origin;
  }
  return "https://github.com/alyazlfkr/openhouse-studio";
}

function normalizeCreativePlanPayload(
  raw: unknown,
  req: CreativeDirectorRequest,
  usedModel: string
): CreativePlanResult {
  const plan = normalizeDirectorResult(raw, req, usedModel);
  const validation = validateDirectorOutputAgainstSpec(plan, req.propertySpec);
  if (!validation.valid) {
    throw new DirectorHallucinationError(validation.violations);
  }
  return plan;
}

async function runOfflineFallback(
  offlineFallback: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>,
  req: CreativeDirectorRequest,
  reason: string
): Promise<CreativePlanResult> {
  const fallbackPlan = await offlineFallback(req);
  const validated = CreativePlanResultSchema.parse(fallbackPlan);
  const warning: IntakeWarning = {
    code: "OFFLINE_DIRECTOR_FALLBACK",
    severity: "warning",
    message: reason,
  };
  return {
    ...validated,
    warnings: [...validated.warnings, warning],
  };
}

async function readErrorSnippet(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return `HTTP ${response.status}`;
    try {
      const parsed = JSON.parse(text) as {
        error?: { message?: string } | string;
        detail?: { message?: string } | string;
        message?: string;
      };
      if (typeof parsed.error === "string") return parsed.error;
      if (parsed.error && typeof parsed.error.message === "string") {
        return parsed.error.message;
      }
      if (typeof parsed.detail === "string") return parsed.detail;
      if (parsed.detail && typeof parsed.detail.message === "string") {
        return parsed.detail.message;
      }
      if (typeof parsed.message === "string") return parsed.message;
    } catch {
      // fall back to plain snippet
    }
    return text.slice(0, 240);
  } catch {
    return `HTTP ${response.status}`;
  }
}

export function isLocalEndpoint(baseUrl: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(baseUrl);
}

// ---------------------------------------------------------------------------
// 1. OpenAI & OpenRouter / Custom OpenAI-Compatible Creative Director
// ---------------------------------------------------------------------------

export interface OpenAiCompatibleCreativeDirectorOptions {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  siteUrl?: string;
  appTitle?: string;
  fetchFn?: FetchLike;
  offlineFallback?: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>;
}

export class OpenAiCompatibleCreativeDirectorAdapter {
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly siteUrl?: string;
  private readonly appTitle: string;
  private readonly fetchFn?: FetchLike;
  private readonly offlineFallback?: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>;

  constructor(options?: OpenAiCompatibleCreativeDirectorOptions) {
    this.apiKey = options?.apiKey;
    this.baseUrl = stripTrailingSlash(options?.baseUrl || OPENAI_DEFAULT_BASE_URL);
    this.model = options?.model?.trim() || OPENAI_CREATIVE_MODELS[0];
    this.siteUrl = options?.siteUrl;
    this.appTitle = options?.appTitle?.trim() || "OpenHouse Studio";
    this.fetchFn = options?.fetchFn;
    this.offlineFallback = options?.offlineFallback;
  }

  async generateCreativePlan(req: CreativeDirectorRequest): Promise<CreativePlanResult> {
    const key = this.apiKey?.trim() ?? "";
    if (!key && !isLocalEndpoint(this.baseUrl)) {
      if (this.offlineFallback) {
        return runOfflineFallback(
          this.offlineFallback,
          req,
          "No OpenAI-compatible API key configured; generated plan using offline deterministic fallback."
        );
      }
      throw new Error(
        "API key is required for OpenAiCompatibleCreativeDirectorAdapter when no offlineFallback is configured."
      );
    }

    const fetchImpl = resolveFetch(this.fetchFn);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (key) {
      headers["Authorization"] = `Bearer ${key}`;
    }
    if (this.baseUrl.toLowerCase().includes("openrouter.ai")) {
      headers["HTTP-Referer"] = resolveReferer(this.siteUrl);
      headers["X-Title"] = this.appTitle;
    }

    const prompt = buildCompactDirectorPrompt(req);
    const isOpenRouterClaude =
      this.baseUrl.toLowerCase().includes("openrouter.ai") &&
      /(?:anthropic\/|claude)/i.test(this.model);
    const sendResponseFormat = !isOpenRouterClaude;
    const includeTemperature = supportsTemperatureParam(this.model);

    const buildRequestBody = (withResponseFormat: boolean): Record<string, unknown> => ({
      model: this.model,
      ...(includeTemperature ? { temperature: 0.4 } : {}),
      ...(withResponseFormat ? { response_format: { type: "json_object" } } : {}),
      messages: [
        {
          role: "system",
          content:
            "You are an elite vertical real-estate video Creative Director. Return ONLY a single valid JSON object with no markdown prose outside JSON.",
        },
        {
          role: "user",
          content: `${prompt}\n\nIMPORTANT: Return ONLY valid JSON matching the schema above.`,
        },
      ],
    });

    try {
      let response = await fetchWithTimeout(
        `${this.baseUrl}/chat/completions`,
        {
          method: "POST",
          headers,
          body: JSON.stringify(buildRequestBody(sendResponseFormat)),
        },
        DEFAULT_AI_TIMEOUT_MS,
        fetchImpl
      );

      if (!response.ok && response.status === 400 && sendResponseFormat) {
        const firstDetail = await readErrorSnippet(response);
        if (/response_format/i.test(firstDetail)) {
          response = await fetchWithTimeout(
            `${this.baseUrl}/chat/completions`,
            {
              method: "POST",
              headers,
              body: JSON.stringify(buildRequestBody(false)),
            },
            DEFAULT_AI_TIMEOUT_MS,
            fetchImpl
          );
        } else {
          if (this.offlineFallback) {
            return runOfflineFallback(
              this.offlineFallback,
              req,
              `OpenAI-compatible endpoint returned HTTP ${response.status}: ${firstDetail}`
            );
          }
          throw new Error(
            `OpenAI-compatible Creative Director failed (HTTP ${response.status}): ${firstDetail}`
          );
        }
      }

      if (!response.ok) {
        const detail = await readErrorSnippet(response);
        if (this.offlineFallback) {
          return runOfflineFallback(
            this.offlineFallback,
            req,
            `OpenAI-compatible endpoint returned HTTP ${response.status}: ${detail}`
          );
        }
        throw new Error(
          `OpenAI-compatible Creative Director failed (HTTP ${response.status}): ${detail}`
        );
      }

      const data = (await response.json()) as {
        model?: string;
        choices?: Array<{
          message?: {
            content?: string | Array<{ type?: string; text?: string }>;
          };
        }>;
      };

      const rawContent = data.choices?.[0]?.message?.content;
      const rawText =
        typeof rawContent === "string"
          ? rawContent
          : Array.isArray(rawContent)
            ? rawContent.map((part) => part.text ?? "").join("")
            : "";

      const parsed = parseJsonFromLlmResponseText(rawText);
      return normalizeCreativePlanPayload(parsed, req, data.model || this.model);
    } catch (err) {
      if (err instanceof DirectorHallucinationError) {
        throw err;
      }
      if (this.offlineFallback) {
        return runOfflineFallback(
          this.offlineFallback,
          req,
          `OpenAI-compatible Creative Director error (${this.baseUrl}): ${err instanceof Error ? err.message : String(err)}`
        );
      }
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Anthropic Claude Creative Director (Direct Browser CORS)
// ---------------------------------------------------------------------------

export interface AnthropicCreativeDirectorOptions {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  maxTokens?: number;
  fetchFn?: FetchLike;
  offlineFallback?: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>;
}

export class AnthropicCreativeDirectorAdapter {
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly maxTokens: number;
  private readonly fetchFn?: FetchLike;
  private readonly offlineFallback?: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>;

  constructor(options?: AnthropicCreativeDirectorOptions) {
    this.apiKey = options?.apiKey;
    this.baseUrl = stripTrailingSlash(options?.baseUrl || ANTHROPIC_DEFAULT_BASE_URL);
    this.model = options?.model?.trim() || ANTHROPIC_CREATIVE_MODELS[0];
    this.maxTokens = options?.maxTokens ?? 4096;
    this.fetchFn = options?.fetchFn;
    this.offlineFallback = options?.offlineFallback;
  }

  async generateCreativePlan(req: CreativeDirectorRequest): Promise<CreativePlanResult> {
    const key = this.apiKey?.trim() ?? "";
    if (!key) {
      if (this.offlineFallback) {
        return runOfflineFallback(
          this.offlineFallback,
          req,
          "No Anthropic API key configured; generated plan using offline deterministic fallback."
        );
      }
      throw new Error(
        "Anthropic API key is required for AnthropicCreativeDirectorAdapter when no offlineFallback is configured."
      );
    }

    const fetchImpl = resolveFetch(this.fetchFn);
    const prompt = buildCompactDirectorPrompt(req);
    const includeTemperature = supportsTemperatureParam(this.model);

    try {
      const response = await fetchWithTimeout(
        `${this.baseUrl}/messages`,
        {
          method: "POST",
          headers: {
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: this.model,
            max_tokens: this.maxTokens,
            ...(includeTemperature ? { temperature: 0.4 } : {}),
            system:
              "You are an elite vertical real-estate video Creative Director. Output ONLY raw valid JSON matching the requested schema with no surrounding prose.",
            messages: [
              {
                role: "user",
                content: prompt,
              },
            ],
          }),
        },
        DEFAULT_AI_TIMEOUT_MS,
        fetchImpl
      );

      if (!response.ok) {
        const detail = await readErrorSnippet(response);
        if (this.offlineFallback) {
          return runOfflineFallback(
            this.offlineFallback,
            req,
            `Anthropic API returned HTTP ${response.status}: ${detail}`
          );
        }
        throw new Error(`Anthropic Creative Director failed (HTTP ${response.status}): ${detail}`);
      }

      const data = (await response.json()) as {
        model?: string;
        content?: Array<{ type?: string; text?: string }>;
      };

      const rawText = (data.content ?? [])
        .filter((block) => block.type === "text" && typeof block.text === "string")
        .map((block) => block.text as string)
        .join("")
        .trim();

      const parsed = parseJsonFromLlmResponseText(rawText);
      return normalizeCreativePlanPayload(parsed, req, data.model || this.model);
    } catch (err) {
      if (err instanceof DirectorHallucinationError) {
        throw err;
      }
      if (this.offlineFallback) {
        return runOfflineFallback(
          this.offlineFallback,
          req,
          `Anthropic Creative Director error: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Exact Word Timestamp Alignment -> SceneTimings & CaptionCues
// ---------------------------------------------------------------------------

function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F]/g, "")
    .trim();
}

interface TextSegmentDescriptor {
  kind: "scene" | "hook";
  scene?: Scene;
  hook?: HookVariant;
  tokens: string[];
}

export interface MappedWordAlignmentResult {
  sceneTimings: SceneTiming[];
  captionCues: CaptionCue[];
  hookTimings: Map<HookVariant["id"], { startMs: number; endMs: number }>;
  masterEndMs: number;
}

export function mapWordTimestampsToScenes(params: {
  words: WordTimestamp[];
  scenes: Scene[];
  appendedHooks?: HookVariant[];
  totalDurationMs?: number;
  maxWordsPerCue?: number;
}): MappedWordAlignmentResult {
  const { words, scenes } = params;
  const appendedHooks = params.appendedHooks ?? [];
  const maxWordsPerCue = Math.max(1, params.maxWordsPerCue ?? 9);

  const segments: TextSegmentDescriptor[] = [
    ...scenes.map((scene) => {
      const clean = stripVocalActingCues(scene.normalizedSpokenText || scene.spokenText);
      const tokens = clean.split(/\s+/).filter(Boolean);
      return { kind: "scene" as const, scene, tokens };
    }),
    ...appendedHooks.map((hook) => {
      const clean = stripVocalActingCues(hook.normalizedSpokenText || hook.spokenText);
      const tokens = clean.split(/\s+/).filter(Boolean);
      return { kind: "hook" as const, hook, tokens };
    }),
  ];

  const lastWordEndMs = words.length > 0 ? words[words.length - 1].endMs : 0;
  const effectiveTotalMs = Math.max(
    Math.round(params.totalDurationMs ?? 0),
    lastWordEndMs
  );

  if (segments.length === 0) {
    return {
      sceneTimings: [],
      captionCues: [],
      hookTimings: new Map(),
      masterEndMs: effectiveTotalMs,
    };
  }

  // Partition `words` into one contiguous slice per segment
  const segmentWordSlices: WordTimestamp[][] = Array.from(
    { length: segments.length },
    () => []
  );

  if (words.length > 0) {
    if (segments.length === 1) {
      segmentWordSlices[0] = words;
    } else if (words.length >= segments.length) {
      const expectedCounts = segments.map((s) => Math.max(1, s.tokens.length));
      const totalExpected = expectedCounts.reduce((a, b) => a + b, 0);

      const boundaries: number[] = [0];
      let cumExpected = 0;

      for (let segIdx = 0; segIdx < segments.length - 1; segIdx++) {
        cumExpected += expectedCounts[segIdx];
        const prevStart = boundaries[segIdx];
        const remainingSegments = segments.length - 1 - segIdx;
        const minK = prevStart + 1;
        const maxK = words.length - remainingSegments;

        const scaledTarget = Math.round((cumExpected / totalExpected) * words.length);
        const clampedTarget = Math.max(minK, Math.min(maxK, scaledTarget));

        const currSegTokens = segments[segIdx].tokens;
        const nextSegTokens = segments[segIdx + 1].tokens;
        const currLastNorm =
          currSegTokens.length > 0
            ? normalizeToken(currSegTokens[currSegTokens.length - 1])
            : "";
        const nextFirstNorm =
          nextSegTokens.length > 0 ? normalizeToken(nextSegTokens[0]) : "";
        const nextSecondNorm =
          nextSegTokens.length > 1 ? normalizeToken(nextSegTokens[1]) : "";

        const searchRadius = Math.max(4, Math.ceil(expectedCounts[segIdx] * 0.6));
        const searchStart = Math.max(minK, clampedTarget - searchRadius);
        const searchEnd = Math.min(maxK, clampedTarget + searchRadius);

        let bestK = clampedTarget;
        let bestScore = -Infinity;

        for (let k = searchStart; k <= searchEnd; k++) {
          let score = -0.3 * Math.abs(k - clampedTarget);

          const prevWordNorm = normalizeToken(words[k - 1].word);
          const currWordNorm = normalizeToken(words[k].word);
          const nextWordNorm = k + 1 < words.length ? normalizeToken(words[k + 1].word) : "";

          if (currLastNorm && prevWordNorm === currLastNorm) score += 2.5;
          if (nextFirstNorm && currWordNorm === nextFirstNorm) score += 3.0;
          if (nextSecondNorm && nextWordNorm === nextSecondNorm) score += 1.5;

          const gapMs = words[k].startMs - words[k - 1].endMs;
          if (gapMs >= 180) score += 1.5;
          else if (gapMs >= 80) score += 0.5;

          if (score > bestScore) {
            bestScore = score;
            bestK = k;
          }
        }

        boundaries.push(bestK);
      }

      boundaries.push(words.length);

      for (let segIdx = 0; segIdx < segments.length; segIdx++) {
        segmentWordSlices[segIdx] = words.slice(
          boundaries[segIdx],
          boundaries[segIdx + 1]
        );
      }
    } else {
      // Fewer words than segments: assign words proportionally to earliest segments
      for (let i = 0; i < words.length; i++) {
        const segIdx = Math.min(
          segments.length - 1,
          Math.floor((i / words.length) * segments.length)
        );
        segmentWordSlices[segIdx].push(words[i]);
      }
    }
  }

  // Compute contiguous monotonic segment bounds
  const segBounds: Array<{ startMs: number; endMs: number }> = [];
  for (let i = 0; i < segments.length; i++) {
    const slice = segmentWordSlices[i];
    const prevEnd = i === 0 ? 0 : segBounds[i - 1].endMs;

    let endMs: number;
    if (i === segments.length - 1) {
      endMs = Math.max(prevEnd, effectiveTotalMs);
    } else {
      const nextSlice = segmentWordSlices[i + 1];
      const thisLastEnd =
        slice.length > 0 ? slice[slice.length - 1].endMs : prevEnd;
      const nextFirstStart =
        nextSlice.length > 0 ? nextSlice[0].startMs : undefined;

      if (nextFirstStart !== undefined && nextFirstStart >= thisLastEnd) {
        endMs = Math.max(prevEnd, Math.round((thisLastEnd + nextFirstStart) / 2));
      } else if (slice.length > 0) {
        endMs = Math.max(prevEnd, thisLastEnd);
      } else {
        const remaining = segments.length - i;
        endMs = Math.max(
          prevEnd,
          Math.round(prevEnd + Math.max(0, effectiveTotalMs - prevEnd) / remaining)
        );
      }
    }

    segBounds.push({ startMs: prevEnd, endMs });
  }

  const sceneTimings: SceneTiming[] = [];
  const captionCues: CaptionCue[] = [];
  const hookTimings = new Map<HookVariant["id"], { startMs: number; endMs: number }>();

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const bound = segBounds[i];
    const slice = segmentWordSlices[i];

    if (seg.kind === "scene" && seg.scene) {
      sceneTimings.push({
        sceneId: seg.scene.id,
        startMs: bound.startMs,
        endMs: bound.endMs,
      });

      let chunkIdx = 0;
      for (let w = 0; w < slice.length; w += maxWordsPerCue) {
        const chunk = slice.slice(w, w + maxWordsPerCue);
        if (chunk.length === 0) continue;
        const cueStart = chunk[0].startMs;
        const cueEnd = Math.max(cueStart, chunk[chunk.length - 1].endMs);
        captionCues.push({
          id: `cue_${seg.scene.id}_${chunkIdx}`,
          sceneId: seg.scene.id,
          text: chunk.map((item) => item.word).join(" "),
          startMs: cueStart,
          endMs: cueEnd,
          timingMode: "measured",
          words: chunk,
        });
        chunkIdx++;
      }
    } else if (seg.kind === "hook" && seg.hook) {
      hookTimings.set(seg.hook.id, {
        startMs: bound.startMs,
        endMs: bound.endMs,
      });
    }
  }

  const lastSceneTiming = sceneTimings[sceneTimings.length - 1];
  const masterEndMs =
    appendedHooks.length > 0 && lastSceneTiming
      ? lastSceneTiming.endMs
      : effectiveTotalMs;

  return {
    sceneTimings,
    captionCues,
    hookTimings,
    masterEndMs,
  };
}

// ---------------------------------------------------------------------------
// 4. ElevenLabs Voices, Character->Word Alignment & TTS Adapter
// ---------------------------------------------------------------------------

export interface ElevenLabsCharacterAlignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

export async function listElevenLabsVoices(
  apiKey: string,
  fetchFn?: FetchLike,
  baseUrl: string = ELEVENLABS_DEFAULT_BASE_URL
): Promise<ElevenLabsVoiceOption[]> {
  const key = apiKey.trim();
  if (!key) {
    throw new Error("ElevenLabs API key is required to list voices.");
  }

  const fetchImpl = resolveFetch(fetchFn);
  const endpoint = `${stripTrailingSlash(baseUrl)}/voices`;
  const response = await fetchWithTimeout(
    endpoint,
    {
      method: "GET",
      headers: {
        "xi-api-key": key,
      },
    },
    DEFAULT_VERIFY_TIMEOUT_MS,
    fetchImpl
  );

  if (!response.ok) {
    const detail = await readErrorSnippet(response);
    throw new Error(`ElevenLabs list voices failed (HTTP ${response.status}): ${detail}`);
  }

  const data = (await response.json()) as {
    voices?: Array<{
      voice_id?: string;
      name?: string;
      category?: string;
      preview_url?: string | null;
      labels?: Record<string, string> | null;
    }>;
  };

  const mapped: ElevenLabsVoiceOption[] = (data.voices ?? [])
    .filter((v) => typeof v.voice_id === "string" && v.voice_id.length > 0)
    .map((v) => ({
      voiceId: v.voice_id as string,
      name: (v.name ?? v.voice_id) as string,
      category: v.category ?? "premade",
      ...(v.preview_url ? { previewUrl: v.preview_url } : {}),
      ...(v.labels && typeof v.labels === "object" ? { labels: v.labels } : {}),
    }));

  // Sort cloned/personal voices (category !== "premade") FIRST
  return mapped.sort((a, b) => {
    const personalA = a.category.toLowerCase() !== "premade";
    const personalB = b.category.toLowerCase() !== "premade";
    if (personalA !== personalB) {
      return personalA ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

export interface ElevenLabsSubscriptionInfo {
  tier: string;
  characterCount: number;
  characterLimit: number;
  remainingCredits: number;
  nextResetUnix: number | null;
  status: string;
}

export interface FetchElevenLabsSubscriptionParams {
  apiKey: string;
  baseUrl?: string;
  fetchFn?: FetchLike;
}

export async function fetchElevenLabsSubscription(
  params: FetchElevenLabsSubscriptionParams
): Promise<ElevenLabsSubscriptionInfo> {
  const key = params.apiKey.trim();
  if (!key) {
    throw new Error("ElevenLabs API key is required to fetch subscription info.");
  }

  const fetchImpl = resolveFetch(params.fetchFn);
  const endpoint = `${stripTrailingSlash(
    params.baseUrl || ELEVENLABS_DEFAULT_BASE_URL
  )}/user/subscription`;
  const response = await fetchWithTimeout(
    endpoint,
    {
      method: "GET",
      headers: {
        "xi-api-key": key,
      },
    },
    DEFAULT_VERIFY_TIMEOUT_MS,
    fetchImpl
  );

  if (!response.ok) {
    const detail = await readErrorSnippet(response);
    throw new Error(
      `ElevenLabs subscription check failed (HTTP ${response.status}): ${detail}`
    );
  }

  const data = (await response.json()) as {
    tier?: unknown;
    character_count?: unknown;
    character_limit?: unknown;
    next_character_count_reset_unix?: unknown;
    next_reset_unix?: unknown;
    status?: unknown;
  };

  const rawCount = Number(data.character_count);
  const rawLimit = Number(data.character_limit);
  const characterCount =
    Number.isFinite(rawCount) && rawCount >= 0 ? rawCount : 0;
  const characterLimit =
    Number.isFinite(rawLimit) && rawLimit >= 0 ? rawLimit : 0;
  const remainingCredits = Math.max(0, characterLimit - characterCount);

  const rawReset =
    data.next_character_count_reset_unix ?? data.next_reset_unix;
  const nextResetUnix =
    typeof rawReset === "number" && Number.isFinite(rawReset)
      ? rawReset
      : null;

  return {
    tier:
      typeof data.tier === "string" && data.tier.trim().length > 0
        ? data.tier.trim()
        : "unknown",
    characterCount,
    characterLimit,
    remainingCredits,
    nextResetUnix,
    status:
      typeof data.status === "string" && data.status.trim().length > 0
        ? data.status.trim()
        : "unknown",
  };
}

export function convertCharacterAlignmentToWords(
  alignment: ElevenLabsCharacterAlignment
): WordTimestamp[] {
  const chars = alignment.characters ?? [];
  const starts = alignment.character_start_times_seconds ?? [];
  const ends = alignment.character_end_times_seconds ?? [];
  const len = Math.min(chars.length, starts.length, ends.length);

  const words: WordTimestamp[] = [];
  let currentWord = "";
  let currentStartSec: number | null = null;
  let currentEndSec = 0;

  const flush = () => {
    const trimmed = currentWord.trim();
    if (trimmed.length > 0 && currentStartSec !== null) {
      const startMs = Math.max(0, Math.round(currentStartSec * 1000));
      const endMs = Math.max(startMs, Math.round(currentEndSec * 1000));
      words.push({
        word: trimmed,
        startMs,
        endMs,
      });
    }
    currentWord = "";
    currentStartSec = null;
    currentEndSec = 0;
  };

  for (let i = 0; i < len; i++) {
    const ch = chars[i] ?? "";
    if (!ch || /^\s+$/.test(ch)) {
      flush();
      continue;
    }
    const startVal = Number(starts[i]);
    const endVal = Number(ends[i]);
    if (currentStartSec === null) {
      currentStartSec = Number.isFinite(startVal) ? startVal : 0;
    }
    if (Number.isFinite(endVal)) {
      currentEndSec = Math.max(currentEndSec, endVal);
    } else if (Number.isFinite(startVal)) {
      currentEndSec = Math.max(currentEndSec, startVal);
    }
    currentWord += ch;
  }

  flush();
  return words;
}

export interface ElevenLabsTtsAdapterOptions {
  apiKey: string;
  model?: string;
  voiceId?: string;
  baseUrl?: string;
  outputFormat?: string;
  voiceSettings?: {
    stability?: number;
    similarity_boost?: number;
    style?: number;
    use_speaker_boost?: boolean;
  };
  fetchFn?: FetchLike;
  decodeAudioBytes?: (bytes: Uint8Array, mimeType: string) => Promise<Uint8Array>;
  cache?: Map<string, VoiceSynthesisResult>;
}

function resolveElevenLabsVoiceId(
  requestedVoice: string | undefined,
  defaultVoiceId: string | undefined
): string {
  const raw = requestedVoice?.trim() || defaultVoiceId?.trim();
  if (!raw) {
    return ELEVENLABS_CURATED_VOICES[0].voiceId;
  }
  const byName = ELEVENLABS_CURATED_VOICES.find(
    (v) => v.name.toLowerCase() === raw.toLowerCase()
  );
  return byName ? byName.voiceId : raw;
}

function buildCleanNarrationText(
  scenes: Scene[],
  appendedHooks: HookVariant[]
): string {
  const parts = [
    ...scenes.map((s) => stripVocalActingCues(s.normalizedSpokenText || s.spokenText)),
    ...appendedHooks.map((h) =>
      stripVocalActingCues(h.normalizedSpokenText || h.spokenText)
    ),
  ].filter(Boolean);
  return parts.join("\n\n");
}

export class ElevenLabsTtsAdapter {
  private readonly apiKey: string;
  private readonly model?: string;
  private readonly voiceId?: string;
  private readonly baseUrl: string;
  private readonly outputFormat: string;
  private readonly voiceSettings?: ElevenLabsTtsAdapterOptions["voiceSettings"];
  private readonly fetchFn?: FetchLike;
  private readonly decodeAudioBytes?: (
    bytes: Uint8Array,
    mimeType: string
  ) => Promise<Uint8Array>;
  private readonly cache: Map<string, VoiceSynthesisResult>;

  constructor(options: ElevenLabsTtsAdapterOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.voiceId = options.voiceId;
    this.baseUrl = stripTrailingSlash(options.baseUrl || ELEVENLABS_DEFAULT_BASE_URL);
    this.outputFormat = options.outputFormat || "mp3_44100_128";
    this.voiceSettings = options.voiceSettings;
    this.fetchFn = options.fetchFn;
    this.decodeAudioBytes = options.decodeAudioBytes;
    this.cache = options.cache ?? new Map<string, VoiceSynthesisResult>();
  }

  async synthesizeVoice(request: TtsSynthesisRequest): Promise<VoiceSynthesisResult> {
    if (request.scenes.length === 0) {
      throw new Error("Cannot synthesize voice for an empty scenes array.");
    }
    const key = this.apiKey.trim();
    if (!key) {
      throw new Error("ElevenLabs API key is required for ElevenLabsTtsAdapter.");
    }

    const prepared = prepareSingleShotTtsPrompt(request);
    const voiceId = resolveElevenLabsVoiceId(request.voiceConfig.voiceName, this.voiceId);
    const modelId =
      this.model?.trim() || request.voiceConfig.model?.trim() || ELEVENLABS_MODELS[0];

    const cacheKey = computeTtsCacheKey({
      normalizedScript: prepared.normalizedScript,
      hookScripts: prepared.hookScriptsForCache,
      voiceName: voiceId,
      stylePrompt: request.voiceConfig.stylePrompt,
      model: modelId,
    });

    const cached = this.cache.get(cacheKey);
    if (cached) {
      return { ...cached };
    }

    const text = buildCleanNarrationText(request.scenes, prepared.appendedHooks);
    if (!text.trim()) {
      throw new Error(
        "Cannot synthesize voice: spoken text is empty after stripping vocal acting cues."
      );
    }

    const paceStyle =
      request.voiceConfig.speakingPace === "energetic"
        ? 0.45
        : request.voiceConfig.speakingPace === "relaxed"
          ? 0.15
          : 0.25;
    const isElevenV4 = /^eleven_v4/i.test(modelId);
    const voiceSettingsPayload: Record<string, unknown> = {
      stability: 0.45,
      similarity_boost: 0.78,
      ...(!isElevenV4 ? { style: paceStyle } : {}),
      use_speaker_boost: true,
      ...(this.voiceSettings ?? {}),
    };
    if (isElevenV4) {
      delete voiceSettingsPayload.style;
    }

    const fetchImpl = resolveFetch(this.fetchFn);
    const endpoint = `${this.baseUrl}/text-to-speech/${encodeURIComponent(
      voiceId
    )}/with-timestamps?output_format=${encodeURIComponent(this.outputFormat)}`;

    const response = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          "xi-api-key": key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: modelId,
          voice_settings: voiceSettingsPayload,
        }),
      },
      DEFAULT_AI_TIMEOUT_MS,
      fetchImpl
    );

    if (!response.ok) {
      const detail = await readErrorSnippet(response);
      throw new Error(`ElevenLabs TTS failed (HTTP ${response.status}): ${detail}`);
    }

    const payload = (await response.json()) as {
      audio_base64?: string;
      alignment?: ElevenLabsCharacterAlignment | null;
      normalized_alignment?: ElevenLabsCharacterAlignment | null;
    };

    if (!payload.audio_base64) {
      throw new Error("ElevenLabs TTS response did not include audio_base64.");
    }

    const rawBytes = base64ToBytes(payload.audio_base64);
    const lowerFormat = this.outputFormat.toLowerCase();
    const isRawPcmFormat = lowerFormat.startsWith("pcm_");
    const inferredMime = lowerFormat.startsWith("mp3")
      ? "audio/mpeg"
      : lowerFormat.startsWith("pcm")
        ? "audio/pcm"
        : "audio/wav";

    let wavBuffer: Uint8Array;
    if (isRawPcmFormat && !isWavBuffer(rawBytes)) {
      const rateMatch = lowerFormat.match(/^pcm_(\d+)/);
      const parsedRate = rateMatch ? Number(rateMatch[1]) : 24000;
      const sourceRate =
        Number.isFinite(parsedRate) && parsedRate >= 8000 && parsedRate <= 192000
          ? parsedRate
          : 24000;
      wavBuffer = normalizeRawPcm16BufferToWav(
        rawBytes,
        sourceRate,
        1,
        STANDARD_WAV_SAMPLE_RATE
      );
    } else if (this.decodeAudioBytes) {
      const decoded = await this.decodeAudioBytes(rawBytes, inferredMime);
      wavBuffer = isWavBuffer(decoded)
        ? normalizeWavToStandard48kMono(decoded)
        : decoded;
    } else if (isWavBuffer(rawBytes)) {
      wavBuffer = normalizeWavToStandard48kMono(rawBytes);
    } else {
      throw new Error(
        `ElevenLabs returned non-WAV audio (${inferredMime}); pass decodeAudioBytes to decode into WAV.`
      );
    }

    const activeAlignment = payload.alignment ?? payload.normalized_alignment;
    const words = activeAlignment
      ? convertCharacterAlignmentToWords(activeAlignment)
      : [];

    if (words.length === 0) {
      const fallbackResult = await finalizeVoiceSynthesisFromWav({
        wavBuffer,
        request,
        prepared,
        cacheKey,
        modelUsed: modelId,
      });
      this.cache.set(cacheKey, fallbackResult);
      return fallbackResult;
    }

    const decodedWav = decodeWavPcm16(wavBuffer);
    const mapped = mapWordTimestampsToScenes({
      words,
      scenes: request.scenes,
      appendedHooks: prepared.appendedHooks,
      totalDurationMs: decodedWav.durationMs,
    });

    const masterWav =
      prepared.appendedHooks.length > 0 && mapped.masterEndMs < decodedWav.durationMs
        ? sliceWavSegment(wavBuffer, 0, mapped.masterEndMs)
        : wavBuffer;

    const hookVariantTimings: HookVariantTimingsMap | undefined =
      request.enableAbHooks &&
      (mapped.hookTimings.size > 0 || prepared.reusedHookMatch)
        ? {}
        : undefined;

    if (hookVariantTimings) {
      for (const [hookId, bounds] of mapped.hookTimings.entries()) {
        const slicedHook = sliceWavSegment(wavBuffer, bounds.startMs, bounds.endMs);
        hookVariantTimings[hookId] = {
          startMs: bounds.startMs,
          endMs: bounds.endMs,
          audioBase64: bytesToBase64(slicedHook),
        };
      }
      if (prepared.reusedHookMatch) {
        const matchedTiming = mapped.sceneTimings[prepared.reusedHookMatch.sceneIndex];
        if (matchedTiming) {
          const slicedHook = sliceWavSegment(
            wavBuffer,
            matchedTiming.startMs,
            matchedTiming.endMs
          );
          hookVariantTimings[prepared.reusedHookMatch.hook.id] = {
            startMs: matchedTiming.startMs,
            endMs: matchedTiming.endMs,
            audioBase64: bytesToBase64(slicedHook),
          };
        }
      }
    }

    const result = VoiceSynthesisResultSchema.parse({
      cacheKey,
      modelUsed: modelId,
      audioFormat: "wav",
      sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
      totalDurationMs: mapped.masterEndMs,
      audioBase64: bytesToBase64(masterWav),
      sceneTimings: mapped.sceneTimings,
      ...(hookVariantTimings ? { hookVariantTimings } : {}),
      captionCues: mapped.captionCues,
      timingMode: "measured",
    });

    this.cache.set(cacheKey, result);
    return result;
  }
}

// ---------------------------------------------------------------------------
// 5. OpenAI TTS + Whisper Word-Level Alignment
// ---------------------------------------------------------------------------

export interface WhisperTranscriptionParams {
  apiKey: string;
  audioBytes: Uint8Array;
  fileName?: string;
  mimeType?: string;
  locale?: LocaleId;
  scenes: Scene[];
  baseUrl?: string;
  model?: string;
  totalDurationMs?: number;
  fetchFn?: FetchLike;
}

export interface WhisperAlignmentResult {
  words: WordTimestamp[];
  sceneTimings: SceneTiming[];
  captionCues: CaptionCue[];
  timingMode: "measured";
  text?: string;
  durationMs?: number;
  usedModel?: string;
}

interface RawTranscriptionWord {
  word?: string;
  start?: number;
  end?: number;
}

interface RawTranscriptionSegment {
  text?: string;
  start?: number;
  end?: number;
  words?: RawTranscriptionWord[];
}

interface RawTranscriptionResponse {
  text?: string;
  duration?: number;
  words?: RawTranscriptionWord[];
  segments?: RawTranscriptionSegment[];
}

function parseWordTimestampsFromTranscription(
  data: RawTranscriptionResponse
): WordTimestamp[] {
  const directWords: WordTimestamp[] = (data.words ?? [])
    .filter((w) => typeof w.word === "string" && w.word.trim().length > 0)
    .map((w) => {
      const startMs = Math.max(0, Math.round((Number(w.start) || 0) * 1000));
      const endMs = Math.max(startMs, Math.round((Number(w.end) || 0) * 1000));
      return {
        word: (w.word as string).trim(),
        startMs,
        endMs,
      };
    });

  if (directWords.length > 0) {
    return directWords;
  }

  const fromSegments: WordTimestamp[] = [];
  for (const seg of data.segments ?? []) {
    if (Array.isArray(seg.words) && seg.words.length > 0) {
      for (const w of seg.words) {
        if (typeof w.word !== "string" || w.word.trim().length === 0) continue;
        const startMs = Math.max(0, Math.round((Number(w.start) || 0) * 1000));
        const endMs = Math.max(startMs, Math.round((Number(w.end) || 0) * 1000));
        fromSegments.push({
          word: w.word.trim(),
          startMs,
          endMs,
        });
      }
      continue;
    }

    const segText = typeof seg.text === "string" ? seg.text.trim() : "";
    const startSec = Number(seg.start);
    const endSec = Number(seg.end);
    if (!segText || !Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec < startSec) {
      continue;
    }
    const tokens = segText.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const segStartMs = Math.max(0, Math.round(startSec * 1000));
    const segEndMs = Math.max(segStartMs, Math.round(endSec * 1000));
    const totalChars = tokens.reduce((sum, token) => sum + Math.max(1, token.length), 0);
    let cursorMs = segStartMs;
    for (let i = 0; i < tokens.length; i++) {
      const weight = Math.max(1, tokens[i].length) / totalChars;
      const nextMs =
        i === tokens.length - 1
          ? segEndMs
          : Math.max(cursorMs, Math.min(segEndMs, Math.round(cursorMs + (segEndMs - segStartMs) * weight)));
      fromSegments.push({
        word: tokens[i],
        startMs: cursorMs,
        endMs: nextMs,
      });
      cursorMs = nextMs;
    }
  }

  return fromSegments;
}

export async function transcribeWordTimestampsWithWhisper(
  params: WhisperTranscriptionParams
): Promise<WhisperAlignmentResult> {
  const key = params.apiKey.trim();
  if (!key) {
    throw new Error("OpenAI API key is required for Whisper word-level alignment.");
  }

  const baseUrl = stripTrailingSlash(params.baseUrl || OPENAI_DEFAULT_BASE_URL);
  const fetchImpl = resolveFetch(params.fetchFn);
  const mimeType = params.mimeType || "audio/wav";
  const fileName = params.fileName || "narration.wav";
  const language = params.locale === "id-ID" ? "id" : "en";
  const initialModel = params.model?.trim() || OPENAI_TRANSCRIBE_MODELS[0];

  const copyBytes = new Uint8Array(params.audioBytes.byteLength);
  copyBytes.set(params.audioBytes);

  const callTranscription = async (
    targetModel: string
  ): Promise<{ response: Response; model: string }> => {
    const audioBlob = new Blob([copyBytes], { type: mimeType });
    const formData = new FormData();
    formData.append("file", audioBlob, fileName);
    formData.append("model", targetModel);
    formData.append("response_format", "verbose_json");
    formData.append("timestamp_granularities[]", "word");
    formData.append("language", language);

    const response = await fetchWithTimeout(
      `${baseUrl}/audio/transcriptions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
        },
        body: formData,
      },
      DEFAULT_AI_TIMEOUT_MS,
      fetchImpl
    );
    return { response, model: targetModel };
  };

  let activeModel = initialModel;
  let attempt = await callTranscription(activeModel);

  if (
    !attempt.response.ok &&
    (attempt.response.status === 400 ||
      attempt.response.status === 404 ||
      attempt.response.status === 422) &&
    activeModel !== "whisper-1"
  ) {
    activeModel = "whisper-1";
    attempt = await callTranscription(activeModel);
  }

  if (!attempt.response.ok) {
    const detail = await readErrorSnippet(attempt.response);
    throw new Error(
      `OpenAI Whisper transcription failed (HTTP ${attempt.response.status}): ${detail}`
    );
  }

  let data = (await attempt.response.json()) as RawTranscriptionResponse;
  let words = parseWordTimestampsFromTranscription(data);

  if (words.length === 0 && activeModel !== "whisper-1") {
    activeModel = "whisper-1";
    const retry = await callTranscription(activeModel);
    if (!retry.response.ok) {
      const detail = await readErrorSnippet(retry.response);
      throw new Error(
        `OpenAI Whisper transcription failed (HTTP ${retry.response.status}): ${detail}`
      );
    }
    data = (await retry.response.json()) as RawTranscriptionResponse;
    words = parseWordTimestampsFromTranscription(data);
  }

  const durationMs =
    params.totalDurationMs ??
    (typeof data.duration === "number" && Number.isFinite(data.duration)
      ? Math.round(data.duration * 1000)
      : words.length > 0
        ? words[words.length - 1].endMs
        : 0);

  const mapped = mapWordTimestampsToScenes({
    words,
    scenes: params.scenes,
    totalDurationMs: durationMs,
  });

  return {
    words,
    sceneTimings: mapped.sceneTimings,
    captionCues: mapped.captionCues,
    timingMode: "measured",
    text: data.text,
    durationMs,
    usedModel: activeModel,
  };
}

export interface OpenAiTtsAdapterOptions {
  apiKey: string;
  model?: string;
  voice?: string;
  baseUrl?: string;
  enableWhisperAlignment?: boolean;
  transcribeModel?: string;
  fetchFn?: FetchLike;
  cache?: Map<string, VoiceSynthesisResult>;
}

export class OpenAiTtsAdapter {
  private readonly apiKey: string;
  private readonly model?: string;
  private readonly voice?: string;
  private readonly baseUrl: string;
  private readonly enableWhisperAlignment: boolean;
  private readonly transcribeModel?: string;
  private readonly fetchFn?: FetchLike;
  private readonly cache: Map<string, VoiceSynthesisResult>;

  constructor(options: OpenAiTtsAdapterOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    this.voice = options.voice;
    this.baseUrl = stripTrailingSlash(options.baseUrl || OPENAI_DEFAULT_BASE_URL);
    this.enableWhisperAlignment = Boolean(options.enableWhisperAlignment);
    this.transcribeModel = options.transcribeModel;
    this.fetchFn = options.fetchFn;
    this.cache = options.cache ?? new Map<string, VoiceSynthesisResult>();
  }

  async synthesizeVoice(request: TtsSynthesisRequest): Promise<VoiceSynthesisResult> {
    if (request.scenes.length === 0) {
      throw new Error("Cannot synthesize voice for an empty scenes array.");
    }
    const key = this.apiKey.trim();
    if (!key) {
      throw new Error("OpenAI API key is required for OpenAiTtsAdapter.");
    }

    const prepared = prepareSingleShotTtsPrompt(request);
    const model =
      this.model?.trim() || request.voiceConfig.model?.trim() || OPENAI_TTS_MODELS[0];
    const requestedVoice =
      request.voiceConfig.voiceName?.trim() ||
      this.voice?.trim() ||
      OPENAI_TTS_VOICES[0];
    const isLegacyTts1 = /^tts-1(?:-hd)?$/i.test(model);
    const voiceLower = requestedVoice.toLowerCase();
    const voice = isLegacyTts1
      ? voiceLower === "marin"
        ? "nova"
        : voiceLower === "cedar"
          ? "onyx"
          : requestedVoice
      : requestedVoice;
    const supportsInstructions = /^gpt-4o-mini-tts(?:\b|-)/i.test(model);

    const cacheKey = computeTtsCacheKey({
      normalizedScript: prepared.normalizedScript,
      hookScripts: prepared.hookScriptsForCache,
      voiceName: voice,
      stylePrompt: `${request.voiceConfig.stylePrompt}|whisper=${this.enableWhisperAlignment}`,
      model,
    });

    const cached = this.cache.get(cacheKey);
    if (cached) {
      return { ...cached };
    }

    const inputText = buildCleanNarrationText(request.scenes, prepared.appendedHooks);
    if (!inputText.trim()) {
      throw new Error(
        "Cannot synthesize voice: spoken text is empty after stripping vocal acting cues."
      );
    }

    const paceInstruction =
      request.voiceConfig.speakingPace === "energetic"
        ? "Deliver with crisp, upbeat short-form ad energy."
        : request.voiceConfig.speakingPace === "relaxed"
          ? "Deliver with calm, unhurried architectural walkthrough pacing."
          : "Deliver with confident, natural real-estate presenter pacing.";

    const instructions = [
      `Language locale: ${request.locale}.`,
      request.voiceConfig.stylePrompt,
      paceInstruction,
      "Pause briefly (~0.5s) between paragraphs.",
    ]
      .filter(Boolean)
      .join(" ");

    const fetchImpl = resolveFetch(this.fetchFn);
    const response = await fetchWithTimeout(
      `${this.baseUrl}/audio/speech`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          voice,
          input: inputText,
          ...(supportsInstructions ? { instructions } : {}),
          response_format: "wav",
        }),
      },
      DEFAULT_AI_TIMEOUT_MS,
      fetchImpl
    );

    if (!response.ok) {
      const detail = await readErrorSnippet(response);
      throw new Error(`OpenAI TTS failed (HTTP ${response.status}): ${detail}`);
    }

    const rawBytes = new Uint8Array(await response.arrayBuffer());
    const wavBuffer = normalizeWavToStandard48kMono(rawBytes);

    let result = await finalizeVoiceSynthesisFromWav({
      wavBuffer,
      request,
      prepared,
      cacheKey,
      modelUsed: model,
    });

    if (this.enableWhisperAlignment && result.audioBase64) {
      try {
        const masterWavBytes = base64ToBytes(result.audioBase64);
        const whisper = await transcribeWordTimestampsWithWhisper({
          apiKey: key,
          audioBytes: masterWavBytes,
          fileName: "narration.wav",
          mimeType: "audio/wav",
          locale: request.locale,
          scenes: request.scenes,
          baseUrl: this.baseUrl,
          model: this.transcribeModel,
          totalDurationMs: result.totalDurationMs,
          fetchFn: fetchImpl,
        });

        if (whisper.words.length > 0) {
          result = VoiceSynthesisResultSchema.parse({
            ...result,
            sceneTimings: whisper.sceneTimings,
            captionCues: whisper.captionCues,
            timingMode: "measured",
          });
        }
      } catch {
        // Keep already-paid TTS WAV with energy-aligned timings when Whisper alignment fails
      }
    }

    this.cache.set(cacheKey, result);
    return result;
  }
}

// ---------------------------------------------------------------------------
// 6. Lightweight Connectivity Verification for All BYOK Providers
// ---------------------------------------------------------------------------

export interface VerifyByokProviderConnectionParams {
  provider: ByokProviderId;
  apiKey: string;
  baseUrl?: string;
  fetchFn?: FetchLike;
}

export interface VerifyByokProviderConnectionResult {
  ok: boolean;
  message: string;
  detail?: string;
}

export async function verifyByokProviderConnection(
  params: VerifyByokProviderConnectionParams
): Promise<VerifyByokProviderConnectionResult> {
  const key = params.apiKey.trim();
  const customBase = params.baseUrl ? stripTrailingSlash(params.baseUrl) : undefined;

  if (!key && !(params.provider === "openrouter" && customBase && isLocalEndpoint(customBase))) {
    return {
      ok: false,
      message: `API key is required to verify ${params.provider}.`,
    };
  }

  const fetchImpl = resolveFetch(params.fetchFn);
  let url: string;
  let headers: Record<string, string>;

  switch (params.provider) {
    case "gemini": {
      const base = customBase || GEMINI_DEFAULT_BASE_URL;
      url = `${base}/models`;
      headers = { "x-goog-api-key": key };
      break;
    }
    case "openai": {
      const base = customBase || OPENAI_DEFAULT_BASE_URL;
      url = `${base}/models`;
      headers = { Authorization: `Bearer ${key}` };
      break;
    }
    case "openrouter": {
      const base = customBase || OPENROUTER_DEFAULT_BASE_URL;
      url = `${base}/models`;
      headers = {
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...(base.toLowerCase().includes("openrouter.ai")
          ? {
              "HTTP-Referer": resolveReferer(),
              "X-Title": "OpenHouse Studio",
            }
          : {}),
      };
      break;
    }
    case "anthropic": {
      const base = customBase || ANTHROPIC_DEFAULT_BASE_URL;
      url = `${base}/models`;
      headers = {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      };
      break;
    }
    case "elevenlabs": {
      const base = customBase || ELEVENLABS_DEFAULT_BASE_URL;
      url = `${base}/voices`;
      headers = { "xi-api-key": key };
      break;
    }
  }

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "GET",
        headers,
      },
      DEFAULT_VERIFY_TIMEOUT_MS,
      fetchImpl
    );

    if (response.ok) {
      return {
        ok: true,
        message: `Connected to ${params.provider} successfully.`,
      };
    }

    const detail = await readErrorSnippet(response);
    return {
      ok: false,
      message: `${params.provider} connection failed (HTTP ${response.status}).`,
      detail,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      message: `Network error connecting to ${params.provider}.`,
      detail,
    };
  }
}

// ---------------------------------------------------------------------------
// 7. Live Model Discovery for OpenAI-Compatible & Local Ollama Endpoints
// ---------------------------------------------------------------------------

export interface FetchOpenAiCompatibleModelsParams {
  baseUrl: string;
  apiKey?: string;
  fetchFn?: FetchLike;
}

export interface FetchOpenAiCompatibleModelsResult {
  models: string[];
  endpointUsed: string;
}

function extractModelIdsFromPayload(payload: unknown): string[] {
  const seen = new Set<string>();
  const addId = (candidate: unknown) => {
    if (typeof candidate !== "string") return;
    const trimmed = candidate.trim();
    if (trimmed.length > 0) {
      seen.add(trimmed);
    }
  };

  if (payload && typeof payload === "object") {
    const obj = payload as {
      data?: Array<{ id?: unknown; name?: unknown; model?: unknown }>;
      models?: Array<{ name?: unknown; model?: unknown; id?: unknown }>;
    };

    if (Array.isArray(obj.data)) {
      for (const item of obj.data) {
        if (!item || typeof item !== "object") continue;
        addId(item.id ?? item.name ?? item.model);
      }
    }

    if (Array.isArray(obj.models)) {
      for (const item of obj.models) {
        if (!item || typeof item !== "object") continue;
        addId(item.name ?? item.model ?? item.id);
      }
    }
  }

  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export async function fetchOpenAiCompatibleModels(
  params: FetchOpenAiCompatibleModelsParams
): Promise<FetchOpenAiCompatibleModelsResult> {
  const normalizedBase = stripTrailingSlash(params.baseUrl || "");
  if (!normalizedBase) {
    throw new Error("Base URL is required to fetch OpenAI-compatible models.");
  }

  const key = params.apiKey?.trim() ?? "";
  const fetchImpl = resolveFetch(params.fetchFn);
  const modelsUrl = `${normalizedBase}/models`;

  const headers: Record<string, string> = {};
  if (key) {
    headers["Authorization"] = `Bearer ${key}`;
  }
  if (normalizedBase.toLowerCase().includes("openrouter.ai")) {
    headers["HTTP-Referer"] = resolveReferer();
    headers["X-Title"] = "OpenHouse Studio";
  }

  let primaryError: string | null = null;
  let primarySucceeded = false;

  try {
    const response = await fetchWithTimeout(
      modelsUrl,
      {
        method: "GET",
        headers,
      },
      DEFAULT_VERIFY_TIMEOUT_MS,
      fetchImpl
    );

    if (response.ok) {
      const payload = (await response.json()) as unknown;
      const models = extractModelIdsFromPayload(payload);
      primarySucceeded = true;
      if (models.length > 0 || !isLocalEndpoint(normalizedBase)) {
        return {
          models,
          endpointUsed: modelsUrl,
        };
      }
    } else {
      const detail = await readErrorSnippet(response);
      primaryError = `HTTP ${response.status}: ${detail}`;
    }
  } catch (err) {
    primaryError = err instanceof Error ? err.message : String(err);
  }

  if (isLocalEndpoint(normalizedBase)) {
    let origin: string;
    try {
      origin = new URL(normalizedBase).origin;
    } catch {
      origin = normalizedBase;
    }
    const tagsUrl = `${stripTrailingSlash(origin)}/api/tags`;

    let fallbackError: string | null = null;
    try {
      const tagsHeaders: Record<string, string> = {};
      if (key) {
        tagsHeaders["Authorization"] = `Bearer ${key}`;
      }
      const tagsResponse = await fetchWithTimeout(
        tagsUrl,
        {
          method: "GET",
          headers: tagsHeaders,
        },
        DEFAULT_VERIFY_TIMEOUT_MS,
        fetchImpl
      );

      if (tagsResponse.ok) {
        const payload = (await tagsResponse.json()) as unknown;
        const models = extractModelIdsFromPayload(payload);
        return {
          models,
          endpointUsed: tagsUrl,
        };
      }

      const detail = await readErrorSnippet(tagsResponse);
      fallbackError = `HTTP ${tagsResponse.status}: ${detail}`;
    } catch (err) {
      fallbackError = err instanceof Error ? err.message : String(err);
    }

    if (primarySucceeded) {
      return {
        models: [],
        endpointUsed: modelsUrl,
      };
    }

    throw new Error(
      `Failed to fetch models from ${modelsUrl} (${primaryError}) and Ollama fallback ${tagsUrl} (${fallbackError}).`
    );
  }

  throw new Error(
    `Failed to fetch models from ${modelsUrl}: ${primaryError ?? "Unknown error"}`
  );
}
