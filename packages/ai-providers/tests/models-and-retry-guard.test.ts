import { describe, expect, it } from "vitest";
import {
  CURATED_FREE_GEMINI_MODELS,
  GEMINI_CREATIVE_FALLBACK,
  GEMINI_CREATIVE_PRIMARY,
  GEMINI_CREATIVE_PRIMARY_THINKING_LEVEL,
  GEMINI_TTS_FALLBACK,
  GEMINI_TTS_PRIMARY,
  GEMINI_VOICE_PRESETS,
  ProviderInvocationError,
  QuotaAndRetryGuard,
  UncertainReceiptBlockedError,
  classifyProviderError,
  fetchWithTimeout,
  getVoicePresetByName,
  listAvailableFreeGeminiModels,
  supportsTemperatureParam,
} from "../src/index.ts";

describe("models.ts — Dec 2026 Free-Tier Gemini catalog & voices", () => {
  it("exports exact verified Dec 2026 free-tier model constants", () => {
    expect(GEMINI_CREATIVE_PRIMARY).toBe("gemini-4-hydrogen");
    expect(GEMINI_CREATIVE_PRIMARY_THINKING_LEVEL).toBe("low");
    expect(GEMINI_CREATIVE_FALLBACK).toBe("gemini-3.8-flash");
    expect(GEMINI_TTS_PRIMARY).toBe("gemini-3.8-flash-tts");
    expect(GEMINI_TTS_FALLBACK).toBe("gemini-3.8-flash-lite-tts");
  });

  it("provides bilingual curated voice presets with style guidance", () => {
    expect(GEMINI_VOICE_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const preset of GEMINI_VOICE_PRESETS) {
      expect(preset.labels["id-ID"].length).toBeGreaterThan(3);
      expect(preset.labels["en-US"].length).toBeGreaterThan(3);
      expect(preset.adStyleGuidance["id-ID"].length).toBeGreaterThan(10);
      expect(preset.adStyleGuidance["en-US"].length).toBeGreaterThan(10);
    }
    expect(getVoicePresetByName("aoede")?.voiceName).toBe("Aoede");
    expect(getVoicePresetByName("Kore")?.voiceName).toBe("Kore");
  });

  it("filters discovered models and preserves priority order", async () => {
    async function* mockModelPager() {
      yield { name: "models/text-embedding-004", supportedActions: ["embedContent"] };
      yield { name: "models/imagen-4.0-generate-001", supportedActions: ["predict"] };
      yield { name: "models/gemini-3.8-flash-lite-tts", supportedActions: ["generateContent"] };
      yield { name: "models/gemini-3.8-flash", supportedActions: ["generateContent"] };
      yield { name: "models/gemini-4-hydrogen", supportedActions: ["generateContent"] };
      yield { name: "models/gemini-3.8-flash-tts", supportedActions: ["generateContent"] };
      yield { name: "models/gemini-1.5-pro", supportedActions: ["generateContent"] };
    }

    const models = await listAvailableFreeGeminiModels("test-key", {
      client: {
        models: {
          list: async () => mockModelPager(),
        },
      },
    });

    expect(models.map((m) => m.id)).toEqual([
      "gemini-4-hydrogen",
      "gemini-3.8-flash",
      "gemini-3.8-flash-tts",
      "gemini-3.8-flash-lite-tts",
    ]);
  });

  it("falls back to curated free model list when API key is blank or list call throws", async () => {
    const emptyKeyModels = await listAvailableFreeGeminiModels("");
    expect(emptyKeyModels).toEqual(CURATED_FREE_GEMINI_MODELS);

    const erroredModels = await listAvailableFreeGeminiModels("bad-key", {
      client: {
        models: {
          list: async () => {
            throw new Error("Network down");
          },
        },
      },
    });
    expect(erroredModels).toEqual(CURATED_FREE_GEMINI_MODELS);
  });
});

