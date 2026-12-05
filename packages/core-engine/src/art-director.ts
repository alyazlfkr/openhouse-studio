import type {
  AssetAnalysis,
  BrandKit,
  DesignBlockType,
  EntranceMotion,
  LookId,
  MediaAsset,
  Scene,
  SceneBeatRole,
  TextZoneBand,
} from "@revs/shared-types";

export interface AdaptivePalette {
  surfaceHex: string;
  surfaceRgba: string;
  textHex: string;
  mutedTextHex: string;
  accentHex: string;
  borderHex: string;
  scrimRgba: string;
  recommendedTextZone: TextZoneBand;
  recommendedTextTone: "light" | "dark";
  contrastRatio: number;
  temperature: "warm" | "neutral" | "cool";
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const ALL_ENTRANCE_MOTIONS: readonly EntranceMotion[] = [
  "fade-rise",
  "mask-reveal",
  "slide-editorial",
  "pop-spring",
];

const LOOK_MOTION_ORDER: Record<LookId, readonly EntranceMotion[]> = {
  "luxury-editorial": ["fade-rise", "mask-reveal", "slide-editorial", "pop-spring"],
  "clean-modern": ["slide-editorial", "fade-rise", "mask-reveal", "pop-spring"],
  "flash-promo": ["pop-spring", "slide-editorial", "mask-reveal", "fade-rise"],
};

const TEXT_ZONE_BANDS: readonly TextZoneBand[] = ["top", "upper", "center", "lower"];

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function parseHexColor(hex: string): RgbColor | null {
  const clean = hex.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return {
      r: Number.parseInt(clean[0] + clean[0], 16),
      g: Number.parseInt(clean[1] + clean[1], 16),
      b: Number.parseInt(clean[2] + clean[2], 16),
    };
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return {
      r: Number.parseInt(clean.slice(0, 2), 16),
      g: Number.parseInt(clean.slice(2, 4), 16),
      b: Number.parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function blendHexColors(hexA: string, hexB: string, weightB: number): string {
  const a = parseHexColor(hexA) ?? { r: 17, g: 24, b: 39 };
  const b = parseHexColor(hexB) ?? { r: 212, g: 175, b: 55 };
  const t = Math.max(0, Math.min(1, weightB));
  return rgbToHex({
    r: a.r * (1 - t) + b.r * t,
    g: a.g * (1 - t) + b.g * t,
    b: a.b * (1 - t) + b.b * t,
  });
}

function srgbChannelToLinear(channel8Bit: number): number {
  const srgb = clampByte(channel8Bit) / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  const r = srgbChannelToLinear(rgb.r);
  const g = srgbChannelToLinear(rgb.g);
  const b = srgbChannelToLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes the WCAG 2.1 contrast ratio between two hex colors (range 1..21).
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function pickCalmestTextZone(
  analysis?: AssetAnalysis,
  allowedBands: readonly TextZoneBand[] = TEXT_ZONE_BANDS
): TextZoneBand {
  if (!analysis?.safeZones) {
    return allowedBands.includes("lower") ? "lower" : allowedBands[0];
  }

  const focalY = analysis.focalPoint?.y;
  let bestBand = allowedBands[0];
  let bestScore = Number.POSITIVE_INFINITY;

  for (const band of allowedBands) {
    const metric = analysis.safeZones[band];
    if (!metric) continue;
    // Prefer lowest visual busyness; keep supers out of the middle of rooms and away from focal subjects
    const centerPenalty = band === "center" && allowedBands.length > 1 ? 0.24 : 0;
    const focalPenalty =
      focalY !== undefined &&
      (((band === "top" || band === "upper") && focalY <= 0.34) ||
        (band === "lower" && focalY >= 0.68))
        ? 0.18
        : 0;
    const score = metric.busyness + centerPenalty + focalPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestBand = band;
    }
  }

  return bestBand;
}

/**
 * Computes a footage-aware harmonious palette by blending BrandKit colors with the clip's
 * dominant color and color temperature, selecting the calmest safe zone band, and enforcing
 * WCAG AA (>= 4.5:1) text contrast on the glass/editorial surface.
 */
export function computeAdaptivePalette(
  brandKit: BrandKit,
  assetAnalysis?: AssetAnalysis
): AdaptivePalette {
  const temperature = assetAnalysis?.colorTemperature ?? "neutral";
  const dominantHex = assetAnalysis?.dominantHex ?? brandKit.primaryColor;
  const recommendedTextZone = pickCalmestTextZone(assetAnalysis);
  const zoneMetric = assetAnalysis?.safeZones?.[recommendedTextZone];

  const tempTintHex =
    temperature === "warm" ? "#3B2818" : temperature === "cool" ? "#102238" : "#1B2028";
  const lightTempTintHex =
    temperature === "warm" ? "#FBF6EE" : temperature === "cool" ? "#F1F6FA" : "#F7F8FA";

  const prefersLightSurface =
    brandKit.surfaceStyle === "glass-light" ||
    (brandKit.surfaceStyle === "editorial-warm" && zoneMetric?.recommendedTextTone === "dark");

  let surfaceHex: string;
  if (prefersLightSurface) {
    const baseLight = brandKit.surfaceStyle === "editorial-warm" ? "#F6EFE4" : "#F8FAFC";
    surfaceHex = blendHexColors(blendHexColors(baseLight, lightTempTintHex, 0.3), dominantHex, 0.08);
  } else if (brandKit.surfaceStyle === "editorial-warm") {
    const warmDark = blendHexColors(brandKit.primaryColor, "#2A1F18", 0.35);
    surfaceHex = blendHexColors(warmDark, dominantHex, 0.14);
  } else {
    const darkBase = blendHexColors(brandKit.primaryColor, tempTintHex, 0.22);
    surfaceHex = blendHexColors(darkBase, dominantHex, 0.14);
  }

  // Blend accent softly toward footage temperature so gold/blue/coral harmonizes naturally
  const accentTempTarget =
    temperature === "warm" ? "#E6B86A" : temperature === "cool" ? "#7CC4FA" : brandKit.accentColor;
  let accentHex = blendHexColors(brandKit.accentColor, accentTempTarget, 0.18);

  // Pick highest-contrast foreground text color and guarantee WCAG AA >= 4.5
  const lightCandidate = "#F9FAFB";
  const darkCandidate = "#111827";
  const lightRatio = contrastRatio(lightCandidate, surfaceHex);
  const darkRatio = contrastRatio(darkCandidate, surfaceHex);

  let textHex = lightRatio >= darkRatio ? lightCandidate : darkCandidate;
  let bestContrast = Math.max(lightRatio, darkRatio);

  if (bestContrast < 4.5) {
    // Deepen or brighten surface until WCAG AA is strictly met
    surfaceHex = lightRatio >= darkRatio ? "#0F172A" : "#FFFFFF";
    textHex = lightRatio >= darkRatio ? "#FFFFFF" : "#0F172A";
    bestContrast = contrastRatio(textHex, surfaceHex);
  }

  // Ensure accent also maintains at least 3.0:1 UI graphic contrast against surface
  if (contrastRatio(accentHex, surfaceHex) < 3.0) {
    accentHex =
      textHex === lightCandidate || textHex === "#FFFFFF"
        ? blendHexColors(accentHex, "#FFFFFF", 0.45)
        : blendHexColors(accentHex, "#111827", 0.45);
  }

  const mutedTextHex = blendHexColors(textHex, surfaceHex, 0.28);
  const borderHex = blendHexColors(accentHex, surfaceHex, 0.55);
  const surfaceRgb = parseHexColor(surfaceHex) ?? { r: 17, g: 24, b: 39 };
  const alpha = prefersLightSurface ? 0.88 : 0.78;
  const surfaceRgba = `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, ${alpha})`;
  const scrimRgba =
    textHex === darkCandidate || textHex === "#0F172A"
      ? "rgba(255, 255, 255, 0.35)"
      : "rgba(10, 14, 22, 0.48)";

  return {
    surfaceHex,
    surfaceRgba,
    textHex,
    mutedTextHex,
    accentHex,
    borderHex,
    scrimRgba,
    recommendedTextZone,
    recommendedTextTone: textHex === darkCandidate || textHex === "#0F172A" ? "dark" : "light",
    contrastRatio: bestContrast,
    temperature,
  };
}

function normalizeForCopyMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"'`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Contiguous-substring guard verifying that overlay/super copy originates verbatim
 * (case- and whitespace-insensitively) from an approved intake or script source.
 */
export function isApprovedCopy(candidate: string, approvedSources: string[]): boolean {
  const normalizedCandidate = normalizeForCopyMatch(candidate);
  if (normalizedCandidate.length === 0) return false;

  for (const source of approvedSources) {
    const normalizedSource = normalizeForCopyMatch(source);
    if (!normalizedSource) continue;
    if (normalizedSource.includes(normalizedCandidate)) {
      return true;
    }
  }
  return false;
}

const CURRENCY_OR_PRICE_PATTERN =
  /(?:rp\.?|idr|\$|usd|eur|€|£|¥|sgd|aud|myr|rm\b|juta|jutaan|jt\b|jt-an|miliar|milyar|miliaran|m-an\b|ribu\b|rb\b|harga|price|cicilan|dp\b|\/\s*(?:bln|bulan|mo|month|thn|year|yr)\b|\d+(?:[.,]\d+)?\s*(?:k|m(?![²2])|b)(?=\s|$|[.,!?)—–-]))/i;

const RANGE_OR_APPROX_PATTERN =
  /(?:\d\s*[-–—~]\s*\d|\b(?:to|s\/d|sd|sampai|mulai|from|starting|under|up\s+to|approx|sekitar|kurang\s+lebih)\b|\+)/i;

/**
 * Determines whether a big-number metric can safely animate with a count-up effect.
 * MUST return `false` for prices, currencies, and ranges so misleading intermediate
 * monetary numbers never flash on screen during an ad.
 */
export function canAnimateCountUp(valueText: string): boolean {
  const trimmed = valueText.trim();
  if (!trimmed) return false;

  if (CURRENCY_OR_PRICE_PATTERN.test(trimmed)) {
    return false;
  }
  if (RANGE_OR_APPROX_PATTERN.test(trimmed)) {
    return false;
  }

  // Extract distinct numeric tokens (allowing thousand commas or single decimals)
  const numericTokens = trimmed.match(/\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?/g);
  if (!numericTokens || numericTokens.length !== 1) {
    return false;
  }

  const parsed = Number.parseFloat(numericTokens[0].replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed > 0;
}

function getCandidateBlocksForScene(scene: Scene, lookId: LookId): DesignBlockType[] {
  const hasSpecs = (scene.specPairs?.length ?? 0) > 0;
  const hasList = (scene.listItems?.length ?? 0) > 0;
  const hasBadge = Boolean(scene.badgeText);

  const byRole: Record<SceneBeatRole, DesignBlockType[]> = {
    "cold-open": ["headline-stack", "hook-classic", "hook-split"],
    hook:
      lookId === "flash-promo"
        ? ["promo-badge", "hook-split", "hook-classic"]
        : lookId === "luxury-editorial"
          ? ["hook-classic", "hook-split", "headline-stack"]
          : ["hook-split", "hook-classic", "promo-badge"],
    "hero-space":
      lookId === "luxury-editorial"
        ? ["headline-stack", "no-text", "checklist", "big-number"]
        : hasList
          ? ["checklist", "headline-stack", "big-number"]
          : ["headline-stack", "big-number", "checklist"],
    specs: hasSpecs
      ? ["spec-chips", "big-number", "checklist", "headline-stack"]
      : ["big-number", "spec-chips", "headline-stack", "checklist"],
    "location-lifestyle": ["location-pin", "checklist", "headline-stack", "hook-split"],
    "promo-proof":
      lookId === "flash-promo" && hasBadge
        ? ["promo-badge", "price-card", "big-number", "headline-stack"]
        : ["price-card", "promo-badge", "big-number", "headline-stack"],
    "cta-end-card": ["agent-end-card"],
  };

  // Start with the scene's own blockType if it belongs to its role, then fallbacks
  const roleOptions = byRole[scene.beatRole];
  if (roleOptions.includes(scene.blockType)) {
    return [scene.blockType, ...roleOptions.filter((b) => b !== scene.blockType)];
  }
  return [...roleOptions];
}

function matchAssetForScene(sceneIndex: number, assets: MediaAsset[]): MediaAsset | undefined {
  if (assets.length === 0) return undefined;
  return assets[sceneIndex % assets.length];
}

/**
 * Applies editorial Art Direction across scenes:
 * - Maps beats to the 11 DesignBlockTypes tailored to `lookId`.
 * - Enforces Anti-Clone Grammar (no repeated `blockType` or `entranceMotion` on adjacent scenes).
 * - Inserts a `no-text` breathing moment on peak aesthetic shots (`aestheticScore >= 85`) in `luxury-editorial` mode.
 * - Selects the calmest `textZone` from matched clip `safeZones`.
 */
export function directSceneDesign(
  scenes: Scene[],
  assets: MediaAsset[],
  brandKit: BrandKit,
  lookId: LookId
): Scene[] {
  if (scenes.length === 0) return [];

  const motionOrder = LOOK_MOTION_ORDER[lookId] ?? ALL_ENTRANCE_MOTIONS;
  const directed: Scene[] = [];
  let insertedLuxuryBreathingMoment = false;

  for (let i = 0; i < scenes.length; i += 1) {
    const scene = scenes[i];
    const prev = directed[i - 1];
    const asset = matchAssetForScene(i, assets);
    const palette = computeAdaptivePalette(brandKit, asset?.analysis);

    const isPeakLuxuryShot =
      i > 0 &&
      lookId === "luxury-editorial" &&
      !insertedLuxuryBreathingMoment &&
      (asset?.analysis?.aestheticScore ?? 0) >= 85 &&
      scene.beatRole === "hero-space";

    let chosenBlock: DesignBlockType;
    if (isPeakLuxuryShot && prev?.blockType !== "no-text") {
      chosenBlock = "no-text";
      insertedLuxuryBreathingMoment = true;
    } else {
      const candidates = getCandidateBlocksForScene(scene, lookId);
      const nonRepeating = candidates.find((candidate) => candidate !== prev?.blockType);
      chosenBlock = nonRepeating ?? candidates[0];

      // Hard anti-clone fallback in case all role candidates collided with previous block
      if (prev && chosenBlock === prev.blockType && scene.beatRole !== "cta-end-card") {
        const fallbackPool: DesignBlockType[] = [
          "headline-stack",
          "spec-chips",
          "location-pin",
          "checklist",
          "big-number",
          "price-card",
          "hook-classic",
          "hook-split",
          "promo-badge",
          "no-text",
        ];
        chosenBlock = fallbackPool.find((b) => b !== prev.blockType) ?? chosenBlock;
      }
    }

    // Choose entrance motion respecting look cadence & never repeating adjacent scene's motion
    let chosenMotion: EntranceMotion = motionOrder[i % motionOrder.length];
    if (prev && chosenMotion === prev.entranceMotion) {
      chosenMotion =
        motionOrder.find((m) => m !== prev.entranceMotion) ??
        ALL_ENTRANCE_MOTIONS.find((m) => m !== prev.entranceMotion) ??
        "fade-rise";
    }

    // Determine calmest non-blocking edge text zone from footage analysis (never center except agent-end-card)
    const allowedZones: readonly TextZoneBand[] =
      chosenBlock === "agent-end-card" ? ["center"] : ["top", "upper", "lower"];
    let chosenZone: TextZoneBand =
      chosenBlock === "agent-end-card"
        ? "center"
        : asset?.analysis
          ? pickCalmestTextZone(asset.analysis, allowedZones)
          : allowedZones.includes(palette.recommendedTextZone)
            ? palette.recommendedTextZone
            : "lower";

    // Alternate to the opposite edge band if the previous scene used the same band and the opposite edge is nearly as calm
    if (
      chosenBlock !== "agent-end-card" &&
      prev &&
      prev.textZone === chosenZone &&
      asset?.analysis?.safeZones
    ) {
      const safeZones = asset.analysis.safeZones;
      const chosenBusyness = safeZones[chosenZone]?.busyness ?? 0.5;
      const oppositeCandidates: readonly TextZoneBand[] =
        chosenZone === "lower" ? ["upper", "top"] : ["lower"];
      let bestOpposite: TextZoneBand | null = null;
      let bestOppositeBusyness = Number.POSITIVE_INFINITY;
      for (const candidate of oppositeCandidates) {
        const candidateBusyness = safeZones[candidate]?.busyness;
        if (
          candidateBusyness !== undefined &&
          candidateBusyness - chosenBusyness <= 0.08 + 1e-9 &&
          candidateBusyness < bestOppositeBusyness
        ) {
          bestOpposite = candidate;
          bestOppositeBusyness = candidateBusyness;
        }
      }
      if (bestOpposite) {
        chosenZone = bestOpposite;
      }
    }

    directed.push({
      ...scene,
      index: i,
      blockType: chosenBlock,
      entranceMotion: chosenMotion,
      textZone: chosenZone,
    });
  }

  return directed;
}
