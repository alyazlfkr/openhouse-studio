import { GoogleGenAI } from "@google/genai";
import {
  VoiceSynthesisResultSchema,
  type HookVariant,
  type HookVariantTimingsMap,
  type LocaleId,
  type Scene,
  type VoiceConfig,
  type VoiceSynthesisResult,
} from "@revs/shared-types";
import {
  alignAudioToScenesAndWords,
  computeTtsCacheKey,
  stripVocalActingCues,
} from "./audio-aligner.ts";
import { base64ToBytes, bytesToBase64 } from "./binary-utils.ts";
import type { GeminiGenerateContentClient } from "./gemini-director.ts";
import { DEFAULT_AI_TIMEOUT_MS, withTimeout } from "./http-utils.ts";
import {
  GEMINI_TTS_FALLBACK,
  GEMINI_TTS_PRIMARY,
  getVoicePresetByName,
} from "./models.ts";
import { ProviderInvocationError, QuotaAndRetryGuard } from "./retry-guard.ts";
import {
  STANDARD_WAV_SAMPLE_RATE,
  concatWavSegments,
  isWavBuffer,
  normalizeRawPcm16BufferToWav,
  normalizeWavToStandard48kMono,
  sliceWavSegment,
} from "./wav-utils.ts";

export interface TtsSynthesisRequest {
  projectId: string;
  scenes: Scene[];
  hookVariants?: HookVariant[];
  enableAbHooks?: boolean;
  locale: LocaleId;
  voiceConfig: VoiceConfig;
  confirmRetryUncertain?: boolean;
  outputAudioPath?: string;
}

export interface GeminiTtsAdapterOptions {
  apiKey?: string;
  client?: GeminiGenerateContentClient;
  guard?: QuotaAndRetryGuard;
  primaryModel?: string;
  fallbackModel?: string;
  cache?: Map<string, VoiceSynthesisResult>;
}

export interface PreparedSingleShotNarration {
  promptText: string;
  normalizedScript: string;
  appendedHooks: HookVariant[];
  reusedHookMatch: { hook: HookVariant; sceneIndex: number } | null;
  hookScriptsForCache: string[];
}

function normalizeForComparison(text: string): string {
  return stripVocalActingCues(text).toLowerCase().replace(/\s+/g, " ").trim();
}

export function prepareSingleShotTtsPrompt(
  request: TtsSynthesisRequest
): PreparedSingleShotNarration {
  const sceneLines = request.scenes.map((scene) => {
    const base = (scene.normalizedSpokenText || scene.spokenText).trim();
    return scene.vocalActingCue && !base.startsWith("[")
      ? `[${scene.vocalActingCue}] ${base}`
      : base;
  });

  const normalizedScript = sceneLines.join("\n[pause 0.6s]\n");

  const hookSceneIndex = Math.max(
    0,
    request.scenes.findIndex((s) => s.beatRole === "hook")
  );
  const hookScene = request.scenes[hookSceneIndex];
  const hookSceneNorm = hookScene
    ? normalizeForComparison(hookScene.normalizedSpokenText || hookScene.spokenText)
    : "";

  const appendedHooks: HookVariant[] = [];
  let reusedHookMatch: { hook: HookVariant; sceneIndex: number } | null = null;

  if (request.enableAbHooks && request.hookVariants && request.hookVariants.length > 0) {
    for (const hook of request.hookVariants) {
      const hookNorm = normalizeForComparison(
        hook.normalizedSpokenText || hook.spokenText
      );
      if (!reusedHookMatch && hookScene && hookNorm.length > 0 && hookNorm === hookSceneNorm) {
        reusedHookMatch = { hook, sceneIndex: hookSceneIndex };
      } else {
        appendedHooks.push(hook);
      }
    }
  }

  const hookLines = appendedHooks.map((hook) => {
    const base = (hook.normalizedSpokenText || hook.spokenText).trim();
    return hook.vocalActingCue && !base.startsWith("[")
      ? `[${hook.vocalActingCue}] ${base}`
      : base;
  });

  const paceDirective =
    request.voiceConfig.speakingPace === "energetic"
      ? "Speak with crisp, upbeat, engaging short-form ad pacing."
      : request.voiceConfig.speakingPace === "relaxed"
        ? "Speak with calm, unhurried architectural walkthrough pacing."
        : "Speak with confident, natural modern real-estate presenter pacing.";

  const sections = [...sceneLines, ...hookLines];
  const promptText = [
    `Locale: ${request.locale}.`,
    `Style direction: ${request.voiceConfig.stylePrompt}. ${paceDirective}`,
    `Read each block aloud in order. Leave a clear ~0.6 second silent pause between every block separated by "---". Do NOT read bracketed stage cues or "---" aloud.`,
    ``,
    sections.join("\n---\n"),
  ].join("\n");

  return {
    promptText,
    normalizedScript,
    appendedHooks,
    reusedHookMatch,
    hookScriptsForCache: appendedHooks.map((h) => h.normalizedSpokenText || h.spokenText),
  };
}

