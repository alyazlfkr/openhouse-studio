import { describe, expect, it } from "vitest";
import {
  CAROUSEL_FORMAT_DIMENSIONS,
  CAROUSEL_SLIDE_LAYOUTS,
  CarouselDeckConfigSchema,
  CarouselSlideLayoutSchema,
  CarouselSlideSchema,
  CarouselThemePackSchema,
  ExportArtifactSummarySchema,
  ExportOptionsSchema,
  ProjectStateSchema,
  SceneSchema,
  createDefaultProjectState,
  createDefaultPropertySpec,
  resolveCarouselFormatDimensions,
  type CarouselDeckConfig,
  type MediaAsset,
  type PropertySpec,
} from "@revs/shared-types";
import {
  buildCarouselDeck,
  carouselSlideToScene,
  computeInvalidation,
} from "../src/index.ts";
import { createDemoVillaProject } from "../../../assets/demo-project/demo-villa.ts";

function makePhotoAsset(
  id: string,
  inferredCategory: MediaAsset["inferredCategory"],
  aestheticScore = 85,
): MediaAsset {
  return {
    id,
    fileName: `${id}.jpg`,
    kind: "photo",
    sha256: `sha_${id}`,
    width: 1080,
    height: 1350,
    durationMs: 5000,
    rotationDeg: 0,
    inferredCategory,
    analysis: {
      sharpnessScore: 90,
      exposureScore: 88,
      stabilityScore: 95,
      aestheticScore,
      colorTemperature: "warm",
      dominantHex: "#D8C6B2",
      motionKind: "photo-motion",
      dHashHex: "0f3c5a99e1b24478",
      safeZones: {
        top: { busyness: 0.18, luminance: 0.65, recommendedTextTone: "light" },
        upper: { busyness: 0.22, luminance: 0.62, recommendedTextTone: "light" },
        center: { busyness: 0.48, luminance: 0.58, recommendedTextTone: "light" },
        lower: { busyness: 0.2, luminance: 0.55, recommendedTextTone: "light" },
      },
      bestWindowStartMs: 0,
      bestWindowEndMs: 5000,
      focalPoint: { x: 0.5, y: 0.45 },
    },
  };
}

const SAMPLE_ASSETS: MediaAsset[] = [
  makePhotoAsset("asset_facade", "facade", 94),
  makePhotoAsset("asset_pool", "pool", 92),
  makePhotoAsset("asset_living", "living", 90),
  makePhotoAsset("asset_kitchen", "kitchen", 89),
  makePhotoAsset("asset_bedroom", "bedroom", 88),
  makePhotoAsset("asset_outdoor", "outdoor", 87),
];

const SAMPLE_SPEC_ID: PropertySpec = createDefaultPropertySpec({
  title: "Villa Lumina — Ubud Green Ridge",
  propertyType: "Villa",
  listingMode: "sale",
  location: "Ubud, Bali",
  priceDisplay: "Rp 6,8 M",
  priceNumeric: 6_800_000_000,
  installmentDisplay: "Cicilan mulai Rp 42 Juta/bln",
  landAreaSqm: 420,
  buildingAreaSqm: 310,
  bedrooms: 4,
  bathrooms: 4,
  carports: 2,
  certificate: "SHM",
  highlights: [
    "Infinity Pool 14m view lembah",
    "Ruang keluarga double-height jati",
    "Dapur pulau marmer & smart home",
    "Suite utama panorama kanopi hijau",
  ],
  facilities: ["Infinity Pool 14m", "Private Deck", "Smart Security 24/7"],
  accessPoints: [
    { label: "Sentra Ubud", minutes: 7 },
    { label: "Campuhan Ridge", minutes: 12 },
  ],
  promoText: "Free Biaya AJB & Full Furnished",
  agentName: "Raka Mahendra",
  agentPhoneWhatsapp: "+62 812-3456-7890",
});

