import {
  RoomCategorySchema,
  type LocaleId,
  type RoomCategory,
} from "@revs/shared-types";
import {
  ANTHROPIC_DEFAULT_BASE_URL,
  GEMINI_DEFAULT_BASE_URL,
  OPENAI_DEFAULT_BASE_URL,
  OPENROUTER_DEFAULT_BASE_URL,
  isLocalEndpoint,
  parseJsonFromLlmResponseText,
  stripTrailingSlash,
  type FetchLike,
} from "./byok-providers.ts";
import {
  DEFAULT_AI_TIMEOUT_MS,
  fetchWithTimeout,
  supportsTemperatureParam,
} from "./http-utils.ts";
import { GEMINI_CREATIVE_PRIMARY } from "./models.ts";

export type VisionColorGradeSuggestion =
  | "original"
  | "airy-daylight"
  | "golden-hour"
  | "architectural-crisp"
  | "warm-editorial";

export const VISION_COLOR_GRADES: readonly VisionColorGradeSuggestion[] = [
  "original",
  "airy-daylight",
  "golden-hour",
  "architectural-crisp",
  "warm-editorial",
] as const;

export const WALKTHROUGH_ROOM_ORDER: readonly RoomCategory[] = [
  "facade",
  "outdoor",
  "living",
  "kitchen",
  "bedroom",
  "bathroom",
  "pool",
  "facility",
  "floorplan",
  "other",
] as const;

