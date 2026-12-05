import type { LocaleId } from "@revs/shared-types";

export interface MortgageCalculationInput {
  propertyPrice: number;
  downPaymentPct: number;
  annualInterestPct: number;
  tenorYears: number;
  locale: LocaleId;
}

export interface MortgageCalculationResult {
  propertyPrice: number;
  downPaymentAmount: number;
  loanPrincipal: number;
  monthlyInstallment: number;
  totalMonths: number;
  formattedInstallment: string;
  formattedDownPayment: string;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function formatUsInteger(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const rounded = Math.round(safe);
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function formatIdrDecimalOne(value: number): string {
  const safe = Number.isFinite(value) && value > 0 ? value : 0;
  const fixed = safe.toFixed(1).replace(/\.0$/, "");
  return fixed.replace(".", ",");
}

function formatCompactIdr(amount: number): string {
  const safe = Number.isFinite(amount) && amount > 0 ? amount : 0;
  if (safe >= 1_000_000_000) {
    return `Rp ${formatIdrDecimalOne(safe / 1_000_000_000)} M`;
  }
  if (safe >= 1_000_000) {
    return `Rp ${formatIdrDecimalOne(safe / 1_000_000)} Jt`;
  }
  if (safe >= 1_000) {
    const thousands = Math.round(safe / 1_000);
    return `Rp ${thousands.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")} Rb`;
  }
  return `Rp ${Math.round(safe)}`;
}

const SMALL_IDR_UNITS = new Set(["juta", "jt", "ribu", "rb"]);

function parseLocalizedNumberToken(
  token: string,
  isIndonesian: boolean,
  hasMultiplierUnit: boolean,
  rawUnit = ""
): number | null {
  const dotCount = (token.match(/\./g) ?? []).length;
  const commaCount = (token.match(/,/g) ?? []).length;

  let normalized = token;

  if (dotCount > 0 && commaCount > 0) {
    // Whichever separator appears last is the decimal separator
    const lastDot = token.lastIndexOf(".");
    const lastComma = token.lastIndexOf(",");
    if (lastComma > lastDot) {
      normalized = token.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = token.replace(/,/g, "");
    }
  } else if (commaCount > 0) {
    if (commaCount > 1) {
      normalized = token.replace(/,/g, "");
    } else {
      const [intPart, fracPart] = token.split(",");
      if (!isIndonesian) {
        normalized =
          !hasMultiplierUnit && fracPart.length === 3 && intPart !== "0"
            ? `${intPart}${fracPart}`
            : `${intPart}.${fracPart}`;
      } else {
        normalized =
          !hasMultiplierUnit && fracPart.length === 3 && intPart !== "0"
            ? `${intPart}${fracPart}`
            : `${intPart}.${fracPart}`;
      }
    }
  } else if (dotCount > 0) {
    if (dotCount > 1) {
      normalized = token.replace(/\./g, "");
    } else {
      const [intPart, fracPart] = token.split(".");
      if (isIndonesian) {
        // In Indonesian prices, "Rp 850.000" (no unit) and "Rp 1.500 Juta" (small unit)
        // use dot as a thousands separator, whereas "Rp 1.250 M" / "Rp 2.500 Miliar"
        // denotes 1.25 / 2.5 Miliar (decimal).
        const dotIsThousands =
          fracPart.length === 3 &&
          intPart !== "0" &&
          (!hasMultiplierUnit || SMALL_IDR_UNITS.has(rawUnit.toLowerCase()));
        normalized = dotIsThousands
          ? `${intPart}${fracPart}`
          : `${intPart}.${fracPart}`;
      } else {
        normalized = token;
      }
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Parses common Indonesian and US/English property price display strings into a
 * positive numeric amount (e.g. "Rp 2,5 M" -> 2_500_000_000, "$445,000" -> 445_000,
 * "$1.25M" -> 1_250_000). Returns `null` when no valid positive price can be parsed.
 */
export function parsePropertyPriceNumeric(
  priceDisplay: string,
  locale: LocaleId
): number | null {
  if (typeof priceDisplay !== "string") return null;
  const trimmed = priceDisplay.trim();
  if (!trimmed) return null;

  // Reject explicit leading negative values such as "-500000", "-$445,000", or "Rp -500"
  if (/^\s*(?:-\s*(?:rp\.?|idr|usd|\$)?|(?:rp\.?|idr|usd|\$)\s*-)\s*\d/i.test(trimmed)) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  const hasExplicitIdr =
    /(?:^|[^a-z])rp\.?(?=[\s\d]|$)|\bidr\b|(?:^|[\s\d])(triliun|trilyun|miliar|milyar|juta|jt|ribu|rb)\b/i.test(
      lower
    );
  const hasExplicitUsd =
    /\$|\busd\b|(?:^|[\s\d])(trillion|billion|million|thousand)\b/i.test(lower);

  const isIndonesian = hasExplicitIdr
    ? true
    : hasExplicitUsd
      ? false
      : locale === "id-ID";

  // 1. Prefer an explicit currency-prefixed token (e.g. "Rp 2,5 M", "$1.25M", "Unit 2B - $450,000")
  const currencyMatch = trimmed.match(
    /(?:(?:^|[^a-z])(?:rp\.?|idr|usd)\s*|\$\s*)(\d+(?:[.,]\d+)*)\s*(triliun|trilyun|trillion|miliar|milyar|billion|million|thousand|juta|ribu|jt|rb|bn|mn|t|m|b|k)?(?:\b|\/|$)/i
  );

  // 2. Otherwise match an unambiguous multi-letter price magnitude (e.g. "2,5 Miliar", "850 Juta")
  const magnitudeMatch = currencyMatch
    ? null
    : trimmed.match(
        /(?:^|[\s:(~])(\d+(?:[.,]\d+)*)\s*(triliun|trilyun|trillion|miliar|milyar|billion|million|thousand|juta|ribu|jt|rb|bn|mn)(?:\b|\/|$)/i
      );

  // 3. Otherwise require an anchored price-like string so labels like "Unit 2B" or "Type 45/90"
  //    never parse as billions/dollars.
  const anchoredMatch =
    currencyMatch || magnitudeMatch
      ? null
      : trimmed.match(
          /^(?:(?:harga|price|mulai(?:\s+dari)?|dari|sewa|jual|start(?:ing)?(?:\s+(?:at|from))?|from|listed(?:\s+at)?|only|hanya|cuma|est\.?|approx\.?)\s*[:~-]?\s*|~\s*)?(\d+(?:[.,]\d+)*)\s*(t|m|b|k)?(?:\s*(?:\/\s*(?:bln|bulan|thn|tahun|mo|month|yr|year)|per\s+(?:bln|bulan|thn|tahun|mo|month|yr|year)|net|nett|nego|negotiable|all[\s-]?in))*\s*$/i
        );

  const match = currencyMatch ?? magnitudeMatch ?? anchoredMatch;
  if (!match) return null;

  const numToken = match[1];
  const rawUnit = (match[2] ?? "").toLowerCase();
  const hasUnit = rawUnit.length > 0;

  // Guard bare integer "2B" without currency prefix/decimal (often apartment/unit code or 2-bed)
  if (anchoredMatch && rawUnit === "b" && !/[.,]/.test(numToken)) {
    return null;
  }

  const baseValue = parseLocalizedNumberToken(numToken, isIndonesian, hasUnit, rawUnit);
  if (baseValue === null) return null;

  let multiplier = 1;
  switch (rawUnit) {
    case "triliun":
    case "trilyun":
    case "trillion":
    case "t":
      multiplier = 1_000_000_000_000;
      break;
    case "miliar":
    case "milyar":
    case "billion":
    case "bn":
    case "b":
      multiplier = 1_000_000_000;
      break;
    case "m":
      multiplier = isIndonesian ? 1_000_000_000 : 1_000_000;
      break;
    case "juta":
    case "jt":
    case "million":
    case "mn":
      multiplier = 1_000_000;
      break;
    case "ribu":
    case "rb":
    case "thousand":
    case "k":
      multiplier = 1_000;
      break;
    default:
      multiplier = 1;
      break;
  }

  const result =
    multiplier >= 1_000
      ? Math.round(baseValue * multiplier)
      : Math.round(baseValue * multiplier * 100) / 100;

  return Number.isFinite(result) && result > 0 ? result : null;
}

/**
 * Calculates a deterministic mortgage / KPR monthly installment using the standard
 * annuity formula, with clamped inputs and locale-idiomatic display strings.
 */
export function calculateMortgageInstallment(
  input: MortgageCalculationInput
): MortgageCalculationResult {
  const propertyPrice =
    Number.isFinite(input.propertyPrice) && input.propertyPrice > 0
      ? input.propertyPrice
      : 0;
  const dpPct = clamp(input.downPaymentPct, 0, 90, 0);
  const annualInterestPct = clamp(input.annualInterestPct, 0, 30, 0);
  const tenorYears = clamp(input.tenorYears, 1, 40, 1);

  const downPaymentAmount =
    Math.round(propertyPrice * (dpPct / 100) * 100) / 100;
  const loanPrincipal = Math.max(
    0,
    Math.round((propertyPrice - downPaymentAmount) * 100) / 100
  );
  const totalMonths = Math.round(tenorYears * 12);

  const monthlyRate = annualInterestPct / 100 / 12;
  let monthlyInstallment: number;
  if (monthlyRate <= 0) {
    monthlyInstallment = loanPrincipal / totalMonths;
  } else {
    const factor = Math.pow(1 + monthlyRate, totalMonths);
    monthlyInstallment =
      (loanPrincipal * (monthlyRate * factor)) / (factor - 1);
  }
  if (!Number.isFinite(monthlyInstallment) || monthlyInstallment < 0) {
    monthlyInstallment = 0;
  }

  const dpLabel = Number.isInteger(dpPct)
    ? String(dpPct)
    : dpPct.toFixed(1).replace(/\.0$/, "");

  let formattedInstallment: string;
  let formattedDownPayment: string;

  if (input.locale === "id-ID") {
    formattedInstallment = `Cicilan ~${formatCompactIdr(monthlyInstallment)}/bln`;
    formattedDownPayment = `DP ${dpLabel.replace(".", ",")}% (${formatCompactIdr(
      downPaymentAmount
    )})`;
  } else {
    formattedInstallment = `Est. $${formatUsInteger(monthlyInstallment)}/mo`;
    formattedDownPayment = `${dpLabel}% down ($${formatUsInteger(
      downPaymentAmount
    )})`;
  }

  return {
    propertyPrice,
    downPaymentAmount,
    loanPrincipal,
    monthlyInstallment,
    totalMonths,
    formattedInstallment,
    formattedDownPayment,
  };
}
