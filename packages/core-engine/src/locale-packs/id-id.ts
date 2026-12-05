import type { CreativeArchetype } from "@revs/shared-types";
import type { LocalePack, ParsedPriceValue } from "./types.ts";

const ID_UNITS = [
  "nol",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
];

function intBelowThousandToIndonesian(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const remainder = n % 100;

  if (hundreds === 1) {
    parts.push("seratus");
  } else if (hundreds > 1) {
    parts.push(`${ID_UNITS[hundreds]} ratus`);
  }

  if (remainder > 0) {
    if (remainder < 10) {
      parts.push(ID_UNITS[remainder]);
    } else if (remainder === 10) {
      parts.push("sepuluh");
    } else if (remainder === 11) {
      parts.push("sebelas");
    } else if (remainder < 20) {
      parts.push(`${ID_UNITS[remainder - 10]} belas`);
    } else {
      const tens = Math.floor(remainder / 10);
      const ones = remainder % 10;
      parts.push(`${ID_UNITS[tens]} puluh`);
      if (ones > 0) {
        parts.push(ID_UNITS[ones]);
      }
    }
  }

  return parts.join(" ");
}

export function integerToIndonesianWords(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  const abs = Math.floor(Math.abs(value));
  if (abs === 0) return "nol";

  const prefix = value < 0 ? "minus " : "";
  const scales: Array<{ divisor: number; label: string }> = [
    { divisor: 1_000_000_000_000, label: "triliun" },
    { divisor: 1_000_000_000, label: "miliar" },
    { divisor: 1_000_000, label: "juta" },
    { divisor: 1_000, label: "ribu" },
  ];

  let remaining = abs;
  const segments: string[] = [];

  for (const { divisor, label } of scales) {
    if (remaining >= divisor) {
      const chunk = Math.floor(remaining / divisor);
      remaining %= divisor;
      if (divisor === 1_000 && chunk === 1 && segments.length === 0) {
        segments.push("seribu");
      } else {
        segments.push(`${intBelowThousandToIndonesian(chunk)} ${label}`);
      }
    }
  }

  if (remaining > 0) {
    segments.push(intBelowThousandToIndonesian(remaining));
  }

  return `${prefix}${segments.join(" ")}`;
}

function decimalStringToIndonesianWords(
  rawNumber: string,
  options?: { treatThreeDigitDotAsThousands?: boolean }
): string {
  const trimmed = rawNumber.trim();
  const treatDotThousands = options?.treatThreeDigitDotAsThousands ?? false;

  // Multi-dot thousands like 1.200.000
  if (/^\d{1,3}(?:\.\d{3}){2,}$/.test(trimmed)) {
    const parsed = Number.parseInt(trimmed.replace(/\./g, ""), 10);
    return Number.isNaN(parsed) ? rawNumber : integerToIndonesianWords(parsed);
  }

  // Single 3-digit dot thousands like LT 1.200 m2 or Rp 1.500 Juta
  if (treatDotThousands && /^[1-9]\d{0,2}\.\d{3}$/.test(trimmed)) {
    const parsed = Number.parseInt(trimmed.replace(/\./g, ""), 10);
    return Number.isNaN(parsed) ? rawNumber : integerToIndonesianWords(parsed);
  }

  // Both dots and comma (e.g. 1.200,5) -> dots are thousands, comma is decimal
  const normalized =
    trimmed.includes(".") && trimmed.includes(",")
      ? trimmed.replace(/\./g, "").replace(",", ".")
      : trimmed.replace(",", ".");

  if (!normalized.includes(".")) {
    const parsed = Number.parseInt(normalized.replace(/\./g, ""), 10);
    return Number.isNaN(parsed) ? rawNumber : integerToIndonesianWords(parsed);
  }

  const [wholePart, fracPart] = normalized.split(".");
  const wholeInt = Number.parseInt(wholePart || "0", 10);
  const wholeWords = Number.isNaN(wholeInt) ? wholePart : integerToIndonesianWords(wholeInt);
  const cleanFrac = (fracPart ?? "").replace(/0+$/, "");
  if (!cleanFrac) return wholeWords;

  const fracWords = cleanFrac
    .split("")
    .map((digit) => {
      const idx = Number.parseInt(digit, 10);
      return Number.isNaN(idx) ? digit : ID_UNITS[idx];
    })
    .join(" ");

  return `${wholeWords} koma ${fracWords}`;
}

