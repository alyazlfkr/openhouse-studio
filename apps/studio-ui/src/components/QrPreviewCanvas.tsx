import { useEffect, useRef } from "react";
import {
  drawQrCode,
  generateWhatsappQrMatrix,
  type CanvasLike2D,
} from "@revs/canvas-compositor";

interface QrPreviewCanvasProps {
  phone: string;
  prefillText?: string;
  accentColor?: string;
  size?: number;
}

export function QrPreviewCanvas({
  phone,
  prefillText,
  accentColor = "#1A1917",
  size = 112,
}: QrPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);
    const matrix = generateWhatsappQrMatrix(phone || "+62 812-3456-7890", prefillText);
    drawQrCode(ctx as unknown as CanvasLike2D, matrix, {
      x: 0,
      y: 0,
      size,
      foreground: accentColor,
      background: "#F9F8F5",
      cardRadius: 10,
      quietZoneModules: 2,
    });
  }, [phone, prefillText, accentColor, size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      aria-label="WhatsApp QR code preview"
      style={{
        borderRadius: "10px",
        border: "1px solid var(--border-input)",
        boxShadow: "var(--neu-raised-sm)",
        background: "var(--surface-input)",
      }}
    />
  );
}
