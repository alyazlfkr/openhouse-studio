export {
  SAFE_BOUNDS,
  createRecordingContext2D,
  estimateTextWidth,
  isBoldFont,
  parseFontSize,
  type BoundingBox,
  type CanvasGradientLike,
  type CanvasImageSourceLike,
  type CanvasLike2D,
  type CanvasLineCapLike,
  type CanvasLineJoinLike,
  type CanvasPaintStyle,
  type CanvasPatternLike,
  type CanvasTextAlignLike,
  type CanvasTextBaselineLike,
  type RecordedDrawOp,
  type RecordedGradient,
  type RecordedTextCall,
  type RecordingContext2D,
  type SafeBoundsRect,
  type TextMetricsLike,
} from "./context.ts";

export {
  clamp,
  clamp01,
  computeEntranceTransform,
  computeSceneEnvelope,
  computeStaggerWindow,
  cubicBezier,
  easeEditorial,
  easeInOutCubic,
  easeOutCubic,
  easeOutExpo,
  easeOutQuart,
  easeSpringPop,
  lerp,
  type MotionTransformState,
  type SceneEnvelopeOptions,
  type SceneEnvelopeResult,
} from "./easing.ts";

export {
  computeContainFitRect,
  computeCoverFitRect,
  computeKenBurnsTransform,
  type CoverFitRect,
  type KenBurnsTransform,
} from "./ken-burns.ts";

export {
  buildWhatsappUrl,
  drawQrCode,
  generateWhatsappQrMatrix,
  normalizeWhatsappPhone,
  type DrawQrOptions,
  type QrMatrix,
} from "./qr-renderer.ts";

export {
  buildFontString,
  drawClampedText,
  drawRoundedRectPath,
  fillRoundedRect,
  fitTextLines,
  getContrastTextColor,
  hexToRgba,
  isDrawableMediaSource,
  parseColor,
  relativeLuminance,
  strokeRoundedRect,
  wrapText,
  type ClampedTextOptions,
  type ClampedTextShadowOptions,
  type ClampedTextStrokeOptions,
  type FitTextOptions,
  type FittedTextLayout,
  type RgbaColor,
} from "./draw-utils.ts";

export {
  resolveFontFamily,
  resolveVisualTheme,
  type HeadlineEmphasisStyle,
  type ResolvedVisualTheme,
} from "./theme.ts";

export {
  renderDesignBlock,
  type DesignBlockRenderInput,
  type DesignBlockRenderResult,
} from "./blocks.ts";

export {
  CAPTION_PRESET_CONFIGS,
  KARAOKE_WORDS_PER_PAGE,
  findActiveCaptionCue,
  getCaptionReservedBottomPx,
  renderCaptionBar,
  synthesizeProportionalCueWords,
  type CaptionPresetConfig,
  type CaptionRenderResult,
  type RenderCaptionBarOptions,
} from "./captions.ts";

export {
  getSafeZoneGuides,
  renderSafeZoneHud,
  type SafeZoneGuideKind,
  type SafeZoneGuideRect,
} from "./safe-zones.ts";

export {
  COLOR_GRADE_CONFIGS,
  renderOverlayFrame,
  renderStudioPreviewFrame,
  renderWatermark,
  resolveDefaultTransitionStyle,
  type ColorGradeConfig,
  type OverlayFrameInput,
  type OverlayFrameResult,
  type ShotTransitionStyle,
  type StudioPreviewFrameInput,
} from "./renderer.ts";

export {
  countNonTransparentPixels,
  createRgbaSurface,
  createSoftwareContext2D,
  renderOverlayToRgbaBuffer,
  type RgbaSurface,
  type SoftwareCanvasContext2D,
} from "./pixel-surface.ts";

export {
  CAROUSEL_THEME_PRESETS,
  GRAPHIC_TEXT_SCALE_MULTIPLIERS,
  renderCarouselSlideFrame,
  resolveCarouselPalette,
  scaleGraphicFont,
  type CarouselSeamlessMode,
  type CarouselSecondaryMediaInput,
  type CarouselSlideFrameInput,
  type CarouselSlideFrameResult,
  type CarouselThemePresetPalette,
  type ResolvedCarouselPalette,
} from "./carousel-renderer.ts";

export {
  renderFlyerPosterFrame,
  type FlyerPosterFrameInput,
  type FlyerPosterFrameResult,
} from "./flyer-renderer.ts";
