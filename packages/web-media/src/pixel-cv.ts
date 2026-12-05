import type {
  AssetAnalysis,
  FocalPoint,
  MediaAsset,
  SafeZoneMap,
  SafeZoneMetric,
  TextZoneBand,
} from "@revs/shared-types";
import { computeDHashFromGrayFrame } from "./dhash.ts";
import { type CameraMotionEstimate, estimateCameraMotion } from "./optical-flow.ts";
import { detectMediaKind, inferRoomCategory } from "./room-classifier.ts";
import { hashBlobSha256 } from "./sha256.ts";

export const CV_FRAME_WIDTH = 90;
export const CV_FRAME_HEIGHT = 160;
export const GRAY_FRAME_SIZE = 96;
export const DEFAULT_MAX_SAMPLE_FRAMES = 16;

export interface RgbaFrame {
  rgba: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
  timestampMs?: number;
}

export interface ColorProfile {
  colorTemperature: "warm" | "neutral" | "cool";
  dominantHex: string;
  saturationScore: number;
}

export interface IngestBrowserFilesOptions {
  maxFrames?: number;
  onProgress?: (completed: number, total: number, fileName: string) => void;
}

interface FrameQualitySample {
  timestampMs: number;
  sharpnessScore: number;
  exposureScore: number;
  saturationScore: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function byteToHex(value: number): string {
  return clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0").toUpperCase();
}

/**
 * Converts an RGBA8888 frame buffer into Rec.709 grayscale luminance.
 */
export function rgbaToLuma(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const pixelCount = width * height;
  const luma = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4;
    luma[i] = Math.round(0.2126 * rgba[o] + 0.7152 * rgba[o + 1] + 0.0722 * rgba[o + 2]);
  }
  return luma;
}

/**
 * Resamples a grayscale frame to `dstWidth x dstHeight` using bilinear interpolation.
 */
