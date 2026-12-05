import {
  resolveFlyerFormatDimensions,
  type BrandKit,
  type ColorGradePreset,
  type FlyerCampaignTag,
  type FlyerConfig,
  type FlyerLayoutId,
  type FlyerPinCallout,
  type FocalPoint,
  type GraphicTextScale,
  type LocaleId,
  type LookId,
  type PropertySpec,
  type ShotFitMode,
  type SpecPair,
} from "@revs/shared-types";
import {
  resolveCarouselPalette,
  type CarouselSecondaryMediaInput,
  type ResolvedCarouselPalette,
} from "./carousel-renderer.ts";
import type {
  BoundingBox,
  CanvasImageSourceLike,
  CanvasLike2D,
  SafeBoundsRect,
} from "./context.ts";
import {
  buildFontString,
  drawClampedText,
  drawFittedSingleLineText,
  drawRoundedRectPath,
  fillRoundedRect,
  fitSingleLineFontSize,
  fitTextLines,
  hexToRgba,
  isDrawableMediaSource,
  localizePropertyTypeLabel,
  relativeLuminance,
  strokeRoundedRect,
  type FittedTextLayout,
} from "./draw-utils.ts";
import { computeContainFitRect, computeCoverFitRect, type CoverFitRect } from "./ken-burns.ts";
import { drawQrCode, generateWhatsappQrMatrix } from "./qr-renderer.ts";
import { COLOR_GRADE_CONFIGS, type ColorGradeConfig } from "./renderer.ts";
import { resolveVisualTheme, type ResolvedVisualTheme } from "./theme.ts";

export interface FlyerPosterFrameInput {
  width?: number;
  height?: number;
  flyer: FlyerConfig;
  locale: LocaleId;
  brandKit: BrandKit;
  lookId: LookId;
  propertySpec?: PropertySpec;
  colorGrade?: ColorGradePreset;
  mediaSource?: CanvasImageSourceLike | null;
  mediaWidth?: number;
  mediaHeight?: number;
  secondaryMediaSources?: readonly CarouselSecondaryMediaInput[];
  focalPoint?: FocalPoint;
  isFloorplan?: boolean;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
  whatsappPrefillText?: string;
  backdropDominantHex?: string;
  textScale?: GraphicTextScale;
}

export interface FlyerPosterFrameResult {
  layoutId: FlyerLayoutId;
  width: number;
  height: number;
  mediaDrawRect: CoverFitRect | null;
  contentBox: BoundingBox;
  footerBox: BoundingBox | null;
  qrUrl?: string;
}

const MIN_FONT_SIZE = 26;

const TEXT_SCALE_MULTIPLIERS: Record<GraphicTextScale, number> = {
  compact: 0.88,
  standard: 1.0,
  bold: 1.15,
};

function scaledFont(
  basePx: number,
  textScale?: GraphicTextScale,
  minPx = MIN_FONT_SIZE,
): number {
  const mult = TEXT_SCALE_MULTIPLIERS[textScale ?? "standard"] ?? 1.0;
  return Math.max(MIN_FONT_SIZE, minPx, Math.round(basePx * mult));
}

function fitMinFont(baseMinPx: number, maxFontPx: number, textScale: GraphicTextScale): number {
  const candidate =
    textScale === "compact"
      ? scaledFont(baseMinPx, "compact")
      : Math.max(MIN_FONT_SIZE, Math.round(baseMinPx));
  return Math.max(MIN_FONT_SIZE, Math.min(maxFontPx, candidate));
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

function getCampaignTagLabel(tag: FlyerCampaignTag, locale: LocaleId): string {
  const isId = locale === "id-ID";
  switch (tag) {
    case "open-house":
      return "OPEN HOUSE";
    case "hot-promo":
      return isId ? "PROMO SPESIAL" : "HOT PROMO";
    case "for-rent":
      return isId ? "DISEWAKAN" : "FOR RENT";
    case "investment-plan":
      return isId ? "SKEMA INVESTASI" : "INVESTMENT PLAN";
    case "just-sold":
      return isId ? "TERJUAL" : "JUST SOLD";
    case "just-listed":
    default:
      return isId ? "LISTING BARU" : "JUST LISTED";
  }
}

function drawArchitecturalPlaceholder(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: ResolvedCarouselPalette,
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

function drawFlyerMediaInRect(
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
    palette: ResolvedCarouselPalette;
    fitMode?: ShotFitMode;
    dominantHex?: string;
  },
): CoverFitRect | null {
  ctx.save();
  drawRoundedRectPath(ctx, rectX, rectY, rectW, rectH, options.radius);
  ctx.clip();

  let drawnRect: CoverFitRect | null = null;
  const hasCssFilter = options.gradeConfig.cssFilter !== "none";

  if (isDrawableMediaSource(source) && ctx.drawImage) {
    const dims = getSourceDimensions(source, srcFallbackW, srcFallbackH);

    if (options.fitMode === "frosted-contain") {
      // Blurred full-cover ambient backdrop
      const bgCover = computeCoverFitRect(dims.width, dims.height, rectW, rectH, options.focalPoint);
      const blurFilter = hasCssFilter
        ? `${options.gradeConfig.cssFilter} blur(18px) brightness(0.76)`
        : "blur(18px) brightness(0.76)";
      ctx.filter = blurFilter;
      ctx.drawImage(
        source as CanvasImageSource,
        rectX + bgCover.drawX,
        rectY + bgCover.drawY,
        bgCover.drawWidth,
        bgCover.drawHeight,
      );
      ctx.filter = "none";

      ctx.fillStyle = "rgba(15, 23, 42, 0.24)";
      ctx.fillRect(rectX, rectY, rectW, rectH);

      // Sharp uncropped foreground
      const contain = computeContainFitRect(dims.width, dims.height, rectW, rectH, 16);
      drawnRect = {
        drawX: rectX + contain.drawX,
        drawY: rectY + contain.drawY,
        drawWidth: contain.drawWidth,
        drawHeight: contain.drawHeight,
      };
      if (hasCssFilter) {
        ctx.filter = options.gradeConfig.cssFilter;
      }
      ctx.drawImage(
        source as CanvasImageSource,
        drawnRect.drawX,
        drawnRect.drawY,
        drawnRect.drawWidth,
        drawnRect.drawHeight,
      );
      if (hasCssFilter) {
        ctx.filter = "none";
      }
    } else {
      const cover = computeCoverFitRect(dims.width, dims.height, rectW, rectH, options.focalPoint);
      drawnRect = {
        drawX: rectX + cover.drawX,
        drawY: rectY + cover.drawY,
        drawWidth: cover.drawWidth,
        drawHeight: cover.drawHeight,
      };
      if (hasCssFilter) {
        ctx.filter = options.gradeConfig.cssFilter;
      }
      ctx.drawImage(
        source as CanvasImageSource,
        drawnRect.drawX,
        drawnRect.drawY,
        drawnRect.drawWidth,
        drawnRect.drawHeight,
      );
      if (hasCssFilter) {
        ctx.filter = "none";
      }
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

  // Color-grade tint wash applied strictly inside media pass before any overlays/text
  if (options.gradeConfig.tintRgba) {
    ctx.fillStyle = options.gradeConfig.tintRgba;
    ctx.fillRect(rectX, rectY, rectW, rectH);
  }

  ctx.restore();
  return drawnRect;
}

type FlyerVectorIcon =
  | "pin"
  | "home"
  | "shield"
  | "phone"
  | "bed"
  | "bath"
  | "area"
  | "car"
  | "check"
  | "emblem";

function drawFlyerVectorIcon(
  ctx: CanvasLike2D,
  kind: FlyerVectorIcon,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  const half = size / 2;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.2, size * 0.085);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (kind === "pin") {
    ctx.beginPath();
    ctx.moveTo(cx, cy + half * 0.92);
    ctx.bezierCurveTo(
      cx - half * 0.85,
      cy + half * 0.25,
      cx - half * 0.85,
      cy - half * 0.82,
      cx,
      cy - half * 0.88,
    );
    ctx.bezierCurveTo(
      cx + half * 0.85,
      cy - half * 0.82,
      cx + half * 0.85,
      cy + half * 0.25,
      cx,
      cy + half * 0.92,
    );
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy - half * 0.16, half * 0.26, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === "home") {
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.88, cy - half * 0.05);
    ctx.lineTo(cx, cy - half * 0.86);
    ctx.lineTo(cx + half * 0.88, cy - half * 0.05);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - half * 0.64, cy - half * 0.12);
    ctx.lineTo(cx - half * 0.64, cy + half * 0.78);
    ctx.lineTo(cx + half * 0.64, cy + half * 0.78);
    ctx.lineTo(cx + half * 0.64, cy - half * 0.12);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - half * 0.18, cy + half * 0.78);
    ctx.lineTo(cx - half * 0.18, cy + half * 0.24);
    ctx.lineTo(cx + half * 0.18, cy + half * 0.24);
    ctx.lineTo(cx + half * 0.18, cy + half * 0.78);
    ctx.stroke();
  } else if (kind === "shield") {
    ctx.beginPath();
    ctx.moveTo(cx, cy - half * 0.88);
    ctx.lineTo(cx + half * 0.78, cy - half * 0.52);
    ctx.lineTo(cx + half * 0.72, cy + half * 0.12);
    ctx.quadraticCurveTo(cx + half * 0.5, cy + half * 0.66, cx, cy + half * 0.9);
    ctx.quadraticCurveTo(cx - half * 0.5, cy + half * 0.66, cx - half * 0.72, cy + half * 0.12);
    ctx.lineTo(cx - half * 0.78, cy - half * 0.52);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - half * 0.28, cy + half * 0.02);
    ctx.lineTo(cx - half * 0.05, cy + half * 0.26);
    ctx.lineTo(cx + half * 0.34, cy - half * 0.22);
    ctx.stroke();
  } else if (kind === "phone") {
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.65, cy - half * 0.62);
    ctx.quadraticCurveTo(cx - half * 0.75, cy + half * 0.55, cx + half * 0.62, cy + half * 0.68);
    ctx.lineTo(cx + half * 0.78, cy + half * 0.36);
    ctx.lineTo(cx + half * 0.36, cy + half * 0.18);
    ctx.lineTo(cx + half * 0.18, cy + half * 0.34);
    ctx.quadraticCurveTo(cx - half * 0.2, cy + half * 0.2, cx - half * 0.34, cy - half * 0.18);
    ctx.lineTo(cx - half * 0.18, cy - half * 0.36);
    ctx.lineTo(cx - half * 0.36, cy - half * 0.78);
    ctx.closePath();
    ctx.stroke();
  } else if (kind === "bed") {
    ctx.beginPath();
    ctx.moveTo(cx - half, cy - half * 0.52);
    ctx.lineTo(cx - half, cy + half * 0.62);
    ctx.moveTo(cx - half, cy + half * 0.24);
    ctx.lineTo(cx + half, cy + half * 0.24);
    ctx.lineTo(cx + half, cy + half * 0.62);
    ctx.moveTo(cx - half, cy - half * 0.08);
    ctx.lineTo(cx + half * 0.72, cy - half * 0.08);
    ctx.quadraticCurveTo(cx + half, cy - half * 0.08, cx + half, cy + half * 0.24);
    ctx.stroke();
    strokeRoundedRect(ctx, cx - half * 0.72, cy - half * 0.4, half * 0.55, half * 0.32, 3);
  } else if (kind === "bath") {
    ctx.beginPath();
    ctx.moveTo(cx - half, cy);
    ctx.lineTo(cx + half, cy);
    ctx.lineTo(cx + half * 0.85, cy + half * 0.48);
    ctx.quadraticCurveTo(cx + half * 0.75, cy + half * 0.62, cx + half * 0.5, cy + half * 0.62);
    ctx.lineTo(cx - half * 0.5, cy + half * 0.62);
    ctx.quadraticCurveTo(cx - half * 0.75, cy + half * 0.62, cx - half * 0.85, cy + half * 0.48);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - half * 0.75, cy);
    ctx.lineTo(cx - half * 0.75, cy - half * 0.52);
    ctx.quadraticCurveTo(cx - half * 0.75, cy - half * 0.76, cx - half * 0.38, cy - half * 0.76);
    ctx.stroke();
  } else if (kind === "area") {
    strokeRoundedRect(ctx, cx - half * 0.82, cy - half * 0.82, size * 0.82, size * 0.82, 4);
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.38, cy + half * 0.38);
    ctx.lineTo(cx + half * 0.38, cy - half * 0.38);
    ctx.stroke();
  } else if (kind === "car") {
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.88, cy + half * 0.26);
    ctx.lineTo(cx - half * 0.88, cy - half * 0.04);
    ctx.lineTo(cx - half * 0.58, cy - half * 0.48);
    ctx.lineTo(cx + half * 0.54, cy - half * 0.48);
    ctx.lineTo(cx + half * 0.88, cy - half * 0.04);
    ctx.lineTo(cx + half * 0.88, cy + half * 0.26);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - half * 0.48, cy + half * 0.38, half * 0.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + half * 0.48, cy + half * 0.38, half * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === "emblem") {
    // Architectural diamond crest with interior gable chevron
    ctx.beginPath();
    ctx.moveTo(cx, cy - half * 0.9);
    ctx.lineTo(cx + half * 0.9, cy);
    ctx.lineTo(cx, cy + half * 0.9);
    ctx.lineTo(cx - half * 0.9, cy);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - half * 0.42, cy + half * 0.14);
    ctx.lineTo(cx, cy - half * 0.34);
    ctx.lineTo(cx + half * 0.42, cy + half * 0.14);
    ctx.stroke();
  } else {
    // check
    ctx.beginPath();
    ctx.moveTo(cx - half * 0.55, cy + half * 0.04);
    ctx.lineTo(cx - half * 0.12, cy + half * 0.46);
    ctx.lineTo(cx + half * 0.62, cy - half * 0.42);
    ctx.stroke();
  }

  ctx.restore();
}