function parseIndonesianScaledNumber(rawNum: string, unit: string): number {
  const trimmed = rawNum.trim();
  const hasDot = trimmed.includes(".");
  const hasComma = trimmed.includes(",");

  if (hasDot && hasComma) {
    const lastDot = trimmed.lastIndexOf(".");
    const lastComma = trimmed.lastIndexOf(",");
    if (lastComma > lastDot) {
      return Number.parseFloat(trimmed.replace(/\./g, "").replace(",", "."));
    }
    return Number.parseFloat(trimmed.replace(/,/g, ""));
  }

  if ((trimmed.match(/\./g) ?? []).length > 1) {
    return Number.parseFloat(trimmed.replace(/\./g, ""));
  }
  if ((trimmed.match(/,/g) ?? []).length > 1) {
    return Number.parseFloat(trimmed.replace(/,/g, ""));
  }

  if (hasDot) {
    const [whole, frac] = trimmed.split(".");
    const isSmallUnit = unit.startsWith("j") || unit.startsWith("r");
    if (isSmallUnit && frac.length === 3 && whole !== "0") {
      return Number.parseFloat(`${whole}${frac}`);
    }
    return Number.parseFloat(trimmed);
  }

  return Number.parseFloat(trimmed.replace(",", "."));
}

function ensureRupiahPrefix(raw: string): string {
  return /^(?:rp\.?|idr)\b/i.test(raw) ? raw : `Rp ${raw}`;
}

function formatIdrPrice(amountNumeric: number, options?: { compact?: boolean }): string {
  if (!Number.isFinite(amountNumeric) || amountNumeric <= 0) {
    return "Rp 0";
  }

  const compact = options?.compact ?? true;
  if (compact) {
    if (amountNumeric >= 1_000_000_000_000) {
      const trillions = amountNumeric / 1_000_000_000_000;
      const formatted = Number.isInteger(trillions)
        ? String(trillions)
        : trillions.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
      return `Rp ${formatted} T`;
    }
    if (amountNumeric >= 1_000_000_000) {
      const billions = amountNumeric / 1_000_000_000;
      const formatted = Number.isInteger(billions)
        ? String(billions)
        : billions.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
      return `Rp ${formatted} M`;
    }
    if (amountNumeric >= 1_000_000) {
      const millions = amountNumeric / 1_000_000;
      const formatted = Number.isInteger(millions)
        ? String(millions)
        : millions.toFixed(1).replace(/\.?0+$/, "").replace(".", ",");
      return `Rp ${formatted} Juta`;
    }
  }

  const grouped = Math.round(amountNumeric)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `Rp ${grouped}`;
}

