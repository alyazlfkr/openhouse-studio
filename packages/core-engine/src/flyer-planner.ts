import type {
  AccessPoint,
  CarouselThemePack,
  FlyerCampaignTag,
  FlyerConfig,
  FlyerLayoutId,
  FlyerPinCallout,
  LocaleId,
  LookId,
  MediaAsset,
  PropertySpec,
  RoomCategory,
  SpecPair,
} from "@revs/shared-types";
import { getLocalePack } from "./locale-packs/index.ts";

export interface BuildFlyerConfigInput {
  propertySpec: PropertySpec;
  assets: readonly MediaAsset[];
  locale: LocaleId;
  lookId: LookId;
  existingFlyer?: FlyerConfig;
  preserveUserEdited?: boolean;
}

const FLYER_CAMPAIGN_TAG_LABELS: Record<
  FlyerCampaignTag,
  Record<LocaleId, string>
> = {
  "just-listed": {
    "id-ID": "LISTING BARU",
    "en-US": "JUST LISTED",
  },
  "open-house": {
    "id-ID": "OPEN HOUSE",
    "en-US": "OPEN HOUSE",
  },
  "hot-promo": {
    "id-ID": "PROMO SPESIAL",
    "en-US": "HOT PROMO",
  },
  "for-rent": {
    "id-ID": "DISEWAKAN",
    "en-US": "FOR RENT",
  },
  "investment-plan": {
    "id-ID": "SKEMA INVESTASI",
    "en-US": "INVESTMENT PLAN",
  },
  "just-sold": {
    "id-ID": "TERJUAL",
    "en-US": "JUST SOLD",
  },
};

const ID_PROPERTY_TYPE_LABELS: Record<string, string> = {
  house: "Rumah",
  home: "Rumah",
  residence: "Hunian",
  apartment: "Apartemen",
  villa: "Villa",
  townhouse: "Townhouse",
  land: "Tanah",
  shophouse: "Ruko",
  shop: "Ruko",
  office: "Kantor",
  warehouse: "Gudang",
  property: "Properti",
};

export function localizePropertyType(
  rawType: string | undefined,
  locale: LocaleId,
): string {
  const trimmed = rawType?.replace(/\s+/g, " ").trim() ?? "";
  if (!trimmed) {
    return locale === "id-ID" ? "Hunian" : "Residence";
  }
  if (locale === "id-ID") {
    const mapped = ID_PROPERTY_TYPE_LABELS[trimmed.toLowerCase()];
    if (mapped) {
      return mapped;
    }
  }
  return trimmed;
}

export function formatFlyerCampaignTagLabel(
  tag: FlyerCampaignTag,
  locale: LocaleId,
): string {
  return FLYER_CAMPAIGN_TAG_LABELS[tag][locale];
}

function resolveDefaultFlyerLayout(lookId: LookId): FlyerLayoutId {
  switch (lookId) {
    case "flash-promo":
      return "weekend-icon-trio";
    case "clean-modern":
      return "triptych-stat-bar";
    case "luxury-editorial":
    default:
      return "arch-edge-pills";
  }
}

function resolveDefaultFlyerThemePack(lookId: LookId): CarouselThemePack {
  switch (lookId) {
    case "flash-promo":
      return "sunset-architect";
    case "clean-modern":
      return "botanical-estate";
    case "luxury-editorial":
    default:
      return "editorial-ivory";
  }
}

function resolveDefaultCampaignTag(spec: PropertySpec): FlyerCampaignTag {
  if (spec.listingMode === "rent") {
    return "for-rent";
  }
  if (spec.promoText?.trim()) {
    return "hot-promo";
  }
  return "just-listed";
}

const HERO_CATEGORY_PRIORITY: readonly RoomCategory[] = [
  "facade",
  "pool",
  "living",
  "outdoor",
  "kitchen",
  "bedroom",
  "facility",
  "bathroom",
  "other",
];

const SECONDARY_CATEGORY_PRIORITY: readonly RoomCategory[] = [
  "living",
  "pool",
  "kitchen",
  "bedroom",
  "facility",
  "floorplan",
  "outdoor",
  "bathroom",
  "facade",
  "other",
];

