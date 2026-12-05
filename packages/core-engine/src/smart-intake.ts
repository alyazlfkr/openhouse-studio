import {
  createDefaultPropertySpec,
  type AccessPoint,
  type IntakeWarning,
  type ListingMode,
  type LocaleId,
  type PropertySpec,
} from "@revs/shared-types";
import { getLocalePack } from "./locale-packs/index.ts";

export interface SmartIntakeResult {
  spec: PropertySpec;
  warnings: IntakeWarning[];
}

const INTERNAL_CUTOFF_PATTERNS: RegExp[] = [
  /^\s*#{1,6}\s*(?:internal\s+notes?|catatan\s+internal|private\s+notes?|catatan\s+tim)\b.*$/im,
  /^\s*(?:---+|===+)\s*(?:internal(?:\s+notes?)?|catatan\s+internal|private)\b.*$/im,
  /^\s*(?:internal\s+notes?|catatan\s+internal)\s*:\s*.*$/im,
];

/**
 * Strips any internal team notes section (`## Internal notes`, `## Catatan internal`,
 * `--- internal`, etc.) and everything that follows it so private notes never leak
 * into PropertySpec fields, scripts, or exports.
 */
export function stripInternalNotes(rawText: string): {
  publicText: string;
  strippedInternalNotes: boolean;
} {
  const normalized = rawText.replace(/\r\n/g, "\n");
  let cutoffIndex = -1;

  for (const pattern of INTERNAL_CUTOFF_PATTERNS) {
    const match = pattern.exec(normalized);
    if (match && match.index !== undefined) {
      if (cutoffIndex === -1 || match.index < cutoffIndex) {
        cutoffIndex = match.index;
      }
    }
  }

  if (cutoffIndex === -1) {
    return { publicText: normalized.trim(), strippedInternalNotes: false };
  }

  return {
    publicText: normalized.slice(0, cutoffIndex).trim(),
    strippedInternalNotes: true,
  };
}

function cleanLine(line: string): string {
  return line
    .replace(/\*\*/g, "")
    .replace(/^[-*•▪︎◦]\s*/, "")
    .replace(/^\d+[.)]\s*/, "")
    .trim();
}

function extractKeyValue(lines: string[], keys: string[]): string | undefined {
  const escaped = keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`^(?:${escaped.join("|")})\\s*[:=-]\\s*(.+)$`, "i");
  for (const line of lines) {
    const cleaned = cleanLine(line);
    const match = cleaned.match(regex);
    if (match && match[1].trim().length > 0) {
      return match[1].trim();
    }
  }
  return undefined;
}

function detectPropertyType(text: string, locale: LocaleId): string {
  const lower = text.toLowerCase();
  const candidates: Array<[RegExp, string, string]> = [
    [/\bpenthouse\b/i, "Penthouse", "Penthouse"],
    [/\btownhouse\b/i, "Townhouse", "Townhouse"],
    [/\bvilla\b/i, "Villa", "Villa"],
    [/\bruko\b/i, "Ruko", "Shophouse"],
    [/\bapartemen\b|\bapartment\b|\bcondo(?:minium)?\b/i, "Apartemen", "Condo"],
    [/\bkavling\b|\btanah\b|\bland\s+lot\b/i, "Kavling", "Land"],
    [/\bestate\b|\bmansion\b/i, "Rumah Mewah", "Luxury Estate"],
    [/\brumah\b|\bhunian\b|\bcluster\b|\bhouse\b|\bresidence\b|\bhome\b/i, "Rumah", "House"],
  ];

  for (const [pattern, idLabel, enLabel] of candidates) {
    if (pattern.test(lower)) {
      return locale === "id-ID" ? idLabel : enLabel;
    }
  }
  return locale === "id-ID" ? "Rumah" : "House";
}

