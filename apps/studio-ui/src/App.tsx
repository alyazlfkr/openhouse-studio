import { useEffect, useRef } from "react";
import { Loader2, X } from "lucide-react";
import { AudioConsole } from "./components/AudioConsole.tsx";
import { BrandKitDrawer } from "./components/BrandKitDrawer.tsx";
import { CarouselConsole } from "./components/CarouselConsole.tsx";
import { CinemaStage } from "./components/CinemaStage.tsx";
import { ConceptConsole } from "./components/ConceptConsole.tsx";
import { ExportConsole } from "./components/ExportConsole.tsx";
import { FlyerConsole } from "./components/FlyerConsole.tsx";
import { GeminiApiDrawer } from "./components/GeminiApiDrawer.tsx";
import { HomeLaunchpad } from "./components/HomeLaunchpad.tsx";
import { MediaConsole } from "./components/MediaConsole.tsx";
import { ProjectsDrawer } from "./components/ProjectsDrawer.tsx";
import { ScenesConsole } from "./components/ScenesConsole.tsx";
import { TopDeckBar } from "./components/TopDeckBar.tsx";
import {
  resolveCarouselStepAvailability,
  resolveFlyerStepAvailability,
  resolveReelStepAvailability,
  useAnimatedMount,
} from "./lib/motion.ts";
import {
  CAROUSEL_STEPS,
  FLYER_STEPS,
  STUDIO_MODES,
  useStudioStore,
  type StudioToast,
} from "./store/studio-store.ts";

