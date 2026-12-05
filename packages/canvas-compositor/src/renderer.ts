import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type BrandKit,
  type CaptionCue,
  type CaptionSizePreset,
  type CaptionStyle,
  type ColorGradePreset,
  type FocalPoint,
  type KenBurnsMove,
  type LookId,
  type PropertySpec,
  type SafeZoneMetric,
  type SafeZonePlatform,
  type Scene,
  type ShotFitMode,
} from "@revs/shared-types";
import { renderDesignBlock, type DesignBlockRenderResult } from "./blocks.ts";
import {
  findActiveCaptionCue,
  getCaptionReservedBottomPx,
  renderCaptionBar,
  type CaptionRenderResult,
} from "./captions.ts";
import {
  SAFE_BOUNDS,
  type BoundingBox,
  type CanvasImageSourceLike,
  type CanvasLike2D,
} from "./context.ts";
import {
  buildFontString,
  drawClampedText,
  drawRoundedRectPath,
  fillRoundedRect,
  hexToRgba,
  isDrawableMediaSource,
  strokeRoundedRect,
} from "./draw-utils.ts";
import { clamp01, easeInOutCubic, easeOutCubic, easeOutExpo, lerp } from "./easing.ts";
import { computeContainFitRect, computeCoverFitRect, computeKenBurnsTransform } from "./ken-burns.ts";
import { renderSafeZoneHud, type SafeZoneGuideRect } from "./safe-zones.ts";
import { resolveVisualTheme } from "./theme.ts";

export interface OverlayFrameInput {
  width?: number;
  height?: number;
  currentMs: number;
  scene?: Scene | null;
  sceneStartMs?: number;
  sceneDurationMs?: number;
  /** Optional explicit entrance progress override (0..1) */
  entranceProgress?: number;
  /** Optional explicit checklist progressive reveal override (0..1) */
  revealProgress?: number;
  brandKit: BrandKit;
  lookId: LookId;
  propertySpec?: PropertySpec;
  captionCues?: readonly CaptionCue[];
  activeCaptionCue?: CaptionCue | null;
  captionSize: CaptionSizePreset;
  captionStyle?: CaptionStyle;
  safeZonePlatform?: SafeZonePlatform;
  safeZoneMetric?: SafeZoneMetric;
  cleanNoText?: boolean;
  logoImage?: CanvasImageSourceLike;
  agentPhotoImage?: CanvasImageSourceLike;
  whatsappPrefillText?: string;
  /** Defaults to true for transparent overlay frames */
  clearCanvas?: boolean;
}

export interface OverlayFrameResult {
  watermarkBox: BoundingBox | null;
  blockResult: DesignBlockRenderResult | null;
  captionResult: CaptionRenderResult | null;
  safeZoneGuides: SafeZoneGuideRect[];
}

export type ShotTransitionStyle = "cut" | "dissolve" | "velocity-push" | "whip-luma";

/**
 * Resolves the editorial shot/scene transition style and duration for a given LookId.
 */
export function resolveDefaultTransitionStyle(
  lookId: LookId,
  isSceneBoundary: boolean,
  shotTransitionIn?: "cut" | "dissolve",
): { style: ShotTransitionStyle; durationMs: number } {
  if (shotTransitionIn === "dissolve" || lookId === "luxury-editorial") {
    return {
      style: "dissolve",
      durationMs: isSceneBoundary ? 280 : 130,
    };
  }
  if (lookId === "flash-promo") {
    return isSceneBoundary
      ? { style: "whip-luma", durationMs: 190 }
      : { style: "velocity-push", durationMs: 140 };
  }
  return isSceneBoundary
    ? { style: "velocity-push", durationMs: 220 }
    : { style: "cut", durationMs: 0 };
}

export interface ColorGradeConfig {
  cssFilter: string;
  tintRgba: string | null;
}

