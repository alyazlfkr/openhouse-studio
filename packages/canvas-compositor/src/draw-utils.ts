import {
  SAFE_BOUNDS,
  parseFontSize,
  type CanvasImageSourceLike,
  type CanvasLike2D,
  type CanvasTextAlignLike,
  type CanvasTextBaselineLike,
  type SafeBoundsRect,
} from "./context.ts";
import { clamp } from "./easing.ts";

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(input: string, fallback: RgbaColor = { r: 17, g: 24, b: 39, a: 1 }): RgbaColor {
  const trimmed = input.trim();

  // #RGB or #RGBA
  const shortHex = /^#([0-9a-f]{3,4})$/i.exec(trimmed);
  if (shortHex) {
    const h = shortHex[1];
    const r = Number.parseInt(h[0] + h[0], 16);
    const g = Number.parseInt(h[1] + h[1], 16);
    const b = Number.parseInt(h[2] + h[2], 16);
    const a = h.length === 4 ? Number.parseInt(h[3] + h[3], 16) / 255 : 1;
    return { r, g, b, a };
  }

  // #RRGGBB or #RRGGBBAA
  const longHex = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
  if (longHex) {
    const h = longHex[1];
    const r = Number.parseInt(h.slice(0, 2), 16);
    const g = Number.parseInt(h.slice(2, 4), 16);
    const b = Number.parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? Number.parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }

  // rgb(...) or rgba(...)
  const rgbaMatch =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(trimmed);
  if (rgbaMatch) {
    return {
      r: clamp(Math.round(Number.parseFloat(rgbaMatch[1])), 0, 255),
      g: clamp(Math.round(Number.parseFloat(rgbaMatch[2])), 0, 255),
      b: clamp(Math.round(Number.parseFloat(rgbaMatch[3])), 0, 255),
      a: rgbaMatch[4] !== undefined ? clamp(Number.parseFloat(rgbaMatch[4]), 0, 1) : 1,
    };
  }

  return fallback;
}

