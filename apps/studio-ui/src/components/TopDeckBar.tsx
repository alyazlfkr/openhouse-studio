import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  FileImage,
  Film,
  Images,
  KeyRound,
  Lock,
  Palette,
  Redo2,
  Smartphone,
  Undo2,
  WifiOff,
} from "lucide-react";
import { getUiCopy } from "../lib/i18n.ts";
import {
  resolveCarouselStepAvailability,
  resolveFlyerStepAvailability,
  resolveReelStepAvailability,
  useSlidingTrackIndicator,
} from "../lib/motion.ts";
import { usePwaStatus } from "../lib/pwa.ts";
import {
  CAROUSEL_STEPS,
  FLYER_STEPS,
  STUDIO_MODES,
  useStudioStore,
  type CarouselStep,
  type FlyerStep,
  type StudioMode,
} from "../store/studio-store.ts";
import { PwaInstallGuideModal } from "./PwaInstallGuideModal.tsx";

export function OpenHouseEmblem({
  size = 30,
  rounded = "var(--radius-pill)",
  svgSize,
}: {
  size?: number;
  rounded?: string;
  svgSize?: number;
}) {
  const iconSize = svgSize ?? Math.round(size * 0.87);
  return (
    <span
      className="neu-raised-sm flex items-center justify-center shrink-0 overflow-hidden"
      style={{
        width: size,
        height: size,
        borderRadius: rounded,
        background: "#C4411D",
        boxShadow:
          "inset 0 1px 1px rgba(255, 255, 255, 0.28), inset 0 -1px 2px rgba(24, 24, 27, 0.22), 0 1px 3px rgba(196, 65, 29, 0.28)",
      }}
      aria-hidden="true"
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 64 64" fill="none">
        <path d="M32 13L14 27V51H50V27L32 13Z" fill="#FAF8F4" />
        <path d="M23.5 51V34.5A8.5 8.5 0 0 1 40.5 34.5V51H23.5Z" fill="#18181B" />
        <path
          d="M31.8 34.2L37.3 30.6A6.6 6.6 0 0 1 38.5 34.5V49.3L31.8 46.6V34.2Z"
          fill="#FAF8F4"
        />
      </svg>
    </span>
  );
}

function formatNumberedStep(num: string, label: string): string {
  return /^\d{2}\s/.test(label) ? label : `${num} ${label}`;
}

