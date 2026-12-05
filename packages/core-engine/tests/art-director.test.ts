import { describe, expect, it } from "vitest";
import {
  createDefaultBrandKit,
  type AssetAnalysis,
  type MediaAsset,
  type Scene,
} from "@revs/shared-types";
import {
  canAnimateCountUp,
  computeAdaptivePalette,
  contrastRatio,
  directSceneDesign,
  isApprovedCopy,
  pickCalmestTextZone,
} from "../src/art-director.ts";

function makeAnalysis(overrides?: Partial<AssetAnalysis>): AssetAnalysis {
  return {
    sharpnessScore: 86,
    exposureScore: 84,
    stabilityScore: 90,
    aestheticScore: overrides?.aestheticScore ?? 80,
    colorTemperature: overrides?.colorTemperature ?? "warm",
    dominantHex: overrides?.dominantHex ?? "#B8936A",
    motionKind: "steady-move",
    dHashHex: "0123456789abcdef",
    safeZones: overrides?.safeZones ?? {
      top: { busyness: 0.45, luminance: 0.4, recommendedTextTone: "light" },
      upper: { busyness: 0.14, luminance: 0.25, recommendedTextTone: "light" },
      center: { busyness: 0.72, luminance: 0.55, recommendedTextTone: "light" },
      lower: { busyness: 0.35, luminance: 0.3, recommendedTextTone: "light" },
    },
    bestWindowStartMs: 200,
    bestWindowEndMs: 5000,
    focalPoint: overrides?.focalPoint ?? { x: 0.5, y: 0.5 },
  };
}

function makeAsset(id: string, aestheticScore: number, analysisOverrides?: Partial<AssetAnalysis>): MediaAsset {
  return {
    id,
    fileName: `${id}.mp4`,
    kind: "video",
    sha256: `sha_${id}`,
    width: 1080,
    height: 1920,
    durationMs: 6000,
    rotationDeg: 0,
    inferredCategory: "living",
    analysis: makeAnalysis({ aestheticScore, ...analysisOverrides }),
  };
}

function makeScene(id: string, index: number, overrides?: Partial<Scene>): Scene {
  return {
    id,
    index,
    beatRole: overrides?.beatRole ?? "hero-space",
    spokenText: "Spoken narration line.",
    normalizedSpokenText: "Spoken narration line.",
    headlineText: "Sample Headline",
    blockType: overrides?.blockType ?? "headline-stack",
    textZone: overrides?.textZone ?? "lower",
    entranceMotion: overrides?.entranceMotion ?? "fade-rise",
    provenance: "intake",
    durationMs: 3000,
    ...overrides,
  };
}

