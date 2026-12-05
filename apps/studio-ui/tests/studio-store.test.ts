import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodePcm16Wav } from "@revs/ai-providers";
import { BrowserProjectStore, bundleExportFilesToZipBlob } from "@revs/web-media";
import { CURATED_BGM_TRACKS, getBgmTrackById } from "../../../assets/bgm/catalog.ts";
import { getUiCopy } from "../src/lib/i18n.ts";
import {
  resolveCarouselStepAvailability,
  resolveFlyerStepAvailability,
  resolveReelStepAvailability,
} from "../src/lib/motion.ts";
import {
  BYOK_CATALOG_VERSION,
  BYOK_SETTINGS_STORAGE_KEY,
  GEMINI_API_KEY_STORAGE_KEY,
  computeProjectCostEstimate,
  createDefaultByokSettings,
  createStudioBridge,
  getCustomBgmBlobKey,
  getMediaAssetBlobKey,
  loadByokSettings,
  parseProjectBackupJson,
  playPreviewAudioUrl,
  saveByokSettings,
  serializeProjectBackupJson,
  stopPreviewAudioUrl,
  storageSet,
  studioBridge,
} from "../src/lib/studio-bridge.ts";
import {
  CAROUSEL_SLIDE_LAYOUTS,
  CAROUSEL_THEME_PACKS,
  FLYER_CAMPAIGN_TAGS,
  FLYER_LAYOUT_IDS,
  createDefaultProjectState,
} from "@revs/shared-types";
import { DEMO_VILLA_ASSETS } from "../../../assets/demo-project/demo-villa.ts";
import { studioAudioMixer } from "../src/lib/web-audio-mixer.ts";
import {
  CAROUSEL_STEPS,
  DEFAULT_LOOK_STYLES,
  FLYER_STEPS,
  STUDIO_MODES,
  ensureProjectFlyerConfig,
  getSceneStartMs,
  getSceneTiming,
  getSettledSceneTimeMs,
  useStudioStore,
} from "../src/store/studio-store.ts";

