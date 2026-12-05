import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  CreativeArchetypeSchema,
  CreativePlanResultSchema,
  DesignBlockTypeSchema,
  EntranceMotionSchema,
  HookAngleSchema,
  HookBlockTypeSchema,
  HookVariantIdSchema,
  LookIdSchema,
  SceneBeatRoleSchema,
  TextZoneBandSchema,
  type CreativeArchetype,
  type CreativePlanResult,
  type DesignBlockType,
  type EntranceMotion,
  type HookAngle,
  type HookBlockType,
  type HookVariantId,
  type IntakeWarning,
  type LocaleId,
  type LookId,
  type MediaAsset,
  type PropertySpec,
  type Scene,
  type SceneBeatRole,
  type TextZoneBand,
} from "@revs/shared-types";
import { computeSha256Hex } from "./binary-utils.ts";
import { DEFAULT_AI_TIMEOUT_MS, withTimeout } from "./http-utils.ts";
import {
  GEMINI_CREATIVE_FALLBACK,
  GEMINI_CREATIVE_PRIMARY,
} from "./models.ts";
import {
  ProviderInvocationError,
  QuotaAndRetryGuard,
} from "./retry-guard.ts";

export interface CreativeDirectorRequest {
  projectId: string;
  propertySpec: PropertySpec;
  assets: MediaAsset[];
  locale: LocaleId;
  archetype: CreativeArchetype;
  lookId: LookId;
  enableAbHooks: boolean;
  confirmRetryUncertain?: boolean;
}

export interface GeminiGenerateContentClient {
  models: {
    generateContent(params: {
      model: string;
      contents: unknown;
      config?: Record<string, unknown>;
    }): Promise<{
      text?: string;
      candidates?: Array<{
        finishReason?: string;
        content?: {
          parts?: Array<{
            text?: string;
            inlineData?: { data?: string; mimeType?: string };
          }>;
        };
      }>;
    }>;
  };
}

export interface HallucinationViolation {
  field: string;
  matchedText: string;
  reason: "invented_price" | "invented_discount";
  extractedValue?: number;
}

export interface DirectorValidationResult {
  valid: boolean;
  violations: HallucinationViolation[];
}

export class DirectorHallucinationError extends Error {
  readonly code = "DIRECTOR_HALLUCINATION_REJECTED" as const;
  readonly violations: HallucinationViolation[];

  constructor(violations: HallucinationViolation[]) {
    const summary = violations
      .map((v) => `${v.field}: "${v.matchedText}" (${v.reason})`)
      .join("; ");
    super(`Creative Director output rejected by anti-hallucination validator: ${summary}`);
    this.name = "DirectorHallucinationError";
    this.violations = violations;
  }
}

export interface GeminiCreativeDirectorOptions {
  apiKey?: string;
  client?: GeminiGenerateContentClient;
  guard?: QuotaAndRetryGuard;
  offlineFallback?: (req: CreativeDirectorRequest) => CreativePlanResult | Promise<CreativePlanResult>;
  primaryModel?: string;
  fallbackModel?: string;
}

const CURRENCY_UNIT_MULTIPLIERS: Record<string, number> = {
  triliun: 1_000_000_000_000,
  trilyun: 1_000_000_000_000,
  trillion: 1_000_000_000_000,
  t: 1_000_000_000_000,
  miliar: 1_000_000_000,
  milyar: 1_000_000_000,
  billion: 1_000_000_000,
  bn: 1_000_000_000,
  b: 1_000_000_000,
  m: 1_000_000_000, // Handled contextually for Rp vs $
  juta: 1_000_000,
  jutaan: 1_000_000,
  jt: 1_000_000,
  million: 1_000_000,
  mil: 1_000_000,
  ribu: 1_000,
  rb: 1_000,
  k: 1_000,
};

function parseLocalizedNumber(raw: string, hasUnitSuffix: boolean): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;

  // Case 1: Both dots and commas (e.g., 1.850.000,50 or 1,850,000.50)
  if (cleaned.includes(".") && cleaned.includes(",")) {
    const lastDot = cleaned.lastIndexOf(".");
    const lastComma = cleaned.lastIndexOf(",");
    if (lastComma > lastDot) {
      // Indonesian / European: dots are thousands, comma is decimal
      const normalized = cleaned.replace(/\./g, "").replace(",", ".");
      const val = Number(normalized);
      return Number.isFinite(val) ? val : null;
    } else {
      // US: commas are thousands, dot is decimal
      const normalized = cleaned.replace(/,/g, "");
      const val = Number(normalized);
      return Number.isFinite(val) ? val : null;
    }
  }

  // Case 2: Multiple dots (e.g., 1.850.000.000)
  if ((cleaned.match(/\./g) ?? []).length > 1) {
    const val = Number(cleaned.replace(/\./g, ""));
    return Number.isFinite(val) ? val : null;
  }

  // Case 3: Multiple commas (e.g., 1,850,000)
  if ((cleaned.match(/,/g) ?? []).length > 1) {
    const val = Number(cleaned.replace(/,/g, ""));
    return Number.isFinite(val) ? val : null;
  }

  // Case 4: Single dot
  if (cleaned.includes(".")) {
    const [whole, frac] = cleaned.split(".");
    if (!hasUnitSuffix && frac.length === 3 && whole.length <= 3) {
      // e.g., Rp 850.000 or 2.500 -> thousands separator
      const val = Number(`${whole}${frac}`);
      return Number.isFinite(val) ? val : null;
    }
    const val = Number(cleaned);
    return Number.isFinite(val) ? val : null;
  }

  // Case 5: Single comma
  if (cleaned.includes(",")) {
    const [whole, frac] = cleaned.split(",");
    if (!hasUnitSuffix && frac.length === 3 && whole.length <= 3) {
      // e.g., $750,000 -> thousands separator
      const val = Number(`${whole}${frac}`);
      return Number.isFinite(val) ? val : null;
    }
    // Decimal comma (e.g., 2,5 Miliar)
    const val = Number(`${whole}.${frac}`);
    return Number.isFinite(val) ? val : null;
  }

  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