const SAMPLE_SPEC_EN: PropertySpec = createDefaultPropertySpec({
  title: "Villa Lumina — Ubud Green Ridge",
  propertyType: "Villa",
  listingMode: "sale",
  location: "Ubud, Bali",
  priceDisplay: "$445,000",
  priceNumeric: 445_000,
  installmentDisplay: "$2,650/mo est.",
  areaSqft: 3340,
  bedrooms: 4,
  bathrooms: 4,
  carports: 2,
  certificate: "Freehold",
  highlights: [
    "14m infinity pool with valley views",
    "Double-height teak & glass pavilion",
    "Sculptural marble chef kitchen",
    "Panoramic canopy master suite",
  ],
  facilities: ["14m Infinity Pool", "Sun Terrace", "24/7 Gated Access"],
  accessPoints: [
    { label: "Ubud Center", minutes: 7 },
    { label: "Campuhan Ridge", minutes: 12 },
  ],
  promoText: "Closing Legal Fee Included",
  agentName: "Raka Mahendra",
  agentPhoneWhatsapp: "+62 812-3456-7890",
});

describe("carousel-planner", () => {
  it("resolves canonical carousel format dimensions and validates export carousel schema fields", () => {
    expect(CAROUSEL_FORMAT_DIMENSIONS["4:5"]).toEqual({ width: 1080, height: 1350 });
    expect(CAROUSEL_FORMAT_DIMENSIONS["9:16"]).toEqual({ width: 1080, height: 1920 });
    expect(resolveCarouselFormatDimensions()).toEqual({ width: 1080, height: 1350 });
    expect(resolveCarouselFormatDimensions("4:5")).toEqual({ width: 1080, height: 1350 });
    expect(resolveCarouselFormatDimensions("9:16")).toEqual({ width: 1080, height: 1920 });

    const options = ExportOptionsSchema.parse({
      outputDir: "C:/exports/carousel",
      includeMaster: true,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: true,
      includeCarousel4x5: true,
      includeCarousel9x16: true,
      includeCarouselPdf: true,
    });
    expect(options.includeCarousel4x5).toBe(true);
    expect(options.includeCarousel9x16).toBe(true);
    expect(options.includeCarouselPdf).toBe(true);

    const summary = ExportArtifactSummarySchema.parse({
      carousel4x5Count: 7,
      carousel9x16Count: 7,
      carouselPdfPath: "C:/exports/carousel/carousel.pdf",
      encoderUsed: "libx264",
      durationMs: 0,
      verified: true,
    });
    expect(summary.carousel4x5Count).toBe(7);
    expect(summary.carousel9x16Count).toBe(7);
    expect(summary.carouselPdfPath).toContain("carousel.pdf");
  });

  it("builds a complete 7-slide buyer-psychology carousel deck in id-ID with valid schema & non-empty specs/checklist", () => {
    const deck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });

    expect(() => CarouselDeckConfigSchema.parse(deck)).not.toThrow();
    expect(deck.enabled).toBe(true);
    expect(deck.previewFormat).toBe("4:5");
    expect(deck.themePack).toBe("editorial-ivory");
    expect(deck.textScale).toBe("standard");
    expect(deck.showBrandFooterBar).toBe(true);
    expect(deck.seamlessSplitPair).toBe(true);
    expect(deck.showSlideCounter).toBe(true);
    expect(deck.showSwipeHint).toBe(true);
    expect(deck.slides.length).toBe(7);
    expect(deck.slides[0].role).toBe("hook-cover");
    expect(deck.slides[0].slideLayout).toBe("hero-editorial-band");
    expect(deck.slides[0].blockType).toBe("hook-split");
    expect(deck.slides[0].textZone).toBe("lower");
    expect(deck.slides[0].assetId).toBe("asset_facade");
    expect(deck.slides[0].kickerText).toBe("Ubud, Bali");
    expect(deck.slides[0].headlineText).toBe("Villa Lumina — Ubud Green Ridge");
    expect(deck.slides[0].badgeText).toBe("Rp 6,8 M");

    expect(deck.slides[1].role).toBe("hero-space");
    expect(deck.slides[1].slideLayout).toBe("icon-dock-showcase");
    expect(deck.slides[1].blockType).toBe("headline-stack");
    expect(deck.slides[1].textZone).toBe("upper");
    expect(deck.slides[1].kickerText).toBe("Ruang Utama");
    expect(deck.slides[1].assetId).not.toBe(deck.slides[0].assetId);

    const specSlide = deck.slides.find((s) => s.role === "spec-card");
    expect(specSlide).toBeDefined();
    expect(specSlide?.slideLayout).toBe("magazine-split-header");
    expect(specSlide?.blockType).toBe("spec-chips");
    expect(specSlide?.specPairs?.length).toBeGreaterThanOrEqual(5);
    expect(specSlide?.specPairs?.map((p) => p.label)).toEqual(
      expect.arrayContaining(["LT", "LB", "KT", "KM", "Carport", "Legalitas"]),
    );

    const signatureSlide = deck.slides.find((s) => s.role === "signature-room");
    expect(signatureSlide).toBeDefined();
    expect(signatureSlide?.slideLayout).toBe("polaroid-amenity-grid");
    expect(signatureSlide?.secondaryAssetIds).toBeDefined();
    expect(signatureSlide?.secondaryAssetIds?.length).toBe(4);
    expect(new Set(signatureSlide?.secondaryAssetIds).size).toBe(4);
    for (const id of signatureSlide?.secondaryAssetIds ?? []) {
      expect(SAMPLE_ASSETS.some((a) => a.id === id)).toBe(true);
    }
    expect(signatureSlide?.blockType).toBe("checklist");
    expect(signatureSlide?.headlineText).toBe("Keunggulan Interior");
    expect(signatureSlide?.listItems?.length).toBeGreaterThan(0);
    expect(signatureSlide?.listItems?.length).toBeLessThanOrEqual(3);

    const locationSlide = deck.slides.find((s) => s.role === "location-access");
    expect(locationSlide).toBeDefined();
    expect(locationSlide?.slideLayout).toBe("angled-bento-card");
    expect(locationSlide?.blockType).toBe("location-pin");
    expect(locationSlide?.headlineText).toBe("7 Menit ke Sentra Ubud");

    const floorplanSlide = deck.slides.find((s) => s.role === "floorplan-kpr");
    expect(floorplanSlide?.slideLayout).toBe("blueprint-kpr-sheet");

    const lastSlide = deck.slides[deck.slides.length - 1];
    expect(lastSlide.role).toBe("cta-card");
    expect(lastSlide.slideLayout).toBe("advisor-split-cta");
    expect(lastSlide.blockType).toBe("agent-end-card");
    expect(lastSlide.textZone).toBe("center");
    expect(lastSlide.headlineText).toBe("Jadwalkan Private Viewing");

    // All 7 generated slides must carry distinct Pinterest graphic slideLayouts
    const uniqueLayouts = new Set(deck.slides.map((s) => s.slideLayout));
    expect(uniqueLayouts.size).toBe(7);
    expect(CAROUSEL_SLIDE_LAYOUTS).toHaveLength(8);
    expect(() => CarouselThemePackSchema.parse(deck.themePack)).not.toThrow();
    for (const slide of deck.slides) {
      expect(() => CarouselSlideLayoutSchema.parse(slide.slideLayout)).not.toThrow();
    }

    // Clean sequential indexing 0..N-1 and cslide_1..cslide_N
    deck.slides.forEach((slide, i) => {
      expect(slide.index).toBe(i);
      expect(slide.id).toBe(`cslide_${i + 1}`);
      expect(() => CarouselSlideSchema.parse(slide)).not.toThrow();
    });

    // Adjacent slides must not repeat identical headlines or identical assets
    for (let i = 1; i < deck.slides.length; i += 1) {
      expect(deck.slides[i].headlineText).not.toBe(deck.slides[i - 1].headlineText);
      expect(deck.slides[i].assetId).not.toBe(deck.slides[i - 1].assetId);
    }
  });

  it("builds a complete 7-slide carousel deck in en-US and omits location-access when accessPoints & facilities are empty (6 slides)", () => {
    const deckEn = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
    });

    expect(() => CarouselDeckConfigSchema.parse(deckEn)).not.toThrow();
    expect(deckEn.slides.length).toBe(7);
    expect(deckEn.slides[0].role).toBe("hook-cover");
    expect(deckEn.slides[deckEn.slides.length - 1].role).toBe("cta-card");
    expect(deckEn.slides[deckEn.slides.length - 1].headlineText).toBe("Book a Private Showing");

    const specSlide = deckEn.slides.find((s) => s.role === "spec-card");
    expect(specSlide?.kickerText).toBe("Key Specifications");
    expect(specSlide?.headlineText).toBe("Space & Dimensions");
    expect(specSlide?.specPairs?.length).toBeGreaterThanOrEqual(4);
    expect(specSlide?.specPairs?.map((p) => p.label)).toEqual(
      expect.arrayContaining(["Area", "Beds", "Baths", "Garage", "Title"]),
    );

    const sigSlide = deckEn.slides.find((s) => s.role === "signature-room");
    expect(sigSlide?.headlineText).toBe("Interior Highlights");
    expect(sigSlide?.listItems?.length).toBeGreaterThan(0);

    const locSlide = deckEn.slides.find((s) => s.role === "location-access");
    expect(locSlide?.headlineText).toBe("7 min to Ubud Center");

    // Without accessPoints or facilities -> 6 slides
    const compactDeck = buildCarouselDeck({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_EN,
        accessPoints: [],
        facilities: [],
      }),
      assets: SAMPLE_ASSETS,
      locale: "en-US",
    });
    expect(compactDeck.slides.length).toBe(6);
    expect(compactDeck.slides.some((s) => s.role === "location-access")).toBe(false);
    expect(compactDeck.slides[0].role).toBe("hook-cover");
    expect(compactDeck.slides[compactDeck.slides.length - 1].role).toBe("cta-card");
    expect(compactDeck.slides.map((s) => s.id)).toEqual([
      "cslide_1",
      "cslide_2",
      "cslide_3",
      "cslide_4",
      "cslide_5",
      "cslide_6",
    ]);
  });

  it("assigns a floorplan asset with fitMode 'frosted-contain' on floorplan-kpr when provided", () => {
    const floorplan = makePhotoAsset("asset_floorplan_1", "floorplan", 82);
    const deck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: [...SAMPLE_ASSETS, floorplan],
      locale: "id-ID",
    });

    const floorplanSlide = deck.slides.find((s) => s.role === "floorplan-kpr");
    expect(floorplanSlide).toBeDefined();
    expect(floorplanSlide?.assetId).toBe("asset_floorplan_1");
    expect(floorplanSlide?.fitMode).toBe("frosted-contain");
    expect(floorplanSlide?.blockType).toBe("price-card");
  });

  it("computes realistic 15% DP / 6.5% p.a. / 15yr monthly mortgage estimates when installmentDisplay is omitted", () => {
    // 2,000,000,000 IDR -> 85% LTV = 1,700,000,000 -> 6.5%/12 for 180mo ~= 14,808,825 -> Rp 14,8 Juta/bln
    const deckId = buildCarouselDeck({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_ID,
        priceDisplay: "Rp 2 M",
        priceNumeric: 2_000_000_000,
        installmentDisplay: undefined,
      }),
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
    });
    const kprId = deckId.slides.find((s) => s.role === "floorplan-kpr");
    expect(kprId?.headlineText).toBe("Rp 2 M");
    expect(kprId?.subheadlineText).toContain("Rp 14,8 Juta/bln");
    expect(kprId?.subheadlineText).toContain("DP 15%");

    // $445,000 USD -> 85% LTV = $378,250 -> 6.5%/12 for 180mo ~= $3,295/mo
    const deckEn = buildCarouselDeck({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_EN,
        priceDisplay: "$445,000",
        priceNumeric: 445_000,
        installmentDisplay: "",
      }),
      assets: SAMPLE_ASSETS,
      locale: "en-US",
    });
    const kprEn = deckEn.slides.find((s) => s.role === "floorplan-kpr");
    expect(kprEn?.headlineText).toBe("$445,000");
    expect(kprEn?.subheadlineText).toContain("$3,295/mo");
    expect(kprEn?.subheadlineText).toContain("15% down");
  });

  it("preserves user-edited slides and deck settings when preserveUserEdited is true", () => {
    const initial = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
    });

    const editedDeck: CarouselDeckConfig = {
      ...initial,
      enabled: false,
      previewFormat: "9:16",
      themePack: "bold-colorblock",
      textScale: "bold",
      showBrandFooterBar: false,
      seamlessSplitPair: false,
      showSlideCounter: false,
      showSwipeHint: false,
      slides: initial.slides.map((slide) =>
        slide.role === "hero-space"
          ? {
              ...slide,
              slideLayout: "color-block-inset" as const,
              secondaryAssetIds: ["asset_pool", "asset_living"],
              headlineText: "Custom User Editorial Headline",
              subheadlineText: "Hand-tuned by agent",
              provenance: "user-edited" as const,
            }
          : slide,
      ),
    };

    const rebuilt = buildCarouselDeck({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_ID,
        title: "Updated Listing Title",
        highlights: ["Brand New Auto Highlight", "Second Auto Highlight"],
      }),
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
      existingDeck: editedDeck,
      preserveUserEdited: true,
    });

    expect(rebuilt.enabled).toBe(false);
    expect(rebuilt.previewFormat).toBe("9:16");
    expect(rebuilt.themePack).toBe("bold-colorblock");
    expect(rebuilt.textScale).toBe("bold");
    expect(rebuilt.showBrandFooterBar).toBe(false);
    expect(rebuilt.seamlessSplitPair).toBe(false);
    expect(rebuilt.showSlideCounter).toBe(false);
    expect(rebuilt.showSwipeHint).toBe(false);

    // Non-edited cover slide updates to new propertySpec
    expect(rebuilt.slides[0].headlineText).toBe("Updated Listing Title");
    expect(rebuilt.slides[0].provenance).toBe("intake");

    // User-edited slide is preserved verbatim (including slideLayout & secondaryAssetIds)
    const preservedHero = rebuilt.slides.find((s) => s.role === "hero-space");
    expect(preservedHero?.headlineText).toBe("Custom User Editorial Headline");
    expect(preservedHero?.subheadlineText).toBe("Hand-tuned by agent");
    expect(preservedHero?.slideLayout).toBe("color-block-inset");
    expect(preservedHero?.secondaryAssetIds).toEqual(["asset_pool", "asset_living"]);
    expect(preservedHero?.provenance).toBe("user-edited");

    // When preserveUserEdited is false, defaults & fresh copy are restored
    const resetDeck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "clean-modern",
      existingDeck: editedDeck,
      preserveUserEdited: false,
    });
    expect(resetDeck.enabled).toBe(true);
    expect(resetDeck.previewFormat).toBe("4:5");
    expect(resetDeck.themePack).toBe("atmospheric-luxe");
    expect(resetDeck.textScale).toBe("bold");
    expect(resetDeck.showBrandFooterBar).toBe(true);

    // Switching locale while regenerating preserves compact/bold textScale
    const localeSwitched = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "luxury-editorial",
      existingDeck: { ...editedDeck, textScale: "compact" },
      preserveUserEdited: false,
    });
    expect(localeSwitched.textScale).toBe("compact");
    expect(localeSwitched.slides[localeSwitched.slides.length - 1].headlineText).toBe(
      "Book a Private Showing",
    );
    expect(resetDeck.slides.find((s) => s.role === "hero-space")?.provenance).toBe("intake");
    expect(resetDeck.slides.find((s) => s.role === "hero-space")?.slideLayout).toBe("icon-dock-showcase");
  });

  it("maps lookId to default themePack and switches location-access to color-block-inset for flash-promo", () => {
    const luxDeck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });
    expect(luxDeck.themePack).toBe("editorial-ivory");
    expect(luxDeck.showBrandFooterBar).toBe(true);
    expect(luxDeck.slides.find((s) => s.role === "location-access")?.slideLayout).toBe(
      "angled-bento-card",
    );

    const promoDeck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "flash-promo",
    });
    expect(promoDeck.themePack).toBe("bold-colorblock");
    expect(promoDeck.showBrandFooterBar).toBe(true);
    expect(promoDeck.slides.find((s) => s.role === "location-access")?.slideLayout).toBe(
      "color-block-inset",
    );

    const modernDeck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "clean-modern",
    });
    expect(modernDeck.themePack).toBe("atmospheric-luxe");
    expect(modernDeck.showBrandFooterBar).toBe(true);
    expect(modernDeck.slides.find((s) => s.role === "location-access")?.slideLayout).toBe(
      "angled-bento-card",
    );
  });

  it("maps every CarouselSlide cleanly into a valid Scene via carouselSlideToScene", () => {
    const deck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
    });

    for (const slide of deck.slides) {
      const scene = carouselSlideToScene(slide);
      expect(() => SceneSchema.parse(scene)).not.toThrow();
      expect(scene.id).toBe(slide.id);
      expect(scene.index).toBe(slide.index);
      expect(scene.durationMs).toBe(3000);
      expect(scene.entranceMotion).toBe("fade-rise");
      expect(scene.spokenText).toBe("");
      expect(scene.normalizedSpokenText).toBe("");
      expect(scene.headlineText).toBe(slide.headlineText);
      expect(scene.subheadlineText).toBe(slide.subheadlineText);
      expect(scene.kickerText).toBe(slide.kickerText);
      expect(scene.badgeText).toBe(slide.badgeText);
      expect(scene.blockType).toBe(slide.blockType);
      expect(scene.textZone).toBe(slide.textZone);
      expect(scene.provenance).toBe(slide.provenance);
      expect(scene.specPairs).toEqual(slide.specPairs);
      expect(scene.listItems).toEqual(slide.listItems);
    }

    expect(carouselSlideToScene(deck.slides[0]).beatRole).toBe("hook");
    expect(carouselSlideToScene(deck.slides[deck.slides.length - 1]).beatRole).toBe("cta-end-card");
  });

  it("marks only exportStale with 'carousel-edited' (keeping voiceStale & timelineStale false) on carouselDeck mutations", () => {
    const initialDeck = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
    });
    const base = createDefaultProjectState({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      carouselDeck: initialDeck,
    });

    expect(computeInvalidation(base, structuredClone(base))).toEqual({
      voiceStale: false,
      timelineStale: false,
      exportStale: false,
      reasons: [],
    });

    const edited = structuredClone(base);
    edited.carouselDeck!.slides[0].headlineText = "Edited Cover Headline";
    edited.carouselDeck!.slides[0].provenance = "user-edited";

    const flags = computeInvalidation(base, edited);
    expect(flags.voiceStale).toBe(false);
    expect(flags.timelineStale).toBe(false);
    expect(flags.exportStale).toBe(true);
    expect(flags.reasons).toContain("carousel-edited");
  });

  it("hydrates carouselDeck on createDemoVillaProject in both id-ID and en-US", () => {
    for (const locale of ["id-ID", "en-US"] as const) {
      const project = createDemoVillaProject(locale);
      expect(() => ProjectStateSchema.parse(project)).not.toThrow();
      expect(project.carouselDeck).toBeDefined();
      expect(project.carouselDeck?.themePack).toBe("editorial-ivory");
      expect(project.carouselDeck?.showBrandFooterBar).toBe(true);
      expect(project.carouselDeck?.slides.length).toBe(7);
      expect(project.carouselDeck?.slides[0].role).toBe("hook-cover");
      expect(project.carouselDeck?.slides[0].slideLayout).toBe("hero-editorial-band");
      expect(project.carouselDeck?.slides[1].slideLayout).toBe("icon-dock-showcase");
      expect(project.carouselDeck?.slides[2].slideLayout).toBe("magazine-split-header");
      expect(project.carouselDeck?.slides[3].slideLayout).toBe("polaroid-amenity-grid");
      expect(project.carouselDeck?.slides[3].secondaryAssetIds?.length).toBe(4);
      expect(new Set(project.carouselDeck?.slides[3].secondaryAssetIds).size).toBe(4);
      expect(project.carouselDeck?.slides[4].slideLayout).toBe("angled-bento-card");
      expect(project.carouselDeck?.slides[5].slideLayout).toBe("blueprint-kpr-sheet");
      expect(project.carouselDeck?.slides[6].role).toBe("cta-card");
      expect(project.carouselDeck?.slides[6].slideLayout).toBe("advisor-split-cta");
    }
  });

  it("preserves extra user-added slides & custom slide IDs, heals deleted assets, and omits KPR estimate for rental listings", () => {
    const initial = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
    });

    const editedWithExtra: CarouselDeckConfig = {
      ...initial,
      slides: [
        ...initial.slides.map((s) =>
          s.role === "signature-room"
            ? {
                ...s,
                id: "custom_sig_id",
                assetId: "deleted_asset",
                secondaryAssetIds: ["deleted_asset", "asset_kitchen"],
                provenance: "user-edited" as const,
              }
            : s
        ),
        {
          id: "user_extra_slide_8",
          index: initial.slides.length,
          role: "hero-space",
          slideLayout: "color-block-inset",
          assetId: "deleted_asset",
          headlineText: "Bonus Rooftop Terrace",
          blockType: "headline-stack",
          textZone: "lower",
          provenance: "user-edited",
        },
      ],
    };

    const rebuilt = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      existingDeck: editedWithExtra,
      preserveUserEdited: true,
    });

    expect(rebuilt.slides).toHaveLength(8);
    const sigSlide = rebuilt.slides.find((s) => s.id === "custom_sig_id");
    expect(sigSlide).toBeDefined();
    expect(sigSlide?.assetId).not.toBe("deleted_asset");
    expect(sigSlide?.secondaryAssetIds).toEqual(["asset_kitchen"]);

    const extraSlide = rebuilt.slides.find((s) => s.id === "user_extra_slide_8");
    expect(extraSlide).toBeDefined();
    expect(extraSlide?.headlineText).toBe("Bonus Rooftop Terrace");
    expect(extraSlide?.assetId).not.toBe("deleted_asset");
    expect(SAMPLE_ASSETS.some((a) => a.id === extraSlide?.assetId)).toBe(true);

    // Rental listing must NOT compute a 15-yr KPR mortgage estimate
    const rentDeck = buildCarouselDeck({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_ID,
        listingMode: "rent",
        priceDisplay: "Rp 180 Juta/thn",
        priceNumeric: 180_000_000,
        installmentDisplay: undefined,
      }),
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
    });
    const rentPriceSlide = rentDeck.slides.find((s) => s.role === "floorplan-kpr");
    expect(rentPriceSlide?.subheadlineText ?? "").not.toMatch(/DP 15%|KPR|Cicilan/i);
  });

  it("emits TYPE/TIPE on blank carousel Slide 1 dock and localizes propertyType in id-ID fallback copy", () => {
    const blankSpec = createDefaultPropertySpec();

    const blankEn = buildCarouselDeck({
      propertySpec: blankSpec,
      assets: [],
      locale: "en-US",
      lookId: "luxury-editorial",
    });
    expect(() => CarouselDeckConfigSchema.parse(blankEn)).not.toThrow();
    const s1En = blankEn.slides[0];
    expect(s1En.role).toBe("hook-cover");
    expect(s1En.specPairs).toEqual(
      expect.arrayContaining([{ label: "TYPE", value: "House" }]),
    );
    expect(s1En.specPairs?.some((p) => p.label.toUpperCase() === "ROOMS")).toBe(false);

    const blankId = buildCarouselDeck({
      propertySpec: blankSpec,
      assets: [],
      locale: "id-ID",
      lookId: "luxury-editorial",
    });
    expect(() => CarouselDeckConfigSchema.parse(blankId)).not.toThrow();
    const s1Id = blankId.slides[0];
    expect(s1Id.role).toBe("hook-cover");
    expect(s1Id.kickerText).toBe("Rumah Eksklusif");
    expect(s1Id.headlineText).toBe("Rumah Siap Huni");
    expect(s1Id.specPairs).toEqual(
      expect.arrayContaining([{ label: "TIPE", value: "Rumah" }]),
    );
    expect(
      s1Id.specPairs?.some((p) => ["ROOMS", "KAMAR"].includes(p.label.toUpperCase())),
    ).toBe(false);

    const s3Id = blankId.slides.find((s) => s.role === "spec-card");
    expect(s3Id?.specPairs).toEqual([{ label: "Tipe", value: "Rumah" }]);

    const allIdDeckText = blankId.slides
      .flatMap((slide) => [
        slide.kickerText ?? "",
        slide.headlineText,
        slide.subheadlineText ?? "",
        slide.badgeText ?? "",
        ...(slide.specPairs ?? []).flatMap((p) => [p.label, p.value]),
        ...(slide.listItems ?? []),
      ])
      .join(" | ");
    expect(allIdDeckText).not.toMatch(/\bHouse\b/i);

    // When bedrooms/bathrooms exist, Slide 1 dock emits ROOMS/KAMAR
    const fullEn = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
    });
    expect(fullEn.slides[0].specPairs).toEqual(
      expect.arrayContaining([{ label: "ROOMS", value: "4 BD · 4 BA" }]),
    );

    const fullId = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
    });
    expect(fullId.slides[0].specPairs).toEqual(
      expect.arrayContaining([{ label: "KAMAR", value: "4 KT · 4 KM" }]),
    );
  });

  it("does not repeat identical accessPoints or facility items in both subheadlineText and listItems on location-access", () => {
    const deckEn = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "luxury-editorial",
    });
    const locEn = deckEn.slides.find((s) => s.role === "location-access");
    expect(locEn?.headlineText).toBe("7 min to Ubud Center");
    expect(locEn?.listItems).toEqual([
      "7 min to Ubud Center",
      "12 min to Campuhan Ridge",
    ]);
    expect(locEn?.subheadlineText?.trim().length).toBeGreaterThan(8);
    for (const item of locEn?.listItems ?? []) {
      expect((locEn?.subheadlineText ?? "").toLowerCase()).not.toContain(
        item.toLowerCase(),
      );
    }

    const deckId = buildCarouselDeck({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });
    const locId = deckId.slides.find((s) => s.role === "location-access");
    expect(locId?.headlineText).toBe("7 Menit ke Sentra Ubud");
    expect(locId?.listItems).toEqual([
      "7 Menit ke Sentra Ubud",
      "12 Menit ke Campuhan Ridge",
    ]);
    expect(locId?.subheadlineText?.trim().length).toBeGreaterThan(8);
    for (const item of locId?.listItems ?? []) {
      expect((locId?.subheadlineText ?? "").toLowerCase()).not.toContain(
        item.toLowerCase(),
      );
    }

    // Facilities-only branch also avoids repeating listItems inside subheadlineText
    const facilitiesOnly = buildCarouselDeck({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_EN,
        accessPoints: [],
        facilities: ["Sun Terrace", "Sun Terrace", "24/7 Gated Access"],
      }),
      assets: SAMPLE_ASSETS,
      locale: "en-US",
    });
    const locFac = facilitiesOnly.slides.find((s) => s.role === "location-access");
    expect(locFac?.listItems).toEqual(["Sun Terrace", "24/7 Gated Access"]);
    for (const item of locFac?.listItems ?? []) {
      expect((locFac?.subheadlineText ?? "").toLowerCase()).not.toContain(
        item.toLowerCase(),
      );
    }
  });
});
