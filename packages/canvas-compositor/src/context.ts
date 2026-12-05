import { CANVAS_HEIGHT, CANVAS_WIDTH } from "@revs/shared-types";

export const SAFE_BOUNDS = {
  left: 72,
  right: 1008,
  top: 220,
  bottom: 1680,
  width: 936,
  height: 1460,
} as const;

export interface SafeBoundsRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface CanvasGradientLike {
  addColorStop(offset: number, color: string): void;
}

export interface CanvasPatternLike {
  setTransform(transform?: DOMMatrix2DInit): void;
}

export type CanvasPaintStyle = string | CanvasGradientLike | CanvasPatternLike;

export type CanvasTextAlignLike = "left" | "right" | "center" | "start" | "end";
export type CanvasTextBaselineLike =
  | "top"
  | "hanging"
  | "middle"
  | "alphabetic"
  | "ideographic"
  | "bottom";
export type CanvasLineCapLike = "butt" | "round" | "square";
export type CanvasLineJoinLike = "bevel" | "round" | "miter";

export interface TextMetricsLike {
  readonly width: number;
  readonly actualBoundingBoxAscent?: number;
  readonly actualBoundingBoxDescent?: number;
}

/**
 * Structural image source compatible with HTMLImageElement, HTMLVideoElement,
 * HTMLCanvasElement, OffscreenCanvas, ImageBitmap, or synthetic test fixtures.
 */
export interface CanvasImageSourceLike {
  readonly width?: number;
  readonly height?: number;
  readonly naturalWidth?: number;
  readonly naturalHeight?: number;
  readonly videoWidth?: number;
  readonly videoHeight?: number;
}

/**
 * Isomorphic 2D canvas drawing contract compatible with browser
 * CanvasRenderingContext2D, Electron OffscreenCanvasRenderingContext2D,
 * pure-TS software rasterizers, and deterministic Node recording contexts.
 */
export interface CanvasLike2D {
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
  filter?: string;

  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;

  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  rect(x: number, y: number, w: number, h: number): void;
  clip(): void;
  fill(): void;
  stroke(): void;
  setLineDash(segments: number[]): void;

  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;

  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  strokeText?(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): TextMetricsLike;

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradientLike;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradientLike;

  drawImage?(
    image: CanvasImageSource,
    dx: number,
    dy: number,
    dw?: number,
    dh?: number,
  ): void;
  drawImage?(
    image: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

export interface BoundingBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RecordedTextCall {
  text: string;
  x: number;
  y: number;
  worldX: number;
  worldY: number;
  font: string;
  fontSize: number;
  align: CanvasTextAlignLike;
  baseline: CanvasTextBaselineLike;
  measuredWidth: number;
  renderedWidth: number;
  maxWidth?: number;
  alpha: number;
  fillStyle: string;
  box: BoundingBox;
}

export type RecordedDrawOp =
  | { type: "clearRect"; x: number; y: number; w: number; h: number }
  | {
      type: "fillRect";
      x: number;
      y: number;
      w: number;
      h: number;
      worldBox: BoundingBox;
      fillStyle: string;
      alpha: number;
    }
  | {
      type: "strokeRect";
      x: number;
      y: number;
      w: number;
      h: number;
      worldBox: BoundingBox;
      strokeStyle: string;
      lineWidth: number;
      alpha: number;
    }
  | {
      type: "fillPath";
      pointsCount: number;
      fillStyle: string;
      alpha: number;
      worldBox: BoundingBox | null;
    }
  | {
      type: "strokePath";
      pointsCount: number;
      strokeStyle: string;
      lineWidth: number;
      alpha: number;
      worldBox: BoundingBox | null;
    }
  | { type: "fillText"; call: RecordedTextCall }
  | { type: "strokeText"; call: RecordedTextCall }
  | { type: "drawImage"; args: number[]; alpha: number; filter?: string }
  | { type: "clip" };

export interface RecordedGradient extends CanvasGradientLike {
  kind: "linear" | "radial";
  coords: number[];
  stops: Array<{ offset: number; color: string }>;
}

interface ContextStateSnapshot {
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
  filter: string;
  lineDash: number[];
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  rotation: number;
}

export interface RecordingContext2D extends CanvasLike2D {
  readonly width: number;
  readonly height: number;
  readonly ops: RecordedDrawOp[];
  readonly textCalls: RecordedTextCall[];
  reset(): void;
}

export function parseFontSize(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/i.exec(font);
  if (!match) return 24;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 24;
}

export function isBoldFont(font: string): boolean {
  return /\b(600|700|800|900|bold|semibold|extrabold)\b/i.test(font);
}

/**
 * Deterministic proportional character-width estimation used in headless Node
 * testing and software text measurement when no native font engine is present.
 */
export function estimateTextWidth(text: string, font: string): number {
  const size = parseFontSize(font);
  const weightFactor = isBoldFont(font) ? 1.05 : 1.0;
  let units = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === " ") {
      units += 0.28;
    } else if ("ilI1|!.,:;'`".includes(ch)) {
      units += 0.28;
    } else if ("fjrt()[]/\\-".includes(ch)) {
      units += 0.36;
    } else if ("mwMW@%".includes(ch)) {
      units += 0.84;
    } else if (ch >= "A" && ch <= "Z") {
      units += 0.65;
    } else if (ch >= "0" && ch <= "9") {
      units += 0.58;
    } else {
      units += 0.54;
    }
  }

