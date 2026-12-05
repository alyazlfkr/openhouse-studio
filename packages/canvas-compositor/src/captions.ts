import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type BrandKit,
  type CaptionCue,
  type CaptionSizePreset,
  type CaptionStyle,
  type WordTimestamp,
} from "@revs/shared-types";
import {
  SAFE_BOUNDS,
  type BoundingBox,
  type CanvasLike2D,
  type SafeBoundsRect,
} from "./context.ts";
import {
  buildFontString,
  drawClampedText,
  fillRoundedRect,
  hexToRgba,
  strokeRoundedRect,
  wrapText,
} from "./draw-utils.ts";
import { clamp, clamp01 } from "./easing.ts";
import { resolveFontFamily } from "./theme.ts";

export const KARAOKE_WORDS_PER_PAGE = 4;

export interface RenderCaptionBarOptions {
  captionStyle?: CaptionStyle;
  canvasWidth?: number;
  canvasHeight?: number;
}

export interface CaptionPresetConfig {
  fontSize: number;
  lineHeightRatio: number;
  paddingX: number;
  paddingY: number;
  maxLines: number;
  maxWidth: number;
  bottomEdgeY: number;
  radius: number;
}

export const CAPTION_PRESET_CONFIGS: Record<
  Exclude<CaptionSizePreset, "off">,
  CaptionPresetConfig
> = {
  small: {
    fontSize: 40,
    lineHeightRatio: 1.26,
    paddingX: 18,
    paddingY: 9,
    maxLines: 2,
    maxWidth: 860,
    bottomEdgeY: 1265,
    radius: 12,
  },
  medium: {
    fontSize: 50,
    lineHeightRatio: 1.24,
    paddingX: 20,
    paddingY: 10,
    maxLines: 2,
    maxWidth: 900,
    bottomEdgeY: 1290,
    radius: 14,
  },
  large: {
    fontSize: 60,
    lineHeightRatio: 1.2,
    paddingX: 24,
    paddingY: 12,
    maxLines: 2,
    maxWidth: 924,
    bottomEdgeY: 1310,
    radius: 16,
  },
};

export interface CaptionRenderResult {
  preset: Exclude<CaptionSizePreset, "off">;
  fontSize: number;
  lines: string[];
  box: BoundingBox;
  activeWordIndex: number | null;
  activeWord: string | null;
}

/**
 * Finds the active caption cue for the given playback timestamp.
 */
export function findActiveCaptionCue(
  cues: readonly CaptionCue[],
  currentMs: number,
): CaptionCue | null {
  for (const cue of cues) {
    if (currentMs >= cue.startMs && currentMs <= cue.endMs) {
      return cue;
    }
  }
  return null;
}

export function getCaptionReservedBottomPx(preset: CaptionSizePreset): number {
  if (preset === "off") return 0;
  const cfg = CAPTION_PRESET_CONFIGS[preset];
  const estimatedTwoLinesH = Math.round(cfg.fontSize * cfg.lineHeightRatio * 2 + cfg.paddingY * 2);
  const topOfCaptionZone = cfg.bottomEdgeY - estimatedTwoLinesH - 28;
  return Math.max(0, SAFE_BOUNDS.bottom - topOfCaptionZone);
}

export function synthesizeProportionalCueWords(cue: CaptionCue): WordTimestamp[] {
  const tokens = cue.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const startMs = Math.max(0, Math.round(cue.startMs));
  const endMs = Math.max(startMs, Math.round(cue.endMs));
  const spanMs = Math.max(0, endMs - startMs);
  const weights = tokens.map((token) => token.length + 1);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  const words: WordTimestamp[] = [];
  let accWeight = 0;
  let cursor = startMs;

  for (let i = 0; i < tokens.length; i += 1) {
    accWeight += weights[i];
    const nextEnd =
      i === tokens.length - 1
        ? endMs
        : Math.round(startMs + (spanMs * accWeight) / totalWeight);
    const clampedEnd = Math.max(cursor, Math.min(endMs, nextEnd));
    words.push({
      word: tokens[i],
      startMs: cursor,
      endMs: clampedEnd,
    });
    cursor = clampedEnd;
  }

  return words;
}

