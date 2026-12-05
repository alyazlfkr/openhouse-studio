import { useMemo, useRef } from "react";
import { AlertTriangle, Check, Loader2, Palette, PenLine, Sparkles, Split } from "lucide-react";
import {
  formatIdrEstimate,
  formatUsdEstimate,
  isLocalEndpoint,
} from "@revs/ai-providers";
import type {
  AspectRatioPreset,
  ColorGradePreset,
  CreativeArchetype,
  LookId,
} from "@revs/shared-types";
import { getUiCopy } from "../lib/i18n.ts";
import { useSlidingTrackIndicator } from "../lib/motion.ts";
import { computeProjectCostEstimate } from "../lib/studio-bridge.ts";
import { useStudioStore } from "../store/studio-store.ts";

const LOOK_IDS: readonly LookId[] = ["luxury-editorial", "clean-modern", "flash-promo"];
const ASPECT_RATIOS: readonly AspectRatioPreset[] = ["9:16", "4:5", "16:9"];
const COLOR_GRADES: readonly ColorGradePreset[] = [
  "original",
  "airy-daylight",
  "golden-hour",
  "architectural-crisp",
  "warm-editorial",
];
const ARCHETYPES: readonly CreativeArchetype[] = [
  "architectural-luxury",
  "scroll-stopper-promo",
  "lifestyle-commute",
  "investor-spec",
  "photo-to-reel",
];
const DURATIONS: readonly (15 | 30 | 45)[] = [15, 30, 45];

