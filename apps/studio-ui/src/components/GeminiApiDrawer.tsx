import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calculator,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  ANTHROPIC_CREATIVE_MODELS,
  CUSTOM_ENDPOINT_PRESETS,
  ELEVENLABS_MODELS,
  GEMINI_CREATIVE_MODELS,
  GEMINI_TTS_MODELS,
  OPENAI_CREATIVE_MODELS,
  OPENAI_TRANSCRIBE_MODELS,
  OPENAI_TTS_MODELS,
  OPENAI_TTS_VOICES,
  formatIdrEstimate,
  formatModelOptionLabel,
  formatUsdEstimate,
  getModelPricing,
  isLocalEndpoint,
  type ByokProviderId,
} from "@revs/ai-providers";
import type { CreativeProvider, LocaleId } from "@revs/shared-types";
import { getUiCopy, type UiLanguage } from "../lib/i18n.ts";
import { useAnimatedMount, useSlidingTrackIndicator } from "../lib/motion.ts";
import {
  computeProjectCostEstimate,
  type ByokVoiceProvider,
} from "../lib/studio-bridge.ts";
import { useStudioStore } from "../store/studio-store.ts";

const PROVIDER_TABS: ReadonlyArray<{ id: ByokProviderId; label: string }> = [
  { id: "gemini", label: "Gemini" },
  { id: "elevenlabs", label: "ElevenLabs" },
  { id: "openai", label: "OpenAI" },
  { id: "anthropic", label: "Claude" },
  { id: "openrouter", label: "OpenRouter" },
];

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return "••••••••";
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

