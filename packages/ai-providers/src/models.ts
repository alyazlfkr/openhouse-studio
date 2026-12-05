import { GoogleGenAI } from "@google/genai";
import type { CreativeArchetype, LocaleId } from "@revs/shared-types";
import { DEFAULT_VERIFY_TIMEOUT_MS, withTimeout } from "./http-utils.ts";

export const GEMINI_CREATIVE_PRIMARY = "gemini-4-hydrogen" as const;
export const GEMINI_CREATIVE_PRIMARY_THINKING_LEVEL = "low" as const;
export const GEMINI_CREATIVE_FALLBACK = "gemini-3.8-flash" as const;

export const GEMINI_TTS_PRIMARY = "gemini-3.8-flash-tts" as const;
export const GEMINI_TTS_FALLBACK = "gemini-3.8-flash-lite-tts" as const;

export const GEMINI_CREATIVE_CASCADE = [
  GEMINI_CREATIVE_PRIMARY,
  GEMINI_CREATIVE_FALLBACK,
] as const;

export const GEMINI_TTS_CASCADE = [
  GEMINI_TTS_PRIMARY,
  GEMINI_TTS_FALLBACK,
] as const;

export const GEMINI_CREATIVE_MODELS = [
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-4-carbon",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
] as const;

export const GEMINI_TTS_MODELS = [
  "gemini-3.8-flash-tts",
  "gemini-3.8-flash-lite-tts",
] as const;

export type GeminiCreativeModelId = (typeof GEMINI_CREATIVE_CASCADE)[number];
export type GeminiTtsModelId = (typeof GEMINI_TTS_CASCADE)[number];
export type GeminiSelectableCreativeModelId = (typeof GEMINI_CREATIVE_MODELS)[number];
export type GeminiSelectableTtsModelId = (typeof GEMINI_TTS_MODELS)[number];

export interface FreeGeminiModelInfo {
  id: string;
  displayName: string;
  capability: "creative" | "tts";
  tier: "primary" | "fallback" | "additional";
  thinkingLevel?: "low";
  description: string;
}

export const CURATED_FREE_GEMINI_MODELS: readonly FreeGeminiModelInfo[] = [
  {
    id: GEMINI_CREATIVE_PRIMARY,
    displayName: "Gemini 4 Hydrogen (Free Primary)",
    capability: "creative",
    tier: "primary",
    thinkingLevel: GEMINI_CREATIVE_PRIMARY_THINKING_LEVEL,
    description:
      "Primary free-tier creative director model with low-latency structured reasoning.",
  },
  {
    id: GEMINI_CREATIVE_FALLBACK,
    displayName: "Gemini 3.8 Flash (Free Fallback)",
    capability: "creative",
    tier: "fallback",
    description:
      "Fast free-tier fallback creative director model used automatically on HTTP 429.",
  },
  {
    id: GEMINI_TTS_PRIMARY,
    displayName: "Gemini 3.8 Flash TTS (Free Primary)",
    capability: "tts",
    tier: "primary",
    description:
      "Primary expressive single-shot multilingual voice synthesis model.",
  },
  {
    id: GEMINI_TTS_FALLBACK,
    displayName: "Gemini 3.8 Flash Lite TTS (Free Fallback)",
    capability: "tts",
    tier: "fallback",
    description:
      "Lightweight free-tier TTS fallback model used automatically on HTTP 429.",
  },
] as const;

export interface GeminiVoicePreset {
  voiceName: string;
  gender: "female" | "male" | "neutral";
  labels: Record<LocaleId, string>;
  adStyleGuidance: Record<LocaleId, string>;
  defaultStylePrompt: Record<LocaleId, string>;
  recommendedArchetypes: CreativeArchetype[];
  recommendedLocales: LocaleId[];
}

