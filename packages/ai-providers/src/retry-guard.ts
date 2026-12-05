import type { ProviderReceipt, VoiceProvider } from "@revs/shared-types";
import { generateUniqueId } from "./binary-utils.ts";

export type ProviderErrorCategory =
  | "quota_exceeded"
  | "client_error"
  | "model_not_found"
  | "uncertain_network"
  | "server_transient";

export interface ClassifiedProviderError {
  category: ProviderErrorCategory;
  httpStatus?: number;
  code?: string;
  message: string;
  receiptStatus: "failed" | "uncertain";
  eligibleForFallback: boolean;
  safeToRetryAfterFix: boolean;
  blocksAutoRetry: boolean;
}

export class UncertainReceiptBlockedError extends Error {
  readonly code = "UNCERTAIN_RECEIPT_RETRY_BLOCKED" as const;
  readonly blockingReceipt: ProviderReceipt;

  constructor(receipt: ProviderReceipt) {
    super(
      `Automatic retry blocked: prior ${receipt.stage} request (${receipt.id}, model=${receipt.model}) ended in uncertain state (${receipt.errorMessage ?? "network interruption"}). Pass confirmRetryUncertain: true to explicitly retry.`
    );
    this.name = "UncertainReceiptBlockedError";
    this.blockingReceipt = receipt;
  }
}

export class ProviderInvocationError extends Error {
  readonly classification: ClassifiedProviderError;
  readonly receipt: ProviderReceipt;
  readonly causeError: unknown;

  constructor(
    classification: ClassifiedProviderError,
    receipt: ProviderReceipt,
    causeError: unknown
  ) {
    super(classification.message);
    this.name = "ProviderInvocationError";
    this.classification = classification;
    this.receipt = receipt;
    this.causeError = causeError;
  }
}

interface ErrorShape {
  status?: number;
  statusCode?: number;
  code?: string | number;
  name?: string;
  message?: string;
  error?: {
    code?: number | string;
    status?: string;
    message?: string;
  };
  response?: {
    status?: number;
  };
  cause?: unknown;
}

function extractHttpStatus(err: ErrorShape): number | undefined {
  const candidates = [
    err.status,
    err.statusCode,
    err.response?.status,
    typeof err.error?.code === "number" ? err.error.code : undefined,
    typeof err.code === "number" ? err.code : undefined,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  const msg = err.message ?? "";
  const statusMatch = msg.match(/\b(400|401|403|404|422|429|500|502|503|504)\b/);
  if (statusMatch) {
    return Number(statusMatch[1]);
  }
  return undefined;
}

function extractErrorCode(err: ErrorShape): string | undefined {
  if (typeof err.error?.status === "string" && err.error.status.length > 0) {
    return err.error.status;
  }
  if (typeof err.code === "string" && err.code.length > 0) {
    return err.code;
  }
  if (err.cause && typeof err.cause === "object") {
    const causeCode = (err.cause as ErrorShape).code;
    if (typeof causeCode === "string" && causeCode.length > 0) {
      return causeCode;
    }
  }
  return undefined;
}

function extractMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name;
  }
  if (error && typeof error === "object") {
    const obj = error as ErrorShape;
    if (typeof obj.message === "string" && obj.message.length > 0) {
      return obj.message;
    }
    if (typeof obj.error?.message === "string" && obj.error.message.length > 0) {
      return obj.error.message;
    }
  }
  return String(error ?? "Unknown provider error");
}

const NETWORK_CODE_PATTERN =
  /^(ETIMEDOUT|ECONNRESET|ECONNABORTED|EPIPE|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|EAI_AGAIN|UND_ERR_SOCKET|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|UND_ERR_CONNECT_TIMEOUT|ABORT_ERR)$/i;

const NETWORK_MESSAGE_PATTERN =
  /(timed?\s*out|timeout|socket hang up|network\s*(error|drop|lost|failure)|fetch failed|connection\s*(reset|closed|dropped|aborted)|aborted|econnreset|etimedout|unexpected eof|stream closed)/i;

const QUOTA_MESSAGE_PATTERN =
  /(resource_exhausted|quota\s*(exceeded|exhausted|limit)|rate\s*limit|too many requests|429)/i;

const CLIENT_ERROR_CODE_PATTERN =
  /^(INVALID_ARGUMENT|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_INVALID|FAILED_PRECONDITION)$/i;

const CLIENT_ERROR_MESSAGE_PATTERN =
  /(api[_\s-]?key\s*(invalid|not valid|missing|expired)|unauthorized|forbidden|permission denied|invalid argument|bad request)/i;

const MODEL_NOT_FOUND_MESSAGE_PATTERN =
  /(model\s+[^\n]*not\s+found|is\s+not\s+found\s+for\s+api\s+version|\bnot_found\b|does\s+not\s+exist)/i;

const SERVER_TRANSIENT_CODE_PATTERN = /^(UNAVAILABLE|INTERNAL|SERVICE_UNAVAILABLE|BAD_GATEWAY)$/i;

