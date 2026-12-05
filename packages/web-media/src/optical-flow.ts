import type { CameraMotionKind } from "@revs/shared-types";

export interface FrameMotionVector {
  dx: number;
  dy: number;
  magnitude: number;
  confidence: number;
}

export interface CameraMotionEstimate {
  motionKind: Exclude<CameraMotionKind, "photo-motion">;
  stabilityScore: number;
  meanDx: number;
  meanDy: number;
  meanSpeed: number;
  rmsJitter: number;
  directionConsistency: number;
  vectors: FrameMotionVector[];
}

interface GrayLevel {
  data: Float32Array;
  width: number;
  height: number;
}

function toFloatLevel(gray: Uint8Array, width: number, height: number): GrayLevel {
  const data = new Float32Array(width * height);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = gray[i];
  }
  return { data, width, height };
}

function downsample2x(level: GrayLevel): GrayLevel {
  const nextW = Math.max(8, Math.floor(level.width / 2));
  const nextH = Math.max(8, Math.floor(level.height / 2));
  const out = new Float32Array(nextW * nextH);

  for (let y = 0; y < nextH; y += 1) {
    const sy = Math.min(level.height - 2, y * 2);
    const row0 = sy * level.width;
    const row1 = (sy + 1) * level.width;
    for (let x = 0; x < nextW; x += 1) {
      const sx = Math.min(level.width - 2, x * 2);
      out[y * nextW + x] =
        0.25 *
        (level.data[row0 + sx] +
          level.data[row0 + sx + 1] +
          level.data[row1 + sx] +
          level.data[row1 + sx + 1]);
    }
  }

  return { data: out, width: nextW, height: nextH };
}

function buildPyramid(gray: Uint8Array, width: number, height: number): GrayLevel[] {
  const levels: GrayLevel[] = [toFloatLevel(gray, width, height)];
  let current = levels[0];
  while (levels.length < 3 && current.width >= 32 && current.height >= 32) {
    current = downsample2x(current);
    levels.push(current);
  }
  return levels;
}