export function resampleGrayBilinear(
  src: Uint8Array,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
): Uint8Array {
  const out = new Uint8Array(dstWidth * dstHeight);
  const scaleX = srcWidth / dstWidth;
  const scaleY = srcHeight / dstHeight;

  for (let y = 0; y < dstHeight; y += 1) {
    const sy = clamp((y + 0.5) * scaleY - 0.5, 0, srcHeight - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcHeight - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * srcWidth;
    const row1 = y1 * srcWidth;

    for (let x = 0; x < dstWidth; x += 1) {
      const sx = clamp((x + 0.5) * scaleX - 0.5, 0, srcWidth - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcWidth - 1, x0 + 1);
      const fx = sx - x0;

      const top = src[row0 + x0] + (src[row0 + x1] - src[row0 + x0]) * fx;
      const bottom = src[row1 + x0] + (src[row1 + x1] - src[row1 + x0]) * fx;
      out[y * dstWidth + x] = Math.round(top + (bottom - top) * fy);
    }
  }

  return out;
}

/**
 * Computes sharpness (0..100) using variance of the 2D discrete Laplacian.
 */
export function computeSharpnessScore(
  luma: Uint8Array,
  width: number,
  height: number,
): number {
  if (width < 3 || height < 3) {
    return 0;
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    const rowUp = (y - 1) * width;
    const rowDown = (y + 1) * width;
    for (let x = 1; x < width - 1; x += 1) {
      const lap =
        -4 * luma[row + x] +
        luma[row + x - 1] +
        luma[row + x + 1] +
        luma[rowUp + x] +
        luma[rowDown + x];
      sum += lap;
      sumSq += lap * lap;
      count += 1;
    }
  }

  if (count === 0) {
    return 0;
  }

  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  const score = 100 * (1 - Math.exp(-Math.sqrt(variance) / 18));
  return roundTo(clamp(score, 0, 100), 1);
}

/**
 * Computes exposure quality (0..100) from luma distribution, penalizing
 * crushed blacks, blown highlights, and washed-out flat contrast.
 */
export function computeExposureScore(luma: Uint8Array): number {
  const n = luma.length;
  if (n === 0) {
    return 0;
  }

  let sum = 0;
  let sumSq = 0;
  let crushed = 0;
  let blown = 0;

  for (let i = 0; i < n; i += 1) {
    const y = luma[i] / 255;
    sum += y;
    sumSq += y * y;
    if (y < 0.06) {
      crushed += 1;
    } else if (y > 0.94) {
      blown += 1;
    }
  }

  const mean = sum / n;
  const variance = Math.max(0, sumSq / n - mean * mean);
  const std = Math.sqrt(variance);
  const crushedRatio = crushed / n;
  const blownRatio = blown / n;

  const meanPenalty = Math.min(55, Math.abs(mean - 0.48) * 110);
  const clipPenalty = Math.min(45, (crushedRatio + blownRatio) * 85);
  const flatPenalty = std < 0.08 ? ((0.08 - std) / 0.08) * 15 : 0;

  return roundTo(clamp(100 - meanPenalty - clipPenalty - flatPenalty, 0, 100), 1);
}

/**
 * Computes color temperature (`warm` / `neutral` / `cool`), dominant hex color (`#RRGGBB`),
 * and natural saturation score (0..100) from an RGBA8888 frame.
 */
export function computeColorProfileFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
): ColorProfile {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount === 0) {
    return { colorTemperature: "neutral", dominantHex: "#808080", saturationScore: 50 };
  }

  const binCounts = new Uint32Array(512);
  const binSumR = new Float64Array(512);
  const binSumG = new Float64Array(512);
  const binSumB = new Float64Array(512);
  const binWeight = new Float64Array(512);

  let midR = 0;
  let midG = 0;
  let midB = 0;
  let midCount = 0;
  let allR = 0;
  let allG = 0;
  let allB = 0;
  let satSum = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];

    allR += r;
    allG += g;
    allB += b;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
    satSum += sat;

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const isMidtone = luma >= 18 && luma <= 242;
    if (isMidtone) {
      midR += r;
      midG += g;
      midB += b;
      midCount += 1;
    }

    const bin = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    binCounts[bin] += 1;
    binSumR[bin] += r;
    binSumG[bin] += g;
    binSumB[bin] += b;
    binWeight[bin] += isMidtone ? 1.0 + sat * 0.35 : 0.45;
  }

  const meanR = midCount > pixelCount * 0.1 ? midR / midCount : allR / pixelCount;
  const meanG = midCount > pixelCount * 0.1 ? midG / midCount : allG / pixelCount;
  const meanB = midCount > pixelCount * 0.1 ? midB / midCount : allB / pixelCount;
  const warmth = (meanR - meanB) / Math.max(meanR + meanG + meanB, 1);

  let colorTemperature: "warm" | "neutral" | "cool";
  if (warmth > 0.045) {
    colorTemperature = "warm";
  } else if (warmth < -0.045) {
    colorTemperature = "cool";
  } else {
    colorTemperature = "neutral";
  }

  let bestBin = 0;
  let bestScore = -1;
  for (let b = 0; b < 512; b += 1) {
    if (binCounts[b] > 0 && binWeight[b] > bestScore) {
      bestScore = binWeight[b];
      bestBin = b;
    }
  }

  const count = Math.max(1, binCounts[bestBin]);
  const domR = binSumR[bestBin] / count;
  const domG = binSumG[bestBin] / count;
  const domB = binSumB[bestBin] / count;
  const dominantHex = `#${byteToHex(domR)}${byteToHex(domG)}${byteToHex(domB)}`;

  const meanSat = satSum / pixelCount;
  let saturationScore: number;
  if (meanSat < 0.2) {
    saturationScore = 45 + (meanSat / 0.2) * 45;
  } else if (meanSat <= 0.65) {
    saturationScore = 90 + (1 - Math.abs(meanSat - 0.38) / 0.27) * 10;
  } else {
    saturationScore = Math.max(55, 90 - ((meanSat - 0.65) / 0.35) * 35);
  }

  return {
    colorTemperature,
    dominantHex,
    saturationScore: roundTo(clamp(saturationScore, 0, 100), 1),
  };
}

/**
 * Computes edge-density `busyness`, mean `luminance`, and `recommendedTextTone`
 * across 4 vertical bands (`top`, `upper`, `center`, `lower`) of the 9:16 frame.
 */
