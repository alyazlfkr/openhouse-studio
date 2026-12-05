import {
  buildCarouselDeck,
  buildFlyerConfig,
  buildProceduralCreativePlan,
  buildTimelinePlan,
  directSceneDesign,
} from "@revs/core-engine";
import {
  createDefaultBrandKit,
  createDefaultProjectState,
  type LocaleId,
  type MediaAsset,
  type ProjectState,
  type PropertySpec,
  type SafeZoneMap,
} from "@revs/shared-types";
import { getBgmTrackById } from "../bgm/catalog.ts";

function makeSafeZones(
  calmBand: "top" | "upper" | "center" | "lower",
  tone: "light" | "dark" = "light",
): SafeZoneMap {
  return {
    top: {
      busyness: calmBand === "top" ? 0.12 : 0.28,
      luminance: 0.72,
      recommendedTextTone: tone,
    },
    upper: {
      busyness: calmBand === "upper" ? 0.14 : 0.34,
      luminance: 0.74,
      recommendedTextTone: tone,
    },
    center: {
      busyness: calmBand === "center" ? 0.22 : 0.56,
      luminance: 0.68,
      recommendedTextTone: tone,
    },
    lower: {
      busyness: calmBand === "lower" ? 0.15 : 0.42,
      luminance: 0.64,
      recommendedTextTone: tone,
    },
  };
}

export const DEMO_VILLA_ASSETS: MediaAsset[] = [
  {
    id: "demo-asset-facade",
    fileName: "01-villa-lumina-facade.jpg",
    previewUrl: "./demo/01-villa-lumina-facade.jpg",
    kind: "photo",
    sha256: "demo-sha-facade-001",
    width: 1080,
    height: 1920,
    durationMs: 6000,
    rotationDeg: 0,
    inferredCategory: "facade",
    analysis: {
      sharpnessScore: 94,
      exposureScore: 93,
      stabilityScore: 96,
      aestheticScore: 93,
      colorTemperature: "warm",
      dominantHex: "#8BC2E8",
      motionKind: "photo-motion",
      dHashHex: "0f3c5a99e1b24478",
      safeZones: makeSafeZones("top", "light"),
      bestWindowStartMs: 0,
      bestWindowEndMs: 6000,
      focalPoint: { x: 0.5, y: 0.46 },
    },
  },
  {
    id: "demo-asset-pool",
    fileName: "02-villa-lumina-pool.jpg",
    previewUrl: "./demo/02-villa-lumina-pool.jpg",
    kind: "photo",
    sha256: "demo-sha-pool-002",
    width: 1080,
    height: 1920,
    durationMs: 6000,
    rotationDeg: 0,
    inferredCategory: "pool",
    analysis: {
      sharpnessScore: 92,
      exposureScore: 92,
      stabilityScore: 95,
      aestheticScore: 91,
      colorTemperature: "cool",
      dominantHex: "#22D3EE",
      motionKind: "photo-motion",
      dHashHex: "f0c3a5661e4dbb87",
      safeZones: makeSafeZones("lower", "light"),
      bestWindowStartMs: 0,
      bestWindowEndMs: 6000,
      focalPoint: { x: 0.48, y: 0.54 },
    },
  },
  {
    id: "demo-asset-living",
    fileName: "03-villa-lumina-living.jpg",
    previewUrl: "./demo/03-villa-lumina-living.jpg",
    kind: "photo",
    sha256: "demo-sha-living-003",
    width: 1080,
    height: 1920,
    durationMs: 6000,
    rotationDeg: 0,
    inferredCategory: "living",
    analysis: {
      sharpnessScore: 91,
      exposureScore: 90,
      stabilityScore: 95,
      aestheticScore: 90,
      colorTemperature: "warm",
      dominantHex: "#EAE1D2",
      motionKind: "photo-motion",
      dHashHex: "33cc55aa9966ff00",
      safeZones: makeSafeZones("upper", "light"),
      bestWindowStartMs: 0,
      bestWindowEndMs: 6000,
      focalPoint: { x: 0.5, y: 0.45 },
    },
  },
  {
    id: "demo-asset-kitchen",
    fileName: "04-villa-lumina-kitchen.jpg",
    previewUrl: "./demo/04-villa-lumina-kitchen.jpg",
    kind: "photo",
    sha256: "demo-sha-kitchen-004",
    width: 1080,
    height: 1920,
    durationMs: 6000,
    rotationDeg: 0,
    inferredCategory: "kitchen",
    analysis: {
      sharpnessScore: 90,
      exposureScore: 91,
      stabilityScore: 94,
      aestheticScore: 89,
      colorTemperature: "neutral",
      dominantHex: "#F1EFEA",
      motionKind: "photo-motion",
      dHashHex: "aa00ff55cc3311ee",
      safeZones: makeSafeZones("lower", "light"),
      bestWindowStartMs: 0,
      bestWindowEndMs: 6000,
      focalPoint: { x: 0.5, y: 0.52 },
    },
  },
  {
    id: "demo-asset-bedroom",
    fileName: "05-villa-lumina-bedroom.jpg",
    previewUrl: "./demo/05-villa-lumina-bedroom.jpg",
    kind: "photo",
    sha256: "demo-sha-bedroom-005",
    width: 1080,
    height: 1920,
    durationMs: 6000,
    rotationDeg: 0,
    inferredCategory: "bedroom",
    analysis: {
      sharpnessScore: 90,
      exposureScore: 90,
      stabilityScore: 94,
      aestheticScore: 90,
      colorTemperature: "warm",
      dominantHex: "#E3D6C3",
      motionKind: "photo-motion",
      dHashHex: "55aa00ff33cc8822",
      safeZones: makeSafeZones("upper", "light"),
      bestWindowStartMs: 0,
      bestWindowEndMs: 6000,
      focalPoint: { x: 0.5, y: 0.48 },
    },
  },
];