function detectListingMode(text: string): ListingMode {
  const lower = text.toLowerCase();
  const hasSaleSignal = /\b(dijual|for\s+sale|jual\s+cepat|harga\s+jual|kpr|shm|freehold)\b/i.test(lower);
  const hasRentSignal = /\b(disewa(?:kan)?|for\s+rent|for\s+lease|sewa\s+tahunan|sewa\s+bulanan)\b/i.test(lower);
  if (hasRentSignal && !hasSaleSignal) {
    return "rent";
  }
  return "sale";
}

interface ExtractedPriceCandidate {
  display: string;
  numeric: number;
  line: string;
  isSecondary: boolean;
}

const SECONDARY_PRICE_CONTEXT =
  /\b(cicilan|angsuran|kpr|dp|down\s*payment|booking\s*fee|tanda\s*jadi|utj|cashback|diskon|discount|subsidi|voucher|bonus|hoa|ipl|tax|pajak|est\.?\s*payment|monthly|\/bln|\/bulan|\/mo|\/month|per\s+bulan|per\s+month)\b/i;

function extractPriceCandidates(text: string, locale: LocaleId): ExtractedPriceCandidate[] {
  const pack = getLocalePack(locale);
  const lines = text.split("\n");
  const candidates: ExtractedPriceCandidate[] = [];

  const priceTokenRegex =
    locale === "id-ID"
      ? /(?:rp\.?\s*|idr\s*)(?:\d+(?:[.,]\d+)*\s*(?:triliunan|trilyunan|triliun|trilyun|t-an|t|miliaran|milyaran|m-an|miliar|milyar|m|jutaan|jt-an|juta|jt|ribuan|ribu|rb)\b|\d{1,3}(?:\.\d{3})+|\d{6,})/gi
      : /(?:\$\s*|usd\s*)(?:\d+(?:\.\d+)?\s*(?:trillion|t|billion|b|million|m|thousand|k)\b|\d{1,3}(?:,\d{3})+|\d{4,})/gi;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Also inspect bare Indonesian scaled/full price on a "Harga:" line
    // (e.g., "Harga: 2,5 M-an", "Harga: 2.500.000.000", "Harga: 500000000")
    const matches = Array.from(trimmed.matchAll(priceTokenRegex));
    const tokens = matches.map((m) => ({
      token: m[0].trim(),
      index: m.index ?? 0,
    }));

    const cleanedForKey = cleanLine(trimmed);
    if (
      tokens.length === 0 &&
      locale === "id-ID" &&
      /^(?:harga(?:\s+(?:jual|sewa))?|price|asking\s+price)\s*[:=-]/i.test(cleanedForKey)
    ) {
      const bareMatch = cleanedForKey.match(
        /(\d+(?:[.,]\d+)*\s*(?:triliunan|trilyunan|triliun|trilyun|t-an|t|miliaran|milyaran|m-an|miliar|milyar|m|jutaan|jt-an|juta|jt)\b|\d{1,3}(?:\.\d{3}){2,}|\d{6,})/i
      );
      if (bareMatch) {
        tokens.push({ token: bareMatch[1].trim(), index: bareMatch.index ?? 0 });
      }
    }

    for (const { token, index } of tokens) {
      const parsed = pack.parsePriceToken(token);
      if (!parsed) continue;

      // Check local window around the match (40 chars before & 20 chars after) for installment/DP/cashback context
      const localWindow = trimmed.slice(Math.max(0, index - 40), Math.min(trimmed.length, index + token.length + 24));
      const isSecondary =
        SECONDARY_PRICE_CONTEXT.test(localWindow) ||
        (locale === "id-ID" && parsed.numeric < 50_000_000 && !/sewa/i.test(trimmed)) ||
        (locale === "en-US" && parsed.numeric < 25_000 && !/rent|lease/i.test(trimmed));

      candidates.push({
        display: parsed.display,
        numeric: parsed.numeric,
        line: trimmed,
        isSecondary,
      });
    }
  }

  return candidates;
}