export function hexToRgba(color: string, alpha: number): string {
  const parsed = parseColor(color);
  const finalAlpha = clamp(alpha, 0, 1);
  return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${Number(finalAlpha.toFixed(3))})`;
}

export function relativeLuminance(color: string): number {
  const { r, g, b } = parseColor(color);
  const toLinear = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function getContrastTextColor(bgColor: string): string {
  return relativeLuminance(bgColor) > 0.44 ? "#0F172A" : "#FFFFFF";
}

export function drawRoundedRectPath(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | [number, number, number, number],
): void {
  const safeW = Math.max(0, w);
  const safeH = Math.max(0, h);
  const maxR = Math.min(safeW / 2, safeH / 2);

  const [rTL, rTR, rBR, rBL] = Array.isArray(radius)
    ? radius.map((r) => clamp(r, 0, maxR))
    : [clamp(radius, 0, maxR), clamp(radius, 0, maxR), clamp(radius, 0, maxR), clamp(radius, 0, maxR)];

  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + safeW - rTR, y);
  ctx.quadraticCurveTo(x + safeW, y, x + safeW, y + rTR);
  ctx.lineTo(x + safeW, y + safeH - rBR);
  ctx.quadraticCurveTo(x + safeW, y + safeH, x + safeW - rBR, y + safeH);
  ctx.lineTo(x + rBL, y + safeH);
  ctx.quadraticCurveTo(x, y + safeH, x, y + safeH - rBL);
  ctx.lineTo(x, y + rTL);
  ctx.quadraticCurveTo(x, y, x + rTL, y);
  ctx.closePath();
}

export function fillRoundedRect(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | [number, number, number, number],
): void {
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fill();
}

export function strokeRoundedRect(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | [number, number, number, number],
): void {
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.stroke();
}

/**
 * Returns `true` when `source` is safe to pass to `ctx.drawImage(...)`.
 * Rejects broken/unloaded DOM `HTMLImageElement`s (`naturalWidth === 0` or `complete === false`)
 * and unready DOM `HTMLVideoElement`s (`readyState < 2`), while returning `true` for synthetic
 * Node/Vitest mock sources that do not expose those DOM properties.
 */
export function isDrawableMediaSource(
  source: CanvasImageSourceLike | null | undefined,
): source is CanvasImageSourceLike {
  if (!source || typeof source !== "object") {
    return false;
  }

  const candidate = source as CanvasImageSourceLike & {
    readonly complete?: boolean;
    readonly readyState?: number;
  };

  if (typeof HTMLVideoElement !== "undefined" && candidate instanceof HTMLVideoElement) {
    return candidate.readyState >= 2 && candidate.videoWidth > 0 && candidate.videoHeight > 0;
  }
  if (typeof candidate.readyState === "number") {
    if (candidate.readyState < 2) {
      return false;
    }
    if (
      (typeof candidate.videoWidth === "number" && candidate.videoWidth <= 0) ||
      (typeof candidate.videoHeight === "number" && candidate.videoHeight <= 0)
    ) {
      return false;
    }
  }

  if (typeof HTMLImageElement !== "undefined" && candidate instanceof HTMLImageElement) {
    return candidate.complete && candidate.naturalWidth > 0 && candidate.naturalHeight > 0;
  }
  if (typeof candidate.complete === "boolean") {
    if (!candidate.complete) {
      return false;
    }
    if (
      (typeof candidate.naturalWidth === "number" && candidate.naturalWidth <= 0) ||
      (typeof candidate.naturalHeight === "number" && candidate.naturalHeight <= 0)
    ) {
      return false;
    }
  } else {
    if (typeof candidate.naturalWidth === "number" && candidate.naturalWidth <= 0) {
      return false;
    }
    if (typeof candidate.naturalHeight === "number" && candidate.naturalHeight <= 0) {
      return false;
    }
  }

  const hasIntrinsicNatural =
    typeof candidate.naturalWidth === "number" &&
    candidate.naturalWidth > 0 &&
    typeof candidate.naturalHeight === "number" &&
    candidate.naturalHeight > 0;
  const hasIntrinsicVideo =
    typeof candidate.videoWidth === "number" &&
    candidate.videoWidth > 0 &&
    typeof candidate.videoHeight === "number" &&
    candidate.videoHeight > 0;

  if (!hasIntrinsicNatural && !hasIntrinsicVideo) {
    if (
      (typeof candidate.width === "number" && candidate.width <= 0) ||
      (typeof candidate.height === "number" && candidate.height <= 0)
    ) {
      return false;
    }
  }

  return true;
}

export function buildFontString(
  weight: number | string,
  sizePx: number,
  family: string,
): string {
  return `${weight} ${Math.round(sizePx)}px ${family}`;
}

function truncateLineWithEllipsis(
  ctx: CanvasLike2D,
  text: string,
  maxWidth: number,
): string {
  const ellipsis = "...";
  if (ctx.measureText(text).width <= maxWidth) return text;

  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const sliced = text.slice(0, Math.max(1, lo)).trimEnd();
  return `${sliced}${ellipsis}`;
}

interface WrapTextResult {
  lines: string[];
  wasTruncated: boolean;
  hadSlashBreak: boolean;
  hadCharBreak: boolean;
}

/**
 * Splits a token after internal `/` separators (e.g. `"Beds/Baths"` -> `["Beds/", "Baths"]`)
 * so narrow wrappers can break cleanly at slashes before resorting to mid-word char splits.
 */
function splitAtInternalSlashes(word: string): string[] {
  if (!word.includes("/")) return [word];
  const parts: string[] = [];
  let start = 0;
  for (let i = 0; i < word.length - 1; i += 1) {
    if (word[i] === "/" && i >= start && word[i + 1] !== "/") {
      const segment = word.slice(start, i + 1);
      if (segment.length > 1 || parts.length > 0) {
        parts.push(segment);
        start = i + 1;
      }
    }
  }
  const tail = word.slice(start);
  if (tail) parts.push(tail);
  return parts.length > 1 ? parts : [word];
}

function wrapTextInternal(
  ctx: CanvasLike2D,
  cleaned: string,
  maxWidth: number,
  maxLines: number,
): WrapTextResult {
  if (!cleaned) {
    return { lines: [], wasTruncated: false, hadSlashBreak: false, hadCharBreak: false };
  }

  const safeWidth = Math.max(40, maxWidth);
  const rawWords = cleaned.split(" ");
  // Keep compact numeric slash ratios (e.g. "4 / 4") glued as one atomic wrap token so
  // wrappers never orphan "4" or "/ 4" onto a separate line while preserving ASCII spaces.
  const words: string[] = [];
  for (let i = 0; i < rawWords.length; i += 1) {
    if (
      i + 2 < rawWords.length &&
      rawWords[i + 1] === "/" &&
      /^\d+[+-]?$/.test(rawWords[i]) &&
      /^\d+[+-]?$/.test(rawWords[i + 2])
    ) {
      words.push(`${rawWords[i]} / ${rawWords[i + 2]}`);
      i += 2;
    } else {
      words.push(rawWords[i]);
    }
  }
  const lines: string[] = [];
  let current = "";
  let hadSlashBreak = false;
  let hadCharBreak = false;

  const appendHardBrokenToken = (token: string, trailingSuffix: string): boolean => {
    hadCharBreak = true;
    const chars = Array.from(token);
    let chunk = "";
    for (let c = 0; c < chars.length; c += 1) {
      const ch = chars[c];
      if (ctx.measureText(chunk + ch).width > safeWidth && chunk) {
        lines.push(chunk);
        if (lines.length >= maxLines) {
          const rest = `${chars.slice(c).join("")}${trailingSuffix}`;
          lines[maxLines - 1] = truncateLineWithEllipsis(
            ctx,
            `${lines[maxLines - 1]}${rest}`,
            safeWidth,
          );
          return true;
        }
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    current = chunk;
    return false;
  };

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;

    if (ctx.measureText(candidate).width <= safeWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = truncateLineWithEllipsis(
          ctx,
          `${lines[maxLines - 1]} ${words.slice(i).join(" ")}`,
          safeWidth,
        );
        return { lines, wasTruncated: true, hadSlashBreak, hadCharBreak };
      }
      current = "";
    }

    // Single token longer than maxWidth: prefer clean break after `/` before char-splitting
    if (ctx.measureText(word).width > safeWidth) {
      const trailingWords = i + 1 < words.length ? ` ${words.slice(i + 1).join(" ")}` : "";
      const slashParts = splitAtInternalSlashes(word);
      if (slashParts.length > 1) {
        hadSlashBreak = true;
        for (let p = 0; p < slashParts.length; p += 1) {
          const part = slashParts[p];
          if (current && ctx.measureText(current + part).width <= safeWidth) {
            current += part;
            continue;
          }
          if (current) {
            lines.push(current);
            if (lines.length >= maxLines) {
              const remainder = `${slashParts.slice(p).join("")}${trailingWords}`;
              lines[maxLines - 1] = truncateLineWithEllipsis(
                ctx,
                `${lines[maxLines - 1]}${remainder}`,
                safeWidth,
              );
              return { lines, wasTruncated: true, hadSlashBreak, hadCharBreak };
            }
            current = "";
          }
          if (ctx.measureText(part).width > safeWidth) {
            const partSuffix = `${slashParts.slice(p + 1).join("")}${trailingWords}`;
            if (appendHardBrokenToken(part, partSuffix)) {
              return { lines, wasTruncated: true, hadSlashBreak, hadCharBreak };
            }
          } else {
            current = part;
          }
        }
      } else if (appendHardBrokenToken(word, trailingWords)) {
        return { lines, wasTruncated: true, hadSlashBreak, hadCharBreak };
      }
    } else {
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = truncateLineWithEllipsis(ctx, kept[maxLines - 1], safeWidth);
    return { lines: kept, wasTruncated: true, hadSlashBreak, hadCharBreak };
  }

  return { lines, wasTruncated: false, hadSlashBreak, hadCharBreak };
}

/**
 * Word-wraps text cleanly inside maxWidth, breaking overly long tokens cleanly
 * after `/` when possible before character-splitting, and clamping to maxLines
 * with an ellipsis if overflow occurs.
 */
export function wrapText(
  ctx: CanvasLike2D,
  rawText: string,
  maxWidth: number,
  maxLines: number = 3,
): string[] {
  const cleaned = rawText.replace(/[ \t\r\n\f\v]+/g, " ").trim();
  return wrapTextInternal(ctx, cleaned, maxWidth, maxLines).lines;
}

export interface FitTextOptions {
  maxWidth: number;
  maxLines: number;
  maxFontSize: number;
  minFontSize: number;
  fontWeight: number | string;
  fontFamily: string;
  lineHeightRatio?: number;
}

export interface FittedTextLayout {
  lines: string[];
  fontSize: number;
  font: string;
  lineHeight: number;
  totalHeight: number;
  maxLineWidth: number;
}

/**
 * Automatically shrinks font size within [minFontSize, maxFontSize] until text
 * wraps cleanly inside maxWidth x maxLines without truncation or mid-word token
 * splitting whenever possible.
 */
export function fitTextLines(
  ctx: CanvasLike2D,
  text: string,
  options: FitTextOptions,
): FittedTextLayout {
  const ratio = options.lineHeightRatio ?? 1.2;
  const cleaned = text.replace(/[ \t\r\n\f\v]+/g, " ").trim();
  if (!cleaned) {
    const font = buildFontString(options.fontWeight, options.maxFontSize, options.fontFamily);
    return {
      lines: [],
      fontSize: options.maxFontSize,
      font,
      lineHeight: options.maxFontSize * ratio,
      totalHeight: 0,
      maxLineWidth: 0,
    };
  }

  const minSize = options.minFontSize;
  const maxSize = Math.max(minSize, options.maxFontSize);
  let chosenSize = maxSize;
  let chosenLines: string[] = [];
  let bestSlashFit: { size: number; lines: string[] } | null = null;
  let bestUntruncatedFit: { size: number; lines: string[] } | null = null;

  for (let size = maxSize; size >= minSize; ) {
    ctx.font = buildFontString(options.fontWeight, size, options.fontFamily);
    const wrapped = wrapTextInternal(ctx, cleaned, options.maxWidth, options.maxLines);

    chosenSize = size;
    chosenLines = wrapped.lines;

    if (!wrapped.wasTruncated && !wrapped.hadCharBreak && !wrapped.hadSlashBreak) {
      break;
    }

    if (!wrapped.wasTruncated && !wrapped.hadCharBreak && wrapped.hadSlashBreak && !bestSlashFit) {
      bestSlashFit = { size, lines: wrapped.lines };
    } else if (!wrapped.wasTruncated && !bestUntruncatedFit) {
      bestUntruncatedFit = { size, lines: wrapped.lines };
    }

    if (size === minSize) {
      if (bestSlashFit) {
        chosenSize = bestSlashFit.size;
        chosenLines = bestSlashFit.lines;
      } else if (wrapped.wasTruncated && bestUntruncatedFit) {
        chosenSize = bestUntruncatedFit.size;
        chosenLines = bestUntruncatedFit.lines;
      }
      break;
    }
    size = Math.max(minSize, size - 2);
  }

  const font = buildFontString(options.fontWeight, chosenSize, options.fontFamily);
  ctx.font = font;
  const lineHeight = Math.round(chosenSize * ratio);
  let maxLineWidth = 0;
  for (const line of chosenLines) {
    maxLineWidth = Math.max(maxLineWidth, ctx.measureText(line).width);
  }

  return {
    lines: chosenLines,
    fontSize: chosenSize,
    font,
    lineHeight,
    totalHeight: chosenLines.length * lineHeight,
    maxLineWidth: Math.min(maxLineWidth, options.maxWidth),
  };
}

export interface ClampedTextStrokeOptions {
  color: string;
  width: number;
}

export interface ClampedTextShadowOptions {
  color: string;
  blur: number;
  offsetX?: number;
  offsetY?: number;
}

export interface ClampedTextOptions {
  align?: CanvasTextAlignLike;
  baseline?: CanvasTextBaselineLike;
  maxWidth?: number;
  bounds?: SafeBoundsRect;
  stroke?: ClampedTextStrokeOptions;
  shadow?: ClampedTextShadowOptions;
}

/**
 * Draws text while strictly clamping both anchor coordinates and maxWidth so
 * the rendered bounding box never overflows outside the given safe bounds.
 */
export function drawClampedText(
  ctx: CanvasLike2D,
  text: string,
  x: number,
  y: number,
  options: ClampedTextOptions = {},
): void {
  const bounds = options.bounds ?? SAFE_BOUNDS;
  const align = options.align ?? "left";
  const baseline = options.baseline ?? "top";
  const fontSize = parseFontSize(ctx.font);
  const measuredWidth = ctx.measureText(text).width;

  const requestedMaxWidth =
    options.maxWidth !== undefined && options.maxWidth > 0
      ? Math.min(options.maxWidth, bounds.width)
      : bounds.width;

  let clampedX = x;
  let effectiveMaxWidth = requestedMaxWidth;

  if (align === "center") {
    const renderedW = Math.min(measuredWidth, requestedMaxWidth);
    const halfW = renderedW / 2;
    clampedX = clamp(x, bounds.left + halfW, bounds.right - halfW);
    const maxSymWidth = Math.min(clampedX - bounds.left, bounds.right - clampedX) * 2;
    effectiveMaxWidth = Math.max(1, Math.min(requestedMaxWidth, maxSymWidth));
  } else if (align === "right" || align === "end") {
    clampedX = clamp(x, bounds.left + 1, bounds.right);
    effectiveMaxWidth = Math.max(1, Math.min(requestedMaxWidth, clampedX - bounds.left));
  } else {
    clampedX = clamp(x, bounds.left, bounds.right - 1);
    effectiveMaxWidth = Math.max(1, Math.min(requestedMaxWidth, bounds.right - clampedX));
  }

  let clampedY = y;
  if (baseline === "middle") {
    clampedY = clamp(y, bounds.top + fontSize / 2, bounds.bottom - fontSize / 2);
  } else if (baseline === "bottom") {
    clampedY = clamp(y, bounds.top + fontSize, bounds.bottom);
  } else if (baseline === "alphabetic" || baseline === "ideographic") {
    clampedY = clamp(y, bounds.top + fontSize * 0.8, bounds.bottom - fontSize * 0.2);
  } else {
    clampedY = clamp(y, bounds.top, bounds.bottom - fontSize);
  }

  ctx.textAlign = align;
  ctx.textBaseline = baseline;

  if (options.stroke || options.shadow) {
    ctx.save();
    if (options.shadow) {
      ctx.shadowColor = options.shadow.color;
      ctx.shadowBlur = options.shadow.blur;
      ctx.shadowOffsetX = options.shadow.offsetX ?? 0;
      ctx.shadowOffsetY = options.shadow.offsetY ?? 2;
    }
    if (options.stroke && ctx.strokeText) {
      ctx.strokeStyle = options.stroke.color;
      ctx.lineWidth = options.stroke.width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.strokeText(text, clampedX, clampedY, effectiveMaxWidth);
      // Avoid double-multiplying shadow blur on the fill pass
      ctx.shadowColor = "rgba(0, 0, 0, 0)";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }
    ctx.fillText(text, clampedX, clampedY, effectiveMaxWidth);
    ctx.restore();
    return;
  }

  ctx.fillText(text, clampedX, clampedY, effectiveMaxWidth);
}

export interface FittedSingleLineResult {
  fontSize: number;
  font: string;
  width: number;
}

function replaceFontSizeInString(font: string, sizePx: number): string {
  const rounded = Math.round(sizePx);
  if (/(\d+(?:\.\d+)?)px/i.test(font)) {
    return font.replace(/(\d+(?:\.\d+)?)px/i, `${rounded}px`);
  }
  return `400 ${rounded}px ${font}`;
}

/**
 * Steps a single-line font size downward (by `stepPx`, default 1px) within
 * `[minFontSize, maxFontSize]` until `ctx.measureText(text).width <= maxWidth`.
 * Leaves `ctx.font` set to the chosen font string.
 */
export function fitSingleLineFontSize(
  ctx: CanvasLike2D,
  text: string,
  maxWidth: number,
  maxFontSize: number,
  fontWeight?: number | string,
  fontFamily?: string,
  minFontSize: number = 26,
  stepPx: number = 1,
): FittedSingleLineResult {
  const floor = Math.max(1, Math.round(minFontSize));
  const start = Math.max(floor, Math.round(maxFontSize));
  const safeMaxW = Math.max(1, maxWidth);
  const step = Math.max(1, Math.round(stepPx));
  const baseFont = ctx.font;

  const makeFont = (size: number): string =>
    fontWeight !== undefined && fontFamily !== undefined
      ? buildFontString(fontWeight, size, fontFamily)
      : replaceFontSizeInString(baseFont, size);

  let chosenSize = start;
  let chosenFont = makeFont(start);
  ctx.font = chosenFont;
  let measured = ctx.measureText(text).width;

  while (measured > safeMaxW && chosenSize > floor) {
    chosenSize = Math.max(floor, chosenSize - step);
    chosenFont = makeFont(chosenSize);
    ctx.font = chosenFont;
    measured = ctx.measureText(text).width;
  }

  return { fontSize: chosenSize, font: chosenFont, width: measured };
}

export interface FittedSingleLineTextOptions extends ClampedTextOptions {
  /** Initial / desired font size in px (defaults to parsing `ctx.font`). */
  fontSize?: number;
  /** Minimum font size floor in px (defaults to `26` — strict canvas typography floor). */
  minFontSize?: number;
  /** Optional explicit font weight paired with `fontFamily`. */
  fontWeight?: number | string;
  /** Optional explicit font family paired with `fontWeight`. */
  fontFamily?: string;
  /** Decrement step in px while searching for a non-squished fit (default `1`). */
  stepPx?: number;
  /**
   * When `true` and `baseline` is `"top"` (default), offsets `y` downward by
   * `Math.round((startFontSize - chosenFontSize) / 2)` so shrunk text remains
   * optically centered inside its original single-line vertical slot.
   */
  centerVerticallyInSlot?: boolean;
}

/**
 * Draws single-line text without horizontal glyph squishing whenever shrinking
 * `fontSize` down to `minFontSize` (default `26px`) allows the string to fit
 * within the effective `maxWidth` computed against `bounds`.
 * Returns the final rendered font size in px (and leaves `ctx.font` at that size).
 */
export function drawFittedSingleLineText(
  ctx: CanvasLike2D,
  text: string,
  x: number,
  y: number,
  options: FittedSingleLineTextOptions = {},
): number {
  const bounds = options.bounds ?? SAFE_BOUNDS;
  const align = options.align ?? "left";
  const baseline = options.baseline ?? "top";
  const startSize = Math.round(options.fontSize ?? parseFontSize(ctx.font));
  const minSize = Math.round(options.minFontSize ?? 26);

  const requestedMaxWidth =
    options.maxWidth !== undefined && options.maxWidth > 0
      ? Math.min(options.maxWidth, bounds.width)
      : bounds.width;

  let targetMaxWidth = requestedMaxWidth;
  if (align === "right" || align === "end") {
    const clampedX = clamp(x, bounds.left + 1, bounds.right);
    targetMaxWidth = Math.max(1, Math.min(requestedMaxWidth, clampedX - bounds.left));
  } else if (align === "left" || align === "start") {
    const clampedX = clamp(x, bounds.left, bounds.right - 1);
    targetMaxWidth = Math.max(1, Math.min(requestedMaxWidth, bounds.right - clampedX));
  } else {
    const maxSymWidth = Math.min(
      Math.max(0, x - bounds.left),
      Math.max(0, bounds.right - x),
    ) * 2;
    if (maxSymWidth > 0 && maxSymWidth < requestedMaxWidth) {
      targetMaxWidth = Math.max(1, maxSymWidth);
    }
  }

  const fitted = fitSingleLineFontSize(
    ctx,
    text,
    targetMaxWidth,
    startSize,
    options.fontWeight,
    options.fontFamily,
    minSize,
    options.stepPx ?? 1,
  );

  const drawY =
    options.centerVerticallyInSlot && baseline === "top"
      ? y + Math.round((Math.max(minSize, startSize) - fitted.fontSize) / 2)
      : y;

  drawClampedText(ctx, text, x, drawY, {
    align,
    baseline,
    maxWidth: options.maxWidth,
    bounds: options.bounds,
    stroke: options.stroke,
    shadow: options.shadow,
  });

  return fitted.fontSize;
}

const ID_PROPERTY_TYPE_LABELS: Record<string, string> = {
  house: "Rumah",
  home: "Rumah",
  residence: "Hunian",
  apartment: "Apartemen",
  villa: "Villa",
  townhouse: "Townhouse",
  land: "Tanah",
  shophouse: "Ruko",
  shop: "Ruko",
  office: "Kantor",
  warehouse: "Gudang",
  property: "Properti",
};

/**
 * Maps default English property type labels to natural Indonesian when rendering
 * in `id-ID`, while preserving custom or already-localized user strings.
 */
export function localizePropertyTypeLabel(
  rawType: string | undefined,
  locale: "id-ID" | "en-US",
): string {
  const trimmed = rawType?.trim() ?? "";
  if (!trimmed) return "";
  if (locale !== "id-ID") return trimmed;
  return ID_PROPERTY_TYPE_LABELS[trimmed.toLowerCase()] ?? trimmed;
}
