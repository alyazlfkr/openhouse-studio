import type { EntranceMotion } from "@revs/shared-types";

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clamp01(t: number): number {
  return clamp(t, 0, 1);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Creates a smooth cubic-bezier easing function matching CSS cubic-bezier(p1x, p1y, p2x, p2y).
 */
export function cubicBezier(
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
): (t: number) => number {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number): number => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number): number => ((ay * u + by) * u + cy) * u;
  const sampleDerivX = (u: number): number => (3 * ax * u + 2 * bx) * u + cx;

  return (rawT: number): number => {
    const t = clamp01(rawT);
    if (t === 0 || t === 1) return t;

    // Newton-Raphson solver with bisection fallback
    let u = t;
    for (let i = 0; i < 6; i += 1) {
      const err = sampleX(u) - t;
      if (Math.abs(err) < 1e-6) return sampleY(u);
      const deriv = sampleDerivX(u);
      if (Math.abs(deriv) < 1e-6) break;
      u -= err / deriv;
    }

    let lo = 0;
    let hi = 1;
    u = t;
    for (let i = 0; i < 12; i += 1) {
      const x = sampleX(u);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) lo = u;
      else hi = u;
      u = (lo + hi) * 0.5;
    }

    return sampleY(u);
  };
}

export const easeOutCubic = (t: number): number => {
  const x = clamp01(t);
  return 1 - (1 - x) ** 3;
};

export const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

export const easeOutQuart = (t: number): number => {
  const x = clamp01(t);
  return 1 - (1 - x) ** 4;
};

export const easeOutExpo = (t: number): number => {
  const x = clamp01(t);
  return x === 1 ? 1 : 1 - 2 ** (-10 * x);
};

export const easeEditorial = cubicBezier(0.22, 1, 0.36, 1);

/**
 * Normalizes a parent animation progress [0..1] into a clamped local stagger window [startAt..endAt].
 */
export function computeStaggerWindow(
  progress: number,
  startAt: number,
  endAt: number,
): number {
  return clamp01((progress - startAt) / Math.max(1e-4, endAt - startAt));
}

/**
 * Damped spring pop curve: gently overshoots (~1.06) and settles cleanly at 1.0.
 */
export function easeSpringPop(t: number): number {
  const x = clamp01(t);
  if (x === 0 || x === 1) return x;
  const damping = 7.2;
  const omega = 13.5;
  const raw = 1 - Math.exp(-damping * x) * Math.cos(omega * x);
  const endNorm = 1 - Math.exp(-damping) * Math.cos(omega);
  return raw / endNorm;
}

export interface MotionTransformState {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  clipProgress: number;
}

/**
 * Computes entrance animation transform parameters for all 4 design block
 * entrance motions: fade-rise, mask-reveal, pop-spring, slide-editorial.
 */
export function computeEntranceTransform(
  motion: EntranceMotion,
  progress: number,
): MotionTransformState {
  const p = clamp01(progress);

  switch (motion) {
    case "fade-rise": {
      const e = easeEditorial(p);
      return {
        opacity: clamp01(easeOutCubic(Math.min(1, p * 1.35))),
        translateX: 0,
        translateY: lerp(34, 0, e),
        scale: lerp(0.985, 1, e),
        clipProgress: 1,
      };
    }

    case "mask-reveal": {
      const e = easeEditorial(p);
      return {
        opacity: clamp01(easeOutCubic(Math.min(1, p * 1.6))),
        translateX: 0,
        translateY: lerp(18, 0, e),
        scale: 1,
        clipProgress: clamp01(e),
      };
    }

    case "pop-spring": {
      const s = easeSpringPop(p);
      return {
        opacity: clamp01(easeOutCubic(Math.min(1, p * 1.8))),
        translateX: 0,
        translateY: lerp(16, 0, easeOutQuart(p)),
        scale: lerp(0.86, 1, s),
        clipProgress: 1,
      };
    }

    case "slide-editorial": {
      const e = easeEditorial(p);
      return {
        opacity: clamp01(easeOutCubic(Math.min(1, p * 1.4))),
        translateX: lerp(-44, 0, e),
        translateY: 0,
        scale: 1,
        clipProgress: 1,
      };
    }
  }
}

export interface SceneEnvelopeOptions {
  enterMs?: number;
  exitMs?: number;
}

export interface SceneEnvelopeResult {
  entranceProgress: number;
  exitProgress: number;
  revealProgress: number;
  transform: MotionTransformState;
}

/**
 * Computes combined entrance + exit envelope and progressive reveal progress
 * for a scene at a given elapsed millisecond timestamp.
 */
export function computeSceneEnvelope(
  elapsedMs: number,
  durationMs: number,
  motion: EntranceMotion,
  options?: SceneEnvelopeOptions,
): SceneEnvelopeResult {
  const safeDuration = Math.max(1, durationMs);
  const enterMs = Math.min(options?.enterMs ?? 660, safeDuration * 0.45);
  const exitMs = Math.min(options?.exitMs ?? 280, safeDuration * 0.25);

  const clampedElapsed = clamp(elapsedMs, 0, safeDuration);
  const entranceProgress = enterMs > 0 ? clamp01(clampedElapsed / enterMs) : 1;

  const remainingMs = safeDuration - clampedElapsed;
  const exitProgress =
    exitMs > 0 && remainingMs < exitMs ? clamp01(remainingMs / exitMs) : 1;

  const base = computeEntranceTransform(motion, entranceProgress);
  const exitEase = easeOutCubic(exitProgress);

  const revealWindow = Math.max(1, safeDuration - exitMs);
  const revealProgress = clamp01(clampedElapsed / revealWindow);

  return {
    entranceProgress,
    exitProgress,
    revealProgress,
    transform: {
      opacity: base.opacity * exitEase,
      translateX: base.translateX,
      translateY: base.translateY + lerp(-12, 0, exitEase),
      scale: base.scale,
      clipProgress: base.clipProgress,
    },
  };
}