function capitalizeWord(str: string): string {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

function withCurrentOption(
  options: readonly string[],
  current: string,
): readonly string[] {
  const clean = current.trim();
  if (!clean || options.includes(clean)) return options;
  return [clean, ...options];
}

function formatTokenCount(tokens: number, unit: string): string {
  if (tokens >= 1000) {
    return `~${(tokens / 1000).toFixed(1)}K ${unit}`;
  }
  return `~${tokens} ${unit}`;
}

export function GeminiApiDrawer() {
  const activeDrawer = useStudioStore((s) => s.activeDrawer);
  const byok = useStudioStore((s) => s.byok);
  const elevenLabsVoices = useStudioStore((s) => s.elevenLabsVoices);
  const elevenLabsQuota = useStudioStore((s) => s.elevenLabsQuota);
  const customEndpointModels = useStudioStore((s) => s.customEndpointModels);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const project = useStudioStore((s) => s.activeProject);
  const concept = useStudioStore((s) => s.concept);
  const busyMessage = useStudioStore((s) => s.busyMessage);

  const setDrawer = useStudioStore((s) => s.setDrawer);
  const updateByok = useStudioStore((s) => s.updateByok);
  const saveProviderKey = useStudioStore((s) => s.saveProviderKey);
  const clearProviderKey = useStudioStore((s) => s.clearProviderKey);
  const testProviderKey = useStudioStore((s) => s.testProviderKey);
  const refreshElevenLabsVoices = useStudioStore((s) => s.refreshElevenLabsVoices);
  const refreshElevenLabsQuota = useStudioStore((s) => s.refreshElevenLabsQuota);
  const fetchCustomModels = useStudioStore((s) => s.fetchCustomModels);
  const setUiLanguage = useStudioStore((s) => s.setUiLanguage);
  const setLocale = useStudioStore((s) => s.setLocale);

  const [activeTab, setActiveTab] = useState<ByokProviderId>("gemini");
  const [keyDrafts, setKeyDrafts] = useState<Record<ByokProviderId, string>>({
    gemini: "",
    elevenlabs: "",
    openai: "",
    anthropic: "",
    openrouter: "",
  });
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [loadingQuota, setLoadingQuota] = useState(false);
  const [loadingCustomModels, setLoadingCustomModels] = useState(false);

  const providerTrackRef = useRef<HTMLDivElement | null>(null);
  const { shouldRender, phase } = useAnimatedMount(activeDrawer === "gemini-api", 250);
  const providerIndicator = useSlidingTrackIndicator(
    providerTrackRef,
    `${activeTab}:${shouldRender ? 1 : 0}`,
  );

  // Sync horizontal overflow edge fade & center active provider tab on narrow screens
  useEffect(() => {
    if (!shouldRender) return;
    const track = providerTrackRef.current;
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
  }, [shouldRender]);

  useEffect(() => {
    if (!shouldRender) return;
    const track = providerTrackRef.current;
    if (!track || track.scrollWidth <= track.clientWidth + 2) return;
    const selected = track.querySelector<HTMLElement>('[aria-selected="true"]');
    if (selected && typeof selected.scrollIntoView === "function") {
      selected.scrollIntoView({
        inline: "center",
        block: "nearest",
        behavior: "smooth",
      });
    }
  }, [activeTab, shouldRender]);

  const cost = useMemo(
    () => computeProjectCostEstimate(project, byok, concept.briefNotes),
    [project, byok, concept.briefNotes],
  );

  if (!shouldRender) return null;

  const copy = getUiCopy(uiLanguage);
  const aiCopy = copy.aiDrawer;
  const isBusy = Boolean(busyMessage);

  const savedKeyFor = (provider: ByokProviderId): string => {
    switch (provider) {
      case "gemini":
        return byok.geminiApiKey;
      case "elevenlabs":
        return byok.elevenlabsApiKey;
      case "openai":
        return byok.openaiApiKey;
      case "anthropic":
        return byok.anthropicApiKey;
      case "openrouter":
        return byok.openrouterApiKey;
    }
  };

  const isProviderConnected = (provider: ByokProviderId): boolean => {
    if (provider === "openrouter" && isLocalEndpoint(byok.openrouterBaseUrl)) {
      return true;
    }
    return Boolean(savedKeyFor(provider).trim());
  };

  const handleSaveProviderKey = (provider: ByokProviderId, e: React.FormEvent) => {
    e.preventDefault();
    const draft = keyDrafts[provider].trim();
    if (!draft) return;
    saveProviderKey(provider, draft);
    setKeyDrafts((prev) => ({ ...prev, [provider]: "" }));
  };

  const handleRefreshElevenLabsVoices = async () => {
    setLoadingVoices(true);
    try {
      await refreshElevenLabsVoices();
    } finally {
      setLoadingVoices(false);
    }
  };

  const handleRefreshElevenLabsQuota = async () => {
    setLoadingQuota(true);
    try {
      await refreshElevenLabsQuota();
    } finally {
      setLoadingQuota(false);
    }
  };

  const handleFetchCustomModels = async () => {
    setLoadingCustomModels(true);
    try {
      await fetchCustomModels();
    } finally {
      setLoadingCustomModels(false);
    }
  };

  const currentKeySaved = savedKeyFor(activeTab);
  const currentDraft = keyDrafts[activeTab];
  const selectedElevenVoice = elevenLabsVoices.find(
    (v) => v.voiceId === byok.elevenlabsVoiceId,
  );
  const isSelectedVoiceCloned =
    selectedElevenVoice && selectedElevenVoice.category !== "premade";

  const normalizedCustomUrl = byok.openrouterBaseUrl.trim().replace(/\/+$/, "");
  const activeCustomPreset =
    CUSTOM_ENDPOINT_PRESETS.find((preset) => preset.url === normalizedCustomUrl) ??
    CUSTOM_ENDPOINT_PRESETS[0];

  const visionTotalTokens = cost.vision.inputTokens + cost.vision.outputTokens;
  const creativeTotalTokens = cost.creative.inputTokens + cost.creative.outputTokens;

  const formatCostBadge = (opts: {
    isOffline?: boolean;
    isDemo?: boolean;
    isUpload?: boolean;
    isLocalFree?: boolean;
    freeTierEligible?: boolean;
    estimatedUsd: number;
    elevenLabsCredits?: number;
  }): string => {
    if (opts.isLocalFree) return aiCopy.costLocalFree;
    if (opts.isDemo) return `${aiCopy.costDemo} · $0.00`;
    if (opts.isUpload && opts.estimatedUsd <= 0) return `${aiCopy.costUpload} · $0.00`;
    if (opts.isOffline) return `${aiCopy.costOffline} · $0.00`;
    if (opts.elevenLabsCredits && opts.elevenLabsCredits > 0) {
      return `${opts.elevenLabsCredits.toLocaleString()} ${aiCopy.costCreditsUnit} (~${formatUsdEstimate(opts.estimatedUsd)})`;
    }
    if (opts.freeTierEligible) {
      return `${aiCopy.costFreeTier} (~${formatUsdEstimate(opts.estimatedUsd)})`;
    }
    return `~${formatUsdEstimate(opts.estimatedUsd)}`;
  };

  const visionCostValue = !cost.vision.provider
    ? aiCopy.costNoVisionKey
    : cost.vision.clipCount === 0
      ? "$0.00"
      : formatCostBadge({
          isLocalFree: cost.vision.isLocalFree,
          freeTierEligible: cost.vision.freeTierEligible,
          estimatedUsd: cost.vision.estimatedUsd,
        });

  const creativeCostValue = formatCostBadge({
    isOffline: cost.creative.isOffline,
    isLocalFree: cost.creative.isLocalFree,
    freeTierEligible: cost.creative.freeTierEligible,
    estimatedUsd: cost.creative.estimatedUsd,
  });

  const voiceCostValue = formatCostBadge({
    isDemo: cost.voice.provider === "demo",
    isUpload: cost.voice.provider === "upload",
    isOffline: cost.voice.isOffline,
    isLocalFree: cost.voice.isLocalFree,
    freeTierEligible: cost.voice.freeTierEligible,
    estimatedUsd: cost.voice.estimatedUsd,
    elevenLabsCredits: cost.voice.elevenLabsCredits,
  });

  return (
    <>
      <div
        className="neu-drawer-backdrop motion-backdrop"
        data-phase={phase}
        onClick={() => setDrawer(null)}
      />
      <aside
        className="neu-drawer neu-drawer--wide motion-drawer-right overscroll-contain space-y-5"
        data-phase={phase}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gemini-drawer-title"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2
              id="gemini-drawer-title"
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {aiCopy.title}
            </h2>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {aiCopy.subtitle}
            </p>
          </div>
          <button
            type="button"
            className="neu-keycap shrink-0 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[38px] px-2.5 py-1.5"
            onClick={() => setDrawer(null)}
            aria-label={aiCopy.closeBtn}
          >
            <X size={16} />
          </button>
        </div>

        {/* 1. Active Engine Routing Card */}
        <div className="neu-raised p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Cpu size={17} style={{ color: "var(--accent-primary)" }} />
            <h3 className="font-display text-lg font-semibold m-0">
              {aiCopy.activeRoutingSection}
            </h3>
          </div>

          <div className="neu-field-grid-2">
            <div className="neu-field">
              <label
                htmlFor="byok-creative-engine"
                className="neu-label"
                title={aiCopy.creativeEngineLabel}
              >
                {aiCopy.creativeEngineLabel}
              </label>
              <select
                id="byok-creative-engine"
                className="neu-input text-base sm:text-sm"
                value={byok.activeCreativeProvider}
                onChange={(e) =>
                  updateByok({ activeCreativeProvider: e.target.value as CreativeProvider })
                }
              >
                <option value="offline">{aiCopy.offlinePlannerLabel}</option>
                <option value="gemini">
                  Gemini {isProviderConnected("gemini") ? "✓" : ""}
                </option>
                <option value="openai">
                  OpenAI {isProviderConnected("openai") ? "✓" : ""}
                </option>
                <option value="anthropic">
                  Claude (Anthropic) {isProviderConnected("anthropic") ? "✓" : ""}
                </option>
                <option value="openrouter">
                  OpenRouter / Custom {isProviderConnected("openrouter") ? "✓" : ""}
                </option>
              </select>
            </div>

            <div className="neu-field">
              <label
                htmlFor="byok-voice-engine"
                className="neu-label"
                title={aiCopy.voiceEngineLabel}
              >
                {aiCopy.voiceEngineLabel}
              </label>
              <select
                id="byok-voice-engine"
                className="neu-input text-base sm:text-sm"
                value={byok.activeVoiceProvider}
                onChange={(e) =>
                  updateByok({ activeVoiceProvider: e.target.value as ByokVoiceProvider })
                }
              >
                <option value="demo">{aiCopy.demoVoiceLabel}</option>
                <option value="gemini">
                  Gemini TTS {isProviderConnected("gemini") ? "✓" : ""}
                </option>
                <option value="elevenlabs">
                  ElevenLabs {isProviderConnected("elevenlabs") ? "✓" : ""}
                </option>
                <option value="openai">
                  OpenAI TTS {isProviderConnected("openai") ? "✓" : ""}
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* 2. Live Estimated Cost & Credits Card */}
        <div className="neu-raised p-4 sm:p-6 space-y-3.5" aria-label={aiCopy.costTitle}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Calculator size={17} className="shrink-0" style={{ color: "var(--accent-primary)" }} />
              <h3 className="font-display text-base font-semibold m-0 truncate">
                {aiCopy.costTitle}
              </h3>
            </div>
            {cost.totals.elevenLabsCredits > 0 && (
              <span
                className="font-mono-tabular text-xs font-semibold px-2.5 py-0.5 rounded-full shrink-0"
                style={{
                  background: "var(--accent-soft)",
                  color: "var(--accent-ink-on-soft)",
                }}
              >
                {cost.totals.elevenLabsCredits.toLocaleString()} {aiCopy.costCreditsUnit}
              </span>
            )}
          </div>

          <div
            className="rounded-xl p-3.5 space-y-2.5"
            style={{ background: "var(--surface-recessed)" }}
          >
            {/* Row 1: Vision Auto-Tag */}
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-semibold m-0" style={{ color: "var(--ink-primary)" }}>
                  {aiCopy.costVisionRow}
                </p>
                <p className="font-mono-tabular m-0 truncate" style={{ color: "var(--ink-secondary)" }}>
                  {cost.vision.clipCount} {aiCopy.costClipsUnit}
                  {cost.vision.provider ? ` · ${cost.vision.displayName}` : ""}
                  {visionTotalTokens > 0
                    ? ` · ${formatTokenCount(visionTotalTokens, aiCopy.costTokensUnit)}`
                    : ""}
                </p>
              </div>
              <span
                className="font-mono-tabular font-semibold shrink-0 text-right ml-auto"
                style={{ color: "var(--ink-primary)" }}
              >
                {visionCostValue}
              </span>
            </div>

            <hr className="neu-divider" />

            {/* Row 2: Storyboard & Hooks */}
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-semibold m-0" style={{ color: "var(--ink-primary)" }}>
                  {aiCopy.costStoryboardRow}
                </p>
                <p className="font-mono-tabular m-0 truncate" style={{ color: "var(--ink-secondary)" }}>
                  {cost.creative.displayName}
                  {creativeTotalTokens > 0
                    ? ` · ${formatTokenCount(creativeTotalTokens, aiCopy.costTokensUnit)}`
                    : ""}
                </p>
              </div>
              <span
                className="font-mono-tabular font-semibold shrink-0 text-right ml-auto"
                style={{ color: "var(--ink-primary)" }}
              >
                {creativeCostValue}
              </span>
            </div>

            <hr className="neu-divider" />

            {/* Row 3: Voiceover & Sync */}
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 text-xs">
              <div className="min-w-0 flex-1">
                <p className="font-semibold m-0" style={{ color: "var(--ink-primary)" }}>
                  {aiCopy.costVoiceRow}
                </p>
                <p className="font-mono-tabular m-0 truncate" style={{ color: "var(--ink-secondary)" }}>
                  {cost.voice.spokenChars.toLocaleString()} {aiCopy.costCharsUnit} ·{" "}
                  {cost.voice.displayName}
                  {cost.voice.alignmentModel ? ` + ${cost.voice.alignmentModel}` : ""}
                </p>
              </div>
              <span
                className="font-mono-tabular font-semibold shrink-0 text-right ml-auto"
                style={{ color: "var(--ink-primary)" }}
              >
                {voiceCostValue}
              </span>
            </div>
          </div>

          {/* Total Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
              {aiCopy.costTotalFooter}
            </span>
            <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
              <span className="text-base font-bold" style={{ color: "var(--ink-primary)" }}>
                {formatUsdEstimate(cost.totals.reelUsd)}
              </span>
              <span className="text-xs font-semibold" style={{ color: "var(--ink-secondary)" }}>
                (≈ {formatIdrEstimate(cost.totals.reelIdr)})
              </span>
            </div>
          </div>

          {cost.vision.estimatedUsd > 0 && (
            <p
              className="font-mono-tabular text-xs m-0 text-right"
              style={{ color: "var(--ink-secondary)" }}
            >
              {aiCopy.costWithVisionNote}: {formatUsdEstimate(cost.totals.fullWithVisionUsd)} (≈{" "}
              {formatIdrEstimate(cost.totals.fullWithVisionIdr)})
            </p>
          )}

          <p className="text-xs m-0" style={{ color: "var(--ink-faint)" }}>
            {aiCopy.costDisclaimer}
          </p>
        </div>

        {/* 3. Compact 5-Provider Tab Switch + Active Provider Form */}
        <div className="neu-raised p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="neu-label">{aiCopy.providersSection}</span>
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{
                background: isProviderConnected(activeTab)
                  ? "rgba(21, 128, 61, 0.1)"
                  : "var(--surface-recessed)",
                color: isProviderConnected(activeTab)
                  ? "#166534"
                  : "var(--ink-secondary)",
              }}
            >
              <span
                className={
                  isProviderConnected(activeTab)
                    ? "neu-led neu-led--sm neu-led--ready"
                    : "neu-led neu-led--sm"
                }
                aria-hidden="true"
              />
              <span>
                {isProviderConnected(activeTab)
                  ? aiCopy.connectedBadge
                  : aiCopy.notConfiguredBadge}
              </span>
            </span>
          </div>

          {/* 5-Provider Segmented Track */}
          <div
            ref={providerTrackRef}
            className="neu-track neu-track--sliding oh-scroll-track w-full flex flex-nowrap items-center gap-1"
            data-indicator-ready={providerIndicator.ready}
            role="tablist"
            aria-label={aiCopy.providersSection}
          >
            <span
              className="neu-track-indicator"
              style={providerIndicator.style}
              aria-hidden="true"
            />
            {PROVIDER_TABS.map((tab) => {
              const hasKey = isProviderConnected(tab.id);
              return (
                <button
                  key={tab.id}
                  id={`ai-provider-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  aria-controls="ai-provider-panel"
                  className="neu-track-item flex-auto text-xs font-semibold whitespace-nowrap min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 gap-1.5"
                  onClick={() => setActiveTab(tab.id)}
                >
                  <span
                    className={
                      hasKey ? "neu-led neu-led--sm neu-led--ready" : "neu-led neu-led--sm"
                    }
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Provider-Specific Form */}
          <form
            key={activeTab}
            id="ai-provider-panel"
            role="tabpanel"
            aria-labelledby={`ai-provider-tab-${activeTab}`}
            onSubmit={(e) => handleSaveProviderKey(activeTab, e)}
            className="space-y-4 pt-1 motion-panel-soft"
          >
            {/* OpenRouter / Custom Endpoint Presets + Base URL */}
            {activeTab === "openrouter" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {CUSTOM_ENDPOINT_PRESETS.map((preset) => {
                    const isPresetActive = normalizedCustomUrl === preset.url;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[34px] px-3 py-1"
                        data-active={isPresetActive}
                        aria-pressed={isPresetActive}
                        onClick={() =>
                          updateByok({
                            openrouterBaseUrl: preset.url,
                            openrouterModel: preset.defaultModel,
                          })
                        }
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="neu-field">
                  <label htmlFor="byok-openrouter-url" className="neu-label">
                    {aiCopy.baseUrlLabel}
                  </label>
                  <input
                    id="byok-openrouter-url"
                    type="url"
                    className="neu-input"
                    value={byok.openrouterBaseUrl}
                    onChange={(e) => updateByok({ openrouterBaseUrl: e.target.value })}
                    placeholder="https://openrouter.ai/api/v1"
                  />
                </div>
              </div>
            )}

            {/* API Key Input */}
            <div className="neu-field">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`byok-key-${activeTab}`} className="neu-label">
                  {PROVIDER_TABS.find((t) => t.id === activeTab)?.label} API Key
                </label>
                {currentKeySaved && (
                  <span
                    className="font-mono-tabular text-xs font-medium"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {maskKey(currentKeySaved)}
                  </span>
                )}
              </div>
              <input
                id={`byok-key-${activeTab}`}
                type="password"
                autoComplete="off"
                className="neu-input"
                value={currentDraft}
                onChange={(e) =>
                  setKeyDrafts((prev) => ({ ...prev, [activeTab]: e.target.value }))
                }
                placeholder={
                  activeTab === "gemini"
                    ? `${aiCopy.apiKeyPlaceholder} (AIza...)`
                    : activeTab === "openai"
                      ? `${aiCopy.apiKeyPlaceholder} (sk-...)`
                      : activeTab === "anthropic"
                        ? `${aiCopy.apiKeyPlaceholder} (sk-ant-...)`
                        : aiCopy.apiKeyPlaceholder
                }
              />
            </div>

            {/* Action Row: Clear / Test / Save */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {currentKeySaved && (
                  <button
                    type="button"
                    className="neu-keycap text-sm min-h-[44px] sm:min-h-[38px] px-3 py-1.5"
                    style={{ color: "var(--led-danger)" }}
                    onClick={() => clearProviderKey(activeTab)}
                  >
                    <Trash2 size={14} />
                    <span>{aiCopy.clearKeyBtn}</span>
                  </button>
                )}
                {(currentKeySaved ||
                  (activeTab === "openrouter" && isLocalEndpoint(byok.openrouterBaseUrl))) && (
                  <button
                    type="button"
                    className="neu-keycap text-sm min-h-[44px] sm:min-h-[38px] px-3 py-1.5"
                    disabled={isBusy}
                    onClick={() => void testProviderKey(activeTab)}
                  >
                    {isBusy ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    <span>{aiCopy.testKeyBtn}</span>
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isBusy || !currentDraft.trim()}
                className="neu-keycap-primary text-sm min-h-[44px] sm:min-h-[38px] px-4 py-1.5"
              >
                <KeyRound size={15} />
                <span>{aiCopy.saveKeyBtn}</span>
              </button>
            </div>

            <hr className="neu-divider" />

            {/* Provider-Specific Model / Voice Controls */}
            {activeTab === "gemini" && (
              <div className="space-y-3.5">
                <div className="neu-field-grid-2">
                  <div className="neu-field">
                    <label
                      htmlFor="byok-gemini-creative-model"
                      className="neu-label"
                      title={aiCopy.scriptVisionModelLabel}
                    >
                      {aiCopy.scriptVisionModelLabel}
                    </label>
                    <select
                      id="byok-gemini-creative-model"
                      className="neu-input text-base sm:text-sm"
                      value={byok.geminiCreativeModel}
                      onChange={(e) => updateByok({ geminiCreativeModel: e.target.value })}
                    >
                      {withCurrentOption(GEMINI_CREATIVE_MODELS, byok.geminiCreativeModel).map(
                        (model) => (
                          <option key={model} value={model}>
                            {formatModelOptionLabel(model, uiLanguage)}
                          </option>
                        ),
                      )}
                    </select>
                  </div>

                  <div className="neu-field">
                    <label
                      htmlFor="byok-gemini-tts-model"
                      className="neu-label"
                      title={aiCopy.voiceTtsModelLabel}
                    >
                      {aiCopy.voiceTtsModelLabel}
                    </label>
                    <select
                      id="byok-gemini-tts-model"
                      className="neu-input text-base sm:text-sm"
                      value={byok.geminiTtsModel}
                      onChange={(e) => updateByok({ geminiTtsModel: e.target.value })}
                    >
                      {withCurrentOption(GEMINI_TTS_MODELS, byok.geminiTtsModel).map((model) => (
                        <option key={model} value={model}>
                          {formatModelOptionLabel(model, uiLanguage)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold"
                  style={{ color: "var(--accent-hover)" }}
                >
                  <span>{aiCopy.freeKeyLinkLabel}</span>
                  <ExternalLink size={14} />
                </a>
              </div>
            )}

            {activeTab === "elevenlabs" && (
              <div className="space-y-3.5">
                {isProviderConnected("elevenlabs") && (
                  <div
                    className="rounded-xl p-3.5 space-y-2.5"
                    style={{ background: "var(--surface-recessed)" }}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="text-xs font-semibold truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {aiCopy.elevenQuotaLabel}
                        </span>
                        {elevenLabsQuota?.tier && (
                          <span
                            className="text-xs font-semibold px-2 py-0.5 rounded-full capitalize shrink-0"
                            style={{
                              background: "var(--accent-soft)",
                              color: "var(--accent-ink-on-soft)",
                            }}
                          >
                            {elevenLabsQuota.tier}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="neu-keycap shrink-0 text-xs font-semibold min-h-[44px] sm:min-h-[30px] px-2.5 py-1"
                        disabled={loadingQuota}
                        onClick={() => void handleRefreshElevenLabsQuota()}
                        title={aiCopy.elevenQuotaRefreshBtn}
                        aria-label={aiCopy.elevenQuotaRefreshBtn}
                      >
                        {loadingQuota ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <RefreshCw size={12} />
                        )}
                        <span>{aiCopy.elevenQuotaRefreshBtn}</span>
                      </button>
                    </div>

                    {elevenLabsQuota ? (
                      <>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs font-mono-tabular">
                          <span className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                            {elevenLabsQuota.remainingCredits.toLocaleString()} /{" "}
                            {elevenLabsQuota.characterLimit.toLocaleString()}{" "}
                            {aiCopy.costCreditsUnit} {aiCopy.elevenQuotaRemaining}
                          </span>
                          <span className="font-semibold" style={{ color: "var(--accent-hover)" }}>
                            ~
                            {Math.floor(
                              elevenLabsQuota.remainingCredits /
                                Math.max(1, cost.voice.elevenLabsCredits || 250),
                            ).toLocaleString()}{" "}
                            {aiCopy.elevenQuotaReelsLeft}
                          </span>
                        </div>
                        <div
                          className="h-2 rounded-full overflow-hidden"
                          style={{
                            background: "var(--surface-raised)",
                            boxShadow: "var(--neu-inset)",
                          }}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${
                                elevenLabsQuota.characterLimit > 0
                                  ? Math.min(
                                      100,
                                      Math.max(
                                        0,
                                        (elevenLabsQuota.remainingCredits /
                                          elevenLabsQuota.characterLimit) *
                                          100,
                                      ),
                                    )
                                  : 0
                              }%`,
                              background: "var(--accent-primary)",
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <p className="text-xs m-0" style={{ color: "var(--ink-secondary)" }}>
                        {aiCopy.elevenQuotaRefreshBtn}
                      </p>
                    )}
                  </div>
                )}

                <div className="neu-field">
                  <label htmlFor="byok-eleven-model" className="neu-label">
                    {aiCopy.ttsModelLabel}
                  </label>
                  <select
                    id="byok-eleven-model"
                    className="neu-input"
                    value={byok.elevenlabsModel}
                    onChange={(e) => updateByok({ elevenlabsModel: e.target.value })}
                  >
                    {withCurrentOption(ELEVENLABS_MODELS, byok.elevenlabsModel).map((model) => (
                      <option key={model} value={model}>
                        {formatModelOptionLabel(model, uiLanguage)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="neu-field">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <label htmlFor="byok-eleven-voice" className="neu-label truncate">
                        {aiCopy.voiceLabel}
                      </label>
                      {isSelectedVoiceCloned && (
                        <span
                          className="inline-block text-xs font-semibold px-2 py-0.5 rounded-full shrink-0"
                          style={{
                            background: "var(--accent-soft)",
                            color: "var(--accent-ink-on-soft)",
                          }}
                        >
                          {aiCopy.clonedBadge}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="neu-keycap shrink-0 text-xs font-semibold min-h-[44px] sm:min-h-[32px] px-2.5 py-1"
                      disabled={loadingVoices || !isProviderConnected("elevenlabs")}
                      onClick={() => void handleRefreshElevenLabsVoices()}
                    >
                      {loadingVoices ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <RefreshCw size={13} />
                      )}
                      <span>{aiCopy.syncVoicesShortBtn}</span>
                    </button>
                  </div>
                  <select
                    id="byok-eleven-voice"
                    className="neu-input"
                    value={byok.elevenlabsVoiceId}
                    onChange={(e) => updateByok({ elevenlabsVoiceId: e.target.value })}
                  >
                    {elevenLabsVoices.map((voice) => {
                      const isPersonal = voice.category !== "premade";
                      return (
                        <option key={voice.voiceId} value={voice.voiceId}>
                          {voice.name}
                          {isPersonal ? ` [${aiCopy.clonedBadge}]` : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
            )}

            {activeTab === "openai" && (
              <div className="space-y-3.5">
                <div className="neu-field-grid-2">
                  <div className="neu-field">
                    <label
                      htmlFor="byok-openai-model"
                      className="neu-label"
                      title={aiCopy.scriptVisionModelLabel}
                    >
                      {aiCopy.scriptVisionModelLabel}
                    </label>
                    <select
                      id="byok-openai-model"
                      className="neu-input text-base sm:text-sm"
                      value={byok.openaiCreativeModel}
                      onChange={(e) => updateByok({ openaiCreativeModel: e.target.value })}
                    >
                      {withCurrentOption(OPENAI_CREATIVE_MODELS, byok.openaiCreativeModel).map(
                        (model) => (
                          <option key={model} value={model}>
                            {formatModelOptionLabel(model, uiLanguage)}
                          </option>
                        ),
                      )}
                    </select>
                  </div>

                  <div className="neu-field">
                    <label
                      htmlFor="byok-openai-tts-model"
                      className="neu-label"
                      title={aiCopy.ttsModelLabel}
                    >
                      {aiCopy.ttsModelLabel}
                    </label>
                    <select
                      id="byok-openai-tts-model"
                      className="neu-input text-base sm:text-sm"
                      value={byok.openaiTtsModel}
                      onChange={(e) => updateByok({ openaiTtsModel: e.target.value })}
                    >
                      {withCurrentOption(OPENAI_TTS_MODELS, byok.openaiTtsModel).map((model) => (
                        <option key={model} value={model}>
                          {formatModelOptionLabel(model, uiLanguage)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="neu-field-grid-2">
                  <div className="neu-field">
                    <label
                      htmlFor="byok-openai-voice"
                      className="neu-label"
                      title={aiCopy.ttsVoiceLabel}
                    >
                      {aiCopy.ttsVoiceLabel}
                    </label>
                    <select
                      id="byok-openai-voice"
                      className="neu-input text-base sm:text-sm"
                      value={byok.openaiVoiceName}
                      onChange={(e) => updateByok({ openaiVoiceName: e.target.value })}
                    >
                      {withCurrentOption(OPENAI_TTS_VOICES, byok.openaiVoiceName).map((voice) => (
                        <option key={voice} value={voice}>
                          {capitalizeWord(voice)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="neu-field">
                    <label
                      htmlFor="byok-openai-transcribe-model"
                      className="neu-label"
                      title={aiCopy.wordSyncModelLabel}
                    >
                      {aiCopy.wordSyncModelLabel}
                    </label>
                    <select
                      id="byok-openai-transcribe-model"
                      className="neu-input text-base sm:text-sm"
                      value={byok.openaiTranscribeModel}
                      onChange={(e) => updateByok({ openaiTranscribeModel: e.target.value })}
                    >
                      {withCurrentOption(OPENAI_TRANSCRIBE_MODELS, byok.openaiTranscribeModel).map(
                        (model) => (
                          <option key={model} value={model}>
                            {formatModelOptionLabel(model, uiLanguage)}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                </div>

                {/* Whisper Exact Word Sync Toggle */}
                <div
                  className="rounded-xl p-3.5 flex items-center justify-between gap-3"
                  style={{ background: "var(--surface-recessed)" }}
                >
                  <div className="space-y-0.5 min-w-0">
                    <p
                      className="text-sm font-semibold m-0"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {aiCopy.whisperToggleTitle}
                    </p>
                    <p className="text-xs m-0" style={{ color: "var(--ink-secondary)" }}>
                      {aiCopy.whisperToggleSub}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="neu-keycap shrink-0 text-xs font-semibold min-h-[44px] sm:min-h-[36px] px-3 py-1.5"
                    aria-pressed={byok.enableWhisperAlignment}
                    data-active={byok.enableWhisperAlignment}
                    onClick={() =>
                      updateByok({ enableWhisperAlignment: !byok.enableWhisperAlignment })
                    }
                  >
                    <span
                      className={
                        byok.enableWhisperAlignment
                          ? "neu-led neu-led--sm neu-led--ready"
                          : "neu-led neu-led--sm"
                      }
                      aria-hidden="true"
                    />
                    <span>
                      {byok.enableWhisperAlignment ? aiCopy.onLabel : aiCopy.offLabel}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === "anthropic" && (
              <div className="space-y-3">
                <div className="neu-field">
                  <label htmlFor="byok-anthropic-model" className="neu-label">
                    {aiCopy.scriptVisionModelLabel}
                  </label>
                  <select
                    id="byok-anthropic-model"
                    className="neu-input"
                    value={byok.anthropicCreativeModel}
                    onChange={(e) => updateByok({ anthropicCreativeModel: e.target.value })}
                  >
                    {withCurrentOption(ANTHROPIC_CREATIVE_MODELS, byok.anthropicCreativeModel).map(
                      (model) => (
                        <option key={model} value={model}>
                          {formatModelOptionLabel(model, uiLanguage)}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <p
                  className="text-xs m-0 rounded-xl p-3"
                  style={{
                    background: "var(--surface-recessed)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <Sparkles
                    size={13}
                    className="inline mr-1.5"
                    style={{ color: "var(--accent-primary)" }}
                  />
                  {aiCopy.anthropicCorsNotice}
                </p>
              </div>
            )}

            {activeTab === "openrouter" && (
              <div className="space-y-3">
                <div className="neu-field">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="byok-openrouter-model" className="neu-label">
                      {aiCopy.modelLabel} ID
                    </label>
                    <button
                      type="button"
                      className="neu-keycap shrink-0 text-xs font-semibold min-h-[44px] sm:min-h-[32px] px-2.5 py-1"
                      disabled={loadingCustomModels || !byok.openrouterBaseUrl.trim()}
                      onClick={() => void handleFetchCustomModels()}
                    >
                      {loadingCustomModels ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <RefreshCw size={13} />
                      )}
                      <span>
                        {loadingCustomModels
                          ? aiCopy.fetchingModelsBtn
                          : aiCopy.fetchModelsBtn}
                      </span>
                    </button>
                  </div>
                  <input
                    id="byok-openrouter-model"
                    type="text"
                    list="byok-custom-models-list"
                    className="neu-input"
                    value={byok.openrouterModel}
                    onChange={(e) => updateByok({ openrouterModel: e.target.value })}
                    placeholder="anthropic/claude-sonnet-5.5"
                  />
                  <datalist id="byok-custom-models-list">
                    {customEndpointModels.map((modelId) => (
                      <option key={modelId} value={modelId} />
                    ))}
                  </datalist>
                </div>

                {customEndpointModels.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-xs font-semibold"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {aiCopy.quickPickModelsLabel}
                      </span>
                      <span
                        className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-full"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent-ink-on-soft)",
                        }}
                      >
                        {customEndpointModels.length.toLocaleString()} {aiCopy.fetchedModelsCount}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {customEndpointModels.slice(0, 12).map((modelId) => {
                        const isSelected = byok.openrouterModel.trim() === modelId;
                        return (
                          <button
                            key={modelId}
                            type="button"
                            className="neu-keycap text-xs font-medium min-h-[44px] sm:min-h-[32px] px-2.5 py-1"
                            data-active={isSelected}
                            aria-pressed={isSelected}
                            title={modelId}
                            onClick={() => updateByok({ openrouterModel: modelId })}
                          >
                            <span className="truncate max-w-[200px]">{modelId}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <span className="text-xs font-semibold block" style={{ color: "var(--ink-secondary)" }}>
                    {aiCopy.quickPickModelsLabel} ({activeCustomPreset.label})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {activeCustomPreset.suggestedModels.map((modelId) => {
                      const isSelected = byok.openrouterModel.trim() === modelId;
                      const info = getModelPricing(modelId, byok.openrouterBaseUrl);
                      return (
                        <button
                          key={modelId}
                          type="button"
                          className="neu-keycap text-xs font-medium min-h-[44px] sm:min-h-[32px] px-2.5 py-1"
                          data-active={isSelected}
                          aria-pressed={isSelected}
                          title={formatModelOptionLabel(modelId, uiLanguage, byok.openrouterBaseUrl)}
                          onClick={() => updateByok({ openrouterModel: modelId })}
                        >
                          <span>{info.displayName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div
              className="flex items-start gap-2.5 text-xs pt-1"
              style={{ color: "var(--ink-secondary)" }}
            >
              <ShieldCheck
                size={16}
                className="shrink-0 mt-0.5"
                style={{ color: "var(--led-ready)" }}
              />
              <span>{aiCopy.localStorageNotice}</span>
            </div>
          </form>
        </div>

        {/* 4. Independent Language Overrides */}
        <div className="neu-raised p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Globe size={17} style={{ color: "var(--accent-primary)" }} />
            <h3 className="font-display text-lg font-semibold m-0">
              {aiCopy.languageTitle}
            </h3>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="neu-label">{aiCopy.appInterfaceLabel}</span>
            <div className="neu-track" role="group" aria-label={aiCopy.appInterfaceLabel}>
              {(
                [
                  { id: "en", label: "English" },
                  { id: "id", label: "Indonesia" },
                ] as Array<{ id: UiLanguage; label: string }>
              ).map((lang) => (
                <button
                  key={lang.id}
                  type="button"
                  className="neu-track-item min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5"
                  aria-pressed={uiLanguage === lang.id}
                  onClick={() => setUiLanguage(lang.id)}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="neu-label">{aiCopy.videoScriptVoiceLabel}</span>
            <div className="neu-track" role="group" aria-label={aiCopy.videoScriptVoiceLabel}>
              {(
                [
                  { id: "id-ID", label: "Indonesia" },
                  { id: "en-US", label: "English" },
                ] as Array<{ id: LocaleId; label: string }>
              ).map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  className="neu-track-item min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5"
                  aria-pressed={project.locale === loc.id}
                  onClick={() => setLocale(loc.id)}
                >
                  {loc.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
