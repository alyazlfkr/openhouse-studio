import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Redo2,
  Shield,
  Sparkles,
  Subtitles,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  renderCarouselSlideFrame,
  renderFlyerPosterFrame,
  renderStudioPreviewFrame,
  resolveDefaultTransitionStyle,
  type CanvasImageSourceLike,
  type CanvasLike2D,
  type CarouselSeamlessMode,
  type CarouselSecondaryMediaInput,
} from "@revs/canvas-compositor";
import { applyHookVariantToScenes } from "@revs/core-engine";
import {
  resolveAspectRatioDimensions,
  resolveCarouselFormatDimensions,
  resolveFlyerFormatDimensions,
  type AspectRatioPreset,
  type CaptionSizePreset,
  type CarouselFormatPreset,
  type FlyerFormatPreset,
  type HookVariantId,
  type ProjectState,
  type Scene,
  type TextZoneBand,
  type TimelineShot,
} from "@revs/shared-types";
import { ensureStudioFontsLoaded } from "../lib/font-loader.ts";
import { formatTimecode, getUiCopy } from "../lib/i18n.ts";
import { useAnimatedMount } from "../lib/motion.ts";
import { studioAudioMixer } from "../lib/web-audio-mixer.ts";
import {
  ensureProjectCarouselDeck,
  ensureProjectFlyerConfig,
  useStudioStore,
} from "../store/studio-store.ts";

interface CanvasDragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  maxDist: number;
  didDragZone: boolean;
}

function yRatioToTextZone(yRatio: number): TextZoneBand {
  if (yRatio < 0.28) return "top";
  if (yRatio < 0.48) return "upper";
  if (yRatio < 0.68) return "center";
  return "lower";
}

function resolveFrameState(
  project: ProjectState,
  effectiveScenes: Scene[],
  frameMs: number,
  totalDurationMs: number,
) {
  let activeShot: TimelineShot | undefined = project.shots.find(
    (s) => frameMs >= s.timelineStartMs && frameMs < s.timelineEndMs,
  );
  if (!activeShot && project.shots.length > 0) {
    activeShot = project.shots[project.shots.length - 1];
  }

  let activeScene: Scene | null = null;
  let sceneStartMs = 0;
  let sceneDurationMs = 3000;

  if (activeShot) {
    activeScene =
      effectiveScenes.find((sc) => sc.id === activeShot!.sceneId) ??
      effectiveScenes[0] ??
      null;
    const sceneShots = project.shots.filter((s) => s.sceneId === activeShot!.sceneId);
    sceneStartMs = sceneShots[0]?.timelineStartMs ?? activeShot.timelineStartMs;
    const sceneEndMs =
      sceneShots[sceneShots.length - 1]?.timelineEndMs ?? activeShot.timelineEndMs;
    sceneDurationMs = Math.max(500, sceneEndMs - sceneStartMs);
  } else if (effectiveScenes.length > 0) {
    let cursor = 0;
    for (const sc of effectiveScenes) {
      if (frameMs >= cursor && frameMs < cursor + sc.durationMs) {
        activeScene = sc;
        sceneStartMs = cursor;
        sceneDurationMs = sc.durationMs;
        break;
      }
      cursor += sc.durationMs;
    }
    if (!activeScene) {
      activeScene = effectiveScenes[effectiveScenes.length - 1];
      sceneStartMs = Math.max(0, totalDurationMs - activeScene.durationMs);
      sceneDurationMs = activeScene.durationMs;
    }
  }

  return { activeShot, activeScene, sceneStartMs, sceneDurationMs };
}

const CAPTION_LABELS: Record<CaptionSizePreset, string> = {
  off: "Off",
  small: "S",
  medium: "M",
  large: "L",
};

const ASPECT_RATIO_OPTIONS: readonly AspectRatioPreset[] = ["9:16", "4:5", "16:9"];
const CAROUSEL_FORMAT_OPTIONS: readonly CarouselFormatPreset[] = ["4:5", "9:16"];
const FLYER_FORMAT_OPTIONS: readonly FlyerFormatPreset[] = ["4:5", "1:1", "9:16"];

function readMediaMatch(query: string): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

function useSafeMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => readMediaMatch(query));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    let mql: MediaQueryList;
    try {
      mql = window.matchMedia(query);
    } catch {
      return;
    }
    setMatches(mql.matches);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    }
    if (typeof mql.addListener === "function") {
      mql.addListener(onChange);
      return () => mql.removeListener(onChange);
    }
    return undefined;
  }, [query]);

  return matches;
}