function parseSampleRateFromMimeType(mimeType?: string): number {
  if (!mimeType) return 24000;
  const match = mimeType.match(/rate=(\d+)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 192000) {
      return parsed;
    }
  }
  return 24000;
}

function parseChannelsFromMimeType(mimeType?: string): number {
  if (!mimeType) return 1;
  const match = mimeType.match(/channels=(\d+)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 8) {
      return parsed;
    }
  }
  return 1;
}

export function resolveSafeGeminiVoiceName(
  requestedVoiceName: string | undefined,
  locale: LocaleId
): string {
  const matched = requestedVoiceName ? getVoicePresetByName(requestedVoiceName) : undefined;
  if (matched) {
    return matched.voiceName;
  }
  return locale === "id-ID" ? "Aoede" : "Kore";
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  if (chunks.length === 1) return chunks[0];
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export function extractNormalizedWavFromGeminiAudioResponse(response: {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: { data?: string; mimeType?: string };
      }>;
    };
  }>;
}): Uint8Array {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const audioParts = parts.filter(
    (p): p is { inlineData: { data: string; mimeType?: string } } =>
      typeof p.inlineData?.data === "string" && p.inlineData.data.length > 0
  );

  if (audioParts.length === 0) {
    throw new Error("Gemini TTS response did not include inline audio data.");
  }

  const decodedParts = audioParts.map((part) => ({
    bytes: base64ToBytes(part.inlineData.data),
    mimeType: (part.inlineData.mimeType ?? "").trim(),
  }));

  const allRawPcm = decodedParts.every(
    (p) => !isWavBuffer(p.bytes) && /audio\/(l16|pcm)/i.test(p.mimeType)
  );
  if (allRawPcm) {
    const firstRate = parseSampleRateFromMimeType(decodedParts[0].mimeType);
    const firstChannels = parseChannelsFromMimeType(decodedParts[0].mimeType);
    const uniformFormat = decodedParts.every(
      (p) =>
        parseSampleRateFromMimeType(p.mimeType) === firstRate &&
        parseChannelsFromMimeType(p.mimeType) === firstChannels
    );
    if (uniformFormat) {
      return normalizeRawPcm16BufferToWav(
        concatUint8Arrays(decodedParts.map((p) => p.bytes)),
        firstRate,
        firstChannels,
        STANDARD_WAV_SAMPLE_RATE
      );
    }
  }

  const wavSegments: Uint8Array[] = [];
  for (const part of decodedParts) {
    if (/audio\/wav|audio\/x-wav/i.test(part.mimeType) || isWavBuffer(part.bytes)) {
      wavSegments.push(normalizeWavToStandard48kMono(part.bytes));
    } else if (/audio\/(l16|pcm)/i.test(part.mimeType)) {
      const sourceRate = parseSampleRateFromMimeType(part.mimeType);
      const sourceChannels = parseChannelsFromMimeType(part.mimeType);
      wavSegments.push(
        normalizeRawPcm16BufferToWav(
          part.bytes,
          sourceRate,
          sourceChannels,
          STANDARD_WAV_SAMPLE_RATE
        )
      );
    } else {
      throw new Error(
        `Unsupported Gemini TTS audio MIME type "${part.mimeType || "(missing)"}"; expected WAV or raw PCM (audio/L16 or audio/pcm).`
      );
    }
  }

  return wavSegments.length === 1
    ? wavSegments[0]
    : concatWavSegments(wavSegments, { targetSampleRateHz: STANDARD_WAV_SAMPLE_RATE });
}