interface IndexedWord {
  index: number;
  word: string;
  startMs: number;
  endMs: number;
  width: number;
}

function findActiveWordIndex(words: readonly WordTimestamp[], currentMs: number): number | null {
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (currentMs >= w.startMs && currentMs <= w.endMs) {
      return i;
    }
  }
  return null;
}

function wrapIndexedWords(
  ctx: CanvasLike2D,
  words: readonly WordTimestamp[],
  maxWidth: number,
  maxLines: number,
  indexOffset: number = 0,
  extraSpacePx: number = 0,
): { lines: IndexedWord[][]; spaceWidth: number } {
  const spaceWidth = Math.max(8, ctx.measureText(" ").width) + extraSpacePx;
  const measured: IndexedWord[] = words
    .map((w, index) => ({
      index: indexOffset + index,
      word: w.word.trim(),
      startMs: w.startMs,
      endMs: w.endMs,
      width: ctx.measureText(w.word.trim()).width,
    }))
    .filter((w) => w.word.length > 0);

  const lines: IndexedWord[][] = [];
  let currentLine: IndexedWord[] = [];
  let currentW = 0;

  for (const item of measured) {
    const addW = currentLine.length === 0 ? item.width : spaceWidth + item.width;
    if (currentLine.length > 0 && currentW + addW > maxWidth) {
      lines.push(currentLine);
      if (lines.length >= maxLines) {
        return { lines, spaceWidth };
      }
      currentLine = [item];
      currentW = item.width;
    } else {
      currentLine.push(item);
      currentW += addW;
    }
  }

  if (currentLine.length > 0 && lines.length < maxLines) {
    lines.push(currentLine);
  }

  return { lines, spaceWidth };
}

/**
 * Renders clean frameless outlined white captions centered around y = 1120..1300
 * (NO bulky dark banner box), with crisp dark stroke outline, soft shadow, and
 * active-word accent highlight across all 4 presets (`off`, `small`, `medium`, `large`)
 * and both styles (`sentence` and `karaoke`).
 * Strictly keeps all rendered text inside active safe bounds (`SAFE_BOUNDS` for 9:16,
 * responsive safe bounds for 4:5 and 16:9).
 */