export function computeSafeZones(
  lumaFrames: Uint8Array[],
  width: number,
  height: number,
): SafeZoneMap {
  const bandRanges: Record<TextZoneBand, [number, number]> = {
    top: [0, Math.max(1, Math.floor(height * 0.22))],
    upper: [Math.floor(height * 0.22), Math.floor(height * 0.45)],
    center: [Math.floor(height * 0.45), Math.floor(height * 0.72)],
    lower: [Math.floor(height * 0.72), height],
  };

  const result = {} as SafeZoneMap;
  const bands: TextZoneBand[] = ["top", "upper", "center", "lower"];

  for (const band of bands) {
    const [yStart, yEnd] = bandRanges[band];
    let lumaSum = 0;
    let lumaCount = 0;
    let edgeSum = 0;
    let edgeCount = 0;

    for (const luma of lumaFrames) {
      for (let y = yStart; y < yEnd; y += 1) {
        const row = y * width;
        for (let x = 0; x < width; x += 1) {
          lumaSum += luma[row + x] / 255;
          lumaCount += 1;
        }
      }

      const gyStart = Math.max(1, yStart);
      const gyEnd = Math.min(height - 1, yEnd);
      for (let y = gyStart; y < gyEnd; y += 1) {
        const rowUp = (y - 1) * width;
        const row = y * width;
        const rowDown = (y + 1) * width;
        for (let x = 1; x < width - 1; x += 1) {
          const gx =
            -luma[rowUp + x - 1] +
            luma[rowUp + x + 1] -
            2 * luma[row + x - 1] +
            2 * luma[row + x + 1] -
            luma[rowDown + x - 1] +
            luma[rowDown + x + 1];
          const gy =
            -luma[rowUp + x - 1] -
            2 * luma[rowUp + x] -
            luma[rowUp + x + 1] +
            luma[rowDown + x - 1] +
            2 * luma[rowDown + x] +
            luma[rowDown + x + 1];
          edgeSum += Math.hypot(gx, gy) / 1020;
          edgeCount += 1;
        }
      }
    }

    const luminance = roundTo(clamp(lumaCount > 0 ? lumaSum / lumaCount : 0.5, 0, 1), 3);
    const rawBusyness = edgeCount > 0 ? (edgeSum / edgeCount) * 4.0 : 0;
    const busyness = roundTo(clamp(rawBusyness, 0, 1), 3);
    const recommendedTextTone: SafeZoneMetric["recommendedTextTone"] =
      luminance < 0.55 ? "light" : "dark";

    result[band] = {
      busyness,
      luminance,
      recommendedTextTone,
    };
  }

  return result;
}

/**
 * Computes the salience/edge-weighted center of interest `{ x, y }` in normalized `[0, 1]`
 * coordinates on the 9:16 cover-cropped frame (ideal for Ken Burns focal targeting).
 */
export function computeFocalPointFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  luma: Uint8Array,
  width: number,
  height: number,
): FocalPoint {
  if (width < 3 || height < 3) {
    return { x: 0.5, y: 0.5 };
  }

  let meanLuma = 0;
  for (let i = 0; i < luma.length; i += 1) {
    meanLuma += luma[i];
  }
  meanLuma /= Math.max(1, luma.length);

  let sumX = 0;
  let sumY = 0;
  let sumWeight = 0;
  let totalEdgeEnergy = 0;

  for (let y = 1; y < height - 1; y += 1) {
    const rowUp = (y - 1) * width;
    const row = y * width;
    const rowDown = (y + 1) * width;
    const ny = (y + 0.5) / height;

    for (let x = 1; x < width - 1; x += 1) {
      const gx =
        -luma[rowUp + x - 1] +
        luma[rowUp + x + 1] -
        2 * luma[row + x - 1] +
        2 * luma[row + x + 1] -
        luma[rowDown + x - 1] +
        luma[rowDown + x + 1];
      const gy =
        -luma[rowUp + x - 1] -
        2 * luma[rowUp + x] -
        luma[rowUp + x + 1] +
        luma[rowDown + x - 1] +
        2 * luma[rowDown + x] +
        luma[rowDown + x + 1];
      const edge = Math.hypot(gx, gy) / 1020;
      totalEdgeEnergy += edge;

      const contrast = Math.abs(luma[row + x] - meanLuma) / 255;
      const o = (row + x) * 4;
      const maxC = Math.max(rgba[o], rgba[o + 1], rgba[o + 2]);
      const minC = Math.min(rgba[o], rgba[o + 1], rgba[o + 2]);
      const chroma = (maxC - minC) / 255;

      const salience = edge * edge * 6.0 + edge * 1.2 + contrast * 0.25 + chroma * 0.15;
      if (salience > 0.005) {
        const nx = (x + 0.5) / width;
        sumX += nx * salience;
        sumY += ny * salience;
        sumWeight += salience;
      }
    }
  }

  if (sumWeight < 1e-4 || totalEdgeEnergy / ((width - 2) * (height - 2)) < 0.002) {
    return { x: 0.5, y: 0.5 };
  }

  return {
    x: roundTo(clamp(sumX / sumWeight, 0, 1), 3),
    y: roundTo(clamp(sumY / sumWeight, 0, 1), 3),
  };
}

