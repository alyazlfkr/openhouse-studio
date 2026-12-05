import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type BrandKit,
  type CarouselSlide,
  type CarouselSlideLayout,
  type CarouselSlideRole,
  type CarouselThemePack,
  type ColorGradePreset,
  type FocalPoint,
  type GraphicTextScale,
  type LocaleId,
  type LookId,
  type PropertySpec,
} from "@revs/shared-types";
import type { DesignBlockRenderResult } from "./blocks.ts";
import {
  SAFE_BOUNDS,
  type BoundingBox,
  type CanvasImageSourceLike,
  type CanvasLike2D,
  type SafeBoundsRect,
} from "./context.ts";
import {
  buildFontString,
  drawClampedText,
  drawFittedSingleLineText,
  drawRoundedRectPath,
  fillRoundedRect,
  fitSingleLineFontSize,
  fitTextLines,
  getContrastTextColor,
  hexToRgba,
  isDrawableMediaSource,
  localizePropertyTypeLabel,
  parseColor,
  relativeLuminance,
  strokeRoundedRect,
  type FittedTextLayout,
} from "./draw-utils.ts";
import { computeContainFitRect, computeCoverFitRect, type CoverFitRect } from "./ken-burns.ts";
import { drawQrCode, generateWhatsappQrMatrix } from "./qr-renderer.ts";
import { COLOR_GRADE_CONFIGS, renderWatermark, type ColorGradeConfig } from "./renderer.ts";
import { resolveVisualTheme, type ResolvedVisualTheme } from "./theme.ts";

export type CarouselSeamlessMode = "none" | "left-half" | "right-half";

export interface CarouselSecondaryMediaInput {
  source: CanvasImageSourceLike | null;
  width?: number;
  height?: number;
  label?: string;
  dominantHex?: string;
}

export interface CarouselSlideFrameInput {
  width?: number;
  height?: number;
  slide: CarouselSlide;
  slideIndex: number;
  totalSlides: number;
  locale: LocaleId;
  brandKit: BrandKit;
  lookId: LookId;
  themePack?: CarouselThemePack;
  textScale?: GraphicTextScale;
  customPaperColor?: string;
  customBlockColor?: string;
  customAccentColor?: string;
  showBrandFooterBar?: boolean;
  propertySpec?: PropertySpec;
  colorGrade?: ColorGradePreset;
  mediaSource?: CanvasImageSourceLike | null;
  mediaWidth?: number;
  mediaHeight?: number;
  secondaryMediaSources?: readonly CarouselSecondaryMediaInput[];
  focalPoint?: FocalPoint;
  isFloorplan?: boolean;
  seamlessMode?: CarouselSeamlessMode;
  showSlideCounter?: boolean;
  showSwipeHint?: boolean;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
  whatsappPrefillText?: string;
  backdropDominantHex?: string;
}

export interface CarouselSlideFrameResult {
  watermarkBox: BoundingBox | null;
  counterBox: BoundingBox | null;
  swipeHintBox: BoundingBox | null;
  blockResult: DesignBlockRenderResult | null;
  mediaDrawRect: CoverFitRect | null;
}

export interface CarouselThemePresetPalette {
  paper: string;
  paperAlt: string;
  accent: string;
  blockColor: string;
  atmosphericTop: string;
}

export const CAROUSEL_THEME_PRESETS: Record<CarouselThemePack, CarouselThemePresetPalette> = {
  "editorial-ivory": {
    paper: "#FAF7F0",
    paperAlt: "#EFE8D9",
    accent: "#B88A44",
    blockColor: "#1F2421",
    atmosphericTop: "#1F2421",
  },
  "bold-colorblock": {
    paper: "#FFFFFF",
    paperAlt: "#F1F0FA",
    accent: "#E11D48",
    blockColor: "#2B2D8F",
    atmosphericTop: "#1E1F6B",
  },
  "atmospheric-luxe": {
    paper: "#E8F2F8",
    paperAlt: "#D6E7F2",
    accent: "#0D9488",
    blockColor: "#0B2C47",
    atmosphericTop: "#0B2C47",
  },
  "botanical-estate": {
    paper: "#EBF3E7",
    paperAlt: "#DAE8D3",
    accent: "#4D9A2A",
    blockColor: "#14532D",
    atmosphericTop: "#14532D",
  },
  "emerald-champagne": {
    paper: "#F5E9D3",
    paperAlt: "#EAD8B8",
    accent: "#059669",
    blockColor: "#064E3B",
    atmosphericTop: "#053B2D",
  },
  "sunset-architect": {
    paper: "#FDEEE5",
    paperAlt: "#F8DDCB",
    accent: "#EA580C",
    blockColor: "#431407",
    atmosphericTop: "#3B1508",
  },
  "olive-horizon": {
    paper: "#F1E8D4",
    paperAlt: "#E5D7BA",
    accent: "#6B7A2C",
    blockColor: "#7C2D12",
    atmosphericTop: "#42391E",
  },
  "monochrome-noir": {
    paper: "#141416",
    paperAlt: "#1E1E22",
    accent: "#D6CFC7",
    blockColor: "#2A2A2F",
    atmosphericTop: "#09090B",
  },
};

export interface ResolvedCarouselPalette {
  themePack: CarouselThemePack;
  paper: string;
  paperAlt: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentText: string;
  blockColor: string;
  blockText: string;
  atmosphericTop: string;
  borderSubtle: string;
  borderStrong: string;
}

type CarouselPalette = ResolvedCarouselPalette;

const DEFAULT_CAROUSEL_WIDTH = 1080;
const DEFAULT_CAROUSEL_HEIGHT = 1350;
const MIN_FONT_SIZE = 26;

export const GRAPHIC_TEXT_SCALE_MULTIPLIERS: Record<GraphicTextScale, number> = {
  compact: 0.88,
  standard: 1.0,
  bold: 1.15,
};

export function scaleGraphicFont(
  basePx: number,
  textScale?: GraphicTextScale,
  minPx = 26,
): number {
  const mult = GRAPHIC_TEXT_SCALE_MULTIPLIERS[textScale ?? "standard"] ?? 1.0;
  return Math.max(26, minPx, Math.round(basePx * mult));
}

function resolveCounterPillHeight(textScale?: GraphicTextScale): number {
  const fontSize = scaleGraphicFont(30, textScale);
  return Math.max(56, fontSize + 28);
}

function resolveSwipeHintPillHeight(textScale?: GraphicTextScale): number {
  const fontSize = scaleGraphicFont(30, textScale);
  return Math.max(54, fontSize + 28);
}

const ROLE_TO_DEFAULT_LAYOUT: Record<CarouselSlideRole, CarouselSlideLayout> = {
  "hook-cover": "hero-editorial-band",
  "hero-space": "icon-dock-showcase",
  "spec-card": "magazine-split-header",
  "signature-room": "polaroid-amenity-grid",
  "location-access": "angled-bento-card",
  "floorplan-kpr": "blueprint-kpr-sheet",
  "cta-card": "advisor-split-cta",
};

function resolveCarouselSlideLayout(
  slide: Pick<CarouselSlide, "role" | "slideLayout">,
): CarouselSlideLayout {
  return slide.slideLayout ?? ROLE_TO_DEFAULT_LAYOUT[slide.role] ?? "hero-editorial-band";
}

function isValidHex(color: string | undefined): color is string {
  if (!color) return false;
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim());
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function derivePaperAltColor(paperHex: string): string {
  const { r, g, b } = parseColor(paperHex);
  if (relativeLuminance(paperHex) < 0.28) {
    const lift = 0.08;
    return rgbToHex(r + (255 - r) * lift, g + (255 - g) * lift, b + (255 - b) * lift);
  }
  const shade = 0.94;
  return rgbToHex(r * shade, g * shade, b * shade);
}

export function resolveCarouselPalette(
  themePackInput: CarouselThemePack | undefined,
  lookId: LookId,
  customColors?: {
    customPaperColor?: string;
    customBlockColor?: string;
    customAccentColor?: string;
  },
): ResolvedCarouselPalette {
  const themePack: CarouselThemePack =
    themePackInput && themePackInput in CAROUSEL_THEME_PRESETS
      ? themePackInput
      : lookId === "flash-promo"
        ? "bold-colorblock"
        : lookId === "clean-modern"
          ? "atmospheric-luxe"
          : "editorial-ivory";

  const preset = CAROUSEL_THEME_PRESETS[themePack];

  const hasCustomPaper = isValidHex(customColors?.customPaperColor);
  const paper = hasCustomPaper ? customColors!.customPaperColor!.trim() : preset.paper;
  const paperAlt = hasCustomPaper ? derivePaperAltColor(paper) : preset.paperAlt;

  const hasCustomBlock = isValidHex(customColors?.customBlockColor);
  const blockColor = hasCustomBlock ? customColors!.customBlockColor!.trim() : preset.blockColor;
  const atmosphericTop = hasCustomBlock ? blockColor : preset.atmosphericTop;

  const accent = isValidHex(customColors?.customAccentColor)
    ? customColors!.customAccentColor!.trim()
    : preset.accent;

  const isDarkPaper = relativeLuminance(paper) < 0.28;
  const ink = isDarkPaper ? "#FAF8F4" : "#1C1917";
  const inkMuted = isDarkPaper ? "rgba(250, 248, 244, 0.78)" : "#57534E";
  const borderSubtle = isDarkPaper ? "rgba(255, 255, 255, 0.16)" : "rgba(28, 25, 23, 0.12)";
  const borderStrong = isDarkPaper ? "rgba(255, 255, 255, 0.32)" : "rgba(28, 25, 23, 0.24)";
  const rawAccentText = getContrastTextColor(accent);
  const accentText = rawAccentText === "#0F172A" ? "#141416" : rawAccentText;

  return {
    themePack,
    paper,
    paperAlt,
    ink,
    inkMuted,
    accent,
    accentText,
    blockColor,
    blockText: getContrastTextColor(blockColor),
    atmosphericTop,
    borderSubtle,
    borderStrong,
  };
}

function makeBounds(left: number, top: number, right: number, bottom: number): SafeBoundsRect {
  const safeLeft = Math.max(0, left);
  const safeTop = Math.max(0, top);
  const safeRight = Math.max(safeLeft + 1, right);
  const safeBottom = Math.max(safeTop + 1, bottom);
  return {
    left: safeLeft,
    top: safeTop,
    right: safeRight,
    bottom: safeBottom,
    width: safeRight - safeLeft,
    height: safeBottom - safeTop,
  };
}

function clampBox(box: BoundingBox, width: number, height: number): BoundingBox {
  const left = Math.max(0, Math.min(width, box.left));
  const top = Math.max(0, Math.min(height, box.top));
  const right = Math.max(left, Math.min(width, box.right));
  const bottom = Math.max(top, Math.min(height, box.bottom));
  return { left, top, right, bottom };
}

function getSourceDimensions(
  source: CanvasImageSourceLike,
  fallbackW: number,
  fallbackH: number,
): { width: number; height: number } {
  const width = source.videoWidth || source.naturalWidth || source.width || fallbackW;
  const height = source.videoHeight || source.naturalHeight || source.height || fallbackH;
  return {
    width: Math.max(1, width),
    height: Math.max(1, height),
  };
}

function drawArchitecturalPlaceholder(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: CarouselPalette,
  dominantHex?: string,
): void {
  const baseHex = dominantHex || palette.blockColor;
  ctx.save();
  const bg = ctx.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, hexToRgba(baseHex, 0.92));
  bg.addColorStop(0.55, palette.atmosphericTop);
  bg.addColorStop(1, "#090D16");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  const glow = ctx.createRadialGradient(
    x + w * 0.5,
    y + h * 0.42,
    Math.min(w, h) * 0.05,
    x + w * 0.5,
    y + h * 0.42,
    Math.max(w, h) * 0.62,
  );
  glow.addColorStop(0, hexToRgba(palette.accent, 0.28));
  glow.addColorStop(0.55, hexToRgba(baseHex, 0.14));
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 1.5;
  const stepX = Math.max(64, Math.round(w / 6));
  const stepY = Math.max(64, Math.round(h / 6));
  for (let gx = x + stepX; gx < x + w; gx += stepX) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y + stepY; gy < y + h; gy += stepY) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawColorGradedMediaInRect(
  ctx: CanvasLike2D,
  source: CanvasImageSourceLike | null | undefined,
  srcFallbackW: number,
  srcFallbackH: number,
  rectX: number,
  rectY: number,
  rectW: number,
  rectH: number,
  options: {
    radius: number | [number, number, number, number];
    focalPoint: FocalPoint;
    gradeConfig: ColorGradeConfig;
    palette: CarouselPalette;
    dominantHex?: string;
    extraFilter?: string;
  },
): CoverFitRect | null {
  ctx.save();
  drawRoundedRectPath(ctx, rectX, rectY, rectW, rectH, options.radius);
  ctx.clip();

  let drawnRect: CoverFitRect | null = null;
  if (isDrawableMediaSource(source) && ctx.drawImage) {
    const dims = getSourceDimensions(source, srcFallbackW, srcFallbackH);
    const cover = computeCoverFitRect(dims.width, dims.height, rectW, rectH, options.focalPoint);
    drawnRect = {
      drawX: rectX + cover.drawX,
      drawY: rectY + cover.drawY,
      drawWidth: cover.drawWidth,
      drawHeight: cover.drawHeight,
    };

    const filterParts: string[] = [];
    if (options.gradeConfig.cssFilter !== "none") {
      filterParts.push(options.gradeConfig.cssFilter);
    }
    if (options.extraFilter) {
      filterParts.push(options.extraFilter);
    }
    if (filterParts.length > 0) {
      ctx.filter = filterParts.join(" ");
    }

    ctx.drawImage(
      source as CanvasImageSource,
      drawnRect.drawX,
      drawnRect.drawY,
      drawnRect.drawWidth,
      drawnRect.drawHeight,
    );
    if (filterParts.length > 0) {
      ctx.filter = "none";
    }
  } else {
    drawArchitecturalPlaceholder(
      ctx,
      rectX,
      rectY,
      rectW,
      rectH,
      options.palette,
      options.dominantHex,
    );
  }

  if (options.gradeConfig.tintRgba) {
    ctx.fillStyle = options.gradeConfig.tintRgba;
    ctx.fillRect(rectX, rectY, rectW, rectH);
  }

  ctx.restore();
  return drawnRect;
}

