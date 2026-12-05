import QRCode from "qrcode";
import type { CanvasLike2D } from "./context.ts";

export interface QrMatrix {
  readonly size: number;
  readonly url: string;
  readonly modules: readonly (readonly boolean[])[];
}

export interface DrawQrOptions {
  x: number;
  y: number;
  size: number;
  foreground?: string;
  background?: string;
  quietZoneModules?: number;
  moduleRadiusRatio?: number;
  cardRadius?: number;
}

/**
 * Normalizes a phone string into digits suitable for https://wa.me/<digits>.
 * Converts Indonesian local mobile numbers starting with "08" to "628...".
 */
export function normalizeWhatsappPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("08")) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith("0") && digits.length >= 9) {
    return `62${digits.slice(1)}`;
  }
  return digits || "6281200000000";
}

const MAX_WHATSAPP_PREFILL_CODE_POINTS = 160;

function truncateCodePoints(text: string, maxCodePoints: number): string {
  const codePoints = Array.from(text);
  if (codePoints.length <= maxCodePoints) {
    return text;
  }
  return codePoints.slice(0, maxCodePoints).join("").trimEnd();
}

export function buildWhatsappUrl(phone: string, prefillText?: string): string {
  const digits = normalizeWhatsappPhone(phone);
  const base = `https://wa.me/${digits}`;
  const trimmed = prefillText?.trim();
  if (!trimmed) return base;
  const clamped = truncateCodePoints(trimmed, MAX_WHATSAPP_PREFILL_CODE_POINTS);
  if (!clamped) return base;
  return `${base}?text=${encodeURIComponent(clamped)}`;
}

/**
 * Generates an offline deterministic boolean QR matrix for a WhatsApp click-to-chat URL.
 * Truncates long prefill messages to <= 160 Unicode code points and gracefully falls back
 * from error-correction level "M" to "L" to the bare `https://wa.me/<digits>` URL so long
 * or emoji-heavy prefill strings never throw during preview or export.
 */
export function generateWhatsappQrMatrix(phone: string, prefillText?: string): QrMatrix {
  const digits = normalizeWhatsappPhone(phone);
  const bareUrl = `https://wa.me/${digits}`;
  const candidateUrl = buildWhatsappUrl(phone, prefillText);

  let usedUrl = candidateUrl;
  let qr: ReturnType<typeof QRCode.create>;
  try {
    qr = QRCode.create(candidateUrl, { errorCorrectionLevel: "M" });
  } catch {
    try {
      qr = QRCode.create(candidateUrl, { errorCorrectionLevel: "L" });
    } catch {
      const safeBare =
        bareUrl.length > 64 ? `https://wa.me/${digits.slice(0, 20) || "6281200000000"}` : bareUrl;
      usedUrl = safeBare;
      qr = QRCode.create(safeBare, { errorCorrectionLevel: "L" });
    }
  }

  const size = qr.modules.size;
  const modules: boolean[][] = [];

  for (let row = 0; row < size; row += 1) {
    const rowBits: boolean[] = [];
    for (let col = 0; col < size; col += 1) {
      rowBits.push(Boolean(qr.modules.get(row, col)));
    }
    modules.push(rowBits);
  }

  return { size, url: usedUrl, modules };
}

function roundedRectPath(
  ctx: CanvasLike2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function isInFinderEye(row: number, col: number, size: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

/**
 * Draws crisp vector QR modules with rounded finder eyes onto any CanvasLike2D context.
 */
export function drawQrCode(
  ctx: CanvasLike2D,
  matrix: QrMatrix,
  options: DrawQrOptions,
): void {
  const {
    x,
    y,
    size,
    foreground = "#0F172A",
    background = "#FFFFFF",
    quietZoneModules = 2,
    moduleRadiusRatio = 0.28,
    cardRadius = 18,
  } = options;

  const totalModules = matrix.size + quietZoneModules * 2;
  const cell = size / totalModules;
  const originX = x + quietZoneModules * cell;
  const originY = y + quietZoneModules * cell;

  ctx.save();

  // Crisp light backing card
  ctx.fillStyle = background;
  roundedRectPath(ctx, x, y, size, size, cardRadius);
  ctx.fill();

  // Draw crisp 7x7 finder eyes as clean vector rounded frames
  const finderOrigins: Array<[number, number]> = [
    [0, 0],
    [0, matrix.size - 7],
    [matrix.size - 7, 0],
  ];

  for (const [fRow, fCol] of finderOrigins) {
    const fx = originX + fCol * cell;
    const fy = originY + fRow * cell;

    ctx.fillStyle = foreground;
    roundedRectPath(ctx, fx, fy, 7 * cell, 7 * cell, cell * 1.15);
    ctx.fill();

    ctx.fillStyle = background;
    roundedRectPath(ctx, fx + cell, fy + cell, 5 * cell, 5 * cell, cell * 0.75);
    ctx.fill();

    ctx.fillStyle = foreground;
    roundedRectPath(ctx, fx + 2 * cell, fy + 2 * cell, 3 * cell, 3 * cell, cell * 0.55);
    ctx.fill();
  }

  // Draw data modules with rounded vector corners
  ctx.fillStyle = foreground;
  const inset = Math.max(0.2, cell * 0.05);
  const modSize = Math.max(1, cell - inset * 2);
  const modRadius = modSize * moduleRadiusRatio;

  for (let row = 0; row < matrix.size; row += 1) {
    const rowData = matrix.modules[row];
    for (let col = 0; col < matrix.size; col += 1) {
      if (!rowData[col] || isInFinderEye(row, col, matrix.size)) {
        continue;
      }
      const mx = originX + col * cell + inset;
      const my = originY + row * cell + inset;
      roundedRectPath(ctx, mx, my, modSize, modSize, modRadius);
      ctx.fill();
    }
  }

  ctx.restore();
}
