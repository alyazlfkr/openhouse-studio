import type { CreativeArchetype, LocaleId } from "@revs/shared-types";

export interface ParsedPriceValue {
  numeric: number;
  display: string;
  isRangeOrApprox: boolean;
}

export interface LocaleLabels {
  landArea: string;
  buildingArea: string;
  areaSqft: string;
  bedrooms: string;
  bathrooms: string;
  carports: string;
  certificate: string;
  price: string;
  installment: string;
  location: string;
  saleBadge: string;
  rentBadge: string;
  startingFrom: string;
  minutesUnit: string;
  contactCta: string;
}

export interface LocalePack {
  readonly locale: LocaleId;
  readonly displayName: string;
  readonly currencySymbol: string;
  readonly currencyCode: string;
  readonly areaUnit: "sqm" | "sqft";
  readonly labels: LocaleLabels;
  readonly defaultHashtags: readonly string[];
  readonly clichéOpeners: readonly string[];
  formatPrice(amountNumeric: number, options?: { compact?: boolean }): string;
  parsePriceToken(rawToken: string): ParsedPriceValue | null;
  normalizeSpokenText(text: string): string;
  defaultVoiceStylePrompt(archetype: CreativeArchetype): string;
}

/**
 * Strips inline vocal acting cues like `[warm]`, `[energetic]`, or `<pause>`
 * while collapsing extraneous whitespace so subtitles and duration estimators
 * operate on clean spoken words.
 */
export function stripVocalCues(text: string): string {
  return text
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