export const GEMINI_VOICE_PRESETS: readonly GeminiVoicePreset[] = [
  {
    voiceName: "Aoede",
    gender: "female",
    labels: {
      "id-ID": "Aoede — Hangat & Editorial",
      "en-US": "Aoede — Warm & Editorial",
    },
    adStyleGuidance: {
      "id-ID": "Ideal untuk rumah mewah, villa tropis, dan narasi arsitektur yang tenang namun meyakinkan.",
      "en-US": "Ideal for architectural luxury homes, serene walkthroughs, and boutique listings.",
    },
    defaultStylePrompt: {
      "id-ID": "Presenter properti elegan yang hangat, artikulatif, tenang, dengan jeda natural di setiap fitur utama.",
      "en-US": "Warm, articulate editorial real estate presenter with calm confidence and natural phrasing.",
    },
    recommendedArchetypes: ["architectural-luxury", "photo-to-reel"],
    recommendedLocales: ["id-ID", "en-US"],
  },
  {
    voiceName: "Kore",
    gender: "female",
    labels: {
      "id-ID": "Kore — Jernih & Modern",
      "en-US": "Kore — Crisp & Modern",
    },
    adStyleGuidance: {
      "id-ID": "Cocok untuk apartemen kota, akses komuter, dan listing modern dengan tempo rapi.",
      "en-US": "Great for city condos, commute-first lifestyle tours, and crisp modern listings.",
    },
    defaultStylePrompt: {
      "id-ID": "Suara modern yang jernih, ramah, percaya diri, dan fokus pada kenyamanan akses harian.",
      "en-US": "Crisp, modern, friendly host with bright clarity and steady conversational momentum.",
    },
    recommendedArchetypes: ["lifestyle-commute", "investor-spec"],
    recommendedLocales: ["en-US", "id-ID"],
  },
  {
    voiceName: "Puck",
    gender: "male",
    labels: {
      "id-ID": "Puck — Energik & Scroll-Stopper",
      "en-US": "Puck — Energetic & Scroll-Stopper",
    },
    adStyleGuidance: {
      "id-ID": "Pas untuk promo developer, hook cepat 3 detik pertama, dan penawaran terbatas.",
      "en-US": "Built for high-retention promo hooks, fast-paced developer launches, and urgent offers.",
    },
    defaultStylePrompt: {
      "id-ID": "Host iklan properti yang energik, antusias, artikulasi tajam, langsung menarik perhatian di kalimat pembuka.",
      "en-US": "Upbeat, punchy short-form real estate host with energetic delivery and crisp emphasis.",
    },
    recommendedArchetypes: ["scroll-stopper-promo", "lifestyle-commute"],
    recommendedLocales: ["id-ID", "en-US"],
  },
  {
    voiceName: "Charon",
    gender: "male",
    labels: {
      "id-ID": "Charon — Berwibawa & Investor",
      "en-US": "Charon — Authoritative & Investor",
    },
    adStyleGuidance: {
      "id-ID": "Tepat untuk analisis spesifikasi, legalitas SHM, ruko komersial, dan properti investasi.",
      "en-US": "Suited for spec breakdowns, commercial yields, and high-trust investor pitches.",
    },
    defaultStylePrompt: {
      "id-ID": "Narator properti berwibawa, mantap, lugas, dan meyakinkan untuk segmen investor.",
      "en-US": "Grounded, authoritative property advisor delivering clear facts with measured poise.",
    },
    recommendedArchetypes: ["investor-spec", "architectural-luxury"],
    recommendedLocales: ["id-ID", "en-US"],
  },
  {
    voiceName: "Leda",
    gender: "female",
    labels: {
      "id-ID": "Leda — Ramah & Keluarga",
      "en-US": "Leda — Friendly & Neighborhood",
    },
    adStyleGuidance: {
      "id-ID": "Cocok untuk hunian cluster keluarga, lingkungan asri, dan tur santai berbasis foto.",
      "en-US": "Great for family neighborhood tours, warm lifestyle stories, and photo-to-reel slideshows.",
    },
    defaultStylePrompt: {
      "id-ID": "Gaya bercerita hangat seperti teman dekat yang mengajak tur rumah keluarga impian.",
      "en-US": "Approachable, genuine neighborhood storyteller inviting viewers into a welcoming home.",
    },
    recommendedArchetypes: ["lifestyle-commute", "photo-to-reel"],
    recommendedLocales: ["id-ID", "en-US"],
  },
  {
    voiceName: "Fenrir",
    gender: "male",
    labels: {
      "id-ID": "Fenrir — Tegas & Dinamis",
      "en-US": "Fenrir — Bold & Dynamic",
    },
    adStyleGuidance: {
      "id-ID": "Efektif untuk penekanan harga kompetitif, unit langka, dan CTA WhatsApp yang kuat.",
      "en-US": "Effective for bold value positioning, scarce inventory highlights, and decisive CTAs.",
    },
    defaultStylePrompt: {
      "id-ID": "Penyampai pesan tegas, dinamis, bertenaga, dengan penekanan kuat pada nilai terbaik properti.",
      "en-US": "Bold, dynamic presenter with resonant clarity and decisive call-to-action energy.",
    },
    recommendedArchetypes: ["scroll-stopper-promo", "investor-spec"],
    recommendedLocales: ["en-US", "id-ID"],
  },
  {
    voiceName: "Zephyr",
    gender: "neutral",
    labels: {
      "id-ID": "Zephyr — Ringan & Sinematik",
      "en-US": "Zephyr — Airy & Cinematic",
    },
    adStyleGuidance: {
      "id-ID": "Cocok untuk villa resort, interior minimalis, dan narasi singkat bergaya majalah.",
      "en-US": "Tailored for resort villas, minimalist architecture, and breezy editorial voiceovers.",
    },
    defaultStylePrompt: {
      "id-ID": "Suara ringan, modern, sinematik, dengan ritme halus yang memberi ruang bagi visual properti.",
      "en-US": "Airy, cinematic voiceover with unhurried phrasing that lets architectural visuals breathe.",
    },
    recommendedArchetypes: ["architectural-luxury", "photo-to-reel"],
    recommendedLocales: ["en-US", "id-ID"],
  },
] as const;

