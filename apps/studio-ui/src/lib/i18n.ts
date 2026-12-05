import type {
  CarouselSlideLayout,
  CarouselSlideRole,
  CarouselThemePack,
  ColorGradePreset,
  CreativeArchetype,
  DesignBlockType,
  FlyerCampaignTag,
  FlyerFormatPreset,
  FlyerLayoutId,
  GraphicTextScale,
  KenBurnsMove,
  LookId,
  RoomCategory,
  SceneBeatRole,
  SoundFxPreset,
  TextZoneBand,
} from "@revs/shared-types";

export type UiLanguage = "en" | "id";

export function formatTimecode(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSeconds = safe / 1000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const tenths = Math.floor((safe % 1000) / 100);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatDurationShort(ms: number): string {
  const sec = Math.max(0.5, ms / 1000);
  return `${sec.toFixed(1)}s`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface UiCopy {
  brandName: string;
  modes: {
    media: string;
    concept: string;
    scenes: string;
    audio: string;
    export: string;
  };
  workspaces: {
    home: string;
    reelStudio: string;
    carouselStudio: string;
    flyerStudio: string;
    switchToCarousel: string;
    switchToReel: string;
    switchToFlyer: string;
    createMatchingCarouselBtn: string;
    createMatchingReelBtn: string;
    createMatchingFlyerBtn: string;
  };
  home: {
    eyebrow: string;
    heading: string;
    subtitle: string;
    reelCardBadge: string;
    reelCardTitle: string;
    reelCardDesc: string;
    continueReelBtn: string;
    newReelBtn: string;
    carouselCardBadge: string;
    carouselCardTitle: string;
    carouselCardDesc: string;
    openCarouselBtn: string;
    newCarouselBtn: string;
    flyerStudioBadge: string;
    flyerStudioTitle: string;
    flyerStudioDesc: string;
    createFlyerCta: string;
    tryDemoFlyer: string;
    projectsTitle: string;
    projectsSubtitle: string;
    editReelBtn: string;
    editCarouselBtn: string;
    openInFlyer: string;
    tryDemoBtn: string;
    tryDemoReelBtn: string;
    tryDemoCarouselBtn: string;
    importJsonBtn: string;
    scenesUnit: string;
    slidesUnit: string;
    filterAll: string;
    filterReels: string;
    filterCarousels: string;
    filterFlyers: string;
    reelTypeBadge: string;
    carouselTypeBadge: string;
    kindFlyer: string;
    cloneAsCarouselBtn: string;
    cloneAsReelBtn: string;
    duplicateAsReel: string;
    duplicateAsCarousel: string;
    duplicateAsFlyer: string;
  };
  carouselSteps: {
    intake: string;
    design: string;
    export: string;
  };
  flyerSteps: {
    intake: string;
    design: string;
    export: string;
  };
  topBar: {
    brandKit: string;
    geminiConnected: string;
    geminiDemo: string;
    projects: string;
    newProject: string;
    saved: string;
    saving: string;
    saveError: string;
    aiHub: string;
    aiConnectedCount: string;
    languageTooltip: string;
    undoTooltip: string;
    redoTooltip: string;
  };
  rooms: Record<RoomCategory, string>;
  looks: Record<LookId, { title: string; subtitle: string; badge: string }>;
  colorGrades: Record<ColorGradePreset, { label: string; desc: string }>;
  archetypes: Record<CreativeArchetype, { title: string; subtitle: string }>;
  beatRoles: Record<SceneBeatRole, string>;
  blocks: Record<DesignBlockType, string>;
  kenBurns: Record<KenBurnsMove, string>;
  media: {
    heading: string;
    subtitle: string;
    nextStyle: string;
    smartPasteTitle: string;
    smartPasteBtn: string;
    smartPastePlaceholder: string;
    extractBtn: string;
    loadTxtBtn: string;
    clearBtn: string;
    tabKeyFacts: string;
    tabHighlights: string;
    uploadDropTitle: string;
    uploadDropSub: string;
    uploadCompactPrompt: string;
    addFilesBtn: string;
    yourClips: string;
    aiVisionBtn: string;
    aiVisionRunning: string;
    warningsTitle: string;
    noClipsYet: string;
    removeClip: string;
    kprCalcBtn: string;
    kprCalcTitle: string;
    kprDpLabel: string;
    kprRateLabel: string;
    kprTenorLabel: string;
    kprMonthlyEst: string;
    kprApplyBtn: string;
    kprMissingPriceHint: string;
    fields: {
      propertyName: string;
      location: string;
      price: string;
      certificate: string;
      beds: string;
      baths: string;
      land: string;
      building: string;
      promo: string;
      primaryAccess: string;
      minutes: string;
      nearestLandmark: string;
      highlights: string;
      facilities: string;
      installment: string;
      whatsapp: string;
    };
  };
  concept: {
    heading: string;
    subtitle: string;
    liveLookTitle: string;
    liveLookBadge: string;
    customizeBrandBtn: string;
    colorGradeTitle: string;
    aspectRatioTitle: string;
    aspect916: string;
    aspect45: string;
    aspect169: string;
    generatorTitle: string;
    storyAngle: string;
    aiWriter: string;
    ownScript: string;
    briefLabel: string;
    briefPlaceholder: string;
    ownScriptLabel: string;
    ownScriptPlaceholder: string;
    videoLength: string;
    openingHooks: string;
    abHooksToggle: string;
    abHooksDesc: string;
    createStoryboardBtn: string;
    tryNewAngleBtn: string;
    manualEditsCaution: string;
    keepCurrentScenesBtn: string;
  };
  scenes: {
    heading: string;
    subtitle: string;
    rematchBtn: string;
    nextVoiceBtn: string;
    tabSuper: string;
    tabShots: string;
    tabScript: string;
    positionLabel: string;
    positions: Record<TextZoneBand, string>;
    layoutLabel: string;
    cleanVideoBanner: string;
    addHeadlineBtn: string;
    kickerLabel: string;
    headlineLabel: string;
    subheadlineLabel: string;
    badgeLabel: string;
    checklistLabel: string;
    specDockLabel: string;
    addSpecBtn: string;
    resetSpecsBtn: string;
    closingBrandBtn: string;
    qrToggleTitle: string;
    qrToggleSub: string;
    qrShown: string;
    qrHidden: string;
    shotsTitle: string;
    resetAutoBtn: string;
    addShotBtn: string;
    cameraMotionLabel: string;
    framingLabel: string;
    framingCover: string;
    framingFrosted: string;
    swapClipBtn: string;
    pinShotBtn: string;
    pinnedLabel: string;
    voiceScriptLabel: string;
    refreshVoiceBtn: string;
    phraseSyncLabel: string;
    phraseSyncHint: string;
    noScenesEmpty: string;
    addFirstSceneBtn: string;
    pacingLabel: string;
    pacingCalm: string;
    pacingBalanced: string;
    pacingFast: string;
    addSceneBtn: string;
    duplicateSceneBtn: string;
    deleteSceneBtn: string;
    focalPickerTitle: string;
    focalPickerHint: string;
    focalResetBtn: string;
    captionStyleTitle: string;
    captionStyleKaraoke: string;
    captionStyleSentence: string;
  };
  audio: {
    heading: string;
    subtitle: string;
    nextCarouselBtn: string;
    nextExportBtn: string;
    staleBannerText: string;
    refreshVoiceBtn: string;
    tabAiVoice: string;
    tabMyVoice: string;
    voiceEngineLabel: string;
    voiceEngineDemo: string;
    voiceEngineGemini: string;
    voiceEngineElevenLabs: string;
    voiceEngineOpenAi: string;
    voiceSelectLabel: string;
    voiceModelLabel: string;
    refreshVoicesBtn: string;
    connectProviderPrompt: string;
    speakingStyle: string;
    toneWarm: string;
    toneCalm: string;
    toneEnergetic: string;
    speakingSpeed: string;
    createVoiceBtn: string;
    pronunciationTitle: string;
    pronunciationFrom: string;
    pronunciationTo: string;
    addRuleBtn: string;
    recordMicBtn: string;
    stopRecBtn: string;
    uploadVoiceBtn: string;
    teleprompterTitle: string;
    whisperActiveBadge: string;
    musicTitle: string;
    musicSub: string;
    uploadMusicBtn: string;
    clearCustomMusicBtn: string;
    previewMixBtn: string;
    stopMixBtn: string;
    musicVolume: string;
    beatSyncBtn: string;
    sfxTitle: string;
    sfxSub: string;
    sfxLevels: Record<SoundFxPreset, string>;
    sampleBtn: string;
    stopSampleBtn: string;
    quotaRemainingPrefix: string;
  };
  carousel: {
    heading: string;
    subtitle: string;
    downloadPdfBtn: string;
    downloadZipBtn: string;
    nextExportBtn: string;
    regenerateBtn: string;
    formatLabel: string;
    format4x5: string;
    format9x16: string;
    textScaleLabel: string;
    textScales: Record<GraphicTextScale, string>;
    seamlessSplitLabel: string;
    seamlessSplitHint: string;
    slideCounterLabel: string;
    swipeHintLabel: string;
    addSlideBtn: string;
    duplicateSlideBtn: string;
    deleteSlideBtn: string;
    moveLeftBtn: string;
    moveRightBtn: string;
    tabCopyLayout: string;
    tabPhotoFraming: string;
    layoutLabel: string;
    positionLabel: string;
    kickerLabel: string;
    headlineLabel: string;
    subheadlineLabel: string;
    badgeLabel: string;
    specPairsLabel: string;
    listItemsLabel: string;
    assetPickerLabel: string;
    seamlessSlide2Notice: string;
    framingLabel: string;
    focalPickerLabel: string;
    prevSlideBtn: string;
    nextSlideBtn: string;
    slideRoles: Record<CarouselSlideRole, string>;
    themePackLabel: string;
    themePacks: Record<CarouselThemePack, { title: string; desc: string }>;
    customColorsLabel: string;
    paperColorLabel: string;
    blockColorLabel: string;
    accentColorLabel: string;
    syncBrandKitBtn: string;
    resetPaletteBtn: string;
    brandFooterLabel: string;
    multiPhotoPickerLabel: string;
    multiPhotoPickerHint: string;
    nextDesignBtn: string;
    nextExportPackBtn: string;
    backIntakeBtn: string;
    exportStepTitle: string;
    exportStepSubtitle: string;
    renderCarouselBtn: string;
    downloadCarouselZipBtn: string;
    readyFilesTitle: string;
    slideLayouts: Record<CarouselSlideLayout, { label: string; short: string }>;
  };
  flyer: {
    designTitle: string;
    designSubtitle: string;
    formatLabel: string;
    formats: Record<FlyerFormatPreset, string>;
    textScaleLabel: string;
    textScales: Record<GraphicTextScale, string>;
    campaignTagLabel: string;
    campaignTags: Record<FlyerCampaignTag, string>;
    regenerateCopy: string;
    colorStudioTitle: string;
    colorStudioHint: string;
    customPaper: string;
    customBlock: string;
    customAccent: string;
    resetColors: string;
    layoutGalleryTitle: string;
    layoutGalleryHint: string;
    layouts: Record<FlyerLayoutId, { title: string; badge: string }>;
    copyInspectorTitle: string;
    kickerLabel: string;
    headlineLabel: string;
    subheadlineLabel: string;
    priceLabel: string;
    installmentLabel: string;
    badgeLabel: string;
    ctaLabel: string;
    photosTitle: string;
    heroPhotoLabel: string;
    secondaryPhotosLabel: string;
    secondaryPhotosHint: string;
    emptySlot: string;
    fitModeLabel: string;
    fitCover: string;
    fitFrosted: string;
    focalHint: string;
    showBrandFooter: string;
    showWhatsappQr: string;
    specsAccordionTitle: string;
    specLabelPlaceholder: string;
    specValuePlaceholder: string;
    featuresAccordionTitle: string;
    featurePlaceholder: string;
    pinsAccordionTitle: string;
    pinLabelPlaceholder: string;
    pinTimePlaceholder: string;
    addPin: string;
    removeItem: string;
    backToIntake: string;
    nextToExport: string;
    stageBadge: string;
    stageFocalHint: string;
    exportTitle: string;
    exportSubtitle: string;
    quickExportTitle: string;
    quickPng: string;
    quickJpg: string;
    quickPdf: string;
    packTitle: string;
    packHint: string;
    includePng: string;
    include4x5: string;
    include1x1: string;
    include9x16: string;
    includePdf: string;
    includeCaptionTxt: string;
    renderPackCta: string;
    renderingLabel: string;
    downloadAllZip: string;
    renderedFilesTitle: string;
    downloadFile: string;
    noFilesYet: string;
    captionCardTitle: string;
    copyCaption: string;
    copiedCaption: string;
    backToDesign: string;
  };
  export: {
    heading: string;
    subtitle: string;
    fastExportReady: string;
    standardExportReady: string;
    preflightMedia: string;
    preflightVoice: string;
    preflightWhatsapp: string;
    preflightSynced: string;
    preflightRefresh: string;
    preflightSetup: string;
    preflightMissingWa: string;
    includeLabel: string;
    deliverables: Record<
      "master" | "hooks" | "clean" | "cover" | "caption",
      { title: string; desc: string }
    >;
    exportBtn: string;
    exportingBtn: string;
    cancelBtn: string;
    readyToDownload: string;
    downloadAllBtn: string;
    saveBtn: string;
    socialCaptionTitle: string;
    copyCaptionBtn: string;
    copiedBtn: string;
    captionTextLabel: string;
    hashtagsLabel: string;
    aspectFormatLabel: string;
    subtitlesSrtLabel: string;
    subtitlesSrtDesc: string;
    carousel4x5Label: string;
    carousel4x5Desc: string;
    carousel9x16Label: string;
    carousel9x16Desc: string;
    carouselPdfLabel: string;
    carouselPdfDesc: string;
    downloadZipBtn: string;
    shareBtn: string;
    shareAllBtn: string;
    shareFileTooltip: string;
    sharedToast: string;
    shareUnsupportedToast: string;
    shareFailedToast: string;
    qualityLabel: string;
    quality1080: string;
    quality720: string;
    quality1080Hint: string;
    quality720Hint: string;
  };
  stage: {
    play: string;
    pause: string;
    mute: string;
    unmute: string;
    fullscreen: string;
    exitFullscreen: string;
    subtitles: string;
    safeGuide: string;
    editScenesBtn: string;
    hoverHint: string;
    karaokeToggleLabel: string;
  };
  brandDrawer: {
    title: string;
    subtitle: string;
    identitySection: string;
    agentSection: string;
    surfaceSection: string;
    paletteSection: string;
    fontsSection: string;
    agencyName: string;
    agentName: string;
    agentRole: string;
    agentWhatsapp: string;
    logoLabel: string;
    uploadLogoBtn: string;
    removeBtn: string;
    agentPhotoLabel: string;
    uploadPhotoBtn: string;
    surfaceStyleLabel: string;
    surfaceGlassDark: string;
    surfaceGlassLight: string;
    surfaceEditorialWarm: string;
    watermarkLabel: string;
    watermarkTopLeft: string;
    watermarkTopRight: string;
    watermarkNone: string;
    showQrLabel: string;
    resetPaletteBtn: string;
    closeBtn: string;
  };
  projectsDrawer: {
    title: string;
    subtitle: string;
    newProjectBtn: string;
    newReelBtn: string;
    newCarouselBtn: string;
    newFlyer: string;
    newFlyerBtn: string;
    loadDemoBtn: string;
    tryDemoReelBtn: string;
    tryDemoCarouselBtn: string;
    tryDemoFlyerBtn: string;
    openBtn: string;
    duplicateBtn: string;
    deleteBtn: string;
    activeBadge: string;
    statusDraft: string;
    statusReady: string;
    statusExported: string;
    emptyState: string;
    closeBtn: string;
    renameBtn: string;
    saveNameBtn: string;
    cancelBtn: string;
    exportJsonBtn: string;
    importJsonBtn: string;
    importSuccessToast: string;
    importErrorToast: string;
    filterAll: string;
    filterReels: string;
    filterCarousels: string;
    filterFlyers: string;
    reelTypeBadge: string;
    carouselTypeBadge: string;
    flyerTypeBadge: string;
    cloneAsCarouselBtn: string;
    cloneAsReelBtn: string;
    cloneAsFlyerBtn: string;
  };
  aiDrawer: {
    title: string;
    subtitle: string;
    activeRoutingSection: string;
    creativeEngineLabel: string;
    voiceEngineLabel: string;
    offlinePlannerLabel: string;
    demoVoiceLabel: string;
    providersSection: string;
    whisperSection: string;
    whisperToggleTitle: string;
    whisperToggleSub: string;
    apiKeyPlaceholder: string;
    saveKeyBtn: string;
    testKeyBtn: string;
    clearKeyBtn: string;
    connectedBadge: string;
    notConfiguredBadge: string;
    modelLabel: string;
    scriptVisionModelLabel: string;
    voiceTtsModelLabel: string;
    ttsModelLabel: string;
    ttsVoiceLabel: string;
    wordSyncModelLabel: string;
    baseUrlLabel: string;
    voiceLabel: string;
    refreshVoicesBtn: string;
    syncVoicesShortBtn: string;
    clonedBadge: string;
    quickPickModelsLabel: string;
    freeKeyLinkLabel: string;
    anthropicCorsNotice: string;
    onLabel: string;
    offLabel: string;
    languageTitle: string;
    appInterfaceLabel: string;
    videoScriptVoiceLabel: string;
    costTitle: string;
    costVisionRow: string;
    costStoryboardRow: string;
    costVoiceRow: string;
    costTotalFooter: string;
    costWithVisionNote: string;
    costFreeTier: string;
    costLocalFree: string;
    costOffline: string;
    costDemo: string;
    costUpload: string;
    costClipsUnit: string;
    costCharsUnit: string;
    costCreditsUnit: string;
    costTokensUnit: string;
    costNoVisionKey: string;
    costDisclaimer: string;
    localStorageNotice: string;
    closeBtn: string;
    elevenQuotaLabel: string;
    elevenQuotaRemaining: string;
    elevenQuotaReelsLeft: string;
    elevenQuotaRefreshBtn: string;
    fetchModelsBtn: string;
    fetchingModelsBtn: string;
    fetchedModelsCount: string;
  };
  toasts: {
    projectDeleted: string;
    storageFallbackWarning: string;
    emptyPastedScript: string;
    noScenesForVoice: string;
    noScenesForExport: string;
    noScenesForVoiceUpload: string;
    noAssetsForVision: string;
    noSupportedMedia: string;
    needOneScene: string;
    maxShotsPerScene: string;
    sceneTooShortForShot: string;
    rematchedFootage: string;
    resetCustomBgm: string;
    bgmPreviewError: string;
    audioAuditionError: string;
    paletteReset: string;
    geminiKeyRequired: string;
    geminiKeySaved: string;
    geminiKeyVerifyFailed: string;
    geminiKeyUnreachable: string;
    geminiKeyCleared: string;
    geminiKeyClearedDemo: string;
    storyboardFailed: string;
    voiceFailed: string;
    visionFailed: string;
    exportFailed: string;
    exportCancelled: string;
    backupReadError: string;
    voiceDecodeError: string;
    bgmDecodeError: string;
    mediaScanError: string;
    fileReadError: string;
    downloadUnavailable: string;
    zipError: string;
    offlineDemoPlanner: string;
    demoVoiceReady: string;
  };
}

const EN_COPY: UiCopy = {
  brandName: "OpenHouse Studio",
  modes: {
    media: "Media",
    concept: "Style",
    scenes: "Scenes",
    audio: "Voice",
    export: "05 Export",
  },
  workspaces: {
    home: "Home",
    reelStudio: "Reel Studio",
    carouselStudio: "Carousel",
    flyerStudio: "Flyer Studio",
    switchToCarousel: "Open Carousel & PDF Studio →",
    switchToReel: "Open Video Reel Studio →",
    switchToFlyer: "Open Single Flyer Studio →",
    createMatchingCarouselBtn: "Create Matching Carousel Copy →",
    createMatchingReelBtn: "Create Matching Reel Copy →",
    createMatchingFlyerBtn: "Create Matching Flyer Copy →",
  },
  home: {
    eyebrow: "Property Creative Suite",
    heading: "What are you creating today?",
    subtitle:
      "Produce cinema-grade property video reels or editorial Pinterest-style carousel decks & WhatsApp PDF e-brochures — 100% locally in your browser.",
    reelCardBadge: "Video · 9:16 / 4:5 / 16:9",
    reelCardTitle: "Video Reel Studio",
    reelCardDesc:
      "Turn property clips & photos into narrated MP4 reels with motion typography, karaoke subtitles, beat-synced BGM, and A/B/C hooks.",
    continueReelBtn: "Continue Video Reel",
    newReelBtn: "New Video Reel",
    carouselCardBadge: "Slides & PDF · 4:5 / 9:16",
    carouselCardTitle: "Carousel & PDF Studio",
    carouselCardDesc:
      "Craft magazine-grade swipeable Instagram & TikTok photo slides and a shareable multi-page WhatsApp PDF e-brochure.",
    openCarouselBtn: "Open Carousel Studio",
    newCarouselBtn: "New Carousel",
    flyerStudioBadge: "ONE-SHEET POSTER",
    flyerStudioTitle: "Single Flyer / Poster Studio",
    flyerStudioDesc:
      "Design high-impact one-sheet property posters across 9 graphic real-estate layouts in 4:5, 1:1, and 9:16 — export crisp PNG, JPG, and 1-page PDF.",
    createFlyerCta: "Create New Flyer",
    tryDemoFlyer: "Try Demo Flyer",
    projectsTitle: "Your Property Projects",
    projectsSubtitle:
      "Every Video Reel, Carousel Deck, and Single Flyer lives as its own focused project, stored privately in this browser.",
    editReelBtn: "Edit Video Reel",
    editCarouselBtn: "Edit Carousel",
    openInFlyer: "Edit Flyer",
    tryDemoBtn: "Load Villa Lumina Demo",
    tryDemoReelBtn: "Demo Reel",
    tryDemoCarouselBtn: "Demo Carousel",
    importJsonBtn: "Import .json",
    scenesUnit: "scenes",
    slidesUnit: "slides",
    filterAll: "All",
    filterReels: "Video Reels",
    filterCarousels: "Carousels",
    filterFlyers: "Flyers",
    reelTypeBadge: "Video Reel",
    carouselTypeBadge: "Carousel",
    kindFlyer: "Flyer",
    cloneAsCarouselBtn: "Clone listing into a separate Carousel project",
    cloneAsReelBtn: "Clone listing into a separate Video Reel project",
    duplicateAsReel: "Duplicate as Reel",
    duplicateAsCarousel: "Duplicate as Carousel",
    duplicateAsFlyer: "Duplicate as Flyer",
  },
  carouselSteps: {
    intake: "01 Listing & Photos",
    design: "02 Slide Design",
    export: "03 Export Pack",
  },
  flyerSteps: {
    intake: "01 Listing & Photos",
    design: "02 Poster Design",
    export: "03 Export Poster",
  },
  topBar: {
    brandKit: "Brand",
    geminiConnected: "AI Ready",
    geminiDemo: "AI Key",
    projects: "Projects",
    newProject: "New Reel",
    saved: "Saved",
    saving: "Saving...",
    saveError: "Save Error",
    aiHub: "AI Hub",
    aiConnectedCount: "connected",
    languageTooltip: "Switch studio & video language (EN / ID)",
    undoTooltip: "Undo (Ctrl+Z)",
    redoTooltip: "Redo (Ctrl+Shift+Z)",
  },
  rooms: {
    facade: "Exterior",
    living: "Living Room",
    kitchen: "Kitchen & Dining",
    bedroom: "Bedroom",
    bathroom: "Bathroom",
    pool: "Pool & Deck",
    outdoor: "Garden & Balcony",
    facility: "Facilities",
    floorplan: "Floorplan",
    other: "Other",
  },
  looks: {
    "luxury-editorial": {
      title: "Atelier Magazine",
      subtitle: "Editorial serif with true italic accents, spec ledger, and warm linen price card.",
      badge: "Villas & Luxury",
    },
    "clean-modern": {
      title: "Bento Glass HUD",
      subtitle: "Smoked glass bento tiles, animated transit route, and crisp modern tags.",
      badge: "Modern & Condo",
    },
    "flash-promo": {
      title: "Kinetic Swiss",
      subtitle: "Bold Swiss knockout typography and split launch ticket built to stop the scroll.",
      badge: "Launch & Deals",
    },
  },
  colorGrades: {
    original: {
      label: "Original",
      desc: "True-to-camera color with zero grading filter.",
    },
    "airy-daylight": {
      label: "Airy Daylight",
      desc: "Bright, lifted shadows and clean interior daylight.",
    },
    "golden-hour": {
      label: "Golden Hour",
      desc: "Warm amber sunset glow ideal for villas and pools.",
    },
    "architectural-crisp": {
      label: "Architectural Crisp",
      desc: "High-clarity contrast with neutral modern tones.",
    },
    "warm-editorial": {
      label: "Warm Editorial",
      desc: "Soft magazine warmth with subtle filmic depth.",
    },
  },
  archetypes: {
    "architectural-luxury": {
      title: "Luxury Tour",
      subtitle: "Calm pacing that showcases light, design details, and space.",
    },
    "scroll-stopper-promo": {
      title: "Fast Promo",
      subtitle: "Leads with price and special offer in the first 3 seconds.",
    },
    "lifestyle-commute": {
      title: "Neighborhood & Access",
      subtitle: "Highlights daily convenience, nearby hotspots, and travel times.",
    },
    "investor-spec": {
      title: "Investor Facts",
      subtitle: "Puts size, certificate, and long-term value front and center.",
    },
    "photo-to-reel": {
      title: "Photo Showcase",
      subtitle: "Smooth gentle camera motion crafted especially for photo listings.",
    },
  },
  beatRoles: {
    "cold-open": "Opening",
    hook: "Hook",
    "hero-space": "Main Space",
    specs: "Details",
    "location-lifestyle": "Location",
    "promo-proof": "Offer",
    "cta-end-card": "Closing",
  },
  blocks: {
    "hook-classic": "Hero Hook",
    "hook-split": "Split Headline",
    "price-card": "Price Plinth",
    "spec-chips": "Spec Ledger / Bento",
    "big-number": "Big Number",
    checklist: "Indexed List",
    "location-pin": "Route & Location",
    "headline-stack": "Editorial Stack",
    "promo-badge": "Launch Ticket",
    "agent-end-card": "End Card",
    "no-text": "No Text",
  },
  kenBurns: {
    "push-in": "Zoom In",
    "pull-out": "Zoom Out",
    "pan-left": "Pan Left",
    "pan-right": "Pan Right",
    "drift-focus": "Gentle Drift",
  },
  media: {
    heading: "Listing & Footage",
    subtitle: "Drop your clips and paste WhatsApp listing text — everything stays local in your browser.",
    nextStyle: "Next: Style",
    smartPasteTitle: "Smart Listing Paste",
    smartPasteBtn: "Paste Listing",
    smartPastePlaceholder: "Paste WhatsApp broadcast, brochure text, or listing notes here...",
    extractBtn: "Extract Facts",
    loadTxtBtn: "Load .txt",
    clearBtn: "Clear",
    tabKeyFacts: "Key Facts",
    tabHighlights: "Highlights & Access",
    uploadDropTitle: "Drop property videos & photos here",
    uploadDropSub: "MP4, MOV, JPG, PNG, WebP · Analyzed 100% on-device",
    uploadCompactPrompt: "Add more property clips or floorplans",
    addFilesBtn: "Add Files",
    yourClips: "Your Clips",
    aiVisionBtn: "AI Vision Tag",
    aiVisionRunning: "Analyzing Frames...",
    warningsTitle: "Listing Notices",
    noClipsYet: "No media clips yet. Drop photos or videos above to begin.",
    removeClip: "Remove clip",
    kprCalcBtn: "KPR Calc",
    kprCalcTitle: "Indonesian KPR Mortgage Estimator",
    kprDpLabel: "Down Payment (%)",
    kprRateLabel: "Interest Rate (% p.a.)",
    kprTenorLabel: "Tenor (Years)",
    kprMonthlyEst: "Est. Monthly Installment",
    kprApplyBtn: "Apply to Listing",
    kprMissingPriceHint: "Enter a property price above first (e.g. Rp 6,8 M) to estimate KPR.",
    fields: {
      propertyName: "Property Name",
      location: "Location / District",
      price: "Listed Price",
      certificate: "Title / Deed",
      beds: "Beds",
      baths: "Baths",
      land: "Land (m²)",
      building: "Building (m²)",
      promo: "Special Offer / Promo",
      primaryAccess: "Primary Access",
      minutes: "Minutes",
      nearestLandmark: "Nearest Landmark",
      highlights: "Key Highlights",
      facilities: "Facilities",
      installment: "Est. Monthly Payment",
      whatsapp: "Agent WhatsApp",
    },
  },
  concept: {
    heading: "Visual Style & Story",
    subtitle: "Pick a motion design system, color grade, and story structure.",
    liveLookTitle: "Motion Look",
    liveLookBadge: "Live Preview",
    customizeBrandBtn: "Customize Brand",
    colorGradeTitle: "Color Grade",
    aspectRatioTitle: "Aspect Ratio",
    aspect916: "9:16 Vertical",
    aspect45: "4:5 Feed",
    aspect169: "16:9 Widescreen",
    generatorTitle: "Storyboard Generator",
    storyAngle: "Story Angle",
    aiWriter: "AI Writer",
    ownScript: "Own Script",
    briefLabel: "Creative Brief / Promo Focus",
    briefPlaceholder: "Optional: highlight infinity pool, limited launch discount, or buyer persona...",
    ownScriptLabel: "Paste Your Own Script (1 paragraph per scene)",
    ownScriptPlaceholder: "Line 1: Opening hook...\n\nLine 2: Living room tour...\n\nLine 3: Call to action...",
    videoLength: "Target Video Length",
    openingHooks: "Opening A/B/C Hooks",
    abHooksToggle: "Generate 3 Opening Hooks (A/B/C)",
    abHooksDesc: "Creates Price, Location, and Lifestyle openers you can export together.",
    createStoryboardBtn: "Create Storyboard",
    tryNewAngleBtn: "Try Fresh Angle",
    manualEditsCaution: "You have manually edited scenes. Regenerating will replace them.",
    keepCurrentScenesBtn: "Keep Current Scenes",
  },
  scenes: {
    heading: "Scene & Shot Editor",
    subtitle: "Refine on-screen typography, B-roll cuts, framing, and voice timing.",
    rematchBtn: "Auto-Match Clips",
    nextVoiceBtn: "Next: Voice",
    tabSuper: "Text & Layout",
    tabShots: "Shots & Framing",
    tabScript: "Voice Script",
    positionLabel: "Text Zone",
    positions: {
      top: "Top",
      upper: "Upper",
      center: "Center",
      lower: "Lower",
    },
    layoutLabel: "Design Block",
    cleanVideoBanner: "Clean visual scene — no text overlay is shown on this beat.",
    addHeadlineBtn: "Add Headline Overlay",
    kickerLabel: "Eyebrow / Kicker",
    headlineLabel: "Headline",
    subheadlineLabel: "Subheadline",
    badgeLabel: "Badge / Tag",
    checklistLabel: "Checklist Items",
    specDockLabel: "Spec Dock Pairs",
    addSpecBtn: "Add Spec",
    resetSpecsBtn: "Reset Specs",
    closingBrandBtn: "Edit Closing Brand Card",
    qrToggleTitle: "WhatsApp QR Code",
    qrToggleSub: "Show scannable WhatsApp QR on the closing card.",
    qrShown: "QR Visible",
    qrHidden: "QR Hidden",
    shotsTitle: "Scene B-Roll Shots",
    resetAutoBtn: "Reset Auto",
    addShotBtn: "Add Cut",
    cameraMotionLabel: "Camera Motion",
    framingLabel: "Framing Mode",
    framingCover: "Fill Screen (Cover)",
    framingFrosted: "Fit Full + Frosted Blur",
    swapClipBtn: "Swap Clip",
    pinShotBtn: "Pin Shot",
    pinnedLabel: "Pinned",
    voiceScriptLabel: "Spoken Narration",
    refreshVoiceBtn: "Refresh Voiceover",
    phraseSyncLabel: "Phrase-Cut Sync",
    phraseSyncHint: "Click any phrase boundary to insert a visual B-roll cut right on that word.",
    noScenesEmpty: "No scenes in this reel yet.",
    addFirstSceneBtn: "Add First Scene",
    pacingLabel: "Cut Pacing",
    pacingCalm: "Calm",
    pacingBalanced: "Balanced",
    pacingFast: "Fast",
    addSceneBtn: "Add Scene",
    duplicateSceneBtn: "Duplicate",
    deleteSceneBtn: "Delete",
    focalPickerTitle: "Subject Focal Point",
    focalPickerHint: "Click the frame preview to set the camera's focal target for this clip.",
    focalResetBtn: "Center",
    captionStyleTitle: "Subtitle Style",
    captionStyleKaraoke: "Karaoke Highlight",
    captionStyleSentence: "Clean Sentence",
  },
  audio: {
    heading: "Voice, Music & SFX",
    subtitle: "Generate studio narration or record your own voice, mixed with beat-synced music.",
    nextCarouselBtn: "Next: Carousel →",
    nextExportBtn: "Next: Export",
    staleBannerText: "Script or locale changed since the last voice render. Refresh voiceover to sync.",
    refreshVoiceBtn: "Refresh Voice",
    tabAiVoice: "AI Voiceover",
    tabMyVoice: "My Voice",
    voiceEngineLabel: "Voice Engine",
    voiceEngineDemo: "Demo Synth",
    voiceEngineGemini: "Gemini TTS",
    voiceEngineElevenLabs: "ElevenLabs",
    voiceEngineOpenAi: "OpenAI TTS",
    voiceSelectLabel: "Presenter Voice",
    voiceModelLabel: "Voice Model",
    refreshVoicesBtn: "Refresh Voices",
    connectProviderPrompt: "Connect your API key in AI Hub to unlock live studio voices.",
    speakingStyle: "Speaking Style",
    toneWarm: "Warm Editorial",
    toneCalm: "Calm Luxury",
    toneEnergetic: "Crisp Promo",
    speakingSpeed: "Speaking Speed",
    createVoiceBtn: "Create Voiceover",
    pronunciationTitle: "Pronunciation Rules",
    pronunciationFrom: "Written",
    pronunciationTo: "Spoken as",
    addRuleBtn: "Add Rule",
    recordMicBtn: "Record Microphone",
    stopRecBtn: "Stop Recording",
    uploadVoiceBtn: "Upload Voice File",
    teleprompterTitle: "Teleprompter Script",
    whisperActiveBadge: "Whisper Word-Sync Active",
    musicTitle: "Background Music",
    musicSub: "Auto-ducked under voiceover with beat-grid snapping.",
    uploadMusicBtn: "Upload Music",
    clearCustomMusicBtn: "Use Built-In Track",
    previewMixBtn: "Preview Full Mix",
    stopMixBtn: "Stop Mix",
    musicVolume: "Music Level",
    beatSyncBtn: "Snap Cuts to Beat",
    sfxTitle: "Transition Sound FX",
    sfxSub: "Subtle risers, clicks, and soft whooshes on cuts and cards.",
    sfxLevels: {
      off: "Off",
      subtle: "Subtle",
      crisp: "Crisp",
    },
    sampleBtn: "Sample",
    stopSampleBtn: "Stop",
    quotaRemainingPrefix: "Quota remaining:",
  },
  carousel: {
    heading: "Carousel & E-Brochure",
    subtitle: "Design swipeable Instagram & TikTok photo slides and a shareable WhatsApp PDF brochure.",
    downloadPdfBtn: "Download PDF",
    downloadZipBtn: "Download All (.zip)",
    nextExportBtn: "Next: Export →",
    regenerateBtn: "Regenerate Deck",
    formatLabel: "Slide Format",
    format4x5: "4:5 Feed (1080×1350)",
    format9x16: "9:16 Story (1080×1920)",
    textScaleLabel: "Text Size",
    textScales: {
      compact: "Compact",
      standard: "Standard",
      bold: "Large",
    },
    seamlessSplitLabel: "Seamless Split Cover",
    seamlessSplitHint: "Spans Slide 1's hero photo continuously across Slides 1 & 2.",
    slideCounterLabel: "Slide Counter (1 / N)",
    swipeHintLabel: "Swipe Cue (Swipe →)",
    addSlideBtn: "Add Slide",
    duplicateSlideBtn: "Duplicate",
    deleteSlideBtn: "Delete",
    moveLeftBtn: "Move Left",
    moveRightBtn: "Move Right",
    tabCopyLayout: "Copy & Layout",
    tabPhotoFraming: "Photo & Framing",
    layoutLabel: "Design Block",
    positionLabel: "Text Zone",
    kickerLabel: "Eyebrow / Kicker",
    headlineLabel: "Headline",
    subheadlineLabel: "Subheadline",
    badgeLabel: "Badge / Tag",
    specPairsLabel: "Spec Pairs",
    listItemsLabel: "Bullet Points",
    assetPickerLabel: "Slide Photo / Frame",
    seamlessSlide2Notice: "Seamless Split is active — Slide 2 continues Slide 1's hero photo across the seam.",
    framingLabel: "Framing Mode",
    focalPickerLabel: "Subject Focal Point",
    prevSlideBtn: "Previous Slide",
    nextSlideBtn: "Next Slide",
    slideRoles: {
      "hook-cover": "Cover Hook",
      "hero-space": "Hero Space",
      "spec-card": "Key Specs",
      "signature-room": "Signature Room",
      "location-access": "Location & Access",
      "floorplan-kpr": "Floorplan & Price",
      "cta-card": "WhatsApp CTA",
    },
    themePackLabel: "Editorial Theme Pack",
    themePacks: {
      "editorial-ivory": {
        title: "Editorial Ivory",
        desc: "Warm ivory paper, brushed gold accents, and espresso charcoal ink.",
      },
      "bold-colorblock": {
        title: "Bold Colorblock",
        desc: "Crisp white canvas, royal indigo blocks, and vivid crimson-coral accents.",
      },
      "atmospheric-luxe": {
        title: "Atmospheric Luxe",
        desc: "Ice mist paper, deep ocean blocks, and coastal teal accents.",
      },
      "botanical-estate": {
        title: "Botanical Estate",
        desc: "Soft sage paper, deep pine panels, and fresh botanical green accents.",
      },
      "emerald-champagne": {
        title: "Emerald Champagne",
        desc: "Warm champagne sand paper, deep forest blocks, and jewel emerald accents.",
      },
      "sunset-architect": {
        title: "Sunset Architect",
        desc: "Warm terracotta blush paper, umber blocks, and burnt sunset orange accents.",
      },
      "olive-horizon": {
        title: "Olive Horizon",
        desc: "Sun-baked linen paper, terracotta clay blocks, and Tuscan olive accents.",
      },
      "monochrome-noir": {
        title: "Monochrome Noir",
        desc: "True dark obsidian paper, carbon slate blocks, and warm platinum silver accents.",
      },
    },
    customColorsLabel: "Custom Palette Fine-Tuning",
    paperColorLabel: "Paper / Surface",
    blockColorLabel: "Primary Block",
    accentColorLabel: "Accent / Pill",
    syncBrandKitBtn: "Sync Brand Kit",
    resetPaletteBtn: "Reset",
    brandFooterLabel: "Agency Brand Footer Bar",
    multiPhotoPickerLabel: "Collage Photos (Up to 4)",
    multiPhotoPickerHint: "Pick up to 4 room photos to feature in the Polaroid amenity grid.",
    nextDesignBtn: "Next: Slide Design →",
    nextExportPackBtn: "Next: Export Pack →",
    backIntakeBtn: "← Listing & Photos",
    exportStepTitle: "Export Carousel & E-Brochure",
    exportStepSubtitle:
      "Render crisp 4:5 Instagram slides, 9:16 TikTok/Story slides, and a shareable multi-page WhatsApp PDF brochure.",
    renderCarouselBtn: "Render Selected Deliverables",
    downloadCarouselZipBtn: "Download All (.zip)",
    readyFilesTitle: "Ready Carousel Deliverables",
    slideLayouts: {
      "hero-editorial-band": { label: "Hero Editorial Band", short: "Editorial Band" },
      "magazine-split-header": { label: "Magazine Split Header", short: "Mag Split" },
      "color-block-inset": { label: "Color-Block Inset", short: "Color Block" },
      "polaroid-amenity-grid": { label: "Polaroid Amenity Grid", short: "4-Photo Grid" },
      "icon-dock-showcase": { label: "Icon Dock Showcase", short: "Icon Dock" },
      "angled-bento-card": { label: "Angled Bento Card", short: "Bento Card" },
      "blueprint-kpr-sheet": { label: "Blueprint & KPR Sheet", short: "Blueprint KPR" },
      "advisor-split-cta": { label: "Advisor Split CTA", short: "Advisor CTA" },
    },
  },
  flyer: {
    designTitle: "Single Poster Designer",
    designSubtitle:
      "Pick a graphic real-estate poster layout, palette, format, and custom property copy.",
    formatLabel: "Poster Format",
    formats: {
      "4:5": "4:5 Feed (1080×1350)",
      "1:1": "1:1 Square (1080×1080)",
      "9:16": "9:16 Story (1080×1920)",
    },
    textScaleLabel: "Text Size",
    textScales: {
      compact: "Compact",
      standard: "Standard",
      bold: "Large",
    },
    campaignTagLabel: "Campaign Tag",
    campaignTags: {
      "just-listed": "Just Listed",
      "open-house": "Open House",
      "hot-promo": "Hot Promo",
      "for-rent": "For Rent",
      "investment-plan": "Investment Plan",
      "just-sold": "Just Sold",
    },
    regenerateCopy: "Regenerate Copy",
    colorStudioTitle: "Editorial Color Studio",
    colorStudioHint:
      "Choose a curated theme pack or fine-tune paper, primary block, and accent colors.",
    customPaper: "Paper / Surface",
    customBlock: "Primary Block",
    customAccent: "Accent / Pill",
    resetColors: "Reset Colors",
    layoutGalleryTitle: "Poster Layout Gallery",
    layoutGalleryHint:
      "9 standalone graphic poster templates — instant live preview on stage.",
    layouts: {
      "sky-pedestal-cards": { title: "Sky Pedestal Cards", badge: "Hero + Cards" },
      "weekend-icon-trio": { title: "Weekend Icon Trio", badge: "Promo + 3 Icons" },
      "vertical-ribbon-footer": { title: "Vertical Ribbon Footer", badge: "Editorial Strip" },
      "payment-milestone-pillars": { title: "Payment Milestone Pillars", badge: "KPR + Callouts" },
      "glass-feature-sidebar": { title: "Glass Feature Sidebar", badge: "Frosted Specs" },
      "minimal-corner-overlap": { title: "Minimal Corner Overlap", badge: "Gallery Frame" },
      "triptych-stat-bar": { title: "Triptych Stat Bar", badge: "3-Photo Grid" },
      "arch-edge-pills": { title: "Arch Edge Pills", badge: "Luxury Arch" },
      "aerial-pin-callouts": { title: "Aerial Pin Callouts", badge: "Location Pins" },
    },
    copyInspectorTitle: "Poster Copy & Offer",
    kickerLabel: "Eyebrow / Kicker",
    headlineLabel: "Headline",
    subheadlineLabel: "Subheadline",
    priceLabel: "Price Display",
    installmentLabel: "Installment / KPR",
    badgeLabel: "Promo / Certificate Badge",
    ctaLabel: "Call-to-Action Label",
    photosTitle: "Poster Photos & Framing",
    heroPhotoLabel: "Primary Hero Photo",
    secondaryPhotosLabel: "Secondary Room Photos (Up to 4)",
    secondaryPhotosHint:
      "Featured in multi-photo layouts like Triptych Stat Bar and Sky Pedestal Cards.",
    emptySlot: "No photo assigned",
    fitModeLabel: "Photo Framing",
    fitCover: "Fill Frame (Cover)",
    fitFrosted: "Fit Full + Frosted Blur",
    focalHint: "Click on the poster preview to adjust the hero photo focal point.",
    showBrandFooter: "Show Agency Brand Footer",
    showWhatsappQr: "Show WhatsApp QR Code",
    specsAccordionTitle: "Key Specs (Up to 4)",
    specLabelPlaceholder: "Label (e.g. Land)",
    specValuePlaceholder: "Value (e.g. 420 m²)",
    featuresAccordionTitle: "Feature Highlights",
    featurePlaceholder: "Highlight or amenity...",
    pinsAccordionTitle: "Location Pin Callouts",
    pinLabelPlaceholder: "Landmark (e.g. Toll Gate)",
    pinTimePlaceholder: "Time / Distance (e.g. 5 Mins)",
    addPin: "Add Pin",
    removeItem: "Remove",
    backToIntake: "← Listing & Photos",
    nextToExport: "Next: Export Poster →",
    stageBadge: "Single Flyer · One-Sheet",
    stageFocalHint: "Click poster photo to set focal point",
    exportTitle: "Export Single Poster",
    exportSubtitle:
      "Render crisp lossless PNG, multi-ratio social JPGs, and a 1-page print-ready PDF.",
    quickExportTitle: "One-Click Quick Download",
    quickPng: "Download PNG",
    quickJpg: "Download JPG",
    quickPdf: "Download 1-Page PDF",
    packTitle: "Multi-Format Poster Pack",
    packHint:
      "Batch render all social ratios plus a 1-page PDF flyer and WhatsApp caption.",
    includePng: "Lossless Master PNG (Active Ratio)",
    include4x5: "Instagram Feed 4:5 (1080×1350 JPG)",
    include1x1: "Square Feed 1:1 (1080×1080 JPG)",
    include9x16: "Story / Status 9:16 (1080×1920 JPG)",
    includePdf: "1-Page WhatsApp Flyer (PDF)",
    includeCaptionTxt: "Social Caption & Hashtags (.txt)",
    renderPackCta: "Render Poster Pack",
    renderingLabel: "Rendering Poster...",
    downloadAllZip: "Download All (.zip)",
    renderedFilesTitle: "Rendered Poster Files",
    downloadFile: "Download",
    noFilesYet:
      "No poster files rendered yet. Click Render Poster Pack above to generate them.",
    captionCardTitle: "WhatsApp & Social Caption",
    copyCaption: "Copy Caption",
    copiedCaption: "Copied!",
    backToDesign: "← Poster Design",
  },
  export: {
    heading: "Export Deliverables",
    subtitle: "Render crisp 1080×1920 30fps MP4 reels and cover poster directly in your browser.",
    fastExportReady: "Hardware WebCodecs MP4 Ready",
    standardExportReady: "Standard Browser Recorder Ready",
    preflightMedia: "Media Clips",
    preflightVoice: "Voiceover",
    preflightWhatsapp: "WhatsApp CTA",
    preflightSynced: "Synced",
    preflightRefresh: "Needs Refresh",
    preflightSetup: "Not Generated",
    preflightMissingWa: "Missing Number",
    includeLabel: "Deliverables to Export",
    deliverables: {
      master: {
        title: "Master Reel (MP4)",
        desc: "Full 9:16 vertical ad with typography, captions, voiceover, music & SFX.",
      },
      hooks: {
        title: "A/B/C Hook Variants (3× MP4)",
        desc: "Three separate opening hooks (Price, Location, Lifestyle) for ad testing.",
      },
      clean: {
        title: "Clean No-Text Master (MP4)",
        desc: "Graded B-roll & audio mix without on-screen typography or captions.",
      },
      cover: {
        title: "Cover Poster (JPG)",
        desc: "High-resolution 1080×1920 Reels / TikTok cover thumbnail.",
      },
      caption: {
        title: "Social Caption & Hashtags (.txt)",
        desc: "Ready-to-paste copy for Instagram Reels, TikTok, and YouTube Shorts.",
      },
    },
    exportBtn: "Export Package",
    exportingBtn: "Rendering...",
    cancelBtn: "Cancel Export",
    readyToDownload: "Ready to Download",
    downloadAllBtn: "Download All",
    saveBtn: "Save",
    socialCaptionTitle: "Social Post Copy",
    copyCaptionBtn: "Copy Caption",
    copiedBtn: "Copied!",
    captionTextLabel: "Caption Text",
    hashtagsLabel: "Hashtags",
    aspectFormatLabel: "Canvas Format",
    subtitlesSrtLabel: "Subtitles (.srt)",
    subtitlesSrtDesc: "Standard SubRip subtitle track for Reels, TikTok, YouTube & CapCut.",
    carousel4x5Label: "Instagram Carousel 4:5 (JPG)",
    carousel4x5Desc: "High-res 1080×1350 swipeable slide images for Instagram & Facebook feed.",
    carousel9x16Label: "Story / TikTok Slides 9:16 (JPG)",
    carousel9x16Desc: "Full-screen 1080×1920 vertical slides for TikTok Photo Mode & IG Stories.",
    carouselPdfLabel: "WhatsApp E-Brochure (PDF)",
    carouselPdfDesc: "Multi-page printable PDF brochure ready to send directly via WhatsApp.",
    downloadZipBtn: "Download ZIP",
    shareBtn: "Share",
    shareAllBtn: "Share All",
    shareFileTooltip: "Share via your device share sheet",
    sharedToast: "Shared successfully.",
    shareUnsupportedToast:
      "Native file sharing is not supported in this browser. Use Download instead.",
    shareFailedToast: "Could not share files. Try downloading instead.",
    qualityLabel: "Export Quality",
    quality1080: "Full HD 1080p",
    quality720: "Fast 720p",
    quality1080Hint: "Crisp master resolution · Switch to Fast 720p on phones",
    quality720Hint: "Faster on phones & lighter for WhatsApp",
  },
  stage: {
    play: "Play",
    pause: "Pause",
    mute: "Mute",
    unmute: "Unmute",
    fullscreen: "Fullscreen Preview",
    exitFullscreen: "Exit Fullscreen",
    subtitles: "Subtitles",
    safeGuide: "Safe Zone",
    editScenesBtn: "Edit Scene",
    hoverHint: "Space to play · Arrow keys to step frames",
    karaokeToggleLabel: "Karaoke",
  },
  brandDrawer: {
    title: "Brand Kit & Look Styling",
    subtitle: "Customize your agency identity, closing card, and live color roles.",
    identitySection: "Agency Identity",
    agentSection: "Agent Contact",
    surfaceSection: "Card Surface & Watermark",
    paletteSection: "Active Look Colors",
    fontsSection: "Typography",
    agencyName: "Agency Name",
    agentName: "Agent Name",
    agentRole: "Agent Role / Title",
    agentWhatsapp: "WhatsApp Number",
    logoLabel: "Agency Logo",
    uploadLogoBtn: "Upload Logo",
    removeBtn: "Remove",
    agentPhotoLabel: "Agent Portrait",
    uploadPhotoBtn: "Upload Photo",
    surfaceStyleLabel: "Overlay Surface Style",
    surfaceGlassDark: "Smoked Glass",
    surfaceGlassLight: "Frosted Light",
    surfaceEditorialWarm: "Warm Linen",
    watermarkLabel: "Corner Watermark",
    watermarkTopLeft: "Top Left",
    watermarkTopRight: "Top Right",
    watermarkNone: "Hidden",
    showQrLabel: "Show WhatsApp QR on Closing Card",
    resetPaletteBtn: "Reset Look Colors",
    closeBtn: "Done",
  },
  projectsDrawer: {
    title: "Saved Projects",
    subtitle: "Stored privately in your browser's local database (IndexedDB).",
    newProjectBtn: "New Blank Reel",
    newReelBtn: "New Reel",
    newCarouselBtn: "New Carousel",
    newFlyer: "+ New Flyer",
    newFlyerBtn: "New Flyer",
    loadDemoBtn: "Load Villa Lumina Demo",
    tryDemoReelBtn: "Demo Reel",
    tryDemoCarouselBtn: "Demo Carousel",
    tryDemoFlyerBtn: "Demo Flyer",
    openBtn: "Open",
    duplicateBtn: "Duplicate",
    deleteBtn: "Delete",
    activeBadge: "Active",
    statusDraft: "Draft",
    statusReady: "Voice Ready",
    statusExported: "Exported",
    emptyState: "No saved projects yet.",
    closeBtn: "Close",
    renameBtn: "Rename",
    saveNameBtn: "Save",
    cancelBtn: "Cancel",
    exportJsonBtn: "Export JSON",
    importJsonBtn: "Import JSON",
    importSuccessToast: "Project backup imported.",
    importErrorToast: "Could not import project JSON file.",
    filterAll: "All",
    filterReels: "Video Reels",
    filterCarousels: "Carousels",
    filterFlyers: "Flyers",
    reelTypeBadge: "Video Reel",
    carouselTypeBadge: "Carousel",
    flyerTypeBadge: "Flyer",
    cloneAsCarouselBtn: "Clone listing into a separate Carousel project",
    cloneAsReelBtn: "Clone listing into a separate Video Reel project",
    cloneAsFlyerBtn: "Clone listing into a separate Single Flyer project",
  },
  aiDrawer: {
    title: "AI Providers (BYOK)",
    subtitle: "Bring your own API keys for scripts, vision tagging, studio voices, and Whisper word sync.",
    activeRoutingSection: "Active Studio Engines",
    creativeEngineLabel: "Storyboard & Vision Provider",
    voiceEngineLabel: "Voiceover Engine",
    offlinePlannerLabel: "Offline Planner",
    demoVoiceLabel: "Demo Synth (Free)",
    providersSection: "Connected Provider Keys",
    whisperSection: "Precision Subtitles",
    whisperToggleTitle: "OpenAI Whisper Word-Level Alignment",
    whisperToggleSub: "Automatically align uploaded voice recordings & OpenAI TTS to exact word timestamps.",
    apiKeyPlaceholder: "Paste API key...",
    saveKeyBtn: "Save",
    testKeyBtn: "Test",
    clearKeyBtn: "Clear",
    connectedBadge: "Connected",
    notConfiguredBadge: "Not Set",
    modelLabel: "Model",
    scriptVisionModelLabel: "Script & Vision Model",
    voiceTtsModelLabel: "Voice TTS Model",
    ttsModelLabel: "TTS Model",
    ttsVoiceLabel: "TTS Voice",
    wordSyncModelLabel: "Word-Sync Model",
    baseUrlLabel: "Base URL",
    voiceLabel: "Voice",
    refreshVoicesBtn: "Fetch Voices",
    syncVoicesShortBtn: "Sync Voices",
    clonedBadge: "Cloned",
    quickPickModelsLabel: "Quick-Pick Models",
    freeKeyLinkLabel: "Get a Free Key at Google AI Studio",
    anthropicCorsNotice: "Direct browser-to-Anthropic CORS request — your API key never passes through any proxy server.",
    onLabel: "On",
    offLabel: "Off",
    languageTitle: "Language",
    appInterfaceLabel: "App interface",
    videoScriptVoiceLabel: "Video script & voice",
    costTitle: "Estimated Cost & Credits (This Project)",
    costVisionRow: "Vision Auto-Tag",
    costStoryboardRow: "Storyboard & Hooks",
    costVoiceRow: "Voiceover & Sync",
    costTotalFooter: "Estimated Total / Reel",
    costWithVisionNote: "incl. Vision",
    costFreeTier: "Free tier",
    costLocalFree: "Local ($0)",
    costOffline: "Offline",
    costDemo: "Demo",
    costUpload: "Uploaded",
    costClipsUnit: "clips",
    costCharsUnit: "chars",
    costCreditsUnit: "cr",
    costTokensUnit: "tok",
    costNoVisionKey: "No Vision key",
    costDisclaimer: "Estimates based on 2026 published API rates (1 USD ≈ Rp 16.200).",
    localStorageNotice: "Keys are stored only in your browser's localStorage and sent directly to each provider.",
    closeBtn: "Done",
    elevenQuotaLabel: "ElevenLabs Credit Balance",
    elevenQuotaRemaining: "remaining",
    elevenQuotaReelsLeft: "reels left",
    elevenQuotaRefreshBtn: "Refresh Quota",
    fetchModelsBtn: "Fetch Models",
    fetchingModelsBtn: "Fetching...",
    fetchedModelsCount: "models found",
  },
  toasts: {
    projectDeleted: "Project removed from browser storage.",
    storageFallbackWarning: "Browser storage is restricted; running in temporary memory mode.",
    emptyPastedScript: "Paste at least one line of script before building your storyboard.",
    noScenesForVoice: "Add or craft scenes before generating voiceover.",
    noScenesForExport: "Add at least one scene before exporting.",
    noScenesForVoiceUpload: "Create scenes first before importing a voice recording.",
    noAssetsForVision: "Add photos or videos first before running Vision analysis.",
    noSupportedMedia: "No supported video or photo files found.",
    needOneScene: "A reel needs at least one scene.",
    maxShotsPerScene: "A scene can hold up to 4 B-roll shots.",
    sceneTooShortForShot: "Scene is too short to add another cut (minimum 0.8s per shot).",
    rematchedFootage: "Auto-matched clips to every scene using CV quality scores.",
    resetCustomBgm: "Switched back to built-in studio music.",
    bgmPreviewError: "Could not start music preview.",
    audioAuditionError: "Could not start audio mix preview.",
    paletteReset: "Look colour palette reset to defaults.",
    geminiKeyRequired: "Add a free Google AI Studio key first.",
    geminiKeySaved: "Gemini API key verified and saved locally in your browser.",
    geminiKeyVerifyFailed: "Could not verify Gemini API key.",
    geminiKeyUnreachable: "Could not reach Gemini API right now.",
    geminiKeyCleared: "Gemini API key cleared.",
    geminiKeyClearedDemo: "API key cleared. Switched to offline Demo Mode.",
    storyboardFailed: "Failed to craft storyboard.",
    voiceFailed: "Voice synthesis failed.",
    visionFailed: "AI Vision analysis failed.",
    exportFailed: "Export failed.",
    exportCancelled: "Export cancelled.",
    backupReadError: "Could not export project backup.",
    voiceDecodeError: "Could not decode uploaded audio.",
    bgmDecodeError: "Could not decode uploaded music file.",
    mediaScanError: "Failed to scan dropped files.",
    fileReadError: "Could not read text from this file.",
    downloadUnavailable: "Browser download unavailable.",
    zipError: "Could not create ZIP bundle.",
    offlineDemoPlanner: "Offline Demo Planner",
    demoVoiceReady:
      "Voiceover ready via Demo Synth Voice (add an API key in AI Hub for live studio voices).",
  },
};

const ID_COPY: UiCopy = {
  brandName: "OpenHouse Studio",
  modes: {
    media: "Media",
    concept: "Gaya",
    scenes: "Adegan",
    audio: "Suara",
    export: "05 Ekspor",
  },
  workspaces: {
    home: "Beranda",
    reelStudio: "Reel Studio",
    carouselStudio: "Carousel",
    flyerStudio: "Studio Flyer",
    switchToCarousel: "Buka Studio Carousel & PDF →",
    switchToReel: "Buka Studio Video Reel →",
    switchToFlyer: "Buka Studio Single Flyer →",
    createMatchingCarouselBtn: "Buat Salinan Carousel Serupa →",
    createMatchingReelBtn: "Buat Salinan Reel Serupa →",
    createMatchingFlyerBtn: "Buat Salinan Flyer Serupa →",
  },
  home: {
    eyebrow: "Studio Kreatif Properti",
    heading: "Ingin membuat konten apa hari ini?",
    subtitle:
      "Produksi video reel properti berkualitas sinema atau slide carousel bergaya editorial Pinterest & e-brosur PDF WhatsApp — 100% lokal di browser Anda.",
    reelCardBadge: "Video · 9:16 / 4:5 / 16:9",
    reelCardTitle: "Video Reel Studio",
    reelCardDesc:
      "Ubah klip & foto properti menjadi video MP4 bernarasi lengkap dengan tipografi gerak, subtitle karaoke, musik sinkron beat, dan hook A/B/C.",
    continueReelBtn: "Lanjutkan Video Reel",
    newReelBtn: "Buat Video Reel",
    carouselCardBadge: "Slide & PDF · 4:5 / 9:16",
    carouselCardTitle: "Studio Carousel & PDF",
    carouselCardDesc:
      "Rancang slide foto Instagram & TikTok bergaya majalah yang siap geser serta e-brosur PDF multi-halaman untuk WhatsApp.",
    openCarouselBtn: "Buka Studio Carousel",
    newCarouselBtn: "Buat Carousel Baru",
    flyerStudioBadge: "POSTER SATU HALAMAN",
    flyerStudioTitle: "Studio Single Flyer / Poster",
    flyerStudioDesc:
      "Rancang poster properti satu halaman berdaya tarik tinggi dengan 9 tata letak grafis format 4:5, 1:1, dan 9:16 — ekspor PNG, JPG, dan PDF 1 halaman.",
    createFlyerCta: "Buat Flyer Baru",
    tryDemoFlyer: "Coba Demo Flyer",
    projectsTitle: "Daftar Proyek Properti Anda",
    projectsSubtitle:
      "Setiap Video Reel, Deck Carousel, dan Single Flyer tersimpan sebagai proyek terpisah secara privat di browser ini.",
    editReelBtn: "Edit Video Reel",
    editCarouselBtn: "Edit Carousel",
    openInFlyer: "Edit Flyer",
    tryDemoBtn: "Muat Demo Villa Lumina",
    tryDemoReelBtn: "Demo Reel",
    tryDemoCarouselBtn: "Demo Carousel",
    importJsonBtn: "Impor .json",
    scenesUnit: "adegan",
    slidesUnit: "slide",
    filterAll: "Semua",
    filterReels: "Video Reel",
    filterCarousels: "Carousel",
    filterFlyers: "Flyer",
    reelTypeBadge: "Video Reel",
    carouselTypeBadge: "Carousel",
    kindFlyer: "Flyer",
    cloneAsCarouselBtn: "Kloning listing ke proyek Carousel terpisah",
    cloneAsReelBtn: "Kloning listing ke proyek Video Reel terpisah",
    duplicateAsReel: "Duplikat jadi Reel",
    duplicateAsCarousel: "Duplikat jadi Carousel",
    duplicateAsFlyer: "Duplikat jadi Flyer",
  },
  carouselSteps: {
    intake: "01 Data & Foto",
    design: "02 Desain Slide",
    export: "03 Ekspor Paket",
  },
  flyerSteps: {
    intake: "01 Info & Foto",
    design: "02 Desain Poster",
    export: "03 Ekspor Poster",
  },
  topBar: {
    brandKit: "Brand",
    geminiConnected: "AI Siap",
    geminiDemo: "Kunci AI",
    projects: "Proyek",
    newProject: "Reel Baru",
    saved: "Tersimpan",
    saving: "Menyimpan...",
    saveError: "Gagal Simpan",
    aiHub: "Hub AI",
    aiConnectedCount: "terhubung",
    languageTooltip: "Ganti bahasa aplikasi & video (ID / EN)",
    undoTooltip: "Urungkan (Ctrl+Z)",
    redoTooltip: "Ulangi (Ctrl+Shift+Z)",
  },
  rooms: {
    facade: "Fasad / Depan",
    living: "Ruang Keluarga",
    kitchen: "Dapur & Makan",
    bedroom: "Kamar Tidur",
    bathroom: "Kamar Mandi",
    pool: "Kolam Renang",
    outdoor: "Taman & Balkon",
    facility: "Fasilitas",
    floorplan: "Denah",
    other: "Lainnya",
  },
  looks: {
    "luxury-editorial": {
      title: "Majalah Atelier",
      subtitle: "Serif editorial beraksen italic, tabel denah arsitek, dan kartu harga linen hangat.",
      badge: "Vila & Mewah",
    },
    "clean-modern": {
      title: "Bento Modern",
      subtitle: "Kartu bento kaca, garis rute animasi, dan tag distrik modern yang rapi.",
      badge: "Modern & Apartemen",
    },
    "flash-promo": {
      title: "Poster Kinetik",
      subtitle: "Tipografi blok Swiss tegas dan tiket harga dua kolom penarik perhatian.",
      badge: "Promo & Launch",
    },
  },
  colorGrades: {
    original: {
      label: "Asli",
      desc: "Warna kamera alami tanpa filter warna tambahan.",
    },
    "airy-daylight": {
      label: "Cahaya Pagi",
      desc: "Bayangan lebih cerah dan interior terasa lapang serta bersih.",
    },
    "golden-hour": {
      label: "Sore Keemasan",
      desc: "Nuansa hangat senja yang memikat untuk vila dan kolam renang.",
    },
    "architectural-crisp": {
      label: "Arsitektur Tajam",
      desc: "Kontras jernih dengan tone modern netral dan tegas.",
    },
    "warm-editorial": {
      label: "Editorial Hangat",
      desc: "Kehangatan majalah arsitektur dengan kedalaman film yang halus.",
    },
  },
  archetypes: {
    "architectural-luxury": {
      title: "Tur Mewah",
      subtitle: "Ritme tenang menonjolkan cahaya, detail desain, dan kelapangan ruang.",
    },
    "scroll-stopper-promo": {
      title: "Promo Cepat",
      subtitle: "Langsung menampilkan harga dan promo di 3 detik pertama.",
    },
    "lifestyle-commute": {
      title: "Lokasi & Akses",
      subtitle: "Menonjolkan keunggulan lingkungan sekitar dan akses harian.",
    },
    "investor-spec": {
      title: "Fakta Investor",
      subtitle: "Angka luas, sertifikat SHM, dan nilai properti tampil jelas.",
    },
    "photo-to-reel": {
      title: "Tur Foto",
      subtitle: "Gerakan kamera halus yang dibuat khusus untuk listing foto.",
    },
  },
  beatRoles: {
    "cold-open": "Pembuka",
    hook: "Hook",
    "hero-space": "Ruang Utama",
    specs: "Detail",
    "location-lifestyle": "Lokasi",
    "promo-proof": "Promo",
    "cta-end-card": "Penutup",
  },
  blocks: {
    "hook-classic": "Hook Utama",
    "hook-split": "Judul Split",
    "price-card": "Plinth Harga",
    "spec-chips": "Tabel Spek / Bento",
    "big-number": "Angka Besar",
    checklist: "Daftar Bernomor",
    "location-pin": "Rute & Lokasi",
    "headline-stack": "Tumpuk Judul",
    "promo-badge": "Tiket Launch",
    "agent-end-card": "Kartu Penutup",
    "no-text": "Tanpa Teks",
  },
  kenBurns: {
    "push-in": "Zoom Masuk",
    "pull-out": "Zoom Keluar",
    "pan-left": "Geser Kiri",
    "pan-right": "Geser Kanan",
    "drift-focus": "Gerak Halus",
  },
  media: {
    heading: "Listing & Materi",
    subtitle: "Tarik klip video/foto dan tempel teks broadcast WA — semua diproses lokal di browser Anda.",
    nextStyle: "Lanjut: Gaya",
    smartPasteTitle: "Tempel Teks Listing Pintar",
    smartPasteBtn: "Tempel Listing",
    smartPastePlaceholder: "Tempel teks broadcast WhatsApp, brosur, atau catatan listing di sini...",
    extractBtn: "Ekstrak Data",
    loadTxtBtn: "Muat .txt",
    clearBtn: "Bersihkan",
    tabKeyFacts: "Data Utama",
    tabHighlights: "Keunggulan & Akses",
    uploadDropTitle: "Tarik video & foto properti ke sini",
    uploadDropSub: "MP4, MOV, JPG, PNG, WebP · Dianalisis 100% di perangkat Anda",
    uploadCompactPrompt: "Tambah klip properti atau gambar denah",
    addFilesBtn: "Tambah File",
    yourClips: "Klip Anda",
    aiVisionBtn: "Tag Ruangan AI",
    aiVisionRunning: "Menganalisis Frame...",
    warningsTitle: "Catatan Listing",
    noClipsYet: "Belum ada klip media. Tarik foto atau video di atas untuk memulai.",
    removeClip: "Hapus klip",
    kprCalcBtn: "Hitung KPR",
    kprCalcTitle: "Kalkulator Simulasi KPR",
    kprDpLabel: "Uang Muka / DP (%)",
    kprRateLabel: "Suku Bunga (% / thn)",
    kprTenorLabel: "Tenor (Tahun)",
    kprMonthlyEst: "Estimasi Cicilan / Bulan",
    kprApplyBtn: "Terapkan ke Listing",
    kprMissingPriceHint: "Isi harga properti di atas terlebih dahulu (mis. Rp 6,8 M) untuk simulasi KPR.",
    fields: {
      propertyName: "Nama Properti",
      location: "Lokasi / Kawasan",
      price: "Harga Penawaran",
      certificate: "Sertifikat / Legalitas",
      beds: "K. Tidur",
      baths: "K. Mandi",
      land: "Luas Tanah (m²)",
      building: "Luas Bangunan (m²)",
      promo: "Promo / Penawaran",
      primaryAccess: "Akses Utama",
      minutes: "Menit",
      nearestLandmark: "Landmark Terdekat",
      highlights: "Keunggulan Utama",
      facilities: "Fasilitas",
      installment: "Estimasi Cicilan",
      whatsapp: "WhatsApp Agen",
    },
  },
  concept: {
    heading: "Gaya Visual & Alur Cerita",
    subtitle: "Pilih tema motion grafis, grading warna, dan sudut pandang cerita.",
    liveLookTitle: "Gaya Motion",
    liveLookBadge: "Pratinjau Langsung",
    customizeBrandBtn: "Atur Brand",
    colorGradeTitle: "Grading Warna",
    aspectRatioTitle: "Rasio Video",
    aspect916: "9:16 Vertikal",
    aspect45: "4:5 Feed",
    aspect169: "16:9 Lanskap",
    generatorTitle: "Generator Storyboard",
    storyAngle: "Sudut Cerita",
    aiWriter: "Penulis AI",
    ownScript: "Naskah Sendiri",
    briefLabel: "Catatan Kreatif / Fokus Promo",
    briefPlaceholder: "Opsional: tonjolkan infinity pool, promo free AJB, atau target pembeli...",
    ownScriptLabel: "Tempel Naskah Sendiri (1 paragraf per adegan)",
    ownScriptPlaceholder: "Baris 1: Hook pembuka...\n\nBaris 2: Tur ruang keluarga...\n\nBaris 3: Ajakan kontak WA...",
    videoLength: "Target Durasi Video",
    openingHooks: "Hook Pembuka A/B/C",
    abHooksToggle: "Buat 3 Variasi Hook Pembuka (A/B/C)",
    abHooksDesc: "Menyiapkan pembuka Harga, Lokasi, dan Gaya Hidup untuk diuji saat ekspor.",
    createStoryboardBtn: "Buat Storyboard",
    tryNewAngleBtn: "Coba Sudut Baru",
    manualEditsCaution: "Anda sudah mengedit adegan secara manual. Membuat ulang akan menggantinya.",
    keepCurrentScenesBtn: "Pertahankan Adegan Saat Ini",
  },
  scenes: {
    heading: "Editor Adegan & Klip",
    subtitle: "Atur teks di layar, potongan B-roll, framing denah, dan naskah suara.",
    rematchBtn: "Cocokkan Klip Otomatis",
    nextVoiceBtn: "Lanjut: Suara",
    tabSuper: "Teks & Tata Letak",
    tabShots: "Klip & Framing",
    tabScript: "Naskah Suara",
    positionLabel: "Zona Teks",
    positions: {
      top: "Atas",
      upper: "Atas Tengah",
      center: "Tengah",
      lower: "Bawah",
    },
    layoutLabel: "Blok Desain",
    cleanVideoBanner: "Adegan visual bersih — tidak ada teks yang ditampilkan pada bagian ini.",
    addHeadlineBtn: "Tambah Judul Teks",
    kickerLabel: "Label Atas / Kicker",
    headlineLabel: "Judul Utama",
    subheadlineLabel: "Subjudul",
    badgeLabel: "Lencana / Tag",
    checklistLabel: "Poin Checklist",
    specDockLabel: "Tabel Spesifikasi",
    addSpecBtn: "Tambah Spek",
    resetSpecsBtn: "Reset Spek",
    closingBrandBtn: "Edit Kartu Penutup Brand",
    qrToggleTitle: "Kode QR WhatsApp",
    qrToggleSub: "Tampilkan QR WhatsApp yang siap dipindai pada kartu penutup.",
    qrShown: "QR Tampil",
    qrHidden: "QR Sembunyi",
    shotsTitle: "Potongan B-Roll Adegan",
    resetAutoBtn: "Reset Otomatis",
    addShotBtn: "Tambah Cut",
    cameraMotionLabel: "Gerak Kamera",
    framingLabel: "Mode Framing",
    framingCover: "Penuh Layar (Cover)",
    framingFrosted: "Tampil Utuh + Latar Buram",
    swapClipBtn: "Ganti Klip",
    pinShotBtn: "Kunci Klip",
    pinnedLabel: "Terkunci",
    voiceScriptLabel: "Narasi Suara",
    refreshVoiceBtn: "Perbarui Voiceover",
    phraseSyncLabel: "Potong per Frasa",
    phraseSyncHint: "Klik jeda frasa untuk menyisipkan pergantian klip tepat di kata tersebut.",
    noScenesEmpty: "Belum ada adegan di reel ini.",
    addFirstSceneBtn: "Tambah Adegan Pertama",
    pacingLabel: "Ritme Cut",
    pacingCalm: "Tenang",
    pacingBalanced: "Seimbang",
    pacingFast: "Cepat",
    addSceneBtn: "Tambah Adegan",
    duplicateSceneBtn: "Duplikat",
    deleteSceneBtn: "Hapus",
    focalPickerTitle: "Titik Fokus Subjek",
    focalPickerHint: "Klik pratinjau frame untuk mengatur titik fokus framing klip ini.",
    focalResetBtn: "Tengah",
    captionStyleTitle: "Gaya Subtitle",
    captionStyleKaraoke: "Sorotan Karaoke",
    captionStyleSentence: "Kalimat Bersih",
  },
  audio: {
    heading: "Suara, Musik & Efek",
    subtitle: "Buat narasi AI studio atau rekam suara sendiri, dipadukan musik sinkron ketukan.",
    nextCarouselBtn: "Lanjut: Carousel →",
    nextExportBtn: "Lanjut: Ekspor",
    staleBannerText: "Naskah atau bahasa berubah sejak suara terakhir dibuat. Perbarui voiceover agar sinkron.",
    refreshVoiceBtn: "Perbarui Suara",
    tabAiVoice: "Voiceover AI",
    tabMyVoice: "Suara Saya",
    voiceEngineLabel: "Mesin Suara",
    voiceEngineDemo: "Demo Lokal",
    voiceEngineGemini: "Gemini TTS",
    voiceEngineElevenLabs: "ElevenLabs",
    voiceEngineOpenAi: "OpenAI TTS",
    voiceSelectLabel: "Pilih Suara Presenter",
    voiceModelLabel: "Model Suara",
    refreshVoicesBtn: "Muat Ulang Suara",
    connectProviderPrompt: "Hubungkan kunci API di Hub AI untuk membuka suara studio live.",
    speakingStyle: "Gaya Bicara",
    toneWarm: "Editorial Hangat",
    toneCalm: "Tenang Mewah",
    toneEnergetic: "Promo Tegas",
    speakingSpeed: "Kecepatan Bicara",
    createVoiceBtn: "Buat Voiceover",
    pronunciationTitle: "Aturan Pelafalan",
    pronunciationFrom: "Tertulis",
    pronunciationTo: "Dibaca sebagai",
    addRuleBtn: "Tambah Aturan",
    recordMicBtn: "Rekam Mikrofon",
    stopRecBtn: "Hentikan Rekaman",
    uploadVoiceBtn: "Unggah File Suara",
    teleprompterTitle: "Naskah Teleprompter",
    whisperActiveBadge: "Sinkron Kata Whisper Aktif",
    musicTitle: "Musik Latar",
    musicSub: "Volume otomatis mengecil saat narasi bicara dan selaras dengan beat.",
    uploadMusicBtn: "Unggah Musik",
    clearCustomMusicBtn: "Pakai Musik Bawaan",
    previewMixBtn: "Dengarkan Mix",
    stopMixBtn: "Hentikan Mix",
    musicVolume: "Volume Musik",
    beatSyncBtn: "Sinkronkan Cut ke Beat",
    sfxTitle: "Efek Suara Transisi",
    sfxSub: "Efek halus whoosh dan klik ringan saat pergantian klip dan kartu.",
    sfxLevels: {
      off: "Mati",
      subtle: "Halus",
      crisp: "Tegas",
    },
    sampleBtn: "Sampel",
    stopSampleBtn: "Hentikan",
    quotaRemainingPrefix: "Sisa kuota:",
  },
  carousel: {
    heading: "Carousel & E-Brosur",
    subtitle: "Rancang slide foto Instagram & TikTok yang siap geser serta e-brosur PDF untuk WhatsApp.",
    downloadPdfBtn: "Unduh PDF",
    downloadZipBtn: "Unduh Semua (.zip)",
    nextExportBtn: "Lanjut: Ekspor →",
    regenerateBtn: "Buat Ulang Deck",
    formatLabel: "Format Slide",
    format4x5: "4:5 Feed (1080×1350)",
    format9x16: "9:16 Story (1080×1920)",
    textScaleLabel: "Ukuran Teks",
    textScales: {
      compact: "Ringkas",
      standard: "Standar",
      bold: "Besar",
    },
    seamlessSplitLabel: "Sampul Split Mulus",
    seamlessSplitHint: "Membentangkan foto utama Slide 1 secara menyambung ke Slide 2.",
    slideCounterLabel: "Nomor Slide (1 / N)",
    swipeHintLabel: "Petunjuk Geser (Geser →)",
    addSlideBtn: "Tambah Slide",
    duplicateSlideBtn: "Duplikat",
    deleteSlideBtn: "Hapus",
    moveLeftBtn: "Geser Kiri",
    moveRightBtn: "Geser Kanan",
    tabCopyLayout: "Teks & Tata Letak",
    tabPhotoFraming: "Foto & Framing",
    layoutLabel: "Blok Desain",
    positionLabel: "Zona Teks",
    kickerLabel: "Label Atas / Kicker",
    headlineLabel: "Judul Utama",
    subheadlineLabel: "Subjudul",
    badgeLabel: "Lencana / Tag",
    specPairsLabel: "Tabel Spesifikasi",
    listItemsLabel: "Poin Daftar",
    assetPickerLabel: "Foto / Frame Slide",
    seamlessSlide2Notice: "Split Mulus aktif — Slide 2 menyambung foto utama Slide 1 melintasi batas slide.",
    framingLabel: "Mode Framing",
    focalPickerLabel: "Titik Fokus Subjek",
    prevSlideBtn: "Slide Sebelumnya",
    nextSlideBtn: "Slide Berikutnya",
    slideRoles: {
      "hook-cover": "Sampul Hook",
      "hero-space": "Ruang Utama",
      "spec-card": "Spesifikasi",
      "signature-room": "Ruang Unggulan",
      "location-access": "Lokasi & Akses",
      "floorplan-kpr": "Denah & KPR",
      "cta-card": "CTA WhatsApp",
    },
    themePackLabel: "Paket Tema Editorial",
    themePacks: {
      "editorial-ivory": {
        title: "Ivory Editorial",
        desc: "Kertas gading hangat, aksen emas lembut, dan tinta arang espresso.",
      },
      "bold-colorblock": {
        title: "Blok Warna Tegas",
        desc: "Kanvas putih bersih, blok indigo royal, dan aksen koral-crimson menyala.",
      },
      "atmospheric-luxe": {
        title: "Luxe Atmosfer",
        desc: "Kertas kabut es, blok biru samudra pekat, dan aksen teal pesisir.",
      },
      "botanical-estate": {
        title: "Estetika Botani",
        desc: "Kertas sage lembut, panel hijau pinus pekat, dan aksen hijau botani segar.",
      },
      "emerald-champagne": {
        title: "Zamrud Sampanye",
        desc: "Kertas pasir sampanye hangat, blok hijau hutan pekat, dan aksen zamrud permata.",
      },
      "sunset-architect": {
        title: "Arsitek Senja",
        desc: "Kertas blush terakota hangat, blok umber, dan aksen oranye senja pekat.",
      },
      "olive-horizon": {
        title: "Cakrawala Zaitun",
        desc: "Kertas linen hangat, blok tanah liat terakota, dan aksen zaitun Toscana.",
      },
      "monochrome-noir": {
        title: "Monokrom Noir",
        desc: "Kertas gelap obsidian murni, blok karbon slate, dan aksen perak platinum hangat.",
      },
    },
    customColorsLabel: "Penyesuaian Warna Kustom",
    paperColorLabel: "Kertas / Latar",
    blockColorLabel: "Blok Utama",
    accentColorLabel: "Aksen / Pil",
    syncBrandKitBtn: "Sinkron Brand Kit",
    resetPaletteBtn: "Reset",
    brandFooterLabel: "Bilah Footer Brand Agensi",
    multiPhotoPickerLabel: "Foto Kolase (Maks. 4)",
    multiPhotoPickerHint: "Pilih hingga 4 foto ruangan untuk ditampilkan pada grid Polaroid fasilitas.",
    nextDesignBtn: "Lanjut: Desain Slide →",
    nextExportPackBtn: "Lanjut: Ekspor Paket →",
    backIntakeBtn: "← Data & Foto",
    exportStepTitle: "Ekspor Carousel & E-Brosur",
    exportStepSubtitle:
      "Render slide 4:5 Instagram tajam, slide 9:16 TikTok/Story, dan e-brosur PDF multi-halaman siap kirim ke WhatsApp.",
    renderCarouselBtn: "Render File Pilihan",
    downloadCarouselZipBtn: "Unduh Semua (.zip)",
    readyFilesTitle: "File Carousel Siap Unduh",
    slideLayouts: {
      "hero-editorial-band": { label: "Pita Editorial Utama", short: "Pita Utama" },
      "magazine-split-header": { label: "Tajuk Split Majalah", short: "Split Majalah" },
      "color-block-inset": { label: "Inset Blok Warna", short: "Blok Warna" },
      "polaroid-amenity-grid": { label: "Grid Polaroid 4 Foto", short: "Grid 4 Foto" },
      "icon-dock-showcase": { label: "Etalase Dock Ikon", short: "Dock Ikon" },
      "angled-bento-card": { label: "Kartu Bento Dinamis", short: "Kartu Bento" },
      "blueprint-kpr-sheet": { label: "Lembar Denah & KPR", short: "Denah & KPR" },
      "advisor-split-cta": { label: "Split CTA Konsultan", short: "CTA Agen" },
    },
  },
  flyer: {
    designTitle: "Desainer Poster Tunggal",
    designSubtitle:
      "Pilih tata letak poster grafis properti, palet warna, format, dan teks penawaran Anda.",
    formatLabel: "Format Poster",
    formats: {
      "4:5": "4:5 Feed (1080×1350)",
      "1:1": "1:1 Persegi (1080×1080)",
      "9:16": "9:16 Story (1080×1920)",
    },
    textScaleLabel: "Ukuran Teks",
    textScales: {
      compact: "Ringkas",
      standard: "Standar",
      bold: "Besar",
    },
    campaignTagLabel: "Tag Kampanye",
    campaignTags: {
      "just-listed": "Listing Baru",
      "open-house": "Open House",
      "hot-promo": "Promo Spesial",
      "for-rent": "Disewakan",
      "investment-plan": "Skema Investasi",
      "just-sold": "Terjual",
    },
    regenerateCopy: "Buat Ulang Teks",
    colorStudioTitle: "Studio Warna Editorial",
    colorStudioHint:
      "Pilih paket palet kurasi atau sesuaikan warna kertas, blok utama, dan aksen.",
    customPaper: "Kertas / Latar",
    customBlock: "Blok Utama",
    customAccent: "Aksen / Pil",
    resetColors: "Reset Warna",
    layoutGalleryTitle: "Galeri Tata Letak Poster",
    layoutGalleryHint:
      "9 template poster properti satu halaman — pratinjau langsung di layar.",
    layouts: {
      "sky-pedestal-cards": { title: "Kartu Pedestal Langit", badge: "Hero + Kartu" },
      "weekend-icon-trio": { title: "Trio Ikon Promo", badge: "Promo + 3 Ikon" },
      "vertical-ribbon-footer": { title: "Pita Vertikal Footer", badge: "Pita Editorial" },
      "payment-milestone-pillars": { title: "Pilar Skema Pembayaran", badge: "KPR + Poin" },
      "glass-feature-sidebar": { title: "Sidebar Kaca Fitur", badge: "Spek Kaca" },
      "minimal-corner-overlap": { title: "Bingkai Sudut Minimalis", badge: "Bingkai Galeri" },
      "triptych-stat-bar": { title: "Triptik & Bar Statistik", badge: "Grid 3 Foto" },
      "arch-edge-pills": { title: "Lengkung & Pil Sisi", badge: "Lengkung Mewah" },
      "aerial-pin-callouts": { title: "Pin Lokasi Udara", badge: "Pin Lokasi" },
    },
    copyInspectorTitle: "Teks & Penawaran Poster",
    kickerLabel: "Label Atas / Kicker",
    headlineLabel: "Judul Utama",
    subheadlineLabel: "Subjudul",
    priceLabel: "Tampilan Harga",
    installmentLabel: "Estimasi Cicilan / KPR",
    badgeLabel: "Lencana Promo / Legalitas",
    ctaLabel: "Teks Tombol CTA",
    photosTitle: "Foto Poster & Framing",
    heroPhotoLabel: "Foto Utama (Hero)",
    secondaryPhotosLabel: "Foto Ruangan Tambahan (Maks. 4)",
    secondaryPhotosHint:
      "Digunakan pada tata letak multi-foto seperti Triptik & Kartu Pedestal.",
    emptySlot: "Belum ada foto",
    fitModeLabel: "Mode Framing Foto",
    fitCover: "Penuh Bingkai (Cover)",
    fitFrosted: "Tampil Utuh + Latar Buram",
    focalHint: "Klik pada pratinjau poster untuk mengatur titik fokus foto utama.",
    showBrandFooter: "Tampilkan Footer Brand Agensi",
    showWhatsappQr: "Tampilkan Kode QR WhatsApp",
    specsAccordionTitle: "Spesifikasi Utama (Maks. 4)",
    specLabelPlaceholder: "Label (mis. LT)",
    specValuePlaceholder: "Nilai (mis. 420 m²)",
    featuresAccordionTitle: "Keunggulan & Fitur",
    featurePlaceholder: "Keunggulan atau fasilitas...",
    pinsAccordionTitle: "Pin Lokasi & Akses",
    pinLabelPlaceholder: "Lokasi (mis. Gerbang Tol)",
    pinTimePlaceholder: "Waktu / Jarak (mis. 5 Menit)",
    addPin: "Tambah Pin",
    removeItem: "Hapus",
    backToIntake: "← Info & Foto",
    nextToExport: "Lanjut: Ekspor Poster →",
    stageBadge: "Single Flyer · Satu Halaman",
    stageFocalHint: "Klik foto poster untuk atur titik fokus",
    exportTitle: "Ekspor Poster Tunggal",
    exportSubtitle:
      "Render PNG tajam tanpa kompresi, JPG sosmed multi-rasio, dan PDF 1 halaman siap cetak.",
    quickExportTitle: "Unduh Cepat Satu Klik",
    quickPng: "Unduh PNG",
    quickJpg: "Unduh JPG",
    quickPdf: "Unduh PDF 1 Halaman",
    packTitle: "Paket Poster Multi-Format",
    packHint:
      "Render semua rasio media sosial beserta flyer PDF 1 halaman & caption WhatsApp sekaligus.",
    includePng: "Master PNG Tajam (Rasio Aktif)",
    include4x5: "Feed Instagram 4:5 (1080×1350 JPG)",
    include1x1: "Feed Persegi 1:1 (1080×1080 JPG)",
    include9x16: "Story / Status 9:16 (1080×1920 JPG)",
    includePdf: "Flyer WhatsApp 1 Halaman (PDF)",
    includeCaptionTxt: "Caption & Tagar Sosmed (.txt)",
    renderPackCta: "Render Paket Poster",
    renderingLabel: "Merender Poster...",
    downloadAllZip: "Unduh Semua (.zip)",
    renderedFilesTitle: "File Poster Siap Unduh",
    downloadFile: "Unduh",
    noFilesYet:
      "Belum ada file poster yang dirender. Klik Render Paket Poster di atas untuk membuatnya.",
    captionCardTitle: "Caption WhatsApp & Sosmed",
    copyCaption: "Salin Caption",
    copiedCaption: "Tersalin!",
    backToDesign: "← Desain Poster",
  },
  export: {
    heading: "Ekspor Paket Video",
    subtitle: "Render video MP4 1080×1920 30fps dan poster sampul langsung di browser Anda.",
    fastExportReady: "WebCodecs MP4 Cepat Siap",
    standardExportReady: "Perekam Browser Standar Siap",
    preflightMedia: "Klip Media",
    preflightVoice: "Voiceover",
    preflightWhatsapp: "CTA WhatsApp",
    preflightSynced: "Sinkron",
    preflightRefresh: "Perlu Diperbarui",
    preflightSetup: "Belum Dibuat",
    preflightMissingWa: "Nomor Kosong",
    includeLabel: "Pilih File Ekspor",
    deliverables: {
      master: {
        title: "Video Utama (MP4)",
        desc: "Iklan vertikal 9:16 lengkap dengan tipografi, subtitle, voiceover, musik & SFX.",
      },
      hooks: {
        title: "Variasi Hook A/B/C (3× MP4)",
        desc: "Tiga pembuka terpisah (Harga, Lokasi, Gaya Hidup) untuk tes performa iklan.",
      },
      clean: {
        title: "Master Bersih Tanpa Teks (MP4)",
        desc: "Klip berwarna & audio lengkap tanpa teks layar maupun subtitle.",
      },
      cover: {
        title: "Poster Sampul (JPG)",
        desc: "Gambar sampul resolusi tinggi 1080×1920 untuk Reels & TikTok.",
      },
      caption: {
        title: "Caption & Tagar Sosmed (.txt)",
        desc: "Teks siap tempel untuk Instagram Reels, TikTok, dan YouTube Shorts.",
      },
    },
    exportBtn: "Ekspor Paket",
    exportingBtn: "Merender...",
    cancelBtn: "Batalkan Ekspor",
    readyToDownload: "Siap Diunduh",
    downloadAllBtn: "Unduh Semua",
    saveBtn: "Simpan",
    socialCaptionTitle: "Caption Media Sosial",
    copyCaptionBtn: "Salin Caption",
    copiedBtn: "Tersalin!",
    captionTextLabel: "Teks Caption",
    hashtagsLabel: "Tagar",
    aspectFormatLabel: "Format Kanvas",
    subtitlesSrtLabel: "Subtitle (.srt)",
    subtitlesSrtDesc: "File subtitle SubRip standar untuk Reels, TikTok, YouTube & CapCut.",
    carousel4x5Label: "Carousel Instagram 4:5 (JPG)",
    carousel4x5Desc: "Gambar slide 1080×1350 resolusi tinggi untuk feed Instagram & Facebook.",
    carousel9x16Label: "Slide Story / TikTok 9:16 (JPG)",
    carousel9x16Desc: "Slide vertikal 1080×1920 layar penuh untuk TikTok Photo Mode & IG Story.",
    carouselPdfLabel: "E-Brosur WhatsApp (PDF)",
    carouselPdfDesc: "Brosur PDF multi-halaman siap kirim langsung ke calon pembeli via WhatsApp.",
    downloadZipBtn: "Unduh ZIP",
    shareBtn: "Bagikan",
    shareAllBtn: "Bagikan Semua",
    shareFileTooltip: "Bagikan lewat menu berbagi perangkat",
    sharedToast: "Berhasil dibagikan.",
    shareUnsupportedToast:
      "Berbagi file langsung tidak didukung di browser ini. Gunakan tombol Unduh.",
    shareFailedToast: "Gagal membagikan file. Coba unduh sebagai gantinya.",
    qualityLabel: "Kualitas Ekspor",
    quality1080: "Full HD 1080p",
    quality720: "Cepat 720p",
    quality1080Hint: "Resolusi master tajam · Pilih Cepat 720p di HP",
    quality720Hint: "Lebih cepat di HP & lebih ringan untuk WhatsApp",
  },
  stage: {
    play: "Putar",
    pause: "Jeda",
    mute: "Bisukan",
    unmute: "Bunyikan",
    fullscreen: "Layar Penuh",
    exitFullscreen: "Keluar Layar Penuh",
    subtitles: "Subtitle",
    safeGuide: "Area Aman",
    editScenesBtn: "Edit Adegan",
    hoverHint: "Spasi untuk putar · Panah untuk geser frame",
    karaokeToggleLabel: "Karaoke",
  },
  brandDrawer: {
    title: "Identitas Brand & Warna",
    subtitle: "Sesuaikan identitas agensi, kartu penutup, dan warna tema aktif.",
    identitySection: "Identitas Agensi",
    agentSection: "Kontak Agen",
    surfaceSection: "Permukaan Kartu & Watermark",
    paletteSection: "Warna Tema Aktif",
    fontsSection: "Tipografi",
    agencyName: "Nama Agensi",
    agentName: "Nama Agen",
    agentRole: "Jabatan Agen",
    agentWhatsapp: "Nomor WhatsApp",
    logoLabel: "Logo Agensi",
    uploadLogoBtn: "Unggah Logo",
    removeBtn: "Hapus",
    agentPhotoLabel: "Foto Agen",
    uploadPhotoBtn: "Unggah Foto",
    surfaceStyleLabel: "Gaya Permukaan Kartu",
    surfaceGlassDark: "Kaca Gelap",
    surfaceGlassLight: "Kaca Terang",
    surfaceEditorialWarm: "Linen Hangat",
    watermarkLabel: "Posisi Watermark",
    watermarkTopLeft: "Kiri Atas",
    watermarkTopRight: "Kanan Atas",
    watermarkNone: "Sembunyikan",
    showQrLabel: "Tampilkan QR WhatsApp di Kartu Penutup",
    resetPaletteBtn: "Reset Warna Tema",
    closeBtn: "Selesai",
  },
  projectsDrawer: {
    title: "Daftar Proyek",
    subtitle: "Tersimpan aman secara lokal di browser Anda (IndexedDB).",
    newProjectBtn: "Buat Reel Baru",
    newReelBtn: "Reel Baru",
    newCarouselBtn: "Carousel Baru",
    newFlyer: "+ Flyer Baru",
    newFlyerBtn: "Flyer Baru",
    loadDemoBtn: "Muat Demo Villa Lumina",
    tryDemoReelBtn: "Demo Reel",
    tryDemoCarouselBtn: "Demo Carousel",
    tryDemoFlyerBtn: "Demo Flyer",
    openBtn: "Buka",
    duplicateBtn: "Duplikat",
    deleteBtn: "Hapus",
    activeBadge: "Aktif",
    statusDraft: "Draf",
    statusReady: "Suara Siap",
    statusExported: "Sudah Ekspor",
    emptyState: "Belum ada proyek tersimpan.",
    closeBtn: "Tutup",
    renameBtn: "Ubah Nama",
    saveNameBtn: "Simpan",
    cancelBtn: "Batal",
    exportJsonBtn: "Ekspor JSON",
    importJsonBtn: "Impor JSON",
    importSuccessToast: "Cadangan proyek berhasil diimpor.",
    importErrorToast: "Gagal mengimpor file JSON proyek.",
    filterAll: "Semua",
    filterReels: "Video Reel",
    filterCarousels: "Carousel",
    filterFlyers: "Flyer",
    reelTypeBadge: "Video Reel",
    carouselTypeBadge: "Carousel",
    flyerTypeBadge: "Flyer",
    cloneAsCarouselBtn: "Kloning listing ke proyek Carousel terpisah",
    cloneAsReelBtn: "Kloning listing ke proyek Video Reel terpisah",
    cloneAsFlyerBtn: "Kloning listing ke proyek Single Flyer terpisah",
  },
  aiDrawer: {
    title: "Penyedia AI (BYOK)",
    subtitle: "Gunakan kunci API Anda sendiri untuk naskah, tag ruangan vision, suara studio, dan sinkron kata Whisper.",
    activeRoutingSection: "Mesin Studio Aktif",
    creativeEngineLabel: "Penyedia Storyboard & Vision",
    voiceEngineLabel: "Mesin Voiceover",
    offlinePlannerLabel: "Planner Offline",
    demoVoiceLabel: "Suara Demo (Gratis)",
    providersSection: "Kunci API Penyedia",
    whisperSection: "Subtitle Presisi",
    whisperToggleTitle: "Sinkronisasi Kata OpenAI Whisper",
    whisperToggleSub: "Otomatis menyelaraskan rekaman suara sendiri & OpenAI TTS hingga milidetik per kata.",
    apiKeyPlaceholder: "Tempel kunci API...",
    saveKeyBtn: "Simpan",
    testKeyBtn: "Uji",
    clearKeyBtn: "Hapus",
    connectedBadge: "Terhubung",
    notConfiguredBadge: "Belum Diisi",
    modelLabel: "Model",
    scriptVisionModelLabel: "Model Naskah & Vision",
    voiceTtsModelLabel: "Model Suara TTS",
    ttsModelLabel: "Model TTS",
    ttsVoiceLabel: "Suara TTS",
    wordSyncModelLabel: "Model Sinkron Kata",
    baseUrlLabel: "URL Dasar",
    voiceLabel: "Suara",
    refreshVoicesBtn: "Ambil Daftar Suara",
    syncVoicesShortBtn: "Muat Suara",
    clonedBadge: "Kloning",
    quickPickModelsLabel: "Pilihan Model Cepat",
    freeKeyLinkLabel: "Dapatkan Kunci Gratis di Google AI Studio",
    anthropicCorsNotice: "Koneksi langsung browser-ke-Anthropic dengan header CORS aman — kunci tidak pernah melewati server perantara.",
    onLabel: "Aktif",
    offLabel: "Mati",
    languageTitle: "Pengaturan Bahasa",
    appInterfaceLabel: "Antarmuka aplikasi",
    videoScriptVoiceLabel: "Naskah & suara video",
    costTitle: "Estimasi Biaya & Kredit (Proyek Ini)",
    costVisionRow: "Tag Ruangan Vision",
    costStoryboardRow: "Storyboard & Hook",
    costVoiceRow: "Voiceover & Sinkron",
    costTotalFooter: "Estimasi Total / Reel",
    costWithVisionNote: "termasuk Vision",
    costFreeTier: "Gratis",
    costLocalFree: "Lokal (Rp 0)",
    costOffline: "Offline",
    costDemo: "Demo",
    costUpload: "Unggahan",
    costClipsUnit: "klip",
    costCharsUnit: "kar",
    costCreditsUnit: "kr",
    costTokensUnit: "tok",
    costNoVisionKey: "Belum ada kunci Vision",
    costDisclaimer: "Estimasi berdasarkan tarif API 2026 (1 USD ≈ Rp 16.200).",
    localStorageNotice: "Kunci hanya tersimpan di localStorage browser Anda dan dikirim langsung ke masing-masing penyedia.",
    closeBtn: "Selesai",
    elevenQuotaLabel: "Saldo Kredit ElevenLabs",
    elevenQuotaRemaining: "tersisa",
    elevenQuotaReelsLeft: "reel tersisa",
    elevenQuotaRefreshBtn: "Segarkan Kuota",
    fetchModelsBtn: "Ambil Model",
    fetchingModelsBtn: "Mengambil...",
    fetchedModelsCount: "model ditemukan",
  },
  toasts: {
    projectDeleted: "Proyek dihapus dari penyimpanan browser.",
    storageFallbackWarning:
      "Penyimpanan browser dibatasi; studio berjalan dalam mode memori sementara.",
    emptyPastedScript: "Tempel minimal satu baris naskah sebelum menyusun storyboard.",
    noScenesForVoice: "Tambahkan atau buat adegan terlebih dahulu sebelum membuat voiceover.",
    noScenesForExport: "Tambahkan minimal satu adegan sebelum mengekspor.",
    noScenesForVoiceUpload: "Buat adegan terlebih dahulu sebelum mengimpor rekaman suara.",
    noAssetsForVision: "Tambahkan foto atau video terlebih dahulu sebelum analisis AI Vision.",
    noSupportedMedia: "Tidak ditemukan file video atau foto yang didukung.",
    needOneScene: "Video reel membutuhkan minimal satu adegan.",
    maxShotsPerScene: "Satu adegan dapat menampung maksimal 4 klip B-roll.",
    sceneTooShortForShot: "Durasi adegan terlalu singkat untuk potongan baru (minimal 0,8 dtk/klip).",
    rematchedFootage: "Klip otomatis dicocokkan ulang ke setiap adegan berdasarkan skor kualitas.",
    resetCustomBgm: "Kembali menggunakan musik bawaan studio.",
    bgmPreviewError: "Gagal memutar pratinjau musik.",
    audioAuditionError: "Gagal memutar pratinjau campuran audio.",
    paletteReset: "Palet warna tampilan dikembalikan ke bawaan.",
    geminiKeyRequired: "Masukkan kunci gratis Google AI Studio terlebih dahulu.",
    geminiKeySaved: "Kunci API Gemini terverifikasi dan tersimpan lokal di browser Anda.",
    geminiKeyVerifyFailed: "Gagal memverifikasi kunci API Gemini.",
    geminiKeyUnreachable: "Tidak dapat terhubung ke Gemini API saat ini.",
    geminiKeyCleared: "Kunci API Gemini dihapus.",
    geminiKeyClearedDemo: "Kunci API dihapus. Beralih ke Mode Demo offline.",
    storyboardFailed: "Gagal menyusun storyboard.",
    voiceFailed: "Pembuatan voiceover gagal.",
    visionFailed: "Analisis AI Vision gagal.",
    exportFailed: "Ekspor gagal.",
    exportCancelled: "Ekspor dibatalkan.",
    backupReadError: "Gagal mengekspor cadangan proyek.",
    voiceDecodeError: "Gagal mendekode audio yang diunggah.",
    bgmDecodeError: "Gagal mendekode file musik yang diunggah.",
    mediaScanError: "Gagal memindai file yang dipilih.",
    fileReadError: "Gagal membaca teks dari file ini.",
    downloadUnavailable: "Unduhan browser tidak tersedia.",
    zipError: "Gagal membuat arsip ZIP.",
    offlineDemoPlanner: "Perencana Demo Offline",
    demoVoiceReady:
      "Voiceover siap menggunakan Demo Synth (tambahkan kunci API di AI Hub untuk suara studio langsung).",
  },
};

export function getUiCopy(lang: UiLanguage): UiCopy {
  return lang === "id" ? ID_COPY : EN_COPY;
}
