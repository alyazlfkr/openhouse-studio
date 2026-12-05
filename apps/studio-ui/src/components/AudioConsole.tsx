import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Headphones,
  KeyRound,
  Loader2,
  Mic,
  Music,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import {
  ELEVENLABS_MODELS,
  GEMINI_VOICE_PRESETS,
  OPENAI_TTS_MODELS,
  OPENAI_TTS_VOICES,
  formatIdrEstimate,
  formatModelOptionLabel,
  formatUsdEstimate,
} from "@revs/ai-providers";
import type { SoundFxPreset } from "@revs/shared-types";
import { CURATED_BGM_TRACKS, getBgmSynthProfile } from "../../../../assets/bgm/catalog.ts";
import { formatTimecode, getUiCopy } from "../lib/i18n.ts";
import { useSlidingTrackIndicator } from "../lib/motion.ts";
import {
  computeProjectCostEstimate,
  type ByokVoiceProvider,
} from "../lib/studio-bridge.ts";
import { useStudioStore, type VoiceTone } from "../store/studio-store.ts";

const TONE_IDS: readonly VoiceTone[] = ["warm", "calm", "energetic"];
const SFX_PRESET_IDS: readonly SoundFxPreset[] = ["off", "subtle", "crisp"];

function capitalizeVoice(name: string): string {
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : name;
}

function withCurrentOption(
  options: readonly string[],
  current: string,
): readonly string[] {
  const clean = current.trim();
  if (!clean || options.includes(clean)) return options;
  return [clean, ...options];
}

