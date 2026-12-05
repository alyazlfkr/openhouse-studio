import { useEffect, useMemo, useRef, useState } from "react";
import {
  Copy,
  Film,
  Image as ImageIcon,
  Layers,
  Play,
  Plus,
  Scissors,
  Trash2,
} from "lucide-react";
import { applyHookVariantToScenes } from "@revs/core-engine";
import type {
  HookVariantId,
  LookId,
  MediaAsset,
  TimelineShot,
} from "@revs/shared-types";
import { formatDurationShort, getUiCopy } from "../lib/i18n.ts";
import { useStudioStore, type ScenePacingMode } from "../store/studio-store.ts";

export interface InteractiveStoryboardProps {
  onRequestSwapClip?: (sceneId: string) => void;
  compact?: boolean;
}

interface DropIndicator {
  index: number;
  side: "before" | "after";
}

interface ResizeState {
  sceneId: string;
  startX: number;
  startDurationMs: number;
  draftDurationMs: number;
}

interface HoverScrubState {
  sceneId: string;
  ratio: number;
  timeMs: number;
  offsetMs: number;
  shotId: string | null;
  shotIndex: number;
}

const ASSET_MIME = "application/x-revs-asset-id";
const SCENE_MIME = "application/x-revs-scene-index";

const QUICK_LOOK_OPTIONS: readonly { id: LookId; label: string }[] = [
  { id: "luxury-editorial", label: "Atelier" },
  { id: "clean-modern", label: "Bento" },
  { id: "flash-promo", label: "Swiss" },
];

function clampDurationMs(ms: number): number {
  const snapped = Math.round(ms / 100) * 100;
  return Math.max(1500, Math.min(8000, snapped));
}

function ThumbnailMedia({ asset }: { asset?: MediaAsset }) {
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
    <div className="w-full h-full flex items-center justify-center text-white/60">
      {asset?.kind === "video" ? <Film size={18} /> : <ImageIcon size={18} />}
    </div>
  );
}

