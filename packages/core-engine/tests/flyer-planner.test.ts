import { describe, expect, it } from "vitest";
import {
  ExportArtifactSummarySchema,
  ExportOptionsSchema,
  FLYER_CAMPAIGN_TAGS,
  FLYER_FORMAT_DIMENSIONS,
  FLYER_LAYOUT_IDS,
  FlyerConfigSchema,
  ProjectKindSchema,
  ProjectStateSchema,
  createDefaultProjectState,
  createDefaultPropertySpec,
  resolveFlyerFormatDimensions,
  type FlyerConfig,
  type MediaAsset,
  type PropertySpec,
} from "@revs/shared-types";
import {
  buildFlyerConfig,
  computeInvalidation,
  formatFlyerCampaignTagLabel,
  localizePropertyType,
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
      focalPoint: { x: 0.5, y: 0.46 },
    },
  };
}

const SAMPLE_ASSETS: MediaAsset[] = [
  makePhotoAsset("asset_floorplan", "floorplan", 98),
  makePhotoAsset("asset_facade", "facade", 93),
  makePhotoAsset("asset_pool", "pool", 91),
  makePhotoAsset("asset_living", "living", 90),
  makePhotoAsset("asset_kitchen", "kitchen", 89),
  makePhotoAsset("asset_bedroom", "bedroom", 88),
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
    { label: "5 Menit · Stasiun BSD" },
    { label: "Bandara Ngurah Rai", distanceKm: 34 },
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
    { label: "5 mins to Toll Gate" },
    { label: "Ubud Center", minutes: 7 },
    { label: "Campuhan Ridge", minutes: 12 },
  ],
  agentName: "Raka Mahendra",
  agentPhoneWhatsapp: "+62 812-3456-7890",
});

