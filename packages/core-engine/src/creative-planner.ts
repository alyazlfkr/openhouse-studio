import type {
  BrandKit,
  CreativeArchetype,
  CreativePlanResult,
  DesignBlockType,
  EntranceMotion,
  HookVariant,
  HookVariantId,
  LocaleId,
  LookId,
  MediaAsset,
  PropertySpec,
  Scene,
  SceneBeatRole,
  SpecPair,
  TextZoneBand,
} from "@revs/shared-types";
import { getLocalePack, normalizeSpokenText, stripVocalCues } from "./locale-packs/index.ts";
import { normalizePropertySpec } from "./smart-intake.ts";

export interface BuildCreativePlanInput {
  spec: PropertySpec;
  assets: MediaAsset[];
  locale: LocaleId;
  archetype: CreativeArchetype;
  lookId: LookId;
  brandKit: BrandKit;
  angleSeed?: number;
}

function pickBySeed<T>(options: readonly T[], seed: number): T {
  const index = Math.abs(Math.floor(seed)) % options.length;
  return options[index];
}

function estimateSpeechDurationMs(spokenText: string, archetype: CreativeArchetype): number {
  const clean = stripVocalCues(spokenText);
  const wordCount = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  const pauseCount = (spokenText.match(/<pause>/gi) ?? []).length;

  // Words per second calibrated per archetype cadence
  const wpsByArchetype: Record<CreativeArchetype, number> = {
    "scroll-stopper-promo": 3.0,
    "architectural-luxury": 2.15,
    "lifestyle-commute": 2.55,
    "investor-spec": 2.65,
    "photo-to-reel": 2.45,
  };

  const wps = wpsByArchetype[archetype];
  const speechMs = (wordCount / wps) * 1000 + pauseCount * 380;

  const minMs = archetype === "scroll-stopper-promo" ? 1800 : archetype === "architectural-luxury" ? 2800 : 2200;
  const maxMs = archetype === "architectural-luxury" ? 4800 : 4200;
  return Math.round(Math.max(minMs, Math.min(maxMs, speechMs + 420)));
}

function buildSpecPairs(spec: PropertySpec, locale: LocaleId): SpecPair[] {
  const pack = getLocalePack(locale);
  const pairs: SpecPair[] = [];

  if (locale === "id-ID") {
    if (spec.landAreaSqm !== undefined) {
      pairs.push({ label: pack.labels.landArea, value: `${spec.landAreaSqm} m²` });
    }
    if (spec.buildingAreaSqm !== undefined) {
      pairs.push({ label: pack.labels.buildingArea, value: `${spec.buildingAreaSqm} m²` });
    }
  } else {
    if (spec.areaSqft !== undefined) {
      pairs.push({ label: pack.labels.areaSqft, value: `${spec.areaSqft.toLocaleString("en-US")} sqft` });
    } else if (spec.buildingAreaSqm !== undefined) {
      pairs.push({ label: pack.labels.buildingArea, value: `${spec.buildingAreaSqm} sqm` });
    }
  }

  if (spec.bedrooms !== undefined) {
    pairs.push({ label: pack.labels.bedrooms, value: `${spec.bedrooms}` });
  }
  if (spec.bathrooms !== undefined) {
    pairs.push({ label: pack.labels.bathrooms, value: `${spec.bathrooms}` });
  }
  if (spec.carports !== undefined) {
    pairs.push({ label: pack.labels.carports, value: `${spec.carports}` });
  }
  if (spec.certificate) {
    pairs.push({ label: pack.labels.certificate, value: spec.certificate });
  }

  return pairs.slice(0, 5);
}

function buildCompactSpecSummary(spec: PropertySpec, locale: LocaleId): string {
  const parts: string[] = [];
  if (locale === "id-ID") {
    if (spec.landAreaSqm !== undefined) parts.push(`LT ${spec.landAreaSqm} m²`);
    if (spec.buildingAreaSqm !== undefined) parts.push(`LB ${spec.buildingAreaSqm} m²`);
    if (spec.bedrooms !== undefined) parts.push(`${spec.bedrooms} KT`);
    if (spec.bathrooms !== undefined) parts.push(`${spec.bathrooms} KM`);
    if (spec.certificate) parts.push(spec.certificate);
  } else {
    if (spec.bedrooms !== undefined) parts.push(`${spec.bedrooms} beds`);
    if (spec.bathrooms !== undefined) parts.push(`${spec.bathrooms} baths`);
    if (spec.areaSqft !== undefined) parts.push(`${spec.areaSqft.toLocaleString("en-US")} sqft`);
    else if (spec.buildingAreaSqm !== undefined) parts.push(`${spec.buildingAreaSqm} sqm`);
    if (spec.certificate) parts.push(spec.certificate);
  }
  return parts.join(", ");
}

function formatPrimaryAccess(spec: PropertySpec, locale: LocaleId): string | undefined {
  const first = spec.accessPoints[0];
  if (!first) return undefined;
  if (first.minutes !== undefined) {
    return locale === "id-ID"
      ? `${first.minutes} menit ke ${first.label}`
      : `${first.minutes} min to ${first.label}`;
  }
  if (first.distanceKm !== undefined) {
    return locale === "id-ID"
      ? `${first.distanceKm} km ke ${first.label}`
      : `${first.distanceKm} km to ${first.label}`;
  }
  return first.label;
}

function hasPeakAestheticAsset(assets: MediaAsset[]): boolean {
  return assets.some((a) => (a.analysis?.aestheticScore ?? 0) >= 82);
}

const TRAILING_CONNECTORS = new Set([
  "with",
  "and",
  "&",
  "in",
  "of",
  "to",
  "for",
  "the",
  "a",
  "an",
  "di",
  "dan",
  "ke",
  "untuk",
  "yang",
  "dengan",
  "—",
  "-",
  "·",
]);

function toConciseHeadline(text: string, maxWords = 5): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return trimmed;

  const dashSplit = trimmed.split(/\s+[—–-]\s+/)[0]?.trim();
  if (dashSplit) {
    const dashWords = dashSplit.split(/\s+/).filter(Boolean);
    if (dashWords.length >= 2 && dashWords.length <= maxWords) {
      return dashSplit;
    }
  }

  const clauseSplit = trimmed.split(/\s+(?:with|overlooking|dengan|menghadap)\s+/i)[0]?.trim();
  if (clauseSplit) {
    const clauseWords = clauseSplit.split(/\s+/).filter(Boolean);
    if (clauseWords.length >= 2 && clauseWords.length <= maxWords) {
      return clauseSplit;
    }
  }

  const sliced = words.slice(0, maxWords);
  while (sliced.length > 2 && TRAILING_CONNECTORS.has(sliced[sliced.length - 1].toLowerCase())) {
    sliced.pop();
  }
  return sliced.join(" ");
}