export function renderCaptionBar(
  ctx: CanvasLike2D,
  cue: CaptionCue | null | undefined,
  currentMs: number,
  preset: CaptionSizePreset,
  brandKit: BrandKit,
  options?: RenderCaptionBarOptions,
): CaptionRenderResult | null {
  if (preset === "off" || !cue) {
    return null;
  }

  const trimmed = cue.text.trim();
  if (!trimmed) {
    return null;
  }

  const captionStyle: CaptionStyle = options?.captionStyle ?? "sentence";
  const canvasWidth = options?.canvasWidth ?? CANVAS_WIDTH;
  const canvasHeight = options?.canvasHeight ?? CANVAS_HEIGHT;
  const isDefaultVertical = canvasWidth === CANVAS_WIDTH && canvasHeight === CANVAS_HEIGHT;
  const activeBounds: SafeBoundsRect = isDefaultVertical
    ? SAFE_BOUNDS
    : {
        left: 64,
        right: canvasWidth - 64,
        top: 48,
        bottom: canvasHeight - 48,
        width: canvasWidth - 128,
        height: canvasHeight - 96,
      };
  const activeBottomEdgeY = isDefaultVertical
    ? CAPTION_PRESET_CONFIGS[preset].bottomEdgeY
    : canvasHeight - Math.round(canvasHeight * 0.085);

  const cfg = CAPTION_PRESET_CONFIGS[preset];
  const fontFamily = resolveFontFamily(brandKit.bodyFont || "Plus Jakarta Sans", "body");
  const font = buildFontString(700, cfg.fontSize, fontFamily);
  const lineHeight = Math.round(cfg.fontSize * cfg.lineHeightRatio);
  const maxBarW = isDefaultVertical
    ? Math.min(cfg.maxWidth, activeBounds.width)
    : Math.min(Math.max(cfg.maxWidth, Math.round(activeBounds.width * 0.8)), activeBounds.width);
  const maxContentW = Math.max(120, maxBarW - cfg.paddingX * 2);
  const accentColor = brandKit.accentColor || "#C88A65";
  const strokeWidth = Math.max(5, Math.round(cfg.fontSize * 0.16));
  const outlineStyle = { color: "rgba(8, 12, 22, 0.88)", width: strokeWidth };
  const shadowStyle = { color: "rgba(0, 0, 0, 0.62)", blur: 10, offsetX: 0, offsetY: 3 };

  ctx.save();
  ctx.font = font;

  if (captionStyle === "karaoke") {
    const karaokeWords =
      Array.isArray(cue.words) && cue.words.length > 0
        ? cue.words
        : synthesizeProportionalCueWords(cue);
    if (karaokeWords.length === 0) {
      ctx.restore();
      return null;
    }

    const activeWordIndex = findActiveWordIndex(karaokeWords, currentMs);
    const totalPages = Math.max(1, Math.ceil(karaokeWords.length / KARAOKE_WORDS_PER_PAGE));

    let pageIndex: number;
    if (activeWordIndex !== null) {
      pageIndex = Math.floor(activeWordIndex / KARAOKE_WORDS_PER_PAGE);
    } else if (currentMs < karaokeWords[0].startMs) {
      pageIndex = 0;
    } else if (currentMs > karaokeWords[karaokeWords.length - 1].endMs) {
      pageIndex = totalPages - 1;
    } else {
      let lastStarted = 0;
      for (let i = 0; i < karaokeWords.length; i += 1) {
        if (karaokeWords[i].startMs <= currentMs) {
          lastStarted = i;
        }
      }
      pageIndex = Math.floor(lastStarted / KARAOKE_WORDS_PER_PAGE);
    }

    const pageStartIndex = pageIndex * KARAOKE_WORDS_PER_PAGE;
    const pageWords = karaokeWords.slice(pageStartIndex, pageStartIndex + KARAOKE_WORDS_PER_PAGE);
    const pillPadX = 10;
    const pillPadY = 4;
    const pillRadius = 10;
    const pillFill = hexToRgba(accentColor, 0.92);
    const pillBorder = "rgba(255, 255, 255, 0.32)";

    const karaokeContentW = Math.max(120, maxContentW - pillPadX * 2);
    const { lines: wordLines, spaceWidth } = wrapIndexedWords(
      ctx,
      pageWords,
      karaokeContentW,
      cfg.maxLines,
      pageStartIndex,
      8,
    );
    if (wordLines.length === 0) {
      ctx.restore();
      return null;
    }

    const lineWidths = wordLines.map((line) =>
      line.reduce((sum, w, idx) => sum + w.width + (idx > 0 ? spaceWidth : 0), 0),
    );
    const widestLine = Math.min(karaokeContentW, Math.max(...lineWidths));
    const effectivePadX = Math.max(cfg.paddingX, pillPadX + 4);
    const boxW = Math.min(activeBounds.width, widestLine + effectivePadX * 2);
    const boxH = wordLines.length * lineHeight + cfg.paddingY * 2;
    const boxX = clamp(
      activeBounds.left + (activeBounds.width - boxW) / 2,
      activeBounds.left,
      activeBounds.right - boxW,
    );
    const boxY = clamp(
      activeBottomEdgeY - boxH,
      activeBounds.top,
      activeBounds.bottom - boxH,
    );

    const renderedTextLines: string[] = [];
    for (let li = 0; li < wordLines.length; li += 1) {
      const line = wordLines[li];
      const lw = lineWidths[li];
      const scaleX = lw > karaokeContentW && lw > 0 ? karaokeContentW / lw : 1;
      const lineStartX = boxX + (boxW - lw * scaleX) / 2;
      const lineTopY = boxY + cfg.paddingY + li * lineHeight + (lineHeight - cfg.fontSize) / 2;

      let cursorX = lineStartX;
      renderedTextLines.push(line.map((w) => w.word).join(" "));

      for (let wi = 0; wi < line.length; wi += 1) {
        const item = line[wi];
        const wordSlotW = item.width * scaleX;
        const isActive = activeWordIndex === item.index;

        let wordDrawY = lineTopY;
        if (isActive) {
          const wordProgress = clamp01(
            (currentMs - item.startMs) / Math.max(80, item.endMs - item.startMs),
          );
          const popOffsetY = -3 * Math.sin(Math.min(1, wordProgress * 2.5) * Math.PI);
          wordDrawY = clamp(
            lineTopY + popOffsetY,
            activeBounds.top + pillPadY,
            activeBounds.bottom - cfg.fontSize - pillPadY,
          );

          const pillW = Math.min(activeBounds.width, Math.max(24, wordSlotW + pillPadX * 2));
          const pillH = cfg.fontSize + pillPadY * 2;
          const pillX = clamp(cursorX - pillPadX, activeBounds.left, activeBounds.right - pillW);
          const pillY = clamp(wordDrawY - pillPadY, activeBounds.top, activeBounds.bottom - pillH);

          ctx.fillStyle = pillFill;
          fillRoundedRect(ctx, pillX, pillY, pillW, pillH, pillRadius);
          ctx.strokeStyle = pillBorder;
          ctx.lineWidth = 1.5;
          strokeRoundedRect(ctx, pillX, pillY, pillW, pillH, pillRadius);
        }

        ctx.fillStyle = "#FFFFFF";
        drawClampedText(ctx, item.word, cursorX, wordDrawY, {
          align: "left",
          baseline: "top",
          maxWidth: Math.max(16, wordSlotW),
          bounds: activeBounds,
          stroke: outlineStyle,
          shadow: shadowStyle,
        });

        cursorX += wordSlotW + spaceWidth * scaleX;
      }
    }

    ctx.restore();
    return {
      preset,
      fontSize: cfg.fontSize,
      lines: renderedTextLines,
      box: {
        left: boxX,
        top: boxY,
        right: boxX + boxW,
        bottom: boxY + boxH,
      },
      activeWordIndex,
      activeWord: activeWordIndex !== null ? karaokeWords[activeWordIndex]?.word ?? null : null,
    };
  }

  const hasWords = Array.isArray(cue.words) && cue.words.length > 0;
  const activeWordIndex = hasWords ? findActiveWordIndex(cue.words!, currentMs) : null;

  if (hasWords) {
    const { lines: wordLines, spaceWidth } = wrapIndexedWords(
      ctx,
      cue.words!,
      maxContentW,
      cfg.maxLines,
    );
    if (wordLines.length === 0) {
      ctx.restore();
      return null;
    }

    const lineWidths = wordLines.map((line) =>
      line.reduce(
        (sum, w, idx) => sum + w.width + (idx > 0 ? spaceWidth : 0),
        0,
      ),
    );
    const widestLine = Math.min(maxContentW, Math.max(...lineWidths));
    const boxW = Math.min(activeBounds.width, widestLine + cfg.paddingX * 2);
    const boxH = wordLines.length * lineHeight + cfg.paddingY * 2;
    const boxX = clamp(
      activeBounds.left + (activeBounds.width - boxW) / 2,
      activeBounds.left,
      activeBounds.right - boxW,
    );
    const boxY = clamp(
      activeBottomEdgeY - boxH,
      activeBounds.top,
      activeBounds.bottom - boxH,
    );

    const renderedTextLines: string[] = [];
    for (let li = 0; li < wordLines.length; li += 1) {
      const line = wordLines[li];
      const lw = lineWidths[li];
      const scaleX = lw > maxContentW && lw > 0 ? maxContentW / lw : 1;
      const lineStartX = boxX + (boxW - lw * scaleX) / 2;
      const lineTopY = boxY + cfg.paddingY + li * lineHeight + (lineHeight - cfg.fontSize) / 2;

      let cursorX = lineStartX;
      renderedTextLines.push(line.map((w) => w.word).join(" "));

      for (let wi = 0; wi < line.length; wi += 1) {
        const item = line[wi];
        const wordSlotW = item.width * scaleX;
        const isActive = activeWordIndex === item.index;

        let wordDrawY = lineTopY;
        if (isActive) {
          const wordProgress = clamp01(
            (currentMs - item.startMs) / Math.max(80, item.endMs - item.startMs),
          );
          const popOffsetY = -3 * Math.sin(Math.min(1, wordProgress * 2.5) * Math.PI);
          wordDrawY = clamp(
            lineTopY + popOffsetY,
            activeBounds.top,
            activeBounds.bottom - cfg.fontSize,
          );

          // Sleek rounded editorial accent underline pill under the active spoken word
          const underlinePadX = 3;
          const underlineW = Math.min(
            activeBounds.width,
            Math.max(18, wordSlotW + underlinePadX * 2),
          );
          const underlineX = clamp(
            cursorX - underlinePadX,
            activeBounds.left,
            activeBounds.right - underlineW,
          );
          const underlineY = clamp(
            wordDrawY + cfg.fontSize + 4,
            activeBounds.top,
            activeBounds.bottom - 5,
          );
          ctx.fillStyle = accentColor;
          fillRoundedRect(ctx, underlineX, underlineY, underlineW, 5, 2.5);
          ctx.fillStyle = accentColor;
        } else {
          ctx.fillStyle = "#FFFFFF";
        }

        drawClampedText(ctx, item.word, cursorX, wordDrawY, {
          align: "left",
          baseline: "top",
          maxWidth: Math.max(16, wordSlotW),
          bounds: activeBounds,
          stroke: outlineStyle,
          shadow: shadowStyle,
        });

        cursorX += wordSlotW + spaceWidth * scaleX;
      }
    }

    ctx.restore();
    return {
      preset,
      fontSize: cfg.fontSize,
      lines: renderedTextLines,
      box: {
        left: boxX,
        top: boxY,
        right: boxX + boxW,
        bottom: boxY + boxH,
      },
      activeWordIndex,
      activeWord: activeWordIndex !== null ? cue.words![activeWordIndex]?.word ?? null : null,
    };
  }

  // Fallback without word timestamps: clean outlined white lines, zero dark box
  const lines = wrapText(ctx, trimmed, maxContentW, cfg.maxLines);
  if (lines.length === 0) {
    ctx.restore();
    return null;
  }

  const widestLine = Math.min(
    maxContentW,
    Math.max(...lines.map((l) => ctx.measureText(l).width)),
  );
  const boxW = Math.min(activeBounds.width, widestLine + cfg.paddingX * 2);
  const boxH = lines.length * lineHeight + cfg.paddingY * 2;
  const boxX = clamp(
    activeBounds.left + (activeBounds.width - boxW) / 2,
    activeBounds.left,
    activeBounds.right - boxW,
  );
  const boxY = clamp(
    activeBottomEdgeY - boxH,
    activeBounds.top,
    activeBounds.bottom - boxH,
  );

  ctx.fillStyle = "#FFFFFF";
  const centerX = boxX + boxW / 2;
  for (let i = 0; i < lines.length; i += 1) {
    const lineY = boxY + cfg.paddingY + i * lineHeight + (lineHeight - cfg.fontSize) / 2;
    drawClampedText(ctx, lines[i], centerX, lineY, {
      align: "center",
      baseline: "top",
      maxWidth: boxW - cfg.paddingX * 2,
      bounds: activeBounds,
      stroke: outlineStyle,
      shadow: shadowStyle,
    });
  }

  ctx.restore();
  return {
    preset,
    fontSize: cfg.fontSize,
    lines,
    box: {
      left: boxX,
      top: boxY,
      right: boxX + boxW,
      bottom: boxY + boxH,
    },
    activeWordIndex: null,
    activeWord: null,
  };
}