function extractInstallment(text: string, locale: LocaleId): string | undefined {
  const lines = text.split("\n");
  const keyed = extractKeyValue(lines, ["cicilan", "angsuran", "installment", "est payment", "est. payment", "monthly payment"]);
  if (keyed) return keyed;

  if (locale === "id-ID") {
    const match = text.match(
      /(?:cicilan|angsuran|kpr)[^.\n]{0,25}?(rp\.?\s*\d+(?:[.,]\d+)?\s*(?:jutaan|jt-an|juta|jt|ribu|rb)(?:\s*\/\s*(?:bln|bulan))?)/i
    );
    if (match) return match[1].trim();
  } else {
    const match = text.match(/(\$\s*\d{1,3}(?:,\d{3})*(?:\s*\/\s*(?:mo|month)))/i);
    if (match) return match[1].trim();
  }
  return undefined;
}

function parseNumericToken(raw: string, treatThreeDigitDotAsThousands: boolean): number | undefined {
  const token = raw.trim();
  if (!token) return undefined;

  const dotCount = (token.match(/\./g) ?? []).length;
  const commaCount = (token.match(/,/g) ?? []).length;
  let normalized = token;

  if (dotCount > 0 && commaCount > 0) {
    const lastDot = token.lastIndexOf(".");
    const lastComma = token.lastIndexOf(",");
    normalized =
      lastComma > lastDot
        ? token.replace(/\./g, "").replace(",", ".")
        : token.replace(/,/g, "");
  } else if (dotCount > 1) {
    normalized = token.replace(/\./g, "");
  } else if (commaCount > 1) {
    normalized = token.replace(/,/g, "");
  } else if (dotCount === 1) {
    const [whole, frac] = token.split(".");
    normalized =
      treatThreeDigitDotAsThousands && frac.length === 3 && whole !== "0"
        ? `${whole}${frac}`
        : token;
  } else if (commaCount === 1) {
    const [whole, frac] = token.split(",");
    normalized =
      frac.length === 3 && whole !== "0" ? `${whole}${frac}` : `${whole}.${frac}`;
  }

  const val = Number.parseFloat(normalized);
  return Number.isFinite(val) && val >= 0 ? val : undefined;
}

function parseNumberMatch(
  text: string,
  patterns: RegExp[],
  options?: { treatThreeDigitDotAsThousands?: boolean }
): number | undefined {
  const treatDotThousands = options?.treatThreeDigitDotAsThousands ?? true;
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const val = parseNumericToken(match[1], treatDotThousands);
      if (val !== undefined) {
        return val;
      }
    }
  }
  return undefined;
}

function parseIntMatch(text: string, patterns: RegExp[]): number | undefined {
  const num = parseNumberMatch(text, patterns);
  return num !== undefined ? Math.round(num) : undefined;
}

function extractCertificate(text: string): string | undefined {
  const keyed = extractKeyValue(text.split("\n"), ["sertifikat", "legalitas", "certificate", "title"]);
  if (keyed) return keyed;

  const match = text.match(/\b(SHM|SHGB|HGB|AJB|PPJB|Strata\s+Title|Freehold|Fee\s+Simple)\b/i);
  return match ? match[1].toUpperCase().replace(/\s+/g, " ") : undefined;
}

function extractAccessPoints(text: string): AccessPoint[] {
  const results: AccessPoint[] = [];
  const seen = new Set<string>();
  const lines = text.split("\n");

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line) continue;

    // Match: "5 menit ke Tol BSD", "10 min to MRT Station", "8 mins from Downtown"
    const minPattern = /(\d+)\s*(?:menit|mnt|mins?|minutes?)\s*(?:ke|dari|to|from)\s*([^,;|\n]+)/gi;
    for (const match of line.matchAll(minPattern)) {
      const minutes = Number.parseInt(match[1], 10);
      const label = match[2].trim().replace(/[.]+$/, "");
      const key = label.toLowerCase();
      if (label.length >= 2 && !seen.has(key)) {
        seen.add(key);
        results.push({ label, minutes });
      }
    }

    // Match: "2.5 km ke Stasiun KRL", "1.5 miles to Beach"
    const distPattern = /(\d+(?:[.,]\d+)?)\s*(km|miles?|mi)\s*(?:ke|dari|to|from)\s*([^,;|\n]+)/gi;
    for (const match of line.matchAll(distPattern)) {
      const rawDist = Number.parseFloat(match[1].replace(",", "."));
      const unit = match[2].toLowerCase();
      const distanceKm = unit.startsWith("mi") ? Number((rawDist * 1.60934).toFixed(2)) : rawDist;
      const label = match[3].trim().replace(/[.]+$/, "");
      const key = label.toLowerCase();
      if (label.length >= 2 && !seen.has(key)) {
        seen.add(key);
        results.push({ label, distanceKm });
      }
    }
  }

  return results;
}