export async function finalizeVoiceSynthesisFromWav(params: {
  wavBuffer: Uint8Array;
  request: TtsSynthesisRequest;
  prepared: PreparedSingleShotNarration;
  cacheKey: string;
  modelUsed: string;
}): Promise<VoiceSynthesisResult> {
  const aligned = alignAudioToScenesAndWords({
    wavBuffer: params.wavBuffer,
    scenes: params.request.scenes,
    hookVariants:
      params.prepared.appendedHooks.length > 0
        ? params.prepared.appendedHooks
        : undefined,
  });

  // If alternative hooks were appended after the main scenes, trim master audio to end of final scene
  const lastSceneTiming = aligned.sceneTimings[aligned.sceneTimings.length - 1];
  const masterEndMs =
    params.prepared.appendedHooks.length > 0 && lastSceneTiming
      ? lastSceneTiming.endMs
      : aligned.totalDurationMs;

  const masterWav =
    params.prepared.appendedHooks.length > 0 && lastSceneTiming
      ? sliceWavSegment(params.wavBuffer, 0, masterEndMs)
      : params.wavBuffer;

  const hookVariantTimings: HookVariantTimingsMap | undefined =
    params.request.enableAbHooks &&
    (aligned.hookVariantTimings || params.prepared.reusedHookMatch)
      ? { ...(aligned.hookVariantTimings ?? {}) }
      : undefined;

  if (hookVariantTimings && params.prepared.reusedHookMatch) {
    const matchedTiming = aligned.sceneTimings[params.prepared.reusedHookMatch.sceneIndex];
    if (matchedTiming) {
      const hookWav = sliceWavSegment(
        params.wavBuffer,
        matchedTiming.startMs,
        matchedTiming.endMs
      );
      hookVariantTimings[params.prepared.reusedHookMatch.hook.id] = {
        startMs: matchedTiming.startMs,
        endMs: matchedTiming.endMs,
        audioBase64: bytesToBase64(hookWav),
      };
    }
  }

  return VoiceSynthesisResultSchema.parse({
    cacheKey: params.cacheKey,
    modelUsed: params.modelUsed,
    audioFormat: "wav",
    sampleRateHz: STANDARD_WAV_SAMPLE_RATE,
    totalDurationMs: masterEndMs,
    audioBase64: bytesToBase64(masterWav),
    sceneTimings: aligned.sceneTimings,
    ...(hookVariantTimings ? { hookVariantTimings } : {}),
    captionCues: aligned.captionCues,
    timingMode: aligned.timingMode,
  });
}

export class GeminiTtsAdapter {
  private readonly apiKey?: string;
  private readonly injectedClient?: GeminiGenerateContentClient;
  readonly guard: QuotaAndRetryGuard;
  private readonly primaryModel: string;
  private readonly fallbackModel: string;
  private readonly cache: Map<string, VoiceSynthesisResult>;