function drawOptionalLogoOrEmblem(
  ctx: CanvasLike2D,
  logoImage: CanvasImageSourceLike | undefined,
  cx: number,
  cy: number,
  size: number,
  accentColor: string,
): void {
  if (isDrawableMediaSource(logoImage) && ctx.drawImage) {
    ctx.save();
    drawRoundedRectPath(ctx, cx - size / 2, cy - size / 2, size, size, 8);
    ctx.clip();
    ctx.drawImage(logoImage as CanvasImageSource, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
    return;
  }
  drawFlyerVectorIcon(ctx, "emblem", cx, cy, size, accentColor);
}

function maybeDrawWhatsappQrBadge(
  ctx: CanvasLike2D,
  input: FlyerPosterFrameInput,
  x: number,
  y: number,
  size: number,
): string | undefined {
  const showQr = input.flyer.showWhatsappQr ?? input.brandKit.showWhatsappQr;
  if (!showQr) return undefined;

  const phone =
    input.propertySpec?.agentPhoneWhatsapp?.trim() ||
    input.brandKit.agentWhatsapp?.trim() ||
    "+62 812-3456-7890";
  const prefill =
    input.whatsappPrefillText?.trim() ||
    (input.locale === "id-ID"
      ? `Halo, saya tertarik dengan ${input.flyer.headlineText}`
      : `Hello, I am interested in ${input.flyer.headlineText}`);

  const matrix = generateWhatsappQrMatrix(phone, prefill);
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  drawQrCode(ctx, matrix, {
    x,
    y,
    size,
    foreground: "#111827",
    background: "#FFFFFF",
    quietZoneModules: 2,
    cardRadius: 12,
  });
  ctx.restore();
  return matrix.url;
}

function resolveSpecs(flyer: FlyerConfig, spec: PropertySpec | undefined, locale: LocaleId): SpecPair[] {
  if (flyer.specPairs && flyer.specPairs.length > 0) {
    return flyer.specPairs.slice(0, 4);
  }
  const isId = locale === "id-ID";
  const out: SpecPair[] = [];
  if (spec?.landAreaSqm !== undefined) out.push({ label: isId ? "LT" : "Land", value: `${spec.landAreaSqm} m²` });
  if (spec?.buildingAreaSqm !== undefined) out.push({ label: isId ? "LB" : "Build", value: `${spec.buildingAreaSqm} m²` });
  if (spec?.bedrooms !== undefined && spec?.bathrooms !== undefined) {
    out.push({ label: isId ? "KT/KM" : "BD/BA", value: `${spec.bedrooms}/${spec.bathrooms}` });
  }
  if (spec?.certificate?.trim()) {
    out.push({ label: isId ? "Legalitas" : "Title", value: spec.certificate.trim() });
  }
  if (out.length === 0) {
    out.push(
      {
        label: isId ? "Tipe" : "Type",
        value: localizePropertyTypeLabel(spec?.propertyType, locale) || (isId ? "Hunian" : "Residence"),
      },
      { label: isId ? "Lokasi" : "Area", value: spec?.location || (isId ? "Prima" : "Prime") },
      { label: isId ? "Status" : "Title", value: spec?.certificate || (isId ? "SHM" : "Freehold") },
    );
  }
  return out.slice(0, 4);
}

function resolveFeatures(flyer: FlyerConfig, spec: PropertySpec | undefined, locale: LocaleId): string[] {
  if (flyer.featureItems && flyer.featureItems.length > 0) {
    return flyer.featureItems.slice(0, 4);
  }
  const isId = locale === "id-ID";
  const fromSpec = [
    ...(spec?.highlights ?? []),
    ...(spec?.facilities ?? []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
  if (fromSpec.length >= 4) return fromSpec.slice(0, 4);
  const defaults = isId
    ? ["Desain Modern", "Keamanan 24 Jam", "Siap Huni", "Akses Strategis"]
    : ["Modern Design", "24/7 Security", "Turnkey Ready", "Prime Access"];
  return [...fromSpec, ...defaults].slice(0, 4);
}

function resolvePinCallouts(flyer: FlyerConfig, spec: PropertySpec | undefined, locale: LocaleId): FlyerPinCallout[] {
  if (flyer.pinCallouts && flyer.pinCallouts.length > 0) {
    return flyer.pinCallouts.slice(0, 4);
  }
  const isId = locale === "id-ID";
  if (spec?.accessPoints && spec.accessPoints.length > 0) {
    const parsed = spec.accessPoints.slice(0, 4).map((ap) => ({
      label: ap.label.trim(),
      timeOrDistance:
        ap.minutes !== undefined
          ? isId
            ? `${ap.minutes} Menit`
            : `${ap.minutes} Mins`
          : ap.distanceKm !== undefined
            ? `${ap.distanceKm} km`
            : isId
              ? "Dekat"
              : "Nearby",
    }));
    if (parsed.length >= 3) return parsed;
  }
  return isId
    ? [
        { label: "Gerbang Tol", timeOrDistance: "5 Menit" },
        { label: "Pusat Mall", timeOrDistance: "8 Menit" },
        { label: "Sekolah & RS", timeOrDistance: "10 Menit" },
      ]
    : [
        { label: "Toll Gate", timeOrDistance: "5 Mins" },
        { label: "Town Center", timeOrDistance: "8 Mins" },
        { label: "Schools & Care", timeOrDistance: "10 Mins" },
      ];
}

function drawLines(
  ctx: CanvasLike2D,
  lines: readonly string[],
  x: number,
  y: number,
  lineHeight: number,
  maxWidth: number,
  bounds: SafeBoundsRect,
  options?: {
    align?: "left" | "center" | "right";
    shadow?: { color: string; blur: number; offsetY?: number };
  },
): void {
  const align = options?.align ?? "left";
  lines.forEach((line, idx) => {
    drawClampedText(ctx, line, x, y + idx * lineHeight, {
      align,
      baseline: "top",
      maxWidth,
      bounds,
      shadow: options?.shadow,
    });
  });
}

function clampFontForLineCount(
  maxFontSize: number,
  lineCount: number,
  maxHeight: number,
  lineHeightRatio: number,
): number {
  let candidate = Math.min(
    maxFontSize,
    Math.max(MIN_FONT_SIZE, Math.floor(maxHeight / (Math.max(1, lineCount) * lineHeightRatio))),
  );
  while (
    candidate > MIN_FONT_SIZE &&
    Math.round(candidate * lineHeightRatio) * lineCount > maxHeight
  ) {
    candidate -= 1;
  }
  return candidate;
}

/**
 * Fits multi-line text inside both `maxWidth` AND `maxHeight` by shrinking font size
 * (down to `MIN_FONT_SIZE = 26`) BEFORE ever dropping `maxLines` from 3 to 2.
 */
function fitHeightAwareLines(
  ctx: CanvasLike2D,
  text: string,
  options: {
    maxWidth: number;
    maxHeight: number;
    maxLines: number;
    maxFontSize: number;
    fontWeight: number | string;
    fontFamily: string;
    lineHeightRatio: number;
  },
): FittedTextLayout {
  const { maxWidth, maxHeight, maxLines, maxFontSize, fontWeight, fontFamily, lineHeightRatio } = options;
  const min3H = Math.round(MIN_FONT_SIZE * lineHeightRatio) * 3;
  const preferLines = maxLines >= 3 && maxHeight >= min3H ? 3 : Math.min(maxLines, 2);

  let layout = fitTextLines(ctx, text, {
    maxWidth,
    maxLines: preferLines,
    maxFontSize,
    minFontSize: MIN_FONT_SIZE,
    fontWeight,
    fontFamily,
    lineHeightRatio,
  });

  if (layout.totalHeight > maxHeight && layout.lines.length > 2) {
    const maxFontFor3 = clampFontForLineCount(maxFontSize, 3, maxHeight, lineHeightRatio);
    if (Math.round(maxFontFor3 * lineHeightRatio) * 3 <= maxHeight) {
      layout = fitTextLines(ctx, text, {
        maxWidth,
        maxLines: 3,
        maxFontSize: maxFontFor3,
        minFontSize: MIN_FONT_SIZE,
        fontWeight,
        fontFamily,
        lineHeightRatio,
      });
    } else {
      const maxFontFor2 = clampFontForLineCount(maxFontSize, 2, maxHeight, lineHeightRatio);
      layout = fitTextLines(ctx, text, {
        maxWidth,
        maxLines: 2,
        maxFontSize: maxFontFor2,
        minFontSize: MIN_FONT_SIZE,
        fontWeight,
        fontFamily,
        lineHeightRatio,
      });
    }
  } else if (layout.totalHeight > maxHeight && layout.lines.length === 2) {
    const maxFontFor2 = clampFontForLineCount(maxFontSize, 2, maxHeight, lineHeightRatio);
    if (maxFontFor2 < layout.fontSize) {
      layout = fitTextLines(ctx, text, {
        maxWidth,
        maxLines: 2,
        maxFontSize: maxFontFor2,
        minFontSize: MIN_FONT_SIZE,
        fontWeight,
        fontFamily,
        lineHeightRatio,
      });
    }
  }

  return layout;
}

/**
 * Draws a contact string (`primary · secondary`) on one inline row when it fits cleanly
 * within `maxWidth`, or stacks `primary` over `secondary` on two crisp auto-fitted lines
 * (`>= 26px`) inside `[barY, barY + barH]` so horizontal glyph squishing never occurs.
 */
function drawStackedOrInlineContact(
  ctx: CanvasLike2D,
  options: {
    primary: string;
    secondary: string;
    x: number;
    barY: number;
    barH: number;
    maxWidth: number;
    bounds: SafeBoundsRect;
    fontSize: number;
    primaryFontFamily: string;
    secondaryFontFamily: string;
    primaryColor: string;
    secondaryColor?: string;
    align?: "left" | "center" | "right";
    primaryWeight?: number;
    secondaryWeight?: number;
  },
): void {
  const align = options.align ?? "right";
  const pWeight = options.primaryWeight ?? 700;
  const sWeight = options.secondaryWeight ?? 600;
  const p = options.primary.trim();
  const s = options.secondary.trim();
  const combined = p && s ? `${p} · ${s}` : p || s;
  if (!combined) return;

  const inlineMin = s ? Math.max(MIN_FONT_SIZE, options.fontSize - 4) : MIN_FONT_SIZE;
  const inlineFit = fitSingleLineFontSize(
    ctx,
    combined,
    options.maxWidth,
    options.fontSize,
    pWeight,
    options.primaryFontFamily,
    inlineMin,
  );
  if (!s || !p || inlineFit.width <= options.maxWidth) {
    ctx.fillStyle = options.primaryColor;
    ctx.font = inlineFit.font;
    drawClampedText(
      ctx,
      combined,
      options.x,
      options.barY + Math.round((options.barH - inlineFit.fontSize) / 2),
      {
        align,
        baseline: "top",
        maxWidth: options.maxWidth,
        bounds: options.bounds,
      },
    );
    return;
  }

  const gap = options.barH >= 84 ? 6 : 4;
  const maxSlotLineFont = Math.max(MIN_FONT_SIZE, Math.floor((options.barH - gap - 8) / 2));
  const line1Start = Math.min(options.fontSize, maxSlotLineFont);
  const line2Start = Math.min(Math.max(MIN_FONT_SIZE, options.fontSize - 2), maxSlotLineFont);

  const fit1 = fitSingleLineFontSize(
    ctx,
    p,
    options.maxWidth,
    line1Start,
    pWeight,
    options.primaryFontFamily,
    MIN_FONT_SIZE,
  );
  const fit2 = fitSingleLineFontSize(
    ctx,
    s,
    options.maxWidth,
    line2Start,
    sWeight,
    options.secondaryFontFamily,
    MIN_FONT_SIZE,
  );

  const stackH = fit1.fontSize + gap + fit2.fontSize;
  const y1 = options.barY + Math.max(2, Math.round((options.barH - stackH) / 2));
  const y2 = y1 + fit1.fontSize + gap;
  const expandedBounds = makeBounds(
    options.bounds.left,
    Math.min(options.bounds.top, y1 - 2),
    options.bounds.right,
    Math.max(options.bounds.bottom, y2 + fit2.fontSize + 2),
  );

  ctx.fillStyle = options.primaryColor;
  ctx.font = fit1.font;
  drawClampedText(ctx, p, options.x, y1, {
    align,
    baseline: "top",
    maxWidth: options.maxWidth,
    bounds: expandedBounds,
  });

  ctx.fillStyle = options.secondaryColor ?? options.primaryColor;
  ctx.font = fit2.font;
  drawClampedText(ctx, s, options.x, y2, {
    align,
    baseline: "top",
    maxWidth: options.maxWidth,
    bounds: expandedBounds,
  });
}

function tightenNumericSlash(value: string): string {
  return value.replace(/(\d)\s*\/\s*(\d)/g, "$1/$2");
}

const TITLE_SPEC_LABEL_RE = /^(legalitas|sertifikat|title|tenure|deed|ownership|certificate)/i;

function resolveMilestoneRightChamber(
  specs: readonly SpecPair[],
  propertySpec: PropertySpec | undefined,
  badgeText: string,
  isId: boolean,
): { top: string; val: string } {
  const titleLabel = isId ? "LEGALITAS" : "TITLE";
  const matchedTitleSpec = specs.find(
    (sp) => TITLE_SPEC_LABEL_RE.test(sp.label.trim()) && sp.value.trim().length > 0,
  );
  const certificateVal = matchedTitleSpec?.value.trim() || propertySpec?.certificate?.trim();
  if (certificateVal) {
    return { top: titleLabel, val: certificateVal };
  }

  const fallbackSpec =
    (specs[3] && specs[3].label.trim() && specs[3].value.trim() ? specs[3] : undefined) ??
    [...specs].reverse().find((sp) => sp.label.trim().length > 0 && sp.value.trim().length > 0);
  if (fallbackSpec) {
    return {
      top: fallbackSpec.label.trim().toUpperCase(),
      val: fallbackSpec.value.trim(),
    };
  }

  return {
    top: isId ? "INFO" : "HIGHLIGHT",
    val: badgeText,
  };
}

function fitArchSpecPillLayout(
  ctx: CanvasLike2D,
  spec: SpecPair,
  combinedText: string,
  maxWidth: number,
  maxHeight: number,
  maxFontSize: number,
  fontFamily: string,
  lineHeightRatio: number,
): FittedTextLayout | null {
  const label = spec.label.trim();
  const value = spec.value.trim();
  if (!label || !value) return null;

  const fullFont = buildFontString(700, maxFontSize, fontFamily);
  ctx.font = fullFont;
  const combinedW = ctx.measureText(combinedText).width;
  if (combinedW <= maxWidth) {
    const lineHeight = Math.round(maxFontSize * lineHeightRatio);
    return {
      lines: [combinedText],
      fontSize: maxFontSize,
      font: fullFont,
      lineHeight,
      totalHeight: lineHeight,
      maxLineWidth: combinedW,
    };
  }

  for (let size = maxFontSize; size >= MIN_FONT_SIZE; ) {
    const font = buildFontString(700, size, fontFamily);
    ctx.font = font;
    const labelW = ctx.measureText(label).width;
    const valueW = ctx.measureText(value).width;
    const lineHeight = Math.round(size * lineHeightRatio);
    if (labelW <= maxWidth && valueW <= maxWidth && lineHeight * 2 <= maxHeight) {
      return {
        lines: [label, value],
        fontSize: size,
        font,
        lineHeight,
        totalHeight: lineHeight * 2,
        maxLineWidth: Math.max(labelW, valueW),
      };
    }
    if (size === MIN_FONT_SIZE) break;
    size = Math.max(MIN_FONT_SIZE, size - 2);
  }

  return null;
}

function iconForSpecLabel(label: string, idx: number): FlyerVectorIcon {
  const lower = label.toLowerCase();
  if (lower.includes("kt") || lower.includes("bed")) return "bed";
  if (lower.includes("km") || lower.includes("bath")) return "bath";
  if (lower.includes("lt") || lower.includes("lb") || lower.includes("area") || lower.includes("luas") || lower.includes("land") || lower.includes("build")) return "area";
  if (lower.includes("car") || lower.includes("gar")) return "car";
  if (lower.includes("shm") || lower.includes("legal") || lower.includes("title")) return "shield";
  const cycle: FlyerVectorIcon[] = ["area", "bed", "bath", "shield"];
  return cycle[idx % cycle.length];
}

/**
 * Renders a standalone Single Flyer / One-Sheet Poster frame across all 9
 * signature architectural real-estate layouts and 3 formats (`4:5`, `1:1`, `9:16`).
 *
 * Guarantees:
 * - Every text call strictly enforces `fontSize >= 26px` and canvas bounds.
 * - Color grading applies ONLY to photo media, never to typography or vector chrome.
 * - ZERO slide counters (`"1/6"`) and ZERO `"Swipe"` hints.
 */
export function renderFlyerPosterFrame(
  ctx: CanvasLike2D,
  input: FlyerPosterFrameInput,
): FlyerPosterFrameResult {
  const defaultDims = resolveFlyerFormatDimensions(input.flyer.format);
  const width = input.width ?? defaultDims.width;
  const height = input.height ?? defaultDims.height;
  const isSquare = height <= 1120;
  const isTall = height >= 1600;
  const isId = input.locale === "id-ID";

  const { flyer, brandKit, lookId } = input;
  const textScale: GraphicTextScale = flyer.textScale ?? input.textScale ?? "standard";
  const sf = (basePx: number, minPx = MIN_FONT_SIZE): number =>
    scaledFont(basePx, textScale, minPx);
  const mf = (baseMinPx: number, maxFontPx: number): number =>
    fitMinFont(baseMinPx, maxFontPx, textScale);
  const theme: ResolvedVisualTheme = resolveVisualTheme(brandKit, lookId);
  const palette: ResolvedCarouselPalette = resolveCarouselPalette(flyer.themePack, lookId, {
    customPaperColor: flyer.customPaperColor,
    customBlockColor: flyer.customBlockColor,
    customAccentColor: flyer.customAccentColor,
  });
  const isDarkPaper = relativeLuminance(palette.paper) < 0.28;
  const gradeConfig = COLOR_GRADE_CONFIGS[input.colorGrade ?? "original"];
  const focalPoint: FocalPoint = flyer.focalPoint ?? input.focalPoint ?? { x: 0.5, y: 0.5 };
  const fitMode: ShotFitMode = flyer.fitMode ?? (input.isFloorplan ? "frosted-contain" : "cover");
  const showFooter = flyer.showBrandFooter !== false;

  const agency = (brandKit.agencyName || brandKit.name || "PROPERTY ATELIER").trim().toUpperCase();
  const agentName = (input.propertySpec?.agentName || brandKit.agentName || "Property Advisor").trim();
  const whatsapp = (input.propertySpec?.agentPhoneWhatsapp || brandKit.agentWhatsapp || "+62 812-3456-7890").trim();
  const location = (input.propertySpec?.location || flyer.kickerText || (isId ? "Lokasi Strategis" : "Prime Location")).trim();
  const campaignLabel = getCampaignTagLabel(flyer.campaignTag, input.locale);
  const kicker = (flyer.kickerText?.trim() || location || campaignLabel).toUpperCase();
  const headline = flyer.headlineText.trim() || input.propertySpec?.title?.trim() || (isId ? "Hunian Eksklusif" : "Exclusive Residence");
  const subheadline = flyer.subheadlineText?.trim() || (isId ? "Siap huni di kawasan premium" : "Turnkey residence in prime area");
  const priceText = flyer.priceText?.trim() || input.propertySpec?.priceDisplay?.trim() || (isId ? "Hubungi Kami" : "Inquire Price");
  const installmentText = flyer.installmentText?.trim() || input.propertySpec?.installmentDisplay?.trim() || (isId ? "KPR Mudah & Fleksibel" : "Flexible Financing");
  const badgeText = flyer.badgeText?.trim() || input.propertySpec?.promoText?.trim() || input.propertySpec?.certificate?.trim() || campaignLabel;
  const ctaText = (flyer.ctaText?.trim() || (isId ? "Jadwalkan Survei" : "Book Private Viewing")).toUpperCase();
  const specs = resolveSpecs(flyer, input.propertySpec, input.locale);
  const features = resolveFeatures(flyer, input.propertySpec, input.locale);
  const pins = resolvePinCallouts(flyer, input.propertySpec, input.locale);
  const secondary = input.secondaryMediaSources ?? [];

  // ===========================================================================
  // 1. SKY PEDESTAL CARDS
  // ===========================================================================
  if (flyer.layoutId === "sky-pedestal-cards") {
    const brandFont = sf(30);
    const headMaxFont = sf(isSquare ? 68 : isTall ? 96 : 84);
    const subFont = sf(isSquare ? 31 : 35);
    const labelMaxFont = sf(isSquare ? 29 : 32);
    const priceFont = sf(isSquare ? 52 : 62);
    const sigFont = sf(30);

    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: width - 96,
      maxLines: 2,
      maxFontSize: headMaxFont,
      minFontSize: mf(42, headMaxFont),
      fontWeight: 700,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.07,
    });

    const topStartY = isSquare ? 20 : isTall ? 64 : 34;
    const emblemSize = isSquare ? 34 : 40;
    const brandY = topStartY + emblemSize + 8;
    const headY = brandY + brandFont + (isSquare ? 8 : 12);
    const subY = headY + headLayout.totalHeight + (isSquare ? 8 : 12);
    const cardsTopY = subY + subFont + (isSquare ? 18 : isTall ? 46 : 26);

    // Deep atmospheric sky base
    const photoTop = Math.max(
      Math.round(height * (isSquare ? 0.39 : isTall ? 0.41 : 0.40)),
      cardsTopY + (isSquare ? 64 : 96),
    );
    ctx.save();
    const skyBg = ctx.createLinearGradient(0, 0, 0, Math.min(height, photoTop + Math.round(height * 0.22)));
    skyBg.addColorStop(0, palette.atmosphericTop);
    skyBg.addColorStop(0.65, palette.blockColor);
    skyBg.addColorStop(1, "#0B1220");
    ctx.fillStyle = skyBg;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Lower hero photo blending cleanly under the atmospheric sky
    const mediaDrawRect = drawFlyerMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      0,
      photoTop,
      width,
      Math.max(200, height - photoTop),
      {
        radius: 0,
        focalPoint,
        gradeConfig,
        palette,
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Smooth atmospheric sky-to-photo blend gradient + bottom anchor scrim
    ctx.save();
    const skyBlend = ctx.createLinearGradient(0, photoTop - 40, 0, photoTop + Math.round(height * 0.24));
    skyBlend.addColorStop(0, palette.atmosphericTop);
    skyBlend.addColorStop(0.35, hexToRgba(palette.atmosphericTop, 0.82));
    skyBlend.addColorStop(1, hexToRgba(palette.atmosphericTop, 0));
    ctx.fillStyle = skyBlend;
    ctx.fillRect(0, photoTop - 40, width, Math.round(height * 0.28));

    const botScrim = ctx.createLinearGradient(0, height * 0.66, 0, height);
    botScrim.addColorStop(0, "rgba(8, 12, 20, 0)");
    botScrim.addColorStop(0.52, "rgba(8, 12, 20, 0.72)");
    botScrim.addColorStop(1, "rgba(8, 12, 20, 0.94)");
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height * 0.66, width, height * 0.34);
    ctx.restore();

    // Top centered emblem & agency
    drawOptionalLogoOrEmblem(
      ctx,
      input.logoImage,
      width / 2,
      topStartY + Math.round(emblemSize / 2),
      emblemSize,
      palette.accent,
    );

    ctx.save();
    ctx.font = buildFontString(700, brandFont, theme.bodyFontFamily);
    ctx.fillStyle = "rgba(255, 255, 255, 0.90)";
    drawFittedSingleLineText(ctx, agency, width / 2, brandY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 112,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(48, brandY - 2, width - 48, brandY + brandFont + 8),
    });
    ctx.restore();

    // Centered serif headline + accent subtitle
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = "#FFFFFF";
    drawLines(
      ctx,
      headLayout.lines,
      width / 2,
      headY,
      headLayout.lineHeight,
      width - 96,
      makeBounds(44, headY - 4, width - 44, headY + headLayout.totalHeight + 12),
      { align: "center", shadow: { color: "rgba(0,0,0,0.45)", blur: 14, offsetY: 3 } },
    );
    ctx.restore();

    ctx.save();
    ctx.font = buildFontString(600, subFont, theme.bodyFontFamily);
    ctx.fillStyle = palette.accent;
    drawFittedSingleLineText(ctx, subheadline, width / 2, subY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 120,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(48, subY - 2, width - 48, subY + subFont + 10),
    });
    ctx.restore();

    // Bottom footer vertical positions (computed early so pedestal cards keep clear hero photo breathing room)
    const sigBottomPad = isSquare ? 20 : isTall ? 40 : 26;
    const sigY = height - sigBottomPad - sigFont;
    const priceY = showFooter
      ? sigY - priceFont - (isSquare ? 12 : 16)
      : height - priceFont - (isSquare ? 28 : 40);
    const footerTop = priceY - 10;

    // 4 stepped vertical glassmorphic cards with translucent vertical light-beam pedestals
    const cardsPadX = 40;
    const cardGap = 16;
    const cardW = Math.floor((width - cardsPadX * 2 - cardGap * 3) / 4);
    const steps = isSquare ? [14, 0, 0, 14] : [26, 0, 0, 26];
    const maxStep = Math.max(...steps);
    const labelLineH = Math.round(labelMaxFont * 1.12);
    const labelZoneH = labelLineH * 3 + (isSquare ? 18 : 24);
    const targetCardH = isSquare
      ? Math.max(308, labelZoneH + 176)
      : isTall
        ? Math.max(444, labelZoneH + 286)
        : Math.max(372, labelZoneH + 220);
    const maxAllowedCardH = Math.max(250, footerTop - cardsTopY - maxStep - (isSquare ? 140 : 180));
    const cardH = Math.min(targetCardH, maxAllowedCardH);
    const pedestalH = isSquare ? 132 : isTall ? 240 : 176;

    for (let i = 0; i < 4; i += 1) {
      const cx = cardsPadX + i * (cardW + cardGap);
      const cy = cardsTopY + steps[i];

      // Translucent vertical light-beam pedestal fading down behind roofline
      const beamH = Math.max(40, Math.min(pedestalH, footerTop - (cy + cardH) - 8));
      ctx.save();
      const beamGrad = ctx.createLinearGradient(0, cy + cardH, 0, cy + cardH + beamH);
      beamGrad.addColorStop(0, "rgba(255, 255, 255, 0.22)");
      beamGrad.addColorStop(0.55, hexToRgba(palette.accent, 0.14));
      beamGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = beamGrad;
      ctx.fillRect(cx + 12, cy + cardH - 4, cardW - 24, beamH + 4);
      ctx.restore();

      // Frosted glass card shell
      ctx.save();
      ctx.fillStyle = "rgba(18, 25, 38, 0.62)";
      fillRoundedRect(ctx, cx, cy, cardW, cardH, 20);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.36)";
      ctx.lineWidth = 1.6;
      strokeRoundedRect(ctx, cx, cy, cardW, cardH, 20);
      ctx.restore();

      // Secondary photo thumbnail inside upper card
      const thumbPad = 10;
      const clampedLabelZone = Math.min(labelZoneH, Math.round(cardH * 0.48));
      const thumbH = Math.max(96, cardH - thumbPad * 2 - clampedLabelZone);
      const sec = secondary[i];
      drawFlyerMediaInRect(
        ctx,
        sec?.source ?? input.mediaSource,
        sec?.width ?? input.mediaWidth ?? width,
        sec?.height ?? input.mediaHeight ?? height,
        cx + thumbPad,
        cy + thumbPad,
        cardW - thumbPad * 2,
        thumbH,
        {
          radius: 14,
          focalPoint: { x: 0.5, y: 0.5 },
          gradeConfig,
          palette,
          dominantHex: sec?.dominantHex ?? input.backdropDominantHex,
        },
      );

      // Bold uppercase 1-3 line card label centered cleanly inside dedicated lower label zone
      const rawCardLabel =
        sec?.label?.trim() ||
        specs[i]?.value ||
        features[i] ||
        (isId ? "RUANG" : "SPACE");
      const zoneTop = cy + thumbPad + thumbH + 8;
      const zoneBottom = cy + cardH - 8;
      const availLabelH = Math.max(MIN_FONT_SIZE + 4, zoneBottom - zoneTop);
      const labelLayout = fitHeightAwareLines(ctx, rawCardLabel.toUpperCase(), {
        maxWidth: cardW - 18,
        maxHeight: availLabelH,
        maxLines: 3,
        maxFontSize: labelMaxFont,
        fontWeight: 700,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.12,
      });
      const labelY = zoneTop + Math.max(0, Math.round((availLabelH - labelLayout.totalHeight) / 2));
      ctx.save();
      ctx.font = labelLayout.font;
      ctx.fillStyle = "#FFFFFF";
      drawLines(
        ctx,
        labelLayout.lines,
        cx + cardW / 2,
        labelY,
        labelLayout.lineHeight,
        cardW - 18,
        makeBounds(cx + 8, zoneTop - 2, cx + cardW - 8, zoneBottom + 2),
        { align: "center" },
      );
      ctx.restore();
    }

    // Bottom centered accent price/title & flanked signature
    const qrSize = isSquare ? 104 : 112;
    const qrX = width - 44 - qrSize;
    const qrUrl = maybeDrawWhatsappQrBadge(ctx, input, qrX, height - 24 - qrSize, qrSize);

    ctx.save();
    ctx.font = buildFontString(800, priceFont, theme.headingFontFamily);
    ctx.fillStyle = palette.accent;
    drawFittedSingleLineText(ctx, priceText, width / 2, priceY, {
      align: "center",
      baseline: "top",
      maxWidth: qrUrl ? Math.min(width - 112, (qrX - 18 - width / 2) * 2) : width - 112,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(48, priceY - 4, qrUrl ? qrX - 14 : width - 48, priceY + priceFont + 10),
      shadow: { color: "rgba(0,0,0,0.5)", blur: 12, offsetY: 3 },
    });
    ctx.restore();

    let footerBox: BoundingBox | null = null;
    if (showFooter) {
      const sigText = `${ctaText} · ${whatsapp}`;
      ctx.save();
      const rightBound = qrUrl ? qrX - 16 : width - 48;
      const sigMaxW = qrUrl ? Math.min(width - 160, (rightBound - width / 2) * 2) : width - 160;
      const sigFit = fitSingleLineFontSize(
        ctx,
        sigText,
        sigMaxW,
        sigFont,
        600,
        theme.bodyFontFamily,
        MIN_FONT_SIZE,
      );
      const sigW = Math.min(sigMaxW, sigFit.width);
      const sigDrawY = sigY + Math.round((sigFont - sigFit.fontSize) / 2);
      const leftLineEnd = width / 2 - sigW / 2 - 20;
      const rightLineStart = width / 2 + sigW / 2 + 20;
      const lineMidY = sigDrawY + Math.round(sigFit.fontSize / 2);
      ctx.strokeStyle = hexToRgba(palette.accent, 0.72);
      ctx.lineWidth = 2;
      if (leftLineEnd > 54) {
        ctx.beginPath();
        ctx.moveTo(54, lineMidY);
        ctx.lineTo(leftLineEnd, lineMidY);
        ctx.stroke();
      }
      if (rightLineStart < rightBound - 6) {
        ctx.beginPath();
        ctx.moveTo(rightLineStart, lineMidY);
        ctx.lineTo(rightBound - 6, lineMidY);
        ctx.stroke();
      }
      ctx.fillStyle = "#FFFFFF";
      ctx.font = sigFit.font;
      drawClampedText(ctx, sigText, width / 2, sigDrawY, {
        align: "center",
        baseline: "top",
        maxWidth: sigMaxW,
        bounds: makeBounds(48, sigY - 4, rightBound, height - 10),
      });
      ctx.restore();
      footerBox = clampBox({ left: 48, top: footerTop, right: width - 48, bottom: height - 12 }, width, height);
    }

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: cardsPadX, top: topStartY, right: width - cardsPadX, bottom: height - 16 }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 2. WEEKEND ICON TRIO
  // ===========================================================================
  if (flyer.layoutId === "weekend-icon-trio") {
    const brandFont = sf(30);
    const contactFont = sf(29);
    const kickerFont = sf(isSquare ? 32 : 36);
    const headMaxFont = sf(isSquare ? 82 : isTall ? 116 : 104);
    const ribbonFont = sf(isSquare ? 32 : 36);
    const ribbonH = Math.max(isSquare ? 58 : 66, ribbonFont + 28);
    const subFont = sf(isSquare ? 30 : 34);
    const trioLabelMaxFont = sf(isSquare ? 29 : 33);
    const tabFont = sf(30);
    const tabH = Math.max(48, tabFont + 18);
    const phoneFont = sf(isSquare ? 32 : 36);
    const agencyFont = sf(isSquare ? 29 : 30);

    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: width - 88,
      maxLines: 2,
      maxFontSize: headMaxFont,
      minFontSize: mf(48, headMaxFont),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.04,
    });

    const headerY = isSquare ? 20 : isTall ? 58 : 30;
    const kickerY = headerY + Math.max(brandFont, contactFont) + (isSquare ? 14 : isTall ? 32 : 20);
    const headY = kickerY + kickerFont + (isSquare ? 6 : 10);
    const ribbonY = headY + headLayout.totalHeight + (isSquare ? 10 : 14);
    const subY = ribbonY + ribbonH + (isSquare ? 10 : 14);
    const trioY = subY + subFont + (isSquare ? 16 : isTall ? 34 : 22);
    const trioLabelLineH = Math.round(trioLabelMaxFont * 1.12);
    const trioH = Math.max(
      isSquare ? 162 : isTall ? 198 : 178,
      64 + trioLabelLineH * 2 + (isSquare ? 18 : 24),
    );

    const pillOverlap = Math.round(tabH * 0.44);
    const pillH = Math.max(
      isSquare ? 106 : 114,
      pillOverlap + 8 + phoneFont + 8 + agencyFont + 14,
    );
    const pillBottomMargin = isSquare ? 22 : isTall ? 56 : 30;
    const pillY = height - pillH - pillBottomMargin;

    // Bright airy sky top
    const photoTop = Math.min(
      Math.max(trioY + Math.round(trioH * 0.48), Math.round(height * (isSquare ? 0.45 : isTall ? 0.44 : 0.46))),
      Math.max(trioY + 24, pillY - 220),
    );
    ctx.save();
    const skyGrad = ctx.createLinearGradient(0, 0, 0, photoTop + 60);
    skyGrad.addColorStop(0, palette.paper);
    skyGrad.addColorStop(0.75, palette.paperAlt);
    skyGrad.addColorStop(1, palette.paperAlt);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Lower hero photo emerging below icon trio
    const mediaDrawRect = drawFlyerMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      0,
      photoTop,
      width,
      Math.max(200, height - photoTop),
      {
        radius: 0,
        focalPoint,
        gradeConfig,
        palette,
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Airy sky blend down onto hero photo top
    ctx.save();
    const airFade = ctx.createLinearGradient(0, photoTop, 0, photoTop + Math.round(height * 0.14));
    airFade.addColorStop(0, palette.paperAlt);
    airFade.addColorStop(0.42, hexToRgba(palette.paperAlt, 0.72));
    airFade.addColorStop(1, hexToRgba(palette.paperAlt, 0));
    ctx.fillStyle = airFade;
    ctx.fillRect(0, photoTop, width, Math.round(height * 0.14));
    ctx.restore();

    // Top brand & contact header
    ctx.save();
    ctx.font = buildFontString(700, brandFont, theme.bodyFontFamily);
    ctx.fillStyle = palette.ink;
    drawFittedSingleLineText(ctx, agency, 48, headerY, {
      align: "left",
      baseline: "top",
      maxWidth: width * 0.50,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(44, headerY - 2, width * 0.55, headerY + brandFont + 8),
    });
    ctx.font = buildFontString(600, contactFont, theme.monoFontFamily);
    ctx.fillStyle = palette.inkMuted;
    drawFittedSingleLineText(ctx, whatsapp, width - 48, headerY, {
      align: "right",
      baseline: "top",
      maxWidth: width * 0.42,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(width * 0.55, headerY - 2, width - 44, headerY + contactFont + 8),
    });
    ctx.restore();

    // Giant 2-tone display stack: kicker + huge accent headline + solid blockColor campaign ribbon + subtitle
    ctx.save();
    ctx.font = buildFontString(800, kickerFont, theme.monoFontFamily);
    ctx.fillStyle = palette.inkMuted;
    drawFittedSingleLineText(ctx, kicker, width / 2, kickerY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 112,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(48, kickerY - 2, width - 48, kickerY + kickerFont + 8),
    });
    ctx.restore();

    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = palette.accent;
    drawLines(
      ctx,
      headLayout.lines,
      width / 2,
      headY,
      headLayout.lineHeight,
      width - 88,
      makeBounds(40, headY - 4, width - 40, headY + headLayout.totalHeight + 12),
      { align: "center" },
    );
    ctx.restore();

    // Solid blockColor campaign ribbon
    const ribbonText = `${campaignLabel} · ${priceText}`;
    ctx.save();
    const ribbonFit = fitSingleLineFontSize(
      ctx,
      ribbonText,
      width - 88 - 36,
      ribbonFont,
      800,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const ribbonW = Math.min(width - 88, Math.max(340, Math.ceil(ribbonFit.width) + 72));
    const ribbonX = Math.round((width - ribbonW) / 2);
    ctx.fillStyle = palette.blockColor;
    fillRoundedRect(ctx, ribbonX, ribbonY, ribbonW, ribbonH, 14);
    ctx.fillStyle = palette.blockText;
    ctx.font = ribbonFit.font;
    drawClampedText(ctx, ribbonText, width / 2, ribbonY + Math.round((ribbonH - ribbonFit.fontSize) / 2), {
      align: "center",
      baseline: "top",
      maxWidth: ribbonW - 36,
      bounds: makeBounds(ribbonX + 12, ribbonY, ribbonX + ribbonW - 12, ribbonY + ribbonH),
    });
    ctx.restore();

    // Subtitle
    ctx.save();
    ctx.font = buildFontString(600, subFont, theme.bodyFontFamily);
    ctx.fillStyle = palette.ink;
    drawFittedSingleLineText(ctx, subheadline, width / 2, subY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 104,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(48, subY - 2, width - 48, subY + subFont + 8),
    });
    ctx.restore();

    // 3-column vector icon value row (Pin, Home, ShieldCheck) with vertical dividers
    const trioX = 44;
    const trioW = width - 88;

    ctx.save();
    ctx.fillStyle = hexToRgba(palette.paper, 0.94);
    fillRoundedRect(ctx, trioX, trioY, trioW, trioH, 24);
    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, trioX, trioY, trioW, trioH, 24);

    const resolveShieldColumnText = (): string => {
      if (badgeText.length <= 28) return badgeText;
      const titleSpec = specs.find(
        (sp) => TITLE_SPEC_LABEL_RE.test(sp.label.trim()) && sp.value.trim().length > 0,
      );
      if (titleSpec) {
        const pair = `${titleSpec.label.trim()} ${titleSpec.value.trim()}`;
        if (pair.length <= 28) return pair;
        if (titleSpec.value.trim().length <= 28) return titleSpec.value.trim();
      }
      const spec2 = specs[2] ? `${specs[2].label.trim()} ${specs[2].value.trim()}`.trim() : "";
      if (spec2 && spec2.length <= 28) return spec2;
      const cert = input.propertySpec?.certificate?.trim();
      if (cert) {
        const labeled = `${isId ? "Legalitas" : "Title"} ${cert}`;
        return labeled.length <= 28 ? labeled : cert;
      }
      const shortHighlight = features.find((f) => f.trim().length > 0 && f.trim().length <= 28);
      if (shortHighlight) return shortHighlight.trim();
      return campaignLabel.length <= 28 ? campaignLabel : badgeText;
    };

    const trioItems: Array<{ icon: FlyerVectorIcon; text: string }> = [
      { icon: "pin", text: pins[0] ? `${pins[0].timeOrDistance} ${pins[0].label}` : location },
      { icon: "home", text: specs[0] ? `${specs[0].label} ${specs[0].value}` : features[0] },
      { icon: "shield", text: resolveShieldColumnText() },
    ];
    const colW = trioW / 3;
    const labelZoneTop = trioY + 60;
    const labelZoneH = trioH - 68;
    for (let i = 0; i < 3; i += 1) {
      const colX = trioX + i * colW;
      const cx = colX + colW / 2;
      if (i > 0) {
        ctx.fillStyle = palette.borderStrong;
        ctx.fillRect(Math.round(colX), trioY + 24, 1.5, trioH - 48);
      }
      drawFlyerVectorIcon(ctx, trioItems[i].icon, cx, trioY + 33, 36, palette.accent);

      const labelLayout = fitHeightAwareLines(ctx, trioItems[i].text, {
        maxWidth: colW - 26,
        maxHeight: labelZoneH,
        maxLines: 3,
        maxFontSize: trioLabelMaxFont,
        fontWeight: 700,
        fontFamily: theme.bodyFontFamily,
        lineHeightRatio: 1.12,
      });
      const labelY = labelZoneTop + Math.max(0, Math.round((labelZoneH - labelLayout.totalHeight) / 2));
      ctx.font = labelLayout.font;
      ctx.fillStyle = palette.ink;
      drawLines(
        ctx,
        labelLayout.lines,
        cx,
        labelY,
        labelLayout.lineHeight,
        colW - 26,
        makeBounds(colX + 10, labelZoneTop - 2, colX + colW - 10, trioY + trioH - 6),
        { align: "center" },
      );
    }
    ctx.restore();

    // Frosted glass bottom contact pill with overlapping solid accent CTA tab + circular Phone & Agency badges
    let footerBox: BoundingBox | null = null;
    let qrUrl: string | undefined;
    const willShowQr = Boolean(input.flyer.showWhatsappQr ?? input.brandKit.showWhatsappQr);
    if (showFooter) {
      const pillW = width - 96;
      const pillX = 48;
      const qrSize = isSquare ? 100 : 108;
      const qrX = width - 48 - qrSize;

      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.28)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      fillRoundedRect(ctx, pillX, pillY, pillW, pillH, Math.round(pillH / 2));
      ctx.shadowColor = "rgba(0, 0, 0, 0)";
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.96)";
      ctx.lineWidth = 2.5;
      strokeRoundedRect(ctx, pillX, pillY, pillW, pillH, Math.round(pillH / 2));

      // Overlapping solid accent CTA tab at top-center of pill
      const maxTabW = willShowQr ? Math.min(pillW - 160, (qrX - 16 - width / 2) * 2) : pillW - 160;
      const tabFit = fitSingleLineFontSize(
        ctx,
        ctaText,
        Math.max(120, maxTabW - 28),
        tabFont,
        800,
        theme.bodyFontFamily,
        MIN_FONT_SIZE,
      );
      const tabW = Math.min(maxTabW, Math.max(260, Math.ceil(tabFit.width) + 60));
      const tabX = Math.round(width / 2 - tabW / 2);
      const tabY = pillY - (tabH - pillOverlap);
      ctx.fillStyle = palette.accent;
      fillRoundedRect(ctx, tabX, tabY, tabW, tabH, Math.round(tabH / 2));
      ctx.fillStyle = palette.accentText;
      ctx.font = tabFit.font;
      drawClampedText(ctx, ctaText, width / 2, tabY + Math.round((tabH - tabFit.fontSize) / 2), {
        align: "center",
        baseline: "top",
        maxWidth: tabW - 28,
        bounds: makeBounds(tabX + 10, tabY, tabX + tabW - 10, tabY + tabH),
      });

      // Left circular Phone badge
      const badgeR = Math.min(36, Math.round(pillH * 0.30));
      const leftCx = pillX + 20 + badgeR;
      const badgeCy = pillY + Math.round(pillH / 2) + 4;
      ctx.fillStyle = palette.blockColor;
      ctx.beginPath();
      ctx.arc(leftCx, badgeCy, badgeR, 0, Math.PI * 2);
      ctx.fill();
      drawFlyerVectorIcon(ctx, "phone", leftCx, badgeCy, 32, palette.blockText);

      // Right circular Agency/Home badge
      const rightCx = pillX + pillW - 20 - badgeR;
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(rightCx, badgeCy, badgeR, 0, Math.PI * 2);
      ctx.fill();
      drawFlyerVectorIcon(ctx, "home", rightCx, badgeCy, 32, palette.accentText);

      // Center contact info
      const textInnerLeft = leftCx + badgeR + 14;
      const textInnerRight = rightCx - badgeR - 14;
      const textMaxW = Math.max(160, textInnerRight - textInnerLeft);
      const phoneY = pillY + pillOverlap + 8;
      const agencyY = phoneY + phoneFont + 8;

      ctx.fillStyle = "#0F172A";
      ctx.font = buildFontString(800, phoneFont, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, whatsapp, width / 2, phoneY, {
        align: "center",
        baseline: "top",
        maxWidth: textMaxW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(textInnerLeft, phoneY - 2, textInnerRight, phoneY + phoneFont + 4),
      });
      ctx.fillStyle = "#475569";
      ctx.font = buildFontString(600, agencyFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, `${agentName} · ${agency}`, width / 2, agencyY, {
        align: "center",
        baseline: "top",
        maxWidth: textMaxW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(textInnerLeft, agencyY - 2, textInnerRight, pillY + pillH - 4),
      });
      ctx.restore();

      qrUrl = maybeDrawWhatsappQrBadge(ctx, input, qrX, pillY - qrSize - 14, qrSize);
      footerBox = clampBox({ left: pillX, top: tabY, right: pillX + pillW, bottom: pillY + pillH }, width, height);
    } else {
      qrUrl = maybeDrawWhatsappQrBadge(ctx, input, width - 52 - 112, height - 42 - 112, 112);
    }

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: 44, top: headerY, right: width - 44, bottom: height - 16 }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 3. VERTICAL RIBBON FOOTER
  // ===========================================================================
  if (flyer.layoutId === "vertical-ribbon-footer") {
    const brandFont = sf(29);
    const headMaxFont = sf(isSquare ? 74 : isTall ? 104 : 92);
    const pricePillFont = sf(isSquare ? 40 : 46);
    const pricePillH = Math.max(isSquare ? 68 : 76, pricePillFont + 28);
    const subFont = sf(isSquare ? 30 : 34);
    const footAgencyFont = sf(isSquare ? 30 : 32);
    const footAgentFont = sf(isSquare ? 28 : 30);
    const footWaFont = sf(isSquare ? 27 : 29);
    const featFont = sf(isSquare ? 29 : 32);
    const tagFont = sf(isSquare ? 29 : 30);
    const tagBarH = Math.max(58, tagFont + 26);

    // Warm paper canvas
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Wide central vertical blockColor ribbon descending straight from y = 0
    const ribbonW = Math.round(width * 0.64);
    const ribbonX = Math.round((width - ribbonW) / 2);
    const ribStartY = isSquare ? 20 : isTall ? 60 : 34;

    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: ribbonW - 56,
      maxLines: 2,
      maxFontSize: headMaxFont,
      minFontSize: mf(44, headMaxFont),
      fontWeight: 700,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.07,
    });

    const pricePillY = ribStartY + headLayout.totalHeight + (isSquare ? 12 : 16);
    const subY = pricePillY + pricePillH + (isSquare ? 10 : 14);
    const photoY = subY + subFont + (isSquare ? 20 : 28);
    const ribbonH = Math.max(
      Math.round(height * (isSquare ? 0.40 : isTall ? 0.36 : 0.38)),
      photoY + (isSquare ? 48 : 72),
    );

    ctx.save();
    ctx.fillStyle = palette.blockColor;
    fillRoundedRect(ctx, ribbonX, 0, ribbonW, ribbonH, [0, 0, 28, 28]);
    ctx.restore();

    // Top-left brand mark wrapped cleanly onto 2-3 proportional lines (zero horizontal squish)
    const topPad = isSquare ? 22 : isTall ? 54 : 32;
    const topBrandX = 22;
    const topBrandMaxW = Math.max(120, ribbonX - topBrandX - 12);
    const topBrandAvailH = Math.max(MIN_FONT_SIZE * 3 + 12, photoY - topPad - 12);
    const topBrandLayout = fitHeightAwareLines(ctx, agency, {
      maxWidth: topBrandMaxW,
      maxHeight: topBrandAvailH,
      maxLines: 3,
      maxFontSize: brandFont,
      fontWeight: 700,
      fontFamily: theme.bodyFontFamily,
      lineHeightRatio: 1.12,
    });
    ctx.save();
    ctx.font = topBrandLayout.font;
    ctx.fillStyle = palette.ink;
    drawLines(
      ctx,
      topBrandLayout.lines,
      topBrandX,
      topPad,
      topBrandLayout.lineHeight,
      topBrandMaxW,
      makeBounds(topBrandX - 4, topPad - 2, ribbonX - 8, topPad + topBrandLayout.totalHeight + 8),
      { align: "left" },
    );
    ctx.restore();

    // Giant 2-line serif headline + inline accent keyword/price pill inside central vertical ribbon
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = palette.blockText;
    drawLines(
      ctx,
      headLayout.lines,
      width / 2,
      ribStartY,
      headLayout.lineHeight,
      ribbonW - 56,
      makeBounds(ribbonX + 20, ribStartY - 4, ribbonX + ribbonW - 20, ribStartY + headLayout.totalHeight + 10),
      { align: "center" },
    );
    ctx.restore();

    // Inline accent-highlighted price pill inside ribbon
    ctx.save();
    const priceFit = fitSingleLineFontSize(
      ctx,
      priceText,
      ribbonW - 44 - 28,
      pricePillFont,
      800,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const pricePillW = Math.min(ribbonW - 44, Math.max(250, Math.ceil(priceFit.width) + 64));
    const pricePillX = Math.round(width / 2 - pricePillW / 2);
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, pricePillX, pricePillY, pricePillW, pricePillH, 999);
    ctx.fillStyle = palette.accentText;
    ctx.font = priceFit.font;
    drawClampedText(ctx, priceText, width / 2, pricePillY + Math.round((pricePillH - priceFit.fontSize) / 2), {
      align: "center",
      baseline: "top",
      maxWidth: pricePillW - 28,
      bounds: makeBounds(pricePillX + 12, pricePillY, pricePillX + pricePillW - 12, pricePillY + pricePillH),
    });
    ctx.restore();

    ctx.save();
    ctx.font = buildFontString(600, subFont, theme.bodyFontFamily);
    ctx.fillStyle = hexToRgba(palette.blockText, 0.90);
    drawFittedSingleLineText(ctx, kicker, width / 2, subY, {
      align: "center",
      baseline: "top",
      maxWidth: ribbonW - 52,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(ribbonX + 20, subY - 2, ribbonX + ribbonW - 20, subY + subFont + 8),
    });
    ctx.restore();

    // Elevated white-rimmed hero photo overlapping bottom of the vertical ribbon
    const boxX = 52;
    const boxW = width - 104;
    const leftColW = Math.round(boxW * 0.37);
    const leftTextMaxW = leftColW - 36;
    const footAgencyLayout = fitTextLines(ctx, agency, {
      maxWidth: leftTextMaxW,
      maxLines: 2,
      maxFontSize: footAgencyFont,
      minFontSize: MIN_FONT_SIZE,
      fontWeight: 800,
      fontFamily: theme.bodyFontFamily,
      lineHeightRatio: 1.12,
    });
    const minLeftColH = footAgencyLayout.totalHeight + 10 + footAgentFont + 10 + footWaFont + 44;
    const minGridH = Math.max(featFont * 2 + 88, Math.round(MIN_FONT_SIZE * 1.10) * 4 + 72);
    const footerBoxH = showFooter
      ? Math.max(isSquare ? 198 : isTall ? 256 : 228, minLeftColH, minGridH)
      : 0;
    const tagBarBottom = height - (isSquare ? 18 : isTall ? 44 : 24);
    const tagBarY = tagBarBottom - tagBarH;
    const footerBoxY = showFooter ? tagBarY - footerBoxH - 16 : tagBarY;

    const photoX = 52;
    const photoW = width - 104;
    const photoH = Math.max(200, (showFooter ? footerBoxY + 20 : tagBarY - 18) - photoY);

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#FFFFFF";
    fillRoundedRect(ctx, photoX - 8, photoY - 8, photoW + 16, photoH + 16, 26);
    ctx.restore();

    const mediaDrawRect = drawFlyerMediaInRect(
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
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Thick white-bordered solid blockColor footer box with brand left + 2x2 vector icon feature/spec grid right
    let footerBox: BoundingBox | null = null;
    let qrUrl: string | undefined;
    if (showFooter) {
      ctx.save();
      ctx.fillStyle = palette.blockColor;
      fillRoundedRect(ctx, boxX, footerBoxY, boxW, footerBoxH, 22);
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 6;
      strokeRoundedRect(ctx, boxX, footerBoxY, boxW, footerBoxH, 22);

      const divX = boxX + leftColW;
      ctx.fillStyle = hexToRgba(palette.blockText, 0.22);
      ctx.fillRect(divX, footerBoxY + 24, 2, footerBoxH - 48);

      // Left brand + contact (vertically balanced inside footerBoxH, agency wraps cleanly to 2 lines)
      const leftGap = footAgencyLayout.lines.length > 1 ? 8 : 12;
      const leftStackH = footAgencyLayout.totalHeight + leftGap + footAgentFont + leftGap + footWaFont;
      const leftStartY = footerBoxY + Math.max(16, Math.round((footerBoxH - leftStackH) / 2));
      const leftAgentY = leftStartY + footAgencyLayout.totalHeight + leftGap;
      const leftWaY = leftAgentY + footAgentFont + leftGap;

      ctx.fillStyle = palette.accent;
      ctx.font = footAgencyLayout.font;
      drawLines(
        ctx,
        footAgencyLayout.lines,
        boxX + 22,
        leftStartY,
        footAgencyLayout.lineHeight,
        leftTextMaxW,
        makeBounds(boxX + 18, leftStartY - 2, divX - 10, leftStartY + footAgencyLayout.totalHeight + 6),
        { align: "left" },
      );

      ctx.fillStyle = palette.blockText;
      ctx.font = buildFontString(700, footAgentFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, agentName, boxX + 22, leftAgentY, {
        align: "left",
        baseline: "top",
        maxWidth: leftTextMaxW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(boxX + 18, leftAgentY - 2, divX - 10, leftAgentY + footAgentFont + 6),
      });

      ctx.fillStyle = hexToRgba(palette.blockText, 0.88);
      ctx.font = buildFontString(600, footWaFont, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, whatsapp, boxX + 22, leftWaY, {
        align: "left",
        baseline: "top",
        maxWidth: leftTextMaxW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(boxX + 18, leftWaY - 2, divX - 10, footerBoxY + footerBoxH - 12),
      });

      // Right 2x2 vector icon feature/spec grid (skip blank rows when specs + features < 4)
      const gridX = divX + 18;
      const gridW = boxX + boxW - gridX - 18;
      const cellW = gridW / 2;
      const cellH = (footerBoxH - 28) / 2;
      const gridItems: Array<{ icon: FlyerVectorIcon; text: string; label?: string; value?: string }> = [
        ...specs
          .map((sp, idx) => ({
            icon: iconForSpecLabel(sp.label, idx),
            text: `${sp.label} ${sp.value}`.trim(),
            label: sp.label.trim(),
            value: sp.value.trim(),
          }))
          .filter((item) => item.text.length > 0),
        ...features
          .map((feat) => ({
            icon: "check" as FlyerVectorIcon,
            text: feat.trim(),
          }))
          .filter((item) => item.text.length > 0),
      ].slice(0, 4);

      for (let i = 0; i < gridItems.length; i += 1) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = gridX + col * cellW;
        const cy = footerBoxY + 14 + row * cellH;
        const iconCy = cy + cellH / 2;
        drawFlyerVectorIcon(ctx, gridItems[i].icon, cx + 17, iconCy, 30, palette.accent);

        const cellTextX = cx + 42;
        const cellTextMaxW = Math.max(80, cellW - 48);
        const cellBounds = makeBounds(cx + 38, cy + 2, cx + cellW - 4, cy + cellH - 2);
        const item = gridItems[i];
        const singleFit = fitSingleLineFontSize(
          ctx,
          item.text,
          cellTextMaxW,
          featFont,
          600,
          theme.bodyFontFamily,
          MIN_FONT_SIZE,
        );
        ctx.fillStyle = palette.blockText;
        if (singleFit.width <= cellTextMaxW) {
          ctx.font = singleFit.font;
          drawClampedText(ctx, item.text, cellTextX, Math.round(iconCy - singleFit.fontSize / 2), {
            align: "left",
            baseline: "top",
            maxWidth: cellTextMaxW,
            bounds: cellBounds,
          });
        } else if (item.label && item.value) {
          const lineRatio = 1.08;
          const pairMaxFont = clampFontForLineCount(featFont, 2, cellH - 8, lineRatio);
          const fLabel = fitSingleLineFontSize(
            ctx,
            item.label,
            cellTextMaxW,
            pairMaxFont,
            600,
            theme.bodyFontFamily,
            MIN_FONT_SIZE,
          );
          const fValue = fitSingleLineFontSize(
            ctx,
            item.value,
            cellTextMaxW,
            pairMaxFont,
            700,
            theme.bodyFontFamily,
            MIN_FONT_SIZE,
          );
          const chosenSize = Math.min(fLabel.fontSize, fValue.fontSize);
          const lineH = Math.round(chosenSize * lineRatio);
          const pairStartY = cy + Math.max(4, Math.round((cellH - lineH * 2) / 2));
          ctx.font = buildFontString(600, chosenSize, theme.bodyFontFamily);
          drawClampedText(ctx, item.label, cellTextX, pairStartY, {
            align: "left",
            baseline: "top",
            maxWidth: cellTextMaxW,
            bounds: cellBounds,
          });
          ctx.font = buildFontString(700, chosenSize, theme.bodyFontFamily);
          drawClampedText(ctx, item.value, cellTextX, pairStartY + lineH, {
            align: "left",
            baseline: "top",
            maxWidth: cellTextMaxW,
            bounds: cellBounds,
          });
        } else {
          const cellLayout = fitHeightAwareLines(ctx, item.text, {
            maxWidth: cellTextMaxW,
            maxHeight: cellH - 8,
            maxLines: 2,
            maxFontSize: featFont,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.08,
          });
          const textStartY = cy + Math.max(4, Math.round((cellH - cellLayout.totalHeight) / 2));
          ctx.font = cellLayout.font;
          drawLines(ctx, cellLayout.lines, cellTextX, textStartY, cellLayout.lineHeight, cellTextMaxW, cellBounds, {
            align: "left",
          });
        }
      }
      ctx.restore();

      footerBox = clampBox({ left: boxX, top: footerBoxY, right: boxX + boxW, bottom: tagBarBottom }, width, height);
    }

    // Bottom rounded pill tagline bar
    const tagPillX = 76;
    const tagPillW = width - 152;
    ctx.save();
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, tagPillX, tagBarY, tagPillW, tagBarH, 999);
    ctx.fillStyle = palette.accentText;
    ctx.font = buildFontString(700, tagFont, theme.bodyFontFamily);
    drawFittedSingleLineText(ctx, `${ctaText} · ${installmentText}`, width / 2, tagBarY + Math.round((tagBarH - tagFont) / 2), {
      align: "center",
      baseline: "top",
      maxWidth: tagPillW - 44,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(tagPillX + 16, tagBarY, tagPillX + tagPillW - 16, tagBarY + tagBarH),
    });
    ctx.restore();

    qrUrl = maybeDrawWhatsappQrBadge(ctx, input, width - 64 - 108, photoY + 18, 108);

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: photoX, top: 0, right: photoX + photoW, bottom: tagBarBottom }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 4. PAYMENT MILESTONE PILLARS
  // ===========================================================================
  if (flyer.layoutId === "payment-milestone-pillars") {
    const brandFont = sf(30);
    const headMaxFont = sf(isSquare ? 64 : isTall ? 90 : 78);
    const chamberTopFont = sf(isSquare ? 27 : 29);
    const chamberValFont = sf(isSquare ? 42 : 50);
    const subPillFont = sf(isSquare ? 30 : 32);
    const pinTimeFont = sf(32);
    const pinLabelFont = sf(isSquare ? 29 : 30);
    const footerFont = sf(isSquare ? 30 : 32);

    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: width - 96,
      maxLines: 2,
      maxFontSize: headMaxFont,
      minFontSize: mf(40, headMaxFont),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.07,
    });

    const barX = 40;
    const barW = width - 80;
    const chamberW = barW / 3;
    const chamberGap = isSquare ? 8 : 10;
    const rightChamber = resolveMilestoneRightChamber(specs, input.propertySpec, badgeText, isId);
    const chambers = [
      { top: isId ? "HARGA" : "PRICE", val: priceText, topColor: "#64748B", valColor: "#0F172A" },
      { top: isId ? "CICILAN" : "MONTHLY", val: installmentText, topColor: palette.accent, valColor: palette.blockText },
      { top: rightChamber.top, val: rightChamber.val, topColor: palette.inkMuted, valColor: palette.ink },
    ];
    const singleLineMinFloor = Math.max(MIN_FONT_SIZE, Math.round(chamberValFont * 0.56));
    const chamberLayouts: FittedTextLayout[] = chambers.map((ch, i) => {
      const padLeft = i === 0 ? 28 : i === 1 ? 24 : 14;
      const padRight = i === 2 ? 28 : i === 1 ? 24 : 14;
      const innerMaxW = Math.max(120, chamberW - padLeft - padRight);
      const single = fitSingleLineFontSize(
        ctx,
        ch.val,
        innerMaxW,
        chamberValFont,
        800,
        theme.headingFontFamily,
        MIN_FONT_SIZE,
      );
      if (single.width <= innerMaxW && single.fontSize >= singleLineMinFloor) {
        return {
          lines: [ch.val],
          fontSize: single.fontSize,
          font: single.font,
          lineHeight: single.fontSize,
          totalHeight: single.fontSize,
          maxLineWidth: single.width,
        };
      }
      return fitTextLines(ctx, ch.val, {
        maxWidth: innerMaxW,
        maxLines: 2,
        maxFontSize: Math.min(chamberValFont, sf(36)),
        minFontSize: MIN_FONT_SIZE,
        fontWeight: 800,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: 1.12,
      });
    });
    const maxChamberValH = Math.max(chamberValFont, ...chamberLayouts.map((l) => l.totalHeight));

    const topStartY = isSquare ? 20 : isTall ? 58 : 30;
    const headY = topStartY + brandFont + (isSquare ? 8 : 12);
    const barY = headY + headLayout.totalHeight + (isSquare ? 12 : 20);
    const barH = Math.max(
      isSquare ? 122 : 140,
      chamberTopFont + chamberGap + maxChamberValH + (isSquare ? 34 : 42),
    );
    const subPillY = barY + barH + (isSquare ? 10 : 14);
    const subPillH = Math.max(54, subPillFont + 24);
    const leaderTopY = subPillY + subPillH + (isSquare ? 14 : isTall ? 38 : 24);
    const chipH = Math.max(isSquare ? 88 : 94, pinTimeFont + pinLabelFont + 28);
    const footerH = showFooter ? Math.max(96, footerFont + 58) : 0;
    const photoTop = Math.min(
      height - footerH - (isSquare ? 260 : 360),
      Math.max(
        Math.round(height * (isSquare ? 0.50 : isTall ? 0.48 : 0.49)),
        leaderTopY + Math.round(chipH * 0.55),
      ),
    );

    // Clean mist/sky backdrop
    ctx.save();
    const mistBg = ctx.createLinearGradient(0, 0, 0, Math.min(height, photoTop + 140));
    mistBg.addColorStop(0, palette.paper);
    mistBg.addColorStop(1, palette.paperAlt);
    ctx.fillStyle = mistBg;
    ctx.fillRect(0, 0, width, height);

    // Subtle architectural skyline hairlines in sky background
    ctx.strokeStyle = palette.borderSubtle;
    ctx.lineWidth = 1.5;
    const skylineBaseY = Math.round(photoTop + 48);
    ctx.beginPath();
    ctx.moveTo(0, skylineBaseY);
    ctx.lineTo(140, skylineBaseY);
    ctx.lineTo(140, skylineBaseY - 90);
    ctx.lineTo(240, skylineBaseY - 90);
    ctx.lineTo(240, skylineBaseY - 40);
    ctx.lineTo(390, skylineBaseY - 40);
    ctx.lineTo(390, skylineBaseY - 135);
    ctx.lineTo(520, skylineBaseY - 135);
    ctx.lineTo(520, skylineBaseY - 65);
    ctx.lineTo(710, skylineBaseY - 65);
    ctx.lineTo(710, skylineBaseY - 120);
    ctx.lineTo(840, skylineBaseY - 120);
    ctx.lineTo(840, skylineBaseY - 48);
    ctx.lineTo(width, skylineBaseY - 48);
    ctx.stroke();
    ctx.restore();

    // Lower hero building photo
    const mediaDrawRect = drawFlyerMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      0,
      photoTop,
      width,
      Math.max(200, height - photoTop - footerH),
      {
        radius: 0,
        focalPoint,
        gradeConfig,
        palette,
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Soft mist blend into upper edge of hero photo
    ctx.save();
    const roofFade = ctx.createLinearGradient(0, photoTop, 0, photoTop + 110);
    roofFade.addColorStop(0, palette.paperAlt);
    roofFade.addColorStop(0.45, hexToRgba(palette.paperAlt, 0.6));
    roofFade.addColorStop(1, hexToRgba(palette.paperAlt, 0));
    ctx.fillStyle = roofFade;
    ctx.fillRect(0, photoTop, width, 110);
    ctx.restore();

    // Top brand & unit summary
    ctx.save();
    ctx.font = buildFontString(700, brandFont, theme.bodyFontFamily);
    ctx.fillStyle = palette.accent;
    drawFittedSingleLineText(ctx, `${agency} · ${campaignLabel}`, width / 2, topStartY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 96,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(44, topStartY - 2, width - 44, topStartY + brandFont + 8),
    });
    ctx.restore();

    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = palette.ink;
    drawLines(
      ctx,
      headLayout.lines,
      width / 2,
      headY,
      headLayout.lineHeight,
      width - 96,
      makeBounds(44, headY - 4, width - 44, headY + headLayout.totalHeight + 12),
      { align: "center" },
    );
    ctx.restore();

    // Segmented 3-chamber stadium KPR / Milestone pill bar
    const barRadius = Math.round(barH / 2);

    ctx.save();
    // Left white chamber
    ctx.fillStyle = "#FFFFFF";
    fillRoundedRect(ctx, barX, barY, chamberW + 2, barH, [barRadius, 0, 0, barRadius]);
    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, barX, barY, chamberW + 2, barH, [barRadius, 0, 0, barRadius]);

    // Center solid blockColor chamber
    ctx.fillStyle = palette.blockColor;
    ctx.fillRect(barX + chamberW, barY, chamberW, barH);

    // Right outlined chamber
    ctx.fillStyle = palette.paper;
    fillRoundedRect(ctx, barX + chamberW * 2, barY, chamberW, barH, [0, barRadius, barRadius, 0]);
    ctx.strokeStyle = palette.blockColor;
    ctx.lineWidth = 2.5;
    strokeRoundedRect(ctx, barX + chamberW * 2, barY, chamberW, barH, [0, barRadius, barRadius, 0]);

    for (let i = 0; i < 3; i += 1) {
      const cx = barX + i * chamberW;
      const padLeft = i === 0 ? 28 : i === 1 ? 24 : 14;
      const padRight = i === 2 ? 28 : i === 1 ? 24 : 14;
      const innerLeft = cx + padLeft;
      const innerRight = cx + chamberW - padRight;
      const centerX = (innerLeft + innerRight) / 2;
      const innerMaxW = Math.max(120, innerRight - innerLeft);
      const valLayout = chamberLayouts[i];
      const stackGap = valLayout.lines.length > 1 ? Math.max(5, chamberGap - 2) : chamberGap;
      const stackH = chamberTopFont + stackGap + valLayout.totalHeight;
      const topY = barY + Math.max(10, Math.round((barH - stackH) / 2));
      const valY = topY + chamberTopFont + stackGap;

      ctx.font = buildFontString(700, chamberTopFont, theme.monoFontFamily);
      ctx.fillStyle = chambers[i].topColor;
      drawFittedSingleLineText(ctx, chambers[i].top, centerX, topY, {
        align: "center",
        baseline: "top",
        maxWidth: innerMaxW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(innerLeft, barY + 6, innerRight, topY + chamberTopFont + 6),
      });
      ctx.font = valLayout.font;
      ctx.fillStyle = chambers[i].valColor;
      drawLines(
        ctx,
        valLayout.lines,
        centerX,
        valY,
        valLayout.lineHeight,
        innerMaxW,
        makeBounds(innerLeft, valY - 4, innerRight, barY + barH - 6),
        { align: "center" },
      );
    }
    ctx.restore();

    // Centered promo sub-pill beneath 3-chamber bar
    ctx.save();
    const subPillFit = fitSingleLineFontSize(
      ctx,
      badgeText,
      barW - 64,
      subPillFont,
      700,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const subPillW = Math.min(barW - 32, Math.max(280, Math.ceil(subPillFit.width) + 64));
    const subPillX = Math.round(width / 2 - subPillW / 2);
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, subPillX, subPillY, subPillW, subPillH, 999);
    ctx.fillStyle = palette.accentText;
    ctx.font = subPillFit.font;
    drawClampedText(ctx, badgeText, width / 2, subPillY + Math.round((subPillH - subPillFit.fontSize) / 2), {
      align: "center",
      baseline: "top",
      maxWidth: subPillW - 32,
      bounds: makeBounds(subPillX + 12, subPillY, subPillX + subPillW - 12, subPillY + subPillH),
    });
    ctx.restore();

    // 3-4 orthogonal L-shaped architectural leader-line callouts descending to hero building roofline
    const activePins = pins.slice(0, Math.min(4, Math.max(3, pins.length)));
    const pinCount = activePins.length;
    const outerPad = 32;
    const colSpan = (width - outerPad * 2) / pinCount;
    const chipGap = 12;
    const chipStackH = pinTimeFont + 6 + pinLabelFont;

    for (let i = 0; i < pinCount; i += 1) {
      const pin = activePins[i];
      const chipW = Math.floor(colSpan - chipGap);
      const chipX = Math.round(outerPad + i * colSpan + chipGap / 2);
      const staggerY = i % 2 === 1 ? (isSquare ? 16 : 32) : 0;
      const chipY = leaderTopY + staggerY;
      const anchorX = chipX + Math.round(chipW * 0.5);
      const elbowX = anchorX + (i < pinCount / 2 ? 14 : -14);
      const targetY = Math.min(
        height - footerH - 48,
        Math.max(chipY + chipH + 44, photoTop + (isSquare ? 112 : 140) + (i % 2) * 38),
      );

      // Orthogonal L-shaped architectural leader line descending to roofline
      ctx.save();
      ctx.strokeStyle = palette.blockColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(anchorX, chipY + chipH);
      ctx.lineTo(anchorX, chipY + chipH + 22);
      ctx.lineTo(elbowX, chipY + chipH + 22);
      ctx.lineTo(elbowX, targetY);
      ctx.stroke();

      // Target anchor dot on roofline
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(elbowX, targetY, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(elbowX, targetY, 5, 0, Math.PI * 2);
      ctx.fill();

      // Callout chip
      ctx.fillStyle = hexToRgba(palette.paper, 0.95);
      fillRoundedRect(ctx, chipX, chipY, chipW, chipH, 16);
      ctx.strokeStyle = palette.blockColor;
      ctx.lineWidth = 2;
      strokeRoundedRect(ctx, chipX, chipY, chipW, chipH, 16);

      const chipTimeY = chipY + Math.round((chipH - chipStackH) / 2);
      const chipLabelY = chipTimeY + pinTimeFont + 6;

      ctx.fillStyle = palette.accent;
      ctx.font = buildFontString(800, pinTimeFont, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, pin.timeOrDistance, chipX + chipW / 2, chipTimeY, {
        align: "center",
        baseline: "top",
        maxWidth: chipW - 18,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(chipX + 6, chipY + 4, chipX + chipW - 6, chipTimeY + pinTimeFont + 4),
      });

      ctx.fillStyle = palette.ink;
      ctx.font = buildFontString(600, pinLabelFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, pin.label, chipX + chipW / 2, chipLabelY, {
        align: "center",
        baseline: "top",
        maxWidth: chipW - 18,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(chipX + 6, chipLabelY - 2, chipX + chipW - 6, chipY + chipH - 4),
      });
      ctx.restore();
    }

    // Clean bottom contact strip
    let footerBox: BoundingBox | null = null;
    if (showFooter) {
      const stripY = height - footerH;
      const stripTextY = stripY + Math.round((footerH - footerFont) / 2);
      ctx.save();
      ctx.fillStyle = palette.blockColor;
      ctx.fillRect(0, stripY, width, footerH);
      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, stripY, width, 4);

      ctx.fillStyle = palette.accent;
      ctx.font = buildFontString(800, footerFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, ctaText, 44, stripTextY, {
        align: "left",
        baseline: "top",
        maxWidth: width * 0.42,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(40, stripY + 8, width * 0.48, height - 8),
      });

      drawStackedOrInlineContact(ctx, {
        primary: whatsapp,
        secondary: agency,
        x: width - 44,
        barY: stripY + 4,
        barH: footerH - 4,
        maxWidth: width * 0.50,
        bounds: makeBounds(width * 0.48, stripY + 6, width - 40, height - 6),
        fontSize: footerFont,
        primaryFontFamily: theme.monoFontFamily,
        secondaryFontFamily: theme.bodyFontFamily,
        primaryColor: palette.blockText,
        secondaryColor: hexToRgba(palette.blockText, 0.86),
        align: "right",
      });
      ctx.restore();
      footerBox = clampBox({ left: 0, top: stripY, right: width, bottom: height }, width, height);
    }

    const qrUrl = maybeDrawWhatsappQrBadge(ctx, input, width - 44 - 108, height - footerH - 124, 108);

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: outerPad, top: topStartY, right: width - outerPad, bottom: height - 16 }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 5. GLASS FEATURE SIDEBAR
  // ===========================================================================
  if (flyer.layoutId === "glass-feature-sidebar") {
    const brandFont = sf(30);
    const headMaxFont = sf(isSquare ? 66 : isTall ? 94 : 82);
    const subMaxFont = sf(isSquare ? 30 : 34);
    const priceCapFont = sf(isSquare ? 28 : 30);
    const priceFont = sf(isSquare ? 58 : 68);
    const installFont = sf(isSquare ? 28 : 30);
    const sideHeaderFont = sf(isSquare ? 30 : 32);
    const sideValFont = sf(isSquare ? 30 : 32);
    const sideSubFont = sf(isSquare ? 27 : 28);
    const ctaFont = sf(isSquare ? 31 : 33);
    const contactFont = sf(isSquare ? 29 : 31);

    // Full-bleed hero photo
    const mediaDrawRect = drawFlyerMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      0,
      0,
      width,
      height,
      {
        radius: 0,
        focalPoint,
        gradeConfig,
        palette,
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Airy sky gradient overlay at top + subtle bottom contact scrim
    ctx.save();
    const topSky = ctx.createLinearGradient(0, 0, 0, height * 0.56);
    topSky.addColorStop(0, hexToRgba(palette.atmosphericTop, 0.90));
    topSky.addColorStop(0.55, hexToRgba(palette.atmosphericTop, 0.56));
    topSky.addColorStop(1, hexToRgba(palette.atmosphericTop, 0));
    ctx.fillStyle = topSky;
    ctx.fillRect(0, 0, width, height * 0.56);

    const botScrim = ctx.createLinearGradient(0, height * 0.76, 0, height);
    botScrim.addColorStop(0, "rgba(10, 15, 26, 0)");
    botScrim.addColorStop(1, "rgba(10, 15, 26, 0.90)");
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height * 0.76, width, height * 0.24);

    // Subtle geometric dot-matrix accents in upper-left
    ctx.fillStyle = hexToRgba(palette.accent, 0.42);
    const dotOriginX = 48;
    const dotOriginY = isSquare ? 26 : isTall ? 64 : 38;
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        ctx.beginPath();
        ctx.arc(dotOriginX + c * 16, dotOriginY + r * 14, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    const sidebarW = 372;
    const sidebarX = width - 40 - sidebarW;
    const leftX = 48;
    const leftW = sidebarX - leftX - 26;

    // Left-aligned brand, bold stacked headline & copy
    let leftY = dotOriginY + 46;
    ctx.save();
    const eyebrowInline = `${agency} · ${campaignLabel}`;
    const eyebrowFit = fitSingleLineFontSize(
      ctx,
      eyebrowInline,
      leftW,
      brandFont,
      700,
      theme.monoFontFamily,
      MIN_FONT_SIZE,
    );
    ctx.fillStyle = palette.accent;
    if (eyebrowFit.width <= leftW) {
      ctx.font = eyebrowFit.font;
      drawClampedText(ctx, eyebrowInline, leftX, leftY, {
        align: "left",
        baseline: "top",
        maxWidth: leftW,
        bounds: makeBounds(leftX, leftY - 2, leftX + leftW, leftY + eyebrowFit.fontSize + 8),
      });
      leftY += eyebrowFit.fontSize + 10;
    } else {
      const f1 = drawFittedSingleLineText(ctx, agency, leftX, leftY, {
        align: "left",
        baseline: "top",
        maxWidth: leftW,
        fontSize: Math.min(brandFont, sf(28)),
        minFontSize: MIN_FONT_SIZE,
        fontWeight: 700,
        fontFamily: theme.monoFontFamily,
        bounds: makeBounds(leftX, leftY - 2, leftX + leftW, leftY + brandFont + 8),
      });
      const line2Y = leftY + f1 + 4;
      ctx.fillStyle = hexToRgba(palette.accent, 0.92);
      const f2 = drawFittedSingleLineText(ctx, campaignLabel, leftX, line2Y, {
        align: "left",
        baseline: "top",
        maxWidth: leftW,
        fontSize: Math.max(MIN_FONT_SIZE, Math.min(brandFont - 2, sf(26))),
        minFontSize: MIN_FONT_SIZE,
        fontWeight: 700,
        fontFamily: theme.monoFontFamily,
        bounds: makeBounds(leftX, line2Y - 2, leftX + leftW, line2Y + brandFont + 8),
      });
      leftY = line2Y + f2 + 10;
    }
    ctx.restore();

    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: leftW,
      maxLines: 3,
      maxFontSize: headMaxFont,
      minFontSize: mf(42, headMaxFont),
      fontWeight: 800,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.07,
    });
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = "#FFFFFF";
    drawLines(
      ctx,
      headLayout.lines,
      leftX,
      leftY,
      headLayout.lineHeight,
      leftW,
      makeBounds(leftX, leftY - 4, leftX + leftW, leftY + headLayout.totalHeight + 12),
      { align: "left", shadow: { color: "rgba(0,0,0,0.45)", blur: 14, offsetY: 3 } },
    );
    ctx.restore();
    leftY += headLayout.totalHeight + (isSquare ? 12 : 16);

    const subLayout = fitTextLines(ctx, subheadline, {
      maxWidth: leftW,
      maxLines: 2,
      maxFontSize: subMaxFont,
      minFontSize: MIN_FONT_SIZE,
      fontWeight: 500,
      fontFamily: theme.bodyFontFamily,
      lineHeightRatio: 1.20,
    });
    ctx.save();
    ctx.font = subLayout.font;
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    drawLines(
      ctx,
      subLayout.lines,
      leftX,
      leftY,
      subLayout.lineHeight,
      leftW,
      makeBounds(leftX, leftY - 2, leftX + leftW, leftY + subLayout.totalHeight + 10),
      { align: "left" },
    );
    ctx.restore();
    leftY += subLayout.totalHeight + (isSquare ? 18 : isTall ? 44 : 28);

    // Floating frosted glass "Price Start From" rounded card with double white rim above roofline
    const ctaPillH = Math.max(66, ctaFont + 28);
    const ctaPillY = height - ctaPillH - (isSquare ? 20 : 26);
    const willShowQr = Boolean(input.flyer.showWhatsappQr ?? input.brandKit.showWhatsappQr);
    const qrSize = 108;
    const qrY = (showFooter ? ctaPillY - 14 : height - 32) - qrSize;

    const cardPadY = isSquare ? 22 : 26;
    const cardGap1 = isSquare ? 10 : 12;
    const cardGap2 = isSquare ? 12 : 14;
    const priceCardH = cardPadY * 2 + priceCapFont + cardGap1 + priceFont + cardGap2 + installFont;
    const priceCardW = Math.min(leftW, 564);
    const maxPriceCardY = (willShowQr ? qrY - 14 : (showFooter ? ctaPillY - 18 : height - 32)) - priceCardH;
    const priceCardY = Math.max(dotOriginY + 200, Math.min(leftY, maxPriceCardY));

    ctx.save();
    // Outer translucent white rim
    ctx.strokeStyle = "rgba(255, 255, 255, 0.36)";
    ctx.lineWidth = 4;
    strokeRoundedRect(ctx, leftX - 6, priceCardY - 6, priceCardW + 12, priceCardH + 12, 28);
    // Frosted card fill + crisp inner white rim
    ctx.fillStyle = "rgba(15, 23, 42, 0.66)";
    fillRoundedRect(ctx, leftX, priceCardY, priceCardW, priceCardH, 24);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.84)";
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, leftX, priceCardY, priceCardW, priceCardH, 24);

    const capY = priceCardY + cardPadY;
    const heroPriceY = capY + priceCapFont + cardGap1;
    const instY = heroPriceY + priceFont + cardGap2;

    ctx.fillStyle = palette.accent;
    ctx.font = buildFontString(700, priceCapFont, theme.monoFontFamily);
    drawFittedSingleLineText(ctx, isId ? "HARGA MULAI DARI" : "PRICE START FROM", leftX + 26, capY, {
      align: "left",
      baseline: "top",
      maxWidth: priceCardW - 52,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(leftX + 20, capY - 4, leftX + priceCardW - 20, capY + priceCapFont + 6),
    });

    ctx.fillStyle = "#FFFFFF";
    ctx.font = buildFontString(800, priceFont, theme.headingFontFamily);
    drawFittedSingleLineText(ctx, priceText, leftX + 26, heroPriceY, {
      align: "left",
      baseline: "top",
      maxWidth: priceCardW - 52,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(leftX + 20, heroPriceY - 4, leftX + priceCardW - 20, heroPriceY + priceFont + 8),
    });

    ctx.fillStyle = "rgba(241, 245, 249, 0.92)";
    ctx.font = buildFontString(600, installFont, theme.bodyFontFamily);
    drawFittedSingleLineText(ctx, installmentText, leftX + 26, instY, {
      align: "left",
      baseline: "top",
      maxWidth: priceCardW - 52,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(leftX + 20, instY - 4, leftX + priceCardW - 20, priceCardY + priceCardH - 8),
    });
    ctx.restore();

    // Tall right-side vertical frosted glass "Property Features" sidebar
    const sidebarTop = dotOriginY;
    const bottomBarH = showFooter ? height - ctaPillY + 12 : 0;
    const sidebarMaxH = height - sidebarTop - bottomBarH - 22;
    const sidebarH = Math.min(sidebarMaxH, isSquare ? 740 : isTall ? 980 : 840);

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.68)";
    fillRoundedRect(ctx, sidebarX, sidebarTop, sidebarW, sidebarH, 28);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
    ctx.lineWidth = 2;
    strokeRoundedRect(ctx, sidebarX, sidebarTop, sidebarW, sidebarH, 28);

    ctx.fillStyle = palette.accent;
    ctx.font = buildFontString(800, sideHeaderFont, theme.monoFontFamily);
    const sideHeaderY = sidebarTop + 26;
    drawFittedSingleLineText(ctx, isId ? "FITUR PROPERTI" : "PROPERTY FEATURES", sidebarX + sidebarW / 2, sideHeaderY, {
      align: "center",
      baseline: "top",
      maxWidth: sidebarW - 32,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(sidebarX + 14, sideHeaderY - 4, sidebarX + sidebarW - 14, sideHeaderY + sideHeaderFont + 8),
    });

    const rowAreaTop = sideHeaderY + sideHeaderFont + 22;
    const rowH = Math.floor((sidebarH - (rowAreaTop - sidebarTop) - 18) / 4);
    const sidebarItems = [
      ...specs
        .map((sp, idx) => ({
          icon: iconForSpecLabel(sp.label, idx),
          title: sp.value.trim(),
          sub: sp.label.trim().toUpperCase(),
        }))
        .filter((item) => item.title.length > 0),
      ...features
        .map((feat) => ({
          icon: "check" as FlyerVectorIcon,
          title: feat.trim(),
          sub: isId ? "KEUNGGULAN" : "FEATURE",
        }))
        .filter((item) => item.title.length > 0),
    ].slice(0, 4);

    const rowStackH = sideSubFont + 8 + sideValFont;
    for (let i = 0; i < sidebarItems.length; i += 1) {
      const ry = rowAreaTop + i * rowH;
      if (i > 0) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
        ctx.fillRect(sidebarX + 24, ry, sidebarW - 48, 1.5);
      }

      const iconCx = sidebarX + 46;
      const iconCy = ry + Math.round(rowH / 2);
      ctx.fillStyle = hexToRgba(palette.accent, 0.22);
      ctx.beginPath();
      ctx.arc(iconCx, iconCy, 24, 0, Math.PI * 2);
      ctx.fill();
      drawFlyerVectorIcon(ctx, sidebarItems[i].icon, iconCx, iconCy, 26, palette.accent);

      const textStartY = ry + Math.round((rowH - rowStackH) / 2);
      const valStartY = textStartY + sideSubFont + 8;

      ctx.fillStyle = "rgba(226, 232, 240, 0.84)";
      ctx.font = buildFontString(700, sideSubFont, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, sidebarItems[i].sub, sidebarX + 84, textStartY, {
        align: "left",
        baseline: "top",
        maxWidth: sidebarW - 102,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(sidebarX + 80, ry + 6, sidebarX + sidebarW - 14, textStartY + sideSubFont + 4),
      });

      ctx.fillStyle = "#FFFFFF";
      ctx.font = buildFontString(800, sideValFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, sidebarItems[i].title, sidebarX + 84, valStartY, {
        align: "left",
        baseline: "top",
        maxWidth: sidebarW - 102,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(sidebarX + 80, valStartY - 2, sidebarX + sidebarW - 14, ry + rowH - 6),
      });
    }
    ctx.restore();

    // Bottom ctaText white pill & contact line
    let footerBox: BoundingBox | null = null;
    if (showFooter) {
      ctx.save();
      const ctaFit = fitSingleLineFontSize(
        ctx,
        ctaText,
        460 - 32,
        ctaFont,
        800,
        theme.bodyFontFamily,
        MIN_FONT_SIZE,
      );
      const pillW = Math.min(460, Math.max(280, Math.ceil(ctaFit.width) + 60));
      ctx.fillStyle = "#FFFFFF";
      fillRoundedRect(ctx, leftX, ctaPillY, pillW, ctaPillH, 999);
      ctx.fillStyle = "#0F172A";
      ctx.font = ctaFit.font;
      drawClampedText(ctx, ctaText, leftX + pillW / 2, ctaPillY + Math.round((ctaPillH - ctaFit.fontSize) / 2), {
        align: "center",
        baseline: "top",
        maxWidth: pillW - 32,
        bounds: makeBounds(leftX + 12, ctaPillY, leftX + pillW - 12, ctaPillY + ctaPillH),
      });

      drawStackedOrInlineContact(ctx, {
        primary: whatsapp,
        secondary: agentName,
        x: width - 44,
        barY: ctaPillY - 2,
        barH: ctaPillH + 4,
        maxWidth: width - (leftX + pillW) - 68,
        bounds: makeBounds(leftX + pillW + 16, ctaPillY - 4, width - 40, Math.min(height - 6, ctaPillY + ctaPillH + 4)),
        fontSize: contactFont,
        primaryFontFamily: theme.monoFontFamily,
        secondaryFontFamily: theme.bodyFontFamily,
        primaryColor: "#FFFFFF",
        secondaryColor: "rgba(241, 245, 249, 0.88)",
        align: "right",
      });
      ctx.restore();
      footerBox = clampBox({ left: leftX, top: ctaPillY, right: width - 40, bottom: ctaPillY + ctaPillH }, width, height);
    }

    const qrUrl = maybeDrawWhatsappQrBadge(ctx, input, leftX, qrY, qrSize);

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: leftX, top: dotOriginY, right: width - 40, bottom: height - 18 }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 6. MINIMAL CORNER OVERLAP
  // ===========================================================================
  if (flyer.layoutId === "minimal-corner-overlap") {
    const certFont = sf(28);
    const brandFont = sf(isSquare ? 36 : 42);
    const kickerFont = sf(29);
    const headMaxFont = sf(isSquare ? 64 : isTall ? 88 : 78);
    const cardLabelFont = sf(29);
    const priceFont = sf(isSquare ? 50 : 58);
    const installFont = sf(30);
    const specMaxFont = sf(isSquare ? 29 : 33);
    const footerFont = sf(isSquare ? 28 : 30);

    const footerH = showFooter ? Math.max(96, footerFont + 58) : 28;

    // Minimalist gallery paper
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, width, height);

    // Thin curved-corner architectural hairline framing (top-right & bottom-left)
    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = 2;
    const frameInset = 28;
    const cornerR = 44;
    // Top-right curved hairline bracket
    ctx.beginPath();
    ctx.moveTo(width * 0.56, frameInset);
    ctx.lineTo(width - frameInset - cornerR, frameInset);
    ctx.quadraticCurveTo(width - frameInset, frameInset, width - frameInset, frameInset + cornerR);
    ctx.lineTo(width - frameInset, height * 0.34);
    ctx.stroke();

    // Bottom-left curved hairline bracket
    const botBracketY = height - (showFooter ? footerH + 16 : 34);
    ctx.beginPath();
    ctx.moveTo(frameInset, height * 0.58);
    ctx.lineTo(frameInset, botBracketY - cornerR);
    ctx.quadraticCurveTo(frameInset, botBracketY, frameInset + cornerR, botBracketY);
    ctx.lineTo(width * 0.44, botBracketY);
    ctx.stroke();
    ctx.restore();

    // Top-left concise architectural certificate tag (never dump 49-char promoText!) + centered serif brand header
    const topY = isSquare ? 26 : isTall ? 66 : 38;
    const brandY = topY + certFont + (isSquare ? 8 : 12);
    const titleSpecCert = specs.find(
      (sp) => TITLE_SPEC_LABEL_RE.test(sp.label.trim()) && sp.value.trim().length > 0,
    )?.value.trim();
    const rawCertTag =
      input.propertySpec?.certificate?.trim() ||
      titleSpecCert ||
      (badgeText.length <= 24 ? badgeText : campaignLabel);
    const certMaxW = Math.round(width * 0.48);
    ctx.save();
    ctx.font = buildFontString(700, certFont, theme.monoFontFamily);
    ctx.fillStyle = palette.accent;
    drawFittedSingleLineText(ctx, rawCertTag.toUpperCase(), 52, topY, {
      align: "left",
      baseline: "top",
      maxWidth: certMaxW,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(48, topY - 2, 52 + certMaxW + 8, topY + certFont + 8),
    });

    ctx.font = buildFontString(700, brandFont, theme.headingFontFamily);
    ctx.fillStyle = palette.ink;
    drawFittedSingleLineText(ctx, agency, width / 2, brandY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 136,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(56, brandY - 4, width - 56, brandY + brandFont + 10),
    });
    ctx.restore();

    // Right-aligned tall rounded hero photo frame
    const photoTop = brandY + brandFont + (isSquare ? 16 : isTall ? 36 : 22);
    const photoBottom = height - footerH - (isSquare ? 24 : 38);
    const photoX = Math.round(width * 0.42);
    const photoW = width - photoX - 48;
    const photoH = Math.max(320, photoBottom - photoTop);

    const mediaDrawRect = drawFlyerMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      photoX,
      photoTop,
      photoW,
      photoH,
      {
        radius: 28,
        focalPoint,
        gradeConfig,
        palette,
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    ctx.save();
    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, photoX, photoTop, photoW, photoH, 28);
    ctx.restore();

    // Left bold 3-line headline + kicker
    const leftX = 52;
    const leftTextW = photoX - leftX - 20;
    const headTop = photoTop + (isSquare ? 10 : 28);

    ctx.save();
    ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
    ctx.fillStyle = palette.inkMuted;
    drawFittedSingleLineText(ctx, kicker, leftX, headTop, {
      align: "left",
      baseline: "top",
      maxWidth: leftTextW,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(leftX, headTop - 2, photoX - 14, headTop + kickerFont + 8),
    });
    ctx.restore();

    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: leftTextW,
      maxLines: 3,
      maxFontSize: headMaxFont,
      minFontSize: mf(40, headMaxFont),
      fontWeight: 700,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.08,
    });
    const headY = headTop + kickerFont + (isSquare ? 10 : 14);
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = palette.ink;
    drawLines(
      ctx,
      headLayout.lines,
      leftX,
      headY,
      headLayout.lineHeight,
      leftTextW,
      makeBounds(leftX, headY - 4, photoX - 14, headY + headLayout.totalHeight + 12),
      { align: "left" },
    );
    ctx.restore();

    // Overlapping left rounded blockColor callout card with bold underlined price & specs
    const cardW = Math.round(width * 0.54);
    const specMaxW = cardW - 56;
    const specParts = specs
      .slice(0, 3)
      .map((s) => `${s.label.trim()} ${tightenNumericSlash(s.value.trim())}`.trim())
      .filter(Boolean);
    const specLine = specParts.join(" · ");
    let specLayout: FittedTextLayout;
    const singleSpecFit = fitSingleLineFontSize(
      ctx,
      specLine,
      specMaxW,
      specMaxFont,
      600,
      theme.bodyFontFamily,
      Math.max(MIN_FONT_SIZE, specMaxFont - 3),
    );
    if (singleSpecFit.width <= specMaxW || specParts.length <= 1) {
      const lh = Math.round(singleSpecFit.fontSize * 1.18);
      specLayout = {
        lines: specLine ? [specLine] : [],
        fontSize: singleSpecFit.fontSize,
        font: singleSpecFit.font,
        lineHeight: lh,
        totalHeight: specLine ? lh : 0,
        maxLineWidth: Math.min(singleSpecFit.width, specMaxW),
      };
    } else {
      // Split cleanly at ` · ` separator boundary so numeric pairs like "KT/KM 4/4" never orphan digits
      const splitIdx = specParts.length === 3 ? 2 : 1;
      const row1 = specParts.slice(0, splitIdx).join(" · ");
      const row2 = specParts.slice(splitIdx).join(" · ");
      const f1 = fitSingleLineFontSize(ctx, row1, specMaxW, specMaxFont, 600, theme.bodyFontFamily, MIN_FONT_SIZE);
      const f2 = fitSingleLineFontSize(ctx, row2, specMaxW, specMaxFont, 600, theme.bodyFontFamily, MIN_FONT_SIZE);
      if (f1.width <= specMaxW && f2.width <= specMaxW) {
        const chosenSize = Math.min(f1.fontSize, f2.fontSize);
        const lh = Math.round(chosenSize * 1.18);
        const font = buildFontString(600, chosenSize, theme.bodyFontFamily);
        ctx.font = font;
        specLayout = {
          lines: [row1, row2],
          fontSize: chosenSize,
          font,
          lineHeight: lh,
          totalHeight: lh * 2,
          maxLineWidth: Math.max(ctx.measureText(row1).width, ctx.measureText(row2).width),
        };
      } else {
        specLayout = fitTextLines(ctx, specLine, {
          maxWidth: specMaxW,
          maxLines: 2,
          maxFontSize: specMaxFont,
          minFontSize: MIN_FONT_SIZE,
          fontWeight: 600,
          fontFamily: theme.bodyFontFamily,
          lineHeightRatio: 1.18,
        });
      }
    }

    const cardPadY = isSquare ? 22 : 28;
    const cardNeededH =
      cardPadY * 2 +
      cardLabelFont +
      10 +
      priceFont +
      24 +
      installFont +
      12 +
      specLayout.totalHeight;
    const cardH = Math.max(isSquare ? 280 : isTall ? 356 : 318, cardNeededH);
    const idealCardY = photoBottom - cardH - (isSquare ? 16 : 30);
    const headBottom = headY + headLayout.totalHeight;
    const cardY = Math.min(photoBottom - cardH - 6, Math.max(headBottom + 16, idealCardY));

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = palette.blockColor;
    fillRoundedRect(ctx, leftX, cardY, cardW, cardH, 24);
    ctx.shadowColor = "rgba(0, 0, 0, 0)";
    ctx.shadowBlur = 0;

    const cLabelY = cardY + cardPadY;
    const cPriceY = cLabelY + cardLabelFont + 10;
    const cUnderlineY = cPriceY + priceFont + 8;
    const cInstY = cUnderlineY + 16;
    const cSpecY = cInstY + installFont + 12;

    ctx.fillStyle = palette.accent;
    ctx.font = buildFontString(700, cardLabelFont, theme.monoFontFamily);
    drawFittedSingleLineText(ctx, campaignLabel, leftX + 28, cLabelY, {
      align: "left",
      baseline: "top",
      maxWidth: cardW - 56,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(leftX + 22, cLabelY - 4, leftX + cardW - 22, cLabelY + cardLabelFont + 6),
    });

    // Bold underlined price
    ctx.fillStyle = palette.blockText;
    ctx.font = buildFontString(800, priceFont, theme.headingFontFamily);
    drawFittedSingleLineText(ctx, priceText, leftX + 28, cPriceY, {
      align: "left",
      baseline: "top",
      maxWidth: cardW - 56,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(leftX + 22, cPriceY - 4, leftX + cardW - 22, cPriceY + priceFont + 8),
    });
    const priceW = Math.min(cardW - 56, Math.max(120, ctx.measureText(priceText).width));
    ctx.fillStyle = palette.accent;
    ctx.fillRect(leftX + 28, cUnderlineY, priceW, 4);

    ctx.fillStyle = hexToRgba(palette.blockText, 0.90);
    ctx.font = buildFontString(600, installFont, theme.bodyFontFamily);
    drawFittedSingleLineText(ctx, installmentText, leftX + 28, cInstY, {
      align: "left",
      baseline: "top",
      maxWidth: cardW - 56,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(leftX + 22, cInstY - 4, leftX + cardW - 22, cInstY + installFont + 6),
    });

    ctx.font = specLayout.font;
    ctx.fillStyle = palette.blockText;
    drawLines(
      ctx,
      specLayout.lines,
      leftX + 28,
      cSpecY,
      specLayout.lineHeight,
      cardW - 56,
      makeBounds(leftX + 22, cSpecY - 4, leftX + cardW - 22, cardY + cardH - 8),
      { align: "left" },
    );
    ctx.restore();

    const qrUrl = maybeDrawWhatsappQrBadge(ctx, input, photoX + photoW - 126, photoTop + 18, 108);

    // Clean 3-column architectural footer with proportional CTA/WA width allocation & auto-shrink >= 26px
    let footerBox: BoundingBox | null = null;
    if (showFooter) {
      const fY = height - footerH;
      const fPad = 44;
      const usableW = width - fPad * 2;
      const gap = 14;
      const leftSlotW = Math.round(usableW * 0.25);
      const rightSlotW = Math.round(usableW * 0.32);
      const centerSlotX = fPad + leftSlotW + gap;
      const centerSlotW = Math.max(160, usableW - leftSlotW - rightSlotW - gap * 2);
      const rightSlotX = centerSlotX + centerSlotW + gap;
      const textY = fY + Math.round((footerH - footerFont) / 2);

      ctx.save();
      ctx.fillStyle = palette.borderStrong;
      ctx.fillRect(fPad, fY, usableW, 1.5);

      ctx.fillStyle = palette.ink;
      ctx.font = buildFontString(700, footerFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, agentName, fPad, textY, {
        align: "left",
        baseline: "top",
        maxWidth: leftSlotW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(fPad - 4, fY + 8, fPad + leftSlotW + 4, height - 8),
      });

      ctx.fillStyle = palette.accent;
      ctx.font = buildFontString(700, footerFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, ctaText, centerSlotX + centerSlotW / 2, textY, {
        align: "center",
        baseline: "top",
        maxWidth: centerSlotW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(centerSlotX, fY + 8, centerSlotX + centerSlotW, height - 8),
      });

      ctx.fillStyle = palette.inkMuted;
      ctx.font = buildFontString(600, footerFont, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, whatsapp, width - fPad, textY, {
        align: "right",
        baseline: "top",
        maxWidth: rightSlotW,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(rightSlotX - 4, fY + 8, width - fPad + 4, height - 8),
      });
      ctx.restore();
      footerBox = clampBox({ left: fPad, top: fY, right: width - fPad, bottom: height - 8 }, width, height);
    }

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: frameInset, top: topY, right: width - frameInset, bottom: height - 12 }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 7. TRIPTYCH STAT BAR
  // ===========================================================================
  if (flyer.layoutId === "triptych-stat-bar") {
    const brandFont = sf(30);
    const brandPillH = Math.max(50, brandFont + 20);
    const kickerFont = sf(30);
    const headMaxFont = sf(isSquare ? 64 : isTall ? 90 : 78);
    const locFont = sf(isSquare ? 30 : 32);
    const locPillH = Math.max(isSquare ? 60 : 66, locFont + 30);
    const statValFont = sf(isSquare ? 48 : 56);
    const statLabelFont = sf(isSquare ? 28 : 30);
    const statH = Math.max(
      isSquare ? 128 : 144,
      statValFont + statLabelFont + (isSquare ? 46 : 54),
    );
    const ctaFont = sf(isSquare ? 31 : 33);
    const contactFont = sf(30);
    const ctaPillH = Math.max(66, ctaFont + 28);

    // Bright studio paper
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    let cursorY = isSquare ? 18 : isTall ? 58 : 30;

    // Centered brand pill
    ctx.save();
    const brandFit = fitSingleLineFontSize(
      ctx,
      agency,
      width - 140 - 32,
      brandFont,
      700,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const brandPillW = Math.min(width - 140, Math.max(240, Math.ceil(brandFit.width) + 60));
    const brandPillX = Math.round(width / 2 - brandPillW / 2);
    ctx.fillStyle = palette.paperAlt;
    fillRoundedRect(ctx, brandPillX, cursorY, brandPillW, brandPillH, 999);
    ctx.strokeStyle = palette.borderSubtle;
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, brandPillX, cursorY, brandPillW, brandPillH, 999);
    ctx.fillStyle = palette.ink;
    ctx.font = brandFit.font;
    drawClampedText(ctx, agency, width / 2, cursorY + Math.round((brandPillH - brandFit.fontSize) / 2), {
      align: "center",
      baseline: "top",
      maxWidth: brandPillW - 32,
      bounds: makeBounds(brandPillX + 12, cursorY, brandPillX + brandPillW - 12, cursorY + brandPillH),
    });
    ctx.restore();
    cursorY += brandPillH + (isSquare ? 10 : 14);

    // Accent kicker
    ctx.save();
    ctx.font = buildFontString(700, kickerFont, theme.monoFontFamily);
    ctx.fillStyle = palette.accent;
    drawFittedSingleLineText(ctx, `${campaignLabel} · ${priceText}`, width / 2, cursorY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 96,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(44, cursorY - 2, width - 44, cursorY + kickerFont + 8),
    });
    ctx.restore();
    cursorY += kickerFont + (isSquare ? 8 : 12);

    // 2-tone serif headline (line 1 ink, line 2 accent)
    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: width - 96,
      maxLines: 2,
      maxFontSize: headMaxFont,
      minFontSize: mf(40, headMaxFont),
      fontWeight: 700,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.07,
    });
    ctx.save();
    ctx.font = headLayout.font;
    headLayout.lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? palette.ink : palette.accent;
      drawClampedText(ctx, line, width / 2, cursorY + idx * headLayout.lineHeight, {
        align: "center",
        baseline: "top",
        maxWidth: width - 96,
        bounds: makeBounds(44, cursorY - 4, width - 44, cursorY + headLayout.totalHeight + 12),
      });
    });
    ctx.restore();
    cursorY += headLayout.totalHeight + (isSquare ? 10 : 14);

    // Elevated rounded location/search pill (auto-shrinks >= 26px, wraps cleanly to 2 lines if still wide)
    const locPillText = `${location} · ${badgeText}`;
    const maxLocPillW = width - 96;
    const maxLocTextW = maxLocPillW - 78;
    const locSingleFit = fitSingleLineFontSize(
      ctx,
      locPillText,
      maxLocTextW,
      locFont,
      600,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const locLayout: FittedTextLayout =
      locSingleFit.width <= maxLocTextW
        ? {
            lines: [locPillText],
            fontSize: locSingleFit.fontSize,
            font: locSingleFit.font,
            lineHeight: locSingleFit.fontSize,
            totalHeight: locSingleFit.fontSize,
            maxLineWidth: locSingleFit.width,
          }
        : fitTextLines(ctx, locPillText, {
            maxWidth: maxLocTextW,
            maxLines: 2,
            maxFontSize: locFont,
            minFontSize: MIN_FONT_SIZE,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.14,
          });
    const actualLocPillH =
      locLayout.lines.length > 1
        ? Math.max(locPillH, locLayout.totalHeight + 22)
        : locPillH;
    const locPillRadius = locLayout.lines.length > 1 ? 26 : 999;

    ctx.save();
    const locPillW = Math.min(maxLocPillW, Math.max(360, Math.ceil(locLayout.maxLineWidth) + 96));
    const locPillX = Math.round(width / 2 - locPillW / 2);
    const accentLum = relativeLuminance(palette.accent);
    const locPillSurface = isDarkPaper ? palette.paperAlt : "#FFFFFF";
    const locPinColor = isDarkPaper
      ? accentLum < 0.2
        ? palette.ink
        : palette.accent
      : accentLum > 0.44
        ? palette.blockColor
        : palette.accent;
    ctx.shadowColor = isDarkPaper ? "rgba(0, 0, 0, 0.36)" : "rgba(0, 0, 0, 0.10)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = locPillSurface;
    fillRoundedRect(ctx, locPillX, cursorY, locPillW, actualLocPillH, locPillRadius);
    ctx.shadowColor = "rgba(0, 0, 0, 0)";
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isDarkPaper ? palette.borderStrong : palette.borderSubtle;
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, locPillX, cursorY, locPillW, actualLocPillH, locPillRadius);

    drawFlyerVectorIcon(ctx, "pin", locPillX + 34, cursorY + actualLocPillH / 2, 28, locPinColor);
    ctx.fillStyle = isDarkPaper ? palette.ink : "#0F172A";
    ctx.font = locLayout.font;
    const locTextStartY = cursorY + Math.max(8, Math.round((actualLocPillH - locLayout.totalHeight) / 2));
    drawLines(
      ctx,
      locLayout.lines,
      locPillX + 58,
      locTextStartY,
      locLayout.lineHeight,
      locPillW - 78,
      makeBounds(locPillX + 52, cursorY, locPillX + locPillW - 14, cursorY + actualLocPillH),
      { align: "left" },
    );
    ctx.restore();
    cursorY += actualLocPillH + (isSquare ? 14 : isTall ? 36 : 22);

    // Anchor bottom CTA + 3-stat card strictly inside height so footer never clips
    const bottomPad = isSquare ? 18 : isTall ? 44 : 24;
    const ctaGap = isSquare ? 14 : 18;
    const ctaPillY = height - bottomPad - ctaPillH;
    const statY = (showFooter ? ctaPillY - ctaGap : height - bottomPad) - statH;
    const triptychOverlap = 26;
    const triptychH = Math.max(200, statY + triptychOverlap - cursorY);
    const sideW = 248;
    const sideH = Math.round(triptychH * 0.84);
    const sideY = cursorY + Math.round((triptychH - sideH) / 2);

    // Left secondary photo
    drawFlyerMediaInRect(
      ctx,
      secondary[0]?.source ?? input.mediaSource,
      secondary[0]?.width ?? input.mediaWidth ?? width,
      secondary[0]?.height ?? input.mediaHeight ?? height,
      36,
      sideY,
      sideW,
      sideH,
      {
        radius: 20,
        focalPoint: { x: 0.5, y: 0.5 },
        gradeConfig,
        palette,
        dominantHex: secondary[0]?.dominantHex ?? input.backdropDominantHex,
      },
    );

    // Right secondary photo
    drawFlyerMediaInRect(
      ctx,
      secondary[1]?.source ?? secondary[0]?.source ?? input.mediaSource,
      secondary[1]?.width ?? input.mediaWidth ?? width,
      secondary[1]?.height ?? input.mediaHeight ?? height,
      width - 36 - sideW,
      sideY,
      sideW,
      sideH,
      {
        radius: 20,
        focalPoint: { x: 0.5, y: 0.5 },
        gradeConfig,
        palette,
        dominantHex: secondary[1]?.dominantHex ?? input.backdropDominantHex,
      },
    );

    // Large elevated center hero photo
    const centerW = 524;
    const centerX = Math.round((width - centerW) / 2);
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = "#FFFFFF";
    fillRoundedRect(ctx, centerX - 8, cursorY - 8, centerW + 16, triptychH + 16, 28);
    ctx.restore();

    const mediaDrawRect = drawFlyerMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      centerX,
      cursorY,
      centerW,
      triptychH,
      {
        radius: 22,
        focalPoint,
        gradeConfig,
        palette,
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    // Wide elevated white 3-stat metric card overlapping bottom of triptych slightly
    const statX = 48;
    const statW = width - 96;
    const statMetrics: SpecPair[] = [
      specs[0] ?? { label: isId ? "HARGA" : "PRICE", value: priceText },
      specs[1] ?? { label: isId ? "LOKASI" : "AREA", value: location },
      specs[2] ?? { label: isId ? "LEGALITAS" : "TITLE", value: badgeText },
    ];

    const statCardSurface = isDarkPaper ? palette.paperAlt : "#FFFFFF";
    const statValueColor = isDarkPaper
      ? accentLum < 0.2
        ? palette.ink
        : palette.accent
      : accentLum > 0.44
        ? palette.blockColor
        : palette.accent;
    const statLabelColor = isDarkPaper ? palette.inkMuted : "#334155";
    const statDividerColor = isDarkPaper ? palette.borderSubtle : "rgba(15, 23, 42, 0.14)";

    ctx.save();
    ctx.shadowColor = isDarkPaper ? "rgba(0, 0, 0, 0.42)" : "rgba(0, 0, 0, 0.14)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = statCardSurface;
    fillRoundedRect(ctx, statX, statY, statW, statH, 22);
    ctx.shadowColor = "rgba(0, 0, 0, 0)";
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isDarkPaper ? palette.borderStrong : "rgba(15, 23, 42, 0.10)";
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, statX, statY, statW, statH, 22);

    const cellW = statW / 3;
    const statGap = isSquare ? 8 : 10;
    const statStackH = statValFont + statGap + statLabelFont;
    const statValY = statY + Math.round((statH - statStackH) / 2);
    const statLabelY = statValY + statValFont + statGap;

    for (let i = 0; i < 3; i += 1) {
      const cx = statX + i * cellW;
      if (i > 0) {
        ctx.fillStyle = statDividerColor;
        ctx.fillRect(Math.round(cx), statY + 24, 1.5, statH - 48);
      }

      ctx.fillStyle = statValueColor;
      ctx.font = buildFontString(800, statValFont, theme.headingFontFamily);
      drawFittedSingleLineText(ctx, statMetrics[i].value, cx + cellW / 2, statValY, {
        align: "center",
        baseline: "top",
        maxWidth: cellW - 24,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(cx + 10, statY + 8, cx + cellW - 10, statValY + statValFont + 6),
      });

      ctx.fillStyle = statLabelColor;
      ctx.font = buildFontString(700, statLabelFont, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, statMetrics[i].label.toUpperCase(), cx + cellW / 2, statLabelY, {
        align: "center",
        baseline: "top",
        maxWidth: cellW - 24,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(cx + 10, statLabelY - 4, cx + cellW - 10, statY + statH - 8),
      });
    }
    ctx.restore();

    // Bottom CTA & contact line
    let footerBox: BoundingBox | null = null;
    if (showFooter) {
      ctx.save();
      const ctaFit = fitSingleLineFontSize(
        ctx,
        ctaText,
        460 - 32,
        ctaFont,
        800,
        theme.bodyFontFamily,
        MIN_FONT_SIZE,
      );
      const ctaPillW = Math.min(460, Math.max(280, Math.ceil(ctaFit.width) + 60));
      ctx.fillStyle = palette.blockColor;
      fillRoundedRect(ctx, 48, ctaPillY, ctaPillW, ctaPillH, 999);
      ctx.fillStyle = palette.blockText;
      ctx.font = ctaFit.font;
      drawClampedText(ctx, ctaText, 48 + ctaPillW / 2, ctaPillY + Math.round((ctaPillH - ctaFit.fontSize) / 2), {
        align: "center",
        baseline: "top",
        maxWidth: ctaPillW - 32,
        bounds: makeBounds(60, ctaPillY, 48 + ctaPillW - 12, ctaPillY + ctaPillH),
      });

      drawStackedOrInlineContact(ctx, {
        primary: whatsapp,
        secondary: agentName,
        x: width - 48,
        barY: ctaPillY - 2,
        barH: ctaPillH + 4,
        maxWidth: width - (48 + ctaPillW) - 68,
        bounds: makeBounds(48 + ctaPillW + 16, ctaPillY - 4, width - 44, Math.min(height - 6, ctaPillY + ctaPillH + 4)),
        fontSize: contactFont,
        primaryFontFamily: theme.monoFontFamily,
        secondaryFontFamily: theme.bodyFontFamily,
        primaryColor: palette.ink,
        secondaryColor: palette.inkMuted,
        align: "right",
      });
      ctx.restore();
      footerBox = clampBox({ left: 48, top: ctaPillY, right: width - 48, bottom: ctaPillY + ctaPillH }, width, height);
    }

    const qrUrl = maybeDrawWhatsappQrBadge(ctx, input, centerX + centerW - 124, cursorY + 18, 106);

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: 36, top: 18, right: width - 36, bottom: height - 12 }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 8. ARCH EDGE PILLS
  // ===========================================================================
  if (flyer.layoutId === "arch-edge-pills") {
    const brandFont = sf(30);
    const headMaxFont = sf(isSquare ? 72 : isTall ? 104 : 90);
    const locFont = sf(isSquare ? 31 : 34);
    const priceCapFont = sf(30);
    const priceFont = sf(isSquare ? 48 : 56);
    const pillMaxFont = sf(isSquare ? 29 : 32);
    const bannerFont = sf(isSquare ? 32 : 36);
    const footMainFont = sf(isSquare ? 32 : 36);
    const footSubFont = sf(isSquare ? 28 : 30);

    // Cream paper top canvas
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    let cursorY = isSquare ? 18 : isTall ? 58 : 30;
    const emblemSize = isSquare ? 32 : 36;
    const emblemGap = 12;
    const headerRowH = Math.max(emblemSize, brandFont);
    ctx.save();
    const brandTextMaxW = width - 160;
    const brandFit = fitSingleLineFontSize(
      ctx,
      agency,
      brandTextMaxW,
      brandFont,
      700,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const brandTextW = Math.min(brandTextMaxW, brandFit.width);
    const totalBrandW = emblemSize + emblemGap + brandTextW;
    const brandStartX = Math.round((width - totalBrandW) / 2);
    drawOptionalLogoOrEmblem(
      ctx,
      input.logoImage,
      brandStartX + Math.round(emblemSize / 2),
      cursorY + Math.round(headerRowH / 2),
      emblemSize,
      palette.accent,
    );
    ctx.fillStyle = palette.ink;
    ctx.font = brandFit.font;
    drawClampedText(
      ctx,
      agency,
      brandStartX + emblemSize + emblemGap,
      cursorY + Math.round((headerRowH - brandFit.fontSize) / 2),
      {
        align: "left",
        baseline: "top",
        maxWidth: brandTextMaxW,
        bounds: makeBounds(
          brandStartX + emblemSize + emblemGap - 2,
          cursorY - 2,
          width - 44,
          cursorY + headerRowH + 6,
        ),
      },
    );
    ctx.restore();
    cursorY += headerRowH + (isSquare ? 8 : 14);

    // Oversized centered serif title
    const headLayout = fitTextLines(ctx, headline, {
      maxWidth: width - 92,
      maxLines: 2,
      maxFontSize: headMaxFont,
      minFontSize: mf(44, headMaxFont),
      fontWeight: 700,
      fontFamily: theme.headingFontFamily,
      lineHeightRatio: 1.06,
    });
    ctx.save();
    ctx.font = headLayout.font;
    ctx.fillStyle = palette.ink;
    drawLines(
      ctx,
      headLayout.lines,
      width / 2,
      cursorY,
      headLayout.lineHeight,
      width - 92,
      makeBounds(42, cursorY - 4, width - 42, cursorY + headLayout.totalHeight + 12),
      { align: "center" },
    );
    ctx.restore();
    cursorY += headLayout.totalHeight + (isSquare ? 8 : 12);

    // Flanked horizontal hairline location
    ctx.save();
    const locLabel = location.toUpperCase();
    const locFit = fitSingleLineFontSize(
      ctx,
      locLabel,
      width - 200,
      locFont,
      600,
      theme.monoFontFamily,
      MIN_FONT_SIZE,
    );
    const locW = Math.min(width - 220, locFit.width);
    const locDrawY = cursorY + Math.round((locFont - locFit.fontSize) / 2);
    const lineY = locDrawY + Math.round(locFit.fontSize / 2);
    ctx.strokeStyle = palette.borderStrong;
    ctx.lineWidth = 1.5;
    if (width / 2 - locW / 2 - 24 > 56) {
      ctx.beginPath();
      ctx.moveTo(56, lineY);
      ctx.lineTo(width / 2 - locW / 2 - 18, lineY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(width / 2 + locW / 2 + 18, lineY);
      ctx.lineTo(width - 56, lineY);
      ctx.stroke();
    }
    ctx.fillStyle = palette.inkMuted;
    ctx.font = locFit.font;
    drawClampedText(ctx, locLabel, width / 2, locDrawY, {
      align: "center",
      baseline: "top",
      maxWidth: width - 200,
      bounds: makeBounds(56, cursorY - 2, width - 56, cursorY + locFont + 8),
    });
    ctx.restore();
    cursorY += locFont + (isSquare ? 14 : isTall ? 34 : 20);

    // Pre-compute 2-column accent banner layouts so wrapped promo copy gets balanced vertical padding
    const bannerColW = Math.round(width / 2 - 44);
    const leftBannerSingle = fitSingleLineFontSize(
      ctx,
      installmentText,
      bannerColW,
      bannerFont,
      800,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const leftBannerLayout: FittedTextLayout =
      leftBannerSingle.width <= bannerColW
        ? {
            lines: [installmentText],
            fontSize: leftBannerSingle.fontSize,
            font: leftBannerSingle.font,
            lineHeight: leftBannerSingle.fontSize,
            totalHeight: leftBannerSingle.fontSize,
            maxLineWidth: leftBannerSingle.width,
          }
        : fitTextLines(ctx, installmentText, {
            maxWidth: bannerColW,
            maxLines: 2,
            maxFontSize: bannerFont,
            minFontSize: MIN_FONT_SIZE,
            fontWeight: 800,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.12,
          });
    const rightBannerSingle = fitSingleLineFontSize(
      ctx,
      badgeText,
      bannerColW,
      bannerFont,
      800,
      theme.bodyFontFamily,
      Math.max(MIN_FONT_SIZE, Math.round(bannerFont * 0.78)),
    );
    const rightBannerLayout: FittedTextLayout =
      rightBannerSingle.width <= bannerColW
        ? {
            lines: [badgeText],
            fontSize: rightBannerSingle.fontSize,
            font: rightBannerSingle.font,
            lineHeight: rightBannerSingle.fontSize,
            totalHeight: rightBannerSingle.fontSize,
            maxLineWidth: rightBannerSingle.width,
          }
        : fitTextLines(ctx, badgeText, {
            maxWidth: bannerColW,
            maxLines: 2,
            maxFontSize: bannerFont,
            minFontSize: MIN_FONT_SIZE,
            fontWeight: 800,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.12,
          });
    const isBannerWrapped = leftBannerLayout.lines.length > 1 || rightBannerLayout.lines.length > 1;
    const maxBannerTextH = Math.max(leftBannerLayout.totalHeight, rightBannerLayout.totalHeight);

    // Reserve full-width edge-to-edge accent 2-col banner strip + dark architectural footer
    const footerH = showFooter
      ? Math.max(isSquare ? 114 : 126, footMainFont + footSubFont + 42)
      : 0;
    const bannerH = isBannerWrapped
      ? Math.max(isSquare ? 102 : 108, maxBannerTextH + 28)
      : Math.max(isSquare ? 84 : 92, bannerFont + 44);
    const bannerY = height - footerH - bannerH;

    // Large rounded-top arch central hero photo (positioned right of edge so left pills overlap cleanly)
    const pillX = 36;
    const pillW = 290;
    const archX = Math.round(width * 0.20);
    const archW = width - archX - 48;
    const archH = Math.max(260, bannerY - cursorY - 18);
    const archR = Math.min(Math.round(archW / 2), isSquare ? 196 : 270);

    const mediaDrawRect = drawFlyerMediaInRect(
      ctx,
      input.mediaSource,
      input.mediaWidth ?? width,
      input.mediaHeight ?? height,
      archX,
      cursorY,
      archW,
      archH,
      {
        radius: [archR, archR, 18, 18],
        focalPoint,
        gradeConfig,
        palette,
        fitMode,
        dominantHex: input.backdropDominantHex,
      },
    );

    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    strokeRoundedRect(ctx, archX, cursorY, archW, archH, [archR, archR, 18, 18]);

    // Inner Starting Price & bold solid accent price badge inside arch photo (clear of left pills & arch top)
    const priceBadgeH = Math.max(isSquare ? 80 : 88, priceFont + 30);
    const capH = Math.max(42, priceCapFont + 14);
    ctx.font = buildFontString(800, priceFont, theme.headingFontFamily);
    const measuredPriceW = Math.ceil(ctx.measureText(priceText).width) + 64;
    ctx.font = buildFontString(700, priceCapFont, theme.monoFontFamily);
    const capLabel = isId ? "HARGA MULAI" : "STARTING PRICE";
    const measuredCapW = Math.ceil(ctx.measureText(capLabel).width) + 44;
    const maxBadgeW = Math.max(260, Math.min(archW - 140, archX + archW - 22 - (pillX + pillW + 14)));
    const priceBadgeW = Math.min(maxBadgeW, Math.max(280, measuredPriceW, measuredCapW));
    const priceBadgeX = archX + archW - priceBadgeW - 22;
    const priceBadgeY = cursorY + archH - priceBadgeH - 22;
    const capY = priceBadgeY - capH - 6;

    // Subtle dark backing chip for "Starting Price" caption above badge
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    fillRoundedRect(ctx, priceBadgeX, capY, priceBadgeW, capH, 12);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = buildFontString(700, priceCapFont, theme.monoFontFamily);
    drawFittedSingleLineText(ctx, capLabel, priceBadgeX + priceBadgeW / 2, capY + Math.round((capH - priceCapFont) / 2), {
      align: "center",
      baseline: "top",
      maxWidth: priceBadgeW - 20,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(priceBadgeX + 8, capY, priceBadgeX + priceBadgeW - 8, capY + capH),
    });

    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, priceBadgeX, priceBadgeY, priceBadgeW, priceBadgeH, 16);
    ctx.fillStyle = palette.accentText;
    ctx.font = buildFontString(800, priceFont, theme.headingFontFamily);
    drawFittedSingleLineText(
      ctx,
      priceText,
      priceBadgeX + priceBadgeW / 2,
      priceBadgeY + Math.round((priceBadgeH - priceFont) / 2),
      {
        align: "center",
        baseline: "top",
        maxWidth: priceBadgeW - 28,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(priceBadgeX + 12, priceBadgeY, priceBadgeX + priceBadgeW - 12, priceBadgeY + priceBadgeH),
      },
    );
    ctx.restore();

    // 3 stacked overlapping left-edge feature pills (preserve non-empty fallback chain!)
    const willShowQr = Boolean(input.flyer.showWhatsappQr ?? input.brandKit.showWhatsappQr);
    const qrSize = isSquare ? 100 : 108;
    const qrY = bannerY - qrSize - 14;
    const spec0 = specs[0] && `${specs[0].label} ${specs[0].value}`.trim() ? specs[0] : undefined;
    const spec1 = specs[1] && `${specs[1].label} ${specs[1].value}`.trim() ? specs[1] : undefined;
    const spec2 = specs[2] && `${specs[2].label} ${specs[2].value}`.trim() ? specs[2] : undefined;
    const spec0Label = spec0 ? `${spec0.label} ${spec0.value}`.trim() : "";
    const spec1Label = spec1 ? `${spec1.label} ${spec1.value}`.trim() : "";
    const spec2Label = spec2 ? `${spec2.label} ${spec2.value}`.trim() : "";
    const feat0Label = features[0]?.trim() ?? "";
    const feat1Label = features[1]?.trim() ?? "";
    const pillFallbacks = [
      badgeText.trim(),
      campaignLabel.trim(),
      location.trim(),
      isId ? "LOKASI STRATEGIS" : "PRIME LOCATION",
      isId ? "SIAP HUNI" : "MOVE-IN READY",
    ].filter((label) => label.length > 0);
    const pill0: { text: string; spec?: SpecPair } = spec0Label
      ? { text: spec0Label, spec: spec0 }
      : { text: feat0Label || pillFallbacks[0] || location };
    const pill1: { text: string; spec?: SpecPair } = spec1Label
      ? { text: spec1Label, spec: spec1 }
      : {
          text:
            feat1Label ||
            (spec0Label && feat0Label ? feat0Label : "") ||
            pillFallbacks.find((l) => l !== pill0.text) ||
            pillFallbacks[0] ||
            campaignLabel,
        };
    const pill2Feat = spec0Label && !spec1Label && !feat1Label ? "" : feat0Label;
    const pill2: { text: string; spec?: SpecPair } = pill2Feat
      ? { text: pill2Feat }
      : spec2Label
        ? { text: spec2Label, spec: spec2 }
        : {
            text:
              pillFallbacks.find((l) => l !== pill0.text && l !== pill1.text) ||
              campaignLabel ||
              location ||
              (isId ? "SIAP HUNI" : "MOVE-IN READY"),
          };
    const pillEntries = [pill0, pill1, pill2].filter((entry) => entry.text.length > 0);

    const pillGap = isSquare ? 12 : 18;
    const targetPillH = isSquare ? 104 : 114;
    const pillMaxBottom = willShowQr ? qrY - 12 : bannerY - 20;
    const pillMinTop = cursorY + (isSquare ? 10 : 18);
    const availPillBand = Math.max(220, pillMaxBottom - pillMinTop);
    const pillH = Math.min(
      targetPillH,
      Math.max(76, Math.floor((availPillBand - pillGap * Math.max(0, pillEntries.length - 1)) / Math.max(1, pillEntries.length))),
    );
    const totalPillsH = pillEntries.length * pillH + Math.max(0, pillEntries.length - 1) * pillGap;
    const idealPillStartY = cursorY + Math.round(archH * 0.20);
    const pillStartY = Math.max(pillMinTop, Math.min(idealPillStartY, pillMaxBottom - totalPillsH));

    for (let i = 0; i < pillEntries.length; i += 1) {
      const entry = pillEntries[i];
      const py = pillStartY + i * (pillH + pillGap);
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 5;
      const pillGrad = ctx.createLinearGradient(pillX, py, pillX + pillW, py + pillH);
      pillGrad.addColorStop(0, palette.blockColor);
      pillGrad.addColorStop(1, hexToRgba(palette.blockColor, 0.92));
      ctx.fillStyle = pillGrad;
      fillRoundedRect(ctx, pillX, py, pillW, pillH, 24);
      ctx.shadowColor = "rgba(0, 0, 0, 0)";
      ctx.shadowBlur = 0;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.5;
      strokeRoundedRect(ctx, pillX, py, pillW, pillH, 24);

      // Metallic accent bullet ring
      const dotR = 14;
      const dotCx = pillX + 26;
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(dotCx, py + pillH / 2, dotR, 0, Math.PI * 2);
      ctx.fill();
      drawFlyerVectorIcon(ctx, "check", dotCx, py + pillH / 2, 16, palette.accentText);

      const textX = pillX + 50;
      const textMaxW = pillW - 62;
      const innerAvailH = pillH - 12;
      const pillLayout =
        (entry.spec
          ? fitArchSpecPillLayout(
              ctx,
              entry.spec,
              entry.text,
              textMaxW,
              innerAvailH,
              pillMaxFont,
              theme.bodyFontFamily,
              1.10,
            )
          : null) ??
        fitHeightAwareLines(ctx, entry.text, {
          maxWidth: textMaxW,
          maxHeight: innerAvailH,
          maxLines: 3,
          maxFontSize: pillMaxFont,
          fontWeight: 700,
          fontFamily: theme.bodyFontFamily,
          lineHeightRatio: 1.10,
        });
      const pTextY = py + Math.max(6, Math.round((pillH - pillLayout.totalHeight) / 2));
      ctx.fillStyle = palette.blockText;
      ctx.font = pillLayout.font;
      drawLines(
        ctx,
        pillLayout.lines,
        textX,
        pTextY,
        pillLayout.lineHeight,
        textMaxW,
        makeBounds(textX - 2, py + 4, pillX + pillW - 10, py + pillH - 4),
        { align: "left" },
      );
      ctx.restore();
    }

    // Full-width edge-to-edge accent 2-column banner strip (KPR/Installment | Certificate/Promo)
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, bannerY, width, bannerH);
    ctx.fillStyle = hexToRgba(palette.accentText, 0.35);
    ctx.fillRect(Math.round(width / 2), bannerY + 18, 2, bannerH - 36);

    ctx.fillStyle = palette.accentText;
    ctx.font = leftBannerLayout.font;
    const leftBannerStartY = bannerY + Math.max(8, Math.round((bannerH - leftBannerLayout.totalHeight) / 2));
    drawLines(
      ctx,
      leftBannerLayout.lines,
      width * 0.25,
      leftBannerStartY,
      leftBannerLayout.lineHeight,
      bannerColW,
      makeBounds(20, bannerY + 4, width / 2 - 14, bannerY + bannerH - 4),
      { align: "center" },
    );
    ctx.font = rightBannerLayout.font;
    const rightBannerStartY = bannerY + Math.max(8, Math.round((bannerH - rightBannerLayout.totalHeight) / 2));
    drawLines(
      ctx,
      rightBannerLayout.lines,
      width * 0.75,
      rightBannerStartY,
      rightBannerLayout.lineHeight,
      bannerColW,
      makeBounds(width / 2 + 14, bannerY + 4, width - 20, bannerY + bannerH - 4),
      { align: "center" },
    );
    ctx.restore();

    // Dark architectural footer with circular Phone & Location icons
    let footerBox: BoundingBox | null = null;
    if (showFooter) {
      const fY = height - footerH;
      ctx.save();
      ctx.fillStyle = palette.blockColor;
      ctx.fillRect(0, fY, width, footerH);

      const iconR = 28;
      const iconCy = fY + Math.round(footerH / 2);
      const footStackH = footMainFont + 8 + footSubFont;
      const line1Y = fY + Math.round((footerH - footStackH) / 2);
      const line2Y = line1Y + footMainFont + 8;

      // Left: Phone icon + WhatsApp & agent
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(44 + iconR, iconCy, iconR, 0, Math.PI * 2);
      ctx.fill();
      drawFlyerVectorIcon(ctx, "phone", 44 + iconR, iconCy, 26, palette.accentText);

      const leftTextX = 44 + iconR * 2 + 16;
      const leftTextRight = Math.round(width * 0.51);
      ctx.fillStyle = palette.blockText;
      ctx.font = buildFontString(800, footMainFont, theme.monoFontFamily);
      drawFittedSingleLineText(ctx, whatsapp, leftTextX, line1Y, {
        align: "left",
        baseline: "top",
        maxWidth: leftTextRight - leftTextX - 8,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(leftTextX - 2, fY + 6, leftTextRight, line1Y + footMainFont + 4),
      });
      ctx.fillStyle = hexToRgba(palette.blockText, 0.84);
      ctx.font = buildFontString(600, footSubFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, agentName, leftTextX, line2Y, {
        align: "left",
        baseline: "top",
        maxWidth: leftTextRight - leftTextX - 8,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(leftTextX - 2, line2Y - 2, leftTextRight, height - 6),
      });

      // Right: Location icon + location & agency
      const rightStart = Math.round(width * 0.53);
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(rightStart + iconR, iconCy, iconR, 0, Math.PI * 2);
      ctx.fill();
      drawFlyerVectorIcon(ctx, "pin", rightStart + iconR, iconCy, 26, palette.accentText);

      const rightTextX = rightStart + iconR * 2 + 16;
      ctx.fillStyle = palette.blockText;
      ctx.font = buildFontString(700, footMainFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, location, rightTextX, line1Y, {
        align: "left",
        baseline: "top",
        maxWidth: width - rightTextX - 36,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(rightTextX - 2, fY + 6, width - 32, line1Y + footMainFont + 4),
      });
      ctx.fillStyle = hexToRgba(palette.blockText, 0.84);
      ctx.font = buildFontString(600, footSubFont, theme.bodyFontFamily);
      drawFittedSingleLineText(ctx, agency, rightTextX, line2Y, {
        align: "left",
        baseline: "top",
        maxWidth: width - rightTextX - 36,
        minFontSize: MIN_FONT_SIZE,
        centerVerticallyInSlot: true,
        bounds: makeBounds(rightTextX - 2, line2Y - 2, width - 32, height - 6),
      });
      ctx.restore();
      footerBox = clampBox({ left: 0, top: fY, right: width, bottom: height }, width, height);
    }

    const qrUrl = maybeDrawWhatsappQrBadge(ctx, input, 36, qrY, qrSize);

    return {
      layoutId: flyer.layoutId,
      width,
      height,
      mediaDrawRect,
      contentBox: clampBox({ left: 36, top: 18, right: width - 36, bottom: height - 10 }, width, height),
      footerBox,
      qrUrl,
    };
  }

  // ===========================================================================
  // 9. AERIAL PIN CALLOUTS
  // ===========================================================================
  const kickerFont = sf(isSquare ? 31 : 34);
  const headMaxFont = sf(isSquare ? 66 : isTall ? 94 : 82);
  const pricePillFont = sf(isSquare ? 38 : 44);
  const pricePillH = Math.max(isSquare ? 66 : 74, pricePillFont + 26);
  const pinLabelFont = sf(isSquare ? 29 : 31);
  const pinTimeFont = sf(isSquare ? 33 : 36);
  const ctaFont = sf(isSquare ? 30 : 32);
  const contactFont = sf(isSquare ? 30 : 32);
  const btnH = Math.max(58, ctaFont + 26);
  const footerH = showFooter ? Math.max(98, btnH + 34) : 0;

  const mediaDrawRect = drawFlyerMediaInRect(
    ctx,
    input.mediaSource,
    input.mediaWidth ?? width,
    input.mediaHeight ?? height,
    0,
    0,
    width,
    height,
    {
      radius: 0,
      focalPoint,
      gradeConfig,
      palette,
      fitMode,
      dominantHex: input.backdropDominantHex,
    },
  );

  // Deep atmosphericTop sky gradient + bottom vignette
  ctx.save();
  const aerialSky = ctx.createLinearGradient(0, 0, 0, height * 0.48);
  aerialSky.addColorStop(0, palette.atmosphericTop);
  aerialSky.addColorStop(0.55, hexToRgba(palette.atmosphericTop, 0.74));
  aerialSky.addColorStop(1, hexToRgba(palette.atmosphericTop, 0));
  ctx.fillStyle = aerialSky;
  ctx.fillRect(0, 0, width, height * 0.48);

  const aerialBot = ctx.createLinearGradient(0, height * 0.76, 0, height);
  aerialBot.addColorStop(0, "rgba(8, 12, 22, 0)");
  aerialBot.addColorStop(1, "rgba(8, 12, 22, 0.90)");
  ctx.fillStyle = aerialBot;
  ctx.fillRect(0, height * 0.76, width, height * 0.24);
  ctx.restore();

  // Flanked dot-ended hairline header (───• KICKER •───)
  let topY = isSquare ? 24 : isTall ? 64 : 36;
  ctx.save();
  const kickerFit = fitSingleLineFontSize(
    ctx,
    kicker,
    width - 220,
    kickerFont,
    700,
    theme.monoFontFamily,
    MIN_FONT_SIZE,
  );
  const kickerW = Math.min(width - 240, kickerFit.width);
  const kickerDrawY = topY + Math.round((kickerFont - kickerFit.fontSize) / 2);
  const lineMidY = kickerDrawY + Math.round(kickerFit.fontSize / 2);
  const leftDotX = width / 2 - kickerW / 2 - 22;
  const rightDotX = width / 2 + kickerW / 2 + 22;

  ctx.strokeStyle = hexToRgba(palette.accent, 0.85);
  ctx.fillStyle = palette.accent;
  ctx.lineWidth = 2;
  if (leftDotX > 68) {
    ctx.beginPath();
    ctx.moveTo(54, lineMidY);
    ctx.lineTo(leftDotX, lineMidY);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(leftDotX, lineMidY, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (rightDotX < width - 68) {
    ctx.beginPath();
    ctx.moveTo(rightDotX, lineMidY);
    ctx.lineTo(width - 54, lineMidY);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightDotX, lineMidY, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = palette.accent;
  ctx.font = kickerFit.font;
  drawClampedText(ctx, kicker, width / 2, kickerDrawY, {
    align: "center",
    baseline: "top",
    maxWidth: width - 220,
    bounds: makeBounds(54, topY - 2, width - 54, topY + kickerFont + 8),
  });
  ctx.restore();
  topY += kickerFont + (isSquare ? 10 : 14);

  // Centered 2-line headline
  const headLayout = fitTextLines(ctx, headline, {
    maxWidth: width - 96,
    maxLines: 2,
    maxFontSize: headMaxFont,
    minFontSize: mf(42, headMaxFont),
    fontWeight: 800,
    fontFamily: theme.headingFontFamily,
    lineHeightRatio: 1.07,
  });
  ctx.save();
  ctx.font = headLayout.font;
  ctx.fillStyle = "#FFFFFF";
  drawLines(
    ctx,
    headLayout.lines,
    width / 2,
    topY,
    headLayout.lineHeight,
    width - 96,
    makeBounds(44, topY - 4, width - 44, topY + headLayout.totalHeight + 12),
    { align: "center", shadow: { color: "rgba(0,0,0,0.55)", blur: 16, offsetY: 4 } },
  );
  ctx.restore();
  topY += headLayout.totalHeight + (isSquare ? 12 : 16);

  // Price pill
  ctx.save();
  const aerialPriceFit = fitSingleLineFontSize(
    ctx,
    priceText,
    width - 112 - 36,
    pricePillFont,
    800,
    theme.bodyFontFamily,
    MIN_FONT_SIZE,
  );
  const pricePillW = Math.min(width - 112, Math.max(260, Math.ceil(aerialPriceFit.width) + 72));
  const pricePillX = Math.round(width / 2 - pricePillW / 2);
  ctx.fillStyle = palette.accent;
  fillRoundedRect(ctx, pricePillX, topY, pricePillW, pricePillH, 999);
  ctx.fillStyle = palette.accentText;
  ctx.font = aerialPriceFit.font;
  drawClampedText(ctx, priceText, width / 2, topY + Math.round((pricePillH - aerialPriceFit.fontSize) / 2), {
    align: "center",
    baseline: "top",
    maxWidth: pricePillW - 36,
    bounds: makeBounds(pricePillX + 12, topY, pricePillX + pricePillW - 12, topY + pricePillH),
  });
  ctx.restore();
  topY += pricePillH + (isSquare ? 18 : isTall ? 52 : 30);

  // Subtle dashed site perimeter accent over lower-center property zone
  ctx.save();
  ctx.strokeStyle = hexToRgba(palette.accent, 0.72);
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  const siteW = Math.round(width * 0.56);
  const siteH = Math.round(height * 0.16);
  const siteX = Math.round((width - siteW) / 2);
  const siteY = height - footerH - siteH - (isSquare ? 46 : isTall ? 116 : 70);
  strokeRoundedRect(ctx, siteX, siteY, siteW, siteH, 26);
  ctx.setLineDash([]);
  ctx.restore();

  // 3-4 floating Location Pin Markers (label + bold time/distance + teardrop pin + vertical stem + ground target ring)
  const aerialPins = pins.slice(0, Math.min(4, Math.max(3, pins.length)));
  const outerPad = 28;
  const pinGap = 12;
  const pinSlotW = (width - outerPad * 2) / aerialPins.length;
  const cardH = Math.max(isSquare ? 96 : 104, pinLabelFont + pinTimeFont + 32);
  const pinStackH = pinLabelFont + 6 + pinTimeFont;

  for (let i = 0; i < aerialPins.length; i += 1) {
    const pin = aerialPins[i];
    const cardW = Math.floor(pinSlotW - pinGap);
    const cardX = Math.round(outerPad + i * pinSlotW + pinGap / 2);
    const pinCenterX = cardX + Math.round(cardW / 2);
    const staggerOffset = i % 2 === 1 ? (isSquare ? 28 : isTall ? 88 : 52) : 0;
    const cardY = topY + staggerOffset;
    const pinHeadY = cardY + cardH + 24;
    const stemLen = isSquare ? 82 : isTall ? 204 : 124;
    const targetY = Math.min(height - footerH - 44, pinHeadY + 18 + stemLen);

    ctx.save();
    // Vertical white stem
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pinCenterX, pinHeadY + 16);
    ctx.lineTo(pinCenterX, targetY);
    ctx.stroke();

    // Glowing ground target ring
    ctx.fillStyle = hexToRgba(palette.accent, 0.30);
    ctx.beginPath();
    ctx.arc(pinCenterX, targetY, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(pinCenterX, targetY, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(pinCenterX, targetY, 6, 0, Math.PI * 2);
    ctx.fill();

    // Glossy accent teardrop map pin
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(pinCenterX, pinHeadY + 20);
    ctx.bezierCurveTo(pinCenterX - 18, pinHeadY + 4, pinCenterX - 18, pinHeadY - 18, pinCenterX, pinHeadY - 18);
    ctx.bezierCurveTo(pinCenterX + 18, pinHeadY - 18, pinCenterX + 18, pinHeadY + 4, pinCenterX, pinHeadY + 20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(pinCenterX, pinHeadY - 3, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Floating dark glass label card
    ctx.fillStyle = "rgba(12, 17, 28, 0.82)";
    fillRoundedRect(ctx, cardX, cardY, cardW, cardH, 16);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
    ctx.lineWidth = 1.6;
    strokeRoundedRect(ctx, cardX, cardY, cardW, cardH, 16);

    const cardLabelY = cardY + Math.round((cardH - pinStackH) / 2);
    const cardTimeY = cardLabelY + pinLabelFont + 6;

    ctx.fillStyle = "#FFFFFF";
    ctx.font = buildFontString(600, pinLabelFont, theme.bodyFontFamily);
    drawFittedSingleLineText(ctx, pin.label, pinCenterX, cardLabelY, {
      align: "center",
      baseline: "top",
      maxWidth: cardW - 18,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(cardX + 8, cardY + 4, cardX + cardW - 8, cardLabelY + pinLabelFont + 4),
    });

    ctx.fillStyle = palette.accent;
    ctx.font = buildFontString(800, pinTimeFont, theme.monoFontFamily);
    drawFittedSingleLineText(ctx, pin.timeOrDistance, pinCenterX, cardTimeY, {
      align: "center",
      baseline: "top",
      maxWidth: cardW - 18,
      minFontSize: MIN_FONT_SIZE,
      centerVerticallyInSlot: true,
      bounds: makeBounds(cardX + 8, cardTimeY - 2, cardX + cardW - 8, cardY + cardH - 4),
    });
    ctx.restore();
  }

  // Bottom contact bar
  let footerBox: BoundingBox | null = null;
  if (showFooter) {
    const fY = height - footerH;
    ctx.save();
    ctx.fillStyle = "rgba(12, 16, 24, 0.86)";
    ctx.fillRect(0, fY, width, footerH);
    ctx.fillStyle = hexToRgba(palette.accent, 0.85);
    ctx.fillRect(0, fY, width, 3);

    const btnY = fY + Math.round((footerH - btnH) / 2);
    const ctaFit = fitSingleLineFontSize(
      ctx,
      ctaText,
      430 - 28,
      ctaFont,
      800,
      theme.bodyFontFamily,
      MIN_FONT_SIZE,
    );
    const btnW = Math.min(430, Math.max(260, Math.ceil(ctaFit.width) + 56));
    ctx.fillStyle = palette.accent;
    fillRoundedRect(ctx, 40, btnY, btnW, btnH, 999);
    ctx.fillStyle = palette.accentText;
    ctx.font = ctaFit.font;
    drawClampedText(ctx, ctaText, 40 + btnW / 2, btnY + Math.round((btnH - ctaFit.fontSize) / 2), {
      align: "center",
      baseline: "top",
      maxWidth: btnW - 28,
      bounds: makeBounds(50, btnY, 40 + btnW - 10, btnY + btnH),
    });

    drawStackedOrInlineContact(ctx, {
      primary: whatsapp,
      secondary: agency,
      x: width - 40,
      barY: fY + 3,
      barH: footerH - 3,
      maxWidth: width - (40 + btnW) - 60,
      bounds: makeBounds(40 + btnW + 16, fY + 5, width - 36, height - 5),
      fontSize: contactFont,
      primaryFontFamily: theme.monoFontFamily,
      secondaryFontFamily: theme.bodyFontFamily,
      primaryColor: "#FFFFFF",
      secondaryColor: "rgba(241, 245, 249, 0.86)",
      align: "right",
    });
    ctx.restore();
    footerBox = clampBox({ left: 0, top: fY, right: width, bottom: height }, width, height);
  }

  const qrUrl = maybeDrawWhatsappQrBadge(ctx, input, width - 40 - 108, height - footerH - 124, 108);

  return {
    layoutId: flyer.layoutId,
    width,
    height,
    mediaDrawRect,
    contentBox: clampBox({ left: outerPad, top: 20, right: width - outerPad, bottom: height - 10 }, width, height),
    footerBox,
    qrUrl,
  };
}
