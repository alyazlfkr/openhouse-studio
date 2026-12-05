import type { CreativeArchetype } from "@revs/shared-types";
import type { LocalePack, ParsedPriceValue } from "./types.ts";

const EN_ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];

const EN_TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];

function intBelowThousandToEnglish(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;

  if (hundreds > 0) {
    parts.push(`${EN_ONES[hundreds]} hundred`);
  }
  if (rem > 0) {
    if (rem < 20) {
      parts.push(EN_ONES[rem]);
    } else {
      const tens = Math.floor(rem / 10);
      const ones = rem % 10;
      parts.push(ones > 0 ? `${EN_TENS[tens]} ${EN_ONES[ones]}` : EN_TENS[tens]);
    }
  }
  return parts.join(" ");
}

export function integerToEnglishWords(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  const abs = Math.floor(Math.abs(value));
  if (abs === 0) return "zero";

  const prefix = value < 0 ? "minus " : "";
  const scales: Array<{ divisor: number; label: string }> = [
    { divisor: 1_000_000_000_000, label: "trillion" },
    { divisor: 1_000_000_000, label: "billion" },
    { divisor: 1_000_000, label: "million" },
    { divisor: 1_000, label: "thousand" },
  ];

  let remaining = abs;
  const segments: string[] = [];

  for (const { divisor, label } of scales) {
    if (remaining >= divisor) {
      const chunk = Math.floor(remaining / divisor);
      remaining %= divisor;
      segments.push(`${intBelowThousandToEnglish(chunk)} ${label}`);
    }
  }

  if (remaining > 0) {
    segments.push(intBelowThousandToEnglish(remaining));
  }

  return `${prefix}${segments.join(" ")}`;
}

function decimalStringToEnglishWords(rawNumber: string): string {
  const cleaned = rawNumber.trim().replace(/,/g, "");
  if (!cleaned.includes(".")) {
    const parsed = Number.parseInt(cleaned, 10);
    return Number.isNaN(parsed) ? rawNumber : integerToEnglishWords(parsed);
  }
  const [whole, frac] = cleaned.split(".");
  const wholeWords = integerToEnglishWords(Number.parseInt(whole || "0", 10));
  const cleanFrac = (frac ?? "").replace(/0+$/, "");
  if (!cleanFrac) return wholeWords;

  const fracWords = cleanFrac
    .split("")
    .map((digit) => {
      const idx = Number.parseInt(digit, 10);
      return Number.isNaN(idx) ? digit : EN_ONES[idx];
    })
    .join(" ");
  return `${wholeWords} point ${fracWords}`;
}

function formatUsdPrice(amountNumeric: number, options?: { compact?: boolean }): string {
  if (!Number.isFinite(amountNumeric) || amountNumeric <= 0) {
    return "$0";
  }

  const compact = options?.compact ?? false;
  if (compact) {
    if (amountNumeric >= 1_000_000) {
      const millions = amountNumeric / 1_000_000;
      const formatted = Number.isInteger(millions)
        ? String(millions)
        : millions.toFixed(2).replace(/\.?0+$/, "");
      return `$${formatted}M`;
    }
    if (amountNumeric >= 100_000) {
      const thousands = Math.round(amountNumeric / 1_000);
      return `$${thousands}K`;
    }
  }

  const grouped = Math.round(amountNumeric)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `$${grouped}`;
}