export function InteractiveStoryboard({
  onRequestSwapClip,
  compact = false,
}: InteractiveStoryboardProps) {
  const project = useStudioStore((s) => s.activeProject);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const selectedSceneId = useStudioStore((s) => s.selectedSceneId);
  const selectedShotId = useStudioStore((s) => s.selectedShotId);
  const scenePacingMode = useStudioStore((s) => s.scenePacingMode);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const currentTimeMs = useStudioStore((s) => s.currentTimeMs);

  const auditionScene = useStudioStore((s) => s.auditionScene);
  const selectScene = useStudioStore((s) => s.selectScene);
  const setCurrentTimeMs = useStudioStore((s) => s.setCurrentTimeMs);
  const setScenePacingMode = useStudioStore((s) => s.setScenePacingMode);
  const setLookId = useStudioStore((s) => s.setLookId);
  const setActiveHookId = useStudioStore((s) => s.setActiveHookId);
  const reorderScenes = useStudioStore((s) => s.reorderScenes);
  const duplicateScene = useStudioStore((s) => s.duplicateScene);
  const assignAssetToScene = useStudioStore((s) => s.assignAssetToScene);
  const resizeSceneDuration = useStudioStore((s) => s.resizeSceneDuration);
  const addScene = useStudioStore((s) => s.addScene);
  const removeScene = useStudioStore((s) => s.removeScene);

  const copy = getUiCopy(uiLanguage);
  const isId = uiLanguage === "id";
  const pacingOptions: readonly { id: ScenePacingMode; label: string; title: string }[] = [
    {
      id: "calm",
      label: copy.scenes.pacingCalm,
      title: isId ? "Ritme tenang (1 shot per adegan)" : "Calm pacing (1 shot per scene)",
    },
    {
      id: "balanced",
      label: copy.scenes.pacingBalanced,
      title: isId ? "Potongan multi-shot seimbang" : "Balanced multi-shot cuts",
    },
    {
      id: "fast",
      label: copy.scenes.pacingFast,
      title: isId ? "Potongan montase cepat" : "Fast montage cuts",
    },
  ];

  const [dragSceneIdx, setDragSceneIdx] = useState<number | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);
  const [assetDropSceneId, setAssetDropSceneId] = useState<string | null>(null);
  const [hoveredSceneId, setHoveredSceneId] = useState<string | null>(null);
  const [hoverScrub, setHoverScrub] = useState<HoverScrubState | null>(null);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);

  const resizeRef = useRef<ResizeState | null>(null);
  const lastCommittedDurationRef = useRef<number | null>(null);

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

  const assetById = useMemo(
    () => new Map(project.assets.map((asset) => [asset.id, asset])),
    [project.assets],
  );

  const shotsBySceneId = useMemo(() => {
    const map = new Map<string, TimelineShot[]>();
    for (const shot of project.shots) {
      const list = map.get(shot.sceneId);
      if (list) {
        list.push(shot);
      } else {
        map.set(shot.sceneId, [shot]);
      }
    }
    return map;
  }, [project.shots]);

  const sceneSegments = useMemo(() => {
    let cursor = 0;
    return effectiveScenes.map((scene) => {
      const sceneShots = shotsBySceneId.get(scene.id) ?? [];
      const startMs = sceneShots[0]?.timelineStartMs ?? cursor;
      const endMs =
        sceneShots[sceneShots.length - 1]?.timelineEndMs ?? startMs + scene.durationMs;
      cursor = endMs;
      return {
        id: scene.id,
        startMs,
        endMs,
        durationMs: Math.max(500, endMs - startMs),
      };
    });
  }, [effectiveScenes, shotsBySceneId]);

  const segmentById = useMemo(
    () => new Map(sceneSegments.map((seg) => [seg.id, seg])),
    [sceneSegments],
  );

  const totalDurationMs = useMemo(() => {
    if (sceneSegments.length === 0) return 0;
    return sceneSegments[sceneSegments.length - 1].endMs;
  }, [sceneSegments]);

  const isResizing = resizeState !== null;

  // Live pointer drag for right-edge duration handle
  useEffect(() => {
    if (!isResizing) return;

    const onPointerMove = (e: PointerEvent) => {
      const curr = resizeRef.current;
      if (!curr) return;
      const dx = e.clientX - curr.startX;
      const nextDuration = clampDurationMs(curr.startDurationMs + dx * 25);
      const updated: ResizeState = { ...curr, draftDurationMs: nextDuration };
      resizeRef.current = updated;
      setResizeState(updated);
      if (lastCommittedDurationRef.current !== nextDuration) {
        lastCommittedDurationRef.current = nextDuration;
        resizeSceneDuration(curr.sceneId, nextDuration);
      }
    };

    const onPointerUp = () => {
      resizeRef.current = null;
      lastCommittedDurationRef.current = null;
      setResizeState(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [isResizing, resizeSceneDuration]);

  const clearDragStates = () => {
    setDragSceneIdx(null);
    setDropIndicator(null);
    setAssetDropSceneId(null);
  };

  const cardWidthClass = compact ? "w-[86px]" : "w-[132px] sm:w-[108px]";

  return (
    <div
      className={compact ? "mt-3" : "space-y-2"}
      role="region"
      aria-label="Interactive scene storyboard"
    >
      {/* Top Director Bar: Summary + Quick Look Switcher + Shot Pacing + Hook A/B/C (!compact) */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold font-mono-tabular max-w-full"
              style={{
                background: "var(--surface-raised)",
                border: "1px solid var(--border-subtle)",
                color: "var(--ink-secondary)",
                boxShadow: "var(--neu-raised-sm)",
              }}
            >
              <Scissors size={13} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
              <span>
                {effectiveScenes.length}{" "}
                {isId ? "adegan" : effectiveScenes.length === 1 ? "scene" : "scenes"} ·{" "}
                {project.shots.length}{" "}
                {isId ? "shot" : project.shots.length === 1 ? "shot" : "shots"} ·{" "}
                {formatDurationShort(totalDurationMs)}
              </span>
            </span>

            {project.enableAbHooks && project.hookVariants.length > 0 && (
              <div
                className="neu-track max-w-full overflow-x-auto"
                role="group"
                aria-label="Opening hook version"
              >
                <span
                  className="text-xs font-semibold px-2"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Hook
                </span>
                {(["A", "B", "C"] as HookVariantId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="neu-track-item font-mono-tabular min-h-[40px] min-w-[40px] sm:min-h-[30px] sm:min-w-0"
                    style={{ padding: "4px 10px" }}
                    aria-pressed={project.activeHookId === id}
                    onClick={() => setActiveHookId(id)}
                  >
                    {id}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            {/* Quick Look Switcher: Atelier | Bento | Swiss */}
            <div
              className="neu-track max-w-full overflow-x-auto"
              role="group"
              aria-label="Quick visual look switcher"
            >
              {QUICK_LOOK_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className="neu-track-item min-h-[40px] sm:min-h-[30px]"
                  style={{ padding: "4px 10px" }}
                  aria-pressed={project.lookId === opt.id}
                  onClick={() => {
                    setLookId(opt.id);
                    const targetSceneId = selectedSceneId ?? effectiveScenes[0]?.id;
                    if (targetSceneId) {
                      auditionScene(targetSceneId);
                    }
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Shot Pacing Switch: Calm | Balanced | Fast */}
            <div
              className="neu-track max-w-full overflow-x-auto"
              role="group"
              aria-label={copy.scenes.pacingLabel}
            >
              {pacingOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.title}
                  className="neu-track-item min-h-[40px] sm:min-h-[30px]"
                  style={{ padding: "4px 10px" }}
                  aria-pressed={scenePacingMode === opt.id}
                  onClick={() => setScenePacingMode(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Horizontal Director's Slate S1..S6 Strip */}
      <div
        className={`flex items-start overflow-x-auto pb-1 pt-1 px-0.5 ${
          compact ? "gap-2" : "gap-2.5"
        }`}
        style={{ scrollbarWidth: "thin" }}
      >
        {effectiveScenes.map((scene, idx) => {
          const isSelected = selectedSceneId === scene.id;
          const isHovered = hoveredSceneId === scene.id;
          const isBeingDragged = dragSceneIdx === idx;
          const isAssetDropTarget = assetDropSceneId === scene.id;
          const isResizingThis = resizeState?.sceneId === scene.id;
          const isScrubbingThis = hoverScrub?.sceneId === scene.id && !isPlaying;

          const sceneShots = shotsBySceneId.get(scene.id) ?? [];
          const primaryShot = sceneShots[0];
          const primaryAsset = primaryShot
            ? assetById.get(primaryShot.assetId)
            : project.assets[idx % Math.max(1, project.assets.length)];
          const seg = segmentById.get(scene.id);
          const collageShots = sceneShots.slice(0, 3);
          const hasMultiShots = sceneShots.length >= 2;

          const isCurrentPlayheadScene =
            seg !== undefined &&
            currentTimeMs >= seg.startMs &&
            (currentTimeMs < seg.endMs ||
              (idx === effectiveScenes.length - 1 && currentTimeMs <= seg.endMs));

          const playProgress =
            seg && isCurrentPlayheadScene
              ? Math.max(0, Math.min(1, (currentTimeMs - seg.startMs) / seg.durationMs))
              : 0;

          const activeSegmentShotId = (() => {
            if (isScrubbingThis && hoverScrub?.shotId) {
              return hoverScrub.shotId;
            }
            if (isPlaying && isCurrentPlayheadScene) {
              const found = sceneShots.find(
                (sh) => currentTimeMs >= sh.timelineStartMs && currentTimeMs < sh.timelineEndMs,
              );
              return found?.id ?? sceneShots[sceneShots.length - 1]?.id ?? null;
            }
            if (isSelected) {
              if (selectedShotId && sceneShots.some((sh) => sh.id === selectedShotId)) {
                return selectedShotId;
              }
              return sceneShots[0]?.id ?? null;
            }
            return null;
          })();

          const displayDurationMs = isResizingThis
            ? resizeState.draftDurationMs
            : seg?.durationMs ?? scene.durationMs;

          const showBeforeBar =
            dropIndicator?.index === idx &&
            dropIndicator.side === "before" &&
            dragSceneIdx !== idx &&
            dragSceneIdx !== idx - 1;

          const showAfterBar =
            dropIndicator?.index === idx &&
            dropIndicator.side === "after" &&
            dragSceneIdx !== idx &&
            dragSceneIdx !== idx + 1;

          const cardLabel =
            scene.headlineText?.trim() || copy.beatRoles[scene.beatRole];

          return (
            <div
              key={scene.id}
              className={`group relative shrink-0 flex flex-col items-stretch ${cardWidthClass}`}
              style={{
                opacity: isBeingDragged ? 0.45 : 1,
                transform: isSelected ? "translateY(-2px)" : "translateY(0)",
                transition: "transform 180ms var(--ease-out), opacity 150ms ease",
              }}
              draggable={!resizeState}
              onMouseEnter={() => setHoveredSceneId(scene.id)}
              onMouseLeave={() => {
                setHoveredSceneId((curr) => (curr === scene.id ? null : curr));
                setHoverScrub((curr) => (curr?.sceneId === scene.id ? null : curr));
              }}
              onDragStart={(e) => {
                if (resizeRef.current) {
                  e.preventDefault();
                  return;
                }
                e.dataTransfer.setData(SCENE_MIME, String(idx));
                e.dataTransfer.effectAllowed = "move";
                setDragSceneIdx(idx);
              }}
              onDragOver={(e) => {
                const types = Array.from(e.dataTransfer.types);
                const isAssetDrag = types.includes(ASSET_MIME);
                const isSceneDrag = dragSceneIdx !== null || types.includes(SCENE_MIME);
                if (!isAssetDrag && !isSceneDrag) return;

                e.preventDefault();
                if (isAssetDrag) {
                  e.dataTransfer.dropEffect = "copy";
                  setAssetDropSceneId(scene.id);
                  setDropIndicator(null);
                  return;
                }

                e.dataTransfer.dropEffect = "move";
                setAssetDropSceneId(null);
                const rect = e.currentTarget.getBoundingClientRect();
                const side: "before" | "after" =
                  e.clientX < rect.left + rect.width * 0.5 ? "before" : "after";
                setDropIndicator({ index: idx, side });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setAssetDropSceneId((curr) => (curr === scene.id ? null : curr));
                  setDropIndicator((curr) => (curr?.index === idx ? null : curr));
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const droppedAssetId = e.dataTransfer.getData(ASSET_MIME);
                if (droppedAssetId) {
                  assignAssetToScene(scene.id, droppedAssetId);
                  auditionScene(scene.id);
                  clearDragStates();
                  return;
                }

                const rawFrom = e.dataTransfer.getData(SCENE_MIME);
                const fromIdx = rawFrom !== "" ? Number(rawFrom) : dragSceneIdx;
                if (fromIdx !== null && Number.isInteger(fromIdx)) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const side: "before" | "after" =
                    e.clientX < rect.left + rect.width * 0.5 ? "before" : "after";
                  let toIdx = idx;
                  if (fromIdx < idx) {
                    toIdx = side === "before" ? idx - 1 : idx;
                  } else if (fromIdx > idx) {
                    toIdx = side === "before" ? idx : idx + 1;
                  }
                  toIdx = Math.max(0, Math.min(effectiveScenes.length - 1, toIdx));
                  if (toIdx !== fromIdx) {
                    reorderScenes(fromIdx, toIdx);
                  }
                }
                clearDragStates();
              }}
              onDragEnd={clearDragStates}
            >
              {/* Crisp Terracotta Insertion Indicator (Before) */}
              {showBeforeBar && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-2 top-0 bottom-0 z-30 flex flex-col items-center justify-between"
                  style={{ width: 4 }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: "var(--accent-primary)" }}
                  />
                  <span
                    className="w-[3px] flex-1 rounded-full"
                    style={{ background: "var(--accent-primary)" }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: "var(--accent-primary)" }}
                  />
                </div>
              )}

              {/* Crisp Terracotta Insertion Indicator (After) */}
              {showAfterBar && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-2 top-0 bottom-0 z-30 flex flex-col items-center justify-between"
                  style={{ width: 4 }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: "var(--accent-primary)" }}
                  />
                  <span
                    className="w-[3px] flex-1 rounded-full"
                    style={{ background: "var(--accent-primary)" }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: "var(--accent-primary)" }}
                  />
                </div>
              )}

              {/* 9:16 Director's Slate Card */}
              <div
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Scene ${idx + 1}: ${cardLabel}, ${sceneShots.length} ${sceneShots.length === 1 ? "shot" : "shots"}, ${formatDurationShort(displayDurationMs)}`}
                onClick={() => auditionScene(scene.id)}
                onMouseMove={(e) => {
                  if (isPlaying || resizeRef.current || isAssetDropTarget || !seg) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width <= 0) return;
                  // Skip scrub if pointer is over the right-edge resize handle
                  if (!compact && isSelected && e.clientX > rect.right - 16) return;
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const offsetMs = Math.round(ratio * seg.durationMs);
                  const scrubMs = Math.min(seg.endMs - 10, seg.startMs + offsetMs);
                  let shotIndex = 0;
                  let shotId: string | null = sceneShots[0]?.id ?? null;
                  for (let i = 0; i < sceneShots.length; i += 1) {
                    const sh = sceneShots[i];
                    if (
                      scrubMs >= sh.timelineStartMs &&
                      (scrubMs < sh.timelineEndMs || i === sceneShots.length - 1)
                    ) {
                      shotIndex = i;
                      shotId = sh.id;
                      break;
                    }
                  }
                  setHoverScrub({
                    sceneId: scene.id,
                    ratio,
                    timeMs: scrubMs,
                    offsetMs,
                    shotId,
                    shotIndex,
                  });
                  setCurrentTimeMs(scrubMs);
                }}
                onMouseLeave={() => {
                  setHoverScrub((curr) => (curr?.sceneId === scene.id ? null : curr));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    auditionScene(scene.id);
                  }
                }}
                className="relative w-full aspect-[9/16] rounded-[12px] overflow-hidden cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1"
                style={{
                  background: "#18181B",
                  border: isAssetDropTarget
                    ? "2px dashed var(--accent-primary)"
                    : isSelected
                      ? "2px solid var(--accent-primary)"
                      : "1.5px solid rgba(24, 24, 27, 0.14)",
                  boxShadow: isAssetDropTarget
                    ? "0 0 0 4px rgba(217, 78, 40, 0.24)"
                    : isSelected
                      ? "0 8px 18px rgba(217, 78, 40, 0.24)"
                      : "var(--neu-raised-sm)",
                }}
              >
                {/* Live Thumbnail or Split-Frame Multi-Shot Collage */}
                {hasMultiShots ? (
                  <div className="w-full h-full flex items-stretch pointer-events-none">
                    {collageShots.map((sh, sliceIdx) => {
                      const sliceAsset = assetById.get(sh.assetId);
                      const isSliceHighlighted =
                        isScrubbingThis && hoverScrub?.shotId === sh.id;
                      return (
                        <div
                          key={sh.id}
                          className="relative flex-1 h-full overflow-hidden"
                          style={{
                            borderLeft:
                              sliceIdx > 0 ? "1px solid rgba(255, 255, 255, 0.88)" : undefined,
                            filter:
                              isScrubbingThis && !isSliceHighlighted
                                ? "brightness(0.76)"
                                : "none",
                            transition: "filter 120ms ease",
                          }}
                        >
                          <ThumbnailMedia asset={sliceAsset} />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <ThumbnailMedia asset={primaryAsset} />
                )}

                {/* Clean Dark Scrim */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(to bottom, rgba(24,24,27,0.52) 0%, rgba(24,24,27,0.06) 34%, rgba(24,24,27,0.42) 64%, rgba(24,24,27,0.92) 100%)",
                  }}
                />

                {/* Drop Media Highlight Overlay */}
                {isAssetDropTarget && (
                  <div
                    className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-2 text-center"
                    style={{ background: "rgba(217, 78, 40, 0.34)" }}
                  >
                    <span
                      className="text-xs font-bold px-2 py-1 rounded-full"
                      style={{
                        background: "var(--accent-primary)",
                        color: "#FFFFFF",
                      }}
                    >
                      {isId ? "Lepas klip" : "Drop clip"}
                    </span>
                  </div>
                )}

                {/* Top Row: S1 Badge + Duration Pill */}
                <div className="absolute top-1.5 left-1.5 right-1.5 z-10 flex items-center justify-between gap-1 pointer-events-none">
                  <span
                    className="font-mono-tabular text-xs font-bold px-1.5 py-0.5 rounded-[6px] leading-tight"
                    style={{
                      background: isSelected
                        ? "var(--accent-primary)"
                        : "rgba(24, 24, 27, 0.8)",
                      color: "#FFFFFF",
                    }}
                  >
                    S{idx + 1}
                  </span>

                  <span
                    className="font-mono-tabular text-xs font-semibold px-1.5 py-0.5 rounded-[6px] leading-tight"
                    style={{
                      background: "rgba(24, 24, 27, 0.8)",
                      color: "#FFFFFF",
                    }}
                  >
                    {formatDurationShort(displayDurationMs)}
                  </span>
                </div>

                {/* Multi-Shot Pill Badge ("2 shots" / "3 shots") */}
                {hasMultiShots && (
                  <div className="absolute top-8 left-1.5 z-10 pointer-events-none">
                    <span
                      className="inline-flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded-full leading-tight"
                      style={{
                        background: "rgba(250, 249, 247, 0.92)",
                        color: "#18181B",
                        boxShadow: "0 2px 6px rgba(0, 0, 0, 0.25)",
                      }}
                    >
                      {compact
                        ? `${sceneShots.length}×`
                        : `${sceneShots.length} ${isId ? "shot" : "shots"}`}
                    </span>
                  </div>
                )}

                {/* Hover-Scrub Hairline & Live Shot Readout when Paused */}
                {isScrubbingThis && hoverScrub && !isAssetDropTarget && (
                  <>
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 bottom-0 z-20"
                      style={{
                        left: `${hoverScrub.ratio * 100}%`,
                        width: 2,
                        background: "#FFFFFF",
                        boxShadow: "0 0 6px rgba(217, 78, 40, 0.9)",
                      }}
                    />
                    {!compact && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 font-mono-tabular text-xs font-bold px-2 py-1 rounded-full whitespace-nowrap"
                        style={{
                          background: "rgba(24, 24, 27, 0.88)",
                          color: "#FFFFFF",
                          border: "1px solid rgba(255, 255, 255, 0.25)",
                          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.35)",
                        }}
                      >
                        {hasMultiShots
                          ? `Shot ${hoverScrub.shotIndex + 1} · ${(hoverScrub.offsetMs / 1000).toFixed(1)}s`
                          : `${(hoverScrub.offsetMs / 1000).toFixed(1)}s`}
                      </div>
                    )}
                  </>
                )}

                {/* Centered Replay Button on Active Card (visible on touch/<sm, hover/focus on sm+) */}
                {isSelected && !isAssetDropTarget && !isScrubbingThis && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      auditionScene(scene.id);
                    }}
                    aria-label={`Replay Scene ${idx + 1} preview`}
                    title="Replay scene preview"
                    className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center rounded-full cursor-pointer border-0 transition-all hover:scale-105 min-w-[40px] min-h-[40px] w-10 h-10 ${
                      compact
                        ? "sm:min-w-[30px] sm:min-h-[30px] sm:w-[30px] sm:h-[30px]"
                        : "sm:min-w-[34px] sm:min-h-[34px] sm:w-[34px] sm:h-[34px]"
                    } ${
                      isHovered
                        ? "opacity-100 pointer-events-auto"
                        : "opacity-100 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:focus-visible:opacity-100 sm:focus-visible:pointer-events-auto"
                    }`}
                    style={{
                      background: "rgba(24, 24, 27, 0.78)",
                      color: "#FFFFFF",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.35)",
                    }}
                  >
                    <Play size={compact ? 14 : 15} fill="currentColor" strokeWidth={2} />
                  </button>
                )}

                {/* Bottom Scene Headline / Label */}
                <div className="absolute bottom-3 left-2 right-2 z-10 pointer-events-none">
                  <p
                    className={`${
                      compact ? "text-xs" : "text-sm"
                    } font-semibold text-white truncate m-0 leading-snug`}
                    style={{ textShadow: "0 1px 3px rgba(0,0,0,0.65)" }}
                  >
                    {cardLabel}
                  </p>
                  {!compact && (
                    <p className="text-xs text-white/80 truncate m-0 leading-tight">
                      {copy.beatRoles[scene.beatRole]}
                    </p>
                  )}
                </div>

                {/* Proportional Segmented Shot Bar along Bottom Edge */}
                {sceneShots.length > 0 && seg && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 flex items-stretch gap-[2px] px-[2px] pb-[2px]"
                    style={{
                      height: compact ? 6 : 7,
                      background: "rgba(24, 24, 27, 0.65)",
                    }}
                  >
                    {sceneShots.map((sh) => {
                      const shotDur = Math.max(200, sh.timelineEndMs - sh.timelineStartMs);
                      const widthPct = Math.max(8, (shotDur / seg.durationMs) * 100);
                      const isShotHighlighted = activeSegmentShotId === sh.id;
                      return (
                        <div
                          key={sh.id}
                          className="h-full rounded-full transition-colors"
                          style={{
                            width: `${widthPct}%`,
                            background: isShotHighlighted
                              ? "var(--accent-primary)"
                              : "rgba(250, 249, 247, 0.45)",
                          }}
                        />
                      );
                    })}
                  </div>
                )}

                {/* Live Terracotta Playhead Bar during Playback */}
                {isCurrentPlayheadScene && isPlaying && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 z-20"
                    style={{
                      left: `${playProgress * 100}%`,
                      width: 3,
                      background: "var(--accent-primary)",
                      boxShadow: "0 0 8px rgba(217, 78, 40, 0.85)",
                    }}
                  />
                )}

                {/* Draggable Right-Edge Duration Handle (when !compact and selected) */}
                {!compact && isSelected && (
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={`Resize Scene ${idx + 1} duration`}
                    aria-valuemin={1500}
                    aria-valuemax={8000}
                    aria-valuenow={displayDurationMs}
                    title="Drag edge to adjust scene duration"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setHoverScrub(null);
                      const next: ResizeState = {
                        sceneId: scene.id,
                        startX: e.clientX,
                        startDurationMs: scene.durationMs,
                        draftDurationMs: scene.durationMs,
                      };
                      resizeRef.current = next;
                      lastCommittedDurationRef.current = scene.durationMs;
                      setResizeState(next);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight" || e.key === "ArrowUp") {
                        e.preventDefault();
                        e.stopPropagation();
                        resizeSceneDuration(
                          scene.id,
                          clampDurationMs(scene.durationMs + 200),
                        );
                      } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
                        e.preventDefault();
                        e.stopPropagation();
                        resizeSceneDuration(
                          scene.id,
                          clampDurationMs(scene.durationMs - 200),
                        );
                      }
                    }}
                    className="absolute top-0 right-0 bottom-0 z-30 flex items-center justify-center"
                    style={{
                      width: 14,
                      cursor: "ew-resize",
                      touchAction: "none",
                      background: isResizingThis
                        ? "rgba(217, 78, 40, 0.38)"
                        : "linear-gradient(to left, rgba(24,24,27,0.52), transparent)",
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="rounded-full"
                      style={{
                        width: 4,
                        height: 36,
                        background: isResizingThis ? "#FFFFFF" : "rgba(255, 255, 255, 0.9)",
                        boxShadow: "0 1px 4px rgba(0,0,0,0.45)",
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Live Duration Tooltip while Dragging Resize Handle */}
              {isResizingThis && (
                <div
                  role="status"
                  className="pointer-events-none absolute top-1 right-1 z-40 font-mono-tabular text-xs font-bold px-2 py-1 rounded-[8px] whitespace-nowrap"
                  style={{
                    background: "var(--accent-primary)",
                    color: "#FFFFFF",
                    boxShadow: "0 4px 12px rgba(24,24,27,0.24)",
                  }}
                >
                  {formatDurationShort(resizeState.draftDurationMs)}
                </div>
              )}

              {/* Quick Action Bar (visible on touch/<sm; active, hovered, or focused on sm+) */}
              {!compact && (
                <div
                  className={`flex items-center justify-between gap-1 mt-1 px-0.5 transition-opacity ${
                    isSelected || isHovered
                      ? "opacity-100 pointer-events-auto"
                      : "opacity-100 sm:opacity-0 sm:pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:focus-within:opacity-100 sm:focus-within:pointer-events-auto"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => duplicateScene(scene.id)}
                    aria-label={`Duplicate Scene ${idx + 1}`}
                    title="Duplicate scene"
                    className="flex-1 min-h-[40px] min-w-[40px] sm:min-h-[28px] sm:min-w-[32px] sm:h-[28px] flex items-center justify-center rounded-[8px] cursor-pointer border transition-colors"
                    style={{
                      background: "var(--surface-raised)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <Copy size={13} strokeWidth={1.9} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      selectScene(scene.id, true);
                      onRequestSwapClip?.(scene.id);
                    }}
                    aria-label={`Swap clip for Scene ${idx + 1}`}
                    title="Swap clip"
                    className="flex-1 min-h-[40px] min-w-[40px] sm:min-h-[28px] sm:min-w-[32px] sm:h-[28px] flex items-center justify-center rounded-[8px] cursor-pointer border transition-colors"
                    style={{
                      background: "var(--surface-raised)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <Layers size={13} strokeWidth={1.9} />
                  </button>

                  <button
                    type="button"
                    disabled={effectiveScenes.length <= 1}
                    onClick={() => removeScene(scene.id)}
                    aria-label={`Delete Scene ${idx + 1}`}
                    title="Delete scene"
                    className="flex-1 min-h-[40px] min-w-[40px] sm:min-h-[28px] sm:min-w-[32px] sm:h-[28px] flex items-center justify-center rounded-[8px] cursor-pointer border transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{
                      background: "var(--surface-raised)",
                      borderColor: "var(--border-subtle)",
                      color: "var(--led-danger)",
                    }}
                  >
                    <Trash2 size={13} strokeWidth={1.9} />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {/* Clean "+ Add scene" Card at the End */}
        <button
          type="button"
          onClick={addScene}
          aria-label="Add new scene"
          title="Add scene"
          className={`shrink-0 aspect-[9/16] rounded-[12px] flex flex-col items-center justify-center gap-1.5 cursor-pointer border-2 border-dashed transition-colors hover:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1 ${cardWidthClass}`}
          style={{
            background: "var(--surface-raised)",
            borderColor: "var(--border-input)",
            color: "var(--ink-secondary)",
          }}
        >
          <span
            className="flex items-center justify-center rounded-full"
            style={{
              width: compact ? 28 : 34,
              height: compact ? 28 : 34,
              background: "var(--surface-recessed)",
              color: "var(--ink-primary)",
            }}
          >
            <Plus size={compact ? 16 : 18} strokeWidth={2.2} />
          </span>
          <span className={`${compact ? "text-xs" : "text-sm"} font-semibold text-center px-1`}>
            {compact ? (isId ? "Tambah" : "Add") : copy.scenes.addSceneBtn}
          </span>
        </button>
      </div>
    </div>
  );
}
