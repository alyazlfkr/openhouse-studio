import { CANVAS_HEIGHT, CANVAS_WIDTH, type FocalPoint, type KenBurnsMove } from "@revs/shared-types";
import { clamp, clamp01, easeOutCubic, lerp } from "./easing.ts";

export interface KenBurnsTransform {
  scale: number;
  translateX: number;
  translateY: number;
}

export interface CoverFitRect {
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
}

/**
 * Computes the cover-fit rectangle to fill a target frame without letterboxing,
 * anchored around an optional normalized focal point (`{ x: 0.5, y: 0.5 }` default).
 */
export function computeCoverFitRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number = CANVAS_WIDTH,
  targetHeight: number = CANVAS_HEIGHT,
  focalPoint?: FocalPoint,
): CoverFitRect {
  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const scale = Math.max(targetWidth / safeW, targetHeight / safeH);
  const drawWidth = safeW * scale;
  const drawHeight = safeH * scale;
  const fx = clamp01(focalPoint?.x ?? 0.5);
  const fy = clamp01(focalPoint?.y ?? 0.5);
  return {
    drawX: (targetWidth - drawWidth) * fx || 0,
    drawY: (targetHeight - drawHeight) * fy || 0,
    drawWidth,
    drawHeight,
  };
}

/**
 * Computes an uncropped contain-fit rectangle centered cleanly inside the padded
 * safe viewing area (ideal for floorplans and wide architectural blueprints).
 */
export function computeContainFitRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number = CANVAS_WIDTH,
  targetHeight: number = CANVAS_HEIGHT,
  padX: number = 48,
  padTop?: number,
  padBottom?: number,
): CoverFitRect {
  const resolvedPadTop = padTop ?? (targetHeight < 1500 ? Math.round(targetHeight * 0.12) : 250);
  const resolvedPadBottom =
    padBottom ?? (targetHeight < 1500 ? Math.round(targetHeight * 0.14) : 280);
  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const availW = Math.max(1, targetWidth - padX * 2);
  const availH = Math.max(1, targetHeight - resolvedPadTop - resolvedPadBottom);
  const scale = Math.min(availW / safeW, availH / safeH);
  const drawWidth = safeW * scale;
  const drawHeight = safeH * scale;
  return {
    drawX: padX + (availW - drawWidth) / 2,
    drawY: resolvedPadTop + (availH - drawHeight) / 2,
    drawWidth,
    drawHeight,
  };
}

/**
 * Computes smooth, edge-clamped Ken Burns pan & zoom transforms for 9:16 cover frames.
 * Guarantees translateX and translateY never exceed the overscan headroom for the
 * active scale so black borders are never exposed.
 */
export function computeKenBurnsTransform(
  move: KenBurnsMove,
  progress: number,
  focalPoint: FocalPoint = { x: 0.5, y: 0.5 },
  canvasWidth: number = CANVAS_WIDTH,
  canvasHeight: number = CANVAS_HEIGHT,
): KenBurnsTransform {
  const p = clamp01(progress);
  const t = lerp(p, easeOutCubic(p), 0.22);
  const fx = clamp01(focalPoint.x);
  const fy = clamp01(focalPoint.y);

  // Focal offset normalized to [-1, 1], inverted because moving image left brings right focal into center
  const focalBiasX = (0.5 - fx) * 2;
  const focalBiasY = (0.5 - fy) * 2;

  let scale = 1.0;
  let rawTx = 0;
  let rawTy = 0;

  switch (move) {
    case "push-in": {
      scale = lerp(1.0, 1.14, t);
      const maxTx = ((scale - 1) * canvasWidth) / 2;
      const maxTy = ((scale - 1) * canvasHeight) / 2;
      rawTx =
        Math.abs(focalBiasX) < 0.08
          ? lerp(-0.18 * maxTx, 0.22 * maxTx, t)
          : focalBiasX * maxTx * 0.85;
      rawTy =
        Math.abs(focalBiasY) < 0.08
          ? lerp(0.12 * maxTy, -0.14 * maxTy, t)
          : focalBiasY * maxTy * 0.85;
      break;
    }

    case "pull-out": {
      scale = lerp(1.14, 1.0, t);
      const maxTx = ((scale - 1) * canvasWidth) / 2;
      const maxTy = ((scale - 1) * canvasHeight) / 2;
      rawTx =
        Math.abs(focalBiasX) < 0.08
          ? lerp(-0.18 * maxTx, 0.22 * maxTx, t)
          : focalBiasX * maxTx * 0.85;
      rawTy =
        Math.abs(focalBiasY) < 0.08
          ? lerp(0.12 * maxTy, -0.14 * maxTy, t)
          : focalBiasY * maxTy * 0.85;
      break;
    }

    case "pan-left": {
      scale = 1.12;
      const maxTx = ((scale - 1) * canvasWidth) / 2;
      const maxTy = ((scale - 1) * canvasHeight) / 2;
      rawTx = lerp(maxTx * 0.85, -maxTx * 0.85, t);
      rawTy = focalBiasY * maxTy * 0.5;
      break;
    }

    case "pan-right": {
      scale = 1.12;
      const maxTx = ((scale - 1) * canvasWidth) / 2;
      const maxTy = ((scale - 1) * canvasHeight) / 2;
      rawTx = lerp(-maxTx * 0.85, maxTx * 0.85, t);
      rawTy = focalBiasY * maxTy * 0.5;
      break;
    }

    case "drift-focus": {
      scale = lerp(1.05, 1.12, t);
      const maxTx = ((scale - 1) * canvasWidth) / 2;
      const maxTy = ((scale - 1) * canvasHeight) / 2;
      const startX =
        Math.abs(focalBiasX) < 0.08 ? -0.15 * maxTx : -focalBiasX * maxTx * 0.3;
      const endX =
        Math.abs(focalBiasX) < 0.08 ? 0.18 * maxTx : focalBiasX * maxTx * 0.8;
      const startY =
        Math.abs(focalBiasY) < 0.08 ? 0.1 * maxTy : -focalBiasY * maxTy * 0.25;
      const endY =
        Math.abs(focalBiasY) < 0.08 ? -0.12 * maxTy : focalBiasY * maxTy * 0.75;
      rawTx = lerp(startX, endX, t);
      rawTy = lerp(startY, endY, t);
      break;
    }
  }

  const clampedScale = Math.max(1, scale);
  const maxAllowedTx = ((clampedScale - 1) * canvasWidth) / 2;
  const maxAllowedTy = ((clampedScale - 1) * canvasHeight) / 2;

  return {
    scale: clampedScale,
    translateX: clamp(rawTx, -maxAllowedTx, maxAllowedTx),
    translateY: clamp(rawTy, -maxAllowedTy, maxAllowedTy),
  };
}