function drawFullBleedMedia(
  ctx: CanvasLike2D,
  input: CarouselSlideFrameInput,
  width: number,
  height: number,
  gradeConfig: ColorGradeConfig,
  focalPoint: FocalPoint,
  seamlessMode: CarouselSeamlessMode,
  palette: CarouselPalette,
): CoverFitRect | null {
  let mediaDrawRect: CoverFitRect | null = null;
  const hasCssFilter = gradeConfig.cssFilter !== "none";

  ctx.save();
  const baseHex = input.backdropDominantHex || input.brandKit.primaryColor || palette.blockColor;
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, hexToRgba(baseHex, 1));
  bgGrad.addColorStop(0.55, "#0B1120");
  bgGrad.addColorStop(1, "#05070E");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const hasDrawableMedia = isDrawableMediaSource(input.mediaSource) && Boolean(ctx.drawImage);
  if (hasDrawableMedia && input.mediaSource && ctx.drawImage) {
    const dims = getSourceDimensions(
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
    );

    if (seamlessMode === "left-half" || seamlessMode === "right-half") {
      const fit = computeCoverFitRect(dims.width, dims.height, width * 2, height, focalPoint);
      const drawX = seamlessMode === "right-half" ? fit.drawX - width : fit.drawX;
      mediaDrawRect = {
        drawX,
        drawY: fit.drawY,
        drawWidth: fit.drawWidth,
        drawHeight: fit.drawHeight,
      };
    } else {
      mediaDrawRect = computeCoverFitRect(dims.width, dims.height, width, height, focalPoint);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    if (hasCssFilter) {
      ctx.filter = gradeConfig.cssFilter;
    }
    ctx.drawImage(
      input.mediaSource as CanvasImageSource,
      mediaDrawRect.drawX,
      mediaDrawRect.drawY,
      mediaDrawRect.drawWidth,
      mediaDrawRect.drawHeight,
    );
    if (hasCssFilter) {
      ctx.filter = "none";
    }
    ctx.restore();
  } else {
    drawArchitecturalPlaceholder(ctx, 0, 0, width, height, palette, input.backdropDominantHex);
  }

  // Color-grade tint wash applied ONLY on media pass before overlays/text
  if (gradeConfig.tintRgba) {
    ctx.save();
    ctx.fillStyle = gradeConfig.tintRgba;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Panoramic right-edge light hairline cue on Slide 1 ("left-half")
  if (hasDrawableMedia && seamlessMode === "left-half") {
    ctx.save();
    const cueGrad = ctx.createLinearGradient(width - 6, 0, width, 0);
    cueGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
    cueGrad.addColorStop(0.65, "rgba(255, 255, 255, 0.14)");
    cueGrad.addColorStop(1, "rgba(255, 255, 255, 0.34)");
    ctx.fillStyle = cueGrad;
    ctx.fillRect(width - 6, 0, 6, height);
    ctx.restore();
  }

  ctx.restore();
  return mediaDrawRect;
}

function drawArchitecturalContours(
  ctx: CanvasLike2D,
  width: number,
  height: number,
  color: string,
  originX: number,
  originY: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  const radii = [180, 290, 410, 540, 680];
  for (const r of radii) {
    ctx.beginPath();
    ctx.arc(originX, originY, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPaperWatermark(
  ctx: CanvasLike2D,
  brandKit: BrandKit,
  palette: CarouselPalette,
  theme: ResolvedVisualTheme,
  logoImage: CanvasImageSourceLike | undefined,
  width: number,
  height: number,
  topY: number,
  options?: { forceAlign?: "left" | "right"; maxWidth?: number; textScale?: GraphicTextScale },
): BoundingBox | null {
  if (brandKit.watermarkPosition === "none") return null;
  const label = (brandKit.agencyName || brandKit.name || "STUDIO").trim();
  if (!label) return null;

  const fontSize = scaleGraphicFont(30, options?.textScale);
  const pillH = Math.max(56, fontSize + 28);
  const iconSize = Math.max(30, Math.round(fontSize * 1.05));
  const maxPillW = options?.maxWidth ?? 520;
  const innerChromeW = iconSize + 40;
  const maxTextW = Math.max(24, maxPillW - innerChromeW);
  const upperLabel = label.toUpperCase();
  const alignRight =
    options?.forceAlign === "right" ||
    (options?.forceAlign === undefined && brandKit.watermarkPosition === "top-right");

  ctx.save();
  const labelFit = fitSingleLineFontSize(
    ctx,
    upperLabel,
    maxTextW,
    fontSize,
    700,
    theme.bodyFontFamily,
    MIN_FONT_SIZE,
  );
  const textW = Math.min(maxTextW, labelFit.width);
  const pillW = Math.min(maxPillW, Math.max(168, Math.ceil(textW) + innerChromeW));
  const pillX = alignRight ? width - 64 - pillW : 64;

  ctx.fillStyle = hexToRgba(palette.paper, 0.94);
  fillRoundedRect(ctx, pillX, topY, pillW, pillH, 999);
  ctx.strokeStyle = palette.borderStrong;
  ctx.lineWidth = 1.5;
  strokeRoundedRect(ctx, pillX, topY, pillW, pillH, 999);

  const iconX = pillX + 14;
  const iconY = topY + Math.round((pillH - iconSize) / 2);
  if (isDrawableMediaSource(logoImage) && ctx.drawImage) {
    ctx.save();
    drawRoundedRectPath(ctx, iconX, iconY, iconSize, iconSize, 8);
    ctx.clip();
    ctx.drawImage(logoImage as CanvasImageSource, iconX, iconY, iconSize, iconSize);
    ctx.restore();
  } else {
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 8);
  }

  ctx.fillStyle = palette.ink;
  ctx.font = labelFit.font;
  drawClampedText(
    ctx,
    upperLabel,
    iconX + iconSize + 12,
    topY + Math.round((pillH - labelFit.fontSize) / 2),
    {
      align: "left",
      baseline: "top",
      maxWidth: Math.max(24, pillW - innerChromeW),
      bounds: makeBounds(pillX + 10, topY, pillX + pillW - 10, topY + pillH),
    },
  );
  ctx.restore();

  return clampBox(
    { left: pillX, top: topY, right: pillX + pillW, bottom: topY + pillH },
    width,
    height,
  );
}

function drawCounterPill(
  ctx: CanvasLike2D,
  input: CarouselSlideFrameInput,
  palette: CarouselPalette,
  theme: ResolvedVisualTheme,
  width: number,
  height: number,
  topY: number,
  onLightSurface: boolean,
): BoundingBox | null {
  if (input.showSlideCounter === false || input.totalSlides <= 1) {
    return null;
  }

  const counterText = `${input.slideIndex + 1} / ${input.totalSlides}`;
  const fontSize = scaleGraphicFont(30, input.textScale);
  const pillH = resolveCounterPillHeight(input.textScale);
  const padX = Math.max(24, Math.round(fontSize * 0.8));

  ctx.save();
  ctx.font = buildFontString(700, fontSize, theme.monoFontFamily);
  const measuredW = ctx.measureText(counterText).width;
  const pillW = Math.min(280, Math.max(120, Math.ceil(measuredW) + padX * 2));
  const pillX = input.brandKit.watermarkPosition === "top-right" ? 64 : width - 64 - pillW;

  ctx.fillStyle = onLightSurface ? hexToRgba(palette.ink, 0.88) : "rgba(16, 18, 22, 0.56)";
  fillRoundedRect(ctx, pillX, topY, pillW, pillH, 999);
  ctx.strokeStyle = onLightSurface ? hexToRgba(palette.paper, 0.25) : "rgba(255, 255, 255, 0.26)";
  ctx.lineWidth = 1.25;
  strokeRoundedRect(ctx, pillX, topY, pillW, pillH, 999);

  ctx.fillStyle = onLightSurface ? getContrastTextColor(palette.ink) : "#FFFFFF";
  drawClampedText(
    ctx,
    counterText,
    pillX + pillW / 2,
    topY + Math.round((pillH - fontSize) / 2),
    {
      align: "center",
      baseline: "top",
      maxWidth: pillW - padX,
      bounds: makeBounds(pillX + 8, topY, pillX + pillW - 8, topY + pillH),
    },
  );
  ctx.restore();

  return clampBox(
    { left: pillX, top: topY, right: pillX + pillW, bottom: topY + pillH },
    width,
    height,
  );
}

function drawSwipeHintPill(
  ctx: CanvasLike2D,
  locale: LocaleId,
  palette: CarouselPalette,
  theme: ResolvedVisualTheme,
  width: number,
  height: number,
  rightEdge: number,
  bottomEdge: number,
  variant: "dark-glass" | "solid-white" | "ink-solid",
  textScale?: GraphicTextScale,
): BoundingBox {
  const hintText = locale === "id-ID" ? "Geser →" : "Swipe →";
  const fontSize = scaleGraphicFont(30, textScale);
  const pillH = resolveSwipeHintPillHeight(textScale);
  const padX = Math.max(24, Math.round(fontSize * 0.85));

  ctx.save();
  ctx.font = buildFontString(700, fontSize, theme.bodyFontFamily);
  const measuredW = ctx.measureText(hintText).width;
  const pillW = Math.min(380, Math.max(176, Math.ceil(measuredW) + padX * 2));
  const pillX = Math.max(24, Math.min(width - 24 - pillW, rightEdge - pillW));
  const pillY = Math.max(24, Math.min(height - 24 - pillH, bottomEdge - pillH));

  if (variant === "solid-white") {
    ctx.shadowColor = "rgba(0, 0, 0, 0.26)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = "#FFFFFF";
    fillRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.shadowColor = "rgba(0, 0, 0, 0)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = "rgba(15, 23, 42, 0.14)";
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.fillStyle = "#0F172A";
  } else if (variant === "ink-solid") {
    ctx.fillStyle = palette.blockColor;
    fillRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.strokeStyle = hexToRgba(palette.accent, 0.65);
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.fillStyle = palette.blockText;
  } else {
    ctx.fillStyle = "rgba(16, 18, 22, 0.64)";
    fillRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.strokeStyle = hexToRgba(palette.accent, 0.64);
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.fillStyle = "#FFFFFF";
  }

  drawClampedText(
    ctx,
    hintText,
    pillX + pillW / 2,
    pillY + Math.round((pillH - fontSize) / 2),
    {
      align: "center",
      baseline: "top",
      maxWidth: pillW - padX,
      bounds: makeBounds(pillX + 8, pillY, pillX + pillW - 8, pillY + pillH),
    },
  );
  ctx.restore();

  return clampBox(
    { left: pillX, top: pillY, right: pillX + pillW, bottom: pillY + pillH },
    width,
    height,
  );
}

function drawBrandFooterBar(
  ctx: CanvasLike2D,
  width: number,
  barY: number,
  barH: number,
  brandKit: BrandKit,
  palette: CarouselPalette,
  theme: ResolvedVisualTheme,
  locale: LocaleId,
  variant: "editorial" | "cta-bar",
  textScale?: GraphicTextScale,
): void {
  const isId = locale === "id-ID";
  const agency = (brandKit.agencyName || brandKit.name || "PROPERTY STUDIO").trim().toUpperCase();
  const whatsapp = (brandKit.agentWhatsapp || "+62 812-3456-7890").trim();
  const agencyFontSize = scaleGraphicFont(31, textScale);
  const contactFontSize = scaleGraphicFont(30, textScale);
  const badgeFontSize = scaleGraphicFont(30, textScale);

  ctx.save();
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, barY, width, barH);

  ctx.fillStyle = palette.borderSubtle;
  ctx.fillRect(0, barY, width, 2);

  if (variant === "cta-bar") {
    const ctaLabel = isId ? "JADWALKAN" : "BOOK NOW";
    const outerPad = 32;
    const innerGap = 12;
    const ctaFit = fitSingleLineFontSize(
      ctx,
      ctaLabel,
      252,
      badgeFontSize,
      700,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const pillW = Math.min(284, Math.max(188, Math.ceil(ctaFit.width) + 38));
    const pillH = Math.min(barH - 18, Math.max(56, ctaFit.fontSize + 26));
    const pillX = Math.round((width - pillW) / 2);
    const pillY = barY + Math.round((barH - pillH) / 2);

    // Left: WhatsApp phone (auto-shrink >= 26px so glyphs never squish)
    ctx.fillStyle = palette.ink;
    ctx.font = buildFontString(700, contactFontSize, theme.monoFontFamily);
    drawFittedSingleLineText(ctx, whatsapp, outerPad, barY + Math.round((barH - contactFontSize) / 2), {
      align: "left",
      baseline: "top",
      maxWidth: Math.max(60, pillX - outerPad - innerGap),
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(outerPad - 4, barY + 6, pillX - innerGap + 2, barY + barH - 6),
    });

    // Center: Accent CTA Pill
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, pillX, pillY, pillW, pillH, 999);
    ctx.fillStyle = palette.accentText;
    ctx.font = ctaFit.font;
    drawClampedText(
      ctx,
      ctaLabel,
      pillX + pillW / 2,
      pillY + Math.round((pillH - ctaFit.fontSize) / 2),
      {
        align: "center",
        baseline: "top",
        maxWidth: pillW - 22,
        bounds: makeBounds(pillX + 8, pillY, pillX + pillW - 8, pillY + pillH),
      },
    );

    // Right: Agency Name (auto-shrink >= 26px in wider slot so glyphs never squish)
    ctx.fillStyle = palette.inkMuted;
    ctx.font = buildFontString(700, agencyFontSize, theme.bodyFontFamily);
    drawFittedSingleLineText(ctx, agency, width - outerPad, barY + Math.round((barH - agencyFontSize) / 2), {
      align: "right",
      baseline: "top",
      maxWidth: Math.max(60, width - (pillX + pillW) - outerPad - innerGap),
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(pillX + pillW + innerGap - 2, barY + 6, width - outerPad + 4, barY + barH - 6),
    });
  } else {
    // Editorial footer: accent dot + agency left, WhatsApp right
    const midX = Math.round(width * 0.56);
    const dotSize = 20;
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, 48, barY + Math.round((barH - dotSize) / 2), dotSize, dotSize, 5);

    ctx.fillStyle = palette.ink;
    ctx.font = buildFontString(700, agencyFontSize, theme.bodyFontFamily);
    drawFittedSingleLineText(ctx, agency, 82, barY + Math.round((barH - agencyFontSize) / 2), {
      align: "left",
      baseline: "top",
      maxWidth: midX - 98,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(78, barY + 6, midX - 12, barY + barH - 6),
    });

    ctx.fillStyle = palette.inkMuted;
    ctx.font = buildFontString(600, contactFontSize, theme.monoFontFamily);
    drawFittedSingleLineText(ctx, whatsapp, width - 48, barY + Math.round((barH - contactFontSize) / 2), {
      align: "right",
      baseline: "top",
      maxWidth: width - midX - 62,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(midX + 8, barY + 6, width - 44, barY + barH - 6),
    });
  }

  ctx.restore();
}

type VectorAmenityIcon = "bed" | "bath" | "area" | "car" | "shield";

function drawVectorIcon(
  ctx: CanvasLike2D,
  kind: VectorAmenityIcon,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  const half = size / 2;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (kind === "bed") {
    // Headboard + bed base + pillow + legs
    ctx.beginPath();
    ctx.moveTo(cx - half, cy - half * 0.55);
    ctx.lineTo(cx - half, cy + half * 0.65);
    ctx.moveTo(cx - half, cy + half * 0.25);
    ctx.lineTo(cx + half, cy + half * 0.25);
    ctx.lineTo(cx + half, cy + half * 0.65);
    ctx.moveTo(cx - half, cy - half * 0.08);
    ctx.lineTo(cx + half * 0.72, cy - half * 0.08);
    ctx.quadraticCurveTo(cx + half, cy - half * 0.08, cx + half, cy + half * 0.25);
    ctx.stroke();

    // Pillow
    strokeRoundedRect(ctx, cx - half * 0.72, cy - half * 0.42, half * 0.55, half * 0.34, 4);
  } else if (kind === "bath") {
    // Modern tub + faucet arc + legs
    ctx.beginPath();
    ctx.moveTo(cx - half, cy);
    ctx.lineTo(cx + half, cy);
    ctx.lineTo(cx + half * 0.85, cy + half * 0.48);
    ctx.quadraticCurveTo(cx + half * 0.75, cy + half * 0.62, cx + half * 0.5, cy + half * 0.62);
    ctx.lineTo(cx - half * 0.5, cy + half * 0.62);
    ctx.quadraticCurveTo(cx - half * 0.75, cy + half * 0.62, cx - half * 0.85, cy + half * 0.48);
    ctx.closePath();
    ctx.stroke();

    // Faucet
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.75, cy);
    ctx.lineTo(cx - half * 0.75, cy - half * 0.52);
    ctx.quadraticCurveTo(cx - half * 0.75, cy - half * 0.78, cx - half * 0.38, cy - half * 0.78);
    ctx.lineTo(cx - half * 0.28, cy - half * 0.58);
    ctx.stroke();
  } else if (kind === "area") {
    // Architectural blueprint square + diagonal dimension arrow
    strokeRoundedRect(ctx, cx - half * 0.85, cy - half * 0.85, size * 0.85, size * 0.85, 5);
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.42, cy + half * 0.42);
    ctx.lineTo(cx + half * 0.42, cy - half * 0.42);
    ctx.moveTo(cx + half * 0.1, cy - half * 0.42);
    ctx.lineTo(cx + half * 0.42, cy - half * 0.42);
    ctx.lineTo(cx + half * 0.42, cy - half * 0.1);
    ctx.moveTo(cx - half * 0.42, cy + half * 0.1);
    ctx.lineTo(cx - half * 0.42, cy + half * 0.42);
    ctx.lineTo(cx - half * 0.1, cy + half * 0.42);
    ctx.stroke();
  } else if (kind === "car") {
    // Sleek car silhouette + 2 wheels
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.92, cy + half * 0.28);
    ctx.lineTo(cx - half * 0.92, cy - half * 0.05);
    ctx.lineTo(cx - half * 0.62, cy - half * 0.52);
    ctx.lineTo(cx + half * 0.56, cy - half * 0.52);
    ctx.lineTo(cx + half * 0.92, cy - half * 0.05);
    ctx.lineTo(cx + half * 0.92, cy + half * 0.28);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx - half * 0.5, cy + half * 0.4, half * 0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + half * 0.5, cy + half * 0.4, half * 0.22, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // Shield (legal title / security)
    ctx.beginPath();
    ctx.moveTo(cx, cy - half * 0.88);
    ctx.lineTo(cx + half * 0.78, cy - half * 0.52);
    ctx.lineTo(cx + half * 0.72, cy + half * 0.12);
    ctx.quadraticCurveTo(cx + half * 0.5, cy + half * 0.66, cx, cy + half * 0.9);
    ctx.quadraticCurveTo(cx - half * 0.5, cy + half * 0.66, cx - half * 0.72, cy + half * 0.12);
    ctx.lineTo(cx - half * 0.78, cy - half * 0.52);
    ctx.closePath();
    ctx.stroke();

    // Checkmark inside shield
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.28, cy + half * 0.02);
    ctx.lineTo(cx - half * 0.05, cy + half * 0.26);
    ctx.lineTo(cx + half * 0.34, cy - half * 0.22);
    ctx.stroke();
  }

  ctx.restore();
}

