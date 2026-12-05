import type { BrandKit, LookId, SafeZoneMetric } from "@revs/shared-types";
import { getContrastTextColor, hexToRgba, parseColor, relativeLuminance } from "./draw-utils.ts";

export type HeadlineEmphasisStyle =
  | "italic-underline"
  | "accent-word"
  | "knockout-box"
  | "none";

export interface ResolvedVisualTheme {
  lookId: LookId;
  isDarkSurface: boolean;
  defaultAlign: "left" | "center";
  headlineUppercase: boolean;
  checklistUppercase: boolean;
  headlineEmphasis: HeadlineEmphasisStyle;
  cardBg: string;
  cardBgElevated: string;
  cardBorder: string;
  cardHighlight: string;
  cardShadow: string;
  frostedCardBg: string;
  frostedCardBorder: string;
  frostedChipBg: string;
  frostedChipBorder: string;
  plinthBg: string;
  plinthText: string;
  plinthMuted: string;
  plinthBorder: string;
  scrimStrong: string;
  scrimSoft: string;
  scrimTopPeak: string;
  scrimTopMid: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textStrokeColor: string;
  textShadowColor: string;
  accentColor: string;
  accentSecondary: string;
  accentSoftBg: string;
  accentBorder: string;
  accentText: string;
  chipBg: string;
  chipBorder: string;
  chipText: string;
  headingFontFamily: string;
  bodyFontFamily: string;
  monoFontFamily: string;
  radiusCard: number;
  radiusInner: number;
  radiusPill: number;
  needsExtraScrim: boolean;
}

const CORMORANT_STACK = '"Cormorant Variable", "Cormorant", "Georgia", serif';
const INSTRUMENT_SERIF_STACK = '"Instrument Serif", "Cormorant Variable", "Georgia", serif';
const SPACE_GROTESK_STACK = '"Space Grotesk Variable", "Space Grotesk", "Outfit Variable", sans-serif';
const OUTFIT_STACK = '"Outfit Variable", "Outfit", "Plus Jakarta Sans Variable", sans-serif';
const PLUS_JAKARTA_STACK =
  '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const JETBRAINS_MONO_STACK = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';

const EXPLICIT_HEADING_FONT_KEYS = new Set([
  "instrument serif",
  "cormorant",
  "cormorant variable",
  "outfit",
  "outfit variable",
  "space grotesk",
  "space grotesk variable",
  "plus jakarta sans",
  "plus jakarta sans variable",
]);

/**
 * Maps bundled SIL OFL-1.1 self-hosted font families (and custom fallbacks)
 * to exact CSS / Canvas2D variable font stacks.
 */
export function resolveFontFamily(
  fontName: string | undefined,
  kind: "heading" | "body" | "mono",
): string {
  const cleaned = fontName?.trim();
  const lower = cleaned?.toLowerCase() ?? "";

  if (lower === "cormorant" || lower === "cormorant variable") {
    return CORMORANT_STACK;
  }
  if (lower === "instrument serif") {
    return INSTRUMENT_SERIF_STACK;
  }
  if (lower === "space grotesk" || lower === "space grotesk variable") {
    return SPACE_GROTESK_STACK;
  }
  if (lower === "outfit" || lower === "outfit variable") {
    return OUTFIT_STACK;
  }
  if (lower === "plus jakarta sans" || lower === "plus jakarta sans variable") {
    return PLUS_JAKARTA_STACK;
  }
  if (lower === "jetbrains mono" || lower === "jetbrains mono variable") {
    return JETBRAINS_MONO_STACK;
  }

  if (kind === "mono") {
    return cleaned ? `"${cleaned}", ${JETBRAINS_MONO_STACK}` : JETBRAINS_MONO_STACK;
  }

  if (!cleaned) {
    return kind === "heading" ? CORMORANT_STACK : PLUS_JAKARTA_STACK;
  }

  const isSerif =
    lower.includes("playfair") ||
    lower.includes("fraunces") ||
    lower.includes("cormorant") ||
    lower.includes("instrument") ||
    lower.includes("serif") ||
    lower.includes("georgia") ||
    lower.includes("garamond");

  return `"${cleaned}", ${isSerif ? CORMORANT_STACK : PLUS_JAKARTA_STACK}`;
}

