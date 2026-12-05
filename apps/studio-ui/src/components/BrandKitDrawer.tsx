import { useRef } from "react";
import { Image as ImageIcon, RotateCcw, Trash2, Upload, User, X } from "lucide-react";
import type { BrandSurfaceStyle, WatermarkPosition } from "@revs/shared-types";
import { QrPreviewCanvas } from "./QrPreviewCanvas.tsx";
import { getUiCopy } from "../lib/i18n.ts";
import { useAnimatedMount } from "../lib/motion.ts";
import { useStudioStore } from "../store/studio-store.ts";

const FONT_PAIRS: Array<{ label: string; heading: string; body: string }> = [
  {
    label: "Atelier Cormorant Serif + Sans",
    heading: "Cormorant Variable",
    body: "Plus Jakarta Sans Variable",
  },
  {
    label: "Instrument Editorial Serif + Sans",
    heading: "Instrument Serif",
    body: "Plus Jakarta Sans Variable",
  },
  {
    label: "Bento Outfit Geometric",
    heading: "Outfit Variable",
    body: "Plus Jakarta Sans Variable",
  },
  {
    label: "Kinetic Space Grotesk",
    heading: "Space Grotesk Variable",
    body: "Plus Jakarta Sans Variable",
  },
];

const ACCENT_SWATCHES: Array<{ hex: string; label: string }> = [
  { hex: "#C88A65", label: "Warm Terracotta Gold" },
  { hex: "#10B981", label: "Emerald Modern" },
  { hex: "#EA580C", label: "Sunset Promo" },
  { hex: "#C4411D", label: "Studio Terracotta" },
  { hex: "#0F766E", label: "Deep Teal" },
  { hex: "#2563EB", label: "Cobalt Blue" },
];

const SURFACE_STYLES: Array<{ id: BrandSurfaceStyle; label: string }> = [
  { id: "glass-dark", label: "Smoked Dark" },
  { id: "editorial-warm", label: "Warm Editorial" },
  { id: "glass-light", label: "Frosted Light" },
];

const WATERMARK_POSITIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: "top-left", label: "Top left" },
  { id: "top-right", label: "Top right" },
  { id: "none", label: "Hidden" },
];

function normalizeHexForInput(raw: string, fallback = "#C4411D"): string {
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  const shortMatch = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

function readImageAsDataUrl(file: File, onLoad: (dataUrl: string) => void) {
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === "string") {
      onLoad(reader.result);
    }
  };
  reader.readAsDataURL(file);
}

