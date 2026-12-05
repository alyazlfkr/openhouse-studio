import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Crosshair,
  Film,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Mic,
  Minus,
  Pin,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scissors,
  Sparkles,
  Type,
  UserCheck,
  X,
} from "lucide-react";
import type {
  CaptionStyle,
  ColorGradePreset,
  DesignBlockType,
  KenBurnsMove,
  LocaleId,
  MediaAsset,
  PropertySpec,
  ShotFitMode,
  SpecPair,
  TextZoneBand,
  TimelineShot,
} from "@revs/shared-types";
import { formatDurationShort, getUiCopy } from "../lib/i18n.ts";
import { useAnimatedMount, useSlidingTrackIndicator } from "../lib/motion.ts";
import { useStudioStore } from "../store/studio-store.ts";
import { InteractiveStoryboard } from "./InteractiveStoryboard.tsx";

const SHOT_MIME = "application/x-revs-shot-index";

const SHOT_BADGE_THEMES = [
  {
    solid: "#D94E28",
    soft: "#FCEBE6",
    ink: "#9A3412",
    border: "rgba(217, 78, 40, 0.42)",
  },
  {
    solid: "#0F766E",
    soft: "#E6F4F1",
    ink: "#115E59",
    border: "rgba(15, 118, 110, 0.42)",
  },
  {
    solid: "#B45309",
    soft: "#FEF3E2",
    ink: "#92400E",
    border: "rgba(180, 83, 9, 0.42)",
  },
  {
    solid: "#475569",
    soft: "#ECEFF4",
    ink: "#334155",
    border: "rgba(71, 85, 105, 0.42)",
  },
] as const;

function getShotTheme(index: number) {
  return SHOT_BADGE_THEMES[index % SHOT_BADGE_THEMES.length];
}

type InspectorTab = "super" | "shots" | "script";

const COLOR_GRADE_OPTIONS: readonly ColorGradePreset[] = [
  "original",
  "airy-daylight",
  "golden-hour",
  "architectural-crisp",
  "warm-editorial",
];

const CAMERA_MOTION_IDS: readonly KenBurnsMove[] = [
  "push-in",
  "pull-out",
  "pan-left",
  "pan-right",
  "drift-focus",
];

const TEXT_ZONE_IDS: readonly TextZoneBand[] = ["top", "upper", "center", "lower"];

function buildDefaultSpecPairs(spec: PropertySpec, locale: LocaleId): SpecPair[] {
  const isId = locale === "id-ID";
  const pairs: SpecPair[] = [];
  if (spec.landAreaSqm) {
    pairs.push({ label: isId ? "LT" : "Land", value: `${spec.landAreaSqm} m²` });
  }
  if (spec.buildingAreaSqm) {
    pairs.push({ label: isId ? "LB" : "Build", value: `${spec.buildingAreaSqm} m²` });
  }
  if (spec.areaSqft) {
    pairs.push({ label: "Area", value: `${spec.areaSqft} sqft` });
  }
  if (spec.bedrooms !== undefined) {
    pairs.push({ label: isId ? "KT" : "Beds", value: String(spec.bedrooms) });
  }
  if (spec.bathrooms !== undefined) {
    pairs.push({ label: isId ? "KM" : "Baths", value: String(spec.bathrooms) });
  }
  if (spec.carports !== undefined) {
    pairs.push({ label: "Carport", value: String(spec.carports) });
  }
  if (spec.certificate) {
    pairs.push({ label: isId ? "Legal" : "Title", value: spec.certificate });
  }
  if (pairs.length === 0) {
    pairs.push(
      { label: isId ? "Tipe" : "Type", value: spec.propertyType || "Residence" },
      { label: "Mode", value: spec.listingMode === "rent" ? "For Rent" : "For Sale" },
    );
  }
  return pairs.slice(0, 5);
}

const LAYOUT_SCHEMATICS: ReadonlyArray<{
  id: DesignBlockType;
  label: string;
}> = [
  { id: "headline-stack", label: "Editorial Stack" },
  { id: "hook-classic", label: "Hero Hook" },
  { id: "hook-split", label: "Split Hook" },
  { id: "price-card", label: "Price Plinth" },
  { id: "big-number", label: "Big Number" },
  { id: "spec-chips", label: "Spec Dock" },
  { id: "location-pin", label: "Route & Location" },
  { id: "checklist", label: "Feature Pills" },
  { id: "promo-badge", label: "Launch Ticket" },
  { id: "agent-end-card", label: "Closing Card" },
  { id: "no-text", label: "Clean Video" },
];

interface SpokenPhrase {
  id: string;
  text: string;
  startRatio: number;
  endRatio: number;
  startMs: number;
  endMs: number;
  shotId: string | null;
  shotIndex: number;
}

interface CutDragState {
  leftShotId: string;
  rightShotId: string;
  startX: number;
  initialCutMs: number;
  minCutMs: number;
  maxCutMs: number;
  leftStartMs: number;
  rightEndMs: number;
  draftCutMs: number;
}

function estimateSpokenSeconds(text: string): number {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  if (words === 0) return 0;
  return Math.max(1, Math.round(words / 2.5));
}

function splitSpokenTextIntoPhrases(
  spokenText: string,
  sceneStartMs: number,
  sceneDurationMs: number,
  shots: TimelineShot[],
): SpokenPhrase[] {
  const trimmed = spokenText.trim();
  if (!trimmed) return [];

  // Split on natural spoken punctuation pauses first
  const rawClauses = trimmed
    .split(/(?<=[.!?,;:\n—])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Break overly long clauses into comfortable 4-6 word spoken beats
  const chunks: string[] = [];
  for (const clause of rawClauses) {
    const words = clause.split(/\s+/).filter(Boolean);
    if (words.length <= 7) {
      chunks.push(clause);
    } else {
      const targetParts = Math.ceil(words.length / 5);
      const perPart = Math.ceil(words.length / targetParts);
      for (let i = 0; i < words.length; i += perPart) {
        chunks.push(words.slice(i, i + perPart).join(" "));
      }
    }
  }

  // If a single 6-7 word sentence had no punctuation, split into 2 natural halves so cuts can be placed mid-line
  if (chunks.length === 1) {
    const words = chunks[0].split(/\s+/).filter(Boolean);
    if (words.length >= 6) {
      const mid = Math.ceil(words.length / 2);
      chunks.splice(0, 1, words.slice(0, mid).join(" "), words.slice(mid).join(" "));
    }
  }

  const weights = chunks.map((chunk) =>
    Math.max(1, chunk.split(/\s+/).filter(Boolean).length),
  );
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let cursorWeight = 0;
  return chunks.map((text, idx) => {
    const startRatio = cursorWeight / totalWeight;
    cursorWeight += weights[idx];
    const endRatio = cursorWeight / totalWeight;
    const startMs = Math.round(sceneStartMs + startRatio * sceneDurationMs);
    const endMs = Math.round(sceneStartMs + endRatio * sceneDurationMs);
    const midMs = Math.round((startMs + endMs) / 2);

    let shotIndex = 0;
    let shotId: string | null = shots[0]?.id ?? null;
    for (let sIdx = 0; sIdx < shots.length; sIdx += 1) {
      const sh = shots[sIdx];
      if (
        midMs >= sh.timelineStartMs &&
        (midMs < sh.timelineEndMs || sIdx === shots.length - 1)
      ) {
        shotIndex = sIdx;
        shotId = sh.id;
        break;
      }
    }

    return {
      id: `phrase_${idx}`,
      text,
      startRatio,
      endRatio,
      startMs,
      endMs,
      shotId,
      shotIndex,
    };
  });
}

function ShotThumb({ asset }: { asset?: MediaAsset }) {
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
      {asset?.kind === "video" ? <Film size={16} /> : <ImageIcon size={16} />}
    </div>
  );
}

