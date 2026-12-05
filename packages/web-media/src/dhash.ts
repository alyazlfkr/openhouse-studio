const DHASH_WIDTH = 9;
const DHASH_HEIGHT = 8;
const DHASH_PIXEL_COUNT = DHASH_WIDTH * DHASH_HEIGHT;

const NIBBLE_POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4] as const;

/**
 * Downsamples an arbitrary grayscale buffer (`width x height`) into a 9x8 buffer
 * using box/area averaging for perceptual dHash stability.
 */
export function downsampleGrayTo9x8(
  gray: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  if (width <= 0 || height <= 0 || gray.length < width * height) {
    throw new Error(`Invalid grayscale frame dimensions ${width}x${height} for buffer length ${gray.length}`);
  }

  const out = new Uint8Array(DHASH_PIXEL_COUNT);

  for (let dstY = 0; dstY < DHASH_HEIGHT; dstY += 1) {
    const y0 = Math.floor((dstY * height) / DHASH_HEIGHT);
    const y1 = Math.max(y0 + 1, Math.floor(((dstY + 1) * height) / DHASH_HEIGHT));

    for (let dstX = 0; dstX < DHASH_WIDTH; dstX += 1) {
      const x0 = Math.floor((dstX * width) / DHASH_WIDTH);
      const x1 = Math.max(x0 + 1, Math.floor(((dstX + 1) * width) / DHASH_WIDTH));

      let sum = 0;
      let count = 0;
      for (let y = y0; y < y1 && y < height; y += 1) {
        const rowOffset = y * width;
        for (let x = x0; x < x1 && x < width; x += 1) {
          sum += gray[rowOffset + x];
          count += 1;
        }
      }
      out[dstY * DHASH_WIDTH + dstX] = count > 0 ? Math.round(sum / count) : 0;
    }
  }

  return out;
}

/**
 * Computes a 64-bit horizontal difference hash (dHash) from a 9x8 grayscale buffer.
 * Returns a fixed-width 16-character lowercase hexadecimal string.
 */
export function computeDHashFromGray9x8(gray9x8: Uint8Array): string {
  if (gray9x8.length < DHASH_PIXEL_COUNT) {
    throw new Error(
      `computeDHashFromGray9x8 requires at least ${DHASH_PIXEL_COUNT} bytes (9x8), received ${gray9x8.length}`,
    );
  }

  let bits = 0n;
  for (let y = 0; y < DHASH_HEIGHT; y += 1) {
    const rowStart = y * DHASH_WIDTH;
    for (let x = 0; x < DHASH_WIDTH - 1; x += 1) {
      bits <<= 1n;
      if (gray9x8[rowStart + x] > gray9x8[rowStart + x + 1]) {
        bits |= 1n;
      }
    }
  }

  return bits.toString(16).padStart(16, "0");
}

/**
 * Convenience helper that downsamples any grayscale frame to 9x8 and computes its 64-bit dHash hex.
 */
export function computeDHashFromGrayFrame(
  gray: Uint8Array,
  width: number,
  height: number,
): string {
  const gray9x8 = downsampleGrayTo9x8(gray, width, height);
  return computeDHashFromGray9x8(gray9x8);
}

/**
 * Computes the bitwise Hamming distance (0..64) between two 16-character hex dHash strings.
 */
export function hammingDistanceHex(hexA: string, hexB: string): number {
  const a = hexA.trim().toLowerCase();
  const b = hexB.trim().toLowerCase();

  if (a.length !== b.length || a.length === 0 || !/^[0-9a-f]+$/.test(a) || !/^[0-9a-f]+$/.test(b)) {
    throw new Error(`Invalid hex hash pair: "${hexA}" vs "${hexB}"`);
  }

  let distance = 0;
  for (let i = 0; i < a.length; i += 1) {
    const nibA = parseInt(a[i], 16);
    const nibB = parseInt(b[i], 16);
    distance += NIBBLE_POPCOUNT[nibA ^ nibB];
  }

  return distance;
}

/**
 * Returns `true` when two consecutive shots are perceptually too similar (Hamming distance <= threshold),
 * indicating a potential jump cut if sequenced back-to-back.
 */
export function isPotentialJumpCut(
  hexA: string,
  hexB: string,
  threshold = 10,
): boolean {
  return hammingDistanceHex(hexA, hexB) <= threshold;
}
