import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  FileText,
  Film,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  calculateMortgageInstallment,
  formatUsdEstimate,
  parsePropertyPriceNumeric,
} from "@revs/ai-providers";
import type { MediaAsset, RoomCategory } from "@revs/shared-types";
import { getUiCopy } from "../lib/i18n.ts";
import { useAnimatedMount, useSlidingTrackIndicator } from "../lib/motion.ts";
import { computeProjectCostEstimate } from "../lib/studio-bridge.ts";
import { useStudioStore } from "../store/studio-store.ts";

const ROOM_CATEGORIES: readonly RoomCategory[] = [
  "facade",
  "living",
  "kitchen",
  "bedroom",
  "bathroom",
  "pool",
  "outdoor",
  "facility",
  "floorplan",
  "other",
];

type DetailsTab = "key-facts" | "highlights-agent";

const KPR_DP_OPTIONS = [10, 15, 20, 30] as const;
const KPR_TENOR_OPTIONS = [10, 15, 20, 25] as const;

interface MediaThumbGridProps {
  assets: MediaAsset[];
  roomLabels: Record<RoomCategory, string>;
  emptyText: string;
  removeLabel: string;
  uiLanguage: "en" | "id";
  isStaticStudio: boolean;
  onCategoryChange: (assetId: string, cat: RoomCategory) => void;
  onRemove: (assetId: string) => void;
  onPreview: (asset: MediaAsset) => void;
}

const MediaThumbGrid = memo(function MediaThumbGrid({
  assets,
  roomLabels,
  emptyText,
  removeLabel,
  uiLanguage,
  isStaticStudio,
  onCategoryChange,
  onRemove,
  onPreview,
}: MediaThumbGridProps) {
  const isId = uiLanguage === "id";
  if (assets.length === 0) {
    return (
      <div
        className="rounded-2xl p-8 text-center text-base border border-dashed"
        style={{
          borderColor: "var(--border-input)",
          background: "var(--surface-raised)",
          color: "var(--ink-secondary)",
        }}
      >
        {emptyText}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4">
      {assets.map((asset) => {
        const analysis = asset.analysis;
        const isSteady =
          isStaticStudio ||
          asset.kind === "photo" ||
          (analysis?.stabilityScore ?? 80) >= 75;
        const motionLabel = isStaticStudio
          ? asset.kind === "photo"
            ? isId
              ? "Foto siap"
              : "Ready photo"
            : isId
              ? "Klip video"
              : "Video clip"
          : asset.kind === "photo"
            ? isId
              ? "Gerak foto"
              : "Photo motion"
            : analysis?.motionKind === "shaky"
              ? isId
                ? "Goyang"
                : "Shaky"
              : isId
                ? "Stabil"
                : "Steady";

        return (
          <article
            key={asset.id}
            draggable={!isStaticStudio}
            onDragStart={(e) => {
              if (isStaticStudio) return;
              e.dataTransfer.setData("application/x-revs-asset-id", asset.id);
              e.dataTransfer.effectAllowed = "copy";
            }}
            className={
              isStaticStudio
                ? "neu-raised-sm motion-card-lift p-3.5 flex flex-col gap-3"
                : "neu-raised-sm motion-card-lift p-3.5 flex flex-col gap-3 cursor-grab active:cursor-grabbing"
            }
            style={{ borderRadius: "var(--radius-md)" }}
          >
            <button
              type="button"
              onClick={() => onPreview(asset)}
              className="relative aspect-[16/10] w-full rounded-[10px] overflow-hidden bg-[#18181B] border-0 p-0 cursor-pointer group text-left"
              title={
                isStaticStudio
                  ? isId
                    ? "Klik untuk pratinjau media"
                    : "Click to preview media"
                  : "Click to preview clip"
              }
            >
              {asset.previewUrl && asset.kind === "photo" ? (
                <img
                  src={asset.previewUrl}
                  alt={asset.fileName}
                  className="w-full h-full object-cover"
                />
              ) : asset.previewUrl && asset.kind === "video" ? (
                <video
                  src={asset.previewUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white">
                  {asset.kind === "video" ? <Film size={24} /> : <ImageIcon size={24} />}
                </div>
              )}

              <span
                className="font-mono-tabular absolute top-2 left-2 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                style={{
                  background: "rgba(24, 24, 27, 0.78)",
                  color: "#FFFFFF",
                }}
              >
                {asset.kind === "video"
                  ? `${(asset.durationMs / 1000).toFixed(1)}s`
                  : isId
                    ? "Foto"
                    : "Photo"}
              </span>

              <span
                className="absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                style={{
                  background: "rgba(24, 24, 27, 0.78)",
                  color: "#FFFFFF",
                }}
                aria-hidden="true"
              >
                <Play size={14} fill="#FFFFFF" />
              </span>
            </button>

            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {!isStaticStudio && (
                  <GripVertical
                    size={14}
                    className="shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                    aria-hidden="true"
                  />
                )}
                <p
                  className="text-sm font-semibold truncate m-0"
                  title={asset.fileName}
                  style={{ color: "var(--ink-primary)" }}
                >
                  {asset.fileName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRemove(asset.id)}
                className="neu-keycap shrink-0 min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-0 px-2.5 sm:px-2 py-2 sm:py-[5px]"
                style={{ borderRadius: "var(--radius-sm)" }}
                aria-label={`${removeLabel} ${asset.fileName}`}
                title={removeLabel}
              >
                <Trash2 size={14} strokeWidth={1.8} />
              </button>
            </div>

            {/* Plain Human Status */}
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span
                className="inline-flex items-center gap-1.5"
                style={{ color: "var(--ink-secondary)" }}
              >
                <span
                  className={
                    isSteady
                      ? "neu-led neu-led--sm neu-led--ready"
                      : "neu-led neu-led--sm neu-led--caution"
                  }
                  aria-hidden="true"
                />
                {motionLabel}
              </span>
              {!isStaticStudio && (
                <span style={{ color: "var(--ink-faint)" }}>
                  {isId ? "Tarik ke adegan" : "Drag to scene"}
                </span>
              )}
            </div>

            <div className="neu-field">
              <label htmlFor={`room-cat-${asset.id}`} className="sr-only">
                Room type for {asset.fileName}
              </label>
              <select
                id={`room-cat-${asset.id}`}
                value={asset.inferredCategory}
                onChange={(e) => onCategoryChange(asset.id, e.target.value as RoomCategory)}
                className="neu-input text-base sm:text-sm"
              >
                {ROOM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {roomLabels[cat]}
                  </option>
                ))}
              </select>
            </div>
          </article>
        );
      })}
    </div>
  );
});