  return units * size * weightFactor;
}

function paintStyleLabel(style: CanvasPaintStyle): string {
  if (typeof style === "string") return style;
  if ("kind" in style && "stops" in style) {
    const g = style as RecordedGradient;
    return `${g.kind}-gradient(${g.stops.map((s) => s.color).join(",")})`;
  }
  return "[object]";
}

/**
 * Deterministic Canvas2D recording context for Node unit and layout bounds tests.
 * Tracks full transform state (translate/scale), draw operations, and exact
 * world-space text bounding boxes.
 */
export function createRecordingContext2D(
  width: number = CANVAS_WIDTH,
  height: number = CANVAS_HEIGHT,
): RecordingContext2D {
  const ops: RecordedDrawOp[] = [];
  const textCalls: RecordedTextCall[] = [];
  const stack: ContextStateSnapshot[] = [];

  let pathPoints: Array<{ x: number; y: number }> = [];

  const state: ContextStateSnapshot = {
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
    filter: "none",
    lineDash: [],
    tx: 0,
    ty: 0,
    sx: 1,
    sy: 1,
    rotation: 0,
  };

  const toWorld = (x: number, y: number): { x: number; y: number } => ({
    x: state.tx + x * state.sx,
    y: state.ty + y * state.sy,
  });

  const rectToWorldBox = (x: number, y: number, w: number, h: number): BoundingBox => {
    const p1 = toWorld(x, y);
    const p2 = toWorld(x + w, y + h);
    return {
      left: Math.min(p1.x, p2.x),
      top: Math.min(p1.y, p2.y),
      right: Math.max(p1.x, p2.x),
      bottom: Math.max(p1.y, p2.y),
    };
  };

  const pathWorldBox = (): BoundingBox | null => {
    if (pathPoints.length === 0) return null;
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const pt of pathPoints) {
      if (pt.x < left) left = pt.x;
      if (pt.y < top) top = pt.y;
      if (pt.x > right) right = pt.x;
      if (pt.y > bottom) bottom = pt.y;
    }
    return { left, top, right, bottom };
  };

  const ctx: RecordingContext2D = {
    width,
    height,
    ops,
    textCalls,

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
    get filter() {
      return state.filter;
    },
    set filter(v: string) {
      state.filter = v || "none";
    },

    save() {
      stack.push({ ...state, lineDash: [...state.lineDash] });
    },
    restore() {
      const prev = stack.pop();
      if (prev) {
        Object.assign(state, prev);
      }
    },
    translate(x: number, y: number) {
      state.tx += x * state.sx;
      state.ty += y * state.sy;
    },
    scale(x: number, y: number) {
      state.sx *= x;
      state.sy *= y;
    },
    rotate(angle: number) {
      state.rotation += angle;
    },

    beginPath() {
      pathPoints = [];
    },
    closePath() {
      // Closing connects back to first point; bounding box unchanged.
    },
    moveTo(x: number, y: number) {
      pathPoints.push(toWorld(x, y));
    },
    lineTo(x: number, y: number) {
      pathPoints.push(toWorld(x, y));
    },
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number) {
      pathPoints.push(toWorld(cpx, cpy), toWorld(x, y));
    },
    bezierCurveTo(
      cp1x: number,
      cp1y: number,
      cp2x: number,
      cp2y: number,
      x: number,
      y: number,
    ) {
      pathPoints.push(toWorld(cp1x, cp1y), toWorld(cp2x, cp2y), toWorld(x, y));
    },
    arc(x: number, y: number, radius: number) {
      const p1 = toWorld(x - radius, y - radius);
      const p2 = toWorld(x + radius, y + radius);
      pathPoints.push(p1, p2);
    },
    rect(x: number, y: number, w: number, h: number) {
      pathPoints.push(toWorld(x, y), toWorld(x + w, y + h));
    },
    clip() {
      ops.push({ type: "clip" });
    },
    fill() {
      ops.push({
        type: "fillPath",
        pointsCount: pathPoints.length,
        fillStyle: paintStyleLabel(state.fillStyle),
        alpha: state.globalAlpha,
        worldBox: pathWorldBox(),
      });
    },
    stroke() {
      ops.push({
        type: "strokePath",
        pointsCount: pathPoints.length,
        strokeStyle: paintStyleLabel(state.strokeStyle),
        lineWidth: state.lineWidth,
        alpha: state.globalAlpha,
        worldBox: pathWorldBox(),
      });
    },
    setLineDash(segments: number[]) {
      state.lineDash = [...segments];
    },

    fillRect(x: number, y: number, w: number, h: number) {
      ops.push({
        type: "fillRect",
        x,
        y,
        w,
        h,
        worldBox: rectToWorldBox(x, y, w, h),
        fillStyle: paintStyleLabel(state.fillStyle),
        alpha: state.globalAlpha,
      });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      ops.push({
        type: "strokeRect",
        x,
        y,
        w,
        h,
        worldBox: rectToWorldBox(x, y, w, h),
        strokeStyle: paintStyleLabel(state.strokeStyle),
        lineWidth: state.lineWidth,
        alpha: state.globalAlpha,
      });
    },
    clearRect(x: number, y: number, w: number, h: number) {
      ops.push({ type: "clearRect", x, y, w, h });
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
      const fontSize = parseFontSize(state.font);
      const measuredWidth = estimateTextWidth(text, state.font);
      const renderedLocalWidth =
        maxWidth !== undefined && maxWidth > 0
          ? Math.min(measuredWidth, maxWidth)
          : measuredWidth;

      const worldOrigin = toWorld(x, y);
      const scaledWidth = renderedLocalWidth * Math.abs(state.sx);
      const scaledHeight = fontSize * Math.abs(state.sy);

      let left = worldOrigin.x;
      if (state.textAlign === "center") {
        left = worldOrigin.x - scaledWidth / 2;
      } else if (state.textAlign === "right" || state.textAlign === "end") {
        left = worldOrigin.x - scaledWidth;
      }

      let top = worldOrigin.y;
      if (state.textBaseline === "middle") {
        top = worldOrigin.y - scaledHeight / 2;
      } else if (state.textBaseline === "bottom") {
        top = worldOrigin.y - scaledHeight;
      } else if (state.textBaseline === "alphabetic" || state.textBaseline === "ideographic") {
        top = worldOrigin.y - scaledHeight * 0.8;
      }

      const call: RecordedTextCall = {
        text,
        x,
        y,
        worldX: worldOrigin.x,
        worldY: worldOrigin.y,
        font: state.font,
        fontSize,
        align: state.textAlign,
        baseline: state.textBaseline,
        measuredWidth,
        renderedWidth: scaledWidth,
        maxWidth,
        alpha: state.globalAlpha,
        fillStyle: paintStyleLabel(state.fillStyle),
        box: {
          left,
          top,
          right: left + scaledWidth,
          bottom: top + scaledHeight,
        },
      };

      textCalls.push(call);
      ops.push({ type: "fillText", call });
    },

    strokeText(text: string, x: number, y: number, maxWidth?: number) {
      const fontSize = parseFontSize(state.font);
      const measuredWidth = estimateTextWidth(text, state.font);
      const renderedLocalWidth =
        maxWidth !== undefined && maxWidth > 0
          ? Math.min(measuredWidth, maxWidth)
          : measuredWidth;

      const worldOrigin = toWorld(x, y);
      const scaledWidth = renderedLocalWidth * Math.abs(state.sx);
      const scaledHeight = fontSize * Math.abs(state.sy);

      let left = worldOrigin.x;
      if (state.textAlign === "center") {
        left = worldOrigin.x - scaledWidth / 2;
      } else if (state.textAlign === "right" || state.textAlign === "end") {
        left = worldOrigin.x - scaledWidth;
      }

      let top = worldOrigin.y;
      if (state.textBaseline === "middle") {
        top = worldOrigin.y - scaledHeight / 2;
      } else if (state.textBaseline === "bottom") {
        top = worldOrigin.y - scaledHeight;
      } else if (state.textBaseline === "alphabetic" || state.textBaseline === "ideographic") {
        top = worldOrigin.y - scaledHeight * 0.8;
      }

      const call: RecordedTextCall = {
        text,
        x,
        y,
        worldX: worldOrigin.x,
        worldY: worldOrigin.y,
        font: state.font,
        fontSize,
        align: state.textAlign,
        baseline: state.textBaseline,
        measuredWidth,
        renderedWidth: scaledWidth,
        maxWidth,
        alpha: state.globalAlpha,
        fillStyle: paintStyleLabel(state.strokeStyle),
        box: {
          left,
          top,
          right: left + scaledWidth,
          bottom: top + scaledHeight,
        },
      };

      ops.push({ type: "strokeText", call });
    },

    createLinearGradient(x0: number, y0: number, x1: number, y1: number): RecordedGradient {
      const gradient: RecordedGradient = {
        kind: "linear",
        coords: [x0, y0, x1, y1],
        stops: [],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset, color });
        },
      };
      return gradient;
    },

    createRadialGradient(
      x0: number,
      y0: number,
      r0: number,
      x1: number,
      y1: number,
      r1: number,
    ): RecordedGradient {
      const gradient: RecordedGradient = {
        kind: "radial",
        coords: [x0, y0, r0, x1, y1, r1],
        stops: [],
        addColorStop(offset: number, color: string) {
          this.stops.push({ offset, color });
        },
      };
      return gradient;
    },

    drawImage(...rawArgs: unknown[]) {
      const numericArgs = rawArgs.slice(1).filter((v): v is number => typeof v === "number");
      ops.push({
        type: "drawImage",
        args: numericArgs,
        alpha: state.globalAlpha,
        filter: state.filter,
      });
    },

    reset() {
      ops.length = 0;
      textCalls.length = 0;
      stack.length = 0;
      pathPoints = [];
      state.fillStyle = "#ffffff";
      state.strokeStyle = "#ffffff";
      state.lineWidth = 1;
      state.lineCap = "butt";
      state.lineJoin = "miter";
      state.globalAlpha = 1;
      state.font = '400 24px "Plus Jakarta Sans", sans-serif';
      state.textAlign = "left";
      state.textBaseline = "alphabetic";
      state.shadowColor = "rgba(0,0,0,0)";
      state.shadowBlur = 0;
      state.shadowOffsetX = 0;
      state.shadowOffsetY = 0;
      state.filter = "none";
      state.lineDash = [];
      state.tx = 0;
      state.ty = 0;
      state.sx = 1;
      state.sy = 1;
      state.rotation = 0;
    },
  };

  return ctx;
}
