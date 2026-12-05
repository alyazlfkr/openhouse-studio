import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  FileImage,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  MapPin,
  Package,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  Type,
} from "lucide-react";
import {
  CAROUSEL_THEME_PRESETS,
  relativeLuminance,
} from "@revs/canvas-compositor";
import {
  CAROUSEL_THEME_PACKS,
  FLYER_CAMPAIGN_TAGS,
  FLYER_FORMAT_DIMENSIONS,
  FLYER_LAYOUT_IDS,
  GRAPHIC_TEXT_SCALES,
  resolveFlyerFormatDimensions,
  type CarouselThemePack,
  type FlyerCampaignTag,
  type FlyerConfig,
  type FlyerFormatPreset,
  type FlyerLayoutId,
  type FlyerPinCallout,
  type GraphicTextScale,
  type MediaAsset,
  type ShotFitMode,
  type SpecPair,
} from "@revs/shared-types";
import { formatFileSize, getUiCopy } from "../lib/i18n.ts";
import { useSlidingTrackIndicator } from "../lib/motion.ts";
import { canNativeShareFiles } from "../lib/pwa.ts";
import {
  ensureProjectFlyerConfig,
  useStudioStore,
} from "../store/studio-store.ts";

function buildShareProbeFile(file: { fileName: string; mimeType: string; blob: Blob }): File {
  return new File([new Uint8Array(1)], file.fileName, {
    type: file.mimeType || file.blob.type || "application/octet-stream",
  });
}

const FLYER_FORMATS: readonly FlyerFormatPreset[] = ["4:5", "1:1", "9:16"];
const SPEC_SLOT_COUNT = 4;
const FEATURE_SLOT_COUNT = 4;
const SECONDARY_SLOT_COUNT = 4;
const MAX_PIN_CALLOUTS = 4;