export interface VisionAssetFrameInput {
  assetId: string;
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

export interface VisionRoomInsight {
  assetId: string;
  inferredCategory: RoomCategory;
  focalPoint: { x: number; y: number };
  visualHighlight: string;
  suggestedColorGrade?: VisionColorGradeSuggestion;
}

export interface VisionAnalysisResult {
  insights: VisionRoomInsight[];
  recommendedColorGrade?: VisionColorGradeSuggestion;
  recommendedOrderAssetIds: string[];
  usedModel: string;
}

export type VisionProviderId = "gemini" | "openai" | "anthropic" | "openrouter";

export interface AnalyzeMediaAssetsWithVisionParams {
  provider: VisionProviderId;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  frames: VisionAssetFrameInput[];
  locale?: LocaleId;
  fetchFn?: FetchLike;
}

function resolveFetch(fetchFn?: FetchLike): FetchLike {
  if (fetchFn) return fetchFn;
  if (typeof globalThis.fetch === "function") {
    return globalThis.fetch.bind(globalThis);
  }
  throw new Error("No fetch implementation available in this environment.");
}

function stripDataUrlPrefix(base64OrDataUrl: string): string {
  const trimmed = base64OrDataUrl.trim();
  const match = trimmed.match(/^data:[^;]+;base64,(.+)$/is);
  return match ? match[1].trim() : trimmed;
}

function clampFocalCoord(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0.5;
  return Math.max(0.05, Math.min(0.95, Math.round(num * 1000) / 1000));
}

function normalizeColorGrade(value: unknown): VisionColorGradeSuggestion | undefined {
  if (typeof value !== "string") return undefined;
  const candidate = value.trim().toLowerCase() as VisionColorGradeSuggestion;
  return VISION_COLOR_GRADES.includes(candidate) ? candidate : undefined;
}

const ROOM_CATEGORY_ALIASES: Record<string, RoomCategory> = {
  exterior: "facade",
  front: "facade",
  building: "facade",
  house_front: "facade",
  living_room: "living",
  livingroom: "living",
  lounge: "living",
  family_room: "living",
  dining: "living",
  kitchen_dining: "kitchen",
  pantry: "kitchen",
  master_bedroom: "bedroom",
  bed: "bedroom",
  bath: "bathroom",
  ensuite: "bathroom",
  restroom: "bathroom",
  toilet: "bathroom",
  swimming_pool: "pool",
  patio: "outdoor",
  garden: "outdoor",
  yard: "outdoor",
  balcony: "outdoor",
  terrace: "outdoor",
  rooftop: "outdoor",
  clubhouse: "facility",
  gym: "facility",
  lobby: "facility",
  garage: "facility",
  carport: "facility",
  floor_plan: "floorplan",
  siteplan: "floorplan",
  layout: "floorplan",
};

export function normalizeVisionRoomCategory(raw: unknown): RoomCategory {
  if (typeof raw !== "string") return "other";
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  const direct = RoomCategorySchema.safeParse(cleaned);
  if (direct.success) {
    return direct.data;
  }
  const alias = ROOM_CATEGORY_ALIASES[cleaned];
  if (alias) {
    return alias;
  }
  return "other";
}

export function computeWalkthroughOrderAssetIds(
  insights: VisionRoomInsight[]
): string[] {
  const indexed = insights.map((insight, originalIndex) => ({
    assetId: insight.assetId,
    rank: WALKTHROUGH_ROOM_ORDER.indexOf(insight.inferredCategory),
    originalIndex,
  }));

  indexed.sort((a, b) => {
    const rankA = a.rank === -1 ? WALKTHROUGH_ROOM_ORDER.length : a.rank;
    const rankB = b.rank === -1 ? WALKTHROUGH_ROOM_ORDER.length : b.rank;
    if (rankA !== rankB) return rankA - rankB;
    return a.originalIndex - b.originalIndex;
  });

  return indexed.map((item) => item.assetId);
}

function buildVisionAnalysisPrompt(
  frames: VisionAssetFrameInput[],
  locale: LocaleId
): string {
  const languageDirective =
    locale === "id-ID"
      ? "Write visualHighlight in concise Bahasa Indonesia (4-10 words)."
      : "Write visualHighlight in concise English (4-10 words).";

  const frameList = frames
    .map((f, i) => `${i + 1}. assetId="${f.assetId}" (${f.fileName})`)
    .join("\n");

  return [
    "Analyze these real-estate listing frames for automated vertical video editing.",
    languageDirective,
    "For EACH frame return:",
    '- assetId: exact assetId provided',
    '- inferredCategory: one of "facade", "living", "kitchen", "bedroom", "bathroom", "pool", "outdoor", "facility", "floorplan", "other"',
    "- focalPoint: { x: 0.05..0.95, y: 0.05..0.95 } normalized coordinates of the architectural subject",
    "- visualHighlight: concise factual visual detail visible in the frame",
    '- suggestedColorGrade: one of "original", "airy-daylight", "golden-hour", "architectural-crisp", "warm-editorial"',
    "Also include top-level recommendedColorGrade for the overall listing.",
    'Return ONLY valid JSON: { "insights": [...], "recommendedColorGrade": "..." }',
    "",
    "FRAMES:",
    frameList,
  ].join("\n");
}

export function defaultVisionModelForProvider(provider: VisionProviderId): string {
  switch (provider) {
    case "gemini":
      return GEMINI_CREATIVE_PRIMARY;
    case "openai":
      return "gpt-6.1-terra";
    case "openrouter":
      return "anthropic/claude-sonnet-5.5";
    case "anthropic":
      return "claude-sonnet-5-5";
  }
}

function resolveReferer(): string {
  const loc = (globalThis as { location?: { origin?: string } }).location;
  if (loc?.origin && /^https?:\/\//i.test(loc.origin)) {
    return loc.origin;
  }
  return "https://github.com/alyazlfkr/openhouse-studio";
}

function selectRecommendedColorGrade(
  explicit: VisionColorGradeSuggestion | undefined,
  insights: VisionRoomInsight[]
): VisionColorGradeSuggestion | undefined {
  if (explicit) return explicit;
  const counts = new Map<VisionColorGradeSuggestion, number>();
  for (const item of insights) {
    if (!item.suggestedColorGrade) continue;
    counts.set(
      item.suggestedColorGrade,
      (counts.get(item.suggestedColorGrade) ?? 0) + 1
    );
  }
  let best: VisionColorGradeSuggestion | undefined;
  let bestCount = 0;
  for (const [grade, count] of counts.entries()) {
    if (count > bestCount) {
      best = grade;
      bestCount = count;
    }
  }
  return best;
}

export async function analyzeMediaAssetsWithVision(
  params: AnalyzeMediaAssetsWithVisionParams
): Promise<VisionAnalysisResult> {
  const model = params.model?.trim() || defaultVisionModelForProvider(params.provider);

  if (params.frames.length === 0) {
    return {
      insights: [],
      recommendedOrderAssetIds: [],
      usedModel: model,
    };
  }

  const defaultBaseForProvider =
    params.provider === "gemini"
      ? GEMINI_DEFAULT_BASE_URL
      : params.provider === "anthropic"
        ? ANTHROPIC_DEFAULT_BASE_URL
        : params.provider === "openrouter"
          ? OPENROUTER_DEFAULT_BASE_URL
          : OPENAI_DEFAULT_BASE_URL;
  const resolvedBaseUrl = stripTrailingSlash(params.baseUrl || defaultBaseForProvider);

  const key = params.apiKey.trim();
  if (!key && !isLocalEndpoint(resolvedBaseUrl)) {
    throw new Error(`API key is required for ${params.provider} vision analysis.`);
  }

  const locale: LocaleId = params.locale ?? "en-US";
  const prompt = buildVisionAnalysisPrompt(params.frames, locale);
  const fetchImpl = resolveFetch(params.fetchFn);
  const includeTemperature = supportsTemperatureParam(model);

  let rawText = "";
  let usedModel = model;

  if (params.provider === "gemini") {
    const endpoint = `${resolvedBaseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    for (let i = 0; i < params.frames.length; i++) {
      const f = params.frames[i];
      parts.push({
        text: `Frame ${i + 1}: assetId="${f.assetId}", fileName="${f.fileName}"`,
      });
      parts.push({
        inlineData: {
          mimeType: f.mimeType,
          data: stripDataUrlPrefix(f.dataBase64),
        },
      });
    }

    const geminiHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (key) {
      geminiHeaders["x-goog-api-key"] = key;
    }

    const response = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: geminiHeaders,
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            responseMimeType: "application/json",
            ...(includeTemperature ? { temperature: 0.2 } : {}),
          },
        }),
      },
      DEFAULT_AI_TIMEOUT_MS,
      fetchImpl
    );

    if (!response.ok) {
      throw new Error(
        `Gemini Vision analysis failed (HTTP ${response.status}): ${(await response.text()).slice(0, 200)}`
      );
    }

    const data = (await response.json()) as {
      modelVersion?: string;
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    usedModel = data.modelVersion || model;
    rawText = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();
  } else if (params.provider === "anthropic") {
    const contentBlocks: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
    for (let i = 0; i < params.frames.length; i++) {
      const f = params.frames[i];
      contentBlocks.push({
        type: "text",
        text: `Frame ${i + 1}: assetId="${f.assetId}", fileName="${f.fileName}"`,
      });
      contentBlocks.push({
        type: "image",
        source: {
          type: "base64",
          media_type: f.mimeType,
          data: stripDataUrlPrefix(f.dataBase64),
        },
      });
    }

    const response = await fetchWithTimeout(
      `${resolvedBaseUrl}/messages`,
      {
        method: "POST",
        headers: {
          ...(key ? { "x-api-key": key } : {}),
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          ...(includeTemperature ? { temperature: 0.2 } : {}),
          system:
            "You are an expert real-estate architectural vision analyzer. Output ONLY raw valid JSON.",
          messages: [
            {
              role: "user",
              content: contentBlocks,
            },
          ],
        }),
      },
      DEFAULT_AI_TIMEOUT_MS,
      fetchImpl
    );

    if (!response.ok) {
      throw new Error(
        `Anthropic Vision analysis failed (HTTP ${response.status}): ${(await response.text()).slice(0, 200)}`
      );
    }

    const data = (await response.json()) as {
      model?: string;
      content?: Array<{ type?: string; text?: string }>;
    };
    usedModel = data.model || model;
    rawText = (data.content ?? [])
      .filter((b) => b.type === "text" && typeof b.text === "string")
      .map((b) => b.text as string)
      .join("")
      .trim();
  } else {
    // OpenAI & OpenRouter / Local OpenAI-compatible multimodal chat completions
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (key) {
      headers["Authorization"] = `Bearer ${key}`;
    }
    const isOpenRouter =
      params.provider === "openrouter" ||
      resolvedBaseUrl.toLowerCase().includes("openrouter.ai");
    if (isOpenRouter && resolvedBaseUrl.toLowerCase().includes("openrouter.ai")) {
      headers["HTTP-Referer"] = resolveReferer();
      headers["X-Title"] = "OpenHouse Studio";
    }

    const userContent: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
    for (let i = 0; i < params.frames.length; i++) {
      const f = params.frames[i];
      userContent.push({
        type: "text",
        text: `Frame ${i + 1}: assetId="${f.assetId}", fileName="${f.fileName}"`,
      });
      userContent.push({
        type: "image_url",
        image_url: {
          url: `data:${f.mimeType};base64,${stripDataUrlPrefix(f.dataBase64)}`,
          detail: "low",
        },
      });
    }

    const sendResponseFormat = !(
      resolvedBaseUrl.toLowerCase().includes("openrouter.ai") &&
      /(?:anthropic\/|claude)/i.test(model)
    );
    const buildVisionBody = (withResponseFormat: boolean) => ({
      model,
      ...(includeTemperature ? { temperature: 0.2 } : {}),
      ...(withResponseFormat ? { response_format: { type: "json_object" } } : {}),
      messages: [
        {
          role: "system",
          content:
            "You are an expert real-estate architectural vision analyzer. Return ONLY valid JSON.",
        },
        {
          role: "user",
          content: userContent,
        },
      ],
    });

    let response = await fetchWithTimeout(
      `${resolvedBaseUrl}/chat/completions`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(buildVisionBody(sendResponseFormat)),
      },
      DEFAULT_AI_TIMEOUT_MS,
      fetchImpl
    );

    if (!response.ok && response.status === 400 && sendResponseFormat) {
      const firstErrText = (await response.text()).slice(0, 240);
      if (/response_format/i.test(firstErrText)) {
        response = await fetchWithTimeout(
          `${resolvedBaseUrl}/chat/completions`,
          {
            method: "POST",
            headers,
            body: JSON.stringify(buildVisionBody(false)),
          },
          DEFAULT_AI_TIMEOUT_MS,
          fetchImpl
        );
      } else {
        throw new Error(
          `${params.provider} Vision analysis failed (HTTP ${response.status}): ${firstErrText.slice(0, 200)}`
        );
      }
    }

    if (!response.ok) {
      throw new Error(
        `${params.provider} Vision analysis failed (HTTP ${response.status}): ${(await response.text()).slice(0, 200)}`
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
    usedModel = data.model || model;
    const content = data.choices?.[0]?.message?.content;
    rawText =
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content.map((p) => p.text ?? "").join("")
          : "";
  }

  const parsed = parseJsonFromLlmResponseText(rawText) as {
    insights?: Array<{
      assetId?: string;
      inferredCategory?: string;
      focalPoint?: { x?: number; y?: number };
      visualHighlight?: string;
      suggestedColorGrade?: string;
    }>;
    recommendedColorGrade?: string;
  };

  const rawInsights = Array.isArray(parsed?.insights) ? parsed.insights : [];
  const byAssetId = new Map<string, (typeof rawInsights)[number]>();
  for (const item of rawInsights) {
    if (typeof item?.assetId === "string" && item.assetId.trim().length > 0) {
      byAssetId.set(item.assetId.trim(), item);
    }
  }

  const normalizedInsights: VisionRoomInsight[] = params.frames.map((frame, idx) => {
    let match = byAssetId.get(frame.assetId);
    if (!match && rawInsights.length === params.frames.length) {
      const positional = rawInsights[idx];
      const positionalId =
        typeof positional?.assetId === "string" ? positional.assetId.trim() : "";
      if (!positionalId || positionalId === frame.assetId) {
        match = positional;
      }
    }
    const suggestedColorGrade = normalizeColorGrade(match?.suggestedColorGrade);
    return {
      assetId: frame.assetId,
      inferredCategory: normalizeVisionRoomCategory(match?.inferredCategory),
      focalPoint: {
        x: clampFocalCoord(match?.focalPoint?.x),
        y: clampFocalCoord(match?.focalPoint?.y),
      },
      visualHighlight:
        typeof match?.visualHighlight === "string" &&
        match.visualHighlight.trim().length > 0
          ? match.visualHighlight.trim()
          : frame.fileName,
      ...(suggestedColorGrade ? { suggestedColorGrade } : {}),
    };
  });

  const recommendedColorGrade = selectRecommendedColorGrade(
    normalizeColorGrade(parsed?.recommendedColorGrade),
    normalizedInsights
  );

  const recommendedOrderAssetIds = computeWalkthroughOrderAssetIds(normalizedInsights);

  return {
    insights: normalizedInsights,
    ...(recommendedColorGrade ? { recommendedColorGrade } : {}),
    recommendedOrderAssetIds,
    usedModel,
  };
}