export function BrandKitDrawer() {
  const activeDrawer = useStudioStore((s) => s.activeDrawer);
  const project = useStudioStore((s) => s.activeProject);
  const lookStyles = useStudioStore((s) => s.lookStyles);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);

  const setDrawer = useStudioStore((s) => s.setDrawer);
  const updateBrandKit = useStudioStore((s) => s.updateBrandKit);
  const updatePropertySpec = useStudioStore((s) => s.updatePropertySpec);
  const updateLookPaletteColor = useStudioStore((s) => s.updateLookPaletteColor);
  const resetLookPalette = useStudioStore((s) => s.resetLookPalette);
  const updateLookFonts = useStudioStore((s) => s.updateLookFonts);

  const agentPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const agencyLogoInputRef = useRef<HTMLInputElement | null>(null);
  const { shouldRender, phase } = useAnimatedMount(activeDrawer === "brand-kit", 250);

  if (!shouldRender) return null;

  const copy = getUiCopy(uiLanguage);
  const bCopy = copy.brandDrawer;

  const surfaceLabels: Record<BrandSurfaceStyle, string> = {
    "glass-dark": bCopy.surfaceGlassDark,
    "editorial-warm": bCopy.surfaceEditorialWarm,
    "glass-light": bCopy.surfaceGlassLight,
  };
  const watermarkLabels: Record<WatermarkPosition, string> = {
    "top-left": bCopy.watermarkTopLeft,
    "top-right": bCopy.watermarkTopRight,
    none: bCopy.watermarkNone,
  };

  const kit = project.brandKit;
  const activeStyle = lookStyles[project.lookId];
  const activeAccentHex = kit.accentColor || activeStyle.palette.accent;
  const currentFontPairKey = `${kit.headingFont}|${kit.bodyFont}`;
  const selectedFontPairValue = FONT_PAIRS.some(
    (fp) => `${fp.heading}|${fp.body}` === currentFontPairKey,
  )
    ? currentFontPairKey
    : FONT_PAIRS.find((fp) => fp.heading === activeStyle.headlineFont)
      ? `${activeStyle.headlineFont}|${FONT_PAIRS.find((fp) => fp.heading === activeStyle.headlineFont)!.body}`
      : `${FONT_PAIRS[0].heading}|${FONT_PAIRS[0].body}`;

  return (
    <>
      <div
        className="neu-drawer-backdrop motion-backdrop"
        data-phase={phase}
        onClick={() => setDrawer(null)}
      />
      <aside
        className="neu-drawer motion-drawer-right overscroll-contain space-y-5 sm:space-y-6"
        data-phase={phase}
        role="dialog"
        aria-modal="true"
        aria-labelledby="brand-kit-drawer-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2
              id="brand-kit-drawer-title"
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {bCopy.title}
            </h2>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {bCopy.subtitle}
            </p>
          </div>
          <button
            type="button"
            className="neu-keycap shrink-0 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[38px] px-2.5 py-1.5"
            onClick={() => setDrawer(null)}
            aria-label={bCopy.closeBtn}
          >
            <X size={16} />
          </button>
        </div>

        {/* 1. Agent Profile + Avatar Photo Upload */}
        <div className="neu-raised p-4 sm:p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold m-0">{bCopy.agentSection}</h3>

          <div className="flex items-center gap-4">
            <div
              className="w-14 h-14 rounded-full overflow-hidden shrink-0 flex items-center justify-center border"
              style={{
                background: "var(--surface-recessed)",
                boxShadow: "var(--neu-inset)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {kit.agentPhotoDataUrl ? (
                <img
                  src={kit.agentPhotoDataUrl}
                  alt={kit.agentName || bCopy.agentPhotoLabel}
                  className="w-full h-full object-cover"
                />
              ) : (
                <User size={22} style={{ color: "var(--ink-faint)" }} aria-hidden="true" />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <span className="neu-label block">{bCopy.agentPhotoLabel}</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="neu-keycap text-sm min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                  onClick={() => agentPhotoInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>{bCopy.uploadPhotoBtn}</span>
                </button>
                {kit.agentPhotoDataUrl && (
                  <button
                    type="button"
                    className="neu-keycap text-sm min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5"
                    style={{ color: "var(--led-danger)" }}
                    onClick={() => updateBrandKit({ agentPhotoDataUrl: undefined })}
                  >
                    <Trash2 size={14} />
                    <span>{bCopy.removeBtn}</span>
                  </button>
                )}
              </div>
              <input
                ref={agentPhotoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    readImageAsDataUrl(file, (agentPhotoDataUrl) =>
                      updateBrandKit({ agentPhotoDataUrl }),
                    );
                  }
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div className="neu-field">
              <label htmlFor="bk-agent-name" className="neu-label">
                {bCopy.agentName}
              </label>
              <input
                id="bk-agent-name"
                type="text"
                className="neu-input"
                value={kit.agentName}
                onChange={(e) => updateBrandKit({ agentName: e.target.value })}
              />
            </div>

            <div className="neu-field">
              <label htmlFor="bk-agent-role" className="neu-label">
                {bCopy.agentRole}
              </label>
              <input
                id="bk-agent-role"
                type="text"
                className="neu-input"
                value={kit.agentRole ?? ""}
                onChange={(e) => updateBrandKit({ agentRole: e.target.value })}
              />
            </div>
          </div>
        </div>

        {/* 2. Agency Identity + Logo Upload + Watermark */}
        <div className="neu-raised p-4 sm:p-6 space-y-4">
          <h3 className="font-display text-lg font-semibold m-0">{bCopy.identitySection}</h3>

          <div className="neu-field">
            <label htmlFor="bk-agency" className="neu-label">
              {bCopy.agencyName}
            </label>
            <input
              id="bk-agency"
              type="text"
              className="neu-input"
              value={kit.agencyName}
              onChange={(e) => updateBrandKit({ agencyName: e.target.value })}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
            <div
              className="w-24 h-12 rounded-[10px] overflow-hidden shrink-0 flex items-center justify-center border p-1.5"
              style={{
                background: "var(--surface-recessed)",
                boxShadow: "var(--neu-inset)",
                borderColor: "var(--border-subtle)",
              }}
            >
              {kit.logoDataUrl ? (
                <img
                  src={kit.logoDataUrl}
                  alt={kit.agencyName || bCopy.logoLabel}
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <ImageIcon size={20} style={{ color: "var(--ink-faint)" }} aria-hidden="true" />
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <span className="neu-label block">{bCopy.logoLabel}</span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="neu-keycap text-sm min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                  onClick={() => agencyLogoInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>{bCopy.uploadLogoBtn}</span>
                </button>
                {kit.logoDataUrl && (
                  <button
                    type="button"
                    className="neu-keycap text-sm min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5"
                    style={{ color: "var(--led-danger)" }}
                    onClick={() => updateBrandKit({ logoDataUrl: undefined })}
                  >
                    <Trash2 size={14} />
                    <span>{bCopy.removeBtn}</span>
                  </button>
                )}
              </div>
              <input
                ref={agencyLogoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    readImageAsDataUrl(file, (logoDataUrl) => updateBrandKit({ logoDataUrl }));
                  }
                  e.target.value = "";
                }}
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="neu-label block">{bCopy.watermarkLabel}</span>
            <div
              className="neu-track oh-scroll-track w-full"
              role="group"
              aria-label={bCopy.watermarkLabel}
            >
              {WATERMARK_POSITIONS.map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  className="neu-track-item flex-1 text-xs sm:text-sm min-h-[44px] sm:min-h-[36px] px-2 sm:px-2.5 py-1.5"
                  aria-pressed={kit.watermarkPosition === pos.id}
                  onClick={() => updateBrandKit({ watermarkPosition: pos.id })}
                >
                  <span className="truncate">{watermarkLabels[pos.id]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Video Typography & Brand Colors */}
        <div className="neu-raised p-4 sm:p-6 space-y-5">
          <h3 className="font-display text-lg font-semibold m-0">
            {bCopy.fontsSection} &amp; {bCopy.paletteSection}
          </h3>

          <div className="neu-field">
            <label htmlFor="bk-font-pair" className="neu-label">
              {bCopy.fontsSection}
            </label>
            <select
              id="bk-font-pair"
              className="neu-input"
              value={selectedFontPairValue}
              onChange={(e) => {
                const [heading, body] = e.target.value.split("|");
                updateLookFonts(project.lookId, {
                  headlineFont: heading,
                  labelFont: body,
                  captionFont: body,
                });
              }}
            >
              {FONT_PAIRS.map((fp) => (
                <option key={fp.label} value={`${fp.heading}|${fp.body}`}>
                  {fp.label}
                </option>
              ))}
            </select>
          </div>

          <hr className="neu-divider" />

          {/* Brand Accent Color */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="bk-accent-color" className="neu-label">
                {bCopy.paletteSection}
              </label>
              <button
                type="button"
                className="neu-keycap text-sm min-h-[44px] sm:min-h-[34px] px-2.5 py-1"
                onClick={() => resetLookPalette(project.lookId)}
              >
                <RotateCcw size={14} />
                <span>{bCopy.resetPaletteBtn}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="bk-accent-color"
                className="neu-raised-sm px-3 py-2 inline-flex items-center gap-2.5 cursor-pointer"
                style={{ borderRadius: "var(--radius-sm)" }}
              >
                <input
                  id="bk-accent-color"
                  type="color"
                  value={normalizeHexForInput(activeAccentHex)}
                  onChange={(e) =>
                    updateLookPaletteColor(project.lookId, "accent", e.target.value)
                  }
                  className="w-7 h-7 rounded border-0 p-0 cursor-pointer bg-transparent shrink-0"
                />
                <span
                  className="font-mono-tabular text-sm font-semibold uppercase"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {activeAccentHex}
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Curated accent swatches">
                {ACCENT_SWATCHES.map((swatch) => {
                  const isActive =
                    activeAccentHex.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      title={swatch.label}
                      aria-label={`Set accent color to ${swatch.label} (${swatch.hex})`}
                      aria-pressed={isActive}
                      onClick={() =>
                        updateLookPaletteColor(project.lookId, "accent", swatch.hex)
                      }
                      className="w-10 h-10 sm:w-8 sm:h-8 rounded-full border-2 cursor-pointer transition-transform"
                      style={{
                        background: swatch.hex,
                        borderColor: isActive ? "var(--ink-primary)" : "#FFFFFF",
                        boxShadow: isActive
                          ? "0 0 0 2px #F2F1ED, 0 0 0 4px var(--ink-primary)"
                          : "var(--neu-raised-sm)",
                        transform: isActive ? "scale(1.08)" : "scale(1)",
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <hr className="neu-divider" />

          {/* Card Surface Style */}
          <div className="space-y-2">
            <span className="neu-label block">{bCopy.surfaceStyleLabel}</span>
            <div
              className="neu-track oh-scroll-track w-full"
              role="group"
              aria-label={bCopy.surfaceStyleLabel}
            >
              {SURFACE_STYLES.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  className="neu-track-item flex-1 text-xs min-h-[44px] sm:min-h-[38px] px-2 py-1.5"
                  aria-pressed={kit.surfaceStyle === style.id}
                  onClick={() => updateBrandKit({ surfaceStyle: style.id })}
                >
                  <span className="truncate">{surfaceLabels[style.id]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4. WhatsApp CTA & Optional TV/Desktop QR */}
        <div className="neu-raised p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <h3 className="font-display text-lg font-semibold m-0">
                {bCopy.agentWhatsapp} &amp; QR
              </h3>
              <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
                {bCopy.showQrLabel}
              </p>
            </div>
            <button
              type="button"
              className="neu-keycap shrink-0 min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
              aria-pressed={kit.showWhatsappQr}
              data-active={kit.showWhatsappQr}
              onClick={() => updateBrandKit({ showWhatsappQr: !kit.showWhatsappQr })}
            >
              <span
                className={
                  kit.showWhatsappQr ? "neu-led neu-led--sm neu-led--ready" : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <span>{kit.showWhatsappQr ? copy.scenes.qrShown : copy.scenes.qrHidden}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
            <QrPreviewCanvas
              phone={kit.agentWhatsapp}
              prefillText={`Hi ${kit.agentName}, I'd like details on ${project.propertySpec.title || "this property"}.`}
              accentColor={kit.primaryColor || "#18181B"}
              size={96}
            />
            <div className="w-full sm:flex-1 min-w-0 neu-field">
              <label htmlFor="bk-whatsapp" className="neu-label">
                {bCopy.agentWhatsapp}
              </label>
              <input
                id="bk-whatsapp"
                type="tel"
                className="neu-input"
                value={kit.agentWhatsapp}
                onChange={(e) => {
                  const next = e.target.value;
                  updateBrandKit({ agentWhatsapp: next });
                  updatePropertySpec({ agentPhoneWhatsapp: next });
                }}
                placeholder="+62 812-3456-7890"
              />
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
