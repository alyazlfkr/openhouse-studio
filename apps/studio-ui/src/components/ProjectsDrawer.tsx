import { useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  FileImage,
  Film,
  FolderOpen,
  Images,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { ProjectKind, ProjectSummary } from "@revs/shared-types";
import { getUiCopy } from "../lib/i18n.ts";
import { useAnimatedMount } from "../lib/motion.ts";
import { useStudioStore } from "../store/studio-store.ts";

export function ProjectsDrawer() {
  const activeDrawer = useStudioStore((s) => s.activeDrawer);
  const projects = useStudioStore((s) => s.projects);
  const projectMeta = useStudioStore((s) => s.projectMeta);
  const activeProject = useStudioStore((s) => s.activeProject);
  const uiLanguage = useStudioStore((s) => s.uiLanguage);

  const setDrawer = useStudioStore((s) => s.setDrawer);
  const openProjectInWorkspace = useStudioStore((s) => s.openProjectInWorkspace);
  const createNewReelProject = useStudioStore((s) => s.createNewReelProject);
  const createNewCarouselProject = useStudioStore((s) => s.createNewCarouselProject);
  const createNewFlyerProject = useStudioStore((s) => s.createNewFlyerProject);
  const duplicateProject = useStudioStore((s) => s.duplicateProject);
  const duplicateProjectAsKind = useStudioStore((s) => s.duplicateProjectAsKind);
  const deleteProject = useStudioStore((s) => s.deleteProject);
  const renameProject = useStudioStore((s) => s.renameProject);
  const exportProjectBackup = useStudioStore((s) => s.exportProjectBackup);
  const importProjectBackup = useStudioStore((s) => s.importProjectBackup);
  const loadDemoProject = useStudioStore((s) => s.loadDemoProject);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ProjectKind>("all");
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const { shouldRender, phase } = useAnimatedMount(activeDrawer === "projects", 250);

  if (!shouldRender) return null;

  const copy = getUiCopy(uiLanguage);
  const pCopy = copy.projectsDrawer;
  const hCopy = copy.home;

  const resolveProjectKind = (summary: ProjectSummary): ProjectKind =>
    summary.projectKind ?? projectMeta[summary.id]?.projectKind ?? "reel";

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

  return (
    <>
      <div
        className="neu-drawer-backdrop motion-backdrop"
        data-phase={phase}
        onClick={() => setDrawer(null)}
      />
      <aside
        className="neu-drawer neu-drawer--left motion-drawer-left space-y-6"
        data-phase={phase}
        role="dialog"
        aria-modal="true"
        aria-labelledby="projects-drawer-title"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2
              id="projects-drawer-title"
              className="font-display text-xl font-semibold m-0"
              style={{ color: "var(--ink-primary)" }}
            >
              {pCopy.title}
            </h2>
            <p className="text-sm m-0" style={{ color: "var(--ink-secondary)" }}>
              {pCopy.subtitle}
            </p>
          </div>
          <button
            type="button"
            className="neu-keycap"
            style={{ minHeight: 38, padding: "6px 10px" }}
            onClick={() => setDrawer(null)}
            aria-label={pCopy.closeBtn}
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              className="neu-keycap-primary text-xs font-semibold"
              style={{ minHeight: 42, padding: "8px 8px" }}
              onClick={() => void createNewReelProject()}
            >
              <Plus size={14} strokeWidth={2.2} className="shrink-0" />
              <span className="truncate">{pCopy.newReelBtn}</span>
            </button>
            <button
              type="button"
              className="neu-keycap-primary text-xs font-semibold"
              style={{ minHeight: 42, padding: "8px 8px" }}
              onClick={() => void createNewCarouselProject()}
            >
              <Plus size={14} strokeWidth={2.2} className="shrink-0" />
              <span className="truncate">{pCopy.newCarouselBtn}</span>
            </button>
            <button
              type="button"
              className="neu-keycap-primary text-xs font-semibold"
              style={{ minHeight: 42, padding: "8px 8px" }}
              title={pCopy.newFlyer}
              onClick={() => {
                void createNewFlyerProject();
                setDrawer(null);
              }}
            >
              <Plus size={14} strokeWidth={2.2} className="shrink-0" />
              <span className="truncate">{pCopy.newFlyerBtn}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 38, padding: "6px 10px" }}
              onClick={() => void loadDemoProject(activeProject.locale, "reel")}
            >
              <Sparkles size={14} strokeWidth={1.8} style={{ color: "var(--accent-primary)" }} />
              <span className="truncate">{pCopy.tryDemoReelBtn}</span>
            </button>
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 38, padding: "6px 10px" }}
              onClick={() => void loadDemoProject(activeProject.locale, "carousel")}
            >
              <Images size={14} strokeWidth={1.8} style={{ color: "var(--accent-primary)" }} />
              <span className="truncate">{pCopy.tryDemoCarouselBtn}</span>
            </button>
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 38, padding: "6px 10px" }}
              onClick={() => void loadDemoProject(activeProject.locale, "flyer")}
            >
              <FileImage size={14} strokeWidth={1.8} style={{ color: "var(--accent-primary)" }} />
              <span className="truncate">{pCopy.tryDemoFlyerBtn}</span>
            </button>
            <button
              type="button"
              className="neu-keycap text-xs font-semibold"
              style={{ minHeight: 38, padding: "6px 10px" }}
              onClick={() => importInputRef.current?.click()}
            >
              <Upload size={14} strokeWidth={1.8} />
              <span className="truncate">{pCopy.importJsonBtn}</span>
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

          <div
            className="neu-track w-full flex flex-wrap"
            role="group"
            aria-label={pCopy.title}
          >
            {(
              [
                { id: "all", label: `${pCopy.filterAll} (${projects.length})` },
                { id: "reel", label: `${pCopy.filterReels} (${reelCount})` },
                { id: "carousel", label: `${pCopy.filterCarousels} (${carouselCount})` },
                { id: "flyer", label: `${pCopy.filterFlyers} (${flyerCount})` },
              ] as Array<{ id: "all" | ProjectKind; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className="neu-track-item flex-auto text-xs font-semibold"
                style={{ minHeight: 32, padding: "4px 8px" }}
                aria-pressed={kindFilter === tab.id}
                onClick={() => setKindFilter(tab.id)}
              >
                <span className="truncate">{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3.5 flex-1 min-h-0 overflow-y-auto pr-0.5">
          {filteredProjects.length === 0 ? (
            <p className="text-sm text-center py-8 m-0" style={{ color: "var(--ink-secondary)" }}>
              {pCopy.emptyState}
            </p>
          ) : (
            filteredProjects.map((summary) => {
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
                <div
                  key={summary.id}
                  className="p-4 rounded-[16px] border space-y-3.5 transition-all"
                  style={{
                    background: isCurrent ? "var(--accent-soft)" : "var(--surface-raised)",
                    boxShadow: isCurrent ? "var(--neu-pressed)" : "var(--neu-raised-sm)",
                    borderColor: isCurrent
                      ? "rgba(217, 78, 40, 0.38)"
                      : "rgba(255, 255, 255, 0.85)",
                  }}
                >
                  {isRenaming ? (
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        className="neu-input"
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
                            e.stopPropagation();
                            cancelRename();
                          }
                        }}
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          className="neu-keycap text-xs font-semibold"
                          style={{ minHeight: 34, padding: "4px 10px" }}
                          onClick={cancelRename}
                        >
                          <span>{pCopy.cancelBtn}</span>
                        </button>
                        <button
                          type="button"
                          className="neu-keycap-primary text-xs font-semibold"
                          style={{ minHeight: 34, padding: "4px 12px" }}
                          disabled={!draftName.trim()}
                          onClick={() => commitRename(summary.id)}
                        >
                          <Check size={14} />
                          <span>{pCopy.saveNameBtn}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void openProjectInWorkspace(summary.id, kind)}
                      className="w-full text-left flex items-center gap-3.5 bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <div className="w-12 h-16 rounded-[10px] overflow-hidden bg-[#18181B] shrink-0 flex items-center justify-center">
                        {meta?.coverUrl ? (
                          <img
                            src={meta.coverUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FolderOpen size={18} color="#FFFFFF" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <p
                            className="text-base font-semibold truncate m-0"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {summary.name}
                          </p>
                          {isCurrent && (
                            <span
                              className="text-xs font-semibold px-2 py-0.5 rounded-full shrink-0"
                              style={{
                                background: "var(--accent-primary)",
                                color: "#FFFFFF",
                              }}
                            >
                              {pCopy.activeBadge}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold"
                            style={{
                              background: "var(--surface-recessed)",
                              color: "var(--ink-primary)",
                            }}
                          >
                            {kind === "carousel" ? (
                              <>
                                <Images
                                  size={11}
                                  strokeWidth={2.1}
                                  style={{ color: "var(--accent-primary)" }}
                                  aria-hidden="true"
                                />
                                <span>{pCopy.carouselTypeBadge}</span>
                              </>
                            ) : kind === "flyer" ? (
                              <>
                                <FileImage
                                  size={11}
                                  strokeWidth={2.1}
                                  style={{ color: "var(--accent-primary)" }}
                                  aria-hidden="true"
                                />
                                <span>{pCopy.flyerTypeBadge}</span>
                              </>
                            ) : (
                              <>
                                <Film
                                  size={11}
                                  strokeWidth={2.1}
                                  style={{ color: "var(--accent-primary)" }}
                                  aria-hidden="true"
                                />
                                <span>{pCopy.reelTypeBadge}</span>
                              </>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className={ledClass} aria-hidden="true" />
                            {statusLabel}
                          </span>
                          <span style={{ color: "var(--ink-faint)" }}>·</span>
                          <span className="font-mono-tabular" style={{ color: "var(--ink-secondary)" }}>
                            {kind === "carousel"
                              ? `${slideCount} ${hCopy.slidesUnit}`
                              : kind === "flyer"
                                ? `${flyerFormat} · PNG/PDF`
                                : `${sceneCount} ${hCopy.scenesUnit}`}
                          </span>
                        </div>
                      </div>
                    </button>
                  )}

                  {/* Single Primary Edit CTA matching project kind */}
                  <button
                    type="button"
                    className="neu-keycap w-full text-xs font-semibold"
                    style={{ minHeight: 38, padding: "6px 12px" }}
                    onClick={() => void openProjectInWorkspace(summary.id, kind)}
                  >
                    {kind === "carousel" ? (
                      <>
                        <Images size={14} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
                        <span className="truncate">{hCopy.editCarouselBtn}</span>
                      </>
                    ) : kind === "flyer" ? (
                      <>
                        <FileImage size={14} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
                        <span className="truncate">{hCopy.openInFlyer}</span>
                      </>
                    ) : (
                      <>
                        <Film size={14} strokeWidth={2} style={{ color: "var(--accent-primary)" }} />
                        <span className="truncate">{hCopy.editReelBtn}</span>
                      </>
                    )}
                    <ArrowRight size={13} strokeWidth={2.1} className="shrink-0" />
                  </button>

                  {/* Utility Actions Row */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {kind !== "reel" && (
                      <button
                        type="button"
                        className="neu-keycap"
                        style={{ minHeight: 34, padding: "5px 9px" }}
                        onClick={() => void duplicateProjectAsKind(summary.id, "reel")}
                        title={pCopy.cloneAsReelBtn}
                        aria-label={`${pCopy.cloneAsReelBtn}: ${summary.name}`}
                      >
                        <Film size={14} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                      </button>
                    )}
                    {kind !== "carousel" && (
                      <button
                        type="button"
                        className="neu-keycap"
                        style={{ minHeight: 34, padding: "5px 9px" }}
                        onClick={() => void duplicateProjectAsKind(summary.id, "carousel")}
                        title={pCopy.cloneAsCarouselBtn}
                        aria-label={`${pCopy.cloneAsCarouselBtn}: ${summary.name}`}
                      >
                        <Images size={14} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                      </button>
                    )}
                    {kind !== "flyer" && (
                      <button
                        type="button"
                        className="neu-keycap"
                        style={{ minHeight: 34, padding: "5px 9px" }}
                        onClick={() => void duplicateProjectAsKind(summary.id, "flyer")}
                        title={pCopy.cloneAsFlyerBtn}
                        aria-label={`${pCopy.cloneAsFlyerBtn}: ${summary.name}`}
                      >
                        <FileImage size={14} strokeWidth={1.9} style={{ color: "var(--accent-primary)" }} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="neu-keycap text-xs font-semibold"
                      style={{ minHeight: 34, padding: "5px 10px" }}
                      onClick={() =>
                        isRenaming
                          ? cancelRename()
                          : startRename(summary.id, summary.name)
                      }
                      title={pCopy.renameBtn}
                      aria-label={`${pCopy.renameBtn}: ${summary.name}`}
                    >
                      <Pencil size={13} />
                      <span>{pCopy.renameBtn}</span>
                    </button>
                    <button
                      type="button"
                      className="neu-keycap text-xs font-semibold"
                      style={{ minHeight: 34, padding: "5px 10px" }}
                      onClick={() => void exportProjectBackup(summary.id)}
                      title={pCopy.exportJsonBtn}
                      aria-label={`${pCopy.exportJsonBtn}: ${summary.name}`}
                    >
                      <Download size={13} />
                      <span>{pCopy.exportJsonBtn}</span>
                    </button>
                    <button
                      type="button"
                      className="neu-keycap text-xs font-semibold"
                      style={{ minHeight: 34, padding: "5px 10px" }}
                      onClick={() => void duplicateProject(summary.id)}
                    >
                      <Copy size={13} />
                      <span>{pCopy.duplicateBtn}</span>
                    </button>
                    <button
                      type="button"
                      className="neu-keycap text-xs font-semibold"
                      disabled={projects.length <= 1 || isCurrent}
                      style={{
                        minHeight: 34,
                        padding: "5px 10px",
                        color: "var(--led-danger)",
                      }}
                      onClick={() => void deleteProject(summary.id)}
                    >
                      <Trash2 size={13} />
                      <span>{pCopy.deleteBtn}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </>
  );
}