describe("art-director", () => {
  it("enforces Anti-Clone Grammar: never repeats blockType or entranceMotion on adjacent scenes", () => {
    const brandKit = createDefaultBrandKit();
    const assets = [makeAsset("a1", 78), makeAsset("a2", 79), makeAsset("a3", 76)];

    // Deliberately feed cloned blocks & cloned entrance motions
    const clonedScenes: Scene[] = [
      makeScene("s1", 0, { beatRole: "hook", blockType: "headline-stack", entranceMotion: "fade-rise" }),
      makeScene("s2", 1, { beatRole: "hero-space", blockType: "headline-stack", entranceMotion: "fade-rise" }),
      makeScene("s3", 2, {
        beatRole: "specs",
        blockType: "headline-stack",
        entranceMotion: "fade-rise",
        specPairs: [{ label: "LT", value: "120 m²" }],
      }),
      makeScene("s4", 3, { beatRole: "location-lifestyle", blockType: "headline-stack", entranceMotion: "fade-rise" }),
      makeScene("s5", 4, { beatRole: "promo-proof", blockType: "headline-stack", entranceMotion: "fade-rise" }),
      makeScene("s6", 5, { beatRole: "cta-end-card", blockType: "agent-end-card", entranceMotion: "fade-rise" }),
    ];

    const directed = directSceneDesign(clonedScenes, assets, brandKit, "clean-modern");
    expect(directed).toHaveLength(clonedScenes.length);

    for (let i = 1; i < directed.length; i += 1) {
      expect(directed[i].blockType).not.toBe(directed[i - 1].blockType);
      expect(directed[i].entranceMotion).not.toBe(directed[i - 1].entranceMotion);
    }
    expect(directed[directed.length - 1].blockType).toBe("agent-end-card");
    // Picks calmest band ("upper", busyness 0.14) from safeZones
    expect(directed[0].textZone).toBe("upper");
  });

  it("inserts a no-text breathing moment on peak aesthetic shots (>= 85) in luxury-editorial look", () => {
    const brandKit = createDefaultBrandKit();
    const assets = [
      makeAsset("a1", 75),
      makeAsset("peak_hero", 92),
      makeAsset("a3", 78),
    ];

    const scenes: Scene[] = [
      makeScene("s1", 0, { beatRole: "hook", blockType: "hook-classic" }),
      makeScene("s2", 1, { beatRole: "hero-space", blockType: "headline-stack" }),
      makeScene("s3", 2, { beatRole: "cta-end-card", blockType: "agent-end-card" }),
    ];

    const directed = directSceneDesign(scenes, assets, brandKit, "luxury-editorial");
    expect(directed[1].blockType).toBe("no-text");
  });

  it("never assigns no-text to scene 0 even on peak aesthetic cold-open or hero-space shots in luxury-editorial", () => {
    const brandKit = createDefaultBrandKit();
    const assets = [
      makeAsset("peak_opening", 96),
      makeAsset("peak_mid", 91),
      makeAsset("a3", 80),
    ];

    const coldOpenScenes: Scene[] = [
      makeScene("s1", 0, { beatRole: "cold-open", blockType: "headline-stack" }),
      makeScene("s2", 1, { beatRole: "hero-space", blockType: "headline-stack" }),
      makeScene("s3", 2, { beatRole: "cta-end-card", blockType: "agent-end-card" }),
    ];

    const directed = directSceneDesign(coldOpenScenes, assets, brandKit, "luxury-editorial");
    expect(directed[0].blockType).not.toBe("no-text");
    expect(directed[1].blockType).toBe("no-text");
  });

  it("applies a strong 0.24 center penalty when multiple bands are allowed so supers hug edge zones", () => {
    const centerSlightlyCalmer = makeAnalysis({
      safeZones: {
        top: { busyness: 0.4, luminance: 0.35, recommendedTextTone: "light" },
        upper: { busyness: 0.26, luminance: 0.3, recommendedTextTone: "light" },
        center: { busyness: 0.14, luminance: 0.3, recommendedTextTone: "light" },
        lower: { busyness: 0.32, luminance: 0.3, recommendedTextTone: "light" },
      },
    });

    // center (0.14 + 0.24 = 0.38) loses to upper (0.26) when multiple bands are allowed
    expect(pickCalmestTextZone(centerSlightlyCalmer, ["top", "upper", "center", "lower"])).toBe(
      "upper"
    );
    // When only center is allowed (e.g. agent-end-card), center is still selected
    expect(pickCalmestTextZone(centerSlightlyCalmer, ["center"])).toBe("center");
  });

  it("computes WCAG 2.1 contrastRatio accurately", () => {
    expect(contrastRatio("#FFFFFF", "#000000")).toBe(21);
    expect(contrastRatio("#000000", "#FFFFFF")).toBe(21);
    expect(contrastRatio("#336699", "#336699")).toBe(1);
    expect(contrastRatio("#111827", "#F9FAFB")).toBeGreaterThan(15);
  });

  it("computes footage-aware adaptive palette guaranteeing WCAG AA >= 4.5 contrast and calmest safeZone", () => {
    const brandKit = createDefaultBrandKit({
      primaryColor: "#7C7C7C", // Challenging mid-gray primary color
      accentColor: "#D4AF37",
      surfaceStyle: "glass-dark",
    });

    const warmPalette = computeAdaptivePalette(
      brandKit,
      makeAnalysis({ colorTemperature: "warm", dominantHex: "#C78D52" })
    );
    const coolPalette = computeAdaptivePalette(
      brandKit,
      makeAnalysis({ colorTemperature: "cool", dominantHex: "#3B82F6" })
    );

    expect(warmPalette.contrastRatio).toBeGreaterThanOrEqual(4.5);
    expect(coolPalette.contrastRatio).toBeGreaterThanOrEqual(4.5);
    expect(warmPalette.recommendedTextZone).toBe("upper");
    expect(warmPalette.surfaceHex).not.toBe(coolPalette.surfaceHex);
  });

  it("validates contiguous substrings with isApprovedCopy", () => {
    const approved = [
      "Cluster Nara Residence di BSD City mulai Rp 2,5 M-an, SHM, Free BPHTB & AJB.",
      "4 KT, 3 KM, LT 120 m2, LB 180 m2.",
    ];

    expect(isApprovedCopy("Rp 2,5 M-an", approved)).toBe(true);
    expect(isApprovedCopy("free bphtb & ajb", approved)).toBe(true);
    expect(isApprovedCopy("LT 120 m2, LB 180 m2", approved)).toBe(true);

    // Non-contiguous or fabricated numbers must fail
    expect(isApprovedCopy("Rp 1,9 M-an", approved)).toBe(false);
    expect(isApprovedCopy("BSD City SHM", approved)).toBe(false);
    expect(isApprovedCopy("", approved)).toBe(false);
  });

  it("blocks count-up animation for all prices, currencies, and ranges via canAnimateCountUp", () => {
    // Prices & currencies MUST return false
    expect(canAnimateCountUp("Rp 2,5 M")).toBe(false);
    expect(canAnimateCountUp("Rp 950 Juta")).toBe(false);
    expect(canAnimateCountUp("Rp 12 jt/bln")).toBe(false);
    expect(canAnimateCountUp("$1.25M")).toBe(false);
    expect(canAnimateCountUp("$850,000")).toBe(false);
    expect(canAnimateCountUp("$3,500/mo")).toBe(false);
    expect(canAnimateCountUp("€500K")).toBe(false);

    // Ranges & approximations MUST return false
    expect(canAnimateCountUp("2-3 M")).toBe(false);
    expect(canAnimateCountUp("100-120 m²")).toBe(false);
    expect(canAnimateCountUp("4+1 KT")).toBe(false);
    expect(canAnimateCountUp("Mulai 180 m²")).toBe(false);
    expect(canAnimateCountUp("5 to 10 min")).toBe(false);

    // Clean single non-currency measurements/counts return true
    expect(canAnimateCountUp("4")).toBe(true);
    expect(canAnimateCountUp("180 m²")).toBe(true);
    expect(canAnimateCountUp("2,400 sqft")).toBe(true);
    expect(canAnimateCountUp("15 menit")).toBe(true);
    expect(canAnimateCountUp("3 KT")).toBe(true);
  });

  it("never assigns textZone 'center' to non-agent-end-card scenes, avoids focal collisions, and alternates edge bands", () => {
    const brandKit = createDefaultBrandKit();
    // Even if center has the lowest busyness (0.02), non-CTA scenes must stay in top/upper/lower edge zones
    const centerCalmAssets = [
      makeAsset("a1", 80, {
        safeZones: {
          top: { busyness: 0.45, luminance: 0.35, recommendedTextTone: "light" },
          upper: { busyness: 0.22, luminance: 0.3, recommendedTextTone: "light" },
          center: { busyness: 0.02, luminance: 0.3, recommendedTextTone: "light" },
          lower: { busyness: 0.26, luminance: 0.3, recommendedTextTone: "light" },
        },
      }),
      makeAsset("a2", 80, {
        safeZones: {
          top: { busyness: 0.42, luminance: 0.35, recommendedTextTone: "light" },
          upper: { busyness: 0.2, luminance: 0.3, recommendedTextTone: "light" },
          center: { busyness: 0.01, luminance: 0.3, recommendedTextTone: "light" },
          lower: { busyness: 0.25, luminance: 0.3, recommendedTextTone: "light" },
        },
      }),
    ];

    const scenes: Scene[] = [
      makeScene("s1", 0, { beatRole: "hook", blockType: "hook-classic", textZone: "center" }),
      makeScene("s2", 1, { beatRole: "hero-space", blockType: "headline-stack", textZone: "center" }),
      makeScene("s3", 2, { beatRole: "specs", blockType: "spec-chips", textZone: "center" }),
      makeScene("s4", 3, { beatRole: "promo-proof", blockType: "price-card", textZone: "center" }),
      makeScene("s5", 4, { beatRole: "cta-end-card", blockType: "agent-end-card", textZone: "center" }),
    ];

    const directed = directSceneDesign(scenes, centerCalmAssets, brandKit, "clean-modern");
    for (const sc of directed) {
      if (sc.blockType === "agent-end-card") {
        expect(sc.textZone).toBe("center");
      } else {
        expect(sc.textZone).not.toBe("center");
        expect(["top", "upper", "lower"]).toContain(sc.textZone);
      }
    }
    // Scene 0 picks "upper" (0.22); scene 1 has "lower" (0.25) within 0.08 of "upper" (0.20) so it alternates to "lower"
    expect(directed[0].textZone).toBe("upper");
    expect(directed[1].textZone).toBe("lower");

    // Focal-point collision penalty steers away from top/upper when focalPoint.y <= 0.34, and away from lower when >= 0.68
    const highFocal = makeAnalysis({
      focalPoint: { x: 0.5, y: 0.25 },
      safeZones: {
        top: { busyness: 0.16, luminance: 0.3, recommendedTextTone: "light" },
        upper: { busyness: 0.18, luminance: 0.3, recommendedTextTone: "light" },
        center: { busyness: 0.5, luminance: 0.4, recommendedTextTone: "light" },
        lower: { busyness: 0.26, luminance: 0.3, recommendedTextTone: "light" },
      },
    });
    expect(pickCalmestTextZone(highFocal, ["top", "upper", "lower"])).toBe("lower");

    const lowFocal = makeAnalysis({
      focalPoint: { x: 0.5, y: 0.74 },
      safeZones: {
        top: { busyness: 0.24, luminance: 0.3, recommendedTextTone: "light" },
        upper: { busyness: 0.22, luminance: 0.3, recommendedTextTone: "light" },
        center: { busyness: 0.5, luminance: 0.4, recommendedTextTone: "light" },
        lower: { busyness: 0.14, luminance: 0.3, recommendedTextTone: "light" },
      },
    });
    expect(pickCalmestTextZone(lowFocal, ["top", "upper", "lower"])).toBe("upper");
  });
});