function pickHeroFlyerAsset(assets: readonly MediaAsset[]): MediaAsset | undefined {
  if (assets.length === 0) return undefined;

  const nonFloorplan = assets.filter((a) => a.inferredCategory !== "floorplan");
  const pool = nonFloorplan.length > 0 ? nonFloorplan : assets;

  const ranked = [...pool].sort((a, b) => {
    const scoreOf = (asset: MediaAsset): number => {
      let score = asset.analysis?.aestheticScore ?? 65;
      if (asset.inferredCategory === "facade") {
        score += 40;
      } else if (asset.inferredCategory === "pool") {
        score += 28;
      } else {
        const idx = HERO_CATEGORY_PRIORITY.indexOf(asset.inferredCategory);
        if (idx >= 0) {
          score += Math.max(0, 16 - idx * 2);
        }
      }
      if (asset.inferredCategory === "floorplan") {
        score -= 60;
      }
      if (asset.analysis?.motionKind === "shaky") {
        score -= 18;
      }
      return score;
    };

    const diff = scoreOf(b) - scoreOf(a);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });

  return ranked[0];
}

function pickSecondaryFlyerAssetIds(
  assets: readonly MediaAsset[],
  primaryAssetId?: string,
  maxCount = 4,
): string[] | undefined {
  const candidates = assets.filter((a) => a.id !== primaryAssetId);
  if (candidates.length === 0) return undefined;

  const ranked = [...candidates].sort((a, b) => {
    const scoreOf = (asset: MediaAsset): number => {
      let score = asset.analysis?.aestheticScore ?? 65;
      const idx = SECONDARY_CATEGORY_PRIORITY.indexOf(asset.inferredCategory);
      if (idx >= 0) {
        score += Math.max(0, 28 - idx * 3);
      }
      if (asset.analysis?.motionKind === "shaky") {
        score -= 12;
      }
      return score;
    };
    const diff = scoreOf(b) - scoreOf(a);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });

  const picked: string[] = [];
  const seenIds = new Set<string>();
  const usedCategories = new Set<RoomCategory>();

  const add = (asset: MediaAsset) => {
    if (picked.length >= maxCount || seenIds.has(asset.id)) return;
    seenIds.add(asset.id);
    picked.push(asset.id);
  };

  // Pass 1: distinct room categories in priority order
  for (const asset of ranked) {
    if (picked.length >= maxCount) break;
    if (!usedCategories.has(asset.inferredCategory)) {
      usedCategories.add(asset.inferredCategory);
      add(asset);
    }
  }

  // Pass 2: backfill remaining distinct non-hero assets
  for (const asset of ranked) {
    if (picked.length >= maxCount) break;
    add(asset);
  }

  return picked.length > 0 ? picked : undefined;
}

const KPR_DOWN_PAYMENT_RATE = 0.15;
const KPR_ANNUAL_INTEREST_RATE = 0.065;
const KPR_TERM_YEARS = 15;

function formatGroupedInteger(value: number, separator: "." | ","): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

function formatOneDecimalId(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(".", ",");
}

function computeFlyerInstallmentEstimate(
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
    return `Cicilan mulai ${amountLabel}/bln`;
  }

  return `Est. $${formatGroupedInteger(monthlyPayment, ",")}/mo`;
}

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

function buildFlyerSpecPairs(spec: PropertySpec, locale: LocaleId): SpecPair[] {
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

    if (spec.bedrooms !== undefined && spec.bathrooms !== undefined) {
      pairs.push({ label: "KT/KM", value: `${spec.bedrooms} / ${spec.bathrooms}` });
    } else if (spec.bedrooms !== undefined) {
      pairs.push({ label: "KT", value: `${spec.bedrooms}` });
    } else if (spec.bathrooms !== undefined) {
      pairs.push({ label: "KM", value: `${spec.bathrooms}` });
    }

    if (spec.certificate?.trim()) {
      pairs.push({ label: "Legalitas", value: spec.certificate.trim() });
    }
    if (pairs.length < 4 && spec.carports !== undefined) {
      pairs.push({ label: "Carport", value: `${spec.carports} Mobil` });
    }
  } else {
    if (spec.areaSqft !== undefined) {
      pairs.push({ label: "Area", value: `${formatGroupedInteger(spec.areaSqft, ",")} sqft` });
    } else {
      if (spec.landAreaSqm !== undefined) {
        pairs.push({ label: "Land", value: `${spec.landAreaSqm} m²` });
      }
      if (spec.buildingAreaSqm !== undefined) {
        pairs.push({ label: "Build", value: `${spec.buildingAreaSqm} m²` });
      }
    }

    if (spec.bedrooms !== undefined && spec.bathrooms !== undefined) {
      pairs.push({ label: "Beds/Baths", value: `${spec.bedrooms} / ${spec.bathrooms}` });
    } else if (spec.bedrooms !== undefined) {
      pairs.push({ label: "Beds", value: `${spec.bedrooms}` });
    } else if (spec.bathrooms !== undefined) {
      pairs.push({ label: "Baths", value: `${spec.bathrooms}` });
    }

    if (spec.certificate?.trim()) {
      pairs.push({ label: "Title", value: spec.certificate.trim() });
    }
    if (pairs.length < 4 && spec.carports !== undefined) {
      pairs.push({
        label: "Garage",
        value: spec.carports === 1 ? "1 Car" : `${spec.carports} Cars`,
      });
    }
  }

  if (pairs.length === 0) {
    pairs.push({
      label: isId ? "Tipe" : "Type",
      value: localizePropertyType(spec.propertyType, locale),
    });
    if (spec.location.trim()) {
      pairs.push({
        label: isId ? "Lokasi" : "Location",
        value: spec.location.trim(),
      });
    }
  }

  return pairs.slice(0, 4);
}

