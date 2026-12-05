import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  Copy,
  Crosshair,
  Download,
  FileText,
  Film,
  Grid2x2,
  Image as ImageIcon,
  Images,
  Layers,
  LayoutGrid,
  Loader2,
  Package,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
  Type,
  UserCheck,
  X,
} from "lucide-react";
import {
  CAROUSEL_THEME_PRESETS,
  relativeLuminance,
} from "@revs/canvas-compositor";
import {
  CAROUSEL_SLIDE_LAYOUTS,
  CAROUSEL_THEME_PACKS,
  GRAPHIC_TEXT_SCALES,
  type CarouselFormatPreset,
  type CarouselSlide,
  type CarouselSlideLayout,
  type CarouselSlideRole,
  type CarouselThemePack,
  type GraphicTextScale,
  type LocaleId,
  type MediaAsset,
  type PropertySpec,
  type ShotFitMode,
  type SpecPair,
} from "@revs/shared-types";
import { formatFileSize, getUiCopy } from "../lib/i18n.ts";
import { useSlidingTrackIndicator } from "../lib/motion.ts";
import { canNativeShareFiles } from "../lib/pwa.ts";
import {
  ensureProjectCarouselDeck,
  useStudioStore,
} from "../store/studio-store.ts";

function buildShareProbeFile(file: { fileName: string; mimeType: string; blob: Blob }): File {
  return new File([new Uint8Array(1)], file.fileName, {
    type: file.mimeType || file.blob.type || "application/octet-stream",
  });
}

type CarouselInspectorTab = "copy" | "photo";

const ROLE_TO_DEFAULT_LAYOUT: Record<CarouselSlideRole, CarouselSlideLayout> = {
  "hook-cover": "hero-editorial-band",
  "hero-space": "icon-dock-showcase",
  "spec-card": "magazine-split-header",
  "signature-room": "polaroid-amenity-grid",
  "location-access": "angled-bento-card",
  "floorplan-kpr": "blueprint-kpr-sheet",
  "cta-card": "advisor-split-cta",
};

function resolveSlideLayout(
  slide: Pick<CarouselSlide, "role" | "slideLayout">,
): CarouselSlideLayout {
  return (
    slide.slideLayout ??
    ROLE_TO_DEFAULT_LAYOUT[slide.role] ??
    "hero-editorial-band"
  );
}