function selectBestWindow(
  durationMs: number,
  samples: FrameQualitySample[],
  motion: CameraMotionEstimate | null,
): { bestWindowStartMs: number; bestWindowEndMs: number } {
  if (durationMs <= 0) {
    return { bestWindowStartMs: 0, bestWindowEndMs: 0 };
  }

  const settlingMarginMs =
    durationMs >= 3000 ? Math.min(600, Math.round(durationMs * 0.1)) : 0;
  const minStartMs = settlingMarginMs;
  const maxEndMs = Math.max(minStartMs, durationMs - settlingMarginMs);

  if (samples.length < 3 || maxEndMs - minStartMs < 1000) {
    return { bestWindowStartMs: minStartMs, bestWindowEndMs: maxEndMs };
  }

  const frameScores = samples.map((sample, idx) => {
    let localMotionPenalty = 0;
    if (motion && motion.vectors.length > 0) {
      const vecIdx = Math.min(motion.vectors.length - 1, Math.max(0, idx - 1));
      const v = motion.vectors[vecIdx];
      const prevV = vecIdx > 0 ? motion.vectors[vecIdx - 1] : v;
      const accel = Math.hypot(v.dx - prevV.dx, v.dy - prevV.dy);
      localMotionPenalty = Math.min(30, accel * 8);
    }
    return clamp(
      0.5 * sample.sharpnessScore + 0.5 * sample.exposureScore - localMotionPenalty,
      0,
      100,
    );
  });

  const settledIndices: number[] = [];
  for (let i = 0; i < samples.length; i += 1) {
    if (samples[i].timestampMs >= minStartMs && samples[i].timestampMs <= maxEndMs) {
      settledIndices.push(i);
    }
  }

  if (settledIndices.length < 2) {
    return { bestWindowStartMs: minStartMs, bestWindowEndMs: maxEndMs };
  }

  const targetSpanCount = Math.max(2, Math.ceil(settledIndices.length * 0.75));
  let bestStartIdx = settledIndices[0];
  let bestEndIdx = settledIndices[settledIndices.length - 1];
  let bestAvgScore = -1;

  for (let offset = 0; offset + targetSpanCount <= settledIndices.length; offset += 1) {
    const startI = settledIndices[offset];
    const endI = settledIndices[offset + targetSpanCount - 1];
    let total = 0;
    for (let j = offset; j < offset + targetSpanCount; j += 1) {
      total += frameScores[settledIndices[j]];
    }
    const avg = total / targetSpanCount;
    if (avg > bestAvgScore) {
      bestAvgScore = avg;
      bestStartIdx = startI;
      bestEndIdx = endI;
    }
  }

  const startMs = Math.round(clamp(samples[bestStartIdx].timestampMs, minStartMs, maxEndMs));
  const rawEndMs = Math.round(
    clamp(
      bestEndIdx === settledIndices[settledIndices.length - 1]
        ? maxEndMs
        : samples[bestEndIdx].timestampMs,
      startMs,
      maxEndMs,
    ),
  );

  if (rawEndMs - startMs < Math.round((maxEndMs - minStartMs) * 0.5)) {
    return { bestWindowStartMs: minStartMs, bestWindowEndMs: maxEndMs };
  }

  return { bestWindowStartMs: startMs, bestWindowEndMs: rawEndMs };
}