describe("retry-guard.ts — QuotaAndRetryGuard & error classification", () => {
  it("classifies 429/RESOURCE_EXHAUSTED, 400/401/403, and post-dispatch timeouts strictly", () => {
    const quotaErr = classifyProviderError(
      Object.assign(new Error("Quota exceeded"), { status: 429, code: "RESOURCE_EXHAUSTED" })
    );
    expect(quotaErr.category).toBe("quota_exceeded");
    expect(quotaErr.eligibleForFallback).toBe(true);
    expect(quotaErr.receiptStatus).toBe("failed");

    for (const status of [400, 401, 403]) {
      const clientErr = classifyProviderError(
        Object.assign(new Error(`HTTP ${status} error`), { status })
      );
      expect(clientErr.category).toBe("client_error");
      expect(clientErr.eligibleForFallback).toBe(false);
      expect(clientErr.safeToRetryAfterFix).toBe(true);
      expect(clientErr.receiptStatus).toBe("failed");
    }

    const timeoutErr = classifyProviderError(
      Object.assign(new Error("socket hang up"), { code: "ECONNRESET" })
    );
    expect(timeoutErr.category).toBe("uncertain_network");
    expect(timeoutErr.receiptStatus).toBe("uncertain");
    expect(timeoutErr.blocksAutoRetry).toBe(true);
  });

  it("blocks automatic retry after an uncertain receipt until confirmRetryUncertain is true", async () => {
    const transitions: string[] = [];
    const guard = new QuotaAndRetryGuard({
      onReceiptChange: (r) => transitions.push(`${r.model}:${r.status}`),
    });

    const baseParams = {
      projectId: "proj-1",
      stage: "tts" as const,
      provider: "gemini" as const,
      model: GEMINI_TTS_PRIMARY,
      requestHash: "hash-abc",
    };

    // First attempt drops connection post-dispatch -> uncertain
    await expect(
      guard.execute(baseParams, async () => {
        const err = new Error("Request timed out") as Error & { code?: string };
        err.code = "ETIMEDOUT";
        throw err;
      })
    ).rejects.toBeInstanceOf(ProviderInvocationError);

    const afterDrop = guard.listReceipts("proj-1");
    expect(afterDrop).toHaveLength(1);
    expect(afterDrop[0].status).toBe("uncertain");

    // Second automatic attempt WITHOUT confirmRetryUncertain -> MUST be blocked!
    let executed = false;
    await expect(
      guard.execute(baseParams, async () => {
        executed = true;
        return "ok";
      })
    ).rejects.toBeInstanceOf(UncertainReceiptBlockedError);
    expect(executed).toBe(false);

    // Explicit retry WITH confirmRetryUncertain: true -> allowed & succeeds!
    const { result, receipt } = await guard.execute(
      { ...baseParams, confirmRetryUncertain: true },
      async () => "recovered-audio"
    );

    expect(result).toBe("recovered-audio");
    expect(receipt.status).toBe("succeeded");
    expect(guard.listReceipts("proj-1")).toHaveLength(2);
    expect(transitions).toEqual([
      `${GEMINI_TTS_PRIMARY}:pending`,
      `${GEMINI_TTS_PRIMARY}:uncertain`,
      `${GEMINI_TTS_PRIMARY}:pending`,
      `${GEMINI_TTS_PRIMARY}:succeeded`,
    ]);
  });

  it("allows immediate retry after a 401 client error is fixed", async () => {
    const guard = new QuotaAndRetryGuard();
    const params = {
      projectId: "proj-2",
      stage: "creative-director" as const,
      provider: "gemini" as const,
      model: GEMINI_CREATIVE_PRIMARY,
      requestHash: "hash-client-err",
    };

    await expect(
      guard.execute(params, async () => {
        const err = new Error("API key invalid") as Error & { status?: number };
        err.status = 401;
        throw err;
      })
    ).rejects.toBeInstanceOf(ProviderInvocationError);

    expect(guard.listReceipts("proj-2")[0].status).toBe("failed");

    const { result, receipt } = await guard.execute(params, async () => "fixed-ok");
    expect(result).toBe("fixed-ok");
    expect(receipt.status).toBe("succeeded");
  });

  it("classifies 404/NOT_FOUND and 500/502/503 as fallback-eligible without blocking retries, and 422 as client_error", () => {
    const notFound = classifyProviderError(new Error("HTTP 404: models/old-model is not found"));
    expect(notFound.category).toBe("model_not_found");
    expect(notFound.httpStatus).toBe(404);
    expect(notFound.eligibleForFallback).toBe(true);
    expect(notFound.blocksAutoRetry).toBe(false);
    expect(notFound.receiptStatus).toBe("failed");

    const notFoundCode = classifyProviderError(
      Object.assign(new Error("Model missing"), { code: "NOT_FOUND" })
    );
    expect(notFoundCode.category).toBe("model_not_found");
    expect(notFoundCode.eligibleForFallback).toBe(true);

    // DNS ENOTFOUND must remain uncertain_network (not model_not_found)
    const dnsErr = classifyProviderError(
      Object.assign(new Error("getaddrinfo ENOTFOUND api.example.com"), { code: "ENOTFOUND" })
    );
    expect(dnsErr.category).toBe("uncertain_network");
    expect(dnsErr.blocksAutoRetry).toBe(true);

    for (const status of [500, 502, 503]) {
      const transient = classifyProviderError(new Error(`Upstream returned ${status}`));
      expect(transient.category).toBe("server_transient");
      expect(transient.httpStatus).toBe(status);
      expect(transient.eligibleForFallback).toBe(true);
      expect(transient.blocksAutoRetry).toBe(false);
      expect(transient.receiptStatus).toBe("failed");
    }

    const unprocessable = classifyProviderError(new Error("HTTP 422 validation failed"));
    expect(unprocessable.category).toBe("client_error");
    expect(unprocessable.httpStatus).toBe(422);
    expect(unprocessable.eligibleForFallback).toBe(false);
    expect(unprocessable.blocksAutoRetry).toBe(false);
  });

  it("supportsTemperatureParam omits temperature on GPT-6.x, o1/o3/o4, Claude 4.7+/5.x, and Gemini 4", () => {
    for (const unsupported of [
      "gpt-6.2-sol",
      "gpt-6.1-terra",
      "gpt-6-luna",
      "openai/gpt-6.2-sol",
      "o1",
      "o3-mini",
      "o4-mini",
      "claude-opus-4-7",
      "claude-sonnet-4.7",
      "claude-sonnet-5-5",
      "claude-opus-5-5",
      "claude-haiku-5-5",
      "anthropic/claude-sonnet-5.5",
      "anthropic/claude-sonnet-5.5:thinking",
      "gemini-4-hydrogen",
      "google/gemini-4-neon",
    ]) {
      expect(supportsTemperatureParam(unsupported), unsupported).toBe(false);
    }

    for (const supported of [
      "claude-sonnet-4-6",
      "claude-opus-4-20250514",
      "claude-3-5-sonnet-20241022",
      "gemini-3.8-flash",
      "gpt-4o",
      "qwen/qwen3.8-27b",
      "qwen3:14b",
    ]) {
      expect(supportsTemperatureParam(supported), supported).toBe(true);
    }
  });

  it("fetchWithTimeout aborts stalled requests with TimeoutError and propagates caller signal", async () => {
    await expect(
      fetchWithTimeout(
        "https://example.test/hang",
        { method: "GET" },
        30,
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(init.signal?.reason ?? new Error("aborted"));
            });
          })
      )
    ).rejects.toThrow(/timed out/i);

    const caller = new AbortController();
    caller.abort(new Error("user cancelled"));
    let sawAborted = false;
    await expect(
      fetchWithTimeout("https://example.test/cancel", { signal: caller.signal }, 5000, async (_u, init) => {
        sawAborted = Boolean(init?.signal?.aborted);
        throw new Error("cancelled");
      })
    ).rejects.toThrow(/cancelled/);
    expect(sawAborted).toBe(true);
  });
});