function extractPromoText(text: string): string | undefined {
  const lines = text.split("\n");
  const keyed = extractKeyValue(lines, ["promo", "bonus", "penawaran", "offer", "incentive", "special offer"]);
  if (keyed) return keyed;

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (
      /\b(promo|free\s+(?:bphtb|ajb|kpr|kanopi|ac|furnish|biaya)|gratis\s+|cashback|diskon|discount|dp\s*0|subsidi|closing\s+cost|special\s+offer|best\s+deal|limited\s+offer)\b/i.test(
        line
      )
    ) {
      return line;
    }
  }
  return undefined;
}

function extractSectionBullets(lines: string[], headingPattern: RegExp): string[] {
  const items: string[] = [];
  let inSection = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (inSection && items.length > 0) inSection = false;
      continue;
    }

    const cleaned = cleanLine(trimmed);
    if (/^#{1,6}\s+/.test(trimmed) || /^[A-Za-z][A-Za-z\s]{1,28}:\s*$/.test(cleaned)) {
      inSection = headingPattern.test(cleaned);
      continue;
    }

    const inlineMatch = cleaned.match(new RegExp(`^${headingPattern.source}\\s*[:=-]\\s*(.+)$`, "i"));
    if (inlineMatch && inlineMatch[1]) {
      const parts = inlineMatch[1]
        .split(/[,;•|]/)
        .map((s) => s.trim())
        .filter((s) => s.length > 1);
      items.push(...parts);
      continue;
    }

    if (inSection && /^[-*•▪︎◦\d]/.test(trimmed)) {
      const cleaned = cleanLine(trimmed);
      if (cleaned.length > 1) items.push(cleaned);
    }
  }

  return Array.from(new Set(items));
}

function extractHighlightsFallback(lines: string[], excludedValues: Set<string>): string[] {
  const highlights: string[] = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!/^[-*•▪︎◦]\s+/.test(trimmed)) continue;
    const cleaned = cleanLine(trimmed);
    if (cleaned.length < 4 || cleaned.length > 110) continue;
    if (/^(?:harga|price|lokasi|location|lt|lb|kt|km|sertifikat|agent|wa|whatsapp|promo)\s*[:=-]/i.test(cleaned)) {
      continue;
    }
    if (excludedValues.has(cleaned.toLowerCase())) continue;
    highlights.push(cleaned);
  }
  return Array.from(new Set(highlights)).slice(0, 8);
}

function extractWhatsappPhone(text: string): string | undefined {
  const keyed = extractKeyValue(text.split("\n"), ["whatsapp", "wa", "phone", "telp", "hp", "contact"]);
  if (keyed) {
    const phoneInKeyed = keyed.match(/(\+?\d[\d\s\-().]{7,18}\d)/);
    if (phoneInKeyed) return phoneInKeyed[1].trim();
  }
  const match = text.match(/(?:wa|whatsapp|hubungi|call|phone)?\s*[:=-]?\s*((?:\+62|08|\+1)[\d\s\-().]{7,16}\d)/i);
  return match ? match[1].trim() : undefined;
}