export interface RawGeminiModelEntry {
  name?: string;
  displayName?: string;
  description?: string;
  supportedActions?: string[];
}

export interface GeminiModelListClient {
  models: {
    list: () => Promise<AsyncIterable<RawGeminiModelEntry> | Iterable<RawGeminiModelEntry>>;
  };
}

export interface ListFreeModelsOptions {
  client?: GeminiModelListClient;
}

const EXCLUDED_MODEL_PATTERNS = [
  /embedding/i,
  /aqa/i,
  /imagen/i,
  /veo/i,
  /lyria/i,
  /learnlm/i,
  /gemma/i,
  /robotics/i,
  /computer-use/i,
  /native-audio/i,
  /live/i,
  /pro-vision/i,
  /^gemini-1\./i,
  /^gemini-2\.0/i,
];

const FREE_PRIORITY_ORDER: readonly string[] = [
  GEMINI_CREATIVE_PRIMARY,
  GEMINI_CREATIVE_FALLBACK,
  GEMINI_TTS_PRIMARY,
  GEMINI_TTS_FALLBACK,
];

function stripModelsPrefix(rawName: string): string {
  return rawName.replace(/^models\//i, "").trim();
}

function classifyDiscoveredModel(
  entry: RawGeminiModelEntry
): FreeGeminiModelInfo | null {
  const rawName = entry.name;
  if (!rawName) return null;

  const id = stripModelsPrefix(rawName);
  if (!id.toLowerCase().startsWith("gemini-")) return null;
  if (EXCLUDED_MODEL_PATTERNS.some((pattern) => pattern.test(id))) return null;

  if (
    entry.supportedActions &&
    entry.supportedActions.length > 0 &&
    !entry.supportedActions.some((action) => action === "generateContent")
  ) {
    return null;
  }

  const curatedMatch = CURATED_FREE_GEMINI_MODELS.find((m) => m.id === id);
  if (curatedMatch) {
    return {
      ...curatedMatch,
      displayName: entry.displayName || curatedMatch.displayName,
      description: entry.description || curatedMatch.description,
    };
  }

  const isTts = /-tts$/i.test(id) || /tts/i.test(id);
  const isFreeFriendlyCreative =
    !isTts && (/hydrogen/i.test(id) || /flash/i.test(id));
  if (!isTts && !isFreeFriendlyCreative) {
    return null;
  }

  return {
    id,
    displayName: entry.displayName || id,
    capability: isTts ? "tts" : "creative",
    tier: "additional",
    description:
      entry.description ||
      (isTts
        ? "Discovered Gemini free-tier TTS model."
        : "Discovered Gemini free-tier text generation model."),
  };
}

function sortFreeModels(models: FreeGeminiModelInfo[]): FreeGeminiModelInfo[] {
  return [...models].sort((a, b) => {
    const idxA = FREE_PRIORITY_ORDER.indexOf(a.id);
    const idxB = FREE_PRIORITY_ORDER.indexOf(b.id);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    if (a.capability !== b.capability) {
      return a.capability === "creative" ? -1 : 1;
    }
    return a.id.localeCompare(b.id);
  });
}

export async function listAvailableFreeGeminiModels(
  apiKey: string,
  options?: ListFreeModelsOptions
): Promise<FreeGeminiModelInfo[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey && !options?.client) {
    return [...CURATED_FREE_GEMINI_MODELS];
  }

  try {
    const client: GeminiModelListClient =
      options?.client ??
      (new GoogleGenAI({ apiKey: trimmedKey }) as unknown as GeminiModelListClient);

    const discovered = await withTimeout(
      async (signal) => {
        const iterable = await client.models.list();
        const found = new Map<string, FreeGeminiModelInfo>();

        for await (const entry of iterable as AsyncIterable<RawGeminiModelEntry>) {
          if (signal.aborted) break;
          const classified = classifyDiscoveredModel(entry);
          if (classified && !found.has(classified.id)) {
            found.set(classified.id, classified);
          }
        }
        return found;
      },
      DEFAULT_VERIFY_TIMEOUT_MS,
      "Gemini model list"
    );

    if (discovered.size === 0) {
      return [...CURATED_FREE_GEMINI_MODELS];
    }

    return sortFreeModels(Array.from(discovered.values()));
  } catch {
    return [...CURATED_FREE_GEMINI_MODELS];
  }
}

export function getVoicePresetByName(voiceName: string): GeminiVoicePreset | undefined {
  const needle = voiceName.trim().toLowerCase();
  return GEMINI_VOICE_PRESETS.find((p) => p.voiceName.toLowerCase() === needle);
}