function parseIdrPriceToken(rawToken: string): ParsedPriceValue | null {
  const trimmed = rawToken.trim();
  if (!trimmed) return null;

  // Match patterns like: Rp 2,5 M-an | Rp 1,5 T | Rp 1.500 Juta | RP 2,5 M | IDR 850 Juta
  const scaledMatch = trimmed.match(
    /(?:rp\.?\s*|idr\s*)?(\d+(?:[.,]\d+)*)\s*(triliunan|trilyunan|triliun|trilyun|t-an|t|miliaran|milyaran|m-an|man|miliar|milyar|m|jutaan|jt-an|juta|jt|ribuan|ribu|rb)\b/i
  );
  if (scaledMatch) {
    const unit = scaledMatch[2].toLowerCase();
    const numVal = parseIndonesianScaledNumber(scaledMatch[1], unit);
    if (!Number.isFinite(numVal) || numVal <= 0) return null;

    const isApprox = unit.endsWith("-an") || unit.endsWith("an");
    let multiplier = 1;
    if (unit.startsWith("t")) {
      multiplier = 1_000_000_000_000;
    } else if (unit.startsWith("m")) {
      multiplier = 1_000_000_000;
    } else if (unit.startsWith("j")) {
      multiplier = 1_000_000;
    } else if (unit.startsWith("r")) {
      multiplier = 1_000;
    }

    const numeric = Math.round(numVal * multiplier);
    return {
      numeric,
      display: ensureRupiahPrefix(trimmed),
      isRangeOrApprox: isApprox,
    };
  }

  // Full Indonesian rupiah with dot separators: Rp 1.500.000.000 or bare 2.500.000.000
  const fullMatch = trimmed.match(
    /(?:(?:rp\.?\s*|idr\s*)(\d{1,3}(?:\.\d{3})+)|^(\d{1,3}(?:\.\d{3}){2,}))(?:,\d{1,2})?/i
  );
  if (fullMatch) {
    const rawDigits = fullMatch[1] ?? fullMatch[2];
    const digits = rawDigits.replace(/\./g, "");
    const numeric = Number.parseInt(digits, 10);
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    return {
      numeric,
      display: ensureRupiahPrefix(trimmed),
      isRangeOrApprox: false,
    };
  }

  // Dotless Indonesian rupiah amounts: Rp 500000000 or bare 500000000 (6+ digits)
  const dotlessMatch = trimmed.match(
    /(?:(?:rp\.?\s*|idr\s*)(\d{6,})|^(\d{6,}))(?:[.,]\d{1,2})?\b/i
  );
  if (dotlessMatch) {
    const rawDigits = dotlessMatch[1] ?? dotlessMatch[2];
    const numeric = Number.parseInt(rawDigits, 10);
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    return {
      numeric,
      display: ensureRupiahPrefix(trimmed),
      isRangeOrApprox: false,
    };
  }

  return null;
}