export function AudioConsole() {
  const project = useStudioStore((s) => s.activeProject);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const byok = useStudioStore((s) => s.byok);
  const elevenLabsVoices = useStudioStore((s) => s.elevenLabsVoices);
  const elevenLabsQuota = useStudioStore((s) => s.elevenLabsQuota);
  const voiceTone = useStudioStore((s) => s.voiceTone);
  const speakingSpeed = useStudioStore((s) => s.speakingSpeed);
  const pronunciationRules = useStudioStore((s) => s.pronunciationRules);
  const previewingTrackId = useStudioStore((s) => s.previewingTrackId);
  const previewingVoiceName = useStudioStore((s) => s.previewingVoiceName);
  const isAuditioningAudio = useStudioStore((s) => s.isAuditioningAudio);
  const isAudioDucked = useStudioStore((s) => s.isAudioDucked);
  const apiKeyConfigured = useStudioStore((s) => s.apiKeyConfigured);
  const busyMessage = useStudioStore((s) => s.busyMessage);

  const updateVoiceConfig = useStudioStore((s) => s.updateVoiceConfig);
  const updateByok = useStudioStore((s) => s.updateByok);
  const refreshElevenLabsVoices = useStudioStore((s) => s.refreshElevenLabsVoices);
  const refreshElevenLabsQuota = useStudioStore((s) => s.refreshElevenLabsQuota);
  const setVoiceTone = useStudioStore((s) => s.setVoiceTone);
  const setSpeakingSpeed = useStudioStore((s) => s.setSpeakingSpeed);
  const addPronunciationRule = useStudioStore((s) => s.addPronunciationRule);
  const removePronunciationRule = useStudioStore((s) => s.removePronunciationRule);
  const generateVoiceover = useStudioStore((s) => s.generateVoiceover);
  const uploadBrowserVoiceNote = useStudioStore((s) => s.uploadBrowserVoiceNote);
  const previewVoiceSample = useStudioStore((s) => s.previewVoiceSample);
  const setBgmTrackId = useStudioStore((s) => s.setBgmTrackId);
  const setBgmVolume = useStudioStore((s) => s.setBgmVolume);
  const setBeatSyncEnabled = useStudioStore((s) => s.setBeatSyncEnabled);
  const setSoundFxPreset = useStudioStore((s) => s.setSoundFxPreset);
  const uploadCustomBgm = useStudioStore((s) => s.uploadCustomBgm);
  const clearCustomBgm = useStudioStore((s) => s.clearCustomBgm);
  const previewBgmTrack = useStudioStore((s) => s.previewBgmTrack);
  const toggleAudioAudition = useStudioStore((s) => s.toggleAudioAudition);
  const showToast = useStudioStore((s) => s.showToast);
  const setMode = useStudioStore((s) => s.setMode);
  const setDrawer = useStudioStore((s) => s.setDrawer);

  const copy = getUiCopy(uiLanguage);
  const aCopy = copy.audio;
  const aiCopy = copy.aiDrawer;
  const isId = uiLanguage === "id";
  const [loadingElevenVoices, setLoadingElevenVoices] = useState(false);

  const voiceCost = useMemo(
    () => computeProjectCostEstimate(project, byok).voice,
    [project, byok],
  );

  const voiceCostBadgeText =
    voiceCost.provider === "elevenlabs"
      ? `${voiceCost.spokenChars.toLocaleString()} ${aiCopy.costCharsUnit} · ${voiceCost.elevenLabsCredits.toLocaleString()} ${aiCopy.costCreditsUnit} (~${formatUsdEstimate(voiceCost.estimatedUsd)})`
      : voiceCost.provider === "gemini"
        ? `${voiceCost.spokenChars.toLocaleString()} ${aiCopy.costCharsUnit} · ${aiCopy.costFreeTier}`
        : voiceCost.provider === "openai"
          ? `${voiceCost.spokenChars.toLocaleString()} ${aiCopy.costCharsUnit} · ~${formatUsdEstimate(voiceCost.estimatedUsd)} (≈ ${formatIdrEstimate(voiceCost.estimatedIdr)})`
          : `${voiceCost.spokenChars.toLocaleString()} ${aiCopy.costCharsUnit} · ${aiCopy.costDemo} · Rp 0`;

  const activeVoiceEngine: Exclude<ByokVoiceProvider, "demo"> =
    byok.activeVoiceProvider === "elevenlabs" || byok.activeVoiceProvider === "openai"
      ? byok.activeVoiceProvider
      : "gemini";
  const activeEngineHasKey =
    activeVoiceEngine === "elevenlabs"
      ? Boolean(byok.elevenlabsApiKey?.trim())
      : activeVoiceEngine === "openai"
        ? Boolean(byok.openaiApiKey?.trim())
        : Boolean(byok.geminiApiKey?.trim() || apiKeyConfigured);
  const activeEngineConnectedLabel =
    activeVoiceEngine === "elevenlabs"
      ? `${aCopy.voiceEngineElevenLabs} · ${aiCopy.connectedBadge}`
      : activeVoiceEngine === "openai"
        ? `${aCopy.voiceEngineOpenAi} · ${aiCopy.connectedBadge}`
        : copy.topBar.geminiConnected;
  const whisperSyncActive = Boolean(byok.enableWhisperAlignment && byok.openaiApiKey);

  const toneLabels: Record<VoiceTone, string> = {
    warm: aCopy.toneWarm,
    calm: aCopy.toneCalm,
    energetic: aCopy.toneEnergetic,
  };

  const handleSelectVoiceEngine = (engine: "gemini" | "elevenlabs" | "openai") => {
    updateByok({ activeVoiceProvider: engine });
    if (engine === "gemini") {
      const isValidGeminiVoice = GEMINI_VOICE_PRESETS.some(
        (preset) => preset.voiceName === project.voiceConfig.voiceName,
      );
      const fallbackVoice = project.locale === "id-ID" ? "Aoede" : "Kore";
      const fallbackPreset = GEMINI_VOICE_PRESETS.find(
        (preset) => preset.voiceName === fallbackVoice,
      );
      updateVoiceConfig({
        provider: byok.geminiApiKey ? "gemini" : "fake",
        ...(isValidGeminiVoice
          ? {}
          : {
              voiceName: fallbackVoice,
              ...(fallbackPreset
                ? { stylePrompt: fallbackPreset.defaultStylePrompt[project.locale] }
                : {}),
            }),
      });
    } else if (engine === "elevenlabs") {
      const selectedVoice = elevenLabsVoices.find((v) => v.voiceId === byok.elevenlabsVoiceId);
      updateVoiceConfig({
        provider: "elevenlabs",
        model: byok.elevenlabsModel,
        voiceName: selectedVoice?.name ?? byok.elevenlabsVoiceId,
      });
    } else {
      updateVoiceConfig({
        provider: "openai",
        model: byok.openaiTtsModel,
        voiceName: byok.openaiVoiceName,
      });
    }
  };

  const voiceFileRef = useRef<HTMLInputElement | null>(null);
  const bgmFileRef = useRef<HTMLInputElement | null>(null);
  const voiceSourceTrackRef = useRef<HTMLDivElement | null>(null);
  const voiceEngineTrackRef = useRef<HTMLDivElement | null>(null);
  const sfxTrackRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = useRef(false);

  const [voiceSource, setVoiceSource] = useState<"ai" | "custom">(() =>
    project.voiceConfig.provider === "upload" ? "custom" : "ai",
  );
  const voiceSourceIndicator = useSlidingTrackIndicator(
    voiceSourceTrackRef,
    `${voiceSource}:${uiLanguage}`,
  );
  const voiceEngineIndicator = useSlidingTrackIndicator(
    voiceEngineTrackRef,
    `${activeVoiceEngine}:${voiceSource}:${uiLanguage}`,
  );
  const sfxIndicator = useSlidingTrackIndicator(
    sfxTrackRef,
    `${project.soundFxPreset ?? "subtle"}:${uiLanguage}`,
  );
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const [ruleFrom, setRuleFrom] = useState("");
  const [ruleTo, setRuleTo] = useState("");

  const isBusy = Boolean(busyMessage);

  useEffect(() => {
    setVoiceSource(project.voiceConfig.provider === "upload" ? "custom" : "ai");
  }, [project.id, project.voiceConfig.provider]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startMicRecording = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      showToast(
        "warning",
        isId
          ? "Rekaman mikrofon tidak tersedia di browser ini."
          : "Microphone recording is not available in this browser.",
      );
      return;
    }

    try {
      cancelledRef.current = false;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelledRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const preferredMime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) =>
        MediaRecorder.isTypeSupported(m),
      );
      const recorder = new MediaRecorder(
        stream,
        preferredMime ? { mimeType: preferredMime } : undefined,
      );
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        if (cancelledRef.current) {
          recordedChunksRef.current = [];
          return;
        }
        setIsRecording(false);
        const blob = new Blob(recordedChunksRef.current, {
          type: preferredMime || "audio/webm",
        });
        recordedChunksRef.current = [];
        if (blob.size > 0) {
          void uploadBrowserVoiceNote(blob, `mic-recording-${Date.now().toString(36)}.webm`);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordElapsedMs(0);
      const startedAt = Date.now();
      recordTimerRef.current = setInterval(() => {
        setRecordElapsedMs(Date.now() - startedAt);
      }, 100);
    } catch {
      showToast(
        "error",
        isId
          ? "Akses mikrofon ditolak atau mikrofon tidak ditemukan."
          : "Microphone access was denied or no microphone was found.",
      );
    }
  };

  const stopMicRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleFrom.trim() || !ruleTo.trim()) return;
    addPronunciationRule(ruleFrom, ruleTo);
    setRuleFrom("");
    setRuleTo("");
  };

  return (
    <section
      id="mode-panel-audio"
      role="tabpanel"
      aria-labelledby="mode-tab-audio"
      className="space-y-7"
    >
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1
            className="font-display text-2xl font-semibold leading-tight m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {aCopy.heading}
          </h1>
          <p className="text-base m-0" style={{ color: "var(--ink-secondary)" }}>
            {aCopy.subtitle}
          </p>
        </div>

        <button
          type="button"
          className="neu-keycap-primary"
          onClick={() => setMode("export")}
        >
          <span>{aCopy.nextExportBtn}</span>
        </button>
      </header>

      {/* Stale Voiceover Action Banner */}
      {project.voiceResult && project.invalidationState.voiceStale && (
        <div
          role="status"
          className="rounded-[16px] border px-5 py-4 flex flex-wrap items-center justify-between gap-4"
          style={{
            background: "#FDF6EC",
            borderColor: "rgba(180, 83, 9, 0.32)",
            boxShadow: "var(--neu-raised-sm)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span className="neu-led neu-led--caution shrink-0" aria-hidden="true" />
            <p className="text-sm font-semibold m-0" style={{ color: "var(--ink-primary)" }}>
              {aCopy.staleBannerText}
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void generateVoiceover()}
            className="neu-keycap-primary max-w-full min-h-[44px] sm:min-h-[40px]"
            style={{ padding: "8px 16px" }}
          >
            {isBusy ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <RefreshCw size={15} strokeWidth={2} />
            )}
            <span>{aCopy.refreshVoiceBtn}</span>
          </button>
        </div>
      )}

      {/* Card 1 — Narrator Voice with Segmented Source Switch */}
      <div className="neu-raised p-4 sm:p-6 lg:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                className="font-display text-xl font-semibold m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {aCopy.voiceSelectLabel}
              </h2>
              {project.voiceResult && (
                <span
                  className="text-xs font-semibold inline-flex items-center gap-1.5 px-3 py-1 rounded-full"
                  style={{
                    background: project.invalidationState.voiceStale
                      ? "#FDF6EC"
                      : "var(--surface-recessed)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <span
                    className={
                      project.invalidationState.voiceStale
                        ? "neu-led neu-led--sm neu-led--caution"
                        : "neu-led neu-led--sm neu-led--ready"
                    }
                    aria-hidden="true"
                  />
                  {project.invalidationState.voiceStale
                    ? copy.export.preflightRefresh
                    : copy.export.preflightSynced}
                </span>
              )}
            </div>
          </div>

          <div
            ref={voiceSourceTrackRef}
            className="neu-track neu-track--sliding flex-nowrap max-w-full overflow-x-auto"
            data-indicator-ready={voiceSourceIndicator.ready}
            role="tablist"
            aria-label={aCopy.voiceEngineLabel}
          >
            <span
              className="neu-track-indicator"
              style={voiceSourceIndicator.style}
              aria-hidden="true"
            />
            <button
              id="audio-tab-ai"
              type="button"
              role="tab"
              aria-selected={voiceSource === "ai"}
              aria-controls="audio-panel-ai"
              className="neu-track-item min-h-[44px] sm:min-h-[40px] px-3 sm:px-4"
              onClick={() => setVoiceSource("ai")}
            >
              <Sparkles size={15} strokeWidth={1.9} />
              <span>{aCopy.tabAiVoice}</span>
            </button>
            <button
              id="audio-tab-custom"
              type="button"
              role="tab"
              aria-selected={voiceSource === "custom"}
              aria-controls="audio-panel-custom"
              className="neu-track-item min-h-[44px] sm:min-h-[40px] px-3 sm:px-4"
              onClick={() => setVoiceSource("custom")}
            >
              <Mic size={15} strokeWidth={1.9} />
              <span>{aCopy.tabMyVoice}</span>
            </button>
          </div>
        </div>

        {voiceSource === "ai" ? (
          <div
            key="ai"
            id="audio-panel-ai"
            role="tabpanel"
            aria-labelledby="audio-tab-ai"
            className="space-y-6 motion-panel-soft"
          >
            {/* Voice Engine Switch (Gemini | ElevenLabs | OpenAI) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="neu-label">{aCopy.voiceEngineLabel}</span>
              <div
                ref={voiceEngineTrackRef}
                className="neu-track neu-track--sliding flex-nowrap max-w-full overflow-x-auto"
                data-indicator-ready={voiceEngineIndicator.ready}
                role="group"
                aria-label={aCopy.voiceEngineLabel}
              >
                <span
                  className="neu-track-indicator"
                  style={voiceEngineIndicator.style}
                  aria-hidden="true"
                />
                {(
                  [
                    {
                      id: "gemini",
                      label: aCopy.voiceEngineGemini,
                      hasKey: Boolean(byok.geminiApiKey),
                    },
                    {
                      id: "elevenlabs",
                      label: aCopy.voiceEngineElevenLabs,
                      hasKey: Boolean(byok.elevenlabsApiKey),
                    },
                    {
                      id: "openai",
                      label: aCopy.voiceEngineOpenAi,
                      hasKey: Boolean(byok.openaiApiKey),
                    },
                  ] as Array<{
                    id: "gemini" | "elevenlabs" | "openai";
                    label: string;
                    hasKey: boolean;
                  }>
                ).map((eng) => (
                  <button
                    key={eng.id}
                    type="button"
                    className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[36px]"
                    style={{ padding: "6px 12px", gap: 6 }}
                    aria-pressed={activeVoiceEngine === eng.id}
                    onClick={() => handleSelectVoiceEngine(eng.id)}
                  >
                    <span
                      className={
                        eng.hasKey ? "neu-led neu-led--sm neu-led--ready" : "neu-led neu-led--sm"
                      }
                      aria-hidden="true"
                    />
                    <span>{eng.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {activeVoiceEngine === "gemini" && (
              <div key="gemini" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 motion-panel-soft">
                {GEMINI_VOICE_PRESETS.map((preset) => {
                  const selected =
                    project.voiceConfig.provider !== "upload" &&
                    project.voiceConfig.voiceName === preset.voiceName;
                  const isPreviewing = previewingVoiceName === preset.voiceName;
                  const label = preset.labels[project.locale];
                  const guidance = preset.adStyleGuidance[project.locale];

                  return (
                    <div
                      key={preset.voiceName}
                      className="p-4 rounded-[16px] border flex flex-col justify-between gap-3 transition-all motion-card-lift"
                      style={{
                        background: selected ? "var(--accent-soft)" : "var(--surface-raised)",
                        boxShadow: selected ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                        borderColor: selected
                          ? "rgba(217, 78, 40, 0.38)"
                          : "rgba(255, 255, 255, 0.85)",
                      }}
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          updateByok({ activeVoiceProvider: "gemini" });
                          updateVoiceConfig({
                            provider: byok.geminiApiKey ? "gemini" : "fake",
                            voiceName: preset.voiceName,
                            stylePrompt: preset.defaultStylePrompt[project.locale],
                          });
                        }}
                        className="text-left bg-transparent border-0 p-0 cursor-pointer space-y-1.5"
                      >
                        <p
                          className="text-base font-semibold m-0"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {label}
                        </p>
                        <p
                          className="text-sm m-0 leading-relaxed"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {guidance}
                        </p>
                      </button>

                      <div className="flex items-center justify-between pt-1">
                        <span
                          className="text-xs font-medium capitalize"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {preset.gender}
                        </span>
                        <button
                          type="button"
                          className="neu-keycap min-h-[44px] sm:min-h-[36px]"
                          style={{ padding: "6px 12px" }}
                          onClick={() => previewVoiceSample(preset.voiceName)}
                        >
                          <Volume2 size={14} />
                          <span>
                            {isPreviewing
                              ? isId
                                ? "Memutar..."
                                : "Playing..."
                              : isId
                                ? "Contoh"
                                : "Sample"}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeVoiceEngine === "elevenlabs" && (
              <div key="elevenlabs" className="space-y-4 motion-panel-soft">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="neu-field min-w-0 w-full sm:min-w-[240px] flex-1 max-w-[380px]">
                    <label htmlFor="audio-eleven-model" className="neu-label">
                      {aCopy.voiceModelLabel}
                    </label>
                    <select
                      id="audio-eleven-model"
                      className="neu-input text-base sm:text-sm"
                      value={byok.elevenlabsModel}
                      onChange={(e) => {
                        const nextModel = e.target.value;
                        updateByok({ elevenlabsModel: nextModel });
                        updateVoiceConfig({ model: nextModel });
                      }}
                    >
                      {withCurrentOption(ELEVENLABS_MODELS, byok.elevenlabsModel).map((model) => (
                        <option key={model} value={model}>
                          {formatModelOptionLabel(model, uiLanguage)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 max-w-full min-w-0">
                    {elevenLabsQuota && (
                      <button
                        type="button"
                        className="font-mono-tabular text-xs font-semibold px-3 py-1.5 rounded-full border-0 cursor-pointer inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px]"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent-ink-on-soft)",
                        }}
                        title={`${aCopy.quotaRemainingPrefix} ${elevenLabsQuota.remainingCredits.toLocaleString()} / ${elevenLabsQuota.characterLimit.toLocaleString()} ${aiCopy.costCreditsUnit}`}
                        onClick={() => void refreshElevenLabsQuota()}
                      >
                        <span className="neu-led neu-led--sm neu-led--ready" aria-hidden="true" />
                        <span>
                          {elevenLabsQuota.remainingCredits.toLocaleString()}{" "}
                          {aiCopy.costCreditsUnit}
                        </span>
                      </button>
                    )}

                    {!byok.elevenlabsApiKey && (
                      <button
                        type="button"
                        className="neu-keycap text-sm"
                        style={{ minHeight: 46 }}
                        onClick={() => setDrawer("gemini-api")}
                      >
                        <KeyRound size={15} />
                        <span>
                          {isId
                            ? "Hubungkan kunci ElevenLabs →"
                            : "Connect ElevenLabs key →"}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="neu-keycap text-sm"
                      style={{ minHeight: 46, padding: "6px 14px" }}
                      disabled={!byok.elevenlabsApiKey || loadingElevenVoices}
                      onClick={() => {
                        setLoadingElevenVoices(true);
                        void refreshElevenLabsVoices().finally(() => setLoadingElevenVoices(false));
                      }}
                    >
                      {loadingElevenVoices ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <RefreshCw size={14} />
                      )}
                      <span>{aCopy.refreshVoicesBtn}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {elevenLabsVoices.map((voice) => {
                    const selected = byok.elevenlabsVoiceId === voice.voiceId;
                    const isCloned = voice.category !== "premade";
                    const isPreviewing = previewingVoiceName === voice.name;
                    const metaText = voice.labels
                      ? Object.values(voice.labels).slice(0, 3).join(" · ")
                      : voice.category;

                    return (
                      <div
                        key={voice.voiceId}
                        className="p-4 rounded-[16px] border flex flex-col justify-between gap-3 transition-all motion-card-lift"
                        style={{
                          background: selected ? "var(--accent-soft)" : "var(--surface-raised)",
                          boxShadow: selected ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                          borderColor: selected
                            ? "rgba(217, 78, 40, 0.38)"
                            : "rgba(255, 255, 255, 0.85)",
                        }}
                      >
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            updateByok({
                              activeVoiceProvider: "elevenlabs",
                              elevenlabsVoiceId: voice.voiceId,
                            });
                            updateVoiceConfig({
                              provider: "elevenlabs",
                              model: byok.elevenlabsModel,
                              voiceName: voice.name,
                            });
                          }}
                          className="text-left bg-transparent border-0 p-0 cursor-pointer space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-base font-semibold truncate"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              {voice.name}
                            </span>
                            {isCloned && (
                              <span
                                className="text-xs font-semibold px-2 py-0.5 rounded-full shrink-0"
                                style={{
                                  background: "var(--accent-primary)",
                                  color: "#FFFFFF",
                                }}
                              >
                                {aiCopy.clonedBadge}
                              </span>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span
                            className="text-xs capitalize truncate"
                            style={{ color: "var(--ink-secondary)" }}
                            title={metaText}
                          >
                            {metaText}
                          </span>
                          <button
                            type="button"
                            className="neu-keycap shrink-0 text-xs font-semibold min-h-[44px] sm:min-h-[34px]"
                            style={{ padding: "5px 10px" }}
                            aria-pressed={isPreviewing}
                            onClick={() => previewVoiceSample(voice.name, voice.previewUrl)}
                          >
                            {isPreviewing ? <Square size={13} /> : <Volume2 size={14} />}
                            <span>{isPreviewing ? aCopy.stopSampleBtn : aCopy.sampleBtn}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeVoiceEngine === "openai" && (
              <div key="openai" className="space-y-4 motion-panel-soft">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="neu-field min-w-0 w-full sm:min-w-[240px] flex-1 max-w-[380px]">
                    <label htmlFor="audio-openai-tts-model" className="neu-label">
                      {aCopy.voiceModelLabel}
                    </label>
                    <select
                      id="audio-openai-tts-model"
                      className="neu-input text-base sm:text-sm"
                      value={byok.openaiTtsModel}
                      onChange={(e) => {
                        const nextModel = e.target.value;
                        updateByok({ openaiTtsModel: nextModel });
                        updateVoiceConfig({ model: nextModel });
                      }}
                    >
                      {withCurrentOption(OPENAI_TTS_MODELS, byok.openaiTtsModel).map((model) => (
                        <option key={model} value={model}>
                          {formatModelOptionLabel(model, uiLanguage)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!byok.openaiApiKey && (
                    <button
                      type="button"
                      className="neu-keycap text-sm max-w-full"
                      style={{ minHeight: 46 }}
                      onClick={() => setDrawer("gemini-api")}
                    >
                      <KeyRound size={15} />
                      <span>
                        {isId ? "Hubungkan kunci OpenAI →" : "Connect OpenAI key →"}
                      </span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                  {OPENAI_TTS_VOICES.map((voiceName) => {
                    const selected = byok.openaiVoiceName === voiceName;
                    return (
                      <button
                        key={voiceName}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          updateByok({
                            activeVoiceProvider: "openai",
                            openaiVoiceName: voiceName,
                          });
                          updateVoiceConfig({
                            provider: "openai",
                            model: byok.openaiTtsModel,
                            voiceName,
                          });
                        }}
                        className="text-left p-4 rounded-[16px] border flex flex-col gap-1 cursor-pointer transition-all motion-card-lift"
                        style={{
                          background: selected ? "var(--accent-soft)" : "var(--surface-raised)",
                          boxShadow: selected ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                          borderColor: selected
                            ? "rgba(217, 78, 40, 0.38)"
                            : "rgba(255, 255, 255, 0.85)",
                        }}
                      >
                        <span
                          className="text-base font-semibold"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {capitalizeVoice(voiceName)}
                        </span>
                        <span className="text-xs" style={{ color: "var(--ink-secondary)" }}>
                          {byok.openaiTtsModel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <hr className="neu-divider" />

            {/* Tone Switch + Speed Slider */}
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,max-content)_minmax(220px,1fr)] gap-6 items-end">
              <div className="space-y-2 min-w-0">
                <span className="neu-label block">{aCopy.speakingStyle}</span>
                <div
                  className="neu-track w-full xl:w-auto flex flex-wrap sm:flex-nowrap"
                  role="group"
                  aria-label={aCopy.speakingStyle}
                >
                  {TONE_IDS.map((toneId) => (
                    <button
                      key={toneId}
                      type="button"
                      className="neu-track-item flex-auto px-3 text-sm whitespace-nowrap min-h-[44px] sm:min-h-[38px]"
                      style={{ padding: "6px 12px" }}
                      aria-pressed={voiceTone === toneId}
                      onClick={() => setVoiceTone(toneId)}
                    >
                      <span>{toneLabels[toneId]}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 min-w-0">
                <div className="flex items-center justify-between">
                  <label htmlFor="voice-speed-fader" className="neu-label">
                    {aCopy.speakingSpeed}
                  </label>
                  <span className="font-mono-tabular text-sm font-semibold">
                    {speakingSpeed.toFixed(2)}×
                  </span>
                </div>
                <input
                  id="voice-speed-fader"
                  type="range"
                  min={0.8}
                  max={1.25}
                  step={0.05}
                  value={speakingSpeed}
                  onChange={(e) => setSpeakingSpeed(Number(e.target.value))}
                  className="neu-fader"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
                {activeEngineHasKey ? activeEngineConnectedLabel : aCopy.connectProviderPrompt}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 max-w-full min-w-0">
                <span
                  className="font-mono-tabular text-xs font-semibold px-3 py-1.5 rounded-full max-w-full break-words"
                  style={{
                    background: "var(--surface-recessed)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  {voiceCostBadgeText}
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void generateVoiceover()}
                  className="neu-keycap-primary max-w-full"
                >
                  {isBusy ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Sparkles size={17} strokeWidth={2} />
                  )}
                  <span>{aCopy.createVoiceBtn}</span>
                </button>
              </div>
            </div>

            {/* Pronunciation Helper Disclosure */}
            <details className="neu-disclosure">
              <summary>
                <span>
                  {aCopy.pronunciationTitle} ({pronunciationRules.length})
                </span>
                <ChevronDown size={18} className="neu-disclosure-chevron shrink-0" />
              </summary>

              <div className="pt-5 space-y-4">
                <form
                  onSubmit={handleAddRule}
                  className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 items-end"
                >
                  <div className="neu-field">
                    <label htmlFor="pron-from" className="neu-label">
                      {aCopy.pronunciationFrom}
                    </label>
                    <input
                      id="pron-from"
                      type="text"
                      className="neu-input"
                      value={ruleFrom}
                      onChange={(e) => setRuleFrom(e.target.value)}
                      placeholder="e.g. KPR"
                    />
                  </div>
                  <div className="neu-field">
                    <label htmlFor="pron-to" className="neu-label">
                      {aCopy.pronunciationTo}
                    </label>
                    <input
                      id="pron-to"
                      type="text"
                      className="neu-input"
                      value={ruleTo}
                      onChange={(e) => setRuleTo(e.target.value)}
                      placeholder="e.g. K P R"
                    />
                  </div>
                  <button type="submit" className="neu-keycap" style={{ minHeight: 46 }}>
                    <Plus size={15} />
                    <span>{aCopy.addRuleBtn}</span>
                  </button>
                </form>

                <div className="flex flex-wrap gap-2.5">
                  {pronunciationRules.map((rule, idx) => (
                    <span
                      key={`${rule.from}-${idx}`}
                      className="neu-raised-sm inline-flex items-center gap-1.5 sm:gap-2 pl-3.5 pr-1 sm:px-3.5 py-0.5 sm:py-1.5 text-sm max-w-full"
                      style={{ borderRadius: "var(--radius-pill)" }}
                    >
                      <span className="font-semibold">{rule.from}</span>
                      <span style={{ color: "var(--ink-faint)" }}>→</span>
                      <span>{rule.to}</span>
                      <button
                        type="button"
                        onClick={() => removePronunciationRule(idx)}
                        className="bg-transparent border-0 p-0 cursor-pointer min-w-[44px] min-h-[44px] sm:min-w-[28px] sm:min-h-[28px] inline-flex items-center justify-center rounded-full shrink-0"
                        aria-label={`${isId ? "Hapus aturan" : "Remove rule"} ${rule.from}`}
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </details>
          </div>
        ) : (
          /* Immediate above-the-fold My Voice / WhatsApp mode */
          <div
            key="custom"
            id="audio-panel-custom"
            role="tabpanel"
            aria-labelledby="audio-tab-custom"
            className="space-y-5 motion-panel-soft"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {!isRecording ? (
                  <button
                    type="button"
                    className="neu-keycap-primary"
                    disabled={isBusy}
                    onClick={() => void startMicRecording()}
                  >
                    <Mic size={16} strokeWidth={2} />
                    <span>{aCopy.recordMicBtn}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="neu-keycap-primary"
                    onClick={stopMicRecording}
                  >
                    <Square size={15} strokeWidth={2} />
                    <span className="font-mono-tabular">
                      {aCopy.stopRecBtn} ({formatTimecode(recordElapsedMs)})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  className="neu-keycap"
                  disabled={isBusy}
                  onClick={() => voiceFileRef.current?.click()}
                >
                  <Upload size={16} strokeWidth={1.8} />
                  <span>{aCopy.uploadVoiceBtn}</span>
                </button>
                <input
                  ref={voiceFileRef}
                  type="file"
                  accept=".ogg,.m4a,.mp3,.wav,.webm,audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadBrowserVoiceNote(f, f.name);
                    e.target.value = "";
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {whisperSyncActive && (
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold"
                    style={{
                      background: "rgba(21, 128, 61, 0.12)",
                      color: "#166534",
                    }}
                  >
                    <span className="neu-led neu-led--sm neu-led--ready" aria-hidden="true" />
                    <span>{aCopy.whisperActiveBadge}</span>
                  </span>
                )}

                {project.voiceConfig.provider === "upload" &&
                  project.voiceConfig.uploadedAudioPath && (
                    <span
                      className="neu-raised-sm inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold"
                      style={{ borderRadius: "var(--radius-pill)", color: "var(--ink-primary)" }}
                    >
                      <span className="neu-led neu-led--sm neu-led--ready" aria-hidden="true" />
                      <span className="truncate max-w-48">
                        {project.voiceConfig.uploadedAudioPath}
                      </span>
                    </span>
                  )}
              </div>
            </div>

            {/* Read-along Teleprompter */}
            <div
              className="rounded-xl border p-5 space-y-2.5 max-h-64 overflow-y-auto"
              style={{
                borderColor: "var(--border-subtle)",
                background: "var(--surface-input)",
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold" style={{ color: "var(--ink-secondary)" }}>
                  {aCopy.teleprompterTitle} ({project.scenes.length})
                </span>
                {isRecording && (
                  <span
                    className="inline-flex items-center gap-2 text-xs font-semibold"
                    style={{ color: "var(--led-danger)" }}
                  >
                    <span className="neu-led neu-led--sm neu-led--danger" aria-hidden="true" />
                    {isId ? "Sedang merekam" : "Recording live"}
                  </span>
                )}
              </div>
              {project.scenes.map((sc, idx) => (
                <p key={sc.id} className="text-base m-0 leading-relaxed">
                  <span
                    className="font-semibold text-sm mr-2.5"
                    style={{ color: "var(--accent-hover)" }}
                  >
                    S{idx + 1}
                  </span>
                  <span style={{ color: "var(--ink-primary)" }}>
                    {sc.normalizedSpokenText || sc.spokenText}
                  </span>
                </p>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Card 2 — Music & Sound Mix */}
      <div className="neu-raised p-4 sm:p-6 lg:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {aCopy.musicTitle}
            </h2>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {aCopy.musicSub}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="neu-keycap"
              disabled={isBusy}
              onClick={() => bgmFileRef.current?.click()}
            >
              <Upload size={16} strokeWidth={1.8} />
              <span>{aCopy.uploadMusicBtn}</span>
            </button>
            <input
              ref={bgmFileRef}
              type="file"
              accept=".mp3,.m4a,.wav,.ogg,audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void uploadCustomBgm(f, f.name);
                e.target.value = "";
              }}
            />

            <button
              type="button"
              className={isAuditioningAudio ? "neu-keycap-primary" : "neu-keycap"}
              onClick={() => void toggleAudioAudition()}
            >
              <Headphones size={16} strokeWidth={1.9} />
              <span>{isAuditioningAudio ? aCopy.stopMixBtn : aCopy.previewMixBtn}</span>
            </button>
          </div>
        </div>

        {project.customBgmTrack && (
          <div
            className="p-4 rounded-[16px] border flex flex-wrap items-center justify-between gap-3 transition-all"
            style={{
              background: "var(--accent-soft)",
              boxShadow: "var(--neu-pressed)",
              borderColor: "rgba(217, 78, 40, 0.38)",
            }}
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <Music size={16} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                <span
                  className="text-base font-semibold truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {project.customBgmTrack.title}
                </span>
              </div>
              <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
                {project.customBgmTrack.bpm} BPM · {project.customBgmTrack.beatTimestampsMs.length}{" "}
                beats
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                className="neu-keycap min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-0"
                style={{ padding: "8px 12px" }}
                onClick={() => void previewBgmTrack(project.customBgmTrack!.id)}
                aria-label={
                  previewingTrackId === project.customBgmTrack.id
                    ? `${isId ? "Hentikan" : "Stop"} ${project.customBgmTrack.title}`
                    : `${isId ? "Pratinjau" : "Preview"} ${project.customBgmTrack.title}`
                }
              >
                {previewingTrackId === project.customBgmTrack.id ? (
                  <Square size={15} />
                ) : (
                  <Play size={15} />
                )}
              </button>
              <button
                type="button"
                className="neu-keycap text-sm min-h-[44px] sm:min-h-[40px]"
                style={{ padding: "8px 14px" }}
                onClick={() => clearCustomBgm()}
              >
                <Trash2 size={15} />
                <span>{aCopy.clearCustomMusicBtn}</span>
              </button>
            </div>
          </div>
        )}

        {isAuditioningAudio && (
          <div
            className="rounded-xl border px-4 py-3 flex items-center justify-between text-sm"
            style={{
              borderColor: "var(--border-subtle)",
              background: "var(--accent-soft)",
              color: "var(--accent-ink-on-soft)",
            }}
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <span
                className={
                  isAudioDucked ? "neu-led neu-led--accent" : "neu-led neu-led--ready"
                }
                aria-hidden="true"
              />
              {isAudioDucked
                ? isId
                  ? "Musik diturunkan lembut saat suara berbicara"
                  : "Music lowered gently while voice is speaking"
                : isId
                  ? "Musik pada volume penuh di antara kalimat"
                  : "Music at full level between voice lines"}
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {CURATED_BGM_TRACKS.map((track) => {
            const selected = project.bgmTrackId === track.id;
            const isPreviewing = previewingTrackId === track.id;
            const synth = getBgmSynthProfile(track.id);

            return (
              <div
                key={track.id}
                className="p-4 rounded-[16px] border flex items-center justify-between gap-3 transition-all motion-card-lift"
                style={{
                  background: selected ? "var(--accent-soft)" : "var(--surface-raised)",
                  boxShadow: selected ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                  borderColor: selected
                    ? "rgba(217, 78, 40, 0.38)"
                    : "rgba(255, 255, 255, 0.85)",
                }}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setBgmTrackId(track.id)}
                  className="text-left bg-transparent border-0 p-0 cursor-pointer min-w-0 flex-1 space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <Music size={16} strokeWidth={1.8} style={{ color: "var(--accent-primary)" }} />
                    <span className="text-base font-semibold truncate">{track.title}</span>
                  </div>
                  <p className="text-sm m-0 truncate" style={{ color: "var(--ink-secondary)" }}>
                    {project.locale === "id-ID" ? synth.descriptionId : synth.descriptionEn}
                  </p>
                  <span
                    className="text-xs font-medium inline-block"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {track.bpm} BPM · {isId ? "Bebas untuk penggunaan komersial" : "Free for commercial use"}
                  </span>
                </button>

                <button
                  type="button"
                  className="neu-keycap shrink-0 min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-0"
                  style={{ padding: "8px 12px" }}
                  onClick={() => void previewBgmTrack(track.id)}
                  aria-label={
                    isPreviewing
                      ? `${isId ? "Hentikan" : "Stop"} ${track.title}`
                      : `${isId ? "Pratinjau" : "Preview"} ${track.title}`
                  }
                >
                  {isPreviewing ? <Square size={15} /> : <Play size={15} />}
                </button>
              </div>
            );
          })}
        </div>

        <hr className="neu-divider" />

        {/* Streamlined Bottom Mix Section: Music Volume + Beat-Sync + Sound Effects */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_auto_auto] gap-5 items-end">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center justify-between">
              <label htmlFor="bgm-volume-fader" className="neu-label">
                {aCopy.musicVolume}
              </label>
              <span className="font-mono-tabular text-sm font-semibold">
                {Math.round(project.bgmVolume * 100)}%
              </span>
            </div>
            <input
              id="bgm-volume-fader"
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              value={project.bgmVolume}
              onChange={(e) => setBgmVolume(Number(e.target.value))}
              className="neu-fader"
            />
          </div>

          <button
            type="button"
            className="neu-keycap"
            aria-pressed={project.beatSyncEnabled}
            data-active={project.beatSyncEnabled}
            onClick={() => setBeatSyncEnabled(!project.beatSyncEnabled)}
          >
            <span
              className={
                project.beatSyncEnabled
                  ? "neu-led neu-led--sm neu-led--ready"
                  : "neu-led neu-led--sm"
              }
              aria-hidden="true"
            />
            <span>{aCopy.beatSyncBtn}</span>
          </button>

          <div className="space-y-2">
            <span className="neu-label block">{aCopy.sfxTitle}</span>
            <div
              ref={sfxTrackRef}
              className="neu-track neu-track--sliding flex-nowrap max-w-full overflow-x-auto"
              data-indicator-ready={sfxIndicator.ready}
              role="group"
              aria-label={aCopy.sfxTitle}
            >
              <span
                className="neu-track-indicator"
                style={sfxIndicator.style}
                aria-hidden="true"
              />
              {SFX_PRESET_IDS.map((presetId) => (
                <button
                  key={presetId}
                  type="button"
                  className="neu-track-item text-sm min-h-[44px] sm:min-h-[38px]"
                  style={{ minWidth: 72, padding: "6px 12px" }}
                  aria-pressed={(project.soundFxPreset ?? "subtle") === presetId}
                  onClick={() => setSoundFxPreset(presetId)}
                >
                  {aCopy.sfxLevels[presetId]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