export function classifyProviderError(error: unknown): ClassifiedProviderError {
  const shape = (error && typeof error === "object" ? error : {}) as ErrorShape;
  const httpStatus = extractHttpStatus(shape);
  const code = extractErrorCode(shape);
  const message = extractMessage(error);
  const errorName = shape.name ?? "";

  // 1. Strict 429 / RESOURCE_EXHAUSTED classification -> eligible for fallback model
  if (
    httpStatus === 429 ||
    code === "RESOURCE_EXHAUSTED" ||
    QUOTA_MESSAGE_PATTERN.test(message)
  ) {
    return {
      category: "quota_exceeded",
      httpStatus: httpStatus ?? 429,
      code: code ?? "RESOURCE_EXHAUSTED",
      message,
      receiptStatus: "failed",
      eligibleForFallback: true,
      safeToRetryAfterFix: true,
      blocksAutoRetry: false,
    };
  }

  // 2. Strict 400 / 401 / 403 / 422 classification -> failed, not eligible for fallback, safe to fix & retry
  if (
    httpStatus === 400 ||
    httpStatus === 401 ||
    httpStatus === 403 ||
    httpStatus === 422 ||
    (code && CLIENT_ERROR_CODE_PATTERN.test(code)) ||
    CLIENT_ERROR_MESSAGE_PATTERN.test(message)
  ) {
    return {
      category: "client_error",
      httpStatus,
      code,
      message,
      receiptStatus: "failed",
      eligibleForFallback: false,
      safeToRetryAfterFix: true,
      blocksAutoRetry: false,
    };
  }

  // 3. HTTP 404 / NOT_FOUND (distinct from DNS ENOTFOUND) -> eligible for fallback model
  const isNetworkCode = Boolean(code && NETWORK_CODE_PATTERN.test(code));
  if (
    !isNetworkCode &&
    (httpStatus === 404 ||
      code?.toUpperCase() === "NOT_FOUND" ||
      MODEL_NOT_FOUND_MESSAGE_PATTERN.test(message))
  ) {
    return {
      category: "model_not_found",
      httpStatus: httpStatus ?? 404,
      code: code ?? "NOT_FOUND",
      message,
      receiptStatus: "failed",
      eligibleForFallback: true,
      safeToRetryAfterFix: true,
      blocksAutoRetry: false,
    };
  }

  // 4. Transient upstream server errors (500 / 502 / 503) -> eligible for fallback model
  if (
    !isNetworkCode &&
    (httpStatus === 500 ||
      httpStatus === 502 ||
      httpStatus === 503 ||
      (code && SERVER_TRANSIENT_CODE_PATTERN.test(code)))
  ) {
    return {
      category: "server_transient",
      httpStatus,
      code,
      message,
      receiptStatus: "failed",
      eligibleForFallback: true,
      safeToRetryAfterFix: true,
      blocksAutoRetry: false,
    };
  }

  // 5. Post-dispatch network drop / timeout / 504 -> uncertain, blocks auto-retry!
  if (
    httpStatus === 504 ||
    httpStatus === 408 ||
    errorName === "AbortError" ||
    errorName === "TimeoutError" ||
    (code && NETWORK_CODE_PATTERN.test(code)) ||
    NETWORK_MESSAGE_PATTERN.test(message)
  ) {
    return {
      category: "uncertain_network",
      httpStatus,
      code,
      message,
      receiptStatus: "uncertain",
      eligibleForFallback: false,
      safeToRetryAfterFix: false,
      blocksAutoRetry: true,
    };
  }

  // 4. Unknown post-dispatch transport/server error without clear pre-execution rejection -> uncertain
  return {
    category: "uncertain_network",
    httpStatus,
    code,
    message,
    receiptStatus: "uncertain",
    eligibleForFallback: false,
    safeToRetryAfterFix: false,
    blocksAutoRetry: true,
  };
}

export interface BeginAttemptParams {
  projectId: string;
  stage: ProviderReceipt["stage"];
  provider: VoiceProvider;
  model: string;
  requestHash: string;
  confirmRetryUncertain?: boolean;
}

export interface GuardCheckResult {
  allowed: boolean;
  blockingReceipt?: ProviderReceipt;
  reason?: string;
}

export interface QuotaAndRetryGuardOptions {
  initialReceipts?: ProviderReceipt[];
  onReceiptChange?: (receipt: ProviderReceipt) => void;
  now?: () => Date;
}

export class QuotaAndRetryGuard {
  private readonly receipts = new Map<string, ProviderReceipt>();
  private readonly receiptOrder: string[] = [];
  private readonly onReceiptChange?: (receipt: ProviderReceipt) => void;
  private readonly now: () => Date;

  constructor(options?: QuotaAndRetryGuardOptions) {
    this.onReceiptChange = options?.onReceiptChange;
    this.now = options?.now ?? (() => new Date());
    if (options?.initialReceipts) {
      for (const receipt of options.initialReceipts) {
        const copy = { ...receipt };
        this.receipts.set(copy.id, copy);
        this.receiptOrder.push(copy.id);
      }
    }
  }

