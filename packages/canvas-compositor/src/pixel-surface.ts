import { CANVAS_HEIGHT, CANVAS_WIDTH } from "@revs/shared-types";
import {
  estimateTextWidth,
  parseFontSize,
  type CanvasGradientLike,
  type CanvasLike2D,
  type CanvasLineCapLike,
  type CanvasLineJoinLike,
  type CanvasPaintStyle,
  type CanvasTextAlignLike,
  type CanvasTextBaselineLike,
  type TextMetricsLike,
} from "./context.ts";
import { parseColor, type RgbaColor } from "./draw-utils.ts";
import { clamp, clamp01, lerp } from "./easing.ts";
import { renderOverlayFrame, type OverlayFrameInput } from "./renderer.ts";

export interface RgbaSurface {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface SoftwareCanvasContext2D extends CanvasLike2D {
  readonly surface: RgbaSurface;
}

interface SoftwareGradient extends CanvasGradientLike {
  kind: "linear" | "radial";
  coords: number[];
  stops: Array<{ offset: number; color: RgbaColor }>;
}

interface Point2D {
  x: number;
  y: number;
}

interface SoftwareState {
  fillStyle: CanvasPaintStyle;
  strokeStyle: CanvasPaintStyle;
  lineWidth: number;
  lineCap: CanvasLineCapLike;
  lineJoin: CanvasLineJoinLike;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlignLike;
  textBaseline: CanvasTextBaselineLike;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  clipMinX: number;
  clipMinY: number;
  clipMaxX: number;
  clipMaxY: number;
}

/**
 * Compact 5x7 bitmap glyphs for uppercase/digits/common punctuation (lowercase maps to uppercase
 * for crisp high-contrast legibility in software rasterization).
 */
const BITMAP_FONT_5X7: Record<string, readonly string[]> = {
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "00110", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "%": ["11001", "11010", "00100", "00100", "01011", "10011", "00000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "$": ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "²": ["01100", "00010", "00100", "01110", "00000", "00000", "00000"],
  "✓": ["00000", "00001", "00010", "10100", "01000", "00000", "00000"],
};

export function createRgbaSurface(
  width: number = CANVAS_WIDTH,
  height: number = CANVAS_HEIGHT,
): RgbaSurface {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };
}

export function countNonTransparentPixels(surface: RgbaSurface, minAlpha: number = 1): number {
  let count = 0;
  const { data } = surface;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] >= minAlpha) count += 1;
  }
  return count;
}

function isSoftwareGradient(style: CanvasPaintStyle): style is SoftwareGradient {
  return typeof style === "object" && style !== null && "stops" in style && "kind" in style;
}

function sampleGradient(gradient: SoftwareGradient, x: number, y: number): RgbaColor {
  if (gradient.stops.length === 0) {
    return { r: 0, g: 0, b: 0, a: 0 };
  }
  if (gradient.stops.length === 1) {
    return gradient.stops[0].color;
  }

  let t = 0;
  if (gradient.kind === "linear") {
    const [x0, y0, x1, y1] = gradient.coords;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const lenSq = dx * dx + dy * dy;
    t = lenSq > 1e-6 ? clamp01(((x - x0) * dx + (y - y0) * dy) / lenSq) : 0;
  } else {
    const [x0, y0, r0, , , r1] = gradient.coords;
    const dist = Math.hypot(x - x0, y - y0);
    t = r1 > r0 ? clamp01((dist - r0) / (r1 - r0)) : 0;
  }

  const stops = gradient.stops;
  if (t <= stops[0].offset) return stops[0].color;
  const last = stops[stops.length - 1];
  if (t >= last.offset) return last.color;

  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    if (t >= a.offset && t <= b.offset) {
      const span = Math.max(1e-6, b.offset - a.offset);
      const u = (t - a.offset) / span;
      return {
        r: Math.round(lerp(a.color.r, b.color.r, u)),
        g: Math.round(lerp(a.color.g, b.color.g, u)),
        b: Math.round(lerp(a.color.b, b.color.b, u)),
        a: lerp(a.color.a, b.color.a, u),
      };
    }
  }

  return last.color;
}