export function TopDeckBar() {
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const activeMode = useStudioStore((s) => s.activeMode);
  const activeCarouselStep = useStudioStore((s) => s.activeCarouselStep);
  const activeFlyerStep = useStudioStore((s) => s.activeFlyerStep);
  const activeDrawer = useStudioStore((s) => s.activeDrawer);
  const project = useStudioStore((s) => s.activeProject);
  const saveState = useStudioStore((s) => s.saveState);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const apiKeyConfigured = useStudioStore((s) => s.apiKeyConfigured);
  const byok = useStudioStore((s) => s.byok);
  const lastExportSummary = useStudioStore((s) => s.lastExportSummary);
  const lastCarouselFiles = useStudioStore((s) => s.lastCarouselFiles);
  const lastFlyerFiles = useStudioStore((s) => s.lastFlyerFiles);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);
  const setWorkspace = useStudioStore((s) => s.setWorkspace);
  const setMode = useStudioStore((s) => s.setMode);
  const setCarouselStep = useStudioStore((s) => s.setCarouselStep);
  const setFlyerStep = useStudioStore((s) => s.setFlyerStep);
  const setDrawer = useStudioStore((s) => s.setDrawer);
  const showToast = useStudioStore((s) => s.showToast);
  const switchStudioLanguage = useStudioStore((s) => s.switchStudioLanguage);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);

  const { canInstall, isInstalled, isIosSafari, isOnline, promptInstall } = usePwaStatus();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const headerRef = useRef<HTMLElement | null>(null);
  const reelTrackRef = useRef<HTMLDivElement | null>(null);
  const carouselTrackRef = useRef<HTMLDivElement | null>(null);
  const flyerTrackRef = useRef<HTMLDivElement | null>(null);
  const langTrackRef = useRef<HTMLDivElement | null>(null);

  const reelIndicator = useSlidingTrackIndicator(
    reelTrackRef,
    `${activeWorkspace}:${activeMode}:${uiLanguage}`,
  );
  const carouselIndicator = useSlidingTrackIndicator(
    carouselTrackRef,
    `${activeWorkspace}:${activeCarouselStep}:${uiLanguage}`,
  );
  const flyerIndicator = useSlidingTrackIndicator(
    flyerTrackRef,
    `${activeWorkspace}:${activeFlyerStep}:${uiLanguage}`,
  );
  const langIndicator = useSlidingTrackIndicator(langTrackRef, uiLanguage);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof document === "undefined") {
      return;
    }

    const sync = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      if (height > 0) {
        document.documentElement.style.setProperty("--topbar-height", `${height}px`);
      }
    };

    sync();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(sync);
      observer.observe(el);
    }

    window.addEventListener("resize", sync);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", sync);
      document.documentElement.style.removeProperty("--topbar-height");
    };
  }, [activeWorkspace, uiLanguage]);

  // Sync subtle horizontal edge fade indicators when the active step track overflows on narrow screens
  useEffect(() => {
    const track =
      activeWorkspace === "reel"
        ? reelTrackRef.current
        : activeWorkspace === "carousel"
          ? carouselTrackRef.current
          : activeWorkspace === "flyer"
            ? flyerTrackRef.current
            : null;
    if (!track) return;

    const updateFade = () => {
      const overflowing = track.scrollWidth > track.clientWidth + 2;
      const fadeLeft = overflowing && track.scrollLeft > 4;
      const fadeRight =
        overflowing && track.scrollLeft + track.clientWidth < track.scrollWidth - 4;
      track.setAttribute("data-fade-left", fadeLeft ? "true" : "false");
      track.setAttribute("data-fade-right", fadeRight ? "true" : "false");
    };

    updateFade();
    track.addEventListener("scroll", updateFade, { passive: true });
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateFade);
      observer.observe(track);
    }
    window.addEventListener("resize", updateFade);
    return () => {
      track.removeEventListener("scroll", updateFade);
      observer?.disconnect();
      window.removeEventListener("resize", updateFade);
    };
  }, [activeWorkspace, uiLanguage]);

  // Smoothly center the newly active step tab when horizontally scrollable on mobile
  useEffect(() => {
    const track =
      activeWorkspace === "reel"
        ? reelTrackRef.current
        : activeWorkspace === "carousel"
          ? carouselTrackRef.current
          : activeWorkspace === "flyer"
            ? flyerTrackRef.current
            : null;
    if (!track || track.scrollWidth <= track.clientWidth + 2) return;
    const activeTab = track.querySelector<HTMLElement>('[aria-selected="true"]');
    if (activeTab && typeof activeTab.scrollIntoView === "function") {
      activeTab.scrollIntoView({
        inline: "center",
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [activeWorkspace, activeMode, activeCarouselStep, activeFlyerStep, uiLanguage]);

  const isId = uiLanguage === "id";
  const showInstallAction = !isInstalled && (canInstall || isIosSafari);
  const installLabel = isId ? "Instal Aplikasi" : "Install App";
  const offlineTooltip = isId
    ? "Editor lokal tetap aktif. Fitur AI butuh internet."
    : "Local editor stays available. AI requires internet.";

  const handleInstallClick = async () => {
    if (canInstall) {
      const outcome = await promptInstall();
      if (outcome === "accepted") {
        showToast(
          "success",
          isId
            ? "OpenHouse Studio berhasil diinstal ke perangkat."
            : "OpenHouse Studio installed to your device.",
        );
      }
      return;
    }
    if (isIosSafari) {
      setIosGuideOpen(true);
    }
  };

  const copy = getUiCopy(uiLanguage);

  const connectedKeyCount = [
    byok.geminiApiKey,
    byok.openaiApiKey,
    byok.anthropicApiKey,
    byok.elevenlabsApiKey,
    byok.openrouterApiKey,
  ].filter((k) => Boolean(k?.trim())).length;
  const hasAnyAiKey = connectedKeyCount > 0 || apiKeyConfigured;

  const saveLabel =
    saveState === "saving" || saveState === "unsaved"
      ? copy.topBar.saving
      : saveState === "error"
        ? copy.topBar.saveError
        : copy.topBar.saved;
  const saveLedClass =
    saveState === "saving" || saveState === "unsaved"
      ? "neu-led neu-led--sm neu-led--caution"
      : saveState === "error"
        ? "neu-led neu-led--sm neu-led--danger"
        : "neu-led neu-led--sm neu-led--ready";

  const reelAvailability = resolveReelStepAvailability(
    project,
    Boolean(lastExportSummary?.verified),
    uiLanguage,
  );
  const carouselAvailability = resolveCarouselStepAvailability(
    project,
    lastCarouselFiles.length > 0,
    uiLanguage,
  );
  const flyerAvailability = resolveFlyerStepAvailability(
    project,
    lastFlyerFiles.length > 0,
    uiLanguage,
  );

  const reelModeMeta: Array<{
    id: StudioMode;
    label: string;
    shortcut: string;
    caution: boolean;
  }> = [
    {
      id: "media",
      label: formatNumberedStep("01", copy.modes.media),
      shortcut: "Alt+1",
      caution: !reelAvailability.media.completed,
    },
    {
      id: "concept",
      label: formatNumberedStep("02", copy.modes.concept),
      shortcut: "Alt+2",
      caution: false,
    },
    {
      id: "scenes",
      label: formatNumberedStep("03", copy.modes.scenes),
      shortcut: "Alt+3",
      caution: false,
    },
    {
      id: "audio",
      label: formatNumberedStep("04", copy.modes.audio),
      shortcut: "Alt+4",
      caution: Boolean(project.voiceResult && project.invalidationState.voiceStale),
    },
    {
      id: "export",
      label: formatNumberedStep("05", copy.modes.export),
      shortcut: "Alt+5",
      caution: false,
    },
  ];

  const carouselStepMeta: Array<{
    id: CarouselStep;
    label: string;
    shortcut: string;
    caution: boolean;
  }> = [
    {
      id: "intake",
      label: copy.carouselSteps.intake,
      shortcut: "Alt+1",
      caution: !carouselAvailability.intake.completed,
    },
    {
      id: "design",
      label: copy.carouselSteps.design,
      shortcut: "Alt+2",
      caution: false,
    },
    {
      id: "export",
      label: copy.carouselSteps.export,
      shortcut: "Alt+3",
      caution: false,
    },
  ];

  const flyerStepMeta: Array<{
    id: FlyerStep;
    label: string;
    shortcut: string;
    caution: boolean;
  }> = [
    {
      id: "intake",
      label: copy.flyerSteps.intake,
      shortcut: "Alt+1",
      caution: !flyerAvailability.intake.completed,
    },
    {
      id: "design",
      label: copy.flyerSteps.design,
      shortcut: "Alt+2",
      caution: false,
    },
    {
      id: "export",
      label: copy.flyerSteps.export,
      shortcut: "Alt+3",
      caution: false,
    },
  ];

  const stepCountAttr =
    activeWorkspace === "reel" ? "5" : activeWorkspace === "home" ? "0" : "3";
  const projectDisplayName = project.name || "Untitled Property";

  return (
    <>
    <header
      ref={headerRef}
      className="top-deck-bar"
      data-steps={stepCountAttr}
      role="banner"
    >
      {/* Left: Tactile Home + Project Pill + (when in studio) Reel/Carousel Switcher + Undo/Redo + Saved LED */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        <button
          type="button"
          className="neu-keycap top-deck-home-btn shrink-0"
          data-active={activeWorkspace === "home"}
          aria-current={activeWorkspace === "home" ? "page" : undefined}
          aria-label={copy.workspaces.home}
          onClick={() => setWorkspace("home")}
          title={`${copy.brandName} · ${copy.workspaces.home}`}
        >
          <OpenHouseEmblem />
          <span className="hidden sm:inline text-sm font-semibold">{copy.workspaces.home}</span>
        </button>

        <button
          type="button"
          className="neu-keycap top-deck-project-btn min-w-0 max-w-full sm:max-w-[200px] lg:max-w-[240px] xl:max-w-[280px] 2xl:max-w-[340px]"
          aria-haspopup="dialog"
          aria-expanded={activeDrawer === "projects"}
          onClick={() => setDrawer("projects")}
          title={projectDisplayName}
        >
          <span className="truncate text-sm font-semibold">
            {projectDisplayName}
          </span>
          <ChevronDown size={15} strokeWidth={1.8} className="shrink-0" />
        </button>

        {activeWorkspace !== "home" && (
          <>
            <span
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 border"
              style={{
                background: "var(--accent-soft)",
                color: "var(--accent-ink-on-soft)",
                borderColor: "rgba(217, 78, 40, 0.24)",
              }}
              title={
                activeWorkspace === "carousel"
                  ? copy.workspaces.carouselStudio
                  : activeWorkspace === "flyer"
                    ? copy.workspaces.flyerStudio
                    : copy.workspaces.reelStudio
              }
            >
              {activeWorkspace === "carousel" ? (
                <>
                  <Images size={13} strokeWidth={2} aria-hidden="true" />
                  <span>{copy.workspaces.carouselStudio}</span>
                </>
              ) : activeWorkspace === "flyer" ? (
                <>
                  <FileImage size={13} strokeWidth={2} aria-hidden="true" />
                  <span>{copy.workspaces.flyerStudio}</span>
                </>
              ) : (
                <>
                  <Film size={13} strokeWidth={2} aria-hidden="true" />
                  <span>{copy.workspaces.reelStudio}</span>
                </>
              )}
            </span>

            <div
              className="hidden sm:inline-flex items-center gap-1 shrink-0"
              role="group"
              aria-label="History"
            >
              <button
                type="button"
                className="neu-keycap shrink-0"
                style={{
                  minHeight: 36,
                  padding: "6px 8px",
                }}
                disabled={!canUndo}
                onClick={undo}
                title={copy.topBar.undoTooltip}
                aria-label={copy.topBar.undoTooltip}
              >
                <Undo2 size={15} strokeWidth={2} />
              </button>
              <button
                type="button"
                className="neu-keycap shrink-0"
                style={{
                  minHeight: 36,
                  padding: "6px 8px",
                }}
                disabled={!canRedo}
                onClick={redo}
                title={copy.topBar.redoTooltip}
                aria-label={copy.topBar.redoTooltip}
              >
                <Redo2 size={15} strokeWidth={2} />
              </button>
            </div>

            <span
              role="status"
              aria-live="polite"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium shrink-0 px-2 py-1 rounded-full"
              style={{ color: "var(--ink-secondary)" }}
              title={saveLabel}
            >
              <span className={saveLedClass} aria-hidden="true" />
              <span className="hidden xl:inline">{saveLabel}</span>
            </span>
          </>
        )}
      </div>

      {/* Center: Calm Empty on Home, 5-Step Reel Track, 3-Step Carousel Track, or 3-Step Flyer Track */}
      {activeWorkspace === "home" ? (
        <div className="hidden min-[1281px]:block" aria-hidden="true" />
      ) : activeWorkspace === "reel" ? (
        <nav className="top-deck-bar__modes flex" aria-label="Reel studio steps">
          <div
            ref={reelTrackRef}
            className="neu-track neu-track--sliding oh-scroll-track"
            data-indicator-ready={reelIndicator.ready}
            role="tablist"
            aria-label="Video creation steps"
          >
            <span
              className="neu-track-indicator"
              style={reelIndicator.style}
              aria-hidden="true"
            />
            {reelModeMeta.map((item, idx) => {
              const isSelected = activeMode === item.id;
              const avail = reelAvailability[item.id];
              const isLocked = !avail.unlocked && !isSelected;
              const ledClass = avail.completed
                ? "neu-led neu-led--sm neu-led--ready"
                : item.caution
                  ? "neu-led neu-led--sm neu-led--caution"
                  : "neu-led neu-led--sm";

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`mode-tab-${item.id}`}
                  aria-selected={isSelected}
                  aria-disabled={isLocked ? "true" : undefined}
                  aria-controls={`mode-panel-${item.id}`}
                  title={isLocked && avail.lockReason ? avail.lockReason : `${item.label} (${item.shortcut})`}
                  className={isLocked ? "neu-track-item neu-step-locked" : "neu-track-item"}
                  onClick={() => {
                    if (isLocked) {
                      if (avail.lockReason) {
                        showToast("info", avail.lockReason);
                      }
                      return;
                    }
                    setMode(STUDIO_MODES[idx]);
                  }}
                >
                  <span>{item.label}</span>
                  {isLocked ? (
                    <Lock size={12} strokeWidth={2.1} className="shrink-0" aria-hidden="true" />
                  ) : (
                    <span className={ledClass} aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      ) : activeWorkspace === "carousel" ? (
        <nav
          className="top-deck-bar__modes flex"
          aria-label="Carousel studio steps"
        >
          <div
            ref={carouselTrackRef}
            className="neu-track neu-track--sliding oh-scroll-track"
            data-indicator-ready={carouselIndicator.ready}
            role="tablist"
            aria-label="Carousel creation steps"
          >
            <span
              className="neu-track-indicator"
              style={carouselIndicator.style}
              aria-hidden="true"
            />
            {carouselStepMeta.map((item, idx) => {
              const isSelected = activeCarouselStep === item.id;
              const avail = carouselAvailability[item.id];
              const isLocked = !avail.unlocked && !isSelected;
              const ledClass = avail.completed
                ? "neu-led neu-led--sm neu-led--ready"
                : item.caution
                  ? "neu-led neu-led--sm neu-led--caution"
                  : "neu-led neu-led--sm";

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`carousel-tab-${item.id}`}
                  aria-selected={isSelected}
                  aria-disabled={isLocked ? "true" : undefined}
                  aria-controls={`carousel-panel-${item.id}`}
                  title={isLocked && avail.lockReason ? avail.lockReason : `${item.label} (${item.shortcut})`}
                  className={isLocked ? "neu-track-item neu-step-locked" : "neu-track-item"}
                  onClick={() => {
                    if (isLocked) {
                      if (avail.lockReason) {
                        showToast("info", avail.lockReason);
                      }
                      return;
                    }
                    setCarouselStep(CAROUSEL_STEPS[idx]);
                  }}
                >
                  <span>{item.label}</span>
                  {isLocked ? (
                    <Lock size={12} strokeWidth={2.1} className="shrink-0" aria-hidden="true" />
                  ) : (
                    <span className={ledClass} aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      ) : (
        <nav
          className="top-deck-bar__modes flex"
          aria-label="Flyer studio steps"
        >
          <div
            ref={flyerTrackRef}
            className="neu-track neu-track--sliding oh-scroll-track"
            data-indicator-ready={flyerIndicator.ready}
            role="tablist"
            aria-label="Flyer creation steps"
          >
            <span
              className="neu-track-indicator"
              style={flyerIndicator.style}
              aria-hidden="true"
            />
            {flyerStepMeta.map((item, idx) => {
              const isSelected = activeFlyerStep === item.id;
              const avail = flyerAvailability[item.id];
              const isLocked = !avail.unlocked && !isSelected;
              const ledClass = avail.completed
                ? "neu-led neu-led--sm neu-led--ready"
                : item.caution
                  ? "neu-led neu-led--sm neu-led--caution"
                  : "neu-led neu-led--sm";

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`flyer-tab-${item.id}`}
                  aria-selected={isSelected}
                  aria-disabled={isLocked ? "true" : undefined}
                  aria-controls={`flyer-panel-${item.id}`}
                  title={isLocked && avail.lockReason ? avail.lockReason : `${item.label} (${item.shortcut})`}
                  className={isLocked ? "neu-track-item neu-step-locked" : "neu-track-item"}
                  onClick={() => {
                    if (isLocked) {
                      if (avail.lockReason) {
                        showToast("info", avail.lockReason);
                      }
                      return;
                    }
                    setFlyerStep(FLYER_STEPS[idx]);
                  }}
                >
                  <span>{item.label}</span>
                  {isLocked ? (
                    <Lock size={12} strokeWidth={2.1} className="shrink-0" aria-hidden="true" />
                  ) : (
                    <span className={ledClass} aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Right: Offline Pill + Compact Install + Language Switch (ID | EN) + Brand + AI Hub */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {!isOnline && (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold shrink-0 border"
            style={{
              background: "rgba(180, 83, 9, 0.1)",
              color: "var(--led-caution)",
              borderColor: "rgba(180, 83, 9, 0.28)",
            }}
            title={offlineTooltip}
            aria-label={`Offline — ${offlineTooltip}`}
          >
            <WifiOff size={13} strokeWidth={2.1} aria-hidden="true" />
            <span className="sr-only min-[390px]:not-sr-only">Offline</span>
          </span>
        )}

        {showInstallAction && (
          <button
            type="button"
            className="neu-keycap hidden sm:inline-flex shrink-0"
            onClick={() => void handleInstallClick()}
            title={installLabel}
            aria-label={installLabel}
          >
            {canInstall ? (
              <Download size={15} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
            ) : (
              <Smartphone size={15} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
            )}
            {activeWorkspace === "home" && (
              <span className="hidden md:inline">{installLabel}</span>
            )}
          </button>
        )}

        {/* Single compact ID/EN toggle on narrow phones (< 640px) */}
        <button
          type="button"
          className="neu-keycap top-deck-icon-btn top-deck-icon-btn--square inline-flex sm:hidden font-mono-tabular text-xs font-semibold shrink-0"
          onClick={() => switchStudioLanguage(uiLanguage === "id" ? "en" : "id")}
          title={copy.topBar.languageTooltip}
          aria-label={
            isId
              ? "Bahasa: ID. Ketuk untuk ganti ke English (EN)"
              : "Language: EN. Tap to switch to Bahasa Indonesia (ID)"
          }
        >
          {uiLanguage === "id" ? "ID" : "EN"}
        </button>

        {/* Desktop sliding 2-button language track (>= 640px) */}
        <div
          ref={langTrackRef}
          className="neu-track neu-track--sliding hidden sm:inline-flex"
          data-indicator-ready={langIndicator.ready}
          role="group"
          aria-label={copy.topBar.languageTooltip}
          title={copy.topBar.languageTooltip}
        >
          <span
            className="neu-track-indicator"
            style={langIndicator.style}
            aria-hidden="true"
          />
          <button
            type="button"
            className="neu-track-item font-mono-tabular text-xs font-semibold"
            style={{ minHeight: 32, padding: "4px 9px" }}
            aria-pressed={uiLanguage === "id"}
            title={copy.topBar.languageTooltip}
            onClick={() => switchStudioLanguage("id")}
          >
            ID
          </button>
          <button
            type="button"
            className="neu-track-item font-mono-tabular text-xs font-semibold"
            style={{ minHeight: 32, padding: "4px 9px" }}
            aria-pressed={uiLanguage === "en"}
            title={copy.topBar.languageTooltip}
            onClick={() => switchStudioLanguage("en")}
          >
            EN
          </button>
        </div>

        <button
          type="button"
          className="neu-keycap top-deck-icon-btn top-deck-icon-btn--square"
          aria-haspopup="dialog"
          aria-expanded={activeDrawer === "brand-kit"}
          aria-label={copy.topBar.brandKit}
          data-active={activeDrawer === "brand-kit"}
          onClick={() => setDrawer("brand-kit")}
          title={copy.topBar.brandKit}
        >
          <Palette size={16} strokeWidth={1.8} />
          <span className="hidden xl:inline">{copy.topBar.brandKit}</span>
        </button>

        <button
          type="button"
          className="neu-keycap top-deck-icon-btn"
          aria-haspopup="dialog"
          aria-expanded={activeDrawer === "gemini-api"}
          aria-label={
            connectedKeyCount > 0
              ? `${copy.topBar.aiHub} (${connectedKeyCount} ${copy.topBar.aiConnectedCount})`
              : copy.topBar.aiHub
          }
          data-active={activeDrawer === "gemini-api"}
          onClick={() => setDrawer("gemini-api")}
          title={
            connectedKeyCount > 0
              ? `${copy.topBar.aiHub} · ${connectedKeyCount} ${copy.topBar.aiConnectedCount}`
              : copy.topBar.aiHub
          }
        >
          <span
            className={
              hasAnyAiKey ? "neu-led neu-led--ready" : "neu-led neu-led--caution"
            }
            aria-hidden="true"
          />
          <KeyRound size={15} strokeWidth={1.8} />
          <span className="hidden sm:inline">
            {connectedKeyCount > 0
              ? `${copy.topBar.geminiConnected} (${connectedKeyCount})`
              : copy.topBar.aiHub}
          </span>
        </button>
      </div>
    </header>
    <PwaInstallGuideModal
      open={iosGuideOpen}
      onClose={() => setIosGuideOpen(false)}
      uiLanguage={uiLanguage}
    />
    </>
  );
}