const VAGUE_PROMO_PHRASES =
  /\b(promo\s+(?:menarik|spesial|special|terbatas|heboh|akhir\s+tahun|terbaik)|diskon\s+(?:menarik|spesial|special|besar)|harga\s+promo|bonus\s+(?:menarik|spesial|langsung)|special\s+(?:offer|promo|deal)|limited\s+(?:promo|offer|deal)|best\s+deal|great\s+promo)\b/i;

const CONCRETE_PROMO_EVIDENCE =
  /(\d+\s*%|(?:rp\.?\s*|idr\s*|\$)\s*\d|\b0\s*%|dp\s*0|free\s+(?:bphtb|ajb|kpr|biaya|kanopi|ac|smart\s*lock|kitchen|furnish|closing|hoa)|gratis\s+(?:bphtb|ajb|kpr|biaya|kanopi|ac|furnish|ipl)|cashback\s+\d|subsidi\s+(?:dp|biaya|bunga)\s+\d|\d+\s*(?:juta|jt|miliar|k|bulan|tahun|months?|years?)|closing\s+cost\s+credit)/i;

function evaluateSpecWarnings(
  spec: PropertySpec,
  locale: LocaleId,
  priceCandidates: ExtractedPriceCandidate[],
  rawPublicText?: string
): IntakeWarning[] {
  const warnings: IntakeWarning[] = [];

  // 1. Missing price
  if (!spec.priceDisplay.trim() && (spec.priceNumeric === undefined || spec.priceNumeric <= 0)) {
    warnings.push({
      code: "MISSING_PRICE",
      severity: "warning",
      field: "priceDisplay",
      message:
        locale === "id-ID"
          ? "Harga properti belum diisi. Tambahkan harga agar hook dan kartu harga lebih meyakinkan."
          : "Property price is missing. Add a price so the hook and price card can highlight concrete value.",
    });
  }

  // 2. Missing location
  if (!spec.location.trim()) {
    warnings.push({
      code: "MISSING_LOCATION",
      severity: "warning",
      field: "location",
      message:
        locale === "id-ID"
          ? "Lokasi properti belum diisi. Tambahkan kawasan/kota untuk hook lokasi dan pin peta."
          : "Property location is missing. Add a neighborhood or city for location callouts.",
    });
  }

  // 3. Conflicting primary prices in raw text
  const primaryPrices = priceCandidates.filter((c) => !c.isSecondary);
  if (primaryPrices.length >= 2) {
    const uniqueBuckets: ExtractedPriceCandidate[] = [];
    for (const candidate of primaryPrices) {
      const alreadyMatched = uniqueBuckets.some((existing) => {
        const diffRatio = Math.abs(existing.numeric - candidate.numeric) / Math.max(existing.numeric, candidate.numeric);
        return diffRatio <= 0.02;
      });
      if (!alreadyMatched) {
        uniqueBuckets.push(candidate);
      }
    }

    if (uniqueBuckets.length >= 2) {
      const list = uniqueBuckets.map((b) => b.display).join(" vs ");
      warnings.push({
        code: "PRICE_CONFLICT",
        severity: "warning",
        field: "priceDisplay",
        message:
          locale === "id-ID"
            ? `Ditemukan lebih dari satu harga berbeda dalam teks (${list}). Pastikan harga utama yang dipakai sudah benar.`
            : `Multiple conflicting prices detected in listing text (${list}). Verify which headline price should appear on screen.`,
      });
    }
  }

  // 4. Vague promo terms without concrete number or specific benefit
  // Evaluate strictly on promoText and promo-specific lines so the listing's own price line
  // does not masquerade as concrete promo evidence.
  const promoLines = (rawPublicText ?? "")
    .split("\n")
    .filter((line) =>
      /\b(promo|bonus|penawaran|offer|incentive|diskon|discount|cashback|free|gratis|subsidi)\b/i.test(line)
    );
  const promoSource = [spec.promoText ?? "", ...promoLines].filter(Boolean).join("\n");
  if (VAGUE_PROMO_PHRASES.test(promoSource) && !CONCRETE_PROMO_EVIDENCE.test(promoSource)) {
    warnings.push({
      code: "VAGUE_PROMO",
      severity: "warning",
      field: "promoText",
      message:
        locale === "id-ID"
          ? "Teks promo masih terlalu umum tanpa angka atau manfaat konkret (mis. Free BPHTB, DP 0%, atau Cashback Rp 50 Juta)."
          : "Promo wording is vague without a concrete figure or benefit (e.g., 2% closing credit, $10K off, or zero HOA for 1 year).",
    });
  }

  return warnings;
}