export function MediaConsole() {
  const project = useStudioStore((s) => s.activeProject);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const byok = useStudioStore((s) => s.byok);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const intakeWarnings = useStudioStore((s) => s.intakeWarnings);
  const mediaScanProgress = useStudioStore((s) => s.mediaScanProgress);
  const selectedSceneId = useStudioStore((s) => s.selectedSceneId);
  const busyMessage = useStudioStore((s) => s.busyMessage);

  const addBrowserMediaFiles = useStudioStore((s) => s.addBrowserMediaFiles);
  const removeAsset = useStudioStore((s) => s.removeAsset);
  const updateAssetCategory = useStudioStore((s) => s.updateAssetCategory);
  const analyzeAssetsWithVision = useStudioStore((s) => s.analyzeAssetsWithVision);
  const parseWaListingText = useStudioStore((s) => s.parseWaListingText);
  const importKnowledgeFile = useStudioStore((s) => s.importKnowledgeFile);
  const updatePropertySpec = useStudioStore((s) => s.updatePropertySpec);
  const updateBrandKit = useStudioStore((s) => s.updateBrandKit);
  const selectScene = useStudioStore((s) => s.selectScene);
  const auditionScene = useStudioStore((s) => s.auditionScene);
  const assignAssetToScene = useStudioStore((s) => s.assignAssetToScene);
  const setMode = useStudioStore((s) => s.setMode);
  const setCarouselStep = useStudioStore((s) => s.setCarouselStep);
  const setFlyerStep = useStudioStore((s) => s.setFlyerStep);

  const isCarousel = activeWorkspace === "carousel";
  const isFlyer = activeWorkspace === "flyer";
  const isStaticStudio = isCarousel || isFlyer;

  const copy = getUiCopy(uiLanguage);
  const mCopy = copy.media;
  const aiCopy = copy.aiDrawer;
  const isId = uiLanguage === "id";
  const visionCost = useMemo(
    () => computeProjectCostEstimate(project, byok).vision,
    [project, byok],
  );
  const visionCostPillText =
    visionCost.clipCount === 0
      ? null
      : !visionCost.provider
        ? `${visionCost.clipCount} ${aiCopy.costClipsUnit} · ${aiCopy.costOffline}`
        : visionCost.isLocalFree
          ? `${visionCost.clipCount} ${aiCopy.costClipsUnit} · ${aiCopy.costLocalFree}`
          : visionCost.freeTierEligible
            ? `${visionCost.clipCount} ${aiCopy.costClipsUnit} · ${aiCopy.costFreeTier}`
            : `${visionCost.clipCount} ${aiCopy.costClipsUnit} · ~${formatUsdEstimate(visionCost.estimatedUsd)}`;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const brochureInputRef = useRef<HTMLInputElement | null>(null);
  const detailsTrackRef = useRef<HTMLDivElement | null>(null);
  const lastPreviewAssetRef = useRef<MediaAsset | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>("key-facts");
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState(project.propertySpec.rawSourceText ?? "");
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const detailsTrackIndicator = useSlidingTrackIndicator(
    detailsTrackRef,
    `${detailsTab}:${uiLanguage}`,
  );
  const previewModalMount = useAnimatedMount(Boolean(previewAsset), 210);
  if (previewAsset) {
    lastPreviewAssetRef.current = previewAsset;
  }
  const modalPreviewAsset = previewAsset ?? lastPreviewAssetRef.current;
  const [isRunningVision, setIsRunningVision] = useState(false);
  const [isKprOpen, setIsKprOpen] = useState(false);
  const [kprDpPct, setKprDpPct] = useState<number>(15);
  const [kprRateDraft, setKprRateDraft] = useState<string | null>(null);
  const [kprTenorYears, setKprTenorYears] = useState<number>(15);
  const [highlightsDraft, setHighlightsDraft] = useState(() =>
    project.propertySpec.highlights.join("\n"),
  );
  const [facilitiesDraft, setFacilitiesDraft] = useState(() =>
    project.propertySpec.facilities.join("\n"),
  );

  useEffect(() => {
    setRawPaste(project.propertySpec.rawSourceText ?? "");
    setPreviewAsset(null);
    setHighlightsDraft(project.propertySpec.highlights.join("\n"));
    setFacilitiesDraft(project.propertySpec.facilities.join("\n"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  useEffect(() => {
    setKprRateDraft(null);
  }, [project.id, project.locale]);

  useEffect(() => {
    setPreviewAsset((curr) => {
      if (!curr) return null;
      return project.assets.some((a) => a.id === curr.id) ? curr : null;
    });
  }, [project.assets]);

  useEffect(() => {
    if (!previewModalMount.shouldRender) {
      lastPreviewAssetRef.current = null;
    }
  }, [previewModalMount.shouldRender]);

  useEffect(() => {
    if (!previewAsset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPreviewAsset(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewAsset]);

  const normalizedHighlightsStore = project.propertySpec.highlights.join("\n");
  useEffect(() => {
    setHighlightsDraft((prev) => {
      const normalizedPrev = prev
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .join("\n");
      return normalizedPrev === normalizedHighlightsStore ? prev : normalizedHighlightsStore;
    });
  }, [normalizedHighlightsStore]);

  const normalizedFacilitiesStore = project.propertySpec.facilities.join("\n");
  useEffect(() => {
    setFacilitiesDraft((prev) => {
      const normalizedPrev = prev
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .join("\n");
      return normalizedPrev === normalizedFacilitiesStore ? prev : normalizedFacilitiesStore;
    });
  }, [normalizedFacilitiesStore]);

  const spec = project.propertySpec;
  const defaultKprRate = project.locale === "id-ID" ? 6.5 : 6.2;
  const displayedKprRate = kprRateDraft !== null ? kprRateDraft : String(defaultKprRate);
  const parsedKprRate =
    kprRateDraft !== null && kprRateDraft.trim() !== "" ? Number(kprRateDraft) : defaultKprRate;
  const effectiveKprRate =
    Number.isFinite(parsedKprRate) && parsedKprRate >= 0 ? parsedKprRate : defaultKprRate;

  const resolvedPrice = useMemo(
    () =>
      project.propertySpec.priceNumeric ??
      parsePropertyPriceNumeric(project.propertySpec.priceDisplay, project.locale),
    [project.propertySpec.priceNumeric, project.propertySpec.priceDisplay, project.locale],
  );

  const kprResult = useMemo(() => {
    if (!resolvedPrice || resolvedPrice <= 0) return null;
    return calculateMortgageInstallment({
      propertyPrice: resolvedPrice,
      downPaymentPct: kprDpPct,
      annualInterestPct: effectiveKprRate,
      tenorYears: kprTenorYears,
      locale: project.locale,
    });
  }, [resolvedPrice, kprDpPct, effectiveKprRate, kprTenorYears, project.locale]);
  const targetSceneId = selectedSceneId ?? project.scenes[0]?.id ?? null;
  const videoCount = project.assets.filter((a) => a.kind === "video").length;
  const photoCount = project.assets.filter((a) => a.kind === "photo").length;
  const primaryAccess = spec.accessPoints[0];

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    void addBrowserMediaFiles(Array.from(files));
  };

  const handleParseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawPaste.trim()) return;
    parseWaListingText(rawPaste);
    setIsPasteOpen(false);
    setDetailsTab("key-facts");
  };

  const handlePrimaryAccessChange = (patch: { minutes?: number; label?: string }) => {
    const current = spec.accessPoints[0];
    const nextLabel = patch.label !== undefined ? patch.label : (current?.label ?? "");
    const nextMinutes = "minutes" in patch ? patch.minutes : current?.minutes;
    const rest = spec.accessPoints.slice(1);

    if (!nextLabel.trim() && nextMinutes === undefined) {
      updatePropertySpec({ accessPoints: rest });
      return;
    }

    const nextFirst = {
      ...(current?.distanceKm !== undefined ? { distanceKm: current.distanceKm } : {}),
      label: nextLabel,
      ...(nextMinutes !== undefined && !Number.isNaN(nextMinutes)
        ? { minutes: nextMinutes }
        : {}),
    };

    updatePropertySpec({
      accessPoints: [nextFirst, ...rest],
    });
  };

  const handlePreviewAsset = (asset: MediaAsset) => {
    if (isStaticStudio) {
      setPreviewAsset(asset);
      return;
    }
    const matchingShot = project.shots.find((sh) => sh.assetId === asset.id);
    if (matchingShot) {
      selectScene(matchingShot.sceneId, true);
      auditionScene(matchingShot.sceneId);
    } else {
      setPreviewAsset(asset);
    }
  };

  return (
    <section
      id={
        isFlyer
          ? "flyer-panel-intake"
          : isCarousel
            ? "carousel-panel-intake"
            : "mode-panel-media"
      }
      role="tabpanel"
      aria-labelledby={
        isFlyer
          ? "flyer-tab-intake"
          : isCarousel
            ? "carousel-tab-intake"
            : "mode-tab-media"
      }
      className="space-y-7"
    >
      {/* Clean Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1
            className="font-display text-2xl font-semibold leading-tight m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {mCopy.heading}
          </h1>
          <p className="text-base m-0" style={{ color: "var(--ink-secondary)" }}>
            {mCopy.subtitle}
          </p>
        </div>
        <button
          type="button"
          className="neu-keycap-primary"
          onClick={() =>
            isCarousel
              ? setCarouselStep("design")
              : isFlyer
                ? setFlyerStep("design")
                : setMode("concept")
          }
        >
          <span>
            {isCarousel
              ? copy.carousel.nextDesignBtn
              : isFlyer
                ? copy.flyerSteps.design
                : mCopy.nextStyle}
          </span>
          {isFlyer && <ArrowRight size={16} strokeWidth={2.2} />}
        </button>
      </header>

      {/* Shared Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/mp4,video/quicktime,video/webm,image/jpeg,image/png,image/webp,.mp4,.mov,.webm,.jpg,.jpeg,.png,.webp"
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Auto-Compact Upload Bar (compact when assets exist; spacious dropzone when empty) */}
      {project.assets.length > 0 ? (
        <div
          className="neu-inset motion-card-lift px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors cursor-pointer"
          style={{
            borderRadius: "var(--radius-md)",
            border: isDragOver
              ? "2px dashed var(--accent-primary)"
              : "1.5px dashed var(--border-input)",
            background: isDragOver ? "var(--accent-soft)" : "var(--surface-recessed)",
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            handleFilesSelected(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="neu-raised-sm flex items-center justify-center shrink-0"
              style={{ width: 38, height: 38, borderRadius: "var(--radius-sm)" }}
            >
              {mediaScanProgress ? (
                <Loader2
                  size={18}
                  className="animate-spin"
                  style={{ color: "var(--accent-primary)" }}
                />
              ) : (
                <Upload
                  size={18}
                  strokeWidth={1.8}
                  style={{ color: "var(--accent-primary)" }}
                />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--ink-primary)" }}>
                {mediaScanProgress
                  ? `${mediaScanProgress.completed}/${mediaScanProgress.total}: ${mediaScanProgress.fileName}`
                  : mCopy.uploadCompactPrompt}
              </p>
              <p className="text-xs m-0" style={{ color: "var(--ink-secondary)" }}>
                {videoCount} video · {photoCount} {isId ? "foto" : "photo"}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="neu-keycap shrink-0 min-h-[44px] sm:min-h-[38px]"
            style={{ padding: "6px 14px" }}
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
          >
            <Plus size={15} strokeWidth={2.2} />
            <span>{mCopy.addFilesBtn}</span>
          </button>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label={mCopy.uploadDropTitle}
          className="neu-inset motion-card-lift p-7 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
          style={{
            borderRadius: "var(--radius-lg)",
            border: isDragOver
              ? "2px dashed var(--accent-primary)"
              : "1.5px dashed var(--border-input)",
            background: isDragOver ? "var(--accent-soft)" : "var(--surface-recessed)",
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            handleFilesSelected(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <div className="flex flex-col items-center gap-3">
            <span
              className="neu-raised-sm flex items-center justify-center"
              style={{ width: 48, height: 48, borderRadius: "var(--radius-md)" }}
            >
              {mediaScanProgress ? (
                <Loader2
                  size={22}
                  className="animate-spin"
                  style={{ color: "var(--accent-primary)" }}
                />
              ) : (
                <Upload
                  size={22}
                  strokeWidth={1.8}
                  style={{ color: "var(--accent-primary)" }}
                />
              )}
            </span>
            <div className="space-y-1">
              <p className="text-base font-semibold m-0" style={{ color: "var(--ink-primary)" }}>
                {mediaScanProgress
                  ? `${mediaScanProgress.completed}/${mediaScanProgress.total}: ${mediaScanProgress.fileName}`
                  : mCopy.uploadDropTitle}
              </p>
              <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
                {mCopy.uploadDropSub}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Property Details — Smart Paste Strip + 2 Focused Tabs inside ONE Card */}
      <div className="neu-raised p-4 sm:p-6 lg:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2
            className="font-display text-xl font-semibold m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {isId ? "Detail Properti" : "Property Details"}
          </h2>

          <div
            ref={detailsTrackRef}
            className="neu-track neu-track--sliding flex-nowrap"
            data-indicator-ready={detailsTrackIndicator.ready}
            role="tablist"
            aria-label={mCopy.heading}
          >
            <span
              className="neu-track-indicator"
              style={detailsTrackIndicator.style}
              aria-hidden="true"
            />
            <button
              id="media-tab-key-facts"
              type="button"
              role="tab"
              aria-selected={detailsTab === "key-facts"}
              aria-controls="media-panel-key-facts"
              className="neu-track-item min-h-[44px] sm:min-h-[40px] px-3 sm:px-4"
              onClick={() => setDetailsTab("key-facts")}
            >
              <Sparkles size={15} strokeWidth={1.8} />
              <span>{mCopy.tabKeyFacts}</span>
            </button>
            <button
              id="media-tab-highlights"
              type="button"
              role="tab"
              aria-selected={detailsTab === "highlights-agent"}
              aria-controls="media-panel-highlights"
              className="neu-track-item min-h-[44px] sm:min-h-[40px] px-3 sm:px-4"
              onClick={() => setDetailsTab("highlights-agent")}
            >
              <SlidersHorizontal size={15} strokeWidth={1.8} />
              <span>{mCopy.tabHighlights}</span>
            </button>
          </div>
        </div>

        {/* Smart Paste Strip right at the top of Property details */}
        <div
          className="rounded-2xl border transition-colors"
          style={{
            borderColor: isPasteOpen
              ? "rgba(217, 78, 40, 0.34)"
              : "var(--border-subtle)",
            background: isPasteOpen ? "var(--accent-soft)" : "var(--surface-recessed)",
          }}
        >
          <button
            type="button"
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left bg-transparent border-0 cursor-pointer"
            aria-expanded={isPasteOpen}
            onClick={() => setIsPasteOpen((v) => !v)}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <span
                className="neu-raised-sm flex items-center justify-center shrink-0"
                style={{ width: 32, height: 32, borderRadius: "var(--radius-sm)" }}
              >
                <ClipboardPaste
                  size={15}
                  strokeWidth={1.9}
                  style={{ color: "var(--accent-primary)" }}
                />
              </span>
              <span
                className="text-sm font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                {mCopy.smartPasteTitle}
              </span>
            </span>
            <span
              className="inline-flex items-center gap-1 text-xs font-semibold shrink-0"
              style={{ color: "var(--accent-ink-on-soft)" }}
            >
              <span>{isPasteOpen ? (isId ? "Tutup" : "Hide") : mCopy.smartPasteBtn}</span>
              {isPasteOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
          </button>

          {isPasteOpen && (
            <form
              onSubmit={handleParseSubmit}
              className="motion-panel-soft px-4 pb-4 pt-1 space-y-3 border-t"
              style={{ borderColor: "rgba(217, 78, 40, 0.18)" }}
            >
              <div className="neu-field">
                <label htmlFor="wa-paste-textarea" className="sr-only">
                  {mCopy.smartPasteTitle}
                </label>
                <textarea
                  id="wa-paste-textarea"
                  rows={4}
                  value={rawPaste}
                  onChange={(e) => setRawPaste(e.target.value)}
                  placeholder={mCopy.smartPastePlaceholder}
                  className="neu-input resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="neu-keycap min-h-[44px] sm:min-h-[38px]"
                    style={{ padding: "6px 12px" }}
                    onClick={() => brochureInputRef.current?.click()}
                  >
                    <FileText size={15} strokeWidth={1.8} />
                    <span>{mCopy.loadTxtBtn}</span>
                  </button>
                  <input
                    ref={brochureInputRef}
                    type="file"
                    accept=".txt,.md,text/plain,text/markdown"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void importKnowledgeFile(file).then(() => {
                          setRawPaste(
                            useStudioStore.getState().activeProject.propertySpec.rawSourceText ??
                              "",
                          );
                          setIsPasteOpen(false);
                          setDetailsTab("key-facts");
                        });
                      }
                      e.target.value = "";
                    }}
                  />
                  {rawPaste && (
                    <button
                      type="button"
                      className="neu-keycap min-h-[44px] sm:min-h-[38px]"
                      style={{ padding: "6px 12px" }}
                      onClick={() => setRawPaste("")}
                    >
                      {mCopy.clearBtn}
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!rawPaste.trim()}
                  className="neu-keycap-primary min-h-[44px] sm:min-h-[40px]"
                  style={{ padding: "8px 16px" }}
                >
                  {mCopy.extractBtn}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Non-Blocking Listing Notices */}
        {intakeWarnings.length > 0 && (
          <div
            role="alert"
            aria-live="polite"
            className="rounded-xl p-4 flex items-start gap-3 border"
            style={{
              borderColor: "rgba(180, 83, 9, 0.32)",
              background: "#FDF6EC",
            }}
          >
            <AlertTriangle
              size={18}
              strokeWidth={1.9}
              className="shrink-0 mt-0.5"
              style={{ color: "var(--led-caution)" }}
            />
            <div className="space-y-1 text-sm">
              <p className="font-semibold m-0" style={{ color: "var(--ink-primary)" }}>
                {mCopy.warningsTitle} ({intakeWarnings.length})
              </p>
              <ul className="m-0 pl-4 space-y-1" style={{ color: "var(--ink-secondary)" }}>
                {intakeWarnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`}>{w.message}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {detailsTab === "key-facts" && (
          <div
            key="key-facts"
            id="media-panel-key-facts"
            role="tabpanel"
            aria-labelledby="media-tab-key-facts"
            className="space-y-5 motion-panel-soft"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="neu-field">
                <label htmlFor="spec-title" className="neu-label">
                  {mCopy.fields.propertyName}
                </label>
                <input
                  id="spec-title"
                  type="text"
                  className="neu-input"
                  value={spec.title}
                  onChange={(e) => updatePropertySpec({ title: e.target.value })}
                  placeholder="e.g. Villa Lumina — Ubud"
                />
              </div>

              <div className="neu-field">
                <label htmlFor="spec-location" className="neu-label">
                  {mCopy.fields.location}
                </label>
                <input
                  id="spec-location"
                  type="text"
                  className="neu-input"
                  value={spec.location}
                  onChange={(e) => updatePropertySpec({ location: e.target.value })}
                  placeholder="e.g. Ubud, Bali"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="neu-field">
                <label htmlFor="spec-price" className="neu-label">
                  {mCopy.fields.price}
                </label>
                <input
                  id="spec-price"
                  type="text"
                  className="neu-input"
                  value={spec.priceDisplay}
                  onChange={(e) => {
                    const nextDisplay = e.target.value;
                    const parsed = parsePropertyPriceNumeric(nextDisplay, project.locale);
                    updatePropertySpec({
                      priceDisplay: nextDisplay,
                      priceNumeric: parsed ?? undefined,
                    });
                  }}
                  placeholder="e.g. Rp 6,8 M or $445,000"
                />
              </div>

              <div className="neu-field">
                <label htmlFor="spec-cert" className="neu-label">
                  {mCopy.fields.certificate}
                </label>
                <input
                  id="spec-cert"
                  type="text"
                  className="neu-input"
                  value={spec.certificate ?? ""}
                  onChange={(e) => updatePropertySpec({ certificate: e.target.value })}
                  placeholder="e.g. SHM, HGB, Freehold"
                />
              </div>
            </div>

            {/* 4-Column Row: Bedrooms | Bathrooms | Land (m²) | Building (m²) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="neu-field">
                <label htmlFor="spec-beds" className="neu-label">
                  {mCopy.fields.beds}
                </label>
                <input
                  id="spec-beds"
                  type="number"
                  min={0}
                  className="neu-input"
                  value={spec.bedrooms ?? ""}
                  onChange={(e) =>
                    updatePropertySpec({
                      bedrooms: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="4"
                />
              </div>

              <div className="neu-field">
                <label htmlFor="spec-baths" className="neu-label">
                  {mCopy.fields.baths}
                </label>
                <input
                  id="spec-baths"
                  type="number"
                  min={0}
                  className="neu-input"
                  value={spec.bathrooms ?? ""}
                  onChange={(e) =>
                    updatePropertySpec({
                      bathrooms: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="4"
                />
              </div>

              <div className="neu-field">
                <label htmlFor="spec-land" className="neu-label">
                  {mCopy.fields.land}
                </label>
                <input
                  id="spec-land"
                  type="number"
                  min={0}
                  className="neu-input"
                  value={spec.landAreaSqm ?? ""}
                  onChange={(e) =>
                    updatePropertySpec({
                      landAreaSqm: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="420"
                />
              </div>

              <div className="neu-field">
                <label htmlFor="spec-build" className="neu-label">
                  {mCopy.fields.building}
                </label>
                <input
                  id="spec-build"
                  type="number"
                  min={0}
                  className="neu-input"
                  value={spec.buildingAreaSqm ?? ""}
                  onChange={(e) =>
                    updatePropertySpec({
                      buildingAreaSqm:
                        e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="310"
                />
              </div>
            </div>

            {/* Promo + Structured Primary Access */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="neu-field">
                <label htmlFor="spec-promo" className="neu-label">
                  {mCopy.fields.promo}
                </label>
                <input
                  id="spec-promo"
                  type="text"
                  className="neu-input"
                  value={spec.promoText ?? ""}
                  onChange={(e) => updatePropertySpec({ promoText: e.target.value })}
                  placeholder="e.g. Free closing fees & fully furnished"
                />
              </div>

              <div className="neu-field">
                <span className="neu-label">{mCopy.fields.primaryAccess}</span>
                <div className="grid grid-cols-[minmax(96px,104px)_minmax(0,1fr)] gap-2.5">
                  <div>
                    <label htmlFor="spec-access-min" className="sr-only">
                      {mCopy.fields.minutes}
                    </label>
                    <input
                      id="spec-access-min"
                      type="number"
                      min={0}
                      className="neu-input font-mono-tabular min-w-[96px]"
                      style={{ paddingLeft: 12, paddingRight: 10 }}
                      value={primaryAccess?.minutes ?? ""}
                      onChange={(e) =>
                        handlePrimaryAccessChange({
                          minutes:
                            e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)),
                        })
                      }
                      placeholder={isId ? "Mnt" : "Min"}
                      title={mCopy.fields.minutes}
                    />
                  </div>
                  <div>
                    <label htmlFor="spec-access-landmark" className="sr-only">
                      {mCopy.fields.nearestLandmark}
                    </label>
                    <input
                      id="spec-access-landmark"
                      type="text"
                      className="neu-input"
                      value={primaryAccess?.label ?? ""}
                      onChange={(e) =>
                        handlePrimaryAccessChange({ label: e.target.value })
                      }
                      placeholder={isId ? "mis. Gerbang Tol" : "e.g. Toll Gate"}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Installment (Cicilan / KPR) + Inline 1-Click Mortgage Calculator */}
            <div className="space-y-3">
              <div className="neu-field">
                <label htmlFor="spec-installment" className="neu-label">
                  {mCopy.fields.installment}
                </label>
                <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2.5">
                  <input
                    id="spec-installment"
                    type="text"
                    className="neu-input flex-1 min-w-0"
                    value={spec.installmentDisplay ?? ""}
                    onChange={(e) => updatePropertySpec({ installmentDisplay: e.target.value })}
                    placeholder={
                      isId ? "mis. Cicilan ~Rp 42 Jt/bln" : "e.g. Est. $2,400/mo"
                    }
                  />
                  <button
                    type="button"
                    className="neu-keycap shrink-0"
                    style={{ minHeight: 46, padding: "8px 14px" }}
                    aria-expanded={isKprOpen}
                    data-active={isKprOpen}
                    onClick={() => setIsKprOpen((v) => !v)}
                  >
                    <Calculator size={16} strokeWidth={1.9} />
                    <span>{mCopy.kprCalcBtn}</span>
                  </button>
                </div>
              </div>

              {isKprOpen && (
                <div
                  className="neu-inset motion-panel-soft p-4 space-y-4 border"
                  style={{
                    borderRadius: "var(--radius-md)",
                    borderColor: "rgba(217, 78, 40, 0.24)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Calculator
                        size={16}
                        strokeWidth={2}
                        className="shrink-0"
                        style={{ color: "var(--accent-primary)" }}
                      />
                      <span
                        className="text-sm font-semibold truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {mCopy.kprCalcTitle}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="neu-keycap shrink-0 min-h-[44px] min-w-[44px] sm:min-h-[30px] sm:min-w-0"
                      style={{ padding: "4px 8px" }}
                      onClick={() => setIsKprOpen(false)}
                      aria-label="Close calculator"
                    >
                      <X size={14} strokeWidth={2} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-end">
                    {/* DP % Quick Pills */}
                    <div className="space-y-1.5">
                      <span className="neu-label text-xs block">{mCopy.kprDpLabel}</span>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label={mCopy.kprDpLabel}>
                        {KPR_DP_OPTIONS.map((dp) => (
                          <button
                            key={dp}
                            type="button"
                            className="neu-keycap font-mono-tabular text-xs font-semibold min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-0"
                            style={{ padding: "5px 10px" }}
                            aria-pressed={kprDpPct === dp}
                            data-active={kprDpPct === dp}
                            onClick={() => setKprDpPct(dp)}
                          >
                            {dp}%
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Interest Rate %/yr */}
                    <div className="neu-field">
                      <label htmlFor="kpr-interest-rate" className="neu-label text-xs">
                        {mCopy.kprRateLabel}
                      </label>
                      <input
                        id="kpr-interest-rate"
                        type="number"
                        min={0}
                        max={30}
                        step={0.1}
                        className="neu-input font-mono-tabular text-base sm:text-sm min-h-[44px] sm:min-h-[38px]"
                        style={{ padding: "6px 12px" }}
                        value={displayedKprRate}
                        onChange={(e) => setKprRateDraft(e.target.value)}
                      />
                    </div>

                    {/* Tenor Quick Pills */}
                    <div className="space-y-1.5">
                      <span className="neu-label text-xs block">{mCopy.kprTenorLabel}</span>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label={mCopy.kprTenorLabel}>
                        {KPR_TENOR_OPTIONS.map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            className="neu-keycap font-mono-tabular text-xs font-semibold min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-0"
                            style={{ padding: "5px 10px" }}
                            aria-pressed={kprTenorYears === yr}
                            data-active={kprTenorYears === yr}
                            onClick={() => setKprTenorYears(yr)}
                          >
                            {yr}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {kprResult && resolvedPrice ? (
                    <div
                      className="neu-raised-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      style={{ borderRadius: "var(--radius-sm)" }}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-medium m-0" style={{ color: "var(--ink-secondary)" }}>
                          {mCopy.kprMonthlyEst}
                        </p>
                        <p
                          className="font-mono-tabular text-base font-bold m-0"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {kprResult.formattedInstallment}
                        </p>
                        <p
                          className="font-mono-tabular text-xs m-0"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {kprResult.formattedDownPayment}
                        </p>
                      </div>

                      <button
                        type="button"
                        className="neu-keycap-primary shrink-0 min-h-[44px] sm:min-h-[40px]"
                        style={{ padding: "8px 16px" }}
                        onClick={() => {
                          updatePropertySpec({
                            installmentDisplay: kprResult.formattedInstallment,
                            ...(project.propertySpec.priceNumeric
                              ? {}
                              : { priceNumeric: resolvedPrice }),
                          });
                          setIsKprOpen(false);
                        }}
                      >
                        {mCopy.kprApplyBtn}
                      </button>
                    </div>
                  ) : (
                    <p
                      className="text-sm m-0 px-3.5 py-2.5 rounded-[10px] border"
                      style={{
                        background: "#FDF6EC",
                        borderColor: "rgba(180, 83, 9, 0.28)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      {mCopy.kprMissingPriceHint}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {detailsTab === "highlights-agent" && (
          <div
            key="highlights-agent"
            id="media-panel-highlights"
            role="tabpanel"
            aria-labelledby="media-tab-highlights"
            className="space-y-5 motion-panel-soft"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="neu-field">
                <label htmlFor="spec-highlights" className="neu-label">
                  {mCopy.fields.highlights}
                </label>
                <textarea
                  id="spec-highlights"
                  rows={4}
                  className="neu-input resize-y"
                  value={highlightsDraft}
                  onChange={(e) => {
                    const next = e.target.value;
                    setHighlightsDraft(next);
                    updatePropertySpec({
                      highlights: next
                        .split("\n")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    });
                  }}
                  onBlur={() => setHighlightsDraft(spec.highlights.join("\n"))}
                  placeholder="14m infinity pool&#10;Double-height living pavilion"
                />
              </div>

              <div className="neu-field">
                <label htmlFor="spec-facilities" className="neu-label">
                  {mCopy.fields.facilities}
                </label>
                <textarea
                  id="spec-facilities"
                  rows={4}
                  className="neu-input resize-y"
                  value={facilitiesDraft}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFacilitiesDraft(next);
                    updatePropertySpec({
                      facilities: next
                        .split("\n")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    });
                  }}
                  onBlur={() => setFacilitiesDraft(spec.facilities.join("\n"))}
                  placeholder="24-hour security&#10;7 min to Ubud Center"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="neu-field">
                <label htmlFor="spec-whatsapp" className="neu-label">
                  {mCopy.fields.whatsapp}
                </label>
                <input
                  id="spec-whatsapp"
                  type="text"
                  className="neu-input"
                  value={project.brandKit.agentWhatsapp || spec.agentPhoneWhatsapp || ""}
                  onChange={(e) => {
                    updateBrandKit({ agentWhatsapp: e.target.value });
                    updatePropertySpec({ agentPhoneWhatsapp: e.target.value });
                  }}
                  placeholder="e.g. +62 812-3456-7890"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Media Library Grid */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {mCopy.yourClips} ({project.assets.length})
            </h2>
            <p className="text-sm mt-1 mb-0" style={{ color: "var(--ink-secondary)" }}>
              {videoCount} video · {photoCount} {isId ? "foto" : "photo"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 max-w-full min-w-0">
            {visionCostPillText && (
              <span
                className="font-mono-tabular text-xs font-semibold px-3 py-1.5 rounded-full max-w-full break-words"
                style={{
                  background: "var(--surface-recessed)",
                  color: "var(--ink-secondary)",
                }}
                title={visionCost.displayName}
              >
                {visionCostPillText}
              </span>
            )}
            <button
              type="button"
              className="neu-keycap min-h-[44px] sm:min-h-[38px] max-w-full"
              style={{ padding: "6px 14px" }}
              disabled={project.assets.length === 0 || isRunningVision || Boolean(busyMessage)}
              onClick={() => {
                setIsRunningVision(true);
                void analyzeAssetsWithVision().finally(() => setIsRunningVision(false));
              }}
            >
              {isRunningVision ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Sparkles size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
              )}
              <span>{isRunningVision ? mCopy.aiVisionRunning : mCopy.aiVisionBtn}</span>
            </button>
          </div>
        </div>

        <MediaThumbGrid
          assets={project.assets}
          roomLabels={copy.rooms}
          emptyText={mCopy.noClipsYet}
          removeLabel={mCopy.removeClip}
          uiLanguage={uiLanguage}
          isStaticStudio={isStaticStudio}
          onCategoryChange={updateAssetCategory}
          onRemove={removeAsset}
          onPreview={handlePreviewAsset}
        />
      </div>

      {/* Bottom Primary Next CTA */}
      {isFlyer && (
        <div className="flex justify-end pt-1">
          <button
            type="button"
            className="neu-keycap-primary"
            onClick={() => setFlyerStep("design")}
          >
            <span>{copy.flyerSteps.design}</span>
            <ArrowRight size={16} strokeWidth={2.2} />
          </button>
        </div>
      )}

      {/* Lightweight Clip Preview Modal for Unassigned Clips */}
      {previewModalMount.shouldRender && modalPreviewAsset && (
        <>
          <div
            className="neu-drawer-backdrop motion-backdrop"
            data-phase={previewModalMount.phase}
            onClick={() => setPreviewAsset(null)}
          />
          <div className="fixed inset-0 z-[52] flex items-center justify-center p-3 pointer-events-none">
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Preview ${modalPreviewAsset.fileName}`}
              data-phase={previewModalMount.phase}
              className={`${previewModalMount.phase === "open" ? "pointer-events-auto" : "pointer-events-none"} motion-modal w-[min(520px,calc(100vw-24px))] max-h-[90dvh] overflow-y-auto overscroll-contain neu-raised p-4 sm:p-6 space-y-4`}
              style={{ background: "var(--surface-raised)" }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-semibold truncate m-0">
                    {modalPreviewAsset.fileName}
                  </h3>
                  <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
                    {copy.rooms[modalPreviewAsset.inferredCategory]}
                  </p>
                </div>
                <button
                  type="button"
                  className="neu-keycap shrink-0 min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0"
                  style={{ padding: "6px 10px" }}
                  onClick={() => setPreviewAsset(null)}
                  aria-label="Close preview"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#18181B]">
                {modalPreviewAsset.previewUrl && modalPreviewAsset.kind === "photo" ? (
                  <img
                    src={modalPreviewAsset.previewUrl}
                    alt={modalPreviewAsset.fileName}
                    className="w-full h-full object-contain"
                  />
                ) : modalPreviewAsset.previewUrl && modalPreviewAsset.kind === "video" ? (
                  <video
                    src={modalPreviewAsset.previewUrl}
                    controls
                    autoPlay={Boolean(previewAsset)}
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : null}
              </div>

              {targetSceneId && !isStaticStudio && (
                <div className="flex flex-wrap justify-end gap-3">
                  <button
                    type="button"
                    className="neu-keycap"
                    onClick={() => setPreviewAsset(null)}
                  >
                    {copy.projectsDrawer.closeBtn}
                  </button>
                  <button
                    type="button"
                    className="neu-keycap-primary"
                    onClick={() => {
                      assignAssetToScene(targetSceneId, modalPreviewAsset.id);
                      auditionScene(targetSceneId);
                      setPreviewAsset(null);
                    }}
                  >
                    {isId ? "Pakai di adegan aktif" : "Use in current scene"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