function resolveMultiplier(unit: string | undefined, isUsd: boolean): number {
  if (!unit) return 1;
  const key = unit.toLowerCase();
  if (key === "m") {
    return isUsd ? 1_000_000 : 1_000_000_000;
  }
  return CURRENCY_UNIT_MULTIPLIERS[key] ?? 1;
}

interface ExtractedMonetaryMention {
  matchedText: string;
  canonicalValues: number[];
}

function extractMonetaryMentions(text: string): ExtractedMonetaryMention[] {
  const mentions: ExtractedMonetaryMention[] = [];
  const seenSpans = new Set<string>();

  const pushMention = (
    matchedText: string,
    numStr: string,
    unit: string | undefined,
    isUsd: boolean
  ) => {
    const spanKey = `${matchedText.toLowerCase().trim()}`;
    if (seenSpans.has(spanKey)) return;
    const baseNum = parseLocalizedNumber(numStr, Boolean(unit));
    if (baseNum === null) return;
    seenSpans.add(spanKey);

    const mult = resolveMultiplier(unit, isUsd);
    const values = [baseNum * mult];
    // For ambiguous bare "m" without explicit currency prefix, accept both Miliar and Million
    if (unit && unit.toLowerCase() === "m" && !isUsd) {
      values.push(baseNum * 1_000_000);
    }
    mentions.push({ matchedText: matchedText.trim(), canonicalValues: values });
  };

  // 1. Explicit currency prefixed values: Rp 2,5 M, Rp 1,2 T, IDR 850 juta, $750,000, $1.2M, USD 500k
  const currencyRegex =
    /\b(Rp\.?|IDR|USD)\s*([\d]+(?:[.,]\d+)*)\s*(triliun|trilyun|trillion|miliar|milyar|billion|bn|jutaan|juta|jt|million|mil|ribu|rb|k|m|t)?\b|\$\s*([\d]+(?:[.,]\d+)*)\s*(trillion|billion|bn|million|mil|k|m|t)?\b/gi;

  for (const match of text.matchAll(currencyRegex)) {
    if (match[1] && match[2]) {
      const prefix = match[1].toUpperCase();
      pushMention(match[0], match[2], match[3], prefix === "USD");
    } else if (match[4]) {
      pushMention(match[0], match[4], match[5], true);
    }
  }

  // 2. Standalone price magnitude suffixes (e.g. "2,5 Miliar", "1,5 Triliun", "850 juta", "12 jt", "1.2 million")
  const magnitudeRegex =
    /\b([\d]+(?:[.,]\d+)*)\s*(triliun|trilyun|trillion|miliar|milyar|jutaan|juta|jt|billion|million)\b/gi;
  for (const match of text.matchAll(magnitudeRegex)) {
    const numStr = match[1];
    const unit = match[2];
    const isUsd = /trillion|billion|million/i.test(unit);
    pushMention(match[0], numStr, unit, isUsd);
  }

  // 3. Price/promo/installment/cashback keyword followed by number
  const keywordMoneyRegex =
    /\b(?:cicilan|angsuran|cashback|potongan|diskon|discount|hemat|save|booking\s*fee)\s*(?:mulai|dari|hanya|cuma|hingga|sampai|up\s*to|only)?\s*(?:Rp\.?|IDR|\$|USD)?\s*([\d]+(?:[.,]\d+)*)\s*(triliun|trilyun|trillion|miliar|milyar|jutaan|juta|jt|ribu|rb|k|m|t|million|billion)?\b(?!\s*(?:%|persen|percent|tahun|thn|bulan|bln|menit|km|m2|sqm|sqft))/gi;
  for (const match of text.matchAll(keywordMoneyRegex)) {
    const full = match[0];
    if (/%|persen|percent/i.test(full)) continue;
    const numStr = match[1];
    const unit = match[2];
    const isUsd = /\$|USD|save|discount/i.test(full);
    pushMention(full, numStr, unit, isUsd);
  }

  return mentions;
}

interface ExtractedDiscountMention {
  matchedText: string;
  percentValue: number;
}