export function parsePropertyListingText(rawText: string, locale: LocaleId): SmartIntakeResult {
  const pack = getLocalePack(locale);
  const { publicText } = stripInternalNotes(rawText);
  const lines = publicText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Title: prefer explicit key, then markdown H1/H2, then first clean line
  const keyedTitle = extractKeyValue(lines, ["title", "judul", "nama properti", "properti", "property"]);
  const headingLine = lines.find((l) => /^#{1,2}\s+/.test(l))?.replace(/^#{1,2}\s+/, "").trim();
  const firstFallback = lines.find((l) => !/^(?:harga|price|lokasi|location|lt|lb|kt|km)\s*[:=-]/i.test(l));
  const title = keyedTitle ?? headingLine ?? (firstFallback ? cleanLine(firstFallback).slice(0, 80) : "");

  // Location
  let location =
    extractKeyValue(lines, ["lokasi", "location", "alamat", "address", "area", "kawasan", "kota", "city"]) ?? "";
  if (!location) {
    const inlineLoc = publicText.match(
      locale === "id-ID"
        ? /\b(?:di|kawasan|area)\s+([A-Z][A-Za-z0-9\s-]{2,36})(?=[,.\n]|$)/
        : /\b(?:in|located\s+in)\s+([A-Z][A-Za-z0-9\s,-]{2,40})(?=[.\n]|$)/
    );
    if (inlineLoc) {
      location = inlineLoc[1].trim();
    } else if (locale === "id-ID") {
      const lowerLoc = publicText.match(
        /\b(?:di|kawasan|area)\s+([a-z][a-z0-9\s-]{2,32}?)(?=\s+(?:harga|rp\.?|idr|lt|lb|kt|km|shm|hgb|mulai|dekat|siap|hanya|cuma|dengan|yang)\b|[,.\n|;]|$)/i
      );
      if (lowerLoc) {
        location = lowerLoc[1].trim();
      }
    }
  }

  // Price extraction (prefer primary non-secondary & keyed Harga:/Price: over secondary DP/Cicilan/Cashback)
  const priceCandidates = extractPriceCandidates(publicText, locale);
  const primaryNonSecondary = priceCandidates.find((c) => !c.isSecondary);
  const keyedPrice = extractKeyValue(lines, ["harga", "price", "asking price", "harga jual", "harga sewa"]);
  const parsedKeyedPrice = keyedPrice ? pack.parsePriceToken(keyedPrice) : null;

  let priceDisplay = "";
  let priceNumeric: number | undefined;

  if (parsedKeyedPrice && (!primaryNonSecondary || primaryNonSecondary.isSecondary)) {
    priceDisplay = parsedKeyedPrice.display;
    priceNumeric = parsedKeyedPrice.numeric;
  } else if (primaryNonSecondary) {
    priceDisplay = primaryNonSecondary.display;
    priceNumeric = primaryNonSecondary.numeric;
  } else if (keyedPrice) {
    priceDisplay = keyedPrice;
  } else if (priceCandidates[0]) {
    priceDisplay = priceCandidates[0].display;
    priceNumeric = priceCandidates[0].numeric;
  }

  const installmentDisplay = extractInstallment(publicText, locale);
  const propertyType = detectPropertyType(publicText, locale);
  const listingMode = detectListingMode(publicText);

  const landAreaSqm = parseNumberMatch(
    publicText,
    [
      /\bLT\s*[:=]?\s*(\d+(?:[.,]\d+)*)\s*(?:m2|m²)?\b/i,
      /\bluas\s+tanah\s*[:=]?\s*(\d+(?:[.,]\d+)*)\s*(?:m2|m²)?\b/i,
      /\blot(?:\s+size)?\s*[:=]?\s*(\d+(?:[.,]\d+)*)\s*(?:m2|m²|sqm)\b/i,
    ],
    { treatThreeDigitDotAsThousands: true }
  );
  const buildingAreaSqm = parseNumberMatch(
    publicText,
    [
      /\bLB\s*[:=]?\s*(\d+(?:[.,]\d+)*)\s*(?:m2|m²)?\b/i,
      /\bluas\s+bangunan\s*[:=]?\s*(\d+(?:[.,]\d+)*)\s*(?:m2|m²)?\b/i,
    ],
    { treatThreeDigitDotAsThousands: true }
  );
  const areaSqft = parseNumberMatch(
    publicText,
    [
      /\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|sqft|sf)\b/i,
      /\barea\s*[:=]?\s*(\d{1,3}(?:,\d{3})+|\d+)\s*(?:sq\.?\s*ft\.?|sqft)\b/i,
    ],
    { treatThreeDigitDotAsThousands: false }
  );

  // Strip explicit kilometer distance phrases before scanning bathroom `KM` tokens
  const textWithoutKmDistances = publicText
    .replace(/\b\d+(?:[.,]\d+)?\s*km\b(?=\s*(?:ke|dari|to|from)\b)/gi, " ")
    .replace(
      /\b(?:jarak(?:nya)?|berjarak|radius|sejauh|sekitar)\s+\d+(?:[.,]\d+)?\s*km\b/gi,
      " "
    );

  const bedrooms = parseIntMatch(publicText, [
    /\b(\d+)\s*(?:\+\s*\d+\s*)?(?:KT|kamar\s+tidur|beds?|bedrooms?|br|bd)\b/i,
    /\b(?:KT|kamar\s+tidur|bedrooms?|beds?)\s*[:=]?\s*(\d+)\b/i,
  ]);
  const bathrooms = parseIntMatch(textWithoutKmDistances, [
    /\b(\d+)\s*(?:\+\s*\d+\s*)?(?:kamar\s+mandi|baths?|bathrooms?|ba)\b/i,
    /\b(?:kamar\s+mandi|bathrooms?|baths?)\s*[:=]?\s*(\d+)\b/i,
    /\b(\d+)\s*(?:\+\s*\d+\s*)?KM\b(?!\s*(?:ke|dari|to|from)\b)/,
    /\bKM\s*[:=]\s*(\d+)\b/i,
    /\bKM\s+(\d+)\b/,
    /\b\d+(?:\s*\+\s*\d+)?\s*(?:kt|kamar\s+tidur)\s*(?:[,/&+•-]|\bdan\b)?\s*(\d+)(?:\s*\+\s*\d+)?\s*km\b(?!\s*(?:ke|dari|to|from)\b)/i,
  ]);
  const carports = parseIntMatch(publicText, [
    /\b(?:carport|garasi|garage)\s*[:=]?\s*(\d+)\b/i,
    /\b(\d+)\s*(?:car\s+garage|carport|garasi|mobil)\b/i,
  ]);

  const certificate = extractCertificate(publicText);
  const accessPoints = extractAccessPoints(publicText);
  const promoText = extractPromoText(publicText);

  const facilities = extractSectionBullets(lines, /(?:fasilitas|facilities|amenities)/i);
  const explicitHighlights = extractSectionBullets(lines, /(?:keunggulan|highlights?|fitur|features?)/i);
  const excludedSet = new Set(facilities.map((f) => f.toLowerCase()));
  const highlights =
    explicitHighlights.length > 0
      ? explicitHighlights
      : extractHighlightsFallback(lines, excludedSet);

  const agentName = extractKeyValue(lines, ["agent", "agen", "marketing", "advisor", "broker", "kontak"]);
  const agentPhoneWhatsapp = extractWhatsappPhone(publicText);

  const spec = createDefaultPropertySpec({
    title,
    propertyType,
    listingMode,
    location,
    priceDisplay,
    priceNumeric,
    installmentDisplay,
    landAreaSqm,
    buildingAreaSqm,
    areaSqft,
    bedrooms,
    bathrooms,
    carports,
    certificate,
    highlights,
    facilities,
    accessPoints,
    promoText,
    agentName,
    agentPhoneWhatsapp,
    rawSourceText: publicText,
  });

  const warnings = evaluateSpecWarnings(spec, locale, priceCandidates, publicText);
  return { spec, warnings };
}