function parseUsdPriceToken(rawToken: string): ParsedPriceValue | null {
  const trimmed = rawToken.trim();
  if (!trimmed) return null;

  const scaledMatch = trimmed.match(
    /(?:\$\s*|usd\s*)(\d+(?:\.\d+)?)\s*(trillion|t|billion|b|million|m|thousand|k)\b/i
  );
  if (scaledMatch) {
    const numVal = Number.parseFloat(scaledMatch[1]);
    const unit = scaledMatch[2].toLowerCase();
    if (!Number.isFinite(numVal) || numVal <= 0) return null;

    let multiplier = 1;
    if (unit === "t" || unit === "trillion") multiplier = 1_000_000_000_000;
    else if (unit === "b" || unit === "billion") multiplier = 1_000_000_000;
    else if (unit === "m" || unit === "million") multiplier = 1_000_000;
    else if (unit === "k" || unit === "thousand") multiplier = 1_000;

    return {
      numeric: Math.round(numVal * multiplier),
      display: trimmed,
      isRangeOrApprox: trimmed.includes("+") || trimmed.includes("-"),
    };
  }

  const fullMatch = trimmed.match(/(?:\$\s*|usd\s*)(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/i);
  if (fullMatch) {
    const numeric = Number.parseInt(fullMatch[1].replace(/,/g, ""), 10);
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    return {
      numeric,
      display: trimmed,
      isRangeOrApprox: false,
    };
  }

  return null;
}

function normalizeEnglishSegment(segment: string): string {
  let out = segment;

  // 1. Period suffixes
  out = out.replace(/\/\s*mo\b/gi, " per month");
  out = out.replace(/\/\s*month\b/gi, " per month");
  out = out.replace(/\/\s*yr\b/gi, " per year");
  out = out.replace(/\/\s*year\b/gi, " per year");
  out = out.replace(/\/\s*sqft\b/gi, " per square foot");

  // 2. USD scaled currency: $1.25M, $ 1.2M, $850K, $2B
  out = out.replace(
    /(?:\$\s*|usd\s*)(\d+(?:\.\d+)?)\s*(trillion|t|billion|b|million|m|thousand|k)\b/gi,
    (_m, numRaw: string, unitRaw: string) => {
      const unit = unitRaw.toLowerCase();
      const words = decimalStringToEnglishWords(numRaw);
      if (unit === "t" || unit === "trillion") return `${words} trillion dollars`;
      if (unit === "b" || unit === "billion") return `${words} billion dollars`;
      if (unit === "m" || unit === "million") return `${words} million dollars`;
      return `${words} thousand dollars`;
    }
  );

  // 3. Full USD amounts: $1,250,000, $ 450,000, or $3,500
  out = out.replace(/(?:\$\s*|usd\s*)(\d{1,3}(?:,\d{3})+|\d+)\b/gi, (_m, digits: string) => {
    const val = Number.parseInt(digits.replace(/,/g, ""), 10);
    return `${integerToEnglishWords(val)} dollars`;
  });

  // 4. Area & real estate units
  out = out.replace(
    /\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(?:sq\.?\s*ft\.?|sqft|sf)\b/gi,
    (_m, num: string) => `${decimalStringToEnglishWords(num)} square feet`
  );
  out = out.replace(
    /\b(\d+(?:\.\d+)?)\s*(?:m2|m²|sqm)\b/gi,
    (_m, num: string) => `${decimalStringToEnglishWords(num)} square meters`
  );
  out = out.replace(/\b(\d+)\s*(?:beds?|bd|br)\b/gi, (_m, n: string) => {
    const val = Number.parseInt(n, 10);
    return `${integerToEnglishWords(val)} ${val === 1 ? "bedroom" : "bedrooms"}`;
  });
  out = out.replace(/\b(\d+(?:\.\d+)?)\s*(?:baths?|ba)\b/gi, (_m, n: string) => {
    const val = Number.parseFloat(n);
    return `${decimalStringToEnglishWords(n)} ${val === 1 ? "bathroom" : "bathrooms"}`;
  });
  out = out.replace(/\b(\d+)\s*(?:mins?|minutes?)\b/gi, (_m, n: string) => {
    const val = Number.parseInt(n, 10);
    return `${integerToEnglishWords(val)} ${val === 1 ? "minute" : "minutes"}`;
  });
  out = out.replace(/\b(\d+(?:\.\d+)?)\s*mi\b/gi, (_m, n: string) => {
    const val = Number.parseFloat(n);
    return `${decimalStringToEnglishWords(n)} ${val === 1 ? "mile" : "miles"}`;
  });

  // 5. Common acronyms
  out = out.replace(/\bHOA\b/g, "H O A");
  out = out.replace(/\bAPR\b/g, "A P R");
  out = out.replace(/\bHVAC\b/g, "H V A C");
  out = out.replace(/\bMLS\b/g, "M L S");
  out = out.replace(/\s*&\s*/g, " and ");

  // 6. Percentages and small standalone integers
  out = out.replace(/\b(\d+(?:\.\d+)?)\s*%/g, (_m, num: string) => {
    return `${decimalStringToEnglishWords(num)} percent`;
  });
  out = out.replace(/\b(\d{1,4})\b/g, (_m, num: string) => {
    return integerToEnglishWords(Number.parseInt(num, 10));
  });

  return out.replace(/\s+/g, " ").replace(/\s+([,.;!?])/g, "$1").trim();
}

function normalizeEnglishSpokenText(text: string): string {
  const parts = text.split(/(\[[^\]]+\]|<[^>]+>)/g);
  return parts
    .map((part) => {
      if (/^(\[[^\]]+\]|<[^>]+>)$/.test(part)) {
        return part;
      }
      return normalizeEnglishSegment(part);
    })
    .filter((part) => part.length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .trim();
}

export const enUsLocalePack: LocalePack = {
  locale: "en-US",
  displayName: "English (US / USD)",
  currencySymbol: "$",
  currencyCode: "USD",
  areaUnit: "sqft",
  labels: {
    landArea: "Lot",
    buildingArea: "Living",
    areaSqft: "Area",
    bedrooms: "Beds",
    bathrooms: "Baths",
    carports: "Garage",
    certificate: "Title",
    price: "Price",
    installment: "Est. Payment",
    location: "Location",
    saleBadge: "FOR SALE",
    rentBadge: "FOR LEASE",
    startingFrom: "From",
    minutesUnit: "min",
    contactCta: "Message on WhatsApp for a private tour",
  },
  defaultHashtags: [
    "#RealEstate",
    "#HomeTour",
    "#LuxuryRealEstate",
    "#ModernHomes",
    "#PropertyListing",
  ],
  clichéOpeners: [
    "welcome to your dream home",
    "are you looking for your dream home",
    "step into luxury living",
  ],
  formatPrice: formatUsdPrice,
  parsePriceToken: parseUsdPriceToken,
  normalizeSpokenText: normalizeEnglishSpokenText,
  defaultVoiceStylePrompt(archetype: CreativeArchetype): string {
    switch (archetype) {
      case "scroll-stopper-promo":
        return "Crisp, upbeat American commercial host delivering clear value hooks with rhythmic punch.";
      case "architectural-luxury":
        return "Poised, warm architectural editorial narrator with deliberate breathing room and quiet authority.";
      case "lifestyle-commute":
        return "Approachable, modern neighborhood host with effortless conversational flow and vivid pacing.";
      case "investor-spec":
        return "Sharp, analytical real estate advisor delivering numbers and specs with clean precision.";
      case "photo-to-reel":
        return "Warm, cinematic visual tour narrator gliding smoothly across architectural photography.";
    }
  },
};