function buildFlyerFeatureItems(spec: PropertySpec, locale: LocaleId): string[] {
  const isId = locale === "id-ID";
  const candidates = [
    ...spec.highlights.map((h) => h.trim()).filter(Boolean),
    ...spec.facilities.map((f) => f.trim()).filter(Boolean),
    ...(spec.promoText?.trim() ? [spec.promoText.trim()] : []),
  ];

  const items: string[] = [];
  for (const cand of candidates) {
    if (items.length >= 4) break;
    if (!isNearDuplicate(cand, items)) {
      items.push(cand);
    }
  }

  const propertyType = spec.propertyType.trim()
    ? localizePropertyType(spec.propertyType, locale)
    : isId
      ? "Properti"
      : "Property";
  const location = spec.location.trim();
  const certificate = spec.certificate?.trim();
  const isRent = spec.listingMode === "rent";

  // Honest neutral defaults grounded solely in the provided listing fields (no fabricated security/proximity claims)
  const defaults = isId
    ? [
        `${propertyType} ${isRent ? "tersedia untuk disewa" : "tersedia untuk dijual"}`,
        location ? `Berlokasi di area ${location}` : "Lokasi saat survei",
        certificate
          ? `Dokumen legalitas ${certificate}`
          : "Legalitas sesuai permintaan",
        "Survei dengan janji temu",
      ]
    : [
        `${propertyType} ${isRent ? "available for lease" : "available for sale"}`,
        location ? `Located in ${location}` : "Location on request",
        certificate ? `${certificate} title documented` : "Title info on request",
        "Viewing by appointment",
      ];

  for (const fallback of defaults) {
    if (items.length >= 4) break;
    if (!isNearDuplicate(fallback, items)) {
      items.push(fallback);
    }
  }

  return items.slice(0, 4);
}

const LEADING_TIME_DIST_RE =
  /^(\d+(?:[.,]\d+)?\s*(?:menit|mnt|mins?|minutes?|jam|hours?|hrs?|km|m))\s*(?:[·•\-–—|:,]+\s*|\b(?:ke|to|from|dari)\b\s+)(.+)$/i;

const TRAILING_TIME_DIST_RE =
  /^(.+?)\s*(?:[·•\-–—|:,]+\s*|\(\s*)(\d+(?:[.,]\d+)?\s*(?:menit|mnt|mins?|minutes?|jam|hours?|hrs?|km|m))\)?$/i;

function normalizeTimeDistanceToken(raw: string, locale: LocaleId): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  const m = /^(\d+(?:[.,]\d+)?)\s*(menit|mnt|mins?|minutes?|jam|hours?|hrs?|km|m)$/i.exec(cleaned);
  if (!m) return cleaned;
  const num = m[1];
  const unit = m[2].toLowerCase();
  const isId = locale === "id-ID";

  if (unit === "menit" || unit === "mnt" || unit === "min" || unit === "mins" || unit === "minute" || unit === "minutes") {
    return isId ? `${num} Menit` : num === "1" ? "1 Min" : `${num} Mins`;
  }
  if (unit === "jam" || unit === "hour" || unit === "hours" || unit === "hr" || unit === "hrs") {
    return isId ? `${num} Jam` : num === "1" ? "1 Hr" : `${num} Hrs`;
  }
  return `${num} ${unit}`;
}

