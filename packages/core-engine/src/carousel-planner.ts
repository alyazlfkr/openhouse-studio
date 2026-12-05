import type {
  AccessPoint,
  CarouselDeckConfig,
  CarouselSlide,
  CarouselSlideRole,
  CarouselThemePack,
  LocaleId,
  LookId,
  MediaAsset,
  PropertySpec,
  RoomCategory,
  Scene,
  SceneBeatRole,
  SpecPair,
} from "@revs/shared-types";
import { getLocalePack } from "./locale-packs/index.ts";
import { localizePropertyType } from "./flyer-planner.ts";

export interface BuildCarouselDeckInput {
  propertySpec: PropertySpec;
  assets: MediaAsset[];
  locale: LocaleId;
  lookId?: LookId;
  existingDeck?: CarouselDeckConfig;
  preserveUserEdited?: boolean;
}

const DEFAULT_DECK_SETTINGS: Omit<CarouselDeckConfig, "slides"> = {
  enabled: true,
  previewFormat: "4:5",
  themePack: "editorial-ivory",
  textScale: "standard",
  showBrandFooterBar: true,
  seamlessSplitPair: true,
  showSlideCounter: true,
  showSwipeHint: true,
};

function resolveDefaultThemePack(lookId?: LookId): CarouselThemePack {
  switch (lookId) {
    case "flash-promo":
      return "bold-colorblock";
    case "clean-modern":
      return "atmospheric-luxe";
    case "luxury-editorial":
    default:
      return "editorial-ivory";
  }
}

const POLAROID_CATEGORY_PRIORITY: readonly RoomCategory[] = [
  "kitchen",
  "living",
  "bedroom",
  "pool",
  "outdoor",
  "bathroom",
  "facility",
  "facade",
  "other",
  "floorplan",
];

function pickSecondaryAssetIds(
  assets: MediaAsset[],
  primaryAsset?: MediaAsset,
  maxCount: number = 4,
): string[] | undefined {
  if (assets.length === 0) return undefined;

  const picked: string[] = [];
  const seen = new Set<string>();
  const addId = (id: string | undefined) => {
    if (!id || seen.has(id) || picked.length >= maxCount) return;
    seen.add(id);
    picked.push(id);
  };

  if (primaryAsset && primaryAsset.inferredCategory !== "floorplan") {
    addId(primaryAsset.id);
  }

  const nonFloorplan = [...assets]
    .filter((asset) => asset.inferredCategory !== "floorplan")
    .sort((a, b) => {
      const catA = POLAROID_CATEGORY_PRIORITY.indexOf(a.inferredCategory);
      const catB = POLAROID_CATEGORY_PRIORITY.indexOf(b.inferredCategory);
      const scoreA = (a.analysis?.aestheticScore ?? 65) - (catA >= 0 ? catA * 2 : 20);
      const scoreB = (b.analysis?.aestheticScore ?? 65) - (catB >= 0 ? catB * 2 : 20);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.id.localeCompare(b.id);
    });

  // First pass: prefer distinct room categories for rich gallery variety
  const usedCategories = new Set<RoomCategory>(
    primaryAsset && primaryAsset.inferredCategory !== "floorplan"
      ? [primaryAsset.inferredCategory]
      : [],
  );
  for (const asset of nonFloorplan) {
    if (picked.length >= maxCount) break;
    if (!usedCategories.has(asset.inferredCategory)) {
      usedCategories.add(asset.inferredCategory);
      addId(asset.id);
    }
  }

  // Second pass: backfill remaining non-floorplan assets
  for (const asset of nonFloorplan) {
    if (picked.length >= maxCount) break;
    addId(asset.id);
  }

  // Final pass: if project only has floorplans left, fill up to maxCount
  for (const asset of assets) {
    if (picked.length >= maxCount) break;
    addId(asset.id);
  }

  return picked.length > 0 ? picked : undefined;
}

const ROLE_TO_SCENE_BEAT_ROLE: Record<CarouselSlideRole, SceneBeatRole> = {
  "hook-cover": "hook",
  "hero-space": "hero-space",
  "spec-card": "specs",
  "signature-room": "hero-space",
  "location-access": "location-lifestyle",
  "floorplan-kpr": "promo-proof",
  "cta-card": "cta-end-card",
};

const KPR_DOWN_PAYMENT_RATE = 0.15;
const KPR_ANNUAL_INTEREST_RATE = 0.065;
const KPR_TERM_YEARS = 15;

function normalizeCompareKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isNearDuplicate(candidate: string, existing: readonly string[]): boolean {
  const candKey = normalizeCompareKey(candidate);
  if (!candKey) return true;
  for (const prev of existing) {
    const prevKey = normalizeCompareKey(prev);
    if (!prevKey) continue;
    if (candKey === prevKey) return true;
    if (candKey.length >= 6 && prevKey.includes(candKey)) return true;
    if (prevKey.length >= 6 && candKey.includes(prevKey)) return true;
  }
  return false;
}

function formatGroupedInteger(value: number, separator: "." | ","): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

function formatOneDecimalId(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

/**
 * Estimates a realistic monthly mortgage / KPR payment using standard amortization:
 * 15% down payment (85% LTV), 6.5% p.a. fixed interest, 15-year (180-month) tenor.
 */
function computeMonthlyInstallmentEstimate(
  priceNumeric: number | undefined,
  locale: LocaleId,
): string | undefined {
  if (priceNumeric === undefined || !Number.isFinite(priceNumeric) || priceNumeric <= 0) {
    return undefined;
  }

  const principal = priceNumeric * (1 - KPR_DOWN_PAYMENT_RATE);
  const monthlyRate = KPR_ANNUAL_INTEREST_RATE / 12;
  const totalMonths = KPR_TERM_YEARS * 12;
  const compound = Math.pow(1 + monthlyRate, totalMonths);
  const monthlyPayment = principal * ((monthlyRate * compound) / (compound - 1));

  if (!Number.isFinite(monthlyPayment) || monthlyPayment <= 0) {
    return undefined;
  }

  if (locale === "id-ID") {
    let amountLabel: string;
    if (monthlyPayment >= 1_000_000_000) {
      amountLabel = `Rp ${formatOneDecimalId(monthlyPayment / 1_000_000_000)} M`;
    } else if (monthlyPayment >= 1_000_000) {
      amountLabel = `Rp ${formatOneDecimalId(monthlyPayment / 1_000_000)} Juta`;
    } else {
      amountLabel = `Rp ${formatGroupedInteger(monthlyPayment, ".")}`;
    }
    return `Estimasi KPR ${amountLabel}/bln (DP 15%, 15 thn)`;
  }

  return `Est. $${formatGroupedInteger(monthlyPayment, ",")}/mo (15% down, 15 yr)`;
}

function formatAccessPointLine(ap: AccessPoint, locale: LocaleId): string {
  const label = ap.label.trim();
  const isId = locale === "id-ID";
  if (ap.minutes !== undefined) {
    return isId ? `${ap.minutes} Menit ke ${label}` : `${ap.minutes} min to ${label}`;
  }
  if (ap.distanceKm !== undefined) {
    return isId ? `${ap.distanceKm} km ke ${label}` : `${ap.distanceKm} km to ${label}`;
  }
  return isId ? `Dekat ${label}` : `Near ${label}`;
}

function buildCarouselSpecPairs(spec: PropertySpec, locale: LocaleId): SpecPair[] {
  const isId = locale === "id-ID";
  const pairs: SpecPair[] = [];

  if (isId) {
    if (spec.landAreaSqm !== undefined) {
      pairs.push({ label: "LT", value: `${spec.landAreaSqm} m²` });
    }
    if (spec.buildingAreaSqm !== undefined) {
      pairs.push({ label: "LB", value: `${spec.buildingAreaSqm} m²` });
    }
    if (
      spec.landAreaSqm === undefined &&
      spec.buildingAreaSqm === undefined &&
      spec.areaSqft !== undefined
    ) {
      pairs.push({ label: "Luas", value: `${formatGroupedInteger(spec.areaSqft, ",")} sqft` });
    }
  } else {
    if (spec.areaSqft !== undefined) {
      pairs.push({ label: "Area", value: `${formatGroupedInteger(spec.areaSqft, ",")} sqft` });
    } else {
      if (spec.landAreaSqm !== undefined) {
        pairs.push({ label: "LT", value: `${spec.landAreaSqm} m²` });
      }
      if (spec.buildingAreaSqm !== undefined) {
        pairs.push({ label: "LB", value: `${spec.buildingAreaSqm} m²` });
      }
    }
  }

  if (spec.bedrooms !== undefined) {
    pairs.push({ label: isId ? "KT" : "Beds", value: `${spec.bedrooms}` });
  }
  if (spec.bathrooms !== undefined) {
    pairs.push({ label: isId ? "KM" : "Baths", value: `${spec.bathrooms}` });
  }
  if (spec.carports !== undefined) {
    pairs.push({ label: isId ? "Carport" : "Garage", value: `${spec.carports}` });
  }
  if (spec.certificate?.trim()) {
    pairs.push({ label: isId ? "Legalitas" : "Title", value: spec.certificate.trim() });
  }

  if (pairs.length === 0) {
    pairs.push({
      label: isId ? "Tipe" : "Type",
      value: localizePropertyType(spec.propertyType, locale),
    });
    if (spec.location.trim()) {
      pairs.push({ label: isId ? "Lokasi" : "Location", value: spec.location.trim() });
    }
  }

  return pairs;
}

function buildHookCoverSpecPairs(
  spec: PropertySpec,
  locale: LocaleId,
  formattedPriceFallback?: string,
): SpecPair[] {
  const isId = locale === "id-ID";
  const locationVal = spec.location.trim() || (isId ? "Saat Survei" : "On Request");

  let secondPair: SpecPair;
  if (spec.bedrooms !== undefined && spec.bathrooms !== undefined) {
    secondPair = {
      label: isId ? "KAMAR" : "ROOMS",
      value: isId
        ? `${spec.bedrooms} KT · ${spec.bathrooms} KM`
        : `${spec.bedrooms} BD · ${spec.bathrooms} BA`,
    };
  } else if (spec.bedrooms !== undefined) {
    secondPair = {
      label: isId ? "KAMAR" : "ROOMS",
      value: isId
        ? `${spec.bedrooms} Kamar Tidur`
        : spec.bedrooms === 1
          ? "1 Bedroom"
          : `${spec.bedrooms} Bedrooms`,
    };
  } else if (spec.bathrooms !== undefined) {
    secondPair = {
      label: isId ? "KAMAR" : "ROOMS",
      value: isId
        ? `${spec.bathrooms} Kamar Mandi`
        : spec.bathrooms === 1
          ? "1 Bathroom"
          : `${spec.bathrooms} Bathrooms`,
    };
  } else {
    secondPair = {
      label: isId ? "TIPE" : "TYPE",
      value: localizePropertyType(spec.propertyType, locale),
    };
  }

  let sizeLabel = isId ? "LUAS" : "AREA";
  let sizeVal = "";
  if (isId) {
    if (spec.landAreaSqm !== undefined && spec.buildingAreaSqm !== undefined) {
      sizeVal = `${spec.landAreaSqm}/${spec.buildingAreaSqm} m²`;
    } else if (spec.buildingAreaSqm !== undefined) {
      sizeVal = `LB ${spec.buildingAreaSqm} m²`;
    } else if (spec.landAreaSqm !== undefined) {
      sizeVal = `LT ${spec.landAreaSqm} m²`;
    } else if (spec.areaSqft !== undefined) {
      sizeVal = `${formatGroupedInteger(spec.areaSqft, ",")} sqft`;
    }
  } else {
    if (spec.areaSqft !== undefined) {
      sizeVal = `${formatGroupedInteger(spec.areaSqft, ",")} sqft`;
    } else if (spec.buildingAreaSqm !== undefined) {
      sizeVal = `${spec.buildingAreaSqm} m²`;
    } else if (spec.landAreaSqm !== undefined) {
      sizeVal = `${spec.landAreaSqm} m²`;
    }
  }

  if (!sizeVal) {
    sizeLabel = isId ? "HARGA" : "PRICE";
    sizeVal =
      spec.priceDisplay.trim() ||
      formattedPriceFallback ||
      spec.certificate?.trim() ||
      (isId ? "Hubungi Kami" : "Inquire");
  }

  return [
    { label: isId ? "LOKASI" : "LOCATION", value: locationVal },
    secondPair,
    { label: sizeLabel, value: sizeVal },
  ];
}

function pickBestAsset(
  assets: MediaAsset[],
  preferredCategories: readonly RoomCategory[],
  usageCount: Map<string, number>,
  options?: {
    avoidAssetId?: string;
    softAvoidAssetId?: string;
    preferHero?: boolean;
  },
): MediaAsset | undefined {
  if (assets.length === 0) return undefined;

  const preferHero = options?.preferHero ?? false;
  const allowFloorplan = preferredCategories.includes("floorplan");

  const ranked = [...assets].sort((a, b) => {
    const scoreOf = (asset: MediaAsset): number => {
      let score = asset.analysis?.aestheticScore ?? 65;

      const catIdx = preferredCategories.indexOf(asset.inferredCategory);
      if (catIdx >= 0) {
        score += 36 - catIdx * 6;
      }

      if (!allowFloorplan && asset.inferredCategory === "floorplan") {
        score -= 60;
      }

      if (asset.analysis?.motionKind === "shaky") {
        score -= 20;
      }

      if (options?.avoidAssetId && asset.id === options.avoidAssetId) {
        score -= 95;
      }
      if (options?.softAvoidAssetId && asset.id === options.softAvoidAssetId) {
        score -= 22;
      }

      if (!preferHero) {
        score -= (usageCount.get(asset.id) ?? 0) * 30;
      }

      return score;
    };

    const diff = scoreOf(b) - scoreOf(a);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });

  return ranked[0];
}

function recordAssetUse(usageCount: Map<string, number>, asset?: MediaAsset): void {
  if (!asset) return;
  usageCount.set(asset.id, (usageCount.get(asset.id) ?? 0) + 1);
}

function cloneFocalPoint(asset?: MediaAsset): { x: number; y: number } | undefined {
  if (!asset?.analysis?.focalPoint) return undefined;
  return {
    x: asset.analysis.focalPoint.x,
    y: asset.analysis.focalPoint.y,
  };
}

function cloneCarouselSlide(slide: CarouselSlide): CarouselSlide {
  return {
    ...slide,
    secondaryAssetIds: slide.secondaryAssetIds ? [...slide.secondaryAssetIds] : undefined,
    specPairs: slide.specPairs ? slide.specPairs.map((pair) => ({ ...pair })) : undefined,
    listItems: slide.listItems ? [...slide.listItems] : undefined,
    focalPoint: slide.focalPoint ? { ...slide.focalPoint } : undefined,
  };
}

/**
 * Generates a buyer-psychology 6-7 slide Instagram/TikTok/PDF property carousel deck
 * tailored for `id-ID` or `en-US`, avoiding redundant facts across adjacent slides and
 * preserving user-edited slides when requested.
 */
export function buildCarouselDeck(input: BuildCarouselDeckInput): CarouselDeckConfig {
  const { propertySpec, assets, locale, lookId, existingDeck, preserveUserEdited } = input;
  const isId = locale === "id-ID";
  const pack = getLocalePack(locale);
  const defaultThemePack = resolveDefaultThemePack(lookId);

  const propertyType = localizePropertyType(propertySpec.propertyType, locale);
  const location = propertySpec.location.trim();
  const title = propertySpec.title.trim();
  const priceDisplay = propertySpec.priceDisplay.trim();
  const installmentDisplay = propertySpec.installmentDisplay?.trim();
  const promoText = propertySpec.promoText?.trim();
  const certificate = propertySpec.certificate?.trim();
  const agentName = propertySpec.agentName?.trim();
  const agentPhone = propertySpec.agentPhoneWhatsapp?.trim();

  const cleanHighlights = propertySpec.highlights.map((h) => h.trim()).filter(Boolean);
  const cleanFacilities = propertySpec.facilities.map((f) => f.trim()).filter(Boolean);
  const cleanAccessPoints = propertySpec.accessPoints.filter((ap) => ap.label.trim().length > 0);

  const usageCount = new Map<string, number>();
  const generatedSlides: CarouselSlide[] = [];

  // Slide 1: hook-cover
  const coverAsset = pickBestAsset(assets, ["facade", "pool", "living"], usageCount, {
    preferHero: true,
  });
  recordAssetUse(usageCount, coverAsset);
  const formattedNumericPrice =
    propertySpec.priceNumeric && propertySpec.priceNumeric > 0
      ? pack.formatPrice(propertySpec.priceNumeric)
      : undefined;
  generatedSlides.push({
    id: "cslide_1",
    index: 0,
    role: "hook-cover",
    slideLayout: "hero-editorial-band",
    assetId: coverAsset?.id,
    kickerText: location || (isId ? `${propertyType} Eksklusif` : `Exclusive ${propertyType}`),
    headlineText:
      title || (isId ? `${propertyType} Siap Huni` : `Turnkey ${propertyType}`),
    badgeText: priceDisplay || undefined,
    specPairs: buildHookCoverSpecPairs(propertySpec, locale, formattedNumericPrice),
    blockType: "hook-split",
    textZone: "lower",
    focalPoint: cloneFocalPoint(coverAsset),
    provenance: "intake",
  });

  // Slide 2: hero-space
  const heroSpaceAsset = pickBestAsset(assets, ["pool", "living", "outdoor"], usageCount, {
    avoidAssetId: coverAsset?.id,
  });
  recordAssetUse(usageCount, heroSpaceAsset);
  const heroHeadline =
    cleanHighlights[0] ||
    (isId ? "Tata Ruang Terbuka & Cahaya Alami" : "Open Living & Natural Daylight");
  const heroSubheadline =
    cleanHighlights[1] && !isNearDuplicate(cleanHighlights[1], [heroHeadline])
      ? cleanHighlights[1]
      : undefined;
  generatedSlides.push({
    id: "cslide_2",
    index: 1,
    role: "hero-space",
    slideLayout: "icon-dock-showcase",
    assetId: heroSpaceAsset?.id,
    kickerText: isId ? "Ruang Utama" : "Signature Space",
    headlineText: heroHeadline,
    subheadlineText: heroSubheadline,
    blockType: "headline-stack",
    textZone: "upper",
    focalPoint: cloneFocalPoint(heroSpaceAsset),
    provenance: "intake",
  });

  // Slide 3: spec-card
  const specAsset = pickBestAsset(assets, ["living", "kitchen"], usageCount, {
    avoidAssetId: heroSpaceAsset?.id,
  });
  recordAssetUse(usageCount, specAsset);
  const specPairs = buildCarouselSpecPairs(propertySpec, locale);
  generatedSlides.push({
    id: "cslide_3",
    index: 2,
    role: "spec-card",
    slideLayout: "magazine-split-header",
    assetId: specAsset?.id,
    kickerText: isId ? "Spesifikasi Utama" : "Key Specifications",
    headlineText: isId ? "Tata Ruang & Dimensi" : "Space & Dimensions",
    specPairs,
    blockType: "spec-chips",
    textZone: "lower",
    focalPoint: cloneFocalPoint(specAsset),
    provenance: "intake",
  });

  // Slide 4: signature-room
  const signatureAsset = pickBestAsset(assets, ["kitchen", "bedroom", "pool"], usageCount, {
    avoidAssetId: specAsset?.id,
  });
  recordAssetUse(usageCount, signatureAsset);

  // Prioritize highlights not already featured on Slide 2, then facilities, then fallback highlights
  const heroAlreadyUsed = [heroHeadline, heroSubheadline].filter((v): v is string => Boolean(v));
  const prioritizedCandidates = [
    ...cleanHighlights.slice(2),
    ...cleanFacilities,
    ...cleanHighlights.slice(0, 2),
  ];
  const interiorListItems: string[] = [];
  // First pass: pick fresh facts that don't duplicate Slide 2's hero space highlights
  for (const item of prioritizedCandidates) {
    if (interiorListItems.length >= 3) break;
    if (!isNearDuplicate(item, [...heroAlreadyUsed, ...interiorListItems])) {
      interiorListItems.push(item);
    }
  }
  // Second pass: if fewer than 3 unique items, backfill deduplicated highlights/facilities
  if (interiorListItems.length < 3) {
    for (const item of [...cleanHighlights, ...cleanFacilities]) {
      if (interiorListItems.length >= 3) break;
      if (!isNearDuplicate(item, interiorListItems)) {
        interiorListItems.push(item);
      }
    }
  }
  if (interiorListItems.length === 0) {
    interiorListItems.push(
      ...(isId
        ? [
            "Pencahayaan alami & sirkulasi silang optimal",
            "Material finishing pilihan siap huni",
            "Tata ruang fungsional untuk keluarga",
          ]
        : [
            "Abundant daylight & natural cross-ventilation",
            "Curated turnkey architectural finishes",
            "Functional layout tailored for modern living",
          ]),
    );
  }

  const secondaryAssetIds = pickSecondaryAssetIds(assets, signatureAsset, 4);
  generatedSlides.push({
    id: "cslide_4",
    index: 3,
    role: "signature-room",
    slideLayout: "polaroid-amenity-grid",
    assetId: signatureAsset?.id,
    secondaryAssetIds,
    kickerText: isId ? "Detail & Fasilitas" : "Interior & Amenities",
    headlineText: isId ? "Keunggulan Interior" : "Interior Highlights",
    listItems: interiorListItems.slice(0, 3),
    blockType: "checklist",
    textZone: "lower",
    focalPoint: cloneFocalPoint(signatureAsset),
    provenance: "intake",
  });

  let lastAssetId = signatureAsset?.id;

  // Slide 5 (conditional): location-access
  if (cleanAccessPoints.length > 0 || cleanFacilities.length > 0) {
    const locationAsset = pickBestAsset(assets, ["outdoor", "bedroom", "facility"], usageCount, {
      avoidAssetId: lastAssetId,
    });
    recordAssetUse(usageCount, locationAsset);

    let locHeadline: string;
    let locSubheadline: string | undefined;
    let locListItems: string[] | undefined;

    if (cleanAccessPoints.length > 0) {
      const formattedAccess: string[] = [];
      for (const ap of cleanAccessPoints) {
        const line = formatAccessPointLine(ap, locale);
        if (!isNearDuplicate(line, formattedAccess)) {
          formattedAccess.push(line);
        }
      }
      locHeadline = formattedAccess[0];
      locSubheadline = isId
        ? "Akses strategis ke pusat aktivitas"
        : "Strategic neighborhood connectivity";
      locListItems = formattedAccess.slice(0, 3);
    } else {
      const distinctFacilities: string[] = [];
      for (const facility of cleanFacilities) {
        if (!isNearDuplicate(facility, distinctFacilities)) {
          distinctFacilities.push(facility);
        }
      }
      locHeadline =
        location || (isId ? "Kawasan & Fasilitas" : "Neighborhood & Amenities");
      locSubheadline = isId
        ? "Fasilitas pilihan di lingkungan hunian"
        : "Curated residential amenities";
      locListItems = distinctFacilities.slice(0, 3);
    }

    generatedSlides.push({
      id: `cslide_${generatedSlides.length + 1}`,
      index: generatedSlides.length,
      role: "location-access",
      slideLayout: lookId === "flash-promo" ? "color-block-inset" : "angled-bento-card",
      assetId: locationAsset?.id,
      kickerText: location || (isId ? "Lokasi & Akses" : "Location & Access"),
      headlineText: locHeadline,
      subheadlineText: locSubheadline,
      listItems: locListItems,
      blockType: "location-pin",
      textZone: "lower",
      focalPoint: cloneFocalPoint(locationAsset),
      provenance: "intake",
    });

    lastAssetId = locationAsset?.id;
  }

  // Slide 6: floorplan-kpr
  const floorplanAssets = assets
    .filter((asset) => asset.inferredCategory === "floorplan")
    .sort((a, b) => (b.analysis?.aestheticScore ?? 65) - (a.analysis?.aestheticScore ?? 65));
  const floorplanAsset = floorplanAssets[0];

  const heroCtaPreviewAsset = pickBestAsset(assets, ["facade", "pool", "living"], usageCount, {
    preferHero: true,
  });

  const kprAsset = floorplanAsset
    ? floorplanAsset
    : pickBestAsset(
        assets,
        ["outdoor", "living", "pool", "kitchen", "bedroom", "facade"],
        usageCount,
        {
          avoidAssetId: lastAssetId,
          softAvoidAssetId: assets.length >= 3 ? heroCtaPreviewAsset?.id : undefined,
        },
      );
  recordAssetUse(usageCount, kprAsset);

  const resolvedPriceHeadline =
    priceDisplay ||
    (propertySpec.priceNumeric && propertySpec.priceNumeric > 0
      ? pack.formatPrice(propertySpec.priceNumeric)
      : isId
        ? "Hubungi Untuk Harga"
        : "Inquire for Pricing");

  const computedInstallment =
    propertySpec.listingMode === "sale"
      ? computeMonthlyInstallmentEstimate(propertySpec.priceNumeric, locale)
      : undefined;
  const kprSubheadline =
    installmentDisplay ||
    computedInstallment ||
    (certificate && promoText
      ? isId
        ? `Legalitas ${certificate} Siap Transaksi`
        : `Verified ${certificate} Title`
      : undefined);

  const kprBadge = promoText || certificate || undefined;
  const kprKicker = floorplanAsset
    ? isId
      ? "Denah & Simulasi KPR"
      : "Floorplan & Financing"
    : propertySpec.listingMode === "rent"
      ? isId
        ? "Penawaran Sewa"
        : "Lease Offering"
      : isId
        ? "Harga & Simulasi KPR"
        : "Price & Financing";

  generatedSlides.push({
    id: `cslide_${generatedSlides.length + 1}`,
    index: generatedSlides.length,
    role: "floorplan-kpr",
    slideLayout: "blueprint-kpr-sheet",
    assetId: kprAsset?.id,
    kickerText: kprKicker,
    headlineText: resolvedPriceHeadline,
    subheadlineText: kprSubheadline,
    badgeText: kprBadge,
    blockType: "price-card",
    textZone: "lower",
    fitMode: floorplanAsset ? "frosted-contain" : undefined,
    focalPoint: cloneFocalPoint(kprAsset),
    provenance: "intake",
  });

  lastAssetId = kprAsset?.id;

  // Final Slide: cta-card
  const ctaAsset = pickBestAsset(assets, ["facade", "pool", "living"], usageCount, {
    avoidAssetId: assets.length >= 2 ? lastAssetId : undefined,
    preferHero: true,
  });
  recordAssetUse(usageCount, ctaAsset);

  generatedSlides.push({
    id: `cslide_${generatedSlides.length + 1}`,
    index: generatedSlides.length,
    role: "cta-card",
    slideLayout: "advisor-split-cta",
    assetId: ctaAsset?.id,
    kickerText: isId ? "Konsultasi Langsung" : "Direct Consultation",
    headlineText: isId ? "Jadwalkan Private Viewing" : "Book a Private Showing",
    subheadlineText:
      agentName ||
      title ||
      (isId
        ? "Hubungi via WhatsApp untuk jadwal kunjungan"
        : "Message via WhatsApp to schedule a tour"),
    badgeText: agentPhone || undefined,
    blockType: "agent-end-card",
    textZone: "center",
    focalPoint: cloneFocalPoint(ctaAsset),
    provenance: "intake",
  });

  // Preserve user-edited slides, extra user-added slides, existing IDs, and heal deleted assets
  const validAssetIds = new Set(assets.map((a) => a.id));
  const assetById = new Map(assets.map((a) => [a.id, a]));

  const healPreservedSlideAssets = (
    slide: CarouselSlide,
    fallbackSlide: CarouselSlide | undefined,
    slotIndex: number,
  ): CarouselSlide => {
    let nextAssetId = slide.assetId;
    let nextFocalPoint = slide.focalPoint ? { ...slide.focalPoint } : undefined;

    if (nextAssetId && !validAssetIds.has(nextAssetId)) {
      const candidateFallback =
        (fallbackSlide?.assetId && validAssetIds.has(fallbackSlide.assetId)
          ? fallbackSlide.assetId
          : undefined) ?? assets[slotIndex % Math.max(1, assets.length)]?.id;
      nextAssetId = candidateFallback;
      nextFocalPoint = cloneFocalPoint(nextAssetId ? assetById.get(nextAssetId) : undefined);
    }

    let nextSecondaryAssetIds = slide.secondaryAssetIds;
    if (nextSecondaryAssetIds !== undefined) {
      const validSecondary = Array.from(
        new Set(nextSecondaryAssetIds.filter((id) => validAssetIds.has(id))),
      );
      if (validSecondary.length > 0) {
        nextSecondaryAssetIds = validSecondary;
      } else if (nextSecondaryAssetIds.length > 0) {
        const fallbackSecondary = (fallbackSlide?.secondaryAssetIds ?? []).filter((id) =>
          validAssetIds.has(id),
        );
        const replacement =
          fallbackSecondary.length > 0
            ? fallbackSecondary
            : assets
                .map((a) => a.id)
                .filter((id) => id !== nextAssetId)
                .slice(0, Math.min(4, nextSecondaryAssetIds.length));
        nextSecondaryAssetIds = replacement.length > 0 ? replacement : undefined;
      }
    }

    return {
      ...slide,
      assetId: nextAssetId,
      ...(nextSecondaryAssetIds !== undefined
        ? { secondaryAssetIds: nextSecondaryAssetIds }
        : { secondaryAssetIds: undefined }),
      focalPoint: nextFocalPoint,
    };
  };

  let finalSlides = generatedSlides;
  if (preserveUserEdited && existingDeck) {
    const claimedExistingIndices = new Set<number>();

    // First pass: claim role matches for user-edited slides, skipping extra duplicate-role
    // slides appended beyond generatedSlides.length so user-added slides never steal an earlier slot
    const roleMatches = new Map<number, CarouselSlide>();
    for (let i = 0; i < generatedSlides.length; i += 1) {
      const targetRole = generatedSlides[i].role;
      const existingIdx = existingDeck.slides.findIndex((existing, idx) => {
        if (claimedExistingIndices.has(idx)) return false;
        if (existing.provenance !== "user-edited") return false;
        if (existing.role !== targetRole) return false;
        if (
          idx >= generatedSlides.length &&
          existingDeck.slides.slice(0, idx).some((prev) => prev.role === targetRole)
        ) {
          return false;
        }
        return true;
      });
      if (existingIdx >= 0) {
        claimedExistingIndices.add(existingIdx);
        roleMatches.set(
          i,
          healPreservedSlideAssets(
            cloneCarouselSlide(existingDeck.slides[existingIdx]),
            generatedSlides[i],
            i,
          ),
        );
      }
    }

    // Second pass: index fallback for any remaining user-edited slides within generated length
    finalSlides = generatedSlides.map((slide, i) => {
      const roleMatched = roleMatches.get(i);
      if (roleMatched) return roleMatched;

      const atSameIndex = existingDeck.slides[i];
      if (
        atSameIndex &&
        !claimedExistingIndices.has(i) &&
        atSameIndex.provenance === "user-edited"
      ) {
        claimedExistingIndices.add(i);
        return healPreservedSlideAssets(cloneCarouselSlide(atSameIndex), slide, i);
      }

      return slide;
    });

    // Third pass: preserve any extra unclaimed user-edited slides (e.g. user-added / duplicated slides beyond generated length)
    for (let idx = 0; idx < existingDeck.slides.length; idx += 1) {
      if (claimedExistingIndices.has(idx)) continue;
      const extra = existingDeck.slides[idx];
      if (extra.provenance !== "user-edited") continue;
      claimedExistingIndices.add(idx);
      finalSlides.push(
        healPreservedSlideAssets(
          cloneCarouselSlide(extra),
          undefined,
          finalSlides.length,
        ),
      );
    }
  }

  // Re-index cleanly 0..N-1 while preserving existing slide IDs on user-edited slides
  const usedSlideIds = new Set<string>();
  const reindexedSlides: CarouselSlide[] = finalSlides.map((slide, i) => {
    const preferredId =
      preserveUserEdited &&
      slide.provenance === "user-edited" &&
      slide.id.trim().length > 0
        ? slide.id.trim()
        : `cslide_${i + 1}`;
    let uniqueId = preferredId;
    let suffix = i + 1;
    while (usedSlideIds.has(uniqueId)) {
      suffix += 1;
      uniqueId = `cslide_${suffix}`;
    }
    usedSlideIds.add(uniqueId);
    return {
      ...slide,
      id: uniqueId,
      index: i,
    };
  });

  const deckSettings =
    preserveUserEdited && existingDeck
      ? {
          enabled: existingDeck.enabled,
          previewFormat: existingDeck.previewFormat,
          themePack: existingDeck.themePack ?? defaultThemePack,
          textScale: existingDeck.textScale ?? "standard",
          ...(existingDeck.customPaperColor !== undefined
            ? { customPaperColor: existingDeck.customPaperColor }
            : {}),
          ...(existingDeck.customBlockColor !== undefined
            ? { customBlockColor: existingDeck.customBlockColor }
            : {}),
          ...(existingDeck.customAccentColor !== undefined
            ? { customAccentColor: existingDeck.customAccentColor }
            : {}),
          showBrandFooterBar: existingDeck.showBrandFooterBar ?? true,
          seamlessSplitPair: existingDeck.seamlessSplitPair,
          showSlideCounter: existingDeck.showSlideCounter,
          showSwipeHint: existingDeck.showSwipeHint,
        }
      : {
          ...DEFAULT_DECK_SETTINGS,
          themePack: defaultThemePack,
          textScale: existingDeck?.textScale ?? "standard",
          showBrandFooterBar: true,
        };

  return {
    ...deckSettings,
    slides: reindexedSlides,
  };
}

/**
 * Maps a `CarouselSlide` cleanly into a `Scene` so `renderDesignBlock` can render
 * any carousel slide directly without duplicating layout code.
 */
export function carouselSlideToScene(slide: CarouselSlide): Scene {
  return {
    id: slide.id,
    index: slide.index,
    beatRole: ROLE_TO_SCENE_BEAT_ROLE[slide.role],
    spokenText: "",
    normalizedSpokenText: "",
    headlineText: slide.headlineText,
    subheadlineText: slide.subheadlineText,
    kickerText: slide.kickerText,
    badgeText: slide.badgeText,
    listItems: slide.listItems ? [...slide.listItems] : undefined,
    specPairs: slide.specPairs ? slide.specPairs.map((pair) => ({ ...pair })) : undefined,
    blockType: slide.blockType,
    textZone: slide.textZone,
    entranceMotion: "fade-rise",
    provenance: slide.provenance,
    durationMs: 3000,
  };
}