function isFactoryPlaceholderAccent(color: string): boolean {
  const parsed = parseColor(color, { r: -1, g: -1, b: -1, a: 1 });
  // Factory default champagne-gold (#D4AF37) and legacy placeholder gold rgb(242, 181, 68)
  const isDefaultGold = parsed.r === 212 && parsed.g === 175 && parsed.b === 55;
  const isLegacyGold = parsed.r === 242 && parsed.g === 181 && parsed.b === 68;
  return isDefaultGold || isLegacyGold;
}

function isValidHexColor(color: string | undefined): color is string {
  if (!color) return false;
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color.trim());
}

function harmonizeSecondaryTint(hex: string): string {
  const { r, g, b } = parseColor(hex);
  // Mix 34% toward warm ivory (252, 245, 236) for a harmonious highlight companion
  const mix = 0.34;
  const nr = Math.round(r + (252 - r) * mix);
  const ng = Math.round(g + (245 - g) * mix);
  const nb = Math.round(b + (236 - b) * mix);
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}

function resolveDynamicAccent(
  brandAccent: string | undefined,
  lookDefault: string,
  lookSecondary: string,
): { accentColor: string; accentSecondary: string } {
  if (!isValidHexColor(brandAccent)) {
    return { accentColor: lookDefault, accentSecondary: lookSecondary };
  }
  const trimmed = brandAccent.trim();
  if (isFactoryPlaceholderAccent(trimmed)) {
    return { accentColor: lookDefault, accentSecondary: lookSecondary };
  }

  // Ensure customized brand accent has readable luminance over dark scrims & cards
  const lum = relativeLuminance(trimmed);
  if (lum < 0.06 || lum > 0.95) {
    return { accentColor: lookDefault, accentSecondary: lookSecondary };
  }

  return {
    accentColor: trimmed,
    accentSecondary: harmonizeSecondaryTint(trimmed),
  };
}

function resolveLookHeadingFont(brandKit: BrandKit, lookId: LookId): string {
  const rawHeading = brandKit.headingFont?.trim();
  if (rawHeading && EXPLICIT_HEADING_FONT_KEYS.has(rawHeading.toLowerCase())) {
    return resolveFontFamily(rawHeading, "heading");
  }

  switch (lookId) {
    case "luxury-editorial":
      return CORMORANT_STACK;
    case "clean-modern":
      return OUTFIT_STACK;
    case "flash-promo":
      return SPACE_GROTESK_STACK;
  }
}

interface LookPalettePreset {
  accentColor: string;
  accentSecondary: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  defaultAlign: "left" | "center";
  headlineUppercase: boolean;
  checklistUppercase: boolean;
  headlineEmphasis: HeadlineEmphasisStyle;
  plinthBg: string;
  plinthText: string;
  plinthMuted: string;
  frostedCardBase: [number, number, number];
  frostedCardAlpha: number;
  frostedCardBorder: string | null;
  frostedChipBg: string;
  frostedChipBorder: string;
  radiusCard: number;
  radiusInner: number;
  radiusPill: number;
}