function parseAccessPointToPinCallout(
  ap: AccessPoint,
  locale: LocaleId,
): FlyerPinCallout | null {
  const rawLabel = ap.label.replace(/\s+/g, " ").trim();
  if (!rawLabel) return null;
  const isId = locale === "id-ID";

  if (ap.minutes !== undefined && Number.isFinite(ap.minutes)) {
    const cleanPlace = rawLabel
      .replace(/^\d+(?:[.,]\d+)?\s*(?:menit|mnt|mins?|minutes?)\s*(?:[·•\-–—|:,]+\s*|\b(?:ke|to|from|dari)\b\s+)/i, "")
      .trim();
    return {
      label: cleanPlace || rawLabel,
      timeOrDistance: isId
        ? `${ap.minutes} Menit`
        : ap.minutes === 1
          ? "1 Min"
          : `${ap.minutes} Mins`,
    };
  }

  if (ap.distanceKm !== undefined && Number.isFinite(ap.distanceKm)) {
    const cleanPlace = rawLabel
      .replace(/^\d+(?:[.,]\d+)?\s*km\s*(?:[·•\-–—|:,]+\s*|\b(?:ke|to|from|dari)\b\s+)/i, "")
      .trim();
    return {
      label: cleanPlace || rawLabel,
      timeOrDistance: `${ap.distanceKm} km`,
    };
  }

  const leading = LEADING_TIME_DIST_RE.exec(rawLabel);
  if (leading) {
    return {
      label: leading[2].trim(),
      timeOrDistance: normalizeTimeDistanceToken(leading[1], locale),
    };
  }

  const trailing = TRAILING_TIME_DIST_RE.exec(rawLabel);
  if (trailing) {
    return {
      label: trailing[1].trim(),
      timeOrDistance: normalizeTimeDistanceToken(trailing[2], locale),
    };
  }

  return {
    label: rawLabel,
    timeOrDistance: isId ? "Akses Dekat" : "Nearby",
  };
}

function buildFlyerPinCallouts(spec: PropertySpec, locale: LocaleId): FlyerPinCallout[] {
  const isId = locale === "id-ID";
  const pins: FlyerPinCallout[] = [];
  const seenLabels: string[] = [];

  for (const ap of spec.accessPoints) {
    if (pins.length >= 4) break;
    const parsed = parseAccessPointToPinCallout(ap, locale);
    if (parsed && !isNearDuplicate(parsed.label, seenLabels)) {
      pins.push(parsed);
      seenLabels.push(parsed.label);
    }
  }

  if (pins.length < 3) {
    const location = spec.location.trim();
    const propertyType = spec.propertyType.trim()
      ? localizePropertyType(spec.propertyType, locale)
      : isId
        ? "Properti"
        : "Property";
    const isRent = spec.listingMode === "rent";
    // Honest neutral fallback callouts without fabricated proximity minutes/distances
    const defaultPins: FlyerPinCallout[] = isId
      ? [
          { label: location || "Lokasi Properti", timeOrDistance: "Area Utama" },
          { label: `Tipe ${propertyType}`, timeOrDistance: isRent ? "Sewa" : "Jual" },
          { label: "Info Akses Sekitar", timeOrDistance: "Info Agen" },
        ]
      : [
          { label: location || "Property Area", timeOrDistance: "Listing Area" },
          { label: propertyType, timeOrDistance: isRent ? "For Lease" : "For Sale" },
          { label: "Nearby Access Info", timeOrDistance: "On Request" },
        ];

    for (const def of defaultPins) {
      if (pins.length >= 3) break;
      if (!isNearDuplicate(def.label, seenLabels)) {
        pins.push(def);
        seenLabels.push(def.label);
      }
    }
  }

  return pins.slice(0, 4);
}

