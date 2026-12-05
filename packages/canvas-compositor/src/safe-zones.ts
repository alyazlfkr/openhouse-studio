import { CANVAS_HEIGHT, CANVAS_WIDTH, type SafeZonePlatform } from "@revs/shared-types";
import { SAFE_BOUNDS, type CanvasLike2D } from "./context.ts";
import {
  buildFontString,
  drawFittedSingleLineText,
  fillRoundedRect,
  strokeRoundedRect,
} from "./draw-utils.ts";

export type SafeZoneGuideKind = "top-bar" | "right-actions" | "bottom-chrome" | "safe-frame";

export interface SafeZoneGuideRect {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: SafeZoneGuideKind;
}

const PLATFORM_LABELS: Record<Exclude<SafeZonePlatform, "none">, string> = {
  "instagram-reels": "INSTAGRAM REELS SAFE ZONE",
  tiktok: "TIKTOK SAFE ZONE",
  "youtube-shorts": "YOUTUBE SHORTS SAFE ZONE",
};

/**
 * Returns platform-accurate UI chrome exclusion rects and the core safe content frame,
 * adapted cleanly to the active canvas dimensions (9:16, 4:5, or 16:9).
 */
export function getSafeZoneGuides(
  platform: SafeZonePlatform,
  width: number = CANVAS_WIDTH,
  height: number = CANVAS_HEIGHT,
): SafeZoneGuideRect[] {
  if (platform === "none") {
    return [];
  }

  const isDefaultVertical = width === CANVAS_WIDTH && height === CANVAS_HEIGHT;
  if (!isDefaultVertical && width > height) {
    // 16:9 / landscape perimeter chrome exclusion + safe content area
    const topH = Math.round(height * 0.08);
    const bottomH = Math.round(height * 0.14);
    const rightW = Math.round(width * 0.065);
    const marginX = Math.round(width * 0.045);
    const prefix = platform === "instagram-reels" ? "ig" : platform === "tiktok" ? "tt" : "yt";
    return [
      {
        id: `${prefix}-top`,
        label: "Top Header Chrome",
        x: 0,
        y: 0,
        width,
        height: topH,
        kind: "top-bar",
      },
      {
        id: `${prefix}-right`,
        label: "Right Action Rail",
        x: width - rightW,
        y: Math.round(height * 0.28),
        width: rightW,
        height: Math.round(height * 0.54),
        kind: "right-actions",
      },
      {
        id: `${prefix}-bottom`,
        label: "Bottom Caption & Controls",
        x: 0,
        y: height - bottomH,
        width,
        height: bottomH,
        kind: "bottom-chrome",
      },
      {
        id: "safe-frame",
        label: "Safe Text Area",
        x: marginX,
        y: topH,
        width: Math.max(100, width - marginX - Math.max(marginX, rightW)),
        height: Math.max(100, height - topH - bottomH),
        kind: "safe-frame",
      },
    ];
  }

  const scaleGuide = (guide: SafeZoneGuideRect): SafeZoneGuideRect => {
    if (isDefaultVertical) {
      return guide;
    }
    const sx = width / CANVAS_WIDTH;
    const sy = height / CANVAS_HEIGHT;
    return {
      ...guide,
      x: Math.round(guide.x * sx),
      y: Math.round(guide.y * sy),
      width: Math.round(guide.width * sx),
      height: Math.round(guide.height * sy),
    };
  };

  const safeFrame: SafeZoneGuideRect = scaleGuide({
    id: "safe-frame",
    label: "Safe Text Area",
    x: SAFE_BOUNDS.left,
    y: SAFE_BOUNDS.top,
    width: SAFE_BOUNDS.width,
    height: SAFE_BOUNDS.height,
    kind: "safe-frame",
  });

  switch (platform) {
    case "instagram-reels":
      return [
        scaleGuide({
          id: "ig-top",
          label: "Status & Camera Header",
          x: 0,
          y: 0,
          width: CANVAS_WIDTH,
          height: 220,
          kind: "top-bar",
        }),
        scaleGuide({
          id: "ig-right",
          label: "Reels Action Rail",
          x: 924,
          y: 960,
          width: CANVAS_WIDTH - 924,
          height: 660,
          kind: "right-actions",
        }),
        scaleGuide({
          id: "ig-bottom",
          label: "Profile, Caption & Audio",
          x: 0,
          y: 1620,
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT - 1620,
          kind: "bottom-chrome",
        }),
        safeFrame,
      ];

    case "tiktok":
      return [
        scaleGuide({
          id: "tt-top",
          label: "Following / For You Bar",
          x: 0,
          y: 0,
          width: CANVAS_WIDTH,
          height: 210,
          kind: "top-bar",
        }),
        scaleGuide({
          id: "tt-right",
          label: "TikTok Action Column",
          x: 912,
          y: 840,
          width: CANVAS_WIDTH - 912,
          height: 760,
          kind: "right-actions",
        }),
        scaleGuide({
          id: "tt-bottom",
          label: "Handle, Caption & Sound",
          x: 0,
          y: 1600,
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT - 1600,
          kind: "bottom-chrome",
        }),
        safeFrame,
      ];

    case "youtube-shorts":
      return [
        scaleGuide({
          id: "yt-top",
          label: "Shorts Header & Search",
          x: 0,
          y: 0,
          width: CANVAS_WIDTH,
          height: 200,
          kind: "top-bar",
        }),
        scaleGuide({
          id: "yt-right",
          label: "Shorts Action Column",
          x: 920,
          y: 920,
          width: CANVAS_WIDTH - 920,
          height: 700,
          kind: "right-actions",
        }),
        scaleGuide({
          id: "yt-bottom",
          label: "Channel, Subscribe & Title",
          x: 0,
          y: 1620,
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT - 1620,
          kind: "bottom-chrome",
        }),
        safeFrame,
      ];
  }
}