function buildHeroSpecColumns(
  input: CarouselSlideFrameInput,
): Array<{ label: string; value: string }> {
  const isId = input.locale === "id-ID";
  const explicitPairs = (input.slide.specPairs ?? [])
    .map((p) => ({ label: p.label.trim().toUpperCase(), value: p.value.trim() }))
    .filter((p) => p.label.length > 0 && p.value.length > 0);
  if (explicitPairs.length >= 3) {
    return explicitPairs.slice(0, 3).map((p) => ({
      label: p.label,
      value: /^(TIPE|TYPE)$/.test(p.label)
        ? localizePropertyTypeLabel(p.value, input.locale) || p.value
        : p.value,
    }));
  }

  const spec = input.propertySpec;
  const locationVal =
    spec?.location?.trim() ||
    input.slide.kickerText?.trim() ||
    (isId ? "Lokasi Prima" : "Prime Area");

  let roomsLabel = isId ? "KAMAR" : "ROOMS";
  let roomsVal = "";
  if (spec?.bedrooms !== undefined && spec?.bathrooms !== undefined) {
    roomsVal = isId
      ? `${spec.bedrooms} KT · ${spec.bathrooms} KM`
      : `${spec.bedrooms} BD · ${spec.bathrooms} BA`;
  } else if (spec?.bedrooms !== undefined) {
    roomsVal = isId ? `${spec.bedrooms} Kamar Tidur` : `${spec.bedrooms} Bedrooms`;
  } else if (spec?.bathrooms !== undefined) {
    roomsVal = isId ? `${spec.bathrooms} KM` : `${spec.bathrooms} BA`;
  } else if (spec?.propertyType?.trim()) {
    roomsLabel = isId ? "TIPE" : "TYPE";
    roomsVal = localizePropertyTypeLabel(spec.propertyType, input.locale);
  } else {
    roomsLabel = "STATUS";
    roomsVal = isId ? "Siap Huni" : "Turnkey";
  }

  let sizeLabel = isId ? "LUAS" : "AREA";
  let sizeVal = "";
  if (isId) {
    if (spec?.landAreaSqm !== undefined && spec?.buildingAreaSqm !== undefined) {
      sizeVal = `${spec.landAreaSqm}/${spec.buildingAreaSqm} m²`;
    } else if (spec?.buildingAreaSqm !== undefined) {
      sizeVal = `LB ${spec.buildingAreaSqm} m²`;
    } else if (spec?.landAreaSqm !== undefined) {
      sizeVal = `LT ${spec.landAreaSqm} m²`;
    } else if (spec?.areaSqft !== undefined) {
      sizeVal = `${spec.areaSqft.toLocaleString("en-US")} sqft`;
    }
  } else {
    if (spec?.areaSqft !== undefined) {
      sizeVal = `${spec.areaSqft.toLocaleString("en-US")} sqft`;
    } else if (spec?.buildingAreaSqm !== undefined) {
      sizeVal = `${spec.buildingAreaSqm} m²`;
    } else if (spec?.landAreaSqm !== undefined) {
      sizeVal = `${spec.landAreaSqm} m²`;
    }
  }

  if (!sizeVal) {
    sizeLabel = isId ? "HARGA" : "PRICE";
    sizeVal =
      input.slide.badgeText?.trim() ||
      spec?.priceDisplay?.trim() ||
      spec?.certificate?.trim() ||
      (isId ? "Hubungi Kami" : "Inquire");
  }

  return [
    { label: isId ? "LOKASI" : "LOCATION", value: locationVal },
    { label: roomsLabel, value: roomsVal },
    { label: sizeLabel, value: sizeVal },
  ];
}

function buildIconDockItems(
  input: CarouselSlideFrameInput,
): Array<{ icon: VectorAmenityIcon; value: string; label: string }> {
  const isId = input.locale === "id-ID";
  const spec = input.propertySpec;

  const bedVal =
    spec?.bedrooms !== undefined
      ? isId
        ? `${spec.bedrooms} KT`
        : `${spec.bedrooms} Beds`
      : isId
        ? "Luas"
        : "Suites";

  const bathVal =
    spec?.bathrooms !== undefined
      ? isId
        ? `${spec.bathrooms} KM`
        : `${spec.bathrooms} Baths`
      : isId
        ? "Modern"
        : "Baths";

  let areaVal: string;
  if (!isId && spec?.areaSqft !== undefined) {
    areaVal = `${spec.areaSqft.toLocaleString("en-US")} sqft`;
  } else if (spec?.buildingAreaSqm !== undefined) {
    areaVal = `${spec.buildingAreaSqm} m²`;
  } else if (spec?.landAreaSqm !== undefined) {
    areaVal = `${spec.landAreaSqm} m²`;
  } else if (spec?.areaSqft !== undefined) {
    areaVal = `${spec.areaSqft.toLocaleString("en-US")} sqft`;
  } else {
    areaVal = isId ? "Terbuka" : "Open Plan";
  }

  const hasCarport = spec?.carports !== undefined;
  const fourthItem: { icon: VectorAmenityIcon; value: string; label: string } = hasCarport
    ? {
        icon: "car",
        value: isId ? `${spec.carports} Mobil` : `${spec.carports} Cars`,
        label: isId ? "Carport" : "Garage",
      }
    : {
        icon: "shield",
        value: spec?.certificate?.trim() || (isId ? "SHM" : "Freehold"),
        label: isId ? "Legalitas" : "Title",
      };

  return [
    { icon: "bed", value: bedVal, label: isId ? "Kamar" : "Bedrooms" },
    { icon: "bath", value: bathVal, label: isId ? "Mandi" : "Bathrooms" },
    { icon: "area", value: areaVal, label: isId ? "Bangunan" : "Living Area" },
    fourthItem,
  ];
}

function extractShortCornerBadge(slide: CarouselSlide, spec?: PropertySpec, isId?: boolean): string {
  const firstMin = spec?.accessPoints?.[0]?.minutes;
  if (firstMin !== undefined && firstMin > 0) {
    return `${firstMin} MIN`;
  }
  const minMatch = /\b(\d+)\s*(?:menit|min)\b/i.exec(slide.headlineText);
  if (minMatch) {
    return `${minMatch[1]} MIN`;
  }
  if (slide.badgeText?.trim() && slide.badgeText.trim().length <= 10) {
    return slide.badgeText.trim().toUpperCase();
  }
  if (spec?.certificate?.trim() && spec.certificate.trim().length <= 10) {
    return spec.certificate.trim().toUpperCase();
  }
  return isId ? "PRIMA" : "PRIME";
}

function splitTwoToneLines(lines: string[]): { accentFirst: string; rest: string[] } {
  if (lines.length === 0) return { accentFirst: "", rest: [] };
  if (lines.length === 1) {
    const words = lines[0].split(" ");
    if (words.length >= 2) {
      return { accentFirst: words[0], rest: [words.slice(1).join(" ")] };
    }
    return { accentFirst: lines[0], rest: [] };
  }
  return { accentFirst: lines[0], rest: lines.slice(1) };
}

/**
 * Renders a single high-resolution Pinterest / Canva Pro graphic-design real-estate
 * carousel slide (`4:5` 1080x1350 or `9:16` 1080x1920) across all 8 signature layouts,
 * 8 editorial theme packs, and optional custom palette overrides, strictly enforcing
 * `fontSize >= 26px` and canvas bounds.
 */