function healAssetSelection(
  candidatePrimaryId: string | undefined,
  candidateSecondaryIds: readonly string[] | undefined,
  assets: readonly MediaAsset[],
  fallbackPrimaryId: string | undefined,
  fallbackSecondaryIds: readonly string[] | undefined,
): {
  primaryAssetId: string | undefined;
  secondaryAssetIds: string[] | undefined;
} {
  const validIds = new Set(assets.map((a) => a.id));
  const primaryAssetId =
    candidatePrimaryId && validIds.has(candidatePrimaryId)
      ? candidatePrimaryId
      : fallbackPrimaryId;

  let secondaryAssetIds: string[] | undefined;
  if (candidateSecondaryIds && candidateSecondaryIds.length > 0) {
    const validSecondary = Array.from(
      new Set(
        candidateSecondaryIds.filter(
          (id) => validIds.has(id) && id !== primaryAssetId,
        ),
      ),
    ).slice(0, 4);

    if (validSecondary.length > 0) {
      secondaryAssetIds = validSecondary;
    } else {
      secondaryAssetIds = pickSecondaryFlyerAssetIds(assets, primaryAssetId, 4);
    }
  } else if (fallbackSecondaryIds && fallbackSecondaryIds.length > 0) {
    const filteredFallback = fallbackSecondaryIds.filter((id) => id !== primaryAssetId);
    secondaryAssetIds =
      filteredFallback.length > 0
        ? filteredFallback.slice(0, 4)
        : pickSecondaryFlyerAssetIds(assets, primaryAssetId, 4);
  }

  return { primaryAssetId, secondaryAssetIds };
}

function cloneFocalPoint(
  fp?: { x: number; y: number },
): { x: number; y: number } | undefined {
  return fp ? { x: fp.x, y: fp.y } : undefined;
}

/**
 * Generates a Single Flyer / One-Sheet Poster configuration tailored for
 * `id-ID` or `en-US`, auto-selecting hero + up to 4 distinct secondary room
 * photos, structured specs, features, and location pin callouts while cleanly
 * supporting user-edited preservation and styling retention.
 */
