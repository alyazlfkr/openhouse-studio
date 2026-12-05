import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Images,
  Loader2,
  Package,
  Share2,
  Subtitles,
  XCircle,
} from "lucide-react";
import {
  REEL_EXPORT_QUALITIES,
  resolveReelExportDimensions,
  type AspectRatioPreset,
  type ReelExportQuality,
} from "@revs/shared-types";
import { formatFileSize, formatTimecode, getUiCopy } from "../lib/i18n.ts";
import { useSlidingTrackIndicator } from "../lib/motion.ts";
import { canNativeShareFiles } from "../lib/pwa.ts";
import { useStudioStore } from "../store/studio-store.ts";

const ASPECT_RATIO_OPTIONS: readonly AspectRatioPreset[] = ["9:16", "4:5", "16:9"];

function buildShareProbeFile(file: { fileName: string; mimeType: string; blob: Blob }): File {
  return new File([new Uint8Array(1)], file.fileName, {
    type: file.mimeType || file.blob.type || "application/octet-stream",
  });
}

export function ExportConsole() {
  const project = useStudioStore((s) => s.activeProject);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const webCodecsSupported = useStudioStore((s) => s.webCodecsSupported);
  const isExporting = useStudioStore((s) => s.isExporting);
  const exportProgress = useStudioStore((s) => s.exportProgress);
  const lastExportBundle = useStudioStore((s) => s.lastExportBundle);

  const updateSocialCaption = useStudioStore((s) => s.updateSocialCaption);
  const setAspectRatio = useStudioStore((s) => s.setAspectRatio);
  const startExport = useStudioStore((s) => s.startExport);
  const cancelExport = useStudioStore((s) => s.cancelExport);
  const downloadExportFile = useStudioStore((s) => s.downloadExportFile);
  const downloadAllExportFiles = useStudioStore((s) => s.downloadAllExportFiles);
  const downloadAllExportZip = useStudioStore((s) => s.downloadAllExportZip);
  const shareExportFiles = useStudioStore((s) => s.shareExportFiles);
  const showToast = useStudioStore((s) => s.showToast);
  const setMode = useStudioStore((s) => s.setMode);
  const duplicateProjectAsKind = useStudioStore((s) => s.duplicateProjectAsKind);
  const setDrawer = useStudioStore((s) => s.setDrawer);

  const [exportQuality, setExportQuality] = useState<ReelExportQuality>("1080p");
  const [includeMaster, setIncludeMaster] = useState(true);
  const [includeAbHooks, setIncludeAbHooks] = useState(project.enableAbHooks);
  const [includeCleanNoText, setIncludeCleanNoText] = useState(true);
  const [includeCoverPoster, setIncludeCoverPoster] = useState(true);
  const [includeSocialCaptionTxt, setIncludeSocialCaptionTxt] = useState(true);
  const [includeSubtitlesSrt, setIncludeSubtitlesSrt] = useState(true);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [hashtagsDraft, setHashtagsDraft] = useState(() => project.hashtags.join(" "));

  useEffect(() => {
    setIncludeAbHooks(project.enableAbHooks);
  }, [project.id, project.enableAbHooks]);

  useEffect(() => {
    setHashtagsDraft(project.hashtags.join(" "));
  }, [project.id]);

  const normalizedHashtagsStore = project.hashtags.join(" ");
  useEffect(() => {
    setHashtagsDraft((prev) => {
      const normalizedPrev = prev
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .join(" ");
      return normalizedPrev === normalizedHashtagsStore ? prev : normalizedHashtagsStore;
    });
  }, [normalizedHashtagsStore]);

  const copy = getUiCopy(uiLanguage);
  const eCopy = copy.export;
  const isId = uiLanguage === "id";
  const activeAspectRatio: AspectRatioPreset = project.aspectRatio ?? "9:16";
  const aspectTrackRef = useRef<HTMLDivElement | null>(null);
  const qualityTrackRef = useRef<HTMLDivElement | null>(null);
  const aspectIndicator = useSlidingTrackIndicator(
    aspectTrackRef,
    `${activeAspectRatio}:${uiLanguage}`,
  );
  const qualityIndicator = useSlidingTrackIndicator(
    qualityTrackRef,
    `${exportQuality}:${uiLanguage}`,
  );
  const activeDims = resolveReelExportDimensions(activeAspectRatio, exportQuality);
  const resolutionLabel = `${activeDims.width}×${activeDims.height}`;

  const renderedFiles = lastExportBundle?.files;
  const { shareableFileNames, canShareAll } = useMemo(() => {
    const supported = new Set<string>();
    if (typeof File === "undefined" || !renderedFiles || renderedFiles.length === 0) {
      return { shareableFileNames: supported, canShareAll: false };
    }
    const probes = renderedFiles.map((file) => {
      const probe = buildShareProbeFile(file);
      if (canNativeShareFiles([probe])) {
        supported.add(file.fileName);
      }
      return probe;
    });
    return {
      shareableFileNames: supported,
      canShareAll: canNativeShareFiles(probes),
    };
  }, [renderedFiles]);

  const totalDurationMs =
    project.shots.length > 0
      ? project.shots[project.shots.length - 1].timelineEndMs
      : project.scenes.reduce((acc, s) => acc + s.durationMs, 0);

  const fullCaptionCopy = [
    project.socialCaptionText.trim(),
    project.hashtags.join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
  const shareTitle = project.name || project.propertySpec.title || copy.brandName;
  const shareText = fullCaptionCopy || undefined;

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(fullCaptionCopy);
      setCopiedCaption(true);
      showToast(
        "success",
        isId ? "Caption dan hashtag berhasil disalin." : "Caption and hashtags copied.",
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

  const handleExport = () => {
    void startExport({
      includeMaster,
      includeAbHooks: includeAbHooks && project.hookVariants.length > 0,
      includeCleanNoText,
      includeCoverPoster,
      includeSocialCaptionTxt,
      includeSubtitlesSrt,
      includeCarousel4x5: false,
      includeCarousel9x16: false,
      includeCarouselPdf: false,
      preferredEncoder: "auto",
      quality: exportQuality,
    });
  };

  const progressPct = Math.round((exportProgress?.progress ?? 0) * 100);
  const hasMediaAndScenes = project.scenes.length > 0 && project.assets.length > 0;
  const voiceSynced = Boolean(project.voiceResult && !project.invalidationState.voiceStale);
  const voiceStale = Boolean(project.voiceResult && project.invalidationState.voiceStale);
  const whatsappDisplay = (
    project.brandKit.agentWhatsapp ||
    project.propertySpec.agentPhoneWhatsapp ||
    ""
  ).trim();

  return (
    <section
      id="mode-panel-export"
      role="tabpanel"
      aria-labelledby="mode-tab-export"
      className="space-y-7"
    >
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1
            className="font-display text-2xl font-semibold leading-tight m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {eCopy.heading}
          </h1>
          <p className="text-base m-0" style={{ color: "var(--ink-secondary)" }}>
            {eCopy.subtitle.replace("1080×1920", resolutionLabel)}
          </p>
        </div>

        <span
          className="neu-raised-sm inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
          style={{ borderRadius: "var(--radius-pill)" }}
        >
          <span
            className={
              webCodecsSupported
                ? "neu-led neu-led--sm neu-led--ready"
                : "neu-led neu-led--sm neu-led--caution"
            }
            aria-hidden="true"
          />
          <span>
            {webCodecsSupported ? eCopy.fastExportReady : eCopy.standardExportReady}
          </span>
        </span>
      </header>

      {/* Main Export Card */}
      <div className="neu-raised p-4 sm:p-7 space-y-6">
        {/* Pre-Flight Readiness Bar */}
        <div
          className="grid grid-cols-1 md:grid-cols-3 gap-3 pb-6 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
          aria-label="Pre-flight readiness"
        >
          {/* 1. Media & Scenes */}
          <button
            type="button"
            onClick={() => setMode("media")}
            className="text-left px-4 py-3 rounded-[14px] border flex items-center justify-between gap-3 cursor-pointer transition-all motion-card-lift"
            style={{
              background: hasMediaAndScenes ? "var(--surface-raised)" : "#FDF6EC",
              boxShadow: "var(--neu-raised-sm)",
              borderColor: hasMediaAndScenes
                ? "rgba(255, 255, 255, 0.85)"
                : "rgba(180, 83, 9, 0.28)",
            }}
          >
            <div className="min-w-0 space-y-0.5">
              <span
                className="text-xs font-semibold block"
                style={{ color: "var(--ink-faint)" }}
              >
                {eCopy.preflightMedia}
              </span>
              <span
                className="text-sm font-semibold block truncate"
                style={{
                  color: hasMediaAndScenes ? "var(--ink-primary)" : "var(--accent-hover)",
                }}
              >
                {hasMediaAndScenes
                  ? `${project.scenes.length} · ${project.assets.length} ${isId ? "klip" : "clips"}`
                  : `${copy.media.addFilesBtn} →`}
              </span>
            </div>
            <span
              className={
                hasMediaAndScenes
                  ? "neu-led neu-led--sm neu-led--ready shrink-0"
                  : "neu-led neu-led--sm neu-led--caution shrink-0"
              }
              aria-hidden="true"
            />
          </button>

          {/* 2. Voiceover */}
          <button
            type="button"
            onClick={() => setMode("audio")}
            className="text-left px-4 py-3 rounded-[14px] border flex items-center justify-between gap-3 cursor-pointer transition-all motion-card-lift"
            style={{
              background: voiceSynced ? "var(--surface-raised)" : "#FDF6EC",
              boxShadow: "var(--neu-raised-sm)",
              borderColor: voiceSynced
                ? "rgba(255, 255, 255, 0.85)"
                : "rgba(180, 83, 9, 0.28)",
            }}
          >
            <div className="min-w-0 space-y-0.5">
              <span
                className="text-xs font-semibold block"
                style={{ color: "var(--ink-faint)" }}
              >
                {eCopy.preflightVoice}
              </span>
              <span
                className="text-sm font-semibold block truncate"
                style={{
                  color: voiceSynced ? "var(--ink-primary)" : "var(--accent-hover)",
                }}
              >
                {voiceSynced
                  ? eCopy.preflightSynced
                  : voiceStale
                    ? `${eCopy.preflightRefresh} →`
                    : `${eCopy.preflightSetup} →`}
              </span>
            </div>
            <span
              className={
                voiceSynced
                  ? "neu-led neu-led--sm neu-led--ready shrink-0"
                  : "neu-led neu-led--sm neu-led--caution shrink-0"
              }
              aria-hidden="true"
            />
          </button>

          {/* 3. WhatsApp CTA */}
          <button
            type="button"
            onClick={() => setDrawer("brand-kit")}
            className="text-left px-4 py-3 rounded-[14px] border flex items-center justify-between gap-3 cursor-pointer transition-all motion-card-lift"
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
                  color: whatsappDisplay ? "var(--ink-primary)" : "var(--accent-hover)",
                }}
              >
                {whatsappDisplay || `${eCopy.preflightMissingWa} →`}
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

        {/* Video Format & Export Quality Selectors */}
        <div
          className="grid grid-cols-1 md:grid-cols-2 gap-5 pb-6 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {/* Aspect Ratio */}
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="space-y-1">
              <span className="neu-label block">{eCopy.aspectFormatLabel}</span>
              <span
                className="font-mono-tabular text-xs font-semibold block"
                style={{ color: "var(--ink-secondary)" }}
              >
                {activeAspectRatio} · {resolutionLabel} · 30 fps
              </span>
            </div>
            <div
              ref={aspectTrackRef}
              className="neu-track neu-track--sliding flex-nowrap self-start max-w-full"
              data-indicator-ready={aspectIndicator.ready}
              role="group"
              aria-label={eCopy.aspectFormatLabel}
            >
              <span
                className="neu-track-indicator"
                style={aspectIndicator.style}
                aria-hidden="true"
              />
              {ASPECT_RATIO_OPTIONS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className="neu-track-item font-mono-tabular text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5"
                  aria-pressed={activeAspectRatio === ratio}
                  onClick={() => setAspectRatio(ratio)}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          {/* Export Quality (1080p | Fast 720p) */}
          <div className="flex flex-col gap-2.5 min-w-0 md:items-end">
            <div className="space-y-1 md:text-right">
              <span className="neu-label block">{eCopy.qualityLabel}</span>
              <span
                className="font-mono-tabular text-xs font-semibold block"
                style={{ color: "var(--ink-secondary)" }}
              >
                {exportQuality === "720p" ? eCopy.quality720 : eCopy.quality1080} · {resolutionLabel}
              </span>
            </div>
            <div
              ref={qualityTrackRef}
              className="neu-track neu-track--sliding flex-nowrap self-start md:self-end max-w-full"
              data-indicator-ready={qualityIndicator.ready}
              role="group"
              aria-label={eCopy.qualityLabel}
            >
              <span
                className="neu-track-indicator"
                style={qualityIndicator.style}
                aria-hidden="true"
              />
              {REEL_EXPORT_QUALITIES.map((quality) => {
                const qualityDims = resolveReelExportDimensions(activeAspectRatio, quality);
                const label = quality === "720p" ? eCopy.quality720 : eCopy.quality1080;
                return (
                  <button
                    key={quality}
                    type="button"
                    className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3 sm:px-3.5 py-1.5"
                    aria-pressed={exportQuality === quality}
                    title={`${qualityDims.width}×${qualityDims.height}`}
                    onClick={() => setExportQuality(quality)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <p
              className="text-xs m-0 leading-snug md:text-right"
              style={{
                color:
                  exportQuality === "720p"
                    ? "var(--accent-primary)"
                    : "var(--ink-faint)",
              }}
            >
              {exportQuality === "720p" ? eCopy.quality720Hint : eCopy.quality1080Hint}
            </p>
          </div>
        </div>

        {/* Clean 4-Metric Summary Strip */}
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="space-y-1">
            <span className="text-sm block" style={{ color: "var(--ink-faint)" }}>
              {isId ? "Resolusi" : "Video size"}
            </span>
            <span className="font-mono-tabular text-base font-semibold">{resolutionLabel}</span>
          </div>
          <div className="space-y-1">
            <span className="text-sm block" style={{ color: "var(--ink-faint)" }}>
              Frame rate
            </span>
            <span className="font-mono-tabular text-base font-semibold">30 fps</span>
          </div>
          <div className="space-y-1">
            <span className="text-sm block" style={{ color: "var(--ink-faint)" }}>
              {isId ? "Durasi" : "Length"}
            </span>
            <span className="font-mono-tabular text-base font-semibold">
              {formatTimecode(totalDurationMs)}
            </span>
          </div>
          <div className="space-y-1">
            <span className="text-sm block" style={{ color: "var(--ink-faint)" }}>
              {copy.modes.scenes}
            </span>
            <span className="text-base font-semibold">
              {project.scenes.length}
            </span>
          </div>
        </div>

        {/* Deliverable Selection */}
        <div className="space-y-3">
          <span className="neu-label block">{eCopy.includeLabel}</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(
              [
                {
                  id: "master",
                title: eCopy.deliverables.master.title,
                desc: eCopy.deliverables.master.desc,
                checked: includeMaster,
                toggle: () => setIncludeMaster((v) => !v),
              },
              {
                id: "hooks",
                title: eCopy.deliverables.hooks.title,
                desc: eCopy.deliverables.hooks.desc,
                checked: includeAbHooks,
                toggle: () => setIncludeAbHooks((v) => !v),
              },
              {
                id: "clean",
                title: eCopy.deliverables.clean.title,
                desc: eCopy.deliverables.clean.desc,
                checked: includeCleanNoText,
                toggle: () => setIncludeCleanNoText((v) => !v),
              },
              {
                id: "cover",
                title: eCopy.deliverables.cover.title,
                desc: eCopy.deliverables.cover.desc,
                checked: includeCoverPoster,
                toggle: () => setIncludeCoverPoster((v) => !v),
              },
              {
                id: "caption",
                title: eCopy.deliverables.caption.title,
                desc: eCopy.deliverables.caption.desc,
                checked: includeSocialCaptionTxt,
                toggle: () => setIncludeSocialCaptionTxt((v) => !v),
              },
              {
                id: "srt",
                title: eCopy.subtitlesSrtLabel,
                desc: eCopy.subtitlesSrtDesc,
                checked: includeSubtitlesSrt,
                toggle: () => setIncludeSubtitlesSrt((v) => !v),
              },
            ] as Array<{
              id: string;
              title: string;
              desc: string;
              checked: boolean;
              toggle: () => void;
            }>).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.checked}
                onClick={item.toggle}
                className="text-left p-4 rounded-[16px] border flex items-start gap-3 cursor-pointer transition-all motion-card-lift"
                style={{
                  background: item.checked ? "var(--accent-soft)" : "var(--surface-raised)",
                  boxShadow: item.checked ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                  borderColor: item.checked
                    ? "rgba(217, 78, 40, 0.38)"
                    : "rgba(255, 255, 255, 0.85)",
                }}
              >
                <span
                  className={
                    item.checked ? "neu-led neu-led--ready mt-2" : "neu-led mt-2"
                  }
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <span
                    className="text-base font-semibold block"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {item.title}
                  </span>
                  <span
                    className="text-sm block leading-relaxed"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {item.desc}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Export Button + Progress */}
        <div className="space-y-4 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={
                isExporting ||
                (!includeMaster &&
                  !(includeAbHooks && project.hookVariants.length > 0) &&
                  !includeCleanNoText &&
                  !includeCoverPoster &&
                  !includeSocialCaptionTxt &&
                  !includeSubtitlesSrt)
              }
              onClick={handleExport}
              className="neu-keycap-primary flex-1 sm:flex-none"
            >
              {isExporting ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Film size={17} strokeWidth={2} />
              )}
              <span>
                {isExporting ? `${eCopy.exportingBtn} (${progressPct}%)` : eCopy.exportBtn}
              </span>
            </button>

            {isExporting && (
              <button
                type="button"
                className="neu-keycap"
                onClick={cancelExport}
                style={{ color: "var(--led-danger)" }}
              >
                <XCircle size={16} />
                <span>{eCopy.cancelBtn}</span>
              </button>
            )}
          </div>

          {exportProgress && (
            <div className="space-y-2" aria-live="polite">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                  {exportProgress.message}
                </span>
                <span className="font-mono-tabular font-semibold">{progressPct}%</span>
              </div>
              <div
                className="h-3 rounded-full overflow-hidden"
                style={{ background: "var(--surface-recessed)", boxShadow: "var(--neu-inset)" }}
              >
                <div
                  className={`h-full rounded-full transition-all${
                    isExporting &&
                    exportProgress.stage !== "failed" &&
                    exportProgress.stage !== "completed"
                      ? " motion-progress-shimmer"
                      : ""
                  }`}
                  style={{
                    width: `${progressPct}%`,
                    background:
                      exportProgress.stage === "failed"
                        ? "var(--led-danger)"
                        : exportProgress.stage === "completed"
                          ? "var(--led-ready)"
                          : "var(--accent-primary)",
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Rendered Downloads Panel */}
      {lastExportBundle && lastExportBundle.files.length > 0 && (
        <div className="neu-raised p-4 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="neu-led neu-led--ready shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="font-display text-xl font-semibold m-0">
                  {eCopy.readyToDownload} ({lastExportBundle.files.length})
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canShareAll && (
                <button
                  type="button"
                  className="neu-keycap min-h-[44px] sm:min-h-[36px]"
                  title={eCopy.shareFileTooltip}
                  onClick={() =>
                    void shareExportFiles(lastExportBundle.files, {
                      title: shareTitle,
                      text: shareText,
                    })
                  }
                >
                  <Share2 size={15} />
                  <span>{eCopy.shareAllBtn}</span>
                </button>
              )}
              <button
                type="button"
                className="neu-keycap min-h-[44px] sm:min-h-[36px]"
                onClick={downloadAllExportFiles}
              >
                <Download size={15} />
                <span>{eCopy.downloadAllBtn}</span>
              </button>
              <button
                type="button"
                className="neu-keycap-primary min-h-[44px] sm:min-h-[36px]"
                onClick={() => void downloadAllExportZip()}
              >
                <Package size={16} />
                <span>{eCopy.downloadZipBtn}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {lastExportBundle.files.map((file, idx) => (
              <div
                key={file.fileName}
                className="neu-raised-sm motion-item-enter p-4 flex flex-wrap items-center justify-between gap-3"
                style={{
                  borderRadius: "var(--radius-md)",
                  animationDelay: `${Math.min(idx, 10) * 35}ms`,
                }}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {file.variant === "srt" ? (
                    <Subtitles size={18} className="shrink-0" style={{ color: "var(--accent-primary)" }} />
                  ) : file.variant === "caption" || file.variant === "carousel-pdf" ? (
                    <FileText size={18} className="shrink-0" style={{ color: "var(--accent-primary)" }} />
                  ) : file.variant === "carousel-4x5" || file.variant === "carousel-9x16" ? (
                    <Images size={18} className="shrink-0" style={{ color: "var(--accent-primary)" }} />
                  ) : file.variant === "cover" ? (
                    <ImageIcon size={18} className="shrink-0" style={{ color: "var(--accent-primary)" }} />
                  ) : (
                    <Film size={18} className="shrink-0" style={{ color: "var(--accent-primary)" }} />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate m-0">{file.fileName}</p>
                    <p
                      className="font-mono-tabular text-xs m-0"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {formatFileSize(file.byteLength)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {shareableFileNames.has(file.fileName) && (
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
                      <Share2 size={15} />
                      <span>{eCopy.shareBtn}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="neu-keycap min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                    onClick={() => downloadExportFile(file)}
                  >
                    <Download size={15} />
                    <span>{eCopy.saveBtn}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Social Caption & Hashtags Card */}
      <div className="neu-raised p-4 sm:p-7 space-y-5">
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
            <span>{copiedCaption ? eCopy.copiedBtn : eCopy.copyCaptionBtn}</span>
          </button>
        </div>

        <div className="neu-field">
          <label htmlFor="export-social-caption" className="neu-label">
            {eCopy.captionTextLabel}
          </label>
          <textarea
            id="export-social-caption"
            rows={4}
            className="neu-input resize-y"
            value={project.socialCaptionText}
            onChange={(e) => updateSocialCaption(e.target.value)}
          />
        </div>

        <div className="neu-field">
          <label htmlFor="export-hashtags" className="neu-label">
            {eCopy.hashtagsLabel}
          </label>
          <input
            id="export-hashtags"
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

      {/* Cross-Studio Card: Jump to Carousel & PDF Studio */}
      <div className="neu-raised p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <span
            className="neu-raised-sm flex items-center justify-center shrink-0"
            style={{ width: 42, height: 42, borderRadius: "var(--radius-md)" }}
            aria-hidden="true"
          >
            <Images size={20} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
          </span>
          <div className="space-y-1 min-w-0">
            <h2
              className="font-display text-lg font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {copy.home.carouselCardTitle}
            </h2>
            <p className="text-sm m-0 leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
              {copy.home.carouselCardDesc}
            </p>
          </div>
        </div>

        <button
          type="button"
          className="neu-keycap shrink-0"
          onClick={() => void duplicateProjectAsKind(project.id, "carousel")}
        >
          <Images size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
          <span>{copy.workspaces.createMatchingCarouselBtn}</span>
        </button>
      </div>
    </section>
  );
}