function normalizeIndonesianSegment(segment: string): string {
  let out = segment;

  // 1. Period suffixes attached to currency or numbers: /bln, /thn
  out = out.replace(/\/\s*bln\b/gi, " per bulan");
  out = out.replace(/\/\s*bulan\b/gi, " per bulan");
  out = out.replace(/\/\s*thn\b/gi, " per tahun");
  out = out.replace(/\/\s*tahun\b/gi, " per tahun");

  // 2. Currency with Triliun / M-an / Miliar / Juta / Ribu
  out = out.replace(
    /\b(?:rp\.?\s*|idr\s*)(\d+(?:[.,]\d+)*)\s*(triliunan|trilyunan|triliun|trilyun|t-an|t|miliaran|milyaran|m-an|miliar|milyar|m|jutaan|jt-an|juta|jt|ribuan|ribu|rb)(?=\b|[\s,.;!?/]|$)/gi,
    (_m, numRaw: string, unitRaw: string) => {
      const unit = unitRaw.toLowerCase();
      const isSmallUnit = unit.startsWith("j") || unit.startsWith("r");
      const spokenNum = decimalStringToIndonesianWords(numRaw, {
        treatThreeDigitDotAsThousands: isSmallUnit,
      });
      if (unit === "t-an" || unit === "triliunan" || unit === "trilyunan") {
        return `${spokenNum} triliunan rupiah`;
      }
      if (unit === "t" || unit === "triliun" || unit === "trilyun") {
        return `${spokenNum} triliun rupiah`;
      }
      if (unit === "m-an" || unit === "miliaran" || unit === "milyaran") {
        return `${spokenNum} miliaran rupiah`;
      }
      if (unit === "m" || unit === "miliar" || unit === "milyar") {
        return `${spokenNum} miliar rupiah`;
      }
      if (unit === "jutaan" || unit === "jt-an") {
        return `${spokenNum} jutaan rupiah`;
      }
      if (unit === "jt" || unit === "juta") {
        return `${spokenNum} juta rupiah`;
      }
      if (unit === "ribuan") {
        return `${spokenNum} ribuan rupiah`;
      }
      return `${spokenNum} ribu rupiah`;
    }
  );

  // 3. Full dot-separated Rp amounts: Rp 2.500.000.000
  out = out.replace(/\b(?:rp\.?\s*|idr\s*)(\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?/gi, (_m, rawDigits: string) => {
    const val = Number.parseInt(rawDigits.replace(/\./g, ""), 10);
    return `${integerToIndonesianWords(val)} rupiah`;
  });

  // 4. Plain Rp + integer: Rp 500
  out = out.replace(/\b(?:rp\.?\s*|idr\s*)(\d+)\b/gi, (_m, rawDigits: string) => {
    const val = Number.parseInt(rawDigits, 10);
    return `${integerToIndonesianWords(val)} rupiah`;
  });

  // 5. Bare scaled Indonesian currency tokens without Rp prefix (e.g., "1,5 Triliun", "2,5 M-an", "850 Jt")
  out = out.replace(
    /\b(\d+(?:[.,]\d+)*)\s*(triliunan|trilyunan|triliun|trilyun|m-an|miliaran|milyaran|miliar|milyar|jt-an|jutaan|juta|jt)(?=\b|[\s,.;!?/]|$)/gi,
    (_m, numRaw: string, unitRaw: string) => {
      const unit = unitRaw.toLowerCase();
      const isSmallUnit = unit.startsWith("j");
      const spokenNum = decimalStringToIndonesianWords(numRaw, {
        treatThreeDigitDotAsThousands: isSmallUnit,
      });
      if (unit === "triliunan" || unit === "trilyunan") {
        return `${spokenNum} triliunan`;
      }
      if (unit === "triliun" || unit === "trilyun") {
        return `${spokenNum} triliun`;
      }
      if (unit === "m-an" || unit === "miliaran" || unit === "milyaran") {
        return `${spokenNum} miliaran`;
      }
      if (unit === "miliar" || unit === "milyar") {
        return `${spokenNum} miliar`;
      }
      if (unit === "jt-an" || unit === "jutaan") {
        return `${spokenNum} jutaan`;
      }
      return `${spokenNum} juta`;
    }
  );

  // 5b. Kilometer distances MUST run BEFORE KM bathroom abbreviations
  // Handles both "5 km ke Stasiun" and "5 KM ke Tol", plus distance phrases like "jarak 3 km"
  out = out.replace(
    /\b(\d+(?:[.,]\d+)?)\s*km\b(?=\s*(?:ke|dari|to|from)\b)/gi,
    (_m, num: string) => `${decimalStringToIndonesianWords(num)} kilometer`
  );
  out = out.replace(
    /\b(jarak(?:nya)?|berjarak|radius|sejauh|sekitar|hanya|cuma|kurang\s+dari|menuju)\s+(\d+(?:[.,]\d+)?)\s*km\b/g,
    (_m, lead: string, num: string) => `${lead} ${decimalStringToIndonesianWords(num)} kilometer`
  );
  // Decimal + lowercase km (e.g. "2,5 km") is always distance
  out = out.replace(
    /\b(\d+[.,]\d+)\s*km\b/g,
    (_m, num: string) => `${decimalStringToIndonesianWords(num)} kilometer`
  );

  // 6. Real estate area & room abbreviations
  out = out.replace(/\bLT\s*[:=]?\s*(\d+(?:[.,]\d+)*)\s*(?:m2|m²)?\b/gi, (_m, num: string) => {
    return `luas tanah ${decimalStringToIndonesianWords(num, { treatThreeDigitDotAsThousands: true })} meter persegi`;
  });
  out = out.replace(/\bLB\s*[:=]?\s*(\d+(?:[.,]\d+)*)\s*(?:m2|m²)?\b/gi, (_m, num: string) => {
    return `luas bangunan ${decimalStringToIndonesianWords(num, { treatThreeDigitDotAsThousands: true })} meter persegi`;
  });
  out = out.replace(/\b(\d+)\s*\+\s*(\d+)\s*KT\b/gi, (_m, a: string, b: string) => {
    return `${integerToIndonesianWords(Number(a))} plus ${integerToIndonesianWords(Number(b))} kamar tidur`;
  });
  out = out.replace(/\b(\d+)\s*\+\s*(\d+)\s*KM\b/gi, (_m, a: string, b: string) => {
    return `${integerToIndonesianWords(Number(a))} plus ${integerToIndonesianWords(Number(b))} kamar mandi`;
  });
  out = out.replace(/\b(\d+)\s*KT\b/gi, (_m, n: string) => `${integerToIndonesianWords(Number(n))} kamar tidur`);
  out = out.replace(/\bKT\s*[:=]?\s*(\d+)\b/gi, (_m, n: string) => `${integerToIndonesianWords(Number(n))} kamar tidur`);
  // Lowercase `km` directly paired after `kamar tidur` (e.g. "4 kt, 3 km") -> kamar mandi
  out = out.replace(
    /\bkamar tidur(\s*(?:[,/&+•-]|\bdan\b)?\s*)(\d+)\s*km\b/g,
    (_m, sep: string, n: string) => `kamar tidur${sep}${integerToIndonesianWords(Number(n))} kamar mandi`
  );
  // Standalone uppercase KM -> kamar mandi (never swallows lowercase "5 km" distances)
  out = out.replace(
    /\b(\d+)\s*KM\b(?!\s*(?:ke|dari|to|from)\b)/g,
    (_m, n: string) => `${integerToIndonesianWords(Number(n))} kamar mandi`
  );
  out = out.replace(/\bKM\s*[:=]\s*(\d+)\b/gi, (_m, n: string) => `${integerToIndonesianWords(Number(n))} kamar mandi`);
  out = out.replace(/\bKM\s+(\d+)\b/g, (_m, n: string) => `${integerToIndonesianWords(Number(n))} kamar mandi`);

  // 7. Standalone units (m2, m², km, mnt, bln, thn)
  out = out.replace(/(\d+(?:[.,]\d+)*)\s*(?:m2|m²)\b/gi, (_m, num: string) => {
    return `${decimalStringToIndonesianWords(num, { treatThreeDigitDotAsThousands: true })} meter persegi`;
  });
  out = out.replace(/\b(\d+(?:[.,]\d+)?)\s*km\b/g, (_m, num: string) => {
    return `${decimalStringToIndonesianWords(num)} kilometer`;
  });
  out = out.replace(/\b(\d+)\s*mnt\b/gi, (_m, num: string) => {
    return `${integerToIndonesianWords(Number(num))} menit`;
  });
  out = out.replace(/\b(\d+)\s*menit\b/gi, (_m, num: string) => {
    return `${integerToIndonesianWords(Number(num))} menit`;
  });
  out = out.replace(/\b(\d+)\s*lantai\b/gi, (_m, num: string) => {
    return `${integerToIndonesianWords(Number(num))} lantai`;
  });
  out = out.replace(/\b(\d+)\s*mobil\b/gi, (_m, num: string) => {
    return `${integerToIndonesianWords(Number(num))} mobil`;
  });

  // 8. Legal, finance & transit acronyms
  const acronymReplacements: Array<[RegExp, string]> = [
    [/\bSHM\b/g, "sertifikat hak milik"],
    [/\bHGB\b/g, "hak guna bangunan"],
    [/\bSHGB\b/g, "sertifikat hak guna bangunan"],
    [/\bAJB\b/g, "akta jual beli"],
    [/\bPPJB\b/g, "perjanjian pengikatan jual beli"],
    [/\bKPR\b/g, "K P R"],
    [/\bBPHTB\b/g, "B P H T B"],
    [/\bPPN\b/g, "P P N"],
    [/\bDP\b/g, "D P"],
    [/\bLT\b/g, "luas tanah"],
    [/\bLB\b/g, "luas bangunan"],
    [/\bKT\b/g, "kamar tidur"],
    [/\bKM\b/g, "kamar mandi"],
    [/\bMRT\b/g, "M R T"],
    [/\bLRT\b/g, "L R T"],
    [/\bKRL\b/g, "K R L"],
    [/\bCBD\b/g, "C B D"],
    [/\bWA\b/g, "WhatsApp"],
    [/\bAC\b/g, "A C"],
    [/\bCCTV\b/g, "C C T V"],
    [/\bbln\b/gi, "bulan"],
    [/\bthn\b/gi, "tahun"],
    [/\s*&\s*/g, " dan "],
    [/\s*\/\s*/g, ", "],
  ];

  for (const [pattern, replacement] of acronymReplacements) {
    out = out.replace(pattern, replacement);
  }

  // 9. Remaining plain percentages and small standalone integers (up to 4 digits, avoiding phone numbers)
  out = out.replace(/\b(\d+(?:[.,]\d+)?)\s*%/g, (_m, num: string) => {
    return `${decimalStringToIndonesianWords(num)} persen`;
  });
  out = out.replace(/\b(\d{1,4})\b/g, (_m, num: string) => {
    return integerToIndonesianWords(Number.parseInt(num, 10));
  });

  return out.replace(/\s+/g, " ").replace(/\s+([,.;!?])/g, "$1").trim();
}

function normalizeIndonesianSpokenText(text: string): string {
  // Preserve inline vocal cues like [warm], [energetic], <pause> verbatim
  const parts = text.split(/(\[[^\]]+\]|<[^>]+>)/g);
  return parts
    .map((part) => {
      if (/^(\[[^\]]+\]|<[^>]+>)$/.test(part)) {
        return part;
      }
      return normalizeIndonesianSegment(part);
    })
    .filter((part) => part.length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .trim();
}

