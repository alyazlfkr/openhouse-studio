import {
  CANVAS_WIDTH,
  type BrandKit,
  type DesignBlockType,
  type LookId,
  type PropertySpec,
  type SafeZoneMetric,
  type Scene,
  type SpecPair,
  type TextZoneBand,
} from "@revs/shared-types";
import {
  SAFE_BOUNDS,
  type BoundingBox,
  type CanvasImageSourceLike,
  type CanvasLike2D,
} from "./context.ts";
import {
  buildFontString,
  drawClampedText,
  fillRoundedRect,
  fitTextLines,
  hexToRgba,
  isDrawableMediaSource,
  strokeRoundedRect,
} from "./draw-utils.ts";
import {
  clamp,
  clamp01,
  computeEntranceTransform,
  computeSceneEnvelope,
  computeStaggerWindow,
  easeEditorial,
  easeOutCubic,
  easeOutExpo,
  easeOutQuart,
  easeSpringPop,
  lerp,
  type MotionTransformState,
} from "./easing.ts";
import { drawQrCode, generateWhatsappQrMatrix } from "./qr-renderer.ts";
import { resolveVisualTheme, type ResolvedVisualTheme } from "./theme.ts";

export interface DesignBlockRenderInput {
  scene: Scene;
  brandKit: BrandKit;
  lookId: LookId;
  propertySpec?: PropertySpec;
  /** 0..1 entrance animation progress (defaults to 1 when sceneElapsedMs is omitted) */
  entranceProgress?: number;
  /** 0..1 progressive reveal progress for item-by-item checklist & numeric count-up animation */
  revealProgress?: number;
  /** Optional scene elapsed time in ms; derives entrance/exit/reveal automatically if provided */
  sceneElapsedMs?: number;
  /** Optional CV safe-zone metrics for adaptive scrim & contrast */
  safeZoneMetric?: SafeZoneMetric;
  /** Optional pre-loaded agency logo image */
  logoImage?: CanvasImageSourceLike;
  /** Optional pre-loaded agent photo image */
  agentPhotoImage?: CanvasImageSourceLike;
  /** Optional WhatsApp pre-filled message for agent-end-card QR */
  whatsappPrefillText?: string;
  /** Extra top clearance inside safe bounds (e.g. when top watermark is active) */
  topClearancePx?: number;
  /** Extra bottom clearance inside safe bounds (e.g. when caption bar is active) */
  bottomClearancePx?: number;
  /** Whether burned-in bottom captions are visibly active on this frame */
  hasVisibleCaption?: boolean;
}

export interface DesignBlockRenderResult {
  blockType: DesignBlockType;
  cardBox: BoundingBox;
  visibleChecklistItems?: number;
  qrUrl?: string;
}

const LEFT_ANCHOR_X = 96;
const LEFT_MAX_W = SAFE_BOUNDS.right - LEFT_ANCHOR_X - 24; // 888px, strictly inside [72..1008]
const CENTER_X = CANVAS_WIDTH / 2; // 540px
const CENTER_MAX_W = 880;
const CENTER_LEFT_X = CENTER_X - CENTER_MAX_W / 2; // 100px

const TRANSLUCENT_CARBON = "rgba(17, 17, 19, 0.62)";
const SMOKED_GLASS_PRICE_BG = "rgba(20, 23, 28, 0.54)";
const SPECULAR_WHITE_RIM = "rgba(255, 255, 255, 0.28)";

function normalizeAreaUnits(text: string): string {
  return text.replace(/\bm2\b/gi, "m²");
}