function normalizeHexForInput(
  color: string | undefined,
  fallback: string,
): string {
  const raw = (color ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

function AssetThumbPreview({ asset }: { asset?: MediaAsset }) {
  if (asset?.previewUrl && asset.kind === "photo") {
    return (
      <img
        src={asset.previewUrl}
        alt={asset.fileName}
        draggable={false}
        className="w-full h-full object-cover pointer-events-none"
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
      />
    );
  }
  return (
    <div
      className="w-full h-full flex items-center justify-center"
      style={{ color: "rgba(255, 255, 255, 0.55)" }}
    >
      {asset?.kind === "video" ? <Film size={16} /> : <ImageIcon size={16} />}
    </div>
  );
}

function FlyerLayoutWireframe({
  layoutId,
  paper,
  block,
  accent,
  ink,
}: {
  layoutId: FlyerLayoutId;
  paper: string;
  block: string;
  accent: string;
  ink: string;
}) {
  const isDarkPaper = relativeLuminance(paper) < 0.28;
  const inkSoft = isDarkPaper
    ? "rgba(250, 248, 244, 0.36)"
    : "rgba(24, 24, 27, 0.28)";
  const photoGrad = "linear-gradient(160deg, #475569 0%, #1E293B 58%, #0F172A 100%)";
  const mistSky = "linear-gradient(180deg, #DFE7EF 0%, #C7D5E2 56%, #334155 56%, #1E293B 100%)";
  const whiteStrong = "rgba(255, 255, 255, 0.94)";
  const whiteSoft = "rgba(255, 255, 255, 0.45)";

  return (
    <div
      className="layout-wireframe-stage shrink-0"
      aria-hidden="true"
      style={{
        width: 72,
        aspectRatio: "4 / 5",
        padding: 0,
        background: paper,
      }}
    >
      {/* 1. Sky Pedestal Cards: dark sky top + 4 stepped mini light-beam vertical cards above villa */}
      {layoutId === "sky-pedestal-cards" && (
        <div
          className="h-full w-full flex flex-col justify-between overflow-hidden"
          style={{
            background: `linear-gradient(180deg, #0D1829 0%, ${block} 42%, #1E293B 66%, #0F172A 100%)`,
          }}
        >
          <div className="pt-1.5 px-1.5 flex flex-col items-center gap-0.5">
            <div className="h-[2px] w-5 rounded-full" style={{ background: accent }} />
            <div className="h-[4px] w-11 rounded-[1px]" style={{ background: whiteStrong }} />
          </div>

          <div className="px-1 grid grid-cols-4 gap-[2.5px] items-end my-auto pt-1">
            {[0, 1, 2, 3].map((idx) => {
              const lifts = [5, 1, 3, 6];
              return (
                <div
                  key={idx}
                  className="flex flex-col items-center"
                  style={{ paddingBottom: lifts[idx] }}
                >
                  <div
                    className="w-full h-5 rounded-[2px] border p-[1px] flex flex-col justify-end"
                    style={{
                      background: "linear-gradient(180deg, #64748B 0%, #1E293B 100%)",
                      borderColor: "rgba(255, 255, 255, 0.72)",
                    }}
                  >
                    <div
                      className="h-[1.5px] w-3/4 rounded-full"
                      style={{ background: whiteStrong }}
                    />
                  </div>
                  <div
                    className="w-[2px] h-2"
                    style={{
                      background:
                        "linear-gradient(180deg, rgba(255,255,255,0.68), rgba(255,255,255,0))",
                    }}
                  />
                </div>
              );
            })}
          </div>

          <div
            className="h-6 w-full px-1.5 pb-1 flex flex-col justify-end gap-0.5"
            style={{
              background:
                "linear-gradient(180deg, rgba(15,23,42,0.15) 0%, #334155 45%, #0F172A 100%)",
            }}
          >
            <div className="h-[4px] w-9 mx-auto rounded-full" style={{ background: accent }} />
          </div>
        </div>
      )}

      {/* 2. Weekend Icon Trio: light sky + 2-tone header + dark ribbon + 3 icon columns + bottom pill */}
      {layoutId === "weekend-icon-trio" && (
        <div
          className="h-full w-full flex flex-col justify-between"
          style={{
            background: "linear-gradient(180deg, #E8EFF5 0%, #D5E2EE 50%, #334155 50%, #1E293B 100%)",
          }}
        >
          <div className="pt-1.5 px-1.5 flex flex-col items-center gap-[3px]">
            <div className="h-[4px] w-11 rounded-[1px]" style={{ background: block }} />
            <div className="h-[3.5px] w-8 rounded-[1px]" style={{ background: accent }} />
            <div
              className="w-full h-[6px] rounded-[2px] mt-0.5 flex items-center justify-center"
              style={{ background: block }}
            >
              <div className="h-[2px] w-7 rounded-full" style={{ background: whiteStrong }} />
            </div>
          </div>

          <div className="px-1.5 grid grid-cols-3 gap-1">
            {[0, 1, 2].map((col) => (
              <div key={col} className="flex flex-col items-center gap-0.5">
                <div
                  className="w-3 h-3 rounded-full"
                  style={{
                    background: "#FFFFFF",
                    border: `1.5px solid ${accent}`,
                  }}
                />
                <div className="h-[2px] w-3.5 rounded-full" style={{ background: block }} />
              </div>
            ))}
          </div>

          <div className="pb-1.5 px-2 flex justify-center">
            <div className="h-[6px] w-full rounded-full" style={{ background: accent }} />
          </div>
        </div>
      )}

      {/* 3. Vertical Ribbon Footer: cream paper + centered vertical dark ribbon + framed house + bottom 2x2 box */}
      {layoutId === "vertical-ribbon-footer" && (
        <div
          className="h-full w-full relative flex flex-col justify-between p-1.5"
          style={{ background: paper }}
        >
          <div
            className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-5"
            style={{ background: block }}
          />
          <div className="relative z-10 flex flex-col items-center gap-0.5 pt-0.5">
            <div className="h-[3.5px] w-10 rounded-[1px]" style={{ background: accent }} />
            <div className="h-[2px] w-4 rounded-full" style={{ background: whiteStrong }} />
          </div>
          <div
            className="relative z-10 h-9 w-full rounded-[3px] border-2"
            style={{
              background: photoGrad,
              borderColor: "#FFFFFF",
              boxShadow: "0 2px 5px rgba(0,0,0,0.22)",
            }}
          />
          <div
            className="relative z-10 grid grid-cols-2 gap-[2px] p-[2px] rounded-[2px] border"
            style={{
              background: paper,
              borderColor: inkSoft,
            }}
          >
            {[0, 1, 2, 3].map((cell) => (
              <div
                key={cell}
                className="h-[5px] rounded-[1px]"
                style={{ background: cell === 0 ? accent : inkSoft }}
              />
            ))}
          </div>
        </div>
      )}

      {/* 4. Payment Milestone Pillars: mist sky + 3-chamber segmented pill bar + thin orthogonal leader lines + building */}
      {layoutId === "payment-milestone-pillars" && (
        <div
          className="h-full w-full relative flex flex-col justify-between"
          style={{ background: mistSky }}
        >
          <div className="pt-1.5 px-1.5 space-y-1">
            <div className="h-[4px] w-10 mx-auto rounded-[1px]" style={{ background: block }} />
            <div
              className="grid grid-cols-3 rounded-full overflow-hidden border h-[9px]"
              style={{
                borderColor: block,
                background: "#FFFFFF",
              }}
            >
              <div style={{ background: block }} />
              <div style={{ background: accent }} />
              <div style={{ background: paper }} />
            </div>
          </div>

          <svg
            viewBox="0 0 72 30"
            className="w-full h-6 px-1"
            fill="none"
          >
            <path d="M14 0 V14 H20 V26" stroke={block} strokeWidth="1.2" />
            <path d="M36 0 V24" stroke={accent} strokeWidth="1.2" />
            <path d="M58 0 V14 H52 V26" stroke={block} strokeWidth="1.2" />
            <circle cx="20" cy="26" r="2" fill={accent} />
            <circle cx="36" cy="24" r="2" fill={accent} />
            <circle cx="52" cy="26" r="2" fill={accent} />
          </svg>

          <div className="px-2 pb-1.5 flex items-end justify-center gap-1 h-7">
            <div className="w-3 h-4 rounded-t-[1px]" style={{ background: "rgba(255,255,255,0.22)" }} />
            <div className="w-5 h-6 rounded-t-[1px]" style={{ background: "rgba(255,255,255,0.34)" }} />
            <div className="w-3 h-5 rounded-t-[1px]" style={{ background: "rgba(255,255,255,0.22)" }} />
          </div>
        </div>
      )}

      {/* 5. Glass Feature Sidebar: left bold text + floating price box + tall right vertical glass sidebar */}
      {layoutId === "glass-feature-sidebar" && (
        <div
          className="h-full w-full p-1.5 flex items-stretch gap-1"
          style={{ background: photoGrad }}
        >
          <div className="flex-1 flex flex-col justify-between py-1">
            <div className="space-y-0.5">
              <div className="h-[2px] w-4 rounded-full" style={{ background: accent }} />
              <div className="h-[5px] w-full rounded-[1px]" style={{ background: whiteStrong }} />
              <div className="h-[5px] w-3/4 rounded-[1px]" style={{ background: whiteStrong }} />
            </div>
            <div
              className="rounded-[3px] p-1 space-y-0.5"
              style={{ background: accent }}
            >
              <div className="h-[2px] w-4 rounded-full" style={{ background: whiteSoft }} />
              <div className="h-[3.5px] w-full rounded-[1px]" style={{ background: whiteStrong }} />
            </div>
          </div>
          <div
            className="w-5 rounded-[4px] p-1 flex flex-col justify-between items-center border"
            style={{
              background: "rgba(255, 255, 255, 0.22)",
              borderColor: "rgba(255, 255, 255, 0.5)",
            }}
          >
            {[0, 1, 2, 3].map((dot) => (
              <div key={dot} className="w-2.5 flex flex-col items-center gap-[1.5px]">
                <div className="w-2 h-2 rounded-full" style={{ background: whiteStrong }} />
                <div className="h-[1.5px] w-full rounded-full" style={{ background: whiteSoft }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. Minimal Corner Overlap: stone paper + curved corner lines + right tall photo + overlapping left accent block */}
      {layoutId === "minimal-corner-overlap" && (
        <div
          className="h-full w-full relative overflow-hidden p-1.5"
          style={{ background: paper }}
        >
          <svg
            viewBox="0 0 72 90"
            className="absolute inset-0 w-full h-full"
            fill="none"
          >
            <path d="M0 18 Q18 18 18 0" stroke={accent} strokeWidth="1.2" opacity="0.65" />
            <path d="M54 90 Q54 72 72 72" stroke={block} strokeWidth="1.2" opacity="0.5" />
          </svg>
          <div
            className="relative z-10 ml-auto w-[66%] h-[74%] mt-1 rounded-[4px]"
            style={{ background: photoGrad }}
          />
          <div
            className="absolute left-1.5 bottom-4 z-20 w-[56%] rounded-[3px] p-1.5 space-y-0.5"
            style={{
              background: accent,
              boxShadow: "0 2px 6px rgba(0,0,0,0.22)",
            }}
          >
            <div className="h-[3.5px] w-full rounded-[1px]" style={{ background: whiteStrong }} />
            <div className="h-[2px] w-3/4 rounded-full" style={{ background: whiteSoft }} />
          </div>
          <div
            className="absolute left-1.5 right-1.5 bottom-1.5 h-[2.5px] rounded-full"
            style={{ background: inkSoft }}
          />
        </div>
      )}

      {/* 7. Triptych Stat Bar: white paper + search pill + 3-photo triptych + wide 3-stat card */}
      {layoutId === "triptych-stat-bar" && (
        <div
          className="h-full w-full p-1.5 flex flex-col justify-between gap-1"
          style={{ background: paper }}
        >
          <div
            className="h-[6px] w-full rounded-full border flex items-center px-1 gap-0.5"
            style={{
              background: "#FFFFFF",
              borderColor: inkSoft,
            }}
          >
            <div className="w-[3px] h-[3px] rounded-full" style={{ background: accent }} />
            <div className="h-[1.5px] flex-1 rounded-full" style={{ background: inkSoft }} />
          </div>

          <div className="h-[4px] w-9 mx-auto rounded-[1px]" style={{ background: ink }} />

          <div className="flex-1 grid grid-cols-[1fr_1.45fr_1fr] gap-[2.5px]">
            <div className="rounded-[2px]" style={{ background: "#475569" }} />
            <div className="rounded-[3px]" style={{ background: photoGrad }} />
            <div className="rounded-[2px]" style={{ background: "#334155" }} />
          </div>

          <div
            className="grid grid-cols-3 gap-0.5 p-1 rounded-[3px]"
            style={{ background: block }}
          >
            {[0, 1, 2].map((stat) => (
              <div key={stat} className="flex flex-col items-center gap-[1.5px]">
                <div className="h-[2.5px] w-3 rounded-[1px]" style={{ background: accent }} />
                <div className="h-[1.5px] w-2.5 rounded-full" style={{ background: whiteSoft }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. Arch Edge Pills: cream top + rounded-arch photo + 3 stacked pills overlapping left edge + bronze strip */}
      {layoutId === "arch-edge-pills" && (
        <div
          className="h-full w-full relative flex flex-col justify-between"
          style={{ background: paper }}
        >
          <div className="pt-1.5 px-1.5 flex flex-col items-center gap-0.5">
            <div className="h-[2px] w-4 rounded-full" style={{ background: accent }} />
            <div className="h-[4px] w-11 rounded-[1px]" style={{ background: ink }} />
          </div>

          <div className="relative flex-1 px-1.5 pt-1 flex items-stretch justify-end">
            <div
              className="w-[78%] h-full rounded-t-full border"
              style={{
                background: photoGrad,
                borderColor: accent,
              }}
            />
            <div className="absolute left-1 top-3 space-y-1">
              {[0, 1, 2].map((pill) => (
                <div
                  key={pill}
                  className="h-[5.5px] w-7 rounded-full border"
                  style={{
                    background: pill === 0 ? accent : "#FFFFFF",
                    borderColor: pill === 0 ? accent : block,
                    boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                  }}
                />
              ))}
            </div>
          </div>

          <div
            className="h-[9px] w-full px-1.5 flex items-center justify-between"
            style={{ background: accent }}
          >
            <div className="h-[2px] w-5 rounded-full" style={{ background: whiteStrong }} />
            <div className="h-[2px] w-3 rounded-full" style={{ background: whiteSoft }} />
          </div>
        </div>
      )}

      {/* 9. Aerial Pin Callouts: deep sky-to-photo + flanked hairline title + 3 floating teardrop map pins with stems */}
      {layoutId === "aerial-pin-callouts" && (
        <div
          className="h-full w-full relative flex flex-col justify-between overflow-hidden"
          style={{
            background: `linear-gradient(180deg, ${block} 0%, #1E293B 46%, #334155 76%, #0F172A 100%)`,
          }}
        >
          <div className="pt-2 px-1.5 flex items-center gap-1">
            <div className="h-[1px] flex-1" style={{ background: accent }} />
            <div className="h-[4px] w-8 rounded-[1px]" style={{ background: whiteStrong }} />
            <div className="h-[1px] flex-1" style={{ background: accent }} />
          </div>

          <svg viewBox="0 0 72 48" className="w-full flex-1" fill="none">
            {[
              { x: 18, y: 14, stem: 26 },
              { x: 38, y: 8, stem: 30 },
              { x: 54, y: 18, stem: 22 },
            ].map((pin, idx) => (
              <g key={idx}>
                <line
                  x1={pin.x}
                  y1={pin.y + 8}
                  x2={pin.x}
                  y2={pin.y + pin.stem}
                  stroke={whiteStrong}
                  strokeWidth="1.2"
                  strokeDasharray="2 1.5"
                />
                <path
                  d={`M${pin.x} ${pin.y + 9} C${pin.x - 4} ${pin.y + 5} ${pin.x - 5} ${pin.y + 2} ${pin.x - 5} ${pin.y} A5 5 0 1 1 ${pin.x + 5} ${pin.y} C${pin.x + 5} ${pin.y + 2} ${pin.x + 4} ${pin.y + 5} ${pin.x} ${pin.y + 9} Z`}
                  fill={idx === 1 ? accent : "#FFFFFF"}
                />
                <circle
                  cx={pin.x}
                  cy={pin.y}
                  r="1.8"
                  fill={idx === 1 ? "#FFFFFF" : block}
                />
                <circle cx={pin.x} cy={pin.y + pin.stem} r="1.8" fill={accent} />
              </g>
            ))}
          </svg>

          <div
            className="h-[8px] px-1.5 flex items-center justify-between"
            style={{ background: "rgba(15, 23, 42, 0.86)" }}
          >
            <div className="h-[2.5px] w-6 rounded-full" style={{ background: whiteStrong }} />
            <div className="h-[3px] w-4 rounded-full" style={{ background: accent }} />
          </div>
        </div>
      )}
    </div>
  );
}

export function FlyerConsole() {
  const project = useStudioStore((s) => s.activeProject);
  const activeFlyerStep = useStudioStore((s) => s.activeFlyerStep);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const isExportingFlyer = useStudioStore((s) => s.isExportingFlyer);
  const busyMessage = useStudioStore((s) => s.busyMessage);
  const lastFlyerFiles = useStudioStore((s) => s.lastFlyerFiles);
  const isBusy = isExportingFlyer || Boolean(busyMessage);

  const setFlyerStep = useStudioStore((s) => s.setFlyerStep);
  const updateFlyerConfig = useStudioStore((s) => s.updateFlyerConfig);
  const regenerateFlyerConfig = useStudioStore((s) => s.regenerateFlyerConfig);
  const exportFlyerBundle = useStudioStore((s) => s.exportFlyerBundle);
  const exportFlyerQuick = useStudioStore((s) => s.exportFlyerQuick);
  const downloadFlyerFile = useStudioStore((s) => s.downloadFlyerFile);
  const downloadFlyerZip = useStudioStore((s) => s.downloadFlyerZip);
  const shareExportFiles = useStudioStore((s) => s.shareExportFiles);
  const updateSocialCaption = useStudioStore((s) => s.updateSocialCaption);
  const showToast = useStudioStore((s) => s.showToast);

  const copy = getUiCopy(uiLanguage);
  const fCopy = copy.flyer;
  const cCopy = copy.carousel;
  const eCopy = copy.export;
  const isId = uiLanguage === "id";

  // Export pack options (all default true)
  const [includePng, setIncludePng] = useState(true);
  const [include4x5, setInclude4x5] = useState(true);
  const [include1x1, setInclude1x1] = useState(true);
  const [include9x16, setInclude9x16] = useState(true);
  const [includePdf, setIncludePdf] = useState(true);
  const [includeCaptionTxt, setIncludeCaptionTxt] = useState(true);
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
        .map((token) => token.trim())
        .filter(Boolean)
        .join(" ");
      return normalizedPrev === normalizedHashtagsStore
        ? prev
        : normalizedHashtagsStore;
    });
  }, [normalizedHashtagsStore]);

  const flyer: FlyerConfig = useMemo(
    () => ensureProjectFlyerConfig(project),
    [project],
  );
  const formatTrackRef = useRef<HTMLDivElement | null>(null);
  const textScaleTrackRef = useRef<HTMLDivElement | null>(null);
  const formatIndicator = useSlidingTrackIndicator(
    formatTrackRef,
    `${flyer.format}:${activeFlyerStep}:${uiLanguage}`,
  );
  const textScaleIndicator = useSlidingTrackIndicator(
    textScaleTrackRef,
    `${flyer.textScale ?? "standard"}:${activeFlyerStep}:${uiLanguage}`,
  );

  const activeThemePack: CarouselThemePack =
    flyer.themePack && flyer.themePack in CAROUSEL_THEME_PRESETS
      ? flyer.themePack
      : project.lookId === "flash-promo"
        ? "sunset-architect"
        : project.lookId === "clean-modern"
          ? "botanical-estate"
          : "editorial-ivory";

  const activePreset = CAROUSEL_THEME_PRESETS[activeThemePack];
  const resolvedPaper = normalizeHexForInput(
    flyer.customPaperColor,
    activePreset.paper,
  );
  const resolvedBlock = normalizeHexForInput(
    flyer.customBlockColor,
    activePreset.blockColor,
  );
  const resolvedAccent = normalizeHexForInput(
    flyer.customAccentColor,
    activePreset.accent,
  );
  const resolvedInk =
    relativeLuminance(resolvedPaper) < 0.28 ? "#FAF8F4" : "#18181B";
  const hasCustomColors = Boolean(
    flyer.customPaperColor ||
      flyer.customBlockColor ||
      flyer.customAccentColor,
  );

  const assetById = useMemo(
    () => new Map(project.assets.map((asset) => [asset.id, asset])),
    [project.assets],
  );

  const primaryAsset = useMemo(
    () =>
      (flyer.primaryAssetId ? assetById.get(flyer.primaryAssetId) : undefined) ??
      project.assets.find((a) => a.inferredCategory !== "floorplan") ??
      project.assets[0],
    [flyer.primaryAssetId, assetById, project.assets],
  );

  const rawSecondaryIds =
    project.flyerConfig?.secondaryAssetIds ?? flyer.secondaryAssetIds;
  const secondarySlots = useMemo(() => {
    const raw = rawSecondaryIds ?? [];
    const seen = new Set<string>();
    return Array.from({ length: SECONDARY_SLOT_COUNT }, (_, idx) => {
      const candidate = raw[idx] ?? "";
      if (
        !candidate ||
        !assetById.has(candidate) ||
        candidate === primaryAsset?.id ||
        seen.has(candidate)
      ) {
        return "";
      }
      seen.add(candidate);
      return candidate;
    });
  }, [rawSecondaryIds, assetById, primaryAsset?.id]);

  const effectiveFitMode: ShotFitMode =
    flyer.fitMode ??
    (primaryAsset?.inferredCategory === "floorplan"
      ? "frosted-contain"
      : "cover");
  const showBrandFooter = flyer.showBrandFooter !== false;
  const showWhatsappQr =
    flyer.showWhatsappQr ?? project.brandKit.showWhatsappQr ?? true;

  const activeFocalPoint = flyer.focalPoint ??
    primaryAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 };
  const isFocalCentered =
    Math.abs(activeFocalPoint.x - 0.5) < 0.01 &&
    Math.abs(activeFocalPoint.y - 0.5) < 0.01;

  const specRows: SpecPair[] = useMemo(() => {
    const existing = flyer.specPairs ?? [];
    return Array.from({ length: SPEC_SLOT_COUNT }, (_, idx) => ({
      label: existing[idx]?.label ?? "",
      value: existing[idx]?.value ?? "",
    }));
  }, [flyer.specPairs]);

  const featureRows: string[] = useMemo(() => {
    const existing = flyer.featureItems ?? [];
    return Array.from(
      { length: FEATURE_SLOT_COUNT },
      (_, idx) => existing[idx] ?? "",
    );
  }, [flyer.featureItems]);

  const pinRows: FlyerPinCallout[] = useMemo(
    () => (flyer.pinCallouts ?? []).slice(0, MAX_PIN_CALLOUTS),
    [flyer.pinCallouts],
  );

  const activeDims = resolveFlyerFormatDimensions(flyer.format);

  const handleSecondarySlotChange = (slotIdx: number, nextAssetId: string) => {
    const nextSlots = [...secondarySlots];
    const previousAssetId = nextSlots[slotIdx] ?? "";
    if (
      nextAssetId &&
      assetById.has(nextAssetId) &&
      nextAssetId !== primaryAsset?.id
    ) {
      const existingIdx = nextSlots.findIndex(
        (id, idx) => idx !== slotIdx && id === nextAssetId,
      );
      if (existingIdx >= 0) {
        nextSlots[existingIdx] = previousAssetId;
      }
      nextSlots[slotIdx] = nextAssetId;
    } else {
      nextSlots[slotIdx] = "";
    }
    const hasAnyAssigned = nextSlots.some(Boolean);
    updateFlyerConfig(
      { secondaryAssetIds: hasAnyAssigned ? nextSlots : undefined },
      false,
    );
  };

  const handleSpecChange = (
    idx: number,
    field: "label" | "value",
    nextVal: string,
  ) => {
    const next = specRows.map((row, rowIdx) =>
      rowIdx === idx ? { ...row, [field]: nextVal } : row,
    );
    updateFlyerConfig({ specPairs: next }, true);
  };

  const handleFeatureChange = (idx: number, nextVal: string) => {
    const next = featureRows.map((item, itemIdx) =>
      itemIdx === idx ? nextVal : item,
    );
    updateFlyerConfig({ featureItems: next }, true);
  };

  const handlePinChange = (
    idx: number,
    field: "label" | "timeOrDistance",
    nextVal: string,
  ) => {
    const next = pinRows.map((pin, pinIdx) =>
      pinIdx === idx ? { ...pin, [field]: nextVal } : pin,
    );
    updateFlyerConfig({ pinCallouts: next }, true);
  };

  const handleAddPin = () => {
    if (pinRows.length >= MAX_PIN_CALLOUTS) return;
    updateFlyerConfig(
      { pinCallouts: [...pinRows, { label: "", timeOrDistance: "" }] },
      true,
    );
  };

  const handleRemovePin = (idx: number) => {
    updateFlyerConfig(
      { pinCallouts: pinRows.filter((_, pinIdx) => pinIdx !== idx) },
      true,
    );
  };

  const fullCaptionCopy = [
    project.socialCaptionText.trim(),
    project.hashtags.join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
  const shareTitle = project.name || project.propertySpec.title || copy.brandName;
  const shareText = fullCaptionCopy || undefined;

  const { shareableFlyerFileNames, canShareAllFlyerFiles } = useMemo(() => {
    const supported = new Set<string>();
    if (typeof File === "undefined" || lastFlyerFiles.length === 0) {
      return { shareableFlyerFileNames: supported, canShareAllFlyerFiles: false };
    }
    const probes = lastFlyerFiles.map((file) => {
      const probe = buildShareProbeFile(file);
      if (canNativeShareFiles([probe])) {
        supported.add(file.fileName);
      }
      return probe;
    });
    return {
      shareableFlyerFileNames: supported,
      canShareAllFlyerFiles: canNativeShareFiles(probes),
    };
  }, [lastFlyerFiles]);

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
      window.setTimeout(() => setCopiedCaption(false), 1800);
    } catch {
      showToast(
        "warning",
        isId
          ? "Tidak dapat mengakses clipboard di browser ini."
          : "Could not access clipboard in this browser.",
      );
    }
  };

  const anyPackSelected =
    includePng ||
    include4x5 ||
    include1x1 ||
    include9x16 ||
    includePdf ||
    includeCaptionTxt;

  /* =========================================================================
     STEP 03: EXPORT POSTER (`activeFlyerStep === "export"`)
     ========================================================================= */
  if (activeFlyerStep === "export") {
    const packOptions: Array<{
      id: string;
      label: string;
      checked: boolean;
      onChange: (next: boolean) => void;
      badge: string;
    }> = [
      {
        id: "flyer-pack-png",
        label: fCopy.includePng,
        checked: includePng,
        onChange: setIncludePng,
        badge: `${flyer.format} · ${activeDims.width}×${activeDims.height} PNG`,
      },
      {
        id: "flyer-pack-4x5",
        label: fCopy.include4x5,
        checked: include4x5,
        onChange: setInclude4x5,
        badge: `${FLYER_FORMAT_DIMENSIONS["4:5"].width}×${FLYER_FORMAT_DIMENSIONS["4:5"].height} JPG`,
      },
      {
        id: "flyer-pack-1x1",
        label: fCopy.include1x1,
        checked: include1x1,
        onChange: setInclude1x1,
        badge: `${FLYER_FORMAT_DIMENSIONS["1:1"].width}×${FLYER_FORMAT_DIMENSIONS["1:1"].height} JPG`,
      },
      {
        id: "flyer-pack-9x16",
        label: fCopy.include9x16,
        checked: include9x16,
        onChange: setInclude9x16,
        badge: `${FLYER_FORMAT_DIMENSIONS["9:16"].width}×${FLYER_FORMAT_DIMENSIONS["9:16"].height} JPG`,
      },
      {
        id: "flyer-pack-pdf",
        label: fCopy.includePdf,
        checked: includePdf,
        onChange: setIncludePdf,
        badge: "1-Page PDF",
      },
      {
        id: "flyer-pack-caption",
        label: fCopy.includeCaptionTxt,
        checked: includeCaptionTxt,
        onChange: setIncludeCaptionTxt,
        badge: "UTF-8 .txt",
      },
    ];

    return (
      <section
        id="flyer-panel-export"
        role="tabpanel"
        aria-labelledby="flyer-tab-export"
        className="space-y-6"
      >
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1
              className="font-display text-2xl font-semibold leading-tight m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {fCopy.exportTitle}
            </h1>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {fCopy.exportSubtitle}
            </p>
          </div>

          <button
            type="button"
            className="neu-keycap shrink-0"
            onClick={() => setFlyerStep("design")}
          >
            <span>{fCopy.backToDesign}</span>
          </button>
        </header>

        {/* Instant Quick-Export Row */}
        <div className="neu-raised p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles
                size={16}
                strokeWidth={2}
                style={{ color: "var(--accent-primary)" }}
              />
              <h2
                className="font-display text-lg font-semibold m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {fCopy.quickExportTitle}
              </h2>
            </div>
            <span
              className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{
                background: "var(--surface-recessed)",
                color: "var(--ink-secondary)",
              }}
            >
              {flyer.format} · {activeDims.width}×{activeDims.height}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void exportFlyerQuick("png")}
              className="neu-keycap w-full justify-center"
              style={{ minHeight: 46 }}
            >
              {isExportingFlyer ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <FileImage
                  size={16}
                  strokeWidth={2}
                  style={{ color: "var(--accent-primary)" }}
                />
              )}
              <span>{fCopy.quickPng}</span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void exportFlyerQuick("jpg")}
              className="neu-keycap w-full justify-center"
              style={{ minHeight: 46 }}
            >
              {isExportingFlyer ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <ImageIcon
                  size={16}
                  strokeWidth={2}
                  style={{ color: "var(--accent-primary)" }}
                />
              )}
              <span>{fCopy.quickJpg}</span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void exportFlyerQuick("pdf")}
              className="neu-keycap w-full justify-center"
              style={{ minHeight: 46 }}
            >
              {isExportingFlyer ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <FileText
                  size={16}
                  strokeWidth={2}
                  style={{ color: "var(--accent-primary)" }}
                />
              )}
              <span>{fCopy.quickPdf}</span>
            </button>
          </div>
        </div>

        {/* Multi-Format Flyer Pack Builder */}
        <div className="neu-raised p-4 sm:p-6 space-y-6">
          <div className="space-y-1">
            <h2
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {fCopy.packTitle}
            </h2>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {fCopy.packHint}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {packOptions.map((opt) => (
              <label
                key={opt.id}
                htmlFor={opt.id}
                className="p-3.5 rounded-[14px] border flex items-start gap-3 cursor-pointer transition-all motion-card-lift select-none"
                style={{
                  background: opt.checked
                    ? "var(--accent-soft)"
                    : "var(--surface-raised)",
                  borderColor: opt.checked
                    ? "rgba(217, 78, 40, 0.42)"
                    : "rgba(255, 255, 255, 0.85)",
                  boxShadow: opt.checked
                    ? "var(--neu-pressed)"
                    : "var(--neu-raised-sm)",
                }}
              >
                <input
                  id={opt.id}
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.onChange(e.target.checked)}
                  className="mt-0.5 w-4 h-4 shrink-0 cursor-pointer accent-[#D94E28]"
                />
                <div className="min-w-0 space-y-1">
                  <span
                    className="text-sm font-semibold block leading-snug"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {opt.label}
                  </span>
                  <span
                    className="font-mono-tabular text-xs font-semibold inline-block px-2 py-0.5 rounded-full"
                    style={{
                      background: "var(--surface-recessed)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {opt.badge}
                  </span>
                </div>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isBusy || !anyPackSelected}
              onClick={() =>
                void exportFlyerBundle({
                  includePng,
                  include4x5,
                  include1x1,
                  include9x16,
                  includePdf,
                  includeCaptionTxt,
                })
              }
              className="neu-keycap-primary"
            >
              {isExportingFlyer ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Package size={17} strokeWidth={2} />
              )}
              <span>
                {isExportingFlyer ? fCopy.renderingLabel : fCopy.renderPackCta}
              </span>
            </button>

            <button
              type="button"
              disabled={isBusy || lastFlyerFiles.length === 0}
              onClick={() => void downloadFlyerZip()}
              className="neu-keycap min-h-[46px]"
            >
              <Download size={16} strokeWidth={2} />
              <span>{fCopy.downloadAllZip}</span>
            </button>

            {lastFlyerFiles.length > 0 && canShareAllFlyerFiles && (
              <button
                type="button"
                disabled={isBusy}
                title={eCopy.shareFileTooltip}
                onClick={() =>
                  void shareExportFiles(lastFlyerFiles, {
                    title: shareTitle,
                    text: shareText,
                  })
                }
                className="neu-keycap min-h-[46px]"
              >
                <Share2 size={16} strokeWidth={2} />
                <span>{eCopy.shareAllBtn}</span>
              </button>
            )}
          </div>

          <hr className="neu-divider" />

          {/* Rendered File List */}
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span
                className={
                  lastFlyerFiles.length > 0
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <h3
                className="font-display text-base font-semibold m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {fCopy.renderedFilesTitle} ({lastFlyerFiles.length})
              </h3>
            </div>

            {lastFlyerFiles.length === 0 ? (
              <div className="neu-inset p-4">
                <p
                  className="text-sm m-0"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {fCopy.noFilesYet}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {lastFlyerFiles.map((file, idx) => {
                  const lowerName = file.fileName.toLowerCase();
                  const isDoc =
                    lowerName.endsWith(".pdf") || lowerName.endsWith(".txt");
                  return (
                    <div
                      key={file.fileName}
                      className="neu-raised-sm motion-item-enter p-3.5 flex flex-wrap items-center justify-between gap-3"
                      style={{
                        borderRadius: "var(--radius-md)",
                        animationDelay: `${Math.min(idx, 10) * 35}ms`,
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {isDoc ? (
                          <FileText
                            size={18}
                            className="shrink-0"
                            style={{ color: "var(--accent-primary)" }}
                          />
                        ) : (
                          <FileImage
                            size={18}
                            className="shrink-0"
                            style={{ color: "var(--accent-primary)" }}
                          />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <p
                            className="text-sm font-semibold truncate m-0"
                            title={file.fileName}
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {file.fileName}
                          </p>
                          <span
                            className="font-mono-tabular text-xs font-semibold inline-block px-2 py-0.5 rounded-full"
                            style={{
                              background: "var(--surface-recessed)",
                              color: "var(--ink-secondary)",
                            }}
                          >
                            {formatFileSize(file.byteLength)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {shareableFlyerFileNames.has(file.fileName) && (
                          <button
                            type="button"
                            className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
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
                          className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                          onClick={() => downloadFlyerFile(file)}
                        >
                          <Download size={14} strokeWidth={2} />
                          <span>{fCopy.downloadFile}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Social Caption & Hashtags Card */}
        <div className="neu-raised p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {fCopy.captionCardTitle}
            </h2>
            <button
              type="button"
              className="neu-keycap"
              onClick={() => void handleCopyCaption()}
            >
              {copiedCaption ? <Check size={16} /> : <Copy size={16} />}
              <span>
                {copiedCaption ? fCopy.copiedCaption : fCopy.copyCaption}
              </span>
            </button>
          </div>

          <div className="neu-field">
            <label htmlFor="flyer-export-caption" className="neu-label">
              {eCopy.captionTextLabel}
            </label>
            <textarea
              id="flyer-export-caption"
              rows={4}
              className="neu-input resize-y"
              value={project.socialCaptionText}
              onChange={(e) => updateSocialCaption(e.target.value)}
            />
          </div>

          <div className="neu-field">
            <label htmlFor="flyer-export-hashtags" className="neu-label">
              {eCopy.hashtagsLabel}
            </label>
            <input
              id="flyer-export-hashtags"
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
                    .map((token) => token.trim())
                    .filter(Boolean),
                );
              }}
              onBlur={() => setHashtagsDraft(project.hashtags.join(" "))}
            />
            {project.hashtags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1" aria-label={eCopy.hashtagsLabel}>
                {project.hashtags.map((tag, idx) => (
                  <span
                    key={`${tag}-${idx}`}
                    className="text-xs font-medium px-2.5 py-0.5 rounded-full"
                    style={{
                      background: "var(--surface-recessed)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Back Navigation */}
        <footer className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            className="neu-keycap"
            onClick={() => setFlyerStep("design")}
          >
            <span>← {copy.flyerSteps.design}</span>
          </button>
        </footer>
      </section>
    );
  }

  /* =========================================================================
     STEP 02: POSTER DESIGN (`activeFlyerStep === "design"`)
     ========================================================================= */
  return (
    <section
      id="flyer-panel-design"
      role="tabpanel"
      aria-labelledby="flyer-tab-design"
      className="space-y-5"
    >
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h1
            className="font-display text-2xl font-semibold leading-tight m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {fCopy.designTitle}
          </h1>
          <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
            {fCopy.designSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="neu-keycap"
            onClick={() => setFlyerStep("intake")}
          >
            <span>{fCopy.backToIntake}</span>
          </button>

          <button
            type="button"
            className="neu-keycap-primary"
            onClick={() => setFlyerStep("export")}
          >
            <span>{fCopy.nextToExport}</span>
          </button>
        </div>
      </header>

      {/* 1. Format & Campaign Card */}
      <div className="neu-raised p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2 flex-1 min-w-0 w-full sm:min-w-[240px]">
            <span className="neu-label block">{fCopy.formatLabel}</span>
            <div
              ref={formatTrackRef}
              className="neu-track neu-track--sliding flex-nowrap max-w-full overflow-x-auto"
              data-indicator-ready={formatIndicator.ready}
              role="group"
              aria-label={fCopy.formatLabel}
            >
              <span
                className="neu-track-indicator"
                style={formatIndicator.style}
                aria-hidden="true"
              />
              {FLYER_FORMATS.map((fmt) => {
                const isSelected = flyer.format === fmt;
                const dims = FLYER_FORMAT_DIMENSIONS[fmt];
                return (
                  <button
                    key={fmt}
                    type="button"
                    className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                    aria-pressed={isSelected}
                    title={`${dims.width}×${dims.height}`}
                    onClick={() => updateFlyerConfig({ format: fmt }, false)}
                  >
                    <span>{fCopy.formats[fmt]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            className="neu-keycap text-xs font-semibold shrink-0 self-end"
            onClick={() => regenerateFlyerConfig()}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              style={{ color: "var(--accent-primary)" }}
            />
            <span>{fCopy.regenerateCopy}</span>
          </button>
        </div>

        {/* Text Size Segmented Toggle: Compact | Standard | Large */}
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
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
            <span>{fCopy.textScaleLabel}</span>
          </span>
          <div
            ref={textScaleTrackRef}
            className="neu-track neu-track--sliding flex-nowrap"
            data-indicator-ready={textScaleIndicator.ready}
            role="group"
            aria-label={fCopy.textScaleLabel}
          >
            <span
              className="neu-track-indicator"
              style={textScaleIndicator.style}
              aria-hidden="true"
            />
            {GRAPHIC_TEXT_SCALES.map((scale: GraphicTextScale) => {
              const active = (flyer.textScale ?? "standard") === scale;
              return (
                <button
                  key={scale}
                  type="button"
                  className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                  aria-pressed={active}
                  onClick={() => updateFlyerConfig({ textScale: scale }, false)}
                >
                  <span>{fCopy.textScales[scale]}</span>
                </button>
              );
            })}
          </div>
        </div>

        <hr className="neu-divider" />

        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Tag
              size={15}
              strokeWidth={2}
              style={{ color: "var(--accent-primary)" }}
            />
            <span className="neu-label">{fCopy.campaignTagLabel}</span>
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label={fCopy.campaignTagLabel}
          >
            {FLYER_CAMPAIGN_TAGS.map((tag: FlyerCampaignTag) => {
              const isSelected = flyer.campaignTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={isSelected}
                  data-active={isSelected}
                  onClick={() => updateFlyerConfig({ campaignTag: tag })}
                  className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5"
                  style={{
                    borderRadius: "var(--radius-pill)",
                  }}
                >
                  <span
                    className={
                      isSelected
                        ? "neu-led neu-led--sm neu-led--accent"
                        : "neu-led neu-led--sm"
                    }
                    aria-hidden="true"
                  />
                  <span>{fCopy.campaignTags[tag]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. 8-Palette + Custom Color Studio Card */}
      <div className="neu-raised p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Palette
              size={16}
              strokeWidth={2}
              style={{ color: "var(--accent-primary)" }}
            />
            <h2
              className="font-display text-lg font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {fCopy.colorStudioTitle}
            </h2>
          </div>
          <p className="text-xs m-0" style={{ color: "var(--ink-secondary)" }}>
            {fCopy.colorStudioHint}
          </p>
        </div>

        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
          role="radiogroup"
          aria-label={fCopy.colorStudioTitle}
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
                  updateFlyerConfig(
                    {
                      themePack: id,
                      customPaperColor: undefined,
                      customBlockColor: undefined,
                      customAccentColor: undefined,
                    },
                    false,
                  )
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

        {/* Custom 3-Color Pickers */}
        <div className="neu-inset p-3.5 space-y-3">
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

            {hasCustomColors && (
              <button
                type="button"
                className="neu-keycap text-xs font-semibold"
                style={{ minHeight: 32, padding: "4px 10px" }}
                onClick={() =>
                  updateFlyerConfig(
                    {
                      customPaperColor: undefined,
                      customBlockColor: undefined,
                      customAccentColor: undefined,
                    },
                    false,
                  )
                }
              >
                <RotateCcw size={12} strokeWidth={2} />
                <span>{fCopy.resetColors}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: "flyer-custom-paper",
                  label: fCopy.customPaper,
                  value: resolvedPaper,
                  onChange: (hex: string) =>
                    updateFlyerConfig({ customPaperColor: hex }, false),
                },
                {
                  id: "flyer-custom-block",
                  label: fCopy.customBlock,
                  value: resolvedBlock,
                  onChange: (hex: string) =>
                    updateFlyerConfig({ customBlockColor: hex }, false),
                },
                {
                  id: "flyer-custom-accent",
                  label: fCopy.customAccent,
                  value: resolvedAccent,
                  onChange: (hex: string) =>
                    updateFlyerConfig({ customAccentColor: hex }, false),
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

      {/* 3. 9 Pinterest Poster Layout Gallery */}
      <div className="neu-raised p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <LayoutGrid
              size={16}
              strokeWidth={2}
              style={{ color: "var(--accent-primary)" }}
            />
            <h2
              className="font-display text-lg font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {fCopy.layoutGalleryTitle}
            </h2>
          </div>
          <p className="text-xs m-0" style={{ color: "var(--ink-secondary)" }}>
            {fCopy.layoutGalleryHint}
          </p>
        </div>

        <div
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3"
          role="group"
          aria-label={fCopy.layoutGalleryTitle}
        >
          {FLYER_LAYOUT_IDS.map((layoutId) => {
            const isSelected = flyer.layoutId === layoutId;
            const meta = fCopy.layouts[layoutId];
            return (
              <button
                key={layoutId}
                type="button"
                aria-pressed={isSelected}
                data-active={isSelected}
                onClick={() => updateFlyerConfig({ layoutId }, false)}
                className="text-left p-3 rounded-[14px] flex items-center gap-3 cursor-pointer transition-all motion-card-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
                style={{
                  background: isSelected
                    ? "var(--accent-soft)"
                    : "var(--surface-raised)",
                  border: isSelected
                    ? "2px solid var(--accent-primary)"
                    : "1.5px solid rgba(255, 255, 255, 0.85)",
                  boxShadow: isSelected
                    ? "0 0 0 2px rgba(217, 78, 40, 0.18), var(--neu-pressed)"
                    : "var(--neu-raised-sm)",
                }}
              >
                <FlyerLayoutWireframe
                  layoutId={layoutId}
                  paper={resolvedPaper}
                  block={resolvedBlock}
                  accent={resolvedAccent}
                  ink={resolvedInk}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-1.5">
                    <span
                      className="text-sm font-semibold leading-snug block"
                      style={{
                        color: isSelected
                          ? "var(--accent-ink-on-soft)"
                          : "var(--ink-primary)",
                      }}
                    >
                      {meta.title}
                    </span>
                    <span
                      className={
                        isSelected
                          ? "neu-led neu-led--sm neu-led--accent mt-1"
                          : "neu-led neu-led--sm mt-1"
                      }
                      aria-hidden="true"
                    />
                  </div>
                  <span
                    className="text-xs font-medium inline-block px-2 py-0.5 rounded-full truncate max-w-full"
                    style={{
                      background: isSelected
                        ? "rgba(217, 78, 40, 0.14)"
                        : "var(--surface-recessed)",
                      color: isSelected
                        ? "var(--accent-ink-on-soft)"
                        : "var(--ink-secondary)",
                    }}
                  >
                    {meta.badge}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Poster Copy, Price & KPR Inspector */}
      <div className="neu-raised p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Type
            size={16}
            strokeWidth={2}
            style={{ color: "var(--accent-primary)" }}
          />
          <h2
            className="font-display text-lg font-semibold m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {fCopy.copyInspectorTitle}
          </h2>
        </div>

        <div className="neu-field-grid-2">
          <div className="neu-field">
            <label htmlFor="flyer-kicker" className="neu-label">
              {fCopy.kickerLabel}
            </label>
            <input
              id="flyer-kicker"
              type="text"
              className="neu-input"
              value={flyer.kickerText ?? ""}
              onChange={(e) =>
                updateFlyerConfig({ kickerText: e.target.value }, true)
              }
            />
          </div>

          <div className="neu-field">
            <label htmlFor="flyer-headline" className="neu-label">
              {fCopy.headlineLabel}
            </label>
            <input
              id="flyer-headline"
              type="text"
              className="neu-input"
              value={flyer.headlineText}
              onChange={(e) =>
                updateFlyerConfig({ headlineText: e.target.value }, true)
              }
            />
          </div>
        </div>

        <div className="neu-field">
          <label htmlFor="flyer-subheadline" className="neu-label">
            {fCopy.subheadlineLabel}
          </label>
          <textarea
            id="flyer-subheadline"
            rows={2}
            className="neu-input resize-y"
            value={flyer.subheadlineText ?? ""}
            onChange={(e) =>
              updateFlyerConfig({ subheadlineText: e.target.value }, true)
            }
          />
        </div>

        <div className="neu-field-grid-2">
          <div className="neu-field">
            <label htmlFor="flyer-price" className="neu-label">
              {fCopy.priceLabel}
            </label>
            <input
              id="flyer-price"
              type="text"
              className="neu-input"
              value={flyer.priceText ?? ""}
              onChange={(e) =>
                updateFlyerConfig({ priceText: e.target.value }, true)
              }
            />
          </div>

          <div className="neu-field">
            <label htmlFor="flyer-installment" className="neu-label">
              {fCopy.installmentLabel}
            </label>
            <input
              id="flyer-installment"
              type="text"
              className="neu-input"
              value={flyer.installmentText ?? ""}
              onChange={(e) =>
                updateFlyerConfig({ installmentText: e.target.value }, true)
              }
            />
          </div>

          <div className="neu-field">
            <label htmlFor="flyer-badge" className="neu-label">
              {fCopy.badgeLabel}
            </label>
            <input
              id="flyer-badge"
              type="text"
              className="neu-input"
              value={flyer.badgeText ?? ""}
              onChange={(e) =>
                updateFlyerConfig({ badgeText: e.target.value }, true)
              }
            />
          </div>

          <div className="neu-field">
            <label htmlFor="flyer-cta" className="neu-label">
              {fCopy.ctaLabel}
            </label>
            <input
              id="flyer-cta"
              type="text"
              className="neu-input"
              value={flyer.ctaText ?? ""}
              onChange={(e) =>
                updateFlyerConfig({ ctaText: e.target.value }, true)
              }
            />
          </div>
        </div>
      </div>

      {/* 5. Hero & Multi-Photo Room Slot Picker */}
      <div className="neu-raised p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <ImageIcon
            size={16}
            strokeWidth={2}
            style={{ color: "var(--accent-primary)" }}
          />
          <h2
            className="font-display text-lg font-semibold m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {fCopy.photosTitle}
          </h2>
        </div>

        {project.assets.length === 0 ? (
          <div className="neu-inset p-5 flex flex-wrap items-center justify-between gap-3">
            <p
              className="text-sm m-0"
              style={{ color: "var(--ink-secondary)" }}
            >
              {copy.media.noClipsYet}
            </p>
            <button
              type="button"
              className="neu-keycap"
              onClick={() => setFlyerStep("intake")}
            >
              <Layers size={15} />
              <span>{copy.media.addFilesBtn}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Primary Hero Photo */}
            <div className="space-y-3">
              <div className="neu-field">
                <label htmlFor="flyer-hero-select" className="neu-label">
                  {fCopy.heroPhotoLabel} ({project.assets.length})
                </label>
                <select
                  id="flyer-hero-select"
                  className="neu-input text-base sm:text-sm"
                  value={primaryAsset?.id ?? ""}
                  onChange={(e) => {
                    const chosen = assetById.get(e.target.value);
                    updateFlyerConfig(
                      {
                        primaryAssetId: e.target.value || undefined,
                        focalPoint: chosen?.analysis?.focalPoint
                          ? { ...chosen.analysis.focalPoint }
                          : undefined,
                      },
                      false,
                    );
                  }}
                >
                  {project.assets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {copy.rooms[asset.inferredCategory]} — {asset.fileName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Thumbnail Strip for Quick Hero Selection */}
              <div
                className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5"
                role="listbox"
                aria-label={fCopy.heroPhotoLabel}
              >
                {project.assets.map((asset) => {
                  const isHero = primaryAsset?.id === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      role="option"
                      aria-selected={isHero}
                      onClick={() =>
                        updateFlyerConfig(
                          {
                            primaryAssetId: asset.id,
                            focalPoint: asset.analysis?.focalPoint
                              ? { ...asset.analysis.focalPoint }
                              : undefined,
                          },
                          false,
                        )
                      }
                      className="shrink-0 w-24 p-1.5 rounded-[12px] text-left flex flex-col gap-1 cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
                      style={{
                        background: isHero
                          ? "var(--accent-soft)"
                          : "var(--surface-raised)",
                        border: isHero
                          ? "2px solid var(--accent-primary)"
                          : "1.5px solid rgba(255, 255, 255, 0.85)",
                        boxShadow: isHero
                          ? "var(--neu-pressed)"
                          : "var(--neu-raised-sm)",
                      }}
                    >
                      <div className="w-full aspect-[4/3] rounded-[8px] overflow-hidden bg-[#18181B]">
                        <AssetThumbPreview asset={asset} />
                      </div>
                      <span
                        className="text-xs font-semibold truncate block"
                        style={{
                          color: isHero
                            ? "var(--accent-ink-on-soft)"
                            : "var(--ink-primary)",
                        }}
                      >
                        {copy.rooms[asset.inferredCategory]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <hr className="neu-divider" />

            {/* 4 Secondary Room Photo Slots */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="neu-label block">
                    {fCopy.secondaryPhotosLabel}
                  </span>
                  <p
                    className="text-xs m-0"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {fCopy.secondaryPhotosHint}
                  </p>
                </div>

                {(flyer.secondaryAssetIds?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[32px] px-2.5 py-1"
                    onClick={() =>
                      updateFlyerConfig({ secondaryAssetIds: undefined }, false)
                    }
                  >
                    <RotateCcw size={12} strokeWidth={2} />
                    <span>{isId ? "Auto Pilih" : "Auto Pick"}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {secondarySlots.map((slotAssetId, idx) => {
                  const slotAsset = slotAssetId
                    ? assetById.get(slotAssetId)
                    : undefined;
                  return (
                    <div
                      key={`secondary-slot-${idx}`}
                      className="neu-raised-sm p-2.5 flex items-center gap-2.5 min-w-0"
                      style={{ borderRadius: "var(--radius-sm)" }}
                    >
                      <div className="w-12 h-12 rounded-[8px] overflow-hidden bg-[#18181B] shrink-0">
                        <AssetThumbPreview asset={slotAsset} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <label
                          htmlFor={`flyer-secondary-slot-${idx}`}
                          className="font-mono-tabular text-xs font-semibold block"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {isId ? `Slot ${idx + 1}` : `Slot 0${idx + 1}`}
                        </label>
                        <select
                          id={`flyer-secondary-slot-${idx}`}
                          className="neu-input text-base sm:text-xs min-h-[44px] sm:min-h-[36px] sm:h-9 py-1.5 sm:py-0 pl-2.5 pr-8"
                          value={slotAssetId}
                          onChange={(e) =>
                            handleSecondarySlotChange(idx, e.target.value)
                          }
                        >
                          <option value="">{fCopy.emptySlot}</option>
                          {project.assets
                            .filter((asset) => asset.id !== primaryAsset?.id)
                            .map((asset) => (
                              <option key={asset.id} value={asset.id}>
                                {copy.rooms[asset.inferredCategory]} —{" "}
                                {asset.fileName}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <hr className="neu-divider" />

        {/* Fit Mode + Footer + WhatsApp QR Toggles */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="neu-label">{fCopy.fitModeLabel}</span>
            <div
              className="neu-track"
              role="group"
              aria-label={fCopy.fitModeLabel}
            >
              {(
                [
                  { id: "cover", label: fCopy.fitCover },
                  { id: "frosted-contain", label: fCopy.fitFrosted },
                ] as Array<{ id: ShotFitMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[34px] px-3 py-1.5"
                  aria-pressed={effectiveFitMode === opt.id}
                  onClick={() => updateFlyerConfig({ fitMode: opt.id }, false)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              aria-pressed={showBrandFooter}
              data-active={showBrandFooter}
              onClick={() =>
                updateFlyerConfig(
                  { showBrandFooter: !showBrandFooter },
                  false,
                )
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
              <span>{fCopy.showBrandFooter}</span>
            </button>

            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              aria-pressed={showWhatsappQr}
              data-active={showWhatsappQr}
              onClick={() =>
                updateFlyerConfig({ showWhatsappQr: !showWhatsappQr }, false)
              }
            >
              <QrCode size={14} strokeWidth={2} />
              <span
                className={
                  showWhatsappQr
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <span>{fCopy.showWhatsappQr}</span>
            </button>
          </div>
        </div>

        {/* Live Canvas Focal-Point Hint Note */}
        <div className="neu-inset px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Crosshair
              size={15}
              strokeWidth={2}
              className="shrink-0"
              style={{ color: "var(--accent-primary)" }}
            />
            <p
              className="text-xs m-0 leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              {fCopy.focalHint}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-full"
              style={{
                background: "var(--surface-raised)",
                color: "var(--ink-primary)",
              }}
            >
              X {Math.round(activeFocalPoint.x * 100)}% · Y{" "}
              {Math.round(activeFocalPoint.y * 100)}%
            </span>
            {!isFocalCentered && (
              <button
                type="button"
                className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[28px] px-2 py-0.5"
                onClick={() =>
                  updateFlyerConfig({ focalPoint: { x: 0.5, y: 0.5 } }, false)
                }
              >
                <RotateCcw size={12} strokeWidth={2} />
                <span>{isId ? "Tengah" : "Reset"}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 6. Three Collapsible .neu-disclosure Accordions */}
      <div className="neu-raised p-5 sm:p-6 space-y-4">
        {/* Accordion A: Key Specs (4 editable label/value rows) */}
        <details
          className="neu-disclosure"
          style={{ borderTop: "none", paddingTop: 0 }}
        >
          <summary>
            <span>{fCopy.specsAccordionTitle}</span>
            <ChevronDown
              size={18}
              strokeWidth={2}
              className="neu-disclosure-chevron shrink-0 transition-transform duration-200"
            />
          </summary>
          <div className="pt-4 space-y-2.5">
            {specRows.map((row, idx) => (
              <div key={`spec-row-${idx}`} className="neu-field-grid-2">
                <input
                  type="text"
                  className="neu-input text-base sm:text-sm"
                  aria-label={`${fCopy.specsAccordionTitle} ${idx + 1} label`}
                  placeholder={fCopy.specLabelPlaceholder}
                  value={row.label}
                  onChange={(e) =>
                    handleSpecChange(idx, "label", e.target.value)
                  }
                />
                <input
                  type="text"
                  className="neu-input text-base sm:text-sm"
                  aria-label={`${fCopy.specsAccordionTitle} ${idx + 1} value`}
                  placeholder={fCopy.specValuePlaceholder}
                  value={row.value}
                  onChange={(e) =>
                    handleSpecChange(idx, "value", e.target.value)
                  }
                />
              </div>
            ))}
          </div>
        </details>

        {/* Accordion B: Feature Highlights (4 editable inputs) */}
        <details className="neu-disclosure">
          <summary>
            <span>{fCopy.featuresAccordionTitle}</span>
            <ChevronDown
              size={18}
              strokeWidth={2}
              className="neu-disclosure-chevron shrink-0 transition-transform duration-200"
            />
          </summary>
          <div className="pt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {featureRows.map((item, idx) => (
              <input
                key={`feature-row-${idx}`}
                type="text"
                className="neu-input text-base sm:text-sm"
                aria-label={`${fCopy.featuresAccordionTitle} ${idx + 1}`}
                placeholder={fCopy.featurePlaceholder}
                value={item}
                onChange={(e) => handleFeatureChange(idx, e.target.value)}
              />
            ))}
          </div>
        </details>

        {/* Accordion C: Location Pin Callouts (up to 4 rows with add/remove) */}
        <details className="neu-disclosure">
          <summary>
            <span className="inline-flex items-center gap-2">
              <MapPin
                size={15}
                strokeWidth={2}
                style={{ color: "var(--accent-primary)" }}
              />
              <span>
                {fCopy.pinsAccordionTitle} ({pinRows.length}/{MAX_PIN_CALLOUTS})
              </span>
            </span>
            <ChevronDown
              size={18}
              strokeWidth={2}
              className="neu-disclosure-chevron shrink-0 transition-transform duration-200"
            />
          </summary>
          <div className="pt-4 space-y-2.5">
            {pinRows.map((pin, idx) => (
              <div
                key={`pin-row-${idx}`}
                className="motion-item-enter grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2.5 items-center"
              >
                <input
                  type="text"
                  className="neu-input text-base sm:text-sm"
                  aria-label={`${fCopy.pinsAccordionTitle} ${idx + 1} landmark`}
                  placeholder={fCopy.pinLabelPlaceholder}
                  value={pin.label}
                  onChange={(e) =>
                    handlePinChange(idx, "label", e.target.value)
                  }
                />
                <input
                  type="text"
                  className="neu-input text-base sm:text-sm"
                  aria-label={`${fCopy.pinsAccordionTitle} ${idx + 1} distance`}
                  placeholder={fCopy.pinTimePlaceholder}
                  value={pin.timeOrDistance}
                  onChange={(e) =>
                    handlePinChange(idx, "timeOrDistance", e.target.value)
                  }
                />
                <button
                  type="button"
                  className="neu-keycap text-xs font-semibold shrink-0"
                  style={{ minHeight: 44, padding: "0 12px" }}
                  aria-label={`${fCopy.removeItem} ${idx + 1}`}
                  title={fCopy.removeItem}
                  onClick={() => handleRemovePin(idx)}
                >
                  <Trash2 size={15} strokeWidth={1.9} />
                  <span className="sm:hidden">{fCopy.removeItem}</span>
                </button>
              </div>
            ))}

            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              disabled={pinRows.length >= MAX_PIN_CALLOUTS}
              onClick={handleAddPin}
            >
              <Plus size={14} strokeWidth={2} />
              <span>{fCopy.addPin}</span>
            </button>
          </div>
        </details>
      </div>

      {/* Bottom Navigation Bar */}
      <footer className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          className="neu-keycap"
          onClick={() => setFlyerStep("intake")}
        >
          <span>← {copy.flyerSteps.intake}</span>
        </button>

        <button
          type="button"
          className="neu-keycap-primary"
          onClick={() => setFlyerStep("export")}
        >
          <span>{copy.flyerSteps.export} →</span>
        </button>
      </footer>
    </section>
  );
}