export const idIdLocalePack: LocalePack = {
  locale: "id-ID",
  displayName: "Bahasa Indonesia (IDR)",
  currencySymbol: "Rp",
  currencyCode: "IDR",
  areaUnit: "sqm",
  labels: {
    landArea: "LT",
    buildingArea: "LB",
    areaSqft: "Luas",
    bedrooms: "KT",
    bathrooms: "KM",
    carports: "Carport",
    certificate: "Sertifikat",
    price: "Harga",
    installment: "Cicilan",
    location: "Lokasi",
    saleBadge: "DIJUAL",
    rentBadge: "DISEWAKAN",
    startingFrom: "Mulai",
    minutesUnit: "menit",
    contactCta: "Jadwalkan private viewing via WhatsApp",
  },
  defaultHashtags: [
    "#PropertiIndonesia",
    "#RumahDijual",
    "#HunianModern",
    "#InvestasiProperti",
    "#HouseTour",
  ],
  clichéOpeners: [
    "selamat datang di hunian impian",
    "selamat datang di rumah impian",
    "hunian impian anda",
    "apakah anda sedang mencari rumah",
  ],
  formatPrice: formatIdrPrice,
  parsePriceToken: parseIdrPriceToken,
  normalizeSpokenText: normalizeIndonesianSpokenText,
  defaultVoiceStylePrompt(archetype: CreativeArchetype): string {
    switch (archetype) {
      case "scroll-stopper-promo":
        return "Energetic, crisp Indonesian commercial host with punchy emphasis on price and promo value, fast clear articulation.";
      case "architectural-luxury":
        return "Calm, refined, editorial Indonesian narrator with unhurried cadence, warm resonance, and poised pauses.";
      case "lifestyle-commute":
        return "Friendly, relatable urban Indonesian storyteller with bright conversational rhythm and natural warmth.";
      case "investor-spec":
        return "Sharp, authoritative Indonesian property analyst with clear numerical articulation and steady confidence.";
      case "photo-to-reel":
        return "Warm, engaging Indonesian visual tour guide pacing smoothly across curated architectural photographs.";
    }
  },
};