export function CinemaStage() {
  const project = useStudioStore((s) => s.activeProject);
  const activeWorkspace = useStudioStore((s) => s.activeWorkspace);
  const activeMode = useStudioStore((s) => s.activeMode);
  const activeDrawer = useStudioStore((s) => s.activeDrawer);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const currentTimeMs = useStudioStore((s) => s.currentTimeMs);
  const auditionEndMs = useStudioStore((s) => s.auditionEndMs);
  const muted = useStudioStore((s) => s.muted);
  const selectedSceneId = useStudioStore((s) => s.selectedSceneId);
  const selectedCarouselSlideId = useStudioStore((s) => s.selectedCarouselSlideId);
  const canUndo = useStudioStore((s) => s.canUndo);
  const canRedo = useStudioStore((s) => s.canRedo);

  const togglePlayback = useStudioStore((s) => s.togglePlayback);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const setCurrentTimeMs = useStudioStore((s) => s.setCurrentTimeMs);
  const clearAudition = useStudioStore((s) => s.clearAudition);
  const setMuted = useStudioStore((s) => s.setMuted);
  const setActiveHookId = useStudioStore((s) => s.setActiveHookId);
  const setAspectRatio = useStudioStore((s) => s.setAspectRatio);
  const setCaptionStyle = useStudioStore((s) => s.setCaptionStyle);
  const setCaptionSize = useStudioStore((s) => s.setCaptionSize);
  const cycleCaptionSize = useStudioStore((s) => s.cycleCaptionSize);
  const toggleSafeZoneHud = useStudioStore((s) => s.toggleSafeZoneHud);
  const updateScene = useStudioStore((s) => s.updateScene);
  const selectScene = useStudioStore((s) => s.selectScene);
  const selectCarouselSlide = useStudioStore((s) => s.selectCarouselSlide);
  const updateCarouselDeckConfig = useStudioStore((s) => s.updateCarouselDeckConfig);
  const updateCarouselSlide = useStudioStore((s) => s.updateCarouselSlide);
  const updateFlyerConfig = useStudioStore((s) => s.updateFlyerConfig);
  const setMode = useStudioStore((s) => s.setMode);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadRef = useRef<number>(currentTimeMs);
  const auditionEndRef = useRef<number | null>(auditionEndMs);
  const mutedRef = useRef<boolean>(muted);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const projectRef = useRef<ProjectState>(project);
  const dragRef = useRef<CanvasDragState | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const videoCacheRef = useRef<Map<string, HTMLVideoElement>>(new Map());

  const isMobileStage = useSafeMediaQuery("(max-width: 1024px)");
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [mediaLoadTick, setMediaLoadTick] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [isCanvasHovered, setIsCanvasHovered] = useState(false);
  const [draggingZone, setDraggingZone] = useState<TextZoneBand | null>(null);
  const [isDraggingFlyerFocal, setIsDraggingFlyerFocal] = useState(false);
  const [isCanvasSettling, setIsCanvasSettling] = useState(false);
  const fullscreenMount = useAnimatedMount(fullscreen, 220);
  const isFullscreenMounted = fullscreenMount.shouldRender;
  const isCollapsedOnMobile = isMobileStage && !mobileExpanded && !isFullscreenMounted;
  const isId = uiLanguage === "id";

  const copy = getUiCopy(uiLanguage);
  const isCarouselMode = activeWorkspace === "carousel";
  const isFlyerMode = activeWorkspace === "flyer";
  const isStaticStageMode = isCarouselMode || isFlyerMode;
  const flyer = useMemo(
    () => (isFlyerMode ? ensureProjectFlyerConfig(project) : null),
    [isFlyerMode, project],
  );
  const activeFlyerPrimaryAsset = useMemo(() => {
    if (!flyer) return undefined;
    return (
      (flyer.primaryAssetId
        ? project.assets.find((a) => a.id === flyer.primaryAssetId)
        : undefined) ??
      project.assets.find((a) => a.inferredCategory !== "floorplan") ??
      project.assets[0]
    );
  }, [flyer, project.assets]);
  const activeFlyerFocal = useMemo(() => {
    if (!flyer) return { x: 0.5, y: 0.5 };
    return (
      flyer.focalPoint ??
      activeFlyerPrimaryAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 }
    );
  }, [flyer, activeFlyerPrimaryAsset]);
  const carouselDeck = useMemo(
    () => ensureProjectCarouselDeck(project),
    [project],
  );
  const activeCarouselIndex = useMemo(() => {
    if (carouselDeck.slides.length === 0) return 0;
    const idx = carouselDeck.slides.findIndex((s) => s.id === selectedCarouselSlideId);
    return idx >= 0 ? idx : 0;
  }, [carouselDeck.slides, selectedCarouselSlideId]);
  const activeCarouselSlide =
    carouselDeck.slides[activeCarouselIndex] ?? carouselDeck.slides[0] ?? null;
  const staticSettleKey = isCarouselMode
    ? `carousel:${activeCarouselSlide?.id ?? ""}`
    : isFlyerMode && flyer
      ? `flyer:${flyer.layoutId}`
      : null;
  const prevStaticSettleKeyRef = useRef<string | null>(staticSettleKey);
  const isSeamlessSplitOnActiveSlide =
    isCarouselMode &&
    carouselDeck.seamlessSplitPair &&
    carouselDeck.slides.length >= 2 &&
    (activeCarouselIndex === 0 || activeCarouselIndex === 1);

  const aspectRatio: AspectRatioPreset = project.aspectRatio ?? "9:16";
  const activeAspect: AspectRatioPreset | FlyerFormatPreset =
    isFlyerMode && flyer
      ? flyer.format
      : isCarouselMode
        ? carouselDeck.previewFormat
        : aspectRatio;
  const { width: canvasW, height: canvasH } =
    isFlyerMode && flyer
      ? resolveFlyerFormatDimensions(flyer.format)
      : isCarouselMode
        ? resolveCarouselFormatDimensions(carouselDeck.previewFormat)
        : resolveAspectRatioDimensions(aspectRatio);
  const activeCaptionStyle = project.captionStyle ?? "karaoke";
  const isKaraokeActive = activeCaptionStyle === "karaoke" && project.captionSize !== "off";

  // Trigger an immediate canvas repaint once all bundled offline .woff2 fonts finish loading
  useEffect(() => {
    let active = true;
    void ensureStudioFontsLoaded().then(() => {
      if (active) {
        setMediaLoadTick((t) => t + 1);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Sync refs when playhead or audition window changes externally
  useEffect(() => {
    playheadRef.current = currentTimeMs;
  }, [currentTimeMs]);

  useEffect(() => {
    auditionEndRef.current = auditionEndMs;
  }, [auditionEndMs]);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  useEffect(() => {
    mutedRef.current = muted;
    studioAudioMixer.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Stop video playback & timeline audio cleanly when entering Carousel or Flyer mode
  useEffect(() => {
    if (isStaticStageMode && isPlaying) {
      studioAudioMixer.stopTimelinePlayback();
      setIsPlaying(false);
    }
  }, [isStaticStageMode, isPlaying, setIsPlaying]);

  // Subtle settle pulse when switching Carousel slide ID or Flyer layoutId (static modes ONLY — never during Reel video playback)
  useEffect(() => {
    if (!staticSettleKey || isPlaying) {
      prevStaticSettleKeyRef.current = staticSettleKey;
      setIsCanvasSettling(false);
      return;
    }
    const prev = prevStaticSettleKeyRef.current;
    prevStaticSettleKeyRef.current = staticSettleKey;
    if (!prev || prev === staticSettleKey) return;
    if (prev.split(":")[0] !== staticSettleKey.split(":")[0]) return;

    setIsCanvasSettling(false);
    let timerId = 0;
    const rafId = requestAnimationFrame(() => {
      setIsCanvasSettling(true);
      timerId = window.setTimeout(() => setIsCanvasSettling(false), 180);
    });
    return () => {
      cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [staticSettleKey, isPlaying]);

  // Synchronize live mastered timeline audio (VO + Multi-Instrument BGM + SFX) with CinemaStage playback
  useEffect(() => {
    if (!isPlaying || isStaticStageMode) {
      studioAudioMixer.stopTimelinePlayback();
      return;
    }

    void studioAudioMixer.startTimelinePlayback(projectRef.current, playheadRef.current, {
      endMs: auditionEndRef.current ?? undefined,
      muted: mutedRef.current,
    });

    return () => {
      studioAudioMixer.stopTimelinePlayback();
    };
  }, [
    isPlaying,
    isStaticStageMode,
    auditionEndMs,
    project.bgmTrackId,
    project.customBgmTrack?.id,
    project.customBgmTrack?.urlOrPath,
    project.bgmVolume,
    project.soundFxPreset,
    project.voiceResult?.cacheKey,
    project.activeHookId,
    project.lookId,
  ]);

  const effectiveScenes = useMemo(() => {
    if (!project.enableAbHooks || project.hookVariants.length === 0) {
      return project.scenes;
    }
    return applyHookVariantToScenes(
      project.scenes,
      project.hookVariants,
      project.activeHookId,
    );
  }, [project.scenes, project.hookVariants, project.enableAbHooks, project.activeHookId]);

  const totalDurationMs = useMemo(() => {
    if (project.shots.length > 0) {
      return Math.max(1000, project.shots[project.shots.length - 1].timelineEndMs);
    }
    return Math.max(
      1000,
      effectiveScenes.reduce((acc, s) => acc + s.durationMs, 0),
    );
  }, [project.shots, effectiveScenes]);

  const sceneTickPercents = useMemo(() => {
    let cursor = 0;
    const ticks: number[] = [];
    for (const scene of effectiveScenes) {
      const sceneShots = project.shots.filter((sh) => sh.sceneId === scene.id);
      const startMs = sceneShots[0]?.timelineStartMs ?? cursor;
      const endMs =
        sceneShots[sceneShots.length - 1]?.timelineEndMs ?? startMs + scene.durationMs;
      cursor = endMs;
      if (startMs > 0) {
        ticks.push((startMs / totalDurationMs) * 100);
      }
    }
    return ticks;
  }, [effectiveScenes, project.shots, totalDurationMs]);

  // Preload photos and browser videos for live 60fps Canvas2D rendering
  useEffect(() => {
    const imgCache = imageCacheRef.current;
    const vidCache = videoCacheRef.current;

    for (const asset of project.assets) {
      if (!asset.previewUrl) continue;
      if (asset.kind === "photo" && !imgCache.has(asset.previewUrl)) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => setMediaLoadTick((t) => t + 1);
        img.src = asset.previewUrl;
        imgCache.set(asset.previewUrl, img);
      } else if (
        asset.kind === "video" &&
        !vidCache.has(asset.previewUrl) &&
        typeof document !== "undefined"
      ) {
        const vid = document.createElement("video");
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = "auto";
        vid.crossOrigin = "anonymous";
        vid.onloadeddata = () => setMediaLoadTick((t) => t + 1);
        vid.onseeked = () => {
          if (!isPlayingRef.current) {
            setMediaLoadTick((t) => t + 1);
          }
        };
        vid.src = asset.previewUrl;
        vid.load();
        vidCache.set(asset.previewUrl, vid);
      }
    }
  }, [project.assets]);

  // Preload BrandKit agency logo and agent photo into imageCacheRef for live 9:16 preview
  useEffect(() => {
    const imgCache = imageCacheRef.current;
    const brandUrls = [
      project.brandKit.logoDataUrl,
      project.brandKit.agentPhotoDataUrl,
    ];
    for (const url of brandUrls) {
      if (!url || imgCache.has(url)) continue;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => setMediaLoadTick((t) => t + 1);
      img.src = url;
      imgCache.set(url, img);
    }
  }, [project.brandKit.logoDataUrl, project.brandKit.agentPhotoDataUrl]);

  // Helper that paints a single frame at `frameMs` (or active Carousel slide) directly to `<canvas>`
  const drawFrameAt = useRef<(frameMs: number) => void>(() => undefined);
  drawFrameAt.current = (frameMs: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let logoImage: CanvasImageSourceLike | undefined;
    if (project.brandKit.logoDataUrl) {
      const cachedLogo = imageCacheRef.current.get(project.brandKit.logoDataUrl);
      if (cachedLogo && cachedLogo.complete && cachedLogo.naturalWidth > 0) {
        logoImage = cachedLogo as unknown as CanvasImageSourceLike;
      }
    }

    let agentPhotoImage: CanvasImageSourceLike | undefined;
    if (project.brandKit.agentPhotoDataUrl) {
      const cachedPhoto = imageCacheRef.current.get(project.brandKit.agentPhotoDataUrl);
      if (cachedPhoto && cachedPhoto.complete && cachedPhoto.naturalWidth > 0) {
        agentPhotoImage = cachedPhoto as unknown as CanvasImageSourceLike;
      }
    }

    const whatsappPrefillText = `Hi ${project.brandKit.agentName}, I am interested in ${project.propertySpec.title || "this property"}.`;

    if (isFlyerMode && flyer) {
      const assetsById = new Map(project.assets.map((a) => [a.id, a]));
      const primaryAsset =
        (flyer.primaryAssetId ? assetsById.get(flyer.primaryAssetId) : undefined) ??
        project.assets.find((a) => a.inferredCategory !== "floorplan") ??
        project.assets[0];
      const focalPoint =
        flyer.focalPoint ?? primaryAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 };

      let mediaSource: CanvasImageSourceLike | null = null;
      let mediaWidth = primaryAsset?.width ?? canvasW;
      let mediaHeight = primaryAsset?.height ?? canvasH;

      if (primaryAsset?.previewUrl) {
        if (primaryAsset.kind === "photo") {
          let img = imageCacheRef.current.get(primaryAsset.previewUrl);
          if (!img) {
            img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => setMediaLoadTick((t) => t + 1);
            img.src = primaryAsset.previewUrl;
            imageCacheRef.current.set(primaryAsset.previewUrl, img);
          }
          if (img.complete && img.naturalWidth > 0) {
            mediaSource = img as unknown as CanvasImageSourceLike;
            mediaWidth = img.naturalWidth;
            mediaHeight = img.naturalHeight;
          }
        } else if (primaryAsset.kind === "video") {
          const vid = videoCacheRef.current.get(primaryAsset.previewUrl);
          if (vid && vid.readyState >= 2) {
            const targetSec = (primaryAsset.analysis?.bestWindowStartMs ?? 0) / 1000;
            if (Math.abs(vid.currentTime - targetSec) > 0.14 && Number.isFinite(vid.duration)) {
              try {
                vid.currentTime = Math.min(Math.max(0, vid.duration - 0.05), targetSec);
              } catch {
                // Ignore seek errors while buffering
              }
            }
            mediaSource = vid as unknown as CanvasImageSourceLike;
            mediaWidth = vid.videoWidth || primaryAsset.width || canvasW;
            mediaHeight = vid.videoHeight || primaryAsset.height || canvasH;
          }
        }
      }

      const explicitSecondaryIds =
        flyer.secondaryAssetIds && flyer.secondaryAssetIds.length > 0
          ? Array.from(new Set(flyer.secondaryAssetIds))
              .filter((id) => Boolean(id) && id !== primaryAsset?.id)
              .slice(0, 4)
          : [];
      const fallbackSecondaryIds =
        explicitSecondaryIds.length === 0
          ? [
              ...project.assets.filter(
                (a) => a.id !== primaryAsset?.id && a.inferredCategory !== "floorplan",
              ),
              ...project.assets.filter(
                (a) => a.id !== primaryAsset?.id && a.inferredCategory === "floorplan",
              ),
            ]
              .map((a) => a.id)
              .filter((id, idx, arr) => arr.indexOf(id) === idx)
              .slice(0, 4)
          : [];
      const resolvedSecondaryIds =
        explicitSecondaryIds.length > 0 ? explicitSecondaryIds : fallbackSecondaryIds;

      const secondaryMediaSources: CarouselSecondaryMediaInput[] = resolvedSecondaryIds
        .map((secId) => assetsById.get(secId))
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((secAsset) => {
          let secSource: CanvasImageSourceLike | null = null;
          let secWidth = secAsset.width;
          let secHeight = secAsset.height;

          if (secAsset.previewUrl) {
            if (secAsset.kind === "photo") {
              let img = imageCacheRef.current.get(secAsset.previewUrl);
              if (!img) {
                img = new Image();
                img.crossOrigin = "anonymous";
                img.onload = () => setMediaLoadTick((t) => t + 1);
                img.src = secAsset.previewUrl;
                imageCacheRef.current.set(secAsset.previewUrl, img);
              }
              if (img.complete && img.naturalWidth > 0) {
                secSource = img as unknown as CanvasImageSourceLike;
                secWidth = img.naturalWidth;
                secHeight = img.naturalHeight;
              }
            } else if (secAsset.kind === "video") {
              const vid = videoCacheRef.current.get(secAsset.previewUrl);
              if (vid && vid.readyState >= 2) {
                if (secAsset.previewUrl !== primaryAsset?.previewUrl) {
                  const targetSec = (secAsset.analysis?.bestWindowStartMs ?? 0) / 1000;
                  if (
                    Math.abs(vid.currentTime - targetSec) > 0.14 &&
                    Number.isFinite(vid.duration)
                  ) {
                    try {
                      vid.currentTime = Math.min(Math.max(0, vid.duration - 0.05), targetSec);
                    } catch {
                      // Ignore seek errors while buffering
                    }
                  }
                }
                secSource = vid as unknown as CanvasImageSourceLike;
                secWidth = vid.videoWidth || secAsset.width;
                secHeight = vid.videoHeight || secAsset.height;
              }
            }
          }

          return {
            source: secSource,
            width: secWidth,
            height: secHeight,
            label: copy.rooms[secAsset.inferredCategory],
            dominantHex: secAsset.analysis?.dominantHex,
          };
        });

      renderFlyerPosterFrame(ctx as unknown as CanvasLike2D, {
        width: canvasW,
        height: canvasH,
        flyer,
        locale: project.locale,
        brandKit: project.brandKit,
        lookId: project.lookId,
        propertySpec: project.propertySpec,
        colorGrade: project.colorGrade,
        mediaSource,
        mediaWidth,
        mediaHeight,
        secondaryMediaSources,
        focalPoint,
        isFloorplan: primaryAsset?.inferredCategory === "floorplan",
        logoImage,
        agentPhotoImage,
        whatsappPrefillText,
        backdropDominantHex: primaryAsset?.analysis?.dominantHex,
      });
      return;
    }

    if (isCarouselMode && activeCarouselSlide) {
      const isSeamlessPairActive =
        carouselDeck.seamlessSplitPair &&
        carouselDeck.slides.length >= 2 &&
        (activeCarouselIndex === 0 || activeCarouselIndex === 1);
      const seamlessMode: CarouselSeamlessMode = isSeamlessPairActive
        ? activeCarouselIndex === 0
          ? "left-half"
          : "right-half"
        : "none";

      const sourceSlide = isSeamlessPairActive ? carouselDeck.slides[0] : activeCarouselSlide;
      const slideAsset = sourceSlide.assetId
        ? project.assets.find((a) => a.id === sourceSlide.assetId)
        : undefined;
      const focalPoint =
        sourceSlide.focalPoint ?? slideAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 };

      let mediaSource: CanvasImageSourceLike | null = null;
      let mediaWidth = slideAsset?.width ?? canvasW;
      let mediaHeight = slideAsset?.height ?? canvasH;

      if (slideAsset?.previewUrl) {
        if (slideAsset.kind === "photo") {
          const img = imageCacheRef.current.get(slideAsset.previewUrl);
          if (img && img.complete && img.naturalWidth > 0) {
            mediaSource = img as unknown as CanvasImageSourceLike;
            mediaWidth = img.naturalWidth;
            mediaHeight = img.naturalHeight;
          }
        } else if (slideAsset.kind === "video") {
          const vid = videoCacheRef.current.get(slideAsset.previewUrl);
          if (vid && vid.readyState >= 2) {
            const targetSec = (slideAsset.analysis?.bestWindowStartMs ?? 0) / 1000;
            if (Math.abs(vid.currentTime - targetSec) > 0.14 && Number.isFinite(vid.duration)) {
              try {
                vid.currentTime = Math.min(Math.max(0, vid.duration - 0.05), targetSec);
              } catch {
                // Ignore seek errors while buffering
              }
            }
            mediaSource = vid as unknown as CanvasImageSourceLike;
            mediaWidth = vid.videoWidth || slideAsset.width || canvasW;
            mediaHeight = vid.videoHeight || slideAsset.height || canvasH;
          }
        }
      }

      const assetsById = new Map(project.assets.map((a) => [a.id, a]));
      const explicitSecondaryIds =
        activeCarouselSlide.secondaryAssetIds && activeCarouselSlide.secondaryAssetIds.length > 0
          ? Array.from(new Set(activeCarouselSlide.secondaryAssetIds)).slice(0, 4)
          : [];
      const fallbackSecondaryIds =
        explicitSecondaryIds.length === 0
          ? [
              ...project.assets.filter((a) => a.inferredCategory !== "floorplan"),
              ...project.assets.filter((a) => a.inferredCategory === "floorplan"),
            ]
              .map((a) => a.id)
              .filter((id, idx, arr) => arr.indexOf(id) === idx)
              .slice(0, 4)
          : [];
      const resolvedSecondaryIds =
        explicitSecondaryIds.length > 0 ? explicitSecondaryIds : fallbackSecondaryIds;

      const secondaryMediaSources: CarouselSecondaryMediaInput[] = resolvedSecondaryIds
        .map((secId) => assetsById.get(secId))
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((secAsset) => {
          let secSource: CanvasImageSourceLike | null = null;
          let secWidth = secAsset.width;
          let secHeight = secAsset.height;

          if (secAsset.previewUrl) {
            if (secAsset.kind === "photo") {
              let img = imageCacheRef.current.get(secAsset.previewUrl);
              if (!img) {
                img = new Image();
                img.crossOrigin = "anonymous";
                img.onload = () => setMediaLoadTick((t) => t + 1);
                img.src = secAsset.previewUrl;
                imageCacheRef.current.set(secAsset.previewUrl, img);
              }
              if (img.complete && img.naturalWidth > 0) {
                secSource = img as unknown as CanvasImageSourceLike;
                secWidth = img.naturalWidth;
                secHeight = img.naturalHeight;
              }
            } else if (secAsset.kind === "video") {
              const vid = videoCacheRef.current.get(secAsset.previewUrl);
              if (vid && vid.readyState >= 2) {
                if (secAsset.previewUrl !== slideAsset?.previewUrl) {
                  const targetSec = (secAsset.analysis?.bestWindowStartMs ?? 0) / 1000;
                  if (
                    Math.abs(vid.currentTime - targetSec) > 0.14 &&
                    Number.isFinite(vid.duration)
                  ) {
                    try {
                      vid.currentTime = Math.min(Math.max(0, vid.duration - 0.05), targetSec);
                    } catch {
                      // Ignore seek errors while buffering
                    }
                  }
                }
                secSource = vid as unknown as CanvasImageSourceLike;
                secWidth = vid.videoWidth || secAsset.width;
                secHeight = vid.videoHeight || secAsset.height;
              }
            }
          }

          return {
            source: secSource,
            width: secWidth,
            height: secHeight,
            label: copy.rooms[secAsset.inferredCategory],
            dominantHex: secAsset.analysis?.dominantHex,
          };
        });

      renderCarouselSlideFrame(ctx as unknown as CanvasLike2D, {
        width: canvasW,
        height: canvasH,
        slide: activeCarouselSlide,
        slideIndex: activeCarouselIndex,
        totalSlides: carouselDeck.slides.length,
        locale: project.locale,
        brandKit: project.brandKit,
        lookId: project.lookId,
        themePack: carouselDeck.themePack,
        textScale: carouselDeck.textScale,
        customPaperColor: carouselDeck.customPaperColor,
        customBlockColor: carouselDeck.customBlockColor,
        customAccentColor: carouselDeck.customAccentColor,
        showBrandFooterBar: carouselDeck.showBrandFooterBar,
        propertySpec: project.propertySpec,
        colorGrade: project.colorGrade,
        mediaSource,
        mediaWidth,
        mediaHeight,
        secondaryMediaSources,
        focalPoint,
        isFloorplan: slideAsset?.inferredCategory === "floorplan",
        seamlessMode,
        showSlideCounter: carouselDeck.showSlideCounter,
        showSwipeHint: carouselDeck.showSwipeHint,
        logoImage,
        agentPhotoImage,
        whatsappPrefillText,
        backdropDominantHex: slideAsset?.analysis?.dominantHex,
      });
      return;
    }

    const { activeShot, activeScene, sceneStartMs, sceneDurationMs } = resolveFrameState(
      project,
      effectiveScenes,
      frameMs,
      totalDurationMs,
    );

    const activeAsset = activeShot
      ? project.assets.find((a) => a.id === activeShot.assetId)
      : project.assets[0];

    let mediaSource: CanvasImageSourceLike | null = null;
    if (activeAsset?.previewUrl) {
      if (activeAsset.kind === "photo") {
        const img = imageCacheRef.current.get(activeAsset.previewUrl);
        if (img && img.complete && img.naturalWidth > 0) {
          mediaSource = img as unknown as CanvasImageSourceLike;
        }
      } else if (activeAsset.kind === "video") {
        const vid = videoCacheRef.current.get(activeAsset.previewUrl);
        if (vid && vid.readyState >= 2) {
          const shotElapsedMs = activeShot
            ? Math.max(0, frameMs - activeShot.timelineStartMs)
            : 0;
          const targetSec = ((activeShot?.sourceStartMs ?? 0) + shotElapsedMs) / 1000;
          if (Math.abs(vid.currentTime - targetSec) > 0.14 && Number.isFinite(vid.duration)) {
            try {
              vid.currentTime = Math.min(Math.max(0, vid.duration - 0.05), targetSec);
            } catch {
              // Ignore seek errors while buffering
            }
          }
          mediaSource = vid as unknown as CanvasImageSourceLike;
        }
      }
    }

    const shotSpan = activeShot
      ? Math.max(500, activeShot.timelineEndMs - activeShot.timelineStartMs)
      : sceneDurationMs;
    const shotElapsed = activeShot
      ? Math.max(0, frameMs - activeShot.timelineStartMs)
      : Math.max(0, frameMs - sceneStartMs);
    const kenBurnsProgress = Math.max(0, Math.min(1, shotElapsed / shotSpan));

    // Resolve shot/scene transition style and outgoing frame for live 60fps transitions
    const shotIndex = activeShot
      ? project.shots.findIndex((sh) => sh.id === activeShot.id)
      : -1;
    const prevShot = shotIndex > 0 ? project.shots[shotIndex - 1] : undefined;
    const isSceneBoundary = Boolean(
      prevShot && activeShot && prevShot.sceneId !== activeShot.sceneId,
    );
    const transition = resolveDefaultTransitionStyle(
      project.lookId,
      isSceneBoundary,
      activeShot?.transitionIn,
    );

    let outgoingMediaSource: CanvasImageSourceLike | undefined;
    let outgoingMediaWidth: number | undefined;
    let outgoingMediaHeight: number | undefined;
    let outgoingKenBurnsMove: TimelineShot["kenBurns"] | undefined;
    let outgoingKenBurnsProgress: number | undefined;
    let outgoingFocalPoint: { x: number; y: number } | undefined;
    let outgoingPunchIn: number | undefined;
    let transitionStyle: ReturnType<typeof resolveDefaultTransitionStyle>["style"] | undefined;
    let transitionProgress: number | undefined;

    if (prevShot && transition.durationMs > 0 && shotElapsed < transition.durationMs) {
      const prevAsset = project.assets.find((a) => a.id === prevShot.assetId);
      let prevSource: CanvasImageSourceLike | null = null;
      if (prevAsset?.previewUrl) {
        if (prevAsset.kind === "photo") {
          const prevImg = imageCacheRef.current.get(prevAsset.previewUrl);
          if (prevImg && prevImg.complete && prevImg.naturalWidth > 0) {
            prevSource = prevImg as unknown as CanvasImageSourceLike;
          }
        } else if (prevAsset.kind === "video") {
          const prevVid = videoCacheRef.current.get(prevAsset.previewUrl);
          if (prevVid && prevVid.readyState >= 2) {
            if (prevAsset.previewUrl !== activeAsset?.previewUrl) {
              const prevTargetSec = prevShot.sourceEndMs / 1000;
              if (
                Math.abs(prevVid.currentTime - prevTargetSec) > 0.14 &&
                Number.isFinite(prevVid.duration)
              ) {
                try {
                  prevVid.currentTime = Math.min(
                    Math.max(0, prevVid.duration - 0.05),
                    prevTargetSec,
                  );
                } catch {
                  // Ignore seek errors while buffering
                }
              }
            }
            prevSource = prevVid as unknown as CanvasImageSourceLike;
          }
        }
      }

      if (prevSource) {
        outgoingMediaSource = prevSource;
        outgoingMediaWidth = prevAsset?.width ?? canvasW;
        outgoingMediaHeight = prevAsset?.height ?? canvasH;
        outgoingKenBurnsMove = prevShot.kenBurns ?? "push-in";
        outgoingKenBurnsProgress = 1;
        outgoingFocalPoint = prevShot.focalPoint ?? prevAsset?.analysis?.focalPoint;
        outgoingPunchIn = prevShot.punchIn ?? 1.0;
        transitionStyle = transition.style;
        transitionProgress = shotElapsed / transition.durationMs;
      }
    }

    const safeZoneMetric =
      activeScene && activeAsset?.analysis?.safeZones
        ? activeAsset.analysis.safeZones[activeScene.textZone]
        : undefined;

    renderStudioPreviewFrame(ctx as unknown as CanvasLike2D, {
      width: canvasW,
      height: canvasH,
      currentMs: frameMs,
      scene: activeScene,
      sceneStartMs,
      sceneDurationMs,
      brandKit: project.brandKit,
      lookId: project.lookId,
      propertySpec: project.propertySpec,
      captionCues: project.captionCues,
      captionSize: project.captionSize,
      captionStyle: project.captionStyle ?? "karaoke",
      safeZonePlatform: project.safeZonePlatform,
      safeZoneMetric,
      logoImage,
      agentPhotoImage,
      mediaSource,
      mediaWidth: activeAsset?.width ?? canvasW,
      mediaHeight: activeAsset?.height ?? canvasH,
      kenBurnsMove: activeShot?.kenBurns ?? "push-in",
      kenBurnsProgress,
      focalPoint: activeShot?.focalPoint ?? activeAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 },
      punchIn: activeShot?.punchIn ?? 1.0,
      colorGrade: project.colorGrade,
      fitMode: activeShot?.fitMode,
      isFloorplan: activeAsset?.inferredCategory === "floorplan",
      outgoingMediaSource,
      outgoingMediaWidth,
      outgoingMediaHeight,
      outgoingKenBurnsMove,
      outgoingKenBurnsProgress,
      outgoingFocalPoint,
      outgoingPunchIn,
      transitionStyle,
      transitionProgress,
      backdropDominantHex: activeAsset?.analysis?.dominantHex,
      placeholderTitle: project.propertySpec.title || project.name,
      placeholderRoomLabel: activeAsset ? copy.rooms[activeAsset.inferredCategory] : undefined,
      whatsappPrefillText,
    });
  };

  const activeFrameStateAtPlayhead = useMemo(
    () => resolveFrameState(project, effectiveScenes, currentTimeMs, totalDurationMs),
    [project, effectiveScenes, currentTimeMs, totalDurationMs],
  );
  const activeShotFocalPoint = activeFrameStateAtPlayhead.activeShot?.focalPoint;

  // Paint immediately whenever project data, carousel deck/slide, workspace, mode, aspect ratio, caption style, focal point, currentTimeMs, or loaded media changes
  useEffect(() => {
    drawFrameAt.current(currentTimeMs);
  }, [
    activeWorkspace,
    activeMode,
    isCarouselMode,
    isFlyerMode,
    flyer,
    carouselDeck,
    selectedCarouselSlideId,
    activeCarouselIndex,
    activeCarouselSlide,
    project,
    project.carouselDeck,
    project.flyerConfig,
    project.aspectRatio,
    project.captionStyle,
    project.lookId,
    project.colorGrade,
    project.brandKit,
    project.propertySpec,
    project.locale,
    activeShotFocalPoint,
    canvasW,
    canvasH,
    effectiveScenes,
    currentTimeMs,
    totalDurationMs,
    mediaLoadTick,
    copy.rooms,
    mobileExpanded,
    fullscreen,
  ]);

  // Ensure a crisp frame redraw right after mobile expand or fullscreen sheet animation settles
  useEffect(() => {
    if (!mobileExpanded && !fullscreen) return;
    if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      drawFrameAt.current(playheadRef.current);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [mobileExpanded, fullscreen]);

  // Decoupled 60fps requestAnimationFrame playback loop (honors auditionEndMs micro-previews; paused in Carousel & Flyer modes)
  useEffect(() => {
    if (!isPlaying || isStaticStageMode) return;
    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSyncTs = lastTs;

    const tick = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;

      const nextMs = playheadRef.current + dt;
      const targetAuditionEnd = auditionEndRef.current;

      if (targetAuditionEnd !== null && nextMs >= targetAuditionEnd) {
        playheadRef.current = targetAuditionEnd;
        drawFrameAt.current(targetAuditionEnd);
        studioAudioMixer.stopTimelinePlayback();
        setCurrentTimeMs(Math.round(targetAuditionEnd));
        clearAudition();
        setIsPlaying(false);
        return;
      }

      if (nextMs >= totalDurationMs) {
        playheadRef.current = 0;
        drawFrameAt.current(0);
        studioAudioMixer.stopTimelinePlayback();
        setCurrentTimeMs(0);
        clearAudition();
        setIsPlaying(false);
        return;
      }

      playheadRef.current = nextMs;
      drawFrameAt.current(nextMs);

      // Push timecode / scrub bar sync to React at ~12Hz so Left Console stays fast
      if (now - lastUiSyncTs >= 80) {
        lastUiSyncTs = now;
        setCurrentTimeMs(Math.round(nextMs));
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isStaticStageMode, totalDurationMs, setCurrentTimeMs, setIsPlaying, clearAudition]);

  // Keyboard left/right slide navigation while in Carousel mode
  useEffect(() => {
    if (!isCarouselMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable)
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && activeCarouselIndex > 0) {
        const prevSlide = carouselDeck.slides[activeCarouselIndex - 1];
        if (prevSlide) {
          e.preventDefault();
          selectCarouselSlide(prevSlide.id);
        }
      } else if (
        e.key === "ArrowRight" &&
        activeCarouselIndex < carouselDeck.slides.length - 1
      ) {
        const nextSlide = carouselDeck.slides[activeCarouselIndex + 1];
        if (nextSlide) {
          e.preventDefault();
          selectCarouselSlide(nextSlide.id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isCarouselMode, activeCarouselIndex, carouselDeck.slides, selectCarouselSlide]);

  useEffect(() => {
    if (!isFullscreenMounted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreenMounted]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [fullscreen]);

  const progressPct = Math.max(0, Math.min(100, (currentTimeMs / totalDurationMs) * 100));
  const safeZoneActive = project.safeZonePlatform !== "none";
  const activeSceneIdAtPlayhead =
    activeFrameStateAtPlayhead.activeScene?.id ??
    selectedSceneId ??
    effectiveScenes[0]?.id ??
    null;

  const commitFlyerFocalFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rawX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const rawY = (e.clientY - rect.top) / Math.max(1, rect.height);
    const x = Math.max(0, Math.min(1, rawX));
    const y = Math.max(0, Math.min(1, rawY));
    updateFlyerConfig({ focalPoint: { x, y } }, false);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const isInlineMobileTouch = isMobileStage && !fullscreen && e.pointerType === "touch";
    if (!isInlineMobileTouch) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without capture support
      }
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      maxDist: 0,
      didDragZone: false,
    };
    if (isFlyerMode && flyer && !isInlineMobileTouch) {
      setIsDraggingFlyerFocal(true);
      commitFlyerFocalFromPointer(e);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const isInlineMobileTouch = isMobileStage && !fullscreen && e.pointerType === "touch";
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const dist = Math.hypot(dx, dy);
    drag.maxDist = Math.max(drag.maxDist, dist);

    // Allow native vertical page scrolling when inline on touch mobile screens
    if (isInlineMobileTouch) {
      return;
    }

    if (isFlyerMode && flyer) {
      commitFlyerFocalFromPointer(e);
      return;
    }

    if (isCarouselMode) {
      if (Math.abs(dy) >= 14 && Math.abs(dy) >= Math.abs(dx)) {
        drag.didDragZone = true;
        const rect = e.currentTarget.getBoundingClientRect();
        const yRatio = Math.max(
          0,
          Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)),
        );
        const nextZone = yRatioToTextZone(yRatio);
        setDraggingZone(nextZone);
        if (
          activeCarouselSlide &&
          activeCarouselSlide.blockType !== "no-text" &&
          activeCarouselSlide.textZone !== nextZone
        ) {
          updateCarouselSlide(activeCarouselSlide.id, { textZone: nextZone });
        }
      }
      return;
    }

    if (Math.abs(dy) >= 14) {
      drag.didDragZone = true;
      const rect = e.currentTarget.getBoundingClientRect();
      const yRatio = Math.max(
        0,
        Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)),
      );
      const nextZone = yRatioToTextZone(yRatio);
      setDraggingZone(nextZone);

      const { activeScene } = resolveFrameState(
        project,
        effectiveScenes,
        playheadRef.current,
        totalDurationMs,
      );
      const sourceScene = activeScene
        ? project.scenes.find((sc) => sc.id === activeScene.id)
        : undefined;
      if (sourceScene && sourceScene.textZone !== nextZone) {
        updateScene(sourceScene.id, { textZone: nextZone });
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const isInlineMobileTouch = isMobileStage && !fullscreen && e.pointerType === "touch";
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was not acquired
    }
    const dx = drag.lastX - drag.startX;
    const dy = drag.lastY - drag.startY;
    const wasTap = !drag.didDragZone && drag.maxDist < 8;
    const didDragZone = drag.didDragZone;
    dragRef.current = null;
    setDraggingZone(null);

    if (isFlyerMode) {
      if (flyer && isInlineMobileTouch && wasTap) {
        commitFlyerFocalFromPointer(e);
      }
      setIsDraggingFlyerFocal(false);
      return;
    }

    if (isCarouselMode) {
      if (!didDragZone && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0 && activeCarouselIndex < carouselDeck.slides.length - 1) {
          const nextSlide = carouselDeck.slides[activeCarouselIndex + 1];
          if (nextSlide) selectCarouselSlide(nextSlide.id);
        } else if (dx > 0 && activeCarouselIndex > 0) {
          const prevSlide = carouselDeck.slides[activeCarouselIndex - 1];
          if (prevSlide) selectCarouselSlide(prevSlide.id);
        }
      }
      return;
    }

    if (wasTap) {
      clearAudition();
      togglePlayback();
    }
  };

  const handleCanvasPointerCancel = () => {
    dragRef.current = null;
    setDraggingZone(null);
    setIsDraggingFlyerFocal(false);
  };

  const canvasTouchAction =
    fullscreen || isDraggingFlyerFocal || Boolean(draggingZone)
      ? "none"
      : isMobileStage
        ? "pan-y"
        : "none";

  const previewLabel = isId ? "Pratinjau" : "Preview";
  const expandLabel = mobileExpanded
    ? isId
      ? "Tutup"
      : "Hide"
    : isId
      ? "Buka"
      : "Show";
  const showMobileFab = isMobileStage && !fullscreen && !isFullscreenMounted && !activeDrawer;

  const mobileFabElement = showMobileFab ? (
    <button
      type="button"
      onClick={() => setFullscreen(true)}
      className="neu-keycap-primary cinema-mobile-fab text-sm font-semibold"
      aria-label={isId ? "Buka pratinjau layar penuh" : "Open fullscreen preview"}
    >
      <Eye size={16} strokeWidth={2.2} aria-hidden="true" />
      <span>{previewLabel}</span>
    </button>
  ) : null;

  return (
    <>
    <aside
      className={`cinema-sticky${isFullscreenMounted ? " cinema-sticky--fullscreen" : " motion-stage-enter"}`}
      aria-label={`${activeAspect} Live Cinema Stage`}
    >
      {/* Compact ~56px Collapsible Preview Header Bar on Mobile / Tablet (<= 1024px) */}
      {isMobileStage && !isFullscreenMounted && (
        <div
          className={`neu-raised-sm px-2 sm:px-3 py-1.5 rounded-2xl flex items-center justify-between gap-1.5 sm:gap-2 min-h-[56px]${
            mobileExpanded ? " mb-2.5" : ""
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {!isStaticStageMode && (
              <button
                type="button"
                onClick={() => {
                  clearAudition();
                  togglePlayback();
                }}
                className="neu-keycap-primary shrink-0 w-11 h-11 min-w-[44px] min-h-[44px] sm:w-9 sm:h-9 sm:min-w-[36px] sm:min-h-[36px] p-0"
                style={{ borderRadius: "var(--radius-sm)" }}
                aria-label={isPlaying ? copy.stage.pause : copy.stage.play}
                title={isPlaying ? copy.stage.pause : copy.stage.play}
              >
                {isPlaying ? (
                  <Pause size={16} strokeWidth={2.2} />
                ) : (
                  <Play size={16} strokeWidth={2.2} />
                )}
              </button>
            )}

            <span
              className="font-mono-tabular text-xs font-semibold px-2 py-1 rounded-full shrink-0"
              style={{
                background: "var(--surface-recessed)",
                color: "var(--ink-primary)",
              }}
            >
              {activeAspect}
            </span>

            {isFlyerMode && flyer ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="neu-led neu-led--sm neu-led--accent shrink-0" aria-hidden="true" />
                <span
                  className="text-xs font-semibold truncate"
                  style={{ color: "var(--ink-primary)" }}
                  title={copy.flyer.layouts[flyer.layoutId].title}
                >
                  {copy.flyer.layouts[flyer.layoutId].title}
                </span>
              </div>
            ) : isCarouselMode ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="font-mono-tabular text-xs font-semibold shrink-0"
                  style={{ color: "var(--ink-primary)" }}
                >
                  S{activeCarouselIndex + 1}/{carouselDeck.slides.length}
                </span>
                {activeCarouselSlide && (
                  <span
                    className="hidden sm:inline text-xs font-medium truncate"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    · {copy.carousel.slideRoles[activeCarouselSlide.role]}
                  </span>
                )}
              </div>
            ) : (
              <span
                className="hidden min-[380px]:inline font-mono-tabular text-xs font-semibold truncate"
                style={{ color: "var(--ink-secondary)" }}
              >
                {formatTimecode(currentTimeMs)}
                <span className="hidden sm:inline" style={{ color: "var(--ink-faint)" }}>
                  {" "}
                  / {formatTimecode(totalDurationMs)}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Compact Undo/Redo on < 640px (hidden in TopDeckBar Row 1 to prevent overflow) */}
            <div
              className="inline-flex sm:hidden items-center gap-1 shrink-0"
              role="group"
              aria-label="History"
            >
              <button
                type="button"
                className="neu-keycap shrink-0 w-11 h-11 min-w-[44px] min-h-[44px] p-0"
                style={{ borderRadius: "var(--radius-sm)" }}
                disabled={!canUndo}
                onClick={undo}
                title={copy.topBar.undoTooltip}
                aria-label={copy.topBar.undoTooltip}
              >
                <Undo2 size={15} strokeWidth={2} />
              </button>
              <button
                type="button"
                className="neu-keycap shrink-0 w-11 h-11 min-w-[44px] min-h-[44px] p-0"
                style={{ borderRadius: "var(--radius-sm)" }}
                disabled={!canRedo}
                onClick={redo}
                title={copy.topBar.redoTooltip}
                aria-label={copy.topBar.redoTooltip}
              >
                <Redo2 size={15} strokeWidth={2} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMobileExpanded((prev) => !prev)}
              aria-expanded={mobileExpanded}
              aria-controls="mobile-cinema-preview-body"
              className="neu-keycap shrink-0 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[36px] px-0 sm:px-2.5 py-0 text-xs font-semibold"
              style={{ borderRadius: "var(--radius-sm)" }}
              title={
                mobileExpanded
                  ? isId
                    ? "Ciutkan pratinjau"
                    : "Collapse inline preview"
                  : isId
                    ? "Tampilkan pratinjau"
                    : "Expand inline preview"
              }
              aria-label={
                mobileExpanded
                  ? isId
                    ? "Ciutkan pratinjau"
                    : "Collapse inline preview"
                  : isId
                    ? "Tampilkan pratinjau"
                    : "Expand inline preview"
              }
            >
              {mobileExpanded ? (
                <ChevronUp size={16} strokeWidth={2.1} />
              ) : (
                <ChevronDown size={16} strokeWidth={2.1} />
              )}
              <span className="hidden sm:inline">{expandLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="neu-keycap shrink-0 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[36px] px-0 sm:px-3 py-0 text-xs font-semibold"
              style={{ borderRadius: "var(--radius-sm)" }}
              title={previewLabel}
              aria-label={isId ? "Buka pratinjau layar penuh" : "Open fullscreen preview"}
            >
              <Maximize2 size={15} strokeWidth={1.9} />
              <span className="hidden sm:inline">{previewLabel}</span>
            </button>
          </div>
        </div>
      )}

      {/* Keeps the SINGLE <canvas id="studio-preview-canvas"> permanently mounted in DOM */}
      <div
        id="mobile-cinema-preview-body"
        className="cinema-collapsible-body"
        data-collapsed={isCollapsedOnMobile ? "true" : "false"}
        aria-hidden={isCollapsedOnMobile || undefined}
        inert={isCollapsedOnMobile ? true : undefined}
      >
      {/* Recessed Cinema Well (elevates in-place to math-locked fullscreen modal without unmounting <canvas>) */}
      <div
        className={
          isFullscreenMounted
            ? "cinema-fullscreen-overlay motion-backdrop"
            : "neu-inset p-3 sm:p-4"
        }
        data-phase={isFullscreenMounted ? fullscreenMount.phase : undefined}
        style={isFullscreenMounted ? undefined : { borderRadius: "var(--radius-lg)" }}
        role={isFullscreenMounted ? "dialog" : undefined}
        aria-modal={isFullscreenMounted ? true : undefined}
        aria-label={isFullscreenMounted ? `Fullscreen ${activeAspect} preview` : undefined}
        onClick={(e) => {
          if (fullscreen && e.target === e.currentTarget) {
            setFullscreen(false);
          }
        }}
      >
        {isFullscreenMounted && (
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="neu-keycap cinema-fullscreen-close text-sm"
            aria-label={copy.stage.exitFullscreen}
          >
            <Minimize2 size={15} strokeWidth={1.8} />
            <span>
              {copy.stage.exitFullscreen}
              <span className="hidden sm:inline"> · Esc</span>
            </span>
          </button>
        )}

        {/* Sculpted Matte Bezel Dynamic Aspect Canvas Stage */}
        <div
          data-aspect={activeAspect}
          data-phase={isFullscreenMounted ? fullscreenMount.phase : undefined}
          className={`cinema-stage-bezel${isFullscreenMounted ? " cinema-stage-bezel--fullscreen motion-modal" : ""}`}
        >
          <canvas
            id="studio-preview-canvas"
            ref={canvasRef}
            width={canvasW}
            height={canvasH}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerCancel}
            onPointerEnter={() => setIsCanvasHovered(true)}
            onPointerLeave={() => setIsCanvasHovered(false)}
            className={`w-full h-full block select-none${isStaticStageMode && isCanvasSettling ? " motion-canvas-settle" : ""}`}
            style={{
              cursor: isFlyerMode
                ? "crosshair"
                : draggingZone
                  ? "ns-resize"
                  : "pointer",
              touchAction: canvasTouchAction,
            }}
            aria-label={
              isFlyerMode && flyer
                ? `Live ${activeAspect} single property flyer preview (${copy.flyer.layouts[flyer.layoutId].title}). Click or drag to reposition the hero photo focal point.`
                : isCarouselMode
                  ? `Live ${activeAspect} carousel slide ${activeCarouselIndex + 1} of ${carouselDeck.slides.length} preview. Swipe horizontally to navigate slides or drag vertically to position text.`
                  : `Live ${activeAspect} property video canvas preview. Drag vertically to position text, or click to play.`
            }
          />

          {/* Interactive Focal-Point Crosshair Reticle in Single Flyer Mode */}
          {isFlyerMode && flyer && (isCanvasHovered || isDraggingFlyerFocal) && (
            <div
              className="focal-reticle"
              style={{
                left: `${activeFlyerFocal.x * 100}%`,
                top: `${activeFlyerFocal.y * 100}%`,
                opacity: isDraggingFlyerFocal ? 1 : 0.78,
                transition: isDraggingFlyerFocal ? "none" : "opacity 160ms ease",
              }}
              aria-hidden="true"
            />
          )}

          {/* Subtle Live Focal-Point Readout while Dragging in Flyer Mode */}
          {isFlyerMode && flyer && isDraggingFlyerFocal && (
            <div
              role="status"
              className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full font-mono-tabular text-xs font-semibold whitespace-nowrap"
              style={{
                background: "var(--accent-primary)",
                color: "#FFFFFF",
                boxShadow: "0 6px 16px rgba(24, 24, 27, 0.35)",
              }}
            >
              X {Math.round(activeFlyerFocal.x * 100)}% · Y {Math.round(activeFlyerFocal.y * 100)}%
            </div>
          )}

          {/* Subtle Live Text Position Pill while Dragging Vertically */}
          {!isFlyerMode && draggingZone && (
            <div
              role="status"
              className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap"
              style={{
                background: "var(--accent-primary)",
                color: "#FFFFFF",
                boxShadow: "0 6px 16px rgba(24, 24, 27, 0.35)",
              }}
            >
              {copy.scenes.positionLabel}: {copy.scenes.positions[draggingZone]}
            </div>
          )}

          {/* Subtle Hover Hint Pill (Zero Clutter when Idle or Playing) */}
          {isFlyerMode
            ? isCanvasHovered && !isDraggingFlyerFocal && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap max-w-[calc(100%-16px)] truncate"
                  style={{
                    background: "rgba(24, 24, 27, 0.78)",
                    color: "#FFFFFF",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  {copy.flyer.stageFocalHint}
                </div>
              )
            : isCarouselMode
            ? isCanvasHovered && !draggingZone && carouselDeck.slides.length > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap max-w-[calc(100%-16px)] truncate"
                  style={{
                    background: "rgba(24, 24, 27, 0.78)",
                    color: "#FFFFFF",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  {uiLanguage === "id"
                    ? "Geser ← / → ganti slide · Tarik vertikal atur teks"
                    : "Swipe ← / → to flip slides · Drag vertically for text"}
                </div>
              )
            : isCanvasHovered && !isPlaying && !draggingZone && effectiveScenes.length > 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap max-w-[calc(100%-16px)] truncate"
                  style={{
                    background: "rgba(24, 24, 27, 0.78)",
                    color: "#FFFFFF",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    backdropFilter: "blur(6px)",
                  }}
                >
                  {copy.stage.hoverHint}
                </div>
              )}
        </div>

        {/* Clean Transport Controls */}
        <div
          data-phase={isFullscreenMounted ? fullscreenMount.phase : undefined}
          className={
            isFullscreenMounted
              ? "cinema-fullscreen-controls motion-modal space-y-2.5"
              : "mt-3.5 space-y-3"
          }
        >
          {isFlyerMode && flyer ? (
            <div className="space-y-2.5">
              {/* Read-only active Flyer layout badge */}
              <div
                className="neu-raised-sm px-3 py-2 flex items-center justify-between gap-2 min-w-0"
                style={{ borderRadius: "var(--radius-sm)", minHeight: 38 }}
                aria-live="polite"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="neu-led neu-led--sm neu-led--accent shrink-0" aria-hidden="true" />
                  <span
                    className="text-xs font-semibold truncate"
                    style={{ color: "var(--ink-primary)" }}
                    title={copy.flyer.layouts[flyer.layoutId].title}
                  >
                    {copy.flyer.layouts[flyer.layoutId].title}
                  </span>
                </div>
                <span
                  className="font-mono-tabular text-xs font-semibold shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {canvasW}×{canvasH}
                </span>
              </div>

              {/* Quick 4:5 | 1:1 | 9:16 Format Switch + Fullscreen Toggle */}
              <div className="flex items-center justify-between gap-2">
                <div className="neu-track" role="group" aria-label={copy.flyer.formatLabel}>
                  {FLYER_FORMAT_OPTIONS.map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      className="neu-track-item font-mono-tabular text-xs font-semibold min-h-[40px] sm:min-h-[32px] px-2.5 py-1"
                      aria-pressed={flyer.format === fmt}
                      onClick={() => updateFlyerConfig({ format: fmt }, false)}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setFullscreen((v) => !v)}
                  className="neu-keycap shrink-0 w-11 h-11 min-h-[44px] sm:w-10 sm:h-10 sm:min-h-[40px] p-0"
                  style={{
                    borderRadius: "var(--radius-sm)",
                  }}
                  aria-label={fullscreen ? copy.stage.exitFullscreen : copy.stage.fullscreen}
                  title={fullscreen ? `${copy.stage.exitFullscreen} (Esc)` : copy.stage.fullscreen}
                >
                  {fullscreen ? (
                    <Minimize2 size={17} strokeWidth={1.8} />
                  ) : (
                    <Maximize2 size={17} strokeWidth={1.8} />
                  )}
                </button>
              </div>
            </div>
          ) : isCarouselMode ? (
            <>
              {/* Carousel Swipe Transport Row: Prev + Slide Counter (with S1↔S2 tag) + Next */}
              <div className="flex items-center gap-1.5 max-w-full min-w-0">
                <button
                  type="button"
                  disabled={activeCarouselIndex <= 0}
                  onClick={() => {
                    const prevSlide = carouselDeck.slides[activeCarouselIndex - 1];
                    if (prevSlide) selectCarouselSlide(prevSlide.id);
                  }}
                  className="neu-keycap shrink-0 text-xs font-semibold min-h-[44px] sm:min-h-[40px] px-2.5 py-0"
                  style={{
                    borderRadius: "var(--radius-sm)",
                  }}
                  aria-label={copy.carousel.prevSlideBtn}
                  title={`${copy.carousel.prevSlideBtn} (←)`}
                >
                  <span aria-hidden="true">←</span>
                  <span>{uiLanguage === "id" ? "Kembali" : "Prev"}</span>
                </button>

                <div
                  className="neu-raised-sm flex-1 min-w-0 overflow-hidden flex items-center justify-center gap-1.5 px-2 py-1 min-h-[44px] sm:min-h-[40px]"
                  style={{ borderRadius: "var(--radius-sm)" }}
                  aria-live="polite"
                  title={isSeamlessSplitOnActiveSlide ? copy.carousel.seamlessSplitHint : undefined}
                >
                  <span
                    className="font-mono-tabular text-xs font-semibold whitespace-nowrap"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    S{activeCarouselIndex + 1}/{carouselDeck.slides.length}
                  </span>
                  {isSeamlessSplitOnActiveSlide && (
                    <span
                      className="carousel-panorama-link"
                      style={{ padding: "1px 6px", minHeight: 22 }}
                      title={copy.carousel.seamlessSplitHint}
                    >
                      S1↔S2
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={activeCarouselIndex >= carouselDeck.slides.length - 1}
                  onClick={() => {
                    const nextSlide = carouselDeck.slides[activeCarouselIndex + 1];
                    if (nextSlide) selectCarouselSlide(nextSlide.id);
                  }}
                  className="neu-keycap shrink-0 text-xs font-semibold min-h-[44px] sm:min-h-[40px] px-2.5 py-0"
                  style={{
                    borderRadius: "var(--radius-sm)",
                  }}
                  aria-label={copy.carousel.nextSlideBtn}
                  title={`${copy.carousel.nextSlideBtn} (→)`}
                >
                  <span>{uiLanguage === "id" ? "Lanjut" : "Next"}</span>
                  <span aria-hidden="true">→</span>
                </button>
              </div>

              {/* Carousel Format Switch (4:5 | 9:16) + Active Slide Role + Fullscreen Toggle */}
              <div className="flex items-center justify-between gap-2">
                <div className="neu-track" role="group" aria-label={copy.carousel.formatLabel}>
                  {CAROUSEL_FORMAT_OPTIONS.map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      className="neu-track-item font-mono-tabular text-xs font-semibold min-h-[40px] sm:min-h-[30px] px-2.5 py-1"
                      aria-pressed={carouselDeck.previewFormat === fmt}
                      onClick={() => updateCarouselDeckConfig({ previewFormat: fmt })}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>

                {activeCarouselSlide && (
                  <span
                    className="text-xs font-semibold truncate px-1"
                    style={{ color: "var(--ink-secondary)" }}
                    title={copy.carousel.slideRoles[activeCarouselSlide.role]}
                  >
                    {copy.carousel.slideRoles[activeCarouselSlide.role]}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setFullscreen((v) => !v)}
                  className="neu-keycap shrink-0 w-11 h-11 min-h-[44px] sm:w-10 sm:h-10 sm:min-h-[40px] p-0"
                  style={{
                    borderRadius: "var(--radius-sm)",
                  }}
                  aria-label={fullscreen ? copy.stage.exitFullscreen : copy.stage.fullscreen}
                  title={fullscreen ? `${copy.stage.exitFullscreen} (Esc)` : copy.stage.fullscreen}
                >
                  {fullscreen ? (
                    <Minimize2 size={17} strokeWidth={1.8} />
                  ) : (
                    <Maximize2 size={17} strokeWidth={1.8} />
                  )}
                </button>
              </div>

              {/* Quick S1..SN Slide Jump Pills inside Fullscreen Overlay */}
              {isFullscreenMounted && carouselDeck.slides.length > 0 && (
                <div
                  className="oh-scroll-track flex items-center justify-start sm:justify-center gap-1 pt-0.5"
                  aria-label="Quick carousel slide jump"
                >
                  {carouselDeck.slides.map((slide, idx) => {
                    const isActive = activeCarouselSlide?.id === slide.id;
                    const showSeam =
                      idx === 0 &&
                      carouselDeck.seamlessSplitPair &&
                      carouselDeck.slides.length >= 2;
                    return (
                      <div key={slide.id} className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => selectCarouselSlide(slide.id)}
                          aria-pressed={isActive}
                          title={`S${idx + 1}: ${slide.headlineText || copy.carousel.slideRoles[slide.role]}`}
                          className="font-mono-tabular text-xs font-semibold shrink-0 cursor-pointer border transition-colors h-9 min-w-[36px] sm:h-[26px] sm:min-w-0 px-2.5 sm:px-2"
                          style={{
                            borderRadius: "var(--radius-sm)",
                            background: isActive ? "var(--accent-primary)" : "var(--surface-recessed)",
                            color: isActive ? "#FFFFFF" : "var(--ink-secondary)",
                            borderColor: isActive ? "transparent" : "rgba(255, 255, 255, 0.7)",
                          }}
                        >
                          S{idx + 1}
                        </button>
                        {showSeam && (
                          <span
                            className="font-mono-tabular text-xs font-bold select-none"
                            style={{ color: "var(--accent-ink-on-soft)" }}
                            aria-hidden="true"
                          >
                            ↔
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Row 1: Play/Pause + Readable 14px Timecode + Mute/Fullscreen */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                clearAudition();
                togglePlayback();
              }}
              className="neu-keycap-primary shrink-0 w-11 h-11 min-h-[44px] sm:w-[42px] sm:h-[42px] sm:min-h-[42px] p-0"
              style={{
                borderRadius: "var(--radius-sm)",
              }}
              aria-label={isPlaying ? copy.stage.pause : copy.stage.play}
              title={isPlaying ? `${copy.stage.pause} (Space)` : `${copy.stage.play} (Space)`}
            >
              {isPlaying ? (
                <Pause size={18} strokeWidth={2.2} />
              ) : (
                <Play size={18} strokeWidth={2.2} />
              )}
            </button>

            <div
              className="neu-raised-sm flex-1 flex items-center justify-center px-3 py-2 min-h-[44px] sm:min-h-[42px]"
              style={{ borderRadius: "var(--radius-sm)" }}
            >
              <span
                className="font-mono-tabular text-sm font-semibold"
                style={{ color: "var(--ink-primary)" }}
              >
                {formatTimecode(currentTimeMs)}
              </span>
              <span
                className="font-mono-tabular text-sm mx-1.5"
                style={{ color: "var(--ink-faint)" }}
              >
                /
              </span>
              <span
                className="font-mono-tabular text-sm font-medium"
                style={{ color: "var(--ink-secondary)" }}
              >
                {formatTimecode(totalDurationMs)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setMuted(!muted)}
              className="neu-keycap shrink-0 w-11 h-11 min-h-[44px] sm:w-10 sm:h-[42px] sm:min-h-[42px] p-0"
              style={{
                borderRadius: "var(--radius-sm)",
              }}
              aria-label={muted ? copy.stage.unmute : copy.stage.mute}
              aria-pressed={muted}
              title={muted ? copy.stage.unmute : copy.stage.mute}
            >
              {muted ? (
                <VolumeX size={17} strokeWidth={1.8} />
              ) : (
                <Volume2 size={17} strokeWidth={1.8} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="neu-keycap shrink-0 w-11 h-11 min-h-[44px] sm:w-10 sm:h-[42px] sm:min-h-[42px] p-0"
              style={{
                borderRadius: "var(--radius-sm)",
              }}
              aria-label={fullscreen ? copy.stage.exitFullscreen : copy.stage.fullscreen}
              title={fullscreen ? `${copy.stage.exitFullscreen} (Esc)` : copy.stage.fullscreen}
            >
              {fullscreen ? (
                <Minimize2 size={17} strokeWidth={1.8} />
              ) : (
                <Maximize2 size={17} strokeWidth={1.8} />
              )}
            </button>
          </div>

          {/* Row 2: Clean Scrub Bar with Scene Ticks */}
          <div className="relative pt-1 pb-1">
            <div
              className="relative h-2.5 rounded-full overflow-hidden pointer-events-none"
              style={{ background: "var(--surface-recessed)", boxShadow: "var(--neu-inset)" }}
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${progressPct}%`,
                  background: "var(--accent-primary)",
                }}
              />
              {sceneTickPercents.map((pct, idx) => (
                <span
                  key={idx}
                  className="absolute top-0 bottom-0 w-px"
                  style={{
                    left: `${pct}%`,
                    background: "rgba(24, 24, 27, 0.28)",
                  }}
                />
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={totalDurationMs}
              step={50}
              value={Math.round(currentTimeMs)}
              onChange={(e) => {
                const next = Number(e.target.value);
                playheadRef.current = next;
                if (isPlaying) {
                  studioAudioMixer.stopTimelinePlayback();
                }
                clearAudition();
                setCurrentTimeMs(next);
              }}
              onPointerUp={() => {
                if (isPlaying) {
                  void studioAudioMixer.startTimelinePlayback(
                    projectRef.current,
                    playheadRef.current,
                    { endMs: auditionEndRef.current ?? undefined, muted: mutedRef.current },
                  );
                }
              }}
              aria-label="Scrub video playhead"
              className="neu-fader absolute inset-x-0 opacity-0 cursor-pointer h-10 sm:h-[22px] -top-3 sm:-top-1"
            />
          </div>

          {/* Row 3: Compact Aspect Switch + Karaoke Toggle + Subtitles + Safe Guide + Hook A/B/C */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="neu-track" role="group" aria-label={copy.concept.aspectRatioTitle}>
              {ASPECT_RATIO_OPTIONS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className="neu-track-item font-mono-tabular text-xs font-semibold min-h-[40px] sm:min-h-[30px] px-2 py-1"
                  aria-pressed={aspectRatio === ratio}
                  onClick={() => setAspectRatio(ratio)}
                >
                  {ratio}
                </button>
              ))}
            </div>

            {activeMode !== "scenes" && project.enableAbHooks && project.hookVariants.length > 0 && (
              <div className="neu-track" role="group" aria-label="Opening Hook Variant">
                {(["A", "B", "C"] as HookVariantId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="neu-track-item font-mono-tabular text-xs font-semibold min-h-[40px] sm:min-h-[30px] px-2 py-1"
                    aria-pressed={project.activeHookId === id}
                    onClick={() => setActiveHookId(id)}
                  >
                    {id}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5"
              onClick={cycleCaptionSize}
              title={`${copy.stage.subtitles} (Off / S / M / L)`}
            >
              <Subtitles size={14} strokeWidth={1.8} />
              <span>{copy.stage.subtitles}:</span>
              <span className="font-mono-tabular font-semibold">
                {project.captionSize === "off" && uiLanguage === "id"
                  ? "Mati"
                  : CAPTION_LABELS[project.captionSize]}
              </span>
            </button>

            <button
              type="button"
              className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5"
              aria-pressed={isKaraokeActive}
              data-active={isKaraokeActive}
              onClick={() => {
                if (project.captionSize === "off") {
                  setCaptionSize("medium");
                  setCaptionStyle("karaoke");
                } else {
                  setCaptionStyle(activeCaptionStyle === "karaoke" ? "sentence" : "karaoke");
                }
              }}
              title={copy.scenes.captionStyleTitle}
            >
              <Sparkles size={14} strokeWidth={1.8} />
              <span>{copy.stage.karaokeToggleLabel}</span>
            </button>

            <button
              type="button"
              className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5"
              aria-pressed={safeZoneActive}
              data-active={safeZoneActive}
              onClick={toggleSafeZoneHud}
              title={copy.stage.safeGuide}
            >
              <Shield size={14} strokeWidth={1.8} />
              <span>{copy.stage.safeGuide}</span>
            </button>
          </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Quick Jump Strip: Hidden for standalone Single Flyer; S1..SN Slide Pills in Carousel mode, or Quick Scene Jump Strip on non-Scenes video modes */}
      {isFlyerMode ? null : isCarouselMode ? (
        carouselDeck.slides.length > 0 && (
          <div
            className="mt-2.5 neu-raised-sm px-2.5 py-1.5 flex items-center justify-between gap-2"
            style={{ borderRadius: "var(--radius-md)", minHeight: 38 }}
            aria-label="Quick carousel slide jump"
          >
            <div className="oh-scroll-track flex items-center gap-1 min-w-0">
              {carouselDeck.slides.map((slide, idx) => {
                const isActive = activeCarouselSlide?.id === slide.id;
                const showSeam =
                  idx === 0 &&
                  carouselDeck.seamlessSplitPair &&
                  carouselDeck.slides.length >= 2;
                return (
                  <div key={slide.id} className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => selectCarouselSlide(slide.id)}
                      aria-pressed={isActive}
                      title={`S${idx + 1}: ${slide.headlineText || copy.carousel.slideRoles[slide.role]}`}
                      className="font-mono-tabular text-xs font-semibold shrink-0 cursor-pointer border transition-colors h-9 min-w-[36px] sm:h-[26px] sm:min-w-0 px-2.5 sm:px-2"
                      style={{
                        borderRadius: "var(--radius-sm)",
                        background: isActive ? "var(--accent-primary)" : "var(--surface-recessed)",
                        color: isActive ? "#FFFFFF" : "var(--ink-secondary)",
                        borderColor: isActive ? "transparent" : "rgba(255, 255, 255, 0.7)",
                      }}
                    >
                      S{idx + 1}
                    </button>
                    {showSeam && (
                      <span
                        className="font-mono-tabular text-xs font-bold select-none"
                        style={{ color: "var(--accent-ink-on-soft)" }}
                        aria-hidden="true"
                        title={copy.carousel.seamlessSplitLabel}
                      >
                        ↔
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <span
              className="font-mono-tabular text-xs font-semibold shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {carouselDeck.previewFormat}
            </span>
          </div>
        )
      ) : (
        activeMode !== "scenes" && effectiveScenes.length > 0 && (
          <div
            className="mt-2.5 neu-raised-sm px-2.5 py-1.5 flex items-center justify-between gap-2"
            style={{ borderRadius: "var(--radius-md)", minHeight: 38 }}
            aria-label="Quick scene jump"
          >
            <div className="oh-scroll-track flex items-center gap-1 min-w-0">
              {effectiveScenes.map((scene, idx) => {
                const isActive = activeSceneIdAtPlayhead === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => selectScene(scene.id, true)}
                    aria-pressed={isActive}
                    title={`S${idx + 1}: ${scene.headlineText || copy.beatRoles[scene.beatRole]}`}
                    className="font-mono-tabular text-xs font-semibold shrink-0 cursor-pointer border transition-colors h-9 min-w-[36px] sm:h-[26px] sm:min-w-0 px-2.5 sm:px-2"
                    style={{
                      borderRadius: "var(--radius-sm)",
                      background: isActive ? "var(--accent-primary)" : "var(--surface-recessed)",
                      color: isActive ? "#FFFFFF" : "var(--ink-secondary)",
                      borderColor: isActive ? "transparent" : "rgba(255, 255, 255, 0.7)",
                    }}
                  >
                    S{idx + 1}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setMode("scenes")}
              className="text-xs font-semibold shrink-0 cursor-pointer border transition-colors h-9 sm:h-[26px] px-2.5"
              style={{
                borderRadius: "var(--radius-sm)",
                background: "var(--surface-raised)",
                color: "var(--accent-ink-on-soft)",
                borderColor: "rgba(217, 78, 40, 0.28)",
              }}
              title={copy.stage.editScenesBtn}
            >
              {copy.stage.editScenesBtn} →
            </button>
          </div>
        )
      )}
      </div>
    </aside>
    {mobileFabElement && typeof document !== "undefined" && document.body
      ? createPortal(mobileFabElement, document.body)
      : mobileFabElement}
    </>
  );
}