function LayoutWireframe({
  type,
  active,
}: {
  type: DesignBlockType;
  active: boolean;
}) {
  const accent = active ? "#D94E28" : "#C88A65";
  const barBright = "rgba(255, 255, 255, 0.92)";
  const barSoft = "rgba(255, 255, 255, 0.45)";
  const hairline = "rgba(255, 255, 255, 0.24)";
  const cardBg = "rgba(255, 255, 255, 0.12)";
  const linenBg = "#F5F0E6";
  const linenInk = "#1C1A17";
  const linenMuted = "rgba(28, 26, 23, 0.48)";

  return (
    <div className="layout-wireframe-stage" aria-hidden="true">
      {type === "headline-stack" && (
        <div className="mt-auto mb-3 space-y-1.5 w-full">
          <div className="flex items-center gap-1">
            <div className="h-[1.5px] w-4 rounded-full" style={{ background: accent }} />
            <div className="h-[2.5px] w-5 rounded-full" style={{ background: barSoft }} />
          </div>
          <div className="h-[6px] w-full rounded-[2px]" style={{ background: barBright }} />
          <div className="h-[6px] w-4/5 rounded-[2px]" style={{ background: barBright }} />
          <div className="h-[3px] w-3/4 rounded-full" style={{ background: barSoft }} />
        </div>
      )}

      {type === "hook-classic" && (
        <div className="my-auto flex flex-col items-center gap-1.5 w-full px-0.5">
          <div className="flex items-center gap-1 w-full justify-center">
            <div className="h-[1px] w-2.5" style={{ background: accent }} />
            <div className="h-[2.5px] w-5 rounded-full" style={{ background: barSoft }} />
            <div className="h-[1px] w-2.5" style={{ background: accent }} />
          </div>
          <div className="h-[7px] w-full rounded-[2px]" style={{ background: barBright }} />
          <div className="h-[7px] w-5/6 rounded-[2px]" style={{ background: barBright }} />
          <div className="h-[1.5px] w-6 rounded-full" style={{ background: accent }} />
          <div className="h-[3px] w-3/5 rounded-full" style={{ background: barSoft }} />
        </div>
      )}

      {type === "hook-split" && (
        <div className="flex flex-col justify-between h-full py-1.5 w-full">
          <div className="space-y-1">
            <div className="h-[2.5px] w-1/2 rounded-full" style={{ background: accent }} />
            <div className="h-[6px] w-5/6 rounded-[2px]" style={{ background: barBright }} />
          </div>
          <div className="h-[1px] w-full" style={{ background: hairline }} />
          <div className="space-y-1">
            <div className="h-[6px] w-full rounded-[2px]" style={{ background: barBright }} />
            <div className="h-[3px] w-2/3 rounded-full" style={{ background: barSoft }} />
          </div>
        </div>
      )}

      {type === "price-card" && (
        <div
          className="mt-auto mb-2 w-full rounded-[5px] px-1.5 py-1.5 space-y-1"
          style={{
            background: linenBg,
            borderTop: `2px solid ${accent}`,
          }}
        >
          <div className="h-[2.5px] w-6 rounded-full" style={{ background: accent }} />
          <div className="h-[7.5px] w-full rounded-[2px]" style={{ background: linenInk }} />
          <div className="h-[1px] w-full" style={{ background: "rgba(28, 26, 23, 0.16)" }} />
          <div className="h-[3px] w-3/4 rounded-full" style={{ background: linenMuted }} />
        </div>
      )}

      {type === "big-number" && (
        <div className="my-auto flex flex-col items-center gap-1.5 w-full">
          <div className="h-[1.5px] w-6 rounded-full" style={{ background: accent }} />
          <div
            className="w-11 h-7 rounded-[4px] flex items-center justify-center"
            style={{ background: cardBg, border: `1px solid ${hairline}` }}
          >
            <div className="h-[10px] w-8 rounded-[2px]" style={{ background: barBright }} />
          </div>
          <div className="h-[3px] w-9 rounded-full" style={{ background: barSoft }} />
        </div>
      )}

      {type === "spec-chips" && (
        <div className="mt-auto mb-2 space-y-1.5 w-full">
          <div className="h-[3px] w-3/5 rounded-full" style={{ background: barSoft }} />
          <div
            className="grid grid-cols-3 w-full rounded-[6px] overflow-hidden"
            style={{
              background:
                "linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.08))",
              border: `1px solid ${hairline}`,
            }}
          >
            {[0, 1, 2].map((col) => (
              <div
                key={col}
                className="flex flex-col items-center justify-center gap-1 py-1.5 px-0.5"
                style={{
                  borderLeft: col > 0 ? `1px solid ${hairline}` : undefined,
                }}
              >
                <svg viewBox="0 0 12 12" className="w-2.5 h-2.5 shrink-0" fill="none">
                  {col === 0 && (
                    <>
                      <path
                        d="M2 5V2H5M10 7V10H7"
                        stroke={accent}
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <rect
                        x="4"
                        y="4"
                        width="4"
                        height="4"
                        rx="0.6"
                        stroke={barBright}
                        strokeWidth="1.1"
                      />
                    </>
                  )}
                  {col === 1 && (
                    <path
                      d="M1.5 9V5.5C1.5 4.9 2 4.5 2.5 4.5H9.5C10 4.5 10.5 4.9 10.5 5.5V9M1.5 7.5H10.5M3 4.5V3.5H5.2V4.5"
                      stroke={accent}
                      strokeWidth="1.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {col === 2 && (
                    <path
                      d="M6 1.5L9.8 3V6.1C9.8 8.2 8.1 9.8 6 10.5C3.9 9.8 2.2 8.2 2.2 6.1V3L6 1.5Z"
                      stroke={accent}
                      strokeWidth="1.3"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>
                <div
                  className="h-[4.5px] w-3/4 rounded-[1.5px]"
                  style={{ background: col === 2 ? accent : barBright }}
                />
                <div className="h-[2px] w-2/3 rounded-full" style={{ background: barSoft }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {type === "location-pin" && (
        <div className="my-auto flex flex-col gap-2 w-full px-0.5">
          {/* ◉━━● Transit Route Schematic */}
          <svg
            viewBox="0 0 52 16"
            className="w-full h-4 overflow-visible"
            fill="none"
          >
            <circle cx="6" cy="8" r="4" stroke={accent} strokeWidth="1.6" />
            <circle cx="6" cy="8" r="1.5" fill={accent} />
            <line
              x1="12"
              y1="8"
              x2="40"
              y2="8"
              stroke={barBright}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx="45" cy="8" r="3.5" fill={accent} />
          </svg>
          <div className="space-y-1">
            <div className="h-[5px] w-5/6 rounded-[2px]" style={{ background: barBright }} />
            <div className="h-[3px] w-3/5 rounded-full" style={{ background: barSoft }} />
          </div>
        </div>
      )}

      {type === "checklist" && (
        <div className="my-auto flex flex-col gap-1.5 w-full">
          {[0, 1, 2].map((rowIdx) => (
            <div
              key={rowIdx}
              className="flex items-center gap-1.5 rounded-[5px] px-1.5 py-1"
              style={{
                background:
                  "linear-gradient(180deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.08))",
                border: `1px solid ${hairline}`,
              }}
            >
              <svg viewBox="0 0 8 8" className="w-2 h-2 shrink-0" fill="none">
                <path
                  d="M4 0.6 L5.1 2.9 L7.4 4 L5.1 5.1 L4 7.4 L2.9 5.1 L0.6 4 L2.9 2.9 Z"
                  fill={accent}
                />
              </svg>
              <div
                className="h-[3.5px] rounded-full"
                style={{
                  width: rowIdx === 1 ? "68%" : rowIdx === 2 ? "58%" : "80%",
                  background: barBright,
                }}
              />
            </div>
          ))}
        </div>
      )}

      {type === "promo-badge" && (
        <div className="my-auto w-full">
          {/* Split Launch Ticket (accent stub + offer body) */}
          <div
            className="flex items-stretch w-full h-8 rounded-[4px] overflow-hidden"
            style={{ border: `1px solid ${hairline}` }}
          >
            <div
              className="w-[34%] flex flex-col items-center justify-center gap-1 px-1"
              style={{ background: accent }}
            >
              <div className="h-[3px] w-3 rounded-full" style={{ background: "#FFFFFF" }} />
              <div className="h-[4px] w-3.5 rounded-[1.5px]" style={{ background: "#FFFFFF" }} />
            </div>
            <div
              className="flex-1 flex flex-col justify-center gap-1 px-1.5"
              style={{
                background: cardBg,
                borderLeft: `1px dashed ${hairline}`,
              }}
            >
              <div className="h-[5px] w-full rounded-[1.5px]" style={{ background: barBright }} />
              <div className="h-[3px] w-3/4 rounded-full" style={{ background: barSoft }} />
            </div>
          </div>
        </div>
      )}

      {type === "agent-end-card" && (
        <div className="my-auto flex flex-col items-center gap-1.5 w-full">
          <div
            className="w-5 h-5 rounded-full"
            style={{ background: barBright, opacity: 0.9 }}
          />
          <div className="h-[4px] w-9 rounded-full" style={{ background: barBright }} />
          <div className="h-[2.5px] w-7 rounded-full" style={{ background: barSoft }} />
          <div className="flex items-center gap-1 mt-0.5">
            <div
              className="w-3.5 h-3.5 rounded-[2px]"
              style={{ background: linenBg, border: `1px solid ${hairline}` }}
            />
            <div className="h-3.5 w-7 rounded-full" style={{ background: accent }} />
          </div>
        </div>
      )}

      {type === "no-text" && (
        <div className="m-auto flex flex-col items-center justify-center gap-1.5">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <circle cx="9" cy="10" r="1.5" />
            <path d="M21 15l-4.5-4.5L9 18" />
          </svg>
        </div>
      )}
    </div>
  );
}

export function ScenesConsole() {
  const project = useStudioStore((s) => s.activeProject);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const selectedSceneId = useStudioStore((s) => s.selectedSceneId);
  const selectedShotId = useStudioStore((s) => s.selectedShotId);

  const selectScene = useStudioStore((s) => s.selectScene);
  const selectShot = useStudioStore((s) => s.selectShot);
  const setCurrentTimeMs = useStudioStore((s) => s.setCurrentTimeMs);
  const updateScene = useStudioStore((s) => s.updateScene);
  const resizeSceneDuration = useStudioStore((s) => s.resizeSceneDuration);
  const addScene = useStudioStore((s) => s.addScene);
  const rematchFootage = useStudioStore((s) => s.rematchFootage);
  const setSceneTextMode = useStudioStore((s) => s.setSceneTextMode);
  const assignAssetToScene = useStudioStore((s) => s.assignAssetToScene);
  const swapShotAsset = useStudioStore((s) => s.swapShotAsset);
  const addShotToScene = useStudioStore((s) => s.addShotToScene);
  const removeShotFromScene = useStudioStore((s) => s.removeShotFromScene);
  const reorderShotsInScene = useStudioStore((s) => s.reorderShotsInScene);
  const adjustCutBetweenShots = useStudioStore((s) => s.adjustCutBetweenShots);
  const resetSceneShotsToAuto = useStudioStore((s) => s.resetSceneShotsToAuto);
  const auditionScene = useStudioStore((s) => s.auditionScene);
  const trimShotSource = useStudioStore((s) => s.trimShotSource);
  const updateShotKenBurns = useStudioStore((s) => s.updateShotKenBurns);
  const updateShotFitMode = useStudioStore((s) => s.updateShotFitMode);
  const updateShotFocalPoint = useStudioStore((s) => s.updateShotFocalPoint);
  const setCaptionStyle = useStudioStore((s) => s.setCaptionStyle);
  const setColorGrade = useStudioStore((s) => s.setColorGrade);
  const togglePinShot = useStudioStore((s) => s.togglePinShot);
  const updateBrandKit = useStudioStore((s) => s.updateBrandKit);
  const setMode = useStudioStore((s) => s.setMode);
  const setDrawer = useStudioStore((s) => s.setDrawer);

  const copy = getUiCopy(uiLanguage);
  const sCopy = copy.scenes;
  const isId = uiLanguage === "id";
  const activeColorGrade: ColorGradePreset = project.colorGrade ?? "original";

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("super");
  const [swapTargetShotId, setSwapTargetShotId] = useState<string | null>(null);
  const [dragShotIdx, setDragShotIdx] = useState<number | null>(null);
  const [dropShotIdx, setDropShotIdx] = useState<number | null>(null);
  const [cutDrag, setCutDrag] = useState<CutDragState | null>(null);
  const [checklistDraft, setChecklistDraft] = useState("");

  useEffect(() => {
    setSwapTargetShotId(null);
  }, [project.id]);

  useEffect(() => {
    if (!swapTargetShotId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setSwapTargetShotId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [swapTargetShotId]);

  const cutDragRef = useRef<CutDragState | null>(null);
  const lastCommittedCutMsRef = useRef<number | null>(null);
  const lastChecklistSceneIdRef = useRef<string | null>(null);
  const isDraggingFocalRef = useRef(false);
  const inspectorTrackRef = useRef<HTMLDivElement | null>(null);
  const lastSwapTargetShotIdRef = useRef<string | null>(null);

  const activeScene =
    project.scenes.find((sc) => sc.id === selectedSceneId) ?? project.scenes[0] ?? null;
  const activeIdx = activeScene
    ? project.scenes.findIndex((sc) => sc.id === activeScene.id)
    : -1;

  const inspectorIndicator = useSlidingTrackIndicator(
    inspectorTrackRef,
    `${inspectorTab}:${uiLanguage}:${Boolean(activeScene)}`,
  );
  const isSwapModalOpen = Boolean(swapTargetShotId && activeScene);
  const swapModalMount = useAnimatedMount(isSwapModalOpen, 210);
  if (swapTargetShotId) {
    lastSwapTargetShotIdRef.current = swapTargetShotId;
  }
  useEffect(() => {
    if (!swapModalMount.shouldRender) {
      lastSwapTargetShotIdRef.current = null;
    }
  }, [swapModalMount.shouldRender]);
  const effectiveSwapTargetShotId = swapTargetShotId ?? lastSwapTargetShotIdRef.current;

  const sceneShots = useMemo(() => {
    if (!activeScene) return [];
    return project.shots
      .filter((sh) => sh.sceneId === activeScene.id)
      .sort((a, b) => a.timelineStartMs - b.timelineStartMs);
  }, [project.shots, activeScene]);

  const activeShot = useMemo(() => {
    if (sceneShots.length === 0) return undefined;
    if (selectedShotId) {
      const match = sceneShots.find((sh) => sh.id === selectedShotId);
      if (match) return match;
    }
    return sceneShots[0];
  }, [sceneShots, selectedShotId]);

  const activeShotIndex = activeShot
    ? sceneShots.findIndex((sh) => sh.id === activeShot.id)
    : -1;

  const assetById = useMemo(
    () => new Map(project.assets.map((a) => [a.id, a])),
    [project.assets],
  );

  const activeAsset = activeShot
    ? assetById.get(activeShot.assetId)
    : project.assets[0];

  const sceneStartMs = sceneShots[0]?.timelineStartMs ?? 0;
  const sceneDurationMs =
    sceneShots.length > 0
      ? Math.max(
          500,
          sceneShots[sceneShots.length - 1].timelineEndMs - sceneShots[0].timelineStartMs,
        )
      : (activeScene?.durationMs ?? 3000);

  const spokenPhrases = useMemo(() => {
    if (!activeScene) return [];
    return splitSpokenTextIntoPhrases(
      activeScene.spokenText,
      sceneStartMs,
      sceneDurationMs,
      sceneShots,
    );
  }, [activeScene, sceneStartMs, sceneDurationMs, sceneShots]);

  const isDraggingCut = cutDrag !== null;

  useEffect(() => {
    if (!isDraggingCut) return;

    const onPointerMove = (e: PointerEvent) => {
      const curr = cutDragRef.current;
      if (!curr) return;
      const dx = e.clientX - curr.startX;
      const rawMs = curr.initialCutMs + dx * 18;
      const snapped = Math.round(rawMs / 50) * 50;
      const clamped = Math.max(curr.minCutMs, Math.min(curr.maxCutMs, snapped));
      const next: CutDragState = { ...curr, draftCutMs: clamped };
      cutDragRef.current = next;
      setCutDrag(next);
      if (lastCommittedCutMsRef.current !== clamped) {
        lastCommittedCutMsRef.current = clamped;
        adjustCutBetweenShots(curr.leftShotId, curr.rightShotId, clamped);
      }
    };

    const onPointerUp = () => {
      cutDragRef.current = null;
      lastCommittedCutMsRef.current = null;
      setCutDrag(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [isDraggingCut, adjustCutBetweenShots]);

  const activeListItemsKey = (activeScene?.listItems ?? []).join("\n");

  useEffect(() => {
    const sceneId = activeScene?.id ?? null;
    if (lastChecklistSceneIdRef.current !== sceneId) {
      lastChecklistSceneIdRef.current = sceneId;
      setChecklistDraft(activeListItemsKey);
      return;
    }
    setChecklistDraft((prev) => {
      const prevNormalized = prev
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4)
        .join("\n");
      return prevNormalized === activeListItemsKey ? prev : activeListItemsKey;
    });
  }, [activeScene?.id, activeListItemsKey]);

  const spokenSeconds = activeScene ? estimateSpokenSeconds(activeScene.spokenText) : 0;
  const canAddAnotherShot = sceneDurationMs >= 1600 && sceneShots.length < 4;

  const clampedSceneDurationMs = Math.max(
    1500,
    Math.min(8000, Math.round(sceneDurationMs / 100) * 100),
  );

  const effectiveSpecPairs: SpecPair[] = useMemo(() => {
    if (!activeScene) return [];
    if (activeScene.specPairs !== undefined) {
      return activeScene.specPairs.slice(0, 5);
    }
    return buildDefaultSpecPairs(project.propertySpec, project.locale);
  }, [activeScene, project.propertySpec, project.locale]);

  const swapTargetShot = useMemo(() => {
    if (!effectiveSwapTargetShotId) return undefined;
    return project.shots.find((sh) => sh.id === effectiveSwapTargetShotId);
  }, [project.shots, effectiveSwapTargetShotId]);

  const swapTargetShotIdx = useMemo(() => {
    if (!swapTargetShot) return 0;
    const siblings = project.shots
      .filter((sh) => sh.sceneId === swapTargetShot.sceneId)
      .sort((a, b) => a.timelineStartMs - b.timelineStartMs);
    const idx = siblings.findIndex((sh) => sh.id === swapTargetShot.id);
    return idx >= 0 ? idx : 0;
  }, [project.shots, swapTargetShot]);

  const handleSelectLayout = (blockType: DesignBlockType) => {
    if (!activeScene) return;
    updateScene(activeScene.id, { blockType });
    setSceneTextMode(activeScene.id, blockType === "checklist" ? "checklist" : "headline");
    auditionScene(activeScene.id);
  };

  const handleOpenSwapForScene = (sceneId: string) => {
    selectScene(sceneId, true);
    const shotsInTarget = project.shots
      .filter((sh) => sh.sceneId === sceneId)
      .sort((a, b) => a.timelineStartMs - b.timelineStartMs);
    const preferred =
      shotsInTarget.find((sh) => sh.id === selectedShotId) ?? shotsInTarget[0];
    setSwapTargetShotId(preferred?.id ?? "__scene__");
  };

  const getMotionBadgeLabel = (shot: TimelineShot): string => {
    if (shot.punchIn && shot.punchIn > 1.05) {
      return `Punch ${shot.punchIn.toFixed(2)}x`;
    }
    const move = shot.kenBurns ?? "push-in";
    return copy.kenBurns[move];
  };

  const activeShotTheme = getShotTheme(Math.max(0, activeShotIndex));
  const effectiveActiveFitMode: ShotFitMode =
    activeShot?.fitMode ??
    (activeAsset?.inferredCategory === "floorplan" ? "frosted-contain" : "cover");
  const activeCaptionStyle: CaptionStyle = project.captionStyle ?? "karaoke";
  const activeFocalPoint = activeShot?.focalPoint ??
    activeAsset?.analysis?.focalPoint ?? { x: 0.5, y: 0.5 };

  const commitFocalFromPointer = (
    e: React.PointerEvent<HTMLDivElement>,
    shotId: string,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rawX = (e.clientX - rect.left) / Math.max(1, rect.width);
    const rawY = (e.clientY - rect.top) / Math.max(1, rect.height);
    const x = Math.round(Math.max(0.05, Math.min(0.95, rawX)) * 100) / 100;
    const y = Math.round(Math.max(0.05, Math.min(0.95, rawY)) * 100) / 100;
    updateShotFocalPoint(shotId, { x, y });
  };

  return (
    <section
      id="mode-panel-scenes"
      role="tabpanel"
      aria-labelledby="mode-tab-scenes"
      className="space-y-4"
    >
      {/* Compact Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h1
            className="font-display text-2xl font-semibold leading-tight m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {sCopy.heading}
          </h1>
          <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
            {sCopy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 max-w-full min-w-0">
          <button
            type="button"
            className="neu-keycap"
            onClick={rematchFootage}
            title={sCopy.rematchBtn}
          >
            <RefreshCw size={15} strokeWidth={1.8} />
            <span>{sCopy.rematchBtn}</span>
          </button>
          <button
            type="button"
            className="neu-keycap-primary"
            onClick={() => setMode("audio")}
          >
            <span>{sCopy.nextVoiceBtn}</span>
          </button>
        </div>
      </header>

      {/* Sticky Director's Slate S1..S6 Dock + Quick Look / Pacing / Hook Controls */}
      <div className="scenes-sticky-rail">
        <InteractiveStoryboard onRequestSwapClip={handleOpenSwapForScene} />
      </div>

      {/* 3-Tab Contextual Scene Inspector */}
      {activeScene ? (
        <article className="neu-raised p-4 sm:p-6 space-y-5">
          {/* Always-Visible Inspector Header + Inline Scene Duration Control */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="text-xs font-semibold px-3 py-1 rounded-full shrink-0"
                style={{
                  background: "var(--accent-soft)",
                  color: "var(--accent-ink-on-soft)",
                }}
              >
                S{activeIdx + 1} · {copy.beatRoles[activeScene.beatRole]}
              </span>
              <h2
                className="font-display text-lg sm:text-xl font-semibold m-0 truncate"
                style={{ color: "var(--ink-primary)" }}
              >
                {activeScene.headlineText || copy.beatRoles[activeScene.beatRole]}
              </h2>
            </div>

            {/* Inline Scene Duration Control (-0.5s, 1500..8000 slider, +0.5s, live readout) */}
            <div
              className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-[12px] w-full sm:w-auto min-w-0 max-w-full shrink"
              style={{
                background: "var(--surface-recessed)",
                boxShadow: "var(--neu-inset)",
              }}
              aria-label="Scene duration control"
            >
              <button
                type="button"
                disabled={clampedSceneDurationMs <= 1500}
                onClick={() =>
                  resizeSceneDuration(
                    activeScene.id,
                    Math.max(1500, clampedSceneDurationMs - 500),
                  )
                }
                aria-label="Shorten scene by 0.5 seconds"
                title="Shorten scene by 0.5s"
                className="inline-flex items-center justify-center gap-0.5 min-h-[44px] sm:min-h-[30px] px-2 rounded-[8px] text-xs font-semibold font-mono-tabular shrink-0 cursor-pointer border transition-colors hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: "var(--surface-raised)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--ink-primary)",
                }}
              >
                <Minus size={12} strokeWidth={2.2} />
                <span>0.5s</span>
              </button>

              <input
                id="scene-duration-inline"
                type="range"
                min={1500}
                max={8000}
                step={100}
                value={clampedSceneDurationMs}
                aria-label={`Scene ${activeIdx + 1} duration`}
                onChange={(e) =>
                  resizeSceneDuration(activeScene.id, Number(e.target.value))
                }
                className="neu-fader flex-1 min-w-[96px] sm:flex-none sm:w-28"
              />

              <button
                type="button"
                disabled={clampedSceneDurationMs >= 8000}
                onClick={() =>
                  resizeSceneDuration(
                    activeScene.id,
                    Math.min(8000, clampedSceneDurationMs + 500),
                  )
                }
                aria-label="Extend scene by 0.5 seconds"
                title="Extend scene by 0.5s"
                className="inline-flex items-center justify-center gap-0.5 min-h-[44px] sm:min-h-[30px] px-2 rounded-[8px] text-xs font-semibold font-mono-tabular shrink-0 cursor-pointer border transition-colors hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: "var(--surface-raised)",
                  borderColor: "var(--border-subtle)",
                  color: "var(--ink-primary)",
                }}
              >
                <Plus size={12} strokeWidth={2.2} />
                <span>0.5s</span>
              </button>

              <span
                className="font-mono-tabular text-sm font-bold min-w-[42px] text-right shrink-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {formatDurationShort(sceneDurationMs)}
              </span>
            </div>
          </div>

          {/* 3-Tab Segmented Inspector Bar */}
          <div
            ref={inspectorTrackRef}
            className="neu-track neu-track--sliding w-full grid grid-cols-3 items-stretch"
            data-indicator-ready={inspectorIndicator.ready}
            role="tablist"
            aria-label="Scene inspector sections"
          >
            <span
              className="neu-track-indicator"
              style={inspectorIndicator.style}
              aria-hidden="true"
            />
            <button
              id="inspector-tab-super"
              type="button"
              role="tab"
              aria-selected={inspectorTab === "super"}
              aria-controls="inspector-panel-super"
              className="neu-track-item w-full min-w-0 min-h-[44px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1.5 gap-1 sm:gap-[7px] text-xs sm:text-sm leading-tight whitespace-normal sm:whitespace-nowrap text-center"
              onClick={() => setInspectorTab("super")}
            >
              <Type size={15} strokeWidth={1.9} className="hidden sm:block shrink-0" />
              <span className="sm:truncate">{sCopy.tabSuper}</span>
            </button>

            <button
              id="inspector-tab-shots"
              type="button"
              role="tab"
              aria-selected={inspectorTab === "shots"}
              aria-controls="inspector-panel-shots"
              className="neu-track-item w-full min-w-0 min-h-[44px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1.5 gap-1 sm:gap-[7px] text-xs sm:text-sm leading-tight whitespace-normal sm:whitespace-nowrap text-center"
              onClick={() => setInspectorTab("shots")}
            >
              <Film size={15} strokeWidth={1.9} className="hidden sm:block shrink-0" />
              <span className="sm:truncate">{sCopy.tabShots}</span>
              <span
                className="font-mono-tabular text-xs font-bold px-1.5 py-0.5 rounded-full shrink-0"
                style={{
                  background:
                    inspectorTab === "shots"
                      ? "var(--accent-soft)"
                      : "rgba(24, 24, 27, 0.08)",
                  color:
                    inspectorTab === "shots"
                      ? "var(--accent-ink-on-soft)"
                      : "var(--ink-secondary)",
                }}
              >
                {sceneShots.length}
              </span>
            </button>

            <button
              id="inspector-tab-script"
              type="button"
              role="tab"
              aria-selected={inspectorTab === "script"}
              aria-controls="inspector-panel-script"
              className="neu-track-item w-full min-w-0 min-h-[44px] sm:min-h-[38px] px-1.5 sm:px-2.5 py-1.5 gap-1 sm:gap-[7px] text-xs sm:text-sm leading-tight whitespace-normal sm:whitespace-nowrap text-center"
              onClick={() => setInspectorTab("script")}
            >
              <Mic size={15} strokeWidth={1.9} className="hidden sm:block shrink-0" />
              <span className="sm:truncate">{sCopy.tabScript}</span>
              {project.invalidationState.voiceStale && (
                <span
                  className="neu-led neu-led--sm neu-led--caution shrink-0"
                  title="Voiceover needs refresh after script changes"
                  aria-label="Voiceover out of sync"
                />
              )}
            </button>
          </div>

          {/* ============================================================
              TAB 1: Super & Layout (Default)
              ============================================================ */}
          {inspectorTab === "super" && (
            <div
              key={`${activeScene.id}:super`}
              id="inspector-panel-super"
              role="tabpanel"
              aria-labelledby="inspector-tab-super"
              className="space-y-4 motion-panel-soft"
            >
              {/* Top Row: Graphic Layout Label + Quick Color Grade + Vertical Position Track */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="neu-label">{sCopy.layoutLabel}</span>
                  <label htmlFor="scene-color-grade-select" className="sr-only">
                    {copy.concept.colorGradeTitle}
                  </label>
                  <select
                    id="scene-color-grade-select"
                    value={activeColorGrade}
                    onChange={(e) => setColorGrade(e.target.value as ColorGradePreset)}
                    className="neu-input text-base sm:text-xs font-semibold h-[44px] sm:h-[34px] min-h-[44px] sm:min-h-[34px] leading-[42px] sm:leading-[32px]"
                    style={{
                      padding: "0 38px 0 10px",
                      width: "auto",
                      maxWidth: "100%",
                    }}
                    title={copy.concept.colorGradeTitle}
                  >
                    {COLOR_GRADE_OPTIONS.map((grade) => (
                      <option key={grade} value={grade}>
                        {copy.concept.colorGradeTitle}: {copy.colorGrades[grade].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                  <span className="text-xs font-semibold" style={{ color: "var(--ink-faint)" }}>
                    {sCopy.positionLabel}
                  </span>
                  <div
                    className="neu-track"
                    role="group"
                    aria-label={sCopy.positionLabel}
                  >
                    {TEXT_ZONE_IDS.map((zoneId) => (
                      <button
                        key={zoneId}
                        type="button"
                        className="neu-track-item min-h-[44px] sm:min-h-[30px]"
                        style={{ padding: "4px 10px" }}
                        aria-pressed={activeScene.textZone === zoneId}
                        onClick={() => updateScene(activeScene.id, { textZone: zoneId })}
                      >
                        {sCopy.positions[zoneId]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Compact 1-Row Horizontal Layout Strip */}
              <div
                className="layout-gallery-strip"
                role="group"
                aria-label={sCopy.layoutLabel}
              >
                {LAYOUT_SCHEMATICS.map(({ id }) => {
                  const isActive = activeScene.blockType === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className="layout-schematic-card motion-card-lift"
                      data-active={isActive}
                      aria-pressed={isActive}
                      onClick={() => handleSelectLayout(id)}
                    >
                      <LayoutWireframe type={id} active={isActive} />
                      <span className="text-xs font-semibold leading-tight">
                        {copy.blocks[id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <hr className="neu-divider" />

              {/* Block-Contextual On-Screen Copy Editor */}
              {activeScene.blockType === "no-text" ? (
                <div
                  className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-[14px]"
                  style={{
                    background: "var(--surface-recessed)",
                    boxShadow: "var(--neu-inset)",
                  }}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="flex items-center justify-center w-9 h-9 rounded-full shrink-0"
                      style={{
                        background: "var(--surface-raised)",
                        color: "var(--accent-primary)",
                        boxShadow: "var(--neu-raised-sm)",
                      }}
                    >
                      <Sparkles size={17} strokeWidth={1.9} />
                    </span>
                    <div className="space-y-0.5">
                      <p
                        className="text-sm font-semibold m-0"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {sCopy.cleanVideoBanner}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="neu-keycap shrink-0"
                    onClick={() => {
                      updateScene(activeScene.id, { blockType: "headline-stack" });
                      auditionScene(activeScene.id);
                    }}
                  >
                    <Type size={15} strokeWidth={1.9} />
                    <span>{sCopy.addHeadlineBtn}</span>
                  </button>
                </div>
              ) : activeScene.blockType === "spec-chips" ? (
                <div className="space-y-4">
                  <div className="neu-field">
                    <label htmlFor="scene-kicker" className="neu-label">
                      {sCopy.kickerLabel}
                    </label>
                    <input
                      id="scene-kicker"
                      type="text"
                      className="neu-input"
                      value={activeScene.kickerText ?? ""}
                      onChange={(e) =>
                        updateScene(activeScene.id, { kickerText: e.target.value })
                      }
                      placeholder="e.g. PROPERTY SPECIFICATIONS"
                    />
                  </div>

                  {/* Inline Spec Dock Editor (up to 5 SpecPair rows) */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="neu-label">
                        {sCopy.specDockLabel} ({effectiveSpecPairs.length}/5)
                      </span>
                      <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                        <button
                          type="button"
                          onClick={() =>
                            updateScene(activeScene.id, { specPairs: undefined })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-semibold min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-[9px] cursor-pointer border transition-colors hover:bg-white"
                          style={{
                            background: "var(--surface-raised)",
                            borderColor: "var(--border-subtle)",
                            color: "var(--ink-secondary)",
                          }}
                          title={sCopy.resetSpecsBtn}
                        >
                          <RotateCcw size={13} strokeWidth={2} />
                          <span>{sCopy.resetSpecsBtn}</span>
                        </button>
                        <button
                          type="button"
                          disabled={effectiveSpecPairs.length >= 5}
                          onClick={() =>
                            updateScene(activeScene.id, {
                              specPairs: [...effectiveSpecPairs, { label: "", value: "" }],
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-[9px] cursor-pointer border transition-colors hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed"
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
                          key={`spec-row-${rowIdx}`}
                          className="motion-item-enter grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-2"
                        >
                          <input
                            type="text"
                            aria-label={`Spec ${rowIdx + 1} label`}
                            className="neu-input min-w-0 min-h-[44px] sm:min-h-[42px]"
                            style={{ padding: "8px 12px" }}
                            value={pair.label}
                            placeholder="LT"
                            onChange={(e) => {
                              const next = effectiveSpecPairs.map((item, i) =>
                                i === rowIdx ? { ...item, label: e.target.value } : item,
                              );
                              updateScene(activeScene.id, { specPairs: next });
                            }}
                          />
                          <input
                            type="text"
                            aria-label={`Spec ${rowIdx + 1} value`}
                            className="neu-input min-w-0 min-h-[44px] sm:min-h-[42px]"
                            style={{ padding: "8px 12px" }}
                            value={pair.value}
                            placeholder="420 m²"
                            onChange={(e) => {
                              const next = effectiveSpecPairs.map((item, i) =>
                                i === rowIdx ? { ...item, value: e.target.value } : item,
                              );
                              updateScene(activeScene.id, { specPairs: next });
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = effectiveSpecPairs.filter((_, i) => i !== rowIdx);
                              updateScene(activeScene.id, { specPairs: next });
                            }}
                            aria-label={`Remove spec row ${rowIdx + 1}`}
                            title="Remove spec row"
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[42px] rounded-[10px] cursor-pointer border transition-colors hover:bg-red-50 shrink-0"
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
                      {effectiveSpecPairs.length === 0 && (
                        <p
                          className="text-sm m-0 px-3.5 py-2.5 rounded-[10px]"
                          style={{
                            background: "var(--surface-recessed)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {isId ? (
                            <>
                              Belum ada baris spesifikasi khusus — klik{" "}
                              <strong>{sCopy.addSpecBtn}</strong> atau{" "}
                              <strong>Reset dari properti</strong>.
                            </>
                          ) : (
                            <>
                              No custom spec rows yet — click <strong>{sCopy.addSpecBtn}</strong>{" "}
                              or <strong>Reset from property</strong>.
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : activeScene.blockType === "checklist" ? (
                <div className="space-y-4">
                  <div className="neu-field">
                    <label htmlFor="scene-kicker" className="neu-label">
                      {sCopy.kickerLabel}
                    </label>
                    <input
                      id="scene-kicker"
                      type="text"
                      className="neu-input"
                      value={activeScene.kickerText ?? ""}
                      onChange={(e) =>
                        updateScene(activeScene.id, { kickerText: e.target.value })
                      }
                      placeholder="e.g. SIGNATURE HIGHLIGHTS"
                    />
                  </div>

                  <div className="neu-field">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="scene-checklist" className="neu-label">
                        {sCopy.checklistLabel}
                      </label>
                      <span
                        className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-full"
                        style={{
                          background: "var(--surface-recessed)",
                          color: "var(--ink-secondary)",
                        }}
                      >
                        {Math.min(4, (activeScene.listItems ?? []).length)}/4
                      </span>
                    </div>
                    <textarea
                      id="scene-checklist"
                      rows={4}
                      className="neu-input resize-y"
                      value={checklistDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setChecklistDraft(raw);
                        updateScene(activeScene.id, {
                          listItems: raw
                            .split("\n")
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .slice(0, 4),
                        });
                      }}
                      placeholder={"14m infinity pool\nDouble-height living room\n7 min to Ubud Center\nPrivate landscaped garden"}
                    />
                  </div>
                </div>
              ) : activeScene.blockType === "agent-end-card" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="neu-field">
                      <label htmlFor="scene-headline" className="neu-label">
                        {sCopy.headlineLabel}
                      </label>
                      <input
                        id="scene-headline"
                        type="text"
                        className="neu-input"
                        value={activeScene.headlineText ?? ""}
                        onChange={(e) =>
                          updateScene(activeScene.id, { headlineText: e.target.value })
                        }
                        placeholder="e.g. Book a private viewing today"
                      />
                    </div>

                    <div className="neu-field">
                      <label htmlFor="scene-subheadline" className="neu-label">
                        {sCopy.subheadlineLabel}
                      </label>
                      <input
                        id="scene-subheadline"
                        type="text"
                        className="neu-input"
                        value={activeScene.subheadlineText ?? ""}
                        onChange={(e) =>
                          updateScene(activeScene.id, { subheadlineText: e.target.value })
                        }
                        placeholder="e.g. Direct WhatsApp response within 15 min"
                      />
                    </div>
                  </div>

                  {/* Inline TV / Desktop QR Code Toggle + 1-Click Brand Kit Shortcut */}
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
                          {project.brandKit.showWhatsappQr ? sCopy.qrShown : sCopy.qrHidden}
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
                </div>
              ) : activeScene.blockType === "price-card" ||
                activeScene.blockType === "promo-badge" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="neu-field">
                    <label htmlFor="scene-kicker" className="neu-label">
                      {sCopy.kickerLabel}
                    </label>
                    <input
                      id="scene-kicker"
                      type="text"
                      className="neu-input"
                      value={activeScene.kickerText ?? ""}
                      onChange={(e) =>
                        updateScene(activeScene.id, { kickerText: e.target.value })
                      }
                      placeholder="e.g. LAUNCH OFFER"
                    />
                  </div>

                  <div className="neu-field">
                    <label htmlFor="scene-headline" className="neu-label">
                      {sCopy.headlineLabel}
                    </label>
                    <input
                      id="scene-headline"
                      type="text"
                      className="neu-input"
                      value={activeScene.headlineText ?? ""}
                      onChange={(e) =>
                        updateScene(activeScene.id, { headlineText: e.target.value })
                      }
                      placeholder="e.g. Rp 6,8 M · Freehold"
                    />
                  </div>

                  <div className="neu-field">
                    <label htmlFor="scene-subheadline" className="neu-label">
                      {sCopy.subheadlineLabel}
                    </label>
                    <input
                      id="scene-subheadline"
                      type="text"
                      className="neu-input"
                      value={activeScene.subheadlineText ?? ""}
                      onChange={(e) =>
                        updateScene(activeScene.id, { subheadlineText: e.target.value })
                      }
                      placeholder="e.g. Free BPHTB & fully furnished package"
                    />
                  </div>

                  <div className="neu-field">
                    <label htmlFor="scene-badge" className="neu-label">
                      {sCopy.badgeLabel}
                    </label>
                    <input
                      id="scene-badge"
                      type="text"
                      className="neu-input"
                      value={activeScene.badgeText ?? ""}
                      onChange={(e) =>
                        updateScene(activeScene.id, { badgeText: e.target.value })
                      }
                      placeholder="e.g. READY TO MOVE IN"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="neu-field">
                    <label htmlFor="scene-kicker" className="neu-label">
                      {sCopy.kickerLabel}
                    </label>
                    <input
                      id="scene-kicker"
                      type="text"
                      className="neu-input"
                      value={activeScene.kickerText ?? ""}
                      onChange={(e) =>
                        updateScene(activeScene.id, { kickerText: e.target.value })
                      }
                      placeholder="e.g. UBUD · FREEHOLD VILLA"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div className="neu-field">
                      <label htmlFor="scene-headline" className="neu-label">
                        {sCopy.headlineLabel}
                      </label>
                      <input
                        id="scene-headline"
                        type="text"
                        className="neu-input"
                        value={activeScene.headlineText ?? ""}
                        onChange={(e) =>
                          updateScene(activeScene.id, { headlineText: e.target.value })
                        }
                        placeholder="e.g. Rp 6,8 M · 4 Bed Villa"
                      />
                    </div>

                    <div className="neu-field">
                      <label htmlFor="scene-subheadline" className="neu-label">
                        {sCopy.subheadlineLabel}
                      </label>
                      <input
                        id="scene-subheadline"
                        type="text"
                        className="neu-input"
                        value={activeScene.subheadlineText ?? ""}
                        onChange={(e) =>
                          updateScene(activeScene.id, { subheadlineText: e.target.value })
                        }
                        placeholder="e.g. 14m infinity pool · 7 min to center"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ============================================================
              TAB 2: Shots & Motion
              ============================================================ */}
          {inspectorTab === "shots" && (
            <div
              key={`${activeScene.id}:shots`}
              id="inspector-panel-shots"
              role="tabpanel"
              aria-labelledby="inspector-tab-shots"
              className="space-y-4 motion-panel-soft"
            >
              {/* Multi-Shot B-Roll Reel */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h3
                      className="text-base font-semibold m-0"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {sCopy.shotsTitle} (S{activeIdx + 1} · {sceneShots.length})
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => resetSceneShotsToAuto(activeScene.id)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-[10px] border-0 bg-transparent cursor-pointer transition-colors hover:bg-black/5"
                    style={{ color: "var(--ink-secondary)" }}
                    title={sCopy.resetAutoBtn}
                  >
                    <RotateCcw size={14} strokeWidth={2} />
                    <span>{sCopy.resetAutoBtn}</span>
                  </button>
                </div>

                <div
                  className="shot-reel-strip"
                  role="list"
                  aria-label={`Shots in Scene ${activeIdx + 1}`}
                >
                  {sceneShots.map((shot, shotIdx) => {
                    const theme = getShotTheme(shotIdx);
                    const shotAsset = assetById.get(shot.assetId);
                    const isShotSelected = activeShot?.id === shot.id;
                    const isDropTarget = dropShotIdx === shotIdx && dragShotIdx !== shotIdx;

                    let displayShotMs = Math.max(500, shot.timelineEndMs - shot.timelineStartMs);
                    if (cutDrag?.leftShotId === shot.id) {
                      displayShotMs = Math.max(800, cutDrag.draftCutMs - cutDrag.leftStartMs);
                    } else if (cutDrag?.rightShotId === shot.id) {
                      displayShotMs = Math.max(800, cutDrag.rightEndMs - cutDrag.draftCutMs);
                    }

                    const nextShot = sceneShots[shotIdx + 1];
                    const isThisCutDragging =
                      cutDrag !== null &&
                      nextShot !== undefined &&
                      cutDrag.leftShotId === shot.id &&
                      cutDrag.rightShotId === nextShot.id;

                    return (
                      <Fragment key={shot.id}>
                        <div
                          role="listitem"
                          tabIndex={0}
                          draggable={!isDraggingCut}
                          data-selected={isShotSelected}
                          data-drop-target={isDropTarget}
                          aria-current={isShotSelected ? "true" : undefined}
                          onClick={() => selectShot(shot.id, true)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              selectShot(shot.id, true);
                            }
                          }}
                          onDragStart={(e) => {
                            if (cutDragRef.current) {
                              e.preventDefault();
                              return;
                            }
                            e.dataTransfer.setData(SHOT_MIME, String(shotIdx));
                            e.dataTransfer.effectAllowed = "move";
                            setDragShotIdx(shotIdx);
                          }}
                          onDragOver={(e) => {
                            if (
                              dragShotIdx === null &&
                              !Array.from(e.dataTransfer.types).includes(SHOT_MIME)
                            ) {
                              return;
                            }
                            e.preventDefault();
                            e.dataTransfer.dropEffect = "move";
                            setDropShotIdx(shotIdx);
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                              setDropShotIdx((curr) => (curr === shotIdx ? null : curr));
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const rawFrom = e.dataTransfer.getData(SHOT_MIME);
                            const fromIdx = rawFrom !== "" ? Number(rawFrom) : dragShotIdx;
                            if (
                              fromIdx !== null &&
                              Number.isInteger(fromIdx) &&
                              fromIdx !== shotIdx
                            ) {
                              reorderShotsInScene(activeScene.id, fromIdx, shotIdx);
                            }
                            setDragShotIdx(null);
                            setDropShotIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragShotIdx(null);
                            setDropShotIdx(null);
                          }}
                          className="shot-card flex flex-col justify-between gap-2.5"
                          style={{
                            opacity: dragShotIdx === shotIdx ? 0.5 : 1,
                            borderColor: isDropTarget
                              ? "var(--accent-primary)"
                              : isShotSelected
                                ? theme.solid
                                : undefined,
                          }}
                        >
                          {/* Top Row: Drag Grip + Shot Badge + Duration */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <GripVertical
                                size={14}
                                className="shrink-0 cursor-grab"
                                style={{ color: "var(--ink-faint)" }}
                                aria-hidden="true"
                              />
                              <span
                                className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-0.5 rounded-full shrink-0"
                                style={{
                                  background: theme.soft,
                                  color: theme.ink,
                                  border: `1px solid ${theme.border}`,
                                }}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: theme.solid }}
                                  aria-hidden="true"
                                />
                                Shot {shotIdx + 1}
                              </span>
                            </div>

                            <span
                              className="font-mono-tabular text-sm font-semibold shrink-0"
                              style={{ color: "var(--ink-secondary)" }}
                            >
                              {formatDurationShort(displayShotMs)}
                            </span>
                          </div>

                          {/* Middle Row: 9:16 Mini Thumbnail + Clip Info & Motion Badge */}
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-[48px] aspect-[9/16] rounded-[8px] overflow-hidden bg-[#18181B] shrink-0 border border-black/10 relative">
                              <ShotThumb asset={shotAsset} />
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <p
                                className="text-sm font-semibold truncate m-0 leading-snug"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                {shotAsset
                                  ? copy.rooms[shotAsset.inferredCategory]
                                  : isId
                                    ? "Belum ada klip"
                                    : "No clip yet"}
                              </p>
                              <p
                                className="text-xs truncate m-0 leading-tight"
                                style={{ color: "var(--ink-faint)" }}
                                title={shotAsset?.fileName}
                              >
                                {shotAsset?.fileName ?? (isId ? "Pilih klip" : "Pick a clip")}
                              </p>
                              <span
                                className="inline-block text-xs font-medium px-2 py-0.5 rounded-full"
                                style={{
                                  background: "var(--surface-recessed)",
                                  color: "var(--ink-secondary)",
                                }}
                              >
                                {getMotionBadgeLabel(shot)}
                              </span>
                            </div>
                          </div>

                          {/* Bottom Row: Swap, Pin, Remove */}
                          <div
                            className="flex items-center gap-1.5 pt-2 border-t"
                            style={{ borderColor: "var(--border-subtle)" }}
                          >
                            <button
                              type="button"
                              disabled={project.assets.length === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSwapTargetShotId(shot.id);
                              }}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-[9px] text-xs font-semibold cursor-pointer border transition-colors hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed"
                              style={{
                                background: "var(--surface-raised)",
                                borderColor: "var(--border-subtle)",
                                color: "var(--ink-primary)",
                              }}
                            >
                              <Layers size={13} strokeWidth={1.9} />
                              <span>{sCopy.swapClipBtn}</span>
                            </button>

                            <button
                              type="button"
                              aria-pressed={shot.pinned}
                              onClick={(e) => {
                                e.stopPropagation();
                                togglePinShot(shot.id);
                              }}
                              title={shot.pinned ? sCopy.pinnedLabel : sCopy.pinShotBtn}
                              className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[32px] px-2.5 rounded-[9px] text-xs font-semibold cursor-pointer border transition-colors"
                              style={{
                                background: shot.pinned
                                  ? "var(--accent-soft)"
                                  : "var(--surface-raised)",
                                borderColor: shot.pinned
                                  ? "rgba(217, 78, 40, 0.36)"
                                  : "var(--border-subtle)",
                                color: shot.pinned
                                  ? "var(--accent-ink-on-soft)"
                                  : "var(--ink-secondary)",
                              }}
                            >
                              <Pin size={13} strokeWidth={1.9} />
                              <span>{shot.pinned ? sCopy.pinnedLabel : sCopy.pinShotBtn}</span>
                            </button>

                            {sceneShots.length >= 2 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeShotFromScene(shot.id);
                                }}
                                aria-label={`Remove Shot ${shotIdx + 1}`}
                                title="Remove shot"
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] rounded-[9px] text-xs cursor-pointer border transition-colors hover:bg-red-50"
                                style={{
                                  background: "var(--surface-raised)",
                                  borderColor: "var(--border-subtle)",
                                  color: "var(--led-danger)",
                                }}
                              >
                                <X size={14} strokeWidth={2} />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Interactive Draggable Cut Handle between Adjacent Shots */}
                        {nextShot && (
                          <div
                            role="slider"
                            tabIndex={0}
                            data-dragging={isThisCutDragging}
                            aria-label={`Adjust cut timing between Shot ${shotIdx + 1} and Shot ${shotIdx + 2}`}
                            aria-valuemin={shot.timelineStartMs + 800}
                            aria-valuemax={nextShot.timelineEndMs - 800}
                            aria-valuenow={
                              isThisCutDragging ? cutDrag.draftCutMs : shot.timelineEndMs
                            }
                            title="Drag left or right to shift this cut"
                            className="shot-cut-handle"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              const minCutMs = shot.timelineStartMs + 800;
                              const maxCutMs = nextShot.timelineEndMs - 800;
                              if (maxCutMs <= minCutMs) return;
                              const initial: CutDragState = {
                                leftShotId: shot.id,
                                rightShotId: nextShot.id,
                                startX: e.clientX,
                                initialCutMs: shot.timelineEndMs,
                                minCutMs,
                                maxCutMs,
                                leftStartMs: shot.timelineStartMs,
                                rightEndMs: nextShot.timelineEndMs,
                                draftCutMs: shot.timelineEndMs,
                              };
                              cutDragRef.current = initial;
                              lastCommittedCutMsRef.current = shot.timelineEndMs;
                              setCutDrag(initial);
                            }}
                            onKeyDown={(e) => {
                              const minCutMs = shot.timelineStartMs + 800;
                              const maxCutMs = nextShot.timelineEndMs - 800;
                              if (e.key === "ArrowRight") {
                                e.preventDefault();
                                adjustCutBetweenShots(
                                  shot.id,
                                  nextShot.id,
                                  Math.min(maxCutMs, shot.timelineEndMs + 100),
                                );
                              } else if (e.key === "ArrowLeft") {
                                e.preventDefault();
                                adjustCutBetweenShots(
                                  shot.id,
                                  nextShot.id,
                                  Math.max(minCutMs, shot.timelineEndMs - 100),
                                );
                              }
                            }}
                          >
                            <span className="shot-cut-grip" aria-hidden="true">
                              <ArrowLeftRight size={13} strokeWidth={2.2} />
                            </span>

                            {isThisCutDragging && cutDrag && (
                              <div
                                role="status"
                                className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 z-30 font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap"
                                style={{
                                  background: "var(--accent-primary)",
                                  color: "#FFFFFF",
                                  boxShadow: "0 4px 12px rgba(24, 24, 27, 0.24)",
                                }}
                              >
                                {formatDurationShort(cutDrag.draftCutMs - cutDrag.leftStartMs)} |{" "}
                                {formatDurationShort(cutDrag.rightEndMs - cutDrag.draftCutMs)}
                              </div>
                            )}
                          </div>
                        )}
                      </Fragment>
                    );
                  })}

                  {/* Dashed "+ Add B-roll shot" Card at End of Reel */}
                  <button
                    type="button"
                    disabled={!canAddAnotherShot}
                    onClick={() => addShotToScene(activeScene.id)}
                    title={
                      canAddAnotherShot
                        ? "Split this scene with an extra B-roll shot"
                        : sceneShots.length >= 4
                          ? "Maximum 4 shots per scene"
                          : "Extend this scene to at least 1.6s to add another cut"
                    }
                    className="shrink-0 ml-3 w-[142px] rounded-[14px] px-3 py-4 flex flex-col items-center justify-center gap-2 cursor-pointer border-2 border-dashed transition-colors hover:border-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1 disabled:opacity-45 disabled:cursor-not-allowed"
                    style={{
                      background: "var(--surface-raised)",
                      borderColor: "var(--border-input)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <span
                      className="flex items-center justify-center w-9 h-9 rounded-full"
                      style={{
                        background: "var(--surface-recessed)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <Plus size={18} strokeWidth={2.2} />
                    </span>
                    <span className="text-sm font-semibold text-center leading-snug">
                      {sCopy.addShotBtn}
                    </span>
                  </button>
                </div>
              </div>

              {/* Immediately Attached Selected Shot Toolbar (visually paired with selected shot accent) */}
              {activeShot && (
                <div
                  className="rounded-[14px] p-4 space-y-4"
                  style={{
                    background: "var(--surface-raised)",
                    border: `1.5px solid ${activeShotTheme.border}`,
                    borderLeftWidth: 4,
                    borderLeftColor: activeShotTheme.solid,
                    boxShadow: "var(--neu-raised-sm)",
                  }}
                >
                  {/* Selected Shot Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full shrink-0"
                        style={{
                          background: activeShotTheme.soft,
                          color: activeShotTheme.ink,
                          border: `1px solid ${activeShotTheme.border}`,
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: activeShotTheme.solid }}
                          aria-hidden="true"
                        />
                        Shot {activeShotIndex + 1} ·{" "}
                        {activeAsset ? copy.rooms[activeAsset.inferredCategory] : "No clip"}
                      </span>
                      <span
                        className="text-sm truncate"
                        style={{ color: "var(--ink-secondary)" }}
                        title={activeAsset?.fileName}
                      >
                        ({activeAsset?.fileName ?? "No file selected"})
                      </span>
                      <span
                        className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-full"
                        style={{
                          background: "var(--surface-recessed)",
                          color: "var(--ink-secondary)",
                        }}
                      >
                        {formatDurationShort(
                          Math.max(500, activeShot.timelineEndMs - activeShot.timelineStartMs),
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                      <button
                        type="button"
                        disabled={project.assets.length === 0}
                        className="neu-keycap min-h-[44px] sm:min-h-[34px]"
                        style={{ padding: "5px 12px" }}
                        onClick={() => setSwapTargetShotId(activeShot.id)}
                      >
                        <Layers size={14} strokeWidth={1.9} />
                        <span>{sCopy.swapClipBtn}</span>
                      </button>

                      <button
                        type="button"
                        className="neu-keycap min-h-[44px] sm:min-h-[34px]"
                        style={{ padding: "5px 12px" }}
                        aria-pressed={activeShot.pinned}
                        data-active={activeShot.pinned}
                        onClick={() => togglePinShot(activeShot.id)}
                      >
                        <Pin size={14} strokeWidth={1.9} />
                        <span>{activeShot.pinned ? sCopy.pinnedLabel : sCopy.pinShotBtn}</span>
                      </button>
                    </div>
                  </div>

                  {/* Camera Motion Pills + Framing Mode Switch */}
                  <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto] gap-4 items-start">
                    <div className="space-y-2 min-w-0">
                      <span className="neu-label block">{sCopy.cameraMotionLabel}</span>
                      <div
                        className="flex flex-wrap gap-2"
                        role="group"
                        aria-label={sCopy.cameraMotionLabel}
                      >
                        {CAMERA_MOTION_IDS.map((moveId) => {
                          const isActiveMove = (activeShot.kenBurns ?? "push-in") === moveId;
                          return (
                            <button
                              key={moveId}
                              type="button"
                              className="neu-keycap min-h-[44px] sm:min-h-[36px]"
                              style={{ padding: "6px 14px" }}
                              data-active={isActiveMove}
                              aria-pressed={isActiveMove}
                              onClick={() => {
                                updateShotKenBurns(activeShot.id, moveId);
                                selectShot(activeShot.id, true);
                              }}
                            >
                              {copy.kenBurns[moveId]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Framing Switch: Full Bleed ("cover") | Frosted Fit ("frosted-contain") */}
                    <div className="space-y-2 min-w-0 max-w-full">
                      <span className="neu-label block">{sCopy.framingLabel}</span>
                      <div className="neu-track" role="group" aria-label={sCopy.framingLabel}>
                        {(
                          [
                            { id: "cover", label: sCopy.framingCover },
                            { id: "frosted-contain", label: sCopy.framingFrosted },
                          ] as Array<{ id: ShotFitMode; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[34px]"
                            style={{ padding: "5px 12px" }}
                            aria-pressed={effectiveActiveFitMode === opt.id}
                            onClick={() => updateShotFitMode(activeShot.id, opt.id)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Subject Focal-Point Picker */}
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
                        <span className="neu-label">{sCopy.focalPickerTitle}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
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
                          className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[30px]"
                          style={{ padding: "4px 10px" }}
                          onClick={() => updateShotFocalPoint(activeShot.id, undefined)}
                        >
                          <RotateCcw size={12} strokeWidth={2} />
                          <span>{sCopy.focalResetBtn}</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <div
                        role="application"
                        tabIndex={0}
                        aria-label={sCopy.focalPickerTitle}
                        className="focal-picker-box w-full max-w-[280px] aspect-[16/10]"
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          isDraggingFocalRef.current = true;
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // Ignore synthetic events without pointer capture
                          }
                          commitFocalFromPointer(e, activeShot.id);
                        }}
                        onPointerMove={(e) => {
                          if (!isDraggingFocalRef.current) return;
                          commitFocalFromPointer(e, activeShot.id);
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
                          const step = e.shiftKey ? 0.01 : 0.05;
                          let dx = 0;
                          let dy = 0;
                          if (e.key === "ArrowLeft") dx = -step;
                          else if (e.key === "ArrowRight") dx = step;
                          else if (e.key === "ArrowUp") dy = -step;
                          else if (e.key === "ArrowDown") dy = step;
                          else return;
                          e.preventDefault();
                          const clamp01 = (v: number) =>
                            Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
                          updateShotFocalPoint(activeShot.id, {
                            x: clamp01(activeFocalPoint.x + dx),
                            y: clamp01(activeFocalPoint.y + dy),
                          });
                        }}
                      >
                        <ShotThumb asset={activeAsset} />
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
                        className="text-xs m-0 flex-1 min-w-0 sm:min-w-[180px] leading-relaxed"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {sCopy.focalPickerHint}
                      </p>
                    </div>
                  </div>

                  {/* Video Start Trim Slider */}
                  {activeAsset &&
                    activeAsset.kind === "video" &&
                    activeAsset.durationMs > 2000 && (
                      <div
                        className="pt-3 border-t space-y-2"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <div className="flex items-center justify-between text-sm">
                          <label htmlFor="shot-trim-start" className="neu-label">
                            {isId ? "Titik mulai shot" : "Shot start point"}
                          </label>
                          <span
                            className="font-mono-tabular text-sm font-semibold"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {(activeShot.sourceStartMs / 1000).toFixed(1)}s /{" "}
                            {(activeAsset.durationMs / 1000).toFixed(1)}s
                          </span>
                        </div>
                        <input
                          id="shot-trim-start"
                          type="range"
                          min={0}
                          max={Math.max(0, activeAsset.durationMs - 1000)}
                          step={100}
                          value={activeShot.sourceStartMs}
                          onChange={(e) => {
                            const start = Number(e.target.value);
                            const span = Math.max(
                              800,
                              activeShot.timelineEndMs - activeShot.timelineStartMs,
                            );
                            trimShotSource(
                              activeShot.id,
                              start,
                              Math.min(activeAsset.durationMs, start + span),
                            );
                          }}
                          className="neu-fader"
                        />
                      </div>
                    )}
                </div>
              )}
            </div>
          )}

          {/* ============================================================
              TAB 3: Voice & Sync
              ============================================================ */}
          {inspectorTab === "script" && (
            <div
              key={`${activeScene.id}:script`}
              id="inspector-panel-script"
              role="tabpanel"
              aria-labelledby="inspector-tab-script"
              className="space-y-4 motion-panel-soft"
            >
              {/* Voiceover Script + Stale Caution Pill */}
              <div className="neu-field">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="scene-spoken-line" className="neu-label">
                    {sCopy.voiceScriptLabel}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="font-mono-tabular text-xs font-semibold px-2.5 py-1 rounded-full"
                      style={{
                        background: "var(--surface-recessed)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {spokenSeconds > 0
                        ? `~${spokenSeconds} ${isId ? "dtk" : "sec"}`
                        : isId
                          ? "Hening"
                          : "Silent"}
                    </span>

                    {project.invalidationState.voiceStale && (
                      <div
                        className="inline-flex items-center gap-1 sm:gap-2 px-2.5 py-0 sm:py-1 rounded-full text-xs font-semibold"
                        style={{
                          background: "#FEF3E2",
                          color: "#92400E",
                          border: "1px solid rgba(180, 83, 9, 0.32)",
                        }}
                      >
                        <span
                          className="neu-led neu-led--sm neu-led--caution shrink-0"
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          onClick={() => setMode("audio")}
                          className="inline-flex items-center gap-1 font-bold underline underline-offset-2 cursor-pointer border-0 bg-transparent min-h-[40px] sm:min-h-0 px-2 py-1.5 sm:p-0"
                          style={{ color: "#92400E" }}
                        >
                          <span>{sCopy.refreshVoiceBtn}</span>
                          <ArrowRight size={12} strokeWidth={2.2} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <textarea
                  id="scene-spoken-line"
                  rows={3}
                  className="neu-input resize-y"
                  value={activeScene.spokenText}
                  onChange={(e) =>
                    updateScene(activeScene.id, { spokenText: e.target.value })
                  }
                  placeholder={sCopy.voiceScriptLabel}
                />
              </div>

              {/* Caption Style (Karaoke | Classic) Segmented Track */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="neu-label">{sCopy.captionStyleTitle}</span>
                <div
                  className="neu-track"
                  role="group"
                  aria-label={sCopy.captionStyleTitle}
                >
                  <button
                    type="button"
                    className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[34px]"
                    style={{ padding: "5px 12px" }}
                    aria-pressed={activeCaptionStyle === "karaoke"}
                    onClick={() => setCaptionStyle("karaoke")}
                  >
                    <Sparkles size={13} strokeWidth={1.9} />
                    <span>{sCopy.captionStyleKaraoke}</span>
                  </button>
                  <button
                    type="button"
                    className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[34px]"
                    style={{ padding: "5px 12px" }}
                    aria-pressed={activeCaptionStyle === "sentence"}
                    onClick={() => setCaptionStyle("sentence")}
                  >
                    <Type size={13} strokeWidth={1.9} />
                    <span>{sCopy.captionStyleSentence}</span>
                  </button>
                </div>
              </div>

              {/* Interactive Words ↔ Shots Synced Phrase Strip */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="neu-label">{sCopy.phraseSyncLabel}</span>
                  <span className="text-xs" style={{ color: "var(--ink-faint)" }}>
                    {sCopy.phraseSyncHint}
                  </span>
                </div>

                {spokenPhrases.length > 0 ? (
                  <div
                    className="phrase-sync-tray"
                    role="group"
                    aria-label="Spoken phrases synced to shots"
                  >
                    {spokenPhrases.map((phrase, pIdx) => {
                      const theme = getShotTheme(phrase.shotIndex);
                      const isPhraseShotActive =
                        phrase.shotId !== null && activeShot?.id === phrase.shotId;
                      const nextPhrase = spokenPhrases[pIdx + 1];
                      const hasCutHere =
                        nextPhrase !== undefined &&
                        phrase.shotId !== null &&
                        nextPhrase.shotId !== null &&
                        phrase.shotId !== nextPhrase.shotId;

                      return (
                        <Fragment key={phrase.id}>
                          <button
                            type="button"
                            data-active={isPhraseShotActive}
                            className="phrase-pill min-h-[44px] sm:min-h-[38px]"
                            style={{
                              borderColor: isPhraseShotActive ? theme.solid : undefined,
                            }}
                            onClick={() => {
                              if (phrase.shotId) {
                                selectShot(phrase.shotId, true);
                                const matchedShot = sceneShots.find(
                                  (sh) => sh.id === phrase.shotId,
                                );
                                if (matchedShot) {
                                  const clampedPhraseMs = Math.max(
                                    matchedShot.timelineStartMs,
                                    Math.min(matchedShot.timelineEndMs - 150, phrase.startMs),
                                  );
                                  setCurrentTimeMs(clampedPhraseMs);
                                }
                              } else {
                                setCurrentTimeMs(phrase.startMs);
                              }
                            }}
                          >
                            <span
                              className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full shrink-0"
                              style={{
                                background: theme.soft,
                                color: theme.ink,
                              }}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ background: theme.solid }}
                                aria-hidden="true"
                              />
                              Shot {phrase.shotIndex + 1}
                            </span>
                            <span className="text-sm font-medium">{phrase.text}</span>
                          </button>

                          {nextPhrase && (
                            <button
                              type="button"
                              disabled={!canAddAnotherShot}
                              data-has-cut={hasCutHere}
                              className="phrase-cut-btn min-w-[40px] h-[40px] sm:min-w-[30px] sm:h-[30px]"
                              title={
                                hasCutHere
                                  ? "Cut switches shot here — click to add another cut"
                                  : "Add cut here"
                              }
                              aria-label={`Add B-roll cut after phrase ${pIdx + 1}`}
                              onClick={() => {
                                const splitRatio = Math.max(
                                  0.15,
                                  Math.min(0.85, phrase.endRatio),
                                );
                                addShotToScene(activeScene.id, splitRatio);
                              }}
                            >
                              <Scissors size={13} strokeWidth={2} />
                              {hasCutHere && <span>Cut</span>}
                            </button>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                ) : (
                  <p
                    className="text-sm m-0 px-3.5 py-2.5 rounded-[12px]"
                    style={{
                      background: "var(--surface-recessed)",
                      color: "var(--ink-faint)",
                    }}
                  >
                    {isId
                      ? "Tulis narasi di atas untuk melihat setiap frasa terhubung ke shot B-roll."
                      : "Write narration above to see each spoken phrase mapped to its B-roll shot."}
                  </p>
                )}
              </div>
            </div>
          )}
        </article>
      ) : (
        <div className="neu-raised p-10 text-center space-y-4">
          <p className="text-base m-0" style={{ color: "var(--ink-secondary)" }}>
            {sCopy.noScenesEmpty}
          </p>
          <button type="button" className="neu-keycap-primary" onClick={addScene}>
            <Plus size={16} />
            <span>{sCopy.addFirstSceneBtn}</span>
          </button>
        </div>
      )}

      {/* Shot-Targeted Swap Clip Modal */}
      {swapModalMount.shouldRender && effectiveSwapTargetShotId && activeScene && (
        <>
          <div
            className="neu-drawer-backdrop motion-backdrop"
            data-phase={swapModalMount.phase}
            onClick={() => setSwapTargetShotId(null)}
          />
          <div className="fixed inset-0 z-[52] flex items-center justify-center p-3 pointer-events-none">
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Swap clip for S${activeIdx + 1} Shot ${swapTargetShotIdx + 1}`}
              data-phase={swapModalMount.phase}
              className={`${swapModalMount.phase === "open" ? "pointer-events-auto" : "pointer-events-none"} motion-modal w-[min(620px,calc(100vw-24px))] max-h-[82dvh] overflow-y-auto overscroll-contain neu-raised p-4 sm:p-7 space-y-5`}
              style={{ background: "var(--bg-chassis)" }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-semibold m-0">
                    {sCopy.swapClipBtn} · S{activeIdx + 1} / Shot {swapTargetShotIdx + 1}
                  </h3>
                </div>
                <button
                  type="button"
                  className="neu-keycap shrink-0 min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0"
                  style={{ padding: "6px 10px" }}
                  onClick={() => setSwapTargetShotId(null)}
                  aria-label="Close clip picker"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {project.assets.map((asset) => {
                  const isCurrent = swapTargetShot?.assetId === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        if (swapTargetShot) {
                          swapShotAsset(swapTargetShot.id, asset.id);
                          selectShot(swapTargetShot.id, true);
                        } else {
                          assignAssetToScene(activeScene.id, asset.id);
                          auditionScene(activeScene.id);
                        }
                        setSwapTargetShotId(null);
                      }}
                      className="text-left p-3 rounded-[14px] cursor-pointer border transition-all motion-card-lift"
                      style={{
                        background: isCurrent ? "var(--accent-soft)" : "var(--surface-raised)",
                        boxShadow: isCurrent ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                        borderColor: isCurrent
                          ? "rgba(217, 78, 40, 0.38)"
                          : "rgba(255, 255, 255, 0.85)",
                      }}
                    >
                      <div className="aspect-[16/10] w-full rounded-[8px] overflow-hidden bg-[#18181B] mb-2.5">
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
                            className="w-full h-full object-cover"
                          />
                        ) : null}
                      </div>
                      <p
                        className="text-sm font-semibold truncate m-0"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {copy.rooms[asset.inferredCategory]}
                      </p>
                      <p
                        className="text-xs truncate m-0 mt-0.5"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {asset.fileName}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