function blendPixel(
  data: Uint8ClampedArray,
  idx: number,
  sr: number,
  sg: number,
  sb: number,
  sa: number,
): void {
  if (sa <= 0.001) return;
  const dstA = data[idx + 3] / 255;

  if (sa >= 0.999 || dstA <= 0.001) {
    data[idx] = sr;
    data[idx + 1] = sg;
    data[idx + 2] = sb;
    data[idx + 3] = Math.round(clamp01(sa) * 255);
    return;
  }

  const invSa = 1 - sa;
  const outA = sa + dstA * invSa;
  if (outA <= 0.0001) return;

  data[idx] = Math.round((sr * sa + data[idx] * dstA * invSa) / outA);
  data[idx + 1] = Math.round((sg * sa + data[idx + 1] * dstA * invSa) / outA);
  data[idx + 2] = Math.round((sb * sa + data[idx + 2] * dstA * invSa) / outA);
  data[idx + 3] = Math.round(clamp01(outA) * 255);
}

/**
 * Pure-TypeScript software CanvasLike2D context backed by a transparent RGBA Uint8ClampedArray.
 * Enables deterministic headless Node overlay rendering (cards, badges, vector QR, bitmap text)
 * with zero native bindings or browser DOM dependencies.
 */
export function createSoftwareContext2D(surface: RgbaSurface): SoftwareCanvasContext2D {
  const { width, height, data } = surface;
  const stack: SoftwareState[] = [];
  let subpaths: Point2D[][] = [];
  let currentPath: Point2D[] = [];

  const state: SoftwareState = {
    fillStyle: "#ffffff",
    strokeStyle: "#ffffff",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: '400 24px "Plus Jakarta Sans", sans-serif',
    textAlign: "left",
    textBaseline: "alphabetic",
    shadowColor: "rgba(0,0,0,0)",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    tx: 0,
    ty: 0,
    sx: 1,
    sy: 1,
    clipMinX: 0,
    clipMinY: 0,
    clipMaxX: width,
    clipMaxY: height,
  };

  const toWorld = (x: number, y: number): Point2D => ({
    x: state.tx + x * state.sx,
    y: state.ty + y * state.sy,
  });

  const resolveSolidOrNull = (style: CanvasPaintStyle): RgbaColor | null => {
    if (typeof style === "string") {
      const c = parseColor(style);
      return { ...c, a: c.a * state.globalAlpha };
    }
    return null;
  };

  const fillSpan = (
    y: number,
    xStart: number,
    xEnd: number,
    style: CanvasPaintStyle,
  ): void => {
    if (y < state.clipMinY || y >= state.clipMaxY) return;
    const minX = Math.max(state.clipMinX, Math.floor(xStart));
    const maxX = Math.min(state.clipMaxX, Math.ceil(xEnd));
    if (minX >= maxX) return;

    const solid = resolveSolidOrNull(style);
    const rowOffset = y * width * 4;

    if (solid) {
      if (solid.a <= 0.002) return;
      for (let x = minX; x < maxX; x += 1) {
        blendPixel(data, rowOffset + x * 4, solid.r, solid.g, solid.b, solid.a);
      }
      return;
    }

    if (isSoftwareGradient(style)) {
      for (let x = minX; x < maxX; x += 1) {
        const c = sampleGradient(style, x, y);
        blendPixel(data, rowOffset + x * 4, c.r, c.g, c.b, c.a * state.globalAlpha);
      }
    }
  };

  const fillRectWorld = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    style: CanvasPaintStyle,
  ): void => {
    const minY = Math.max(state.clipMinY, Math.floor(Math.min(y0, y1)));
    const maxY = Math.min(state.clipMaxY, Math.ceil(Math.max(y0, y1)));
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    for (let y = minY; y < maxY; y += 1) {
      fillSpan(y, left, right, style);
    }
  };

  const fillPolygon = (polygons: Point2D[][], style: CanvasPaintStyle): void => {
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const poly of polygons) {
      if (poly.length < 3) continue;
      for (const pt of poly) {
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
    }
    if (!Number.isFinite(minY)) return;

    const startY = Math.max(state.clipMinY, Math.floor(minY));
    const endY = Math.min(state.clipMaxY, Math.ceil(maxY));
    const intersections: number[] = [];

    for (let y = startY; y < endY; y += 1) {
      const scanY = y + 0.5;
      intersections.length = 0;

      for (const poly of polygons) {
        const n = poly.length;
        if (n < 3) continue;
        for (let i = 0; i < n; i += 1) {
          const p1 = poly[i];
          const p2 = poly[(i + 1) % n];
          if ((p1.y <= scanY && p2.y > scanY) || (p2.y <= scanY && p1.y > scanY)) {
            const t = (scanY - p1.y) / (p2.y - p1.y);
            intersections.push(p1.x + t * (p2.x - p1.x));
          }
        }
      }

      if (intersections.length < 2) continue;
      intersections.sort((a, b) => a - b);
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        fillSpan(y, intersections[i], intersections[i + 1], style);
      }
    }
  };

  const strokeSegment = (
    p1: Point2D,
    p2: Point2D,
    halfWidth: number,
    style: CanvasPaintStyle,
  ): void => {
    const minX = Math.max(state.clipMinX, Math.floor(Math.min(p1.x, p2.x) - halfWidth - 1));
    const maxX = Math.min(state.clipMaxX, Math.ceil(Math.max(p1.x, p2.x) + halfWidth + 1));
    const minY = Math.max(state.clipMinY, Math.floor(Math.min(p1.y, p2.y) - halfWidth - 1));
    const maxY = Math.min(state.clipMaxY, Math.ceil(Math.max(p1.y, p2.y) + halfWidth + 1));

    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const lenSq = dx * dx + dy * dy;
    const rSq = halfWidth * halfWidth;

    const solid = resolveSolidOrNull(style);
    for (let y = minY; y < maxY; y += 1) {
      const py = y + 0.5;
      const rowOffset = y * width * 4;
      for (let x = minX; x < maxX; x += 1) {
        const px = x + 0.5;
        let t = 0;
        if (lenSq > 1e-6) {
          t = clamp01(((px - p1.x) * dx + (py - p1.y) * dy) / lenSq);
        }
        const cx = p1.x + t * dx;
        const cy = p1.y + t * dy;
        const distSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if (distSq <= rSq) {
          if (solid) {
            blendPixel(data, rowOffset + x * 4, solid.r, solid.g, solid.b, solid.a);
          } else if (isSoftwareGradient(style)) {
            const c = sampleGradient(style, x, y);
            blendPixel(data, rowOffset + x * 4, c.r, c.g, c.b, c.a * state.globalAlpha);
          }
        }
      }
    }
  };

  const commitCurrentPath = (): void => {
    if (currentPath.length > 0) {
      subpaths.push(currentPath);
      currentPath = [];
    }
  };

  const ctx: SoftwareCanvasContext2D = {
    surface,

    get fillStyle() {
      return state.fillStyle;
    },
    set fillStyle(v: CanvasPaintStyle) {
      state.fillStyle = v;
    },
    get strokeStyle() {
      return state.strokeStyle;
    },
    set strokeStyle(v: CanvasPaintStyle) {
      state.strokeStyle = v;
    },
    get lineWidth() {
      return state.lineWidth;
    },
    set lineWidth(v: number) {
      state.lineWidth = v;
    },
    get lineCap() {
      return state.lineCap;
    },
    set lineCap(v: CanvasLineCapLike) {
      state.lineCap = v;
    },
    get lineJoin() {
      return state.lineJoin;
    },
    set lineJoin(v: CanvasLineJoinLike) {
      state.lineJoin = v;
    },
    get globalAlpha() {
      return state.globalAlpha;
    },
    set globalAlpha(v: number) {
      state.globalAlpha = v;
    },
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    get textAlign() {
      return state.textAlign;
    },
    set textAlign(v: CanvasTextAlignLike) {
      state.textAlign = v;
    },
    get textBaseline() {
      return state.textBaseline;
    },
    set textBaseline(v: CanvasTextBaselineLike) {
      state.textBaseline = v;
    },
    get shadowColor() {
      return state.shadowColor;
    },
    set shadowColor(v: string) {
      state.shadowColor = v;
    },
    get shadowBlur() {
      return state.shadowBlur;
    },
    set shadowBlur(v: number) {
      state.shadowBlur = v;
    },
    get shadowOffsetX() {
      return state.shadowOffsetX;
    },
    set shadowOffsetX(v: number) {
      state.shadowOffsetX = v;
    },
    get shadowOffsetY() {
      return state.shadowOffsetY;
    },
    set shadowOffsetY(v: number) {
      state.shadowOffsetY = v;
    },

    save() {
      stack.push({ ...state });
    },
    restore() {
      const prev = stack.pop();
      if (prev) Object.assign(state, prev);
    },
    translate(x: number, y: number) {
      state.tx += x * state.sx;
      state.ty += y * state.sy;
    },
    scale(x: number, y: number) {
      state.sx *= x;
      state.sy *= y;
    },
    rotate() {
      // Rotation is unused in axis-aligned overlay compositing.
    },

    beginPath() {
      subpaths = [];
      currentPath = [];
    },
    closePath() {
      if (currentPath.length > 2) {
        currentPath.push({ ...currentPath[0] });
      }
      commitCurrentPath();
    },
    moveTo(x: number, y: number) {
      commitCurrentPath();
      currentPath.push(toWorld(x, y));
    },
    lineTo(x: number, y: number) {
      currentPath.push(toWorld(x, y));
    },
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number) {
      const start = currentPath[currentPath.length - 1] ?? toWorld(cpx, cpy);
      const cp = toWorld(cpx, cpy);
      const end = toWorld(x, y);
      const steps = 6;
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const inv = 1 - t;
        currentPath.push({
          x: inv * inv * start.x + 2 * inv * t * cp.x + t * t * end.x,
          y: inv * inv * start.y + 2 * inv * t * cp.y + t * t * end.y,
        });
      }
    },
    bezierCurveTo(
      cp1x: number,
      cp1y: number,
      cp2x: number,
      cp2y: number,
      x: number,
      y: number,
    ) {
      const start = currentPath[currentPath.length - 1] ?? toWorld(cp1x, cp1y);
      const c1 = toWorld(cp1x, cp1y);
      const c2 = toWorld(cp2x, cp2y);
      const end = toWorld(x, y);
      const steps = 8;
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const inv = 1 - t;
        currentPath.push({
          x:
            inv ** 3 * start.x +
            3 * inv * inv * t * c1.x +
            3 * inv * t * t * c2.x +
            t ** 3 * end.x,
          y:
            inv ** 3 * start.y +
            3 * inv * inv * t * c1.y +
            3 * inv * t * t * c2.y +
            t ** 3 * end.y,
        });
      }
    },
    arc(
      x: number,
      y: number,
      radius: number,
      startAngle: number,
      endAngle: number,
      counterclockwise: boolean = false,
    ) {
      let sweep = endAngle - startAngle;
      if (counterclockwise && sweep > 0) sweep -= Math.PI * 2;
      if (!counterclockwise && sweep < 0) sweep += Math.PI * 2;
      const steps = Math.max(8, Math.ceil((Math.abs(sweep) / (Math.PI * 2)) * 24));
      for (let i = 0; i <= steps; i += 1) {
        const angle = startAngle + (sweep * i) / steps;
        currentPath.push(toWorld(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius));
      }
    },
    rect(x: number, y: number, w: number, h: number) {
      commitCurrentPath();
      currentPath = [
        toWorld(x, y),
        toWorld(x + w, y),
        toWorld(x + w, y + h),
        toWorld(x, y + h),
      ];
      commitCurrentPath();
    },
    clip() {
      const all = currentPath.length > 0 ? [...subpaths, currentPath] : subpaths;
      let minX = Number.POSITIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const poly of all) {
        for (const pt of poly) {
          if (pt.x < minX) minX = pt.x;
          if (pt.y < minY) minY = pt.y;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.y > maxY) maxY = pt.y;
        }
      }
      if (Number.isFinite(minX)) {
        state.clipMinX = Math.max(state.clipMinX, Math.floor(minX));
        state.clipMinY = Math.max(state.clipMinY, Math.floor(minY));
        state.clipMaxX = Math.min(state.clipMaxX, Math.ceil(maxX));
        state.clipMaxY = Math.min(state.clipMaxY, Math.ceil(maxY));
      }
    },
    fill() {
      const all = currentPath.length > 0 ? [...subpaths, currentPath] : subpaths;
      fillPolygon(all, state.fillStyle);
    },
    stroke() {
      const all = currentPath.length > 0 ? [...subpaths, currentPath] : subpaths;
      const halfW = Math.max(0.5, (state.lineWidth * Math.abs(state.sx)) / 2);
      for (const poly of all) {
        for (let i = 0; i + 1 < poly.length; i += 1) {
          strokeSegment(poly[i], poly[i + 1], halfW, state.strokeStyle);
        }
      }
    },
    setLineDash() {
      // Solid fallback for lightweight software strokes
    },

    fillRect(x: number, y: number, w: number, h: number) {
      const p1 = toWorld(x, y);
      const p2 = toWorld(x + w, y + h);
      fillRectWorld(p1.x, p1.y, p2.x, p2.y, state.fillStyle);
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      const p1 = toWorld(x, y);
      const p2 = toWorld(x + w, y + h);
      const halfW = Math.max(0.5, (state.lineWidth * Math.abs(state.sx)) / 2);
      const topRight = { x: p2.x, y: p1.y };
      const bottomLeft = { x: p1.x, y: p2.y };
      strokeSegment(p1, topRight, halfW, state.strokeStyle);
      strokeSegment(topRight, p2, halfW, state.strokeStyle);
      strokeSegment(p2, bottomLeft, halfW, state.strokeStyle);
      strokeSegment(bottomLeft, p1, halfW, state.strokeStyle);
    },
    clearRect(x: number, y: number, w: number, h: number) {
      const p1 = toWorld(x, y);
      const p2 = toWorld(x + w, y + h);
      const minX = Math.max(0, Math.floor(Math.min(p1.x, p2.x)));
      const maxX = Math.min(width, Math.ceil(Math.max(p1.x, p2.x)));
      const minY = Math.max(0, Math.floor(Math.min(p1.y, p2.y)));
      const maxY = Math.min(height, Math.ceil(Math.max(p1.y, p2.y)));

      if (minX === 0 && minY === 0 && maxX === width && maxY === height) {
        data.fill(0);
        return;
      }

      for (let row = minY; row < maxY; row += 1) {
        const start = (row * width + minX) * 4;
        const end = (row * width + maxX) * 4;
        data.fill(0, start, end);
      }
    },

    measureText(text: string): TextMetricsLike {
      const fontSize = parseFontSize(state.font);
      return {
        width: estimateTextWidth(text, state.font),
        actualBoundingBoxAscent: fontSize * 0.8,
        actualBoundingBoxDescent: fontSize * 0.2,
      };
    },

    fillText(text: string, x: number, y: number, maxWidth?: number) {
      if (!text) return;
      const fontSize = parseFontSize(state.font);
      const measuredW = estimateTextWidth(text, state.font);
      const targetLocalW =
        maxWidth !== undefined && maxWidth > 0 ? Math.min(measuredW, maxWidth) : measuredW;

      const worldOrigin = toWorld(x, y);
      const scaledW = targetLocalW * Math.abs(state.sx);
      const scaledH = fontSize * Math.abs(state.sy);

      let left = worldOrigin.x;
      if (state.textAlign === "center") {
        left = worldOrigin.x - scaledW / 2;
      } else if (state.textAlign === "right" || state.textAlign === "end") {
        left = worldOrigin.x - scaledW;
      }

      let top = worldOrigin.y;
      if (state.textBaseline === "middle") {
        top = worldOrigin.y - scaledH / 2;
      } else if (state.textBaseline === "bottom") {
        top = worldOrigin.y - scaledH;
      } else if (state.textBaseline === "alphabetic" || state.textBaseline === "ideographic") {
        top = worldOrigin.y - scaledH * 0.8;
      }

      const glyphCount = text.length;
      if (glyphCount === 0) return;

      const cellAdvance = scaledW / glyphCount;
      const pixelW = Math.max(1, (cellAdvance * 0.84) / 5);
      const pixelH = Math.max(1, (scaledH * 0.82) / 7);
      const glyphTop = top + scaledH * 0.09;

      for (let i = 0; i < glyphCount; i += 1) {
        const rawChar = text[i];
        const ch = BITMAP_FONT_5X7[rawChar] ? rawChar : rawChar.toUpperCase();
        const bitmap = BITMAP_FONT_5X7[ch] ?? BITMAP_FONT_5X7[" "];
        const gx = left + i * cellAdvance;

        for (let row = 0; row < 7; row += 1) {
          const bits = bitmap[row];
          for (let col = 0; col < 5; col += 1) {
            if (bits[col] === "1") {
              const px0 = gx + col * pixelW;
              const py0 = glyphTop + row * pixelH;
              fillRectWorld(px0, py0, px0 + pixelW, py0 + pixelH, state.fillStyle);
            }
          }
        }
      }
    },

    strokeText(text: string, x: number, y: number, maxWidth?: number) {
      if (!text) return;
      const fontSize = parseFontSize(state.font);
      const measuredW = estimateTextWidth(text, state.font);
      const targetLocalW =
        maxWidth !== undefined && maxWidth > 0 ? Math.min(measuredW, maxWidth) : measuredW;

      const worldOrigin = toWorld(x, y);
      const scaledW = targetLocalW * Math.abs(state.sx);
      const scaledH = fontSize * Math.abs(state.sy);

      let left = worldOrigin.x;
      if (state.textAlign === "center") {
        left = worldOrigin.x - scaledW / 2;
      } else if (state.textAlign === "right" || state.textAlign === "end") {
        left = worldOrigin.x - scaledW;
      }

      let top = worldOrigin.y;
      if (state.textBaseline === "middle") {
        top = worldOrigin.y - scaledH / 2;
      } else if (state.textBaseline === "bottom") {
        top = worldOrigin.y - scaledH;
      } else if (state.textBaseline === "alphabetic" || state.textBaseline === "ideographic") {
        top = worldOrigin.y - scaledH * 0.8;
      }

      const glyphCount = text.length;
      if (glyphCount === 0) return;

      const cellAdvance = scaledW / glyphCount;
      const pixelW = Math.max(1, (cellAdvance * 0.84) / 5);
      const pixelH = Math.max(1, (scaledH * 0.82) / 7);
      const glyphTop = top + scaledH * 0.09;
      const outlinePad = clamp(Math.round((state.lineWidth * Math.abs(state.sx)) / 2.6), 1, 4);

      for (let i = 0; i < glyphCount; i += 1) {
        const rawChar = text[i];
        const ch = BITMAP_FONT_5X7[rawChar] ? rawChar : rawChar.toUpperCase();
        const bitmap = BITMAP_FONT_5X7[ch] ?? BITMAP_FONT_5X7[" "];
        const gx = left + i * cellAdvance;

        for (let row = 0; row < 7; row += 1) {
          const bits = bitmap[row];
          for (let col = 0; col < 5; col += 1) {
            if (bits[col] === "1") {
              const px0 = gx + col * pixelW - outlinePad;
              const py0 = glyphTop + row * pixelH - outlinePad;
              fillRectWorld(
                px0,
                py0,
                px0 + pixelW + outlinePad * 2,
                py0 + pixelH + outlinePad * 2,
                state.strokeStyle,
              );
            }
          }
        }
      }
    },

    createLinearGradient(x0: number, y0: number, x1: number, y1: number): SoftwareGradient {
      const p0 = toWorld(x0, y0);
      const p1 = toWorld(x1, y1);
      return {
        kind: "linear",
        coords: [p0.x, p0.y, p1.x, p1.y],
        stops: [],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset: clamp(offset, 0, 1), color: parseColor(color) });
          this.stops.sort((a, b) => a.offset - b.offset);
        },
      };
    },

    createRadialGradient(
      x0: number,
      y0: number,
      r0: number,
      x1: number,
      y1: number,
      r1: number,
    ): SoftwareGradient {
      const p0 = toWorld(x0, y0);
      const p1 = toWorld(x1, y1);
      const scaleAvg = (Math.abs(state.sx) + Math.abs(state.sy)) / 2;
      return {
        kind: "radial",
        coords: [p0.x, p0.y, r0 * scaleAvg, p1.x, p1.y, r1 * scaleAvg],
        stops: [],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset: clamp(offset, 0, 1), color: parseColor(color) });
          this.stops.sort((a, b) => a.offset - b.offset);
        },
      };
    },
  };

  return ctx;
}

/**
 * Renders a transparent 1080x1920 overlay frame directly into a pure-TS RGBA
 * Uint8ClampedArray buffer for headless Node FFmpeg compositing without Chromium.
 */
export function renderOverlayToRgbaBuffer(input: OverlayFrameInput): RgbaSurface {
  const width = input.width ?? CANVAS_WIDTH;
  const height = input.height ?? CANVAS_HEIGHT;
  const surface = createRgbaSurface(width, height);
  const ctx = createSoftwareContext2D(surface);
  renderOverlayFrame(ctx, { ...input, width, height, clearCanvas: false });
  return surface;
}