const LOOK_PALETTES: Record<LookId, LookPalettePreset> = {
  // Atelier Magazine: Champagne Bronze, Warm Alabaster ink, Warm Linen Monograph plinth, True Italic underline
  "luxury-editorial": {
    accentColor: "#C88A65",
    accentSecondary: "#E6C7A8",
    textPrimary: "#FAF7F2",
    textSecondary: "rgba(250, 247, 242, 0.90)",
    textMuted: "rgba(230, 199, 168, 0.84)",
    defaultAlign: "center",
    headlineUppercase: false,
    checklistUppercase: false,
    headlineEmphasis: "italic-underline",
    plinthBg: "rgba(250, 247, 240, 0.72)",
    plinthText: "#18181B",
    plinthMuted: "#52525B",
    frostedCardBase: [24, 20, 17],
    frostedCardAlpha: 0.50,
    frostedCardBorder: null,
    frostedChipBg: "rgba(24, 20, 17, 0.46)",
    frostedChipBorder: "rgba(230, 199, 168, 0.34)",
    radiusCard: 18,
    radiusInner: 12,
    radiusPill: 999,
  },
  // Architectural Bento HUD: Emerald Sage, Smoked Pearl Glass with crisp 1px specular white rim, left-aligned
  "clean-modern": {
    accentColor: "#10B981",
    accentSecondary: "#34D399",
    textPrimary: "#FFFFFF",
    textSecondary: "rgba(241, 245, 249, 0.92)",
    textMuted: "rgba(203, 213, 225, 0.84)",
    defaultAlign: "left",
    headlineUppercase: false,
    checklistUppercase: false,
    headlineEmphasis: "accent-word",
    plinthBg: "rgba(20, 23, 28, 0.54)",
    plinthText: "#FFFFFF",
    plinthMuted: "rgba(203, 213, 225, 0.84)",
    frostedCardBase: [20, 23, 28],
    frostedCardAlpha: 0.48,
    frostedCardBorder: "rgba(255, 255, 255, 0.28)",
    frostedChipBg: "rgba(20, 23, 28, 0.48)",
    frostedChipBorder: "rgba(255, 255, 255, 0.28)",
    radiusCard: 16,
    radiusInner: 14,
    radiusPill: 999,
  },
  // Kinetic Swiss Poster: Electric Vermilion, Crisp White & Deep Carbon, uppercase + knockout box
  "flash-promo": {
    accentColor: "#EA580C",
    accentSecondary: "#FB923C",
    textPrimary: "#FFFFFF",
    textSecondary: "rgba(244, 244, 245, 0.92)",
    textMuted: "rgba(212, 212, 216, 0.84)",
    defaultAlign: "center",
    headlineUppercase: true,
    checklistUppercase: true,
    headlineEmphasis: "knockout-box",
    plinthBg: "rgba(17, 17, 19, 0.62)",
    plinthText: "#FFFFFF",
    plinthMuted: "rgba(212, 212, 216, 0.84)",
    frostedCardBase: [17, 17, 19],
    frostedCardAlpha: 0.58,
    frostedCardBorder: null,
    frostedChipBg: "rgba(17, 17, 19, 0.56)",
    frostedChipBorder: "rgba(255, 255, 255, 0.18)",
    radiusCard: 12,
    radiusInner: 10,
    radiusPill: 6,
  },
};

/**
 * Resolves LookId + BrandKit + optional CV SafeZoneMetric into one of 3 signature
 * boutique motion super systems while dynamically honoring custom BrandKit colors & fonts:
 * - `luxury-editorial` (*Atelier Magazine*): Cormorant serif, True Italic underline, Champagne Bronze & Warm Linen plinth
 * - `clean-modern` (*Architectural Bento HUD*): Outfit sans, left-aligned x=96, Emerald Sage & Smoked Pearl Glass
 * - `flash-promo` (*Kinetic Swiss Poster*): Space Grotesk uppercase, Electric Vermilion knockout box & Deep Carbon
 */