export const COLOR_GRADE_CONFIGS: Record<ColorGradePreset, ColorGradeConfig> = {
  original: { cssFilter: "none", tintRgba: null },
  "airy-daylight": {
    cssFilter: "brightness(1.06) contrast(1.04) saturate(1.05)",
    tintRgba: "rgba(248, 252, 255, 0.05)",
  },
  "golden-hour": {
    cssFilter: "brightness(1.03) contrast(1.05) saturate(1.14) sepia(0.10)",
    tintRgba: "rgba(255, 196, 120, 0.08)",
  },
  "architectural-crisp": {
    cssFilter: "contrast(1.10) saturate(0.96) brightness(1.02)",
    tintRgba: "rgba(210, 228, 245, 0.05)",
  },
  "warm-editorial": {
    cssFilter: "contrast(1.05) saturate(1.06) sepia(0.07)",
    tintRgba: "rgba(238, 214, 184, 0.07)",
  },
};

export interface StudioPreviewFrameInput extends OverlayFrameInput {
  mediaSource?: CanvasImageSourceLike | null;
  mediaWidth?: number;
  mediaHeight?: number;
  kenBurnsMove?: KenBurnsMove;
  kenBurnsProgress?: number;
  focalPoint?: FocalPoint;
  punchIn?: number;
  colorGrade?: ColorGradePreset;
  fitMode?: ShotFitMode;
  isFloorplan?: boolean;
  outgoingMediaSource?: CanvasImageSourceLike | null;
  outgoingMediaWidth?: number;
  outgoingMediaHeight?: number;
  outgoingKenBurnsMove?: KenBurnsMove;
  outgoingKenBurnsProgress?: number;
  outgoingFocalPoint?: FocalPoint;
  outgoingPunchIn?: number;
  transitionStyle?: ShotTransitionStyle;
  transitionProgress?: number;
  placeholderTitle?: string;
  placeholderRoomLabel?: string;
  backdropDominantHex?: string;
}

/**
 * Renders the top-left or top-right compact architectural agency watermark pill strictly inside SAFE_BOUNDS.
 */
export function renderWatermark(
  ctx: CanvasLike2D,
  brandKit: BrandKit,
  lookId: LookId,
  logoImage?: CanvasImageSourceLike,
  canvasWidth: number = CANVAS_WIDTH,
  canvasHeight: number = CANVAS_HEIGHT,
): BoundingBox | null {
  if (brandKit.watermarkPosition === "none") {
    return null;
  }

  const label = (brandKit.agencyName || brandKit.name || "STUDIO").trim();
  if (!label) return null;

  const theme = resolveVisualTheme(brandKit, lookId);
  const pillH = 58;
  const padX = 20;
  const iconSize = 32;
  const maxPillW = 480;
  const fontSize = 26;
  const isDefaultVertical = canvasWidth === CANVAS_WIDTH && canvasHeight === CANVAS_HEIGHT;

  ctx.save();
  ctx.font = buildFontString(700, fontSize, theme.bodyFontFamily);
  const textW = Math.min(
    maxPillW - padX * 2 - iconSize - 12,
    ctx.measureText(label.toUpperCase()).width,
  );
  const pillW = Math.min(maxPillW, Math.max(164, padX * 2 + iconSize + 12 + textW));
  const pillY = isDefaultVertical ? SAFE_BOUNDS.top + 6 : 48;
  const pillX = isDefaultVertical
    ? brandKit.watermarkPosition === "top-right"
      ? SAFE_BOUNDS.right - pillW
      : SAFE_BOUNDS.left
    : brandKit.watermarkPosition === "top-right"
      ? canvasWidth - 64 - pillW
      : 64;

  ctx.fillStyle = "rgba(16, 18, 22, 0.38)";
  fillRoundedRect(ctx, pillX, pillY, pillW, pillH, theme.radiusPill);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.20)";
  ctx.lineWidth = 1;
  strokeRoundedRect(ctx, pillX, pillY, pillW, pillH, theme.radiusPill);

  const iconX = pillX + 14;
  const iconY = pillY + (pillH - iconSize) / 2;
  if (isDrawableMediaSource(logoImage) && ctx.drawImage) {
    ctx.save();
    drawRoundedRectPath(ctx, iconX, iconY, iconSize, iconSize, 8);
    ctx.clip();
    ctx.drawImage(logoImage as CanvasImageSource, iconX, iconY, iconSize, iconSize);
    ctx.restore();
  } else {
    ctx.fillStyle = theme.accentColor;
    fillRoundedRect(ctx, iconX, iconY, iconSize, iconSize, 8);
  }

  ctx.fillStyle = theme.textPrimary;
  drawClampedText(
    ctx,
    label.toUpperCase(),
    iconX + iconSize + 12,
    pillY + Math.round((pillH - fontSize) / 2),
    {
      align: "left",
      baseline: "top",
      maxWidth: pillW - (iconSize + 38),
      ...(isDefaultVertical
        ? {}
        : {
            bounds: {
              left: 64,
              right: canvasWidth - 64,
              top: 32,
              bottom: canvasHeight - 32,
              width: canvasWidth - 128,
              height: canvasHeight - 64,
            },
          }),
    },
  );

  ctx.restore();

  return {
    left: pillX,
    top: pillY,
    right: pillX + pillW,
    bottom: pillY + pillH,
  };
}