/**
 * Pure-TS CV analyzer operating over RGBA8888 frames (cover-cropped 9:16, e.g. `90x160`).
 * Computes sharpness (Laplacian variance), exposure, pyramidal Lucas-Kanade stability,
 * aesthetic score, color temperature, dominant hex, 4-band text safe zones, 64-bit dHash,
 * camera motion kind, best temporal window, and salience focal point.
 */
export function analyzeRgbaFrameSequence(
  frames: RgbaFrame[],
  durationMs: number,
  kind: "video" | "photo",
): AssetAnalysis {
  if (frames.length === 0) {
    throw new Error("analyzeRgbaFrameSequence requires at least one RGBA frame");
  }

  const width = frames[0].width;
  const height = frames[0].height;
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid RGBA frame dimensions: ${width}x${height}`);
  }

  const lumaFrames: Uint8Array[] = [];
  const gray96Frames: Uint8Array[] = [];
  const qualitySamples: FrameQualitySample[] = [];

  let sharpnessSum = 0;
  let exposureSum = 0;
  let saturationSum = 0;

  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i];
    const luma = rgbaToLuma(frame.rgba, frame.width, frame.height);
    lumaFrames.push(luma);
    gray96Frames.push(
      resampleGrayBilinear(luma, frame.width, frame.height, GRAY_FRAME_SIZE, GRAY_FRAME_SIZE),
    );

    const sharpnessScore = computeSharpnessScore(luma, frame.width, frame.height);
    const exposureScore = computeExposureScore(luma);
    const color = computeColorProfileFromRgba(frame.rgba);

    sharpnessSum += sharpnessScore;
    exposureSum += exposureScore;
    saturationSum += color.saturationScore;

    const timestampMs =
      frame.timestampMs !== undefined
        ? frame.timestampMs
        : kind === "photo" || frames.length === 1
          ? 0
          : Math.round((i / (frames.length - 1)) * durationMs);

    qualitySamples.push({
      timestampMs,
      sharpnessScore,
      exposureScore,
      saturationScore: color.saturationScore,
    });
  }

  const midIdx = Math.floor(frames.length / 2);
  const midFrame = frames[midIdx];
  const midLuma = lumaFrames[midIdx];
  const midGray96 = gray96Frames[midIdx];

  const sharpnessScore = roundTo(sharpnessSum / frames.length, 1);
  const exposureScore = roundTo(exposureSum / frames.length, 1);
  const meanSaturationScore = roundTo(saturationSum / frames.length, 1);

  let motionEstimate: CameraMotionEstimate | null = null;
  let motionKind: AssetAnalysis["motionKind"];
  let stabilityScore: number;

  if (kind === "photo") {
    motionKind = "photo-motion";
    stabilityScore = 100;
  } else {
    motionEstimate = estimateCameraMotion(gray96Frames, GRAY_FRAME_SIZE, GRAY_FRAME_SIZE);
    motionKind = motionEstimate.motionKind;
    stabilityScore = motionEstimate.stabilityScore;
  }

  const aestheticScore = roundTo(
    clamp(
      0.35 * sharpnessScore +
        0.3 * exposureScore +
        0.25 * stabilityScore +
        0.1 * meanSaturationScore,
      0,
      100,
    ),
    1,
  );

  const midColor = computeColorProfileFromRgba(midFrame.rgba);
  const safeZones = computeSafeZones(lumaFrames, width, height);
  const dHashHex = computeDHashFromGrayFrame(midGray96, GRAY_FRAME_SIZE, GRAY_FRAME_SIZE);
  const focalPoint = computeFocalPointFromRgba(midFrame.rgba, midLuma, width, height);

  const { bestWindowStartMs, bestWindowEndMs } =
    kind === "photo"
      ? { bestWindowStartMs: 0, bestWindowEndMs: 0 }
      : selectBestWindow(durationMs, qualitySamples, motionEstimate);

  return {
    sharpnessScore,
    exposureScore,
    stabilityScore,
    aestheticScore,
    colorTemperature: midColor.colorTemperature,
    dominantHex: midColor.dominantHex,
    motionKind,
    dHashHex,
    safeZones,
    bestWindowStartMs,
    bestWindowEndMs,
    focalPoint,
  };
}

function drawCoverCropped(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): void {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const scale = Math.max(dstW / safeSrcW, dstH / safeSrcH);
  const drawW = safeSrcW * scale;
  const drawH = safeSrcH * scale;
  const drawX = (dstW - drawW) / 2;
  const drawY = (dstH - drawH) / 2;
  ctx.clearRect(0, 0, dstW, dstH);
  ctx.drawImage(source, drawX, drawY, drawW, drawH);
}

function createAnalysisCanvas(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
} | null {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) return { canvas, ctx };
  }
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) return { canvas, ctx };
  }
  return null;
}

async function extractPhotoMetadataAndFrames(
  objectUrl: string,
): Promise<{ width: number; height: number; frames: RgbaFrame[] }> {
  const surface = createAnalysisCanvas(CV_FRAME_WIDTH, CV_FRAME_HEIGHT);
  if (!surface || typeof Image === "undefined") {
    return { width: 1080, height: 1920, frames: [] };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Failed to decode image in browser"));
    el.src = objectUrl;
  });

  const width = Math.max(1, img.naturalWidth || img.width || 1080);
  const height = Math.max(1, img.naturalHeight || img.height || 1920);
  drawCoverCropped(surface.ctx, img, width, height, CV_FRAME_WIDTH, CV_FRAME_HEIGHT);
  const imageData = surface.ctx.getImageData(0, 0, CV_FRAME_WIDTH, CV_FRAME_HEIGHT);

  return {
    width,
    height,
    frames: [
      {
        rgba: imageData.data,
        width: CV_FRAME_WIDTH,
        height: CV_FRAME_HEIGHT,
        timestampMs: 0,
      },
    ],
  };
}

function seekVideoElement(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    const maxTime =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration - 0.02 : timeSec;
    const target = Math.max(0, Math.min(Math.max(0, maxTime), timeSec));
    if (Math.abs(video.currentTime - target) < 0.01 && video.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", onSeeked);
      clearTimeout(timer);
      resolve();
    };
    const onSeeked = () => finish();
    const timer = setTimeout(finish, 1500);
    video.addEventListener("seeked", onSeeked, { once: true });
    try {
      video.currentTime = target;
    } catch {
      finish();
    }
  });
}

async function extractVideoMetadataAndFrames(
  objectUrl: string,
  maxFrames: number,
): Promise<{ width: number; height: number; durationMs: number; frames: RgbaFrame[] }> {
  const surface = createAnalysisCanvas(CV_FRAME_WIDTH, CV_FRAME_HEIGHT);
  if (!surface || typeof document === "undefined") {
    return { width: 1080, height: 1920, durationMs: 4000, frames: [] };
  }

  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error("Failed to decode video metadata in browser"));
      };
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, 5000);
      const cleanup = () => {
        video.removeEventListener("loadeddata", onLoaded);
        video.removeEventListener("error", onError);
        clearTimeout(timer);
      };
      video.addEventListener("loadeddata", onLoaded, { once: true });
      video.addEventListener("error", onError, { once: true });
      video.load();
    });

    const width = Math.max(1, video.videoWidth || 1080);
    const height = Math.max(1, video.videoHeight || 1920);
    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4;
    const durationMs = Math.round(durationSec * 1000);

    // Avoid sampling all-black unready frames when video metadata/data timed out.
    if (video.readyState < 2) {
      return { width, height, durationMs, frames: [] };
    }

    const sampleCount = clamp(
      Math.min(maxFrames, Math.max(3, Math.ceil(durationSec * 1.5))),
      1,
      maxFrames,
    );
    const frames: RgbaFrame[] = [];

    for (let i = 0; i < sampleCount; i += 1) {
      const ratio = sampleCount === 1 ? 0 : i / (sampleCount - 1);
      const tSec = ratio * Math.max(0, durationSec - 0.05);
      await seekVideoElement(video, tSec);
      if (video.readyState < 2) {
        continue;
      }
      drawCoverCropped(surface.ctx, video, width, height, CV_FRAME_WIDTH, CV_FRAME_HEIGHT);
      const imageData = surface.ctx.getImageData(0, 0, CV_FRAME_WIDTH, CV_FRAME_HEIGHT);
      frames.push({
        rgba: new Uint8ClampedArray(imageData.data),
        width: CV_FRAME_WIDTH,
        height: CV_FRAME_HEIGHT,
        timestampMs: Math.round(tSec * 1000),
      });
    }

    return { width, height, durationMs, frames };
  } finally {
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
    } catch {
      // Ignore media teardown errors
    }
  }
}

function createDefaultAnalysis(kind: "video" | "photo", durationMs: number): AssetAnalysis {
  const defaultZone: SafeZoneMetric = {
    busyness: 0.35,
    luminance: 0.42,
    recommendedTextTone: "light",
  };
  return {
    sharpnessScore: 72,
    exposureScore: 76,
    stabilityScore: kind === "photo" ? 100 : 80,
    aestheticScore: 78,
    colorTemperature: "neutral",
    dominantHex: "#1E293B",
    motionKind: kind === "photo" ? "photo-motion" : "steady-move",
    dHashHex: "0000000000000000",
    safeZones: {
      top: { ...defaultZone },
      upper: { ...defaultZone },
      center: { ...defaultZone },
      lower: { ...defaultZone },
    },
    bestWindowStartMs: 0,
    bestWindowEndMs: kind === "photo" ? 0 : durationMs,
    focalPoint: { x: 0.5, y: 0.5 },
  };
}

/**
 * Purely client-side browser media ingester.
 * Reads dropped/selected `.mp4`/`.mov`/`.webm`/`.jpg`/`.png`/`.webp` `File`s directly in
 * browser memory (`URL.createObjectURL`), draws 9:16 cover-cropped `90x160` frames to an
 * offscreen `<canvas>`, runs `analyzeRgbaFrameSequence`, and returns full `MediaAsset[]`
 * with ZERO server upload.
 */
export async function ingestBrowserFiles(
  files: File[] | FileList,
  options?: IngestBrowserFilesOptions,
): Promise<MediaAsset[]> {
  const fileArray = Array.from(files);
  const maxFrames = Math.max(1, options?.maxFrames ?? DEFAULT_MAX_SAMPLE_FRAMES);
  const assets: MediaAsset[] = [];

  for (let i = 0; i < fileArray.length; i += 1) {
    const file = fileArray[i];
    const kind = detectMediaKind(file.name, file.type);
    if (!kind) {
      continue;
    }

    const sha256 = await hashBlobSha256(file);
    const previewUrl =
      typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : undefined;

    const relativePath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const inferredCategory = inferRoomCategory(relativePath);

    let width = 1080;
    let height = 1920;
    let durationMs = kind === "photo" ? 0 : 4000;
    let analysis: AssetAnalysis;

    try {
      if (kind === "photo" && previewUrl) {
        const photo = await extractPhotoMetadataAndFrames(previewUrl);
        width = photo.width;
        height = photo.height;
        durationMs = 0;
        analysis =
          photo.frames.length > 0
            ? analyzeRgbaFrameSequence(photo.frames, 0, "photo")
            : createDefaultAnalysis("photo", 0);
      } else if (kind === "video" && previewUrl) {
        const video = await extractVideoMetadataAndFrames(previewUrl, maxFrames);
        width = video.width;
        height = video.height;
        durationMs = video.durationMs;
        analysis =
          video.frames.length > 0
            ? analyzeRgbaFrameSequence(video.frames, durationMs, "video")
            : createDefaultAnalysis("video", durationMs);
      } else {
        analysis = createDefaultAnalysis(kind, durationMs);
      }
    } catch {
      analysis = createDefaultAnalysis(kind, durationMs);
    }

    assets.push({
      id: `asset_${sha256.slice(0, 12)}`,
      fileName: file.name,
      previewUrl,
      kind,
      sha256,
      width,
      height,
      durationMs,
      fps: kind === "video" ? 30 : undefined,
      rotationDeg: 0,
      inferredCategory,
      analysis,
    });

    options?.onProgress?.(i + 1, fileArray.length, file.name);
  }

  return assets;
}
