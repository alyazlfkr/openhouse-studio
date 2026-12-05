import { computeSha256BytesHex, computeSha256Hex } from "@revs/ai-providers";

/**
 * Pure-TypeScript synchronous SHA-256 hex digest for raw bytes.
 */
export function sha256BytesHex(bytes: Uint8Array): string {
  return computeSha256BytesHex(bytes);
}

/**
 * Pure-TypeScript synchronous SHA-256 hex digest for a UTF-8 string.
 */
export function sha256StringHex(text: string): string {
  return computeSha256Hex(text);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

/**
 * Computes a SHA-256 hex digest of a browser `Blob` / `File`.
 * Uses hardware-accelerated Web Crypto (`crypto.subtle.digest`) when available,
 * and falls back seamlessly to pure-TS `sha256BytesHex` otherwise.
 */
export async function hashBlobSha256(blob: Blob): Promise<string> {
  const arrayBuffer = await blob.arrayBuffer();
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.subtle !== "undefined" &&
    typeof globalThis.crypto.subtle.digest === "function"
  ) {
    try {
      const digest = await globalThis.crypto.subtle.digest("SHA-256", arrayBuffer);
      return bytesToHex(new Uint8Array(digest));
    } catch {
      // Fallback to pure-TS SHA-256 on restricted/non-secure contexts
    }
  }
  return sha256BytesHex(new Uint8Array(arrayBuffer));
}