export function App() {
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const activeMode = useStudioStore((s) => s.activeMode);
  const activeCarouselStep = useStudioStore((s) => s.activeCarouselStep);
  const activeFlyerStep = useStudioStore((s) => s.activeFlyerStep);
  const activeDrawer = useStudioStore((s) => s.activeDrawer);
  const busyMessage = useStudioStore((s) => s.busyMessage);
  const toast = useStudioStore((s) => s.toast);
  const bootstrap = useStudioStore((s) => s.bootstrap);
  const clearToast = useStudioStore((s) => s.clearToast);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Lock background scroll while a slide-over drawer is open
  useEffect(() => {
    if (!activeDrawer) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [activeDrawer]);

  // Auto-dismiss transient toast notifications (errors persist longer)
  useEffect(() => {
    if (!toast) return;
    const delayMs = toast.kind === "error" ? 9000 : 4200;
    const timer = setTimeout(() => clearToast(), delayMs);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  // Global Keyboard Shortcuts (Ctrl/Cmd+Z, Ctrl+Y / Ctrl/Cmd+Shift+Z, Alt+1..5 Reel, Alt+1..3 Carousel/Flyer, Space Reel, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const state = useStudioStore.getState();

      if (e.key === "Escape" && state.activeDrawer) {
        if (e.defaultPrevented) return;
        e.preventDefault();
        state.setDrawer(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && !e.altKey && !isEditable) {
        const key = e.key.toLowerCase();
        if (key === "z" && !e.shiftKey) {
          e.preventDefault();
          state.undo();
          return;
        }
        if ((key === "y" && !e.shiftKey) || (key === "z" && e.shiftKey)) {
          e.preventDefault();
          state.redo();
          return;
        }
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const num = Number(e.key);
        if (state.activeWorkspace === "reel" && num >= 1 && num <= 5) {
          e.preventDefault();
          const targetMode = STUDIO_MODES[num - 1];
          const avail = resolveReelStepAvailability(
            state.activeProject,
            Boolean(state.lastExportSummary?.verified),
            state.uiLanguage,
          )[targetMode];
          if (targetMode !== state.activeMode && !avail.unlocked) {
            if (avail.lockReason) {
              state.showToast("info", avail.lockReason);
            }
            return;
          }
          state.setModeByIndex(num);
          return;
        }
        if (state.activeWorkspace === "carousel" && num >= 1 && num <= 3) {
          e.preventDefault();
          const targetStep = CAROUSEL_STEPS[num - 1];
          const avail = resolveCarouselStepAvailability(
            state.activeProject,
            state.lastCarouselFiles.length > 0,
            state.uiLanguage,
          )[targetStep];
          if (targetStep !== state.activeCarouselStep && !avail.unlocked) {
            if (avail.lockReason) {
              state.showToast("info", avail.lockReason);
            }
            return;
          }
          state.setCarouselStepByIndex(num);
          return;
        }
        if (state.activeWorkspace === "flyer" && num >= 1 && num <= 3) {
          e.preventDefault();
          const targetStep = FLYER_STEPS[num - 1];
          const avail = resolveFlyerStepAvailability(
            state.activeProject,
            state.lastFlyerFiles.length > 0,
            state.uiLanguage,
          )[targetStep];
          if (targetStep !== state.activeFlyerStep && !avail.unlocked) {
            if (avail.lockReason) {
              state.showToast("info", avail.lockReason);
            }
            return;
          }
          state.setFlyerStepByIndex(num);
          return;
        }
      }

      if (e.code === "Space" && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (isEditable || state.activeWorkspace !== "reel") {
          return;
        }
        e.preventDefault();
        state.togglePlayback();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const currentStepIndex =
    activeWorkspace === "reel"
      ? STUDIO_MODES.indexOf(activeMode)
      : activeWorkspace === "carousel"
        ? CAROUSEL_STEPS.indexOf(activeCarouselStep)
        : activeWorkspace === "flyer"
          ? FLYER_STEPS.indexOf(activeFlyerStep)
          : 0;

  const prevStepRef = useRef<{
    workspace: string;
    index: number;
    dir: "forward" | "backward";
  }>({
    workspace: activeWorkspace,
    index: currentStepIndex,
    dir: "forward",
  });

  if (prevStepRef.current.workspace !== activeWorkspace) {
    prevStepRef.current = {
      workspace: activeWorkspace,
      index: currentStepIndex,
      dir: "forward",
    };
  } else if (prevStepRef.current.index !== currentStepIndex) {
    prevStepRef.current = {
      workspace: activeWorkspace,
      index: currentStepIndex,
      dir: currentStepIndex < prevStepRef.current.index ? "backward" : "forward",
    };
  }

  const stepMotionClass =
    prevStepRef.current.dir === "backward"
      ? "motion-step-backward"
      : "motion-step-forward";

  const toastMount = useAnimatedMount(Boolean(toast), 220);
  const lastToastRef = useRef<StudioToast | null>(toast);
  if (toast) {
    lastToastRef.current = toast;
  }
  const displayToast = toast ?? lastToastRef.current;

  const busyMount = useAnimatedMount(Boolean(busyMessage), 220);
  const lastBusyRef = useRef<string | null>(busyMessage);
  if (busyMessage) {
    lastBusyRef.current = busyMessage;
  }
  const displayBusy = busyMessage ?? lastBusyRef.current;

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "var(--bg-chassis)" }}>
      <TopDeckBar />

      {activeWorkspace === "home" && (
        <div key="workspace-home" className="motion-workspace-enter">
          <HomeLaunchpad />
        </div>
      )}

      {activeWorkspace === "reel" && (
        <main key="workspace-reel" className="studio-deck motion-workspace-enter">
          <div key={`reel-${activeMode}`} className={`min-w-0 ${stepMotionClass}`}>
            {activeMode === "media" && <MediaConsole />}
            {activeMode === "concept" && <ConceptConsole />}
            {activeMode === "scenes" && <ScenesConsole />}
            {activeMode === "audio" && <AudioConsole />}
            {activeMode === "export" && <ExportConsole />}
          </div>

          <CinemaStage />
        </main>
      )}

      {activeWorkspace === "carousel" && (
        <main key="workspace-carousel" className="studio-deck motion-workspace-enter">
          <div
            key={`carousel-${activeCarouselStep}`}
            className={`min-w-0 ${stepMotionClass}`}
          >
            {activeCarouselStep === "intake" ? <MediaConsole /> : <CarouselConsole />}
          </div>

          <CinemaStage />
        </main>
      )}

      {activeWorkspace === "flyer" && (
        <main key="workspace-flyer" className="studio-deck motion-workspace-enter">
          <div key={`flyer-${activeFlyerStep}`} className={`min-w-0 ${stepMotionClass}`}>
            {activeFlyerStep === "intake" ? <MediaConsole /> : <FlyerConsole />}
          </div>

          <CinemaStage />
        </main>
      )}

      {/* Slide-Over Drawers */}
      <ProjectsDrawer />
      <BrandKitDrawer />
      <GeminiApiDrawer />

      {/* Compact Floating Background Activity Status Pill */}
      {busyMount.shouldRender && displayBusy && (
        <div
          role="status"
          aria-live="polite"
          data-phase={busyMount.phase}
          className={`fixed left-4 sm:left-6 z-[55] neu-raised-sm motion-pill-float px-4 py-2.5 rounded-2xl flex items-center gap-2.5 max-w-[min(420px,calc(100vw-32px))] ${
            toast ? "bottom-24 sm:bottom-6" : "bottom-6"
          }`}
        >
          <Loader2
            size={15}
            className="animate-spin shrink-0"
            style={{ color: "var(--accent-primary)" }}
            aria-hidden="true"
          />
          <span
            className="text-xs sm:text-sm font-semibold truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {displayBusy}
          </span>
        </div>
      )}

      {/* Accessible Live Toast Banner */}
      {toastMount.shouldRender && displayToast && (
        <div
          role={displayToast.kind === "error" ? "alert" : "status"}
          aria-live={displayToast.kind === "error" ? "assertive" : "polite"}
          data-phase={toastMount.phase}
          className="fixed bottom-6 left-1/2 z-[60] neu-raised-sm motion-toast rounded-2xl px-5 py-3 flex items-center gap-3 max-w-[min(540px,calc(100vw-24px))]"
        >
          <span
            className={
              displayToast.kind === "success"
                ? "neu-led neu-led--ready"
                : displayToast.kind === "error"
                  ? "neu-led neu-led--danger"
                  : displayToast.kind === "warning"
                    ? "neu-led neu-led--caution"
                    : "neu-led neu-led--accent"
            }
            aria-hidden="true"
          />
          <span
            className="text-sm font-semibold break-words min-w-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {displayToast.message}
          </span>
          <button
            type="button"
            onClick={clearToast}
            className="bg-transparent border-0 p-1 cursor-pointer shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
            style={{ color: "var(--ink-secondary)" }}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