export function renderCarouselSlideFrame(
  ctx: CanvasLike2D,
  input: CarouselSlideFrameInput,
): CarouselSlideFrameResult {
  const width = input.width ?? DEFAULT_CAROUSEL_WIDTH;
  const height = input.height ?? DEFAULT_CAROUSEL_HEIGHT;
  const isVertical9x16 = width === CANVAS_WIDTH && height === CANVAS_HEIGHT;
  const isTall = height >= 1600;
  const isId = input.locale === "id-ID";

  const theme = resolveVisualTheme(input.brandKit, input.lookId);
  const palette = resolveCarouselPalette(input.themePack, input.lookId, {
    customPaperColor: input.customPaperColor,
    customBlockColor: input.customBlockColor,
    customAccentColor: input.customAccentColor,
  });
  const gradeConfig = COLOR_GRADE_CONFIGS[input.colorGrade ?? "original"];
  const seamlessMode: CarouselSeamlessMode = input.seamlessMode ?? "none";
  const focalPoint: FocalPoint = input.focalPoint ?? input.slide.focalPoint ?? { x: 0.5, y: 0.5 };
  const layout = resolveCarouselSlideLayout(input.slide);
  const showFooter = input.showBrandFooterBar !== false;
  const textScale = input.textScale;
  const scale = (basePx: number, minPx = MIN_FONT_SIZE): number =>
    scaleGraphicFont(basePx, textScale, minPx);
  const counterPillH = resolveCounterPillHeight(textScale);
  const swipePillH = resolveSwipeHintPillHeight(textScale);
  const topBarY = isVertical9x16 ? SAFE_BOUNDS.top + 6 : 48;

  const willShowSwipeHint =
    input.showSwipeHint !== false &&
    input.slideIndex < input.totalSlides - 1 &&
    layout !== "advisor-split-cta" &&
    input.slide.blockType !== "agent-end-card";

  // ---------------------------------------------------------------------------
  // 1. HERO EDITORIAL BAND (Slide 1 — hook-cover)
  // ---------------------------------------------------------------------------
  if (layout === "hero-editorial-band") {
    const mediaDrawRect = drawFullBleedMedia(
      ctx,
      input,
      width,
      height,
      gradeConfig,
      focalPoint,
      seamlessMode,
      palette,
    );

    // Subtle top & rich bottom editorial scrims
    ctx.save();
    const topScrim = ctx.createLinearGradient(0, 0, 0, height * 0.22);
    topScrim.addColorStop(0, "rgba(10, 12, 16, 0.44)");
    topScrim.addColorStop(1, "rgba(10, 12, 16, 0)");
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, width, height * 0.22);

    const botScrim = ctx.createLinearGradient(0, height * 0.42, 0, height);
    botScrim.addColorStop(0, "rgba(10, 12, 16, 0)");
    botScrim.addColorStop(0.48, "rgba(10, 12, 16, 0.58)");
    botScrim.addColorStop(1, "rgba(10, 12, 16, 0.88)");
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height * 0.42, width, height * 0.58);
    ctx.restore();

    // Top-left edge-attached rounded Accent Ribbon Pill
    const ribbonText = (
      input.slide.kickerText?.trim() || (isId ? "LISTING BARU" : "NEW LISTING")
    ).toUpperCase();
    const ribbonFontSize = scale(33);
    const ribbonH = Math.max(68, ribbonFontSize + 36);
    const ribbonY = topBarY + counterPillH + 30;
    ctx.save();
    ctx.font = buildFontString(700, ribbonFontSize, theme.bodyFontFamily);
    const ribbonTextW = ctx.measureText(ribbonText).width;
    const ribbonW = Math.min(width - 120, Math.max(280, Math.ceil(ribbonTextW) + 92));
    const ribbonRadius = Math.round(ribbonH / 2);
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, 0, ribbonY, ribbonW, ribbonH, [0, ribbonRadius, ribbonRadius, 0]);
    ctx.fillStyle = palette.accentText;
    drawClampedText(
      ctx,
      ribbonText,
      44,
      ribbonY + Math.round((ribbonH - ribbonFontSize) / 2),
      {
        align: "left",
        baseline: "top",
        maxWidth: ribbonW - 76,
        bounds: makeBounds(36, ribbonY, ribbonW - 20, ribbonY + ribbonH),
      },
    );
    ctx.restore();

    // Bottom 3-column hairline-divided Architectural Spec Strip
    const stripX = 56;
    const stripW = width - 112;
    const specLabelSize = scale(28);
    const specValueSize = scale(38);
    const specPairGap = 10;
    const stripH = Math.max(128, specLabelSize + specValueSize + specPairGap + 58);
    const stripBottom = isVertical9x16 ? SAFE_BOUNDS.bottom - 10 : height - 40;
    const stripY = stripBottom - stripH;

    ctx.save();
    ctx.fillStyle = "rgba(14, 17, 24, 0.76)";
    fillRoundedRect(ctx, stripX, stripY, stripW, stripH, 20);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, stripX, stripY, stripW, stripH, 20);

    const cols = buildHeroSpecColumns(input);
    const colW = stripW / 3;
    const specPairH = specLabelSize + specPairGap + specValueSize;
    const specLabelY = stripY + Math.round((stripH - specPairH) / 2);
    const specValueY = specLabelY + specLabelSize + specPairGap;
    for (let i = 0; i < cols.length; i += 1) {
      const cx = stripX + colW * i;
      if (i > 0) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
        ctx.fillRect(Math.round(cx), stripY + 22, 1.5, stripH - 44);
      }

      ctx.fillStyle = hexToRgba(palette.accent, 0.96);
      ctx.font = buildFontString(700, specLabelSize, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, cols[i].label, cx + 22, specLabelY, {
        align: "left",
        baseline: "top",
        maxWidth: colW - 40,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(cx + 14, specLabelY - 6, cx + colW - 14, specLabelY + specLabelSize + 6),
      });

      ctx.fillStyle = "#FFFFFF";
      ctx.font = buildFontString(800, specValueSize, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, cols[i].value, cx + 22, specValueY, {
        align: "left",
        baseline: "top",
        maxWidth: colW - 40,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(cx + 14, specValueY - 6, cx + colW - 14, stripY + stripH - 8),
      });
    }
    ctx.restore();

    // Price badge pill (left) + Swipe → pill (right) with generous margin above the spec dock
    const badgeRowBottom = stripY - 30;
    const priceText =
      input.slide.badgeText?.trim() || input.propertySpec?.priceDisplay?.trim() || "";
    const priceFontSize = scale(isTall ? 46 : 44);
    const pricePillH = Math.max(72, priceFontSize + 30);
    const swipeBottomAligned =
      priceText && pricePillH > swipePillH
        ? badgeRowBottom - Math.round((pricePillH - swipePillH) / 2)
        : badgeRowBottom;

    const swipeHintBox = willShowSwipeHint
      ? drawSwipeHintPill(
          ctx,
          input.locale,
          palette,
          theme,
          width,
          height,
          stripX + stripW,
          swipeBottomAligned,
          "dark-glass",
          textScale,
        )
      : null;

    let badgeRowTop = swipeHintBox ? swipeHintBox.top : badgeRowBottom;

    if (priceText) {
      const pillY = badgeRowBottom - pricePillH;
      badgeRowTop = Math.min(badgeRowTop, pillY);
      ctx.save();
      ctx.font = buildFontString(800, priceFontSize, theme.bodyFontFamily);
      const maxBadgeW = swipeHintBox
        ? Math.max(220, swipeHintBox.left - stripX - 24)
        : stripW;
      const pillW = Math.min(
        maxBadgeW,
        Math.max(240, Math.ceil(ctx.measureText(priceText).width) + 68),
      );
      ctx.fillStyle = palette.accent;
      fillRoundedRect(ctx, stripX, pillY, pillW, pricePillH, 999);
      ctx.fillStyle = palette.accentText;
      drawClampedText(
        ctx,
        priceText,
        stripX + pillW / 2,
        pillY + Math.round((pricePillH - priceFontSize) / 2),
        {
          align: "center",
          baseline: "top",
          maxWidth: pillW - 36,
          bounds: makeBounds(stripX + 12, pillY, stripX + pillW - 12, pillY + pricePillH),
        },
      );
      ctx.restore();
    }

    // Bold two-line display headline above price/swipe row
    const headlineLayout = fitTextLines(ctx, input.slide.headlineText, {
      maxWidth: stripW,
      maxLines: 2,
      maxFontSize: scale(isTall ? 96 : 84),
      minFontSize: scale(46),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.1,
    });
    const headlineTop = Math.max(
      ribbonY + ribbonH + 28,
      badgeRowTop - 26 - headlineLayout.totalHeight,
    );

    ctx.save();
    ctx.font = headlineLayout.font;
    ctx.fillStyle = "#FFFFFF";
    headlineLayout.lines.forEach((line, idx) => {
      const ly = headlineTop + idx * headlineLayout.lineHeight;
      drawClampedText(ctx, line, stripX, ly, {
        align: "left",
        baseline: "top",
        maxWidth: stripW,
        bounds: makeBounds(stripX, headlineTop - 8, stripX + stripW, Math.max(headlineTop + headlineLayout.totalHeight + 8, badgeRowTop - 6)),
        shadow: { color: "rgba(0, 0, 0, 0.65)", blur: 18, offsetY: 4 },
      });
    });
    ctx.restore();

    const watermarkBox =
      input.brandKit.watermarkPosition !== "none"
        ? renderWatermark(ctx, input.brandKit, input.lookId, input.logoImage, width, height)
        : null;
    const counterBox = drawCounterPill(ctx, input, palette, theme, width, height, topBarY, false);

    return {
      watermarkBox,
      counterBox,
      swipeHintBox,
      blockResult: {
        blockType: input.slide.blockType,
        cardBox: clampBox(
          { left: stripX, top: headlineTop, right: stripX + stripW, bottom: stripBottom },
          width,
          height,
        ),
      },
      mediaDrawRect,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. ICON DOCK SHOWCASE (Slide 2 — hero-space, Seamless Split Right-Half!)
  // ---------------------------------------------------------------------------
  if (layout === "icon-dock-showcase") {
    const mediaDrawRect = drawFullBleedMedia(
      ctx,
      input,
      width,
      height,
      gradeConfig,
      focalPoint,
      seamlessMode,
      palette,
    );

    // Top subtle gradient for headline + bottom subtle gradient for dock
    ctx.save();
    const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.46);
    topGrad.addColorStop(0, "rgba(10, 14, 22, 0.74)");
    topGrad.addColorStop(0.58, "rgba(10, 14, 22, 0.38)");
    topGrad.addColorStop(1, "rgba(10, 14, 22, 0)");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, height * 0.46);

    const botGrad = ctx.createLinearGradient(0, height * 0.56, 0, height);
    botGrad.addColorStop(0, "rgba(10, 14, 22, 0)");
    botGrad.addColorStop(0.55, "rgba(10, 14, 22, 0.58)");
    botGrad.addColorStop(1, "rgba(10, 14, 22, 0.86)");
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height * 0.56, width, height * 0.44);
    ctx.restore();

    // Top editorial title & subtitle
    const padX = 64;
    const textW = width - padX * 2;
    let cursorY = topBarY + counterPillH + 30;

    if (input.slide.kickerText?.trim()) {
      const kickerFont = scale(29);
      ctx.save();
      ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
      ctx.fillStyle = palette.accent;
      drawClampedText(ctx, input.slide.kickerText.trim().toUpperCase(), padX, cursorY, {
        align: "left",
        baseline: "top",
        maxWidth: textW,
        bounds: makeBounds(padX, cursorY - 4, width - padX, cursorY + kickerFont + 10),
        shadow: { color: "rgba(0, 0, 0, 0.5)", blur: 10, offsetY: 2 },
      });
      ctx.restore();
      cursorY += kickerFont + 16;
    }

    const headLayout = fitTextLines(ctx, input.slide.headlineText, {
      maxWidth: textW,
      maxLines: 2,
      maxFontSize: scale(isTall ? 86 : 74),
      minFontSize: scale(42),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.12,
    });
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = "#FFFFFF";
    headLayout.lines.forEach((line, idx) => {
      drawClampedText(ctx, line, padX, cursorY + idx * headLayout.lineHeight, {
        align: "left",
        baseline: "top",
        maxWidth: textW,
        bounds: makeBounds(padX, cursorY - 4, width - padX, cursorY + headLayout.totalHeight + 16),
        shadow: { color: "rgba(0, 0, 0, 0.62)", blur: 16, offsetY: 4 },
      });
    });
    ctx.restore();
    cursorY += headLayout.totalHeight + 18;

    if (input.slide.subheadlineText?.trim()) {
      const subLayout = fitTextLines(ctx, input.slide.subheadlineText.trim(), {
        maxWidth: textW,
        maxLines: 2,
        maxFontSize: scale(35),
        minFontSize: scale(27),
        fontWeight: 500,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.24,
      });
      ctx.save();
      ctx.font = subLayout.font;
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      subLayout.lines.forEach((line, idx) => {
        drawClampedText(ctx, line, padX, cursorY + idx * subLayout.lineHeight, {
          align: "left",
          baseline: "top",
          maxWidth: textW,
          bounds: makeBounds(padX, cursorY - 4, width - padX, cursorY + subLayout.totalHeight + 12),
          shadow: { color: "rgba(0, 0, 0, 0.55)", blur: 12, offsetY: 2 },
        });
      });
      ctx.restore();
    }

    // Solid Crisp White #FFFFFF Swipe → pill at bottom-right
    const swipeBottom = isVertical9x16 ? SAFE_BOUNDS.bottom - 10 : height - 42;
    const swipeHintBox = willShowSwipeHint
      ? drawSwipeHintPill(
          ctx,
          input.locale,
          palette,
          theme,
          width,
          height,
          width - 56,
          swipeBottom,
          "solid-white",
          textScale,
        )
      : null;

    // Horizontal Frosted-Glass 4-Icon Spec/Amenity Dock with clear vertical margin above Swipe pill
    const dockX = 56;
    const dockW = width - 112;
    const dockValueSize = scale(38);
    const dockLabelSize = scale(28);
    const dockH = Math.max(170, 78 + dockValueSize + 10 + dockLabelSize + 24);
    const dockBottom = swipeHintBox ? swipeHintBox.top - 30 : swipeBottom;
    const dockY = dockBottom - dockH;

    ctx.save();
    ctx.fillStyle = "rgba(15, 20, 30, 0.68)";
    fillRoundedRect(ctx, dockX, dockY, dockW, dockH, 24);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.30)";
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, dockX, dockY, dockW, dockH, 24);

    // Subtle specular top glass highlight line
    ctx.fillStyle = "rgba(255, 255, 255, 0.20)";
    ctx.fillRect(dockX + 28, dockY + 2, dockW - 56, 1.5);

    const dockItems = buildIconDockItems(input);
    const tileW = dockW / 4;
    const valY = dockY + 78;
    const lblY = valY + dockValueSize + 10;
    for (let i = 0; i < dockItems.length; i += 1) {
      const tx = dockX + tileW * i;
      const centerX = tx + tileW / 2;

      if (i > 0) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
        ctx.fillRect(Math.round(tx), dockY + 24, 1.5, dockH - 48);
      }

      drawVectorIcon(ctx, dockItems[i].icon, centerX, dockY + 42, 40, palette.accent);

      ctx.fillStyle = "#FFFFFF";
      ctx.font = buildFontString(800, dockValueSize, theme.bodyFontFamily);
      drawClampedText(ctx, dockItems[i].value, centerX, valY, {
        align: "center",
        baseline: "top",
        maxWidth: tileW - 22,
        bounds: makeBounds(tx + 8, valY - 4, tx + tileW - 8, valY + dockValueSize + 6),
      });

      ctx.fillStyle = "rgba(226, 232, 240, 0.88)";
      ctx.font = buildFontString(500, dockLabelSize, theme.bodyFontFamily);
      drawClampedText(ctx, dockItems[i].label, centerX, lblY, {
        align: "center",
        baseline: "top",
        maxWidth: tileW - 22,
        bounds: makeBounds(tx + 8, lblY - 4, tx + tileW - 8, dockY + dockH - 8),
      });
    }
    ctx.restore();

    const watermarkBox =
      input.brandKit.watermarkPosition !== "none"
        ? renderWatermark(ctx, input.brandKit, input.lookId, input.logoImage, width, height)
        : null;
    const counterBox = drawCounterPill(ctx, input, palette, theme, width, height, topBarY, false);

    return {
      watermarkBox,
      counterBox,
      swipeHintBox,
      blockResult: {
        blockType: input.slide.blockType,
        cardBox: clampBox(
          { left: dockX, top: dockY, right: dockX + dockW, bottom: dockBottom },
          width,
          height,
        ),
      },
      mediaDrawRect,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. MAGAZINE SPLIT HEADER (Slide 3 — spec-card)
  // ---------------------------------------------------------------------------
  if (layout === "magazine-split-header") {
    const footerH = showFooter ? (isTall ? 152 : 112) : 0;
    const headerPadX = 68;
    const headerContentW = width - headerPadX * 2;
    const kickerFont = scale(29);
    const kickerY = topBarY + counterPillH + 18;
    const headTop = kickerY + kickerFont + 12;
    const straddleFont = scale(31);
    const straddlePillH = Math.max(58, straddleFont + 28);
    const straddleHalfH = Math.ceil(straddlePillH / 2);

    ctx.save();
    let headLayout = fitTextLines(ctx, input.slide.headlineText, {
      maxWidth: headerContentW,
      maxLines: 2,
      maxFontSize: scale(isTall ? 86 : 74),
      minFontSize: scale(42),
      fontWeight: 700,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.1,
    });
    ctx.restore();

    const minHeaderH = Math.round(height * (isTall ? 0.3 : 0.29));
    const maxHeaderH = Math.round(height * 0.37);
    const neededHeaderH = headTop + headLayout.totalHeight + 18 + straddleHalfH + 8;
    const headerH = Math.min(maxHeaderH, Math.max(minHeaderH, neededHeaderH));
    const maxHeadH = Math.max(68, headerH - straddleHalfH - 14 - headTop);
    if (headLayout.totalHeight > maxHeadH) {
      const fitMaxFont = Math.max(scale(42), Math.floor(maxHeadH / (headLayout.lines.length * 1.12)));
      ctx.save();
      headLayout = fitTextLines(ctx, input.slide.headlineText, {
        maxWidth: headerContentW,
        maxLines: maxHeadH >= scale(42) * 2.15 ? 2 : 1,
        maxFontSize: fitMaxFont,
        minFontSize: scale(42),
        fontWeight: 700,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: 1.08,
      });
      ctx.restore();
    }
    const photoZoneH = height - headerH - footerH;

    // Warm paper backdrop
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Framed color-graded room photo in middle zone
    const photoX = 44;
    const photoY = headerH + 14;
    const photoW = width - 88;
    const photoH = Math.max(240, photoZoneH - 28);

    const mediaDrawRect = drawColorGradedMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      photoX,
      photoY,
      photoW,
      photoH,
      {
        radius: 20,
        focalPoint,
        gradeConfig,
        palette,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Subtle hairline border around framed photo
    ctx.save();
    ctx.strokeStyle = palette.borderSubtle;
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, photoX, photoY, photoW, photoH, 20);
    ctx.restore();

    // Optional spec-chip frosted strip along bottom of the photo (showcases specPairs cleanly)
    const specPairs = (input.slide.specPairs ?? []).slice(0, 4);
    let swipeBottom = photoY + photoH - 22;
    if (specPairs.length > 0) {
      const chipLabelSize = scale(28);
      const chipValueSize = scale(38);
      const chipGap = 10;
      const chipBarH = Math.max(128, chipLabelSize + chipValueSize + chipGap + 54);
      const chipBarY = photoY + photoH - chipBarH - 18;
      const chipBarX = photoX + 20;
      const chipBarW = photoW - 40;
      swipeBottom = chipBarY - 28;

      ctx.save();
      ctx.fillStyle = "rgba(18, 21, 28, 0.78)";
      fillRoundedRect(ctx, chipBarX, chipBarY, chipBarW, chipBarH, 18);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 1.25;
      strokeRoundedRect(ctx, chipBarX, chipBarY, chipBarW, chipBarH, 18);

      const cellW = chipBarW / specPairs.length;
      const pairH = chipLabelSize + chipGap + chipValueSize;
      const labelY = chipBarY + Math.round((chipBarH - pairH) / 2);
      const valueY = labelY + chipLabelSize + chipGap;
      for (let i = 0; i < specPairs.length; i += 1) {
        const cx = chipBarX + cellW * i;
        if (i > 0) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
          ctx.fillRect(Math.round(cx), chipBarY + 20, 1.5, chipBarH - 40);
        }

        ctx.fillStyle = hexToRgba(palette.accent, 0.96);
        ctx.font = buildFontString(700, chipLabelSize, theme.monoFontFamily);
        drawFittedSingleLineText(ctx, specPairs[i].label.toUpperCase(), cx + cellW / 2, labelY, {
          align: "center",
          baseline: "top",
          maxWidth: cellW - 20,
          minFontSize: MIN_FONT_SIZE,
          centerVerticallyInSlot: true,
          bounds: makeBounds(cx + 8, labelY - 6, cx + cellW - 8, labelY + chipLabelSize + 6),
        });

        ctx.fillStyle = "#FFFFFF";
        ctx.font = buildFontString(800, chipValueSize, theme.bodyFontFamily);
        drawFittedSingleLineText(ctx, specPairs[i].value, cx + cellW / 2, valueY, {
          align: "center",
          baseline: "top",
          maxWidth: cellW - 20,
          minFontSize: MIN_FONT_SIZE,
          centerVerticallyInSlot: true,
          bounds: makeBounds(cx + 8, valueY - 6, cx + cellW - 8, chipBarY + chipBarH - 8),
        });
      }
      ctx.restore();
    }

    // Horizontal hairline divider at exact border y = headerH
    ctx.save();
    ctx.fillStyle = palette.borderSubtle;
    ctx.fillRect(0, headerH, width, 2);
    ctx.restore();

    // Top warm paper header: centered uppercase accent kicker + bold/serif display headline
    const kickerText = (
      input.slide.kickerText?.trim() || (isId ? "SPESIFIKASI UTAMA" : "KEY SPECIFICATIONS")
    ).toUpperCase();

    ctx.save();
    ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
    ctx.fillStyle = palette.accent;
    drawClampedText(ctx, kickerText, width / 2, kickerY, {
      align: "center",
      baseline: "top",
      maxWidth: headerContentW,
      bounds: makeBounds(headerPadX, kickerY - 4, width - headerPadX, kickerY + kickerFont + 10),
    });

    const centeredHeadY = headTop + Math.max(0, Math.round((maxHeadH - headLayout.totalHeight) / 2));
    ctx.font = headLayout.font;
    ctx.fillStyle = palette.ink;
    headLayout.lines.forEach((line, idx) => {
      drawClampedText(ctx, line, width / 2, centeredHeadY + idx * headLayout.lineHeight, {
        align: "center",
        baseline: "top",
        maxWidth: headerContentW,
        bounds: makeBounds(
          headerPadX,
          headTop - 4,
          width - headerPadX,
          Math.max(headTop + headLayout.totalHeight + 6, headerH - straddleHalfH - 8),
        ),
      });
    });
    ctx.restore();

    // Rounded Accent Badge Pill straddling the exact horizontal border (y = headerH - straddleHalfH)
    const straddleText = (
      input.slide.badgeText?.trim() ||
      input.propertySpec?.priceDisplay?.trim() ||
      (specPairs.length >= 2
        ? `${specPairs[0].label} ${specPairs[0].value} · ${specPairs[1].label} ${specPairs[1].value}`
        : isId
          ? "DETAIL PROPERTI"
          : "PROPERTY DETAILS")
    ).toUpperCase();
    const pillY = headerH - straddleHalfH;
    ctx.save();
    ctx.font = buildFontString(700, straddleFont, theme.bodyFontFamily);
    const pillW = Math.min(
      width - 120,
      Math.max(260, Math.ceil(ctx.measureText(straddleText).width) + 70),
    );
    const pillX = Math.round((width - pillW) / 2);

    // Outer paper halo ring so pill cleanly cuts across photo & paper border
    ctx.fillStyle = palette.paper;
    fillRoundedRect(ctx, pillX - 5, pillY - 5, pillW + 10, straddlePillH + 10, 999);
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, pillX, pillY, pillW, straddlePillH, 999);
    ctx.fillStyle = palette.accentText;
    drawClampedText(
      ctx,
      straddleText,
      pillX + pillW / 2,
      pillY + Math.round((straddlePillH - straddleFont) / 2),
      {
        align: "center",
        baseline: "top",
        maxWidth: pillW - 36,
        bounds: makeBounds(pillX + 12, pillY, pillX + pillW - 12, pillY + straddlePillH),
      },
    );
    ctx.restore();

    // Brand Contact Footer Bar
    if (showFooter) {
      drawBrandFooterBar(
        ctx,
        width,
        height - footerH,
        footerH,
        input.brandKit,
        palette,
        theme,
        input.locale,
        "editorial",
        textScale,
      );
    }

    const swipeHintBox = willShowSwipeHint
      ? drawSwipeHintPill(
          ctx,
          input.locale,
          palette,
          theme,
          width,
          height,
          photoX + photoW - 20,
          swipeBottom,
          "dark-glass",
          textScale,
        )
      : null;

    const watermarkBox = drawPaperWatermark(
      ctx,
      input.brandKit,
      palette,
      theme,
      input.logoImage,
      width,
      height,
      topBarY,
      { textScale },
    );
    const counterBox = drawCounterPill(ctx, input, palette, theme, width, height, topBarY, true);

    return {
      watermarkBox,
      counterBox,
      swipeHintBox,
      blockResult: {
        blockType: input.slide.blockType,
        cardBox: clampBox(
          { left: photoX, top: kickerY, right: photoX + photoW, bottom: photoY + photoH },
          width,
          height,
        ),
      },
      mediaDrawRect,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. COLOR-BLOCK INSET (52% solid blockColor left + 48% paper right)
  // ---------------------------------------------------------------------------
  if (layout === "color-block-inset") {
    const splitX = Math.round(width * 0.52);
    const footerH = showFooter ? (isTall ? 136 : 112) : 0;
    const bodyH = height - footerH;

    // Asymmetric 52% blockColor left + 48% crisp paper right
    ctx.save();
    ctx.fillStyle = palette.blockColor;
    ctx.fillRect(0, 0, splitX, bodyH);
    ctx.fillStyle = palette.paper;
    ctx.fillRect(splitX, 0, width - splitX, bodyH);
    ctx.restore();

    // Subtle concentric architectural line arcs on both halves
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, bodyH);
    ctx.clip();
    drawArchitecturalContours(ctx, width, bodyH, "rgba(255, 255, 255, 0.08)", 0, bodyH * 0.85);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, width - splitX, bodyH);
    ctx.clip();
    drawArchitecturalContours(ctx, width, bodyH, hexToRgba(palette.ink, 0.06), width, 160);
    ctx.restore();

    // Counter pill & Paper-side Agency Emblem
    const counterBox = drawCounterPill(
      ctx,
      input,
      palette,
      theme,
      width,
      height,
      topBarY,
      input.brandKit.watermarkPosition !== "top-right",
    );
    const emblemY =
      input.brandKit.watermarkPosition === "top-right" || !counterBox
        ? topBarY
        : topBarY + counterPillH + 16;
    const watermarkBox = drawPaperWatermark(
      ctx,
      input.brandKit,
      palette,
      theme,
      input.logoImage,
      width,
      height,
      emblemY,
      { forceAlign: "right", maxWidth: width - splitX - 76, textScale },
    );

    // Top-left crisp white bold headline on the solid blockColor half
    const leftPad = 52;
    const leftTextW = splitX - leftPad - 28;
    let leftCursorY =
      input.brandKit.watermarkPosition === "top-right" && counterBox
        ? topBarY + counterPillH + 20
        : topBarY + 12;

    if (input.slide.kickerText?.trim()) {
      const kickerFont = scale(29);
      ctx.save();
      ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
      ctx.fillStyle = palette.accent;
      drawClampedText(ctx, input.slide.kickerText.trim().toUpperCase(), leftPad, leftCursorY, {
        align: "left",
        baseline: "top",
        maxWidth: leftTextW,
        bounds: makeBounds(leftPad, leftCursorY - 4, splitX - 24, leftCursorY + kickerFont + 10),
      });
      ctx.restore();
      leftCursorY += kickerFont + 14;
    }

    const headLayout = fitTextLines(ctx, input.slide.headlineText, {
      maxWidth: leftTextW,
      maxLines: 3,
      maxFontSize: scale(isTall ? 84 : 72),
      minFontSize: scale(40),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.12,
    });
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = palette.blockText;
    headLayout.lines.forEach((line, idx) => {
      drawClampedText(ctx, line, leftPad, leftCursorY + idx * headLayout.lineHeight, {
        align: "left",
        baseline: "top",
        maxWidth: leftTextW,
        bounds: makeBounds(
          leftPad,
          leftCursorY - 4,
          splitX - 24,
          leftCursorY + headLayout.totalHeight + 12,
        ),
      });
    });
    ctx.restore();

    // Measure crisp porcelain highlight strip first so inset photo always clears it cleanly
    const insetX = 72;
    const insetW = width - 144;
    const infoItems =
      input.slide.listItems && input.slide.listItems.length > 0
        ? input.slide.listItems.slice(0, 3)
        : input.slide.subheadlineText?.trim()
          ? [input.slide.subheadlineText.trim()]
          : [];
    const joinedInfo = infoItems.join("  ·  ");
    ctx.save();
    const infoLayout =
      infoItems.length > 0
        ? fitTextLines(ctx, joinedInfo, {
            maxWidth: insetW - 56,
            maxLines: 2,
            maxFontSize: scale(32),
            minFontSize: scale(27),
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.24,
          })
        : null;
    ctx.restore();
    const desiredInfoH = infoLayout ? Math.max(92, infoLayout.totalHeight + 36) : 0;
    const bottomReserve = infoLayout ? desiredInfoH + 48 : 28;

    // Elevated white-rimmed rounded inset property photo spanning x = 72..width-72
    const minInsetY = Math.max(
      leftCursorY + headLayout.totalHeight + 28,
      (watermarkBox ? watermarkBox.bottom : topBarY + counterPillH) + 30,
    );
    const availForInset = Math.max(260, bodyH - minInsetY - bottomReserve);
    const desiredInsetH = isTall ? Math.round(height * 0.37) : Math.round(height * 0.42);
    const insetH = Math.min(desiredInsetH, availForInset);
    const maxInsetY = Math.max(minInsetY, bodyH - insetH - bottomReserve);
    const insetY = Math.max(minInsetY, Math.min(maxInsetY, Math.round((bodyH - bottomReserve + minInsetY - insetH) / 2)));

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = "#FFFFFF";
    fillRoundedRect(ctx, insetX - 10, insetY - 10, insetW + 20, insetH + 20, 28);
    ctx.restore();

    const mediaDrawRect = drawColorGradedMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      insetX,
      insetY,
      insetW,
      insetH,
      {
        radius: 20,
        focalPoint,
        gradeConfig,
        palette,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Crisp porcelain highlight strip beneath inset photo spanning across the 52/48 split
    const infoY = insetY + insetH + 24;
    const infoH = Math.min(156, Math.max(82, Math.min(desiredInfoH, bodyH - infoY - 18)));
    if (infoLayout && infoItems.length > 0 && infoH >= 76) {
      ctx.save();
      ctx.fillStyle = palette.paper;
      fillRoundedRect(ctx, insetX, infoY, insetW, infoH, 18);
      ctx.strokeStyle = palette.borderStrong;
      ctx.lineWidth = 1.5;
      strokeRoundedRect(ctx, insetX, infoY, insetW, infoH, 18);

      const textStartY = infoY + Math.max(10, Math.round((infoH - infoLayout.totalHeight) / 2));
      ctx.font = infoLayout.font;
      ctx.fillStyle = palette.ink;
      infoLayout.lines.forEach((line, idx) => {
        drawClampedText(ctx, line, insetX + insetW / 2, textStartY + idx * infoLayout.lineHeight, {
          align: "center",
          baseline: "top",
          maxWidth: insetW - 56,
          bounds: makeBounds(insetX + 20, infoY + 6, insetX + insetW - 20, infoY + infoH - 6),
        });
      });
      ctx.restore();
    }

    const swipeHintBox = willShowSwipeHint
      ? drawSwipeHintPill(
          ctx,
          input.locale,
          palette,
          theme,
          width,
          height,
          insetX + insetW - 22,
          insetY + insetH - 22,
          "solid-white",
          textScale,
        )
      : null;

    // Persistent Brand CTA Footer Bar
    if (showFooter) {
      drawBrandFooterBar(
        ctx,
        width,
        height - footerH,
        footerH,
        input.brandKit,
        palette,
        theme,
        input.locale,
        "cta-bar",
        textScale,
      );
    }

    return {
      watermarkBox,
      counterBox,
      swipeHintBox,
      blockResult: {
        blockType: input.slide.blockType,
        cardBox: clampBox(
          { left: insetX, top: leftCursorY, right: insetX + insetW, bottom: insetY + insetH },
          width,
          height,
        ),
      },
      mediaDrawRect,
    };
  }

  // ---------------------------------------------------------------------------
  // 5. POLAROID AMENITY GRID (Slide 4 — signature-room)
  // ---------------------------------------------------------------------------
  if (layout === "polaroid-amenity-grid") {
    let mediaDrawRect: CoverFitRect | null = null;

    // Atmospheric deep gradient + softly darkened hero photo backdrop
    ctx.save();
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, palette.atmosphericTop);
    bgGrad.addColorStop(0.55, "#101827");
    bgGrad.addColorStop(1, "#070B12");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    if (isDrawableMediaSource(input.mediaSource) && ctx.drawImage) {
      const dims = getSourceDimensions(
        input.mediaSource,
        input.mediaWidth ?? width,
        input.mediaHeight ?? height,
      );
      const cover = computeCoverFitRect(dims.width, dims.height, width, height, focalPoint);
      mediaDrawRect = cover;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
      ctx.filter = "blur(10px) brightness(0.58) saturate(1.05)";
      ctx.drawImage(
        input.mediaSource as CanvasImageSource,
        cover.drawX,
        cover.drawY,
        cover.drawWidth,
        cover.drawHeight,
      );
      ctx.filter = "none";
      ctx.restore();

      const veil = ctx.createLinearGradient(0, 0, 0, height);
      veil.addColorStop(0, hexToRgba(palette.atmosphericTop, 0.78));
      veil.addColorStop(0.5, "rgba(10, 14, 22, 0.68)");
      veil.addColorStop(1, "rgba(6, 9, 16, 0.88)");
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();

    // Centered display headline & subtitle at top
    const headPadX = 64;
    const headW = width - headPadX * 2;
    let cursorY = topBarY + counterPillH + 28;

    if (input.slide.kickerText?.trim()) {
      const kickerFont = scale(29);
      ctx.save();
      ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
      ctx.fillStyle = palette.accent;
      drawClampedText(ctx, input.slide.kickerText.trim().toUpperCase(), width / 2, cursorY, {
        align: "center",
        baseline: "top",
        maxWidth: headW,
        bounds: makeBounds(headPadX, cursorY - 4, width - headPadX, cursorY + kickerFont + 10),
      });
      ctx.restore();
      cursorY += kickerFont + 14;
    }

    const headLayout = fitTextLines(ctx, input.slide.headlineText, {
      maxWidth: headW,
      maxLines: 2,
      maxFontSize: scale(isTall ? 78 : 66),
      minFontSize: scale(38),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.12,
    });
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = "#FFFFFF";
    headLayout.lines.forEach((line, idx) => {
      drawClampedText(ctx, line, width / 2, cursorY + idx * headLayout.lineHeight, {
        align: "center",
        baseline: "top",
        maxWidth: headW,
        bounds: makeBounds(headPadX, cursorY - 4, width - headPadX, cursorY + headLayout.totalHeight + 12),
        shadow: { color: "rgba(0, 0, 0, 0.55)", blur: 14, offsetY: 3 },
      });
    });
    ctx.restore();
    cursorY += headLayout.totalHeight + 14;

    const subtitleText =
      input.slide.subheadlineText?.trim() ||
      input.slide.listItems?.[0]?.trim() ||
      (isId ? "Ruang terkurasi dengan pencahayaan alami" : "Curated spaces filled with natural light");
    const subLayout = fitTextLines(ctx, subtitleText, {
      maxWidth: headW,
      maxLines: 2,
      maxFontSize: scale(35),
      minFontSize: scale(27),
      fontWeight: 500,
      fontFamily: theme.bodyFontFamily,
      lineHeightRatio: 1.22,
    });
    ctx.save();
    ctx.font = subLayout.font;
    ctx.fillStyle = "rgba(241, 245, 249, 0.88)";
    subLayout.lines.forEach((line, idx) => {
      drawClampedText(ctx, line, width / 2, cursorY + idx * subLayout.lineHeight, {
        align: "center",
        baseline: "top",
        maxWidth: headW,
        bounds: makeBounds(headPadX, cursorY - 4, width - headPadX, cursorY + subLayout.totalHeight + 10),
      });
    });
    ctx.restore();
    cursorY += subLayout.totalHeight + 24;

    // Bottom swipe pill + optional highlight ribbon reserved before sizing polaroid row
    const swipeBottom = isVertical9x16 ? SAFE_BOUNDS.bottom - 10 : height - 42;
    const swipeHintBox = willShowSwipeHint
      ? drawSwipeHintPill(
          ctx,
          input.locale,
          palette,
          theme,
          width,
          height,
          width - 56,
          swipeBottom,
          "dark-glass",
          textScale,
        )
      : null;

    const sideMargin = 44;
    const rawListItems = (input.slide.listItems ?? [])
      .slice(0, 3)
      .map((item) => item.trim())
      .filter(Boolean);
    const hasListItems = rawListItems.length > 0;
    const captionPillFont = scale(30);
    const captionInnerMaxW = width - sideMargin * 2 - 52;
    const pillText = rawListItems.join(" · ");
    let captionLayout: FittedTextLayout | null = null;
    if (hasListItems) {
      ctx.save();
      const singleCaptionFit = fitSingleLineFontSize(
        ctx,
        pillText,
        captionInnerMaxW,
        captionPillFont,
        600,
        theme.bodyFontFamily,
        MIN_FONT_SIZE,
      );
      if (singleCaptionFit.width <= captionInnerMaxW) {
        captionLayout = {
          lines: [pillText],
          fontSize: singleCaptionFit.fontSize,
          font: singleCaptionFit.font,
          lineHeight: singleCaptionFit.fontSize,
          totalHeight: singleCaptionFit.fontSize,
          maxLineWidth: singleCaptionFit.width,
        };
      } else {
        captionLayout = fitTextLines(ctx, pillText, {
          maxWidth: captionInnerMaxW,
          maxLines: 2,
          maxFontSize: captionPillFont,
          minFontSize: MIN_FONT_SIZE,
          fontWeight: 600,
          fontFamily: theme.bodyFontFamily,
          lineHeightRatio: 1.18,
        });
      }
      ctx.restore();
    }
    const captionPillH = captionLayout
      ? Math.max(58, captionLayout.totalHeight + (captionLayout.lines.length > 1 ? 26 : 24))
      : Math.max(58, captionPillFont + 28);
    const swipeTop = swipeHintBox ? swipeHintBox.top : swipeBottom;
    const captionY = swipeTop - 22 - captionPillH;

    // 3 or 4 crisp white-bordered Polaroid/Gallery photo cards side-by-side with -14px / +14px stagger
    const secSources = input.secondaryMediaSources ?? [];
    const cardCount = secSources.length >= 4 ? 4 : 3;
    const defaultLabels = isId
      ? ["Ruang Utama", "Dapur", "Kamar", "Kolam"]
      : ["Living", "Kitchen", "Suite", "Pool"];

    const gap = cardCount === 4 ? 16 : 22;
    const cardW = Math.floor((width - sideMargin * 2 - gap * (cardCount - 1)) / cardCount);
    const rowMinTop = cursorY + 18;
    const canShowCaptionPill = hasListItems && captionY - 38 - rowMinTop >= 300;
    const rowMaxBottom = (canShowCaptionPill ? captionY - 26 : swipeTop - 26) - 14;
    const availCardH = Math.max(280, rowMaxBottom - rowMinTop);
    const desiredCardH = isTall ? (cardCount === 4 ? 640 : 690) : cardCount === 4 ? 510 : 545;
    const cardH = Math.min(desiredCardH, availCardH);
    const baseRowY = rowMinTop + Math.max(0, Math.round((rowMaxBottom - rowMinTop - cardH) / 2));
    const captionMaxFont = scale(31);
    const chinH = Math.max(96, Math.round(captionMaxFont * 2.55) + 24);
    const framePad = 12;

    for (let i = 0; i < cardCount; i += 1) {
      const sec = secSources[i];
      const staggerY = i % 2 === 0 ? -14 : 14;
      const cardX = sideMargin + i * (cardW + gap);
      const cardY = baseRowY + staggerY;

      // Crisp white Polaroid card with soft shadow
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#FFFFFF";
      fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 12);
      ctx.restore();

      const photoSlotX = cardX + framePad;
      const photoSlotY = cardY + framePad;
      const photoSlotW = cardW - framePad * 2;
      const photoSlotH = Math.max(120, cardH - framePad - chinH);

      const cardSource = sec?.source ?? input.mediaSource ?? null;
      const drawn = drawColorGradedMediaInRect(
        ctx,
        cardSource,
        sec?.width ?? input.mediaWidth ?? photoSlotW,
        sec?.height ?? input.mediaHeight ?? photoSlotH,
        photoSlotX,
        photoSlotY,
        photoSlotW,
        photoSlotH,
        {
          radius: 6,
          focalPoint: { x: 0.5, y: 0.5 },
          gradeConfig,
          palette,
          dominantHex: sec?.dominantHex ?? input.backdropDominantHex,
        },
      );
      if (!mediaDrawRect && drawn) {
        mediaDrawRect = drawn;
      }

      // Dark editorial label on the white Polaroid bottom margin (>= 26px!)
      const labelText =
        sec?.label?.trim() ||
        input.slide.listItems?.[i]?.trim() ||
        defaultLabels[i % defaultLabels.length];
      const labelLayout = fitTextLines(ctx, labelText, {
        maxWidth: cardW - 22,
        maxLines: 2,
        maxFontSize: captionMaxFont,
        minFontSize: MIN_FONT_SIZE,
        fontWeight: 700,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.15,
      });
      const labelStartY =
        cardY + cardH - chinH + Math.max(8, Math.round((chinH - labelLayout.totalHeight) / 2));

      ctx.save();
      ctx.font = labelLayout.font;
      ctx.fillStyle = "#1C1917";
      labelLayout.lines.forEach((line, lineIdx) => {
        drawClampedText(ctx, line, cardX + cardW / 2, labelStartY + lineIdx * labelLayout.lineHeight, {
          align: "center",
          baseline: "top",
          maxWidth: cardW - 22,
          bounds: makeBounds(cardX + 8, cardY + cardH - chinH + 2, cardX + cardW - 8, cardY + cardH - 4),
        });
      });
      ctx.restore();
    }

    // Bottom highlight ribbon if listItems present (wraps cleanly onto 2 balanced lines without squish)
    if (canShowCaptionPill && captionLayout && captionLayout.lines.length > 0) {
      const ribbonRadius = captionLayout.lines.length > 1 ? 28 : 999;
      const textStartY =
        captionY + Math.max(8, Math.round((captionPillH - captionLayout.totalHeight) / 2));
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      fillRoundedRect(ctx, sideMargin, captionY, width - sideMargin * 2, captionPillH, ribbonRadius);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
      ctx.lineWidth = 1.25;
      strokeRoundedRect(ctx, sideMargin, captionY, width - sideMargin * 2, captionPillH, ribbonRadius);
      ctx.font = captionLayout.font;
      ctx.fillStyle = "#FFFFFF";
      captionLayout.lines.forEach((line, idx) => {
        drawClampedText(
          ctx,
          line,
          width / 2,
          textStartY + idx * captionLayout.lineHeight,
          {
            align: "center",
            baseline: "top",
            maxWidth: captionInnerMaxW,
            bounds: makeBounds(
              sideMargin + 16,
              captionY + 4,
              width - sideMargin - 16,
              captionY + captionPillH - 4,
            ),
          },
        );
      });
      ctx.restore();
    }

    const watermarkBox =
      input.brandKit.watermarkPosition !== "none"
        ? renderWatermark(ctx, input.brandKit, input.lookId, input.logoImage, width, height)
        : null;
    const counterBox = drawCounterPill(ctx, input, palette, theme, width, height, topBarY, false);

    return {
      watermarkBox,
      counterBox,
      swipeHintBox,
      blockResult: {
        blockType: input.slide.blockType,
        cardBox: clampBox(
          {
            left: sideMargin,
            top: baseRowY - 14,
            right: width - sideMargin,
            bottom: baseRowY + cardH + 14,
          },
          width,
          height,
        ),
      },
      mediaDrawRect,
    };
  }

  // ---------------------------------------------------------------------------
  // 6. ANGLED BENTO CARD (Slide 5 — location-access default)
  // ---------------------------------------------------------------------------
  if (layout === "angled-bento-card") {
    const footerH = showFooter ? (isTall ? 136 : 112) : 0;
    const bodyH = height - footerH;

    // Crisp paper canvas + geometric architectural contour curves
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    drawArchitecturalContours(ctx, width, bodyH, hexToRgba(palette.accent, 0.14), 120, bodyH - 40);
    drawArchitecturalContours(ctx, width, bodyH, hexToRgba(palette.ink, 0.05), width - 40, 120);

    // Right column (x = 516..width-56): tilted accent backing card + crisp rounded inset room photo
    const photoX = 516;
    const photoW = width - 56 - photoX;
    const photoY = isTall
      ? Math.max(topBarY + counterPillH + 40, Math.round(height * 0.23))
      : Math.max(topBarY + counterPillH + 34, Math.round(height * 0.165));
    const maxPhotoBottom = willShowSwipeHint ? bodyH - swipePillH - 44 : bodyH - 36;
    const photoH = Math.min(
      isTall ? Math.round(height * 0.49) : Math.round(height * 0.6),
      Math.max(300, maxPhotoBottom - photoY),
    );

    // Tilted / offset rounded accent backing card behind photo
    ctx.save();
    const backCx = photoX + photoW / 2;
    const backCy = photoY + photoH / 2;
    ctx.translate(backCx, backCy);
    ctx.rotate(0.055);
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, -photoW / 2, -photoH / 2, photoW, photoH, 28);
    ctx.restore();

    // Soft elevated white frame + crisp rounded inset room photo
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.18)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#FFFFFF";
    fillRoundedRect(ctx, photoX - 6, photoY - 6, photoW + 12, photoH + 12, 30);
    ctx.restore();

    const mediaDrawRect = drawColorGradedMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? photoW,
      input.mediaHeight ?? photoH,
      photoX,
      photoY,
      photoW,
      photoH,
      {
        radius: 24,
        focalPoint,
        gradeConfig,
        palette,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Circular accent badge straddling the bottom-left corner of the inset photo
    const cornerBadgeFont = scale(29);
    const badgeR = Math.max(60, cornerBadgeFont + 34);
    const badgeCx = photoX + 24;
    const badgeCy = photoY + photoH - 22;
    const badgeLabel = extractShortCornerBadge(input.slide, input.propertySpec, isId);
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.beginPath();
    ctx.arc(badgeCx, badgeCy, badgeR + 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.accentText;
    ctx.font = buildFontString(800, cornerBadgeFont, theme.monoFontFamily);
    drawClampedText(ctx, badgeLabel, badgeCx, badgeCy - Math.round(cornerBadgeFont / 2), {
      align: "center",
      baseline: "top",
      maxWidth: badgeR * 1.68,
      bounds: makeBounds(
        badgeCx - badgeR + 6,
        badgeCy - badgeR + 6,
        badgeCx + badgeR - 6,
        badgeCy + badgeR - 6,
      ),
    });
    ctx.restore();

    // Left editorial column (x = 60..460): two-tone headline + crisp bulleted listItems
    const colX = 60;
    const colRight = Math.min(462, badgeCx - badgeR - 12);
    const colW = colRight - colX;
    const colTop = topBarY + counterPillH + 34;
    let cursorY = colTop;

    // Accent bar + uppercase kicker
    ctx.save();
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, colX, cursorY, 58, 7, 4);
    ctx.restore();
    cursorY += 20;

    if (input.slide.kickerText?.trim()) {
      const kickerFont = scale(29);
      ctx.save();
      ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
      ctx.fillStyle = palette.inkMuted;
      drawClampedText(ctx, input.slide.kickerText.trim().toUpperCase(), colX, cursorY, {
        align: "left",
        baseline: "top",
        maxWidth: colW,
        bounds: makeBounds(colX, cursorY - 4, colRight, cursorY + kickerFont + 10),
      });
      ctx.restore();
      cursorY += kickerFont + 16;
    }

    // Two-tone headline (first word/line in accent, rest in dark ink)
    const headLayout = fitTextLines(ctx, input.slide.headlineText, {
      maxWidth: colW,
      maxLines: 4,
      maxFontSize: scale(isTall ? 80 : 68),
      minFontSize: scale(38),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.12,
    });
    const twoTone = splitTwoToneLines(headLayout.lines);
    ctx.save();
    ctx.font = headLayout.font;
    if (headLayout.lines.length === 1 && twoTone.rest.length > 0) {
      const firstW = ctx.measureText(`${twoTone.accentFirst} `).width;
      if (firstW < colW - 44) {
        ctx.fillStyle = palette.accent;
        drawClampedText(ctx, twoTone.accentFirst, colX, cursorY, {
          align: "left",
          baseline: "top",
          maxWidth: colW,
          bounds: makeBounds(colX, cursorY - 4, colRight, cursorY + headLayout.lineHeight + 8),
        });
        ctx.fillStyle = palette.ink;
        drawClampedText(ctx, twoTone.rest[0], colX + firstW, cursorY, {
          align: "left",
          baseline: "top",
          maxWidth: Math.max(40, colW - firstW),
          bounds: makeBounds(colX, cursorY - 4, colRight, cursorY + headLayout.lineHeight + 8),
        });
      } else {
        ctx.fillStyle = palette.accent;
        drawClampedText(ctx, headLayout.lines[0], colX, cursorY, {
          align: "left",
          baseline: "top",
          maxWidth: colW,
          bounds: makeBounds(colX, cursorY - 4, colRight, cursorY + headLayout.lineHeight + 8),
        });
      }
      cursorY += headLayout.lineHeight + 16;
    } else {
      headLayout.lines.forEach((line, idx) => {
        ctx.fillStyle = idx === 0 ? palette.accent : palette.ink;
        drawClampedText(ctx, line, colX, cursorY + idx * headLayout.lineHeight, {
          align: "left",
          baseline: "top",
          maxWidth: colW,
          bounds: makeBounds(colX, cursorY - 4, colRight, cursorY + headLayout.totalHeight + 12),
        });
      });
      cursorY += headLayout.totalHeight + 18;
    }
    ctx.restore();

    if (input.slide.subheadlineText?.trim()) {
      const subLayout = fitTextLines(ctx, input.slide.subheadlineText.trim(), {
        maxWidth: colW,
        maxLines: 2,
        maxFontSize: scale(35),
        minFontSize: scale(27),
        fontWeight: 500,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.24,
      });
      ctx.save();
      ctx.font = subLayout.font;
      ctx.fillStyle = palette.inkMuted;
      subLayout.lines.forEach((line, idx) => {
        drawClampedText(ctx, line, colX, cursorY + idx * subLayout.lineHeight, {
          align: "left",
          baseline: "top",
          maxWidth: colW,
          bounds: makeBounds(colX, cursorY - 4, colRight, cursorY + subLayout.totalHeight + 10),
        });
      });
      ctx.restore();
      cursorY += subLayout.totalHeight + 24;
    }

    // Crisp bulleted listItems / highlights
    const bullets = (
      input.slide.listItems && input.slide.listItems.length > 0
        ? input.slide.listItems
        : input.propertySpec?.highlights ?? []
    ).slice(0, 4);

    const maxBulletBottom = bodyH - 32;
    for (const item of bullets) {
      if (cursorY + scale(27) + 8 > maxBulletBottom) break;
      const itemLayout = fitTextLines(ctx, item, {
        maxWidth: colW - 32,
        maxLines: 2,
        maxFontSize: scale(32),
        minFontSize: scale(27),
        fontWeight: 600,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.22,
      });
      if (cursorY + itemLayout.totalHeight > maxBulletBottom) break;

      ctx.save();
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(colX + 9, cursorY + Math.round(itemLayout.fontSize * 0.52), 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = itemLayout.font;
      ctx.fillStyle = palette.ink;
      itemLayout.lines.forEach((line, lineIdx) => {
        drawClampedText(ctx, line, colX + 28, cursorY + lineIdx * itemLayout.lineHeight, {
          align: "left",
          baseline: "top",
          maxWidth: colW - 30,
          bounds: makeBounds(colX + 24, cursorY - 4, colRight, maxBulletBottom),
        });
      });
      ctx.restore();
      cursorY += itemLayout.totalHeight + 16;
    }

    const swipeHintBox = willShowSwipeHint
      ? drawSwipeHintPill(
          ctx,
          input.locale,
          palette,
          theme,
          width,
          height,
          width - 56,
          bodyH - 22,
          "ink-solid",
          textScale,
        )
      : null;

    if (showFooter) {
      drawBrandFooterBar(
        ctx,
        width,
        height - footerH,
        footerH,
        input.brandKit,
        palette,
        theme,
        input.locale,
        "editorial",
        textScale,
      );
    }

    const watermarkBox = drawPaperWatermark(
      ctx,
      input.brandKit,
      palette,
      theme,
      input.logoImage,
      width,
      height,
      topBarY,
      { textScale },
    );
    const counterBox = drawCounterPill(ctx, input, palette, theme, width, height, topBarY, true);

    return {
      watermarkBox,
      counterBox,
      swipeHintBox,
      blockResult: {
        blockType: input.slide.blockType,
        cardBox: clampBox(
          { left: colX, top: colTop, right: photoX + photoW, bottom: Math.max(cursorY, photoY + photoH) },
          width,
          height,
        ),
      },
      mediaDrawRect,
    };
  }

  // ---------------------------------------------------------------------------
  // 7. BLUEPRINT KPR SHEET (Slide 6 — floorplan-kpr)
  // ---------------------------------------------------------------------------
  if (layout === "blueprint-kpr-sheet") {
    const footerH = showFooter ? (isTall ? 128 : 104) : 0;
    const sheetPadX = 64;
    const sheetContentW = width - sheetPadX * 2;
    const kickerFont = scale(29);
    const badgeFont = scale(30);
    const kickerLabel = (
      input.slide.kickerText?.trim() || (isId ? "HARGA & SIMULASI KPR" : "PRICE & FINANCING")
    ).toUpperCase();
    const badgeText = input.slide.badgeText?.trim() || input.propertySpec?.certificate?.trim() || "";
    ctx.save();
    ctx.font = buildFontString(700, Math.max(MIN_FONT_SIZE, kickerFont - 2), theme.monoFontFamily);
    const kickerMinReserve = Math.min(350, Math.ceil(ctx.measureText(kickerLabel).width) + 12);
    const maxBadgePillW = Math.max(460, Math.min(580, sheetContentW - kickerMinReserve - 20));
    let badgeLayout: FittedTextLayout | null = null;
    if (badgeText) {
      const badgeInnerMaxW = maxBadgePillW - 44;
      const singleBadgeFit = fitSingleLineFontSize(
        ctx,
        badgeText,
        badgeInnerMaxW,
        badgeFont,
        700,
        theme.bodyFontFamily,
        Math.max(MIN_FONT_SIZE, Math.round(badgeFont * 0.84)),
      );
      if (singleBadgeFit.width <= badgeInnerMaxW) {
        badgeLayout = {
          lines: [badgeText],
          fontSize: singleBadgeFit.fontSize,
          font: singleBadgeFit.font,
          lineHeight: singleBadgeFit.fontSize,
          totalHeight: singleBadgeFit.fontSize,
          maxLineWidth: singleBadgeFit.width,
        };
      } else {
        badgeLayout = fitTextLines(ctx, badgeText, {
          maxWidth: badgeInnerMaxW,
          maxLines: 2,
          maxFontSize: badgeFont,
          minFontSize: MIN_FONT_SIZE,
          fontWeight: 700,
          fontFamily: theme.bodyFontFamily,
          lineHeightRatio: 1.14,
        });
      }
    }
    ctx.restore();
    const badgePillH = badgeLayout
      ? Math.max(52, badgeLayout.totalHeight + (badgeLayout.lines.length > 1 ? 22 : 24))
      : Math.max(52, badgeFont + 24);
    const row1H = Math.max(badgePillH, kickerFont + 12) + 14;
    const swipeReserve = willShowSwipeHint ? swipePillH + 38 : 26;

    const kprText =
      input.slide.subheadlineText?.trim() ||
      input.propertySpec?.installmentDisplay?.trim() ||
      (isId ? "Konsultasi Simulasi KPR Tersedia" : "Flexible Financing Options Available");

    ctx.save();
    const priceLayout = fitTextLines(ctx, input.slide.headlineText, {
      maxWidth: sheetContentW,
      maxLines: 2,
      maxFontSize: scale(isTall ? 98 : 86),
      minFontSize: scale(46),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.08,
    });
    let kprLayout = fitTextLines(ctx, kprText, {
      maxWidth: sheetContentW - 56,
      maxLines: 2,
      maxFontSize: scale(isTall ? 48 : 44),
      minFontSize: scale(31),
      fontWeight: 800,
      fontFamily: theme.bodyFontFamily,
      lineHeightRatio: 1.18,
    });
    ctx.restore();

    let kprPillH = Math.max(80, kprLayout.totalHeight + 32);
    const neededSheetH = 28 + row1H + 18 + priceLayout.totalHeight + 18 + kprPillH + swipeReserve;
    const minSheetH = Math.round(height * (isTall ? 0.24 : 0.29));
    const maxSheetH = Math.round(height * 0.48);
    const sheetBottom = height - footerH;
    const sheetH = Math.min(maxSheetH, Math.max(minSheetH, neededSheetH));
    const sheetTop = sheetBottom - sheetH;
    const topZoneH = sheetTop + 24;
    const useFrostedContain =
      input.slide.fitMode === "frosted-contain" || Boolean(input.isFloorplan);

    // Top soft warm gallery mat + subtle blueprint grid
    ctx.save();
    ctx.fillStyle = palette.paperAlt;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = hexToRgba(palette.ink, 0.045);
    ctx.lineWidth = 1;
    for (let gx = 48; gx < width; gx += 72) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, topZoneH);
      ctx.stroke();
    }
    for (let gy = 48; gy < topZoneH; gy += 72) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
      ctx.stroke();
    }
    ctx.restore();

    const frameX = 56;
    const frameW = width - 112;
    const frameTop = topBarY + counterPillH + 20;
    const frameH = Math.max(240, sheetTop - 24 - frameTop);

    let mediaDrawRect: CoverFitRect | null = null;
    if (useFrostedContain) {
      // Soft warm matted frame with blurred ambient depth + uncropped computeContainFitRect floorplan
      ctx.save();
      ctx.fillStyle = "#FFFFFF";
      fillRoundedRect(ctx, frameX, frameTop, frameW, frameH, 22);
      ctx.strokeStyle = palette.borderStrong;
      ctx.lineWidth = 1.5;
      strokeRoundedRect(ctx, frameX, frameTop, frameW, frameH, 22);
      ctx.restore();

      if (isDrawableMediaSource(input.mediaSource) && ctx.drawImage) {
        const dims = getSourceDimensions(
          input.mediaSource,
          input.mediaWidth ?? frameW,
          input.mediaHeight ?? frameH,
        );
        const cover = computeCoverFitRect(dims.width, dims.height, frameW, frameH, focalPoint);
        const localContain = computeContainFitRect(dims.width, dims.height, frameW, frameH, 24, 24, 24);
        mediaDrawRect = {
          drawX: frameX + localContain.drawX,
          drawY: frameTop + localContain.drawY,
          drawWidth: localContain.drawWidth,
          drawHeight: localContain.drawHeight,
        };

        // Blurred ambient fill inside gallery mat
        ctx.save();
        drawRoundedRectPath(ctx, frameX, frameTop, frameW, frameH, 22);
        ctx.clip();
        ctx.filter = "blur(22px) saturate(1.06)";
        ctx.drawImage(
          input.mediaSource as CanvasImageSource,
          frameX + cover.drawX,
          frameTop + cover.drawY,
          cover.drawWidth,
          cover.drawHeight,
        );
        ctx.filter = "none";
        ctx.fillStyle = hexToRgba(palette.paper, 0.72);
        ctx.fillRect(frameX, frameTop, frameW, frameH);
        ctx.restore();

        // Crisp uncropped floorplan frame
        ctx.save();
        drawRoundedRectPath(
          ctx,
          mediaDrawRect.drawX,
          mediaDrawRect.drawY,
          mediaDrawRect.drawWidth,
          mediaDrawRect.drawHeight,
          12,
        );
        ctx.clip();
        if (gradeConfig.cssFilter !== "none") {
          ctx.filter = gradeConfig.cssFilter;
        }
        ctx.drawImage(
          input.mediaSource as CanvasImageSource,
          mediaDrawRect.drawX,
          mediaDrawRect.drawY,
          mediaDrawRect.drawWidth,
          mediaDrawRect.drawHeight,
        );
        if (gradeConfig.cssFilter !== "none") {
          ctx.filter = "none";
        }
        if (gradeConfig.tintRgba) {
          ctx.fillStyle = gradeConfig.tintRgba;
          ctx.fillRect(
            mediaDrawRect.drawX,
            mediaDrawRect.drawY,
            mediaDrawRect.drawWidth,
            mediaDrawRect.drawHeight,
          );
        }
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = palette.borderSubtle;
        ctx.lineWidth = 1.5;
        strokeRoundedRect(
          ctx,
          mediaDrawRect.drawX,
          mediaDrawRect.drawY,
          mediaDrawRect.drawWidth,
          mediaDrawRect.drawHeight,
          12,
        );
        ctx.restore();
      } else {
        drawArchitecturalPlaceholder(
          ctx,
          frameX + 16,
          frameTop + 16,
          frameW - 32,
          frameH - 32,
          palette,
          input.backdropDominantHex,
        );
      }
    } else {
      ctx.save();
      ctx.fillStyle = "#FFFFFF";
      fillRoundedRect(ctx, frameX - 6, frameTop - 6, frameW + 12, frameH + 12, 26);
      ctx.restore();

      mediaDrawRect = drawColorGradedMediaInRect(
        ctx,
        input.mediaSource,
        input.mediaWidth ?? frameW,
        input.mediaHeight ?? frameH,
        frameX,
        frameTop,
        frameW,
        frameH,
        {
          radius: 20,
          focalPoint,
          gradeConfig,
          palette,
          dominantHex: input.backdropDominantHex,
        },
      );
    }

    // Bottom 42% Porcelain Investment & KPR Sheet Card
    ctx.save();
    ctx.shadowColor = "rgba(15, 23, 42, 0.14)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = -6;
    ctx.fillStyle = palette.paper;
    fillRoundedRect(ctx, 0, sheetTop, width, sheetH, [32, 32, 0, 0]);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = palette.borderSubtle;
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, 0, sheetTop, width, sheetH, [32, 32, 0, 0]);
    ctx.restore();

    let cursorY = sheetTop + 28;

    // Row 1: Kicker left + auto-wrapped badgeText (SHM / Promo) pill right
    let kickerMaxW = sheetContentW;
    if (badgeText && badgeLayout && badgeLayout.lines.length > 0) {
      ctx.save();
      const pillW = Math.min(maxBadgePillW, Math.max(132, Math.ceil(badgeLayout.maxLineWidth) + 44));
      const pillX = width - sheetPadX - pillW;
      const pillY = cursorY;
      const pillRadius = badgeLayout.lines.length > 1 ? 22 : 999;
      kickerMaxW = Math.max(180, pillX - sheetPadX - 18);

      ctx.fillStyle = palette.paperAlt;
      fillRoundedRect(ctx, pillX, pillY, pillW, badgePillH, pillRadius);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 1.5;
      strokeRoundedRect(ctx, pillX, pillY, pillW, badgePillH, pillRadius);

      ctx.fillStyle = palette.ink;
      ctx.font = badgeLayout.font;
      const badgeStartY = pillY + Math.max(6, Math.round((badgePillH - badgeLayout.totalHeight) / 2));
      badgeLayout.lines.forEach((line, idx) => {
        drawClampedText(
          ctx,
          line,
          pillX + pillW / 2,
          badgeStartY + idx * badgeLayout.lineHeight,
          {
            align: "center",
            baseline: "top",
            maxWidth: pillW - 28,
            bounds: makeBounds(pillX + 10, pillY + 2, pillX + pillW - 10, pillY + badgePillH - 2),
          },
        );
      });
      ctx.restore();
    }

    const kickerDrawY = cursorY + Math.round((badgePillH - kickerFont) / 2);
    ctx.save();
    ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
    ctx.fillStyle = palette.accent;
    drawFittedSingleLineText(ctx, kickerLabel, sheetPadX, kickerDrawY, {
      align: "left",
      baseline: "top",
      maxWidth: kickerMaxW,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(sheetPadX, kickerDrawY - 4, sheetPadX + kickerMaxW, kickerDrawY + kickerFont + 10),
    });
    ctx.restore();

    cursorY += row1H;
    ctx.save();
    ctx.fillStyle = palette.borderSubtle;
    ctx.fillRect(sheetPadX, cursorY, sheetContentW, 1.5);
    ctx.restore();
    cursorY += 18;

    // Large Cash Price (headlineText)
    ctx.save();
    ctx.font = priceLayout.font;
    ctx.fillStyle = palette.ink;
    priceLayout.lines.forEach((line, idx) => {
      drawClampedText(ctx, line, sheetPadX, cursorY + idx * priceLayout.lineHeight, {
        align: "left",
        baseline: "top",
        maxWidth: sheetContentW,
        bounds: makeBounds(
          sheetPadX,
          cursorY - 4,
          width - sheetPadX,
          cursorY + priceLayout.totalHeight + 12,
        ),
      });
    });
    ctx.restore();
    cursorY += priceLayout.totalHeight + 18;

    // Highlighted Accent KPR / Monthly Installment Stat Pill (subheadlineText)
    const availKprH = sheetBottom - swipeReserve - cursorY;
    if (kprPillH > availKprH && availKprH >= 64) {
      ctx.save();
      kprLayout = fitTextLines(ctx, kprText, {
        maxWidth: sheetContentW - 56,
        maxLines: 1,
        maxFontSize: scale(38),
        minFontSize: scale(27),
        fontWeight: 800,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.15,
      });
      ctx.restore();
      kprPillH = Math.min(availKprH, Math.max(64, kprLayout.totalHeight + 24));
    }

    const maxKprY = sheetBottom - swipeReserve - kprPillH;
    const kprY = Math.max(cursorY - 4, Math.min(cursorY, maxKprY));
    ctx.save();
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, sheetPadX, kprY, sheetContentW, kprPillH, 18);
    ctx.fillStyle = palette.accentText;
    ctx.font = kprLayout.font;
    const kprTextStartY = kprY + Math.max(8, Math.round((kprPillH - kprLayout.totalHeight) / 2));
    kprLayout.lines.forEach((line, idx) => {
      drawClampedText(
        ctx,
        line,
        sheetPadX + 28,
        kprTextStartY + idx * kprLayout.lineHeight,
        {
          align: "left",
          baseline: "top",
          maxWidth: sheetContentW - 56,
          bounds: makeBounds(
            sheetPadX + 16,
            kprY + 4,
            width - sheetPadX - 16,
            kprY + kprPillH - 4,
          ),
        },
      );
    });
    ctx.restore();

    const swipeHintBox = willShowSwipeHint
      ? drawSwipeHintPill(
          ctx,
          input.locale,
          palette,
          theme,
          width,
          height,
          width - sheetPadX,
          sheetBottom - 20,
          "ink-solid",
          textScale,
        )
      : null;

    if (showFooter) {
      drawBrandFooterBar(
        ctx,
        width,
        height - footerH,
        footerH,
        input.brandKit,
        palette,
        theme,
        input.locale,
        "editorial",
        textScale,
      );
    }

    const watermarkBox = drawPaperWatermark(
      ctx,
      input.brandKit,
      palette,
      theme,
      input.logoImage,
      width,
      height,
      topBarY,
      { textScale },
    );
    const counterBox = drawCounterPill(ctx, input, palette, theme, width, height, topBarY, true);

    return {
      watermarkBox,
      counterBox,
      swipeHintBox,
      blockResult: {
        blockType: input.slide.blockType,
        cardBox: clampBox(
          { left: 0, top: sheetTop, right: width, bottom: sheetBottom },
          width,
          height,
        ),
      },
      mediaDrawRect,
    };
  }

  // ---------------------------------------------------------------------------
  // 8. ADVISOR SPLIT CTA (Final Slide — cta-card, omits Swipe → pill cleanly)
  // ---------------------------------------------------------------------------
  ctx.save();
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  drawArchitecturalContours(ctx, width, height, hexToRgba(palette.accent, 0.12), width * 0.88, height * 0.12);

  // Subtle editorial border frame
  const outerPad = 32;
  const frameTopY = isVertical9x16 ? SAFE_BOUNDS.top - 16 : outerPad;
  const frameBotY = isVertical9x16 ? SAFE_BOUNDS.bottom + 16 : height - outerPad;
  ctx.save();
  ctx.strokeStyle = palette.borderSubtle;
  ctx.lineWidth = 1.5;
  strokeRoundedRect(ctx, outerPad, frameTopY, width - outerPad * 2, frameBotY - frameTopY, 28);
  ctx.restore();

  // Left 54% Editorial Column
  const leftX = 64;
  const leftColRight = Math.round(width * 0.54) - 18;
  const leftW = leftColRight - leftX;
  let leftY = isVertical9x16
    ? Math.max(SAFE_BOUNDS.top + 92, topBarY + counterPillH + 24)
    : Math.max(132, topBarY + counterPillH + 26);

  if (input.slide.kickerText?.trim()) {
    const kickerFont = scale(29);
    ctx.save();
    ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
    ctx.fillStyle = palette.inkMuted;
    drawClampedText(ctx, input.slide.kickerText.trim().toUpperCase(), leftX, leftY, {
      align: "left",
      baseline: "top",
      maxWidth: leftW,
      bounds: makeBounds(leftX, leftY - 4, leftColRight, leftY + kickerFont + 10),
    });
    ctx.restore();
    leftY += kickerFont + 16;
  }

  // Bold Accent Headline
  const ctaHeadLayout = fitTextLines(ctx, input.slide.headlineText, {
    maxWidth: leftW,
    maxLines: 3,
    maxFontSize: scale(isTall ? 84 : 72),
    minFontSize: scale(40),
    fontWeight: 800,
    fontFamily: theme.headingFontFamily,
    lineHeightRatio: 1.1,
  });
  ctx.save();
  ctx.font = ctaHeadLayout.font;
  ctx.fillStyle = palette.accent;
  ctaHeadLayout.lines.forEach((line, idx) => {
    drawClampedText(ctx, line, leftX, leftY + idx * ctaHeadLayout.lineHeight, {
      align: "left",
      baseline: "top",
      maxWidth: leftW,
      bounds: makeBounds(leftX, leftY - 4, leftColRight, leftY + ctaHeadLayout.totalHeight + 12),
    });
  });
  ctx.restore();
  leftY += ctaHeadLayout.totalHeight + 16;

  // Italic Subcopy
  const subcopyText =
    input.slide.subheadlineText?.trim() ||
    [input.brandKit.agentName, input.brandKit.agentRole].filter(Boolean).join(" — ") ||
    (isId ? "Konsultasi & survei lokasi privat" : "Schedule your private viewing");
  const subcopyLayout = fitTextLines(ctx, subcopyText, {
    maxWidth: leftW,
    maxLines: 2,
    maxFontSize: scale(35),
    minFontSize: scale(27),
    fontWeight: "italic 500",
    fontFamily: theme.headingFontFamily,
    lineHeightRatio: 1.24,
  });
  ctx.save();
  ctx.font = subcopyLayout.font;
  ctx.fillStyle = palette.inkMuted;
  subcopyLayout.lines.forEach((line, idx) => {
    drawClampedText(ctx, line, leftX, leftY + idx * subcopyLayout.lineHeight, {
      align: "left",
      baseline: "top",
      maxWidth: leftW,
      bounds: makeBounds(leftX, leftY - 4, leftColRight, leftY + subcopyLayout.totalHeight + 10),
    });
  });
  ctx.restore();
  leftY += subcopyLayout.totalHeight + 26;

  // 3 Stacked Rounded Accent Contact Pills (WhatsApp, Agency Name, Location) with crisp >= 26px text
  const whatsappPhone =
    input.brandKit.agentWhatsapp?.trim() ||
    input.propertySpec?.agentPhoneWhatsapp?.trim() ||
    input.slide.badgeText?.trim() ||
    "";
  const agencyLabel = input.brandKit.agencyName?.trim() || input.brandKit.name?.trim() || "Property Studio";
  const locationLabel =
    input.propertySpec?.location?.trim() ||
    input.brandKit.agentRole?.trim() ||
    (isId ? "Private Viewing Tersedia" : "Private Viewing Available");

  const contactPills = [
    whatsappPhone || (isId ? "Hubungi via WhatsApp" : "Chat on WhatsApp"),
    agencyLabel,
    locationLabel,
  ];
  const pillFill = relativeLuminance(palette.accent) <= 0.44 ? palette.accent : palette.blockColor;
  const contactPillFont = scale(31);
  const pillH = Math.max(62, contactPillFont + 32);
  const pillGap = 14;

  for (const label of contactPills) {
    ctx.save();
    ctx.fillStyle = pillFill;
    fillRoundedRect(ctx, leftX, leftY, leftW, pillH, 999);
    ctx.fillStyle = getContrastTextColor(pillFill);
    ctx.font = buildFontString(700, contactPillFont, theme.bodyFontFamily);
    drawFittedSingleLineText(
      ctx,
      label,
      leftX + 28,
      leftY + Math.round((pillH - contactPillFont) / 2),
      {
        align: "left",
        baseline: "top",
        maxWidth: leftW - 56,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(leftX + 16, leftY + 4, leftColRight - 16, leftY + pillH - 4),
      },
    );
    ctx.restore();
    leftY += pillH + pillGap;
  }

  // Scannable WhatsApp QR Code when WhatsApp number present and enabled in brandKit
  let qrUrl: string | undefined;
  if (whatsappPhone && input.brandKit.showWhatsappQr !== false) {
    const qrTop = leftY + 18;
    const availQrH = frameBotY - 32 - qrTop;
    const qrSize = Math.min(isTall ? 248 : 224, Math.max(132, availQrH));
    const prefill =
      input.whatsappPrefillText ??
      (input.propertySpec?.title
        ? isId
          ? `Halo ${input.brandKit.agentName || ""}, saya tertarik dengan ${input.propertySpec.title}`
          : `Hi ${input.brandKit.agentName || ""}, I'm interested in ${input.propertySpec.title}`
        : undefined);
    const matrix = generateWhatsappQrMatrix(whatsappPhone, prefill);
    qrUrl = matrix.url;

    ctx.save();
    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, leftX - 2, qrTop - 2, qrSize + 4, qrSize + 4, 20);
    ctx.restore();

    drawQrCode(ctx, matrix, {
      x: leftX,
      y: qrTop,
      size: qrSize,
      foreground: relativeLuminance(palette.ink) < 0.35 ? palette.ink : "#18181B",
      background: "#FFFFFF",
      cardRadius: 18,
    });

    const qrNoteX = leftX + qrSize + 22;
    const qrNoteW = Math.max(80, leftColRight - qrNoteX);
    if (qrNoteW >= 110) {
      const scanTitle = "Scan QR";
      const scanSub = isId ? "Chat Langsung WhatsApp" : "Instant WhatsApp Chat";
      const scanTitleFont = scale(34);
      const scanTitleY = qrTop + 20;
      ctx.save();
      ctx.font = buildFontString(800, scanTitleFont, theme.bodyFontFamily);
      ctx.fillStyle = palette.ink;
      drawClampedText(ctx, scanTitle, qrNoteX, scanTitleY, {
        align: "left",
        baseline: "top",
        maxWidth: qrNoteW,
        bounds: makeBounds(qrNoteX, qrTop, leftColRight, scanTitleY + scanTitleFont + 10),
      });

      const scanSubY = scanTitleY + scanTitleFont + 10;
      const scanLayout = fitTextLines(ctx, scanSub, {
        maxWidth: qrNoteW,
        maxLines: 3,
        maxFontSize: scale(29),
        minFontSize: MIN_FONT_SIZE,
        fontWeight: 500,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.22,
      });
      ctx.font = scanLayout.font;
      ctx.fillStyle = palette.inkMuted;
      scanLayout.lines.forEach((line, idx) => {
        const lineY = scanSubY + idx * scanLayout.lineHeight;
        if (lineY + scanLayout.fontSize <= qrTop + qrSize + 4) {
          drawClampedText(ctx, line, qrNoteX, lineY, {
            align: "left",
            baseline: "top",
            maxWidth: qrNoteW,
            bounds: makeBounds(qrNoteX, scanSubY - 4, leftColRight, Math.max(scanSubY + scanLayout.fontSize + 4, qrTop + qrSize + 4)),
          });
        }
      });
      ctx.restore();
    }
  }

  // Right 46% Tall Arched-Top Portrait Frame + Agency Logo Emblem
  const rightX = Math.round(width * 0.54) + 12;
  const rightW = width - 64 - rightX;
  const advisorNameFont = scale(38);
  const advisorRoleFont = scale(31);
  const logoSize = Math.max(54, scale(30) + 26);
  const archTop = isVertical9x16
    ? Math.max(SAFE_BOUNDS.top + 108, topBarY + counterPillH + 30)
    : Math.max(144, topBarY + counterPillH + 34);
  const emblemAreaH = logoSize + 14 + advisorNameFont + 10 + advisorRoleFont + 18;
  const archBottom = frameBotY - emblemAreaH - 20;
  const archH = Math.max(360, archBottom - archTop);
  const archTopRadius = Math.round(rightW / 2);
  const archRadii: [number, number, number, number] = [archTopRadius, archTopRadius, 24, 24];

  // Outer offset decorative hairline arch
  ctx.save();
  ctx.strokeStyle = hexToRgba(palette.accent, 0.45);
  ctx.lineWidth = 2;
  strokeRoundedRect(ctx, rightX - 10, archTop - 10, rightW + 20, archH + 20, [
    archTopRadius + 10,
    archTopRadius + 10,
    30,
    30,
  ]);
  ctx.restore();

  const portraitSource = input.agentPhotoImage ?? input.mediaSource ?? null;
  const mediaDrawRect = drawColorGradedMediaInRect(
    ctx,
    portraitSource,
    input.mediaWidth ?? rightW,
    input.mediaHeight ?? archH,
    rightX,
    archTop,
    rightW,
    archH,
    {
      radius: archRadii,
      focalPoint,
      gradeConfig,
      palette,
      dominantHex: input.backdropDominantHex,
    },
  );

  // Crisp border on arched portrait frame
  ctx.save();
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 4;
  strokeRoundedRect(ctx, rightX, archTop, rightW, archH, archRadii);
  ctx.restore();

  // Agency Logo Emblem + Advisor Name cleanly below the arch
  const emblemTop = archBottom + 18;
  const advisorName = input.brandKit.agentName?.trim() || agencyLabel;
  const advisorRole = input.brandKit.agentRole?.trim() || agencyLabel;
  const emblemCenterX = rightX + rightW / 2;

  ctx.save();
  const logoX = Math.round(emblemCenterX - logoSize / 2);
  const logoY = emblemTop;
  if (isDrawableMediaSource(input.logoImage) && ctx.drawImage) {
    ctx.save();
    drawRoundedRectPath(ctx, logoX, logoY, logoSize, logoSize, 14);
    ctx.clip();
    ctx.drawImage(input.logoImage as CanvasImageSource, logoX, logoY, logoSize, logoSize);
    ctx.restore();
  } else {
    const initialsFont = scale(29);
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 14);
    const initials =
      agencyLabel
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0] ?? "")
        .join("")
        .toUpperCase() || "PR";
    ctx.fillStyle = palette.accentText;
    ctx.font = buildFontString(800, initialsFont, theme.headingFontFamily);
    drawClampedText(
      ctx,
      initials,
      logoX + logoSize / 2,
      logoY + Math.round((logoSize - initialsFont) / 2),
      {
        align: "center",
        baseline: "top",
        maxWidth: logoSize - 8,
        bounds: makeBounds(logoX, logoY, logoX + logoSize, logoY + logoSize),
      },
    );
  }

  const advisorNameY = logoY + logoSize + 14;
  ctx.fillStyle = palette.ink;
  ctx.font = buildFontString(800, advisorNameFont, theme.bodyFontFamily);
  drawFittedSingleLineText(ctx, advisorName, emblemCenterX, advisorNameY, {
    align: "center",
    baseline: "top",
    maxWidth: rightW,
    minFontSize: MIN_FONT_SIZE,
    centerVerticallyInSlot: true,
    bounds: makeBounds(
      rightX,
      advisorNameY - 4,
      rightX + rightW,
      advisorNameY + advisorNameFont + 6,
    ),
  });

  const advisorRoleY = advisorNameY + advisorNameFont + 10;
  ctx.fillStyle = palette.inkMuted;
  ctx.font = buildFontString(500, advisorRoleFont, theme.bodyFontFamily);
  drawFittedSingleLineText(ctx, advisorRole, emblemCenterX, advisorRoleY, {
    align: "center",
    baseline: "top",
    maxWidth: rightW,
    minFontSize: MIN_FONT_SIZE,
    centerVerticallyInSlot: true,
    bounds: makeBounds(
      rightX,
      advisorRoleY - 4,
      rightX + rightW,
      Math.max(advisorRoleY + advisorRoleFont + 6, frameBotY - 6),
    ),
  });
  ctx.restore();

  const counterBox = drawCounterPill(ctx, input, palette, theme, width, height, topBarY, true);

  return {
    watermarkBox: null,
    counterBox,
    swipeHintBox: null,
    blockResult: {
      blockType: input.slide.blockType,
      cardBox: clampBox(
        { left: outerPad, top: frameTopY, right: width - outerPad, bottom: frameBotY },
        width,
        height,
      ),
      ...(qrUrl ? { qrUrl } : {}),
    },
    mediaDrawRect,
  };
}