/**
 * Draws semi-transparent social platform UI chrome overlays (Reels, TikTok, Shorts)
 * and the dashed safe-content frame for preview inspection.
 */
export function renderSafeZoneHud(
  ctx: CanvasLike2D,
  platform: SafeZonePlatform,
  width: number = CANVAS_WIDTH,
  height: number = CANVAS_HEIGHT,
): SafeZoneGuideRect[] {
  if (platform === "none") {
    return [];
  }

  const guides = getSafeZoneGuides(platform, width, height);
  ctx.save();

  for (const guide of guides) {
    if (guide.kind === "safe-frame") {
      ctx.strokeStyle = "rgba(52, 211, 153, 0.72)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([14, 10]);
      ctx.strokeRect(guide.x, guide.y, guide.width, guide.height);
      ctx.setLineDash([]);
      continue;
    }

    // Semi-transparent chrome exclusion zone
    ctx.fillStyle = "rgba(239, 68, 68, 0.16)";
    ctx.fillRect(guide.x, guide.y, guide.width, guide.height);
    ctx.strokeStyle = "rgba(248, 113, 113, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(guide.x, guide.y, guide.width, guide.height);

    // Stylized translucent platform chrome silhouettes scaled to guide box
    if (guide.kind === "right-actions") {
      const iconCount = platform === "tiktok" ? 5 : 4;
      const cx = guide.x + guide.width / 2;
      const stepY = guide.height / (iconCount + 0.6);
      const iconRadius = Math.max(10, Math.min(26, Math.round(guide.width * 0.17), Math.round(stepY * 0.28)));
      ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
      for (let i = 0; i < iconCount; i += 1) {
        const cy = guide.y + stepY * (i + 0.65);
        ctx.beginPath();
        ctx.arc(cx, cy, iconRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (guide.kind === "bottom-chrome") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.24)";
      const scaleY = Math.min(1, guide.height / 300);
      const avatarR = Math.max(12, Math.round(26 * scaleY));
      const padLeft = Math.round(Math.min(56, guide.width * 0.05));
      const row1Y = guide.y + Math.round(22 * scaleY) + avatarR;
      ctx.beginPath();
      ctx.arc(padLeft + avatarR, row1Y, avatarR, 0, Math.PI * 2);
      ctx.fill();
      const handleW = Math.min(240, Math.round(guide.width * 0.24));
      const line1W = Math.min(620, Math.round(guide.width * 0.56));
      const line2W = Math.min(440, Math.round(guide.width * 0.4));
      fillRoundedRect(
        ctx,
        padLeft + avatarR * 2 + 16,
        row1Y - Math.round(12 * scaleY),
        handleW,
        Math.max(10, Math.round(22 * scaleY)),
        10,
      );
      fillRoundedRect(
        ctx,
        padLeft,
        guide.y + Math.round(114 * scaleY),
        line1W,
        Math.max(10, Math.round(18 * scaleY)),
        9,
      );
      fillRoundedRect(
        ctx,
        padLeft,
        guide.y + Math.round(150 * scaleY),
        line2W,
        Math.max(10, Math.round(18 * scaleY)),
        9,
      );
      if (guide.height >= 200) {
        fillRoundedRect(
          ctx,
          padLeft,
          guide.y + Math.round(200 * scaleY),
          Math.min(320, Math.round(guide.width * 0.3)),
          Math.max(12, Math.round(26 * scaleY)),
          13,
        );
      }
    }
  }

  // Platform HUD indicator badge centered horizontally clear of both top-left and top-right watermarks
  // (strict >= 26px typography floor):
  // - 9:16 vertical (watermark sits at y = 226..284 inside safeFrame): anchor in top chrome margin (y = 36)
  // - 16:9 landscape (watermark sits at corners x <= 544 / x >= width-544): centered inside top margin strip
  // - 4:5 portrait (watermark sits at y = 48..106 above safeFrame.y = 155): anchor just inside safeFrame top
  const safeFrame = guides.find((g) => g.kind === "safe-frame") ?? {
    x: SAFE_BOUNDS.left,
    y: SAFE_BOUNDS.top,
    width: SAFE_BOUNDS.width,
    height: SAFE_BOUNDS.height,
  };
  const badgeText = PLATFORM_LABELS[platform];
  const badgeFontSize = 26;
  ctx.font = buildFontString(700, badgeFontSize, '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", sans-serif');
  const maxBadgeW = Math.min(safeFrame.width - 24, 560);
  const badgeW = Math.min(maxBadgeW, Math.max(320, Math.ceil(ctx.measureText(badgeText).width) + 64));
  const badgeH = 48;
  const badgeX = Math.round((width - badgeW) / 2);
  const badgeY =
    width > height
      ? Math.max(18, Math.round((safeFrame.y - badgeH) / 2))
      : safeFrame.y >= 180
        ? 36
        : safeFrame.y + 8;

  ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
  fillRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 999);
  ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
  ctx.lineWidth = 1.5;
  strokeRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 999);

  ctx.fillStyle = "#6EE7B7";
  drawFittedSingleLineText(
    ctx,
    badgeText,
    badgeX + badgeW / 2,
    badgeY + Math.round((badgeH - badgeFontSize) / 2),
    {
      align: "center",
      baseline: "top",
      maxWidth: badgeW - 32,
      minFontSize: 26,
      centerVerticallyInSlot: true,
      bounds: {
        left: Math.min(badgeX, safeFrame.x),
        right: Math.max(badgeX + badgeW, safeFrame.x + safeFrame.width),
        top: Math.min(badgeY, safeFrame.y),
        bottom: Math.max(badgeY + badgeH, safeFrame.y + safeFrame.height),
        width: Math.max(badgeW, safeFrame.width),
        height: Math.max(badgeY + badgeH, safeFrame.y + safeFrame.height) - Math.min(badgeY, safeFrame.y),
      },
    },
  );

  ctx.restore();
  return guides;
}