function normalizeHexForInput(color: string | undefined, fallback: string): string {
  const raw = (color ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

function buildDefaultSpecPairs(
  spec: PropertySpec,
  locale: LocaleId,
): SpecPair[] {
  const isId = locale === "id-ID";
  const pairs: SpecPair[] = [];
  if (spec.landAreaSqm !== undefined) {
    pairs.push({ label: isId ? "LT" : "Land", value: `${spec.landAreaSqm} m²` });
  }
  if (spec.buildingAreaSqm !== undefined) {
    pairs.push({
      label: isId ? "LB" : "Build",
      value: `${spec.buildingAreaSqm} m²`,
    });
  }
  if (spec.areaSqft !== undefined && pairs.length === 0) {
    pairs.push({ label: "Area", value: `${spec.areaSqft} sqft` });
  }
  if (spec.bedrooms !== undefined) {
    pairs.push({ label: isId ? "KT" : "Beds", value: String(spec.bedrooms) });
  }
  if (spec.bathrooms !== undefined) {
    pairs.push({ label: isId ? "KM" : "Baths", value: String(spec.bathrooms) });
  }
  if (spec.carports !== undefined) {
    pairs.push({
      label: isId ? "Carport" : "Garage",
      value: String(spec.carports),
    });
  }
  if (spec.certificate) {
    pairs.push({ label: isId ? "Legal" : "Title", value: spec.certificate });
  }
  if (pairs.length === 0) {
    pairs.push(
      {
        label: isId ? "Tipe" : "Type",
        value: spec.propertyType || "Residence",
      },
      {
        label: "Mode",
        value: spec.listingMode === "rent" ? "For Rent" : "For Sale",
      },
    );
  }
  return pairs.slice(0, 6);
}

function SlideThumbMedia({
  asset,
  objectPosition,
}: {
  asset?: MediaAsset;
  objectPosition?: string;
}) {
  if (asset?.previewUrl && asset.kind === "photo") {
    return (
      <img
        src={asset.previewUrl}
        alt={asset.fileName}
        draggable={false}
        className="w-full h-full object-cover pointer-events-none"
        style={objectPosition ? { objectPosition } : undefined}
      />
    );
  }
  if (asset?.previewUrl && asset.kind === "video") {
    return (
      <video
        src={asset.previewUrl}
        muted
        playsInline
        preload="metadata"
        className="w-full h-full object-cover pointer-events-none"
        style={objectPosition ? { objectPosition } : undefined}
      />
    );
  }
  return (
    <div className="w-full h-full flex items-center justify-center text-white/60">
      {asset?.kind === "video" ? <Film size={18} /> : <ImageIcon size={18} />}
    </div>
  );
}

function PinterestLayoutWireframe({
  layout,
  paper,
  accent,
  block,
  ink,
}: {
  layout: CarouselSlideLayout;
  paper: string;
  accent: string;
  block: string;
  ink: string;
}) {
  const isDarkPaper = relativeLuminance(paper) < 0.28;
  const photoGrad = "linear-gradient(155deg, #334155 0%, #171B22 100%)";
  const barWhite = "rgba(255, 255, 255, 0.92)";
  const barWhiteSoft = "rgba(255, 255, 255, 0.45)";
  const inkSoft = isDarkPaper
    ? "rgba(250, 248, 244, 0.42)"
    : "rgba(28, 25, 23, 0.34)";

  return (
    <div
      className="layout-wireframe-stage"
      aria-hidden="true"
      style={{
        width: 68,
        aspectRatio: "4 / 5",
        padding: 0,
        background:
          layout === "hero-editorial-band" ||
          layout === "icon-dock-showcase" ||
          layout === "polaroid-amenity-grid"
            ? photoGrad
            : paper,
      }}
    >
      {/* 1. Hero Editorial Band: Full-bleed dark photo + left accent ribbon + lower display headline + 3-col spec strip */}
      {layout === "hero-editorial-band" && (
        <div className="flex flex-col h-full w-full justify-between py-1.5">
          <div
            className="h-[6px] w-8 rounded-r-full"
            style={{ background: accent }}
          />
          <div className="px-1.5 space-y-1">
            <div className="space-y-0.5">
              <div
                className="h-[5px] w-full rounded-[1.5px]"
                style={{ background: barWhite }}
              />
              <div
                className="h-[5px] w-3/4 rounded-[1.5px]"
                style={{ background: barWhite }}
              />
            </div>
            <div className="flex items-center justify-between gap-1">
              <div
                className="h-[4px] w-6 rounded-full"
                style={{ background: accent }}
              />
              <div
                className="h-[3.5px] w-4 rounded-full"
                style={{ background: barWhiteSoft }}
              />
            </div>
            <div
              className="grid grid-cols-3 rounded-[3px] overflow-hidden"
              style={{
                background: "rgba(10, 12, 18, 0.72)",
                border: "1px solid rgba(255, 255, 255, 0.25)",
              }}
            >
              {[0, 1, 2].map((col) => (
                <div
                  key={col}
                  className="py-1 flex flex-col items-center gap-0.5"
                  style={{
                    borderLeft:
                      col > 0 ? "1px solid rgba(255,255,255,0.22)" : undefined,
                  }}
                >
                  <div
                    className="h-[2px] w-2.5 rounded-full"
                    style={{ background: accent }}
                  />
                  <div
                    className="h-[3px] w-3 rounded-[1px]"
                    style={{ background: barWhite }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. Magazine Split Header: Ivory top 30% + straddling accent pill + framed photo + footer */}
      {layout === "magazine-split-header" && (
        <div className="flex flex-col h-full w-full">
          <div
            className="px-1.5 pt-2 pb-2 flex flex-col items-center gap-1"
            style={{
              background: paper,
              borderBottom: "1px solid rgba(28, 25, 23, 0.14)",
            }}
          >
            <div
              className="h-[2px] w-5 rounded-full"
              style={{ background: accent }}
            />
            <div
              className="h-[4.5px] w-11 rounded-[1.5px]"
              style={{ background: ink }}
            />
          </div>
          <div className="flex justify-center -mt-[4px] z-10">
            <div
              className="h-[6px] w-8 rounded-full"
              style={{
                background: accent,
                boxShadow: `0 0 0 1.5px ${paper}`,
              }}
            />
          </div>
          <div className="flex-1 px-1.5 pt-1 pb-1 flex flex-col">
            <div
              className="flex-1 rounded-[4px] flex flex-col justify-end p-1"
              style={{ background: photoGrad }}
            >
              <div
                className="h-[5px] w-full rounded-[2px]"
                style={{ background: "rgba(15, 20, 28, 0.78)" }}
              />
            </div>
          </div>
          <div
            className="h-[7px] px-1.5 flex items-center justify-between"
            style={{
              background: paper,
              borderTop: "1px solid rgba(28, 25, 23, 0.14)",
            }}
          >
            <div
              className="h-[2.5px] w-5 rounded-full"
              style={{ background: ink }}
            />
            <div
              className="h-[2px] w-4 rounded-full"
              style={{ background: inkSoft }}
            />
          </div>
        </div>
      )}

      {/* 3. Color-Block Inset: 52% solid block left + 48% paper right + white-rimmed inset photo + footer */}
      {layout === "color-block-inset" && (
        <div
          className="flex flex-col h-full w-full justify-between"
          style={{
            background: `linear-gradient(90deg, ${block} 0%, ${block} 52%, ${paper} 52%, ${paper} 100%)`,
          }}
        >
          <div className="px-1.5 pt-2 w-[52%] space-y-1">
            <div
              className="h-[2px] w-4 rounded-full"
              style={{ background: accent }}
            />
            <div
              className="h-[4px] w-full rounded-[1px]"
              style={{ background: barWhite }}
            />
            <div
              className="h-[4px] w-4/5 rounded-[1px]"
              style={{ background: barWhite }}
            />
          </div>

          <div className="px-1.5">
            <div
              className="h-8 w-full rounded-[4px]"
              style={{
                background: photoGrad,
                border: "2px solid #FFFFFF",
                boxShadow: "0 3px 6px rgba(0,0,0,0.28)",
              }}
            />
          </div>

          <div
            className="h-[9px] px-1.5 flex items-center justify-between"
            style={{
              background: paper,
              borderTop: "1px solid rgba(28, 25, 23, 0.14)",
            }}
          >
            <div
              className="h-[2px] w-3.5 rounded-full"
              style={{ background: ink }}
            />
            <div
              className="h-[4px] w-4 rounded-full"
              style={{ background: accent }}
            />
            <div
              className="h-[2px] w-3.5 rounded-full"
              style={{ background: inkSoft }}
            />
          </div>
        </div>
      )}

      {/* 4. Polaroid Amenity Grid: Deep atmospheric bg + top headline + 4 staggered white Polaroids */}
      {layout === "polaroid-amenity-grid" && (
        <div
          className="flex flex-col h-full w-full justify-between px-1 py-1.5"
          style={{
            background:
              "linear-gradient(180deg, #13283F 0%, #0E1624 55%, #070B12 100%)",
          }}
        >
          <div className="flex flex-col items-center gap-0.5 pt-0.5">
            <div
              className="h-[2px] w-4 rounded-full"
              style={{ background: accent }}
            />
            <div
              className="h-[4px] w-10 rounded-[1.5px]"
              style={{ background: barWhite }}
            />
          </div>

          <div className="grid grid-cols-4 gap-[3px] items-center my-auto px-0.5">
            {[0, 1, 2, 3].map((cardIdx) => (
              <div
                key={cardIdx}
                className="bg-white rounded-[2px] p-[1.5px] pb-[4px] flex flex-col"
                style={{
                  transform:
                    cardIdx % 2 === 0 ? "translateY(-2px)" : "translateY(2px)",
                  boxShadow: "0 2px 4px rgba(0,0,0,0.35)",
                }}
              >
                <div
                  className="h-5 w-full rounded-[1px]"
                  style={{
                    background:
                      cardIdx % 2 === 0
                        ? "linear-gradient(160deg, #475569, #1E293B)"
                        : "linear-gradient(160deg, #64748B, #334155)",
                  }}
                />
                <div
                  className="h-[1.5px] w-3/4 mx-auto mt-[2px] rounded-full"
                  style={{ background: inkSoft }}
                />
              </div>
            ))}
          </div>

          <div
            className="h-[3.5px] w-11 mx-auto rounded-full"
            style={{ background: "rgba(255,255,255,0.22)" }}
          />
        </div>
      )}

      {/* 5. Icon Dock Showcase: Full-bleed photo + top-left headline + bottom frosted 4-icon dock + crisp white swipe */}
      {layout === "icon-dock-showcase" && (
        <div className="flex flex-col h-full w-full justify-between p-1.5">
          <div className="space-y-1 pt-0.5">
            <div
              className="h-[2px] w-5 rounded-full"
              style={{ background: accent }}
            />
            <div
              className="h-[5px] w-11 rounded-[1.5px]"
              style={{ background: barWhite }}
            />
            <div
              className="h-[3px] w-8 rounded-full"
              style={{ background: barWhiteSoft }}
            />
          </div>

          <div className="space-y-1">
            <div
              className="grid grid-cols-4 rounded-[4px] py-1 px-0.5"
              style={{
                background: "rgba(15, 20, 30, 0.72)",
                border: "1px solid rgba(255, 255, 255, 0.3)",
              }}
            >
              {[0, 1, 2, 3].map((col) => (
                <div
                  key={col}
                  className="flex flex-col items-center gap-0.5"
                  style={{
                    borderLeft:
                      col > 0 ? "1px solid rgba(255,255,255,0.18)" : undefined,
                  }}
                >
                  <div
                    className="w-[4px] h-[4px] rounded-full"
                    style={{ background: accent }}
                  />
                  <div
                    className="h-[2.5px] w-2 rounded-[1px]"
                    style={{ background: barWhite }}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <div className="h-[4px] w-5 rounded-full bg-white" />
            </div>
          </div>
        </div>
      )}

      {/* 6. Angled Bento Card: Paper bg + left two-tone headline/bullets + right tilted accent card + rounded photo + circle badge */}
      {layout === "angled-bento-card" && (
        <div className="flex flex-col h-full w-full justify-between">
          <div className="flex-1 grid grid-cols-[46%_54%] gap-1 px-1.5 pt-2 pb-1 items-center">
            <div className="space-y-1">
              <div
                className="h-[2px] w-3.5 rounded-full"
                style={{ background: accent }}
              />
              <div
                className="h-[4px] w-full rounded-[1px]"
                style={{ background: accent }}
              />
              <div
                className="h-[4px] w-4/5 rounded-[1px]"
                style={{ background: ink }}
              />
              <div className="space-y-1 pt-0.5">
                {[0, 1, 2].map((r) => (
                  <div key={r} className="flex items-center gap-0.5">
                    <div
                      className="w-[3px] h-[3px] rounded-full shrink-0"
                      style={{ background: accent }}
                    />
                    <div
                      className="h-[2px] flex-1 rounded-full"
                      style={{ background: inkSoft }}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="relative h-11 flex items-center justify-center">
              <div
                className="absolute inset-0.5 rounded-[4px]"
                style={{
                  background: accent,
                  transform: "rotate(7deg)",
                }}
              />
              <div
                className="relative w-full h-full rounded-[4px]"
                style={{
                  background: photoGrad,
                  border: "1.5px solid #FFFFFF",
                }}
              />
              <div
                className="absolute -bottom-1 -left-1 w-3.5 h-3.5 rounded-full"
                style={{
                  background: accent,
                  border: `1.5px solid ${paper}`,
                }}
              />
            </div>
          </div>

          <div
            className="h-[7px] px-1.5 flex items-center justify-between"
            style={{
              background: paper,
              borderTop: "1px solid rgba(28, 25, 23, 0.14)",
            }}
          >
            <div
              className="h-[2.5px] w-5 rounded-full"
              style={{ background: ink }}
            />
            <div
              className="h-[2px] w-4 rounded-full"
              style={{ background: inkSoft }}
            />
          </div>
        </div>
      )}

      {/* 7. Blueprint KPR Sheet: Top 56% blueprint floorplan mat + overlapping porcelain price & KPR sheet */}
      {layout === "blueprint-kpr-sheet" && (
        <div
          className="flex flex-col h-full w-full justify-between"
          style={{ background: "#ECE7DD" }}
        >
          <div className="px-1.5 pt-2 pb-1 flex-1 flex items-center justify-center">
            <div className="w-full h-full rounded-[4px] bg-white border border-black/15 p-1 flex items-center justify-center">
              <svg viewBox="0 0 36 24" className="w-full h-full" fill="none">
                <rect
                  x="2"
                  y="2"
                  width="32"
                  height="20"
                  stroke="#64748B"
                  strokeWidth="1.4"
                />
                <line
                  x1="15"
                  y1="2"
                  x2="15"
                  y2="14"
                  stroke="#64748B"
                  strokeWidth="1.2"
                />
                <line
                  x1="2"
                  y1="14"
                  x2="24"
                  y2="14"
                  stroke="#64748B"
                  strokeWidth="1.2"
                />
                <line
                  x1="24"
                  y1="2"
                  x2="24"
                  y2="22"
                  stroke={accent}
                  strokeWidth="1.2"
                />
              </svg>
            </div>
          </div>

          <div
            className="rounded-t-[7px] px-1.5 pt-1.5 pb-1.5 space-y-1"
            style={{
              background: paper,
              borderTop: "1px solid rgba(28, 25, 23, 0.14)",
            }}
          >
            <div className="flex items-center justify-between gap-1">
              <div
                className="h-[2px] w-5 rounded-full"
                style={{ background: accent }}
              />
              <div
                className="h-[3px] w-4 rounded-full"
                style={{ border: `1px solid ${accent}` }}
              />
            </div>
            <div
              className="h-[5.5px] w-10 rounded-[1.5px]"
              style={{ background: ink }}
            />
            <div
              className="h-[5px] w-full rounded-[3px]"
              style={{ background: accent }}
            />
          </div>
        </div>
      )}

      {/* 8. Advisor Split CTA: Paper bg + left accent headline/3 contact pills/QR + right arched portrait frame */}
      {layout === "advisor-split-cta" && (
        <div
          className="h-full w-full p-1.5 flex items-stretch gap-1"
          style={{ background: paper }}
        >
          <div className="w-[54%] flex flex-col justify-between py-0.5">
            <div className="space-y-1">
              <div
                className="h-[4px] w-full rounded-[1px]"
                style={{ background: accent }}
              />
              <div
                className="h-[2.5px] w-4/5 rounded-full"
                style={{ background: inkSoft }}
              />
            </div>
            <div className="space-y-1">
              <div
                className="h-[4px] w-full rounded-full"
                style={{ background: accent }}
              />
              <div
                className="h-[4px] w-full rounded-full"
                style={{ background: accent }}
              />
              <div
                className="h-[4px] w-5/6 rounded-full"
                style={{ background: accent }}
              />
            </div>
            <div
              className="w-4 h-4 rounded-[2px] p-[1.5px] grid grid-cols-2 gap-[1px]"
              style={{
                background: "#FFFFFF",
                border: "1px solid rgba(28, 25, 23, 0.25)",
              }}
            >
              <div style={{ background: ink }} />
              <div style={{ background: inkSoft }} />
              <div style={{ background: inkSoft }} />
              <div style={{ background: ink }} />
            </div>
          </div>

          <div className="w-[46%] flex flex-col items-center justify-between py-0.5 gap-1">
            <div
              className="w-full flex-1 rounded-t-full rounded-b-[3px]"
              style={{
                background: photoGrad,
                border: `1.5px solid ${accent}`,
              }}
            />
            <div className="flex flex-col items-center gap-0.5 w-full">
              <div
                className="w-2.5 h-2.5 rounded-[2px]"
                style={{ background: accent }}
              />
              <div
                className="h-[2px] w-4/5 rounded-full"
                style={{ background: ink }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function CarouselConsole() {
  const project = useStudioStore((s) => s.activeProject);
  const activeCarouselStep = useStudioStore((s) => s.activeCarouselStep);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const selectedCarouselSlideId = useStudioStore(
    (s) => s.selectedCarouselSlideId,
  );
  const busyMessage = useStudioStore((s) => s.busyMessage);
  const isExporting = useStudioStore((s) => s.isExporting);
  const lastCarouselFiles = useStudioStore((s) => s.lastCarouselFiles);

  const duplicateProjectAsKind = useStudioStore((s) => s.duplicateProjectAsKind);
  const setCarouselStep = useStudioStore((s) => s.setCarouselStep);
  const selectCarouselSlide = useStudioStore((s) => s.selectCarouselSlide);
  const updateCarouselDeckConfig = useStudioStore(
    (s) => s.updateCarouselDeckConfig,
  );
  const regenerateCarouselDeck = useStudioStore(
    (s) => s.regenerateCarouselDeck,
  );
  const updateCarouselSlide = useStudioStore((s) => s.updateCarouselSlide);
  const addCarouselSlide = useStudioStore((s) => s.addCarouselSlide);
  const duplicateCarouselSlide = useStudioStore(
    (s) => s.duplicateCarouselSlide,
  );
  const removeCarouselSlide = useStudioStore((s) => s.removeCarouselSlide);
  const reorderCarouselSlide = useStudioStore((s) => s.reorderCarouselSlide);
  const exportCarouselQuick = useStudioStore((s) => s.exportCarouselQuick);
  const exportCarouselBundle = useStudioStore((s) => s.exportCarouselBundle);
  const downloadCarouselZip = useStudioStore((s) => s.downloadCarouselZip);
  const downloadExportFile = useStudioStore((s) => s.downloadExportFile);
  const shareExportFiles = useStudioStore((s) => s.shareExportFiles);
  const updateSocialCaption = useStudioStore((s) => s.updateSocialCaption);
  const updateBrandKit = useStudioStore((s) => s.updateBrandKit);
  const setDrawer = useStudioStore((s) => s.setDrawer);
  const showToast = useStudioStore((s) => s.showToast);

  const copy = getUiCopy(uiLanguage);
  const cCopy = copy.carousel;
  const sCopy = copy.scenes;
  const eCopy = copy.export;
  const isId = uiLanguage === "id";
  const isBusy = Boolean(busyMessage) || isExporting;

  // View A state
  const [inspectorTab, setInspectorTab] = useState<CarouselInspectorTab>("copy");
  const isDraggingFocalRef = useRef(false);
  const formatTrackRef = useRef<HTMLDivElement | null>(null);
  const textScaleTrackRef = useRef<HTMLDivElement | null>(null);
  const inspectorTrackRef = useRef<HTMLDivElement | null>(null);

  // View B state
  const [include4x5, setInclude4x5] = useState(true);
  const [include9x16, setInclude9x16] = useState(true);
  const [includePdf, setIncludePdf] = useState(true);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [hashtagsDraft, setHashtagsDraft] = useState(() =>
    project.hashtags.join(" "),
  );

  useEffect(() => {
    setHashtagsDraft(project.hashtags.join(" "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const normalizedHashtagsStore = project.hashtags.join(" ");
  useEffect(() => {
    setHashtagsDraft((prev) => {
      const normalizedPrev = prev
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(" ");
      return normalizedPrev === normalizedHashtagsStore
        ? prev
        : normalizedHashtagsStore;
    });
  }, [normalizedHashtagsStore]);

  const deck = useMemo(() => ensureProjectCarouselDeck(project), [project]);

  const activeThemePack: CarouselThemePack =
    deck.themePack && deck.themePack in CAROUSEL_THEME_PRESETS
      ? deck.themePack
      : project.lookId === "flash-promo"
        ? "bold-colorblock"
        : project.lookId === "clean-modern"
          ? "atmospheric-luxe"
          : "editorial-ivory";

  const activePreset = CAROUSEL_THEME_PRESETS[activeThemePack];
  const resolvedPaper = normalizeHexForInput(deck.customPaperColor, activePreset.paper);
  const resolvedBlock = normalizeHexForInput(deck.customBlockColor, activePreset.blockColor);
  const resolvedAccent = normalizeHexForInput(deck.customAccentColor, activePreset.accent);
  const resolvedInk = relativeLuminance(resolvedPaper) < 0.28 ? "#FAF8F4" : "#1C1917";
  const hasCustomColors = Boolean(
    deck.customPaperColor || deck.customBlockColor || deck.customAccentColor,
  );

  const showBrandFooter = deck.showBrandFooterBar !== false;

  const activeSlideIndex = useMemo(() => {
    if (deck.slides.length === 0) return -1;
    const found = deck.slides.findIndex(
      (s) => s.id === selectedCarouselSlideId,
    );
    return found >= 0 ? found : 0;
  }, [deck.slides, selectedCarouselSlideId]);

  const activeSlide =
    activeSlideIndex >= 0 ? deck.slides[activeSlideIndex] : deck.slides[0];

  const formatIndicator = useSlidingTrackIndicator(
    formatTrackRef,
    `${deck.previewFormat}:${activeCarouselStep}:${uiLanguage}`,
  );
  const textScaleIndicator = useSlidingTrackIndicator(
    textScaleTrackRef,
    `${deck.textScale ?? "standard"}:${activeCarouselStep}:${uiLanguage}`,
  );
  const inspectorIndicator = useSlidingTrackIndicator(
    inspectorTrackRef,
    `${inspectorTab}:${activeCarouselStep}:${uiLanguage}:${Boolean(activeSlide)}`,
  );

  const activeSlideLayout: CarouselSlideLayout = activeSlide
    ? resolveSlideLayout(activeSlide)
    : "hero-editorial-band";

  const assetById = useMemo(
    () => new Map(project.assets.map((asset) => [asset.id, asset])),
    [project.assets],
  );

  const isSeamlessSlide2 = deck.seamlessSplitPair && activeSlideIndex === 1;
  const photoTargetSlideId =
    isSeamlessSlide2 && deck.slides[0] ? deck.slides[0].id : activeSlide?.id;
  const slide1Asset = deck.slides[0]?.assetId
    ? assetById.get(deck.slides[0].assetId)
    : project.assets[0];
  const ownActiveAsset = activeSlide?.assetId
    ? assetById.get(activeSlide.assetId)
    : undefined;
  const effectiveActiveAsset = isSeamlessSlide2
    ? slide1Asset ?? ownActiveAsset ?? project.assets[0]
    : ownActiveAsset ?? project.assets[0];

  const autoSecondaryIds = useMemo(() => {
    const ordered = [
      ...project.assets.filter((a) => a.inferredCategory !== "floorplan"),
      ...project.assets.filter((a) => a.inferredCategory === "floorplan"),
    ];
    return Array.from(new Set(ordered.map((a) => a.id))).slice(0, 4);
  }, [project.assets]);

  const displayedSecondaryIds = useMemo(() => {
    if (!activeSlide) return [];
    if (activeSlide.secondaryAssetIds !== undefined) {
      return activeSlide.secondaryAssetIds
        .filter((id) => assetById.has(id))
        .slice(0, 4);
    }
    return autoSecondaryIds;
  }, [activeSlide, assetById, autoSecondaryIds]);

  const effectiveSpecPairs: SpecPair[] = useMemo(() => {
    if (!activeSlide) return [];
    if (activeSlide.specPairs !== undefined) {
      return activeSlide.specPairs.slice(0, 6);
    }
    return buildDefaultSpecPairs(project.propertySpec, project.locale);
  }, [activeSlide, project.propertySpec, project.locale]);

  const effectiveListItems: string[] = useMemo(() => {
    if (!activeSlide) return [];
    return activeSlide.listItems ?? [];
  }, [activeSlide]);

  const effectiveFitMode: ShotFitMode =
    activeSlide?.fitMode ??
    (effectiveActiveAsset?.inferredCategory === "floorplan"
      ? "frosted-contain"
      : "cover");

  const activeFocalPoint = (
    isSeamlessSlide2 ? deck.slides[0]?.focalPoint : activeSlide?.focalPoint
  ) ??
    effectiveActiveAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 };

  const showSpecPairsEditor = Boolean(
    activeSlide &&
      (activeSlide.role === "spec-card" ||
        activeSlideLayout === "magazine-split-header" ||
        activeSlideLayout === "icon-dock-showcase" ||
        activeSlideLayout === "hero-editorial-band" ||
        activeSlide.blockType === "spec-chips"),
  );

  const showListItemsEditor = Boolean(
    activeSlide &&
      (activeSlide.role === "signature-room" ||
        activeSlideLayout === "angled-bento-card" ||
        activeSlideLayout === "polaroid-amenity-grid" ||
        activeSlideLayout === "color-block-inset" ||
        activeSlide.blockType === "checklist"),
  );

  const showCtaBrandShortcut = Boolean(
    activeSlide &&
      (activeSlideLayout === "advisor-split-cta" ||
        activeSlide.role === "cta-card" ||
        activeSlide.blockType === "agent-end-card"),
  );

  const commitFocalFromPointer = (
    e: React.PointerEvent<HTMLDivElement>,
    slideId: string,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rawX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const rawY = (e.clientY - rect.top) / Math.max(1, rect.height);
    const x = Math.round(Math.max(0.05, Math.min(0.95, rawX)) * 100) / 100;
    const y = Math.round(Math.max(0.05, Math.min(0.95, rawY)) * 100) / 100;
    updateCarouselSlide(slideId, { focalPoint: { x, y } });
  };

  const handleToggleSecondaryAsset = (assetId: string) => {
    if (!activeSlide) return;
    const current =
      activeSlide.secondaryAssetIds !== undefined
        ? activeSlide.secondaryAssetIds.filter((id) => assetById.has(id))
        : displayedSecondaryIds;
    if (current.includes(assetId)) {
      updateCarouselSlide(activeSlide.id, {
        secondaryAssetIds: current.filter((id) => id !== assetId),
      });
      return;
    }
    if (current.length >= 4) {
      showToast(
        "info",
        isId
          ? "Maksimal 4 foto kolase — klik foto bernomor untuk menggantinya."
          : "Up to 4 collage photos — deselect a numbered photo to swap.",
      );
      return;
    }
    updateCarouselSlide(activeSlide.id, {
      secondaryAssetIds: [...current, assetId],
    });
  };

  const fullCaptionCopy = [
    project.socialCaptionText.trim(),
    project.hashtags.join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
  const shareTitle = project.name || project.propertySpec.title || copy.brandName;
  const shareText = fullCaptionCopy || undefined;

  const { shareableCarouselFileNames, canShareAllCarouselFiles } = useMemo(() => {
    const supported = new Set<string>();
    if (typeof File === "undefined" || lastCarouselFiles.length === 0) {
      return { shareableCarouselFileNames: supported, canShareAllCarouselFiles: false };
    }
    const probes = lastCarouselFiles.map((file) => {
      const probe = buildShareProbeFile(file);
      if (canNativeShareFiles([probe])) {
        supported.add(file.fileName);
      }
      return probe;
    });
    return {
      shareableCarouselFileNames: supported,
      canShareAllCarouselFiles: canNativeShareFiles(probes),
    };
  }, [lastCarouselFiles]);

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(fullCaptionCopy);
      setCopiedCaption(true);
      showToast(
        "success",
        isId
          ? "Caption dan tagar berhasil disalin."
          : "Caption and hashtags copied.",
      );
      setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      showToast(
        "warning",
        isId
          ? "Tidak dapat mengakses clipboard di browser ini."
          : "Could not access clipboard in this browser.",
      );
    }
  };

  const whatsappDisplay = (
    project.brandKit.agentWhatsapp ||
    project.propertySpec.agentPhoneWhatsapp ||
    ""
  ).trim();

  const slideCountLabel = isId
    ? `${deck.slides.length} slide`
    : `${deck.slides.length} slides`;

  /* =========================================================================
     VIEW B: 03 EXPORT PACK (`activeCarouselStep === "export"`)
     ========================================================================= */
  if (activeCarouselStep === "export") {
    return (
      <section
        id="carousel-panel-export"
        role="tabpanel"
        aria-labelledby="carousel-tab-export"
        className="space-y-6"
      >
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1
              className="font-display text-2xl font-semibold leading-tight m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {cCopy.exportStepTitle}
            </h1>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {cCopy.exportStepSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="neu-keycap"
              onClick={() => setCarouselStep("design")}
            >
              <span>{isId ? "← Desain Slide" : "← Slide Design"}</span>
            </button>

            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ color: "var(--ink-secondary)" }}
              onClick={() => void duplicateProjectAsKind(project.id, "reel")}
              title={copy.workspaces.createMatchingReelBtn}
            >
              <Film size={14} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
              <span>{copy.workspaces.createMatchingReelBtn}</span>
            </button>
          </div>
        </header>

        {/* Main Carousel Export Pack Card */}
        <div className="neu-raised p-4 sm:p-6 space-y-6">
          {/* Pre-Flight Summary Bar */}
          <div
            className="grid grid-cols-2 xl:grid-cols-4 gap-3 pb-6 border-b"
            style={{ borderColor: "var(--border-subtle)" }}
            aria-label="Carousel pre-flight summary"
          >
            {/* 1. Slide Count */}
            <button
              type="button"
              onClick={() => setCarouselStep("design")}
              className="text-left px-4 py-3 rounded-[14px] border flex items-center justify-between gap-2.5 cursor-pointer transition-all"
              style={{
                background: "var(--surface-raised)",
                boxShadow: "var(--neu-raised-sm)",
                borderColor: "rgba(255, 255, 255, 0.85)",
              }}
            >
              <div className="min-w-0 space-y-0.5">
                <span
                  className="text-xs font-semibold block"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {isId ? "Jumlah Slide" : "Carousel Deck"}
                </span>
                <span
                  className="font-mono-tabular text-sm font-semibold block truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {slideCountLabel}
                </span>
              </div>
              <span
                className="neu-led neu-led--sm neu-led--ready shrink-0"
                aria-hidden="true"
              />
            </button>

            {/* 2. Active Theme Pack */}
            <button
              type="button"
              onClick={() => setCarouselStep("design")}
              className="text-left px-4 py-3 rounded-[14px] border flex items-center justify-between gap-2.5 cursor-pointer transition-all"
              style={{
                background: "var(--surface-raised)",
                boxShadow: "var(--neu-raised-sm)",
                borderColor: "rgba(255, 255, 255, 0.85)",
              }}
            >
              <div className="min-w-0 space-y-0.5">
                <span
                  className="text-xs font-semibold block"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {cCopy.themePackLabel}
                </span>
                <span
                  className="text-sm font-semibold block truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {cCopy.themePacks[activeThemePack].title}
                </span>
              </div>
              <span
                className="neu-led neu-led--sm neu-led--ready shrink-0"
                aria-hidden="true"
              />
            </button>

            {/* 3. Seamless Split Status */}
            <button
              type="button"
              onClick={() => setCarouselStep("design")}
              className="text-left px-4 py-3 rounded-[14px] border flex items-center justify-between gap-2.5 cursor-pointer transition-all"
              style={{
                background: "var(--surface-raised)",
                boxShadow: "var(--neu-raised-sm)",
                borderColor: "rgba(255, 255, 255, 0.85)",
              }}
            >
              <div className="min-w-0 space-y-0.5">
                <span
                  className="text-xs font-semibold block"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {cCopy.seamlessSplitLabel}
                </span>
                <span
                  className="font-mono-tabular text-sm font-semibold block truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {deck.seamlessSplitPair
                    ? isId
                      ? "S1↔S2 Aktif"
                      : "S1↔S2 Active"
                    : isId
                      ? "Standar"
                      : "Standard"}
                </span>
              </div>
              <span
                className={
                  deck.seamlessSplitPair
                    ? "neu-led neu-led--sm neu-led--ready shrink-0"
                    : "neu-led neu-led--sm shrink-0"
                }
                aria-hidden="true"
              />
            </button>

            {/* 4. WhatsApp CTA Check */}
            <button
              type="button"
              onClick={() => setDrawer("brand-kit")}
              className="text-left px-4 py-3 rounded-[14px] border flex items-center justify-between gap-2.5 cursor-pointer transition-all"
              style={{
                background: whatsappDisplay ? "var(--surface-raised)" : "#FDF6EC",
                boxShadow: "var(--neu-raised-sm)",
                borderColor: whatsappDisplay
                  ? "rgba(255, 255, 255, 0.85)"
                  : "rgba(180, 83, 9, 0.28)",
              }}
            >
              <div className="min-w-0 space-y-0.5">
                <span
                  className="text-xs font-semibold block"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {eCopy.preflightWhatsapp}
                </span>
                <span
                  className="text-sm font-semibold block truncate"
                  style={{
                    color: whatsappDisplay
                      ? "var(--ink-primary)"
                      : "var(--accent-hover)",
                  }}
                >
                  {whatsappDisplay ||
                    `${eCopy.preflightMissingWa} · ${copy.topBar.brandKit} →`}
                </span>
              </div>
              <span
                className={
                  whatsappDisplay
                    ? "neu-led neu-led--sm neu-led--ready shrink-0"
                    : "neu-led neu-led--sm neu-led--caution shrink-0"
                }
                aria-hidden="true"
              />
            </button>
          </div>

          {/* 3 Deliverable Selection Cards */}
          <div className="space-y-3">
            <span className="neu-label block">{eCopy.includeLabel}</span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  {
                    id: "carousel-4x5",
                    title: isId
                      ? "Carousel Feed Instagram (4:5 JPG · 1080×1350)"
                      : "Instagram Feed Carousel (4:5 JPG · 1080×1350)",
                    desc: eCopy.carousel4x5Desc,
                    badge: `1080×1350 · ${slideCountLabel}`,
                    checked: include4x5,
                    toggle: () => setInclude4x5((v) => !v),
                  },
                  {
                    id: "carousel-9x16",
                    title: isId
                      ? "Mode Foto TikTok (9:16 JPG · 1080×1920)"
                      : "TikTok Photo Mode (9:16 JPG · 1080×1920)",
                    desc: eCopy.carousel9x16Desc,
                    badge: `1080×1920 · ${slideCountLabel}`,
                    checked: include9x16,
                    toggle: () => setInclude9x16((v) => !v),
                  },
                  {
                    id: "carousel-pdf",
                    title: isId
                      ? "E-Brosur WhatsApp Multi-Halaman (.pdf)"
                      : "WhatsApp Multi-Page E-Brochure (.pdf)",
                    desc: eCopy.carouselPdfDesc,
                    badge: isId
                      ? `PDF · ${deck.slides.length} hal.`
                      : `PDF · ${deck.slides.length} pages`,
                    checked: includePdf,
                    toggle: () => setIncludePdf((v) => !v),
                  },
                ] as Array<{
                  id: string;
                  title: string;
                  desc: string;
                  badge: string;
                  checked: boolean;
                  toggle: () => void;
                }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.checked}
                  onClick={item.toggle}
                  className="text-left p-4 rounded-[16px] border flex items-start gap-3 cursor-pointer transition-all motion-card-lift"
                  style={{
                    background: item.checked
                      ? "var(--accent-soft)"
                      : "var(--surface-raised)",
                    boxShadow: item.checked
                      ? "var(--neu-pressed)"
                      : "var(--neu-raised-sm)",
                    borderColor: item.checked
                      ? "rgba(217, 78, 40, 0.38)"
                      : "rgba(255, 255, 255, 0.85)",
                  }}
                >
                  <span
                    className={
                      item.checked
                        ? "neu-led neu-led--ready mt-1.5"
                        : "neu-led mt-1.5"
                    }
                    aria-hidden="true"
                  />
                  <div className="space-y-1.5 min-w-0">
                    <span
                      className="text-sm font-semibold block leading-snug"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.title}
                    </span>
                    <span
                      className="font-mono-tabular text-xs font-semibold inline-block px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--surface-recessed)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {item.badge}
                    </span>
                    <span
                      className="text-xs block leading-relaxed"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {item.desc}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={
                isBusy || (!include4x5 && !include9x16 && !includePdf)
              }
              onClick={() =>
                void exportCarouselBundle({
                  include4x5,
                  include9x16,
                  includePdf,
                })
              }
              className="neu-keycap-primary"
            >
              {isBusy ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Images size={17} strokeWidth={2} />
              )}
              <span>
                {isBusy ? eCopy.exportingBtn : cCopy.renderCarouselBtn}
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void exportCarouselQuick("pdf")}
              className="neu-keycap"
            >
              {isBusy ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <FileText size={16} strokeWidth={1.9} />
              )}
              <span>
                {isId ? "Unduh E-Brosur PDF" : "Download PDF E-Brochure"}
              </span>
            </button>
          </div>
        </div>

        {/* Rendered Carousel Downloads Panel */}
        {lastCarouselFiles.length > 0 && (
          <div className="neu-raised p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span className="neu-led neu-led--ready shrink-0" aria-hidden="true" />
                <h2
                  className="font-display text-xl font-semibold m-0"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {cCopy.readyFilesTitle} ({lastCarouselFiles.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {canShareAllCarouselFiles && (
                  <button
                    type="button"
                    className="neu-keycap min-h-[44px] sm:min-h-[36px]"
                    disabled={isBusy}
                    title={eCopy.shareFileTooltip}
                    onClick={() =>
                      void shareExportFiles(lastCarouselFiles, {
                        title: shareTitle,
                        text: shareText,
                      })
                    }
                  >
                    <Share2 size={15} strokeWidth={2} />
                    <span>{eCopy.shareAllBtn}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="neu-keycap-primary min-h-[44px] sm:min-h-[36px]"
                  disabled={isBusy}
                  onClick={() => void downloadCarouselZip()}
                >
                  <Package size={16} strokeWidth={2} />
                  <span>{cCopy.downloadCarouselZipBtn}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {lastCarouselFiles.map((file, idx) => (
                <div
                  key={file.fileName}
                  className="neu-raised-sm motion-item-enter p-3.5 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    borderRadius: "var(--radius-md)",
                    animationDelay: `${Math.min(idx, 10) * 35}ms`,
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {file.variant === "carousel-pdf" ||
                    file.fileName.toLowerCase().endsWith(".pdf") ? (
                      <FileText
                        size={18}
                        className="shrink-0"
                        style={{ color: "var(--accent-primary)" }}
                      />
                    ) : (
                      <Images
                        size={18}
                        className="shrink-0"
                        style={{ color: "var(--accent-primary)" }}
                      />
                    )}
                    <div className="min-w-0">
                      <p
                        className="text-sm font-semibold truncate m-0"
                        title={file.fileName}
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {file.fileName}
                      </p>
                      <p
                        className="font-mono-tabular text-xs m-0"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {formatFileSize(file.byteLength)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {shareableCarouselFileNames.has(file.fileName) && (
                      <button
                        type="button"
                        className="neu-keycap min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                        title={eCopy.shareFileTooltip}
                        aria-label={`${eCopy.shareBtn} ${file.fileName}`}
                        onClick={() =>
                          void shareExportFiles([file], {
                            title: shareTitle,
                            text: shareText,
                          })
                        }
                      >
                        <Share2 size={14} strokeWidth={2} />
                        <span>{eCopy.shareBtn}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="neu-keycap min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                      onClick={() => downloadExportFile(file)}
                    >
                      <Download size={14} strokeWidth={2} />
                      <span>{eCopy.saveBtn}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Ready-to-Paste Social Caption & Hashtags Card */}
        <div className="neu-raised p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {eCopy.socialCaptionTitle}
            </h2>
            <button
              type="button"
              className="neu-keycap"
              onClick={() => void handleCopyCaption()}
            >
              {copiedCaption ? <Check size={16} /> : <Copy size={16} />}
              <span>
                {copiedCaption ? eCopy.copiedBtn : eCopy.copyCaptionBtn}
              </span>
            </button>
          </div>

          <div className="neu-field">
            <label htmlFor="carousel-export-caption" className="neu-label">
              {eCopy.captionTextLabel}
            </label>
            <textarea
              id="carousel-export-caption"
              rows={4}
              className="neu-input resize-y"
              value={project.socialCaptionText}
              onChange={(e) => updateSocialCaption(e.target.value)}
            />
          </div>

          <div className="neu-field">
            <label htmlFor="carousel-export-hashtags" className="neu-label">
              {eCopy.hashtagsLabel}
            </label>
            <input
              id="carousel-export-hashtags"
              type="text"
              className="neu-input"
              value={hashtagsDraft}
              onChange={(e) => {
                const next = e.target.value;
                setHashtagsDraft(next);
                updateSocialCaption(
                  project.socialCaptionText,
                  next
                    .split(/\s+/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                );
              }}
              onBlur={() => setHashtagsDraft(project.hashtags.join(" "))}
            />
          </div>
        </div>
      </section>
    );
  }

  /* =========================================================================
     VIEW A: 02 SLIDE DESIGN (`activeCarouselStep === "design"`)
     ========================================================================= */
  return (
    <section
      id="carousel-panel-design"
      role="tabpanel"
      aria-labelledby="carousel-tab-design"
      className="space-y-5"
    >
      {/* Header: Heading + Subtitle + Back to Intake + Primary Next: Export Pack */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h1
            className="font-display text-2xl font-semibold leading-tight m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {cCopy.heading}
          </h1>
          <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
            {cCopy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="neu-keycap"
            onClick={() => setCarouselStep("intake")}
          >
            <span>{cCopy.backIntakeBtn}</span>
          </button>

          <button
            type="button"
            className="neu-keycap-primary"
            onClick={() => setCarouselStep("export")}
          >
            <span>{cCopy.nextExportPackBtn}</span>
          </button>
        </div>
      </header>

      {/* Pinterest Theme Pack & Deck Controls Card */}
      <div className="neu-raised p-5 sm:p-6 space-y-4">
        {/* 8-Palette Editorial Swatch Grid */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Palette
              size={15}
              strokeWidth={2}
              style={{ color: "var(--accent-primary)" }}
            />
            <span className="neu-label">{cCopy.themePackLabel}</span>
          </div>

          <div
            className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
            role="radiogroup"
            aria-label={cCopy.themePackLabel}
          >
            {CAROUSEL_THEME_PACKS.map((id) => {
              const preset = CAROUSEL_THEME_PRESETS[id];
              const isSelected = activeThemePack === id;
              const info = cCopy.themePacks[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  data-active={isSelected}
                  onClick={() =>
                    updateCarouselDeckConfig({
                      themePack: id,
                      customPaperColor: undefined,
                      customBlockColor: undefined,
                      customAccentColor: undefined,
                    })
                  }
                  className="text-left p-3 rounded-[14px] border flex flex-col gap-2 cursor-pointer transition-all motion-card-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
                  style={{
                    background: isSelected
                      ? "var(--accent-soft)"
                      : "var(--surface-raised)",
                    borderColor: isSelected
                      ? "var(--accent-primary)"
                      : "rgba(255, 255, 255, 0.85)",
                    boxShadow: isSelected
                      ? "var(--neu-pressed)"
                      : "var(--neu-raised-sm)",
                  }}
                >
                  {/* 3-Chip Paper / Accent / Block Swatch Pills + Active LED */}
                  <div className="flex items-center justify-between gap-2 w-full">
                    <div className="flex items-center gap-1" aria-hidden="true">
                      {(
                        [
                          { key: "paper", hex: preset.paper },
                          { key: "accent", hex: preset.accent },
                          { key: "block", hex: preset.blockColor },
                        ] as const
                      ).map((chip) => (
                        <span
                          key={`${id}-${chip.key}`}
                          className="h-5 w-[22px] rounded-full shrink-0"
                          style={{
                            background: chip.hex,
                            border: "1px solid rgba(24, 24, 27, 0.16)",
                            boxShadow:
                              relativeLuminance(chip.hex) < 0.12
                                ? "inset 0 0 0 1px rgba(255, 255, 255, 0.18), 0 1px 2px rgba(24, 24, 27, 0.18)"
                                : "0 1px 2px rgba(24, 24, 27, 0.07)",
                          }}
                        />
                      ))}
                    </div>
                    <span
                      className={
                        isSelected
                          ? "neu-led neu-led--sm neu-led--ready"
                          : "neu-led neu-led--sm"
                      }
                      aria-hidden="true"
                    />
                  </div>

                  <div className="space-y-0.5 min-w-0">
                    <span
                      className="text-xs font-semibold block leading-snug"
                      style={{
                        color: isSelected
                          ? "var(--accent-ink-on-soft)"
                          : "var(--ink-primary)",
                      }}
                    >
                      {info.title}
                    </span>
                    <span
                      className="text-xs block leading-snug"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {info.desc}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Custom 3-Color Fine-Tuning Bar */}
          <div
            className="rounded-[14px] p-3.5 space-y-3"
            style={{
              background: "var(--surface-recessed)",
              boxShadow: "var(--neu-inset)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={
                    hasCustomColors
                      ? "neu-led neu-led--sm neu-led--accent"
                      : "neu-led neu-led--sm"
                  }
                  aria-hidden="true"
                />
                <span
                  className="text-xs font-semibold"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {cCopy.customColorsLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  className="neu-keycap text-xs font-semibold"
                  style={{ minHeight: 30, padding: "4px 10px" }}
                  onClick={() =>
                    updateCarouselDeckConfig({
                      customBlockColor: project.brandKit.primaryColor,
                      customAccentColor: project.brandKit.accentColor,
                    })
                  }
                >
                  <Palette size={12} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
                  <span>{cCopy.syncBrandKitBtn}</span>
                </button>

                <button
                  type="button"
                  className="neu-keycap text-xs font-semibold"
                  style={{ minHeight: 30, padding: "4px 10px" }}
                  disabled={!hasCustomColors}
                  onClick={() =>
                    updateCarouselDeckConfig({
                      customPaperColor: undefined,
                      customBlockColor: undefined,
                      customAccentColor: undefined,
                    })
                  }
                >
                  <RotateCcw size={12} strokeWidth={2} />
                  <span>{cCopy.resetPaletteBtn}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: "carousel-custom-paper",
                    label: cCopy.paperColorLabel,
                    value: resolvedPaper,
                    onChange: (hex: string) =>
                      updateCarouselDeckConfig({ customPaperColor: hex }),
                  },
                  {
                    id: "carousel-custom-block",
                    label: cCopy.blockColorLabel,
                    value: resolvedBlock,
                    onChange: (hex: string) =>
                      updateCarouselDeckConfig({ customBlockColor: hex }),
                  },
                  {
                    id: "carousel-custom-accent",
                    label: cCopy.accentColorLabel,
                    value: resolvedAccent,
                    onChange: (hex: string) =>
                      updateCarouselDeckConfig({ customAccentColor: hex }),
                  },
                ] as const
              ).map((slot) => (
                <label
                  key={slot.id}
                  htmlFor={slot.id}
                  className="neu-raised-sm px-3 py-2 flex items-center gap-2.5 cursor-pointer min-w-0"
                  style={{ borderRadius: "var(--radius-sm)" }}
                >
                  <input
                    id={slot.id}
                    type="color"
                    value={slot.value}
                    aria-label={slot.label}
                    onChange={(e) => slot.onChange(e.target.value.toUpperCase())}
                    className="w-7 h-7 rounded border-0 p-0 cursor-pointer bg-transparent shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <span
                      className="text-xs font-semibold block truncate leading-tight"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {slot.label}
                    </span>
                    <span
                      className="font-mono-tabular text-xs font-bold uppercase block leading-tight"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {slot.value}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>

        <hr className="neu-divider" />

        {/* Compact Toggles Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {/* Format Switch: 4:5 IG | 9:16 TikTok */}
            <div
              ref={formatTrackRef}
              className="neu-track neu-track--sliding flex-nowrap"
              data-indicator-ready={formatIndicator.ready}
              role="group"
              aria-label={cCopy.formatLabel}
            >
              <span
                className="neu-track-indicator"
                style={formatIndicator.style}
                aria-hidden="true"
              />
              {(
                [
                  { id: "4:5", label: "4:5 IG", title: cCopy.format4x5 },
                  { id: "9:16", label: "9:16 TikTok", title: cCopy.format9x16 },
                ] as Array<{
                  id: CarouselFormatPreset;
                  label: string;
                  title: string;
                }>
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  title={fmt.title}
                  className="neu-track-item font-mono-tabular text-xs font-semibold"
                  style={{ minHeight: 32, padding: "4px 11px" }}
                  aria-pressed={deck.previewFormat === fmt.id}
                  onClick={() =>
                    updateCarouselDeckConfig({ previewFormat: fmt.id })
                  }
                >
                  {fmt.label}
                </button>
              ))}
            </div>

            {/* Text Size Segmented Toggle: Compact | Standard | Large */}
            <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
              <span
                className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0"
                style={{ color: "var(--ink-secondary)" }}
              >
                <Type
                  size={14}
                  strokeWidth={2}
                  style={{ color: "var(--accent-primary)" }}
                  aria-hidden="true"
                />
                <span>{cCopy.textScaleLabel}</span>
              </span>
              <div
                ref={textScaleTrackRef}
                className="neu-track neu-track--sliding flex-nowrap"
                data-indicator-ready={textScaleIndicator.ready}
                role="group"
                aria-label={cCopy.textScaleLabel}
              >
                <span
                  className="neu-track-indicator"
                  style={textScaleIndicator.style}
                  aria-hidden="true"
                />
                {GRAPHIC_TEXT_SCALES.map((scale: GraphicTextScale) => {
                  const active = (deck.textScale ?? "standard") === scale;
                  return (
                    <button
                      key={scale}
                      type="button"
                      className="neu-track-item text-xs font-semibold"
                      style={{ minHeight: 32, padding: "4px 10px" }}
                      aria-pressed={active}
                      onClick={() =>
                        updateCarouselDeckConfig({ textScale: scale })
                      }
                    >
                      <span>{cCopy.textScales[scale]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Seamless Split S1↔S2 Toggle */}
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 34, padding: "5px 11px", gap: 6 }}
              aria-pressed={deck.seamlessSplitPair}
              data-active={deck.seamlessSplitPair}
              title={cCopy.seamlessSplitHint}
              onClick={() =>
                updateCarouselDeckConfig({
                  seamlessSplitPair: !deck.seamlessSplitPair,
                })
              }
            >
              <span
                className={
                  deck.seamlessSplitPair
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <span>S1↔S2 · {cCopy.seamlessSplitLabel}</span>
            </button>

            {/* Brand Footer Bar Toggle */}
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 34, padding: "5px 11px", gap: 6 }}
              aria-pressed={showBrandFooter}
              data-active={showBrandFooter}
              title={cCopy.brandFooterLabel}
              onClick={() =>
                updateCarouselDeckConfig({
                  showBrandFooterBar: !showBrandFooter,
                })
              }
            >
              <span
                className={
                  showBrandFooter
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <span>{cCopy.brandFooterLabel}</span>
            </button>

            {/* Counter (1/N) Toggle */}
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 34, padding: "5px 11px", gap: 6 }}
              aria-pressed={deck.showSlideCounter}
              data-active={deck.showSlideCounter}
              title={cCopy.slideCounterLabel}
              onClick={() =>
                updateCarouselDeckConfig({
                  showSlideCounter: !deck.showSlideCounter,
                })
              }
            >
              <span
                className={
                  deck.showSlideCounter
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <span>1/{deck.slides.length}</span>
            </button>

            {/* Swipe (→) Toggle */}
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 34, padding: "5px 11px", gap: 6 }}
              aria-pressed={deck.showSwipeHint}
              data-active={deck.showSwipeHint}
              title={cCopy.swipeHintLabel}
              onClick={() =>
                updateCarouselDeckConfig({
                  showSwipeHint: !deck.showSwipeHint,
                })
              }
            >
              <span
                className={
                  deck.showSwipeHint
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <span>{isId ? "Geser →" : "Swipe →"}</span>
            </button>
          </div>

          <button
            type="button"
            className="neu-keycap text-xs font-semibold shrink-0"
            style={{ minHeight: 34, padding: "5px 12px" }}
            onClick={regenerateCarouselDeck}
            title={cCopy.regenerateBtn}
          >
            <RefreshCw size={14} strokeWidth={1.9} />
            <span>{cCopy.regenerateBtn}</span>
          </button>
        </div>

        {/* Horizontal Slide Rail (S1 .. SN) */}
        <div
          className="flex items-stretch overflow-x-auto pb-1 pt-1 px-0.5 gap-2"
          style={{ scrollbarWidth: "thin" }}
          role="listbox"
          aria-label={cCopy.heading}
        >
          {deck.slides.map((slide, idx) => {
            const isSelected = activeSlide?.id === slide.id;
            const isSeamlessRight = deck.seamlessSplitPair && idx === 1;
            const isSeamlessLeft = deck.seamlessSplitPair && idx === 0;
            const slideLayout = resolveSlideLayout(slide);
            const cardAsset = isSeamlessRight
              ? slide1Asset ??
                (slide.assetId ? assetById.get(slide.assetId) : undefined)
              : slide.assetId
                ? assetById.get(slide.assetId)
                : project.assets[idx % Math.max(1, project.assets.length)];
            const cardHeadline =
              slide.headlineText?.trim() || cCopy.slideRoles[slide.role];

            return (
              <Fragment key={slide.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => selectCarouselSlide(slide.id)}
                  className="relative shrink-0 flex flex-col text-left rounded-[12px] overflow-hidden cursor-pointer p-0 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
                  style={{
                    width: deck.previewFormat === "4:5" ? 116 : 104,
                    aspectRatio:
                      deck.previewFormat === "4:5" ? "4 / 5" : "9 / 16",
                    background: "#18181B",
                    border: isSelected
                      ? "2px solid var(--accent-primary)"
                      : "1.5px solid rgba(24, 24, 27, 0.14)",
                    boxShadow: isSelected
                      ? "0 8px 18px rgba(217, 78, 40, 0.24)"
                      : "var(--neu-raised-sm)",
                    transform: isSelected
                      ? "translateY(-2px)"
                      : "translateY(0)",
                  }}
                >
                  <SlideThumbMedia
                    asset={cardAsset}
                    objectPosition={
                      isSeamlessLeft
                        ? "left center"
                        : isSeamlessRight
                          ? "right center"
                          : undefined
                    }
                  />

                  {/* Scrim */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(to bottom, rgba(24,24,27,0.58) 0%, rgba(24,24,27,0.08) 38%, rgba(24,24,27,0.52) 68%, rgba(24,24,27,0.92) 100%)",
                    }}
                  />

                  {/* Top Badge: S1..SN + Seamless L/R */}
                  <div className="absolute top-1.5 left-1.5 right-1.5 z-10 flex items-center justify-between gap-1 pointer-events-none">
                    <span
                      className="font-mono-tabular text-xs font-bold px-1.5 py-0.5 rounded-[6px] leading-tight shrink-0"
                      style={{
                        background: isSelected
                          ? "var(--accent-primary)"
                          : "rgba(24, 24, 27, 0.82)",
                        color: "#FFFFFF",
                      }}
                    >
                      S{idx + 1}
                    </span>

                    {(isSeamlessLeft || isSeamlessRight) && (
                      <span
                        className="text-xs font-bold px-1.5 py-0.5 rounded-[6px] leading-tight"
                        style={{
                          background: "rgba(252, 235, 230, 0.92)",
                          color: "var(--accent-ink-on-soft)",
                        }}
                      >
                        {isSeamlessLeft ? "L" : "R"}
                      </span>
                    )}
                  </div>

                  {/* Bottom Layout Short Name + Headline Preview */}
                  <div className="absolute bottom-1.5 left-2 right-2 z-10 pointer-events-none space-y-0.5">
                    <p className="text-xs font-semibold text-white/85 truncate m-0 leading-tight">
                      {cCopy.slideLayouts[slideLayout].short}
                    </p>
                    <p
                      className="text-xs font-semibold text-white truncate m-0 leading-snug"
                      style={{ textShadow: "0 1px 3px rgba(0,0,0,0.65)" }}
                    >
                      {cardHeadline}
                    </p>
                  </div>
                </button>

                {/* Panoramic Seamless Split Link Badge between S1 and S2 */}
                {idx === 0 &&
                  deck.seamlessSplitPair &&
                  deck.slides.length > 1 && (
                    <div
                      className="shrink-0 flex items-center justify-center self-center -mx-1 z-10"
                      title={cCopy.seamlessSplitHint}
                      aria-label={cCopy.seamlessSplitLabel}
                    >
                      <span
                        className="inline-flex items-center justify-center px-2 py-1 rounded-full text-xs font-bold select-none"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent-ink-on-soft)",
                          border: "1.5px solid rgba(217, 78, 40, 0.42)",
                          boxShadow: "var(--neu-raised-sm)",
                        }}
                      >
                        ↔
                      </span>
                    </div>
                  )}
              </Fragment>
            );
          })}
        </div>

        {/* Slide Rail Action Toolbar */}
        {activeSlide && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="neu-keycap text-xs font-semibold"
                style={{ minHeight: 32, padding: "4px 10px", gap: 5 }}
                onClick={() => addCarouselSlide(activeSlide.id)}
              >
                <Plus size={14} strokeWidth={2.2} />
                <span>{cCopy.addSlideBtn}</span>
              </button>

              <button
                type="button"
                className="neu-keycap text-xs font-semibold"
                style={{ minHeight: 32, padding: "4px 10px", gap: 5 }}
                onClick={() => duplicateCarouselSlide(activeSlide.id)}
              >
                <Copy size={13} strokeWidth={2} />
                <span>{cCopy.duplicateSlideBtn}</span>
              </button>

              <div
                className="inline-flex items-center gap-1"
                role="group"
                aria-label="Reorder slide"
              >
                <button
                  type="button"
                  className="neu-keycap text-xs font-semibold"
                  style={{ minHeight: 32, padding: "4px 9px" }}
                  disabled={activeSlideIndex <= 0}
                  aria-label={cCopy.moveLeftBtn}
                  title={cCopy.moveLeftBtn}
                  onClick={() =>
                    reorderCarouselSlide(activeSlideIndex, activeSlideIndex - 1)
                  }
                >
                  <ArrowLeft size={14} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="neu-keycap text-xs font-semibold"
                  style={{ minHeight: 32, padding: "4px 9px" }}
                  disabled={activeSlideIndex >= deck.slides.length - 1}
                  aria-label={cCopy.moveRightBtn}
                  title={cCopy.moveRightBtn}
                  onClick={() =>
                    reorderCarouselSlide(activeSlideIndex, activeSlideIndex + 1)
                  }
                >
                  <ArrowRight size={14} strokeWidth={2} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  background: "var(--surface-recessed)",
                  color: "var(--ink-secondary)",
                }}
              >
                S{activeSlideIndex + 1} / {deck.slides.length}
              </span>

              <button
                type="button"
                className="neu-keycap text-xs font-semibold"
                style={{
                  minHeight: 32,
                  padding: "4px 10px",
                  gap: 5,
                  color:
                    deck.slides.length <= 2
                      ? "var(--ink-faint)"
                      : "var(--led-danger)",
                }}
                disabled={deck.slides.length <= 2}
                onClick={() => removeCarouselSlide(activeSlide.id)}
                title={cCopy.deleteSlideBtn}
              >
                <Trash2 size={13} strokeWidth={2} />
                <span>{cCopy.deleteSlideBtn}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2-Tab Contextual Slide Inspector */}
      {activeSlide && (
        <article className="neu-raised p-5 sm:p-6 space-y-5">
          {/* Active Slide Identity Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className="text-xs font-semibold px-3 py-1 rounded-full shrink-0"
                style={{
                  background: "var(--accent-soft)",
                  color: "var(--accent-ink-on-soft)",
                }}
              >
                S{activeSlideIndex + 1} · {cCopy.slideRoles[activeSlide.role]}
              </span>
              <span
                className="text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
                style={{
                  background: "var(--surface-recessed)",
                  color: "var(--ink-secondary)",
                }}
              >
                {cCopy.slideLayouts[activeSlideLayout].label}
              </span>
              <h2
                className="font-display text-lg sm:text-xl font-semibold m-0 truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                {activeSlide.headlineText || cCopy.slideRoles[activeSlide.role]}
              </h2>
            </div>

            <span
              className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-full shrink-0"
              style={{
                background: "var(--surface-recessed)",
                color: "var(--ink-secondary)",
              }}
            >
              {deck.previewFormat === "4:5" ? "1080×1350" : "1080×1920"}
            </span>
          </div>

          {/* 2-Tab Segmented Inspector Bar */}
          <div
            ref={inspectorTrackRef}
            className="neu-track neu-track--sliding w-full grid grid-cols-2"
            data-indicator-ready={inspectorIndicator.ready}
            role="tablist"
            aria-label="Slide inspector sections"
          >
            <span
              className="neu-track-indicator"
              style={inspectorIndicator.style}
              aria-hidden="true"
            />
            <button
              id="carousel-tab-copy"
              type="button"
              role="tab"
              aria-selected={inspectorTab === "copy"}
              aria-controls="carousel-panel-copy"
              className="neu-track-item w-full min-w-0"
              style={{ minHeight: 38, padding: "6px 10px" }}
              onClick={() => setInspectorTab("copy")}
            >
              <Type size={15} strokeWidth={1.9} className="shrink-0" />
              <span className="truncate">
                {isId ? "Tata Letak Grafis & Teks" : "Graphic Layout & Copy"}
              </span>
            </button>

            <button
              id="carousel-tab-photo"
              type="button"
              role="tab"
              aria-selected={inspectorTab === "photo"}
              aria-controls="carousel-panel-photo"
              className="neu-track-item w-full min-w-0"
              style={{ minHeight: 38, padding: "6px 10px" }}
              onClick={() => setInspectorTab("photo")}
            >
              <ImageIcon size={15} strokeWidth={1.9} className="shrink-0" />
              <span className="truncate">
                {isId ? "Foto & Framing" : "Photos & Framing"}
              </span>
            </button>
          </div>

          {/* ============================================================
              TAB 1: Graphic Layout & Copy
              ============================================================ */}
          {inspectorTab === "copy" && (
            <div
              key={`${activeSlide.id}:copy`}
              id="carousel-panel-copy"
              role="tabpanel"
              aria-labelledby="carousel-tab-copy"
              className="space-y-5 motion-panel-soft"
            >
              {/* Visual 8-Layout Pinterest Gallery */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <LayoutGrid
                      size={15}
                      strokeWidth={2}
                      style={{ color: "var(--accent-primary)" }}
                    />
                    <span className="neu-label">
                      {isId
                        ? "Galeri 8 Tata Letak Editorial"
                        : "8-Layout Editorial Gallery"}
                    </span>
                  </div>
                  <span
                    className="text-xs font-semibold"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {cCopy.slideLayouts[activeSlideLayout].label}
                  </span>
                </div>

                <div
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
                  role="radiogroup"
                  aria-label={cCopy.layoutLabel}
                >
                  {CAROUSEL_SLIDE_LAYOUTS.map((layout) => {
                    const isActive = activeSlideLayout === layout;
                    return (
                      <button
                        key={layout}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        data-active={isActive}
                        title={cCopy.slideLayouts[layout].label}
                        onClick={() =>
                          updateCarouselSlide(activeSlide.id, {
                            slideLayout: layout,
                          })
                        }
                        className="layout-schematic-card motion-card-lift"
                      >
                        <PinterestLayoutWireframe
                          layout={layout}
                          paper={resolvedPaper}
                          accent={resolvedAccent}
                          block={resolvedBlock}
                          ink={resolvedInk}
                        />
                        <span className="text-xs font-semibold leading-tight">
                          {cCopy.slideLayouts[layout].label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <hr className="neu-divider" />

              {/* Contextual Copy Fields */}
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="neu-field">
                    <label
                      htmlFor="carousel-slide-kicker"
                      className="neu-label"
                    >
                      {cCopy.kickerLabel}
                    </label>
                    <input
                      id="carousel-slide-kicker"
                      type="text"
                      className="neu-input"
                      value={activeSlide.kickerText ?? ""}
                      onChange={(e) =>
                        updateCarouselSlide(activeSlide.id, {
                          kickerText: e.target.value,
                        })
                      }
                      placeholder={
                        isId
                          ? "mis. UBUD · VILA SHM"
                          : "e.g. UBUD · FREEHOLD VILLA"
                      }
                    />
                  </div>

                  <div className="neu-field">
                    <label htmlFor="carousel-slide-badge" className="neu-label">
                      {cCopy.badgeLabel}
                    </label>
                    <input
                      id="carousel-slide-badge"
                      type="text"
                      className="neu-input"
                      value={activeSlide.badgeText ?? ""}
                      onChange={(e) =>
                        updateCarouselSlide(activeSlide.id, {
                          badgeText: e.target.value,
                        })
                      }
                      placeholder={
                        isId ? "mis. Rp 6,8 M · SHM" : "e.g. Rp 6.8B · Freehold"
                      }
                    />
                  </div>

                  <div className="neu-field">
                    <label
                      htmlFor="carousel-slide-headline"
                      className="neu-label"
                    >
                      {cCopy.headlineLabel}
                    </label>
                    <input
                      id="carousel-slide-headline"
                      type="text"
                      className="neu-input"
                      value={activeSlide.headlineText ?? ""}
                      onChange={(e) =>
                        updateCarouselSlide(activeSlide.id, {
                          headlineText: e.target.value,
                        })
                      }
                      placeholder={
                        isId
                          ? "mis. Rp 6,8 M · 4 KT Vila Tropis"
                          : "e.g. Rp 6.8B · 4 Bed Tropical Villa"
                      }
                    />
                  </div>

                  <div className="neu-field">
                    <label
                      htmlFor="carousel-slide-subheadline"
                      className="neu-label"
                    >
                      {cCopy.subheadlineLabel}
                    </label>
                    <input
                      id="carousel-slide-subheadline"
                      type="text"
                      className="neu-input"
                      value={activeSlide.subheadlineText ?? ""}
                      onChange={(e) =>
                        updateCarouselSlide(activeSlide.id, {
                          subheadlineText: e.target.value,
                        })
                      }
                      placeholder={
                        isId
                          ? "mis. Kolam renang 14m · 7 menit ke pusat kota"
                          : "e.g. 14m infinity pool · 7 min to center"
                      }
                    />
                  </div>
                </div>

                {/* Inline Spec Pairs Editor */}
                {showSpecPairsEditor && (
                  <div
                    className="pt-3 border-t space-y-2.5"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="neu-label">
                        {cCopy.specPairsLabel} ({effectiveSpecPairs.length}/6)
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateCarouselSlide(activeSlide.id, {
                              specPairs: undefined,
                            })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 min-h-[44px] sm:min-h-0 rounded-[9px] cursor-pointer border transition-colors hover:bg-white"
                          style={{
                            background: "var(--surface-raised)",
                            borderColor: "var(--border-subtle)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          <RotateCcw size={13} strokeWidth={2} />
                          <span>{sCopy.resetSpecsBtn}</span>
                        </button>
                        <button
                          type="button"
                          disabled={effectiveSpecPairs.length >= 6}
                          onClick={() =>
                            updateCarouselSlide(activeSlide.id, {
                              specPairs: [
                                ...effectiveSpecPairs,
                                { label: "", value: "" },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 min-h-[44px] sm:min-h-0 rounded-[9px] cursor-pointer border transition-colors hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed"
                          style={{
                            background: "var(--accent-soft)",
                            borderColor: "rgba(217, 78, 40, 0.34)",
                            color: "var(--accent-ink-on-soft)",
                          }}
                        >
                          <Plus size={13} strokeWidth={2.2} />
                          <span>{sCopy.addSpecBtn}</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {effectiveSpecPairs.map((pair, rowIdx) => (
                        <div
                          key={`carousel-spec-${rowIdx}`}
                          className="motion-item-enter grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-2"
                        >
                          <input
                            type="text"
                            aria-label={`Spec ${rowIdx + 1} label`}
                            className="neu-input min-w-0"
                            style={{ minHeight: 42, padding: "8px 12px" }}
                            value={pair.label}
                            placeholder={isId ? "LT" : "Land"}
                            onChange={(e) => {
                              const next = effectiveSpecPairs.map((item, i) =>
                                i === rowIdx
                                  ? { ...item, label: e.target.value }
                                  : item,
                              );
                              updateCarouselSlide(activeSlide.id, {
                                specPairs: next,
                              });
                            }}
                          />
                          <input
                            type="text"
                            aria-label={`Spec ${rowIdx + 1} value`}
                            className="neu-input min-w-0"
                            style={{ minHeight: 42, padding: "8px 12px" }}
                            value={pair.value}
                            placeholder="420 m²"
                            onChange={(e) => {
                              const next = effectiveSpecPairs.map((item, i) =>
                                i === rowIdx
                                  ? { ...item, value: e.target.value }
                                  : item,
                              );
                              updateCarouselSlide(activeSlide.id, {
                                specPairs: next,
                              });
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = effectiveSpecPairs.filter(
                                (_, i) => i !== rowIdx,
                              );
                              updateCarouselSlide(activeSlide.id, {
                                specPairs: next,
                              });
                            }}
                            aria-label={`Remove spec row ${rowIdx + 1}`}
                            className="inline-flex items-center justify-center min-w-[40px] min-h-[42px] rounded-[10px] cursor-pointer border transition-colors hover:bg-red-50 shrink-0"
                            style={{
                              background: "var(--surface-raised)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--led-danger)",
                            }}
                          >
                            <X size={16} strokeWidth={2} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inline Bullet List Editor */}
                {showListItemsEditor && (
                  <div
                    className="pt-3 border-t space-y-2.5"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="neu-label">
                        {cCopy.listItemsLabel} ({effectiveListItems.length}/5)
                      </span>
                      <button
                        type="button"
                        disabled={effectiveListItems.length >= 5}
                        onClick={() =>
                          updateCarouselSlide(activeSlide.id, {
                            listItems: [...effectiveListItems, ""],
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-[9px] cursor-pointer border transition-colors hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed"
                        style={{
                          background: "var(--accent-soft)",
                          borderColor: "rgba(217, 78, 40, 0.34)",
                          color: "var(--accent-ink-on-soft)",
                        }}
                      >
                        <Plus size={13} strokeWidth={2.2} />
                        <span>{isId ? "Tambah Poin" : "Add Bullet"}</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {effectiveListItems.map((bullet, rowIdx) => (
                        <div
                          key={`carousel-bullet-${rowIdx}`}
                          className="flex items-center gap-2"
                        >
                          <span
                            className="font-mono-tabular text-xs font-bold w-6 text-center shrink-0"
                            style={{ color: "var(--accent-ink-on-soft)" }}
                          >
                            {rowIdx + 1}.
                          </span>
                          <input
                            type="text"
                            aria-label={`Bullet item ${rowIdx + 1}`}
                            className="neu-input flex-1 min-w-0"
                            style={{ minHeight: 42, padding: "8px 12px" }}
                            value={bullet}
                            placeholder={
                              isId
                                ? "mis. 7 menit ke pusat Ubud"
                                : "e.g. 7 min to Ubud Center"
                            }
                            onChange={(e) => {
                              const next = effectiveListItems.map((item, i) =>
                                i === rowIdx ? e.target.value : item,
                              );
                              updateCarouselSlide(activeSlide.id, {
                                listItems: next,
                              });
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = effectiveListItems.filter(
                                (_, i) => i !== rowIdx,
                              );
                              updateCarouselSlide(activeSlide.id, {
                                listItems: next,
                              });
                            }}
                            aria-label={`Remove bullet ${rowIdx + 1}`}
                            className="inline-flex items-center justify-center min-w-[40px] min-h-[42px] rounded-[10px] cursor-pointer border transition-colors hover:bg-red-50 shrink-0"
                            style={{
                              background: "var(--surface-raised)",
                              borderColor: "var(--border-subtle)",
                              color: "var(--led-danger)",
                            }}
                          >
                            <X size={16} strokeWidth={2} />
                          </button>
                        </div>
                      ))}
                      {effectiveListItems.length === 0 && (
                        <p
                          className="text-sm m-0 px-3.5 py-2.5 rounded-[10px]"
                          style={{
                            background: "var(--surface-recessed)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {isId
                            ? "Belum ada poin daftar — klik Tambah Poin di atas."
                            : "No bullet items yet — click Add Bullet above."}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Quick WhatsApp QR + Brand Card Shortcut on Advisor CTA Slide */}
                {showCtaBrandShortcut && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-[14px]"
                    style={{
                      background: "var(--surface-recessed)",
                      boxShadow: "var(--neu-inset)",
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <QrCode
                        size={18}
                        strokeWidth={1.9}
                        className="shrink-0"
                        style={{ color: "var(--accent-primary)" }}
                      />
                      <div className="min-w-0">
                        <span
                          className="text-sm font-semibold block"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {sCopy.qrToggleTitle}
                        </span>
                        <span
                          className="text-xs block"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {sCopy.qrToggleSub}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="neu-keycap"
                        aria-pressed={project.brandKit.showWhatsappQr}
                        data-active={project.brandKit.showWhatsappQr}
                        onClick={() =>
                          updateBrandKit({
                            showWhatsappQr: !project.brandKit.showWhatsappQr,
                          })
                        }
                      >
                        <span
                          className={
                            project.brandKit.showWhatsappQr
                              ? "neu-led neu-led--sm neu-led--ready"
                              : "neu-led neu-led--sm"
                          }
                          aria-hidden="true"
                        />
                        <span>
                          {project.brandKit.showWhatsappQr
                            ? sCopy.qrShown
                            : sCopy.qrHidden}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="neu-keycap"
                        onClick={() => setDrawer("brand-kit")}
                      >
                        <UserCheck size={15} strokeWidth={1.9} />
                        <span>{sCopy.closingBrandBtn} →</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ============================================================
              TAB 2: Photos & Framing
              ============================================================ */}
          {inspectorTab === "photo" && (
            <div
              key={`${activeSlide.id}:photo`}
              id="carousel-panel-photo"
              role="tabpanel"
              aria-labelledby="carousel-tab-photo"
              className="space-y-5 motion-panel-soft"
            >
              {/* Seamless Split Slide 2 Notice Banner */}
              {isSeamlessSlide2 && (
                <div
                  role="status"
                  className="rounded-[14px] border px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    background: "#FDF6EC",
                    borderColor: "rgba(180, 83, 9, 0.32)",
                    boxShadow: "var(--neu-raised-sm)",
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <ArrowLeftRight
                      size={18}
                      strokeWidth={2}
                      className="shrink-0"
                      style={{ color: "var(--accent-primary)" }}
                    />
                    <p
                      className="text-sm font-semibold m-0"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {cCopy.seamlessSlide2Notice}
                    </p>
                  </div>
                  {deck.slides[0] && (
                    <button
                      type="button"
                      className="neu-keycap text-xs font-semibold shrink-0"
                      style={{ minHeight: 34, padding: "5px 11px" }}
                      onClick={() => selectCarouselSlide(deck.slides[0].id)}
                    >
                      <span>{isId ? "Edit Foto S1" : "Edit S1 Photo"}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Primary Slide Photo Picker Grid */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="neu-label">
                      {cCopy.assetPickerLabel} ({project.assets.length})
                    </span>
                    {isSeamlessSlide2 && (
                      <span
                        className="text-xs font-medium"
                        style={{ color: "var(--accent-ink-on-soft)" }}
                      >
                        {isId
                          ? "· Memperbarui foto Slide 1 (S1↔S2)"
                          : "· Updates Slide 1 shared photo (S1↔S2)"}
                      </span>
                    )}
                  </div>
                  {effectiveActiveAsset && (
                    <span
                      className="text-xs font-medium truncate max-w-[240px]"
                      style={{ color: "var(--ink-secondary)" }}
                      title={effectiveActiveAsset.fileName}
                    >
                      {copy.rooms[effectiveActiveAsset.inferredCategory]} ·{" "}
                      {effectiveActiveAsset.fileName}
                    </span>
                  )}
                </div>

                {project.assets.length > 0 ? (
                  <div
                    className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
                    role="listbox"
                    aria-label={cCopy.assetPickerLabel}
                  >
                    {project.assets.map((asset) => {
                      const isAssigned = activeSlide.assetId === asset.id;
                      const isInheritedHero =
                        isSeamlessSlide2 &&
                        (deck.slides[0]?.assetId
                          ? deck.slides[0].assetId === asset.id
                          : project.assets[0]?.id === asset.id);
                      const isOptionSelected = isSeamlessSlide2
                        ? isInheritedHero
                        : isAssigned;
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          role="option"
                          aria-selected={isOptionSelected}
                          onClick={() =>
                            updateCarouselSlide(
                              photoTargetSlideId ?? activeSlide.id,
                              {
                                assetId: asset.id,
                                focalPoint: asset.analysis?.focalPoint
                                  ? { ...asset.analysis.focalPoint }
                                  : undefined,
                              },
                            )
                          }
                          className="group text-left rounded-[12px] p-2 cursor-pointer transition-all flex flex-col gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
                          style={{
                            background: isOptionSelected
                              ? "var(--accent-soft)"
                              : "var(--surface-raised)",
                            border: isOptionSelected
                              ? "1.5px solid var(--accent-primary)"
                              : "1.5px solid rgba(255, 255, 255, 0.85)",
                            boxShadow: isOptionSelected
                              ? "var(--neu-pressed)"
                              : "var(--neu-raised-sm)",
                          }}
                        >
                          <div className="relative w-full aspect-[4/3] rounded-[8px] overflow-hidden bg-[#18181B]">
                            <SlideThumbMedia asset={asset} />
                            {isInheritedHero && (
                              <span
                                className="absolute top-1.5 left-1.5 text-xs font-bold px-2 py-0.5 rounded-full"
                                style={{
                                  background: "var(--accent-primary)",
                                  color: "#FFFFFF",
                                }}
                              >
                                S1↔S2
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 px-0.5">
                            <p
                              className="text-xs font-semibold truncate m-0"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              {copy.rooms[asset.inferredCategory]}
                            </p>
                            <p
                              className="text-xs truncate m-0"
                              style={{ color: "var(--ink-faint)" }}
                              title={asset.fileName}
                            >
                              {asset.fileName}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="rounded-[14px] p-5 flex flex-wrap items-center justify-between gap-3"
                    style={{
                      background: "var(--surface-recessed)",
                      boxShadow: "var(--neu-inset)",
                    }}
                  >
                    <p
                      className="text-sm m-0"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {copy.media.noClipsYet}
                    </p>
                    <button
                      type="button"
                      className="neu-keycap"
                      onClick={() => setCarouselStep("intake")}
                    >
                      <Layers size={15} />
                      <span>{copy.media.addFilesBtn}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Multi-Photo Polaroid Picker (when slideLayout === "polaroid-amenity-grid") */}
              {activeSlideLayout === "polaroid-amenity-grid" &&
                project.assets.length > 0 && (
                  <>
                    <hr className="neu-divider" />
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <Grid2x2
                              size={15}
                              strokeWidth={2}
                              style={{ color: "var(--accent-primary)" }}
                            />
                            <span className="neu-label">
                              {cCopy.multiPhotoPickerLabel} (
                              {displayedSecondaryIds.length}/4)
                            </span>
                          </div>
                          <p
                            className="text-xs m-0"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            {cCopy.multiPhotoPickerHint}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeSlide.secondaryAssetIds !== undefined && (
                            <button
                              type="button"
                              className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[30px] px-2.5 py-1"
                              onClick={() =>
                                updateCarouselSlide(activeSlide.id, {
                                  secondaryAssetIds: undefined,
                                })
                              }
                            >
                              <RotateCcw size={12} strokeWidth={2} />
                              <span>{isId ? "Auto 4 Foto" : "Auto Pick"}</span>
                            </button>
                          )}
                          {displayedSecondaryIds.length > 0 && (
                            <button
                              type="button"
                              className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[30px] px-2.5 py-1"
                              onClick={() =>
                                updateCarouselSlide(activeSlide.id, {
                                  secondaryAssetIds: [],
                                })
                              }
                            >
                              <span>{copy.media.clearBtn}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
                        role="group"
                        aria-label={cCopy.multiPhotoPickerLabel}
                      >
                        {project.assets.map((asset) => {
                          const slotIdx = displayedSecondaryIds.indexOf(
                            asset.id,
                          );
                          const isPicked = slotIdx >= 0;
                          return (
                            <button
                              key={`polaroid-${asset.id}`}
                              type="button"
                              aria-pressed={isPicked}
                              onClick={() =>
                                handleToggleSecondaryAsset(asset.id)
                              }
                              className="group text-left rounded-[12px] p-2 cursor-pointer transition-all flex flex-col gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
                              style={{
                                background: isPicked
                                  ? "var(--accent-soft)"
                                  : "var(--surface-raised)",
                                border: isPicked
                                  ? "1.5px solid var(--accent-primary)"
                                  : "1.5px solid rgba(255, 255, 255, 0.85)",
                                boxShadow: isPicked
                                  ? "var(--neu-pressed)"
                                  : "var(--neu-raised-sm)",
                              }}
                            >
                              <div className="relative w-full aspect-[4/3] rounded-[8px] overflow-hidden bg-[#18181B]">
                                <SlideThumbMedia asset={asset} />
                                {isPicked && (
                                  <span
                                    className="font-mono-tabular absolute top-1.5 left-1.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold"
                                    style={{
                                      background: "var(--accent-primary)",
                                      color: "#FFFFFF",
                                      boxShadow:
                                        "0 2px 8px rgba(24, 24, 27, 0.4)",
                                    }}
                                  >
                                    {slotIdx + 1}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 px-0.5">
                                <p
                                  className="text-xs font-semibold truncate m-0"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  {copy.rooms[asset.inferredCategory]}
                                </p>
                                <p
                                  className="text-xs truncate m-0"
                                  style={{ color: "var(--ink-faint)" }}
                                  title={asset.fileName}
                                >
                                  {asset.fileName}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

              <hr className="neu-divider" />

              {/* Framing Mode Switch (Cover | Frosted Fit) */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="neu-label">{cCopy.framingLabel}</span>
                <div
                  className="neu-track"
                  role="group"
                  aria-label={cCopy.framingLabel}
                >
                  {(
                    [
                      { id: "cover", label: sCopy.framingCover },
                      { id: "frosted-contain", label: sCopy.framingFrosted },
                    ] as Array<{ id: ShotFitMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[34px] px-3 py-1.5"
                      aria-pressed={effectiveFitMode === opt.id}
                      onClick={() =>
                        updateCarouselSlide(activeSlide.id, { fitMode: opt.id })
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Interactive Focal-Point Crosshair Picker */}
              <div
                className="pt-3 border-t space-y-2.5"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Crosshair
                      size={15}
                      strokeWidth={2}
                      className="shrink-0"
                      style={{ color: "var(--accent-primary)" }}
                    />
                    <span className="neu-label">{cCopy.focalPickerLabel}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-full"
                      style={{
                        background: "var(--surface-recessed)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      X {Math.round(activeFocalPoint.x * 100)}% / Y{" "}
                      {Math.round(activeFocalPoint.y * 100)}%
                    </span>
                    <button
                      type="button"
                      className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[30px] px-2.5 py-1"
                      onClick={() =>
                        updateCarouselSlide(
                          photoTargetSlideId ?? activeSlide.id,
                          {
                            focalPoint: { x: 0.5, y: 0.5 },
                          },
                        )
                      }
                    >
                      <RotateCcw size={12} strokeWidth={2} />
                      <span>{isId ? "Reset Tengah" : "Reset Center"}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div
                    role="application"
                    tabIndex={0}
                    aria-label={cCopy.focalPickerLabel}
                    className="focal-picker-box aspect-[16/10] w-full max-w-[280px]"
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      isDraggingFocalRef.current = true;
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore synthetic events without pointer capture
                      }
                      commitFocalFromPointer(
                        e,
                        photoTargetSlideId ?? activeSlide.id,
                      );
                    }}
                    onPointerMove={(e) => {
                      if (!isDraggingFocalRef.current) return;
                      commitFocalFromPointer(
                        e,
                        photoTargetSlideId ?? activeSlide.id,
                      );
                    }}
                    onPointerUp={(e) => {
                      if (!isDraggingFocalRef.current) return;
                      isDraggingFocalRef.current = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // Ignore if capture was not acquired
                      }
                    }}
                    onPointerCancel={() => {
                      isDraggingFocalRef.current = false;
                    }}
                    onKeyDown={(e) => {
                      const step = 0.05;
                      if (
                        e.key === "ArrowLeft" ||
                        e.key === "ArrowRight" ||
                        e.key === "ArrowUp" ||
                        e.key === "ArrowDown"
                      ) {
                        e.preventDefault();
                        const dx =
                          e.key === "ArrowLeft"
                            ? -step
                            : e.key === "ArrowRight"
                              ? step
                              : 0;
                        const dy =
                          e.key === "ArrowUp"
                            ? -step
                            : e.key === "ArrowDown"
                              ? step
                              : 0;
                        const nextX =
                          Math.round(
                            Math.max(
                              0.05,
                              Math.min(0.95, activeFocalPoint.x + dx),
                            ) * 100,
                          ) / 100;
                        const nextY =
                          Math.round(
                            Math.max(
                              0.05,
                              Math.min(0.95, activeFocalPoint.y + dy),
                            ) * 100,
                          ) / 100;
                        updateCarouselSlide(
                          photoTargetSlideId ?? activeSlide.id,
                          {
                            focalPoint: { x: nextX, y: nextY },
                          },
                        );
                      }
                    }}
                  >
                    <SlideThumbMedia asset={effectiveActiveAsset} />
                    <div
                      className="focal-reticle"
                      style={{
                        left: `${activeFocalPoint.x * 100}%`,
                        top: `${activeFocalPoint.y * 100}%`,
                      }}
                      aria-hidden="true"
                    />
                  </div>

                  <p
                    className="text-xs m-0 flex-1 min-w-[180px] leading-relaxed"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {sCopy.focalPickerHint}
                  </p>
                </div>
              </div>
            </div>
          )}
        </article>
      )}
    </section>
  );
}
