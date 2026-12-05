import "@fontsource-variable/cormorant/wght.css";
import "@fontsource-variable/cormorant/wght-italic.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "@fontsource-variable/outfit/wght.css";
import "@fontsource-variable/space-grotesk/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";

const STUDIO_CANVAS_FONT_SPECS = [
  '600 48px "Cormorant Variable"',
  'italic 600 48px "Cormorant Variable"',
  '400 48px "Instrument Serif"',
  'italic 400 48px "Instrument Serif"',
  '700 48px "Outfit Variable"',
  '700 48px "Space Grotesk Variable"',
  '600 32px "Plus Jakarta Sans Variable"',
  '600 24px "JetBrains Mono Variable"',
] as const;

let studioFontsPromise: Promise<void> | null = null;

/**
 * Ensures all self-hosted offline `.woff2` studio & canvas font faces are loaded
 * before `<canvas>` preview painting or MP4 frame rendering starts.
 * Safe no-op in headless Node/Vitest environments where `document.fonts` is absent.
 */
export function ensureStudioFontsLoaded(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) {
    return Promise.resolve();
  }

  if (!studioFontsPromise) {
    studioFontsPromise = (async () => {
      if (typeof document.fonts.load === "function") {
        await Promise.allSettled(
          STUDIO_CANVAS_FONT_SPECS.map((spec) => document.fonts.load(spec)),
        );
      }
      if (document.fonts.ready) {
        await document.fonts.ready.catch(() => undefined);
      }
    })();
  }

  return studioFontsPromise;
}