function extractDiscountPercentages(text: string): ExtractedDiscountMention[] {
  const results: ExtractedDiscountMention[] = [];
  const seen = new Set<string>();

  const patterns = [
    /\b(?:diskon|discount|potongan|cashback|promo|hemat|save|dp|down\s*payment|bunga|off)\b[^.!?\n]{0,24}?([\d]+(?:[.,]\d+)?)\s*(?:%|(?:persen|percent)\b)/gi,
    /\b([\d]+(?:[.,]\d+)?)\s*(?:%|(?:persen|percent)\b)\s*(?:off|discount|diskon|cashback|potongan|dp|down\s*payment)\b/gi,
  ];

  for (const regex of patterns) {
    for (const match of text.matchAll(regex)) {
      const numVal = parseLocalizedNumber(match[1], true);
      if (numVal === null) continue;
      const key = `${numVal}:${match[0].toLowerCase().trim()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        matchedText: match[0].trim(),
        percentValue: numVal,
      });
    }
  }

  return results;
}

function collectAllowedSpecValues(spec: PropertySpec): {
  allowedAmounts: number[];
  allowedPercentages: number[];
} {
  const allowedAmounts: number[] = [];
  const allowedPercentages: number[] = [];

  if (typeof spec.priceNumeric === "number" && Number.isFinite(spec.priceNumeric)) {
    allowedAmounts.push(spec.priceNumeric);
  }

  const textSources = [
    spec.title,
    spec.priceDisplay,
    spec.installmentDisplay ?? "",
    spec.promoText ?? "",
    spec.rawSourceText ?? "",
    ...spec.highlights,
    ...spec.facilities,
  ].filter(Boolean);

  for (const src of textSources) {
    for (const mention of extractMonetaryMentions(src)) {
      allowedAmounts.push(...mention.canonicalValues);
    }
    for (const pct of extractDiscountPercentages(src)) {
      allowedPercentages.push(pct.percentValue);
    }
    // Also capture any raw percentage written anywhere in spec text (e.g. "DP 10%", "Diskon 5%")
    for (const m of src.matchAll(/\b([\d]+(?:[.,]\d+)?)\s*(?:%|(?:persen|percent)\b)/gi)) {
      const val = parseLocalizedNumber(m[1], true);
      if (val !== null) allowedPercentages.push(val);
    }
  }

  return { allowedAmounts, allowedPercentages };
}

function matchesAnyAllowedAmount(candidates: number[], allowed: number[]): boolean {
  if (allowed.length === 0) return false;
  for (const cand of candidates) {
    for (const allow of allowed) {
      if (allow === 0 && cand === 0) return true;
      if (allow > 0) {
        const diffRatio = Math.abs(cand - allow) / allow;
        if (diffRatio <= 0.005) return true;
      }
    }
  }
  return false;
}

function matchesAnyAllowedPercentage(value: number, allowed: number[]): boolean {
  return allowed.some((a) => Math.abs(a - value) < 0.01);
}

export function validateDirectorOutputAgainstSpec(
  plan: CreativePlanResult,
  propertySpec: PropertySpec
): DirectorValidationResult {
  const { allowedAmounts, allowedPercentages } = collectAllowedSpecValues(propertySpec);
  const violations: HallucinationViolation[] = [];

  const fieldsToScan: Array<{ field: string; text: string }> = [];

  plan.scenes.forEach((scene, idx) => {
    const prefix = `scenes[${idx}]`;
    fieldsToScan.push({ field: `${prefix}.spokenText`, text: scene.spokenText });
    fieldsToScan.push({
      field: `${prefix}.normalizedSpokenText`,
      text: scene.normalizedSpokenText,
    });
    if (scene.headlineText) {
      fieldsToScan.push({ field: `${prefix}.headlineText`, text: scene.headlineText });
    }
    if (scene.subheadlineText) {
      fieldsToScan.push({
        field: `${prefix}.subheadlineText`,
        text: scene.subheadlineText,
      });
    }
    if (scene.kickerText) {
      fieldsToScan.push({ field: `${prefix}.kickerText`, text: scene.kickerText });
    }
    if (scene.badgeText) {
      fieldsToScan.push({ field: `${prefix}.badgeText`, text: scene.badgeText });
    }
    scene.listItems?.forEach((item, itemIdx) => {
      fieldsToScan.push({ field: `${prefix}.listItems[${itemIdx}]`, text: item });
    });
    scene.specPairs?.forEach((pair, pairIdx) => {
      fieldsToScan.push({
        field: `${prefix}.specPairs[${pairIdx}]`,
        text: `${pair.label} ${pair.value}`,
      });
    });
  });

  plan.hookVariants.forEach((hook) => {
    const prefix = `hookVariants[${hook.id}]`;
    fieldsToScan.push({ field: `${prefix}.spokenText`, text: hook.spokenText });
    fieldsToScan.push({
      field: `${prefix}.normalizedSpokenText`,
      text: hook.normalizedSpokenText,
    });
    fieldsToScan.push({ field: `${prefix}.headlineText`, text: hook.headlineText });
    if (hook.subheadlineText) {
      fieldsToScan.push({
        field: `${prefix}.subheadlineText`,
        text: hook.subheadlineText,
      });
    }
    if (hook.kickerText) {
      fieldsToScan.push({ field: `${prefix}.kickerText`, text: hook.kickerText });
    }
  });

  fieldsToScan.push({ field: "socialCaptionText", text: plan.socialCaptionText });

  const seenViolationKeys = new Set<string>();

  for (const { field, text } of fieldsToScan) {
    if (!text) continue;

    for (const mention of extractMonetaryMentions(text)) {
      if (!matchesAnyAllowedAmount(mention.canonicalValues, allowedAmounts)) {
        const key = `price:${field}:${mention.matchedText.toLowerCase()}`;
        if (!seenViolationKeys.has(key)) {
          seenViolationKeys.add(key);
          violations.push({
            field,
            matchedText: mention.matchedText,
            reason: "invented_price",
            extractedValue: mention.canonicalValues[0],
          });
        }
      }
    }

    for (const discount of extractDiscountPercentages(text)) {
      if (!matchesAnyAllowedPercentage(discount.percentValue, allowedPercentages)) {
        const key = `discount:${field}:${discount.matchedText.toLowerCase()}`;
        if (!seenViolationKeys.has(key)) {
          seenViolationKeys.add(key);
          violations.push({
            field,
            matchedText: discount.matchedText,
            reason: "invented_discount",
            extractedValue: discount.percentValue,
          });
        }
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}

export function buildCompactAssetCvSummary(assets: MediaAsset[]): string {
  if (assets.length === 0) {
    return "No media assets uploaded yet.";
  }

  return assets
    .slice(0, 12)
    .map((asset, i) => {
      const durSec = (asset.durationMs / 1000).toFixed(1);
      const a = asset.analysis;
      if (!a) {
        return `${i + 1}. ${asset.kind}/${asset.inferredCategory} (${durSec}s)`;
      }
      const bestBand = (["top", "upper", "center", "lower"] as const).reduce(
        (best, band) =>
          a.safeZones[band].busyness < a.safeZones[best].busyness ? band : best,
        "upper" as "top" | "upper" | "center" | "lower"
      );
      return `${i + 1}. ${asset.kind}/${asset.inferredCategory} (${durSec}s, aes=${Math.round(
        a.aestheticScore
      )}, sharp=${Math.round(a.sharpnessScore)}, ${a.colorTemperature}, motion=${
        a.motionKind
      }, cleanBand=${bestBand})`;
    })
    .join("\n");
}

export function buildCompactDirectorPrompt(req: CreativeDirectorRequest): string {
  const s = req.propertySpec;
  const specLines: string[] = [
    `Title: ${s.title || "Untitled Property"}`,
    `Type: ${s.propertyType} (${s.listingMode})`,
    `Location: ${s.location}`,
    `Price: ${s.priceDisplay}`,
  ];
  if (s.installmentDisplay) specLines.push(`Installment: ${s.installmentDisplay}`);
  if (s.landAreaSqm !== undefined) specLines.push(`Land: ${s.landAreaSqm} m2`);
  if (s.buildingAreaSqm !== undefined) specLines.push(`Building: ${s.buildingAreaSqm} m2`);
  if (s.areaSqft !== undefined) specLines.push(`Area: ${s.areaSqft} sqft`);
  if (s.bedrooms !== undefined) specLines.push(`Bedrooms: ${s.bedrooms}`);
  if (s.bathrooms !== undefined) specLines.push(`Bathrooms: ${s.bathrooms}`);
  if (s.carports !== undefined) specLines.push(`Carports: ${s.carports}`);
  if (s.certificate) specLines.push(`Certificate: ${s.certificate}`);
  if (s.promoText) specLines.push(`Promo: ${s.promoText}`);
  if (s.highlights.length > 0) specLines.push(`Highlights: ${s.highlights.slice(0, 6).join("; ")}`);
  if (s.facilities.length > 0) specLines.push(`Facilities: ${s.facilities.slice(0, 6).join("; ")}`);
  if (s.accessPoints.length > 0) {
    specLines.push(
      `Access: ${s.accessPoints
        .slice(0, 4)
        .map((ap) =>
          ap.minutes !== undefined
            ? `${ap.label} (${ap.minutes} min)`
            : ap.distanceKm !== undefined
              ? `${ap.label} (${ap.distanceKm} km)`
              : ap.label
        )
        .join("; ")}`
    );
  }
  if (s.agentName) specLines.push(`Agent: ${s.agentName}`);

  const languageNote =
    req.locale === "id-ID"
      ? "Write natural, fresh, non-cliché Bahasa Indonesia suitable for Instagram Reels / TikTok."
      : "Write crisp, fresh, non-cliché American English suitable for Instagram Reels / TikTok / Shorts.";

  return [
    `You are an elite vertical real-estate video Creative Director.`,
    `Locale: ${req.locale}. Archetype: ${req.archetype}. Look: ${req.lookId}. A/B Hooks: ${req.enableAbHooks ? "3 variants (A=price, B=location, C=lifestyle)" : "1 primary variant (A)"}.`,
    languageNote,
    `STRICT RULES:`,
    `- NEVER invent prices, installments, discounts, cashbacks, or percentages not explicitly in PROPERTY_SPEC.`,
    `- Scene 1 (first 3s): qualify the buyer immediately; NEVER use blockType "no-text" on scene 1.`,
    `- One Fact = One Scene: NEVER repeat location, price, or spec numbers across multiple scenes; place supers only in top/upper/lower edge zones, never center.`,
    `- Factual kickers ONLY (location, title deed, property type, or room/area). ZERO clichés ("Nilai Terbaik", "Akses Unggulan", "Value Spotlight", "Prime Access", "Private Offering", "Key Metric", "hunian impian", "dream home").`,
    `- Mid-tour beats: concise <= 5 word headlines and max 3 checklist items; anchor price with title deed and offer terms.`,
    `- Closing CTA (cta-end-card): mobile-first private viewing + WhatsApp Link-in-Bio (no on-screen QR scan prompt).`,
    `- Include inline vocal cues in spokenText ([warm], [energetic], [intimate], <pause>) and clean TTS-ready normalizedSpokenText.`,
    `- Return ONLY valid JSON with keys: archetype, lookId, scenes (5-6 items: id, index, beatRole, spokenText, normalizedSpokenText, vocalActingCue?, headlineText?, subheadlineText?, kickerText?, badgeText?, listItems?:string[], specPairs?:{label,value}[], blockType, textZone, entranceMotion, provenance="ai-director", durationMs>0), hookVariants (id:"A"|"B"|"C", label, angle:"price"|"location"|"lifestyle", spokenText, normalizedSpokenText, vocalActingCue?, headlineText, subheadlineText?, kickerText?, blockType, durationMs>0), voiceStylePrompt, socialCaptionText, hashtags:string[], warnings:{code,severity:"info"|"warning",message,field?}[].`,
    `- EXACT ENUMS: beatRole="cold-open"|"hook"|"hero-space"|"specs"|"location-lifestyle"|"promo-proof"|"cta-end-card"; blockType="hook-classic"|"hook-split"|"price-card"|"spec-chips"|"big-number"|"checklist"|"location-pin"|"headline-stack"|"promo-badge"|"agent-end-card"|"no-text"; textZone="top"|"upper"|"center"|"lower"; entranceMotion="fade-rise"|"mask-reveal"|"pop-spring"|"slide-editorial"; hookVariants[].blockType="hook-classic"|"hook-split"|"promo-badge".`,
    ``,
    `PROPERTY_SPEC:`,
    ...specLines,
    ``,
    `CV_MEDIA_SUMMARY:`,
    buildCompactAssetCvSummary(req.assets),
  ].join("\n");
}

function computeDirectorRequestHash(req: CreativeDirectorRequest): string {
  const payload = JSON.stringify({
    projectId: req.projectId,
    locale: req.locale,
    archetype: req.archetype,
    lookId: req.lookId,
    enableAbHooks: req.enableAbHooks,
    propertySpec: req.propertySpec,
    assetIds: req.assets.map((a) => `${a.id}:${a.inferredCategory}`),
  });
  return computeSha256Hex(payload);
}

function extractTextFromGeminiResponse(response: {
  text?: string;
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string }> };
  }>;
}): { text: string; finishReason?: string } {
  const finishReason = response.candidates?.[0]?.finishReason;
  if (typeof response.text === "string" && response.text.trim().length > 0) {
    return { text: response.text, finishReason };
  }
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const joined = parts
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  return { text: joined, finishReason };
}

export function parseJsonFromLlmResponseText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("LLM returned an empty response where JSON was expected.");
  }

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error(`Failed to parse JSON from LLM response: ${trimmed.slice(0, 160)}`);
  }
}

const GEMINI_DIRECTOR_RESPONSE_SCHEMA: Record<string, unknown> = {
  type: Type.OBJECT,
  properties: {
    archetype: {
      type: Type.STRING,
      enum: CreativeArchetypeSchema.options,
    },
    lookId: {
      type: Type.STRING,
      enum: LookIdSchema.options,
    },
    scenes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          index: { type: Type.INTEGER },
          beatRole: { type: Type.STRING, enum: SceneBeatRoleSchema.options },
          spokenText: { type: Type.STRING },
          normalizedSpokenText: { type: Type.STRING },
          vocalActingCue: { type: Type.STRING },
          headlineText: { type: Type.STRING },
          subheadlineText: { type: Type.STRING },
          kickerText: { type: Type.STRING },
          badgeText: { type: Type.STRING },
          listItems: { type: Type.ARRAY, items: { type: Type.STRING } },
          specPairs: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ["label", "value"],
            },
          },
          blockType: { type: Type.STRING, enum: DesignBlockTypeSchema.options },
          textZone: { type: Type.STRING, enum: TextZoneBandSchema.options },
          entranceMotion: { type: Type.STRING, enum: EntranceMotionSchema.options },
          durationMs: { type: Type.NUMBER },
        },
        required: [
          "id",
          "index",
          "beatRole",
          "spokenText",
          "normalizedSpokenText",
          "blockType",
          "textZone",
          "entranceMotion",
          "durationMs",
        ],
      },
    },
    hookVariants: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING, enum: HookVariantIdSchema.options },
          label: { type: Type.STRING },
          angle: { type: Type.STRING, enum: HookAngleSchema.options },
          spokenText: { type: Type.STRING },
          normalizedSpokenText: { type: Type.STRING },
          vocalActingCue: { type: Type.STRING },
          headlineText: { type: Type.STRING },
          subheadlineText: { type: Type.STRING },
          kickerText: { type: Type.STRING },
          blockType: { type: Type.STRING, enum: HookBlockTypeSchema.options },
          durationMs: { type: Type.NUMBER },
        },
        required: [
          "id",
          "label",
          "angle",
          "spokenText",
          "normalizedSpokenText",
          "headlineText",
          "blockType",
          "durationMs",
        ],
      },
    },
    voiceStylePrompt: { type: Type.STRING },
    socialCaptionText: { type: Type.STRING },
    hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
    warnings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          code: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ["info", "warning"] },
          message: { type: Type.STRING },
          field: { type: Type.STRING },
        },
        required: ["code", "severity", "message"],
      },
    },
  },
  required: [
    "archetype",
    "lookId",
    "scenes",
    "hookVariants",
    "voiceStylePrompt",
    "socialCaptionText",
    "hashtags",
    "warnings",
  ],
};

function cleanOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeEnumKey(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

const BEAT_ROLE_ALIASES: Record<string, SceneBeatRole> = {
  intro: "hook",
  opening: "hook",
  opener: "hook",
  teaser: "cold-open",
  coldopen: "cold-open",
  tour: "hero-space",
  interior: "hero-space",
  living: "hero-space",
  space: "hero-space",
  showcase: "hero-space",
  room: "hero-space",
  feature: "hero-space",
  features: "hero-space",
  spec: "specs",
  specification: "specs",
  specifications: "specs",
  details: "specs",
  facts: "specs",
  price: "specs",
  pricing: "specs",
  location: "location-lifestyle",
  lifestyle: "location-lifestyle",
  neighborhood: "location-lifestyle",
  commute: "location-lifestyle",
  access: "location-lifestyle",
  promo: "promo-proof",
  offer: "promo-proof",
  proof: "promo-proof",
  highlight: "promo-proof",
  highlights: "promo-proof",
  cta: "cta-end-card",
  outro: "cta-end-card",
  ending: "cta-end-card",
  closing: "cta-end-card",
  "end-card": "cta-end-card",
  contact: "cta-end-card",
};

function coerceBeatRole(value: unknown, idx: number, total: number): SceneBeatRole {
  const key = normalizeEnumKey(value);
  const direct = SceneBeatRoleSchema.safeParse(key);
  if (direct.success) return direct.data;
  if (key && BEAT_ROLE_ALIASES[key]) return BEAT_ROLE_ALIASES[key];
  if (idx === 0) return "hook";
  if (total > 1 && idx === total - 1) return "cta-end-card";
  return "hero-space";
}

const BLOCK_TYPE_ALIASES: Record<string, DesignBlockType> = {
  hook: "hook-classic",
  split: "hook-split",
  price: "price-card",
  pricing: "price-card",
  specs: "spec-chips",
  chips: "spec-chips",
  "spec-grid": "spec-chips",
  stat: "big-number",
  metric: "big-number",
  number: "big-number",
  list: "checklist",
  bullets: "checklist",
  features: "checklist",
  location: "location-pin",
  map: "location-pin",
  pin: "location-pin",
  headline: "headline-stack",
  title: "headline-stack",
  text: "headline-stack",
  caption: "headline-stack",
  promo: "promo-badge",
  badge: "promo-badge",
  offer: "promo-badge",
  cta: "agent-end-card",
  "end-card": "agent-end-card",
  agent: "agent-end-card",
  outro: "agent-end-card",
  none: "no-text",
  empty: "no-text",
  clean: "no-text",
};

function coerceBlockType(value: unknown, beatRole: SceneBeatRole): DesignBlockType {
  const key = normalizeEnumKey(value);
  const direct = DesignBlockTypeSchema.safeParse(key);
  if (direct.success) return direct.data;
  if (key && BLOCK_TYPE_ALIASES[key]) return BLOCK_TYPE_ALIASES[key];
  switch (beatRole) {
    case "hook":
    case "cold-open":
      return "hook-classic";
    case "specs":
      return "spec-chips";
    case "location-lifestyle":
      return "location-pin";
    case "promo-proof":
      return "promo-badge";
    case "cta-end-card":
      return "agent-end-card";
    default:
      return "headline-stack";
  }
}

const HOOK_BLOCK_TYPE_ALIASES: Record<string, HookBlockType> = {
  hook: "hook-classic",
  classic: "hook-classic",
  "price-card": "hook-classic",
  "headline-stack": "hook-classic",
  split: "hook-split",
  "location-pin": "hook-split",
  "spec-chips": "hook-split",
  promo: "promo-badge",
  badge: "promo-badge",
  "big-number": "promo-badge",
};

function coerceHookBlockType(value: unknown): HookBlockType {
  const key = normalizeEnumKey(value);
  const direct = HookBlockTypeSchema.safeParse(key);
  if (direct.success) return direct.data;
  if (key && HOOK_BLOCK_TYPE_ALIASES[key]) return HOOK_BLOCK_TYPE_ALIASES[key];
  return "hook-classic";
}

const TEXT_ZONE_ALIASES: Record<string, TextZoneBand> = {
  header: "top",
  high: "upper",
  middle: "center",
  mid: "center",
  bottom: "lower",
  low: "lower",
  footer: "lower",
};

function coerceTextZone(value: unknown, blockType: DesignBlockType): TextZoneBand {
  const key = normalizeEnumKey(value);
  const direct = TextZoneBandSchema.safeParse(key);
  if (direct.success) return direct.data;
  if (key && TEXT_ZONE_ALIASES[key]) return TEXT_ZONE_ALIASES[key];
  if (blockType === "agent-end-card") return "center";
  if (blockType === "hook-classic" || blockType === "hook-split" || blockType === "location-pin") {
    return "upper";
  }
  return "lower";
}

const ENTRANCE_MOTION_ALIASES: Record<string, EntranceMotion> = {
  fade: "fade-rise",
  "fade-in": "fade-rise",
  "fade-up": "fade-rise",
  rise: "fade-rise",
  mask: "mask-reveal",
  reveal: "mask-reveal",
  wipe: "mask-reveal",
  pop: "pop-spring",
  spring: "pop-spring",
  bounce: "pop-spring",
  zoom: "pop-spring",
  scale: "pop-spring",
  slide: "slide-editorial",
  "slide-up": "slide-editorial",
  "slide-in": "slide-editorial",
  editorial: "slide-editorial",
};

function coerceEntranceMotion(value: unknown): EntranceMotion {
  const key = normalizeEnumKey(value);
  const direct = EntranceMotionSchema.safeParse(key);
  if (direct.success) return direct.data;
  if (key && ENTRANCE_MOTION_ALIASES[key]) return ENTRANCE_MOTION_ALIASES[key];
  return "fade-rise";
}

function coerceDurationMs(value: unknown, fallbackMs: number): number {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim().length > 0
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(num) || num <= 0) {
    return fallbackMs;
  }
  return Math.max(200, Math.min(60_000, Math.round(num)));
}

function normalizeListItems(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .map((entry) =>
      typeof entry === "string"
        ? entry.trim()
        : typeof entry === "number" && Number.isFinite(entry)
          ? String(entry)
          : ""
    )
    .filter((entry) => entry.length > 0);
  return items.length > 0 ? items : undefined;
}

function normalizeSpecPairs(
  value: unknown
): Array<{ label: string; value: string }> | undefined {
  if (!Array.isArray(value)) return undefined;
  const pairs: Array<{ label: string; value: string }> = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const rawLabel = item.label;
    const rawValue = item.value;
    const label =
      typeof rawLabel === "string"
        ? rawLabel.trim()
        : typeof rawLabel === "number" && Number.isFinite(rawLabel)
          ? String(rawLabel)
          : "";
    const val =
      typeof rawValue === "string"
        ? rawValue.trim()
        : typeof rawValue === "number" && Number.isFinite(rawValue)
          ? String(rawValue)
          : "";
    if (label && val) {
      pairs.push({ label, value: val });
    }
  }
  return pairs.length > 0 ? pairs : undefined;
}

function normalizeWarnings(value: unknown): IntakeWarning[] {
  if (!Array.isArray(value)) return [];
  const out: IntakeWarning[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      const msg = entry.trim();
      if (msg.length > 0) {
        out.push({
          code: "AI_NOTE",
          severity: "info",
          message: msg,
        });
      }
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    const w = entry as Record<string, unknown>;
    const message = cleanOptionalString(w.message);
    if (!message) continue;
    const code = cleanOptionalString(w.code) ?? "AI_NOTE";
    const rawSev = normalizeEnumKey(w.severity);
    const severity: "info" | "warning" =
      rawSev === "warning" || rawSev === "warn" || rawSev === "error"
        ? "warning"
        : "info";
    const field = cleanOptionalString(w.field);
    out.push({
      code,
      severity,
      message,
      ...(field ? { field } : {}),
    });
  }
  return out;
}

export function normalizeDirectorResult(
  raw: unknown,
  req: CreativeDirectorRequest,
  usedModel: string
): CreativePlanResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("LLM returned a non-object JSON payload for Creative Director plan.");
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    throw new Error("LLM JSON payload is missing a non-empty 'scenes' array.");
  }

  const rawScenes = obj.scenes;
  const normalizedScenes = rawScenes.map((scene, idx) => {
    const s = (scene && typeof scene === "object" ? scene : {}) as Record<string, unknown>;
    const beatRole = coerceBeatRole(s.beatRole, idx, rawScenes.length);
    const blockType = coerceBlockType(s.blockType, beatRole);
    const textZone = coerceTextZone(s.textZone, blockType);
    const entranceMotion = coerceEntranceMotion(s.entranceMotion);
    const spokenText = typeof s.spokenText === "string" ? s.spokenText : "";
    const normalizedSpokenText =
      typeof s.normalizedSpokenText === "string" && s.normalizedSpokenText.trim().length > 0
        ? s.normalizedSpokenText
        : spokenText;
    const parsedIndex =
      typeof s.index === "number" && Number.isInteger(s.index) && s.index >= 0
        ? s.index
        : idx;

    const vocalActingCue = cleanOptionalString(s.vocalActingCue);
    const headlineText = cleanOptionalString(s.headlineText);
    const subheadlineText = cleanOptionalString(s.subheadlineText);
    const kickerText = cleanOptionalString(s.kickerText);
    const badgeText = cleanOptionalString(s.badgeText);
    const listItems = normalizeListItems(s.listItems);
    const specPairs = normalizeSpecPairs(s.specPairs);

    return {
      id: cleanOptionalString(s.id) ?? `scene_${idx + 1}`,
      index: parsedIndex,
      beatRole,
      spokenText,
      normalizedSpokenText,
      ...(vocalActingCue !== undefined ? { vocalActingCue } : {}),
      ...(headlineText !== undefined ? { headlineText } : {}),
      ...(subheadlineText !== undefined ? { subheadlineText } : {}),
      ...(kickerText !== undefined ? { kickerText } : {}),
      ...(badgeText !== undefined ? { badgeText } : {}),
      ...(listItems !== undefined ? { listItems } : {}),
      ...(specPairs !== undefined ? { specPairs } : {}),
      blockType,
      textZone,
      entranceMotion,
      provenance: "ai-director" as const,
      durationMs: coerceDurationMs(s.durationMs, 3200),
    };
  });

  const rawHooks = Array.isArray(obj.hookVariants) ? obj.hookVariants : [];
  const hookOrder: readonly HookVariantId[] = ["A", "B", "C"];
  const defaultAngles: Record<HookVariantId, HookAngle> = {
    A: "price",
    B: "location",
    C: "lifestyle",
  };
  const usedHookIds = new Set<HookVariantId>();
  const normalizedHooks: Array<Record<string, unknown>> = [];

  for (let idx = 0; idx < rawHooks.length && normalizedHooks.length < 3; idx += 1) {
    const hook = rawHooks[idx];
    const h = (hook && typeof hook === "object" ? hook : {}) as Record<string, unknown>;
    const rawId = typeof h.id === "string" ? h.id.trim().toUpperCase() : "";
    const parsedId = HookVariantIdSchema.safeParse(rawId);
    const fallbackId = hookOrder.find((candidateId) => !usedHookIds.has(candidateId));
    const id =
      parsedId.success && !usedHookIds.has(parsedId.data) ? parsedId.data : fallbackId;
    if (!id) break;
    usedHookIds.add(id);

    const parsedAngle = HookAngleSchema.safeParse(normalizeEnumKey(h.angle));
    const angle: HookAngle = parsedAngle.success ? parsedAngle.data : defaultAngles[id];
    const spokenText = typeof h.spokenText === "string" ? h.spokenText : "";
    const normalizedSpokenText =
      typeof h.normalizedSpokenText === "string" && h.normalizedSpokenText.trim().length > 0
        ? h.normalizedSpokenText
        : spokenText;
    const headlineText =
      cleanOptionalString(h.headlineText) ??
      cleanOptionalString(normalizedScenes[0]?.headlineText) ??
      cleanOptionalString(req.propertySpec.title) ??
      (req.locale === "id-ID" ? "Tur Properti" : "Property Tour");
    const label = cleanOptionalString(h.label) ?? `Angle ${id}`;
    const vocalActingCue = cleanOptionalString(h.vocalActingCue);
    const subheadlineText = cleanOptionalString(h.subheadlineText);
    const kickerText = cleanOptionalString(h.kickerText);

    normalizedHooks.push({
      id,
      label,
      angle,
      spokenText,
      normalizedSpokenText,
      ...(vocalActingCue !== undefined ? { vocalActingCue } : {}),
      headlineText,
      ...(subheadlineText !== undefined ? { subheadlineText } : {}),
      ...(kickerText !== undefined ? { kickerText } : {}),
      blockType: coerceHookBlockType(h.blockType),
      durationMs: coerceDurationMs(h.durationMs, 3000),
    });
  }

  const parsedArchetype = CreativeArchetypeSchema.safeParse(normalizeEnumKey(obj.archetype));
  const parsedLook = LookIdSchema.safeParse(normalizeEnumKey(obj.lookId));
  const hashtags = Array.isArray(obj.hashtags)
    ? obj.hashtags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0)
    : [];

  const candidate = {
    archetype: parsedArchetype.success ? parsedArchetype.data : req.archetype,
    lookId: parsedLook.success ? parsedLook.data : req.lookId,
    scenes: normalizedScenes,
    hookVariants: normalizedHooks,
    voiceStylePrompt:
      cleanOptionalString(obj.voiceStylePrompt) ?? "Warm, articulate real estate host.",
    socialCaptionText:
      typeof obj.socialCaptionText === "string" ? obj.socialCaptionText : "",
    hashtags,
    warnings: normalizeWarnings(obj.warnings),
    usedModel,
  };

  return CreativePlanResultSchema.parse(candidate);
}

export class GeminiCreativeDirectorAdapter {
  private readonly apiKey?: string;
  private readonly injectedClient?: GeminiGenerateContentClient;
  readonly guard: QuotaAndRetryGuard;
  private readonly offlineFallback?: (
    req: CreativeDirectorRequest
  ) => CreativePlanResult | Promise<CreativePlanResult>;
  private readonly primaryModel: string;
  private readonly fallbackModel: string;

  constructor(options?: GeminiCreativeDirectorOptions) {
    this.apiKey = options?.apiKey;
    this.injectedClient = options?.client;
    this.guard = options?.guard ?? new QuotaAndRetryGuard();
    this.offlineFallback = options?.offlineFallback;
    this.primaryModel = options?.primaryModel ?? GEMINI_CREATIVE_PRIMARY;
    this.fallbackModel = options?.fallbackModel ?? GEMINI_CREATIVE_FALLBACK;
  }

  private resolveClient(): GeminiGenerateContentClient | null {
    if (this.injectedClient) {
      return this.injectedClient;
    }
    const key = this.apiKey?.trim();
    if (!key) {
      return null;
    }
    return new GoogleGenAI({ apiKey: key }) as unknown as GeminiGenerateContentClient;
  }

  async generateCreativePlan(req: CreativeDirectorRequest): Promise<CreativePlanResult> {
    const client = this.resolveClient();
    if (!client) {
      if (this.offlineFallback) {
        return this.invokeOfflineFallback(
          req,
          "No Gemini API key configured; generated plan using offline deterministic fallback."
        );
      }
      throw new Error("Gemini API key is required when no offlineFallback is configured.");
    }

    const prompt = buildCompactDirectorPrompt(req);
    const requestHash = computeDirectorRequestHash(req);
    const modelCascade =
      this.primaryModel === this.fallbackModel
        ? [this.primaryModel]
        : [this.primaryModel, this.fallbackModel];
    let lastFallbackError: unknown;

    for (let i = 0; i < modelCascade.length; i++) {
      const model = modelCascade[i];
      const isPrimary = i === 0;
      const config: Record<string, unknown> = {
        responseMimeType: "application/json",
        responseSchema: GEMINI_DIRECTOR_RESPONSE_SCHEMA,
        ...(isPrimary && model === GEMINI_CREATIVE_PRIMARY
          ? {
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.LOW,
              },
            }
          : {}),
      };

      try {
        const { result: response } = await this.guard.execute(
          {
            projectId: req.projectId,
            stage: "creative-director",
            provider: "gemini",
            model,
            requestHash,
            confirmRetryUncertain: req.confirmRetryUncertain,
          },
          async () =>
            withTimeout(
              () =>
                client.models.generateContent({
                  model,
                  contents: prompt,
                  config,
                }),
              DEFAULT_AI_TIMEOUT_MS,
              `Gemini Creative Director (${model})`
            )
        );

        const { text: rawText, finishReason } = extractTextFromGeminiResponse(response);
        if (!rawText) {
          if (finishReason && finishReason.toUpperCase() !== "STOP") {
            throw new Error(
              `Gemini Creative Director (${model}) returned empty output (finishReason: ${finishReason}).`
            );
          }
          throw new Error(
            `Gemini Creative Director (${model}) returned an empty response where JSON was expected.`
          );
        }

        let parsed: unknown;
        try {
          parsed = parseJsonFromLlmResponseText(rawText);
        } catch (parseErr) {
          const reasonSuffix =
            finishReason && finishReason.toUpperCase() !== "STOP"
              ? ` (finishReason: ${finishReason})`
              : "";
          throw new Error(
            `${parseErr instanceof Error ? parseErr.message : String(parseErr)}${reasonSuffix}`
          );
        }

        const plan = normalizeDirectorResult(parsed, req, model);

        const validation = validateDirectorOutputAgainstSpec(plan, req.propertySpec);
        if (!validation.valid) {
          throw new DirectorHallucinationError(validation.violations);
        }

        if (!isPrimary) {
          const fallbackWarning: IntakeWarning = {
            code: "GEMINI_CREATIVE_FALLBACK_USED",
            severity: "info",
            message: `Primary model ${this.primaryModel} was unavailable; succeeded with fallback ${model}.`,
          };
          return {
            ...plan,
            warnings: [...plan.warnings, fallbackWarning],
          };
        }

        return plan;
      } catch (err) {
        if (err instanceof ProviderInvocationError) {
          if (err.classification.eligibleForFallback) {
            lastFallbackError = err;
            continue;
          }
          // Non-fallback error (client 400/401/403/422 or uncertain network drop) -> rethrow immediately
          throw err;
        }
        throw err;
      }
    }

    // All candidate Gemini models failed with fallback-eligible errors -> use offlineFallback if provided
    if (this.offlineFallback) {
      const triedLabel =
        modelCascade.length === 1
          ? modelCascade[0]
          : `${modelCascade[0]} and ${modelCascade[1]}`;
      return this.invokeOfflineFallback(
        req,
        `Gemini models (${triedLabel}) failed with fallback-eligible error; used offline fallback.`
      );
    }

    throw lastFallbackError ?? new Error("All free-tier Gemini creative models failed.");
  }

  private async invokeOfflineFallback(
    req: CreativeDirectorRequest,
    reason: string
  ): Promise<CreativePlanResult> {
    if (!this.offlineFallback) {
      throw new Error(reason);
    }
    const fallbackPlan = await this.offlineFallback(req);
    const validated = CreativePlanResultSchema.parse(fallbackPlan);
    return {
      ...validated,
      warnings: [
        ...validated.warnings,
        {
          code: "OFFLINE_DIRECTOR_FALLBACK",
          severity: "warning",
          message: reason,
        },
      ],
    };
  }
}

export type { Scene };