export const DEMO_VILLA_RAW_WA_TEXT: Record<LocaleId, string> = {
  "id-ID": `Villa Lumina — Ubud Green Ridge
Lokasi: Ubud, Bali
Harga: Rp 6,8 Miliar
LT 420 m2 / LB 310 m2
4 KT | 4 KM | Carport 2 Mobil
Sertifikat: SHM + SLF Lengkap
Keunggulan:
- Infinity Pool 14m menghadap lembah hijau
- Ruang keluarga double-height dengan kayu jati solid
- Dapur pulau marmer Italia & smart home system
- 7 menit ke Sentra Ubud & 12 menit ke Monkey Forest
Promo: Free Biaya AJB & Furnished Interior Paket Premium
Agent: Raka Mahendra
WA: +62 812-3456-7890`,
  "en-US": `Villa Lumina — Ubud Green Ridge
Location: Ubud, Bali
Price: $445,000
3,340 sqft | 4 Beds | 4 Baths | 2 Car Garage
Title: Freehold (SHM)
Highlights:
- 14m infinity lap pool overlooking lush valley ridge
- Double-height teak & glass living pavilion
- Sculptural marble chef island & smart lighting
- 7 min to Ubud Center & 12 min to Campuhan Ridge Walk
Promo: Closing Legal Fee Included & Full Designer Furnishings
Agent: Raka Mahendra
WhatsApp: +62 812-3456-7890`,
};

export const DEMO_VILLA_SPEC: Record<LocaleId, PropertySpec> = {
  "id-ID": {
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
    rawSourceText: DEMO_VILLA_RAW_WA_TEXT["id-ID"],
  },
  "en-US": {
    title: "Villa Lumina — Ubud Green Ridge",
    propertyType: "Villa",
    listingMode: "sale",
    location: "Ubud, Bali",
    priceDisplay: "$445,000",
    priceNumeric: 445_000,
    installmentDisplay: "$2,650/mo est.",
    landAreaSqm: 420,
    buildingAreaSqm: 310,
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
    promoText: "Closing Legal Fee + Designer Furnishings Included",
    agentName: "Raka Mahendra",
    agentPhoneWhatsapp: "+62 812-3456-7890",
    rawSourceText: DEMO_VILLA_RAW_WA_TEXT["en-US"],
  },
};