function normalizeSuperKey(text: string): string {
  return normalizeAreaUnits(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isRedundantSuperLine(candidate: string, existing: readonly string[]): boolean {
  const candKey = normalizeSuperKey(candidate);
  if (!candKey) return true;
  for (const prev of existing) {
    const prevKey = normalizeSuperKey(prev);
    if (!prevKey) continue;
    if (candKey === prevKey) return true;
    if (candKey.length >= 4 && prevKey.includes(candKey)) return true;
    if (prevKey.length >= 4 && candKey.includes(prevKey)) return true;
  }
  return false;
}

function getHeadlineWeight(lookId: LookId): number {
  switch (lookId) {
    case "luxury-editorial":
      return 700;
    case "clean-modern":
      return 700;
    case "flash-promo":
      return 800;
  }
}

function buildItalicFontString(weight: number, sizePx: number, family: string): string {
  return `italic ${weight} ${Math.round(sizePx)}px ${family}`;
}

function getZoneAnchorY(
  zone: TextZoneBand,
  blockHeight: number,
  topClearancePx: number,
  bottomClearancePx: number,
): number {
  const minY = SAFE_BOUNDS.top + topClearancePx;
  const maxY = Math.max(minY, SAFE_BOUNDS.bottom - bottomClearancePx - blockHeight);

  let targetY: number;
  switch (zone) {
    case "top":
      targetY = minY + 8;
      break;
    case "upper":
      targetY = Math.max(minY + 14, 276);
      break;
    case "center":
      targetY = minY + Math.max(24, (maxY - minY) * 0.32);
      break;
    case "lower":
      targetY = maxY - 12;
      break;
  }

  return clamp(targetY, minY, maxY);
}

/**
 * Draws a tightly localized contrast veil behind frameless typography blocks so
 * central 9:16 room footage stays bright and unobstructed, and pixel (0, 0) remains alpha 0.
 * Self-backed cards/pills draw ZERO full-width dark scrim rectangles.
 */
function drawLocalizedEditorialScrim(
  ctx: CanvasLike2D,
  blockTop: number,
  blockHeight: number,
  theme: ResolvedVisualTheme,
  alphaScale: number = 1,
  isSelfBackedCard: boolean = false,
): void {
  if (isSelfBackedCard) return;

  const alpha = clamp01(alphaScale);
  if (alpha <= 0.01) return;

  const pad = 44;
  const bandTop = Math.max(8, Math.floor(blockTop - pad));
  const bandBottom = Math.min(1920, Math.ceil(blockTop + blockHeight + pad));
  const bandHeight = bandBottom - bandTop;
  if (bandHeight <= 4) return;

  ctx.save();
  ctx.globalAlpha *= alpha;

  const bandGrad = ctx.createLinearGradient(0, bandTop, 0, bandBottom);
  bandGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
  bandGrad.addColorStop(0.22, theme.scrimTopPeak);
  bandGrad.addColorStop(0.5, theme.scrimTopMid);
  bandGrad.addColorStop(0.78, theme.scrimTopMid);
  bandGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = bandGrad;
  ctx.fillRect(-1200, bandTop, 4000, bandHeight);

  ctx.restore();
}

function drawSurfaceCard(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: ResolvedVisualTheme,
  options?: {
    radius?: number;
    fill?: string;
    border?: string;
    borderWidth?: number;
    showTopSheen?: boolean;
  },
): void {
  const radius = options?.radius ?? theme.radiusCard;
  const fill = options?.fill ?? theme.frostedCardBg;
  const border = options?.border ?? theme.frostedCardBorder;
  const borderWidth = options?.borderWidth ?? 1;

  ctx.save();
  ctx.shadowColor = theme.cardShadow;
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = fill;
  fillRoundedRect(ctx, x, y, w, h, radius);
  ctx.restore();

  // Subtle 2-stop linear depth gradient for tactile glass/carbon dimension
  ctx.save();
  const depthGrad = ctx.createLinearGradient(x, y, x, y + h);
  depthGrad.addColorStop(0, "rgba(255, 255, 255, 0.04)");
  depthGrad.addColorStop(1, "rgba(0, 0, 0, 0.07)");
  ctx.fillStyle = depthGrad;
  fillRoundedRect(ctx, x, y, w, h, radius);
  ctx.restore();

  if (options?.showTopSheen !== false) {
    ctx.save();
    ctx.strokeStyle = theme.cardHighlight;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + radius, y + 1);
    ctx.lineTo(x + w - radius, y + 1);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = border;
  ctx.lineWidth = borderWidth;
  strokeRoundedRect(ctx, x, y, w, h, radius);
  ctx.restore();
}

/**
 * Draws the Atelier Magazine Warm Linen Monograph Plinth with tactile 2-stop gradient sheen,
 * crisp 1px top inner highlight, and signature inset 1px champagne hairline.
 */
function drawWarmLinenPlinth(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: ResolvedVisualTheme,
  radius: number = 14,
): void {
  ctx.save();
  ctx.shadowColor = "rgba(8, 6, 4, 0.20)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = theme.plinthBg;
  fillRoundedRect(ctx, x, y, w, h, radius);
  ctx.restore();

  // Subtle warm translucent glass sheen
  ctx.save();
  const linenGrad = ctx.createLinearGradient(x, y, x, y + h);
  linenGrad.addColorStop(0, "rgba(255, 253, 249, 0.10)");
  linenGrad.addColorStop(1, "rgba(224, 211, 190, 0.04)");
  ctx.fillStyle = linenGrad;
  fillRoundedRect(ctx, x, y, w, h, radius);
  ctx.restore();

  // Crisp 1px top inner highlight
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + radius, y + 1);
  ctx.lineTo(x + w - radius, y + 1);
  ctx.stroke();
  ctx.restore();

  // Subtle outer edge
  ctx.save();
  ctx.strokeStyle = hexToRgba(theme.accentColor, 0.28);
  ctx.lineWidth = 1;
  strokeRoundedRect(ctx, x, y, w, h, radius);
  ctx.restore();

  // Signature inset 1px champagne monograph hairline
  const inset = 8;
  if (w > inset * 3 && h > inset * 3) {
    ctx.save();
    ctx.strokeStyle = theme.plinthBorder;
    ctx.lineWidth = 1;
    strokeRoundedRect(
      ctx,
      x + inset,
      y + inset,
      w - inset * 2,
      h - inset * 2,
      Math.max(4, radius - 4),
    );
    ctx.restore();
  }
}

/**
 * Draws a crisp 4-point architectural diamond spark glyph (✦).
 */
function drawDiamondSparkGlyph(
  ctx: CanvasLike2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  const pinch = radius * 0.2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.quadraticCurveTo(cx + pinch, cy - pinch, cx + radius, cy);
  ctx.quadraticCurveTo(cx + pinch, cy + pinch, cx, cy + radius);
  ctx.quadraticCurveTo(cx - pinch, cy + pinch, cx - radius, cy);
  ctx.quadraticCurveTo(cx - pinch, cy - pinch, cx, cy - radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function editorialTextStyle(fontSize: number, theme: ResolvedVisualTheme) {
  return {
    shadow: {
      color: theme.textShadowColor,
      blur: Math.max(12, Math.round(fontSize * 0.34)),
      offsetX: 0,
      offsetY: Math.max(2, Math.round(fontSize * 0.06)),
    },
  };
}

/**
 * Atelier Magazine: Translucent warm-glass Atelier Diamond Pill Eyebrow flanked by
 * tapering 1.5px champagne side rules — zero robotic slide counters.
 */
function drawEditorialMasthead(
  ctx: CanvasLike2D,
  _sceneIndex: number,
  kicker: string,
  anchorX: number,
  y: number,
  maxWidth: number,
  align: "left" | "center",
  theme: ResolvedVisualTheme,
  entranceProgress: number = 1,
  maxBottomY: number = SAFE_BOUNDS.bottom,
): number {
  const cleanKicker = kicker.trim().toUpperCase();
  const label = cleanKicker || "RESIDENCE";
  const fontSize = 26;
  const pillH = 48;
  const pillRadius = pillH / 2;

  const p = computeStaggerWindow(entranceProgress, 0.0, 0.36);
  if (p <= 0.01) return pillH;

  const eased = easeEditorial(p);
  const slideY = lerp(8, 0, eased);
  const maxPillY = Math.max(SAFE_BOUNDS.top, Math.min(SAFE_BOUNDS.bottom, maxBottomY) - pillH);
  const drawY = clamp(y + slideY, SAFE_BOUNDS.top, maxPillY);

  const padLeft = 18;
  const diamondSlotW = 24;
  const padRight = 20;
  const safeMaxW = Math.min(maxWidth, SAFE_BOUNDS.width);

  ctx.save();
  ctx.globalAlpha *= eased;
  ctx.font = buildFontString(700, fontSize, theme.bodyFontFamily);
  const measuredW = ctx.measureText(label).width;
  const pillW = Math.min(
    safeMaxW,
    Math.max(128, Math.ceil(measuredW) + padLeft + diamondSlotW + padRight),
  );
  const rawPillX = align === "center" ? anchorX - pillW / 2 : anchorX;
  const pillX = clamp(rawPillX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - pillW);

  // Translucent warm-glass pill with subtle 2-stop linear gradient
  const pillGrad = ctx.createLinearGradient(pillX, drawY, pillX, drawY + pillH);
  pillGrad.addColorStop(0, "rgba(38, 30, 24, 0.44)");
  pillGrad.addColorStop(1, "rgba(20, 16, 13, 0.36)");
  ctx.fillStyle = pillGrad;
  fillRoundedRect(ctx, pillX, drawY, pillW, pillH, pillRadius);

  // Crisp 1px top inner highlight
  if (pillW > pillRadius * 2 + 4) {
    ctx.strokeStyle = "rgba(255, 248, 238, 0.24)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pillX + pillRadius, drawY + 1);
    ctx.lineTo(pillX + pillW - pillRadius, drawY + 1);
    ctx.stroke();
  }

  // Champagne border
  ctx.strokeStyle = hexToRgba(theme.accentSecondary, 0.56);
  ctx.lineWidth = 1.25;
  strokeRoundedRect(ctx, pillX, drawY, pillW, pillH, pillRadius);

  // 4-point vector diamond spark (✦)
  drawDiamondSparkGlyph(ctx, pillX + padLeft + 7, drawY + pillH / 2, 7.5, theme.accentSecondary);

  // Uppercase tracked kicker in bodyFontFamily (26px bold)
  const textX = pillX + padLeft + diamondSlotW;
  const textMaxW = Math.max(40, pillW - padLeft - diamondSlotW - padRight);
  ctx.fillStyle = theme.accentColor;
  drawClampedText(ctx, label, textX, drawY + Math.round((pillH - fontSize) / 2), {
    align: "left",
    baseline: "top",
    maxWidth: textMaxW,
  });

  // Tapering 1.5px champagne side rules strictly inside SAFE_BOUNDS
  const ruleP = easeOutExpo(computeStaggerWindow(entranceProgress, 0.04, 0.52));
  const ruleY = clamp(
    drawY + Math.round(pillH / 2) - 0.75,
    SAFE_BOUNDS.top,
    Math.min(SAFE_BOUNDS.bottom, maxBottomY) - 2,
  );
  const gap = 14;

  if (align === "center") {
    const leftAvail = Math.max(0, pillX - gap - SAFE_BOUNDS.left);
    const rightAvail = Math.max(0, SAFE_BOUNDS.right - (pillX + pillW + gap));
    const availSideW = Math.min(leftAvail, rightAvail);
    const ruleW = Math.min(76, availSideW) * ruleP;

    if (ruleW > 2) {
      const leftRuleX = pillX - gap - ruleW;
      const leftGrad = ctx.createLinearGradient(leftRuleX, ruleY, leftRuleX + ruleW, ruleY);
      leftGrad.addColorStop(0, hexToRgba(theme.accentColor, 0));
      leftGrad.addColorStop(1, hexToRgba(theme.accentColor, 0.82));
      ctx.fillStyle = leftGrad;
      ctx.fillRect(leftRuleX, ruleY, ruleW, 1.5);

      const rightRuleX = pillX + pillW + gap;
      const rightGrad = ctx.createLinearGradient(rightRuleX, ruleY, rightRuleX + ruleW, ruleY);
      rightGrad.addColorStop(0, hexToRgba(theme.accentColor, 0.82));
      rightGrad.addColorStop(1, hexToRgba(theme.accentColor, 0));
      ctx.fillStyle = rightGrad;
      ctx.fillRect(rightRuleX, ruleY, ruleW, 1.5);
    }
  } else {
    const ruleStartX = pillX + pillW + gap;
    const maxRuleW = Math.max(0, Math.min(84, SAFE_BOUNDS.right - ruleStartX));
    const ruleW = maxRuleW * ruleP;
    if (ruleW > 2) {
      const rightGrad = ctx.createLinearGradient(ruleStartX, ruleY, ruleStartX + ruleW, ruleY);
      rightGrad.addColorStop(0, hexToRgba(theme.accentColor, 0.82));
      rightGrad.addColorStop(1, hexToRgba(theme.accentColor, 0));
      ctx.fillStyle = rightGrad;
      ctx.fillRect(ruleStartX, ruleY, ruleW, 1.5);
    }
  }

  ctx.restore();
  return pillH;
}

/**
 * Architectural Bento HUD: Frosted smoked-glass district/eyebrow capsule with glowing accent live status dot.
 */
function drawBentoDistrictCapsule(
  ctx: CanvasLike2D,
  text: string,
  anchorX: number,
  y: number,
  maxWidth: number,
  align: "left" | "center",
  theme: ResolvedVisualTheme,
  entranceProgress: number = 1,
  maxBottomY: number = SAFE_BOUNDS.bottom,
): { width: number; height: number } {
  const label = text.trim();
  const fontSize = 28;
  const padX = 22;
  const dotSlotW = 26;
  const height = 54;

  if (!label) return { width: 0, height: 0 };

  const p = computeStaggerWindow(entranceProgress, 0.0, 0.42);
  if (p <= 0.01) return { width: 0, height };

  const eased = easeEditorial(p);
  const slideY = lerp(8, 0, eased);
  const maxCapsuleY = Math.max(SAFE_BOUNDS.top, Math.min(SAFE_BOUNDS.bottom, maxBottomY) - height);
  const drawY = clamp(y + slideY, SAFE_BOUNDS.top, maxCapsuleY);

  ctx.save();
  ctx.globalAlpha *= eased;
  ctx.font = buildFontString(600, fontSize, theme.bodyFontFamily);
  const measuredW = ctx.measureText(label).width;
  const capW = Math.min(maxWidth, Math.max(140, Math.ceil(measuredW) + padX * 2 + dotSlotW));
  const rawX = align === "center" ? anchorX - capW / 2 : anchorX;
  const capX = clamp(rawX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - capW);

  ctx.fillStyle = theme.frostedCardBg;
  fillRoundedRect(ctx, capX, drawY, capW, height, theme.radiusPill);
  const capGrad = ctx.createLinearGradient(capX, drawY, capX, drawY + height);
  capGrad.addColorStop(0, "rgba(255, 255, 255, 0.04)");
  capGrad.addColorStop(1, "rgba(0, 0, 0, 0.06)");
  ctx.fillStyle = capGrad;
  fillRoundedRect(ctx, capX, drawY, capW, height, theme.radiusPill);
  ctx.strokeStyle = SPECULAR_WHITE_RIM;
  ctx.lineWidth = 1;
  strokeRoundedRect(ctx, capX, drawY, capW, height, theme.radiusPill);

  // Glowing live status dot (radius 6px, halo 11px)
  const dotCx = capX + padX + 6;
  const dotCy = drawY + height / 2;
  ctx.fillStyle = hexToRgba(theme.accentColor, 0.28);
  ctx.beginPath();
  ctx.arc(dotCx, dotCy, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = theme.accentColor;
  ctx.beginPath();
  ctx.arc(dotCx, dotCy, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = theme.textPrimary;
  drawClampedText(ctx, label, capX + padX + dotSlotW, drawY + Math.round((height - fontSize) / 2), {
    align: "left",
    baseline: "top",
    maxWidth: Math.max(40, capW - padX * 2 - dotSlotW),
  });
  ctx.restore();

  return { width: capW, height };
}

/**
 * Kinetic Swiss Poster: Sharp 8px-radius solid vermilion eyebrow tag.
 */
function drawSwissEyebrowTag(
  ctx: CanvasLike2D,
  text: string,
  anchorX: number,
  y: number,
  maxWidth: number,
  align: "left" | "center",
  theme: ResolvedVisualTheme,
  entranceProgress: number = 1,
  maxBottomY: number = SAFE_BOUNDS.bottom,
): { width: number; height: number } {
  const label = text.trim().toUpperCase();
  const fontSize = 28;
  const padX = 20;
  const height = 50;

  if (!label) return { width: 0, height: 0 };

  const p = computeStaggerWindow(entranceProgress, 0.0, 0.38);
  if (p <= 0.01) return { width: 0, height };

  const eased = easeEditorial(p);
  const slideY = lerp(8, 0, eased);
  const maxTagY = Math.max(SAFE_BOUNDS.top, Math.min(SAFE_BOUNDS.bottom, maxBottomY) - height);
  const drawY = clamp(y + slideY, SAFE_BOUNDS.top, maxTagY);

  ctx.save();
  ctx.globalAlpha *= eased;
  ctx.font = buildFontString(800, fontSize, theme.headingFontFamily);
  const measuredW = ctx.measureText(label).width;
  const tagW = Math.min(maxWidth, Math.max(120, Math.ceil(measuredW) + padX * 2));
  const rawX = align === "center" ? anchorX - tagW / 2 : anchorX;
  const tagX = clamp(rawX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - tagW);

  ctx.fillStyle = hexToRgba(theme.accentColor, 0.84);
  fillRoundedRect(ctx, tagX, drawY, tagW, height, 8);

  ctx.fillStyle = theme.accentText;
  drawClampedText(ctx, label, tagX + tagW / 2, drawY + Math.round((height - fontSize) / 2), {
    align: "center",
    baseline: "top",
    maxWidth: Math.max(40, tagW - padX * 2),
  });
  ctx.restore();

  return { width: tagW, height };
}

/**
 * Draws look-tailored eyebrow / masthead header for opening, headline, spec, and metric blocks.
 */
function drawLookEyebrow(
  ctx: CanvasLike2D,
  sceneIndex: number,
  kicker: string,
  anchorX: number,
  y: number,
  maxWidth: number,
  align: "left" | "center",
  theme: ResolvedVisualTheme,
  entranceProgress: number,
  maxBottomY: number,
): number {
  switch (theme.lookId) {
    case "luxury-editorial":
      return drawEditorialMasthead(
        ctx,
        sceneIndex,
        kicker,
        anchorX,
        y,
        maxWidth,
        align,
        theme,
        entranceProgress,
        maxBottomY,
      );
    case "clean-modern": {
      const cap = drawBentoDistrictCapsule(
        ctx,
        kicker,
        anchorX,
        y,
        maxWidth,
        align,
        theme,
        entranceProgress,
        maxBottomY,
      );
      return cap.height > 0 ? cap.height + 6 : 0;
    }
    case "flash-promo": {
      const tag = drawSwissEyebrowTag(
        ctx,
        kicker,
        anchorX,
        y,
        maxWidth,
        align,
        theme,
        entranceProgress,
        maxBottomY,
      );
      return tag.height > 0 ? tag.height + 6 : 0;
    }
  }
}

/**
 * Draws multi-line display headline with staggered per-line baseline reveal and
 * 3 original signature emphasis systems:
 * - `"italic-underline"` (Atelier Magazine): True Italic serif on emphasized phrase + delicate 1.5px animated champagne rule
 * - `"accent-word"` (Architectural Bento HUD): Crisp emphasized word in accent color
 * - `"knockout-box"` (Kinetic Swiss Poster): Sharp 6px-radius solid accent knockout box sweeping left-to-right behind white bold uppercase phrase
 */
function drawEditorialHeadlineLines(
  ctx: CanvasLike2D,
  lines: readonly string[],
  font: string,
  fontSize: number,
  lineHeight: number,
  anchorX: number,
  startY: number,
  maxWidth: number,
  align: "left" | "center",
  theme: ResolvedVisualTheme,
  entranceProgress: number = 1,
  maxBottomY: number = SAFE_BOUNDS.bottom,
): number {
  const textStyle = editorialTextStyle(fontSize, theme);
  let cursorY = startY;
  const emphasizeLineIndex = lines.length > 0 ? lines.length - 1 : -1;
  const maxTextY = Math.max(SAFE_BOUNDS.top, Math.min(SAFE_BOUNDS.bottom, maxBottomY) - fontSize);
  const italicFont = buildItalicFontString(700, fontSize, theme.headingFontFamily);

  ctx.save();
  ctx.font = font;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineStartAt = 0.06 + i * 0.11;
    const lineEndAt = 0.54 + i * 0.11;
    const lineP = computeStaggerWindow(entranceProgress, lineStartAt, lineEndAt);

    if (lineP <= 0.01) {
      cursorY += lineHeight;
      continue;
    }

    const e = easeEditorial(lineP);
    const lineAlpha = clamp01(easeOutCubic(Math.min(1, lineP * 1.45)));
    const slideY = lerp(22, 0, e);
    const drawY = clamp(cursorY + slideY, SAFE_BOUNDS.top, maxTextY);

    ctx.save();
    ctx.globalAlpha *= lineAlpha;
    ctx.beginPath();
    ctx.rect(
      SAFE_BOUNDS.left - 16,
      Math.max(SAFE_BOUNDS.top - 12, cursorY - 8),
      SAFE_BOUNDS.width + 32,
      lineHeight + 24,
    );
    ctx.clip();

    const trimmedLine = line.trim();
    const canEmphasizeSingleWordLastLine = lines.length > 1 && trimmedLine.length > 0;
    const shouldEmphasize =
      theme.headlineEmphasis !== "none" &&
      i === emphasizeLineIndex &&
      (trimmedLine.includes(" ") || canEmphasizeSingleWordLastLine);

    if (!shouldEmphasize) {
      ctx.font = font;
      ctx.fillStyle = theme.textPrimary;
      drawClampedText(ctx, line, anchorX, drawY, {
        align,
        baseline: "top",
        maxWidth,
        ...textStyle,
      });
      ctx.restore();
      cursorY += lineHeight;
      continue;
    }

    const words = trimmedLine.split(/\s+/);
    let prefixText = "";
    let accentWord = trimmedLine;
    if (words.length > 1) {
      const takeCount = words.length >= 3 && words[words.length - 1].length <= 3 ? 2 : 1;
      prefixText = words.slice(0, words.length - takeCount).join(" ");
      accentWord = words.slice(words.length - takeCount).join(" ");
    }

    ctx.font = font;
    const spaceW = Math.max(8, ctx.measureText(" ").width);
    const prefixW = prefixText ? ctx.measureText(prefixText).width : 0;

    const emphFont = theme.headlineEmphasis === "italic-underline" ? italicFont : font;
    ctx.font = emphFont;
    const accentW = ctx.measureText(accentWord).width;

    const knockoutPadH = theme.headlineEmphasis === "knockout-box" ? 16 : 0;
    const rawTotalW =
      (prefixText ? prefixW + spaceW : 0) + accentW + knockoutPadH * 2;
    const scaleX = rawTotalW > maxWidth && rawTotalW > 0 ? maxWidth / rawTotalW : 1;
    const fittedTotalW = rawTotalW * scaleX;

    const rawStartX = align === "center" ? anchorX - fittedTotalW / 2 : anchorX;
    const lineStartX = clamp(rawStartX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - fittedTotalW);

    if (prefixText) {
      ctx.font = font;
      ctx.fillStyle = theme.textPrimary;
      drawClampedText(ctx, prefixText, lineStartX, drawY, {
        align: "left",
        baseline: "top",
        maxWidth: Math.max(16, prefixW * scaleX),
        ...textStyle,
      });
    }

    const emphAnchorX = lineStartX + (prefixText ? (prefixW + spaceW) * scaleX : 0);
    const emphW = Math.max(16, accentW * scaleX);

    if (theme.headlineEmphasis === "italic-underline") {
      // True Italic serif (700) on emphasized phrase + crisp 2.5px animated champagne rule
      ctx.font = italicFont;
      ctx.fillStyle = theme.accentSecondary;
      drawClampedText(ctx, accentWord, emphAnchorX, drawY, {
        align: "left",
        baseline: "top",
        maxWidth: emphW,
        ...textStyle,
      });

      const swipeP = computeStaggerWindow(entranceProgress, 0.34, 0.92);
      const swipeW = emphW * easeOutExpo(swipeP);
      if (swipeW > 1) {
        const ruleY = clamp(
          drawY + fontSize + 5,
          SAFE_BOUNDS.top,
          Math.min(SAFE_BOUNDS.bottom, maxBottomY) - 3,
        );
        const ruleX = clamp(emphAnchorX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - swipeW);
        ctx.fillStyle = theme.accentColor;
        fillRoundedRect(ctx, ruleX, ruleY, swipeW, 2.5, 1.25);
      }
    } else if (theme.headlineEmphasis === "knockout-box") {
      // Sharp 8px-radius solid vermilion knockout box sweeping open left-to-right behind crisp white ink
      const scaledPadH = Math.max(8, Math.round(knockoutPadH * scaleX));
      const fullBoxW = Math.min(SAFE_BOUNDS.width, emphW + scaledPadH * 2);
      const swipeP = computeStaggerWindow(entranceProgress, 0.32, 0.88);
      const swipeW = fullBoxW * easeOutExpo(swipeP);
      const boxX = clamp(emphAnchorX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - fullBoxW);
      const boxH = Math.round(fontSize * 1.06) + 6;
      const boxY = clamp(
        drawY - 3,
        SAFE_BOUNDS.top,
        Math.min(SAFE_BOUNDS.bottom, maxBottomY) - boxH,
      );

      if (swipeW > 1) {
        ctx.fillStyle = theme.accentColor;
        fillRoundedRect(ctx, boxX, boxY, swipeW, boxH, 8);
      }

      ctx.font = font;
      ctx.fillStyle = theme.accentText;
      drawClampedText(ctx, accentWord, boxX + scaledPadH, drawY, {
        align: "left",
        baseline: "top",
        maxWidth: Math.max(16, fullBoxW - scaledPadH * 2),
        shadow: {
          color: "rgba(0, 0, 0, 0.25)",
          blur: 6,
          offsetX: 0,
          offsetY: 1,
        },
      });
    } else {
      // "accent-word": Clean emphasized word in accent color
      ctx.font = font;
      ctx.fillStyle = theme.accentColor;
      drawClampedText(ctx, accentWord, emphAnchorX, drawY, {
        align: "left",
        baseline: "top",
        maxWidth: emphW,
        ...textStyle,
      });
    }

    ctx.restore();
    cursorY += lineHeight;
  }

  ctx.restore();
  return cursorY;
}

function drawStaggeredSupportingLines(
  ctx: CanvasLike2D,
  lines: readonly string[],
  font: string,
  fontSize: number,
  lineHeight: number,
  fillStyle: string,
  anchorX: number,
  startY: number,
  maxWidth: number,
  align: "left" | "center",
  theme: ResolvedVisualTheme,
  entranceProgress: number,
  startAt: number,
  endAt: number,
  maxBottomY: number,
  useEditorialShadow: boolean = true,
): number {
  const p = computeStaggerWindow(entranceProgress, startAt, endAt);
  if (p <= 0.01) {
    return startY + lines.length * lineHeight;
  }

  const eased = easeEditorial(p);
  const slideY = lerp(12, 0, eased);
  const maxTextY = Math.max(SAFE_BOUNDS.top, Math.min(SAFE_BOUNDS.bottom, maxBottomY) - fontSize);
  const styleOpts = useEditorialShadow ? editorialTextStyle(fontSize, theme) : {};

  ctx.save();
  ctx.globalAlpha *= eased;
  ctx.font = font;
  ctx.fillStyle = fillStyle;
  let cursorY = startY;
  for (const line of lines) {
    const drawY = clamp(cursorY + slideY, SAFE_BOUNDS.top, maxTextY);
    drawClampedText(ctx, line, anchorX, drawY, {
      align,
      baseline: "top",
      maxWidth,
      ...styleOpts,
    });
    cursorY += lineHeight;
  }
  ctx.restore();
  return cursorY;
}

/**
 * Precision vector Architectural Compass Crosshair (⊕: thin circle + 4 cardinal ticks) for Atelier Magazine.
 */
function drawCompassCrosshairGlyph(
  ctx: CanvasLike2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  const tickOut = radius + 6;
  const tickIn = radius * 0.42;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // 4 cardinal ticks (N, E, S, W)
  ctx.beginPath();
  ctx.moveTo(cx, cy - tickOut);
  ctx.lineTo(cx, cy - tickIn);
  ctx.moveTo(cx, cy + tickIn);
  ctx.lineTo(cx, cy + tickOut);
  ctx.moveTo(cx - tickOut, cy);
  ctx.lineTo(cx - tickIn, cy);
  ctx.moveTo(cx + tickIn, cy);
  ctx.lineTo(cx + tickOut, cy);
  ctx.stroke();

  // Center precision point
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Crisp geometric vector route arrow (→) for Kinetic Swiss transit badge.
 */
function drawSwissRouteArrow(
  ctx: CanvasLike2D,
  x: number,
  cy: number,
  length: number,
  color: string,
): void {
  const head = 7;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  ctx.beginPath();
  ctx.moveTo(x, cy);
  ctx.lineTo(x + length, cy);
  ctx.moveTo(x + length - head, cy - head);
  ctx.lineTo(x + length, cy);
  ctx.lineTo(x + length - head, cy + head);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws clean 2px-stroke vector architectural icons for property specification tiles:
 * - King Bed (KT / BED / KAMAR TIDUR)
 * - Shower / Tub (KM / BATH / KAMAR MANDI)
 * - Car (CP / CAR / CARPORT / GARAGE)
 * - Verified Shield (SHM / HGB / TITLE / FREEHOLD / LEGAL)
 * - Dimension Square ⌜⌟ (LT / LB / AREA / SQFT / M² or fallback)
 */
function drawSpecCategoryIcon(
  ctx: CanvasLike2D,
  label: string,
  valText: string,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  const token = `${label} ${valText}`.toUpperCase();
  const r = size / 2;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (/\b(KT|BED|BEDS|BEDROOM|BEDROOMS|KAMAR\s*TIDUR)\b/i.test(token)) {
    // Architectural King Bed: headboard, dual pillows, mattress deck, and twin legs
    ctx.beginPath();
    // Headboard frame
    ctx.moveTo(cx - r * 0.72, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.72, cy - r * 0.62);
    ctx.lineTo(cx + r * 0.72, cy - r * 0.62);
    ctx.lineTo(cx + r * 0.72, cy + r * 0.02);
    // Mattress platform & legs
    ctx.moveTo(cx - r * 0.92, cy + r * 0.02);
    ctx.lineTo(cx + r * 0.92, cy + r * 0.02);
    ctx.moveTo(cx - r * 0.92, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.92, cy + r * 0.38);
    ctx.moveTo(cx - r * 0.92, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.92, cy + r * 0.66);
    ctx.moveTo(cx + r * 0.92, cy + r * 0.02);
    ctx.lineTo(cx + r * 0.92, cy + r * 0.66);
    // Twin king pillows
    ctx.rect(cx - r * 0.54, cy - r * 0.32, r * 0.44, r * 0.34);
    ctx.rect(cx + r * 0.1, cy - r * 0.32, r * 0.44, r * 0.34);
    ctx.stroke();
  } else if (/\b(KM|BATH|BATHS|BATHROOM|BATHROOMS|SHOWER|KAMAR\s*MANDI)\b/i.test(token)) {
    // Architectural Bathtub + Overhead Shower Arm
    ctx.beginPath();
    // Tub rim
    ctx.moveTo(cx - r * 0.92, cy + r * 0.04);
    ctx.lineTo(cx + r * 0.92, cy + r * 0.04);
    // Curved tub basin
    ctx.moveTo(cx - r * 0.82, cy + r * 0.04);
    ctx.lineTo(cx - r * 0.82, cy + r * 0.32);
    ctx.quadraticCurveTo(cx - r * 0.82, cy + r * 0.58, cx - r * 0.52, cy + r * 0.58);
    ctx.lineTo(cx + r * 0.52, cy + r * 0.58);
    ctx.quadraticCurveTo(cx + r * 0.82, cy + r * 0.58, cx + r * 0.82, cy + r * 0.32);
    ctx.lineTo(cx + r * 0.82, cy + r * 0.04);
    // Subtle legs
    ctx.moveTo(cx - r * 0.54, cy + r * 0.58);
    ctx.lineTo(cx - r * 0.62, cy + r * 0.74);
    ctx.moveTo(cx + r * 0.54, cy + r * 0.58);
    ctx.lineTo(cx + r * 0.62, cy + r * 0.74);
    // Curved shower pipe & nozzle
    ctx.moveTo(cx - r * 0.64, cy + r * 0.04);
    ctx.lineTo(cx - r * 0.64, cy - r * 0.48);
    ctx.quadraticCurveTo(cx - r * 0.64, cy - r * 0.74, cx - r * 0.36, cy - r * 0.74);
    ctx.lineTo(cx - r * 0.14, cy - r * 0.74);
    ctx.moveTo(cx - r * 0.24, cy - r * 0.64);
    ctx.lineTo(cx - r * 0.04, cy - r * 0.64);
    ctx.stroke();
  } else if (/\b(CP|CAR|CARS|CARPORT|GARAGE|PARKING|PARKIR)\b/i.test(token)) {
    // Architectural Car / Carport Silhouette
    ctx.beginPath();
    // Cabin roofline
    ctx.moveTo(cx - r * 0.62, cy - r * 0.04);
    ctx.lineTo(cx - r * 0.38, cy - r * 0.54);
    ctx.lineTo(cx + r * 0.38, cy - r * 0.54);
    ctx.lineTo(cx + r * 0.62, cy - r * 0.04);
    // Lower chassis body
    ctx.moveTo(cx - r * 0.9, cy - r * 0.04);
    ctx.lineTo(cx + r * 0.9, cy - r * 0.04);
    ctx.lineTo(cx + r * 0.9, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.72, cy + r * 0.38);
    ctx.moveTo(cx - r * 0.72, cy + r * 0.38);
    ctx.lineTo(cx - r * 0.9, cy + r * 0.38);
    ctx.lineTo(cx - r * 0.9, cy - r * 0.04);
    ctx.moveTo(cx - r * 0.28, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.28, cy + r * 0.38);
    ctx.stroke();

    // Twin wheels
    ctx.beginPath();
    ctx.arc(cx - r * 0.5, cy + r * 0.42, r * 0.22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + r * 0.5, cy + r * 0.42, r * 0.22, 0, Math.PI * 2);
    ctx.stroke();
  } else if (
    /\b(SHM|HGB|SHGB|TITLE|FREEHOLD|LEGAL|CERT|CERTIFICATE|SERTIFIKAT|PPJB|AJB|STRATA)\b/i.test(
      token,
    )
  ) {
    // Verified Legal Title Shield + Checkmark
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.84);
    ctx.lineTo(cx + r * 0.74, cy - r * 0.54);
    ctx.lineTo(cx + r * 0.72, cy + r * 0.04);
    ctx.quadraticCurveTo(cx + r * 0.68, cy + r * 0.58, cx, cy + r * 0.86);
    ctx.quadraticCurveTo(cx - r * 0.68, cy + r * 0.58, cx - r * 0.72, cy + r * 0.04);
    ctx.lineTo(cx - r * 0.74, cy - r * 0.54);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - r * 0.3, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.06, cy + r * 0.28);
    ctx.lineTo(cx + r * 0.34, cy - r * 0.22);
    ctx.stroke();
  } else {
    // Architectural Dimension Square ⌜⌟ (LT / LB / AREA / SQFT / M² / fallback)
    const outer = r * 0.78;
    const leg = r * 0.52;
    ctx.beginPath();
    // Top-left ⌜
    ctx.moveTo(cx - outer, cy - outer + leg);
    ctx.lineTo(cx - outer, cy - outer);
    ctx.lineTo(cx - outer + leg, cy - outer);
    // Top-right ⌝
    ctx.moveTo(cx + outer - leg, cy - outer);
    ctx.lineTo(cx + outer, cy - outer);
    ctx.lineTo(cx + outer, cy - outer + leg);
    // Bottom-right ⌟
    ctx.moveTo(cx + outer, cy + outer - leg);
    ctx.lineTo(cx + outer, cy + outer);
    ctx.lineTo(cx + outer - leg, cy + outer);
    // Bottom-left ⌞
    ctx.moveTo(cx - outer + leg, cy + outer);
    ctx.lineTo(cx - outer, cy + outer);
    ctx.lineTo(cx - outer, cy + outer - leg);
    // Diagonal dimension span
    ctx.moveTo(cx - r * 0.34, cy + r * 0.34);
    ctx.lineTo(cx + r * 0.34, cy - r * 0.34);
    ctx.stroke();
  }

  ctx.restore();
}

function applyClampedMotionBox(
  baseX: number,
  baseY: number,
  width: number,
  height: number,
  motion: MotionTransformState,
): { x: number; y: number; scale: number } {
  const rawX = baseX + motion.translateX;
  const rawY = baseY + motion.translateY;
  const x = clamp(rawX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - width);
  const y = clamp(rawY, SAFE_BOUNDS.top, SAFE_BOUNDS.bottom - height);

  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const availHalfW = Math.min(centerX - SAFE_BOUNDS.left, SAFE_BOUNDS.right - centerX);
  const availHalfH = Math.min(centerY - SAFE_BOUNDS.top, SAFE_BOUNDS.bottom - centerY);
  const maxScaleX = width > 0 ? (availHalfW * 2) / width : 1;
  const maxScaleY = height > 0 ? (availHalfH * 2) / height : 1;
  const maxSafeScale = Math.max(0.5, Math.min(maxScaleX, maxScaleY));
  const safeScale = Math.min(motion.scale, maxSafeScale);

  return { x, y, scale: safeScale };
}

function deriveSpecPairs(scene: Scene, spec?: PropertySpec): SpecPair[] {
  if (scene.specPairs && scene.specPairs.length > 0) {
    return scene.specPairs.slice(0, 6);
  }
  const pairs: SpecPair[] = [];
  if (spec?.landAreaSqm) pairs.push({ label: "LAND", value: `${spec.landAreaSqm} m²` });
  if (spec?.buildingAreaSqm) pairs.push({ label: "BUILDING", value: `${spec.buildingAreaSqm} m²` });
  if (spec?.areaSqft) pairs.push({ label: "AREA", value: `${spec.areaSqft} sqft` });
  if (spec?.bedrooms !== undefined) pairs.push({ label: "BEDROOMS", value: `${spec.bedrooms}` });
  if (spec?.bathrooms !== undefined) pairs.push({ label: "BATHROOMS", value: `${spec.bathrooms}` });
  if (spec?.carports !== undefined) pairs.push({ label: "CARPORT", value: `${spec.carports}` });
  if (spec?.certificate) pairs.push({ label: "TITLE", value: spec.certificate });

  if (pairs.length === 0) {
    pairs.push(
      { label: "TYPE", value: spec?.propertyType || "Residence" },
      { label: "MODE", value: spec?.listingMode === "rent" ? "For Rent" : "For Sale" },
    );
  }
  return pairs.slice(0, 6);
}

function deriveChecklistItems(scene: Scene, spec?: PropertySpec): string[] {
  if (scene.listItems && scene.listItems.length > 0) {
    return scene.listItems.slice(0, 4);
  }
  if (spec?.highlights && spec.highlights.length > 0) {
    return spec.highlights.slice(0, 4);
  }
  if (spec?.facilities && spec.facilities.length > 0) {
    return spec.facilities.slice(0, 4);
  }
  return [
    "Prime architectural layout",
    "Move-in ready condition",
    "Strategic neighborhood access",
  ];
}

function splitBigNumber(raw: string): { digits: string; unit: string } {
  const normalized = normalizeAreaUnits(raw.trim());
  const match = /^([+\-~]?\d[\d.,]*\+?)\s*(.*)$/.exec(normalized);
  if (!match) {
    return { digits: normalized, unit: "" };
  }
  return {
    digits: match[1],
    unit: match[2].trim(),
  };
}

/**
 * Rolls pure non-currency, non-range numeric metrics from ~15% up to target
 * over revealProgress 0..0.52 using easeOutQuart. Prices, ranges, and settled
 * frames (>= 0.999) always render the exact original digits unchanged.
 */
function formatAnimatedBigNumberDigits(
  raw: string,
  digits: string,
  revealProgress: number,
): string {
  if (revealProgress >= 0.999) {
    return digits;
  }

  if (
    /\b(rp|idr|usd|miliar|milyar|juta|jt|rb|ribu)\b/i.test(raw) ||
    /[$€£]/.test(raw) ||
    /\bM\b/.test(raw) ||
    /\d\s*M\b/.test(raw) ||
    /[–—\-+/~]/.test(raw)
  ) {
    return digits;
  }

  const numMatch = /^(\d+)(?:([.,])(\d{1,2}))?$/.exec(digits.trim());
  if (!numMatch) {
    return digits;
  }

  const integerPart = numMatch[1];
  const sep = numMatch[2];
  const fracPart = numMatch[3];
  const target = Number.parseFloat(fracPart ? `${integerPart}.${fracPart}` : integerPart);
  if (!Number.isFinite(target) || target <= 1) {
    return digits;
  }

  const countP = clamp01(revealProgress / 0.52);
  const eased = easeOutQuart(countP);

  if (fracPart && sep) {
    const startVal = target >= 2 ? Math.max(1, Math.round(target * 0.15)) : target * 0.15;
    const current = lerp(startVal, target, eased);
    return current.toFixed(fracPart.length).replace(".", sep);
  }

  const startVal = Math.max(1, Math.round(target * 0.15));
  const current = Math.round(lerp(startVal, target, eased));
  return String(current);
}

function formatAnimatedTimeString(rawTime: string, revealProgress: number): string {
  const { digits, unit } = splitBigNumber(rawTime);
  const animated = formatAnimatedBigNumberDigits(rawTime, digits, revealProgress);
  return unit ? `${animated} ${unit}` : animated;
}

function deriveLocationTimeAndSupport(
  scene: Scene,
  spec?: PropertySpec,
): { timeText: string; supportText: string } {
  if (spec?.accessPoints && spec.accessPoints.length > 0) {
    const first = spec.accessPoints[0];
    const timeText =
      first.minutes !== undefined
        ? `${first.minutes} min`
        : first.distanceKm !== undefined
          ? `${first.distanceKm} km`
          : scene.badgeText || "";
    const extraAccess = spec.accessPoints
      .slice(1, 3)
      .map((ap) =>
        ap.minutes !== undefined
          ? `${ap.minutes} min ${ap.label}`
          : ap.distanceKm !== undefined
            ? `${ap.distanceKm} km ${ap.label}`
            : ap.label,
      );
    const supportText =
      scene.subheadlineText ||
      (extraAccess.length > 0 ? extraAccess.join("  ·  ") : first.label);
    return { timeText, supportText };
  }
  return {
    timeText: scene.badgeText || "",
    supportText: scene.subheadlineText || "",
  };
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "RE";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Renders any of the 11 boutique real-estate DesignBlockTypes strictly inside
 * the 9:16 safe text bounds x: [72..1008], y: [220..1680], powered by 3 distinct
 * motion super systems (`Atelier Magazine`, `Architectural Bento HUD`, `Kinetic Swiss Poster`).
 */
export function renderDesignBlock(
  ctx: CanvasLike2D,
  input: DesignBlockRenderInput,
): DesignBlockRenderResult | null {
  const { scene, brandKit, lookId, propertySpec } = input;

  if (scene.blockType === "no-text") {
    return null;
  }

  const theme = resolveVisualTheme(brandKit, lookId, input.safeZoneMetric);
  const topClearance = input.topClearancePx ?? 0;
  const bottomClearance = input.bottomClearancePx ?? 0;
  const headlineWeight = getHeadlineWeight(lookId);

  const envelope =
    input.sceneElapsedMs !== undefined
      ? computeSceneEnvelope(input.sceneElapsedMs, scene.durationMs, scene.entranceMotion)
      : null;

  const entranceProgress =
    input.entranceProgress !== undefined
      ? clamp01(input.entranceProgress)
      : envelope?.entranceProgress ?? 1;

  const revealProgress =
    input.revealProgress !== undefined
      ? clamp01(input.revealProgress)
      : envelope?.revealProgress ?? 1;

  const motion =
    envelope && input.entranceProgress === undefined
      ? envelope.transform
      : computeEntranceTransform(scene.entranceMotion, entranceProgress);

  if (motion.opacity <= 0.005) {
    return null;
  }

  const maxAvailH = Math.max(120, SAFE_BOUNDS.height - topClearance - bottomClearance);
  const isMidTourBeat =
    scene.beatRole === "hero-space" ||
    scene.beatRole === "specs" ||
    scene.beatRole === "location-lifestyle";
  const suppressMidTourSubheadline = Boolean(input.hasVisibleCaption) && isMidTourBeat;

  const withMotionFrame = (
    boxWidth: number,
    boxHeight: number,
    baseX: number,
    baseY: number,
    drawFn: (box: BoundingBox) => { visibleChecklistItems?: number; qrUrl?: string } | void,
  ): DesignBlockRenderResult => {
    const placed = applyClampedMotionBox(baseX, baseY, boxWidth, boxHeight, motion);
    const box: BoundingBox = {
      left: placed.x,
      top: placed.y,
      right: placed.x + boxWidth,
      bottom: placed.y + boxHeight,
    };

    ctx.save();
    ctx.globalAlpha *= clamp01(motion.opacity);

    if (motion.clipProgress < 0.999) {
      ctx.beginPath();
      const clipH = Math.max(1, boxHeight * motion.clipProgress);
      ctx.rect(box.left - 12, box.top - 12, boxWidth + 24, clipH + 24);
      ctx.clip();
    }

    if (Math.abs(placed.scale - 1) > 0.001) {
      const cx = box.left + boxWidth / 2;
      const cy = box.top + boxHeight / 2;
      ctx.translate(cx, cy);
      ctx.scale(placed.scale, placed.scale);
      ctx.translate(-cx, -cy);
    }

    const extra = drawFn(box) ?? {};
    ctx.restore();

    return {
      blockType: scene.blockType,
      cardBox: box,
      ...extra,
    };
  };

  switch (scene.blockType) {
    case "hook-classic": {
      const align = theme.defaultAlign;
      const boxW = align === "left" ? LEFT_MAX_W : CENTER_MAX_W;
      const baseX = align === "left" ? LEFT_ANCHOR_X : CENTER_LEFT_X;
      const kicker = scene.kickerText || propertySpec?.propertyType || "RESIDENCE";
      const rawHeadline = scene.headlineText || propertySpec?.title || scene.spokenText;
      const headline = theme.headlineUppercase ? rawHeadline.toUpperCase() : rawHeadline;

      const headFit = fitTextLines(ctx, headline, {
        maxWidth: boxW,
        maxLines: 3,
        maxFontSize: lookId === "luxury-editorial" ? 98 : 84,
        minFontSize: lookId === "luxury-editorial" ? 56 : 50,
        fontWeight: headlineWeight,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: lookId === "luxury-editorial" ? 1.08 : 1.12,
      });

      const rawSub = scene.subheadlineText || "";
      const suppressSubForCaption = Boolean(input.hasVisibleCaption) && headFit.lines.length >= 2;
      const sub =
        !suppressSubForCaption && rawSub && !isRedundantSuperLine(rawSub, [kicker, rawHeadline])
          ? rawSub
          : "";

      const subFit = sub
        ? fitTextLines(ctx, sub, {
            maxWidth: boxW,
            maxLines: 2,
            maxFontSize: 40,
            minFontSize: 30,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.24,
          })
        : null;

      const headerH = lookId === "luxury-editorial" ? 50 : 62;
      const subGap = subFit && subFit.lines.length > 0 ? 12 : 0;
      const rawTotalH =
        headerH + headFit.totalHeight + subGap + (subFit ? subFit.totalHeight : 0);
      const compactVertical = rawTotalH > maxAvailH;
      const totalH = Math.min(maxAvailH, rawTotalH);
      const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, false);

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        const anchorX = align === "left" ? box.left : box.left + boxW / 2;
        let cursorY = box.top;

        if (lookId === "clean-modern") {
          const cap = drawBentoDistrictCapsule(
            ctx,
            kicker,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            box.bottom,
          );
          cursorY += cap.height + (compactVertical ? 6 : 10);
        } else {
          cursorY +=
            drawLookEyebrow(
              ctx,
              scene.index,
              kicker,
              anchorX,
              cursorY,
              boxW,
              align,
              theme,
              entranceProgress,
              box.bottom,
            ) + (compactVertical ? 4 : 8);
        }

        cursorY = drawEditorialHeadlineLines(
          ctx,
          headFit.lines,
          headFit.font,
          headFit.fontSize,
          headFit.lineHeight,
          anchorX,
          cursorY,
          boxW,
          align,
          theme,
          entranceProgress,
          box.bottom,
        );

        if (subFit && subFit.lines.length > 0) {
          cursorY += compactVertical ? 6 : 10;
          drawStaggeredSupportingLines(
            ctx,
            subFit.lines,
            subFit.font,
            subFit.fontSize,
            subFit.lineHeight,
            theme.textSecondary,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            0.28,
            0.76,
            box.bottom,
          );
        }
      });
    }

    case "hook-split": {
      // Left-anchored split composition across all 3 super systems
      const boxW = LEFT_MAX_W;
      const baseX = LEFT_ANCHOR_X;
      const kicker = scene.kickerText || propertySpec?.propertyType || "RESIDENCE";
      const rawHeadline = scene.headlineText || propertySpec?.title || scene.spokenText;
      const headline = theme.headlineUppercase ? rawHeadline.toUpperCase() : rawHeadline;

      const headFit = fitTextLines(ctx, headline, {
        maxWidth: boxW,
        maxLines: 3,
        maxFontSize: lookId === "luxury-editorial" ? 92 : 80,
        minFontSize: lookId === "luxury-editorial" ? 56 : 50,
        fontWeight: headlineWeight,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: lookId === "luxury-editorial" ? 1.08 : 1.12,
      });

      const rawSub = scene.subheadlineText || "";
      const suppressSubForCaption = Boolean(input.hasVisibleCaption) && headFit.lines.length >= 2;
      const sub =
        !suppressSubForCaption && rawSub && !isRedundantSuperLine(rawSub, [kicker, rawHeadline])
          ? rawSub
          : "";

      const subFit = sub
        ? fitTextLines(ctx, sub, {
            maxWidth: boxW,
            maxLines: 2,
            maxFontSize: 40,
            minFontSize: 30,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.24,
          })
        : null;

      const headerH = lookId === "luxury-editorial" ? 50 : 62;
      const rawTotalH =
        headerH +
        headFit.totalHeight +
        (subFit && subFit.lines.length > 0 ? 12 + subFit.totalHeight : 0);
      const compactVertical = rawTotalH > maxAvailH;
      const totalH = Math.min(maxAvailH, rawTotalH);
      const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, false);

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        let cursorY = box.top;

        if (lookId === "clean-modern") {
          const cap = drawBentoDistrictCapsule(
            ctx,
            kicker,
            box.left,
            cursorY,
            boxW,
            "left",
            theme,
            entranceProgress,
            box.bottom,
          );
          cursorY += cap.height + (compactVertical ? 6 : 10);
        } else {
          cursorY +=
            drawLookEyebrow(
              ctx,
              scene.index,
              kicker,
              box.left,
              cursorY,
              boxW,
              "left",
              theme,
              entranceProgress,
              box.bottom,
            ) + (compactVertical ? 4 : 8);
        }

        cursorY = drawEditorialHeadlineLines(
          ctx,
          headFit.lines,
          headFit.font,
          headFit.fontSize,
          headFit.lineHeight,
          box.left,
          cursorY,
          boxW,
          "left",
          theme,
          entranceProgress,
          box.bottom,
        );

        if (subFit && subFit.lines.length > 0) {
          cursorY += compactVertical ? 6 : 12;
          drawStaggeredSupportingLines(
            ctx,
            subFit.lines,
            subFit.font,
            subFit.fontSize,
            subFit.lineHeight,
            theme.textSecondary,
            box.left,
            cursorY,
            boxW,
            "left",
            theme,
            entranceProgress,
            0.28,
            0.76,
            box.bottom,
          );
        }
      });
    }

    case "headline-stack": {
      const align = theme.defaultAlign;
      const boxW = align === "left" ? LEFT_MAX_W : CENTER_MAX_W;
      const baseX = align === "left" ? LEFT_ANCHOR_X : CENTER_LEFT_X;
      const kicker = scene.kickerText || scene.badgeText || "ARCHITECTURAL LIVING";
      const rawHeadline = scene.headlineText || propertySpec?.title || scene.spokenText;
      const headline = theme.headlineUppercase ? rawHeadline.toUpperCase() : rawHeadline;
      const rawSub = suppressMidTourSubheadline ? "" : scene.subheadlineText || "";
      const sub = rawSub && !isRedundantSuperLine(rawSub, [kicker, rawHeadline]) ? rawSub : "";
      const isSpatialWalkthrough =
        scene.beatRole === "hero-space" || scene.beatRole === "cold-open";

      const headFit = fitTextLines(ctx, headline, {
        maxWidth: boxW,
        maxLines: isSpatialWalkthrough ? 2 : 3,
        maxFontSize: isSpatialWalkthrough
          ? lookId === "luxury-editorial"
            ? 78
            : 70
          : lookId === "luxury-editorial"
            ? 98
            : 84,
        minFontSize: isSpatialWalkthrough
          ? 46
          : lookId === "luxury-editorial"
            ? 56
            : 50,
        fontWeight: headlineWeight,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: lookId === "luxury-editorial" ? 1.08 : 1.12,
      });

      const subFit = sub
        ? fitTextLines(ctx, sub, {
            maxWidth: boxW,
            maxLines: 2,
            maxFontSize: 40,
            minFontSize: 30,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.24,
          })
        : null;

      const headerH = lookId === "luxury-editorial" ? 50 : 62;
      const totalH = Math.min(
        maxAvailH,
        headerH + headFit.totalHeight + (subFit && subFit.lines.length > 0 ? 14 + subFit.totalHeight : 0),
      );
      const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, false);

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        const anchorX = align === "left" ? box.left : box.left + boxW / 2;
        let cursorY = box.top;

        cursorY +=
          drawLookEyebrow(
            ctx,
            scene.index,
            kicker,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            box.bottom,
          ) + 6;

        cursorY = drawEditorialHeadlineLines(
          ctx,
          headFit.lines,
          headFit.font,
          headFit.fontSize,
          headFit.lineHeight,
          anchorX,
          cursorY,
          boxW,
          align,
          theme,
          entranceProgress,
          box.bottom,
        );

        if (subFit && subFit.lines.length > 0) {
          cursorY += 12;
          drawStaggeredSupportingLines(
            ctx,
            subFit.lines,
            subFit.font,
            subFit.fontSize,
            subFit.lineHeight,
            theme.textSecondary,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            0.28,
            0.76,
            box.bottom,
          );
        }
      });
    }

    case "big-number": {
      const align = theme.defaultAlign;
      const boxW = align === "left" ? LEFT_MAX_W : CENTER_MAX_W;
      const baseX = align === "left" ? LEFT_ANCHOR_X : CENTER_LEFT_X;
      const kicker = scene.kickerText || scene.badgeText || "KEY HIGHLIGHT";
      const heroRaw = scene.headlineText || "332 m²";
      const { digits, unit } = splitBigNumber(heroRaw);
      const rawDescriptor = suppressMidTourSubheadline ? "" : scene.subheadlineText || scene.spokenText;
      const descriptor =
        rawDescriptor && !isRedundantSuperLine(rawDescriptor, [kicker, heroRaw])
          ? rawDescriptor
          : "";

      const numFit = fitTextLines(ctx, digits, {
        maxWidth: unit ? Math.floor(boxW * 0.72) : boxW,
        maxLines: 1,
        maxFontSize: 148,
        minFontSize: 80,
        fontWeight: headlineWeight,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: 1.04,
      });

      const unitFontSize = Math.max(44, Math.round(numFit.fontSize * 0.38));
      const unitFont =
        lookId === "luxury-editorial"
          ? buildItalicFontString(700, unitFontSize, theme.headingFontFamily)
          : buildFontString(700, unitFontSize, theme.bodyFontFamily);

      const descFit = descriptor
        ? fitTextLines(ctx, theme.headlineUppercase ? descriptor.toUpperCase() : descriptor, {
            maxWidth: boxW,
            maxLines: 2,
            maxFontSize: 42,
            minFontSize: 32,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.24,
          })
        : null;

      const headerH = lookId === "luxury-editorial" ? 50 : 62;
      const totalH = Math.min(
        maxAvailH,
        headerH +
          numFit.totalHeight +
          (descFit && descFit.lines.length > 0 ? 14 + descFit.totalHeight : 0),
      );
      const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, false);

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        const anchorX = align === "left" ? box.left : box.left + boxW / 2;
        let cursorY = box.top;

        cursorY +=
          drawLookEyebrow(
            ctx,
            scene.index,
            kicker,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            box.bottom,
          ) + 6;

        const numP = computeStaggerWindow(entranceProgress, 0.06, 0.56);
        if (numP > 0.01) {
          const numE = easeEditorial(numP);
          const numSlideY = lerp(20, 0, numE);
          const maxNumY = Math.max(
            SAFE_BOUNDS.top,
            Math.min(SAFE_BOUNDS.bottom, box.bottom) - numFit.fontSize,
          );
          const numDrawY = clamp(cursorY + numSlideY, SAFE_BOUNDS.top, maxNumY);

          const rawDigitsText = numFit.lines[0] ?? digits;
          const displayDigitsText = formatAnimatedBigNumberDigits(
            heroRaw,
            rawDigitsText,
            revealProgress,
          );
          ctx.save();
          ctx.globalAlpha *= clamp01(easeOutCubic(Math.min(1, numP * 1.45)));
          ctx.font = numFit.font;
          const digitsW = Math.min(boxW, ctx.measureText(displayDigitsText).width);
          let unitW = 0;
          const unitGap = unit ? 14 : 0;
          if (unit) {
            ctx.font = unitFont;
            unitW = Math.min(boxW * 0.35, ctx.measureText(unit).width);
          }

          const rawComboW = digitsW + unitGap + unitW;
          const scaleX = rawComboW > boxW && rawComboW > 0 ? boxW / rawComboW : 1;
          const comboW = rawComboW * scaleX;
          const rawStartX = align === "left" ? box.left : anchorX - comboW / 2;
          const startX = clamp(rawStartX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - comboW);

          ctx.font = numFit.font;
          ctx.fillStyle = theme.accentColor;
          drawClampedText(ctx, displayDigitsText, startX, numDrawY, {
            align: "left",
            baseline: "top",
            maxWidth: Math.max(24, digitsW * scaleX),
            ...editorialTextStyle(numFit.fontSize, theme),
          });

          if (unit) {
            ctx.font = unitFont;
            ctx.fillStyle = theme.textPrimary;
            const unitY = clamp(
              numDrawY + Math.max(0, numFit.fontSize - unitFontSize - 10),
              SAFE_BOUNDS.top,
              Math.min(SAFE_BOUNDS.bottom, box.bottom) - unitFontSize,
            );
            drawClampedText(ctx, unit, startX + (digitsW + unitGap) * scaleX, unitY, {
              align: "left",
              baseline: "top",
              maxWidth: Math.max(16, unitW * scaleX),
              ...editorialTextStyle(unitFontSize, theme),
            });
          }
          ctx.restore();
        }

        if (descFit && descFit.lines.length > 0) {
          cursorY += numFit.totalHeight + 10;

          drawStaggeredSupportingLines(
            ctx,
            descFit.lines,
            descFit.font,
            descFit.fontSize,
            descFit.lineHeight,
            theme.textPrimary,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            0.28,
            0.76,
            box.bottom,
          );
        }
      });
    }

    case "price-card": {
      const kicker =
        scene.kickerText ||
        (propertySpec?.listingMode === "rent" ? "SEWA MULAI" : "HARGA MULAI");
      const priceText = scene.headlineText || propertySpec?.priceDisplay || "Contact for Price";
      const rawSubText =
        scene.subheadlineText ||
        propertySpec?.installmentDisplay ||
        scene.badgeText ||
        "";
      const subText =
        rawSubText && !isRedundantSuperLine(rawSubText, [kicker, priceText]) ? rawSubText : "";

      if (lookId === "flash-promo") {
        // Kinetic Swiss Poster: Two-Column Split Launch Ticket (540..840px)
        const minCardW = 540;
        const maxCardW = 840;
        const cardW = clamp(780, minCardW, maxCardW);
        const stubW = Math.round(cardW * 0.34);
        const rightW = cardW - stubW;
        const stubInnerW = stubW - 28;
        const rightInnerW = rightW - 48;
        const padY = 24;

        const stubFit = fitTextLines(ctx, kicker.toUpperCase(), {
          maxWidth: stubInnerW,
          maxLines: 3,
          maxFontSize: 28,
          minFontSize: 26,
          fontWeight: 800,
          fontFamily: theme.headingFontFamily,
          lineHeightRatio: 1.18,
        });

        const priceFit = fitTextLines(ctx, priceText.toUpperCase(), {
          maxWidth: rightInnerW,
          maxLines: 2,
          maxFontSize: 84,
          minFontSize: 48,
          fontWeight: 800,
          fontFamily: theme.headingFontFamily,
          lineHeightRatio: 1.1,
        });

        const subFit = subText
          ? fitTextLines(ctx, subText, {
              maxWidth: rightInnerW,
              maxLines: 2,
              maxFontSize: 36,
              minFontSize: 28,
              fontWeight: 600,
              fontFamily: theme.bodyFontFamily,
              lineHeightRatio: 1.22,
            })
          : null;

        const rightContentH =
          priceFit.totalHeight + (subFit && subFit.lines.length > 0 ? 12 + subFit.totalHeight : 0);
        const cardH = Math.min(
          maxAvailH,
          Math.max(176, padY * 2 + Math.max(stubFit.totalHeight, rightContentH)),
        );
        const baseX = Math.round(CENTER_X - cardW / 2);
        const baseY = getZoneAnchorY(scene.textZone, cardH, topClearance, bottomClearance);
        drawLocalizedEditorialScrim(ctx, baseY, cardH, theme, motion.opacity, true);

        return withMotionFrame(cardW, cardH, baseX, baseY, (box) => {
          // Left solid vermilion stub + right translucent carbon glass panel (drawn once each, no alpha compounding)
          ctx.save();
          ctx.shadowColor = theme.cardShadow;
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 8;
          ctx.fillStyle = theme.accentColor;
          fillRoundedRect(ctx, box.left, box.top, stubW, cardH, [12, 0, 0, 12]);
          ctx.fillStyle = TRANSLUCENT_CARBON;
          fillRoundedRect(ctx, box.left + stubW, box.top, rightW, cardH, [0, 12, 12, 0]);
          ctx.restore();

          ctx.save();
          // Crisp 1.5px vertical ticket divider
          ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
          ctx.fillRect(box.left + stubW - 0.75, box.top + 10, 1.5, cardH - 20);

          // Crisp outer perimeter stroke
          ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
          ctx.lineWidth = 1.25;
          strokeRoundedRect(ctx, box.left, box.top, cardW, cardH, 12);
          ctx.restore();

          // Left stub text (vertically centered)
          const stubCx = box.left + stubW / 2;
          const stubStartY = box.top + Math.max(padY, Math.round((cardH - stubFit.totalHeight) / 2));
          drawStaggeredSupportingLines(
            ctx,
            stubFit.lines,
            stubFit.font,
            stubFit.fontSize,
            stubFit.lineHeight,
            theme.accentText,
            stubCx,
            stubStartY,
            stubInnerW,
            "center",
            theme,
            entranceProgress,
            0.0,
            0.38,
            box.bottom,
            false,
          );

          // Right carbon panel text
          const rightX = box.left + stubW + 24;
          let rightY = box.top + Math.max(padY, Math.round((cardH - rightContentH) / 2));
          rightY = drawStaggeredSupportingLines(
            ctx,
            priceFit.lines,
            priceFit.font,
            priceFit.fontSize,
            priceFit.lineHeight,
            "#FFFFFF",
            rightX,
            rightY,
            rightInnerW,
            "left",
            theme,
            entranceProgress,
            0.1,
            0.62,
            box.bottom,
            false,
          );

          if (subFit && subFit.lines.length > 0) {
            rightY += 10;
            drawStaggeredSupportingLines(
              ctx,
              subFit.lines,
              subFit.font,
              subFit.fontSize,
              subFit.lineHeight,
              theme.textMuted,
              rightX,
              rightY,
              rightInnerW,
              "left",
              theme,
              entranceProgress,
              0.24,
              0.74,
              box.bottom,
              false,
            );
          }
        });
      }

      // Atelier Magazine (Warm Linen Monograph Plinth) or Architectural Bento HUD (Smoked Pearl Bento Card)
      const padX = 48;
      const padY = 26;
      const maxCardW = 840;
      const minCardW = 540;
      const maxInnerW = maxCardW - padX * 2;
      const isLinenPlinth = lookId === "luxury-editorial";

      const priceFit = fitTextLines(ctx, priceText, {
        maxWidth: maxInnerW,
        maxLines: 2,
        maxFontSize: isLinenPlinth ? 88 : 84,
        minFontSize: 48,
        fontWeight: headlineWeight,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: 1.1,
      });

      const subFit = subText
        ? fitTextLines(ctx, subText, {
            maxWidth: maxInnerW,
            maxLines: 2,
            maxFontSize: 36,
            minFontSize: 28,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.22,
          })
        : null;

      ctx.font = buildFontString(700, 28, theme.bodyFontFamily);
      const kickerW = Math.min(maxInnerW, ctx.measureText(kicker.toUpperCase()).width);
      const widestContent = Math.max(kickerW, priceFit.maxLineWidth, subFit?.maxLineWidth ?? 0);
      const cardW = clamp(Math.ceil(widestContent) + padX * 2, minCardW, maxCardW);
      const innerW = cardW - padX * 2;
      const cardH = Math.min(
        maxAvailH,
        padY * 2 +
          38 +
          12 +
          priceFit.totalHeight +
          (subFit && subFit.lines.length > 0 ? 12 + subFit.totalHeight : 0),
      );

      const baseX = Math.round(CENTER_X - cardW / 2);
      const baseY = getZoneAnchorY(scene.textZone, cardH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, cardH, theme, motion.opacity, true);

      return withMotionFrame(cardW, cardH, baseX, baseY, (box) => {
        if (isLinenPlinth) {
          drawWarmLinenPlinth(ctx, box.left, box.top, cardW, cardH, theme, 16);
        } else {
          drawSurfaceCard(ctx, box.left, box.top, cardW, cardH, theme, {
            fill: SMOKED_GLASS_PRICE_BG,
            border: SPECULAR_WHITE_RIM,
            borderWidth: 1,
            radius: 18,
          });
          // 5px vertical emerald accent bar on left edge
          ctx.save();
          ctx.fillStyle = theme.accentColor;
          fillRoundedRect(ctx, box.left + 14, box.top + 22, 5, cardH - 44, 2.5);
          ctx.restore();
        }

        const textAlign: "left" | "center" = isLinenPlinth ? "center" : "left";
        const anchorX = isLinenPlinth ? box.left + cardW / 2 : box.left + padX;
        let cursorY = box.top + padY;

        const kickerP = computeStaggerWindow(entranceProgress, 0.0, 0.34);
        if (kickerP > 0.01) {
          ctx.save();
          ctx.globalAlpha *= easeEditorial(kickerP);
          ctx.font = buildFontString(700, 28, theme.bodyFontFamily);
          ctx.fillStyle = theme.accentColor;
          drawClampedText(ctx, kicker.toUpperCase(), anchorX, cursorY, {
            align: textAlign,
            baseline: "top",
            maxWidth: innerW,
          });
          ctx.restore();
        }
        cursorY += 40;

        cursorY += 8;
        cursorY = drawStaggeredSupportingLines(
          ctx,
          priceFit.lines,
          priceFit.font,
          priceFit.fontSize,
          priceFit.lineHeight,
          isLinenPlinth ? theme.plinthText : "#FFFFFF",
          anchorX,
          cursorY,
          innerW,
          textAlign,
          theme,
          entranceProgress,
          0.1,
          0.6,
          box.bottom,
          false,
        );

        if (subFit && subFit.lines.length > 0) {
          cursorY += 10;
          drawStaggeredSupportingLines(
            ctx,
            subFit.lines,
            subFit.font,
            subFit.fontSize,
            subFit.lineHeight,
            isLinenPlinth ? theme.plinthMuted : theme.textSecondary,
            anchorX,
            cursorY,
            innerW,
            textAlign,
            theme,
            entranceProgress,
            0.22,
            0.72,
            box.bottom,
            false,
          );
        }
      });
    }

    case "promo-badge": {
      const badgeLabel = scene.badgeText || scene.kickerText || "LIMITED OFFER";
      const rawHeadline =
        scene.headlineText || propertySpec?.promoText || "Special Financing Available";
      const headline = theme.headlineUppercase ? rawHeadline.toUpperCase() : rawHeadline;
      const rawSub = scene.subheadlineText || propertySpec?.installmentDisplay || "";
      const sub =
        rawSub && !isRedundantSuperLine(rawSub, [badgeLabel, rawHeadline]) ? rawSub : "";

      if (lookId === "flash-promo") {
        // Kinetic Swiss Poster: Two-Column Split Launch Ticket (540..840px)
        const cardW = 800;
        const stubW = Math.round(cardW * 0.34);
        const rightW = cardW - stubW;
        const stubInnerW = stubW - 28;
        const rightInnerW = rightW - 36;
        const padY = 24;

        const stubFit = fitTextLines(ctx, badgeLabel.toUpperCase(), {
          maxWidth: stubInnerW,
          maxLines: 3,
          maxFontSize: 28,
          minFontSize: 26,
          fontWeight: 800,
          fontFamily: theme.headingFontFamily,
          lineHeightRatio: 1.18,
        });

        const headFit = fitTextLines(ctx, headline, {
          maxWidth: rightInnerW,
          maxLines: 3,
          maxFontSize: 62,
          minFontSize: 40,
          fontWeight: 800,
          fontFamily: theme.headingFontFamily,
          lineHeightRatio: 1.12,
        });

        const subFit = sub
          ? fitTextLines(ctx, sub, {
              maxWidth: rightInnerW,
              maxLines: 2,
              maxFontSize: 34,
              minFontSize: 28,
              fontWeight: 600,
              fontFamily: theme.bodyFontFamily,
              lineHeightRatio: 1.22,
            })
          : null;

        const rightContentH =
          headFit.totalHeight + (subFit && subFit.lines.length > 0 ? 12 + subFit.totalHeight : 0);
        const cardH = Math.min(
          maxAvailH,
          Math.max(176, padY * 2 + Math.max(stubFit.totalHeight, rightContentH)),
        );
        const baseX = Math.round(CENTER_X - cardW / 2);
        const baseY = getZoneAnchorY(scene.textZone, cardH, topClearance, bottomClearance);
        drawLocalizedEditorialScrim(ctx, baseY, cardH, theme, motion.opacity, true);

        return withMotionFrame(cardW, cardH, baseX, baseY, (box) => {
          ctx.save();
          ctx.shadowColor = theme.cardShadow;
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 8;
          ctx.fillStyle = theme.accentColor;
          fillRoundedRect(ctx, box.left, box.top, stubW, cardH, [12, 0, 0, 12]);
          ctx.fillStyle = TRANSLUCENT_CARBON;
          fillRoundedRect(ctx, box.left + stubW, box.top, rightW, cardH, [0, 12, 12, 0]);
          ctx.restore();

          ctx.save();
          ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
          ctx.fillRect(box.left + stubW - 0.75, box.top + 10, 1.5, cardH - 20);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
          ctx.lineWidth = 1.25;
          strokeRoundedRect(ctx, box.left, box.top, cardW, cardH, 12);
          ctx.restore();

          const stubCx = box.left + stubW / 2;
          const stubStartY = box.top + Math.max(padY, Math.round((cardH - stubFit.totalHeight) / 2));
          drawStaggeredSupportingLines(
            ctx,
            stubFit.lines,
            stubFit.font,
            stubFit.fontSize,
            stubFit.lineHeight,
            theme.accentText,
            stubCx,
            stubStartY,
            stubInnerW,
            "center",
            theme,
            entranceProgress,
            0.0,
            0.38,
            box.bottom,
            false,
          );

          const rightX = box.left + stubW + 18;
          let rightY = box.top + Math.max(padY, Math.round((cardH - rightContentH) / 2));
          rightY = drawStaggeredSupportingLines(
            ctx,
            headFit.lines,
            headFit.font,
            headFit.fontSize,
            headFit.lineHeight,
            "#FFFFFF",
            rightX,
            rightY,
            rightInnerW,
            "left",
            theme,
            entranceProgress,
            0.1,
            0.62,
            box.bottom,
            false,
          );

          if (subFit && subFit.lines.length > 0) {
            rightY += 10;
            drawStaggeredSupportingLines(
              ctx,
              subFit.lines,
              subFit.font,
              subFit.fontSize,
              subFit.lineHeight,
              theme.textMuted,
              rightX,
              rightY,
              rightInnerW,
              "left",
              theme,
              entranceProgress,
              0.24,
              0.74,
              box.bottom,
              false,
            );
          }
        });
      }

      // Atelier Magazine (Warm Linen Plinth) or Architectural Bento HUD (Smoked Pearl Bento Card)
      const padX = 48;
      const padY = 26;
      const maxCardW = 840;
      const minCardW = 540;
      const maxInnerW = maxCardW - padX * 2;
      const isLinenPlinth = lookId === "luxury-editorial";

      const headFit = fitTextLines(ctx, headline, {
        maxWidth: maxInnerW,
        maxLines: 2,
        maxFontSize: 62,
        minFontSize: 40,
        fontWeight: headlineWeight,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: 1.14,
      });

      const subFit = sub
        ? fitTextLines(ctx, sub, {
            maxWidth: maxInnerW,
            maxLines: 2,
            maxFontSize: 34,
            minFontSize: 28,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.22,
          })
        : null;

      ctx.font = buildFontString(700, 28, theme.bodyFontFamily);
      const badgeW = Math.min(maxInnerW, ctx.measureText(badgeLabel.toUpperCase()).width + 40);
      const widestContent = Math.max(badgeW, headFit.maxLineWidth, subFit?.maxLineWidth ?? 0);
      const cardW = clamp(Math.ceil(widestContent) + padX * 2, minCardW, maxCardW);
      const innerW = cardW - padX * 2;
      const tagH = 46;
      const cardH = Math.min(
        maxAvailH,
        padY * 2 +
          tagH +
          16 +
          headFit.totalHeight +
          (subFit && subFit.lines.length > 0 ? 12 + subFit.totalHeight : 0),
      );

      const baseX = Math.round(CENTER_X - cardW / 2);
      const baseY = getZoneAnchorY(scene.textZone, cardH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, cardH, theme, motion.opacity, true);

      return withMotionFrame(cardW, cardH, baseX, baseY, (box) => {
        if (isLinenPlinth) {
          drawWarmLinenPlinth(ctx, box.left, box.top, cardW, cardH, theme, 16);
        } else {
          drawSurfaceCard(ctx, box.left, box.top, cardW, cardH, theme, {
            fill: SMOKED_GLASS_PRICE_BG,
            border: SPECULAR_WHITE_RIM,
            borderWidth: 1,
            radius: 18,
          });
          ctx.save();
          ctx.fillStyle = theme.accentColor;
          fillRoundedRect(ctx, box.left + 14, box.top + 22, 5, cardH - 44, 2.5);
          ctx.restore();
        }

        const textAlign: "left" | "center" = isLinenPlinth ? "center" : "left";
        const anchorX = isLinenPlinth ? box.left + cardW / 2 : box.left + padX;
        let cursorY = box.top + padY;

        const badgeP = computeStaggerWindow(entranceProgress, 0.0, 0.34);
        if (badgeP > 0.01) {
          ctx.save();
          ctx.globalAlpha *= easeEditorial(badgeP);
          ctx.font = buildFontString(700, 28, theme.bodyFontFamily);
          const textW = Math.min(innerW - 28, ctx.measureText(badgeLabel.toUpperCase()).width);
          const tagW = Math.min(innerW, textW + 36);
          const tagX = isLinenPlinth ? anchorX - tagW / 2 : anchorX;

          if (isLinenPlinth) {
            ctx.strokeStyle = theme.accentColor;
            ctx.lineWidth = 1.5;
            strokeRoundedRect(ctx, tagX, cursorY, tagW, tagH, 6);
            ctx.fillStyle = theme.accentColor;
          } else {
            ctx.fillStyle = hexToRgba(theme.accentColor, 0.18);
            fillRoundedRect(ctx, tagX, cursorY, tagW, tagH, theme.radiusPill);
            ctx.strokeStyle = hexToRgba(theme.accentColor, 0.55);
            ctx.lineWidth = 1.25;
            strokeRoundedRect(ctx, tagX, cursorY, tagW, tagH, theme.radiusPill);
            ctx.fillStyle = theme.accentColor;
          }
          drawClampedText(ctx, badgeLabel.toUpperCase(), tagX + tagW / 2, cursorY + 9, {
            align: "center",
            baseline: "top",
            maxWidth: Math.max(40, tagW - 20),
          });
          ctx.restore();
        }
        cursorY += tagH + 16;

        cursorY = drawStaggeredSupportingLines(
          ctx,
          headFit.lines,
          headFit.font,
          headFit.fontSize,
          headFit.lineHeight,
          isLinenPlinth ? theme.plinthText : "#FFFFFF",
          anchorX,
          cursorY,
          innerW,
          textAlign,
          theme,
          entranceProgress,
          0.08,
          0.58,
          box.bottom,
          false,
        );

        if (subFit && subFit.lines.length > 0) {
          cursorY += 12;
          drawStaggeredSupportingLines(
            ctx,
            subFit.lines,
            subFit.font,
            subFit.fontSize,
            subFit.lineHeight,
            isLinenPlinth ? theme.plinthMuted : theme.textSecondary,
            anchorX,
            cursorY,
            innerW,
            textAlign,
            theme,
            entranceProgress,
            0.28,
            0.76,
            box.bottom,
            false,
          );
        }
      });
    }

    case "spec-chips": {
      const align = theme.defaultAlign;
      const boxW = align === "left" ? LEFT_MAX_W : CENTER_MAX_W;
      const baseX = align === "left" ? LEFT_ANCHOR_X : CENTER_LEFT_X;
      const pairs = deriveSpecPairs(scene, propertySpec).slice(0, 4);
      const kicker = scene.kickerText || "SPECIFICATIONS";

      // Slim 1-Row Architectural Spec Strip (<= 188px total height / < 10% of 9:16 screen)
      const rows: SpecPair[][] = pairs.length > 0 ? [pairs] : [];
      const gapX = lookId === "luxury-editorial" ? 0 : 12;
      const gapY = 0;
      const cellH = lookId === "luxury-editorial" ? 126 : 122;
      const headerGap = lookId === "luxury-editorial" ? 10 : lookId === "clean-modern" ? 2 : 6;
      const headerH = lookId === "luxury-editorial" ? 58 : 62;
      const gridH = rows.length * cellH + Math.max(0, rows.length - 1) * gapY;
      const totalH = Math.min(maxAvailH, headerH + gridH);

      const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, true);

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        const anchorX = align === "left" ? box.left : box.left + boxW / 2;
        let cursorY = box.top;

        cursorY +=
          drawLookEyebrow(
            ctx,
            scene.index,
            kicker,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            box.bottom,
          ) + headerGap;

        let itemIdx = 0;
        for (let rowIdx = 0; rowIdx < rows.length; rowIdx += 1) {
          const row = rows[rowIdx];
          const rowCols = row.length;
          const cellW = Math.floor((boxW - gapX * Math.max(0, rowCols - 1)) / Math.max(1, rowCols));
          const rowTotalW = cellW * rowCols + gapX * Math.max(0, rowCols - 1);
          const rawRowX = align === "left" ? box.left : anchorX - rowTotalW / 2;
          const rowStartX = clamp(rawRowX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - rowTotalW);
          const safeMaxBottom = Math.min(SAFE_BOUNDS.bottom, box.bottom);
          const maxDockY = Math.max(SAFE_BOUNDS.top, safeMaxBottom - cellH);

          // Atelier Magazine: Floating Smoked-Bronze Glass Dock wrapping the 1-row spec columns
          if (lookId === "luxury-editorial" && rowIdx === 0) {
            const dockP = computeStaggerWindow(entranceProgress, 0.02, 0.44);
            if (dockP > 0.01) {
              const dockE = easeEditorial(dockP);
              const dockY = clamp(cursorY + lerp(10, 0, dockE), SAFE_BOUNDS.top, maxDockY);
              const dockRadius = 20;

              ctx.save();
              ctx.globalAlpha *= dockE;
              ctx.shadowColor = "rgba(6, 5, 4, 0.22)";
              ctx.shadowBlur = 18;
              ctx.shadowOffsetX = 0;
              ctx.shadowOffsetY = 8;
              const dockGrad = ctx.createLinearGradient(
                rowStartX,
                dockY,
                rowStartX,
                dockY + cellH,
              );
              dockGrad.addColorStop(0, "rgba(38, 30, 23, 0.48)");
              dockGrad.addColorStop(1, "rgba(18, 14, 11, 0.40)");
              ctx.fillStyle = dockGrad;
              fillRoundedRect(ctx, rowStartX, dockY, rowTotalW, cellH, dockRadius);
              ctx.restore();

              // Crisp 1px top inner highlight
              ctx.save();
              ctx.globalAlpha *= dockE;
              ctx.strokeStyle = "rgba(255, 246, 234, 0.24)";
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(rowStartX + dockRadius, dockY + 1);
              ctx.lineTo(rowStartX + rowTotalW - dockRadius, dockY + 1);
              ctx.stroke();

              // 1px champagne border
              ctx.strokeStyle = hexToRgba(theme.accentSecondary, 0.46);
              ctx.lineWidth = 1;
              strokeRoundedRect(ctx, rowStartX, dockY, rowTotalW, cellH, dockRadius);
              ctx.restore();
            }
          }

          for (let colIdx = 0; colIdx < rowCols; colIdx += 1) {
            const pair = row[colIdx];
            const startAt = Math.min(0.45, itemIdx * 0.12);
            const endAt = Math.min(1, startAt + 0.44);
            const tileP = computeStaggerWindow(entranceProgress, startAt, endAt);
            itemIdx += 1;

            if (tileP <= 0.01) continue;

            const tileX = rowStartX + colIdx * (cellW + gapX);
            const alpha = clamp01(easeOutCubic(Math.min(1, tileP * 1.6)));
            const slideY = lerp(14, 0, easeOutQuart(tileP));
            const drawY = clamp(cursorY + slideY, SAFE_BOUNDS.top, maxDockY);

            const valText = normalizeAreaUnits(pair.value.trim());
            const lblText = pair.label.trim().toUpperCase();
            const valFontSize = valText.length > 9 ? 34 : 44;
            const lblFontSize = 26;

            ctx.save();
            ctx.globalAlpha *= alpha;

            if (lookId === "luxury-editorial") {
              // Floating Smoked-Bronze Glass Dock column with 1px champagne vertical divider & vector icon
              if (colIdx > 0) {
                ctx.fillStyle = hexToRgba(theme.accentColor, 0.38);
                ctx.fillRect(tileX, drawY + 16, 1, cellH - 32);
              }
              const cx = tileX + cellW / 2;
              const innerW = Math.max(48, cellW - 20);

              drawSpecCategoryIcon(ctx, lblText, valText, cx, drawY + 24, 20, theme.accentSecondary);

              ctx.font = buildFontString(700, valFontSize, theme.headingFontFamily);
              ctx.fillStyle = theme.textPrimary;
              drawClampedText(ctx, valText, cx, drawY + 42, {
                align: "center",
                baseline: "top",
                maxWidth: innerW,
                ...editorialTextStyle(valFontSize, theme),
              });

              ctx.font = buildFontString(700, lblFontSize, theme.bodyFontFamily);
              ctx.fillStyle = theme.accentColor;
              drawClampedText(ctx, lblText, cx, drawY + 90, {
                align: "center",
                baseline: "top",
                maxWidth: innerW,
                ...editorialTextStyle(lblFontSize, theme),
              });
            } else if (lookId === "clean-modern") {
              // Architectural Bento Spec Strip: slim frosted Bento Tiles (radius: 14, glass depth + vector icon)
              const spring = easeSpringPop(tileP);
              const rawScale = lerp(0.92, 1.0, spring);
              const tCx = tileX + cellW / 2;
              const tCy = drawY + cellH / 2;
              const safeScale = Math.min(rawScale, 1.0);
              if (Math.abs(safeScale - 1) > 0.001) {
                ctx.translate(tCx, tCy);
                ctx.scale(safeScale, safeScale);
                ctx.translate(-tCx, -tCy);
              }

              ctx.fillStyle = theme.frostedChipBg;
              fillRoundedRect(ctx, tileX, drawY, cellW, cellH, 14);
              const tileGrad = ctx.createLinearGradient(tileX, drawY, tileX, drawY + cellH);
              tileGrad.addColorStop(0, "rgba(255, 255, 255, 0.04)");
              tileGrad.addColorStop(1, "rgba(0, 0, 0, 0.06)");
              ctx.fillStyle = tileGrad;
              fillRoundedRect(ctx, tileX, drawY, cellW, cellH, 14);

              // Crisp 1px top inner specular highlight
              ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(tileX + 14, drawY + 1);
              ctx.lineTo(tileX + cellW - 14, drawY + 1);
              ctx.stroke();

              ctx.strokeStyle = SPECULAR_WHITE_RIM;
              ctx.lineWidth = 1;
              strokeRoundedRect(ctx, tileX, drawY, cellW, cellH, 14);

              // Crisp emerald accent micro-bar at top-left & vector architectural icon at top-right
              ctx.fillStyle = theme.accentColor;
              fillRoundedRect(ctx, tileX + 16, drawY + 14, 22, 3.5, 1.75);
              drawSpecCategoryIcon(
                ctx,
                lblText,
                valText,
                tileX + cellW - 26,
                drawY + 20,
                20,
                theme.accentColor,
              );

              const innerW = Math.max(48, cellW - 32);
              ctx.font = buildFontString(700, valFontSize, theme.headingFontFamily);
              ctx.fillStyle = "#FFFFFF";
              drawClampedText(ctx, valText, tileX + 16, drawY + 34, {
                align: "left",
                baseline: "top",
                maxWidth: innerW,
              });

              ctx.font = buildFontString(700, lblFontSize, theme.bodyFontFamily);
              ctx.fillStyle = theme.textMuted;
              drawClampedText(ctx, lblText, tileX + 16, drawY + 84, {
                align: "left",
                baseline: "top",
                maxWidth: innerW,
              });
            } else {
              // Kinetic Swiss Spec Strip: translucent 10px carbon glass blocks with 4px vermilion top bar & vector icon
              ctx.fillStyle = TRANSLUCENT_CARBON;
              fillRoundedRect(ctx, tileX, drawY, cellW, cellH, 10);
              const swissGrad = ctx.createLinearGradient(tileX, drawY, tileX, drawY + cellH);
              swissGrad.addColorStop(0, "rgba(255, 255, 255, 0.04)");
              swissGrad.addColorStop(1, "rgba(0, 0, 0, 0.06)");
              ctx.fillStyle = swissGrad;
              fillRoundedRect(ctx, tileX, drawY, cellW, cellH, 10);

              ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
              ctx.lineWidth = 1;
              strokeRoundedRect(ctx, tileX, drawY, cellW, cellH, 10);

              // 4px solid vermilion top bar
              ctx.fillStyle = theme.accentColor;
              fillRoundedRect(ctx, tileX + 1, drawY + 1, cellW - 2, 4, [10, 10, 0, 0]);

              const cx = tileX + cellW / 2;
              const innerW = Math.max(48, cellW - 24);
              drawSpecCategoryIcon(ctx, lblText, valText, cx, drawY + 22, 20, theme.accentColor);

              ctx.font = buildFontString(800, valFontSize, theme.headingFontFamily);
              ctx.fillStyle = "#FFFFFF";
              drawClampedText(ctx, valText.toUpperCase(), cx, drawY + 36, {
                align: "center",
                baseline: "top",
                maxWidth: innerW,
              });

              ctx.font = buildFontString(700, lblFontSize, theme.bodyFontFamily);
              ctx.fillStyle = theme.textMuted;
              drawClampedText(ctx, lblText, cx, drawY + 86, {
                align: "center",
                baseline: "top",
                maxWidth: innerW,
              });
            }

            ctx.restore();
          }

          cursorY += cellH + gapY;
        }
      });
    }

    case "checklist": {
      const boxW = LEFT_MAX_W;
      const baseX = LEFT_ANCHOR_X;
      const rawItems = deriveChecklistItems(scene, propertySpec);
      const kicker = scene.kickerText || scene.headlineText || "HIGHLIGHTS";
      const seenItems: string[] = [kicker, scene.headlineText || ""];
      const dedupedItems: string[] = [];
      for (const item of rawItems) {
        if (!isRedundantSuperLine(item, seenItems)) {
          dedupedItems.push(item);
          seenItems.push(item);
        }
      }
      const items = dedupedItems.length > 0 ? dedupedItems : rawItems.slice(0, 1);

      const pillPadLeft = 18;
      const iconColW = 52;
      const pillPadRight = 22;
      const itemTextMaxW = boxW - pillPadLeft - iconColW - pillPadRight;
      const headerH = lookId === "luxury-editorial" ? 58 : 64;
      const gapCount = Math.max(0, items.length - 1);
      const baseItemGap = lookId === "luxury-editorial" ? 14 : 12;

      const fitChecklistItems = (maxFontSize: number, minFontSize: number, lineHeightRatio: number) =>
        items.map((item) => {
          const display = theme.checklistUppercase ? item.toUpperCase() : item;
          return fitTextLines(ctx, display, {
            maxWidth: itemTextMaxW,
            maxLines: 2,
            maxFontSize,
            minFontSize,
            fontWeight: lookId === "luxury-editorial" ? 600 : 700,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio,
          });
        });

      let itemLayouts = fitChecklistItems(42, 28, 1.18);
      let textSumH = itemLayouts.reduce((sum, l) => sum + Math.max(36, l.totalHeight), 0);

      // Dynamically adapt pill vertical padding (6..12) when maxAvailH is tight
      let padY = 12;
      const desiredTotalWithFullPad =
        headerH +
        itemLayouts.reduce((sum, l) => sum + Math.max(58, l.totalHeight + padY * 2), 0) +
        gapCount * baseItemGap;

      if (desiredTotalWithFullPad > maxAvailH && items.length > 0) {
        const availForPad = maxAvailH - headerH - gapCount * 8 - textSumH;
        padY = clamp(Math.floor(availForPad / (items.length * 2)), 6, 12);
      }

      let itemHeights = itemLayouts.map((l) => Math.max(46, l.totalHeight + padY * 2));
      let itemsSumH = itemHeights.reduce((sum, h) => sum + h, 0);
      let itemGap =
        headerH + itemsSumH + gapCount * baseItemGap > maxAvailH && gapCount > 0
          ? clamp(Math.floor((maxAvailH - headerH - itemsSumH) / gapCount), 6, baseItemGap)
          : baseItemGap;

      // Secondary compact pass for ultra-tight clearances while strictly honoring >= 26px floor
      if (headerH + itemsSumH + gapCount * itemGap > maxAvailH && items.length > 0) {
        itemLayouts = fitChecklistItems(32, 26, 1.14);
        textSumH = itemLayouts.reduce((sum, l) => sum + Math.max(30, l.totalHeight), 0);
        padY = 6;
        itemHeights = itemLayouts.map((l) => Math.max(42, l.totalHeight + padY * 2));
        itemsSumH = itemHeights.reduce((sum, h) => sum + h, 0);
        itemGap =
          gapCount > 0
            ? clamp(Math.floor((maxAvailH - headerH - itemsSumH) / gapCount), 4, 10)
            : 0;
      }

      const listTotalH = itemsSumH + gapCount * itemGap;
      const totalH = Math.min(maxAvailH, headerH + listTotalH);
      const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, true);

      const pillRadius = lookId === "flash-promo" ? 10 : 18;

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        let cursorY = box.top;

        cursorY +=
          drawLookEyebrow(
            ctx,
            scene.index,
            kicker,
            box.left,
            cursorY,
            boxW,
            "left",
            theme,
            entranceProgress,
            box.bottom,
          ) + (itemGap < baseItemGap ? 6 : 10);

        const count = items.length;
        const segment = 1 / Math.max(1, count);
        let visibleCount = 0;

        for (let i = 0; i < count; i += 1) {
          const itemH = itemHeights[i];
          const itemStart = i * segment * 0.82;
          const itemWindow = Math.max(0.14, segment * 0.65);
          const localProgress =
            revealProgress >= 0.999 ? 1 : clamp01((revealProgress - itemStart) / itemWindow);

          if (localProgress > 0.02 && cursorY + itemH <= box.bottom + 8) {
            visibleCount += 1;
            const eased = easeEditorial(localProgress);
            const slideOffsetY = lerp(12, 0, eased);
            const safeMaxBottom = Math.min(SAFE_BOUNDS.bottom, box.bottom);
            const rowY = clamp(
              cursorY + slideOffsetY,
              SAFE_BOUNDS.top,
              Math.max(SAFE_BOUNDS.top, safeMaxBottom - itemH),
            );
            const layout = itemLayouts[i];
            const pillW = clamp(
              Math.ceil(layout.maxLineWidth) + pillPadLeft + iconColW + pillPadRight + 10,
              300,
              boxW,
            );

            ctx.save();
            ctx.globalAlpha *= eased;

            // Content-Hugged Floating Translucent Glass Feature Pill with 2-stop linear gradient
            ctx.save();
            ctx.shadowColor = "rgba(6, 8, 14, 0.22)";
            ctx.shadowBlur = 16;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = 6;
            const pillGrad = ctx.createLinearGradient(box.left, rowY, box.left, rowY + itemH);
            if (lookId === "luxury-editorial") {
              pillGrad.addColorStop(0, "rgba(36, 28, 22, 0.48)");
              pillGrad.addColorStop(1, "rgba(18, 14, 11, 0.40)");
            } else if (lookId === "clean-modern") {
              pillGrad.addColorStop(0, "rgba(28, 33, 41, 0.46)");
              pillGrad.addColorStop(1, "rgba(16, 19, 24, 0.38)");
            } else {
              pillGrad.addColorStop(0, "rgba(28, 28, 32, 0.58)");
              pillGrad.addColorStop(1, "rgba(15, 15, 17, 0.50)");
            }
            ctx.fillStyle = pillGrad;
            fillRoundedRect(ctx, box.left, rowY, pillW, itemH, pillRadius);
            ctx.restore();

            // Crisp 1px top inner highlight
            ctx.strokeStyle =
              lookId === "luxury-editorial"
                ? "rgba(255, 248, 236, 0.24)"
                : lookId === "clean-modern"
                  ? "rgba(255, 255, 255, 0.28)"
                  : "rgba(255, 255, 255, 0.18)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(box.left + pillRadius, rowY + 1);
            ctx.lineTo(box.left + pillW - pillRadius, rowY + 1);
            ctx.stroke();

            // Perimeter border
            ctx.strokeStyle =
              lookId === "luxury-editorial"
                ? hexToRgba(theme.accentSecondary, 0.38)
                : lookId === "clean-modern"
                  ? SPECULAR_WHITE_RIM
                  : "rgba(255, 255, 255, 0.18)";
            ctx.lineWidth = 1;
            strokeRoundedRect(ctx, box.left, rowY, pillW, itemH, pillRadius);

            // Left vector icon badge (no robotic 01/02/03 counters)
            const iconCx = box.left + pillPadLeft + 18;
            const iconCy = rowY + itemH / 2;

            if (lookId === "luxury-editorial") {
              // Warm champagne medallion + 4-point vector diamond (✦)
              ctx.fillStyle = hexToRgba(theme.accentColor, 0.16);
              ctx.beginPath();
              ctx.arc(iconCx, iconCy, 16, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = hexToRgba(theme.accentSecondary, 0.52);
              ctx.lineWidth = 1;
              ctx.stroke();
              drawDiamondSparkGlyph(ctx, iconCx, iconCy, 8.5, theme.accentSecondary);
            } else if (lookId === "clean-modern") {
              // Glowing emerald check-circle
              ctx.fillStyle = hexToRgba(theme.accentColor, 0.2);
              ctx.beginPath();
              ctx.arc(iconCx, iconCy, 18.5, 0, Math.PI * 2);
              ctx.fill();

              ctx.fillStyle = hexToRgba(theme.accentColor, 0.3);
              ctx.beginPath();
              ctx.arc(iconCx, iconCy, 14, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = theme.accentColor;
              ctx.lineWidth = 1.75;
              ctx.stroke();

              ctx.strokeStyle = "#FFFFFF";
              ctx.lineWidth = 2.25;
              ctx.lineCap = "round";
              ctx.lineJoin = "round";
              ctx.beginPath();
              ctx.moveTo(iconCx - 5.5, iconCy + 0.5);
              ctx.lineTo(iconCx - 1.5, iconCy + 4.5);
              ctx.lineTo(iconCx + 6, iconCy - 4.5);
              ctx.stroke();
            } else {
              // Kinetic Swiss vermilion chevron badge (›)
              const badgeSize = 32;
              ctx.fillStyle = theme.accentColor;
              fillRoundedRect(
                ctx,
                iconCx - badgeSize / 2,
                iconCy - badgeSize / 2,
                badgeSize,
                badgeSize,
                7,
              );
              ctx.strokeStyle = theme.accentText;
              ctx.lineWidth = 2.5;
              ctx.lineCap = "round";
              ctx.lineJoin = "round";
              ctx.beginPath();
              ctx.moveTo(iconCx - 3, iconCy - 6.5);
              ctx.lineTo(iconCx + 4, iconCy);
              ctx.lineTo(iconCx - 3, iconCy + 6.5);
              ctx.stroke();
            }

            ctx.font = layout.font;
            ctx.fillStyle = theme.textPrimary;
            const pillTextMaxW = Math.min(
              itemTextMaxW,
              Math.max(48, pillW - pillPadLeft - iconColW - pillPadRight),
            );
            let textY = rowY + Math.max(padY, Math.round((itemH - layout.totalHeight) / 2));
            for (const line of layout.lines) {
              const clampedLineY = clamp(
                textY,
                SAFE_BOUNDS.top,
                Math.max(SAFE_BOUNDS.top, safeMaxBottom - layout.fontSize),
              );
              drawClampedText(ctx, line, box.left + pillPadLeft + iconColW, clampedLineY, {
                align: "left",
                baseline: "top",
                maxWidth: pillTextMaxW,
                ...editorialTextStyle(layout.fontSize, theme),
              });
              textY += layout.lineHeight;
            }

            ctx.restore();
          }

          cursorY += itemH + itemGap;
        }

        return { visibleChecklistItems: visibleCount };
      });
    }

    case "location-pin": {
      let kicker = scene.kickerText || "PRIME LOCATION";
      let rawTitle = scene.headlineText || propertySpec?.location || "Prime District";
      if (isRedundantSuperLine(rawTitle, [kicker])) {
        const firstAccessLabel = propertySpec?.accessPoints?.[0]?.label?.trim();
        if (firstAccessLabel && !isRedundantSuperLine(firstAccessLabel, [kicker])) {
          rawTitle = firstAccessLabel;
        } else {
          kicker = "LOKASI & AKSES";
        }
      }
      const locTitle = theme.headlineUppercase ? rawTitle.toUpperCase() : rawTitle;
      const { timeText, supportText: rawSupportText } = deriveLocationTimeAndSupport(
        scene,
        propertySpec,
      );
      const candidateSupport = suppressMidTourSubheadline ? "" : rawSupportText;
      const supportText =
        candidateSupport && !isRedundantSuperLine(candidateSupport, [kicker, rawTitle, timeText])
          ? candidateSupport
          : "";
      const animatedTime = timeText ? formatAnimatedTimeString(timeText, revealProgress) : "";

      if (lookId === "luxury-editorial") {
        // Atelier Magazine: Architectural Compass Crosshair + Large True Italic serif travel time + hairline + landmark
        const boxW = CENTER_MAX_W;
        const baseX = CENTER_LEFT_X;

        const timeDisplay = animatedTime || "5 min";
        const timeFontSize = 86;
        const timeFont = buildItalicFontString(700, timeFontSize, theme.headingFontFamily);

        const titleFit = fitTextLines(ctx, locTitle, {
          maxWidth: boxW,
          maxLines: 2,
          maxFontSize: 66,
          minFontSize: 42,
          fontWeight: 700,
          fontFamily: theme.headingFontFamily,
          lineHeightRatio: 1.12,
        });

        const supportFit = supportText
          ? fitTextLines(ctx, supportText, {
              maxWidth: boxW,
              maxLines: 2,
              maxFontSize: 36,
              minFontSize: 28,
              fontWeight: 600,
              fontFamily: theme.bodyFontFamily,
              lineHeightRatio: 1.22,
            })
          : null;

        const totalH = Math.min(
          maxAvailH,
          52 +
            54 +
            (timeText ? timeFontSize + 14 : 0) +
            20 +
            titleFit.totalHeight +
            (supportFit ? 12 + supportFit.totalHeight : 0),
        );
        const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
        drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, false);

        return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
          const cx = box.left + boxW / 2;
          let cursorY = box.top;

          cursorY +=
            drawEditorialMasthead(
              ctx,
              scene.index,
              kicker,
              cx,
              cursorY,
              boxW,
              "center",
              theme,
              entranceProgress,
              box.bottom,
            ) + 8;

          // Precision vector Architectural Compass Crosshair (⊕)
          const glyphP = computeStaggerWindow(entranceProgress, 0.04, 0.44);
          if (glyphP > 0.01) {
            ctx.save();
            ctx.globalAlpha *= easeEditorial(glyphP);
            drawCompassCrosshairGlyph(ctx, cx, cursorY + 24, 18, theme.accentColor);
            ctx.restore();
          }
          cursorY += 52;

          if (timeText) {
            const timeP = computeStaggerWindow(entranceProgress, 0.1, 0.56);
            if (timeP > 0.01) {
              const eased = easeEditorial(timeP);
              const maxTY = Math.max(
                SAFE_BOUNDS.top,
                Math.min(SAFE_BOUNDS.bottom, box.bottom) - timeFontSize,
              );
              const drawY = clamp(cursorY + lerp(14, 0, eased), SAFE_BOUNDS.top, maxTY);
              ctx.save();
              ctx.globalAlpha *= eased;
              ctx.font = timeFont;
              ctx.fillStyle = theme.accentSecondary;
              drawClampedText(ctx, timeDisplay, cx, drawY, {
                align: "center",
                baseline: "top",
                maxWidth: boxW,
                ...editorialTextStyle(timeFontSize, theme),
              });
              ctx.restore();
            }
            cursorY += timeFontSize + 12;
          }

          // Animated horizontal hairline
          const ruleP = easeOutExpo(computeStaggerWindow(entranceProgress, 0.2, 0.72));
          const ruleW = 160 * ruleP;
          if (ruleW > 2) {
            const ruleY = clamp(
              cursorY + 2,
              SAFE_BOUNDS.top,
              Math.min(SAFE_BOUNDS.bottom, box.bottom) - 3,
            );
            ctx.save();
            ctx.fillStyle = hexToRgba(theme.accentColor, 0.7);
            ctx.fillRect(cx - ruleW / 2, ruleY, ruleW, 2);
            ctx.restore();
          }
          cursorY += 18;

          cursorY = drawStaggeredSupportingLines(
            ctx,
            titleFit.lines,
            titleFit.font,
            titleFit.fontSize,
            titleFit.lineHeight,
            theme.textPrimary,
            cx,
            cursorY,
            boxW,
            "center",
            theme,
            entranceProgress,
            0.16,
            0.66,
            box.bottom,
          );

          if (supportFit && supportFit.lines.length > 0) {
            cursorY += 10;
            drawStaggeredSupportingLines(
              ctx,
              supportFit.lines,
              supportFit.font,
              supportFit.fontSize,
              supportFit.lineHeight,
              theme.textSecondary,
              cx,
              cursorY,
              boxW,
              "center",
              theme,
              entranceProgress,
              0.28,
              0.78,
              box.bottom,
            );
          }
        });
      }

      if (lookId === "clean-modern") {
        // Architectural Bento HUD: Animated Transit Route Line (◉━━━━━━━━━━●) + frosted time badge + landmark
        const boxW = LEFT_MAX_W;
        const baseX = LEFT_ANCHOR_X;

        const titleFit = fitTextLines(ctx, locTitle, {
          maxWidth: boxW,
          maxLines: 2,
          maxFontSize: 62,
          minFontSize: 40,
          fontWeight: 700,
          fontFamily: theme.headingFontFamily,
          lineHeightRatio: 1.14,
        });

        const supportFit = supportText
          ? fitTextLines(ctx, supportText, {
              maxWidth: boxW,
              maxLines: 2,
              maxFontSize: 36,
              minFontSize: 28,
              fontWeight: 600,
              fontFamily: theme.bodyFontFamily,
              lineHeightRatio: 1.22,
            })
          : null;

        const routeBandH = 96;
        const totalH = Math.min(
          maxAvailH,
          62 +
            routeBandH +
            14 +
            titleFit.totalHeight +
            (supportFit ? 12 + supportFit.totalHeight : 0),
        );
        const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
        drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, false);

        return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
          let cursorY = box.top;

          cursorY +=
            drawLookEyebrow(
              ctx,
              scene.index,
              kicker,
              box.left,
              cursorY,
              boxW,
              "left",
              theme,
              entranceProgress,
              box.bottom,
            ) + 8;

          // Animated Transit Route Line (◉━━━━━━━━━━●) with frosted travel-time badge centered above
          const routeY = clamp(
            cursorY + 72,
            SAFE_BOUNDS.top + 64,
            Math.min(SAFE_BOUNDS.bottom, box.bottom) - 18,
          );
          const originX = box.left + 14;
          const destX = Math.min(box.right - 16, box.left + 640);
          const routeSpan = Math.max(160, destX - originX);
          const lineP = easeOutExpo(computeStaggerWindow(entranceProgress, 0.12, 0.78));

          ctx.save();
          // Origin concentric ring (◉)
          ctx.strokeStyle = theme.accentColor;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(originX, routeY, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = theme.accentColor;
          ctx.beginPath();
          ctx.arc(originX, routeY, 5, 0, Math.PI * 2);
          ctx.fill();

          // Connecting line drawing left-to-right (easeOutExpo)
          const currentEndX = originX + 12 + Math.max(0, routeSpan - 24) * lineP;
          if (currentEndX > originX + 14) {
            ctx.strokeStyle = theme.accentColor;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(originX + 12, routeY);
            ctx.lineTo(currentEndX, routeY);
            ctx.stroke();
          }

          // Destination solid node (●)
          if (lineP > 0.7) {
            ctx.fillStyle = "#FFFFFF";
            ctx.beginPath();
            ctx.arc(destX, routeY, 8.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = theme.accentColor;
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }

          // Frosted travel-time badge centered above the route line
          const badgeText = animatedTime || "DIRECT ACCESS";
          const badgeP = computeStaggerWindow(entranceProgress, 0.2, 0.68);
          if (badgeP > 0.01) {
            ctx.globalAlpha *= easeEditorial(badgeP);
            ctx.font = buildFontString(700, 32, theme.bodyFontFamily);
            const tw = ctx.measureText(badgeText).width;
            const bw = Math.min(routeSpan - 24, Math.max(140, Math.ceil(tw) + 40));
            const bh = 52;
            const bx = clamp(
              originX + routeSpan / 2 - bw / 2,
              SAFE_BOUNDS.left,
              SAFE_BOUNDS.right - bw,
            );
            const by = clamp(
              routeY - bh - 14,
              SAFE_BOUNDS.top,
              Math.min(SAFE_BOUNDS.bottom, box.bottom) - bh,
            );

            const badgeGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
            badgeGrad.addColorStop(0, "rgba(30, 35, 43, 0.50)");
            badgeGrad.addColorStop(1, "rgba(15, 18, 23, 0.42)");
            ctx.fillStyle = badgeGrad;
            fillRoundedRect(ctx, bx, by, bw, bh, theme.radiusPill);
            ctx.strokeStyle = SPECULAR_WHITE_RIM;
            ctx.lineWidth = 1;
            strokeRoundedRect(ctx, bx, by, bw, bh, theme.radiusPill);

            ctx.fillStyle = theme.accentColor;
            drawClampedText(ctx, badgeText, bx + bw / 2, by + 10, {
              align: "center",
              baseline: "top",
              maxWidth: Math.max(48, bw - 20),
            });
          }
          ctx.restore();

          cursorY += routeBandH + 12;

          cursorY = drawStaggeredSupportingLines(
            ctx,
            titleFit.lines,
            titleFit.font,
            titleFit.fontSize,
            titleFit.lineHeight,
            theme.textPrimary,
            box.left,
            cursorY,
            boxW,
            "left",
            theme,
            entranceProgress,
            0.22,
            0.72,
            box.bottom,
          );

          if (supportFit && supportFit.lines.length > 0) {
            cursorY += 10;
            drawStaggeredSupportingLines(
              ctx,
              supportFit.lines,
              supportFit.font,
              supportFit.fontSize,
              supportFit.lineHeight,
              theme.textSecondary,
              box.left,
              cursorY,
              boxW,
              "left",
              theme,
              entranceProgress,
              0.32,
              0.82,
              box.bottom,
            );
          }
        });
      }

      // Kinetic Swiss Poster: High-contrast Swiss transit badge (`7 MIN` vermilion block + route arrow + uppercase landmark)
      const boxW = CENTER_MAX_W;
      const baseX = CENTER_LEFT_X;
      const badgeLabel = (animatedTime || "PRIME ACCESS").toUpperCase();

      const titleFit = fitTextLines(ctx, locTitle, {
        maxWidth: boxW,
        maxLines: 2,
        maxFontSize: 64,
        minFontSize: 40,
        fontWeight: 800,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: 1.12,
      });

      const supportFit = supportText
        ? fitTextLines(ctx, supportText.toUpperCase(), {
            maxWidth: boxW,
            maxLines: 2,
            maxFontSize: 34,
            minFontSize: 28,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.22,
          })
        : null;

      const badgeRowH = 68;
      const totalH = Math.min(
        maxAvailH,
        62 +
          badgeRowH +
          16 +
          titleFit.totalHeight +
          (supportFit ? 12 + supportFit.totalHeight : 0),
      );
      const baseY = getZoneAnchorY(scene.textZone, totalH, topClearance, bottomClearance);
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, false);

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        const cx = box.left + boxW / 2;
        let cursorY = box.top;

        cursorY +=
          drawLookEyebrow(
            ctx,
            scene.index,
            kicker,
            cx,
            cursorY,
            boxW,
            "center",
            theme,
            entranceProgress,
            box.bottom,
          ) + 12;

        // Solid vermilion transit time block + geometric route arrow
        const rowP = computeStaggerWindow(entranceProgress, 0.08, 0.54);
        if (rowP > 0.01) {
          const eased = easeEditorial(rowP);
          ctx.save();
          ctx.globalAlpha *= eased;
          ctx.font = buildFontString(800, 38, theme.headingFontFamily);
          const timeW = Math.min(
            boxW - 120,
            Math.max(140, Math.ceil(ctx.measureText(badgeLabel).width) + 44),
          );
          const arrowLen = 44;
          const totalRowW = timeW + 20 + arrowLen;
          const startX = clamp(cx - totalRowW / 2, SAFE_BOUNDS.left, SAFE_BOUNDS.right - totalRowW);
          const rowY = clamp(
            cursorY + lerp(10, 0, eased),
            SAFE_BOUNDS.top,
            Math.min(SAFE_BOUNDS.bottom, box.bottom) - badgeRowH,
          );

          ctx.fillStyle = theme.accentColor;
          fillRoundedRect(ctx, startX, rowY, timeW, badgeRowH, 8);

          ctx.fillStyle = theme.accentText;
          drawClampedText(ctx, badgeLabel, startX + timeW / 2, rowY + 15, {
            align: "center",
            baseline: "top",
            maxWidth: Math.max(48, timeW - 24),
          });

          drawSwissRouteArrow(ctx, startX + timeW + 16, rowY + badgeRowH / 2, arrowLen, "#FFFFFF");
          ctx.restore();
        }
        cursorY += badgeRowH + 16;

        cursorY = drawStaggeredSupportingLines(
          ctx,
          titleFit.lines,
          titleFit.font,
          titleFit.fontSize,
          titleFit.lineHeight,
          "#FFFFFF",
          cx,
          cursorY,
          boxW,
          "center",
          theme,
          entranceProgress,
          0.16,
          0.66,
          box.bottom,
        );

        if (supportFit && supportFit.lines.length > 0) {
          cursorY += 10;
          drawStaggeredSupportingLines(
            ctx,
            supportFit.lines,
            supportFit.font,
            supportFit.fontSize,
            supportFit.lineHeight,
            theme.textSecondary,
            cx,
            cursorY,
            boxW,
            "center",
            theme,
            entranceProgress,
            0.28,
            0.78,
            box.bottom,
          );
        }
      });
    }

    case "agent-end-card": {
      const align = theme.defaultAlign;
      const boxW = align === "left" ? LEFT_MAX_W : CENTER_MAX_W;
      const baseX = align === "left" ? LEFT_ANCHOR_X : CENTER_LEFT_X;

      const agencyName = brandKit.agencyName || brandKit.name || "Real Estate Studio";
      const agentName = brandKit.agentName || propertySpec?.agentName || "Property Advisor";
      const agentRole = brandKit.agentRole || "Senior Property Advisor";
      const whatsapp =
        brandKit.agentWhatsapp || propertySpec?.agentPhoneWhatsapp || "+62 812-3456-7890";
      const rawTitle = scene.headlineText || "Schedule a Private Viewing";
      const ctaTitle = theme.headlineUppercase ? rawTitle.toUpperCase() : rawTitle;
      const ctaSub = scene.subheadlineText || propertySpec?.title || "Direct WhatsApp Consultation";
      const showQr = brandKit.showWhatsappQr;

      const titleFit = fitTextLines(ctx, ctaTitle, {
        maxWidth: boxW,
        maxLines: 2,
        maxFontSize: showQr ? 72 : 68,
        minFontSize: 44,
        fontWeight: headlineWeight,
        fontFamily: theme.headingFontFamily,
        lineHeightRatio: 1.12,
      });

      const subFit = showQr
        ? fitTextLines(ctx, ctaSub, {
            maxWidth: boxW,
            maxLines: 2,
            maxFontSize: 36,
            minFontSize: 28,
            fontWeight: 600,
            fontFamily: theme.bodyFontFamily,
            lineHeightRatio: 1.22,
          })
        : null;

      const pillW = Math.min(boxW, showQr ? 860 : 740);
      const pillH = showQr ? 304 : 212;
      const qrSize = showQr ? 228 : 0;
      const eyebrowEstH = lookId === "luxury-editorial" ? 48 : 54;

      const rawFullH = showQr
        ? titleFit.totalHeight +
          10 +
          (subFit ? subFit.totalHeight : 0) +
          10 +
          eyebrowEstH +
          18 +
          pillH
        : titleFit.totalHeight + 18 + pillH;
      const compactVertical = rawFullH > maxAvailH;
      const totalH = Math.min(maxAvailH, showQr ? rawFullH : Math.min(420, rawFullH));
      const baseY = getZoneAnchorY(
        scene.textZone === "lower" ? "lower" : "upper",
        totalH,
        topClearance,
        bottomClearance,
      );
      drawLocalizedEditorialScrim(ctx, baseY, totalH, theme, motion.opacity, true);

      const prefill =
        input.whatsappPrefillText ??
        (propertySpec?.title ? `Halo, saya tertarik dengan ${propertySpec.title}` : undefined);
      const qrMatrix = showQr ? generateWhatsappQrMatrix(whatsapp, prefill) : null;

      return withMotionFrame(boxW, totalH, baseX, baseY, (box) => {
        const anchorX = align === "left" ? box.left : box.left + boxW / 2;
        let cursorY = box.top;

        cursorY = drawEditorialHeadlineLines(
          ctx,
          titleFit.lines,
          titleFit.font,
          titleFit.fontSize,
          titleFit.lineHeight,
          anchorX,
          cursorY,
          boxW,
          align,
          theme,
          entranceProgress,
          box.bottom,
        );

        if (showQr && subFit) {
          cursorY += compactVertical ? 6 : 10;
          cursorY = drawStaggeredSupportingLines(
            ctx,
            subFit.lines,
            subFit.font,
            subFit.fontSize,
            subFit.lineHeight,
            theme.textSecondary,
            anchorX,
            cursorY,
            boxW,
            align,
            theme,
            entranceProgress,
            0.22,
            0.7,
            box.bottom,
          );

          cursorY += compactVertical ? 6 : 10;
          cursorY +=
            drawLookEyebrow(
              ctx,
              scene.index,
              agencyName,
              anchorX,
              cursorY,
              boxW,
              align,
              theme,
              entranceProgress,
              box.bottom,
            ) + (compactVertical ? 8 : 14);
        } else {
          cursorY += compactVertical ? 10 : 18;
        }

        // Horizontal Agent + WhatsApp Card styled per signature Look (fill alpha >= 0.84 on mobile)
        const cardP = computeStaggerWindow(entranceProgress, 0.18, 0.72);
        if (cardP > 0.01) {
          const cardE = easeEditorial(cardP);
          const cardSlideY = lerp(14, 0, cardE);
          const rawPillX = align === "left" ? box.left : anchorX - pillW / 2;
          const pillX = clamp(rawPillX, SAFE_BOUNDS.left, SAFE_BOUNDS.right - pillW);
          const safeMaxBottom = Math.min(SAFE_BOUNDS.bottom, box.bottom);
          const maxPillY = Math.max(SAFE_BOUNDS.top, safeMaxBottom - pillH);
          const pillY = clamp(cursorY + cardSlideY, SAFE_BOUNDS.top, maxPillY);

          const isLinen = lookId === "luxury-editorial";
          const isSwiss = lookId === "flash-promo";
          const cardPrimaryInk = isLinen ? theme.plinthText : "#FFFFFF";
          const cardMutedInk = isLinen ? theme.plinthMuted : theme.textMuted;
          const cardSecondaryInk = isLinen ? theme.plinthMuted : theme.textSecondary;

          ctx.save();
          ctx.globalAlpha *= cardE;

          if (isLinen) {
            drawWarmLinenPlinth(ctx, pillX, pillY, pillW, pillH, theme, 18);
          } else if (isSwiss) {
            drawSurfaceCard(ctx, pillX, pillY, pillW, pillH, theme, {
              fill: "rgba(17, 17, 19, 0.68)",
              border: "rgba(255, 255, 255, 0.18)",
              borderWidth: 1.25,
              radius: 12,
              showTopSheen: false,
            });
            // 5px top vermilion stripe + crisp 1px inner sheen right beneath it
            ctx.fillStyle = theme.accentColor;
            fillRoundedRect(ctx, pillX + 1, pillY + 1, pillW - 2, 5, [12, 12, 0, 0]);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(pillX + 12, pillY + 6.5);
            ctx.lineTo(pillX + pillW - 12, pillY + 6.5);
            ctx.stroke();
          } else {
            // Calibrated translucent smoked architectural glass (alpha 0.66 > 128/255)
            drawSurfaceCard(ctx, pillX, pillY, pillW, pillH, theme, {
              fill: "rgba(20, 23, 28, 0.66)",
              border: SPECULAR_WHITE_RIM,
              borderWidth: 1,
              radius: 18,
            });
            ctx.fillStyle = theme.accentColor;
            fillRoundedRect(ctx, pillX + 12, pillY + 22, 5, pillH - 44, 2.5);
          }

          const padInner = showQr ? 30 : 28;
          const rightReservedW = qrMatrix ? qrSize + padInner + 20 : 0;
          const leftColW = Math.max(220, pillW - padInner * 2 - rightReservedW);

          // Agent avatar + identity row
          const avatarR = showQr ? 36 : 32;
          const avatarCx = pillX + padInner + avatarR;
          const avatarCy = pillY + padInner + avatarR;

          if (isDrawableMediaSource(input.agentPhotoImage) && ctx.drawImage) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(
              input.agentPhotoImage as CanvasImageSource,
              avatarCx - avatarR,
              avatarCy - avatarR,
              avatarR * 2,
              avatarR * 2,
            );
            ctx.restore();
          } else {
            ctx.save();
            ctx.fillStyle = isLinen ? hexToRgba(theme.accentColor, 0.16) : theme.accentSoftBg;
            ctx.beginPath();
            ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = theme.accentColor;
            ctx.lineWidth = 2;
            ctx.stroke();

            const initialsSize = showQr ? 28 : 26;
            ctx.font = buildFontString(700, initialsSize, theme.headingFontFamily);
            ctx.fillStyle = theme.accentColor;
            drawClampedText(
              ctx,
              getInitials(agentName),
              avatarCx,
              avatarCy - Math.round(initialsSize / 2),
              {
                align: "center",
                baseline: "top",
                maxWidth: avatarR * 1.7,
              },
            );
            ctx.restore();
          }

          const nameX = avatarCx + avatarR + 18;
          const nameMaxW = Math.max(100, leftColW - (avatarR * 2 + 18));

          ctx.font = buildFontString(700, showQr ? 38 : 36, theme.headingFontFamily);
          ctx.fillStyle = cardPrimaryInk;
          drawClampedText(ctx, agentName, nameX, pillY + padInner, {
            align: "left",
            baseline: "top",
            maxWidth: nameMaxW,
          });

          const advisorSubtitle = showQr
            ? agentRole
            : [agentRole, agencyName].filter(Boolean).join(" · ");
          ctx.font = buildFontString(500, showQr ? 28 : 26, theme.bodyFontFamily);
          ctx.fillStyle = cardMutedInk;
          drawClampedText(ctx, advisorSubtitle, nameX, pillY + padInner + (showQr ? 42 : 40), {
            align: "left",
            baseline: "top",
            maxWidth: nameMaxW,
          });

          // WhatsApp action bar (full-width 60px pill button on mobile, 58px beside QR on desktop/TV)
          const waPillH = showQr ? 58 : 60;
          const waPillY = showQr
            ? pillY + padInner + avatarR * 2 + 26
            : pillY + pillH - padInner - waPillH;
          const waPillW = showQr ? Math.min(leftColW, 500) : pillW - padInner * 2;
          const waPillX = pillX + padInner;
          const waRadius = isSwiss ? 8 : Math.round(waPillH / 2);
          ctx.save();
          ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
          ctx.shadowBlur = 14;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 4;
          ctx.fillStyle = theme.accentColor;
          fillRoundedRect(ctx, waPillX, waPillY, waPillW, waPillH, waRadius);
          ctx.shadowColor = "rgba(0, 0, 0, 0)";
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;

          // Tactile 2-stop button sheen + crisp 1px top inner highlight
          const waGrad = ctx.createLinearGradient(waPillX, waPillY, waPillX, waPillY + waPillH);
          waGrad.addColorStop(0, "rgba(255, 255, 255, 0.18)");
          waGrad.addColorStop(1, "rgba(0, 0, 0, 0.14)");
          ctx.fillStyle = waGrad;
          fillRoundedRect(ctx, waPillX, waPillY, waPillW, waPillH, waRadius);

          ctx.strokeStyle = "rgba(255, 255, 255, 0.34)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(waPillX + waRadius, waPillY + 1);
          ctx.lineTo(waPillX + waPillW - waRadius, waPillY + 1);
          ctx.stroke();

          ctx.font = buildFontString(700, 30, theme.bodyFontFamily);
          ctx.fillStyle = theme.accentText;
          drawClampedText(
            ctx,
            `WhatsApp  ${whatsapp}`,
            waPillX + waPillW / 2,
            waPillY + Math.round((waPillH - 30) / 2),
            {
              align: "center",
              baseline: "top",
              maxWidth: Math.max(48, waPillW - 28),
            },
          );
          ctx.restore();

          // QR scan caption (26px semibold) & live offline vector QR card
          if (qrMatrix) {
            ctx.font = buildFontString(600, 26, theme.bodyFontFamily);
            ctx.fillStyle = cardSecondaryInk;
            drawClampedText(
              ctx,
              "Scan QR to Chat on WhatsApp",
              pillX + padInner + 4,
              waPillY + waPillH + 22,
              {
                align: "left",
                baseline: "top",
                maxWidth: leftColW,
              },
            );

            const qrX = pillX + pillW - padInner - qrSize;
            const qrY = pillY + Math.round((pillH - qrSize) / 2);
            drawQrCode(ctx, qrMatrix, {
              x: qrX,
              y: qrY,
              size: qrSize,
              foreground: "#18181B",
              background: "#FFFFFF",
              cardRadius: isSwiss ? 10 : 14,
            });
          }

          ctx.restore();
        }

        return { qrUrl: qrMatrix?.url };
      });
    }

    default: {
      const exhaustiveCheck: never = scene.blockType;
      return exhaustiveCheck;
    }
  }
}
