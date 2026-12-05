import { useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FileImage,
  FileText,
  Film,
  FolderOpen,
  Images,
  Pencil,
  Play,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { ProjectKind, ProjectSummary } from "@revs/shared-types";
import { getUiCopy } from "../lib/i18n.ts";
import { useSlidingTrackIndicator } from "../lib/motion.ts";
import { usePwaStatus } from "../lib/pwa.ts";
import { useStudioStore } from "../store/studio-store.ts";
import { PwaInstallGuideModal } from "./PwaInstallGuideModal.tsx";
import { OpenHouseEmblem } from "./TopDeckBar.tsx";

function VideoReelStudioPreview() {
  return (
    <div
      className="neu-inset relative h-[212px] w-full overflow-hidden flex items-center justify-center px-5 py-4 select-none"
      aria-hidden="true"
    >
      {/* Subtle studio accent glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 42%, rgba(217, 78, 40, 0.14), transparent 64%)",
        }}
      />

      {/* Left floating mini spec tag */}
      <div
        className="home-preview-reel-chip-left hidden xl:flex flex-col gap-2 absolute left-5 top-1/2 px-3 py-2.5 rounded-[12px] border"
        style={{
          background: "var(--surface-raised)",
          borderColor: "rgba(255, 255, 255, 0.85)",
          boxShadow: "var(--neu-raised-sm)",
        }}
      >
        <div className="flex items-center gap-1.5">
          <span className="neu-led neu-led--sm neu-led--ready" />
          <span
            className="font-mono-tabular text-xs font-semibold"
            style={{ color: "var(--ink-primary)" }}
          >
            9:16
          </span>
        </div>
        <div className="space-y-1">
          <div className="h-1.5 w-14 rounded-full" style={{ background: "var(--accent-primary)" }} />
          <div className="h-1.5 w-10 rounded-full" style={{ background: "var(--border-input)" }} />
        </div>
      </div>

      {/* Center 9:16 Dark Cinema Frame Mockup */}
      <div
        className="home-preview-reel-frame relative h-[180px] w-[104px] rounded-[14px] border-2 overflow-hidden flex flex-col justify-between p-2.5 shrink-0"
        style={{
          background:
            "linear-gradient(160deg, #27272A 0%, #18181B 48%, #2E1F1A 100%)",
          borderColor: "#18181B",
          boxShadow: "0 14px 28px rgba(24, 24, 27, 0.28)",
        }}
      >
        {/* Subtle architectural silhouette backdrop */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-35"
          style={{
            background:
              "linear-gradient(180deg, rgba(235, 213, 197, 0.25) 0%, transparent 100%)",
          }}
        />

        {/* Top editorial kicker & headline bars */}
        <div className="relative z-10 space-y-1.5">
          <div
            className="h-1.5 w-8 rounded-full"
            style={{ background: "rgba(235, 213, 197, 0.78)" }}
          />
          <div
            className="h-2 w-16 rounded-full"
            style={{ background: "rgba(255, 255, 255, 0.92)" }}
          />
          <div
            className="h-1.5 w-12 rounded-full"
            style={{ background: "rgba(255, 255, 255, 0.45)" }}
          />
        </div>

        {/* Center subtle terracotta Play badge */}
        <div className="relative z-10 flex items-center justify-center">
          <span
            className="home-preview-reel-play w-9 h-9 rounded-full flex items-center justify-center"
            style={{
              background: "var(--accent-primary)",
              boxShadow: "0 6px 16px rgba(217, 78, 40, 0.46)",
            }}
          >
            <Play size={15} fill="#FFFFFF" color="#FFFFFF" className="translate-x-[1px]" />
          </span>
        </div>

        {/* Bottom Karaoke Caption Bars */}
        <div className="relative z-10 space-y-1.5 pb-0.5">
          <div className="flex items-center justify-center gap-1">
            <span
              className="h-2 w-5 rounded-full"
              style={{ background: "rgba(255, 255, 255, 0.42)" }}
            />
            <span
              className="h-2.5 w-7 rounded-full"
              style={{ background: "var(--accent-primary)" }}
            />
            <span
              className="h-2 w-4 rounded-full"
              style={{ background: "rgba(255, 255, 255, 0.85)" }}
            />
          </div>
          <div className="flex items-center justify-center gap-1">
            <span
              className="h-1.5 w-8 rounded-full"
              style={{ background: "rgba(255, 255, 255, 0.35)" }}
            />
            <span
              className="h-1.5 w-6 rounded-full"
              style={{ background: "rgba(255, 255, 255, 0.35)" }}
            />
          </div>
        </div>
      </div>

      {/* Right floating mini audio waveform / beat sync chip */}
      <div
        className="home-preview-reel-chip-right hidden xl:flex flex-col gap-2 absolute right-5 top-1/2 px-3 py-2.5 rounded-[12px] border"
        style={{
          background: "var(--surface-raised)",
          borderColor: "rgba(255, 255, 255, 0.85)",
          boxShadow: "var(--neu-raised-sm)",
        }}
      >
        <span
          className="font-mono-tabular text-xs font-semibold"
          style={{ color: "var(--ink-secondary)" }}
        >
          30fps
        </span>
        <div className="flex items-end gap-1 h-5">
          <span className="w-1 h-2 rounded-full" style={{ background: "var(--border-input)" }} />
          <span className="w-1 h-4 rounded-full" style={{ background: "var(--accent-primary)" }} />
          <span className="w-1 h-3 rounded-full" style={{ background: "var(--ink-secondary)" }} />
          <span className="w-1 h-5 rounded-full" style={{ background: "var(--accent-primary)" }} />
          <span className="w-1 h-2.5 rounded-full" style={{ background: "var(--border-input)" }} />
        </div>
      </div>
    </div>
  );
}

function CarouselStudioPreview() {
  return (
    <div
      className="neu-inset relative h-[212px] w-full overflow-hidden flex items-center justify-center px-5 py-4 select-none"
      aria-hidden="true"
    >
      {/* Subtle warm gallery lighting */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(200, 138, 101, 0.16), transparent 68%)",
        }}
      />

      {/* Floating PDF Tag */}
      <div
        className="absolute top-3.5 right-4 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border"
        style={{
          background: "var(--surface-raised)",
          borderColor: "rgba(255, 255, 255, 0.9)",
          boxShadow: "var(--neu-raised-sm)",
        }}
      >
        <FileText size={13} strokeWidth={2.1} style={{ color: "var(--accent-primary)" }} />
        <span
          className="font-mono-tabular text-xs font-bold"
          style={{ color: "var(--ink-primary)" }}
        >
          PDF
        </span>
      </div>

      {/* Fan of 3 Miniature Pinterest Graphic Slide Cards */}
      <div className="relative flex items-center justify-center h-[176px] w-[268px] max-w-full scale-90 sm:scale-100">
        {/* Left Fanned Card — Bold Color-Block Inset */}
        <div
          className="home-preview-fan-left absolute left-1 top-3 w-[104px] h-[138px] rounded-[11px] overflow-hidden border flex flex-col justify-between"
          style={{
            background: "linear-gradient(90deg, #121B54 0%, #121B54 52%, #FFFFFF 52%, #FFFFFF 100%)",
            borderColor: "rgba(255, 255, 255, 0.9)",
            boxShadow: "0 10px 22px rgba(24, 24, 27, 0.16)",
          }}
        >
          <div className="p-2 space-y-1">
            <div className="h-1.5 w-8 rounded-full bg-white/90" />
            <div className="h-1.5 w-6 rounded-full" style={{ background: "#E04F26" }} />
          </div>
          {/* Inset elevated white-rimmed photo card */}
          <div className="mx-2 rounded-[7px] border-2 border-white overflow-hidden h-[56px] shadow-sm">
            <div
              className="w-full h-full"
              style={{
                background:
                  "linear-gradient(135deg, #334155 0%, #64748B 45%, #CBD5E1 100%)",
              }}
            />
          </div>
          <div className="px-2 py-1.5 bg-white flex items-center justify-between">
            <div className="h-1.5 w-8 rounded-full bg-zinc-300" />
            <div className="h-2.5 w-7 rounded-full" style={{ background: "#E04F26" }} />
          </div>
        </div>

        {/* Right Fanned Card — Multi-Photo Polaroid Grid */}
        <div
          className="home-preview-fan-right absolute right-1 top-3 w-[104px] h-[138px] rounded-[11px] overflow-hidden border p-2 flex flex-col justify-between"
          style={{
            background: "linear-gradient(160deg, #1E293B 0%, #0F172A 100%)",
            borderColor: "rgba(255, 255, 255, 0.85)",
            boxShadow: "0 10px 22px rgba(24, 24, 27, 0.18)",
          }}
        >
          <div className="space-y-1 flex flex-col items-center">
            <div className="h-1.5 w-12 rounded-full bg-white/90" />
            <div className="h-1 w-8 rounded-full bg-white/45" />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div className="bg-white p-1 pb-2 rounded-[4px] -translate-y-0.5">
              <div
                className="h-7 rounded-[2px]"
                style={{ background: "linear-gradient(135deg, #C88A65, #78553F)" }}
              />
            </div>
            <div className="bg-white p-1 pb-2 rounded-[4px] translate-y-0.5">
              <div
                className="h-7 rounded-[2px]"
                style={{ background: "linear-gradient(135deg, #475569, #94A3B8)" }}
              />
            </div>
            <div className="bg-white p-1 pb-2 rounded-[4px] -translate-y-0.5">
              <div
                className="h-7 rounded-[2px]"
                style={{ background: "linear-gradient(135deg, #0D9488, #115E59)" }}
              />
            </div>
            <div className="bg-white p-1 pb-2 rounded-[4px] translate-y-0.5">
              <div
                className="h-7 rounded-[2px]"
                style={{ background: "linear-gradient(135deg, #D97706, #92400E)" }}
              />
            </div>
          </div>
        </div>

        {/* Center Hero Card — Ivory Magazine Split Header */}
        <div
          className="home-preview-fan-center relative z-10 w-[116px] h-[154px] rounded-[12px] overflow-hidden border flex flex-col"
          style={{
            background: "#FAF8F4",
            borderColor: "rgba(255, 255, 255, 0.96)",
            boxShadow: "0 14px 30px rgba(24, 24, 27, 0.22)",
          }}
        >
          {/* Ivory editorial header */}
          <div className="px-2.5 pt-2.5 pb-3 space-y-1.5">
            <div className="h-1.5 w-9 rounded-full" style={{ background: "#B88A44" }} />
            <div className="h-2.5 w-20 rounded-full" style={{ background: "#1C1917" }} />
            <div className="h-1.5 w-14 rounded-full" style={{ background: "#A8A29E" }} />
          </div>

          {/* Straddling Accent Pill + Framed Property Photo */}
          <div className="relative flex-1 px-2 pb-2 flex flex-col">
            <div
              className="absolute -top-2 left-3.5 z-10 h-3.5 w-12 rounded-full border border-white/80"
              style={{ background: "var(--accent-primary)" }}
            />
            <div
              className="flex-1 rounded-[7px]"
              style={{
                background:
                  "linear-gradient(145deg, #D6C3B0 0%, #8C6D53 48%, #2E241E 100%)",
              }}
            />
          </div>

          {/* Brand Footer Bar */}
          <div
            className="px-2.5 py-1.5 flex items-center justify-between"
            style={{ background: "#1F2421" }}
          >
            <div className="h-1.5 w-10 rounded-full bg-white/80" />
            <div className="h-1.5 w-5 rounded-full" style={{ background: "#C88A65" }} />
          </div>
        </div>
      </div>
    </div>
  );
}