  canDispatch(params: {
    projectId: string;
    stage: ProviderReceipt["stage"];
    requestHash: string;
    confirmRetryUncertain?: boolean;
  }): GuardCheckResult {
    const matching = this.getMatchingReceipts(
      params.projectId,
      params.stage,
      params.requestHash
    );
    const latest = matching[matching.length - 1];
    if (!latest) {
      return { allowed: true };
    }

    if (latest.status === "uncertain" && !params.confirmRetryUncertain) {
      return {
        allowed: false,
        blockingReceipt: { ...latest },
        reason:
          "Previous attempt ended in uncertain state; set confirmRetryUncertain: true to explicitly retry.",
      };
    }

    if (latest.status === "pending" && !params.confirmRetryUncertain) {
      return {
        allowed: false,
        blockingReceipt: { ...latest },
        reason: "An identical attempt is already pending.",
      };
    }

    return { allowed: true };
  }

  beginAttempt(params: BeginAttemptParams): ProviderReceipt {
    const check = this.canDispatch(params);
    if (!check.allowed && check.blockingReceipt) {
      throw new UncertainReceiptBlockedError(check.blockingReceipt);
    }

    const receipt: ProviderReceipt = {
      id: generateUniqueId("rcpt"),
      projectId: params.projectId,
      stage: params.stage,
      provider: params.provider,
      model: params.model,
      status: "pending",
      requestHash: params.requestHash,
      createdAt: this.now().toISOString(),
    };

    this.receipts.set(receipt.id, receipt);
    this.receiptOrder.push(receipt.id);
    this.emitChange(receipt);
    return { ...receipt };
  }

  markSucceeded(receiptId: string): ProviderReceipt {
    return this.transition(receiptId, "succeeded");
  }

  markFailed(receiptId: string, errorMessage: string): ProviderReceipt {
    return this.transition(receiptId, "failed", errorMessage);
  }

  markUncertain(receiptId: string, errorMessage: string): ProviderReceipt {
    return this.transition(receiptId, "uncertain", errorMessage);
  }

  recordError(
    receiptId: string,
    error: unknown
  ): { receipt: ProviderReceipt; classification: ClassifiedProviderError } {
    const classification = classifyProviderError(error);
    const receipt =
      classification.receiptStatus === "uncertain"
        ? this.markUncertain(receiptId, classification.message)
        : this.markFailed(receiptId, classification.message);
    return { receipt, classification };
  }

  async execute<T>(
    params: BeginAttemptParams,
    fn: (receipt: ProviderReceipt) => Promise<T>
  ): Promise<{ result: T; receipt: ProviderReceipt }> {
    const pending = this.beginAttempt(params);
    try {
      const result = await fn(pending);
      const completed = this.markSucceeded(pending.id);
      return { result, receipt: completed };
    } catch (error) {
      const { receipt, classification } = this.recordError(pending.id, error);
      throw new ProviderInvocationError(classification, receipt, error);
    }
  }

  getReceipt(receiptId: string): ProviderReceipt | undefined {
    const found = this.receipts.get(receiptId);
    return found ? { ...found } : undefined;
  }

  listReceipts(projectId?: string): ProviderReceipt[] {
    const result: ProviderReceipt[] = [];
    for (const id of this.receiptOrder) {
      const receipt = this.receipts.get(id);
      if (!receipt) continue;
      if (projectId && receipt.projectId !== projectId) continue;
      result.push({ ...receipt });
    }
    return result;
  }

  private getMatchingReceipts(
    projectId: string,
    stage: ProviderReceipt["stage"],
    requestHash: string
  ): ProviderReceipt[] {
    const matches: ProviderReceipt[] = [];
    for (const id of this.receiptOrder) {
      const r = this.receipts.get(id);
      if (
        r &&
        r.projectId === projectId &&
        r.stage === stage &&
        r.requestHash === requestHash
      ) {
        matches.push(r);
      }
    }
    return matches;
  }

  private transition(
    receiptId: string,
    nextStatus: "succeeded" | "failed" | "uncertain",
    errorMessage?: string
  ): ProviderReceipt {
    const existing = this.receipts.get(receiptId);
    if (!existing) {
      throw new Error(`ProviderReceipt not found: ${receiptId}`);
    }
    if (existing.status !== "pending") {
      throw new Error(
        `Invalid receipt transition from "${existing.status}" to "${nextStatus}" for ${receiptId}`
      );
    }

    const updated: ProviderReceipt = {
      ...existing,
      status: nextStatus,
      completedAt: this.now().toISOString(),
      ...(errorMessage !== undefined ? { errorMessage } : {}),
    };

    this.receipts.set(receiptId, updated);
    this.emitChange(updated);
    return { ...updated };
  }

  private emitChange(receipt: ProviderReceipt): void {
    if (this.onReceiptChange) {
      this.onReceiptChange({ ...receipt });
    }
  }
}