export function resolveVisualTheme(
  brandKit: BrandKit,
  lookId: LookId,
  safeZoneMetric?: SafeZoneMetric,
): ResolvedVisualTheme {
  const busy = safeZoneMetric ? safeZoneMetric.busyness : 0.45;
  const brightBackdrop = safeZoneMetric ? safeZoneMetric.luminance > 0.65 : false;
  const needsExtraScrim = busy > 0.55 || brightBackdrop;

  const look = LOOK_PALETTES[lookId];
  const { accentColor, accentSecondary } = resolveDynamicAccent(
    brandKit.accentColor,
    look.accentColor,
    look.accentSecondary,
  );
  const accentText = getContrastTextColor(accentColor);

  const headingFontFamily = resolveLookHeadingFont(brandKit, lookId);
  const bodyFontFamily = resolveFontFamily(brandKit.bodyFont || "Plus Jakarta Sans", "body");
  const monoFontFamily = JETBRAINS_MONO_STACK;

  const scrimPeakAlpha = needsExtraScrim ? 0.34 : 0.24;
  const scrimMidAlpha = needsExtraScrim ? 0.20 : 0.14;

  const [cr, cg, cb] = look.frostedCardBase;
  const cardAlpha = Math.min(0.66, look.frostedCardAlpha + (needsExtraScrim ? 0.04 : 0));
  const frostedCardBg = `rgba(${cr}, ${cg}, ${cb}, ${cardAlpha.toFixed(2)})`;

  const frostedCardBorder =
    look.frostedCardBorder ??
    hexToRgba(accentColor, lookId === "flash-promo" ? 0.62 : 0.44);

  const plinthBorder =
    lookId === "clean-modern"
      ? "rgba(255, 255, 255, 0.28)"
      : hexToRgba(accentColor, lookId === "luxury-editorial" ? 0.52 : 0.64);

  const isLightSurface = brandKit.surfaceStyle === "glass-light";

  return {
    lookId,
    isDarkSurface: !isLightSurface,
    defaultAlign: look.defaultAlign,
    headlineUppercase: look.headlineUppercase,
    checklistUppercase: look.checklistUppercase,
    headlineEmphasis: look.headlineEmphasis,
    cardBg: frostedCardBg,
    cardBgElevated: `rgba(${cr}, ${cg}, ${cb}, ${Math.min(0.72, cardAlpha + 0.06).toFixed(2)})`,
    cardBorder: frostedCardBorder,
    cardHighlight:
      lookId === "clean-modern"
        ? "rgba(255, 255, 255, 0.26)"
        : "rgba(255, 255, 255, 0.18)",
    cardShadow: "rgba(6, 8, 14, 0.22)",
    frostedCardBg,
    frostedCardBorder,
    frostedChipBg: look.frostedChipBg,
    frostedChipBorder: look.frostedChipBorder,
    plinthBg: look.plinthBg,
    plinthText: look.plinthText,
    plinthMuted: look.plinthMuted,
    plinthBorder,
    scrimStrong: `rgba(8, 10, 14, ${scrimPeakAlpha.toFixed(2)})`,
    scrimSoft: `rgba(8, 10, 14, ${scrimMidAlpha.toFixed(2)})`,
    scrimTopPeak: `rgba(8, 10, 14, ${scrimPeakAlpha.toFixed(2)})`,
    scrimTopMid: `rgba(8, 10, 14, ${scrimMidAlpha.toFixed(2)})`,
    textPrimary: look.textPrimary,
    textSecondary: look.textSecondary,
    textMuted: look.textMuted,
    textStrokeColor: "rgba(8, 10, 14, 0.52)",
    textShadowColor: "rgba(4, 6, 12, 0.72)",
    accentColor,
    accentSecondary,
    accentSoftBg: hexToRgba(accentColor, 0.2),
    accentBorder: hexToRgba(accentColor, 0.52),
    accentText,
    chipBg: look.frostedChipBg,
    chipBorder: look.frostedChipBorder,
    chipText: look.textPrimary,
    headingFontFamily,
    bodyFontFamily,
    monoFontFamily,
    radiusCard: look.radiusCard,
    radiusInner: look.radiusInner,
    radiusPill: look.radiusPill,
    needsExtraScrim,
  };
}
