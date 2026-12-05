import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import type { ProjectState } from "@revs/shared-types";
import type { CarouselStep, FlyerStep, StudioMode } from "../store/studio-store.ts";

export type MotionPhase = "enter" | "open" | "exit";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Manages mount/unmount lifecycle with enter -> open -> exit phases so CSS
 * transitions can animate drawers, modals, backdrops, and toasts cleanly.
 */
export function useAnimatedMount(
  isOpen: boolean,
  exitMs = 220,
): { shouldRender: boolean; phase: MotionPhase } {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [phase, setPhase] = useState<MotionPhase>(isOpen ? "open" : "exit");
  const renderedRef = useRef(isOpen);
  renderedRef.current = shouldRender;

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const canRaf =
      typeof window !== "undefined" && typeof window.requestAnimationFrame === "function";
    let raf1 = 0;
    let raf2 = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    if (isOpen) {
      if (!renderedRef.current) {
        setShouldRender(true);
        setPhase(reduced ? "open" : "enter");
      }
      if (reduced) {
        setPhase("open");
      } else if (canRaf) {
        raf1 = window.requestAnimationFrame(() => {
          raf2 = window.requestAnimationFrame(() => {
            setPhase("open");
          });
        });
      } else {
        timer = setTimeout(() => {
          setPhase("open");
        }, 16);
      }
    } else if (renderedRef.current) {
      setPhase("exit");
      if (reduced || exitMs <= 0) {
        setShouldRender(false);
      } else {
        timer = setTimeout(() => {
          setShouldRender(false);
        }, exitMs);
      }
    }

    return () => {
      if (canRaf) {
        if (raf1) window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
      }
      if (timer !== null) {
        clearTimeout(timer);
      }
    };
  }, [isOpen, exitMs]);

  return { shouldRender, phase };
}

interface IndicatorRect {
  x: number;
  y: number;
  width: number;
  height: number;
  ready: boolean;
  animate: boolean;
}

const INITIAL_RECT: IndicatorRect = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  ready: false,
  animate: false,
};

function findActiveTrackItem(track: HTMLElement): HTMLElement | null {
  const children = track.children;
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    if (!(child instanceof HTMLElement)) continue;
    if (!child.classList.contains("neu-track-item")) continue;
    if (
      child.getAttribute("aria-selected") === "true" ||
      child.getAttribute("aria-pressed") === "true" ||
      child.getAttribute("data-active") === "true"
    ) {
      return child;
    }
  }
  return null;
}

/**
 * Measures the active `.neu-track-item` inside a `.neu-track.neu-track--sliding`
 * container and returns GPU-friendly positioning styles for `.neu-track-indicator`.
 * Uses layout offset coordinates when positioned relative to the track so parent
 * slide/scale transforms (e.g. drawers) and horizontal scroll do not skew placement.
 */
export function useSlidingTrackIndicator(
  trackRef: RefObject<HTMLElement | null>,
  activeKey: string | number | boolean,
): { style: CSSProperties; ready: boolean } {
  const [rect, setRect] = useState<IndicatorRect>(INITIAL_RECT);
  const [trackNode, setTrackNode] = useState<HTMLElement | null>(null);
  const prevTrackElRef = useRef<HTMLElement | null>(null);
  const measuredOnceRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    const current = trackRef.current;
    if (current !== prevTrackElRef.current) {
      prevTrackElRef.current = current;
      setTrackNode(current);
    }
  });

  useIsomorphicLayoutEffect(() => {
    const track = trackNode ?? trackRef.current;
    if (!track) {
      measuredOnceRef.current = false;
      setRect((prev) => (prev.ready ? INITIAL_RECT : prev));
      return;
    }

    let rafId = 0;

    const measure = () => {
      const container = trackRef.current;
      if (!container) return;
      const activeEl = findActiveTrackItem(container);
      if (!activeEl) {
        setRect((prev) => (prev.ready ? INITIAL_RECT : prev));
        return;
      }

      let x = 0;
      let y = 0;
      let width = 0;
      let height = 0;

      if (activeEl.offsetParent === container) {
        x = activeEl.offsetLeft;
        y = activeEl.offsetTop;
        width = activeEl.offsetWidth;
        height = activeEl.offsetHeight;
      } else {
        const containerBox = container.getBoundingClientRect();
        const itemBox = activeEl.getBoundingClientRect();
        x = itemBox.left - containerBox.left + container.scrollLeft - container.clientLeft;
        y = itemBox.top - containerBox.top + container.scrollTop - container.clientTop;
        width = itemBox.width;
        height = itemBox.height;
      }

      if (width <= 0 || height <= 0) {
        setRect((prev) => (prev.ready ? INITIAL_RECT : prev));
        return;
      }

      const isFirstMeasure = !measuredOnceRef.current;
      measuredOnceRef.current = true;

      setRect((prev) => {
        const animate = !isFirstMeasure && !prefersReducedMotion();
        if (
          prev.ready &&
          prev.x === x &&
          prev.y === y &&
          prev.width === width &&
          prev.height === height &&
          prev.animate === animate
        ) {
          return prev;
        }
        return { x, y, width, height, ready: true, animate };
      });

      if (
        isFirstMeasure &&
        !prefersReducedMotion() &&
        typeof window !== "undefined" &&
        typeof window.requestAnimationFrame === "function"
      ) {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(() => {
          setRect((prev) => (prev.ready && !prev.animate ? { ...prev, animate: true } : prev));
        });
      }
    };

    measure();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => measure());
      resizeObserver.observe(track);
      const children = track.children;
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (child instanceof HTMLElement && child.classList.contains("neu-track-item")) {
          resizeObserver.observe(child);
        }
      }
    }

    const onResize = () => measure();
    window.addEventListener("resize", onResize);

    let disposed = false;
    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!disposed) measure();
      });
    }

    return () => {
      disposed = true;
      if (rafId && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [trackRef, trackNode, activeKey]);

  const style = useMemo<CSSProperties>(() => {
    if (!rect.ready) {
      return {
        opacity: 0,
        width: 0,
        height: 0,
        transform: "translate3d(0px, 0px, 0px)",
        transition: "none",
      };
    }
    return {
      opacity: 1,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      transform: `translate3d(${rect.x}px, ${rect.y}px, 0px)`,
      ...(rect.animate ? {} : { transition: "none" }),
    };
  }, [rect]);

  return { style, ready: rect.ready };
}