export function buildFlyerConfig(input: BuildFlyerConfigInput): FlyerConfig {
  const { propertySpec, assets, locale, lookId, existingFlyer, preserveUserEdited } = input;
  const isId = locale === "id-ID";
  const pack = getLocalePack(locale);

  const heroAsset = pickHeroFlyerAsset(assets);
  const autoPrimaryId = heroAsset?.id;
  const autoSecondaryIds = pickSecondaryFlyerAssetIds(assets, autoPrimaryId, 4);

  // Case 1: Preserve full user-edited flyer while validating/healing asset references
  if (preserveUserEdited && existingFlyer?.provenance === "user-edited") {
    const healed = healAssetSelection(
      existingFlyer.primaryAssetId,
      existingFlyer.secondaryAssetIds,
      assets,
      autoPrimaryId,
      autoSecondaryIds,
    );
    const primaryChanged = healed.primaryAssetId !== existingFlyer.primaryAssetId;
    const healedHeroAsset = healed.primaryAssetId
      ? assets.find((a) => a.id === healed.primaryAssetId)
      : undefined;

    return {
      ...existingFlyer,
      textScale: existingFlyer.textScale ?? "standard",
      primaryAssetId: healed.primaryAssetId,
      secondaryAssetIds: healed.secondaryAssetIds,
      specPairs: existingFlyer.specPairs
        ? existingFlyer.specPairs.map((pair) => ({ ...pair }))
        : undefined,
      featureItems: existingFlyer.featureItems ? [...existingFlyer.featureItems] : undefined,
      pinCallouts: existingFlyer.pinCallouts
        ? existingFlyer.pinCallouts.map((pin) => ({ ...pin }))
        : undefined,
      focalPoint: primaryChanged
        ? cloneFocalPoint(healedHeroAsset?.analysis?.focalPoint)
        : cloneFocalPoint(existingFlyer.focalPoint),
      provenance: "user-edited",
    };
  }

  const propertyType = localizePropertyType(propertySpec.propertyType, locale);
  const location = propertySpec.location.trim();
  const title = propertySpec.title.trim();
  const priceDisplay = propertySpec.priceDisplay.trim();
  const installmentDisplay = propertySpec.installmentDisplay?.trim();
  const promoText = propertySpec.promoText?.trim();
  const certificate = propertySpec.certificate?.trim();
  const cleanHighlights = propertySpec.highlights.map((h) => h.trim()).filter(Boolean);

  const campaignTag = resolveDefaultCampaignTag(propertySpec);
  const defaultLayoutId = resolveDefaultFlyerLayout(lookId);
  const defaultThemePack = resolveDefaultFlyerThemePack(lookId);

  const priceText =
    priceDisplay ||
    (propertySpec.priceNumeric && propertySpec.priceNumeric > 0
      ? pack.formatPrice(propertySpec.priceNumeric)
      : isId
        ? "Hubungi Untuk Harga"
        : "Inquire for Price");

  const installmentText =
    installmentDisplay ||
    (propertySpec.listingMode === "sale"
      ? computeFlyerInstallmentEstimate(propertySpec.priceNumeric, locale)
      : undefined);

  const kickerText =
    location ||
    (isId ? `${propertyType} Eksklusif` : `Exclusive ${propertyType}`);

  const headlineText =
    title || (isId ? `${propertyType} Siap Huni` : `Turnkey ${propertyType}`);

  const subheadlineText =
    cleanHighlights[0] ||
    (location
      ? isId
        ? `${propertyType} pilihan di kawasan strategis ${location}`
        : `Curated ${propertyType.toLowerCase()} in prime ${location}`
      : isId
        ? "Desain arsitektur modern siap huni"
        : "Turnkey contemporary architectural residence");

  const badgeText =
    promoText || certificate || formatFlyerCampaignTagLabel(campaignTag, locale);

  const ctaText = isId ? "Jadwalkan Survei" : "Book Private Viewing";
  const specPairs = buildFlyerSpecPairs(propertySpec, locale);
  const featureItems = buildFlyerFeatureItems(propertySpec, locale);
  const pinCallouts = buildFlyerPinCallouts(propertySpec, locale);

  // Case 2: Existing flyer present (not preserved as user-edited) -> retain styling/layout preferences
  if (existingFlyer) {
    const healed = healAssetSelection(
      existingFlyer.primaryAssetId,
      existingFlyer.secondaryAssetIds,
      assets,
      autoPrimaryId,
      autoSecondaryIds,
    );
    const primaryChanged = healed.primaryAssetId !== existingFlyer.primaryAssetId;
    const healedHeroAsset = healed.primaryAssetId
      ? assets.find((a) => a.id === healed.primaryAssetId)
      : undefined;

    return {
      enabled: existingFlyer.enabled,
      layoutId: existingFlyer.layoutId,
      format: existingFlyer.format,
      campaignTag,
      themePack: existingFlyer.themePack ?? defaultThemePack,
      textScale: existingFlyer.textScale ?? "standard",
      ...(existingFlyer.customPaperColor !== undefined
        ? { customPaperColor: existingFlyer.customPaperColor }
        : {}),
      ...(existingFlyer.customBlockColor !== undefined
        ? { customBlockColor: existingFlyer.customBlockColor }
        : {}),
      ...(existingFlyer.customAccentColor !== undefined
        ? { customAccentColor: existingFlyer.customAccentColor }
        : {}),
      primaryAssetId: healed.primaryAssetId,
      secondaryAssetIds: healed.secondaryAssetIds,
      kickerText,
      headlineText,
      subheadlineText,
      priceText,
      ...(installmentText ? { installmentText } : {}),
      badgeText,
      ctaText,
      specPairs,
      featureItems,
      pinCallouts,
      showBrandFooter: existingFlyer.showBrandFooter ?? true,
      ...(existingFlyer.showWhatsappQr !== undefined
        ? { showWhatsappQr: existingFlyer.showWhatsappQr }
        : {}),
      ...(existingFlyer.fitMode !== undefined ? { fitMode: existingFlyer.fitMode } : {}),
      focalPoint: primaryChanged
        ? cloneFocalPoint(healedHeroAsset?.analysis?.focalPoint)
        : (cloneFocalPoint(existingFlyer.focalPoint) ??
            cloneFocalPoint(healedHeroAsset?.analysis?.focalPoint)),
      provenance: "intake",
    };
  }

  // Case 3: Fresh flyer config
  return {
    enabled: true,
    layoutId: defaultLayoutId,
    format: "4:5",
    campaignTag,
    themePack: defaultThemePack,
    textScale: "standard",
    primaryAssetId: autoPrimaryId,
    secondaryAssetIds: autoSecondaryIds,
    kickerText,
    headlineText,
    subheadlineText,
    priceText,
    ...(installmentText ? { installmentText } : {}),
    badgeText,
    ctaText,
    specPairs,
    featureItems,
    pinCallouts,
    showBrandFooter: true,
    focalPoint: cloneFocalPoint(heroAsset?.analysis?.focalPoint),
    provenance: "intake",
  };
}
