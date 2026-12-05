export const DEFAULT_AI_TIMEOUT_MS = 60_000 as const;
export const DEFAULT_VERIFY_TIMEOUT_MS = 15_000 as const;

export type HttpFetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

function createTimeoutError(timeoutMs: number, label?: string): Error {
  const sec = Math.max(1, Math.round(timeoutMs / 1000));
  const prefix = label ? `${label} timed out` : "Request timed out";
  const err = new Error(`${prefix} after ${sec}s`);
  err.name = "TimeoutError";
  return err;
}

/**
 * Executes a `fetch` request bounded by an `AbortController` timeout.
 * Preserves and forwards aborts from a caller-provided `init.signal` and always
 * clears timers/listeners in `finally`.
 */
export async function fetchWithTimeout(
  url: string | URL | Request,
  init: RequestInit | undefined,
  timeoutMs: number,
  fetchFn?: HttpFetchLike
): Promise<Response> {
  const impl: HttpFetchLike =
    fetchFn ??
    (typeof globalThis.fetch === "function"
      ? globalThis.fetch.bind(globalThis)
      : (() => {
          throw new Error("No fetch implementation available in this environment.");
        }));

  if (
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0 ||
    typeof AbortController === "undefined"
  ) {
    return impl(url, init);
  }

  const controller = new AbortController();
  const callerSignal = init?.signal;
  let onCallerAbort: (() => void) | undefined;

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort(callerSignal.reason);
    } else {
      onCallerAbort = () => controller.abort(callerSignal.reason);
      callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }

  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(createTimeoutError(timeoutMs));
  }, timeoutMs);

  try {
    return await impl(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw createTimeoutError(timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (callerSignal && onCallerAbort) {
      callerSignal.removeEventListener("abort", onCallerAbort);
    }
  }
}

/**
 * Bounds an arbitrary async SDK call (such as `@google/genai`) with a timeout,
 * clearing the timer cleanly in `finally`.
 */
export async function withTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  label?: string
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return operation(new AbortController().signal);
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const timeoutErr = createTimeoutError(timeoutMs, label);
      controller.abort(timeoutErr);
      reject(timeoutErr);
    }, timeoutMs);
  });

  try {
    return await Promise.race([operation(controller.signal), timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Returns `false` for model families that reject or deprecate the `temperature`
 * parameter (HTTP 400 Unsupported parameter):
 * - OpenAI GPT-6.x and reasoning `o1` / `o3` / `o4` models
 * - Anthropic Claude 4.7+ / 5 / 5.5+ (including OpenRouter `anthropic/claude-*`)
 * - Gemini 4 models (`gemini-4*`)
 */
export function supportsTemperatureParam(modelId: string): boolean {
  const trimmed = modelId.trim().toLowerCase();
  if (!trimmed) return true;

  // Strip provider prefix (e.g. "anthropic/", "openai/", "google/", "models/")
  const withoutProvider = trimmed.includes("/")
    ? trimmed.slice(trimmed.lastIndexOf("/") + 1)
    : trimmed;
  // Strip OpenRouter routing suffix (e.g. ":thinking", ":free")
  const bare = withoutProvider.includes(":")
    ? withoutProvider.slice(0, withoutProvider.indexOf(":"))
    : withoutProvider;

  // OpenAI GPT-6.x
  if (/^gpt-6(?=$|[.\-_])/.test(bare)) {
    return false;
  }

  // OpenAI o1 / o3 / o4 reasoning models
  if (/^o[134](?=$|[.\-_])/.test(bare)) {
    return false;
  }

  // Anthropic Claude 4.7+ / 5 / 5.5+ (handles both claude-sonnet-5-5, claude-sonnet-5.5,
  // claude-opus-4-7, claude-4.7-sonnet, claude-5, without capturing 8-digit release dates)
  const claudeMatch = bare.match(
    /^claude-(?:(?:opus|sonnet|haiku)-)?(\d+)(?:[.\-](\d{1,2})(?=$|[.\-_]))?(?=$|[.\-_])/
  );
  if (claudeMatch) {
    const major = Number(claudeMatch[1]);
    const minor = claudeMatch[2] !== undefined ? Number(claudeMatch[2]) : 0;
    if (major >= 5 || (major === 4 && minor >= 7)) {
      return false;
    }
  }

  // Gemini 4 models
  if (/^gemini-4(?=$|[.\-_])/.test(bare)) {
    return false;
  }

  return true;
}