function stripRedundantLocation(text: string, location?: string): string {
  const trimmed = text.trim();
  const loc = location?.trim();
  if (!trimmed || !loc) return trimmed;
  const escaped = loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = trimmed
    .replace(new RegExp(`(?:\\s*(?:—|–|-|,|·|\\|)\\s*|\\s+(?:di|in|at)\\s+)${escaped}\\s*$`, "i"), "")
    .replace(new RegExp(`\\s*${escaped}\\s*$`, "i"), "")
    .trim();
  return stripped || trimmed;
}

function normalizeSuperKey(value?: string): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function stripLocationPhrase(text: string | undefined, location: string): string | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  const loc = location.trim();
  if (!trimmed || !loc) return trimmed || undefined;
  if (!normalizeSuperKey(trimmed).includes(normalizeSuperKey(loc))) {
    return trimmed;
  }
  const escaped = loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const cleaned = trimmed
    .replace(new RegExp(`(?:\\s*(?:·|—|–|-|,|\\|)\\s*|\\s+(?:di|in|at)\\s+)?${escaped}`, "gi"), "")
    .replace(/^[\s·—–\-|,]+|[\s·—–\-|,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || undefined;
}

function buildHookVariants(
  spec: PropertySpec,
  locale: LocaleId,
  archetype: CreativeArchetype,
  seed: number
): HookVariant[] {
  const pack = getLocalePack(locale);
  const isId = locale === "id-ID";
  const loc = spec.location || (isId ? "kawasan strategis" : "this prime neighborhood");
  const type = spec.propertyType || (isId ? "Rumah" : "Home");
  const title = spec.title || `${type} ${loc}`;
  const titleForSuper = spec.title
    ? stripRedundantLocation(spec.title, spec.location)
    : isId
      ? `${type} Siap Huni`
      : `Turnkey ${type}`;
  const price = spec.priceDisplay;
  const primaryAccess = formatPrimaryAccess(spec, locale);
  const accessLabels = spec.accessPoints.map((ap) => {
    if (ap.minutes !== undefined) return `${ap.minutes} ${pack.labels.minutesUnit} · ${ap.label}`;
    if (ap.distanceKm !== undefined) return `${ap.distanceKm} km · ${ap.label}`;
    return ap.label;
  });
  const highlightsList = (spec.highlights.length > 0 ? spec.highlights : spec.facilities).slice(0, 3);
  const topHighlight = highlightsList[0];

  const hookAKicker = isId
    ? spec.listingMode === "rent"
      ? "HARGA SEWA"
      : "HARGA PENAWARAN"
    : spec.listingMode === "rent"
      ? "LEASE RATE"
      : "LISTED PRICE";
  const hookBKicker = isId ? "AKSES HARIAN" : "DAILY COMMUTE";
  const hookCKicker = isId ? "KARAKTER RUANG" : "ARCHITECTURAL HIGHLIGHT";
  const hookCHeadlineFallback = isId ? `${type} Tropis Modern` : `Modern ${type} Architecture`;
  const hookASub = spec.installmentDisplay || spec.promoText || undefined;
  const hookBSub = accessLabels[1] ?? highlightsList[0] ?? undefined;
  const hookCSub = highlightsList[2] ?? spec.facilities[0] ?? undefined;

  if (locale === "id-ID") {
    const hookASpoken = price
      ? pickBySeed(
          [
            `[energetic] Di ${loc}, ${type.toLowerCase()} siap huni ini ditawarkan ${price} <pause> cek langsung detailnya.`,
            `[energetic] Angka ${price} di ${loc} dapat tata ruang selebar ini <pause> jarang muncul di pasaran.`,
            `[confident] Fokus ke nilainya: ${type} di ${loc} mulai ${price} <pause> simak spesifikasinya.`,
          ],
          seed
        )
      : pickBySeed(
          [
            `[energetic] ${title} di ${loc} punya proporsi ruang yang jarang ada di kelasnya <pause> lihat langsung.`,
            `[confident] Cari ${type.toLowerCase()} siap huni di ${loc}? <pause> unit ini patut masuk shortlist kamu.`,
          ],
          seed
        );

    const hookBSpoken = primaryAccess
      ? pickBySeed(
          [
            `[warm] Cuma ${primaryAccess} <pause> pulang kerja di ${loc} jadi jauh lebih tenang.`,
            `[warm] Bayangkan rutinitas harian yang cuma ${primaryAccess} <pause> semua dekat dari ${loc}.`,
          ],
          seed + 1
        )
      : pickBySeed(
          [
            `[warm] Lokasi ${loc} selalu jadi incaran karena aksesnya serba dekat <pause> intip unit ini.`,
            `[warm] Posisi strategis di ${loc} bikin aktivitas harian jauh lebih efisien <pause> ini detailnya.`,
          ],
          seed + 1
        );

    const hookCSpoken = topHighlight
      ? pickBySeed(
          [
            `[warm] Cahaya alami, ${topHighlight.toLowerCase()}, dan alur ruang lega <pause> ini karakter ${title}.`,
            `[calm] Masuk ke ${title} di ${loc} <pause> langsung terasa ${topHighlight.toLowerCase()} yang bikin betah.`,
          ],
          seed + 2
        )
      : pickBySeed(
          [
            `[warm] Perhatikan alur ruang dan pencahayaan di ${title} <pause> dirancang untuk ritme hidup modern.`,
            `[calm] Bukan sekadar fasad cantik di ${loc} <pause> rasakan ketenangan ruang dalamnya.`,
          ],
          seed + 2
        );

    const variants: HookVariant[] = [
      {
        id: "A",
        label: "Harga & Nilai",
        angle: "price",
        spokenText: hookASpoken,
        normalizedSpokenText: normalizeSpokenText(hookASpoken, locale),
        vocalActingCue: "[energetic]",
        headlineText: price || toConciseHeadline(titleForSuper, 5),
        subheadlineText: hookASub,
        kickerText: hookAKicker,
        blockType: archetype === "scroll-stopper-promo" ? "promo-badge" : "hook-split",
        durationMs: estimateSpeechDurationMs(hookASpoken, archetype),
      },
      {
        id: "B",
        label: "Lokasi & Akses",
        angle: "location",
        spokenText: hookBSpoken,
        normalizedSpokenText: normalizeSpokenText(hookBSpoken, locale),
        vocalActingCue: "[warm]",
        headlineText: primaryAccess
          ? toConciseHeadline(primaryAccess, 5)
          : "Akses Strategis Harian",
        subheadlineText: hookBSub,
        kickerText: hookBKicker,
        blockType: "hook-split",
        durationMs: estimateSpeechDurationMs(hookBSpoken, archetype),
      },
      {
        id: "C",
        label: "Gaya Hidup & Visual",
        angle: "lifestyle",
        spokenText: hookCSpoken,
        normalizedSpokenText: normalizeSpokenText(hookCSpoken, locale),
        vocalActingCue: "[warm]",
        headlineText: toConciseHeadline(topHighlight ?? hookCHeadlineFallback, 5),
        subheadlineText: hookCSub,
        kickerText: hookCKicker,
        blockType: "hook-classic",
        durationMs: estimateSpeechDurationMs(hookCSpoken, archetype),
      },
    ];
    return variants;
  }

  // English (en-US)
  const hookASpoken = price
    ? pickBySeed(
        [
          `[energetic] ${price} in ${loc} rarely buys this much architectural volume <pause> take a closer look.`,
          `[confident] Listed at ${price} in ${loc} <pause> see how every square foot works inside.`,
          `[energetic] What does ${price} actually unlock in ${loc}? <pause> walk through this ${type.toLowerCase()}.`,
        ],
        seed
      )
    : pickBySeed(
        [
          `[energetic] Rare ${type.toLowerCase()} geometry in ${loc} <pause> watch how the light hits inside.`,
          `[confident] A standout ${type.toLowerCase()} in ${loc} <pause> built for buyers who care about layout.`,
        ],
        seed
      );

  const hookBSpoken = primaryAccess
    ? pickBySeed(
        [
          `[warm] Just ${primaryAccess} <pause> morning commutes from ${loc} feel effortless.`,
          `[warm] When you are ${primaryAccess}, you get hours back every week <pause> step inside ${title}.`,
        ],
        seed + 1
      )
    : pickBySeed(
        [
          `[warm] Tucked inside ${loc} with everything within reach <pause> here is why this address stands out.`,
          `[warm] Prime ${loc} positioning meets calm residential streets <pause> tour the layout.`,
        ],
        seed + 1
      );

  const hookCSpoken = topHighlight
    ? pickBySeed(
        [
          `[warm] Natural light, ${topHighlight.toLowerCase()}, and clean sightlines <pause> this is ${title}.`,
          `[calm] Quiet materiality and ${topHighlight.toLowerCase()} <pause> experience ${title} in ${loc}.`,
        ],
        seed + 2
      )
    : pickBySeed(
        [
          `[warm] Clean lines, generous daylight, and effortless indoor-outdoor flow <pause> inside ${title}.`,
          `[calm] Designed around light and proportion in ${loc} <pause> take a quiet walkthrough.`,
        ],
        seed + 2
      );

  return [
    {
      id: "A",
      label: "Price & Value",
      angle: "price",
      spokenText: hookASpoken,
      normalizedSpokenText: normalizeSpokenText(hookASpoken, locale),
      vocalActingCue: "[energetic]",
      headlineText: price || toConciseHeadline(titleForSuper, 5),
      subheadlineText: hookASub,
      kickerText: hookAKicker,
      blockType: archetype === "scroll-stopper-promo" ? "promo-badge" : "hook-split",
      durationMs: estimateSpeechDurationMs(hookASpoken, archetype),
    },
    {
      id: "B",
      label: "Location & Commute",
      angle: "location",
      spokenText: hookBSpoken,
      normalizedSpokenText: normalizeSpokenText(hookBSpoken, locale),
      vocalActingCue: "[warm]",
      headlineText: primaryAccess
        ? toConciseHeadline(primaryAccess, 5)
        : "Connected Daily Access",
      subheadlineText: hookBSub,
      kickerText: hookBKicker,
      blockType: "hook-split",
      durationMs: estimateSpeechDurationMs(hookBSpoken, archetype),
    },
    {
      id: "C",
      label: "Lifestyle & Visual",
      angle: "lifestyle",
      spokenText: hookCSpoken,
      normalizedSpokenText: normalizeSpokenText(hookCSpoken, locale),
      vocalActingCue: "[warm]",
      headlineText: toConciseHeadline(topHighlight ?? hookCHeadlineFallback, 5),
      subheadlineText: hookCSub,
      kickerText: hookCKicker,
      blockType: "hook-classic",
      durationMs: estimateSpeechDurationMs(hookCSpoken, archetype),
    },
  ];
}

interface RawBeatDraft {
  beatRole: SceneBeatRole;
  spokenText: string;
  vocalActingCue: string;
  headlineText?: string;
  subheadlineText?: string;
  kickerText?: string;
  badgeText?: string;
  listItems?: string[];
  specPairs?: SpecPair[];
  blockType: DesignBlockType;
  textZone: TextZoneBand;
  entranceMotion: EntranceMotion;
  durationOverrideMs?: number;
}

function buildArchetypeBeats(
  spec: PropertySpec,
  assets: MediaAsset[],
  locale: LocaleId,
  archetype: CreativeArchetype,
  brandKit: BrandKit,
  hookVariants: HookVariant[],
  seed: number
): RawBeatDraft[] {
  const pack = getLocalePack(locale);
  const isId = locale === "id-ID";
  const loc = spec.location || (isId ? "lokasi strategis" : "prime location");
  const title = spec.title || `${spec.propertyType} ${loc}`;
  const titleForSuper = spec.title
    ? stripRedundantLocation(spec.title, spec.location)
    : isId
      ? `${spec.propertyType || "Hunian"} Siap Huni`
      : `Turnkey ${spec.propertyType || "Residence"}`;
  const specPairs = buildSpecPairs(spec, locale);
  const compactSpecs = buildCompactSpecSummary(spec, locale);
  const primaryAccess = formatPrimaryAccess(spec, locale);
  const accessLabels = spec.accessPoints.map((ap) => {
    if (ap.minutes !== undefined) return `${ap.minutes} ${pack.labels.minutesUnit} · ${ap.label}`;
    if (ap.distanceKm !== undefined) return `${ap.distanceKm} km · ${ap.label}`;
    return ap.label;
  });
  const highlightsList = (spec.highlights.length > 0 ? spec.highlights : spec.facilities).slice(0, 3);
  const agentName = spec.agentName || brandKit.agentName;
  const heroSpaceKicker = isId ? "INTERIOR & RUANG" : "INTERIOR & FLOW";
  const specsKicker = isId ? "DIMENSI & TATA RUANG" : "DIMENSIONS & LAYOUT";
  const certUpper = spec.certificate?.trim().toUpperCase();
  const promoProofKicker = certUpper
    ? isId
      ? `HARGA & LEGALITAS ${certUpper}`
      : `PRICE & TITLE ${certUpper}`
    : pack.labels.price.toUpperCase();
  const promoProofSub =
    spec.promoText?.trim() ||
    spec.installmentDisplay?.trim() ||
    (certUpper
      ? isId
        ? `Sertifikat ${certUpper} Lengkap`
        : `Verified ${certUpper} Title`
      : undefined);
  const pivotedPromoProof = {
    kickerText: certUpper
      ? isId
        ? `LEGALITAS ${certUpper} & PROMO`
        : `${certUpper} TITLE & OFFER`
      : isId
        ? "SKEMA PEMBELIAN"
        : "PURCHASE TERMS",
    headlineText: toConciseHeadline(
      spec.promoText ||
        spec.installmentDisplay ||
        (certUpper
          ? isId
            ? `Sertifikat ${certUpper} Lengkap`
            : `Verified ${certUpper} Title`
          : isId
            ? "Siap AJB & Serah Terima"
            : "Move-In Ready"),
      6
    ),
    subheadlineText:
      spec.promoText && spec.installmentDisplay
        ? spec.installmentDisplay
        : certUpper
          ? isId
            ? `Sertifikat ${certUpper} Siap Transaksi`
            : `Clear ${certUpper} Deed`
          : undefined,
  };
  const locationPinCopy =
    spec.accessPoints.length > 0
      ? {
          kickerText: loc.toUpperCase(),
          headlineText: isId
            ? `Ke ${spec.accessPoints[0].label}`
            : `To ${spec.accessPoints[0].label}`,
          subheadlineText: accessLabels[1] ?? undefined,
        }
      : {
          kickerText: isId ? "LOKASI & AKSES" : "LOCATION & COMMUTE",
          headlineText: toConciseHeadline(loc, 5),
          subheadlineText: undefined,
        };
  const secondaryHighlight =
    highlightsList[1] ?? (isId ? "Ruang Utama Lapang" : "Open Living Pavilion");

  // Choose default opening hook angle best matching each archetype
  const defaultHookByArchetype: Record<CreativeArchetype, HookVariant> = {
    "scroll-stopper-promo": hookVariants[0], // A: Price/Value
    "architectural-luxury": hookVariants[2], // C: Lifestyle/Visual
    "lifestyle-commute": hookVariants[1], // B: Location/Commute
    "investor-spec": hookVariants[0], // A: Price/Value
    "photo-to-reel": hookVariants[2], // C: Lifestyle/Visual
  };
  const hook = defaultHookByArchetype[archetype];

  const heroBigMetric = (() => {
    if (isId && spec.buildingAreaSqm !== undefined) {
      return {
        headline: `${spec.buildingAreaSqm} m²`,
        sub: spec.landAreaSqm !== undefined ? `Luas Bangunan · LT ${spec.landAreaSqm} m²` : "Luas Bangunan",
      };
    }
    if (!isId && spec.areaSqft !== undefined) {
      return {
        headline: `${spec.areaSqft.toLocaleString("en-US")} sqft`,
        sub: spec.bedrooms !== undefined ? `${spec.bedrooms} Beds · ${spec.bathrooms ?? 0} Baths` : "Total Living Area",
      };
    }
    if (spec.bedrooms !== undefined) {
      return {
        headline: isId ? `${spec.bedrooms} KT` : `${spec.bedrooms} Beds`,
        sub:
          spec.bathrooms !== undefined
            ? isId
              ? `${spec.bathrooms} Kamar Mandi`
              : `${spec.bathrooms} Baths`
            : undefined,
      };
    }
    return {
      headline: isId ? "Proporsi Ruang Lega" : "Balanced Floorplan",
      sub: highlightsList[2] ?? undefined,
    };
  })();

  const beats: RawBeatDraft[] = [];

  // Adaptive Cold Open for luxury & lifestyle when high-aesthetic hero footage is available
  // Zero blank frame 0: always open with crisp editorial text while obeying One Fact = One Scene
  const hasColdOpen =
    (archetype === "architectural-luxury" || archetype === "lifestyle-commute") &&
    hasPeakAestheticAsset(assets);
  if (hasColdOpen) {
    const coldSpoken = isId
      ? `[calm] <pause> ${title}, ${loc}.`
      : `[calm] <pause> ${title}, in ${loc}.`;
    const coldKicker =
      archetype === "architectural-luxury"
        ? loc.toUpperCase()
        : (spec.propertyType || (isId ? "HUNIAN" : "RESIDENCE")).toUpperCase();
    const coldSub =
      archetype === "architectural-luxury"
        ? primaryAccess ?? highlightsList[2] ?? undefined
        : highlightsList[0]
          ? toConciseHeadline(highlightsList[0], 6)
          : undefined;
    beats.push({
      beatRole: "cold-open",
      spokenText: coldSpoken,
      vocalActingCue: "[calm]",
      headlineText: toConciseHeadline(titleForSuper, 5),
      subheadlineText: coldSub,
      kickerText: coldKicker,
      blockType: "headline-stack",
      textZone: "top",
      entranceMotion: "fade-rise",
      durationOverrideMs: archetype === "architectural-luxury" ? 3600 : 2800,
    });
  }

  // Hook beat (all 5 archetypes include a dedicated `hook` beat for A/B hook swapping)
  const hookCarriesLocation =
    archetype === "investor-spec" ||
    archetype === "photo-to-reel" ||
    (archetype === "architectural-luxury" && !hasColdOpen);
  const hookKicker = hookCarriesLocation
    ? [spec.propertyType, spec.location].filter(Boolean).join(" · ").toUpperCase() ||
      loc.toUpperCase()
    : hook.kickerText;
  beats.push({
    beatRole: "hook",
    spokenText: hook.spokenText,
    vocalActingCue: hook.vocalActingCue ?? "[warm]",
    headlineText: hook.headlineText,
    subheadlineText: hook.subheadlineText,
    kickerText: hookKicker,
    badgeText: spec.promoText ? (isId ? "PROMO AKTIF" : "FEATURED OFFER") : undefined,
    blockType: hook.blockType,
    textZone: "upper",
    entranceMotion: archetype === "scroll-stopper-promo" ? "pop-spring" : "mask-reveal",
    durationOverrideMs: hook.durationMs,
  });

  // Archetype-specific middle story arc
  if (archetype === "scroll-stopper-promo") {
    const promoSpoken = isId
      ? `[energetic] ${spec.priceDisplay ? `Harga ${spec.priceDisplay}` : "Penawaran terbaik"}${spec.promoText ? `, plus ${spec.promoText}` : ""}${spec.installmentDisplay ? `, cicilan ${spec.installmentDisplay}` : ""}.`
      : `[energetic] ${spec.priceDisplay ? `Priced at ${spec.priceDisplay}` : "Standout value"}${spec.promoText ? ` with ${spec.promoText}` : ""}${spec.installmentDisplay ? `, estimated ${spec.installmentDisplay}` : ""}.`;
    beats.push({
      beatRole: "promo-proof",
      spokenText: promoSpoken,
      vocalActingCue: "[energetic]",
      headlineText: pivotedPromoProof.headlineText,
      subheadlineText: pivotedPromoProof.subheadlineText,
      kickerText: pivotedPromoProof.kickerText,
      badgeText: spec.listingMode === "rent" ? pack.labels.rentBadge : pack.labels.saleBadge,
      blockType: "price-card",
      textZone: "lower",
      entranceMotion: "pop-spring",
    });

    const specSpoken = isId
      ? `[bright] Spesifikasinya padat: ${compactSpecs || `${spec.propertyType} siap huni`} <pause> langsung pakai tanpa renovasi besar.`
      : `[bright] Key numbers at a glance: ${compactSpecs || `turnkey ${spec.propertyType.toLowerCase()}`} <pause> ready to move in.`;
    beats.push({
      beatRole: "specs",
      spokenText: specSpoken,
      vocalActingCue: "[bright]",
      headlineText: isId ? "Spesifikasi Utama" : "Key Specs",
      kickerText: specsKicker,
      specPairs,
      blockType: "spec-chips",
      textZone: "lower",
      entranceMotion: "slide-editorial",
    });

    const locSpoken = isId
      ? `[warm] Berlokasi di ${loc}${accessLabels[0] ? `, cuma ${accessLabels[0]}` : ""}.`
      : `[warm] Positioned in ${loc}${accessLabels[0] ? `, just ${accessLabels[0]}` : ""}.`;
    beats.push({
      beatRole: "location-lifestyle",
      spokenText: locSpoken,
      vocalActingCue: "[warm]",
      headlineText: locationPinCopy.headlineText,
      subheadlineText: locationPinCopy.subheadlineText,
      kickerText: locationPinCopy.kickerText,
      listItems: accessLabels.slice(0, 3),
      blockType: "location-pin",
      textZone: "top",
      entranceMotion: "fade-rise",
    });
  } else if (archetype === "architectural-luxury") {
    const heroSpoken = isId
      ? `[warm] Setiap sudutnya dirancang dengan bukaan lebar dan material hangat <pause> ${highlightsList[1] ?? highlightsList[0] ?? "menciptakan ruang kumpul keluarga yang tenang"}.`
      : `[warm] Generous glazing and tactile materials frame every room <pause> ${highlightsList[1] ?? highlightsList[0] ?? "creating a serene architectural retreat"}.`;
    beats.push({
      beatRole: "hero-space",
      spokenText: heroSpoken,
      vocalActingCue: "[warm]",
      headlineText: toConciseHeadline(secondaryHighlight, 5),
      subheadlineText: spec.highlights[3] ?? highlightsList[2] ?? undefined,
      kickerText: heroSpaceKicker,
      blockType: "headline-stack",
      textZone: "lower",
      entranceMotion: "fade-rise",
    });

    const specSpoken = isId
      ? `[calm] Proporsinya lega: ${compactSpecs || title} <pause> detail legalitas dan ruang tertata rapi.`
      : `[calm] Balanced proportions throughout: ${compactSpecs || title} <pause> crafted for lasting comfort.`;
    beats.push({
      beatRole: "specs",
      spokenText: specSpoken,
      vocalActingCue: "[calm]",
      headlineText: heroBigMetric.headline,
      subheadlineText: heroBigMetric.sub,
      kickerText: specsKicker,
      specPairs,
      blockType: "spec-chips",
      textZone: "upper",
      entranceMotion: "slide-editorial",
    });

    const priceLocSpoken = isId
      ? `[warm] Di ${loc}${spec.priceDisplay ? `, ditawarkan ${spec.priceDisplay}` : ""}${spec.certificate ? ` dengan legalitas ${spec.certificate}` : ""}.`
      : `[warm] Set in ${loc}${spec.priceDisplay ? `, offered at ${spec.priceDisplay}` : ""}.`;
    beats.push({
      beatRole: "promo-proof",
      spokenText: priceLocSpoken,
      vocalActingCue: "[warm]",
      headlineText: spec.priceDisplay || (isId ? "Info Penawaran Unit" : "Unit Offering"),
      subheadlineText: promoProofSub,
      kickerText: promoProofKicker,
      blockType: "price-card",
      textZone: "lower",
      entranceMotion: "mask-reveal",
    });
  } else if (archetype === "lifestyle-commute") {
    const commuteSpoken = isId
      ? `[warm] Dari ${loc}, akses harian serba dekat${accessLabels.length > 0 ? `: ${accessLabels.slice(0, 2).join(", ")}` : ""}.`
      : `[warm] Living in ${loc} keeps every daily stop close${accessLabels.length > 0 ? `: ${accessLabels.slice(0, 2).join(", ")}` : ""}.`;
    beats.push({
      beatRole: "location-lifestyle",
      spokenText: commuteSpoken,
      vocalActingCue: "[warm]",
      headlineText: locationPinCopy.headlineText,
      subheadlineText: locationPinCopy.subheadlineText,
      kickerText: locationPinCopy.kickerText,
      listItems: accessLabels.slice(0, 3),
      blockType: "location-pin",
      textZone: "upper",
      entranceMotion: "slide-editorial",
    });

    const checklistItems = (
      highlightsList.length > 0
        ? highlightsList
        : specPairs.map((p) => `${p.label}: ${p.value}`)
    ).slice(0, 3);
    const livingSpoken = isId
      ? `[conversational] Di dalam rumah, aktivitas keluarga terasa mengalir <pause> ${checklistItems.slice(0, 2).join(" dan ")}.`
      : `[conversational] Inside, daily life flows naturally <pause> featuring ${checklistItems.slice(0, 2).join(" and ")}.`;
    beats.push({
      beatRole: "hero-space",
      spokenText: livingSpoken,
      vocalActingCue: "[conversational]",
      headlineText: isId ? "Nyaman Untuk Keseharian" : "Built for Daily Flow",
      kickerText: heroSpaceKicker,
      listItems: checklistItems,
      blockType: "checklist",
      textZone: "lower",
      entranceMotion: "fade-rise",
    });

    const valueSpoken = isId
      ? `[warm] ${compactSpecs ? `Dengan ${compactSpecs}, ` : ""}${spec.priceDisplay ? `unit ini ditawarkan ${spec.priceDisplay}` : "unit ini siap langsung ditempati"}${spec.installmentDisplay ? `, estimasi cicilan ${spec.installmentDisplay}` : ""}.`
      : `[warm] ${compactSpecs ? `With ${compactSpecs}, ` : ""}${spec.priceDisplay ? `offered at ${spec.priceDisplay}` : "move-in ready today"}${spec.installmentDisplay ? `, around ${spec.installmentDisplay}` : ""}.`;
    beats.push({
      beatRole: "promo-proof",
      spokenText: valueSpoken,
      vocalActingCue: "[warm]",
      headlineText: spec.priceDisplay || (isId ? "Info Penawaran Unit" : "Unit Offering"),
      subheadlineText: promoProofSub,
      kickerText: promoProofKicker,
      blockType: "price-card",
      textZone: "lower",
      entranceMotion: "mask-reveal",
    });
  } else if (archetype === "investor-spec") {
    const bigNumSpoken = isId
      ? `[confident] Lihat angkanya lebih dulu <pause> ${heroBigMetric.headline}, ${heroBigMetric.sub ?? ""} di ${loc}.`
      : `[confident] Start with the fundamentals <pause> ${heroBigMetric.headline}, ${heroBigMetric.sub ?? ""} in ${loc}.`;
    beats.push({
      beatRole: "hero-space",
      spokenText: bigNumSpoken,
      vocalActingCue: "[confident]",
      headlineText: heroBigMetric.headline,
      subheadlineText: heroBigMetric.sub,
      kickerText: heroSpaceKicker,
      blockType: "big-number",
      textZone: "upper",
      entranceMotion: "pop-spring",
    });

    const specSpoken = isId
      ? `[confident] Spesifikasi lengkap: ${compactSpecs || title}${spec.certificate ? `, legalitas ${spec.certificate} aman untuk jangka panjang` : ""}.`
      : `[confident] Full spec sheet: ${compactSpecs || title}${spec.certificate ? `, ${spec.certificate} title verified` : ""}.`;
    beats.push({
      beatRole: "specs",
      spokenText: specSpoken,
      vocalActingCue: "[confident]",
      headlineText: isId ? "Ringkasan Spesifikasi" : "Asset Breakdown",
      kickerText: specsKicker,
      specPairs,
      blockType: "spec-chips",
      textZone: "lower",
      entranceMotion: "slide-editorial",
    });

    const priceSpoken = isId
      ? `[confident] ${spec.priceDisplay ? `Valuasi penawaran ${spec.priceDisplay}` : "Posisi harga kompetitif di kawasan ini"}${spec.promoText ? ` dengan ${spec.promoText}` : ""}${accessLabels[0] ? `, ditopang akses ${accessLabels[0]}` : ""}.`
      : `[confident] ${spec.priceDisplay ? `Asking ${spec.priceDisplay}` : "Competitively positioned in this submarket"}${spec.promoText ? ` with ${spec.promoText}` : ""}${accessLabels[0] ? `, anchored by ${accessLabels[0]}` : ""}.`;
    beats.push({
      beatRole: "promo-proof",
      spokenText: priceSpoken,
      vocalActingCue: "[confident]",
      headlineText: pivotedPromoProof.headlineText,
      subheadlineText: pivotedPromoProof.subheadlineText,
      kickerText: pivotedPromoProof.kickerText,
      blockType: "price-card",
      textZone: "upper",
      entranceMotion: "mask-reveal",
    });
  } else {
    // photo-to-reel
    const tourSpoken = isId
      ? `[warm] Kita telusuri ${title} bingkai demi bingkai <pause> mulai dari area utama yang terang dan lapang.`
      : `[warm] Step through ${title} frame by frame <pause> starting with bright, balanced living spaces.`;
    beats.push({
      beatRole: "hero-space",
      spokenText: tourSpoken,
      vocalActingCue: "[warm]",
      headlineText: toConciseHeadline(
        highlightsList[1] ?? (isId ? "Ruang Utama Lapang" : "Open Living Pavilion"),
        5
      ),
      subheadlineText: highlightsList[2] ?? undefined,
      kickerText: heroSpaceKicker,
      blockType: "headline-stack",
      textZone: "lower",
      entranceMotion: "fade-rise",
    });

    const specSpoken = isId
      ? `[warm] Detail ruangnya jelas: ${compactSpecs || `${spec.propertyType} siap huni`}.`
      : `[warm] Clean layout fundamentals: ${compactSpecs || `turnkey ${spec.propertyType.toLowerCase()}`}.`;
    beats.push({
      beatRole: "specs",
      spokenText: specSpoken,
      vocalActingCue: "[warm]",
      headlineText: isId ? "Detail Ruang" : "Space Highlights",
      kickerText: specsKicker,
      specPairs,
      blockType: "spec-chips",
      textZone: "upper",
      entranceMotion: "slide-editorial",
    });

    if (highlightsList.length > 0) {
      const listSpoken = isId
        ? `[warm] Nilai tambah yang langsung terasa: ${highlightsList.slice(0, 3).join(", ")}.`
        : `[warm] Standout features inside: ${highlightsList.slice(0, 3).join(", ")}.`;
      beats.push({
        beatRole: "location-lifestyle",
        spokenText: listSpoken,
        vocalActingCue: "[warm]",
        headlineText: isId ? "Keunggulan Utama" : "Standout Details",
        kickerText: isId ? "FITUR UNGGULAN" : "STANDOUT FEATURES",
        listItems: highlightsList,
        blockType: "checklist",
        textZone: "lower",
        entranceMotion: "mask-reveal",
      });
    }

    const priceSpoken = isId
      ? `[warm] ${spec.priceDisplay ? `Ditawarkan ${spec.priceDisplay}` : `Berlokasi di ${loc}`}${spec.promoText ? ` dengan ${spec.promoText}` : ""}.`
      : `[warm] ${spec.priceDisplay ? `Offered at ${spec.priceDisplay}` : `Located in ${loc}`}${spec.promoText ? ` with ${spec.promoText}` : ""}.`;
    beats.push({
      beatRole: "promo-proof",
      spokenText: priceSpoken,
      vocalActingCue: "[warm]",
      headlineText: spec.priceDisplay || (isId ? "Info Penawaran Unit" : "Unit Offering"),
      subheadlineText: promoProofSub,
      kickerText: promoProofKicker,
      blockType: "price-card",
      textZone: "lower",
      entranceMotion: "pop-spring",
    });
  }

  // Closing CTA end card (every archetype ends with a mobile-first WhatsApp / Link-in-Bio viewing CTA)
  const ctaSpoken = isId
    ? pickBySeed(
        [
          `[warm] Mau lihat langsung unitnya? <pause> Hubungi ${agentName} lewat WhatsApp di bio untuk jadwal private viewing.`,
          `[warm] Tertarik cek brosur lengkap dan lokasi ${title}? <pause> Chat ${agentName} sekarang via WhatsApp di bio.`,
        ],
        seed
      )
    : pickBySeed(
        [
          `[warm] Ready to walk through in person? <pause> Message ${agentName} on WhatsApp via the link in bio for a private showing.`,
          `[warm] Want the full floorplan and disclosure pack for ${title}? <pause> Tap the WhatsApp link in bio to reach ${agentName}.`,
        ],
        seed
      );

  beats.push({
    beatRole: "cta-end-card",
    spokenText: ctaSpoken,
    vocalActingCue: "[warm]",
    headlineText: isId ? "Jadwalkan Private Viewing" : "Book a Private Showing",
    subheadlineText: isId ? "Chat WhatsApp · Link di Bio" : "Chat on WhatsApp · Link in Bio",
    kickerText: brandKit.agencyName,
    badgeText: pack.labels.contactCta,
    blockType: "agent-end-card",
    textZone: "center",
    entranceMotion: "fade-rise",
  });

  return beats;
}

function buildSocialCaption(
  spec: PropertySpec,
  locale: LocaleId,
  brandKit: BrandKit
): { socialCaptionText: string; hashtags: string[] } {
  const pack = getLocalePack(locale);
  const isId = locale === "id-ID";
  const lines: string[] = [];

  const titleLine = spec.title || `${spec.propertyType}${spec.location ? ` · ${spec.location}` : ""}`;
  lines.push(titleLine);

  if (spec.location) {
    lines.push(`${pack.labels.location}: ${spec.location}`);
  }
  if (spec.priceDisplay) {
    lines.push(`${pack.labels.price}: ${spec.priceDisplay}`);
  }
  const compactSpecs = buildCompactSpecSummary(spec, locale);
  if (compactSpecs) {
    lines.push(isId ? `Spesifikasi: ${compactSpecs}` : `Specs: ${compactSpecs}`);
  }
  if (spec.promoText) {
    lines.push(isId ? `Penawaran: ${spec.promoText}` : `Offer: ${spec.promoText}`);
  }
  if (spec.accessPoints.length > 0) {
    const accessSummary = spec.accessPoints
      .slice(0, 2)
      .map((ap) =>
        ap.minutes !== undefined
          ? `${ap.minutes} ${pack.labels.minutesUnit} ${isId ? "ke" : "to"} ${ap.label}`
          : ap.label
      )
      .join(" | ");
    lines.push(isId ? `Akses: ${accessSummary}` : `Access: ${accessSummary}`);
  }

  const agentName = spec.agentName || brandKit.agentName;
  const agentWa = spec.agentPhoneWhatsapp || brandKit.agentWhatsapp;
  lines.push("");
  lines.push(
    isId
      ? `Info lengkap & jadwal viewing: ${agentName} (${agentWa})`
      : `Private tour & details: ${agentName} (${agentWa})`
  );

  const dynamicTags = new Set<string>(pack.defaultHashtags);
  if (spec.location) {
    const locTag = spec.location
      .replace(/[^A-Za-z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join("");
    if (locTag.length >= 2) {
      dynamicTags.add(`#${locTag}`);
    }
  }
  if (spec.propertyType) {
    const typeTag = spec.propertyType
      .replace(/[^A-Za-z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join("");
    if (typeTag.length >= 2) {
      dynamicTags.add(`#${typeTag}`);
    }
  }

  const hashtags = Array.from(dynamicTags).slice(0, 8);
  return {
    socialCaptionText: lines.join("\n"),
    hashtags,
  };
}

function deduplicateReelSupers(
  scenes: Scene[],
  isId: boolean,
  protectedIndices: Set<number>
): Scene[] {
  const result = scenes.map((s) => ({ ...s }));
  const seenHeadlines = new Set<string>();
  const seenKickers = new Set<string>();

  const fallbackKickers = isId
    ? ["DETAIL UNIT", "ARSITEKTUR", "TATA RUANG", "KELENGKAPAN", "INFO UNIT", "KAWASAN"]
    : ["UNIT DETAILS", "ARCHITECTURE", "SPATIAL PLAN", "SPECIFICATIONS", "LISTING INFO", "NEIGHBORHOOD"];

  const fallbackHeadlinesByRole: Record<SceneBeatRole, string[]> = isId
    ? {
        "cold-open": ["Profil Properti", "Tampilan Fasad"],
        hook: ["Sorotan Utama", "Karakter Hunian"],
        "hero-space": ["Alur Ruang Utama", "Detail Interior"],
        specs: ["Dimensi & Layout", "Ringkasan Ruang"],
        "location-lifestyle": ["Akses Kawasan", "Fasilitas Sekitar"],
        "promo-proof": ["Skema Pembelian", "Legalitas & Promo"],
        "cta-end-card": ["Jadwalkan Private Viewing"],
      }
    : {
        "cold-open": ["Property Profile", "Exterior Showcase"],
        hook: ["Featured Angle", "Residence Highlight"],
        "hero-space": ["Main Living Flow", "Interior Detail"],
        specs: ["Dimensions & Plan", "Space Breakdown"],
        "location-lifestyle": ["Area Connectivity", "Nearby Essentials"],
        "promo-proof": ["Purchase Terms", "Title & Offer"],
        "cta-end-card": ["Book a Private Showing"],
      };

  // Seed protected scenes first (swapped hook & CTA) so they never get overwritten
  for (const idx of protectedIndices) {
    const sc = result[idx];
    if (!sc) continue;
    const h = normalizeSuperKey(sc.headlineText);
    const k = normalizeSuperKey(sc.kickerText);
    if (h) seenHeadlines.add(h);
    if (k) seenKickers.add(k);
  }

  for (let i = 0; i < result.length; i += 1) {
    if (protectedIndices.has(i)) continue;
    const sc = result[i];

    const hKey = normalizeSuperKey(sc.headlineText);
    if (hKey && seenHeadlines.has(hKey)) {
      const subCandidate = sc.subheadlineText?.trim();
      const subKey = normalizeSuperKey(subCandidate);
      if (subCandidate && subKey && !seenHeadlines.has(subKey)) {
        sc.headlineText = subCandidate;
        sc.subheadlineText = undefined;
      } else {
        const pool = fallbackHeadlinesByRole[sc.beatRole] ?? [];
        const replacement =
          pool.find((cand) => !seenHeadlines.has(normalizeSuperKey(cand))) ??
          `${sc.headlineText} · ${i + 1}`;
        sc.headlineText = replacement;
      }
    }
    const finalH = normalizeSuperKey(sc.headlineText);
    if (finalH) seenHeadlines.add(finalH);

    const kKey = normalizeSuperKey(sc.kickerText);
    if (kKey && seenKickers.has(kKey)) {
      const replacement =
        fallbackKickers.find((cand) => !seenKickers.has(normalizeSuperKey(cand))) ??
        `${sc.kickerText} ${i + 1}`;
      sc.kickerText = replacement;
    }
    const finalK = normalizeSuperKey(sc.kickerText);
    if (finalK) seenKickers.add(finalK);
  }

  return result;
}

function extractOwnedLocationSuper(scenes: Scene[], excludeIndex: number): string | undefined {
  for (let i = 0; i < scenes.length; i += 1) {
    if (i === excludeIndex) continue;
    const sc = scenes[i];
    if (sc.blockType === "location-pin") {
      const kicker = sc.kickerText?.trim();
      if (kicker && !/^(lokasi\s*&\s*akses|location\s*&\s*commute)$/i.test(kicker)) {
        return kicker;
      }
      const head = sc.headlineText?.trim();
      if (head) return head;
    }
    if (sc.beatRole === "cold-open") {
      const kicker = sc.kickerText?.trim();
      if (
        kicker &&
        !/^(rumah|villa|apartemen|ruko|kavling|hunian|house|home|residence|apartment|townhouse|condo)$/i.test(
          kicker
        )
      ) {
        return kicker;
      }
    }
  }
  return undefined;
}

export function buildProceduralCreativePlan(input: BuildCreativePlanInput): CreativePlanResult {
  const { assets, locale, archetype, lookId, brandKit, angleSeed = 0 } = input;
  const { spec, warnings } = normalizePropertySpec(input.spec, locale);
  const pack = getLocalePack(locale);

  const hookVariants = buildHookVariants(spec, locale, archetype, angleSeed);
  const rawBeats = buildArchetypeBeats(spec, assets, locale, archetype, brandKit, hookVariants, angleSeed);

  const rawScenes: Scene[] = rawBeats.map((beat, index) => ({
    id: `scene_${index + 1}_${beat.beatRole}`,
    index,
    beatRole: beat.beatRole,
    spokenText: beat.spokenText,
    normalizedSpokenText: normalizeSpokenText(beat.spokenText, locale),
    vocalActingCue: beat.vocalActingCue,
    headlineText: beat.headlineText,
    subheadlineText: beat.subheadlineText,
    kickerText: beat.kickerText,
    badgeText: beat.badgeText,
    listItems: beat.listItems,
    specPairs: beat.specPairs,
    blockType: beat.blockType,
    textZone: beat.textZone,
    entranceMotion: beat.entranceMotion,
    provenance: "intake",
    durationMs: beat.durationOverrideMs ?? estimateSpeechDurationMs(beat.spokenText, archetype),
  }));

  const protectedIndices = new Set<number>();
  const ctaIdx = rawScenes.findIndex((s) => s.beatRole === "cta-end-card");
  if (ctaIdx >= 0) protectedIndices.add(ctaIdx);
  const scenes = deduplicateReelSupers(rawScenes, locale === "id-ID", protectedIndices);

  const { socialCaptionText, hashtags } = buildSocialCaption(spec, locale, brandKit);

  return {
    archetype,
    lookId,
    scenes,
    hookVariants,
    voiceStylePrompt: pack.defaultVoiceStylePrompt(archetype),
    socialCaptionText,
    hashtags,
    warnings,
    usedModel: "procedural-director-v1",
  };
}

/**
 * Replaces the opening `hook` beat (or first scene if no `hook` beat exists) with the
 * selected A/B/C hook variant without mutating the input scenes array.
 */
export function applyHookVariantToScenes(
  scenes: Scene[],
  hookVariants: HookVariant[],
  activeHookId: HookVariantId
): Scene[] {
  const variant = hookVariants.find((h) => h.id === activeHookId);
  if (!variant || scenes.length === 0) {
    return scenes.map((s) => ({ ...s }));
  }

  const hookIndex = scenes.findIndex((s) => s.beatRole === "hook");
  const targetIndex = hookIndex >= 0 ? hookIndex : 0;
  const isId =
    scenes.some((s) =>
      /jadwalkan|spesifikasi|legalitas|harga|unggulan|ruang/i.test(
        `${s.kickerText ?? ""} ${s.headlineText ?? ""}`
      )
    ) || /harga|lokasi|gaya hidup/i.test(variant.label);

  const existingLocation = extractOwnedLocationSuper(scenes, targetIndex);
  const next: Scene[] = scenes.map((scene, idx) => {
    if (idx !== targetIndex) {
      return { ...scene };
    }
    let nextKicker = variant.kickerText;
    let nextSub = variant.subheadlineText;
    if (existingLocation) {
      if (nextKicker && normalizeSuperKey(nextKicker).includes(normalizeSuperKey(existingLocation))) {
        nextKicker =
          stripLocationPhrase(nextKicker, existingLocation) ??
          (variant.angle === "price"
            ? isId
              ? "HARGA PENAWARAN"
              : "LISTED PRICE"
            : variant.angle === "location"
              ? isId
                ? "AKSES HARIAN"
                : "DAILY COMMUTE"
              : isId
                ? "KARAKTER RUANG"
                : "ARCHITECTURAL HIGHLIGHT");
      }
      if (nextSub && normalizeSuperKey(nextSub).includes(normalizeSuperKey(existingLocation))) {
        nextSub = stripLocationPhrase(nextSub, existingLocation);
      }
    }
    return {
      ...scene,
      spokenText: variant.spokenText,
      normalizedSpokenText: variant.normalizedSpokenText,
      vocalActingCue: variant.vocalActingCue ?? scene.vocalActingCue,
      headlineText: variant.headlineText,
      subheadlineText: nextSub,
      kickerText: nextKicker,
      blockType: variant.blockType,
      durationMs: variant.durationMs,
    };
  });

  // Price Single-Home Pivot: if the swapped hook shows the price, pivot downstream promo-proof
  // so price never repeats across two scenes.
  const hookHeadKey = normalizeSuperKey(variant.headlineText);
  if (variant.angle === "price" && hookHeadKey) {
    for (let i = 0; i < next.length; i += 1) {
      if (i === targetIndex) continue;
      const sc = next[i];
      if (sc.beatRole === "promo-proof" && normalizeSuperKey(sc.headlineText) === hookHeadKey) {
        const promoted = sc.subheadlineText?.trim();
        const fallbackOffer = isId ? "Siap AJB & Serah Terima" : "Verified Title & Offer";
        next[i] = {
          ...sc,
          kickerText: isId ? "PROMO & LEGALITAS" : "OFFER & TITLE",
          headlineText:
            promoted && normalizeSuperKey(promoted) !== hookHeadKey ? promoted : fallbackOffer,
          subheadlineText: undefined,
        };
      }
    }
  }

  const protectedIndices = new Set<number>([targetIndex]);
  const ctaIdx = next.findIndex((s) => s.beatRole === "cta-end-card");
  if (ctaIdx >= 0) protectedIndices.add(ctaIdx);

  return deduplicateReelSupers(next, isId, protectedIndices);
}