export interface StepAvailability {
  unlocked: boolean;
  completed: boolean;
  lockReason?: string;
}

function computeIntakeFlags(project: ProjectState): {
  hasIntake: boolean;
  intakeCompleted: boolean;
} {
  const hasTitle = project.propertySpec.title.trim().length > 0;
  const hasAssets = project.assets.length > 0;
  return {
    hasIntake: hasTitle || hasAssets,
    intakeCompleted: hasTitle && hasAssets,
  };
}

export function resolveReelStepAvailability(
  project: ProjectState,
  lastExportVerified: boolean,
  lang: "en" | "id",
): Record<StudioMode, StepAvailability> {
  const { hasIntake, intakeCompleted } = computeIntakeFlags(project);
  const hasScenes = project.scenes.length > 0;
  const downstreamUnlocked = hasIntake && hasScenes;

  const intakeLockReason =
    lang === "id"
      ? "Isi judul properti atau unggah foto/video dulu di langkah 01."
      : "Add a property title or upload media in Step 01 first.";
  const storyboardLockReason =
    lang === "id"
      ? "Buat storyboard dulu di langkah 02."
      : "Create a storyboard in Step 02 first.";

  return {
    media: {
      unlocked: true,
      completed: intakeCompleted,
    },
    concept: {
      unlocked: hasIntake,
      completed: hasScenes,
      ...(hasIntake ? {} : { lockReason: intakeLockReason }),
    },
    scenes: {
      unlocked: downstreamUnlocked,
      completed: hasScenes && project.shots.length > 0,
      ...(downstreamUnlocked ? {} : { lockReason: storyboardLockReason }),
    },
    audio: {
      unlocked: downstreamUnlocked,
      completed: Boolean(project.voiceResult && !project.invalidationState.voiceStale),
      ...(downstreamUnlocked ? {} : { lockReason: storyboardLockReason }),
    },
    export: {
      unlocked: downstreamUnlocked,
      completed: lastExportVerified,
      ...(downstreamUnlocked ? {} : { lockReason: storyboardLockReason }),
    },
  };
}

export function resolveCarouselStepAvailability(
  project: ProjectState,
  hasExportedFiles: boolean,
  lang: "en" | "id",
): Record<CarouselStep, StepAvailability> {
  const { hasIntake, intakeCompleted } = computeIntakeFlags(project);
  const hasSlides = (project.carouselDeck?.slides.length ?? 0) > 0;
  const exportUnlocked = hasIntake && hasSlides;

  const intakeLockReason =
    lang === "id"
      ? "Isi judul properti atau unggah foto dulu di langkah 01."
      : "Add a property title or upload photos in Step 01 first.";
  const designLockReason =
    lang === "id"
      ? "Lengkapi info listing & desain slide dulu."
      : "Finish listing intake & slides first.";

  return {
    intake: {
      unlocked: true,
      completed: intakeCompleted,
    },
    design: {
      unlocked: hasIntake,
      completed: exportUnlocked,
      ...(hasIntake ? {} : { lockReason: intakeLockReason }),
    },
    export: {
      unlocked: exportUnlocked,
      completed: hasExportedFiles,
      ...(exportUnlocked ? {} : { lockReason: designLockReason }),
    },
  };
}

export function resolveFlyerStepAvailability(
  project: ProjectState,
  hasExportedFiles: boolean,
  lang: "en" | "id",
): Record<FlyerStep, StepAvailability> {
  const { hasIntake, intakeCompleted } = computeIntakeFlags(project);
  const hasHeadline = Boolean(project.flyerConfig?.headlineText?.trim());
  const exportUnlocked = hasIntake && hasHeadline;

  const intakeLockReason =
    lang === "id"
      ? "Isi judul properti atau unggah foto dulu di langkah 01."
      : "Add a property title or upload photos in Step 01 first.";
  const designLockReason =
    lang === "id"
      ? "Lengkapi langkah 01 & desain poster dulu."
      : "Complete Step 01 & poster design first.";

  return {
    intake: {
      unlocked: true,
      completed: intakeCompleted,
    },
    design: {
      unlocked: hasIntake,
      completed: exportUnlocked,
      ...(hasIntake ? {} : { lockReason: intakeLockReason }),
    },
    export: {
      unlocked: exportUnlocked,
      completed: hasExportedFiles,
      ...(exportUnlocked ? {} : { lockReason: designLockReason }),
    },
  };
}