export function ConceptConsole() {
  const project = useStudioStore((s) => s.activeProject);
  const byok = useStudioStore((s) => s.byok);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const concept = useStudioStore((s) => s.concept);
  const selectedSceneId = useStudioStore((s) => s.selectedSceneId);
  const busyMessage = useStudioStore((s) => s.busyMessage);

  const setLookId = useStudioStore((s) => s.setLookId);
  const setColorGrade = useStudioStore((s) => s.setColorGrade);
  const setAspectRatio = useStudioStore((s) => s.setAspectRatio);
  const setArchetype = useStudioStore((s) => s.setArchetype);
  const updateConcept = useStudioStore((s) => s.updateConcept);
  const toggleAbHooks = useStudioStore((s) => s.toggleAbHooks);
  const craftStoryboard = useStudioStore((s) => s.craftStoryboard);
  const auditionScene = useStudioStore((s) => s.auditionScene);
  const setDrawer = useStudioStore((s) => s.setDrawer);
  const setMode = useStudioStore((s) => s.setMode);

  const copy = getUiCopy(uiLanguage);
  const cCopy = copy.concept;
  const aiCopy = copy.aiDrawer;
  const isBusy = Boolean(busyMessage);
  const activeColorGrade: ColorGradePreset = project.colorGrade ?? "original";
  const activeAspectRatio: AspectRatioPreset = project.aspectRatio ?? "9:16";
  const hasManualSceneEdits = project.scenes.some((s) => s.provenance === "user-edited");
  const durationTrackRef = useRef<HTMLDivElement | null>(null);
  const modeTrackRef = useRef<HTMLDivElement | null>(null);
  const durationIndicator = useSlidingTrackIndicator(durationTrackRef, concept.targetSeconds);
  const modeIndicator = useSlidingTrackIndicator(modeTrackRef, `${concept.mode}:${uiLanguage}`);

  const creativeCost = useMemo(
    () => computeProjectCostEstimate(project, byok, concept.briefNotes).creative,
    [project, byok, concept.briefNotes],
  );

  const isActiveCreativeReady =
    (byok.activeCreativeProvider === "gemini" && Boolean(byok.geminiApiKey.trim())) ||
    (byok.activeCreativeProvider === "openai" && Boolean(byok.openaiApiKey.trim())) ||
    (byok.activeCreativeProvider === "anthropic" && Boolean(byok.anthropicApiKey.trim())) ||
    (byok.activeCreativeProvider === "openrouter" &&
      (Boolean(byok.openrouterApiKey.trim()) || isLocalEndpoint(byok.openrouterBaseUrl)));

  const activeCreativeProviderLabel =
    byok.activeCreativeProvider === "offline"
      ? aiCopy.offlinePlannerLabel
      : byok.activeCreativeProvider === "gemini"
        ? `Gemini · ${creativeCost.displayName}`
        : byok.activeCreativeProvider === "openai"
          ? `OpenAI · ${creativeCost.displayName}`
          : byok.activeCreativeProvider === "anthropic"
            ? `Claude · ${creativeCost.displayName}`
            : `${creativeCost.isLocalFree ? "Ollama" : "OpenRouter"} · ${creativeCost.displayName}`;

  const storyboardCostBadge =
    concept.mode === "script" || creativeCost.isOffline || !isActiveCreativeReady
      ? `${aiCopy.costOffline} · Rp 0`
      : creativeCost.isLocalFree
        ? `${creativeCost.displayName} · ${aiCopy.costLocalFree}`
        : creativeCost.freeTierEligible
          ? `${creativeCost.displayName} · ${aiCopy.costFreeTier}`
          : `${creativeCost.displayName} · ~${formatUsdEstimate(creativeCost.estimatedUsd)} (≈ ${formatIdrEstimate(creativeCost.estimatedIdr)})`;

  const handleSelectLook = (id: LookId) => {
    setLookId(id);
    const previewSceneId = selectedSceneId ?? project.scenes[0]?.id;
    if (previewSceneId) {
      auditionScene(previewSceneId);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void craftStoryboard();
  };

  return (
    <section
      id="mode-panel-concept"
      role="tabpanel"
      aria-labelledby="mode-tab-concept"
      className="space-y-7"
    >
      <header className="space-y-1">
        <h1
          className="font-display text-2xl font-semibold leading-tight m-0"
          style={{ color: "var(--ink-primary)" }}
        >
          {cCopy.heading}
        </h1>
        <p className="text-base m-0" style={{ color: "var(--ink-secondary)" }}>
          {cCopy.subtitle}
        </p>
      </header>

      {/* Section 1 — Instant Live Visual Theme */}
      <div className="neu-raised p-4 sm:p-6 lg:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {cCopy.liveLookTitle}
            </h2>
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full"
              style={{
                background: "var(--surface-recessed)",
                color: "var(--ink-secondary)",
              }}
            >
              <span className="neu-led neu-led--sm neu-led--ready" aria-hidden="true" />
              <span>{cCopy.liveLookBadge}</span>
            </span>
          </div>

          <button
            type="button"
            className="neu-keycap min-h-[44px] sm:min-h-[38px] max-w-full"
            style={{ padding: "6px 14px" }}
            onClick={() => setDrawer("brand-kit")}
          >
            <Palette size={15} strokeWidth={1.8} />
            <span>{cCopy.customizeBrandBtn} →</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {LOOK_IDS.map((id) => {
            const info = copy.looks[id];
            const selected = project.lookId === id;
            const titleFontClass =
              id === "luxury-editorial"
                ? "font-canvas-serif italic text-xl font-semibold"
                : id === "flash-promo"
                  ? "font-swiss text-lg font-bold"
                  : "font-display text-lg font-semibold";
            const titleFontFamily =
              id === "luxury-editorial"
                ? "var(--font-canvas-serif)"
                : id === "flash-promo"
                  ? "var(--font-swiss)"
                  : "var(--font-display)";

            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectLook(id)}
                aria-pressed={selected}
                className="text-left p-5 rounded-[18px] cursor-pointer transition-all motion-card-lift border flex flex-col gap-2.5"
                style={{
                  background: selected ? "var(--accent-soft)" : "var(--surface-raised)",
                  boxShadow: selected ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                  borderColor: selected
                    ? "rgba(217, 78, 40, 0.38)"
                    : "rgba(255, 255, 255, 0.85)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-xs font-semibold px-2.5 py-1 rounded-full"
                    style={{
                      background: selected ? "var(--accent-primary)" : "var(--surface-recessed)",
                      color: selected ? "#FFFFFF" : "var(--ink-secondary)",
                    }}
                  >
                    {info.badge}
                  </span>
                  {selected && (
                    <Check size={16} strokeWidth={2.4} style={{ color: "var(--accent-hover)" }} />
                  )}
                </div>
                <p
                  className={`${titleFontClass} m-0 leading-snug`}
                  style={{ color: "var(--ink-primary)", fontFamily: titleFontFamily }}
                >
                  {info.title}
                </p>
                <p
                  className="text-sm m-0 leading-relaxed"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {info.subtitle}
                </p>
              </button>
            );
          })}
        </div>
        {/* Color Grade Presets Pill Strip */}
        <hr className="neu-divider" />
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="neu-label">{cCopy.colorGradeTitle}</span>
            <span className="text-xs" style={{ color: "var(--ink-secondary)" }}>
              {copy.colorGrades[activeColorGrade].desc}
            </span>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={cCopy.colorGradeTitle}>
            {COLOR_GRADES.map((grade) => {
              const isSelected = activeColorGrade === grade;
              return (
                <button
                  key={grade}
                  type="button"
                  className="neu-keycap text-sm min-h-[44px] sm:min-h-[36px]"
                  style={{ padding: "6px 14px" }}
                  data-active={isSelected}
                  aria-pressed={isSelected}
                  title={copy.colorGrades[grade].desc}
                  onClick={() => setColorGrade(grade)}
                >
                  {copy.colorGrades[grade].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Video Format / Aspect Ratio Pill Strip */}
        <hr className="neu-divider" />
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="neu-label">{cCopy.aspectRatioTitle}</span>
            <span className="font-mono-tabular text-xs font-semibold" style={{ color: "var(--ink-secondary)" }}>
              {activeAspectRatio === "9:16"
                ? "1080 × 1920"
                : activeAspectRatio === "4:5"
                  ? "1080 × 1350"
                  : "1920 × 1080"}
            </span>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={cCopy.aspectRatioTitle}>
            {ASPECT_RATIOS.map((ratio) => {
              const isSelected = activeAspectRatio === ratio;
              const label =
                ratio === "9:16"
                  ? cCopy.aspect916
                  : ratio === "4:5"
                    ? cCopy.aspect45
                    : cCopy.aspect169;
              return (
                <button
                  key={ratio}
                  type="button"
                  className="neu-keycap text-sm min-h-[44px] sm:min-h-[36px]"
                  style={{ padding: "6px 14px" }}
                  data-active={isSelected}
                  aria-pressed={isSelected}
                  onClick={() => setAspectRatio(ratio)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Section 2 — Storyboard & Script Generator */}
      <form onSubmit={handleSubmit} className="neu-raised p-4 sm:p-6 lg:p-7 space-y-6">
        <div className="space-y-1">
          <h2
            className="font-display text-xl font-semibold m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {cCopy.generatorTitle}
          </h2>
          <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
            {cCopy.abHooksDesc}
          </p>
        </div>

        {/* 5 Clean Story Angle Pills */}
        <div className="space-y-3">
          <span className="neu-label block">{cCopy.storyAngle}</span>
          <div className="flex flex-wrap gap-2.5">
            {ARCHETYPES.map((arch) => {
              const selected = concept.storyAngle === arch;
              return (
                <button
                  key={arch}
                  type="button"
                  onClick={() => setArchetype(arch)}
                  className="neu-keycap motion-card-lift"
                  data-active={selected}
                  aria-pressed={selected}
                >
                  {copy.archetypes[arch].title}
                </button>
              );
            })}
          </div>
          <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
            {copy.archetypes[concept.storyAngle].subtitle}
          </p>
        </div>

        <hr className="neu-divider" />

        {/* Duration Pills + 3 Hook Variations Switch */}
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="space-y-2">
            <span className="neu-label block">{cCopy.videoLength}</span>
            <div
              ref={durationTrackRef}
              className="neu-track neu-track--sliding flex-nowrap"
              data-indicator-ready={durationIndicator.ready}
              role="group"
              aria-label={cCopy.videoLength}
            >
              <span
                className="neu-track-indicator"
                style={durationIndicator.style}
                aria-hidden="true"
              />
              {DURATIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className="neu-track-item font-mono-tabular min-h-[44px] sm:min-h-[40px]"
                  aria-pressed={concept.targetSeconds === sec}
                  onClick={() => updateConcept({ targetSeconds: sec })}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="neu-label block">{cCopy.openingHooks}</span>
            <button
              type="button"
              className="neu-keycap"
              aria-pressed={project.enableAbHooks}
              data-active={project.enableAbHooks}
              onClick={() => toggleAbHooks(!project.enableAbHooks)}
            >
              <span
                className={
                  project.enableAbHooks
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <Split size={15} strokeWidth={1.8} />
              <span>{cCopy.abHooksToggle}</span>
            </button>
          </div>
        </div>

        <hr className="neu-divider" />

        {/* Simple AI Writer | My Own Script Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            ref={modeTrackRef}
            className="neu-track neu-track--sliding flex-nowrap"
            data-indicator-ready={modeIndicator.ready}
            role="group"
            aria-label={cCopy.aiWriter}
          >
            <span
              className="neu-track-indicator"
              style={modeIndicator.style}
              aria-hidden="true"
            />
            <button
              type="button"
              className="neu-track-item min-h-[44px] sm:min-h-[40px] px-3 sm:px-4"
              aria-pressed={concept.mode === "ai"}
              onClick={() => updateConcept({ mode: "ai" })}
            >
              <Sparkles size={15} strokeWidth={1.8} />
              <span>{cCopy.aiWriter}</span>
            </button>
            <button
              type="button"
              className="neu-track-item min-h-[44px] sm:min-h-[40px] px-3 sm:px-4"
              aria-pressed={concept.mode === "script"}
              onClick={() => updateConcept({ mode: "script" })}
            >
              <PenLine size={15} strokeWidth={1.8} />
              <span>{cCopy.ownScript}</span>
            </button>
          </div>

          <span
            className="text-xs font-semibold inline-flex items-center gap-2 px-3 py-1.5 rounded-full max-w-full"
            style={{
              background: "var(--surface-recessed)",
              color: "var(--ink-secondary)",
            }}
            title={creativeCost.usedModel}
          >
            <span
              className={
                isActiveCreativeReady
                  ? "neu-led neu-led--sm neu-led--ready"
                  : "neu-led neu-led--sm neu-led--caution"
              }
              aria-hidden="true"
            />
            <span>{activeCreativeProviderLabel}</span>
          </span>
        </div>

        {concept.mode === "ai" ? (
          <div key="ai" className="neu-field motion-panel-soft">
            <label htmlFor="concept-brief-notes" className="neu-label">
              {cCopy.briefLabel}
            </label>
            <textarea
              id="concept-brief-notes"
              rows={3}
              className="neu-input resize-y"
              value={concept.briefNotes}
              onChange={(e) => updateConcept({ briefNotes: e.target.value })}
              placeholder={cCopy.briefPlaceholder}
            />
          </div>
        ) : (
          <div key="script" className="neu-field motion-panel-soft">
            <label htmlFor="concept-own-script" className="neu-label">
              {cCopy.ownScriptLabel}
            </label>
            <textarea
              id="concept-own-script"
              rows={5}
              className="neu-input resize-y"
              value={concept.pastedScript}
              onChange={(e) => updateConcept({ pastedScript: e.target.value })}
              placeholder={cCopy.ownScriptPlaceholder}
            />
          </div>
        )}

        {/* Non-blocking manual edits notice + Primary CTA */}
        {hasManualSceneEdits && (
          <div
            role="status"
            className="rounded-xl px-4 py-3 flex items-center gap-2.5 border text-sm"
            style={{
              borderColor: "rgba(180, 83, 9, 0.3)",
              background: "#FDF6EC",
              color: "var(--ink-primary)",
            }}
          >
            <AlertTriangle
              size={16}
              strokeWidth={2}
              className="shrink-0"
              style={{ color: "var(--led-caution)" }}
            />
            <span className="font-medium">{cCopy.manualEditsCaution}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <button
            type="button"
            disabled={isBusy}
            className="neu-keycap"
            onClick={() => void craftStoryboard({ nextAngle: true })}
          >
            <span>{cCopy.tryNewAngleBtn}</span>
          </button>
          <div className="flex flex-wrap items-center gap-2.5 max-w-full min-w-0">
            {hasManualSceneEdits && (
              <button
                type="button"
                className="neu-keycap"
                onClick={() => setMode("scenes")}
              >
                <span>{cCopy.keepCurrentScenesBtn} →</span>
              </button>
            )}
            <span
              className="font-mono-tabular text-xs font-semibold px-3 py-1.5 rounded-full max-w-full break-words"
              style={{
                background: "var(--surface-recessed)",
                color: "var(--ink-secondary)",
              }}
            >
              {storyboardCostBadge}
            </span>
            <button
              type="submit"
              disabled={isBusy}
              className="neu-keycap-primary max-w-full"
            >
              {isBusy ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Sparkles size={17} strokeWidth={2} />
              )}
              <span>{cCopy.createStoryboardBtn}</span>
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