function sampleBilinear(level: GrayLevel, x: number, y: number): number {
  const cx = Math.max(0, Math.min(level.width - 1.001, x));
  const cy = Math.max(0, Math.min(level.height - 1.001, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(level.width - 1, x0 + 1);
  const y1 = Math.min(level.height - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;

  const row0 = y0 * level.width;
  const row1 = y1 * level.width;
  const v00 = level.data[row0 + x0];
  const v10 = level.data[row0 + x1];
  const v01 = level.data[row1 + x0];
  const v11 = level.data[row1 + x1];

  const top = v00 + (v10 - v00) * fx;
  const bottom = v01 + (v11 - v01) * fx;
  return top + (bottom - top) * fy;
}

/**
 * Coarse integer block-translation search at the coarsest pyramid level.
 * Finds the global image displacement `(dx, dy)` such that `curr(x + dx, y + dy) ≈ prev(x, y)`.
 */
function coarseBlockTranslation(
  prev: GrayLevel,
  curr: GrayLevel,
  maxShift: number,
): { dx: number; dy: number; confidence: number } {
  const margin = Math.min(maxShift + 2, Math.floor(Math.min(prev.width, prev.height) / 4));
  const xStart = margin;
  const xEnd = prev.width - margin;
  const yStart = margin;
  const yEnd = prev.height - margin;

  if (xEnd <= xStart || yEnd <= yStart) {
    return { dx: 0, dy: 0, confidence: 0 };
  }

  let bestDx = 0;
  let bestDy = 0;
  let bestSad = Number.POSITIVE_INFINITY;
  let zeroSad = 0;

  for (let dy = -maxShift; dy <= maxShift; dy += 1) {
    for (let dx = -maxShift; dx <= maxShift; dx += 1) {
      let sad = 0;
      let count = 0;
      for (let y = yStart; y < yEnd; y += 1) {
        const prevRow = y * prev.width;
        const currRow = (y + dy) * curr.width;
        for (let x = xStart; x < xEnd; x += 1) {
          sad += Math.abs(prev.data[prevRow + x] - curr.data[currRow + x + dx]);
          count += 1;
        }
      }
      const meanSad = count > 0 ? sad / count : Number.POSITIVE_INFINITY;
      if (dx === 0 && dy === 0) {
        zeroSad = meanSad;
      }
      if (meanSad < bestSad) {
        bestSad = meanSad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  if (zeroSad - bestSad < 0.35 && (bestDx !== 0 || bestDy !== 0)) {
    return { dx: 0, dy: 0, confidence: 0.2 };
  }

  const confidence = Math.max(0, Math.min(1, 1 - bestSad / 64));
  return { dx: bestDx, dy: bestDy, confidence };
}

function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

/**
 * Iterative Lucas-Kanade refinement across a grid of patches at a given pyramid level.
 * Returns updated translation `(dx, dy)` where `curr(x + dx, y + dy) ≈ prev(x, y)`.
 */
function refineLucasKanadeLevel(
  prev: GrayLevel,
  curr: GrayLevel,
  initDx: number,
  initDy: number,
): { dx: number; dy: number; confidence: number } {
  const halfWin = Math.max(3, Math.min(6, Math.floor(Math.min(prev.width, prev.height) / 12)));
  const gridCols = 5;
  const gridRows = 5;
  const marginX = halfWin + 4;
  const marginY = halfWin + 4;

  if (prev.width <= marginX * 2 || prev.height <= marginY * 2) {
    return { dx: initDx, dy: initDy, confidence: 0 };
  }

  const patchDxs: number[] = [];
  const patchDys: number[] = [];

  for (let gy = 0; gy < gridRows; gy += 1) {
    const cy = Math.round(
      marginY + (gy / Math.max(1, gridRows - 1)) * (prev.height - 2 * marginY - 1),
    );
    for (let gx = 0; gx < gridCols; gx += 1) {
      const cx = Math.round(
        marginX + (gx / Math.max(1, gridCols - 1)) * (prev.width - 2 * marginX - 1),
      );

      let sumIx2 = 0;
      let sumIy2 = 0;
      let sumIxIy = 0;

      for (let wy = -halfWin; wy <= halfWin; wy += 1) {
        const y = cy + wy;
        const row = y * prev.width;
        const rowUp = (y - 1) * prev.width;
        const rowDown = (y + 1) * prev.width;
        for (let wx = -halfWin; wx <= halfWin; wx += 1) {
          const x = cx + wx;
          const ix = 0.5 * (prev.data[row + x + 1] - prev.data[row + x - 1]);
          const iy = 0.5 * (prev.data[rowDown + x] - prev.data[rowUp + x]);
          sumIx2 += ix * ix;
          sumIy2 += iy * iy;
          sumIxIy += ix * iy;
        }
      }

      const det = sumIx2 * sumIy2 - sumIxIy * sumIxIy;
      const trace = sumIx2 + sumIy2;
      if (det < 250 || trace < 60) {
        continue;
      }

      let vx = initDx;
      let vy = initDy;
      let valid = true;

      for (let iter = 0; iter < 5; iter += 1) {
        if (
          cx + vx - halfWin < 1 ||
          cx + vx + halfWin >= curr.width - 1 ||
          cy + vy - halfWin < 1 ||
          cy + vy + halfWin >= curr.height - 1
        ) {
          valid = false;
          break;
        }

        let sumIxIt = 0;
        let sumIyIt = 0;

        for (let wy = -halfWin; wy <= halfWin; wy += 1) {
          const y = cy + wy;
          const row = y * prev.width;
          const rowUp = (y - 1) * prev.width;
          const rowDown = (y + 1) * prev.width;
          for (let wx = -halfWin; wx <= halfWin; wx += 1) {
            const x = cx + wx;
            const ix = 0.5 * (prev.data[row + x + 1] - prev.data[row + x - 1]);
            const iy = 0.5 * (prev.data[rowDown + x] - prev.data[rowUp + x]);
            const it = prev.data[row + x] - sampleBilinear(curr, x + vx, y + vy);
            sumIxIt += ix * it;
            sumIyIt += iy * it;
          }
        }

        const dvx = (sumIy2 * sumIxIt - sumIxIy * sumIyIt) / det;
        const dvy = (-sumIxIy * sumIxIt + sumIx2 * sumIyIt) / det;

        if (!Number.isFinite(dvx) || !Number.isFinite(dvy)) {
          valid = false;
          break;
        }

        vx += Math.max(-2.5, Math.min(2.5, dvx));
        vy += Math.max(-2.5, Math.min(2.5, dvy));

        if (dvx * dvx + dvy * dvy < 0.0025) {
          break;
        }
      }

      if (valid && Math.hypot(vx - initDx, vy - initDy) <= 4.5) {
        patchDxs.push(vx);
        patchDys.push(vy);
      }
    }
  }

  if (patchDxs.length < 3) {
    return { dx: initDx, dy: initDy, confidence: patchDxs.length / 25 };
  }

  return {
    dx: median(patchDxs),
    dy: median(patchDys),
    confidence: Math.min(1, patchDxs.length / 15),
  };
}

function estimatePairTranslation(
  prevPyr: GrayLevel[],
  currPyr: GrayLevel[],
): FrameMotionVector {
  const coarsestIdx = prevPyr.length - 1;
  const maxCoarseShift = Math.max(2, Math.min(5, Math.floor(prevPyr[coarsestIdx].width / 6)));

  let estimate = coarseBlockTranslation(
    prevPyr[coarsestIdx],
    currPyr[coarsestIdx],
    maxCoarseShift,
  );

  for (let levelIdx = coarsestIdx; levelIdx >= 0; levelIdx -= 1) {
    const refined = refineLucasKanadeLevel(
      prevPyr[levelIdx],
      currPyr[levelIdx],
      estimate.dx,
      estimate.dy,
    );
    estimate = {
      dx: refined.dx,
      dy: refined.dy,
      confidence: Math.max(estimate.confidence * 0.5, refined.confidence),
    };
    if (levelIdx > 0) {
      estimate = {
        dx: estimate.dx * 2,
        dy: estimate.dy * 2,
        confidence: estimate.confidence,
      };
    }
  }

  return {
    dx: Math.round(estimate.dx * 1000) / 1000,
    dy: Math.round(estimate.dy * 1000) / 1000,
    magnitude: Math.round(Math.hypot(estimate.dx, estimate.dy) * 1000) / 1000,
    confidence: Math.round(estimate.confidence * 1000) / 1000,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Pure-TypeScript pyramidal Lucas-Kanade + coarse block-translation camera motion estimator.
 * Computes frame-to-frame translation `(dx, dy)`, RMS shake jitter, `CameraMotionKind`,
 * and `stabilityScore` (0-100).
 */
export function estimateCameraMotion(
  grayFrames: Uint8Array[],
  width: number,
  height: number,
): CameraMotionEstimate {
  if (width <= 0 || height <= 0) {
    throw new Error(`Invalid frame dimensions ${width}x${height}`);
  }

  if (grayFrames.length < 2) {
    return {
      motionKind: "steady-hold",
      stabilityScore: 100,
      meanDx: 0,
      meanDy: 0,
      meanSpeed: 0,
      rmsJitter: 0,
      directionConsistency: 1,
      vectors: [],
    };
  }

  const pyramids = grayFrames.map((frame) => {
    if (frame.length < width * height) {
      throw new Error(`Grayscale frame buffer length ${frame.length} is smaller than ${width * height}`);
    }
    return buildPyramid(frame, width, height);
  });

  const vectors: FrameMotionVector[] = [];
  for (let i = 1; i < pyramids.length; i += 1) {
    vectors.push(estimatePairTranslation(pyramids[i - 1], pyramids[i]));
  }

  const n = vectors.length;
  let sumDx = 0;
  let sumDy = 0;
  let sumSpeed = 0;
  for (const v of vectors) {
    sumDx += v.dx;
    sumDy += v.dy;
    sumSpeed += v.magnitude;
  }

  const meanDx = sumDx / n;
  const meanDy = sumDy / n;
  const meanSpeed = sumSpeed / n;
  const netDisplacementSpeed = Math.hypot(meanDx, meanDy);

  const directionConsistency =
    meanSpeed > 0.15 ? clamp(netDisplacementSpeed / meanSpeed, 0, 1) : 1;

  let sumAccelSq = 0;
  if (n >= 2) {
    for (let i = 1; i < n; i += 1) {
      const ddx = vectors[i].dx - vectors[i - 1].dx;
      const ddy = vectors[i].dy - vectors[i - 1].dy;
      sumAccelSq += ddx * ddx + ddy * ddy;
    }
  }
  const rmsJitter = n >= 2 ? Math.sqrt(sumAccelSq / (n - 1)) : 0;

  const normScale = 96 / Math.max(1, Math.min(width, height));
  const normSpeed = meanSpeed * normScale;
  const normJitter = rmsJitter * normScale;

  const oscillationPenalty =
    normSpeed > 0.6 ? (1 - directionConsistency) * Math.min(35, normSpeed * 8) : 0;
  const jitterPenalty = normJitter * 16 + normJitter * normJitter * 1.4;
  const stabilityScore = Math.round(clamp(100 - jitterPenalty - oscillationPenalty, 0, 100));

  let motionKind: Exclude<CameraMotionKind, "photo-motion">;
  if (
    normJitter >= 2.2 ||
    (normJitter >= 1.35 && directionConsistency < 0.65) ||
    stabilityScore < 55
  ) {
    motionKind = "shaky";
  } else if (normSpeed < 0.45) {
    motionKind = "steady-hold";
  } else if (normSpeed >= 3.6) {
    motionKind = "dynamic-pan";
  } else {
    motionKind = "steady-move";
  }

  return {
    motionKind,
    stabilityScore,
    meanDx: Math.round(meanDx * 1000) / 1000,
    meanDy: Math.round(meanDy * 1000) / 1000,
    meanSpeed: Math.round(meanSpeed * 1000) / 1000,
    rmsJitter: Math.round(rmsJitter * 1000) / 1000,
    directionConsistency: Math.round(directionConsistency * 1000) / 1000,
    vectors,
  };
}