function FlyerStudioPreview() {
  return (
    <div
      className="neu-inset relative h-[212px] w-full overflow-hidden flex items-center justify-center px-4 py-3.5 select-none"
      aria-hidden="true"
    >
      {/* Subtle warm bronze gallery lighting */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 48% 46%, rgba(164, 118, 78, 0.18), transparent 68%)",
        }}
      />

      {/* Floating PNG · PDF Badge (top-right) */}
      <div
        className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border"
        style={{
          background: "var(--surface-raised)",
          borderColor: "rgba(255, 255, 255, 0.92)",
          boxShadow: "var(--neu-raised-sm)",
        }}
      >
        <FileImage size={12} strokeWidth={2.1} style={{ color: "var(--accent-primary)" }} />
        <span
          className="font-mono-tabular text-xs font-bold"
          style={{ color: "var(--ink-primary)" }}
        >
          PNG · PDF
        </span>
      </div>

      {/* Floating Aspect Ratios Badge (bottom-right) */}
      <div
        className="absolute bottom-3 right-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border"
        style={{
          background: "var(--surface-raised)",
          borderColor: "rgba(255, 255, 255, 0.9)",
          boxShadow: "var(--neu-raised-sm)",
        }}
      >
        <span className="neu-led neu-led--sm neu-led--accent" />
        <span
          className="font-mono-tabular text-xs font-semibold"
          style={{ color: "var(--ink-secondary)" }}
        >
          4:5 · 1:1
        </span>
      </div>

      {/* Miniature One-Sheet Architectural Flyer Poster */}
      <div className="relative flex items-center justify-center h-[178px] w-[142px] -translate-x-2">
        <div
          className="home-preview-flyer-sheet relative w-[124px] h-[174px] rounded-[12px] overflow-hidden border flex flex-col"
          style={{
            background: "#FAF6EF",
            borderColor: "rgba(255, 255, 255, 0.96)",
            boxShadow: "0 14px 30px rgba(24, 24, 27, 0.22)",
          }}
        >
          {/* Cream Editorial Top with Serif-Proportioned Title Bars */}
          <div className="px-3 pt-2.5 pb-2 flex flex-col items-center gap-1">
            <div className="h-1 w-9 rounded-full" style={{ background: "#8C6239" }} />
            <div
              className="h-2.5 w-[84px] rounded-[2px]"
              style={{ background: "#1C1917" }}
            />
            <div className="flex items-center gap-1">
              <span className="h-[1.5px] w-3 rounded-full" style={{ background: "#B89A78" }} />
              <span className="h-1.5 w-11 rounded-full" style={{ background: "#78716C" }} />
              <span className="h-[1.5px] w-3 rounded-full" style={{ background: "#B89A78" }} />
            </div>
          </div>

          {/* Rounded-Arch Villa Photo Container */}
          <div className="relative flex-1 px-2.5 pb-2 flex flex-col">
            <div
              className="relative flex-1 overflow-hidden border"
              style={{
                borderTopLeftRadius: "54px",
                borderTopRightRadius: "54px",
                borderBottomLeftRadius: "6px",
                borderBottomRightRadius: "6px",
                borderColor: "rgba(140, 98, 57, 0.34)",
                background:
                  "linear-gradient(165deg, #E7D8C5 0%, #C6A482 34%, #6E503B 72%, #2B2019 100%)",
              }}
            >
              {/* Subtle warm sky glow */}
              <div
                className="absolute inset-x-0 top-0 h-10"
                style={{
                  background:
                    "radial-gradient(circle at 60% 25%, rgba(255, 248, 236, 0.72), transparent 72%)",
                }}
              />
              {/* Miniature modern villa roofline & warm window silhouette */}
              <div
                className="absolute inset-x-3 bottom-6 h-10 rounded-t-[2px]"
                style={{ background: "#433125" }}
              />
              <div
                className="absolute left-2 right-2 bottom-[62px] h-1.5 rounded-full"
                style={{ background: "#EFE6D9" }}
              />
              <div
                className="absolute left-6 bottom-8 w-5 h-5 rounded-[1px]"
                style={{ background: "rgba(246, 223, 189, 0.85)" }}
              />
              <div
                className="absolute right-5 bottom-8 w-6 h-4 rounded-[1px]"
                style={{ background: "rgba(246, 223, 189, 0.7)" }}
              />
              {/* Tranquil infinity pool reflection strip */}
              <div
                className="absolute inset-x-0 bottom-0 h-6"
                style={{
                  background:
                    "linear-gradient(180deg, #4B7472 0%, #2C4A49 100%)",
                }}
              />
            </div>

            {/* Accent Starting-Price Pill straddling arch bottom-right */}
            <div
              className="absolute bottom-1 right-1.5 z-10 px-2 py-1 rounded-full border border-white/90 flex items-center gap-1"
              style={{
                background: "var(--accent-primary)",
                boxShadow: "0 4px 10px rgba(217, 78, 40, 0.35)",
              }}
            >
              <span className="h-1 w-2.5 rounded-full bg-white/75" />
              <span className="h-1.5 w-6 rounded-full bg-white" />
            </div>
          </div>

          {/* Bronze Editorial Bottom Strip */}
          <div
            className="px-2.5 py-1.5 flex items-center justify-between"
            style={{
              background: "linear-gradient(90deg, #5A3C26 0%, #7C5537 55%, #5A3C26 100%)",
            }}
          >
            <div className="h-1.5 w-11 rounded-full bg-[#FAF6EF]/90" />
            <div className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E6CCB2]" />
              <span className="h-1.5 w-6 rounded-full bg-[#E6CCB2]/85" />
            </div>
          </div>
        </div>

        {/* 3 Overlapping Metallic / Accent Feature Pills on Left Border of the Arch */}
        <div className="absolute left-0 top-[62px] z-20 flex flex-col gap-1.5">
          <div
            className="home-preview-flyer-pill-1 h-4 w-[50px] rounded-full border px-1.5 flex items-center gap-1"
            style={{
              background: "linear-gradient(135deg, #FAF6F0 0%, #D9C3AA 100%)",
              borderColor: "rgba(255, 255, 255, 0.95)",
              boxShadow: "0 4px 10px rgba(24, 24, 27, 0.16)",
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: "#7C5537" }} />
            <span className="h-1.5 flex-1 rounded-full" style={{ background: "#433125" }} />
          </div>
          <div
            className="home-preview-flyer-pill-2 h-4 w-[56px] rounded-full border px-1.5 flex items-center gap-1 -translate-x-1"
            style={{
              background: "var(--accent-primary)",
              borderColor: "rgba(255, 255, 255, 0.92)",
              boxShadow: "0 4px 10px rgba(217, 78, 40, 0.28)",
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-white" />
            <span className="h-1.5 flex-1 rounded-full bg-white/95" />
          </div>
          <div
            className="home-preview-flyer-pill-3 h-4 w-[46px] rounded-full border px-1.5 flex items-center gap-1"
            style={{
              background: "linear-gradient(135deg, #F2EDE6 0%, #CBBBA8 100%)",
              borderColor: "rgba(255, 255, 255, 0.95)",
              boxShadow: "0 4px 10px rgba(24, 24, 27, 0.15)",
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: "#1C1917" }} />
            <span className="h-1.5 flex-1 rounded-full" style={{ background: "#57534E" }} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomeLaunchpad() {
  const uiLanguage = useStudioStore((s) => s.uiLanguage);
  const projects = useStudioStore((s) => s.projects);
  const projectMeta = useStudioStore((s) => s.projectMeta);
  const activeProject = useStudioStore((s) => s.activeProject);

  const createNewReelProject = useStudioStore((s) => s.createNewReelProject);
  const createNewCarouselProject = useStudioStore((s) => s.createNewCarouselProject);
  const createNewFlyerProject = useStudioStore((s) => s.createNewFlyerProject);
  const openProjectInWorkspace = useStudioStore((s) => s.openProjectInWorkspace);
  const renameProject = useStudioStore((s) => s.renameProject);
  const duplicateProject = useStudioStore((s) => s.duplicateProject);
  const duplicateProjectAsKind = useStudioStore((s) => s.duplicateProjectAsKind);
  const exportProjectBackup = useStudioStore((s) => s.exportProjectBackup);
  const deleteProject = useStudioStore((s) => s.deleteProject);
  const importProjectBackup = useStudioStore((s) => s.importProjectBackup);
  const loadDemoProject = useStudioStore((s) => s.loadDemoProject);
  const showToast = useStudioStore((s) => s.showToast);

  const { canInstall, isInstalled, isIosSafari, promptInstall } = usePwaStatus();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ProjectKind>("all");
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const filterTrackRef = useRef<HTMLDivElement | null>(null);
  const filterIndicator = useSlidingTrackIndicator(
    filterTrackRef,
    `${kindFilter}:${uiLanguage}:${projects.length}`,
  );

  const copy = getUiCopy(uiLanguage);
  const hCopy = copy.home;
  const pCopy = copy.projectsDrawer;

  const resolveProjectKind = (summary: ProjectSummary): ProjectKind =>
    summary.projectKind ?? projectMeta[summary.id]?.projectKind ?? "reel";

  const latestReel = projects.find((p) => resolveProjectKind(p) === "reel");
  const latestCarousel = projects.find((p) => resolveProjectKind(p) === "carousel");
  const latestFlyer = projects.find((p) => resolveProjectKind(p) === "flyer");
  const reelCount = projects.filter((p) => resolveProjectKind(p) === "reel").length;
  const carouselCount = projects.filter((p) => resolveProjectKind(p) === "carousel").length;
  const flyerCount = projects.filter((p) => resolveProjectKind(p) === "flyer").length;
  const filteredProjects =
    kindFilter === "all"
      ? projects
      : projects.filter((p) => resolveProjectKind(p) === kindFilter);

  const startRename = (projectId: string, currentName: string) => {
    setRenamingId(projectId);
    setDraftName(currentName);
  };

  const cancelRename = () => {
    setRenamingId(null);
    setDraftName("");
  };

  const commitRename = (projectId: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      void renameProject(projectId, trimmed);
    }
    setRenamingId(null);
    setDraftName("");
  };

  const reelFeatureChips = ["9:16 · 4:5 · 16:9 MP4", "BYOK AI & Karaoke", "30fps WebCodecs"];
  const carouselFeatureChips = [
    "4:5 IG · 9:16 TikTok",
    "8 Pinterest Layouts",
    "WhatsApp PDF Brochure",
  ];
  const flyerFeatureChips = [
    "4:5 · 1:1 · 9:16",
    "9 Graphic Layouts",
    "PNG · JPG · 1-Page PDF",
  ];

  const isId = uiLanguage === "id";
  const showInstallCard = !isInstalled && (canInstall || isIosSafari);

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

  return (
    <main className="w-full px-3 sm:px-6 xl:px-8 py-5 sm:py-7 pb-14 space-y-7 sm:space-y-8">
      {/* Header Row */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="inline-flex items-center gap-2.5">
            <OpenHouseEmblem size={28} rounded="8px" svgSize={28} />
            <span
              className="text-xs font-semibold uppercase tracking-[0.14em]"
              style={{ color: "var(--accent-ink-on-soft)" }}
            >
              {copy.brandName} · {hCopy.eyebrow}
            </span>
          </div>
          <h1
            className="font-display text-3xl sm:text-4xl font-semibold leading-tight m-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {hCopy.heading}
          </h1>
          <p
            className="text-base max-w-3xl m-0 leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            {hCopy.subtitle}
          </p>
        </div>

        {showInstallCard && (
          <div
            className="neu-raised-sm px-3.5 py-2.5 flex items-center justify-between sm:justify-start gap-3 shrink-0 w-full sm:w-auto"
            style={{ borderRadius: "var(--radius-md)" }}
          >
            <div className="min-w-0 space-y-0.5">
              <p
                className="text-xs font-semibold m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {isId ? "Pasang di Perangkat" : "Use like a native app"}
              </p>
              <p
                className="text-xs m-0"
                style={{ color: "var(--ink-secondary)" }}
              >
                {isId ? "Layar penuh · editor lokal offline" : "Fullscreen · offline local editor"}
              </p>
            </div>
            <button
              type="button"
              className="neu-keycap shrink-0 text-xs sm:text-sm font-semibold min-h-[44px] px-3.5 py-2"
              style={{ borderRadius: "var(--radius-pill)" }}
              onClick={() => void handleInstallClick()}
            >
              {canInstall ? (
                <Download size={15} strokeWidth={2.1} style={{ color: "var(--accent-primary)" }} />
              ) : (
                <Smartphone size={15} strokeWidth={2.1} style={{ color: "var(--accent-primary)" }} />
              )}
              <span>{isId ? "Instal Aplikasi" : "Install App"}</span>
            </button>
          </div>
        )}
      </header>

      {/* 3 Equal Tactile Hero Studio Cards */}
      <section
        aria-label="Creative Studios"
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6"
      >
        {/* Card 1 — Video Reel Studio */}
        <div className="motion-item-enter flex" style={{ animationDelay: "0ms" }}>
          <article className="neu-raised home-pillar-card flex-1 p-4 sm:p-6 xl:p-7 flex flex-col justify-between gap-5 sm:gap-6">
          <div className="space-y-5">
            <VideoReelStudioPreview />

            <div className="space-y-2.5">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                style={{
                  background: "var(--accent-soft)",
                  color: "var(--accent-ink-on-soft)",
                }}
              >
                <Film size={13} strokeWidth={2} />
                <span>{hCopy.reelCardBadge}</span>
              </span>

              <h2
                className="font-display text-2xl font-semibold leading-tight m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {hCopy.reelCardTitle}
              </h2>

              <p
                className="text-sm sm:text-base m-0 leading-relaxed"
                style={{ color: "var(--ink-secondary)" }}
              >
                {hCopy.reelCardDesc}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {reelFeatureChips.map((chip) => (
                  <span
                    key={chip}
                    className="neu-raised-sm px-3 py-1 text-xs font-semibold"
                    style={{
                      borderRadius: "var(--radius-pill)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              className="neu-keycap-primary flex-1 sm:flex-none"
              onClick={() =>
                latestReel
                  ? void openProjectInWorkspace(latestReel.id, "reel")
                  : void loadDemoProject(activeProject.locale, "reel")
              }
            >
              <span>{hCopy.continueReelBtn}</span>
              <ArrowRight size={16} strokeWidth={2.2} />
            </button>

            <button
              type="button"
              className="neu-keycap flex-1 sm:flex-none"
              style={{ minHeight: 46 }}
              onClick={() => void createNewReelProject()}
            >
              <Plus size={16} strokeWidth={2.2} />
              <span>{hCopy.newReelBtn}</span>
            </button>
          </div>
          </article>
        </div>

        {/* Card 2 — Carousel & E-Brochure Studio */}
        <div className="motion-item-enter flex" style={{ animationDelay: "55ms" }}>
          <article className="neu-raised home-pillar-card flex-1 p-4 sm:p-6 xl:p-7 flex flex-col justify-between gap-5 sm:gap-6">
          <div className="space-y-5">
            <CarouselStudioPreview />

            <div className="space-y-2.5">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                style={{
                  background: "var(--accent-soft)",
                  color: "var(--accent-ink-on-soft)",
                }}
              >
                <Images size={13} strokeWidth={2} />
                <span>{hCopy.carouselCardBadge}</span>
              </span>

              <h2
                className="font-display text-2xl font-semibold leading-tight m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {hCopy.carouselCardTitle}
              </h2>

              <p
                className="text-sm sm:text-base m-0 leading-relaxed"
                style={{ color: "var(--ink-secondary)" }}
              >
                {hCopy.carouselCardDesc}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {carouselFeatureChips.map((chip) => (
                  <span
                    key={chip}
                    className="neu-raised-sm px-3 py-1 text-xs font-semibold"
                    style={{
                      borderRadius: "var(--radius-pill)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              className="neu-keycap-primary flex-1 sm:flex-none"
              onClick={() =>
                latestCarousel
                  ? void openProjectInWorkspace(latestCarousel.id, "carousel")
                  : void loadDemoProject(activeProject.locale, "carousel")
              }
            >
              <span>{hCopy.openCarouselBtn}</span>
              <ArrowRight size={16} strokeWidth={2.2} />
            </button>

            <button
              type="button"
              className="neu-keycap flex-1 sm:flex-none"
              style={{ minHeight: 46 }}
              onClick={() => void createNewCarouselProject()}
            >
              <Plus size={16} strokeWidth={2.2} />
              <span>{hCopy.newCarouselBtn}</span>
            </button>
          </div>
          </article>
        </div>

        {/* Card 3 — Single Flyer / Poster Studio */}
        <div
          className="motion-item-enter flex md:col-span-2 lg:col-span-1"
          style={{ animationDelay: "110ms" }}
        >
          <article className="neu-raised home-pillar-card flex-1 p-4 sm:p-6 xl:p-7 flex flex-col justify-between gap-5 sm:gap-6">
          <div className="space-y-5">
            <FlyerStudioPreview />

            <div className="space-y-2.5">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
                style={{
                  background: "var(--accent-soft)",
                  color: "var(--accent-ink-on-soft)",
                }}
              >
                <FileImage size={13} strokeWidth={2} />
                <span>{hCopy.flyerStudioBadge}</span>
              </span>

              <h2
                className="font-display text-2xl font-semibold leading-tight m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {hCopy.flyerStudioTitle}
              </h2>

              <p
                className="text-sm sm:text-base m-0 leading-relaxed"
                style={{ color: "var(--ink-secondary)" }}
              >
                {hCopy.flyerStudioDesc}
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {flyerFeatureChips.map((chip) => (
                  <span
                    key={chip}
                    className="neu-raised-sm px-3 py-1 text-xs font-semibold"
                    style={{
                      borderRadius: "var(--radius-pill)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {latestFlyer ? (
              <>
                <button
                  type="button"
                  className="neu-keycap-primary flex-1 sm:flex-none"
                  onClick={() => void openProjectInWorkspace(latestFlyer.id, "flyer")}
                >
                  <span>{uiLanguage === "id" ? "Lanjutkan Flyer" : "Continue Flyer"}</span>
                  <ArrowRight size={16} strokeWidth={2.2} />
                </button>

                <button
                  type="button"
                  className="neu-keycap flex-1 sm:flex-none"
                  style={{ minHeight: 46 }}
                  onClick={() => void createNewFlyerProject()}
                >
                  <Plus size={16} strokeWidth={2.2} />
                  <span>{hCopy.createFlyerCta}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="neu-keycap-primary flex-1 sm:flex-none"
                  onClick={() => void createNewFlyerProject()}
                >
                  <Plus size={16} strokeWidth={2.2} />
                  <span>{hCopy.createFlyerCta}</span>
                </button>

                <button
                  type="button"
                  className="neu-keycap flex-1 sm:flex-none"
                  style={{ minHeight: 46 }}
                  onClick={() => void loadDemoProject(activeProject.locale, "flyer")}
                >
                  <Sparkles size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                  <span>{hCopy.tryDemoFlyer}</span>
                </button>
              </>
            )}
          </div>
          </article>
        </div>
      </section>

      {/* Your Projects Section */}
      <section aria-labelledby="home-projects-heading" className="space-y-5 pt-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h2
                id="home-projects-heading"
                className="font-display text-2xl font-semibold m-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {hCopy.projectsTitle}
              </h2>
              <span
                className="neu-raised-sm font-mono-tabular text-xs font-semibold px-2.5 py-0.5"
                style={{
                  borderRadius: "var(--radius-pill)",
                  color: "var(--ink-secondary)",
                }}
              >
                {projects.length}
              </span>
            </div>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {hCopy.projectsSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              className="neu-keycap"
              onClick={() => void loadDemoProject(activeProject.locale, "reel")}
            >
              <Sparkles size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
              <span>{hCopy.tryDemoReelBtn}</span>
            </button>

            <button
              type="button"
              className="neu-keycap"
              onClick={() => void loadDemoProject(activeProject.locale, "carousel")}
            >
              <Images size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
              <span>{hCopy.tryDemoCarouselBtn}</span>
            </button>

            <button
              type="button"
              className="neu-keycap"
              onClick={() => void loadDemoProject(activeProject.locale, "flyer")}
            >
              <FileImage size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
              <span>{pCopy.tryDemoFlyerBtn}</span>
            </button>

            <button
              type="button"
              className="neu-keycap"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload size={15} strokeWidth={1.9} />
              <span>{hCopy.importJsonBtn}</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".openhouse.json,.propreel.json,.json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void importProjectBackup(file);
                }
                e.target.value = "";
              }}
            />
          </div>
        </div>

        {/* Project Filter Track */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            ref={filterTrackRef}
            className="neu-track neu-track--sliding oh-scroll-track"
            data-indicator-ready={filterIndicator.ready}
            role="group"
            aria-label={hCopy.projectsTitle}
          >
            <span
              className="neu-track-indicator"
              style={filterIndicator.style}
              aria-hidden="true"
            />
            {(
              [
                { id: "all", label: `${hCopy.filterAll} (${projects.length})` },
                { id: "reel", label: `${hCopy.filterReels} (${reelCount})` },
                { id: "carousel", label: `${hCopy.filterCarousels} (${carouselCount})` },
                { id: "flyer", label: `${hCopy.filterFlyers} (${flyerCount})` },
              ] as Array<{ id: "all" | ProjectKind; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className="neu-track-item text-xs font-semibold min-h-[44px] sm:min-h-[34px] px-3 py-1.5"
                aria-pressed={kindFilter === tab.id}
                onClick={() => setKindFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div key={`empty-${kindFilter}`} className="neu-raised motion-panel-soft p-10 text-center space-y-4">
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {pCopy.emptyState}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {kindFilter === "carousel" ? (
                <>
                  <button
                    type="button"
                    className="neu-keycap-primary"
                    onClick={() => void createNewCarouselProject()}
                  >
                    <Plus size={15} strokeWidth={2.2} />
                    <span>{hCopy.newCarouselBtn}</span>
                  </button>
                  <button
                    type="button"
                    className="neu-keycap"
                    onClick={() => void loadDemoProject(activeProject.locale, "carousel")}
                  >
                    <Images size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                    <span>{hCopy.tryDemoCarouselBtn}</span>
                  </button>
                </>
              ) : kindFilter === "flyer" ? (
                <>
                  <button
                    type="button"
                    className="neu-keycap-primary"
                    onClick={() => void createNewFlyerProject()}
                  >
                    <Plus size={15} strokeWidth={2.2} />
                    <span>{hCopy.createFlyerCta}</span>
                  </button>
                  <button
                    type="button"
                    className="neu-keycap"
                    onClick={() => void loadDemoProject(activeProject.locale, "flyer")}
                  >
                    <FileImage size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                    <span>{hCopy.tryDemoFlyer}</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="neu-keycap-primary"
                    onClick={() => void createNewReelProject()}
                  >
                    <Plus size={15} strokeWidth={2.2} />
                    <span>{hCopy.newReelBtn}</span>
                  </button>
                  <button
                    type="button"
                    className="neu-keycap"
                    onClick={() => void loadDemoProject(activeProject.locale, "reel")}
                  >
                    <Sparkles size={15} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                    <span>{hCopy.tryDemoReelBtn}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div
            key={`grid-${kindFilter}`}
            className="motion-panel-soft grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5"
          >
            {filteredProjects.map((summary) => {
              const isCurrent = summary.id === activeProject.id;
              const isRenaming = renamingId === summary.id;
              const meta = projectMeta[summary.id];
              const kind: ProjectKind = resolveProjectKind(summary);
              const sceneCount = isCurrent
                ? activeProject.scenes.length
                : (meta?.sceneCount ?? 0);
              const slideCount = isCurrent
                ? (activeProject.carouselDeck?.slides.length ?? 0)
                : (meta?.slideCount ?? 0);
              const flyerFormat = isCurrent
                ? (activeProject.flyerConfig?.format ?? "4:5")
                : (meta?.flyerFormat ?? "4:5");
              const status = meta?.status ?? "Draft";
              const statusLabel =
                status === "Exported"
                  ? pCopy.statusExported
                  : status === "Ready"
                    ? pCopy.statusReady
                    : pCopy.statusDraft;
              const ledClass =
                status === "Exported"
                  ? "neu-led neu-led--sm neu-led--ready"
                  : status === "Ready"
                    ? "neu-led neu-led--sm neu-led--accent"
                    : "neu-led neu-led--sm neu-led--caution";

              return (
                <article
                  key={summary.id}
                  className="motion-card-lift p-4 sm:p-5 rounded-[20px] border flex flex-col justify-between gap-4"
                  style={{
                    background: "var(--surface-raised)",
                    boxShadow: "var(--neu-raised)",
                    borderColor: isCurrent
                      ? "rgba(217, 78, 40, 0.42)"
                      : "rgba(255, 255, 255, 0.85)",
                  }}
                >
                  <div className="space-y-3.5">
                    {/* Cover Thumbnail */}
                    <div className="relative h-36 w-full rounded-[14px] overflow-hidden bg-[#18181B] flex items-center justify-center">
                      {meta?.coverUrl ? (
                        <img
                          src={meta.coverUrl}
                          alt={summary.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <FolderOpen size={26} color="rgba(255, 255, 255, 0.72)" />
                      )}

                      <span
                        className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                        style={{
                          background: "rgba(250, 249, 247, 0.92)",
                          color: "var(--ink-primary)",
                        }}
                      >
                        <span className={ledClass} aria-hidden="true" />
                        <span>{statusLabel}</span>
                      </span>

                      {isCurrent && (
                        <span
                          className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                          style={{
                            background: "var(--accent-primary)",
                            color: "#FFFFFF",
                          }}
                        >
                          {pCopy.activeBadge}
                        </span>
                      )}

                      <span
                        className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                        style={{
                          background: "rgba(250, 249, 247, 0.94)",
                          color: "var(--ink-primary)",
                        }}
                      >
                        {kind === "carousel" ? (
                          <>
                            <Images
                              size={12}
                              strokeWidth={2.1}
                              style={{ color: "var(--accent-primary)" }}
                              aria-hidden="true"
                            />
                            <span>{hCopy.carouselTypeBadge}</span>
                          </>
                        ) : kind === "flyer" ? (
                          <>
                            <FileImage
                              size={12}
                              strokeWidth={2.1}
                              style={{ color: "var(--accent-primary)" }}
                              aria-hidden="true"
                            />
                            <span>{hCopy.kindFlyer}</span>
                          </>
                        ) : (
                          <>
                            <Film
                              size={12}
                              strokeWidth={2.1}
                              style={{ color: "var(--accent-primary)" }}
                              aria-hidden="true"
                            />
                            <span>{hCopy.reelTypeBadge}</span>
                          </>
                        )}
                      </span>
                    </div>

                    {/* Title & Inline Rename */}
                    {isRenaming ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          className="neu-input text-base sm:text-sm min-h-[44px] sm:min-h-[40px] px-3 py-1.5"
                          value={draftName}
                          autoFocus
                          aria-label={pCopy.renameBtn}
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitRename(summary.id);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelRename();
                            }
                          }}
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            className="neu-keycap text-xs font-semibold min-h-[44px] sm:min-h-[32px] px-3 py-1"
                            onClick={cancelRename}
                          >
                            <span>{pCopy.cancelBtn}</span>
                          </button>
                          <button
                            type="button"
                            className="neu-keycap-primary text-xs font-semibold min-h-[44px] sm:min-h-[32px] px-3 py-1"
                            disabled={!draftName.trim()}
                            onClick={() => commitRename(summary.id)}
                          >
                            <Check size={14} />
                            <span>{pCopy.saveNameBtn}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3
                            className="text-base font-semibold truncate m-0"
                            style={{ color: "var(--ink-primary)" }}
                            title={summary.name}
                          >
                            {summary.name}
                          </h3>
                          <button
                            type="button"
                            className="neu-keycap shrink-0 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[32px] px-2 py-1"
                            onClick={() => startRename(summary.id, summary.name)}
                            title={pCopy.renameBtn}
                            aria-label={`${pCopy.renameBtn}: ${summary.name}`}
                          >
                            <Pencil size={13} strokeWidth={1.9} />
                          </button>
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-2 text-xs font-medium"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          <span>{summary.locale === "id-ID" ? "Indonesia" : "English"}</span>
                          <span style={{ color: "var(--ink-faint)" }}>·</span>
                          <span className="font-mono-tabular">
                            {kind === "carousel"
                              ? `${slideCount} ${hCopy.slidesUnit}`
                              : kind === "flyer"
                                ? `${flyerFormat} · PNG/PDF`
                                : `${sceneCount} ${hCopy.scenesUnit}`}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Single Primary Edit CTA + Utility Icon Row */}
                  <div className="space-y-3">
                    <button
                      type="button"
                      className="neu-keycap w-full text-sm font-semibold min-h-[44px] sm:min-h-[42px] px-3 py-2"
                      onClick={() => void openProjectInWorkspace(summary.id, kind)}
                    >
                      {kind === "carousel" ? (
                        <>
                          <Images size={15} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
                          <span className="truncate">{hCopy.editCarouselBtn}</span>
                        </>
                      ) : kind === "flyer" ? (
                        <>
                          <FileImage size={15} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
                          <span className="truncate">{hCopy.openInFlyer}</span>
                        </>
                      ) : (
                        <>
                          <Film size={15} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
                          <span className="truncate">{hCopy.editReelBtn}</span>
                        </>
                      )}
                      <ArrowRight size={14} strokeWidth={2.1} className="shrink-0" />
                    </button>

                    <div
                      className="flex flex-wrap items-center justify-end gap-1.5 pt-2.5 border-t"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      {kind !== "reel" && (
                        <button
                          type="button"
                          className="neu-keycap min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[34px] px-2.5 py-1.5"
                          onClick={() => void duplicateProjectAsKind(summary.id, "reel")}
                          title={hCopy.duplicateAsReel}
                          aria-label={`${hCopy.duplicateAsReel}: ${summary.name}`}
                        >
                          <Film size={14} strokeWidth={1.8} style={{ color: "var(--accent-primary)" }} />
                        </button>
                      )}
                      {kind !== "carousel" && (
                        <button
                          type="button"
                          className="neu-keycap min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[34px] px-2.5 py-1.5"
                          onClick={() => void duplicateProjectAsKind(summary.id, "carousel")}
                          title={hCopy.duplicateAsCarousel}
                          aria-label={`${hCopy.duplicateAsCarousel}: ${summary.name}`}
                        >
                          <Images size={14} strokeWidth={1.8} style={{ color: "var(--accent-primary)" }} />
                        </button>
                      )}
                      {kind !== "flyer" && (
                        <button
                          type="button"
                          className="neu-keycap min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[34px] px-2.5 py-1.5"
                          onClick={() => void duplicateProjectAsKind(summary.id, "flyer")}
                          title={hCopy.duplicateAsFlyer}
                          aria-label={`${hCopy.duplicateAsFlyer}: ${summary.name}`}
                        >
                          <FileImage size={14} strokeWidth={1.8} style={{ color: "var(--accent-primary)" }} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="neu-keycap min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[34px] px-2.5 py-1.5"
                        onClick={() => void duplicateProject(summary.id)}
                        title={pCopy.duplicateBtn}
                        aria-label={`${pCopy.duplicateBtn}: ${summary.name}`}
                      >
                        <Copy size={14} strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        className="neu-keycap min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[34px] px-2.5 py-1.5"
                        onClick={() => void exportProjectBackup(summary.id)}
                        title={pCopy.exportJsonBtn}
                        aria-label={`${pCopy.exportJsonBtn}: ${summary.name}`}
                      >
                        <Download size={14} strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        className="neu-keycap min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[34px] px-2.5 py-1.5"
                        disabled={projects.length <= 1 || isCurrent}
                        style={{
                          color: "var(--led-danger)",
                        }}
                        onClick={() => void deleteProject(summary.id)}
                        title={pCopy.deleteBtn}
                        aria-label={`${pCopy.deleteBtn}: ${summary.name}`}
                      >
                        <Trash2 size={14} strokeWidth={1.8} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <PwaInstallGuideModal
        open={iosGuideOpen}
        onClose={() => setIosGuideOpen(false)}
        uiLanguage={uiLanguage}
      />
    </main>
  );
}