  constructor(options?: GeminiTtsAdapterOptions) {
    this.apiKey = options?.apiKey;
    this.injectedClient = options?.client;
    this.guard = options?.guard ?? new QuotaAndRetryGuard();
    this.primaryModel = options?.primaryModel ?? GEMINI_TTS_PRIMARY;
    this.fallbackModel = options?.fallbackModel ?? GEMINI_TTS_FALLBACK;
    this.cache = options?.cache ?? new Map<string, VoiceSynthesisResult>();
  }

  private resolveClient(): GeminiGenerateContentClient {
    if (this.injectedClient) {
      return this.injectedClient;
    }
    const key = this.apiKey?.trim();
    if (!key) {
      throw new Error("Gemini API key is required for GeminiTtsAdapter.");
    }
    return new GoogleGenAI({ apiKey: key }) as unknown as GeminiGenerateContentClient;
  }

  async synthesizeVoice(request: TtsSynthesisRequest): Promise<VoiceSynthesisResult> {
    if (request.scenes.length === 0) {
      throw new Error("Cannot synthesize voice for an empty scenes array.");
    }

    const hasSpokenText = request.scenes.some(
      (scene) =>
        stripVocalActingCues(scene.normalizedSpokenText || scene.spokenText).length > 0
    );
    if (!hasSpokenText) {
      throw new Error(
        "Cannot synthesize voice: spoken text is empty after stripping vocal acting cues."
      );
    }

    const effectiveVoiceName = resolveSafeGeminiVoiceName(
      request.voiceConfig.voiceName,
      request.locale
    );

    const prepared = prepareSingleShotTtsPrompt(request);
    const primaryCacheKey = computeTtsCacheKey({
      normalizedScript: prepared.normalizedScript,
      hookScripts: prepared.hookScriptsForCache,
      voiceName: effectiveVoiceName,
      stylePrompt: request.voiceConfig.stylePrompt,
      model: this.primaryModel,
    });

    const cached = this.cache.get(primaryCacheKey);
    if (cached) {
      return { ...cached };
    }

    const client = this.resolveClient();
    const modelCascade =
      this.primaryModel === this.fallbackModel
        ? [this.primaryModel]
        : [this.primaryModel, this.fallbackModel];
    let lastFallbackError: unknown;

    for (const model of modelCascade) {
      const modelCacheKey = computeTtsCacheKey({
        normalizedScript: prepared.normalizedScript,
        hookScripts: prepared.hookScriptsForCache,
        voiceName: effectiveVoiceName,
        stylePrompt: request.voiceConfig.stylePrompt,
        model,
      });

      const cachedForModel = this.cache.get(modelCacheKey);
      if (cachedForModel) {
        return { ...cachedForModel };
      }

      try {
        const { result: response } = await this.guard.execute(
          {
            projectId: request.projectId,
            stage: "tts",
            provider: "gemini",
            model,
            requestHash: primaryCacheKey,
            confirmRetryUncertain: request.confirmRetryUncertain,
          },
          async () =>
            withTimeout(
              () =>
                client.models.generateContent({
                  model,
                  contents: prepared.promptText,
                  config: {
                    responseModalities: ["AUDIO"],
                    speechConfig: {
                      voiceConfig: {
                        prebuiltVoiceConfig: {
                          voiceName: effectiveVoiceName,
                        },
                      },
                    },
                  },
                }),
              DEFAULT_AI_TIMEOUT_MS,
              `Gemini TTS (${model})`
            )
        );

        const wavBuffer = extractNormalizedWavFromGeminiAudioResponse(response);
        const result = await finalizeVoiceSynthesisFromWav({
          wavBuffer,
          request,
          prepared,
          cacheKey: modelCacheKey,
          modelUsed: model,
        });

        this.cache.set(modelCacheKey, result);
        return result;
      } catch (err) {
        if (err instanceof ProviderInvocationError) {
          if (err.classification.eligibleForFallback) {
            lastFallbackError = err;
            continue;
          }
          throw err;
        }
        throw err;
      }
    }

    throw lastFallbackError ?? new Error("All free-tier Gemini TTS models failed.");
  }
}
