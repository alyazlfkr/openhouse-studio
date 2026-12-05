import type { LocaleId } from "@revs/shared-types";
import { enUsLocalePack } from "./en-us.ts";
import { idIdLocalePack } from "./id-id.ts";
import type { LocalePack } from "./types.ts";

export type { LocaleLabels, LocalePack, ParsedPriceValue } from "./types.ts";
export { stripVocalCues } from "./types.ts";
export { idIdLocalePack, integerToIndonesianWords } from "./id-id.ts";
export { enUsLocalePack, integerToEnglishWords } from "./en-us.ts";

const localeRegistry = new Map<LocaleId, LocalePack>([
  ["id-ID", idIdLocalePack],
  ["en-US", enUsLocalePack],
]);

export function registerLocalePack(pack: LocalePack): void {
  localeRegistry.set(pack.locale, pack);
}

export function getLocalePack(locale: LocaleId): LocalePack {
  return localeRegistry.get(locale) ?? idIdLocalePack;
}

export function listLocalePacks(): LocalePack[] {
  return Array.from(localeRegistry.values());
}

export function normalizeSpokenText(text: string, locale: LocaleId): string {
  return getLocalePack(locale).normalizeSpokenText(text);
}