function sanitizeNonNegativeNumber(value: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return value;
}

function sanitizeNonNegativeInt(value: number | undefined): number | undefined {
  const clean = sanitizeNonNegativeNumber(value);
  return clean !== undefined ? Math.round(clean) : undefined;
}

export function normalizePropertySpec(
  input: Partial<PropertySpec>,
  locale: LocaleId
): SmartIntakeResult {
  const pack = getLocalePack(locale);

  // Sanitize rawSourceText if caller provided it with internal notes attached
  const sanitizedRaw = input.rawSourceText ? stripInternalNotes(input.rawSourceText).publicText : undefined;

  let priceDisplay = (input.priceDisplay ?? "").trim();
  let priceNumeric = sanitizeNonNegativeNumber(input.priceNumeric);

  if (priceDisplay) {
    const parsed = pack.parsePriceToken(priceDisplay);
    if (parsed) {
      priceNumeric = parsed.numeric;
    }
  } else if (priceNumeric !== undefined && priceNumeric > 0) {
    priceDisplay = pack.formatPrice(priceNumeric, { compact: true });
  }

  const dedupeStrings = (arr?: string[]) =>
    Array.from(new Set((arr ?? []).map((s) => s.trim()).filter((s) => s.length > 0)));

  const spec = createDefaultPropertySpec({
    ...input,
    title: (input.title ?? "").trim(),
    propertyType: (input.propertyType ?? (locale === "id-ID" ? "Rumah" : "House")).trim(),
    listingMode: input.listingMode ?? "sale",
    location: (input.location ?? "").trim(),
    priceDisplay,
    priceNumeric,
    landAreaSqm: sanitizeNonNegativeNumber(input.landAreaSqm),
    buildingAreaSqm: sanitizeNonNegativeNumber(input.buildingAreaSqm),
    areaSqft: sanitizeNonNegativeNumber(input.areaSqft),
    bedrooms: sanitizeNonNegativeInt(input.bedrooms),
    bathrooms: sanitizeNonNegativeInt(input.bathrooms),
    carports: sanitizeNonNegativeInt(input.carports),
    installmentDisplay: input.installmentDisplay?.trim() || undefined,
    certificate: input.certificate?.trim() || undefined,
    highlights: dedupeStrings(input.highlights),
    facilities: dedupeStrings(input.facilities),
    accessPoints: (input.accessPoints ?? [])
      .map((ap) => ({
        label: ap.label.trim(),
        minutes: sanitizeNonNegativeNumber(ap.minutes),
        distanceKm: sanitizeNonNegativeNumber(ap.distanceKm),
      }))
      .filter((ap) => ap.label.length > 0),
    promoText: input.promoText?.trim() || undefined,
    agentName: input.agentName?.trim() || undefined,
    agentPhoneWhatsapp: input.agentPhoneWhatsapp?.trim() || undefined,
    rawSourceText: sanitizedRaw,
  });

  const priceCandidates = sanitizedRaw ? extractPriceCandidates(sanitizedRaw, locale) : [];
  const warnings = evaluateSpecWarnings(spec, locale, priceCandidates, sanitizedRaw);

  return { spec, warnings };
}