export function createDemoVillaProject(locale: LocaleId = "id-ID"): ProjectState {
  const brandKit = createDefaultBrandKit({
    id: "brand-atelier-lumina",
    name: "Lumina Realty Atelier",
    agencyName: "Lumina Realty Atelier",
    primaryColor: "#141821",
    accentColor: "#C88A65",
    surfaceStyle: "glass-dark",
    headingFont: "Cormorant Variable",
    bodyFont: "Plus Jakarta Sans Variable",
    agentName: "Raka Mahendra",
    agentRole: locale === "id-ID" ? "Konsultan Properti Senior" : "Senior Property Advisor",
    agentWhatsapp: "+62 812-3456-7890",
    showWhatsappQr: false,
    watermarkPosition: "top-left",
  });

  const spec = {
    ...DEMO_VILLA_SPEC[locale],
    highlights: [...DEMO_VILLA_SPEC[locale].highlights],
    facilities: [...DEMO_VILLA_SPEC[locale].facilities],
    accessPoints: DEMO_VILLA_SPEC[locale].accessPoints.map((ap) => ({ ...ap })),
  };

  const assets = DEMO_VILLA_ASSETS.map((asset) => ({
    ...asset,
    analysis: asset.analysis
      ? {
          ...asset.analysis,
          focalPoint: { ...asset.analysis.focalPoint },
          safeZones: {
            top: { ...asset.analysis.safeZones.top },
            upper: { ...asset.analysis.safeZones.upper },
            center: { ...asset.analysis.safeZones.center },
            lower: { ...asset.analysis.safeZones.lower },
          },
        }
      : undefined,
  }));

  const archetype = "architectural-luxury" as const;
  const lookId = "luxury-editorial" as const;
  const bgmTrack = getBgmTrackById("luxury-calm-01");

  const creative = buildProceduralCreativePlan({
    spec,
    assets,
    locale,
    archetype,
    lookId,
    brandKit,
  });

  const directedScenes = directSceneDesign(creative.scenes, assets, brandKit, lookId);
  const timeline = buildTimelinePlan({
    scenes: directedScenes,
    assets,
    archetype,
    beatSyncEnabled: true,
    bgmTrack,
  });

  const carouselDeck = buildCarouselDeck({
    propertySpec: spec,
    assets,
    locale,
    lookId,
  });

  const flyerConfig = buildFlyerConfig({
    propertySpec: spec,
    assets,
    locale,
    lookId,
  });

  return createDefaultProjectState({
    id: "demo-villa-lumina",
    name: spec.title,
    locale,
    archetype,
    lookId,
    captionSize: "medium",
    safeZonePlatform: "instagram-reels",
    beatSyncEnabled: true,
    bgmTrackId: bgmTrack.id,
    bgmVolume: 0.24,
    enableAbHooks: true,
    activeHookId: "C",
    propertySpec: spec,
    brandKit,
    assets,
    scenes: directedScenes,
    hookVariants: creative.hookVariants,
    shots: timeline.shots,
    captionCues: timeline.captionCues,
    carouselDeck,
    flyerConfig,
    socialCaptionText: creative.socialCaptionText,
    hashtags: creative.hashtags,
    voiceConfig: {
      provider: "gemini",
      model: "gemini-3.8-flash-tts",
      voiceName: locale === "id-ID" ? "Aoede" : "Zephyr",
      stylePrompt: creative.voiceStylePrompt,
      speakingPace: "standard",
    },
    revision: 1,
  });
}