/**
 * Renders a transparent 1080x1920 overlay frame containing agency watermark,
 * active design block, captions, and optional safe-zone HUD guides.
 */
export function renderOverlayFrame(
  ctx: CanvasLike2D,
  input: OverlayFrameInput,
): OverlayFrameResult {
  const width = input.width ?? CANVAS_WIDTH;
  const height = input.height ?? CANVAS_HEIGHT;

  if (input.clearCanvas !== false) {
    ctx.clearRect(0, 0, width, height);
  }

  let watermarkBox: BoundingBox | null = null;
  let blockResult: DesignBlockRenderResult | null = null;
  let captionResult: CaptionRenderResult | null = null;

  if (!input.cleanNoText) {
    const showWatermark =
      input.brandKit.watermarkPosition !== "none" &&
      input.scene?.blockType !== "agent-end-card";

    if (showWatermark) {
      watermarkBox = renderWatermark(
        ctx,
        input.brandKit,
        input.lookId,
        input.logoImage,
        width,
        height,
      );
    }

    const activeCue =
      input.activeCaptionCue !== undefined
        ? input.activeCaptionCue
        : findActiveCaptionCue(input.captionCues ?? [], input.currentMs);

    const hasVisibleCaption = Boolean(
      activeCue && activeCue.text.trim().length > 0 && input.captionSize !== "off",
    );

    if (input.scene) {
      const sceneDurationMs = input.sceneDurationMs ?? input.scene.durationMs;
      const sceneElapsedMs =
        input.sceneStartMs !== undefined
          ? Math.max(0, input.currentMs - input.sceneStartMs)
          : undefined;

      const topClearancePx =
        watermarkBox || (input.safeZonePlatform && input.safeZonePlatform !== "none") ? 82 : 0;
      const bottomClearancePx = hasVisibleCaption
        ? getCaptionReservedBottomPx(input.captionSize)
        : 0;

      const isDefaultVertical = width === CANVAS_WIDTH && height === CANVAS_HEIGHT;

      if (isDefaultVertical) {
        blockResult = renderDesignBlock(ctx, {
          scene: {
            ...input.scene,
            durationMs: sceneDurationMs,
          },
          brandKit: input.brandKit,
          lookId: input.lookId,
          propertySpec: input.propertySpec,
          entranceProgress: input.entranceProgress,
          revealProgress: input.revealProgress,
          sceneElapsedMs,
          safeZoneMetric: input.safeZoneMetric,
          logoImage: input.logoImage,
          agentPhotoImage: input.agentPhotoImage,
          whatsappPrefillText: input.whatsappPrefillText,
          topClearancePx,
          bottomClearancePx,
          hasVisibleCaption,
        });
      } else if (width > height) {
        // 16:9 landscape adaptive layout
        const s = 0.72;
        const isCentered = [
          "hook-classic",
          "agent-end-card",
          "big-number",
          "promo-badge",
        ].includes(input.scene.blockType);
        const tx = isCentered ? Math.round((width - 1080 * s) / 2) : Math.round(72 - 96 * s);
        const zone = input.scene.textZone;
        const landscapeCaptionClearancePx = !hasVisibleCaption
          ? 72
          : input.captionSize === "large"
            ? 280
            : input.captionSize === "medium"
              ? 255
              : 230;
        const ty =
          zone === "top" || zone === "upper"
            ? Math.round(116 - 228 * s)
            : zone === "center"
              ? Math.round(250 - 620 * s)
              : Math.round(height - landscapeCaptionClearancePx - 1668 * s);

        ctx.save();
        ctx.translate(tx, ty);
        ctx.scale(s, s);
        const rawBlockResult = renderDesignBlock(ctx, {
          scene: {
            ...input.scene,
            durationMs: sceneDurationMs,
          },
          brandKit: input.brandKit,
          lookId: input.lookId,
          propertySpec: input.propertySpec,
          entranceProgress: input.entranceProgress,
          revealProgress: input.revealProgress,
          sceneElapsedMs,
          safeZoneMetric: input.safeZoneMetric,
          logoImage: input.logoImage,
          agentPhotoImage: input.agentPhotoImage,
          whatsappPrefillText: input.whatsappPrefillText,
          topClearancePx,
          bottomClearancePx: 0,
          hasVisibleCaption,
        });
        ctx.restore();

        if (rawBlockResult) {
          blockResult = {
            ...rawBlockResult,
            cardBox: {
              left: rawBlockResult.cardBox.left * s + tx,
              top: rawBlockResult.cardBox.top * s + ty,
              right: rawBlockResult.cardBox.right * s + tx,
              bottom: rawBlockResult.cardBox.bottom * s + ty,
            },
          };
        }
      } else {
        // 4:5 portrait/square adaptive layout
        const s = 0.82;
        const tx = Math.round((width - 1080 * s) / 2);
        const ty = Math.round(68 - 220 * s);

        ctx.save();
        ctx.translate(tx, ty);
        ctx.scale(s, s);
        const rawBlockResult = renderDesignBlock(ctx, {
          scene: {
            ...input.scene,
            durationMs: sceneDurationMs,
          },
          brandKit: input.brandKit,
          lookId: input.lookId,
          propertySpec: input.propertySpec,
          entranceProgress: input.entranceProgress,
          revealProgress: input.revealProgress,
          sceneElapsedMs,
          safeZoneMetric: input.safeZoneMetric,
          logoImage: input.logoImage,
          agentPhotoImage: input.agentPhotoImage,
          whatsappPrefillText: input.whatsappPrefillText,
          topClearancePx,
          bottomClearancePx,
          hasVisibleCaption,
        });
        ctx.restore();

        if (rawBlockResult) {
          blockResult = {
            ...rawBlockResult,
            cardBox: {
              left: rawBlockResult.cardBox.left * s + tx,
              top: rawBlockResult.cardBox.top * s + ty,
              right: rawBlockResult.cardBox.right * s + tx,
              bottom: rawBlockResult.cardBox.bottom * s + ty,
            },
          };
        }
      }
    }

    if (activeCue) {
      captionResult = renderCaptionBar(
        ctx,
        activeCue,
        input.currentMs,
        input.captionSize,
        input.brandKit,
        {
          captionStyle: input.captionStyle,
          canvasWidth: width,
          canvasHeight: height,
        },
      );
    }
  }

  const safeZoneGuides = renderSafeZoneHud(ctx, input.safeZonePlatform ?? "none", width, height);

  return {
    watermarkBox,
    blockResult,
    captionResult,
    safeZoneGuides,
  };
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

/**
 * Renders the full 9:16 Studio Preview frame: atmospheric architectural backdrop or
 * media source with Ken Burns transform + punch-in + vignette + transparent overlays.
 */
export function renderStudioPreviewFrame(
  ctx: CanvasLike2D,
  input: StudioPreviewFrameInput,
): OverlayFrameResult {
  const width = input.width ?? CANVAS_WIDTH;
  const height = input.height ?? CANVAS_HEIGHT;
  const baseHex = input.backdropDominantHex || input.brandKit.primaryColor || "#0F172A";
  const accentHex = input.brandKit.accentColor || "#D4AF37";

  ctx.save();

  // Studio dark gradient canvas base
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, hexToRgba(baseHex, 1));
  bgGrad.addColorStop(0.55, "#0B1120");
  bgGrad.addColorStop(1, "#05070E");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const kbMove = input.kenBurnsMove ?? "push-in";
  const kbProgress = clamp01(input.kenBurnsProgress ?? 0);
  const focalPoint = input.focalPoint ?? { x: 0.5, y: 0.5 };
  const punchIn = Math.max(1, input.punchIn ?? 1);
  const kb = computeKenBurnsTransform(kbMove, kbProgress, focalPoint, width, height);

  const activeColorGrade =
    input.colorGrade && input.colorGrade !== "original"
      ? COLOR_GRADE_CONFIGS[input.colorGrade]
      : null;
  const resolvedFitMode: ShotFitMode =
    input.fitMode ?? (input.isFloorplan ? "frosted-contain" : "cover");

  const drawCoverMedia = (
    source: CanvasImageSourceLike,
    fallbackW: number,
    fallbackH: number,
    scale: number,
    translateX: number,
    translateY: number,
    alpha: number = 1,
    mediaFocalPoint?: FocalPoint,
  ): void => {
    if (!ctx.drawImage || !isDrawableMediaSource(source) || alpha <= 0.002) return;
    const dims = getSourceDimensions(source, fallbackW, fallbackH);
    const cover = computeCoverFitRect(dims.width, dims.height, width, height, mediaFocalPoint);

    ctx.save();
    ctx.globalAlpha *= clamp01(alpha);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();

    ctx.translate(width / 2 + translateX, height / 2 + translateY);
    ctx.scale(scale, scale);
    ctx.translate(-width / 2, -height / 2);

    if (activeColorGrade) {
      ctx.filter = activeColorGrade.cssFilter;
    }
    ctx.drawImage(
      source as CanvasImageSource,
      cover.drawX,
      cover.drawY,
      cover.drawWidth,
      cover.drawHeight,
    );
    if (activeColorGrade) {
      ctx.filter = "none";
    }
    ctx.restore();
  };

  const drawFrostedContainMedia = (
    source: CanvasImageSourceLike,
    fallbackW: number,
    fallbackH: number,
    kbScale: number,
    alpha: number = 1,
    mediaFocalPoint?: FocalPoint,
  ): void => {
    if (!ctx.drawImage || !isDrawableMediaSource(source) || alpha <= 0.002) return;
    const dims = getSourceDimensions(source, fallbackW, fallbackH);
    const cover = computeCoverFitRect(dims.width, dims.height, width, height, mediaFocalPoint);
    const contain = computeContainFitRect(dims.width, dims.height, width, height);
    const subtleScale = Math.min(1.04, Math.max(1, 1 + Math.max(0, kbScale - 1) * 0.28));
    const cx = contain.drawX + contain.drawWidth / 2;
    const cy = contain.drawY + contain.drawHeight / 2;

    // 1. Zoomed (1.12x) blurred cover backdrop + smoked veil
    ctx.save();
    ctx.globalAlpha *= clamp01(alpha);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.translate(width / 2, height / 2);
    ctx.scale(1.12, 1.12);
    ctx.translate(-width / 2, -height / 2);
    ctx.filter = "blur(26px) saturate(1.08)";
    ctx.drawImage(
      source as CanvasImageSource,
      cover.drawX,
      cover.drawY,
      cover.drawWidth,
      cover.drawHeight,
    );
    ctx.filter = "none";
    ctx.restore();

    ctx.save();
    ctx.globalAlpha *= clamp01(alpha);
    ctx.fillStyle = "rgba(14, 16, 22, 0.56)";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // 2. Uncropped contain-fit foreground inside crisp rounded frame (radius 16, 1.5px white rim)
    ctx.save();
    ctx.globalAlpha *= clamp01(alpha);
    ctx.translate(cx, cy);
    ctx.scale(subtleScale, subtleScale);
    ctx.translate(-cx, -cy);

    ctx.save();
    drawRoundedRectPath(ctx, contain.drawX, contain.drawY, contain.drawWidth, contain.drawHeight, 16);
    ctx.clip();
    if (activeColorGrade) {
      ctx.filter = activeColorGrade.cssFilter;
    }
    ctx.drawImage(
      source as CanvasImageSource,
      contain.drawX,
      contain.drawY,
      contain.drawWidth,
      contain.drawHeight,
    );
    if (activeColorGrade) {
      ctx.filter = "none";
    }
    ctx.restore();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.5;
    strokeRoundedRect(ctx, contain.drawX, contain.drawY, contain.drawWidth, contain.drawHeight, 16);
    ctx.restore();
  };

  const drawIncomingMedia = (
    source: CanvasImageSourceLike,
    fallbackW: number,
    fallbackH: number,
    scale: number,
    translateX: number,
    translateY: number,
    alpha: number = 1,
  ): void => {
    if (resolvedFitMode === "frosted-contain") {
      drawFrostedContainMedia(source, fallbackW, fallbackH, scale, alpha, input.focalPoint);
    } else {
      drawCoverMedia(source, fallbackW, fallbackH, scale, translateX, translateY, alpha, input.focalPoint);
    }
  };

  if (isDrawableMediaSource(input.mediaSource) && ctx.drawImage) {
    const inTotalScale = kb.scale * punchIn;
    const hasActiveTransition =
      isDrawableMediaSource(input.outgoingMediaSource) &&
      input.transitionProgress !== undefined &&
      input.transitionProgress < 0.999 &&
      Boolean(input.transitionStyle) &&
      input.transitionStyle !== "cut";

    if (hasActiveTransition && input.outgoingMediaSource) {
      const tp = clamp01(input.transitionProgress!);
      const outKbMove = input.outgoingKenBurnsMove ?? "push-in";
      const outKbProgress = clamp01(input.outgoingKenBurnsProgress ?? 1);
      const outFocalPoint = input.outgoingFocalPoint ?? { x: 0.5, y: 0.5 };
      const outPunchIn = Math.max(1, input.outgoingPunchIn ?? 1);
      const outKb = computeKenBurnsTransform(outKbMove, outKbProgress, outFocalPoint, width, height);
      const outTotalScale = outKb.scale * outPunchIn;
      const outFallbackW = input.outgoingMediaWidth ?? width;
      const outFallbackH = input.outgoingMediaHeight ?? height;
      const inFallbackW = input.mediaWidth ?? width;
      const inFallbackH = input.mediaHeight ?? height;

      switch (input.transitionStyle) {
        case "dissolve": {
          drawCoverMedia(
            input.outgoingMediaSource,
            outFallbackW,
            outFallbackH,
            outTotalScale,
            outKb.translateX,
            outKb.translateY,
            1,
            input.outgoingFocalPoint,
          );
          drawIncomingMedia(
            input.mediaSource,
            inFallbackW,
            inFallbackH,
            inTotalScale,
            kb.translateX,
            kb.translateY,
            easeInOutCubic(tp),
          );
          const bloomAlpha = 0.08 * Math.sin(tp * Math.PI);
          if (bloomAlpha > 0.001) {
            ctx.save();
            ctx.fillStyle = `rgba(255, 248, 235, ${bloomAlpha.toFixed(4)})`;
            ctx.fillRect(0, 0, width, height);
            ctx.restore();
          }
          break;
        }

        case "velocity-push": {
          const outPushScale = outTotalScale * lerp(1, 1.09, tp * tp * tp);
          const outAlpha = tp <= 0.35 ? 1 : clamp01(1 - (tp - 0.35) / 0.65);
          drawCoverMedia(
            input.outgoingMediaSource,
            outFallbackW,
            outFallbackH,
            outPushScale,
            outKb.translateX,
            outKb.translateY,
            outAlpha,
            input.outgoingFocalPoint,
          );

          const inPushScale = inTotalScale * lerp(1.08, 1, easeOutExpo(tp));
          const inAlpha = clamp01(tp * 1.5);
          drawIncomingMedia(
            input.mediaSource,
            inFallbackW,
            inFallbackH,
            inPushScale,
            kb.translateX,
            kb.translateY,
            inAlpha,
          );
          break;
        }

        case "whip-luma": {
          const outWhipX = outKb.translateX - lerp(0, 96, tp * tp * tp);
          drawCoverMedia(
            input.outgoingMediaSource,
            outFallbackW,
            outFallbackH,
            outTotalScale,
            outWhipX,
            outKb.translateY,
            1,
            input.outgoingFocalPoint,
          );

          const inWhipX = kb.translateX + lerp(84, 0, easeOutExpo(tp));
          const inWhipScale = inTotalScale * lerp(1.05, 1, easeOutExpo(tp));
          const inAlpha = clamp01(easeOutCubic(Math.min(1, tp * 1.8)));
          drawIncomingMedia(
            input.mediaSource,
            inFallbackW,
            inFallbackH,
            inWhipScale,
            inWhipX,
            kb.translateY,
            inAlpha,
          );

          const flashAlpha = 0.22 * (1 - tp) ** 2;
          if (flashAlpha > 0.001) {
            ctx.save();
            ctx.fillStyle = `rgba(255, 250, 235, ${flashAlpha.toFixed(4)})`;
            ctx.fillRect(0, 0, width, height);
            ctx.restore();
          }
          break;
        }
      }
    } else {
      drawIncomingMedia(
        input.mediaSource,
        input.mediaWidth ?? width,
        input.mediaHeight ?? height,
        inTotalScale,
        kb.translateX,
        kb.translateY,
        1,
      );
    }
  } else {
    // Rich studio architectural placeholder backdrop with live Ken Burns motion
    ctx.save();
    ctx.translate(width / 2 + kb.translateX, height / 2 + kb.translateY);
    ctx.scale(kb.scale, kb.scale);
    ctx.translate(-width / 2, -height / 2);

    const glow = ctx.createRadialGradient(
      width * focalPoint.x,
      height * focalPoint.y,
      40,
      width * focalPoint.x,
      height * focalPoint.y,
      780,
    );
    glow.addColorStop(0, hexToRgba(accentHex, 0.24));
    glow.addColorStop(0.5, hexToRgba(baseHex, 0.16));
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Subtle architectural grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
    ctx.lineWidth = 1.5;
    for (let x = 120; x < width; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 160; y < height; y += 160) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();

    if (input.placeholderRoomLabel || input.placeholderTitle) {
      const label = [input.placeholderRoomLabel, input.placeholderTitle]
        .filter(Boolean)
        .join("  -  ");
      const isDefaultVertical = width === CANVAS_WIDTH && height === CANVAS_HEIGHT;
      ctx.save();
      ctx.font = buildFontString(600, 26, '"JetBrains Mono", monospace');
      ctx.fillStyle = "rgba(226, 232, 240, 0.42)";
      drawClampedText(
        ctx,
        label.toUpperCase(),
        width / 2,
        isDefaultVertical ? SAFE_BOUNDS.bottom - 32 : height - 56,
        {
          align: "center",
          baseline: "top",
          maxWidth: isDefaultVertical ? SAFE_BOUNDS.width - 40 : width - 128,
          ...(isDefaultVertical
            ? {}
            : {
                bounds: {
                  left: 64,
                  right: width - 64,
                  top: 32,
                  bottom: height - 24,
                  width: width - 128,
                  height: height - 56,
                },
              }),
        },
      );
      ctx.restore();
    }
  }

  // Subtle color-grade wash over media layer ONLY (before overlays so white text/cards/QR stay untinted)
  if (activeColorGrade && activeColorGrade.tintRgba) {
    ctx.save();
    ctx.fillStyle = activeColorGrade.tintRgba;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle top & bottom editorial vignette for contrast
  const vignette = ctx.createLinearGradient(0, 0, 0, height);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0.14)");
  vignette.addColorStop(0.24, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(0.72, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.22)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  ctx.restore();

  return renderOverlayFrame(ctx, {
    ...input,
    clearCanvas: false,
  });
}