describe("flyer-planner", () => {
  it("validates flyer schemas, dimensions, campaign tags, layouts, and export fields", () => {
    expect(ProjectKindSchema.options).toEqual(["reel", "carousel", "flyer"]);
    expect(FLYER_CAMPAIGN_TAGS).toHaveLength(6);
    expect(FLYER_LAYOUT_IDS).toHaveLength(9);

    expect(FLYER_FORMAT_DIMENSIONS["4:5"]).toEqual({ width: 1080, height: 1350 });
    expect(FLYER_FORMAT_DIMENSIONS["1:1"]).toEqual({ width: 1080, height: 1080 });
    expect(FLYER_FORMAT_DIMENSIONS["9:16"]).toEqual({ width: 1080, height: 1920 });
    expect(resolveFlyerFormatDimensions()).toEqual({ width: 1080, height: 1350 });
    expect(resolveFlyerFormatDimensions("1:1")).toEqual({ width: 1080, height: 1080 });
    expect(resolveFlyerFormatDimensions("9:16")).toEqual({ width: 1080, height: 1920 });

    const exportOptions = ExportOptionsSchema.parse({
      outputDir: "C:/exports/flyer",
      includeMaster: false,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: true,
      includeFlyerPng: true,
      includeFlyer4x5: true,
      includeFlyer1x1: true,
      includeFlyer9x16: true,
      includeFlyerPdf: true,
    });
    expect(exportOptions.includeFlyerPng).toBe(true);
    expect(exportOptions.includeFlyer4x5).toBe(true);
    expect(exportOptions.includeFlyer1x1).toBe(true);
    expect(exportOptions.includeFlyer9x16).toBe(true);
    expect(exportOptions.includeFlyerPdf).toBe(true);

    const summary = ExportArtifactSummarySchema.parse({
      flyerPngPath: "Poster-4x5.png",
      flyer4x5JpgPath: "Poster-4x5.jpg",
      flyer1x1JpgPath: "Poster-1x1.jpg",
      flyer9x16JpgPath: "Poster-9x16.jpg",
      flyerPdfPath: "Flyer-OneSheet.pdf",
      encoderUsed: "canvas-2d",
      durationMs: 0,
      verified: true,
    });
    expect(summary.flyerPngPath).toBe("Poster-4x5.png");
    expect(summary.flyerPdfPath).toBe("Flyer-OneSheet.pdf");

    // Bilingual campaign tag labels for all 6 tags
    for (const tag of FLYER_CAMPAIGN_TAGS) {
      expect(formatFlyerCampaignTagLabel(tag, "id-ID").length).toBeGreaterThan(2);
      expect(formatFlyerCampaignTagLabel(tag, "en-US").length).toBeGreaterThan(2);
    }
    expect(formatFlyerCampaignTagLabel("just-listed", "id-ID")).toBe("LISTING BARU");
    expect(formatFlyerCampaignTagLabel("just-listed", "en-US")).toBe("JUST LISTED");
    expect(formatFlyerCampaignTagLabel("for-rent", "id-ID")).toBe("DISEWAKAN");
    expect(formatFlyerCampaignTagLabel("for-rent", "en-US")).toBe("FOR RENT");
  });

  it("builds bilingual id-ID and en-US FlyerConfigs with look defaults, hero + 4 distinct secondary assets, specs, and features", () => {
    const flyerId = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });

    expect(() => FlyerConfigSchema.parse(flyerId)).not.toThrow();
    expect(flyerId.enabled).toBe(true);
    expect(flyerId.format).toBe("4:5");
    expect(flyerId.layoutId).toBe("arch-edge-pills");
    expect(flyerId.themePack).toBe("editorial-ivory");
    expect(flyerId.textScale).toBe("standard");
    expect(flyerId.campaignTag).toBe("hot-promo");
    expect(flyerId.primaryAssetId).toBe("asset_facade");
    expect(flyerId.secondaryAssetIds).toHaveLength(4);
    expect(flyerId.secondaryAssetIds).not.toContain("asset_facade");
    expect(new Set(flyerId.secondaryAssetIds).size).toBe(4);
    expect(flyerId.kickerText).toBe("Ubud, Bali");
    expect(flyerId.headlineText).toBe("Villa Lumina — Ubud Green Ridge");
    expect(flyerId.priceText).toBe("Rp 6,8 M");
    expect(flyerId.installmentText).toBe("Cicilan mulai Rp 42 Juta/bln");
    expect(flyerId.ctaText).toBe("Jadwalkan Survei");
    expect(flyerId.specPairs).toHaveLength(4);
    expect(flyerId.specPairs?.map((s) => s.label)).toEqual(["LT", "LB", "KT/KM", "Legalitas"]);
    expect(flyerId.featureItems).toHaveLength(4);
    expect(flyerId.provenance).toBe("intake");

    const flyerModern = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "clean-modern",
    });
    expect(flyerModern.layoutId).toBe("triptych-stat-bar");
    expect(flyerModern.themePack).toBe("botanical-estate");
    expect(flyerModern.campaignTag).toBe("just-listed");
    expect(flyerModern.ctaText).toBe("Book Private Viewing");
    expect(flyerModern.installmentText).toContain("$3,295/mo");

    const flyerPromoRent = buildFlyerConfig({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_ID,
        listingMode: "rent",
      }),
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "flash-promo",
    });
    expect(flyerPromoRent.layoutId).toBe("weekend-icon-trio");
    expect(flyerPromoRent.themePack).toBe("sunset-architect");
    expect(flyerPromoRent.campaignTag).toBe("for-rent");
  });

  it("parses structured & embedded accessPoints into pinCallouts and provides clean bilingual defaults when empty", () => {
    const flyerId = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });

    expect(flyerId.pinCallouts).toEqual([
      { label: "Sentra Ubud", timeOrDistance: "7 Menit" },
      { label: "Stasiun BSD", timeOrDistance: "5 Menit" },
      { label: "Bandara Ngurah Rai", timeOrDistance: "34 km" },
    ]);

    const flyerEn = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "clean-modern",
    });

    expect(flyerEn.pinCallouts).toEqual([
      { label: "Toll Gate", timeOrDistance: "5 Mins" },
      { label: "Ubud Center", timeOrDistance: "7 Mins" },
      { label: "Campuhan Ridge", timeOrDistance: "12 Mins" },
    ]);

    const emptyPinsId = buildFlyerConfig({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_ID,
        accessPoints: [],
        highlights: [],
        facilities: [],
        promoText: undefined,
      }),
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });
    expect(emptyPinsId.pinCallouts?.length).toBe(3);
    expect(emptyPinsId.pinCallouts?.every((p) => !/\b\d+\s*Menit\b/i.test(p.timeOrDistance))).toBe(true);
    expect(emptyPinsId.pinCallouts?.[0].label).toBe("Ubud, Bali");
    expect(emptyPinsId.featureItems?.join(" ")).not.toMatch(/24 jam|24\/7/i);

    const emptyPinsEn = buildFlyerConfig({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_EN,
        accessPoints: [],
        highlights: [],
        facilities: [],
        promoText: undefined,
      }),
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "clean-modern",
    });
    expect(emptyPinsEn.pinCallouts?.length).toBe(3);
    expect(emptyPinsEn.pinCallouts?.every((p) => !/\b\d+\s*Mins?\b/i.test(p.timeOrDistance))).toBe(true);
    expect(emptyPinsEn.featureItems?.join(" ")).not.toMatch(/24\/7 security/i);
  });

  it("preserves user-edited flyer copy & heals stale asset IDs when preserveUserEdited is true, and retains styling on refresh", () => {
    const initial = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });

    const userEdited: FlyerConfig = {
      ...initial,
      layoutId: "aerial-pin-callouts",
      format: "1:1",
      themePack: "emerald-champagne",
      textScale: "bold",
      customPaperColor: "#18181B",
      customBlockColor: "#11423B",
      customAccentColor: "#5FA827",
      primaryAssetId: "deleted_hero_asset",
      secondaryAssetIds: ["deleted_sec_1", "asset_kitchen"],
      headlineText: "Custom Handcrafted Poster Headline",
      priceText: "Rp 5,9 M Cash Keras",
      ctaText: "Hubungi Konsultan",
      showBrandFooter: false,
      showWhatsappQr: true,
      fitMode: "frosted-contain",
      focalPoint: { x: 0.35, y: 0.4 },
      provenance: "user-edited",
    };

    // Preserve user-edited copy while healing stale asset IDs
    const preserved = buildFlyerConfig({
      propertySpec: createDefaultPropertySpec({
        ...SAMPLE_SPEC_ID,
        title: "New Spec Title That Should Not Overwrite User Copy",
      }),
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "flash-promo",
      existingFlyer: userEdited,
      preserveUserEdited: true,
    });

    expect(preserved.provenance).toBe("user-edited");
    expect(preserved.headlineText).toBe("Custom Handcrafted Poster Headline");
    expect(preserved.priceText).toBe("Rp 5,9 M Cash Keras");
    expect(preserved.ctaText).toBe("Hubungi Konsultan");
    expect(preserved.layoutId).toBe("aerial-pin-callouts");
    expect(preserved.format).toBe("1:1");
    expect(preserved.textScale).toBe("bold");
    expect(preserved.primaryAssetId).toBe("asset_facade");
    expect(preserved.focalPoint).toEqual({ x: 0.5, y: 0.46 }); // reset from deleted hero's focalPoint
    expect(preserved.secondaryAssetIds).toEqual(["asset_kitchen"]);
    expect(preserved.showWhatsappQr).toBe(true);

    // Non-preserved refresh retains layout/format/theme/custom colors/flags while refreshing localized copy
    const refreshed = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "flash-promo",
      existingFlyer: userEdited,
      preserveUserEdited: false,
    });

    expect(refreshed.provenance).toBe("intake");
    expect(refreshed.layoutId).toBe("aerial-pin-callouts");
    expect(refreshed.format).toBe("1:1");
    expect(refreshed.themePack).toBe("emerald-champagne");
    expect(refreshed.textScale).toBe("bold");
    expect(refreshed.customPaperColor).toBe("#18181B");
    expect(refreshed.customBlockColor).toBe("#11423B");
    expect(refreshed.customAccentColor).toBe("#5FA827");
    expect(refreshed.showBrandFooter).toBe(false);
    expect(refreshed.showWhatsappQr).toBe(true);
    expect(refreshed.fitMode).toBe("frosted-contain");
    expect(refreshed.focalPoint).toEqual({ x: 0.5, y: 0.46 }); // reset when primaryAssetId healed to new asset
    expect(refreshed.ctaText).toBe("Book Private Viewing");
    expect(refreshed.priceText).toBe("$445,000");

    // When primaryAssetId remains valid, custom focalPoint & compact textScale ARE preserved on locale switch
    const keptHero = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_EN,
      assets: SAMPLE_ASSETS,
      locale: "en-US",
      lookId: "flash-promo",
      existingFlyer: { ...userEdited, primaryAssetId: "asset_facade", textScale: "compact" },
      preserveUserEdited: false,
    });
    expect(keptHero.focalPoint).toEqual({ x: 0.35, y: 0.4 });
    expect(keptHero.textScale).toBe("compact");
  });

  it("invalidates only exportStale with 'flyer_changed' on flyerConfig edits without touching voiceStale or timelineStale", () => {
    const initialFlyer = buildFlyerConfig({
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      locale: "id-ID",
      lookId: "luxury-editorial",
    });

    const base = createDefaultProjectState({
      projectKind: "flyer",
      propertySpec: SAMPLE_SPEC_ID,
      assets: SAMPLE_ASSETS,
      flyerConfig: initialFlyer,
    });

    expect(computeInvalidation(base, structuredClone(base))).toEqual({
      voiceStale: false,
      timelineStale: false,
      exportStale: false,
      reasons: [],
    });

    const edited = structuredClone(base);
    edited.flyerConfig!.headlineText = "Updated Poster Headline";
    edited.flyerConfig!.layoutId = "glass-feature-sidebar";
    edited.flyerConfig!.provenance = "user-edited";

    const flags = computeInvalidation(base, edited);
    expect(flags.voiceStale).toBe(false);
    expect(flags.timelineStale).toBe(false);
    expect(flags.exportStale).toBe(true);
    expect(flags.reasons).toContain("flyer_changed");
  });

  it("hydrates valid flyerConfig on createDemoVillaProject in both id-ID and en-US", () => {
    for (const locale of ["id-ID", "en-US"] as const) {
      const demo = createDemoVillaProject(locale);
      expect(() => ProjectStateSchema.parse(demo)).not.toThrow();
      expect(demo.flyerConfig).toBeDefined();
      expect(demo.flyerConfig?.layoutId).toBe("arch-edge-pills");
      expect(demo.flyerConfig?.themePack).toBe("editorial-ivory");
      expect(demo.flyerConfig?.primaryAssetId).toBe("demo-asset-facade");
      expect(demo.flyerConfig?.secondaryAssetIds?.length).toBe(4);
      expect(demo.flyerConfig?.pinCallouts?.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("localizes default English property types in blank id-ID flyers and keeps location fallback concise", () => {
    expect(localizePropertyType("House", "id-ID")).toBe("Rumah");
    expect(localizePropertyType("apartment", "id-ID")).toBe("Apartemen");
    expect(localizePropertyType("Villa", "id-ID")).toBe("Villa");
    expect(localizePropertyType("Townhouse", "id-ID")).toBe("Townhouse");
    expect(localizePropertyType("land", "id-ID")).toBe("Tanah");
    expect(localizePropertyType("shophouse", "id-ID")).toBe("Ruko");
    expect(localizePropertyType("shop", "id-ID")).toBe("Ruko");
    expect(localizePropertyType("office", "id-ID")).toBe("Kantor");
    expect(localizePropertyType("warehouse", "id-ID")).toBe("Gudang");
    expect(localizePropertyType("property", "id-ID")).toBe("Properti");
    expect(localizePropertyType("Kost Eksklusif", "id-ID")).toBe("Kost Eksklusif");
    expect(localizePropertyType("Rumah Minimalis", "id-ID")).toBe("Rumah Minimalis");
    expect(localizePropertyType(undefined, "id-ID")).toBe("Hunian");
    expect(localizePropertyType("", "en-US")).toBe("Residence");
    expect(localizePropertyType("House", "en-US")).toBe("House");

    const blankSpec = createDefaultPropertySpec();
    const blankId = buildFlyerConfig({
      propertySpec: blankSpec,
      assets: [],
      locale: "id-ID",
      lookId: "luxury-editorial",
    });

    expect(() => FlyerConfigSchema.parse(blankId)).not.toThrow();
    expect(blankId.kickerText).toBe("Rumah Eksklusif");
    expect(blankId.headlineText).toBe("Rumah Siap Huni");
    expect(blankId.specPairs).toEqual([{ label: "Tipe", value: "Rumah" }]);
    expect(blankId.pinCallouts?.some((p) => p.label === "Tipe Rumah")).toBe(true);
    expect(blankId.featureItems?.[1]).toBe("Lokasi saat survei");
    expect((blankId.featureItems?.[1] ?? "").length).toBeLessThanOrEqual(24);

    const allIdText = [
      blankId.kickerText,
      blankId.headlineText,
      blankId.subheadlineText,
      blankId.priceText,
      blankId.badgeText,
      blankId.ctaText,
      ...(blankId.specPairs ?? []).flatMap((p) => [p.label, p.value]),
      ...(blankId.featureItems ?? []),
      ...(blankId.pinCallouts ?? []).flatMap((p) => [p.label, p.timeOrDistance]),
    ].join(" | ");
    expect(allIdText).toContain("Rumah");
    expect(allIdText).not.toMatch(/\bHouse\b/i);

    const blankEn = buildFlyerConfig({
      propertySpec: blankSpec,
      assets: [],
      locale: "en-US",
      lookId: "luxury-editorial",
    });
    expect(blankEn.headlineText).toBe("Turnkey House");
    expect(blankEn.featureItems?.[1]).toBe("Location on request");
    expect((blankEn.featureItems?.[1] ?? "").length).toBeLessThanOrEqual(24);

    // Custom Indonesian property types remain verbatim
    const customId = buildFlyerConfig({
      propertySpec: createDefaultPropertySpec({ propertyType: "Kost Eksklusif" }),
      assets: [],
      locale: "id-ID",
      lookId: "clean-modern",
    });
    expect(customId.headlineText).toBe("Kost Eksklusif Siap Huni");
    expect(customId.pinCallouts?.some((p) => p.label === "Tipe Kost Eksklusif")).toBe(true);
  });
});