describe("OpenHouse Studio — Tactile 5-Mode Deck Store", () => {
  beforeEach(async () => {
    await studioBridge.store.clearAll();
    studioBridge.clearApiKey();
    await useStudioStore.getState().loadDemoProject("id-ID");
    useStudioStore.getState().setMode("media");
    useStudioStore.getState().setDrawer(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hydrates IndexedDB store on bootstrap with preloaded Villa Lumina CC0 demo", async () => {
    await studioBridge.store.clearAll();
    await useStudioStore.getState().bootstrap();

    const state = useStudioStore.getState();
    const project = state.activeProject;

    expect(state.initialized).toBe(true);
    expect(state.activeWorkspace).toBe("home");
    expect(state.activeMode).toBe("media");
    expect(state.activeCarouselStep).toBe("design");
    expect(state.uiLanguage).toBe("en");
    expect(project.id).toBe("demo-villa-lumina");
    expect(project.propertySpec.title).toContain("Villa Lumina");
    expect(project.assets.length).toBe(5);
    expect(project.scenes.length).toBeGreaterThanOrEqual(5);
    expect(project.shots.length).toBeGreaterThanOrEqual(5);
    expect(project.hookVariants.map((h) => h.id)).toEqual(["A", "B", "C"]);
    expect(project.brandKit.accentColor.toLowerCase()).toBe("#c88a65");

    // Verify persisted in BrowserProjectStore
    const stored = await studioBridge.loadProject(project.id);
    expect(stored?.id).toBe("demo-villa-lumina");

    // Verify CC0 BGM catalog integrity
    expect(CURATED_BGM_TRACKS.map((t) => t.bpm)).toEqual([84, 112, 96, 124]);
    expect(getBgmTrackById("promo-drive-01").bpm).toBe(124);
  });

  it("navigates the full 5-mode tactile deck (media -> concept -> scenes -> audio -> export) and drawers", async () => {
    const store = useStudioStore.getState();
    expect(store.activeMode).toBe("media");

    // Mode 02 Concept
    store.setModeByIndex(2);
    expect(useStudioStore.getState().activeMode).toBe("concept");

    // Craft Storyboard -> jumps to Mode 03 Scenes
    await store.craftStoryboard();
    expect(useStudioStore.getState().activeMode).toBe("scenes");
    expect(useStudioStore.getState().selectedSceneId).toBeTruthy();

    // Mode 04 Audio -> synthesize voiceover (Demo Mode WAV)
    store.setMode("audio");
    expect(useStudioStore.getState().activeMode).toBe("audio");
    await store.generateVoiceover();
    expect(useStudioStore.getState().activeProject.voiceResult).toBeDefined();
    expect(useStudioStore.getState().activeProject.voiceResult?.audioBase64).toBeTruthy();

    // Mode 05 Export -> builds BrowserExportBundle (pure 5-step Reel pipeline)
    expect(STUDIO_MODES).toEqual(["media", "concept", "scenes", "audio", "export"]);
    store.setModeByIndex(5);
    expect(useStudioStore.getState().activeWorkspace).toBe("reel");
    expect(useStudioStore.getState().activeMode).toBe("export");
    await store.startExport({
      includeMaster: true,
      includeAbHooks: true,
      includeCleanNoText: true,
      includeSocialCaptionTxt: true,
    });

    const exported = useStudioStore.getState();
    expect(exported.exportProgress?.stage).toBe("completed");
    expect(exported.lastExportSummary?.verified).toBe(true);
    expect(exported.lastExportBundle?.files.map((f) => f.fileName)).toEqual([
      "Master-Ad.mp4",
      "Hook-A.mp4",
      "Hook-B.mp4",
      "Hook-C.mp4",
      "Clean-NoText.mp4",
      "Caption-Sosmed.txt",
    ]);

    // Slide-over drawers toggle cleanly
    store.setDrawer("brand-kit");
    expect(useStudioStore.getState().activeDrawer).toBe("brand-kit");
    store.setDrawer("gemini-api");
    expect(useStudioStore.getState().activeDrawer).toBe("gemini-api");
    store.setDrawer("projects");
    expect(useStudioStore.getState().activeDrawer).toBe("projects");
    store.setDrawer(null);
    expect(useStudioStore.getState().activeDrawer).toBeNull();
  });

  it("supports project creation, duplication, deletion, and EN/ID language switching", async () => {
    const store = useStudioStore.getState();
    const initialCount = store.projects.length;

    await store.duplicateProject("demo-villa-lumina");
    expect(useStudioStore.getState().projects.length).toBe(initialCount + 1);

    const dupId = useStudioStore
      .getState()
      .projects.find((p) => p.id !== "demo-villa-lumina")!.id;
    await store.deleteProject(dupId);
    expect(useStudioStore.getState().projects.length).toBe(initialCount);

    store.setUiLanguage("id");
    expect(useStudioStore.getState().uiLanguage).toBe("id");
    store.setUiLanguage("en");
    expect(useStudioStore.getState().uiLanguage).toBe("en");
    expect(GEMINI_API_KEY_STORAGE_KEY).toBe("propreel.gemini_api_key");
  });

  it("parses WhatsApp listing text, strips internal notes, and surfaces conflict warnings", () => {
    const waBroadcast = `Rumah Tropis Modern Kemang
Lokasi: Kemang, Jakarta Selatan
Harga: Rp 4,5 Miliar
Harga brosur lama Rp 5,2 Miliar
LT 210 m2 / LB 280 m2
4 KT | 3 KM | Carport 2 Mobil
Sertifikat: SHM
Promo: Promo Menarik Akhir Tahun
Agent: Dimas Wijaya
WA: 0812-9988-7766

## Internal notes
Owner masih bisa nego ke 4,1 M kalau cash keras — jangan sebut di video!`;

    const warnings = useStudioStore.getState().parseWaListingText(waBroadcast);
    const spec = useStudioStore.getState().activeProject.propertySpec;

    expect(spec.title).toContain("Rumah Tropis Modern Kemang");
    expect(spec.location).toContain("Kemang");
    expect(spec.landAreaSqm).toBe(210);
    expect(spec.buildingAreaSqm).toBe(280);
    expect(spec.bedrooms).toBe(4);
    expect(spec.bathrooms).toBe(3);
    expect(spec.certificate).toBe("SHM");
    expect(spec.rawSourceText).not.toContain("nego ke 4,1 M");

    const codes = warnings.map((w) => w.code);
    expect(codes).toContain("PRICE_CONFLICT");
    expect(codes).toContain("VAGUE_PROMO");
  });

  it("supports Master-Detail scene selection syncing Cinema Stage playhead, scene CRUD, and A/B hooks", async () => {
    const store = useStudioStore.getState();
    const scenes = store.activeProject.scenes;
    const thirdScene = scenes[2];

    // Selecting scene seeks Cinema Stage playhead to a settled, non-zero offset inside the scene
    const firstScene = scenes[0];
    store.selectScene(firstScene.id, true);
    expect(useStudioStore.getState().selectedSceneId).toBe(firstScene.id);
    expect(useStudioStore.getState().currentTimeMs).toBeGreaterThan(0);
    expect(useStudioStore.getState().currentTimeMs).toBe(
      getSettledSceneTimeMs(useStudioStore.getState().activeProject, firstScene.id),
    );
    expect(useStudioStore.getState().auditionEndMs).toBeNull();

    store.selectScene(thirdScene.id, true);
    const thirdTiming = getSceneTiming(useStudioStore.getState().activeProject, thirdScene.id);
    expect(useStudioStore.getState().selectedSceneId).toBe(thirdScene.id);
    expect(useStudioStore.getState().currentTimeMs).toBe(
      thirdTiming.startMs + Math.min(900, Math.round(thirdTiming.durationMs * 0.5)),
    );
    expect(useStudioStore.getState().currentTimeMs).toBeGreaterThan(
      getSceneStartMs(useStudioStore.getState().activeProject, thirdScene.id),
    );

    const initialLen = scenes.length;
    store.addScene();
    expect(useStudioStore.getState().activeProject.scenes.length).toBe(initialLen + 1);

    const addedId = useStudioStore.getState().selectedSceneId!;
    const beforeBlock = useStudioStore
      .getState()
      .activeProject.scenes.find((s) => s.id === addedId)?.blockType;
    store.cycleSceneDesign(addedId);
    const afterBlock = useStudioStore
      .getState()
      .activeProject.scenes.find((s) => s.id === addedId)?.blockType;
    expect(afterBlock).not.toBe(beforeBlock);

    store.moveScene(addedId, "up");
    store.removeScene(addedId);
    expect(useStudioStore.getState().activeProject.scenes.length).toBe(initialLen);

    // Switch opening A/B/C hooks
    store.setActiveHookId("B");
    expect(useStudioStore.getState().activeProject.activeHookId).toBe("B");
    store.setActiveHookId("C");
    expect(useStudioStore.getState().activeProject.activeHookId).toBe("C");

    // Rotate angle via craftStoryboard
    const initialSeed = useStudioStore.getState().angleSeed;
    await store.craftStoryboard({ nextAngle: true });
    expect(useStudioStore.getState().angleSeed).toBe(initialSeed + 1);
  });

  it("preserves cached voice across Look, 8-role Colours, BGM, Brand Kit, Caption, Shot, and Headline edits (Selective Invalidation)", async () => {
    await useStudioStore.getState().generateVoiceover();
    const afterVoice = useStudioStore.getState().activeProject;
    expect(afterVoice.voiceResult).toBeDefined();
    expect(afterVoice.invalidationState.voiceStale).toBe(false);
    const cachedKey = afterVoice.voiceResult!.cacheKey;

    // 1. Change Look -> voice MUST stay valid & cached
    useStudioStore.getState().setLookId("clean-modern");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedKey);

    // 2. Edit 8-role Look colour palette -> voice MUST stay valid & cached
    useStudioStore.getState().updateLookPaletteColor("clean-modern", "accent", "#15803D");
    expect(useStudioStore.getState().lookStyles["clean-modern"].palette.accent).toBe("#15803D");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedKey);

    // 3. Change BGM Track & Volume -> voice MUST stay valid & cached
    useStudioStore.getState().setBgmTrackId("modern-upbeat-01");
    useStudioStore.getState().setBgmVolume(0.32);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedKey);

    // 4. Edit Brand Kit -> voice MUST stay valid & cached
    useStudioStore.getState().updateBrandKit({
      agencyName: "Horizon Architectural Realty",
      accentColor: "#D94E28",
    });
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedKey);

    // 5. Edit Caption Size & Pin Shot -> voice MUST stay valid & cached
    useStudioStore.getState().setCaptionSize("large");
    const firstShot = useStudioStore.getState().activeProject.shots[0];
    if (firstShot) {
      useStudioStore.getState().togglePinShot(firstShot.id);
    }
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedKey);

    // 6. Edit visual headline only -> voice MUST stay valid & cached
    const firstScene = useStudioStore.getState().activeProject.scenes[0];
    useStudioStore.getState().updateScene(firstScene.id, {
      headlineText: "Updated Visual Headline Only",
    });
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    // 7. Edit spoken voiceover script -> voice MUST now become stale
    useStudioStore.getState().updateScene(firstScene.id, {
      spokenText: "[warm] Naskah suara baru yang sengaja diubah untuk uji invalidasi.",
    });
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(true);
    expect(useStudioStore.getState().activeProject.scenes[0].normalizedSpokenText).toContain(
      "Naskah suara baru",
    );
  });

  it("supports interactive storyboard actions: reorderScenes, duplicateScene, assignAssetToScene, and auditionScene", async () => {
    const store = useStudioStore.getState();

    // Generate voice first to verify voice cache preservation & selective invalidation
    await store.generateVoiceover();
    const voiceCacheKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    expect(voiceCacheKey).toBeTruthy();

    // 1. assignAssetToScene pins chosen asset on target scene WITHOUT invalidating voice
    const projectBeforeAssign = useStudioStore.getState().activeProject;
    const secondScene = projectBeforeAssign.scenes[1];
    const currentSecondShot = projectBeforeAssign.shots.find((sh) => sh.sceneId === secondScene.id);
    const replacementAsset = projectBeforeAssign.assets.find(
      (a) => a.id !== currentSecondShot?.assetId,
    )!;

    store.assignAssetToScene(secondScene.id, replacementAsset.id);
    const afterAssign = useStudioStore.getState().activeProject;
    const updatedShot = afterAssign.shots.find((sh) => sh.sceneId === secondScene.id);
    expect(updatedShot?.assetId).toBe(replacementAsset.id);
    expect(updatedShot?.pinned).toBe(true);
    expect(afterAssign.invalidationState.voiceStale).toBe(false);
    expect(afterAssign.invalidationState.exportStale).toBe(true);
    expect(afterAssign.voiceResult?.cacheKey).toBe(voiceCacheKey);

    // 2. auditionScene selects scene, seeks to startMs, computes ~1.15s micro-preview end, and starts playback
    store.auditionScene(secondScene.id);
    const afterAudition = useStudioStore.getState();
    const secondSeg = getSceneTiming(afterAudition.activeProject, secondScene.id);
    expect(afterAudition.selectedSceneId).toBe(secondScene.id);
    expect(afterAudition.currentTimeMs).toBe(secondSeg.startMs);
    expect(afterAudition.auditionEndMs).toBe(
      secondSeg.startMs + Math.min(1150, Math.round(secondSeg.durationMs * 0.65)),
    );
    expect(afterAudition.isPlaying).toBe(true);

    store.clearAudition();
    expect(useStudioStore.getState().auditionEndMs).toBeNull();

    // 3. setLookId & cycleSceneDesign trigger immediate audition preview while preserving voice cache
    store.setLookId("flash-promo");
    expect(useStudioStore.getState().isPlaying).toBe(true);
    expect(useStudioStore.getState().auditionEndMs).not.toBeNull();
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.clearAudition();
    store.setIsPlaying(false);
    store.cycleSceneDesign(secondScene.id);
    expect(useStudioStore.getState().isPlaying).toBe(true);
    expect(useStudioStore.getState().auditionEndMs).not.toBeNull();
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    // 4. reorderScenes moves S3 to S1, re-indexes scenes, rebuilds contiguous timeline & keeps voice cache object
    const beforeReorderIds = useStudioStore.getState().activeProject.scenes.map((s) => s.id);
    const movedSceneId = beforeReorderIds[2];
    store.reorderScenes(2, 0);

    const afterReorder = useStudioStore.getState().activeProject;
    expect(afterReorder.scenes[0].id).toBe(movedSceneId);
    expect(afterReorder.scenes.map((s) => s.index)).toEqual(
      afterReorder.scenes.map((_, idx) => idx),
    );
    expect(afterReorder.shots[0].sceneId).toBe(movedSceneId);
    expect(afterReorder.shots[0].timelineStartMs).toBe(0);
    // Pinned asset on secondScene stays intact after reorder
    const pinnedAfterReorder = afterReorder.shots.find((sh) => sh.sceneId === secondScene.id);
    expect(pinnedAfterReorder?.assetId).toBe(replacementAsset.id);
    expect(pinnedAfterReorder?.pinned).toBe(true);
    // Voice cache object preserved while computeInvalidation flags staleness cleanly
    expect(afterReorder.voiceResult?.cacheKey).toBe(voiceCacheKey);

    // 5. duplicateScene inserts a clone right after target scene, copies shot assignment, and selects it
    const lenBeforeDup = afterReorder.scenes.length;
    const targetForDup = afterReorder.scenes[1];
    const targetShotAssetId = afterReorder.shots.find((sh) => sh.sceneId === targetForDup.id)?.assetId;

    store.duplicateScene(targetForDup.id);
    const afterDupState = useStudioStore.getState();
    const afterDup = afterDupState.activeProject;
    expect(afterDup.scenes.length).toBe(lenBeforeDup + 1);
    const clonedScene = afterDup.scenes[2];
    expect(clonedScene.id).not.toBe(targetForDup.id);
    expect(clonedScene.headlineText).toBe(targetForDup.headlineText);
    expect(afterDup.scenes.map((s) => s.index)).toEqual(
      afterDup.scenes.map((_, idx) => idx),
    );
    expect(afterDupState.selectedSceneId).toBe(clonedScene.id);
    expect(afterDupState.currentTimeMs).toBe(getSettledSceneTimeMs(afterDup, clonedScene.id));

    const clonedShot = afterDup.shots.find((sh) => sh.sceneId === clonedScene.id);
    expect(clonedShot?.assetId).toBe(targetShotAssetId);
  });

  it("hydrates Villa Lumina demo with balanced multi-shot pacing and contiguous, non-duplicate shots", () => {
    const state = useStudioStore.getState();
    const project = state.activeProject;

    expect(state.scenePacingMode).toBe("balanced");
    expect(state.selectedSceneId).toBe(project.scenes[0].id);
    expect(state.selectedShotId).toBe(
      project.shots.find((sh) => sh.sceneId === project.scenes[0].id)?.id,
    );

    // Preloaded Villa Lumina demo immediately has multi-shot cuts (e.g., 5-6 scenes -> 8+ shots)
    expect(project.shots.length).toBeGreaterThanOrEqual(8);

    // Every scene >= 3300ms has 2 visually distinct shots
    for (const scene of project.scenes) {
      const sceneShots = project.shots.filter((sh) => sh.sceneId === scene.id);
      const seg = getSceneTiming(project, scene.id);
      expect(sceneShots.length).toBeGreaterThanOrEqual(1);
      if (seg.durationMs >= 3300) {
        expect(sceneShots.length).toBe(2);
        expect(sceneShots[0].assetId).not.toBe(sceneShots[1].assetId);
      }
    }

    // Strictly contiguous timeline, >= 800ms per shot, and no adjacent duplicate assets across boundaries
    expect(project.shots[0].timelineStartMs).toBe(0);
    for (let i = 0; i < project.shots.length; i += 1) {
      const shot = project.shots[i];
      expect(shot.timelineEndMs - shot.timelineStartMs).toBeGreaterThanOrEqual(800);
      if (i > 0) {
        const prev = project.shots[i - 1];
        expect(shot.timelineStartMs).toBe(prev.timelineEndMs);
        expect(shot.assetId).not.toBe(prev.assetId);
      }
    }
  });

  it("switches pacing modes (calm, balanced, fast) while preserving pinned shots and contiguity", () => {
    const store = useStudioStore.getState();

    // Expand scene 1 to 5200ms so fast pacing produces 3 shots on that scene
    const firstSceneId = store.activeProject.scenes[0].id;
    store.resizeSceneDuration(firstSceneId, 5200);

    // Switch to fast pacing -> >= 4800ms gets 3 shots, >= 2600ms gets 2 shots
    store.setScenePacingMode("fast");
    const fastState = useStudioStore.getState();
    expect(fastState.scenePacingMode).toBe("fast");
    const fastFirstSceneShots = fastState.activeProject.shots.filter(
      (sh) => sh.sceneId === firstSceneId,
    );
    expect(fastFirstSceneShots.length).toBe(3);
    expect(new Set(fastFirstSceneShots.map((s) => s.assetId)).size).toBe(3);

    // Pin two shots in scene 1, then switch to calm -> pinned shots are preserved, unpinned scenes collapse to 1
    store.togglePinShot(fastFirstSceneShots[0].id);
    store.togglePinShot(fastFirstSceneShots[1].id);
    store.setScenePacingMode("calm");

    const calmState = useStudioStore.getState();
    expect(calmState.scenePacingMode).toBe("calm");
    const calmFirstShots = calmState.activeProject.shots.filter(
      (sh) => sh.sceneId === firstSceneId,
    );
    expect(calmFirstShots.length).toBe(2);
    expect(calmFirstShots.every((sh) => sh.pinned)).toBe(true);

    // Unpinned scenes collapse to 1 shot per scene
    for (const scene of calmState.activeProject.scenes.slice(1)) {
      const sShots = calmState.activeProject.shots.filter((sh) => sh.sceneId === scene.id);
      expect(sShots.length).toBe(1);
    }

    // Contiguity & >= 800ms holds across the entire timeline
    const allShots = calmState.activeProject.shots;
    expect(allShots[0].timelineStartMs).toBe(0);
    for (let i = 0; i < allShots.length; i += 1) {
      expect(allShots[i].timelineEndMs - allShots[i].timelineStartMs).toBeGreaterThanOrEqual(800);
      if (i > 0) {
        expect(allShots[i].timelineStartMs).toBe(allShots[i - 1].timelineEndMs);
      }
    }

    // Switching back to balanced restores 2 shots on unpinned >= 3300ms scenes
    store.setScenePacingMode("balanced");
    const balancedState = useStudioStore.getState();
    expect(balancedState.scenePacingMode).toBe("balanced");
    const secondScene = balancedState.activeProject.scenes[1];
    const secondSeg = getSceneTiming(balancedState.activeProject, secondScene.id);
    const secondShots = balancedState.activeProject.shots.filter(
      (sh) => sh.sceneId === secondScene.id,
    );
    if (secondSeg.durationMs >= 3300) {
      expect(secondShots.length).toBe(2);
    }
  });

  it("supports selectShot syncing selectedSceneId and audition window, plus selectScene/auditionScene sync", () => {
    const store = useStudioStore.getState();
    const project = store.activeProject;
    const secondScene = project.scenes[1];
    const secondSceneShots = project.shots.filter((sh) => sh.sceneId === secondScene.id);
    const targetShot = secondSceneShots[secondSceneShots.length - 1];

    // selectShot with default audition=true
    store.selectShot(targetShot.id);
    const afterAuditionShot = useStudioStore.getState();
    expect(afterAuditionShot.selectedShotId).toBe(targetShot.id);
    expect(afterAuditionShot.selectedSceneId).toBe(secondScene.id);
    expect(afterAuditionShot.currentTimeMs).toBe(targetShot.timelineStartMs);
    expect(afterAuditionShot.auditionEndMs).toBe(
      Math.min(targetShot.timelineEndMs, targetShot.timelineStartMs + 1100),
    );
    expect(afterAuditionShot.isPlaying).toBe(true);

    // selectShot with audition=false does not force playback
    store.setIsPlaying(false);
    const firstShot = project.shots[0];
    store.selectShot(firstShot.id, false);
    const afterQuietSelect = useStudioStore.getState();
    expect(afterQuietSelect.selectedShotId).toBe(firstShot.id);
    expect(afterQuietSelect.selectedSceneId).toBe(firstShot.sceneId);
    expect(afterQuietSelect.isPlaying).toBe(false);

    // selectScene & auditionScene sync selectedShotId to the scene's first shot
    store.selectScene(secondScene.id, true);
    expect(useStudioStore.getState().selectedShotId).toBe(secondSceneShots[0].id);

    const thirdScene = project.scenes[2];
    const thirdFirstShot = project.shots.find((sh) => sh.sceneId === thirdScene.id)!;
    store.auditionScene(thirdScene.id);
    expect(useStudioStore.getState().selectedSceneId).toBe(thirdScene.id);
    expect(useStudioStore.getState().selectedShotId).toBe(thirdFirstShot.id);
  });

  it("supports addShotToScene (default & custom splitRatio), >= 800ms clamping, distinct assets, and single-asset punch-in fallback", () => {
    const store = useStudioStore.getState();

    // Start in calm mode so scene 0 has a single 4000ms shot
    store.setScenePacingMode("calm");
    const sceneId = useStudioStore.getState().activeProject.scenes[0].id;
    store.resizeSceneDuration(sceneId, 4000);

    // 1. Custom splitRatio (phrase-cut split at 35% -> 1400ms)
    store.addShotToScene(sceneId, 0.35);
    const afterPhraseSplit = useStudioStore.getState();
    const twoShots = afterPhraseSplit.activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(twoShots.length).toBe(2);
    expect(twoShots[0].timelineStartMs).toBe(0);
    expect(twoShots[0].timelineEndMs).toBe(1400);
    expect(twoShots[1].timelineStartMs).toBe(1400);
    expect(twoShots[1].timelineEndMs).toBe(4000);
    expect(twoShots[1].assetId).not.toBe(twoShots[0].assetId);
    expect(twoShots[1].pinned).toBe(true);
    expect(afterPhraseSplit.selectedShotId).toBe(twoShots[1].id);

    // 2. Extreme splitRatio near boundary clamps so every shot stays >= 800ms
    store.addShotToScene(sceneId, 0.95);
    const afterExtremeSplit = useStudioStore.getState();
    const threeShots = afterExtremeSplit.activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(threeShots.length).toBe(3);
    for (const sh of threeShots) {
      expect(sh.timelineEndMs - sh.timelineStartMs).toBeGreaterThanOrEqual(800);
    }
    expect(threeShots[0].timelineStartMs).toBe(0);
    expect(threeShots[1].timelineStartMs).toBe(threeShots[0].timelineEndMs);
    expect(threeShots[2].timelineStartMs).toBe(threeShots[1].timelineEndMs);
    expect(threeShots[2].timelineEndMs).toBe(4000);

    // 3. Default split adds 4th shot (capped at 4 shots max)
    store.addShotToScene(sceneId);
    const fourShots = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(fourShots.length).toBe(4);
    for (const sh of fourShots) {
      expect(sh.timelineEndMs - sh.timelineStartMs).toBeGreaterThanOrEqual(800);
    }
    // Attempting a 5th shot is ignored (max 4 shots per scene)
    store.addShotToScene(sceneId);
    expect(
      useStudioStore.getState().activeProject.shots.filter((sh) => sh.sceneId === sceneId).length,
    ).toBe(4);

    // 4. Single-asset fallback applies punchIn: 1.14 and alternate kenBurns
    const assetsToRemove = useStudioStore.getState().activeProject.assets.slice(1);
    for (const asset of assetsToRemove) {
      store.removeAsset(asset.id);
    }
    const singleAssetSceneId = useStudioStore.getState().activeProject.scenes[0].id;
    store.resizeSceneDuration(singleAssetSceneId, 3200);
    store.resetSceneShotsToAuto(singleAssetSceneId);
    const beforeFallback = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === singleAssetSceneId);
    expect(beforeFallback.length).toBe(1);

    store.addShotToScene(singleAssetSceneId);
    const afterFallback = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === singleAssetSceneId);
    expect(afterFallback.length).toBe(2);
    expect(afterFallback[1].assetId).toBe(afterFallback[0].assetId);
    expect(afterFallback[1].punchIn).toBe(1.14);
    expect(afterFallback[1].kenBurns).not.toBe(afterFallback[0].kenBurns);
  });

  it("supports removeShotFromScene, reorderShotsInScene, adjustCutBetweenShots, and resetSceneShotsToAuto", () => {
    const store = useStudioStore.getState();
    const sceneId = store.activeProject.scenes[0].id;
    const otherSceneId = store.activeProject.scenes[1].id;

    // Give scene 0 three shots spanning 4500ms
    store.resizeSceneDuration(sceneId, 4500);
    store.setScenePacingMode("calm");
    store.addShotToScene(sceneId, 0.34);
    store.addShotToScene(sceneId, 0.68);

    const initialThree = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(initialThree.length).toBe(3);
    const sceneTotal =
      initialThree[initialThree.length - 1].timelineEndMs - initialThree[0].timelineStartMs;
    expect(sceneTotal).toBe(4500);

    // 1. reorderShotsInScene moves shot 0 to index 2 while keeping total duration & contiguity
    const movedId = initialThree[0].id;
    store.reorderShotsInScene(sceneId, 0, 2);
    const afterReorder = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(afterReorder[2].id).toBe(movedId);
    expect(afterReorder[0].timelineStartMs).toBe(0);
    expect(afterReorder[1].timelineStartMs).toBe(afterReorder[0].timelineEndMs);
    expect(afterReorder[2].timelineStartMs).toBe(afterReorder[1].timelineEndMs);
    expect(afterReorder[2].timelineEndMs).toBe(4500);

    // 2. adjustCutBetweenShots moves cut boundary and enforces >= 800ms on both sides
    const leftShot = afterReorder[0];
    const rightShot = afterReorder[1];
    store.adjustCutBetweenShots(leftShot.id, rightShot.id, leftShot.timelineStartMs + 100);
    const afterClampLeft = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(afterClampLeft[0].timelineEndMs - afterClampLeft[0].timelineStartMs).toBe(800);
    expect(afterClampLeft[1].timelineStartMs).toBe(afterClampLeft[0].timelineEndMs);

    store.adjustCutBetweenShots(leftShot.id, rightShot.id, rightShot.timelineEndMs - 100);
    const afterClampRight = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(afterClampRight[1].timelineEndMs - afterClampRight[1].timelineStartMs).toBe(800);
    expect(afterClampRight[0].timelineEndMs).toBe(afterClampRight[1].timelineStartMs);
    expect(afterClampRight[0].sourceEndMs - afterClampRight[0].sourceStartMs).toBe(
      afterClampRight[0].timelineEndMs - afterClampRight[0].timelineStartMs,
    );

    // 3. removeShotFromScene merges time seamlessly into neighbor and selects neighbor
    const removedMiddle = afterClampRight[1];
    store.selectShot(removedMiddle.id, false);
    store.removeShotFromScene(removedMiddle.id);
    const afterRemoveMiddle = useStudioStore.getState();
    const twoLeft = afterRemoveMiddle.activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(twoLeft.length).toBe(2);
    expect(afterRemoveMiddle.selectedShotId).toBe(twoLeft[0].id);
    expect(twoLeft[0].timelineStartMs).toBe(0);
    expect(twoLeft[0].timelineEndMs).toBe(twoLeft[1].timelineStartMs);
    expect(twoLeft[1].timelineEndMs).toBe(4500);

    // Removing the first shot merges into next sibling
    store.removeShotFromScene(twoLeft[0].id);
    const afterRemoveFirst = useStudioStore.getState();
    const oneLeft = afterRemoveFirst.activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(oneLeft.length).toBe(1);
    expect(afterRemoveFirst.selectedShotId).toBe(oneLeft[0].id);
    expect(oneLeft[0].timelineStartMs).toBe(0);
    expect(oneLeft[0].timelineEndMs).toBe(4500);

    // Never deletes the last remaining shot in a scene
    store.removeShotFromScene(oneLeft[0].id);
    expect(
      useStudioStore.getState().activeProject.shots.filter((sh) => sh.sceneId === sceneId).length,
    ).toBe(1);

    // 4. resetSceneShotsToAuto unpins and restores auto-pacing ONLY for the target scene
    store.setScenePacingMode("balanced");
    const otherShotsBefore = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === otherSceneId);
    store.togglePinShot(otherShotsBefore[0].id);
    const pinnedOtherId = otherShotsBefore[0].id;

    store.selectScene(sceneId, false);
    store.resetSceneShotsToAuto(sceneId);
    const afterReset = useStudioStore.getState();
    const resetSceneShots = afterReset.activeProject.shots.filter((sh) => sh.sceneId === sceneId);
    expect(resetSceneShots.length).toBe(2);
    expect(resetSceneShots.every((sh) => !sh.pinned)).toBe(true);
    expect(afterReset.selectedShotId).toBe(resetSceneShots[0].id);

    // Other scene's pinned shot was NOT touched
    const otherPinnedAfter = afterReset.activeProject.shots.find((sh) => sh.id === pinnedOtherId);
    expect(otherPinnedAfter?.pinned).toBe(true);
  });

  it("preserves multi-shot contiguity on reorderScenes & resizeSceneDuration and never invalidates voice across shot mutations", async () => {
    const store = useStudioStore.getState();
    await store.generateVoiceover();
    const cachedKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    const scenesAfterVoice = useStudioStore.getState().activeProject.scenes;
    const targetScene =
      scenesAfterVoice.find(
        (sc) =>
          useStudioStore
            .getState()
            .activeProject.shots.filter((sh) => sh.sceneId === sc.id).length >= 2,
      ) ?? scenesAfterVoice[1];
    const targetSceneId = targetScene.id;

    // Perform every shot & pacing mutation -> voiceStale MUST remain false throughout
    store.setScenePacingMode("fast");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.setScenePacingMode("balanced");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    const targetShots = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === targetSceneId);
    expect(targetShots.length).toBeGreaterThanOrEqual(2);

    store.selectShot(targetShots[1].id);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    const altAsset = useStudioStore
      .getState()
      .activeProject.assets.find((a) => a.id !== targetShots[1].assetId)!;
    store.swapShotAsset(targetShots[1].id, altAsset.id);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.updateShot(targetShots[1].id, { punchIn: 1.08 });
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.togglePinShot(targetShots[0].id);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.adjustCutBetweenShots(
      targetShots[0].id,
      targetShots[1].id,
      targetShots[0].timelineStartMs + 1200,
    );
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.reorderShotsInScene(targetSceneId, 0, 1);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.resizeSceneDuration(targetSceneId, 4800);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.addShotToScene(targetSceneId, 0.5);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    const targetAfterAdd = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.sceneId === targetSceneId);
    expect(targetAfterAdd.length).toBe(3);

    // resizeSceneDuration down to 2000ms on 3-shot scene clamps to 2400ms (3 * 800ms) and stays contiguous
    store.resizeSceneDuration(targetSceneId, 2000);
    const afterTightResize = useStudioStore.getState().activeProject;
    expect(afterTightResize.invalidationState.voiceStale).toBe(false);
    const targetAfterResize = afterTightResize.shots.filter(
      (sh) => sh.sceneId === targetSceneId,
    );
    expect(targetAfterResize.length).toBe(3);
    for (const sh of targetAfterResize) {
      expect(sh.timelineEndMs - sh.timelineStartMs).toBeGreaterThanOrEqual(800);
    }

    store.removeShotFromScene(targetAfterResize[2].id);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.resetSceneShotsToAuto(targetSceneId);
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedKey);

    // Verify reorderScenes moves ALL shots of each multi-shot scene together in order & keeps contiguity
    const beforeReorder = useStudioStore.getState().activeProject;
    const multiShotIdx = beforeReorder.scenes.findIndex(
      (sc, idx) =>
        idx > 0 && beforeReorder.shots.filter((sh) => sh.sceneId === sc.id).length >= 2,
    );
    expect(multiShotIdx).toBeGreaterThan(0);
    const movedSceneId = beforeReorder.scenes[multiShotIdx].id;
    const movedShotsBefore = beforeReorder.shots.filter((sh) => sh.sceneId === movedSceneId);
    expect(movedShotsBefore.length).toBeGreaterThanOrEqual(2);
    const totalShotsBefore = beforeReorder.shots.length;

    store.reorderScenes(multiShotIdx, 0);
    const afterReorder = useStudioStore.getState().activeProject;
    expect(afterReorder.shots.length).toBe(totalShotsBefore);
    expect(afterReorder.scenes[0].id).toBe(movedSceneId);

    // All shots belonging to movedSceneId are now first on the timeline in exact order
    const leadingShots = afterReorder.shots.slice(0, movedShotsBefore.length);
    expect(leadingShots.map((sh) => sh.id)).toEqual(movedShotsBefore.map((sh) => sh.id));
    expect(leadingShots[0].timelineStartMs).toBe(0);

    for (let i = 0; i < afterReorder.shots.length; i += 1) {
      expect(
        afterReorder.shots[i].timelineEndMs - afterReorder.shots[i].timelineStartMs,
      ).toBeGreaterThanOrEqual(800);
      if (i > 0) {
        expect(afterReorder.shots[i].timelineStartMs).toBe(afterReorder.shots[i - 1].timelineEndMs);
      }
    }
  });

  it("supports setSoundFxPreset, uploadCustomBgm with auto-BPM detection, and clearCustomBgm without invalidating voice", async () => {
    const store = useStudioStore.getState();

    // Synthesize voice first so we can verify selective invalidation (voiceStale stays false)
    await store.generateVoiceover();
    const cachedVoiceKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    // 1. Toggle Sound FX preset across off -> crisp -> subtle
    store.setSoundFxPreset("off");
    expect(useStudioStore.getState().activeProject.soundFxPreset).toBe("off");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.setSoundFxPreset("crisp");
    expect(useStudioStore.getState().activeProject.soundFxPreset).toBe("crisp");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.setSoundFxPreset("subtle");
    expect(useStudioStore.getState().activeProject.soundFxPreset).toBe("subtle");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    // 2. Synthesize a 4-second 120 BPM kick-pulse WAV Blob and upload as custom BGM
    const sampleRateHz = 16_000;
    const durationSec = 4;
    const totalSamples = sampleRateHz * durationSec;
    const pcm = new Int16Array(totalSamples);
    const beatIntervalSamples = Math.round(sampleRateHz * 0.5); // 120 BPM = 0.5s/beat
    for (let beatStart = 0; beatStart < totalSamples; beatStart += beatIntervalSamples) {
      const pulseLen = Math.min(Math.round(sampleRateHz * 0.12), totalSamples - beatStart);
      for (let j = 0; j < pulseLen; j += 1) {
        const t = j / sampleRateHz;
        const env = Math.exp(-t * 28);
        const freq = 110 - 50 * (j / pulseLen);
        pcm[beatStart + j] = Math.round(Math.sin(2 * Math.PI * freq * t) * env * 28000);
      }
    }
    const wavBytes = encodePcm16Wav(pcm, sampleRateHz, 1);
    const wavBlob = new Blob([wavBytes.slice().buffer], { type: "audio/wav" });

    await store.uploadCustomBgm(wavBlob, "Sunset_Groove_120.wav");
    const afterUpload = useStudioStore.getState().activeProject;

    expect(afterUpload.customBgmTrack).toBeDefined();
    expect(afterUpload.customBgmTrack?.title).toBe("Sunset Groove 120");
    expect(afterUpload.customBgmTrack?.license).toBe("user-upload");
    expect(afterUpload.customBgmTrack?.bpm).toBeGreaterThanOrEqual(74);
    expect(afterUpload.customBgmTrack?.bpm).toBeLessThanOrEqual(148);
    expect(afterUpload.customBgmTrack?.beatTimestampsMs.length).toBeGreaterThan(0);
    expect(afterUpload.bgmTrackId).toBe(afterUpload.customBgmTrack?.id);
    expect(afterUpload.invalidationState.voiceStale).toBe(false);
    expect(afterUpload.voiceResult?.cacheKey).toBe(cachedVoiceKey);

    // 3. clearCustomBgm restores default luxury-calm-01 track and preserves voice cache
    store.clearCustomBgm();
    const afterClear = useStudioStore.getState().activeProject;
    expect(afterClear.customBgmTrack).toBeUndefined();
    expect(afterClear.bgmTrackId).toBe("luxury-calm-01");
    expect(afterClear.invalidationState.voiceStale).toBe(false);
    expect(afterClear.voiceResult?.cacheKey).toBe(cachedVoiceKey);
  });

  it("updates BrandKit logoDataUrl, agentPhotoDataUrl, surfaceStyle, and resetLookPalette accentColor without invalidating voice", async () => {
    const store = useStudioStore.getState();

    await store.generateVoiceover();
    const cachedVoiceKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    const activeLookId = useStudioStore.getState().activeProject.lookId;
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    const mockLogoDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";
    const mockAgentPhotoDataUrl = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAv";

    store.updateBrandKit({
      logoDataUrl: mockLogoDataUrl,
      agentPhotoDataUrl: mockAgentPhotoDataUrl,
      surfaceStyle: "editorial-warm",
    });

    const afterBrandUpdate = useStudioStore.getState().activeProject;
    expect(afterBrandUpdate.brandKit.logoDataUrl).toBe(mockLogoDataUrl);
    expect(afterBrandUpdate.brandKit.agentPhotoDataUrl).toBe(mockAgentPhotoDataUrl);
    expect(afterBrandUpdate.brandKit.surfaceStyle).toBe("editorial-warm");
    expect(afterBrandUpdate.invalidationState.voiceStale).toBe(false);
    expect(afterBrandUpdate.voiceResult?.cacheKey).toBe(cachedVoiceKey);

    store.updateBrandKit({ surfaceStyle: "glass-light" });
    expect(useStudioStore.getState().activeProject.brandKit.surfaceStyle).toBe("glass-light");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    // Customize accent color then reset via resetLookPalette -> resets brandKit.accentColor cleanly
    store.updateLookPaletteColor(activeLookId, "accent", "#2563EB");
    expect(useStudioStore.getState().activeProject.brandKit.accentColor).toBe("#2563EB");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.resetLookPalette(activeLookId);
    const afterReset = useStudioStore.getState();
    const defaultAccent = DEFAULT_LOOK_STYLES[activeLookId].palette.accent;
    expect(afterReset.lookStyles[activeLookId].palette.accent).toBe(defaultAccent);
    expect(afterReset.activeProject.brandKit.accentColor).toBe(defaultAccent);
    expect(afterReset.activeProject.invalidationState.voiceStale).toBe(false);
    expect(afterReset.activeProject.voiceResult?.cacheKey).toBe(cachedVoiceKey);
  });

  it("updates propertySpec.accessPoints and scene specPairs cleanly without invalidating voice", async () => {
    const store = useStudioStore.getState();

    await store.generateVoiceover();
    const cachedVoiceKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    const nextAccessPoints = [
      { label: "Tol JORR", minutes: 5, distanceKm: 2.4 },
      { label: "MRT Cipete Raya", minutes: 8, distanceKm: 3.1 },
    ];
    store.updatePropertySpec({ accessPoints: nextAccessPoints });

    const afterAccess = useStudioStore.getState().activeProject;
    expect(afterAccess.propertySpec.accessPoints).toEqual(nextAccessPoints);
    expect(afterAccess.invalidationState.voiceStale).toBe(false);
    expect(afterAccess.voiceResult?.cacheKey).toBe(cachedVoiceKey);

    const targetScene = afterAccess.scenes[0];
    const nextSpecPairs = [
      { label: "LT / LB", value: "240 / 320 m²" },
      { label: "Legalitas", value: "SHM + IMB" },
    ];
    store.updateScene(targetScene.id, { specPairs: nextSpecPairs });

    const afterSpecs = useStudioStore.getState().activeProject;
    const updatedScene = afterSpecs.scenes.find((s) => s.id === targetScene.id);
    expect(updatedScene?.specPairs).toEqual(nextSpecPairs);
    expect(afterSpecs.invalidationState.voiceStale).toBe(false);
    expect(afterSpecs.invalidationState.exportStale).toBe(true);
    expect(afterSpecs.voiceResult?.cacheKey).toBe(cachedVoiceKey);
  });

  it("switchStudioLanguage immediately translates both UI and unedited demo scenes (EN <-> ID) while preserving user-edited scenes", () => {
    const store = useStudioStore.getState();

    // Starts in id-ID demo project
    expect(useStudioStore.getState().activeProject.locale).toBe("id-ID");

    // 1. Switch to EN -> UI + unedited scenes + propertySpec immediately regenerate in English
    store.switchStudioLanguage("en");
    const enState = useStudioStore.getState();
    expect(enState.uiLanguage).toBe("en");
    expect(enState.activeProject.locale).toBe("en-US");
    expect(enState.activeProject.propertySpec.priceDisplay).toBe("$445,000");

    const enHeadlines = enState.activeProject.scenes.map((s) => s.headlineText ?? "");
    expect(enHeadlines).toContain("$445,000");
    expect(enHeadlines).toContain("Book a Private Showing");
    expect(enState.activeProject.brandKit.agentRole).toBe("Senior Property Advisor");

    // 2. Switch back to ID -> UI + unedited scenes + propertySpec immediately regenerate in Bahasa Indonesia
    store.switchStudioLanguage("id");
    const idState = useStudioStore.getState();
    expect(idState.uiLanguage).toBe("id");
    expect(idState.activeProject.locale).toBe("id-ID");
    expect(idState.activeProject.propertySpec.priceDisplay).toBe("Rp 6,8 M");

    const idHeadlines = idState.activeProject.scenes.map((s) => s.headlineText ?? "");
    expect(idHeadlines).toContain("Rp 6,8 M");
    expect(idHeadlines).toContain("Jadwalkan Private Viewing");
    expect(idState.activeProject.brandKit.agentRole).toBe("Konsultan Properti Senior");

    // 3. Manually edit a scene -> switching language preserves user-edited scenes
    const firstSceneId = idState.activeProject.scenes[0].id;
    store.updateScene(firstSceneId, { headlineText: "Custom Handcrafted Headline" });
    expect(useStudioStore.getState().activeProject.scenes[0].provenance).toBe("user-edited");

    store.switchStudioLanguage("en");
    const preservedState = useStudioStore.getState();
    expect(preservedState.uiLanguage).toBe("en");
    expect(preservedState.activeProject.locale).toBe("en-US");
    expect(preservedState.activeProject.scenes[0].headlineText).toBe("Custom Handcrafted Headline");
  });

  it("persists BYOK provider settings, preserves voice across setColorGrade/updateShotFitMode, auto-fits floorplan shots, and emits Cover-Poster.jpg on export", async () => {
    const store = useStudioStore.getState();

    // 1. BYOK provider config persistence
    store.saveProviderKey("openai", "sk-test-openai-1234567890");
    store.saveProviderKey("elevenlabs", "el-test-key-abcdef1234");
    store.updateByok({
      activeCreativeProvider: "openai",
      activeVoiceProvider: "elevenlabs",
      openaiCreativeModel: "gpt-4.1",
      elevenlabsModel: "eleven_multilingual_v2",
      enableWhisperAlignment: true,
    });

    const afterByok = useStudioStore.getState();
    expect(afterByok.apiKeyConfigured).toBe(true);
    expect(afterByok.byok.openaiApiKey).toBe("sk-test-openai-1234567890");
    expect(afterByok.byok.elevenlabsApiKey).toBe("el-test-key-abcdef1234");
    expect(afterByok.byok.activeCreativeProvider).toBe("openai");
    expect(afterByok.byok.activeVoiceProvider).toBe("elevenlabs");

    // Verify persisted in storage via loadByokSettings()
    expect(BYOK_SETTINGS_STORAGE_KEY).toBe("propreel.byok_settings_v1");
    const reloaded = loadByokSettings();
    expect(reloaded.openaiApiKey).toBe("sk-test-openai-1234567890");
    expect(reloaded.elevenlabsApiKey).toBe("el-test-key-abcdef1234");
    expect(reloaded.activeCreativeProvider).toBe("openai");
    expect(reloaded.activeVoiceProvider).toBe("elevenlabs");

    // Clear test provider keys so demo voice synthesis runs offline cleanly
    store.clearProviderKey("openai");
    store.clearProviderKey("elevenlabs");
    expect(useStudioStore.getState().apiKeyConfigured).toBe(false);
    expect(useStudioStore.getState().byok.activeCreativeProvider).toBe("offline");
    expect(useStudioStore.getState().byok.activeVoiceProvider).toBe("demo");

    // 2. Generate voiceover, then verify setColorGrade & updateShotFitMode keep voiceStale === false
    await store.generateVoiceover();
    const cachedVoiceKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.setColorGrade("golden-hour");
    expect(useStudioStore.getState().activeProject.colorGrade).toBe("golden-hour");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedVoiceKey);

    const firstShot = useStudioStore.getState().activeProject.shots[0];
    store.updateShotFitMode(firstShot.id, "frosted-contain");
    expect(
      useStudioStore.getState().activeProject.shots.find((sh) => sh.id === firstShot.id)?.fitMode,
    ).toBe("frosted-contain");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.updateShotFitMode(firstShot.id, "cover");
    expect(
      useStudioStore.getState().activeProject.shots.find((sh) => sh.id === firstShot.id)?.fitMode,
    ).toBe("cover");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    // 3. Tagging an asset as "floorplan" automatically sets fitMode: "frosted-contain" on shots referencing it
    const targetAssetId = firstShot.assetId;
    store.updateAssetCategory(targetAssetId, "floorplan");
    const shotsUsingFloorplan = useStudioStore
      .getState()
      .activeProject.shots.filter((sh) => sh.assetId === targetAssetId);
    expect(shotsUsingFloorplan.length).toBeGreaterThan(0);
    for (const sh of shotsUsingFloorplan) {
      expect(sh.fitMode).toBe("frosted-contain");
    }

    // 4. startExport with includeCoverPoster: true emits Cover-Poster.jpg
    await store.startExport({
      includeMaster: true,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: true,
      includeCoverPoster: true,
    });

    const exported = useStudioStore.getState();
    expect(exported.exportProgress?.stage).toBe("completed");
    expect(exported.lastExportSummary?.verified).toBe(true);
    expect(exported.lastExportSummary?.coverPosterJpgPath).toBe("Cover-Poster.jpg");
    expect(exported.lastExportBundle?.coverPosterJpg?.fileName).toBe("Cover-Poster.jpg");
    expect(exported.lastExportBundle?.files.map((f) => f.fileName)).toEqual([
      "Master-Ad.mp4",
      "Caption-Sosmed.txt",
      "Cover-Poster.jpg",
    ]);
  });

  it("auto-migrates legacy v1 BYOK defaults to 2026 v2 models, preserves explicit v2 values, and persists new model fields", () => {
    // 1. Seed a legacy v1 payload (no byokCatalogVersion) into storage
    storageSet(
      BYOK_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeCreativeProvider: "openai",
        activeVoiceProvider: "elevenlabs",
        openaiApiKey: "sk-legacy-1234",
        elevenlabsApiKey: "el-legacy-5678",
        openaiCreativeModel: "gpt-4.1",
        anthropicCreativeModel: "claude-sonnet-4-5",
        openrouterBaseUrl: "https://openrouter.ai/api/v1",
        openrouterModel: "anthropic/claude-sonnet-4.5",
        elevenlabsModel: "eleven_multilingual_v2",
      }),
    );

    const migrated = loadByokSettings();
    expect(migrated.byokCatalogVersion).toBe(BYOK_CATALOG_VERSION);
    expect(migrated.openaiCreativeModel).toBe("gpt-6.2-sol");
    expect(migrated.anthropicCreativeModel).toBe("claude-sonnet-5-5");
    expect(migrated.openrouterModel).toBe("anthropic/claude-sonnet-5.5");
    expect(migrated.elevenlabsModel).toBe("eleven_v4");
    expect(migrated.geminiCreativeModel).toBe("gemini-4-hydrogen");
    expect(migrated.geminiTtsModel).toBe("gemini-3.8-flash-tts");
    expect(migrated.openaiTranscribeModel).toBe("gpt-transcribe");

    // Also verify Groq / Ollama / Claude Haiku / GPT-4o legacy v1 strings migrate
    storageSet(
      BYOK_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        byokCatalogVersion: 1,
        openaiCreativeModel: "gpt-4o-mini",
        anthropicCreativeModel: "claude-haiku-4-5",
        openrouterModel: "llama-3.3-70b-versatile",
      }),
    );
    const migratedGroq = loadByokSettings();
    expect(migratedGroq.openaiCreativeModel).toBe("gpt-6.2-sol");
    expect(migratedGroq.anthropicCreativeModel).toBe("claude-haiku-5-5");
    expect(migratedGroq.openrouterModel).toBe("openai/gpt-oss-120b");

    storageSet(
      BYOK_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        byokCatalogVersion: 1,
        openrouterBaseUrl: "http://localhost:11434/v1",
        openrouterModel: "qwen2.5:14b",
      }),
    );
    expect(loadByokSettings().openrouterModel).toBe("qwen3:14b");

    // 2. Upgrading v2 -> v3 migrates retiring Gemini preview TTS/creative models while preserving explicit v2 non-Gemini picks
    storageSet(
      BYOK_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        byokCatalogVersion: 2,
        geminiCreativeModel: "gemini-2.5-flash",
        geminiTtsModel: "gemini-2.5-flash-preview-tts",
        openaiTranscribeModel: "whisper-1",
        elevenlabsModel: "eleven_multilingual_v2",
        openaiCreativeModel: "gpt-6.2-astra",
      }),
    );
    const migratedV2ToV3 = loadByokSettings();
    expect(migratedV2ToV3.byokCatalogVersion).toBe(BYOK_CATALOG_VERSION);
    expect(BYOK_CATALOG_VERSION).toBe(3);
    expect(migratedV2ToV3.geminiCreativeModel).toBe("gemini-4-hydrogen");
    expect(migratedV2ToV3.geminiTtsModel).toBe("gemini-3.8-flash-tts");
    expect(migratedV2ToV3.elevenlabsModel).toBe("eleven_multilingual_v2");
    expect(migratedV2ToV3.openaiCreativeModel).toBe("gpt-6.2-astra");
    expect(migratedV2ToV3.openaiTranscribeModel).toBe("whisper-1");

    storageSet(
      BYOK_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        byokCatalogVersion: 2,
        geminiTtsModel: "gemini-2.5-pro-preview-tts",
      }),
    );
    expect(loadByokSettings().geminiTtsModel).toBe("gemini-3.8-flash-tts");

    // 3. When byokCatalogVersion >= 3, explicit model selections (including custom Gemini names) are preserved verbatim
    const savedV3 = saveByokSettings({
      ...createDefaultByokSettings(),
      byokCatalogVersion: BYOK_CATALOG_VERSION,
      geminiCreativeModel: "gemini-4-neon",
      geminiTtsModel: "gemini-3.8-flash-lite-tts",
      openaiTranscribeModel: "whisper-1",
      elevenlabsModel: "eleven_multilingual_v2",
      openaiCreativeModel: "gpt-6.2-astra",
    });
    expect(savedV3.byokCatalogVersion).toBe(BYOK_CATALOG_VERSION);

    const reloadedV3 = loadByokSettings();
    expect(reloadedV3.geminiCreativeModel).toBe("gemini-4-neon");
    expect(reloadedV3.geminiTtsModel).toBe("gemini-3.8-flash-lite-tts");
    expect(reloadedV3.openaiTranscribeModel).toBe("whisper-1");
    expect(reloadedV3.elevenlabsModel).toBe("eleven_multilingual_v2");
    expect(reloadedV3.openaiCreativeModel).toBe("gpt-6.2-astra");
  });

  it("computes accurate project cost & credit estimates across offline, Gemini, ElevenLabs, OpenAI, and local Ollama", () => {
    const project = useStudioStore.getState().activeProject;

    // 1. Offline Creative + Demo Voice + no keys -> $0 total
    const offlineByok = createDefaultByokSettings();
    const offlineEst = computeProjectCostEstimate(project, offlineByok);
    expect(offlineEst.creative.isOffline).toBe(true);
    expect(offlineEst.voice.isOffline).toBe(true);
    expect(offlineEst.vision.provider).toBeNull();
    expect(offlineEst.totals.reelUsd).toBe(0);
    expect(offlineEst.totals.reelIdr).toBe(0);
    expect(offlineEst.totals.elevenLabsCredits).toBe(0);

    // 2. Gemini 4 Hydrogen + Gemini 3.8 Flash TTS -> freeTierEligible & vision resolved
    const geminiEst = computeProjectCostEstimate(project, {
      ...offlineByok,
      geminiApiKey: "AIza-test-key",
      activeCreativeProvider: "gemini",
      activeVoiceProvider: "gemini",
      geminiCreativeModel: "gemini-4-hydrogen",
      geminiTtsModel: "gemini-3.8-flash-tts",
    });
    expect(geminiEst.vision.provider).toBe("gemini");
    expect(geminiEst.vision.usedModel).toBe("gemini-4-hydrogen");
    expect(geminiEst.vision.clipCount).toBe(project.assets.length);
    expect(geminiEst.creative.freeTierEligible).toBe(true);
    expect(geminiEst.voice.freeTierEligible).toBe(true);
    expect(geminiEst.voice.spokenChars).toBeGreaterThan(0);

    // 3. ElevenLabs v4 (1 cr/char) vs v4 Turbo (0.5 cr/char)
    const elV4Est = computeProjectCostEstimate(project, {
      ...offlineByok,
      elevenlabsApiKey: "el-key",
      activeVoiceProvider: "elevenlabs",
      elevenlabsModel: "eleven_v4",
    });
    const elTurboEst = computeProjectCostEstimate(project, {
      ...offlineByok,
      elevenlabsApiKey: "el-key",
      activeVoiceProvider: "elevenlabs",
      elevenlabsModel: "eleven_v4_turbo",
    });
    expect(elV4Est.voice.elevenLabsCredits).toBe(elV4Est.voice.spokenChars);
    expect(elTurboEst.voice.elevenLabsCredits).toBe(Math.ceil(elTurboEst.voice.spokenChars * 0.5));
    expect(elV4Est.voice.estimatedUsd).toBeCloseTo(elTurboEst.voice.estimatedUsd * 2, 6);
    expect(elV4Est.totals.elevenLabsCredits).toBe(elV4Est.voice.elevenLabsCredits);

    // 4. OpenAI GPT-6.2 Sol + GPT Mini TTS + GPT Transcribe alignment
    const openaiEst = computeProjectCostEstimate(
      project,
      {
        ...offlineByok,
        openaiApiKey: "sk-openai-key",
        activeCreativeProvider: "openai",
        activeVoiceProvider: "openai",
        openaiCreativeModel: "gpt-6.2-sol",
        openaiTtsModel: "gpt-4o-mini-tts",
        openaiTranscribeModel: "gpt-transcribe",
        enableWhisperAlignment: true,
      },
      "Highlight infinity pool and SHM certificate.",
    );
    expect(openaiEst.vision.provider).toBe("openai");
    expect(openaiEst.vision.usedModel).toBe("gpt-6.2-sol");
    expect(openaiEst.creative.usedModel).toBe("gpt-6.2-sol");
    expect(openaiEst.creative.estimatedUsd).toBeGreaterThan(0);
    expect(openaiEst.voice.alignmentModel).toBe("gpt-transcribe");
    expect(openaiEst.voice.alignmentUsd).toBeGreaterThan(0);
    expect(openaiEst.totals.reelUsd).toBeCloseTo(
      openaiEst.creative.estimatedUsd + openaiEst.voice.estimatedUsd,
      8,
    );
    expect(openaiEst.totals.fullWithVisionUsd).toBeCloseTo(
      openaiEst.vision.estimatedUsd + openaiEst.totals.reelUsd,
      8,
    );

    // 5. Local Ollama endpoint -> $0 local free
    const ollamaEst = computeProjectCostEstimate(project, {
      ...offlineByok,
      activeCreativeProvider: "openrouter",
      openrouterBaseUrl: "http://localhost:11434/v1",
      openrouterModel: "qwen3:14b",
    });
    expect(ollamaEst.creative.isLocalFree).toBe(true);
    expect(ollamaEst.creative.estimatedUsd).toBe(0);
    expect(ollamaEst.vision.isLocalFree).toBe(true);
    expect(ollamaEst.vision.estimatedUsd).toBe(0);
  });

  it("supports undo() and redo() across setColorGrade, setAspectRatio, and updateScene, and resets history on createNewProject", async () => {
    const store = useStudioStore.getState();
    expect(store.canUndo).toBe(false);
    expect(store.canRedo).toBe(false);
    expect(store.undoStack.length).toBe(0);
    expect(store.redoStack.length).toBe(0);

    const initialGrade = store.activeProject.colorGrade;
    const initialAspect = store.activeProject.aspectRatio;
    const firstScene = store.activeProject.scenes[0];
    const initialHeadline = firstScene.headlineText;

    store.setColorGrade("golden-hour");
    store.setAspectRatio("4:5");
    store.updateScene(firstScene.id, { headlineText: "Undoable Headline Test" });

    const afterEdits = useStudioStore.getState();
    expect(afterEdits.canUndo).toBe(true);
    expect(afterEdits.canRedo).toBe(false);
    expect(afterEdits.undoStack.length).toBe(3);
    expect(afterEdits.activeProject.colorGrade).toBe("golden-hour");
    expect(afterEdits.activeProject.aspectRatio).toBe("4:5");
    expect(afterEdits.activeProject.scenes[0].headlineText).toBe("Undoable Headline Test");

    // Undo #1 -> reverts updateScene
    store.undo();
    expect(useStudioStore.getState().activeProject.scenes[0].headlineText).toBe(initialHeadline);
    expect(useStudioStore.getState().activeProject.aspectRatio).toBe("4:5");
    expect(useStudioStore.getState().canRedo).toBe(true);

    // Undo #2 -> reverts setAspectRatio
    store.undo();
    expect(useStudioStore.getState().activeProject.aspectRatio).toBe(initialAspect);
    expect(useStudioStore.getState().activeProject.colorGrade).toBe("golden-hour");

    // Undo #3 -> reverts setColorGrade
    store.undo();
    expect(useStudioStore.getState().activeProject.colorGrade).toBe(initialGrade);
    expect(useStudioStore.getState().canUndo).toBe(false);
    expect(useStudioStore.getState().canRedo).toBe(true);

    // Redo #1 -> reapplies setColorGrade
    store.redo();
    expect(useStudioStore.getState().activeProject.colorGrade).toBe("golden-hour");
    expect(useStudioStore.getState().canUndo).toBe(true);

    // Redo #2 -> reapplies setAspectRatio
    store.redo();
    expect(useStudioStore.getState().activeProject.aspectRatio).toBe("4:5");

    // Redo #3 -> reapplies updateScene
    store.redo();
    expect(useStudioStore.getState().activeProject.scenes[0].headlineText).toBe(
      "Undoable Headline Test",
    );
    expect(useStudioStore.getState().canRedo).toBe(false);

    // Creating a new project clears undo/redo history cleanly
    await store.createNewProject();
    const afterNew = useStudioStore.getState();
    expect(afterNew.canUndo).toBe(false);
    expect(afterNew.canRedo).toBe(false);
    expect(afterNew.undoStack.length).toBe(0);
    expect(afterNew.redoStack.length).toBe(0);
  });

  it("supports renameProject and serializeProjectBackupJson / importProjectBackup round-trip without clobbering existing projects", async () => {
    const store = useStudioStore.getState();
    const originalId = store.activeProject.id;

    await store.renameProject(originalId, "Villa Lumina Signature Cut");
    const afterRename = useStudioStore.getState();
    expect(afterRename.activeProject.name).toBe("Villa Lumina Signature Cut");
    expect(afterRename.projects.find((p) => p.id === originalId)?.name).toBe(
      "Villa Lumina Signature Cut",
    );

    const persistedRenamed = await studioBridge.loadProject(originalId);
    expect(persistedRenamed?.name).toBe("Villa Lumina Signature Cut");

    // Serialize wrapped backup JSON and verify schema round-trip
    const backupJson = serializeProjectBackupJson(afterRename.activeProject);
    const parsedWrapper = JSON.parse(backupJson) as {
      format: string;
      exportedAt: string;
      project: { id: string; name: string };
    };
    expect(parsedWrapper.format).toBe("openhouse-project-v1");
    expect(typeof parsedWrapper.exportedAt).toBe("string");
    expect(parsedWrapper.project.name).toBe("Villa Lumina Signature Cut");

    // parseProjectBackupJson accepts OpenHouse wrapped format, legacy PropReel formats, and raw ProjectState
    expect(parseProjectBackupJson(backupJson).name).toBe("Villa Lumina Signature Cut");
    const legacyV1Backup = JSON.stringify({
      format: "propreel-project-v1",
      exportedAt: parsedWrapper.exportedAt,
      project: afterRename.activeProject,
    });
    const legacyNamedBackup = JSON.stringify({
      format: "propreel-project-backup",
      exportedAt: parsedWrapper.exportedAt,
      project: afterRename.activeProject,
    });
    expect(parseProjectBackupJson(legacyV1Backup).name).toBe("Villa Lumina Signature Cut");
    expect(parseProjectBackupJson(legacyNamedBackup).name).toBe("Villa Lumina Signature Cut");
    expect(parseProjectBackupJson(JSON.stringify(afterRename.activeProject)).name).toBe(
      "Villa Lumina Signature Cut",
    );

    // Push an undo edit before importing to ensure importProjectBackup resets undo/redo
    store.setColorGrade("warm-editorial");
    expect(useStudioStore.getState().canUndo).toBe(true);

    const countBeforeImport = useStudioStore.getState().projects.length;
    await store.importProjectBackup(backupJson);

    const afterImport = useStudioStore.getState();
    expect(afterImport.projects.length).toBe(countBeforeImport + 1);
    expect(afterImport.activeProject.id).not.toBe(originalId);
    expect(afterImport.activeProject.name).toBe("Villa Lumina Signature Cut");
    expect(afterImport.canUndo).toBe(false);
    expect(afterImport.canRedo).toBe(false);

    // Original project was NOT clobbered
    const stillOriginal = await studioBridge.loadProject(originalId);
    expect(stillOriginal?.name).toBe("Villa Lumina Signature Cut");
  });

  it("supports setAspectRatio (4:5 & 16:9), setCaptionStyle (karaoke), and updateShotFocalPoint with clamping while preserving voiceStale === false", async () => {
    const store = useStudioStore.getState();
    await store.generateVoiceover();
    const cachedVoiceKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.setAspectRatio("4:5");
    expect(useStudioStore.getState().activeProject.aspectRatio).toBe("4:5");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.invalidationState.exportStale).toBe(true);

    store.setAspectRatio("16:9");
    expect(useStudioStore.getState().activeProject.aspectRatio).toBe("16:9");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.setCaptionStyle("karaoke");
    expect(useStudioStore.getState().activeProject.captionStyle).toBe("karaoke");
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    const firstShot = useStudioStore.getState().activeProject.shots[0];
    store.updateShotFocalPoint(firstShot.id, { x: 0.01, y: 0.99 });
    const clampedShot = useStudioStore
      .getState()
      .activeProject.shots.find((sh) => sh.id === firstShot.id);
    expect(clampedShot?.focalPoint).toEqual({ x: 0.05, y: 0.95 });
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);
    expect(useStudioStore.getState().activeProject.voiceResult?.cacheKey).toBe(cachedVoiceKey);

    store.updateShotFocalPoint(firstShot.id, undefined);
    const resetShot = useStudioStore
      .getState()
      .activeProject.shots.find((sh) => sh.id === firstShot.id);
    expect(resetShot?.focalPoint).toBeUndefined();
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    // Headless preview audio URL helper fails safely in Node
    expect(playPreviewAudioUrl("https://example.com/voice-sample.mp3")).toBe(false);
    stopPreviewAudioUrl();

    // Verify EN & ID i18n copy keys for all 8 new features are populated
    for (const lang of ["en", "id"] as const) {
      const copy = getUiCopy(lang);
      expect(copy.topBar.undoTooltip).toBeTruthy();
      expect(copy.topBar.redoTooltip).toBeTruthy();
      expect(copy.projectsDrawer.exportJsonBtn).toBeTruthy();
      expect(copy.aiDrawer.elevenQuotaLabel).toBeTruthy();
      expect(copy.aiDrawer.fetchModelsBtn).toBeTruthy();
      expect(copy.media.kprCalcBtn).toBeTruthy();
      expect(copy.concept.aspectRatioTitle).toBeTruthy();
      expect(copy.scenes.focalPickerTitle).toBeTruthy();
      expect(copy.scenes.captionStyleKaraoke).toBeTruthy();
      expect(copy.audio.sampleBtn).toBeTruthy();
      expect(copy.export.subtitlesSrtLabel).toBeTruthy();
      expect(copy.export.downloadZipBtn).toBeTruthy();
      expect(copy.stage.karaokeToggleLabel).toBeTruthy();
    }
  });

  it("emits Subtitles.srt when includeSubtitlesSrt is true and bundles exported files into a valid non-empty ZIP Blob", async () => {
    const store = useStudioStore.getState();
    await store.generateVoiceover();

    await store.startExport({
      includeMaster: true,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: true,
      includeCoverPoster: true,
      includeSubtitlesSrt: true,
    });

    const exported = useStudioStore.getState();
    expect(exported.exportProgress?.stage).toBe("completed");
    expect(exported.lastExportSummary?.verified).toBe(true);
    expect(exported.lastExportSummary?.subtitlesSrtPath).toBe("Subtitles.srt");
    expect(exported.lastExportBundle?.subtitlesSrt?.fileName).toBe("Subtitles.srt");
    expect(exported.lastExportBundle?.subtitlesSrt?.variant).toBe("srt");
    expect(exported.lastExportBundle?.subtitlesSrt?.mimeType).toBe("application/x-subrip");
    expect(exported.lastExportBundle?.files.map((f) => f.fileName)).toEqual([
      "Master-Ad.mp4",
      "Caption-Sosmed.txt",
      "Cover-Poster.jpg",
      "Subtitles.srt",
    ]);

    const srtText = await exported.lastExportBundle!.subtitlesSrt!.blob.text();
    expect(srtText).toContain("-->");

    const zipBlob = await bundleExportFilesToZipBlob(exported.lastExportBundle!.files);
    expect(zipBlob).toBeInstanceOf(Blob);
    expect(zipBlob.type).toBe("application/zip");
    expect(zipBlob.size).toBeGreaterThan(100);

    const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
    // PKZIP local file header signature ("PK\x03\x04")
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);
  });

  it("hydrates Demo Villa carouselDeck, supports slide CRUD + undo/redo, preserves voiceStale across config edits, translates unedited slides on switchStudioLanguage, and exports 4:5/9:16/PDF carousel deliverables", async () => {
    const store = useStudioStore.getState();

    // 1. Demo Villa hydrates carouselDeck with >= 6 slides, seamlessSplitPair === true, and selectedCarouselSlideId set
    const initialDeck = store.activeProject.carouselDeck;
    expect(initialDeck).toBeDefined();
    expect(initialDeck!.slides.length).toBeGreaterThanOrEqual(6);
    expect(initialDeck!.seamlessSplitPair).toBe(true);
    expect(store.selectedCarouselSlideId).toBe(initialDeck!.slides[0].id);

    const initialSlideCount = initialDeck!.slides.length;
    const firstSlideId = initialDeck!.slides[0].id;
    const secondSlideId = initialDeck!.slides[1].id;
    const originalFirstHeadline = initialDeck!.slides[0].headlineText;

    // 2. Slide selection + updateCarouselSlide (sets user-edited & clamps focalPoint to [0.05..0.95])
    store.selectCarouselSlide(secondSlideId);
    expect(useStudioStore.getState().selectedCarouselSlideId).toBe(secondSlideId);

    store.updateCarouselSlide(firstSlideId, {
      headlineText: "Custom Carousel Cover Headline",
      focalPoint: { x: 0.01, y: 0.99 },
    });
    const afterUpdate = useStudioStore.getState().activeProject.carouselDeck!;
    expect(afterUpdate.slides[0].headlineText).toBe("Custom Carousel Cover Headline");
    expect(afterUpdate.slides[0].provenance).toBe("user-edited");
    expect(afterUpdate.slides[0].focalPoint).toEqual({ x: 0.05, y: 0.95 });

    // 3. addCarouselSlide inserts a new signature-room slide, re-indexes 0..N-1, and selects it
    store.addCarouselSlide(firstSlideId);
    const afterAddState = useStudioStore.getState();
    const afterAddDeck = afterAddState.activeProject.carouselDeck!;
    expect(afterAddDeck.slides.length).toBe(initialSlideCount + 1);
    const addedSlideId = afterAddState.selectedCarouselSlideId!;
    expect(addedSlideId).toBeTruthy();
    expect(afterAddDeck.slides[1].id).toBe(addedSlideId);
    expect(afterAddDeck.slides[1].role).toBe("signature-room");
    expect(afterAddDeck.slides.map((s) => s.index)).toEqual(
      afterAddDeck.slides.map((_, i) => i),
    );

    // 4. duplicateCarouselSlide clones right after source, re-indexes, and selects clone
    store.duplicateCarouselSlide(addedSlideId);
    const afterDupState = useStudioStore.getState();
    const afterDupDeck = afterDupState.activeProject.carouselDeck!;
    expect(afterDupDeck.slides.length).toBe(initialSlideCount + 2);
    const duplicatedSlideId = afterDupState.selectedCarouselSlideId!;
    expect(duplicatedSlideId).not.toBe(addedSlideId);
    expect(afterDupDeck.slides[2].id).toBe(duplicatedSlideId);
    expect(afterDupDeck.slides[2].headlineText).toBe(afterDupDeck.slides[1].headlineText);
    expect(afterDupDeck.slides.map((s) => s.index)).toEqual(
      afterDupDeck.slides.map((_, i) => i),
    );

    // 5. reorderCarouselSlide moves slide cleanly and re-indexes 0..N-1
    store.reorderCarouselSlide(2, 0);
    const afterReorderDeck = useStudioStore.getState().activeProject.carouselDeck!;
    expect(afterReorderDeck.slides[0].id).toBe(duplicatedSlideId);
    expect(afterReorderDeck.slides.map((s) => s.index)).toEqual(
      afterReorderDeck.slides.map((_, i) => i),
    );

    // 6. removeCarouselSlide removes slide, re-indexes, and updates selectedCarouselSlideId
    store.removeCarouselSlide(duplicatedSlideId);
    const afterRemoveState = useStudioStore.getState();
    const afterRemoveDeck = afterRemoveState.activeProject.carouselDeck!;
    expect(afterRemoveDeck.slides.length).toBe(initialSlideCount + 1);
    expect(afterRemoveDeck.slides.some((s) => s.id === duplicatedSlideId)).toBe(false);
    expect(afterRemoveState.selectedCarouselSlideId).toBe(afterRemoveDeck.slides[0].id);
    expect(afterRemoveDeck.slides.map((s) => s.index)).toEqual(
      afterRemoveDeck.slides.map((_, i) => i),
    );

    // 7. Undo / Redo cleanly restores every carousel CRUD mutation
    store.undo(); // undoes removeCarouselSlide
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides.length).toBe(
      initialSlideCount + 2,
    );
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].id).toBe(
      duplicatedSlideId,
    );

    store.undo(); // undoes reorderCarouselSlide
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[2].id).toBe(
      duplicatedSlideId,
    );

    store.undo(); // undoes duplicateCarouselSlide
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides.length).toBe(
      initialSlideCount + 1,
    );

    store.undo(); // undoes addCarouselSlide
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides.length).toBe(
      initialSlideCount,
    );

    store.undo(); // undoes updateCarouselSlide
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].headlineText).toBe(
      originalFirstHeadline,
    );

    // Redo reapplies updateCarouselSlide cleanly
    store.redo();
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].headlineText).toBe(
      "Custom Carousel Cover Headline",
    );
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].provenance).toBe(
      "user-edited",
    );

    // 8. updateCarouselDeckConfig preserves voiceStale === false while marking exportStale === true
    await store.generateVoiceover();
    const cachedVoiceKey = useStudioStore.getState().activeProject.voiceResult!.cacheKey;
    expect(useStudioStore.getState().activeProject.invalidationState.voiceStale).toBe(false);

    store.updateCarouselDeckConfig({ seamlessSplitPair: false, previewFormat: "9:16" });
    const afterConfig = useStudioStore.getState().activeProject;
    expect(afterConfig.carouselDeck!.seamlessSplitPair).toBe(false);
    expect(afterConfig.carouselDeck!.previewFormat).toBe("9:16");
    expect(afterConfig.invalidationState.voiceStale).toBe(false);
    expect(afterConfig.invalidationState.exportStale).toBe(true);
    expect(afterConfig.voiceResult?.cacheKey).toBe(cachedVoiceKey);

    // 9. switchStudioLanguage("en") translates unedited slides into English while preserving user-edited slides
    store.switchStudioLanguage("en");
    const enState = useStudioStore.getState();
    const enDeck = enState.activeProject.carouselDeck!;
    expect(enState.activeProject.locale).toBe("en-US");
    // Slide 0 was user-edited -> preserved verbatim
    expect(enDeck.slides[0].headlineText).toBe("Custom Carousel Cover Headline");
    expect(enDeck.slides[0].provenance).toBe("user-edited");
    // Deck config flags preserved across language switch
    expect(enDeck.seamlessSplitPair).toBe(false);
    expect(enDeck.previewFormat).toBe("9:16");
    // Unedited slides translated to English
    const ctaSlide = enDeck.slides.find((s) => s.role === "cta-card");
    const specSlide = enDeck.slides.find((s) => s.role === "spec-card");
    expect(ctaSlide?.headlineText).toBe("Book a Private Showing");
    expect(specSlide?.kickerText).toBe("Key Specifications");

    // 10. regenerateCarouselDeck rebuilds all slides fresh (clearing user edits) while preserving deck config flags
    store.regenerateCarouselDeck();
    const afterRegen = useStudioStore.getState();
    expect(afterRegen.activeProject.carouselDeck!.seamlessSplitPair).toBe(false);
    expect(afterRegen.activeProject.carouselDeck!.previewFormat).toBe("9:16");
    expect(afterRegen.activeProject.carouselDeck!.slides[0].provenance).toBe("intake");
    expect(afterRegen.selectedCarouselSlideId).toBe(
      afterRegen.activeProject.carouselDeck!.slides[0].id,
    );

    // 11. startExport with carousel flags emits Carousel-4x5-*.jpg, Carousel-9x16-*.jpg, and E-Brochure-Carousel.pdf
    const expectedSlideCount = afterRegen.activeProject.carouselDeck!.slides.length;
    await store.startExport({
      includeMaster: true,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: false,
      includeCarousel4x5: true,
      includeCarousel9x16: true,
      includeCarouselPdf: true,
    });

    const exported = useStudioStore.getState();
    expect(exported.exportProgress?.stage).toBe("completed");
    expect(exported.lastExportSummary?.verified).toBe(true);
    expect(exported.lastExportSummary?.carousel4x5Count).toBe(expectedSlideCount);
    expect(exported.lastExportSummary?.carousel9x16Count).toBe(expectedSlideCount);
    expect(exported.lastExportSummary?.carouselPdfPath).toBe("E-Brochure-Carousel.pdf");

    const fileNames = exported.lastExportBundle!.files.map((f) => f.fileName);
    expect(fileNames).toContain("Master-Ad.mp4");
    expect(fileNames.filter((n) => /^Carousel-4x5-\d+\.jpg$/.test(n)).length).toBe(
      expectedSlideCount,
    );
    expect(fileNames.filter((n) => /^Carousel-9x16-\d+\.jpg$/.test(n)).length).toBe(
      expectedSlideCount,
    );
    expect(fileNames).toContain("E-Brochure-Carousel.pdf");
    expect(exported.lastExportBundle?.carousel4x5Jpgs?.length).toBe(expectedSlideCount);
    expect(exported.lastExportBundle?.carousel9x16Jpgs?.length).toBe(expectedSlideCount);
    expect(exported.lastExportBundle?.carouselPdf?.fileName).toBe("E-Brochure-Carousel.pdf");
    expect(exported.lastExportBundle?.carouselPdf?.mimeType).toBe("application/pdf");

    const pdfHeader = new TextDecoder().decode(
      new Uint8Array(await exported.lastExportBundle!.carouselPdf!.blob.arrayBuffer()).slice(0, 8),
    );
    expect(pdfHeader).toBe("%PDF-1.4");

    // 12. Quick pack actions run cleanly and clear busyMessage
    await store.exportCarouselQuick("pdf");
    expect(useStudioStore.getState().busyMessage).toBeNull();
    expect(useStudioStore.getState().toast?.kind).toBe("success");

    await store.exportCarouselQuick("zip-all");
    expect(useStudioStore.getState().busyMessage).toBeNull();
    expect(useStudioStore.getState().toast?.kind).toBe("success");

    // 13. Bilingual i18n copy verification for pure 5-step Reel modes, Workspaces, Home, Carousel 3-step & Pinterest layouts, and Export deliverables
    for (const lang of ["en", "id"] as const) {
      const copy = getUiCopy(lang);
      expect(Object.keys(copy.modes).sort()).toEqual(["audio", "concept", "export", "media", "scenes"]);
      expect(copy.modes.export).toBe(lang === "id" ? "05 Ekspor" : "05 Export");
      expect(copy.workspaces.home).toBe(lang === "id" ? "Beranda" : "Home");
      expect(copy.workspaces.reelStudio).toBe("Reel Studio");
      expect(copy.workspaces.carouselStudio).toBe("Carousel");
      expect(copy.workspaces.switchToCarousel).toBeTruthy();
      expect(copy.workspaces.switchToReel).toBeTruthy();
      expect(copy.home.eyebrow).toBeTruthy();
      expect(copy.home.heading).toBeTruthy();
      expect(copy.home.subtitle).toBeTruthy();
      expect(copy.home.reelCardBadge).toBeTruthy();
      expect(copy.home.reelCardTitle).toBeTruthy();
      expect(copy.home.reelCardDesc).toBeTruthy();
      expect(copy.home.continueReelBtn).toBeTruthy();
      expect(copy.home.newReelBtn).toBeTruthy();
      expect(copy.home.carouselCardBadge).toBeTruthy();
      expect(copy.home.carouselCardTitle).toBeTruthy();
      expect(copy.home.carouselCardDesc).toBeTruthy();
      expect(copy.home.openCarouselBtn).toBeTruthy();
      expect(copy.home.newCarouselBtn).toBeTruthy();
      expect(copy.home.projectsTitle).toBeTruthy();
      expect(copy.home.projectsSubtitle).toBeTruthy();
      expect(copy.home.editReelBtn).toBeTruthy();
      expect(copy.home.editCarouselBtn).toBeTruthy();
      expect(copy.home.tryDemoBtn).toBeTruthy();
      expect(copy.home.importJsonBtn).toBeTruthy();
      expect(copy.home.scenesUnit).toBeTruthy();
      expect(copy.home.slidesUnit).toBeTruthy();
      expect(copy.carouselSteps.intake).toBe(lang === "id" ? "01 Data & Foto" : "01 Listing & Photos");
      expect(copy.carouselSteps.design).toBe(lang === "id" ? "02 Desain Slide" : "02 Slide Design");
      expect(copy.carouselSteps.export).toBe(lang === "id" ? "03 Ekspor Paket" : "03 Export Pack");
      expect(copy.carousel.heading).toBeTruthy();
      expect(copy.carousel.downloadPdfBtn).toBeTruthy();
      expect(copy.carousel.downloadZipBtn).toBeTruthy();
      expect(copy.carousel.seamlessSplitLabel).toBeTruthy();
      expect(copy.carousel.seamlessSlide2Notice).toBeTruthy();
      expect(copy.carousel.themePackLabel).toBeTruthy();
      expect(Object.keys(copy.carousel.themePacks).sort()).toEqual(
        [...CAROUSEL_THEME_PACKS].sort(),
      );
      for (const pack of Object.values(copy.carousel.themePacks)) {
        expect(pack.title).toBeTruthy();
        expect(pack.desc).toBeTruthy();
      }
      expect(copy.carousel.brandFooterLabel).toBeTruthy();
      expect(copy.carousel.multiPhotoPickerLabel).toBeTruthy();
      expect(copy.carousel.multiPhotoPickerHint).toBeTruthy();
      expect(copy.carousel.nextDesignBtn).toBeTruthy();
      expect(copy.carousel.nextExportPackBtn).toBeTruthy();
      expect(copy.carousel.backIntakeBtn).toBeTruthy();
      expect(copy.carousel.exportStepTitle).toBeTruthy();
      expect(copy.carousel.exportStepSubtitle).toBeTruthy();
      expect(copy.carousel.renderCarouselBtn).toBeTruthy();
      expect(copy.carousel.downloadCarouselZipBtn).toBeTruthy();
      expect(copy.carousel.readyFilesTitle).toBeTruthy();
      expect(Object.keys(copy.carousel.slideLayouts).sort()).toEqual(
        [...CAROUSEL_SLIDE_LAYOUTS].sort(),
      );
      for (const layoutCopy of Object.values(copy.carousel.slideLayouts)) {
        expect(layoutCopy.label).toBeTruthy();
        expect(layoutCopy.short).toBeTruthy();
      }
      expect(Object.keys(copy.carousel.slideRoles).sort()).toEqual([
        "cta-card",
        "floorplan-kpr",
        "hero-space",
        "hook-cover",
        "location-access",
        "signature-room",
        "spec-card",
      ]);
      expect(copy.projectsDrawer.newReelBtn).toBeTruthy();
      expect(copy.projectsDrawer.newCarouselBtn).toBeTruthy();
      expect(copy.export.carousel4x5Label).toBeTruthy();
      expect(copy.export.carousel9x16Label).toBeTruthy();
      expect(copy.export.carouselPdfLabel).toBeTruthy();
    }
  });

  it("manages Home / Reel / Carousel workspaces, 3-step Carousel flow, Pinterest carouselDeck undo/redo, and exportCarouselBundle", async () => {
    // 1. bootstrap() hydrates activeWorkspace === "home" while activeMode === "media"
    await studioBridge.store.clearAll();
    await useStudioStore.getState().bootstrap();

    const boot = useStudioStore.getState();
    expect(boot.activeWorkspace).toBe("home");
    expect(boot.activeMode).toBe("media");
    expect(boot.activeCarouselStep).toBe("design");
    expect(boot.lastCarouselFiles).toEqual([]);
    expect(CAROUSEL_STEPS).toEqual(["intake", "design", "export"]);

    // 2. Demo Villa carouselDeck has Pinterest themePack, showBrandFooterBar, varied slideLayouts, and secondaryAssetIds
    const demoDeck = boot.activeProject.carouselDeck!;
    expect(demoDeck.themePack).toBe("editorial-ivory");
    expect(demoDeck.showBrandFooterBar).toBe(true);
    const distinctLayouts = new Set(demoDeck.slides.map((sl) => sl.slideLayout).filter(Boolean));
    expect(distinctLayouts.size).toBeGreaterThanOrEqual(5);
    const polaroidSlide = demoDeck.slides.find((sl) => sl.slideLayout === "polaroid-amenity-grid");
    expect(polaroidSlide).toBeDefined();
    expect(polaroidSlide!.secondaryAssetIds?.length).toBe(4);
    expect(new Set(polaroidSlide!.secondaryAssetIds).size).toBe(4);

    // 3. setMode("concept") automatically activates activeWorkspace === "reel"
    boot.setMode("concept");
    expect(useStudioStore.getState().activeWorkspace).toBe("reel");
    expect(useStudioStore.getState().activeMode).toBe("concept");

    // Playing video stops cleanly when leaving Reel workspace
    useStudioStore.getState().setIsPlaying(true);
    expect(useStudioStore.getState().isPlaying).toBe(true);
    useStudioStore.getState().setWorkspace("carousel");
    expect(useStudioStore.getState().activeWorkspace).toBe("carousel");
    expect(useStudioStore.getState().isPlaying).toBe(false);
    expect(useStudioStore.getState().selectedCarouselSlideId).toBe(demoDeck.slides[0].id);

    // 4. setCarouselStepByIndex(1..3) cycles intake -> design -> export
    useStudioStore.getState().setCarouselStepByIndex(1);
    expect(useStudioStore.getState().activeWorkspace).toBe("carousel");
    expect(useStudioStore.getState().activeCarouselStep).toBe("intake");

    useStudioStore.getState().setCarouselStepByIndex(2);
    expect(useStudioStore.getState().activeCarouselStep).toBe("design");

    useStudioStore.getState().setCarouselStepByIndex(3);
    expect(useStudioStore.getState().activeCarouselStep).toBe("export");

    // 5. Updating slideLayout & themePack supports undo() and redo()
    const firstSlideId = demoDeck.slides[0].id;
    const originalLayout = demoDeck.slides[0].slideLayout;
    const originalThemePack = demoDeck.themePack;

    useStudioStore.getState().updateCarouselSlide(firstSlideId, {
      slideLayout: "color-block-inset",
    });
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].slideLayout).toBe(
      "color-block-inset",
    );

    useStudioStore.getState().updateCarouselDeckConfig({
      themePack: "bold-colorblock",
      showBrandFooterBar: false,
    });
    expect(useStudioStore.getState().activeProject.carouselDeck!.themePack).toBe("bold-colorblock");
    expect(useStudioStore.getState().activeProject.carouselDeck!.showBrandFooterBar).toBe(false);

    // Undo themePack edit
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().activeProject.carouselDeck!.themePack).toBe(originalThemePack);
    expect(useStudioStore.getState().activeProject.carouselDeck!.showBrandFooterBar).toBe(true);
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].slideLayout).toBe(
      "color-block-inset",
    );

    // Undo slideLayout edit
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].slideLayout).toBe(
      originalLayout,
    );

    // Redo slideLayout & themePack edits
    useStudioStore.getState().redo();
    expect(useStudioStore.getState().activeProject.carouselDeck!.slides[0].slideLayout).toBe(
      "color-block-inset",
    );
    useStudioStore.getState().redo();
    expect(useStudioStore.getState().activeProject.carouselDeck!.themePack).toBe("bold-colorblock");
    expect(useStudioStore.getState().activeProject.carouselDeck!.showBrandFooterBar).toBe(false);

    // 6. exportCarouselBundle populates lastCarouselFiles with 4:5, 9:16, and PDF, and downloadCarouselZip succeeds
    const expectedSlides = useStudioStore.getState().activeProject.carouselDeck!.slides.length;
    const exportedFiles = await useStudioStore.getState().exportCarouselBundle({
      include4x5: true,
      include9x16: true,
      includePdf: true,
    });
    const afterBundle = useStudioStore.getState();
    expect(exportedFiles.length).toBe(expectedSlides * 2 + 1);
    expect(afterBundle.lastCarouselFiles.length).toBe(expectedSlides * 2 + 1);
    expect(
      afterBundle.lastCarouselFiles.filter((f) => f.variant === "carousel-4x5").length,
    ).toBe(expectedSlides);
    expect(
      afterBundle.lastCarouselFiles.filter((f) => f.variant === "carousel-9x16").length,
    ).toBe(expectedSlides);
    expect(afterBundle.lastCarouselFiles.some((f) => f.fileName === "E-Brochure-Carousel.pdf")).toBe(
      true,
    );
    expect(afterBundle.isExporting).toBe(false);
    expect(afterBundle.busyMessage).toBeNull();

    await useStudioStore.getState().downloadCarouselZip();
    expect(useStudioStore.getState().toast?.kind).toBe("success");

    // 7. createNewReelProject -> reel + media, closes drawer, resets lastCarouselFiles
    useStudioStore.getState().setDrawer("projects");
    await useStudioStore.getState().createNewReelProject();
    const afterNewReel = useStudioStore.getState();
    expect(afterNewReel.activeWorkspace).toBe("reel");
    expect(afterNewReel.activeMode).toBe("media");
    expect(afterNewReel.activeDrawer).toBeNull();
    expect(afterNewReel.lastCarouselFiles).toEqual([]);

    // 8. createNewCarouselProject -> carousel + intake with clean carouselDeck, closes drawer
    useStudioStore.getState().setDrawer("projects");
    await useStudioStore.getState().createNewCarouselProject();
    const afterNewCarousel = useStudioStore.getState();
    expect(afterNewCarousel.activeWorkspace).toBe("carousel");
    expect(afterNewCarousel.activeCarouselStep).toBe("intake");
    expect(afterNewCarousel.activeDrawer).toBeNull();
    expect(afterNewCarousel.activeProject.carouselDeck?.slides.length).toBeGreaterThanOrEqual(5);
    expect(afterNewCarousel.selectedCarouselSlideId).toBe(
      afterNewCarousel.activeProject.carouselDeck?.slides[0].id,
    );
    expect(afterNewCarousel.lastCarouselFiles).toEqual([]);

    // 9. openProjectInWorkspace(id, "carousel") -> carousel + design, closes drawer
    useStudioStore.getState().setDrawer("projects");
    await useStudioStore.getState().openProjectInWorkspace("demo-villa-lumina", "carousel");
    const afterOpenCarousel = useStudioStore.getState();
    expect(afterOpenCarousel.activeProject.id).toBe("demo-villa-lumina");
    expect(afterOpenCarousel.activeWorkspace).toBe("carousel");
    expect(afterOpenCarousel.activeCarouselStep).toBe("design");
    expect(afterOpenCarousel.activeDrawer).toBeNull();
    expect(afterOpenCarousel.lastCarouselFiles).toEqual([]);

    // openProjectInWorkspace(id, "reel") -> reel, closes drawer
    useStudioStore.getState().setDrawer("projects");
    await useStudioStore.getState().openProjectInWorkspace("demo-villa-lumina", "reel");
    const afterOpenReel = useStudioStore.getState();
    expect(afterOpenReel.activeProject.id).toBe("demo-villa-lumina");
    expect(afterOpenReel.activeWorkspace).toBe("reel");
    expect(afterOpenReel.activeDrawer).toBeNull();
  });

  it("enforces strict projectKind identity across creation, demo carousel, openProject, duplicateProjectAsKind, and 8-palette + custom 3-color undo/redo", async () => {
    const store = useStudioStore.getState();

    // 1. Default Villa Lumina demo is strictly a "reel" with derived projectMeta counts
    expect(store.activeProject.id).toBe("demo-villa-lumina");
    expect(store.activeProject.projectKind).toBe("reel");
    expect(store.projectMeta["demo-villa-lumina"]?.projectKind).toBe("reel");
    expect(store.projectMeta["demo-villa-lumina"]?.sceneCount).toBe(
      store.activeProject.scenes.length,
    );
    expect(store.projectMeta["demo-villa-lumina"]?.slideCount).toBe(
      store.activeProject.carouselDeck?.slides.length,
    );

    // 2. createNewReelProject sets projectKind === "reel"; createNewCarouselProject sets projectKind === "carousel"
    await store.createNewReelProject();
    const newReel = useStudioStore.getState().activeProject;
    expect(newReel.projectKind).toBe("reel");
    expect(useStudioStore.getState().activeWorkspace).toBe("reel");
    expect(useStudioStore.getState().projectMeta[newReel.id]?.projectKind).toBe("reel");

    await store.createNewCarouselProject();
    const newCarousel = useStudioStore.getState().activeProject;
    expect(newCarousel.projectKind).toBe("carousel");
    expect(useStudioStore.getState().activeWorkspace).toBe("carousel");
    expect(useStudioStore.getState().activeCarouselStep).toBe("intake");
    expect(useStudioStore.getState().projectMeta[newCarousel.id]?.projectKind).toBe("carousel");
    expect(useStudioStore.getState().projectMeta[newCarousel.id]?.slideCount).toBeGreaterThanOrEqual(
      5,
    );

    // 3. loadDemoProject("id-ID", "carousel") creates "demo-villa-carousel" with projectKind === "carousel" and opens design step
    await store.loadDemoProject("id-ID", "carousel");
    const demoCarouselState = useStudioStore.getState();
    expect(demoCarouselState.activeProject.id).toBe("demo-villa-carousel");
    expect(demoCarouselState.activeProject.name).toBe("Villa Lumina — Carousel");
    expect(demoCarouselState.activeProject.projectKind).toBe("carousel");
    expect(demoCarouselState.activeWorkspace).toBe("carousel");
    expect(demoCarouselState.activeCarouselStep).toBe("design");
    expect(demoCarouselState.projects.some((p) => p.id === "demo-villa-carousel")).toBe(true);
    expect(demoCarouselState.projectMeta["demo-villa-carousel"]?.projectKind).toBe("carousel");
    expect(demoCarouselState.projectMeta["demo-villa-carousel"]?.slideCount).toBe(
      demoCarouselState.activeProject.carouselDeck?.slides.length,
    );

    // 4. openProject switches activeWorkspace to match each project's natural projectKind
    await store.openProject("demo-villa-lumina");
    expect(useStudioStore.getState().activeProject.id).toBe("demo-villa-lumina");
    expect(useStudioStore.getState().activeWorkspace).toBe("reel");

    await store.openProject("demo-villa-carousel");
    expect(useStudioStore.getState().activeProject.id).toBe("demo-villa-carousel");
    expect(useStudioStore.getState().activeWorkspace).toBe("carousel");
    expect(useStudioStore.getState().activeCarouselStep).toBe("design");

    // 5. duplicateProjectAsKind clones a Reel listing into a separate Carousel project without mutating source Reel
    const sourceReelBefore = await studioBridge.loadProject("demo-villa-lumina");
    expect(sourceReelBefore?.projectKind).toBe("reel");
    const countBeforeClone = useStudioStore.getState().projects.length;

    useStudioStore.getState().setDrawer("projects");
    await store.duplicateProjectAsKind("demo-villa-lumina", "carousel");

    const afterCloneState = useStudioStore.getState();
    const clonedCarousel = afterCloneState.activeProject;
    expect(afterCloneState.projects.length).toBe(countBeforeClone + 1);
    expect(clonedCarousel.id).not.toBe("demo-villa-lumina");
    expect(clonedCarousel.projectKind).toBe("carousel");
    expect(clonedCarousel.name).toContain("(Carousel)");
    expect(afterCloneState.activeWorkspace).toBe("carousel");
    expect(afterCloneState.activeCarouselStep).toBe("design");
    expect(afterCloneState.activeDrawer).toBeNull();
    expect(clonedCarousel.assets.map((a) => a.id)).toEqual(
      sourceReelBefore!.assets.map((a) => a.id),
    );
    expect(clonedCarousel.propertySpec.title).toBe(sourceReelBefore!.propertySpec.title);
    expect(afterCloneState.projectMeta[clonedCarousel.id]?.projectKind).toBe("carousel");
    expect(afterCloneState.toast?.kind).toBe("success");

    // Source Reel remains intact & strictly "reel"
    const sourceReelAfter = await studioBridge.loadProject("demo-villa-lumina");
    expect(sourceReelAfter?.projectKind).toBe("reel");
    expect(sourceReelAfter?.name).toBe(sourceReelBefore!.name);

    // Cloning that Carousel copy back as a Reel strips "(Carousel)" and appends "(Reel)"
    await store.duplicateProjectAsKind(clonedCarousel.id, "reel");
    const clonedReelState = useStudioStore.getState();
    expect(clonedReelState.activeProject.projectKind).toBe("reel");
    expect(clonedReelState.activeProject.name).toContain("(Reel)");
    expect(clonedReelState.activeProject.name).not.toContain("(Carousel)");
    expect(clonedReelState.activeWorkspace).toBe("reel");
    expect(clonedReelState.activeMode).toBe("scenes");

    // 6. All 8 CAROUSEL_THEME_PACKS + custom color & strict-kind copy exist in both EN and ID
    expect(CAROUSEL_THEME_PACKS.length).toBe(8);
    for (const lang of ["en", "id"] as const) {
      const copy = getUiCopy(lang);
      for (const packId of CAROUSEL_THEME_PACKS) {
        expect(copy.carousel.themePacks[packId].title).toBeTruthy();
        expect(copy.carousel.themePacks[packId].desc).toBeTruthy();
      }
      expect(copy.carousel.customColorsLabel).toBeTruthy();
      expect(copy.carousel.paperColorLabel).toBeTruthy();
      expect(copy.carousel.blockColorLabel).toBeTruthy();
      expect(copy.carousel.accentColorLabel).toBeTruthy();
      expect(copy.carousel.syncBrandKitBtn).toBeTruthy();
      expect(copy.carousel.resetPaletteBtn).toBeTruthy();
      expect(copy.home.filterAll).toBeTruthy();
      expect(copy.home.filterReels).toBeTruthy();
      expect(copy.home.filterCarousels).toBeTruthy();
      expect(copy.home.reelTypeBadge).toBeTruthy();
      expect(copy.home.carouselTypeBadge).toBeTruthy();
      expect(copy.home.tryDemoReelBtn).toBeTruthy();
      expect(copy.home.tryDemoCarouselBtn).toBeTruthy();
      expect(copy.home.cloneAsCarouselBtn).toBeTruthy();
      expect(copy.home.cloneAsReelBtn).toBeTruthy();
      expect(copy.workspaces.createMatchingCarouselBtn).toBeTruthy();
      expect(copy.workspaces.createMatchingReelBtn).toBeTruthy();
    }

    // 7. updateCarouselDeckConfig persists themePack: "botanical-estate" + custom 3-color overrides with undo/redo
    await store.openProject("demo-villa-carousel");
    const originalTheme = useStudioStore.getState().activeProject.carouselDeck!.themePack;

    useStudioStore.getState().updateCarouselDeckConfig({
      themePack: "botanical-estate",
      customPaperColor: "#F4F7F2",
      customBlockColor: "#14301B",
      customAccentColor: "#65A30D",
    });

    const afterPalette = useStudioStore.getState().activeProject.carouselDeck!;
    expect(afterPalette.themePack).toBe("botanical-estate");
    expect(afterPalette.customPaperColor).toBe("#F4F7F2");
    expect(afterPalette.customBlockColor).toBe("#14301B");
    expect(afterPalette.customAccentColor).toBe("#65A30D");

    // Undo restores original preset and clears custom colors
    useStudioStore.getState().undo();
    const afterUndo = useStudioStore.getState().activeProject.carouselDeck!;
    expect(afterUndo.themePack).toBe(originalTheme);
    expect(afterUndo.customPaperColor).toBeUndefined();
    expect(afterUndo.customBlockColor).toBeUndefined();
    expect(afterUndo.customAccentColor).toBeUndefined();

    // Redo restores botanical-estate + custom 3-color overrides
    useStudioStore.getState().redo();
    const afterRedo = useStudioStore.getState().activeProject.carouselDeck!;
    expect(afterRedo.themePack).toBe("botanical-estate");
    expect(afterRedo.customPaperColor).toBe("#F4F7F2");
    expect(afterRedo.customBlockColor).toBe("#14301B");
    expect(afterRedo.customAccentColor).toBe("#65A30D");
  });

  it("supports Single Flyer / Poster Studio creation, demo loading, undo/redo, duplicateProjectAsKind, localization, exportFlyerBundle, and bilingual i18n", async () => {
    const store = useStudioStore.getState();

    // 1. Default loadDemoProject("id-ID") invariant stays "demo-villa-lumina" ("reel")
    expect(store.activeProject.id).toBe("demo-villa-lumina");
    expect(store.activeProject.projectKind).toBe("reel");
    expect(FLYER_STEPS).toEqual(["intake", "design", "export"]);

    // 2. createNewFlyerProject -> projectKind "flyer", workspace "flyer", step "intake", flyerConfig populated
    useStudioStore.getState().setDrawer("projects");
    await store.createNewFlyerProject("Cluster Menteng Asri");
    const newFlyerState = useStudioStore.getState();
    const newFlyer = newFlyerState.activeProject;
    expect(newFlyer.name).toBe("Cluster Menteng Asri");
    expect(newFlyer.projectKind).toBe("flyer");
    expect(newFlyerState.activeWorkspace).toBe("flyer");
    expect(newFlyerState.activeFlyerStep).toBe("intake");
    expect(newFlyerState.activeDrawer).toBeNull();
    expect(newFlyerState.lastFlyerFiles).toEqual([]);
    expect(newFlyer.flyerConfig).toBeDefined();
    expect(newFlyer.flyerConfig?.format).toBe("4:5");
    expect(newFlyerState.projectMeta[newFlyer.id]?.projectKind).toBe("flyer");
    expect(newFlyerState.projectMeta[newFlyer.id]?.flyerFormat).toBe("4:5");
    expect(newFlyerState.projectMeta[newFlyer.id]?.flyerLayoutId).toBe(
      newFlyer.flyerConfig?.layoutId,
    );

    // Reopening an empty flyer project routes to "intake"
    await store.openProject("demo-villa-lumina");
    expect(useStudioStore.getState().activeWorkspace).toBe("reel");
    await store.openProject(newFlyer.id);
    expect(useStudioStore.getState().activeWorkspace).toBe("flyer");
    expect(useStudioStore.getState().activeFlyerStep).toBe("intake");

    // 3. loadDemoProject("id-ID", "flyer") seeds "demo-villa-flyer" in design step with all Demo Villa assets + flyerConfig
    await store.loadDemoProject("id-ID", "flyer");
    const demoFlyerId = useStudioStore.getState();
    expect(demoFlyerId.activeProject.id).toBe("demo-villa-flyer");
    expect(demoFlyerId.activeProject.name).toBe("Villa Lumina — Brosur Satu Halaman");
    expect(demoFlyerId.activeProject.projectKind).toBe("flyer");
    expect(demoFlyerId.activeWorkspace).toBe("flyer");
    expect(demoFlyerId.activeFlyerStep).toBe("design");
    expect(demoFlyerId.activeProject.assets.length).toBe(DEMO_VILLA_ASSETS.length);
    expect(demoFlyerId.activeProject.flyerConfig).toBeDefined();
    expect(demoFlyerId.activeProject.flyerConfig?.provenance).toBe("intake");
    expect(demoFlyerId.projectMeta["demo-villa-flyer"]?.projectKind).toBe("flyer");
    expect(demoFlyerId.projects.some((p) => p.id === "demo-villa-lumina")).toBe(true);
    expect(demoFlyerId.projects.some((p) => p.id === "demo-villa-flyer")).toBe(true);

    // ensureProjectFlyerConfig fills missing flyerConfig cleanly
    const withoutFlyer = { ...demoFlyerId.activeProject, flyerConfig: undefined };
    expect(ensureProjectFlyerConfig(withoutFlyer).headlineText).toContain("Villa Lumina");

    // Step navigation helpers
    useStudioStore.getState().setFlyerStepByIndex(1);
    expect(useStudioStore.getState().activeFlyerStep).toBe("intake");
    useStudioStore.getState().setFlyerStepByIndex(3);
    expect(useStudioStore.getState().activeFlyerStep).toBe("export");
    useStudioStore.getState().setFlyerStep("design");
    expect(useStudioStore.getState().activeFlyerStep).toBe("design");

    // 4. updateFlyerConfig (layout, format "1:1", custom colors, copy edit marking "user-edited") + undo() / redo()
    const initialFlyer = structuredClone(useStudioStore.getState().activeProject.flyerConfig!);

    useStudioStore.getState().updateFlyerConfig({ layoutId: "triptych-stat-bar" });
    expect(useStudioStore.getState().activeProject.flyerConfig?.layoutId).toBe("triptych-stat-bar");
    expect(useStudioStore.getState().activeProject.flyerConfig?.provenance).toBe("intake");

    useStudioStore.getState().updateFlyerConfig({ format: "1:1" });
    expect(useStudioStore.getState().activeProject.flyerConfig?.format).toBe("1:1");

    useStudioStore.getState().updateFlyerConfig({
      customPaperColor: "#F6F3EE",
      customBlockColor: "#1F2937",
      customAccentColor: "#B45309",
    });
    expect(useStudioStore.getState().activeProject.flyerConfig?.customPaperColor).toBe("#F6F3EE");
    expect(useStudioStore.getState().activeProject.flyerConfig?.customBlockColor).toBe("#1F2937");
    expect(useStudioStore.getState().activeProject.flyerConfig?.customAccentColor).toBe("#B45309");
    expect(useStudioStore.getState().activeProject.flyerConfig?.provenance).toBe("intake");

    useStudioStore
      .getState()
      .updateFlyerConfig({ headlineText: "Vila Eksklusif Ubud — Siap Huni" }, true);
    expect(useStudioStore.getState().activeProject.flyerConfig?.headlineText).toBe(
      "Vila Eksklusif Ubud — Siap Huni",
    );
    expect(useStudioStore.getState().activeProject.flyerConfig?.provenance).toBe("user-edited");

    // Undo copy edit -> restores intake provenance & original headline while keeping custom colors
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().activeProject.flyerConfig?.headlineText).toBe(
      initialFlyer.headlineText,
    );
    expect(useStudioStore.getState().activeProject.flyerConfig?.provenance).toBe("intake");
    expect(useStudioStore.getState().activeProject.flyerConfig?.customAccentColor).toBe("#B45309");

    // Undo custom colors -> undo format -> undo layout
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().activeProject.flyerConfig?.customAccentColor).toBeUndefined();
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().activeProject.flyerConfig?.format).toBe(initialFlyer.format);
    useStudioStore.getState().undo();
    expect(useStudioStore.getState().activeProject.flyerConfig?.layoutId).toBe(
      initialFlyer.layoutId,
    );

    // Redo back through layout, format, custom colors, and copy edit
    useStudioStore.getState().redo();
    useStudioStore.getState().redo();
    useStudioStore.getState().redo();
    useStudioStore.getState().redo();
    const afterRedoFlyer = useStudioStore.getState().activeProject.flyerConfig!;
    expect(afterRedoFlyer.layoutId).toBe("triptych-stat-bar");
    expect(afterRedoFlyer.format).toBe("1:1");
    expect(afterRedoFlyer.customPaperColor).toBe("#F6F3EE");
    expect(afterRedoFlyer.headlineText).toBe("Vila Eksklusif Ubud — Siap Huni");
    expect(afterRedoFlyer.provenance).toBe("user-edited");

    // 5. switchStudioLanguage preserves user-edited flyerConfig
    useStudioStore.getState().switchStudioLanguage("en");
    const afterLangUserEdited = useStudioStore.getState().activeProject;
    expect(afterLangUserEdited.locale).toBe("en-US");
    expect(afterLangUserEdited.name).toBe("Villa Lumina — Single Flyer");
    expect(afterLangUserEdited.flyerConfig?.headlineText).toBe("Vila Eksklusif Ubud — Siap Huni");
    expect(afterLangUserEdited.flyerConfig?.provenance).toBe("user-edited");

    // regenerateFlyerConfig resets provenance to "intake" in active EN locale while keeping styling
    useStudioStore.getState().regenerateFlyerConfig();
    const regeneratedEn = useStudioStore.getState().activeProject.flyerConfig!;
    expect(regeneratedEn.provenance).toBe("intake");
    expect(regeneratedEn.ctaText).toBe("Book Private Viewing");
    expect(regeneratedEn.priceText).toBe("$445,000");
    expect(regeneratedEn.layoutId).toBe("triptych-stat-bar");
    expect(regeneratedEn.format).toBe("1:1");
    expect(regeneratedEn.customAccentColor).toBe("#B45309");

    // switchStudioLanguage translates non-edited flyerConfig back to Indonesian
    useStudioStore.getState().switchStudioLanguage("id");
    const translatedId = useStudioStore.getState().activeProject;
    expect(translatedId.locale).toBe("id-ID");
    expect(translatedId.name).toBe("Villa Lumina — Brosur Satu Halaman");
    expect(translatedId.flyerConfig?.provenance).toBe("intake");
    expect(translatedId.flyerConfig?.ctaText).toBe("Jadwalkan Survei");
    expect(translatedId.flyerConfig?.priceText).toBe("Rp 6,8 M");
    expect(translatedId.flyerConfig?.layoutId).toBe("triptych-stat-bar");

    // 6. duplicateProjectAsKind(id, "flyer") clones Reel into separate Flyer project with "— Flyer" suffix
    const sourceReel = await studioBridge.loadProject("demo-villa-lumina");
    expect(sourceReel?.projectKind).toBe("reel");
    const countBefore = useStudioStore.getState().projects.length;

    await store.duplicateProjectAsKind("demo-villa-lumina", "flyer");
    const clonedFlyerState = useStudioStore.getState();
    const clonedFlyer = clonedFlyerState.activeProject;
    expect(clonedFlyerState.projects.length).toBe(countBefore + 1);
    expect(clonedFlyer.id).not.toBe("demo-villa-lumina");
    expect(clonedFlyer.projectKind).toBe("flyer");
    expect(clonedFlyer.name.endsWith("— Flyer")).toBe(true);
    expect(clonedFlyerState.activeWorkspace).toBe("flyer");
    expect(clonedFlyerState.activeFlyerStep).toBe("design");
    expect(clonedFlyer.flyerConfig).toBeDefined();
    expect(clonedFlyer.propertySpec.title).toBe(sourceReel!.propertySpec.title);
    expect(clonedFlyer.assets.map((a) => a.id)).toEqual(sourceReel!.assets.map((a) => a.id));
    expect(clonedFlyerState.projectMeta[clonedFlyer.id]?.projectKind).toBe("flyer");

    // 7. exportFlyerBundle produces all 6 deliverables with valid binary headers
    expect(clonedFlyer.flyerConfig?.format).toBe("4:5");
    const bundleFiles = await useStudioStore.getState().exportFlyerBundle({
      includePng: true,
      include4x5: true,
      include1x1: true,
      include9x16: true,
      includePdf: true,
      includeCaptionTxt: true,
    });
    const afterExport = useStudioStore.getState();
    expect(afterExport.isExportingFlyer).toBe(false);
    expect(afterExport.busyMessage).toBeNull();
    expect(bundleFiles.map((f) => f.fileName)).toEqual([
      "Poster-4x5.png",
      "Poster-4x5.jpg",
      "Poster-1x1.jpg",
      "Poster-9x16.jpg",
      "Flyer-OneSheet.pdf",
      "Caption-Sosmed.txt",
    ]);
    expect(afterExport.lastFlyerFiles.map((f) => f.fileName)).toEqual(
      bundleFiles.map((f) => f.fileName),
    );

    const pngBytes = new Uint8Array(await bundleFiles[0].blob.arrayBuffer());
    expect(Array.from(pngBytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);

    const jpgBytes = new Uint8Array(await bundleFiles[1].blob.arrayBuffer());
    expect(Array.from(jpgBytes.slice(0, 2))).toEqual([0xff, 0xd8]);

    const pdfHeader = new TextDecoder().decode(
      new Uint8Array(await bundleFiles[4].blob.arrayBuffer()).slice(0, 8),
    );
    expect(pdfHeader).toBe("%PDF-1.4");

    const captionText = await bundleFiles[5].blob.text();
    expect(captionText).toContain("Villa Lumina");

    // Quick exports & ZIP download run cleanly in headless environment
    await useStudioStore.getState().exportFlyerQuick("png");
    expect(useStudioStore.getState().isExportingFlyer).toBe(false);
    expect(useStudioStore.getState().toast?.kind).toBe("success");
    await useStudioStore.getState().exportFlyerQuick("jpg");
    await useStudioStore.getState().exportFlyerQuick("pdf");
    useStudioStore.getState().downloadFlyerFile(bundleFiles[0]);
    expect(useStudioStore.getState().toast?.kind).toBe("success");
    await useStudioStore.getState().downloadFlyerZip();
    expect(useStudioStore.getState().toast?.kind).toBe("success");

    // 8. Bilingual EN/ID i18n copy covers all Single Flyer keys, 9 layouts, 6 campaign tags, and 3 formats
    for (const lang of ["en", "id"] as const) {
      const copy = getUiCopy(lang);
      expect(copy.workspaces.flyerStudio).toBe(lang === "id" ? "Studio Flyer" : "Flyer Studio");
      expect(copy.flyerSteps).toEqual(
        lang === "id"
          ? { intake: "01 Info & Foto", design: "02 Desain Poster", export: "03 Ekspor Poster" }
          : { intake: "01 Listing & Photos", design: "02 Poster Design", export: "03 Export Poster" },
      );
      expect(copy.home.flyerStudioBadge).toBeTruthy();
      expect(copy.home.flyerStudioTitle).toBeTruthy();
      expect(copy.home.flyerStudioDesc).toBeTruthy();
      expect(copy.home.createFlyerCta).toBeTruthy();
      expect(copy.home.tryDemoFlyer).toBeTruthy();
      expect(copy.home.filterFlyers).toBeTruthy();
      expect(copy.home.kindFlyer).toBeTruthy();
      expect(copy.home.openInFlyer).toBeTruthy();
      expect(copy.home.duplicateAsFlyer).toBeTruthy();
      expect(copy.home.duplicateAsReel).toBeTruthy();
      expect(copy.home.duplicateAsCarousel).toBeTruthy();
      expect(copy.projectsDrawer.newFlyer).toBeTruthy();
      expect(copy.projectsDrawer.filterFlyers).toBeTruthy();
      expect(Object.keys(copy.flyer.formats).sort()).toEqual(["1:1", "4:5", "9:16"]);
      expect(Object.keys(copy.flyer.campaignTags).sort()).toEqual([...FLYER_CAMPAIGN_TAGS].sort());
      expect(Object.keys(copy.flyer.layouts).sort()).toEqual([...FLYER_LAYOUT_IDS].sort());
      for (const layoutMeta of Object.values(copy.flyer.layouts)) {
        expect(layoutMeta.title).toBeTruthy();
        expect(layoutMeta.badge).toBeTruthy();
      }
      expect(copy.flyer.designTitle).toBeTruthy();
      expect(copy.flyer.exportTitle).toBeTruthy();
      expect(copy.flyer.quickPng).toBeTruthy();
      expect(copy.flyer.quickJpg).toBeTruthy();
      expect(copy.flyer.quickPdf).toBeTruthy();
      expect(copy.flyer.renderPackCta).toBeTruthy();
      expect(copy.flyer.downloadAllZip).toBeTruthy();
      expect(copy.flyer.stageBadge).toBeTruthy();
      expect(copy.flyer.stageFocalHint).toBeTruthy();
    }

    // 9. Confirm default loadDemoProject("id-ID") still reloads "demo-villa-lumina" ("reel")
    await store.loadDemoProject("id-ID");
    expect(useStudioStore.getState().activeProject.id).toBe("demo-villa-lumina");
    expect(useStudioStore.getState().activeProject.projectKind).toBe("reel");
    expect(useStudioStore.getState().activeWorkspace).toBe("reel");
  });

  it("warns on empty pasted script without calling AI/offline planner, and keeps 1-line pasted script as hook without stale hookVariants overwrite", async () => {
    const store = useStudioStore.getState();
    const originalSceneIds = store.activeProject.scenes.map((s) => s.id);
    const planSpy = vi.spyOn(studioBridge, "generateCreativePlan");

    // 1. Empty/whitespace pasted script in EN -> warning toast, zero scenes mutated, planner never called
    store.setUiLanguage("en");
    store.updateConcept({ mode: "script", pastedScript: "   \n  \n " });
    await store.craftStoryboard();
    expect(planSpy).not.toHaveBeenCalled();
    expect(useStudioStore.getState().toast?.kind).toBe("warning");
    expect(useStudioStore.getState().toast?.message).toBe(getUiCopy("en").toasts.emptyPastedScript);
    expect(useStudioStore.getState().activeProject.scenes.map((s) => s.id)).toEqual(
      originalSceneIds,
    );

    // Localized ID warning toast on empty pasted script
    store.setUiLanguage("id");
    await store.craftStoryboard();
    expect(useStudioStore.getState().toast?.kind).toBe("warning");
    expect(useStudioStore.getState().toast?.message).toBe(getUiCopy("id").toasts.emptyPastedScript);

    // 2. 1-line pasted script -> beatRole is "hook" (not "cta-end-card") & stale hookVariants cleared so old hooks never overwrite Scene 1
    store.setUiLanguage("en");
    const customLine = "Private courtyard residence in Ubud steps from emerald rice terraces.";
    expect(useStudioStore.getState().activeProject.hookVariants.length).toBe(3);
    store.updateConcept({ mode: "script", pastedScript: customLine });
    await store.craftStoryboard();

    const afterSingle = useStudioStore.getState();
    expect(planSpy).not.toHaveBeenCalled();
    expect(afterSingle.activeProject.scenes.length).toBe(1);
    expect(afterSingle.activeProject.scenes[0].beatRole).toBe("hook");
    expect(afterSingle.activeProject.scenes[0].blockType).toBe("hook-classic");
    expect(afterSingle.activeProject.scenes[0].spokenText).toBe(customLine);
    expect(afterSingle.activeProject.hookVariants).toEqual([]);
    expect(afterSingle.activeProject.activeHookId).toBe("A");
    const cueTexts = afterSingle.activeProject.captionCues.map((c) => c.text).join(" ");
    expect(cueTexts).toContain("Private courtyard residence in Ubud");
  });

  it("does not leave a zombie activeProject when deleting the active or last project", async () => {
    const store = useStudioStore.getState();
    await store.createNewCarouselProject();
    const secondId = useStudioStore.getState().activeProject.id;

    // Seed undo stack and stale export caches on active project before deleting
    store.updatePropertySpec({ location: "Canggu, Bali" });
    await store.exportCarouselBundle({ include4x5: true, include9x16: false, includePdf: false });
    expect(useStudioStore.getState().canUndo).toBe(true);
    expect(useStudioStore.getState().lastCarouselFiles.length).toBeGreaterThan(0);

    // Delete active project while demo-villa-lumina remains -> switches cleanly to remaining project & clears caches/history
    await store.deleteProject(secondId);
    const afterDeleteFirst = useStudioStore.getState();
    expect(afterDeleteFirst.activeProject.id).toBe("demo-villa-lumina");
    expect(afterDeleteFirst.activeWorkspace).toBe("reel");
    expect(afterDeleteFirst.projects.some((p) => p.id === secondId)).toBe(false);
    expect(afterDeleteFirst.canUndo).toBe(false);
    expect(afterDeleteFirst.lastCarouselFiles).toEqual([]);
    expect(await studioBridge.loadProject(secondId)).toBeNull();

    // Delete the final remaining project -> navigates to "home" with fresh blank ID so edits never resurrect deleted ID
    await store.deleteProject("demo-villa-lumina");
    const afterDeleteLast = useStudioStore.getState();
    expect(afterDeleteLast.projects).toEqual([]);
    expect(afterDeleteLast.activeWorkspace).toBe("home");
    expect(afterDeleteLast.activeProject.id).not.toBe("demo-villa-lumina");

    store.updatePropertySpec({ location: "Seminyak, Bali" });
    await new Promise((r) => setTimeout(r, 20));
    expect(await studioBridge.loadProject("demo-villa-lumina")).toBeNull();
  });

  it("removeAsset heals carouselDeck slide assetId and secondaryAssetIds while preserving extra user-added slides", () => {
    const store = useStudioStore.getState();
    const deckBefore = store.activeProject.carouselDeck!;
    const heroAssetId = deckBefore.slides[0].assetId!;
    expect(heroAssetId).toBeTruthy();

    // Add a custom slide referencing the asset that will be deleted
    store.addCarouselSlide(deckBefore.slides[0].id);
    const customSlideId = useStudioStore.getState().selectedCarouselSlideId!;
    store.updateCarouselSlide(customSlideId, {
      assetId: heroAssetId,
      focalPoint: { x: 0.2, y: 0.8 },
    });
    const slideCountBefore = useStudioStore.getState().activeProject.carouselDeck!.slides.length;

    store.removeAsset(heroAssetId);

    const afterRemove = useStudioStore.getState().activeProject;
    const validIds = new Set(afterRemove.assets.map((a) => a.id));
    expect(validIds.has(heroAssetId)).toBe(false);

    const deckAfter = afterRemove.carouselDeck!;
    expect(deckAfter.slides.length).toBe(slideCountBefore);
    expect(deckAfter.slides.some((sl) => sl.id === customSlideId)).toBe(true);
    for (const slide of deckAfter.slides) {
      if (slide.assetId) {
        expect(validIds.has(slide.assetId)).toBe(true);
        expect(slide.assetId).not.toBe(heroAssetId);
      }
      if (slide.secondaryAssetIds) {
        for (const secId of slide.secondaryAssetIds) {
          expect(validIds.has(secId)).toBe(true);
          expect(secId).not.toBe(heroAssetId);
        }
        expect(new Set(slide.secondaryAssetIds).size).toBe(slide.secondaryAssetIds.length);
      }
    }
    const healedCustom = deckAfter.slides.find((sl) => sl.id === customSlideId)!;
    expect(healedCustom.assetId).not.toBe(heroAssetId);
    expect(healedCustom.focalPoint).not.toEqual({ x: 0.2, y: 0.8 });
  });

  it("createNewFlyerProject closes any open drawer and uses migrated byok.geminiTtsModel", async () => {
    const store = useStudioStore.getState();
    store.updateByok({ geminiTtsModel: "gemini-3.8-flash-lite-tts" });
    store.setDrawer("brand-kit");
    expect(useStudioStore.getState().activeDrawer).toBe("brand-kit");

    await store.createNewFlyerProject("Residence Kemang");
    const next = useStudioStore.getState();
    expect(next.activeDrawer).toBeNull();
    expect(next.activeWorkspace).toBe("flyer");
    expect(next.activeProject.voiceConfig.model).toBe("gemini-3.8-flash-lite-tts");
  });

  it("emits localized warning toasts with reason on TTS and AI Director fallback instead of fake green success", async () => {
    const store = useStudioStore.getState();
    store.saveProviderKey("gemini", "AIza-fake-key-for-fallback-test");
    store.updateByok({
      activeCreativeProvider: "gemini",
      activeVoiceProvider: "gemini",
    });

    // 1. TTS fallback with fallbackReason -> warning toast containing exact reason (EN & ID)
    const baseProject = useStudioStore.getState().activeProject;
    vi.spyOn(studioBridge, "synthesizeVoice").mockResolvedValue({
      cacheKey: "fallback_cache_key_1",
      modelUsed: "demo-synth-tts-fallback",
      audioFormat: "wav",
      sampleRateHz: 24000,
      totalDurationMs: 12000,
      audioBase64: "UklGRg==",
      sceneTimings: baseProject.scenes.map((sc, i) => ({
        sceneId: sc.id,
        startMs: i * 2000,
        endMs: (i + 1) * 2000,
      })),
      captionCues: [],
      timingMode: "estimated",
      fallbackReason: "HTTP 403 API key invalid",
    });

    store.setUiLanguage("en");
    await store.generateVoiceover();
    const enToast = useStudioStore.getState().toast;
    expect(enToast?.kind).toBe("warning");
    expect(enToast?.message).toContain("HTTP 403 API key invalid");

    store.setUiLanguage("id");
    await store.generateVoiceover();
    const idToast = useStudioStore.getState().toast;
    expect(idToast?.kind).toBe("warning");
    expect(idToast?.message).toContain("HTTP 403 API key invalid");
    expect(idToast?.message).toContain("gagal");

    // 2. AI Director fallback -> merges plan.warnings into intakeWarnings & emits warning toast
    vi.spyOn(studioBridge, "generateCreativePlan").mockResolvedValue({
      archetype: baseProject.archetype,
      lookId: baseProject.lookId,
      scenes: baseProject.scenes,
      hookVariants: baseProject.hookVariants,
      voiceStylePrompt: baseProject.voiceConfig.stylePrompt,
      socialCaptionText: baseProject.socialCaptionText,
      hashtags: baseProject.hashtags,
      usedModel: "demo-offline-planner",
      warnings: [
        {
          code: "AI_DIRECTOR_FALLBACK_DEMO",
          severity: "warning",
          message: "HTTP 400 unsupported model parameter",
        },
      ],
    });

    store.setUiLanguage("en");
    store.updateConcept({ mode: "ai" });
    await store.craftStoryboard();
    const afterPlan = useStudioStore.getState();
    expect(afterPlan.toast?.kind).toBe("warning");
    expect(afterPlan.toast?.message).toContain("HTTP 400 unsupported model parameter");
    expect(afterPlan.intakeWarnings.some((w) => w.code === "AI_DIRECTOR_FALLBACK_DEMO")).toBe(true);

    store.clearProviderKey("gemini");
  });

  it("verifies Gemini API key before saving or reporting connected, preventing fake green success on 401/403", async () => {
    const store = useStudioStore.getState();
    const verifySpy = vi.spyOn(studioBridge, "verifyProviderKey").mockResolvedValue({
      ok: false,
      message: "gemini connection failed (HTTP 401).",
      detail: "API key not valid",
    });
    const listSpy = vi.spyOn(studioBridge, "listFreeModels");

    const saved = await store.saveApiKey("AIza-invalid-key-0000");
    expect(saved).toBe(false);
    expect(verifySpy).toHaveBeenCalledWith("gemini", "AIza-invalid-key-0000");
    expect(useStudioStore.getState().apiConnectionStatus).toBe("error");
    expect(useStudioStore.getState().toast?.kind).toBe("error");
    expect(useStudioStore.getState().byok.geminiApiKey).toBe("");
    expect(useStudioStore.getState().busyMessage).toBeNull();

    // Even if a bad key was stored directly via saveProviderKey, testApiKeyConnection rejects it without listing curated fallback models
    store.saveProviderKey("gemini", "AIza-invalid-key-0000");
    const connected = await store.testApiKeyConnection();
    expect(connected).toBe(false);
    expect(listSpy).not.toHaveBeenCalled();
    expect(useStudioStore.getState().apiConnectionStatus).toBe("error");
    expect(useStudioStore.getState().toast?.kind).toBe("error");
    expect(useStudioStore.getState().busyMessage).toBeNull();

    store.clearProviderKey("gemini");
  });

  it("guards concurrent generation, ignores stale results after switching project, and catches audio audition errors", async () => {
    const store = useStudioStore.getState();
    const demoId = store.activeProject.id;

    let resolveDeferred!: (val: Awaited<ReturnType<typeof studioBridge.synthesizeVoice>>) => void;
    const synthSpy = vi.spyOn(studioBridge, "synthesizeVoice").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDeferred = resolve;
        }),
    );

    const firstCall = store.generateVoiceover();
    const secondCall = store.generateVoiceover(); // re-entrant call ignored
    expect(synthSpy).toHaveBeenCalledTimes(1);

    // Switch project mid-generation
    await store.createNewProject();
    const newProjectId = useStudioStore.getState().activeProject.id;
    expect(newProjectId).not.toBe(demoId);

    resolveDeferred({
      cacheKey: "stale_voice_cache",
      modelUsed: "demo-synth-tts",
      audioFormat: "wav",
      sampleRateHz: 24000,
      totalDurationMs: 5000,
      audioBase64: "UklGRg==",
      sceneTimings: [],
      captionCues: [],
      timingMode: "estimated",
    });
    await Promise.all([firstCall, secondCall]);

    // Newly opened project was NOT overwritten by stale demo voiceover
    expect(useStudioStore.getState().activeProject.id).toBe(newProjectId);
    expect(useStudioStore.getState().activeProject.voiceResult).toBeUndefined();
    expect(useStudioStore.getState().busyMessage).toBeNull();

    // Audio audition errors reset flags cleanly and show error toast
    vi.spyOn(studioAudioMixer, "startAudition").mockRejectedValue(new Error("AudioContext blocked"));
    await store.previewBgmTrack("luxury-calm-01");
    expect(useStudioStore.getState().previewingTrackId).toBeNull();
    expect(useStudioStore.getState().toast?.kind).toBe("error");

    await store.toggleAudioAudition();
    expect(useStudioStore.getState().isAuditioningAudio).toBe(false);
    expect(useStudioStore.getState().isAudioDucked).toBe(false);
    expect(useStudioStore.getState().toast?.kind).toBe("error");
  });

  it("protects ai-director scenes & customized demo propertySpec on language switch, ignores stale voice timings on angle regen, and preserves Vision focalPoint when analysis is undefined", async () => {
    const store = useStudioStore.getState();

    // 1. Stale voice timings are not reused when angle regeneration changes spokenText on same scene IDs
    await store.generateVoiceover();
    const oldCueText = useStudioStore.getState().activeProject.captionCues[0]?.text ?? "";
    const sameIdScenes = useStudioStore.getState().activeProject.scenes.map((sc, idx) =>
      idx === 0
        ? {
            ...sc,
            spokenText: "Brand new angle opening headline narration.",
            normalizedSpokenText: "Brand new angle opening headline narration.",
          }
        : sc,
    );
    const prevHooks = useStudioStore.getState().activeProject.hookVariants;
    vi.spyOn(studioBridge, "generateCreativePlan").mockResolvedValueOnce({
      archetype: store.activeProject.archetype,
      lookId: store.activeProject.lookId,
      scenes: sameIdScenes,
      hookVariants: prevHooks.map((h) =>
        h.id === "A"
          ? {
              ...h,
              spokenText: "Brand new angle opening headline narration.",
              normalizedSpokenText: "Brand new angle opening headline narration.",
            }
          : h,
      ),
      voiceStylePrompt: store.activeProject.voiceConfig.stylePrompt,
      socialCaptionText: "Updated social caption",
      hashtags: ["#villa"],
      warnings: [],
      usedModel: "gemini-4-hydrogen",
    });
    await store.craftStoryboard({ nextAngle: true });
    const afterAngle = useStudioStore.getState().activeProject;
    expect(afterAngle.invalidationState.voiceStale).toBe(true);
    const newCueText = afterAngle.captionCues.map((c) => c.text).join(" ");
    expect(newCueText).toContain("Brand new angle opening");
    expect(afterAngle.captionCues[0]?.text).not.toBe(oldCueText);

    // 2. Customized demo propertySpec is NOT overwritten by switchStudioLanguage
    await store.loadDemoProject("id-ID");
    store.updatePropertySpec({
      title: "Custom Villa Horizon",
      priceDisplay: "Rp 9,9 M",
    });
    store.switchStudioLanguage("en");
    expect(useStudioStore.getState().activeProject.propertySpec.title).toBe("Custom Villa Horizon");
    expect(useStudioStore.getState().activeProject.propertySpec.priceDisplay).toBe("Rp 9,9 M");

    // 3. Paid ai-director scenes are preserved on switchStudioLanguage & normalizedSpokenText recomputed
    await store.loadDemoProject("id-ID");
    useStudioStore.setState((s) => ({
      activeProject: {
        ...s.activeProject,
        scenes: s.activeProject.scenes.map((sc, i) =>
          i === 0
            ? {
                ...sc,
                spokenText: "Exclusive paid AI script 250 m2.",
                normalizedSpokenText: "stale-normalized-value",
                headlineText: "Paid AI Headline",
                provenance: "ai-director" as const,
              }
            : sc,
        ),
      },
    }));
    store.switchStudioLanguage("en");
    const afterAiLang = useStudioStore.getState().activeProject;
    expect(afterAiLang.scenes[0].headlineText).toBe("Paid AI Headline");
    expect(afterAiLang.scenes[0].provenance).toBe("ai-director");
    expect(afterAiLang.scenes[0].normalizedSpokenText).not.toBe("stale-normalized-value");

    // 4. analyzeAssetsWithVision preserves insight.focalPoint even when asset.analysis is undefined
    const targetAsset = afterAiLang.assets[0];
    useStudioStore.setState((s) => ({
      activeProject: {
        ...s.activeProject,
        assets: s.activeProject.assets.map((a, i) =>
          i === 0 ? { ...a, analysis: undefined } : a,
        ),
      },
    }));
    vi.spyOn(studioBridge, "analyzeAssetsWithVision").mockResolvedValueOnce({
      insights: [
        {
          assetId: targetAsset.id,
          inferredCategory: "pool",
          focalPoint: { x: 0.72, y: 0.31 },
          visualHighlight: "Infinity pool edge",
        },
      ],
      recommendedOrderAssetIds: afterAiLang.assets.map((a) => a.id),
      usedModel: "gemini-4-hydrogen",
    });
    await store.analyzeAssetsWithVision();
    const updatedAsset = useStudioStore
      .getState()
      .activeProject.assets.find((a) => a.id === targetAsset.id);
    expect(updatedAsset?.inferredCategory).toBe("pool");
    expect(updatedAsset?.analysis?.focalPoint).toEqual({ x: 0.72, y: 0.31 });
  });

  it("handles IndexedDB bootstrap failures gracefully, strips dead blob URLs & switches workspace on backup import, skips paid voice cost without API key, and rehydrates persisted media blobs", async () => {
    const store = useStudioStore.getState();

    // 1. Paid voice engine with NO API key estimates $0 demo cost
    const noKeyEst = computeProjectCostEstimate(store.activeProject, {
      ...createDefaultByokSettings(),
      activeVoiceProvider: "elevenlabs",
      elevenlabsApiKey: "",
    });
    expect(noKeyEst.voice.isOffline).toBe(true);
    expect(noKeyEst.voice.estimatedUsd).toBe(0);
    expect(noKeyEst.totals.elevenLabsCredits).toBe(0);

    // 2. importProjectBackup strips dead blob: URLs without stored blobs & switches workspace to projectKind
    const flyerDemo = structuredClone(store.activeProject);
    flyerDemo.id = "imported_flyer_backup";
    flyerDemo.projectKind = "flyer";
    flyerDemo.assets[0] = {
      ...flyerDemo.assets[0],
      previewUrl: "blob:http://localhost:5173/dead-asset-uuid",
    };
    flyerDemo.customBgmTrack = {
      id: "custom_dead_bgm",
      title: "Dead Track",
      mood: "luxury-calm",
      bpm: 100,
      durationMs: 10000,
      license: "user-upload",
      urlOrPath: "blob:http://localhost:5173/dead-bgm-uuid",
      beatTimestampsMs: [0, 600],
    };
    flyerDemo.bgmTrackId = "custom_dead_bgm";
    await store.importProjectBackup(serializeProjectBackupJson(flyerDemo));

    const afterImport = useStudioStore.getState();
    expect(afterImport.activeWorkspace).toBe("flyer");
    expect(afterImport.activeProject.assets[0].previewUrl).toBeUndefined();
    expect(afterImport.activeProject.customBgmTrack).toBeUndefined();
    expect(afterImport.activeProject.bgmTrackId).toBe("luxury-calm-01");

    // 3. bootstrap() survives blocked IndexedDB without leaving initialized: false
    useStudioStore.setState({ initialized: false });
    vi.spyOn(studioBridge, "listProjects").mockRejectedValueOnce(new Error("IndexedDB blocked"));
    await store.bootstrap();
    expect(useStudioStore.getState().initialized).toBe(true);
    expect(useStudioStore.getState().saveState).toBe("error");
    expect(useStudioStore.getState().toast?.kind).toBe("warning");

    // 4. Bridge rehydrates stale blob: URLs when mediaBlobs store returns stored Blobs
    const memBlobs = new Map<string, Blob>();
    const baseMemStore = new BrowserProjectStore({ forceMemory: true }) as BrowserProjectStore & {
      putMediaBlob: (k: string, b: Blob) => Promise<void>;
      getMediaBlob: (k: string) => Promise<Blob | null>;
      deleteMediaBlob: (k: string) => Promise<void>;
    };
    baseMemStore.putMediaBlob = async (k, b) => {
      memBlobs.set(k, b);
    };
    baseMemStore.getMediaBlob = async (k) => memBlobs.get(k) ?? null;
    baseMemStore.deleteMediaBlob = async (k) => {
      memBlobs.delete(k);
    };
    const bridge = createStudioBridge(baseMemStore);
    const proj = structuredClone(useStudioStore.getState().activeProject);
    proj.id = "blob_rehydrate_proj";
    proj.assets[0] = {
      ...proj.assets[0],
      previewUrl: "blob:http://localhost:5173/old-session-photo",
    };
    proj.customBgmTrack = {
      id: "custom_live_bgm",
      title: "Saved Track",
      mood: "luxury-calm",
      bpm: 96,
      durationMs: 8000,
      license: "user-upload",
      urlOrPath: "blob:http://localhost:5173/old-session-bgm",
      beatTimestampsMs: [0, 625],
    };
    await bridge.putMediaBlob(
      getMediaAssetBlobKey(proj.assets[0]),
      new Blob(["img-bytes"], { type: "image/jpeg" }),
    );
    await bridge.putMediaBlob(
      getCustomBgmBlobKey("custom_live_bgm"),
      new Blob(["bgm-bytes"], { type: "audio/wav" }),
    );
    await bridge.saveProject(proj);

    const reloaded = await bridge.loadProject("blob_rehydrate_proj");
    expect(reloaded?.assets[0].previewUrl).toMatch(/^blob:/);
    expect(reloaded?.assets[0].previewUrl).not.toBe("blob:http://localhost:5173/old-session-photo");
    expect(reloaded?.customBgmTrack?.urlOrPath).toMatch(/^blob:/);
    expect(reloaded?.customBgmTrack?.urlOrPath).not.toBe(
      "blob:http://localhost:5173/old-session-bgm",
    );
  });

  it("gates Reel steps progressively for blank projects and unlocks all steps for populated projects", async () => {
    const blank = createDefaultProjectState({
      id: "blank_reel",
      name: "Untitled Reel",
      locale: "en-US",
    });
    blank.propertySpec.title = "";
    blank.assets = [];
    blank.scenes = [];
    blank.shots = [];

    const blankEn = resolveReelStepAvailability(blank, false, "en");
    expect(blankEn.media).toEqual({ unlocked: true, completed: false });
    expect(blankEn.concept.unlocked).toBe(false);
    expect(blankEn.concept.lockReason).toContain("Step 01");
    expect(blankEn.scenes.unlocked).toBe(false);
    expect(blankEn.scenes.lockReason).toContain("Step 02");
    expect(blankEn.audio.unlocked).toBe(false);
    expect(blankEn.export.unlocked).toBe(false);

    const blankId = resolveReelStepAvailability(blank, false, "id");
    expect(blankId.concept.lockReason).toContain("langkah 01");
    expect(blankId.scenes.lockReason).toContain("langkah 02");

    // Title alone satisfies hasIntake -> unlocks Step 02, keeps 03/04/05 locked until storyboard exists
    const intakeTitleOnly = structuredClone(blank);
    intakeTitleOnly.propertySpec.title = "Rumah Menteng Asri";
    const step2Open = resolveReelStepAvailability(intakeTitleOnly, false, "en");
    expect(step2Open.media.completed).toBe(false);
    expect(step2Open.concept.unlocked).toBe(true);
    expect(step2Open.concept.lockReason).toBeUndefined();
    expect(step2Open.scenes.unlocked).toBe(false);
    expect(step2Open.audio.unlocked).toBe(false);
    expect(step2Open.export.unlocked).toBe(false);

    // Asset alone also satisfies hasIntake
    const intakeAssetOnly = structuredClone(blank);
    intakeAssetOnly.assets = [structuredClone(DEMO_VILLA_ASSETS[0])];
    expect(resolveReelStepAvailability(intakeAssetOnly, false, "en").concept.unlocked).toBe(true);

    // Populated Villa Lumina demo unlocks all 5 steps and tracks voice staleness & verified export
    await useStudioStore.getState().loadDemoProject("en-US", "reel");
    const demo = structuredClone(useStudioStore.getState().activeProject);
    const demoAvail = resolveReelStepAvailability(demo, false, "en");
    expect(demoAvail.media).toEqual({ unlocked: true, completed: true });
    expect(demoAvail.concept).toEqual({ unlocked: true, completed: true });
    expect(demoAvail.scenes).toEqual({ unlocked: true, completed: true });
    expect(demoAvail.audio.unlocked).toBe(true);
    expect(demoAvail.export).toEqual({ unlocked: true, completed: false });

    demo.invalidationState.voiceStale = true;
    expect(resolveReelStepAvailability(demo, true, "en").audio.completed).toBe(false);
    expect(resolveReelStepAvailability(demo, true, "en").export.completed).toBe(true);
  });

  it("gates Carousel steps progressively for blank vs populated decks", async () => {
    const blank = createDefaultProjectState({
      id: "blank_car",
      name: "Untitled Carousel",
      locale: "en-US",
    });
    blank.propertySpec.title = "   ";
    blank.assets = [];
    blank.carouselDeck = undefined;

    const blankEn = resolveCarouselStepAvailability(blank, false, "en");
    expect(blankEn.intake).toEqual({ unlocked: true, completed: false });
    expect(blankEn.design.unlocked).toBe(false);
    expect(blankEn.design.lockReason).toContain("Step 01");
    expect(blankEn.export.unlocked).toBe(false);
    expect(blankEn.export.lockReason).toContain("slides");

    const blankId = resolveCarouselStepAvailability(blank, false, "id");
    expect(blankId.design.lockReason).toContain("langkah 01");
    expect(blankId.export.lockReason).toContain("slide");

    // Adding title unlocks design, but export stays locked without slides
    const withTitle = structuredClone(blank);
    withTitle.propertySpec.title = "Villa Ubud";
    const mid = resolveCarouselStepAvailability(withTitle, false, "en");
    expect(mid.design).toEqual({ unlocked: true, completed: false });
    expect(mid.export.unlocked).toBe(false);

    // Demo carousel unlocks all 3 steps
    await useStudioStore.getState().loadDemoProject("en-US", "carousel");
    const demoCar = useStudioStore.getState().activeProject;
    const ready = resolveCarouselStepAvailability(demoCar, true, "en");
    expect(ready.intake).toEqual({ unlocked: true, completed: true });
    expect(ready.design).toEqual({ unlocked: true, completed: true });
    expect(ready.export).toEqual({ unlocked: true, completed: true });
  });

  it("gates Flyer steps progressively for blank vs designed posters", async () => {
    const blank = createDefaultProjectState({
      id: "blank_flyer",
      name: "Untitled Flyer",
      locale: "en-US",
    });
    blank.propertySpec.title = "";
    blank.assets = [];
    blank.flyerConfig = undefined;

    const blankEn = resolveFlyerStepAvailability(blank, false, "en");
    expect(blankEn.intake).toEqual({ unlocked: true, completed: false });
    expect(blankEn.design.unlocked).toBe(false);
    expect(blankEn.design.lockReason).toContain("Step 01");
    expect(blankEn.export.unlocked).toBe(false);
    expect(blankEn.export.lockReason).toContain("poster design");

    const blankId = resolveFlyerStepAvailability(blank, false, "id");
    expect(blankId.design.lockReason).toContain("langkah 01");
    expect(blankId.export.lockReason).toContain("desain poster");

    // Intake populated with blank headline unlocks design, keeps export locked
    const withTitle = structuredClone(blank);
    withTitle.propertySpec.title = "Cluster Senopati";
    withTitle.flyerConfig = {
      ...ensureProjectFlyerConfig(withTitle),
      headlineText: "   ",
    };
    const mid = resolveFlyerStepAvailability(withTitle, false, "en");
    expect(mid.design).toEqual({ unlocked: true, completed: false });
    expect(mid.export.unlocked).toBe(false);

    // Demo flyer unlocks all 3 steps
    await useStudioStore.getState().loadDemoProject("en-US", "flyer");
    const demoFlyer = useStudioStore.getState().activeProject;
    const ready = resolveFlyerStepAvailability(demoFlyer, true, "en");
    expect(ready.intake).toEqual({ unlocked: true, completed: true });
    expect(ready.design).toEqual({ unlocked: true, completed: true });
    expect(ready.export).toEqual({ unlocked: true, completed: true });

    // Confirm updated 8 theme pack descriptions exist in both EN and ID
    const enThemes = getUiCopy("en").carousel.themePacks;
    const idThemes = getUiCopy("id").carousel.themePacks;
    for (const pack of CAROUSEL_THEME_PACKS) {
      expect(enThemes[pack].title.length).toBeGreaterThan(0);
      expect(enThemes[pack].desc.length).toBeGreaterThan(0);
      expect(idThemes[pack].title.length).toBeGreaterThan(0);
      expect(idThemes[pack].desc.length).toBeGreaterThan(0);
    }
    expect(enThemes["bold-colorblock"].desc.toLowerCase()).toContain("indigo");
    expect(enThemes["monochrome-noir"].desc.toLowerCase()).toContain("dark obsidian");
    expect(idThemes["monochrome-noir"].desc.toLowerCase()).toContain("obsidian");
  });
});
