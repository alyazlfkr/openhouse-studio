import {
  ASPECT_RATIO_DIMENSIONS,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CAROUSEL_SLIDE_LAYOUTS,
  CAROUSEL_THEME_PACKS,
  CarouselThemePackSchema,
  DesignBlockTypeSchema,
  EntranceMotionSchema,
  FLYER_FORMAT_DIMENSIONS,
  FLYER_LAYOUT_IDS,
  GRAPHIC_TEXT_SCALES,
  KenBurnsMoveSchema,
  SafeZonePlatformSchema,
  createDefaultBrandKit,
  createDefaultPropertySpec,
  type CaptionCue,
  type CarouselSlide,
  type CarouselSlideLayout,
  type DesignBlockType,
  type FlyerConfig,
  type FlyerFormatPreset,
  type GraphicTextScale,
  type Scene,
} from "@revs/shared-types";
import { describe, expect, it } from "vitest";
import {
  drawFittedSingleLineText,
  fitSingleLineFontSize,
} from "../src/draw-utils.ts";
import {
  CAROUSEL_THEME_PRESETS,
  COLOR_GRADE_CONFIGS,
  GRAPHIC_TEXT_SCALE_MULTIPLIERS,
  KARAOKE_WORDS_PER_PAGE,
  SAFE_BOUNDS,
  buildWhatsappUrl,
  computeContainFitRect,
  computeCoverFitRect,
  computeEntranceTransform,
  computeKenBurnsTransform,
  computeSceneEnvelope,
  computeStaggerWindow,
  countNonTransparentPixels,
  createRecordingContext2D,
  cubicBezier,
  drawQrCode,
  easeSpringPop,
  estimateTextWidth,
  findActiveCaptionCue,
  fitTextLines,
  generateWhatsappQrMatrix,
  getSafeZoneGuides,
  hexToRgba,
  isDrawableMediaSource,
  normalizeWhatsappPhone,
  parseColor,
  parseFontSize,
  relativeLuminance,
  renderCaptionBar,
  renderCarouselSlideFrame,
  renderDesignBlock,
  renderFlyerPosterFrame,
  renderOverlayFrame,
  renderOverlayToRgbaBuffer,
  renderSafeZoneHud,
  renderStudioPreviewFrame,
  renderWatermark,
  resolveCarouselPalette,
  resolveDefaultTransitionStyle,
  resolveFontFamily,
  resolveVisualTheme,
  scaleGraphicFont,
  synthesizeProportionalCueWords,
  type BoundingBox,
  type CanvasLike2D,
  type RecordingContext2D,
  type ShotTransitionStyle,
} from "../src/index.ts";

// Compile-time verification that native Browser & OffscreenCanvas 2D contexts satisfy CanvasLike2D
type AssertAssignable<To, From extends To> = [To, From];
type _CheckBrowserCanvas2D = AssertAssignable<CanvasLike2D, CanvasRenderingContext2D>;
type _CheckOffscreenCanvas2D = AssertAssignable<CanvasLike2D, OffscreenCanvasRenderingContext2D>;

const SAMPLE_BRAND_KIT = createDefaultBrandKit({
  agencyName: "Atelier Realty Indonesia",
  agentName: "Nadia Pratama",
  agentRole: "Senior Luxury Advisor",
  agentWhatsapp: "+62 812-3456-7890",
  accentColor: "#D4AF37",
  primaryColor: "#111827",
  showWhatsappQr: true,
  watermarkPosition: "top-left",
});

const SAMPLE_SPEC = createDefaultPropertySpec({
  title: "Tropical Modern Villa in Kemang Selatan",
  propertyType: "Luxury Villa",
  listingMode: "sale",
  location: "Kemang Selatan, South Jakarta",
  priceDisplay: "Rp 8,9 Miliar",
  installmentDisplay: "Cicilan mulai Rp 42 Juta/bln",
  landAreaSqm: 320,
  buildingAreaSqm: 410,
  bedrooms: 4,
  bathrooms: 4,
  carports: 2,
  certificate: "SHM",
  highlights: [
    "Private salt-water infinity pool",
    "Double-height sunlit living atrium",
    "Smart home lighting and security",
    "Chef dry and wet marble kitchen",
  ],
  accessPoints: [
    { label: "Tol JORR TB Simatupang", minutes: 7 },
    { label: "MRT Cipete Raya", minutes: 9 },
    { label: "Kemang Village Mall", minutes: 5 },
  ],
  promoText: "Free BPHTB + Free Smart Home Package",
});

function makeScene(blockType: DesignBlockType, overrides?: Partial<Scene>): Scene {
  return {
    id: `scene_${blockType}`,
    index: 0,
    beatRole: blockType === "agent-end-card" ? "cta-end-card" : "hook",
    spokenText: "Discover this architectural modern residence in South Jakarta.",
    normalizedSpokenText: "Discover this architectural modern residence in South Jakarta.",
    headlineText:
      blockType === "big-number"
        ? "410 m2"
        : blockType === "price-card"
          ? "Rp 8,9 Miliar"
          : blockType === "promo-badge"
            ? "Free BPHTB + Free Smart Home Package"
            : blockType === "location-pin"
              ? "Kemang Selatan, South Jakarta"
              : blockType === "agent-end-card"
                ? "Book Your Private Tour Today"
                : "Tropical Modern Architectural Villa in Prime South Jakarta",
    subheadlineText: "Private pool, double-height atrium, and full SHM title ready to move in",
    kickerText: "FEATURED RESIDENCE",
    badgeText: "FREE BPHTB",
    listItems: [
      "Private infinity pool with timber deck",
      "Double-height sunlit living room",
      "4 ensuite bedrooms + study lounge",
      "24-hour gated cluster security",
    ],
    specPairs: [
      { label: "LAND", value: "320 m2" },
      { label: "BUILDING", value: "410 m2" },
      { label: "BEDROOMS", value: "4 + 1" },
      { label: "BATHROOMS", value: "4" },
      { label: "CARPORT", value: "2 Cars" },
      { label: "TITLE", value: "SHM" },
    ],
    blockType,
    textZone: "center",
    entranceMotion: "fade-rise",
    provenance: "ai-director",
    durationMs: 3600,
    ...overrides,
  };
}

function assertAllTextWithinSafeBounds(ctx: RecordingContext2D, label: string): void {
  const epsilon = 0.5;
  for (const call of ctx.textCalls) {
    expect(
      call.box.left,
      `${label}: text "${call.text}" left=${call.box.left} < ${SAFE_BOUNDS.left}`,
    ).toBeGreaterThanOrEqual(SAFE_BOUNDS.left - epsilon);
    expect(
      call.box.right,
      `${label}: text "${call.text}" right=${call.box.right} > ${SAFE_BOUNDS.right}`,
    ).toBeLessThanOrEqual(SAFE_BOUNDS.right + epsilon);
    expect(
      call.box.top,
      `${label}: text "${call.text}" top=${call.box.top} < ${SAFE_BOUNDS.top}`,
    ).toBeGreaterThanOrEqual(SAFE_BOUNDS.top - epsilon);
    expect(
      call.box.bottom,
      `${label}: text "${call.text}" bottom=${call.box.bottom} > ${SAFE_BOUNDS.bottom}`,
    ).toBeLessThanOrEqual(SAFE_BOUNDS.bottom + epsilon);
  }
}

describe("@revs/canvas-compositor", () => {
  describe("easing and entrance motion curves", () => {
    it("evaluates cubic-bezier and spring curves cleanly at boundaries", () => {
      const curve = cubicBezier(0.22, 1, 0.36, 1);
      expect(curve(0)).toBe(0);
      expect(curve(1)).toBe(1);
      expect(curve(0.5)).toBeGreaterThan(0.5);
      expect(curve(0.5)).toBeLessThanOrEqual(1);

      expect(easeSpringPop(0)).toBe(0);
      expect(easeSpringPop(1)).toBe(1);
      // Spring curve overshoots slightly mid-flight
      const samples = [0.2, 0.3, 0.4, 0.5, 0.6].map((t) => easeSpringPop(t));
      expect(Math.max(...samples)).toBeGreaterThan(1.0);
    });

    it("supports all 4 EntranceMotion types and scene envelope", () => {
      for (const motion of EntranceMotionSchema.options) {
        const start = computeEntranceTransform(motion, 0);
        const end = computeEntranceTransform(motion, 1);
        expect(start.opacity).toBe(0);
        expect(end.opacity).toBe(1);
        expect(end.translateX).toBeCloseTo(0, 5);
        expect(end.translateY).toBeCloseTo(0, 5);
        expect(end.scale).toBeCloseTo(1, 5);
        expect(end.clipProgress).toBeCloseTo(1, 5);
      }

      const midEnv = computeSceneEnvelope(1500, 3000, "mask-reveal");
      expect(midEnv.entranceProgress).toBe(1);
      expect(midEnv.exitProgress).toBe(1);
      expect(midEnv.transform.opacity).toBeCloseTo(1, 5);

      const exitEnv = computeSceneEnvelope(2950, 3000, "fade-rise");
      expect(exitEnv.exitProgress).toBeLessThan(0.5);
      expect(exitEnv.transform.opacity).toBeLessThan(0.6);
    });
  });

  describe("Ken Burns camera transform bounds", () => {
    it("clamps translateX and translateY strictly within overscan headroom for all 5 moves", () => {
      const focalPoints = [
        { x: 0, y: 0 },
        { x: 0.5, y: 0.5 },
        { x: 1, y: 1 },
        { x: 0.2, y: 0.85 },
      ];
      const progresses = [0, 0.25, 0.5, 0.75, 1];

      for (const move of KenBurnsMoveSchema.options) {
        for (const fp of focalPoints) {
          for (const p of progresses) {
            const tr = computeKenBurnsTransform(move, p, fp, CANVAS_WIDTH, CANVAS_HEIGHT);
            expect(tr.scale).toBeGreaterThanOrEqual(1);
            const maxTx = ((tr.scale - 1) * CANVAS_WIDTH) / 2 + 1e-6;
            const maxTy = ((tr.scale - 1) * CANVAS_HEIGHT) / 2 + 1e-6;
            expect(Math.abs(tr.translateX)).toBeLessThanOrEqual(maxTx);
            expect(Math.abs(tr.translateY)).toBeLessThanOrEqual(maxTy);
          }
        }
      }

      const pushStart = computeKenBurnsTransform("push-in", 0, { x: 0.5, y: 0.5 });
      const pushEnd = computeKenBurnsTransform("push-in", 1, { x: 0.5, y: 0.5 });
      expect(pushEnd.scale).toBeGreaterThan(pushStart.scale);

      const panLeftStart = computeKenBurnsTransform("pan-left", 0, { x: 0.5, y: 0.5 });
      const panLeftEnd = computeKenBurnsTransform("pan-left", 1, { x: 0.5, y: 0.5 });
      expect(panLeftEnd.translateX).toBeLessThan(panLeftStart.translateX);
    });

    it("computes cover-fit rectangle without letterboxing", () => {
      const landscape = computeCoverFitRect(1920, 1080, CANVAS_WIDTH, CANVAS_HEIGHT);
      expect(landscape.drawHeight).toBeCloseTo(CANVAS_HEIGHT, 2);
      expect(landscape.drawWidth).toBeGreaterThan(CANVAS_WIDTH);
      expect(landscape.drawX).toBeLessThan(0);

      const portrait = computeCoverFitRect(1080, 1920, CANVAS_WIDTH, CANVAS_HEIGHT);
      expect(portrait.drawWidth).toBeCloseTo(CANVAS_WIDTH, 2);
      expect(portrait.drawHeight).toBeCloseTo(CANVAS_HEIGHT, 2);
      expect(portrait.drawX).toBeCloseTo(0, 2);
      expect(portrait.drawY).toBeCloseTo(0, 2);
    });
  });

  describe("Offline WhatsApp QR generation and rendering", () => {
    it("normalizes Indonesian and international numbers and builds valid wa.me URLs", () => {
      expect(normalizeWhatsappPhone("+62 812-3456-7890")).toBe("6281234567890");
      expect(normalizeWhatsappPhone("0812 9988 7766")).toBe("6281299887766");
      expect(buildWhatsappUrl("+62 812-3456-7890")).toBe("https://wa.me/6281234567890");
      expect(buildWhatsappUrl("0812-3456-7890", "Halo Kemang Villa")).toBe(
        "https://wa.me/6281234567890?text=Halo%20Kemang%20Villa",
      );
    });

    it("generates a deterministic square boolean QR matrix offline and draws vector modules", () => {
      const matrix = generateWhatsappQrMatrix("+62 812-3456-7890", "Schedule Private Viewing");
      expect(matrix.size).toBeGreaterThanOrEqual(21);
      expect(matrix.modules.length).toBe(matrix.size);
      expect(matrix.modules[0].length).toBe(matrix.size);
      // Top-left 7x7 finder eye corners must be dark modules
      expect(matrix.modules[0][0]).toBe(true);
      expect(matrix.modules[0][6]).toBe(true);
      expect(matrix.modules[6][0]).toBe(true);
      expect(matrix.modules[3][3]).toBe(true);

      const ctx = createRecordingContext2D();
      drawQrCode(ctx, matrix, { x: 400, y: 800, size: 280 });
      const fillPaths = ctx.ops.filter((op) => op.type === "fillPath");
      expect(fillPaths.length).toBeGreaterThan(80);
    });
  });

  describe("All 11 DesignBlockTypes and strict safe-bounds clamping", () => {
    it("renders all 11 DesignBlockTypes with zero text overflow outside [72..1008] x [220..1680]", () => {
      const allBlockTypes = DesignBlockTypeSchema.options;
      expect(allBlockTypes).toHaveLength(11);

      for (const lookId of ["luxury-editorial", "clean-modern", "flash-promo"] as const) {
        for (const blockType of allBlockTypes) {
          for (const zone of ["top", "upper", "center", "lower"] as const) {
            for (const motion of EntranceMotionSchema.options) {
              for (const progress of [0.35, 1]) {
                const ctx = createRecordingContext2D();
                const scene = makeScene(blockType, {
                  textZone: zone,
                  entranceMotion: motion,
                });

                const result = renderDesignBlock(ctx, {
                  scene,
                  brandKit: SAMPLE_BRAND_KIT,
                  lookId,
                  propertySpec: SAMPLE_SPEC,
                  entranceProgress: progress,
                  revealProgress: 1,
                });

                if (blockType === "no-text") {
                  expect(result).toBeNull();
                  expect(ctx.textCalls).toHaveLength(0);
                  expect(ctx.ops).toHaveLength(0);
                } else {
                  expect(result).not.toBeNull();
                  expect(result!.blockType).toBe(blockType);
                  expect(ctx.textCalls.length).toBeGreaterThan(0);
                  assertAllTextWithinSafeBounds(
                    ctx,
                    `${lookId}/${blockType}/${zone}/${motion}@${progress}`,
                  );
                }
              }
            }
          }
        }
      }
    });

    it("clamps extremely long text safely inside SAFE_BOUNDS across all surface styles", () => {
      const longText =
        "Extraordinary Architectural Waterfront Tropical Villa Estate with Panoramic Golf Course Views and Ultra-Private Resort Amenities in South Jakarta";

      for (const surfaceStyle of ["glass-dark", "glass-light", "editorial-warm"] as const) {
        const brandKit = createDefaultBrandKit({ ...SAMPLE_BRAND_KIT, surfaceStyle });
        for (const blockType of DesignBlockTypeSchema.options) {
          if (blockType === "no-text") continue;
          const ctx = createRecordingContext2D();
          renderDesignBlock(ctx, {
            scene: makeScene(blockType, {
              headlineText: longText,
              subheadlineText: longText,
              kickerText: longText,
              badgeText: longText,
              listItems: [longText, longText, longText, longText],
            }),
            brandKit,
            lookId: "flash-promo",
            propertySpec: SAMPLE_SPEC,
            entranceProgress: 1,
            revealProgress: 1,
          });
          assertAllTextWithinSafeBounds(ctx, `long-${surfaceStyle}-${blockType}`);
        }
      }
    });

    it("progressively reveals checklist items synced with revealProgress", () => {
      const scene = makeScene("checklist", {
        listItems: [
          "Private infinity pool",
          "Double-height sunlit living",
          "Smart home automation",
          "Full SHM certificate",
        ],
      });

      const ctxEarly = createRecordingContext2D();
      const earlyRes = renderDesignBlock(ctxEarly, {
        scene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        entranceProgress: 1,
        revealProgress: 0.12,
      });

      const ctxMid = createRecordingContext2D();
      const midRes = renderDesignBlock(ctxMid, {
        scene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        entranceProgress: 1,
        revealProgress: 0.5,
      });

      const ctxFull = createRecordingContext2D();
      const fullRes = renderDesignBlock(ctxFull, {
        scene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        entranceProgress: 1,
        revealProgress: 1,
      });

      expect(earlyRes?.visibleChecklistItems).toBe(1);
      expect(midRes?.visibleChecklistItems).toBeGreaterThan(earlyRes!.visibleChecklistItems!);
      expect(midRes?.visibleChecklistItems).toBeLessThan(4);
      expect(fullRes?.visibleChecklistItems).toBe(4);
      assertAllTextWithinSafeBounds(ctxFull, "checklist-full");
    });

    it("renders agent-end-card with agency, agent details, WhatsApp number, and live vector QR", () => {
      const ctx = createRecordingContext2D();
      const result = renderDesignBlock(ctx, {
        scene: makeScene("agent-end-card", {
          headlineText: "Book Your Private Tour Today",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });

      expect(result?.qrUrl).toContain("https://wa.me/6281234567890");
      const allRenderedText = ctx.textCalls.map((c) => c.text).join(" | ");
      expect(allRenderedText).toContain("ATELIER REALTY INDONESIA");
      expect(allRenderedText).toContain("Nadia Pratama");
      expect(allRenderedText).toContain("Senior Luxury Advisor");
      expect(allRenderedText).toContain("+62 812-3456-7890");
      expect(allRenderedText).toContain("Scan QR to Chat on WhatsApp");
      assertAllTextWithinSafeBounds(ctx, "agent-end-card");

      // Without QR enabled
      const ctxNoQr = createRecordingContext2D();
      const resNoQr = renderDesignBlock(ctxNoQr, {
        scene: makeScene("agent-end-card"),
        brandKit: { ...SAMPLE_BRAND_KIT, showWhatsappQr: false },
        lookId: "luxury-editorial",
        entranceProgress: 1,
      });
      expect(resNoQr?.qrUrl).toBeUndefined();
      assertAllTextWithinSafeBounds(ctxNoQr, "agent-end-card-no-qr");
    });

    it("renders 3 signature boutique motion super systems with zero legacy palette bleed", () => {
      // 1. Luxury Editorial (Atelier Magazine): Cormorant serif, True Italic underline, Champagne Bronze #C88A65, Warm Linen price-card
      const ctxLux = createRecordingContext2D();
      const luxRes = renderDesignBlock(ctxLux, {
        scene: makeScene("hook-classic", {
          headlineText: "Sunlit Architectural Villa",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(luxRes).not.toBeNull();
      expect(ctxLux.textCalls.some((c) => c.font.includes("Cormorant"))).toBe(true);
      expect(
        ctxLux.textCalls.some((c) => c.font.startsWith("italic ") && c.font.includes("Cormorant")),
      ).toBe(true);
      expect(ctxLux.textCalls.some((c) => c.fillStyle === "#C88A65")).toBe(true);
      // Delicate 1.5px champagne underline rule drawn behind/under emphasized phrase
      expect(ctxLux.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#C88A65")).toBe(true);
      // Zero legacy gold bleed
      expect(ctxLux.textCalls.some((c) => c.fillStyle.toUpperCase() === "#F2B544")).toBe(false);
      expect(ctxLux.ops.some((op) => "fillStyle" in op && op.fillStyle.toUpperCase() === "#F2B544")).toBe(false);
      // Frameless: NO bulky >= 900px dark container box behind hook-classic
      const bulkyLuxCard = ctxLux.ops.find(
        (op) => op.type === "fillPath" && op.worldBox && op.worldBox.right - op.worldBox.left >= 900,
      );
      expect(bulkyLuxCard).toBeUndefined();

      // Warm Linen Monograph Plinth on luxury-editorial price-card
      const ctxLuxPrice = createRecordingContext2D();
      const luxPriceRes = renderDesignBlock(ctxLuxPrice, {
        scene: makeScene("price-card", {
          headlineText: "Rp 8,9 Miliar",
          subheadlineText: "Cicilan ringan tersedia",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(luxPriceRes).not.toBeNull();
      expect(
        ctxLuxPrice.ops.some(
          (op) => op.type === "fillPath" && op.fillStyle.startsWith("rgba(250, 247, 240"),
        ),
      ).toBe(true);
      const luxPriceW = luxPriceRes!.cardBox.right - luxPriceRes!.cardBox.left;
      expect(luxPriceW).toBeGreaterThanOrEqual(540);
      expect(luxPriceW).toBeLessThanOrEqual(840);
      assertAllTextWithinSafeBounds(ctxLuxPrice, "luxury-linen-price-card");

      // 2. Clean Modern (Architectural Bento HUD): Outfit font, left-aligned at x = 96, Emerald Sage #10B981
      const ctxMod = createRecordingContext2D();
      const modRes = renderDesignBlock(ctxMod, {
        scene: makeScene("headline-stack", {
          headlineText: "Open Dining Pavilion",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(modRes).not.toBeNull();
      expect(modRes!.cardBox.left).toBe(96);
      expect(ctxMod.textCalls.some((c) => c.font.includes("Outfit"))).toBe(true);
      expect(ctxMod.textCalls.some((c) => c.fillStyle === "#10B981")).toBe(true);
      expect(ctxMod.textCalls.some((c) => c.fillStyle.toUpperCase() === "#38BDF8")).toBe(false);
      expect(ctxMod.ops.some((op) => "fillStyle" in op && op.fillStyle.toUpperCase() === "#38BDF8")).toBe(false);

      // Bento HUD spec-chips tiles & animated route line location-pin
      const ctxModSpecs = createRecordingContext2D();
      renderDesignBlock(ctxModSpecs, {
        scene: makeScene("spec-chips", { textZone: "upper" }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(
        ctxModSpecs.ops.some(
          (op) => op.type === "fillPath" && op.fillStyle.startsWith("rgba(20, 23, 28"),
        ),
      ).toBe(true);
      assertAllTextWithinSafeBounds(ctxModSpecs, "bento-spec-chips");

      const ctxModLoc = createRecordingContext2D();
      renderDesignBlock(ctxModLoc, {
        scene: makeScene("location-pin", { textZone: "upper" }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(
        ctxModLoc.ops.some((op) => op.type === "strokePath" && op.strokeStyle === "#10B981"),
      ).toBe(true);
      assertAllTextWithinSafeBounds(ctxModLoc, "bento-location-route");

      // 3. Flash Promo (Kinetic Swiss Poster): Space Grotesk uppercase, Electric Vermilion #EA580C knockout box & split ticket
      const ctxPromo = createRecordingContext2D();
      const promoRes = renderDesignBlock(ctxPromo, {
        scene: makeScene("headline-stack", {
          headlineText: "Warm Family Living Room",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "flash-promo",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(promoRes).not.toBeNull();
      const promoText = ctxPromo.textCalls.map((c) => c.text).join(" ");
      expect(promoText).toContain("WARM FAMILY");
      expect(ctxPromo.textCalls.some((c) => c.font.includes("Space Grotesk"))).toBe(true);
      expect(ctxPromo.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#EA580C")).toBe(true);
      expect(ctxPromo.textCalls.some((c) => c.fillStyle.toUpperCase() === "#FACC15")).toBe(false);
      expect(ctxPromo.ops.some((op) => "fillStyle" in op && op.fillStyle.toUpperCase() === "#FACC15")).toBe(false);

      // Two-Column Split Launch Ticket on flash-promo price-card
      const ctxSwissPrice = createRecordingContext2D();
      const swissPriceRes = renderDesignBlock(ctxSwissPrice, {
        scene: makeScene("price-card", {
          headlineText: "Rp 1,2 M-an",
          subheadlineText: "Cicilan ringan tersedia",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "flash-promo",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(swissPriceRes).not.toBeNull();
      const swissPriceW = swissPriceRes!.cardBox.right - swissPriceRes!.cardBox.left;
      expect(swissPriceW).toBeGreaterThanOrEqual(540);
      expect(swissPriceW).toBeLessThanOrEqual(840);
      expect(
        ctxSwissPrice.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#EA580C"),
      ).toBe(true);
      expect(
        ctxSwissPrice.ops.some(
          (op) => op.type === "fillPath" && op.fillStyle.startsWith("rgba(17, 17, 19"),
        ),
      ).toBe(true);
      assertAllTextWithinSafeBounds(ctxSwissPrice, "swiss-split-price-card");

      // 4. Compact content-hugged frosted card for clean-modern price-card (540..840px)
      const ctxPrice = createRecordingContext2D();
      const priceRes = renderDesignBlock(ctxPrice, {
        scene: makeScene("price-card", {
          headlineText: "Rp 1,2 M-an",
          subheadlineText: "Cicilan ringan tersedia",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(priceRes).not.toBeNull();
      const priceCardW = priceRes!.cardBox.right - priceRes!.cardBox.left;
      expect(priceCardW).toBeGreaterThanOrEqual(540);
      expect(priceCardW).toBeLessThanOrEqual(840);
      assertAllTextWithinSafeBounds(ctxPrice, "compact-price-card");
    });

    it("enforces mobile-legible broadcast font sizes across all 11 blocks and 3 looks", () => {
      const heroFloor52 = new Set<DesignBlockType>([
        "hook-classic",
        "hook-split",
        "headline-stack",
        "big-number",
        "price-card",
        "location-pin",
        "agent-end-card",
      ]);

      for (const lookId of ["luxury-editorial", "clean-modern", "flash-promo"] as const) {
        for (const blockType of DesignBlockTypeSchema.options) {
          if (blockType === "no-text") continue;

          const ctx = createRecordingContext2D();
          const res = renderDesignBlock(ctx, {
            scene: makeScene(blockType, { textZone: "upper" }),
            brandKit: SAMPLE_BRAND_KIT,
            lookId,
            propertySpec: SAMPLE_SPEC,
            entranceProgress: 1,
            revealProgress: 1,
          });

          expect(res).not.toBeNull();
          expect(ctx.textCalls.length).toBeGreaterThan(0);

          let maxFontSize = 0;
          for (const call of ctx.textCalls) {
            const size = parseFontSize(call.font);
            expect(
              size,
              `${lookId}/${blockType}: text "${call.text}" font="${call.font}" is below 26px mobile floor`,
            ).toBeGreaterThanOrEqual(26);
            if (size > maxFontSize) {
              maxFontSize = size;
            }
          }

          const requiredHero = heroFloor52.has(blockType) ? 52 : 42;
          expect(
            maxFontSize,
            `${lookId}/${blockType}: max fontSize=${maxFontSize} < ${requiredHero}`,
          ).toBeGreaterThanOrEqual(requiredHero);
          assertAllTextWithinSafeBounds(ctx, `broadcast-scale-${lookId}-${blockType}`);
        }
      }

      // Verify full overlay frame (watermark + block + large caption) also enforces >= 26px & stays in SAFE_BOUNDS
      for (const blockType of ["agent-end-card", "checklist", "hook-classic"] as const) {
        const ctx = createRecordingContext2D();
        renderOverlayFrame(ctx, {
          currentMs: 1500,
          scene: makeScene(blockType, { textZone: "upper" }),
          sceneStartMs: 0,
          entranceProgress: 1,
          revealProgress: 1,
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "luxury-editorial",
          propertySpec: SAMPLE_SPEC,
          activeCaptionCue: {
            id: "cue_legibility",
            sceneId: `scene_${blockType}`,
            text: "Discover this architectural modern residence in prime South Jakarta",
            startMs: 0,
            endMs: 4000,
            timingMode: "estimated",
          },
          captionSize: "large",
        });

        for (const call of ctx.textCalls) {
          expect(
            parseFontSize(call.font),
            `overlay/${blockType}: text "${call.text}" font="${call.font}" is below 26px`,
          ).toBeGreaterThanOrEqual(26);
        }
        assertAllTextWithinSafeBounds(ctx, `overlay-large-caption-${blockType}`);
      }
    });

    it("dynamically respects custom BrandKit accentColor and headingFont across looks", () => {
      expect(resolveFontFamily("Cormorant Variable", "heading")).toBe(
        '"Cormorant Variable", "Cormorant", "Georgia", serif',
      );
      expect(resolveFontFamily("Instrument Serif", "heading")).toBe(
        '"Instrument Serif", "Cormorant Variable", "Georgia", serif',
      );
      expect(resolveFontFamily("Space Grotesk", "heading")).toBe(
        '"Space Grotesk Variable", "Space Grotesk", "Outfit Variable", sans-serif',
      );
      expect(resolveFontFamily("Outfit", "heading")).toBe(
        '"Outfit Variable", "Outfit", "Plus Jakarta Sans Variable", sans-serif',
      );
      expect(resolveFontFamily("Plus Jakarta Sans", "body")).toBe(
        '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      );
      expect(resolveFontFamily("JetBrains Mono", "mono")).toBe(
        '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace',
      );

      const customBrandKit = createDefaultBrandKit({
        ...SAMPLE_BRAND_KIT,
        accentColor: "#D94E28",
        headingFont: "Instrument Serif",
      });

      const resolved = resolveVisualTheme(customBrandKit, "luxury-editorial");
      expect(resolved.accentColor).toBe("#D94E28");
      expect(resolved.headingFontFamily).toContain("Instrument Serif");

      const ctx = createRecordingContext2D();
      renderDesignBlock(ctx, {
        scene: makeScene("hook-classic", {
          headlineText: "Bespoke Courtyard Sanctuary",
          textZone: "upper",
        }),
        brandKit: customBrandKit,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });

      expect(ctx.textCalls.some((c) => c.font.includes("Instrument Serif"))).toBe(true);
      expect(ctx.textCalls.some((c) => c.fillStyle === "#D94E28")).toBe(true);
      expect(ctx.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#D94E28")).toBe(true);
      assertAllTextWithinSafeBounds(ctx, "custom-brand-kit-hook");
    });
  });

  describe("Caption bar presets and active word highlighting", () => {
    const sampleCue: CaptionCue = {
      id: "cue_1",
      sceneId: "scene_1",
      text: "Welcome to this sunlit modern villa in South Jakarta",
      startMs: 1000,
      endMs: 4200,
      timingMode: "measured",
      words: [
        { word: "Welcome", startMs: 1000, endMs: 1400 },
        { word: "to", startMs: 1400, endMs: 1650 },
        { word: "this", startMs: 1650, endMs: 1950 },
        { word: "sunlit", startMs: 1950, endMs: 2450 },
        { word: "modern", startMs: 2450, endMs: 2950 },
        { word: "villa", startMs: 2950, endMs: 3450 },
        { word: "in", startMs: 3450, endMs: 3650 },
        { word: "South", startMs: 3650, endMs: 3900 },
        { word: "Jakarta", startMs: 3900, endMs: 4200 },
      ],
    };

    it("draws nothing when preset is 'off'", () => {
      const ctx = createRecordingContext2D();
      const res = renderCaptionBar(ctx, sampleCue, 2100, "off", SAMPLE_BRAND_KIT);
      expect(res).toBeNull();
      expect(ctx.ops).toHaveLength(0);
      expect(ctx.textCalls).toHaveLength(0);
    });

    it("scales cleanly across small, medium, and large presets with active word highlight", () => {
      const sizes: number[] = [];

      for (const preset of ["small", "medium", "large"] as const) {
        const ctx = createRecordingContext2D();
        const res = renderCaptionBar(ctx, sampleCue, 2100, preset, SAMPLE_BRAND_KIT);
        expect(res).not.toBeNull();
        expect(res!.preset).toBe(preset);
        expect(res!.activeWord).toBe("sunlit");
        expect(res!.activeWordIndex).toBe(3);
        sizes.push(res!.fontSize);

        // Outlined captions sit cleanly around y = 1060..1320 with strokeText & NO bulky dark banner box
        expect(res!.box.top).toBeGreaterThanOrEqual(1060);
        expect(res!.box.bottom).toBeLessThanOrEqual(1320);
        expect(ctx.ops.some((op) => op.type === "strokeText")).toBe(true);
        const darkBannerBox = ctx.ops.find(
          (op) => op.type === "fillPath" && op.fillStyle.startsWith("rgba(10, 14, 24"),
        );
        expect(darkBannerBox).toBeUndefined();

        // Active word highlight uses brand accent color
        const accentOp = ctx.ops.find(
          (op) => op.type === "fillPath" && op.fillStyle === SAMPLE_BRAND_KIT.accentColor,
        );
        expect(accentOp).toBeDefined();

        assertAllTextWithinSafeBounds(ctx, `caption-${preset}`);
      }

      expect(sizes[0]).toBeLessThan(sizes[1]);
      expect(sizes[1]).toBeLessThan(sizes[2]);
    });

    it("renders cleanly without word timestamps and finds active cues by timestamp", () => {
      const plainCue: CaptionCue = {
        id: "cue_plain",
        sceneId: "scene_2",
        text: "Four bedrooms with private pool and full SHM certificate ready today",
        startMs: 5000,
        endMs: 8000,
        timingMode: "estimated",
      };

      expect(findActiveCaptionCue([sampleCue, plainCue], 2500)?.id).toBe("cue_1");
      expect(findActiveCaptionCue([sampleCue, plainCue], 6000)?.id).toBe("cue_plain");
      expect(findActiveCaptionCue([sampleCue, plainCue], 9000)).toBeNull();

      const ctx = createRecordingContext2D();
      const res = renderCaptionBar(ctx, plainCue, 6000, "medium", SAMPLE_BRAND_KIT);
      expect(res).not.toBeNull();
      expect(res!.activeWord).toBeNull();
      assertAllTextWithinSafeBounds(ctx, "caption-plain");
    });
  });

  describe("Safe-zone HUD rendering", () => {
    it("draws nothing for 'none' and draws accurate platform chrome for Reels, TikTok, and Shorts", () => {
      const ctxNone = createRecordingContext2D();
      expect(renderSafeZoneHud(ctxNone, "none")).toEqual([]);
      expect(ctxNone.ops).toHaveLength(0);

      for (const platform of SafeZonePlatformSchema.options) {
        if (platform === "none") continue;
        const guides = getSafeZoneGuides(platform);
        expect(guides.some((g) => g.kind === "top-bar")).toBe(true);
        expect(guides.some((g) => g.kind === "right-actions")).toBe(true);
        expect(guides.some((g) => g.kind === "bottom-chrome")).toBe(true);
        expect(guides.some((g) => g.kind === "safe-frame")).toBe(true);

        const ctx = createRecordingContext2D();
        const drawn = renderSafeZoneHud(ctx, platform);
        expect(drawn).toHaveLength(guides.length);
        expect(ctx.ops.length).toBeGreaterThan(8);
        expect(ctx.textCalls.length).toBeGreaterThan(0);
        for (const call of ctx.textCalls) {
          expect(call.fontSize).toBeGreaterThanOrEqual(26);
          expect(call.box.left).toBeGreaterThanOrEqual(SAFE_BOUNDS.left - 0.5);
          expect(call.box.right).toBeLessThanOrEqual(SAFE_BOUNDS.right + 0.5);
          expect(call.box.top).toBeGreaterThanOrEqual(0);
          // Anchored in the top chrome margin strip above SAFE_BOUNDS so it never covers watermarks
          expect(call.box.bottom).toBeLessThanOrEqual(SAFE_BOUNDS.top);
        }
      }
    });
  });

  describe("Full overlay frame, studio preview, and pure-TS RGBA software rasterizer", () => {
    const sampleCue: CaptionCue = {
      id: "cue_frame",
      sceneId: "scene_price-card",
      text: "Offered at 8.9 billion rupiah with full SHM title",
      startMs: 0,
      endMs: 4000,
      timingMode: "measured",
      words: [
        { word: "Offered", startMs: 0, endMs: 500 },
        { word: "at", startMs: 500, endMs: 800 },
        { word: "8.9", startMs: 800, endMs: 1400 },
        { word: "billion", startMs: 1400, endMs: 2000 },
        { word: "rupiah", startMs: 2000, endMs: 2600 },
        { word: "with", startMs: 2600, endMs: 3000 },
        { word: "full", startMs: 3000, endMs: 3300 },
        { word: "SHM", startMs: 3300, endMs: 3650 },
        { word: "title", startMs: 3650, endMs: 4000 },
      ],
    };

    it("renders transparent overlay frame with watermark, block, caption, and HUD within safe bounds", () => {
      const ctx = createRecordingContext2D();
      const res = renderOverlayFrame(ctx, {
        currentMs: 1200,
        scene: makeScene("price-card", { textZone: "lower" }),
        sceneStartMs: 0,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        captionCues: [sampleCue],
        captionSize: "medium",
        safeZonePlatform: "instagram-reels",
      });

      expect(ctx.ops[0]?.type).toBe("clearRect");
      expect(res.watermarkBox).not.toBeNull();
      expect(res.blockResult?.blockType).toBe("price-card");
      expect(res.captionResult?.activeWord).toBe("8.9");
      expect(res.safeZoneGuides.length).toBeGreaterThan(0);
      const hudLabelCall = ctx.textCalls.find((c) => c.text.includes("SAFE ZONE"));
      expect(hudLabelCall).toBeDefined();
      expect(hudLabelCall!.box.top).toBeGreaterThanOrEqual(0);
      expect(hudLabelCall!.box.bottom).toBeLessThanOrEqual(res.watermarkBox!.top);
      const contentOnlyCtx = {
        ...ctx,
        textCalls: ctx.textCalls.filter((c) => !c.text.includes("SAFE ZONE")),
      } as RecordingContext2D;
      assertAllTextWithinSafeBounds(contentOnlyCtx, "full-overlay-frame");
    });

    it("omits all text overlays when cleanNoText is true", () => {
      const ctx = createRecordingContext2D();
      const res = renderOverlayFrame(ctx, {
        currentMs: 1200,
        scene: makeScene("hook-classic"),
        sceneStartMs: 0,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        captionCues: [sampleCue],
        captionSize: "large",
        cleanNoText: true,
      });

      expect(res.watermarkBox).toBeNull();
      expect(res.blockResult).toBeNull();
      expect(res.captionResult).toBeNull();
      expect(ctx.textCalls).toHaveLength(0);
    });

    it("renders studio preview frame with placeholder backdrop or media source + Ken Burns", () => {
      const ctxPlaceholder = createRecordingContext2D();
      renderStudioPreviewFrame(ctxPlaceholder, {
        currentMs: 1500,
        scene: makeScene("location-pin"),
        sceneStartMs: 0,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        captionCues: [sampleCue],
        captionSize: "small",
        kenBurnsMove: "drift-focus",
        kenBurnsProgress: 0.5,
        focalPoint: { x: 0.6, y: 0.4 },
        placeholderRoomLabel: "LIVING ROOM",
        placeholderTitle: "Kemang Villa",
      });

      expect(ctxPlaceholder.ops.some((op) => op.type === "fillRect")).toBe(true);
      assertAllTextWithinSafeBounds(ctxPlaceholder, "studio-preview-placeholder");

      const ctxWithMedia = createRecordingContext2D();
      renderStudioPreviewFrame(ctxWithMedia, {
        currentMs: 1500,
        scene: makeScene("hook-split"),
        sceneStartMs: 0,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        captionSize: "off",
        mediaSource: { width: 1920, height: 1080 },
        kenBurnsMove: "push-in",
        kenBurnsProgress: 0.6,
        punchIn: 1.05,
      });

      expect(ctxWithMedia.ops.some((op) => op.type === "drawImage")).toBe(true);
      assertAllTextWithinSafeBounds(ctxWithMedia, "studio-preview-media");
    });

    it("rasterizes transparent 1080x1920 RGBA overlay buffer in pure TypeScript without DOM", () => {
      const surface = renderOverlayToRgbaBuffer({
        currentMs: 1200,
        scene: makeScene("agent-end-card"),
        sceneStartMs: 0,
        entranceProgress: 1,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        captionCues: [sampleCue],
        captionSize: "medium",
      });

      expect(surface.width).toBe(CANVAS_WIDTH);
      expect(surface.height).toBe(CANVAS_HEIGHT);
      expect(surface.data.length).toBe(CANVAS_WIDTH * CANVAS_HEIGHT * 4);

      // Top-left corner (0,0) remains fully transparent for FFmpeg alpha compositing
      expect(surface.data[3]).toBe(0);

      // Card, bitmap text, and QR modules produce substantial non-transparent alpha pixels
      const opaqueCount = countNonTransparentPixels(surface, 128);
      expect(opaqueCount).toBeGreaterThan(250_000);
    });
  });

  describe("Editorial Reel cinematography upgrades (momentum, transitions, choreography)", () => {
    it("maintains continuous Ken Burns velocity through shot cuts (0.90 -> 1.0) and organic centered drift", () => {
      const at90 = computeKenBurnsTransform("push-in", 0.9, { x: 0.5, y: 0.5 });
      const at95 = computeKenBurnsTransform("push-in", 0.95, { x: 0.5, y: 0.5 });
      const at100 = computeKenBurnsTransform("push-in", 1.0, { x: 0.5, y: 0.5 });

      // Velocity stays alive near end of shot instead of braking to zero
      expect(at100.scale - at90.scale).toBeGreaterThan(0.008);
      expect(at95.scale - at90.scale).toBeGreaterThan(0.003);

      // Subtle organic diagonal drift even when focalPoint is dead center (0.5, 0.5)
      expect(Math.abs(at100.translateX)).toBeGreaterThan(1);
      expect(Math.abs(at100.translateY)).toBeGreaterThan(1);

      const pullStart = computeKenBurnsTransform("pull-out", 0, { x: 0.5, y: 0.5 });
      const pullMid = computeKenBurnsTransform("pull-out", 0.5, { x: 0.5, y: 0.5 });
      const pullEnd = computeKenBurnsTransform("pull-out", 1, { x: 0.5, y: 0.5 });
      expect(pullStart.scale).toBeGreaterThan(pullEnd.scale);
      expect(Math.abs(pullStart.translateX - pullMid.translateX)).toBeGreaterThan(1);

      const pan90 = computeKenBurnsTransform("pan-left", 0.9, { x: 0.5, y: 0.5 });
      const pan100 = computeKenBurnsTransform("pan-left", 1.0, { x: 0.5, y: 0.5 });
      expect(Math.abs(pan100.translateX - pan90.translateX)).toBeGreaterThan(5);
    });

    it("resolves look-specific default transition styles for scene boundaries and intra-scene cuts", () => {
      expect(resolveDefaultTransitionStyle("luxury-editorial", true)).toEqual({
        style: "dissolve",
        durationMs: 280,
      });
      expect(resolveDefaultTransitionStyle("luxury-editorial", false)).toEqual({
        style: "dissolve",
        durationMs: 130,
      });
      expect(resolveDefaultTransitionStyle("clean-modern", true)).toEqual({
        style: "velocity-push",
        durationMs: 220,
      });
      expect(resolveDefaultTransitionStyle("clean-modern", false)).toEqual({
        style: "cut",
        durationMs: 0,
      });
      expect(resolveDefaultTransitionStyle("clean-modern", false, "dissolve")).toEqual({
        style: "dissolve",
        durationMs: 130,
      });
      expect(resolveDefaultTransitionStyle("flash-promo", true)).toEqual({
        style: "whip-luma",
        durationMs: 190,
      });
      expect(resolveDefaultTransitionStyle("flash-promo", false)).toEqual({
        style: "velocity-push",
        durationMs: 140,
      });
    });

    it("renders dissolve, velocity-push, and whip-luma transitions cleanly with outgoingMediaSource", () => {
      const styles: ShotTransitionStyle[] = ["dissolve", "velocity-push", "whip-luma"];

      for (const style of styles) {
        const ctx = createRecordingContext2D();
        const res = renderStudioPreviewFrame(ctx, {
          currentMs: 200,
          scene: makeScene("hook-classic"),
          sceneStartMs: 0,
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "luxury-editorial",
          propertySpec: SAMPLE_SPEC,
          captionSize: "off",
          mediaSource: { width: 1920, height: 1080 },
          kenBurnsMove: "push-in",
          kenBurnsProgress: 0.1,
          outgoingMediaSource: { width: 1920, height: 1080 },
          outgoingKenBurnsMove: "pan-left",
          outgoingKenBurnsProgress: 0.95,
          transitionStyle: style,
          transitionProgress: 0.45,
        });

        const drawImages = ctx.ops.filter((op) => op.type === "drawImage");
        expect(drawImages.length, `${style} should composite outgoing + incoming media`).toBe(2);
        expect(res.watermarkBox).not.toBeNull();
        expect(res.watermarkBox!.bottom - res.watermarkBox!.top).toBe(58);
        assertAllTextWithinSafeBounds(ctx, `transition-${style}`);

        if (style === "dissolve") {
          expect(
            ctx.ops.some(
              (op) => op.type === "fillRect" && op.fillStyle.startsWith("rgba(255, 248, 235"),
            ),
          ).toBe(true);
        }
        if (style === "whip-luma") {
          expect(
            ctx.ops.some(
              (op) => op.type === "fillRect" && op.fillStyle.startsWith("rgba(255, 250, 235"),
            ),
          ).toBe(true);
        }
      }

      // Settled transition (>= 1) draws only incoming media once
      const ctxSettled = createRecordingContext2D();
      renderStudioPreviewFrame(ctxSettled, {
        currentMs: 600,
        scene: makeScene("hook-classic"),
        sceneStartMs: 0,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        captionSize: "off",
        mediaSource: { width: 1920, height: 1080 },
        outgoingMediaSource: { width: 1920, height: 1080 },
        transitionStyle: "dissolve",
        transitionProgress: 1,
      });
      expect(ctxSettled.ops.filter((op) => op.type === "drawImage")).toHaveLength(1);
    });

    it("staggers spec-chips cascade so chip 0 enters early and all chips settle at 1.0", () => {
      expect(computeStaggerWindow(0.35, 0.0, 0.34)).toBe(1);
      expect(computeStaggerWindow(0.2, 0.4, 0.8)).toBe(0);

      const scene = makeScene("spec-chips");
      const ctxEarly = createRecordingContext2D();
      renderDesignBlock(ctxEarly, {
        scene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 0.35,
      });

      const ctxFull = createRecordingContext2D();
      renderDesignBlock(ctxFull, {
        scene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });

      // Tile 0 ("320 m²") is already drawn at 0.35, while final 4th tile ("BATHROOMS") is still queued
      expect(ctxEarly.textCalls.some((c) => c.text.includes("320"))).toBe(true);
      expect(ctxEarly.textCalls.length).toBeLessThan(ctxFull.textCalls.length);
      expect(ctxFull.textCalls.some((c) => c.text.includes("BATHROOMS"))).toBe(true);
      assertAllTextWithinSafeBounds(ctxEarly, "spec-chips-early");
      assertAllTextWithinSafeBounds(ctxFull, "spec-chips-full");
    });

    it("animates italic champagne rule & Swiss knockout box sweep left-to-right (narrower at 0.55 than at 1.0) without display strokeText", () => {
      const scene = makeScene("hook-classic", {
        headlineText: "Sunlit Architectural Villa",
        textZone: "upper",
      });

      // 1. Atelier Magazine italic-underline rule sweep
      const ctxMid = createRecordingContext2D();
      renderDesignBlock(ctxMid, {
        scene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 0.55,
      });

      const ctxFull = createRecordingContext2D();
      renderDesignBlock(ctxFull, {
        scene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1.0,
      });

      const midBar = ctxMid.ops.find(
        (op) => op.type === "fillPath" && op.fillStyle === "#C88A65",
      );
      const fullBar = ctxFull.ops.find(
        (op) => op.type === "fillPath" && op.fillStyle === "#C88A65",
      );

      expect(midBar?.type === "fillPath" && midBar.worldBox).toBeTruthy();
      expect(fullBar?.type === "fillPath" && fullBar.worldBox).toBeTruthy();

      const midWidth =
        midBar && midBar.type === "fillPath" && midBar.worldBox
          ? midBar.worldBox.right - midBar.worldBox.left
          : 0;
      const fullWidth =
        fullBar && fullBar.type === "fillPath" && fullBar.worldBox
          ? fullBar.worldBox.right - fullBar.worldBox.left
          : 0;

      expect(midWidth).toBeGreaterThan(0);
      expect(midWidth).toBeLessThan(fullWidth);

      // Display typography uses clean optical shadow instead of thick dark strokeText
      expect(ctxFull.ops.some((op) => op.type === "strokeText")).toBe(false);

      // 2. Kinetic Swiss knockout box sweep
      const ctxSwissMid = createRecordingContext2D();
      renderDesignBlock(ctxSwissMid, {
        scene: makeScene("headline-stack", {
          headlineText: "Warm Family Living Room",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "flash-promo",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 0.5,
      });

      const ctxSwissFull = createRecordingContext2D();
      renderDesignBlock(ctxSwissFull, {
        scene: makeScene("headline-stack", {
          headlineText: "Warm Family Living Room",
          textZone: "upper",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "flash-promo",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1.0,
      });

      const getKnockoutBoxWidth = (ctx: RecordingContext2D) => {
        const boxes = ctx.ops.filter(
          (op) => op.type === "fillPath" && op.fillStyle === "#EA580C" && op.worldBox,
        );
        // The last vermilion fillPath on headline-stack is the headline knockout box (first is eyebrow tag)
        const last = boxes[boxes.length - 1];
        return last && last.type === "fillPath" && last.worldBox
          ? last.worldBox.right - last.worldBox.left
          : 0;
      };

      expect(getKnockoutBoxWidth(ctxSwissMid)).toBeGreaterThan(0);
      expect(getKnockoutBoxWidth(ctxSwissMid)).toBeLessThan(getKnockoutBoxWidth(ctxSwissFull));
      expect(ctxSwissFull.ops.some((op) => op.type === "strokeText")).toBe(false);
    });

    it("rolls pure numeric big-number metrics up at revealProgress=0.2 while never rolling prices like 'Rp 6,8 M'", () => {
      const ctxMetricMid = createRecordingContext2D();
      renderDesignBlock(ctxMetricMid, {
        scene: makeScene("big-number", { headlineText: "410 m2" }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        entranceProgress: 1,
        revealProgress: 0.2,
      });

      const ctxMetricFull = createRecordingContext2D();
      renderDesignBlock(ctxMetricFull, {
        scene: makeScene("big-number", { headlineText: "410 m2" }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        entranceProgress: 1,
        revealProgress: 1,
      });

      const midNumCall = ctxMetricMid.textCalls.find((c) => /^\d+$/.test(c.text));
      const fullNumCall = ctxMetricFull.textCalls.find((c) => /^\d+$/.test(c.text));
      expect(midNumCall).toBeDefined();
      expect(fullNumCall?.text).toBe("410");
      expect(Number(midNumCall!.text)).toBeGreaterThan(0);
      expect(Number(midNumCall!.text)).toBeLessThan(410);

      // Currency / price strings must NEVER count up
      const ctxPriceMid = createRecordingContext2D();
      renderDesignBlock(ctxPriceMid, {
        scene: makeScene("big-number", { headlineText: "Rp 6,8 M" }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        entranceProgress: 1,
        revealProgress: 0.2,
      });
      expect(ctxPriceMid.textCalls.some((c) => c.text === "Rp 6,8 M")).toBe(true);
    });
  });

  describe("4 Visual Laws of Real Estate Buyer Psychology on Mobile Reels", () => {
    it("keeps >= 80% of the 9:16 frame unobstructed with slim 1-row spec-chips and localized scrim", () => {
      for (const lookId of ["luxury-editorial", "clean-modern", "flash-promo"] as const) {
        const ctxSpecs = createRecordingContext2D();
        const specRes = renderDesignBlock(ctxSpecs, {
          scene: makeScene("spec-chips", {
            beatRole: "specs",
            textZone: "upper",
          }),
          brandKit: SAMPLE_BRAND_KIT,
          lookId,
          propertySpec: SAMPLE_SPEC,
          entranceProgress: 1,
          revealProgress: 1,
        });

        expect(specRes).not.toBeNull();
        const specHeight = specRes!.cardBox.bottom - specRes!.cardBox.top;
        expect(
          specHeight,
          `${lookId} 1-row spec-chips height=${specHeight} should stay <= 210px (< 11% of 1920px)`,
        ).toBeLessThanOrEqual(210);
        assertAllTextWithinSafeBounds(ctxSpecs, `buyer-law1-spec-chips-${lookId}`);

        const ctxPrice = createRecordingContext2D();
        const priceRes = renderDesignBlock(ctxPrice, {
          scene: makeScene("price-card", {
            headlineText: "Rp 8,9 Miliar",
            subheadlineText: "Cicilan mulai Rp 42 Juta/bln",
            textZone: "upper",
          }),
          brandKit: SAMPLE_BRAND_KIT,
          lookId,
          propertySpec: SAMPLE_SPEC,
          entranceProgress: 1,
          revealProgress: 1,
        });

        expect(priceRes).not.toBeNull();
        const tallCurtain = ctxPrice.ops.find((op) => op.type === "fillRect" && op.h >= 700);
        expect(
          tallCurtain,
          `${lookId} price-card must NOT draw a tall >= 700px full-screen scrim curtain`,
        ).toBeUndefined();
        assertAllTextWithinSafeBounds(ctxPrice, `buyer-law1-price-card-${lookId}`);
      }
    });

    it("prevents dual-reading overload by suppressing mid-tour subheadline when captions are active", () => {
      const uniqueSub = "Natural oak timber ceiling with panoramic pool sightline";
      const heroScene = makeScene("headline-stack", {
        beatRole: "hero-space",
        headlineText: "Double-Height Living Atrium",
        subheadlineText: uniqueSub,
        textZone: "upper",
      });

      const ctxWithCaptions = createRecordingContext2D();
      const resWithCaptions = renderDesignBlock(ctxWithCaptions, {
        scene: heroScene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
        hasVisibleCaption: true,
      });

      const ctxNoCaptions = createRecordingContext2D();
      const resNoCaptions = renderDesignBlock(ctxNoCaptions, {
        scene: heroScene,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
        hasVisibleCaption: false,
      });

      expect(resWithCaptions).not.toBeNull();
      expect(resNoCaptions).not.toBeNull();

      const textWithCaptions = ctxWithCaptions.textCalls.map((c) => c.text).join(" ");
      const textNoCaptions = ctxNoCaptions.textCalls.map((c) => c.text).join(" ");

      expect(textWithCaptions).not.toContain("Natural oak");
      expect(textNoCaptions).toContain("Natural oak");

      // Mid-tour hero-space walkthrough HUD stays compact (< 18% of 1920px height)
      const hudHeight = resWithCaptions!.cardBox.bottom - resWithCaptions!.cardBox.top;
      expect(hudHeight).toBeLessThanOrEqual(345);
      assertAllTextWithinSafeBounds(ctxWithCaptions, "buyer-law2-captions-on");
      assertAllTextWithinSafeBounds(ctxNoCaptions, "buyer-law2-captions-off");

      // Also verify renderOverlayFrame propagates hasVisibleCaption automatically
      const ctxOverlay = createRecordingContext2D();
      renderOverlayFrame(ctxOverlay, {
        currentMs: 1200,
        scene: heroScene,
        sceneStartMs: 0,
        entranceProgress: 1,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        activeCaptionCue: {
          id: "cue_tour",
          sceneId: heroScene.id,
          text: "Step inside the sunlit double-height living atrium",
          startMs: 0,
          endMs: 3600,
          timingMode: "estimated",
        },
        captionSize: "medium",
      });
      expect(ctxOverlay.textCalls.map((c) => c.text).join(" ")).not.toContain("Natural oak");
      assertAllTextWithinSafeBounds(ctxOverlay, "buyer-law2-overlay-propagation");
    });

    it("renders a focused 3-element mobile-first CTA card without QR clutter when showWhatsappQr is false", () => {
      const mobileBrandKit = createDefaultBrandKit({
        ...SAMPLE_BRAND_KIT,
        showWhatsappQr: false,
      });

      for (const lookId of ["luxury-editorial", "clean-modern", "flash-promo"] as const) {
        const ctx = createRecordingContext2D();
        const result = renderDesignBlock(ctx, {
          scene: makeScene("agent-end-card", {
            headlineText: "Book Your Private Tour Today",
            subheadlineText: "Extra clutter line that should be omitted on mobile",
          }),
          brandKit: mobileBrandKit,
          lookId,
          propertySpec: SAMPLE_SPEC,
          entranceProgress: 1,
        });

        expect(result).not.toBeNull();
        expect(result!.qrUrl).toBeUndefined();

        const cardHeight = result!.cardBox.bottom - result!.cardBox.top;
        expect(
          cardHeight,
          `${lookId} mobile CTA cardBox height=${cardHeight} should be <= 430px`,
        ).toBeLessThanOrEqual(430);

        const rendered = ctx.textCalls.map((c) => c.text).join(" | ");
        expect(rendered).toContain("WhatsApp");
        expect(rendered).toContain("Nadia Pratama");
        expect(rendered).not.toContain("Scan QR");
        expect(rendered).not.toContain("Extra clutter line");

        for (const call of ctx.textCalls) {
          expect(
            parseFontSize(call.font),
            `${lookId} mobile CTA text "${call.text}" font="${call.font}" below 26px floor`,
          ).toBeGreaterThanOrEqual(26);
        }
        assertAllTextWithinSafeBounds(ctx, `buyer-law4-mobile-cta-${lookId}`);
      }
    });

    it("never renders robotic 01/02/03/04 scene or list index counters on any block or look", () => {
      const roboticCounterPattern = /^0[1-9](\b|\s*[—–-])/;

      for (const lookId of ["luxury-editorial", "clean-modern", "flash-promo"] as const) {
        for (const blockType of DesignBlockTypeSchema.options) {
          for (const sceneIndex of [0, 1, 2, 3]) {
            const ctx = createRecordingContext2D();
            renderDesignBlock(ctx, {
              scene: makeScene(blockType, {
                index: sceneIndex,
                textZone: "upper",
              }),
              brandKit: SAMPLE_BRAND_KIT,
              lookId,
              propertySpec: SAMPLE_SPEC,
              entranceProgress: 1,
              revealProgress: 1,
            });

            for (const call of ctx.textCalls) {
              expect(
                roboticCounterPattern.test(call.text.trim()),
                `${lookId}/${blockType} scene.index=${sceneIndex}: unexpected robotic counter "${call.text}"`,
              ).toBe(false);
            }
          }
        }
      }
    });

    it("never duplicates location or price inside hook-classic, hook-split, or location-pin", () => {
      for (const lookId of ["luxury-editorial", "clean-modern", "flash-promo"] as const) {
        // 1. hook-classic & hook-split never inject hidden propertySpec.location / priceDisplay footers
        //    and deduplicate redundant subheadlines against [kicker, headline]
        for (const hookBlock of ["hook-classic", "hook-split"] as const) {
          const ctx = createRecordingContext2D();
          renderDesignBlock(ctx, {
            scene: makeScene(hookBlock, {
              kickerText: "VILLA EKSLUSIF",
              headlineText: "Sunlit Courtyard Sanctuary",
              subheadlineText: "Sunlit Courtyard Sanctuary",
              textZone: "upper",
            }),
            brandKit: SAMPLE_BRAND_KIT,
            lookId,
            propertySpec: SAMPLE_SPEC,
            entranceProgress: 1,
          });

          const rendered = ctx.textCalls.map((c) => c.text).join(" | ");
          expect(rendered).not.toContain("Kemang Selatan");
          expect(rendered).not.toContain("Rp 8,9 Miliar");
          expect(rendered).not.toContain("MULAI DARI");
          expect(rendered.toUpperCase()).toContain("VILLA EKSLUSIF");

          const headlineMatches = ctx.textCalls.filter((c) =>
            c.text.toLowerCase().includes("courtyard"),
          );
          expect(headlineMatches.length).toBe(1);
          assertAllTextWithinSafeBounds(ctx, `no-dup-${lookId}-${hookBlock}`);
        }

        // 2. hook-classic suppresses subheadline when captions are active and headline wraps >= 2 lines
        const ctxHookCap = createRecordingContext2D();
        renderDesignBlock(ctxHookCap, {
          scene: makeScene("hook-classic", {
            kickerText: "VILLA EKSLUSIF",
            headlineText: "Architectural Tropical Sanctuary with Sunlit Courtyard Views",
            subheadlineText: "Private timber deck and rooftop sky lounge",
            textZone: "upper",
          }),
          brandKit: SAMPLE_BRAND_KIT,
          lookId,
          propertySpec: SAMPLE_SPEC,
          entranceProgress: 1,
          hasVisibleCaption: true,
        });
        expect(ctxHookCap.textCalls.map((c) => c.text).join(" ")).not.toContain("timber deck");

        // 3. location-pin never renders duplicated district name when kicker === headline
        const ctxLocWithAccess = createRecordingContext2D();
        renderDesignBlock(ctxLocWithAccess, {
          scene: makeScene("location-pin", {
            kickerText: "Ubud, Bali",
            headlineText: "Ubud, Bali",
            subheadlineText: "Ubud, Bali",
            textZone: "upper",
          }),
          brandKit: SAMPLE_BRAND_KIT,
          lookId,
          propertySpec: createDefaultPropertySpec({
            ...SAMPLE_SPEC,
            location: "Ubud, Bali",
            accessPoints: [{ label: "Monkey Forest Ubud", minutes: 5 }],
          }),
          entranceProgress: 1,
        });
        const ubudCountAccess = ctxLocWithAccess.textCalls.filter(
          (c) => c.text.trim().toLowerCase() === "ubud, bali",
        ).length;
        expect(ubudCountAccess).toBeLessThanOrEqual(1);
        expect(ctxLocWithAccess.textCalls.map((c) => c.text.toLowerCase()).join(" ")).toContain(
          "monkey forest",
        );

        const ctxLocNoAccess = createRecordingContext2D();
        renderDesignBlock(ctxLocNoAccess, {
          scene: makeScene("location-pin", {
            kickerText: "Ubud, Bali",
            headlineText: "Ubud, Bali",
            subheadlineText: "Ubud, Bali",
            textZone: "upper",
          }),
          brandKit: SAMPLE_BRAND_KIT,
          lookId,
          propertySpec: createDefaultPropertySpec({
            ...SAMPLE_SPEC,
            location: "Ubud, Bali",
            accessPoints: [],
          }),
          entranceProgress: 1,
        });
        const ubudCountFallback = ctxLocNoAccess.textCalls.filter((c) =>
          c.text.toLowerCase().includes("ubud"),
        ).length;
        expect(ubudCountFallback).toBe(1);
        expect(ctxLocNoAccess.textCalls.map((c) => c.text.toUpperCase()).join(" | ")).toContain(
          "LOKASI & AKSES",
        );
      }

      // 4. price-card & checklist deduplicate redundant lines against [kicker, headline]
      const ctxPriceDup = createRecordingContext2D();
      renderDesignBlock(ctxPriceDup, {
        scene: makeScene("price-card", {
          kickerText: "HARGA MULAI",
          headlineText: "Rp 8,9 Miliar",
          subheadlineText: "Rp 8,9 Miliar",
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
      });
      expect(
        ctxPriceDup.textCalls.filter((c) => c.text.toLowerCase().includes("8,9 miliar")).length,
      ).toBe(1);

      const ctxChecklistDup = createRecordingContext2D();
      const checklistRes = renderDesignBlock(ctxChecklistDup, {
        scene: makeScene("checklist", {
          kickerText: "PRIVATE POOL",
          headlineText: "Sunlit Living Room",
          listItems: ["Private pool", "Smart home lighting", "Smart home lighting"],
        }),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: SAMPLE_SPEC,
        entranceProgress: 1,
        revealProgress: 1,
      });
      expect(checklistRes?.visibleChecklistItems).toBe(1);
    });

    it("renders calibrated translucent optical glass surfaces (no >= 0.90 opaque card walls, zero self-backed full-width scrim, content-hugged checklist pills)", () => {
      const parseMaxRgbaAlpha = (style: string): number | null => {
        const matches = [...style.matchAll(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/g)];
        if (matches.length === 0) return null;
        return Math.max(...matches.map((m) => Number.parseFloat(m[1])));
      };

      const selfBackedBlocks: DesignBlockType[] = [
        "price-card",
        "promo-badge",
        "spec-chips",
        "checklist",
        "agent-end-card",
      ];

      for (const lookId of ["luxury-editorial", "clean-modern", "flash-promo"] as const) {
        const theme = resolveVisualTheme(SAMPLE_BRAND_KIT, lookId);
        expect(parseMaxRgbaAlpha(theme.frostedCardBg)).toBeLessThanOrEqual(0.66);
        expect(parseMaxRgbaAlpha(theme.scrimTopPeak)).toBeLessThanOrEqual(0.34);

        for (const blockType of selfBackedBlocks) {
          const ctx = createRecordingContext2D();
          const res = renderDesignBlock(ctx, {
            scene: makeScene(blockType, { textZone: "upper" }),
            brandKit: SAMPLE_BRAND_KIT,
            lookId,
            propertySpec: SAMPLE_SPEC,
            entranceProgress: 1,
            revealProgress: 1,
          });
          expect(res).not.toBeNull();

          // Zero full-width 1080px dark scrim rectangles behind self-backed cards/pills
          const fullWidthScrim = ctx.ops.find(
            (op) => op.type === "fillRect" && op.w >= CANVAS_WIDTH - 4,
          );
          expect(
            fullWidthScrim,
            `${lookId}/${blockType} must draw ZERO full-width scrim behind self-backed card`,
          ).toBeUndefined();

          // No >= 0.90 opaque dark/linen card wall fills on large card/pill containers (width >= 200, height >= 50)
          for (const op of ctx.ops) {
            if (op.type !== "fillPath" || !op.worldBox) continue;
            const w = op.worldBox.right - op.worldBox.left;
            const h = op.worldBox.bottom - op.worldBox.top;
            if (w < 200 || h < 50) continue;
            // Exclude narrow accent stubs/buttons (e.g. vermilion stub, WhatsApp pill, white QR card)
            if (
              op.fillStyle === theme.accentColor ||
              op.fillStyle.toUpperCase() === "#FFFFFF"
            ) {
              continue;
            }
            expect(
              op.fillStyle.toUpperCase(),
              `${lookId}/${blockType} must not use solid #111113 card body`,
            ).not.toBe("#111113");
            const maxAlpha = parseMaxRgbaAlpha(op.fillStyle);
            if (maxAlpha !== null) {
              expect(
                maxAlpha,
                `${lookId}/${blockType} card fillStyle="${op.fillStyle}" alpha=${maxAlpha} must stay < 0.90`,
              ).toBeLessThan(0.9);
            }
          }

          if (blockType === "spec-chips") {
            const specH = res!.cardBox.bottom - res!.cardBox.top;
            expect(specH, `${lookId} spec-chips height=${specH} must be <= 188px`).toBeLessThanOrEqual(
              188,
            );
          }
        }

        // Content-hugged checklist pills: short items must NOT stretch across full 888px width
        const ctxShortList = createRecordingContext2D();
        const shortListRes = renderDesignBlock(ctxShortList, {
          scene: makeScene("checklist", {
            kickerText: "FITUR",
            listItems: ["Private pool", "Smart home", "SHM ready"],
            textZone: "upper",
          }),
          brandKit: SAMPLE_BRAND_KIT,
          lookId,
          propertySpec: SAMPLE_SPEC,
          entranceProgress: 1,
          revealProgress: 1,
        });
        expect(shortListRes).not.toBeNull();
        const pillOps = ctxShortList.ops.filter(
          (op) =>
            op.type === "fillPath" &&
            op.fillStyle.startsWith("linear-gradient(") &&
            op.worldBox &&
            op.worldBox.top >= shortListRes!.cardBox.top + 50 &&
            op.worldBox.bottom - op.worldBox.top >= 40,
        );
        expect(pillOps.length).toBe(3);
        for (const pill of pillOps) {
          if (pill.type === "fillPath" && pill.worldBox) {
            const pillW = pill.worldBox.right - pill.worldBox.left;
            expect(
              pillW,
              `${lookId} short checklist pill width=${pillW} should hug content (< 700px, not 888px)`,
            ).toBeLessThan(700);
          }
        }
      }

      // Watermark & preview vignette stay whisper-light
      const ctxPreview = createRecordingContext2D();
      renderStudioPreviewFrame(ctxPreview, {
        currentMs: 1200,
        scene: makeScene("hook-classic"),
        sceneStartMs: 0,
        entranceProgress: 1,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        captionSize: "off",
      });
      expect(
        ctxPreview.ops.some(
          (op) => op.type === "fillPath" && op.fillStyle === "rgba(16, 18, 22, 0.38)",
        ),
      ).toBe(true);
      const vignetteOp = ctxPreview.ops.find(
        (op) =>
          op.type === "fillRect" &&
          op.w === CANVAS_WIDTH &&
          op.h === CANVAS_HEIGHT &&
          op.fillStyle.includes("rgba(0, 0, 0, 0.14)") &&
          op.fillStyle.includes("rgba(0, 0, 0, 0.22)"),
      );
      expect(vignetteOp).toBeDefined();
    });
  });

  describe("Color Grading & Smart Frosted Contain Fit", () => {
    it("computes uncropped centered computeContainFitRect preserving aspect ratio", () => {
      const wide = computeContainFitRect(1920, 1080);
      expect(wide.drawX).toBeGreaterThanOrEqual(48 - 1e-6);
      expect(wide.drawX + wide.drawWidth).toBeLessThanOrEqual(CANVAS_WIDTH - 48 + 1e-6);
      expect(wide.drawY).toBeGreaterThanOrEqual(250 - 1e-6);
      expect(wide.drawY + wide.drawHeight).toBeLessThanOrEqual(CANVAS_HEIGHT - 280 + 1e-6);
      expect(wide.drawWidth / wide.drawHeight).toBeCloseTo(1920 / 1080, 4);
      expect(wide.drawX + wide.drawWidth / 2).toBeCloseTo(CANVAS_WIDTH / 2, 2);

      const tall = computeContainFitRect(600, 1600, CANVAS_WIDTH, CANVAS_HEIGHT, 60, 260, 300);
      expect(tall.drawY).toBeCloseTo(260, 2);
      expect(tall.drawHeight).toBeCloseTo(CANVAS_HEIGHT - 560, 2);
      expect(tall.drawWidth / tall.drawHeight).toBeCloseTo(600 / 1600, 4);
      expect(tall.drawX + tall.drawWidth / 2).toBeCloseTo(CANVAS_WIDTH / 2, 2);
    });

    it("applies colorGrade cssFilter & tintRgba ONLY to media layer while keeping overlays untinted", () => {
      const fakePhoto = { naturalWidth: 1920, naturalHeight: 1080 };

      // Baseline: undefined & "original" emit identical ops with zero tint wash and filter="none"
      const ctxDefault = createRecordingContext2D();
      renderStudioPreviewFrame(ctxDefault, {
        currentMs: 1000,
        scene: makeScene("hook-classic"),
        sceneStartMs: 0,
        entranceProgress: 1,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        captionSize: "off",
        mediaSource: fakePhoto,
      });

      const ctxOriginal = createRecordingContext2D();
      renderStudioPreviewFrame(ctxOriginal, {
        currentMs: 1000,
        scene: makeScene("hook-classic"),
        sceneStartMs: 0,
        entranceProgress: 1,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        colorGrade: "original",
        propertySpec: SAMPLE_SPEC,
        captionSize: "off",
        mediaSource: fakePhoto,
      });

      expect(ctxOriginal.ops).toEqual(ctxDefault.ops);
      expect(ctxOriginal.filter).toBe("none");

      // Non-original presets apply cssFilter during media draw, emit tint wash BEFORE overlay text, and reset filter
      for (const preset of [
        "airy-daylight",
        "golden-hour",
        "architectural-crisp",
        "warm-editorial",
      ] as const) {
        const cfg = COLOR_GRADE_CONFIGS[preset];
        const ctx = createRecordingContext2D();
        renderStudioPreviewFrame(ctx, {
          currentMs: 1000,
          scene: makeScene("hook-classic"),
          sceneStartMs: 0,
          entranceProgress: 1,
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "luxury-editorial",
          colorGrade: preset,
          propertySpec: SAMPLE_SPEC,
          captionSize: "off",
          mediaSource: fakePhoto,
        });

        const mediaDrawIdx = ctx.ops.findIndex(
          (op) => op.type === "drawImage" && op.filter === cfg.cssFilter,
        );
        expect(mediaDrawIdx, `${preset} should apply cssFilter on media drawImage`).toBeGreaterThan(-1);

        const tintIdx = ctx.ops.findIndex(
          (op) =>
            op.type === "fillRect" &&
            op.w === CANVAS_WIDTH &&
            op.h === CANVAS_HEIGHT &&
            op.fillStyle === cfg.tintRgba,
        );
        expect(tintIdx, `${preset} should emit tintRgba wash over media layer`).toBeGreaterThan(
          mediaDrawIdx,
        );

        const firstOverlayTextIdx = ctx.ops.findIndex((op) => op.type === "fillText");
        expect(firstOverlayTextIdx).toBeGreaterThan(tintIdx);
        expect(ctx.filter).toBe("none");
      }
    });

    it("renders frosted-contain blurred backdrop, smoked veil, and uncropped rounded contain frame for floorplans", () => {
      const floorplan = { naturalWidth: 1600, naturalHeight: 900 };
      const expectedContain = computeContainFitRect(1600, 900, CANVAS_WIDTH, CANVAS_HEIGHT);

      for (const modeInput of [
        { fitMode: "frosted-contain" as const, isFloorplan: false },
        { fitMode: undefined, isFloorplan: true },
      ]) {
        const ctx = createRecordingContext2D();
        renderStudioPreviewFrame(ctx, {
          currentMs: 500,
          scene: makeScene("spec-chips"),
          sceneStartMs: 0,
          entranceProgress: 1,
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "clean-modern",
          colorGrade: "architectural-crisp",
          fitMode: modeInput.fitMode,
          isFloorplan: modeInput.isFloorplan,
          propertySpec: SAMPLE_SPEC,
          captionSize: "off",
          mediaSource: floorplan,
          kenBurnsMove: "push-in",
          kenBurnsProgress: 0.5,
        });

        const drawImages = ctx.ops.filter((op) => op.type === "drawImage");
        expect(drawImages).toHaveLength(2);
        // 1. Blurred cover backdrop
        expect(drawImages[0].type === "drawImage" && drawImages[0].filter).toBe(
          "blur(26px) saturate(1.08)",
        );
        // 2. Uncropped contain-fit foreground with colorGrade filter
        expect(drawImages[1].type === "drawImage" && drawImages[1].filter).toBe(
          COLOR_GRADE_CONFIGS["architectural-crisp"].cssFilter,
        );
        if (drawImages[1].type === "drawImage") {
          expect(drawImages[1].args[0]).toBeCloseTo(expectedContain.drawX, 1);
          expect(drawImages[1].args[1]).toBeCloseTo(expectedContain.drawY, 1);
          expect(drawImages[1].args[2]).toBeCloseTo(expectedContain.drawWidth, 1);
          expect(drawImages[1].args[3]).toBeCloseTo(expectedContain.drawHeight, 1);
        }

        // Smoked veil
        expect(
          ctx.ops.some(
            (op) =>
              op.type === "fillRect" &&
              op.w === CANVAS_WIDTH &&
              op.h === CANVAS_HEIGHT &&
              op.fillStyle === "rgba(14, 16, 22, 0.56)",
          ),
        ).toBe(true);

        // Crisp 1.5px white rim stroke around rounded contain frame
        expect(
          ctx.ops.some(
            (op) =>
              op.type === "strokePath" &&
              op.strokeStyle === "rgba(255, 255, 255, 0.28)" &&
              op.lineWidth === 1.5,
          ),
        ).toBe(true);
      }

      // Explicit fitMode: "cover" overrides isFloorplan: true
      const ctxCoverOverride = createRecordingContext2D();
      renderStudioPreviewFrame(ctxCoverOverride, {
        currentMs: 500,
        scene: makeScene("spec-chips"),
        sceneStartMs: 0,
        entranceProgress: 1,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        fitMode: "cover",
        isFloorplan: true,
        propertySpec: SAMPLE_SPEC,
        captionSize: "off",
        mediaSource: floorplan,
      });
      expect(ctxCoverOverride.ops.filter((op) => op.type === "drawImage")).toHaveLength(1);
    });
  });

  describe("Multi-Aspect Ratio (4:5 & 16:9), Focal-Point Cover Fit, and Karaoke Captions", () => {
    it("anchors computeCoverFitRect around focalPoint and stays bit-for-bit identical for default center", () => {
      const defaultRect = computeCoverFitRect(1920, 1080, CANVAS_WIDTH, CANVAS_HEIGHT);
      const centerRect = computeCoverFitRect(1920, 1080, CANVAS_WIDTH, CANVAS_HEIGHT, {
        x: 0.5,
        y: 0.5,
      });
      expect(defaultRect).toEqual(centerRect);

      const leftRect = computeCoverFitRect(1920, 1080, CANVAS_WIDTH, CANVAS_HEIGHT, {
        x: 0,
        y: 0.5,
      });
      const rightRect = computeCoverFitRect(1920, 1080, CANVAS_WIDTH, CANVAS_HEIGHT, {
        x: 1,
        y: 0.5,
      });
      expect(leftRect.drawX).toBe(0);
      expect(rightRect.drawX).toBeCloseTo(CANVAS_WIDTH - rightRect.drawWidth, 6);
      expect(leftRect.drawX).toBeGreaterThan(centerRect.drawX);
      expect(centerRect.drawX).toBeGreaterThan(rightRect.drawX);

      // Vertical source in 16:9 target shifts drawY with focalPoint.y
      const topFocus = computeCoverFitRect(1080, 1920, 1920, 1080, { x: 0.5, y: 0 });
      const bottomFocus = computeCoverFitRect(1080, 1920, 1920, 1080, { x: 0.5, y: 1 });
      expect(topFocus.drawY).toBe(0);
      expect(bottomFocus.drawY).toBeCloseTo(1080 - bottomFocus.drawHeight, 6);

      // Adaptive computeContainFitRect padding for 4:5 and 16:9
      const contain45 = computeContainFitRect(1600, 900, 1080, 1350);
      expect(contain45.drawY).toBeGreaterThanOrEqual(Math.round(1350 * 0.12) - 1);
      expect(contain45.drawY + contain45.drawHeight).toBeLessThanOrEqual(
        1350 - Math.round(1350 * 0.14) + 1,
      );

      const contain169 = computeContainFitRect(900, 1600, 1920, 1080);
      expect(contain169.drawY).toBeCloseTo(Math.round(1080 * 0.12), 1);
      expect(contain169.drawY + contain169.drawHeight).toBeCloseTo(
        1080 - Math.round(1080 * 0.14),
        1,
      );

      // renderStudioPreviewFrame forwards focalPoint & outgoingFocalPoint into drawImage cover rect
      const ctxFocal = createRecordingContext2D();
      renderStudioPreviewFrame(ctxFocal, {
        currentMs: 100,
        scene: makeScene("no-text"),
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        captionSize: "off",
        mediaSource: { width: 1920, height: 1080 },
        focalPoint: { x: 0.1, y: 0.5 },
        outgoingMediaSource: { width: 1920, height: 1080 },
        outgoingFocalPoint: { x: 0.9, y: 0.5 },
        transitionStyle: "dissolve",
        transitionProgress: 0.5,
      });
      const draws = ctxFocal.ops.filter((op) => op.type === "drawImage");
      expect(draws).toHaveLength(2);
      if (draws[0].type === "drawImage" && draws[1].type === "drawImage") {
        // Outgoing focalPoint x=0.9 produces a much more negative drawX than incoming x=0.1
        expect(draws[0].args[0]).toBeLessThan(draws[1].args[0]);
      }
    });

    it("synthesizes proportional cue words and renders paged 4-word karaoke captions with accent pill", () => {
      const longCue: CaptionCue = {
        id: "cue_karaoke",
        sceneId: "scene_1",
        text: "Step inside this extraordinary sunlit tropical sanctuary with infinity pool",
        startMs: 1000,
        endMs: 5000,
        timingMode: "estimated",
      };

      const synthesized = synthesizeProportionalCueWords(longCue);
      expect(synthesized).toHaveLength(10);
      expect(synthesized[0].startMs).toBe(1000);
      expect(synthesized[synthesized.length - 1].endMs).toBe(5000);
      for (let i = 1; i < synthesized.length; i += 1) {
        expect(synthesized[i].startMs).toBe(synthesized[i - 1].endMs);
        expect(synthesized[i].endMs).toBeGreaterThanOrEqual(synthesized[i].startMs);
      }
      // Longer word ("extraordinary") gets strictly more duration than short word ("this")
      const thisWord = synthesized.find((w) => w.word === "this")!;
      const longWord = synthesized.find((w) => w.word === "extraordinary")!;
      expect(longWord.endMs - longWord.startMs).toBeGreaterThan(thisWord.endMs - thisWord.startMs);

      expect(
        synthesizeProportionalCueWords({ ...longCue, text: "   " }),
      ).toEqual([]);

      // Page 1 (words 0..3): check word 1 ("inside")
      const page1Ms = Math.round((synthesized[1].startMs + synthesized[1].endMs) / 2);
      const ctxPage1 = createRecordingContext2D();
      const resPage1 = renderCaptionBar(ctxPage1, longCue, page1Ms, "medium", SAMPLE_BRAND_KIT, {
        captionStyle: "karaoke",
      });
      expect(resPage1).not.toBeNull();
      expect(resPage1!.activeWordIndex).toBe(1);
      expect(resPage1!.activeWord).toBe("inside");
      expect(resPage1!.lines.join(" ").split(/\s+/).length).toBeLessThanOrEqual(
        KARAOKE_WORDS_PER_PAGE,
      );
      expect(resPage1!.lines.join(" ")).toContain("Step");
      expect(resPage1!.lines.join(" ")).not.toContain("infinity");

      // Tactile accent pill fill & specular white rim border drawn behind active word
      const expectedPillFill = hexToRgba(SAMPLE_BRAND_KIT.accentColor, 0.92);
      expect(
        ctxPage1.ops.some((op) => op.type === "fillPath" && op.fillStyle === expectedPillFill),
      ).toBe(true);
      expect(
        ctxPage1.ops.some(
          (op) => op.type === "strokePath" && op.strokeStyle === "rgba(255, 255, 255, 0.32)",
        ),
      ).toBe(true);
      expect(ctxPage1.textCalls.every((c) => c.fillStyle === "#FFFFFF")).toBe(true);
      assertAllTextWithinSafeBounds(ctxPage1, "karaoke-page-1");

      // Page 3 (words 8..9): verify long cue never truncates late words!
      const page3Ms = Math.round((synthesized[9].startMs + synthesized[9].endMs) / 2);
      const ctxPage3 = createRecordingContext2D();
      const resPage3 = renderCaptionBar(ctxPage3, longCue, page3Ms, "medium", SAMPLE_BRAND_KIT, {
        captionStyle: "karaoke",
      });
      expect(resPage3).not.toBeNull();
      expect(resPage3!.activeWordIndex).toBe(9);
      expect(resPage3!.activeWord).toBe("pool");
      expect(resPage3!.lines.join(" ")).toContain("infinity");
      expect(resPage3!.lines.join(" ")).toContain("pool");
      assertAllTextWithinSafeBounds(ctxPage3, "karaoke-page-3");
    });

    it("renders 4:5 (1080x1350) and 16:9 (1920x1080) overlays, watermarks, scrims, and captions cleanly inside bounds", () => {
      const sampleCue: CaptionCue = {
        id: "cue_aspect",
        sceneId: "scene_aspect",
        text: "Architectural villa with sunlit pool in Kemang",
        startMs: 0,
        endMs: 4000,
        timingMode: "estimated",
      };

      const presets = [
        { label: "4:5", ...ASPECT_RATIO_DIMENSIONS["4:5"] },
        { label: "16:9", ...ASPECT_RATIO_DIMENSIONS["16:9"] },
      ] as const;

      for (const preset of presets) {
        for (const blockType of ["hook-classic", "headline-stack", "price-card", "agent-end-card"] as const) {
          for (const zone of ["top", "center", "lower"] as const) {
            const ctx = createRecordingContext2D(preset.width, preset.height);
            const res = renderOverlayFrame(ctx, {
              width: preset.width,
              height: preset.height,
              currentMs: 1200,
              scene: makeScene(blockType, { textZone: zone }),
              sceneStartMs: 0,
              entranceProgress: 1,
              revealProgress: 1,
              brandKit: SAMPLE_BRAND_KIT,
              lookId: "luxury-editorial",
              propertySpec: SAMPLE_SPEC,
              captionCues: [sampleCue],
              captionSize: "medium",
              captionStyle: "karaoke",
            });

            if (blockType !== "agent-end-card") {
              expect(res.watermarkBox).not.toBeNull();
              expect(res.watermarkBox!.top).toBe(48);
              expect(res.watermarkBox!.left).toBe(64);
            }

            expect(res.blockResult).not.toBeNull();
            expect(res.blockResult!.cardBox.left).toBeGreaterThanOrEqual(0);
            expect(res.blockResult!.cardBox.right).toBeLessThanOrEqual(preset.width);
            expect(res.blockResult!.cardBox.top).toBeGreaterThanOrEqual(0);
            expect(res.blockResult!.cardBox.bottom).toBeLessThanOrEqual(preset.height);

            expect(res.captionResult).not.toBeNull();
            const expectedBottomEdge = preset.height - Math.round(preset.height * 0.085);
            expect(res.captionResult!.box.bottom).toBeCloseTo(expectedBottomEdge, 0);
            const captionCenterX =
              (res.captionResult!.box.left + res.captionResult!.box.right) / 2;
            expect(Math.abs(captionCenterX - preset.width / 2)).toBeLessThanOrEqual(2);

            for (const call of ctx.textCalls) {
              expect(
                call.box.left,
                `${preset.label}/${blockType}/${zone} text "${call.text}" left=${call.box.left}`,
              ).toBeGreaterThanOrEqual(-1);
              expect(
                call.box.right,
                `${preset.label}/${blockType}/${zone} text "${call.text}" right=${call.box.right}`,
              ).toBeLessThanOrEqual(preset.width + 1);
              expect(
                call.box.top,
                `${preset.label}/${blockType}/${zone} text "${call.text}" top=${call.box.top}`,
              ).toBeGreaterThanOrEqual(-1);
              expect(
                call.box.bottom,
                `${preset.label}/${blockType}/${zone} text "${call.text}" bottom=${call.box.bottom}`,
              ).toBeLessThanOrEqual(preset.height + 1);
            }
          }
        }

        // Top-right watermark aligns to canvasWidth - 64
        const ctxRight = createRecordingContext2D(preset.width, preset.height);
        const resRight = renderOverlayFrame(ctxRight, {
          width: preset.width,
          height: preset.height,
          currentMs: 500,
          scene: makeScene("hook-classic"),
          sceneStartMs: 0,
          entranceProgress: 1,
          brandKit: { ...SAMPLE_BRAND_KIT, watermarkPosition: "top-right" },
          lookId: "clean-modern",
          captionSize: "off",
        });
        expect(resRight.watermarkBox).not.toBeNull();
        expect(resRight.watermarkBox!.right).toBe(preset.width - 64);
        expect(resRight.watermarkBox!.top).toBe(48);
      }

      // 16:9 frameless block emits wide edge-to-edge localized scrim (-1200, w=4000 in virtual coords)
      const ctxScrim = createRecordingContext2D(1920, 1080);
      renderOverlayFrame(ctxScrim, {
        width: 1920,
        height: 1080,
        currentMs: 1000,
        scene: makeScene("hook-classic", { textZone: "upper" }),
        sceneStartMs: 0,
        entranceProgress: 1,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        captionSize: "off",
      });
      const wideScrimOp = ctxScrim.ops.find(
        (op) => op.type === "fillRect" && op.x === -1200 && op.w === 4000,
      );
      expect(wideScrimOp).toBeDefined();
    });
  });

  describe("renderCarouselSlideFrame — 4:5 & 9:16 Carousel Deck & Seamless Split", () => {
    const sampleSlides: CarouselSlide[] = [
      {
        id: "cslide_1",
        index: 0,
        role: "hook-cover",
        kickerText: "Kemang Selatan, South Jakarta",
        headlineText: "Tropical Modern Villa in Kemang",
        badgeText: "Rp 8,9 Miliar",
        blockType: "hook-split",
        textZone: "lower",
        focalPoint: { x: 0.35, y: 0.45 },
        provenance: "intake",
      },
      {
        id: "cslide_2",
        index: 1,
        role: "hero-space",
        kickerText: "Signature Space",
        headlineText: "Private Salt-Water Infinity Pool",
        subheadlineText: "Double-height sunlit living atrium",
        blockType: "headline-stack",
        textZone: "upper",
        focalPoint: { x: 0.5, y: 0.5 },
        provenance: "intake",
      },
      {
        id: "cslide_3",
        index: 2,
        role: "spec-card",
        kickerText: "Key Specifications",
        headlineText: "Space & Dimensions",
        specPairs: [
          { label: "LT", value: "320 m²" },
          { label: "LB", value: "410 m²" },
          { label: "KT", value: "4" },
          { label: "KM", value: "4" },
        ],
        blockType: "spec-chips",
        textZone: "lower",
        provenance: "intake",
      },
      {
        id: "cslide_4",
        index: 3,
        role: "signature-room",
        kickerText: "Interior & Amenities",
        headlineText: "Interior Highlights",
        listItems: [
          "Chef dry and wet marble kitchen",
          "Smart home lighting and security",
          "4 ensuite bedrooms with walk-in closet",
        ],
        blockType: "checklist",
        textZone: "lower",
        provenance: "intake",
      },
      {
        id: "cslide_5",
        index: 4,
        role: "floorplan-kpr",
        kickerText: "Floorplan & Financing",
        headlineText: "Rp 8,9 Miliar",
        subheadlineText: "Cicilan mulai Rp 42 Juta/bln",
        badgeText: "SHM",
        blockType: "price-card",
        textZone: "lower",
        fitMode: "frosted-contain",
        provenance: "intake",
      },
      {
        id: "cslide_6",
        index: 5,
        role: "cta-card",
        kickerText: "Direct Consultation",
        headlineText: "Book a Private Showing",
        subheadlineText: "Nadia Pratama",
        blockType: "agent-end-card",
        textZone: "center",
        provenance: "intake",
      },
    ];

    it("renders 4:5 and 9:16 slides with counter pills, localized swipe hints, CTA QR, and >= 26px font floor", () => {
      const formats = [
        { label: "4:5", width: 1080, height: 1350, expectedCounterTop: 48, expectedSwipeBottom: 1350 - 48 },
        {
          label: "9:16",
          width: 1080,
          height: 1920,
          expectedCounterTop: SAFE_BOUNDS.top + 6,
          expectedSwipeBottom: SAFE_BOUNDS.bottom - 6,
        },
      ] as const;

      for (const fmt of formats) {
        for (const locale of ["en-US", "id-ID"] as const) {
          const expectedSwipeLabel = locale === "id-ID" ? "Geser →" : "Swipe →";

          for (let idx = 0; idx < sampleSlides.length; idx += 1) {
            const slide = sampleSlides[idx];
            const isCta = slide.role === "cta-card";
            const ctx = createRecordingContext2D(fmt.width, fmt.height);
            const brandKit = createDefaultBrandKit({
              ...SAMPLE_BRAND_KIT,
              showWhatsappQr: true,
            });

            const res = renderCarouselSlideFrame(ctx, {
              width: fmt.width,
              height: fmt.height,
              slide,
              slideIndex: idx,
              totalSlides: sampleSlides.length,
              locale,
              brandKit,
              lookId: idx % 3 === 0 ? "luxury-editorial" : idx % 3 === 1 ? "clean-modern" : "flash-promo",
              propertySpec: SAMPLE_SPEC,
              colorGrade: idx === 0 ? "golden-hour" : "original",
              mediaSource: idx === 3 ? null : { width: 1920, height: 1080 },
              isFloorplan: slide.role === "floorplan-kpr",
            });

            // Counter pill "1 / 6".."6 / 6" anchored on right (opposite top-left watermark)
            expect(res.counterBox).not.toBeNull();
            expect(res.counterBox!.top).toBe(fmt.expectedCounterTop);
            expect(res.counterBox!.right).toBe(fmt.width - 64);
            expect(res.counterBox!.bottom - res.counterBox!.top).toBe(58);
            expect(ctx.textCalls.some((c) => c.text === `${idx + 1} / 6`)).toBe(true);

            // Watermark hidden on advisor-split-cta CTA slide, shown on all others
            if (isCta) {
              expect(res.watermarkBox).toBeNull();
              expect(res.swipeHintBox).toBeNull();
              expect(ctx.textCalls.some((c) => c.text === expectedSwipeLabel)).toBe(false);
              expect(res.blockResult?.qrUrl).toContain("https://wa.me/6281234567890");
            } else {
              expect(res.watermarkBox).not.toBeNull();
              expect(res.swipeHintBox).not.toBeNull();
              expect(res.swipeHintBox!.left).toBeGreaterThanOrEqual(0);
              expect(res.swipeHintBox!.right).toBeLessThanOrEqual(fmt.width);
              expect(res.swipeHintBox!.top).toBeGreaterThanOrEqual(0);
              expect(res.swipeHintBox!.bottom).toBeLessThanOrEqual(fmt.height);
              expect(res.swipeHintBox!.bottom - res.swipeHintBox!.top).toBe(58);
              expect(ctx.textCalls.some((c) => c.text === expectedSwipeLabel)).toBe(true);
            }

            // Design block mapped inside canvas bounds
            expect(res.blockResult).not.toBeNull();
            expect(res.blockResult!.cardBox.left).toBeGreaterThanOrEqual(0);
            expect(res.blockResult!.cardBox.right).toBeLessThanOrEqual(fmt.width);
            expect(res.blockResult!.cardBox.top).toBeGreaterThanOrEqual(0);
            expect(res.blockResult!.cardBox.bottom).toBeLessThanOrEqual(fmt.height);

            // Floorplan slide draws blurred cover backdrop + uncropped contain foreground
            if (slide.role === "floorplan-kpr") {
              const drawOps = ctx.ops.filter((op) => op.type === "drawImage");
              expect(drawOps.length).toBe(2);
              if (drawOps[0].type === "drawImage") {
                expect(drawOps[0].filter).toContain("blur(");
              }
            }

            // Placeholder slide (no mediaSource) returns null mediaDrawRect
            if (idx === 3) {
              expect(res.mediaDrawRect).toBeNull();
            } else {
              expect(res.mediaDrawRect).not.toBeNull();
            }

            // Color grade filter + tint wash applied ONLY on media pass (before text calls)
            if (idx === 0) {
              const firstDrawIdx = ctx.ops.findIndex((op) => op.type === "drawImage");
              const firstTextIdx = ctx.ops.findIndex((op) => op.type === "fillText");
              const tintIdx = ctx.ops.findIndex(
                (op) => op.type === "fillRect" && op.fillStyle === COLOR_GRADE_CONFIGS["golden-hour"].tintRgba,
              );
              expect(firstDrawIdx).toBeGreaterThanOrEqual(0);
              expect(tintIdx).toBeGreaterThan(firstDrawIdx);
              expect(tintIdx).toBeLessThan(firstTextIdx);
              const drawOp = ctx.ops[firstDrawIdx];
              if (drawOp.type === "drawImage") {
                expect(drawOp.filter).toBe(COLOR_GRADE_CONFIGS["golden-hour"].cssFilter);
              }
            }

            // Every rendered text call must enforce >= 26px mobile floor
            expect(ctx.textCalls.length).toBeGreaterThan(0);
            for (const call of ctx.textCalls) {
              expect(
                call.fontSize,
                `${fmt.label}/${locale}/slide-${idx + 1}: "${call.text}" font="${call.font}" < 26px`,
              ).toBeGreaterThanOrEqual(26);
              expect(call.box.left).toBeGreaterThanOrEqual(-1);
              expect(call.box.right).toBeLessThanOrEqual(fmt.width + 1);
              expect(call.box.top).toBeGreaterThanOrEqual(-1);
              expect(call.box.bottom).toBeLessThanOrEqual(fmt.height + 1);
            }
          }
        }
      }
    });

    it("enforces exact pixel continuity for Seamless Split left-half and right-half + opposite-corner counter", () => {
      const width = 1080;
      const height = 1350;
      const heroSource = { width: 2400, height: 1350 };
      const sharedFocal = { x: 0.35, y: 0.5 };

      const ctxLeft = createRecordingContext2D(width, height);
      const resLeft = renderCarouselSlideFrame(ctxLeft, {
        slide: sampleSlides[0],
        slideIndex: 0,
        totalSlides: 6,
        locale: "en-US",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        mediaSource: heroSource,
        focalPoint: sharedFocal,
        seamlessMode: "left-half",
      });

      const ctxRight = createRecordingContext2D(width, height);
      const resRight = renderCarouselSlideFrame(ctxRight, {
        slide: sampleSlides[1],
        slideIndex: 1,
        totalSlides: 6,
        locale: "en-US",
        brandKit: { ...SAMPLE_BRAND_KIT, watermarkPosition: "top-right" },
        lookId: "luxury-editorial",
        mediaSource: heroSource,
        focalPoint: sharedFocal,
        seamlessMode: "right-half",
      });

      expect(resLeft.mediaDrawRect).not.toBeNull();
      expect(resRight.mediaDrawRect).not.toBeNull();
      expect(resRight.mediaDrawRect!.drawX).toBeCloseTo(resLeft.mediaDrawRect!.drawX - width, 6);
      expect(resRight.mediaDrawRect!.drawY).toBeCloseTo(resLeft.mediaDrawRect!.drawY, 6);
      expect(resRight.mediaDrawRect!.drawWidth).toBeCloseTo(resLeft.mediaDrawRect!.drawWidth, 6);
      expect(resRight.mediaDrawRect!.drawHeight).toBeCloseTo(resLeft.mediaDrawRect!.drawHeight, 6);

      // Verify drawImage calls carry exact continuous coordinates
      const leftDraw = ctxLeft.ops.find((op) => op.type === "drawImage");
      const rightDraw = ctxRight.ops.find((op) => op.type === "drawImage");
      expect(leftDraw?.type).toBe("drawImage");
      expect(rightDraw?.type).toBe("drawImage");
      if (leftDraw?.type === "drawImage" && rightDraw?.type === "drawImage") {
        expect(rightDraw.args[0]).toBeCloseTo(leftDraw.args[0] - width, 6);
        expect(rightDraw.args[1]).toBeCloseTo(leftDraw.args[1], 6);
        expect(rightDraw.args[2]).toBeCloseTo(leftDraw.args[2], 6);
        expect(rightDraw.args[3]).toBeCloseTo(leftDraw.args[3], 6);
      }

      // Panoramic light hairline cue (width - 6 .. width) rendered on left-half ONLY
      const leftCue = ctxLeft.ops.find(
        (op) => op.type === "fillRect" && op.x === width - 6 && op.w === 6 && op.h === height,
      );
      const rightCue = ctxRight.ops.find(
        (op) => op.type === "fillRect" && op.x === width - 6 && op.w === 6 && op.h === height,
      );
      expect(leftCue).toBeDefined();
      expect(rightCue).toBeUndefined();

      // Top-right watermark pushes counter pill cleanly to left = 64
      expect(resRight.watermarkBox).not.toBeNull();
      expect(resRight.watermarkBox!.right).toBe(width - 64);
      expect(resRight.counterBox).not.toBeNull();
      expect(resRight.counterBox!.left).toBe(64);
      expect(resRight.counterBox!.top).toBe(48);
      expect(ctxRight.textCalls.some((c) => c.text === "2 / 6")).toBe(true);
    });

    it("renders all 8 Pinterest CarouselSlideLayouts across 4:5 and 9:16 with >= 26px text, multi-photo polaroids, and clean CTA omission of Swipe pill", () => {
      expect(CAROUSEL_SLIDE_LAYOUTS).toHaveLength(8);
      const formats = [
        { label: "4:5", width: 1080, height: 1350 },
        { label: "9:16", width: 1080, height: 1920 },
      ] as const;

      const secondaryPhotos = [
        { source: { width: 1600, height: 1200 }, label: "Living", dominantHex: "#D8C6B2" },
        { source: { width: 1600, height: 1200 }, label: "Kitchen", dominantHex: "#EAE1D2" },
        { source: { width: 1600, height: 1200 }, label: "Master", dominantHex: "#C8B8A4" },
        { source: { width: 1600, height: 1200 }, label: "Pool", dominantHex: "#0EA5E9" },
      ];

      const roleForLayout: Record<CarouselSlideLayout, CarouselSlide["role"]> = {
        "hero-editorial-band": "hook-cover",
        "icon-dock-showcase": "hero-space",
        "magazine-split-header": "spec-card",
        "polaroid-amenity-grid": "signature-room",
        "color-block-inset": "location-access",
        "angled-bento-card": "location-access",
        "blueprint-kpr-sheet": "floorplan-kpr",
        "advisor-split-cta": "cta-card",
      };

      const themePacks = CarouselThemePackSchema.options;

      for (const fmt of formats) {
        for (let layoutIdx = 0; layoutIdx < CAROUSEL_SLIDE_LAYOUTS.length; layoutIdx += 1) {
          const slideLayout = CAROUSEL_SLIDE_LAYOUTS[layoutIdx];
          const themePack = themePacks[layoutIdx % themePacks.length];
          const isAdvisorCta = slideLayout === "advisor-split-cta";
          const slide: CarouselSlide = {
            id: `cslide_${layoutIdx + 1}`,
            index: layoutIdx,
            role: roleForLayout[slideLayout],
            slideLayout,
            kickerText: "Kemang Selatan, South Jakarta",
            headlineText:
              slideLayout === "blueprint-kpr-sheet"
                ? "Rp 8,9 Miliar"
                : "Tropical Modern Architectural Villa",
            subheadlineText:
              slideLayout === "blueprint-kpr-sheet"
                ? "Cicilan mulai Rp 42 Juta/bln (DP 15%, 15 thn)"
                : "Double-height sunlit living atrium & private pool",
            badgeText: slideLayout === "blueprint-kpr-sheet" ? "SHM" : "Rp 8,9 M",
            specPairs: [
              { label: "LT", value: "320 m²" },
              { label: "LB", value: "410 m²" },
              { label: "KT", value: "4" },
              { label: "KM", value: "4" },
            ],
            listItems: [
              "7 Menit ke Tol JORR TB Simatupang",
              "9 Menit ke MRT Cipete Raya",
              "5 Menit ke Kemang Village Mall",
            ],
            blockType: isAdvisorCta ? "agent-end-card" : "headline-stack",
            textZone: "lower",
            fitMode: slideLayout === "blueprint-kpr-sheet" ? "frosted-contain" : undefined,
            provenance: "intake",
          };

          const ctx = createRecordingContext2D(fmt.width, fmt.height);
          const res = renderCarouselSlideFrame(ctx, {
            width: fmt.width,
            height: fmt.height,
            slide,
            slideIndex: isAdvisorCta ? 7 : layoutIdx,
            totalSlides: 8,
            locale: layoutIdx % 2 === 0 ? "id-ID" : "en-US",
            brandKit: SAMPLE_BRAND_KIT,
            lookId:
              themePack === "bold-colorblock"
                ? "flash-promo"
                : themePack === "atmospheric-luxe"
                  ? "clean-modern"
                  : "luxury-editorial",
            themePack,
            showBrandFooterBar: true,
            propertySpec: SAMPLE_SPEC,
            colorGrade: "warm-editorial",
            mediaSource: { width: 1920, height: 1080 },
            secondaryMediaSources:
              slideLayout === "polaroid-amenity-grid" ? secondaryPhotos : undefined,
            isFloorplan: slideLayout === "blueprint-kpr-sheet",
            agentPhotoImage: isAdvisorCta ? { width: 900, height: 1200 } : undefined,
          });

          // Every single text call must enforce >= 26px mobile floor & stay inside [0..w] x [0..h]
          expect(ctx.textCalls.length).toBeGreaterThan(0);
          for (const call of ctx.textCalls) {
            expect(
              call.fontSize,
              `${fmt.label}/${slideLayout}/${themePack}: "${call.text}" font="${call.font}" < 26px`,
            ).toBeGreaterThanOrEqual(26);
            expect(
              call.box.left,
              `${fmt.label}/${slideLayout}: "${call.text}" left=${call.box.left}`,
            ).toBeGreaterThanOrEqual(-1);
            expect(
              call.box.right,
              `${fmt.label}/${slideLayout}: "${call.text}" right=${call.box.right}`,
            ).toBeLessThanOrEqual(fmt.width + 1);
            expect(
              call.box.top,
              `${fmt.label}/${slideLayout}: "${call.text}" top=${call.box.top}`,
            ).toBeGreaterThanOrEqual(-1);
            expect(
              call.box.bottom,
              `${fmt.label}/${slideLayout}: "${call.text}" bottom=${call.box.bottom}`,
            ).toBeLessThanOrEqual(fmt.height + 1);
          }

          // All returned boxes must stay inside canvas bounds
          for (const box of [
            res.watermarkBox,
            res.counterBox,
            res.swipeHintBox,
            res.blockResult?.cardBox ?? null,
          ]) {
            if (!box) continue;
            expect(box.left).toBeGreaterThanOrEqual(0);
            expect(box.right).toBeLessThanOrEqual(fmt.width);
            expect(box.top).toBeGreaterThanOrEqual(0);
            expect(box.bottom).toBeLessThanOrEqual(fmt.height);
          }

          // Multi-photo drawImage calls on polaroid-amenity-grid (backdrop + 4 polaroid tiles)
          if (slideLayout === "polaroid-amenity-grid") {
            const drawOps = ctx.ops.filter((op) => op.type === "drawImage");
            expect(drawOps.length).toBeGreaterThanOrEqual(4);
          }

          // advisor-split-cta omits Swipe → pill cleanly and renders WhatsApp QR
          if (isAdvisorCta) {
            expect(res.swipeHintBox).toBeNull();
            expect(res.watermarkBox).toBeNull();
            expect(res.blockResult?.qrUrl).toContain("https://wa.me/6281234567890");
          } else {
            expect(res.swipeHintBox).not.toBeNull();
          }

          // icon-dock-showcase uses crisp solid #FFFFFF Swipe pill
          if (slideLayout === "icon-dock-showcase") {
            expect(
              ctx.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#FFFFFF"),
            ).toBe(true);
          }
        }
      }

      // Stress-test long text & showBrandFooterBar: false across all 8 layouts in 4:5 and 9:16
      const veryLongHeadline =
        "Extraordinary Panoramic Architectural Tropical Modern Villa Sanctuary in Prime South Jakarta";
      for (const fmt of formats) {
        for (const slideLayout of CAROUSEL_SLIDE_LAYOUTS) {
          const ctx = createRecordingContext2D(fmt.width, fmt.height);
          renderCarouselSlideFrame(ctx, {
            width: fmt.width,
            height: fmt.height,
            slide: {
              id: `stress_${slideLayout}`,
              index: 0,
              role: roleForLayout[slideLayout],
              slideLayout,
              kickerText: "KEMANG SELATAN ARCHITECTURAL ESTATE",
              headlineText: veryLongHeadline,
              subheadlineText: "Cicilan mulai Rp 42 Juta/bln dengan DP 15% tenor 15 tahun",
              badgeText: "FREE BPHTB + SHM",
              specPairs: [
                { label: "LT", value: "420 m²" },
                { label: "LB", value: "310 m²" },
                { label: "KT", value: "4" },
                { label: "KM", value: "4" },
              ],
              listItems: [veryLongHeadline, veryLongHeadline, veryLongHeadline],
              blockType: slideLayout === "advisor-split-cta" ? "agent-end-card" : "headline-stack",
              textZone: "lower",
              provenance: "intake",
            },
            slideIndex: slideLayout === "advisor-split-cta" ? 7 : 0,
            totalSlides: 8,
            locale: "id-ID",
            brandKit: SAMPLE_BRAND_KIT,
            lookId: "flash-promo",
            themePack: "bold-colorblock",
            showBrandFooterBar: false,
            propertySpec: SAMPLE_SPEC,
            mediaSource: null,
          });

          for (const call of ctx.textCalls) {
            expect(call.fontSize).toBeGreaterThanOrEqual(26);
            expect(call.box.left).toBeGreaterThanOrEqual(-1);
            expect(call.box.right).toBeLessThanOrEqual(fmt.width + 1);
            expect(call.box.top).toBeGreaterThanOrEqual(-1);
            expect(call.box.bottom).toBeLessThanOrEqual(fmt.height + 1);
          }
        }
      }
    });

    const forbiddenHexes = new Set(["#1C47A7", "#F2B544", "#38BDF8", "#FACC15"]);

    it("keeps all 8 CAROUSEL_THEME_PRESETS visually distinct, high-contrast (including dark monochrome-noir), and free of legacy hexes", () => {
      const rgbDist = (hexA: string, hexB: string): number => {
        const a = parseColor(hexA);
        const b = parseColor(hexB);
        return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
      };
      const blendOver = (fg: string, bg: string): string => {
        const f = parseColor(fg);
        const b = parseColor(bg);
        const r = Math.round(f.r * f.a + b.r * (1 - f.a));
        const g = Math.round(f.g * f.a + b.g * (1 - f.a));
        const bl = Math.round(f.b * f.a + b.b * (1 - f.a));
        return `rgb(${r}, ${g}, ${bl})`;
      };
      const contrastRatio = (fg: string, bg: string): number => {
        const l1 = relativeLuminance(fg);
        const l2 = relativeLuminance(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };

      expect(Object.keys(CAROUSEL_THEME_PRESETS).sort()).toEqual([...CAROUSEL_THEME_PACKS].sort());

      const papers = new Set<string>();
      const accents = new Set<string>();
      const blocks = new Set<string>();
      let darkPaperCount = 0;
      let tintedLightPaperCount = 0;

      for (const pack of CAROUSEL_THEME_PACKS) {
        const preset = CAROUSEL_THEME_PRESETS[pack];
        papers.add(preset.paper.toUpperCase());
        accents.add(preset.accent.toUpperCase());
        blocks.add(preset.blockColor.toUpperCase());

        const paperLum = relativeLuminance(preset.paper);
        if (paperLum < 0.2) {
          darkPaperCount += 1;
        } else if (rgbDist(preset.paper, "#FFFFFF") >= 15) {
          tintedLightPaperCount += 1;
        }

        const resolved = resolveCarouselPalette(pack, "luxury-editorial");
        // Verify zero forbidden legacy hexes on both preset and resolved palette tokens
        for (const color of [
          preset.paper,
          preset.paperAlt,
          preset.accent,
          preset.blockColor,
          preset.atmosphericTop,
          resolved.paper,
          resolved.paperAlt,
          resolved.ink,
          resolved.accent,
          resolved.accentText,
          resolved.blockColor,
          resolved.blockText,
          resolved.atmosphericTop,
        ]) {
          expect(forbiddenHexes.has(color.toUpperCase()), `${pack} emitted forbidden hex ${color}`).toBe(false);
        }

        expect(contrastRatio(resolved.ink, resolved.paper), `${pack} ink/paper`).toBeGreaterThanOrEqual(12);
        expect(
          contrastRatio(blendOver(resolved.inkMuted, resolved.paper), resolved.paper),
          `${pack} inkMuted/paper`,
        ).toBeGreaterThanOrEqual(6);
        expect(
          contrastRatio(resolved.accentText, resolved.accent),
          `${pack} accentText/accent`,
        ).toBeGreaterThanOrEqual(3);
        expect(
          contrastRatio(resolved.blockText, resolved.blockColor),
          `${pack} blockText/blockColor`,
        ).toBeGreaterThanOrEqual(7);
        expect(
          contrastRatio(resolved.accent, resolved.paper),
          `${pack} accent/paper`,
        ).toBeGreaterThanOrEqual(2.8);
      }

      expect(papers.size).toBe(8);
      expect(accents.size).toBe(8);
      expect(blocks.size).toBe(8);
      expect(darkPaperCount).toBeGreaterThanOrEqual(1);
      expect(tintedLightPaperCount).toBeGreaterThanOrEqual(5);

      // Pairwise 9D RGB Euclidean distance across (paper, accent, blockColor)
      for (let i = 0; i < CAROUSEL_THEME_PACKS.length; i += 1) {
        for (let j = i + 1; j < CAROUSEL_THEME_PACKS.length; j += 1) {
          const packA = CAROUSEL_THEME_PACKS[i];
          const packB = CAROUSEL_THEME_PACKS[j];
          const a = CAROUSEL_THEME_PRESETS[packA];
          const b = CAROUSEL_THEME_PRESETS[packB];
          const combined = Math.hypot(
            rgbDist(a.paper, b.paper),
            rgbDist(a.accent, b.accent),
            rgbDist(a.blockColor, b.blockColor),
          );
          expect(
            combined,
            `${packA} vs ${packB} too visually close (combined RGB dist=${combined.toFixed(1)})`,
          ).toBeGreaterThanOrEqual(60);
        }
      }

      // Previously lookalike pairs must now be unmistakably separated
      const ivory = CAROUSEL_THEME_PRESETS["editorial-ivory"];
      const emerald = CAROUSEL_THEME_PRESETS["emerald-champagne"];
      expect(
        Math.hypot(
          rgbDist(ivory.paper, emerald.paper),
          rgbDist(ivory.accent, emerald.accent),
          rgbDist(ivory.blockColor, emerald.blockColor),
        ),
      ).toBeGreaterThanOrEqual(150);

      const bold = CAROUSEL_THEME_PRESETS["bold-colorblock"];
      const sunset = CAROUSEL_THEME_PRESETS["sunset-architect"];
      expect(
        Math.hypot(
          rgbDist(bold.paper, sunset.paper),
          rgbDist(bold.accent, sunset.accent),
          rgbDist(bold.blockColor, sunset.blockColor),
        ),
      ).toBeGreaterThanOrEqual(150);

      // Dark obsidian monochrome-noir palette token & contrast verification
      const noir = resolveCarouselPalette("monochrome-noir", "luxury-editorial");
      expect(noir.paper).toBe("#141416");
      expect(noir.paperAlt).toBe("#1E1E22");
      expect(noir.accent).toBe("#D6CFC7");
      expect(noir.blockColor).toBe("#2A2A2F");
      expect(noir.atmosphericTop).toBe("#09090B");
      expect(relativeLuminance(noir.paper)).toBeLessThan(0.2);
      expect(noir.ink).toBe("#FAF8F4");
      expect(noir.inkMuted).toBe("rgba(250, 248, 244, 0.78)");
      expect(noir.accentText).toBe("#141416");
      expect(noir.blockText).toBe("#FFFFFF");
      expect(noir.borderSubtle).toBe("rgba(255, 255, 255, 0.16)");
      expect(noir.borderStrong).toBe("rgba(255, 255, 255, 0.32)");
      expect(contrastRatio(noir.accentText, noir.accent)).toBeGreaterThanOrEqual(10);

      // Render smoke check: monochrome-noir across all 8 carousel layouts + all 9 flyer layouts
      const paperBackedCarouselLayouts = new Set<CarouselSlideLayout>([
        "magazine-split-header",
        "color-block-inset",
        "angled-bento-card",
        "blueprint-kpr-sheet",
        "advisor-split-cta",
      ]);
      for (const layout of CAROUSEL_SLIDE_LAYOUTS) {
        const ctx = createRecordingContext2D(1080, 1350);
        renderCarouselSlideFrame(ctx, {
          width: 1080,
          height: 1350,
          slide: { ...sampleSlides[2], slideLayout: layout, badgeText: "Rp 8,9 M" },
          slideIndex: layout === "advisor-split-cta" ? 5 : 2,
          totalSlides: 6,
          locale: "en-US",
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "luxury-editorial",
          themePack: "monochrome-noir",
          showBrandFooterBar: true,
          propertySpec: SAMPLE_SPEC,
          mediaSource: { width: 1920, height: 1080 },
          isFloorplan: layout === "blueprint-kpr-sheet",
        });
        expect(ctx.textCalls.length).toBeGreaterThan(0);
        for (const call of ctx.textCalls) {
          expect(call.fontSize, `noir/carousel/${layout}: "${call.text}" < 26px`).toBeGreaterThanOrEqual(26);
        }
        if (paperBackedCarouselLayouts.has(layout)) {
          expect(ctx.textCalls.some((c) => c.fillStyle === "#FAF8F4"), `noir/${layout} light ink`).toBe(true);
          expect(ctx.textCalls.some((c) => c.fillStyle === "#1C1917"), `noir/${layout} no dark ink on paper`).toBe(false);
        }
      }

      const paperBackedFlyerLayouts = new Set<string>([
        "weekend-icon-trio",
        "payment-milestone-pillars",
        "minimal-corner-overlap",
        "triptych-stat-bar",
        "arch-edge-pills",
      ]);
      for (const layoutId of FLYER_LAYOUT_IDS) {
        const ctx = createRecordingContext2D(1080, 1350);
        renderFlyerPosterFrame(ctx, {
          flyer: {
            enabled: true,
            format: "4:5",
            layoutId,
            themePack: "monochrome-noir",
            campaignTag: "just-listed",
            kickerText: "KEMANG SELATAN",
            headlineText: "Obsidian Modern Villa",
            subheadlineText: "Private pool and sunlit atrium",
            priceText: "Rp 8,9 Miliar",
            installmentText: "Rp 42 Juta/bln",
            ctaText: "Schedule Private Tour",
            badgeText: "SHM FREEHOLD",
            showBrandFooter: true,
            showWhatsappQr: true,
            provenance: "intake",
          },
          locale: "en-US",
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "luxury-editorial",
          propertySpec: SAMPLE_SPEC,
          mediaSource: { width: 1600, height: 1200 },
        });
        expect(ctx.textCalls.length).toBeGreaterThan(0);
        for (const call of ctx.textCalls) {
          expect(call.fontSize, `noir/flyer/${layoutId}: "${call.text}" < 26px`).toBeGreaterThanOrEqual(26);
        }
        if (paperBackedFlyerLayouts.has(layoutId)) {
          expect(ctx.textCalls.some((c) => c.fillStyle === "#FAF8F4"), `noir/flyer/${layoutId} light ink`).toBe(true);
          expect(ctx.textCalls.some((c) => c.fillStyle === "#1C1917"), `noir/flyer/${layoutId} no dark ink`).toBe(false);
        }

        // Guard against pale platinum #D6CFC7 (or #FAF8F4) text drawn directly on any opaque white card
        const whiteCardBoxes: BoundingBox[] = ctx.ops.flatMap((op) => {
          if (op.type === "fillRect") {
            const isWhite =
              op.fillStyle.toUpperCase() === "#FFFFFF" ||
              op.fillStyle.startsWith("rgba(255, 255, 255, 0.9");
            return isWhite && op.w >= 80 && op.h >= 40
              ? [{ left: op.x, top: op.y, right: op.x + op.w, bottom: op.y + op.h }]
              : [];
          }
          if (op.type === "fillPath" && op.worldBox) {
            const isWhite =
              op.fillStyle.toUpperCase() === "#FFFFFF" ||
              op.fillStyle.startsWith("rgba(255, 255, 255, 0.9");
            const b = op.worldBox;
            return isWhite && b.right - b.left >= 80 && b.bottom - b.top >= 40 ? [b] : [];
          }
          return [];
        });

        for (const call of ctx.textCalls) {
          const cx = (call.box.left + call.box.right) / 2;
          const cy = (call.box.top + call.box.bottom) / 2;
          const insideWhiteCard = whiteCardBoxes.some(
            (b) => cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom,
          );
          if (insideWhiteCard) {
            expect(
              call.fillStyle.toUpperCase(),
              `noir/flyer/${layoutId}: text "${call.text}" uses low-contrast ${call.fillStyle} over white surface`,
            ).not.toBe("#D6CFC7");
            expect(
              call.fillStyle.toUpperCase(),
              `noir/flyer/${layoutId}: text "${call.text}" uses low-contrast ${call.fillStyle} over white surface`,
            ).not.toBe("#FAF8F4");
          }
        }

        if (layoutId === "triptych-stat-bar") {
          // Elevated location pill & 3-stat card flip to dark paperAlt (#1E1E22) on dark monochrome-noir paper
          const paperAltCards = ctx.ops.filter(
            (op) =>
              op.type === "fillPath" &&
              op.fillStyle === noir.paperAlt &&
              op.worldBox &&
              op.worldBox.right - op.worldBox.left >= 300,
          );
          expect(paperAltCards.length).toBeGreaterThanOrEqual(2);
          const statValueCall = ctx.textCalls.find((c) => c.text.includes("320 m²"));
          expect(statValueCall).toBeDefined();
          expect(statValueCall!.fillStyle).toBe(noir.accent);
          expect(contrastRatio(statValueCall!.fillStyle, noir.paperAlt)).toBeGreaterThanOrEqual(4.5);
          const statLabelCall = ctx.textCalls.find((c) => c.text === "LAND");
          expect(statLabelCall).toBeDefined();
          expect(
            contrastRatio(blendOver(statLabelCall!.fillStyle, noir.paperAlt), noir.paperAlt),
          ).toBeGreaterThanOrEqual(4.5);
        }
      }

      // Also verify light paper + light custom accent (#D6CFC7) on triptych-stat-bar falls back to dark blockColor on #FFFFFF card
      const ctxLightAcc = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxLightAcc, {
        flyer: {
          enabled: true,
          format: "4:5",
          layoutId: "triptych-stat-bar",
          themePack: "editorial-ivory",
          customAccentColor: "#D6CFC7",
          campaignTag: "just-listed",
          kickerText: "KEMANG SELATAN",
          headlineText: "Ivory Modern Villa",
          subheadlineText: "Private pool and sunlit atrium",
          priceText: "Rp 8,9 Miliar",
          installmentText: "Rp 42 Juta/bln",
          ctaText: "Schedule Private Tour",
          badgeText: "SHM FREEHOLD",
          showBrandFooter: true,
          showWhatsappQr: false,
          provenance: "intake",
        },
        locale: "en-US",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        mediaSource: { width: 1600, height: 1200 },
      });
      const lightStatVal = ctxLightAcc.textCalls.find((c) => c.text.includes("320 m²"));
      expect(lightStatVal).toBeDefined();
      expect(lightStatVal!.fillStyle).toBe(ivory.blockColor);
      expect(contrastRatio(lightStatVal!.fillStyle, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    });

    it("renders all 8 CAROUSEL_THEME_PACKS presets and custom dark paper / accent / block overrides with >= 26px text and contrast-adaptive light ink", () => {
      expect(CAROUSEL_THEME_PACKS).toHaveLength(8);
      expect(CarouselThemePackSchema.options).toEqual([...CAROUSEL_THEME_PACKS]);

      for (const pack of CAROUSEL_THEME_PACKS) {
        const preset = CAROUSEL_THEME_PRESETS[pack];
        expect(preset).toBeDefined();
        for (const hex of Object.values(preset)) {
          expect(forbiddenHexes.has(hex.toUpperCase())).toBe(false);
        }
      }

      // Non-default BrandKit accent/primary should NOT override clean preset packs unless custom*Color is passed
      const customBrandKit = createDefaultBrandKit({
        ...SAMPLE_BRAND_KIT,
        accentColor: "#D94E28",
        primaryColor: "#221133",
      });

      const magazineSlide: CarouselSlide = {
        ...sampleSlides[2],
        slideLayout: "magazine-split-header",
      };
      const colorBlockSlide: CarouselSlide = {
        ...sampleSlides[3],
        role: "location-access",
        slideLayout: "color-block-inset",
        headlineText: "7 Menit ke Tol JORR",
      };

      for (const themePack of CAROUSEL_THEME_PACKS) {
        const preset = CAROUSEL_THEME_PRESETS[themePack];

        const ctxMag = createRecordingContext2D(1080, 1350);
        renderCarouselSlideFrame(ctxMag, {
          width: 1080,
          height: 1350,
          slide: magazineSlide,
          slideIndex: 2,
          totalSlides: 7,
          locale: "id-ID",
          brandKit: customBrandKit,
          lookId: "luxury-editorial",
          themePack,
          showBrandFooterBar: true,
          propertySpec: SAMPLE_SPEC,
          mediaSource: { width: 1920, height: 1080 },
        });

        expect(ctxMag.ops.some((op) => op.type === "fillRect" && op.fillStyle === preset.paper)).toBe(true);
        expect(
          ctxMag.ops.some((op) => op.type === "fillPath" && op.fillStyle === preset.accent) ||
            ctxMag.textCalls.some((c) => c.fillStyle === preset.accent),
        ).toBe(true);
        // Must NOT leak brandKit.accentColor when customAccentColor is unset
        expect(ctxMag.textCalls.some((c) => c.fillStyle === "#D94E28")).toBe(false);
        expect(ctxMag.textCalls.length).toBeGreaterThan(0);
        for (const call of ctxMag.textCalls) {
          expect(call.fontSize, `${themePack}/magazine: "${call.text}" < 26px`).toBeGreaterThanOrEqual(26);
          expect(call.box.left).toBeGreaterThanOrEqual(-1);
          expect(call.box.right).toBeLessThanOrEqual(1081);
          expect(call.box.top).toBeGreaterThanOrEqual(-1);
          expect(call.box.bottom).toBeLessThanOrEqual(1351);
        }

        const ctxBlock = createRecordingContext2D(1080, 1350);
        renderCarouselSlideFrame(ctxBlock, {
          width: 1080,
          height: 1350,
          slide: colorBlockSlide,
          slideIndex: 4,
          totalSlides: 7,
          locale: "id-ID",
          brandKit: customBrandKit,
          lookId: "flash-promo",
          themePack,
          showBrandFooterBar: true,
          propertySpec: SAMPLE_SPEC,
          mediaSource: { width: 1920, height: 1080 },
        });

        expect(
          ctxBlock.ops.some((op) => op.type === "fillRect" && op.fillStyle === preset.blockColor),
        ).toBe(true);
        expect(ctxBlock.textCalls.length).toBeGreaterThan(0);
        for (const call of ctxBlock.textCalls) {
          expect(call.fontSize, `${themePack}/color-block: "${call.text}" < 26px`).toBeGreaterThanOrEqual(26);
        }
      }

      // Custom dark paper (#18181B) + custom accent (#5FA827) + custom block (#11423B)
      const customPaletteLayouts: Array<{ layout: CarouselSlideLayout; slide: CarouselSlide }> = [
        { layout: "magazine-split-header", slide: magazineSlide },
        { layout: "color-block-inset", slide: colorBlockSlide },
        {
          layout: "angled-bento-card",
          slide: { ...colorBlockSlide, slideLayout: "angled-bento-card" },
        },
        {
          layout: "blueprint-kpr-sheet",
          slide: { ...sampleSlides[4], slideLayout: "blueprint-kpr-sheet" },
        },
        {
          layout: "advisor-split-cta",
          slide: { ...sampleSlides[5], slideLayout: "advisor-split-cta" },
        },
        {
          layout: "polaroid-amenity-grid",
          slide: { ...sampleSlides[3], slideLayout: "polaroid-amenity-grid" },
        },
      ];

      for (const { layout, slide } of customPaletteLayouts) {
        const ctx = createRecordingContext2D(1080, 1350);
        renderCarouselSlideFrame(ctx, {
          width: 1080,
          height: 1350,
          slide,
          slideIndex: layout === "advisor-split-cta" ? 5 : 2,
          totalSlides: 6,
          locale: "id-ID",
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "luxury-editorial",
          themePack: "editorial-ivory",
          customPaperColor: "#18181B",
          customAccentColor: "#5FA827",
          customBlockColor: "#11423B",
          showBrandFooterBar: true,
          propertySpec: SAMPLE_SPEC,
          mediaSource: { width: 1920, height: 1080 },
          isFloorplan: layout === "blueprint-kpr-sheet",
        });

        expect(ctx.textCalls.length).toBeGreaterThan(0);
        for (const call of ctx.textCalls) {
          expect(call.fontSize, `custom-dark/${layout}: "${call.text}" < 26px`).toBeGreaterThanOrEqual(26);
          expect(call.box.left).toBeGreaterThanOrEqual(-1);
          expect(call.box.right).toBeLessThanOrEqual(1081);
          expect(call.box.top).toBeGreaterThanOrEqual(-1);
          expect(call.box.bottom).toBeLessThanOrEqual(1351);
        }

        if (layout !== "polaroid-amenity-grid") {
          // Dark paper background and contrast-adaptive light ink (#FAF8F4)
          expect(
            ctx.ops.some(
              (op) =>
                (op.type === "fillRect" || op.type === "fillPath") && op.fillStyle === "#18181B",
            ),
            `${layout} should paint custom dark paper #18181B`,
          ).toBe(true);
          expect(
            ctx.textCalls.some((c) => c.fillStyle === "#FAF8F4"),
            `${layout} should use contrast-adaptive light ink #FAF8F4 on dark paper`,
          ).toBe(true);
          expect(
            ctx.textCalls.some((c) => c.fillStyle === "#1C1917"),
            `${layout} should not render dark #1C1917 text on dark paper`,
          ).toBe(false);
          expect(
            ctx.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#5FA827") ||
              ctx.textCalls.some((c) => c.fillStyle === "#5FA827"),
            `${layout} should apply custom accent #5FA827`,
          ).toBe(true);
        }

        if (layout === "color-block-inset") {
          expect(
            ctx.ops.some((op) => op.type === "fillRect" && op.fillStyle === "#11423B"),
          ).toBe(true);
        }

        if (layout === "blueprint-kpr-sheet") {
          // Derived paperAlt for dark #18181B should be slightly lighter (#2A2A2D)
          expect(
            ctx.ops.some((op) => op.type === "fillRect" && op.fillStyle === "#2A2A2D"),
          ).toBe(true);
        }

        if (layout === "polaroid-amenity-grid") {
          // Polaroid captions sit on white #FFFFFF cards so they stay dark ink #1C1917
          expect(ctx.textCalls.some((c) => c.fillStyle === "#1C1917")).toBe(true);
        }

        if (layout === "advisor-split-cta") {
          // QR code modules stay crisp dark #18181B on white #FFFFFF card even on dark paper
          expect(
            ctx.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#18181B"),
          ).toBe(true);
        }
      }
    });

    it("enforces GraphicTextScale floor (>=26px), monotonic scaling, and upgraded standard hierarchy across all 8 carousel layouts x 2 formats x 3 scales", () => {
      expect(GRAPHIC_TEXT_SCALES).toEqual(["compact", "standard", "bold"]);
      expect(GRAPHIC_TEXT_SCALE_MULTIPLIERS).toEqual({
        compact: 0.88,
        standard: 1.0,
        bold: 1.15,
      });
      expect(scaleGraphicFont(24, "compact")).toBe(26);
      expect(scaleGraphicFont(30, "compact")).toBe(26);
      expect(scaleGraphicFont(30)).toBe(30);
      expect(scaleGraphicFont(30, "bold")).toBe(35);

      const formats = [
        { label: "4:5", width: 1080, height: 1350 },
        { label: "9:16", width: 1080, height: 1920 },
      ] as const;

      const secondaryPhotos = [
        { source: { width: 1600, height: 1200 }, label: "Living", dominantHex: "#D8C6B2" },
        { source: { width: 1600, height: 1200 }, label: "Kitchen", dominantHex: "#EAE1D2" },
        { source: { width: 1600, height: 1200 }, label: "Master", dominantHex: "#C8B8A4" },
        { source: { width: 1600, height: 1200 }, label: "Pool", dominantHex: "#22D3EE" },
      ];

      const roleForLayout: Record<CarouselSlideLayout, CarouselSlide["role"]> = {
        "hero-editorial-band": "hook-cover",
        "icon-dock-showcase": "hero-space",
        "magazine-split-header": "spec-card",
        "polaroid-amenity-grid": "signature-room",
        "color-block-inset": "location-access",
        "angled-bento-card": "location-access",
        "blueprint-kpr-sheet": "floorplan-kpr",
        "advisor-split-cta": "cta-card",
      };

      for (const fmt of formats) {
        for (let layoutIdx = 0; layoutIdx < CAROUSEL_SLIDE_LAYOUTS.length; layoutIdx += 1) {
          const slideLayout = CAROUSEL_SLIDE_LAYOUTS[layoutIdx];
          const isCta = slideLayout === "advisor-split-cta";
          const isKpr = slideLayout === "blueprint-kpr-sheet";

          const slide: CarouselSlide = {
            id: `scale_cslide_${layoutIdx + 1}`,
            index: layoutIdx,
            role: roleForLayout[slideLayout],
            slideLayout,
            kickerText: "Kemang Selatan",
            headlineText: isKpr ? "Rp 8,9 Miliar" : "Villa Tropis Kemang",
            subheadlineText: isKpr
              ? "Cicilan Rp 42 Juta/bln"
              : "Atrium terang & kolam renang pribadi",
            badgeText: isKpr ? "SHM" : "Rp 8,9 M",
            specPairs: [
              { label: "LT", value: "320 m²" },
              { label: "LB", value: "410 m²" },
              { label: "KT", value: "4" },
              { label: "KM", value: "4" },
            ],
            listItems: [
              "7 Menit ke Tol JORR",
              "9 Menit ke MRT Cipete",
              "5 Menit ke Kemang Village",
            ],
            blockType: isCta ? "agent-end-card" : "headline-stack",
            textZone: "lower",
            fitMode: isKpr ? "frosted-contain" : undefined,
            provenance: "intake",
          };

          const avgByScale = {} as Record<GraphicTextScale, number>;
          const maxByScale = {} as Record<GraphicTextScale, number>;

          for (const textScale of GRAPHIC_TEXT_SCALES) {
            const ctx = createRecordingContext2D(fmt.width, fmt.height);
            renderCarouselSlideFrame(ctx, {
              width: fmt.width,
              height: fmt.height,
              slide,
              slideIndex: isCta ? 7 : layoutIdx,
              totalSlides: 8,
              locale: "id-ID",
              brandKit: SAMPLE_BRAND_KIT,
              lookId: "luxury-editorial",
              themePack: "editorial-ivory",
              textScale,
              showBrandFooterBar: true,
              propertySpec: SAMPLE_SPEC,
              mediaSource: { width: 1920, height: 1080 },
              secondaryMediaSources:
                slideLayout === "polaroid-amenity-grid" ? secondaryPhotos : undefined,
              isFloorplan: isKpr,
              agentPhotoImage: isCta ? { width: 900, height: 1200 } : undefined,
            });

            expect(ctx.textCalls.length).toBeGreaterThan(0);
            let sum = 0;
            let maxFont = 0;
            for (const call of ctx.textCalls) {
              expect(
                call.fontSize,
                `${fmt.label}/${slideLayout}/${textScale}: "${call.text}" < 26px`,
              ).toBeGreaterThanOrEqual(26);
              expect(
                parseFontSize(call.font),
                `${fmt.label}/${slideLayout}/${textScale}: parsed font < 26px`,
              ).toBeGreaterThanOrEqual(26);
              expect(call.box.left).toBeGreaterThanOrEqual(-1);
              expect(call.box.right).toBeLessThanOrEqual(fmt.width + 1);
              expect(call.box.top).toBeGreaterThanOrEqual(-1);
              expect(call.box.bottom).toBeLessThanOrEqual(fmt.height + 1);
              sum += call.fontSize;
              if (call.fontSize > maxFont) maxFont = call.fontSize;
            }

            avgByScale[textScale] = sum / ctx.textCalls.length;
            maxByScale[textScale] = maxFont;

            if (textScale === "standard") {
              expect(
                maxFont,
                `${fmt.label}/${slideLayout}/standard headline maxFont=${maxFont} < 60px`,
              ).toBeGreaterThanOrEqual(60);

              if (slideLayout === "hero-editorial-band" || slideLayout === "blueprint-kpr-sheet") {
                const priceCalls = ctx.textCalls.filter((c) => c.text.includes("Rp 8,9"));
                expect(priceCalls.length).toBeGreaterThan(0);
                for (const pc of priceCalls) {
                  expect(
                    pc.fontSize,
                    `${fmt.label}/${slideLayout}/standard price "${pc.text}" font=${pc.fontSize} < 40px`,
                  ).toBeGreaterThanOrEqual(40);
                }
              }
            }
          }

          expect(
            avgByScale.compact,
            `${fmt.label}/${slideLayout}: compact avg (${avgByScale.compact}) > standard (${avgByScale.standard})`,
          ).toBeLessThanOrEqual(avgByScale.standard);
          expect(
            avgByScale.standard,
            `${fmt.label}/${slideLayout}: standard avg (${avgByScale.standard}) > bold (${avgByScale.bold})`,
          ).toBeLessThanOrEqual(avgByScale.bold);
          expect(
            avgByScale.compact,
            `${fmt.label}/${slideLayout}: compact avg (${avgByScale.compact}) not < bold (${avgByScale.bold})`,
          ).toBeLessThan(avgByScale.bold);
          expect(maxByScale.compact).toBeLessThanOrEqual(maxByScale.standard);
          expect(maxByScale.standard).toBeLessThanOrEqual(maxByScale.bold);
        }
      }
    });
  });

  describe("Single Flyer / One-Sheet Poster rendering (renderFlyerPosterFrame)", () => {
    const sampleSecondaryPhotos = [
      { source: { width: 1600, height: 1200 }, label: "Living", dominantHex: "#D8C6B2" },
      { source: { width: 1600, height: 1200 }, label: "Pool", dominantHex: "#22D3EE" },
      { source: { width: 1600, height: 1200 }, label: "Kitchen", dominantHex: "#EAE1D2" },
      { source: { width: 1600, height: 1200 }, label: "Master", dominantHex: "#C8B8A4" },
    ];

    const baseFlyer: FlyerConfig = {
      enabled: true,
      layoutId: "arch-edge-pills",
      format: "4:5",
      campaignTag: "hot-promo",
      themePack: "editorial-ivory",
      kickerText: "Ubud, Bali",
      headlineText: "Villa Lumina — Ubud Green Ridge",
      subheadlineText: "Infinity Pool 14m dengan pemandangan lembah hijau",
      priceText: "Rp 6,8 M",
      installmentText: "Cicilan mulai Rp 42 Juta/bln",
      badgeText: "Free Biaya AJB & SHM",
      ctaText: "Jadwalkan Survei",
      specPairs: [
        { label: "LT", value: "420 m²" },
        { label: "LB", value: "310 m²" },
        { label: "KT/KM", value: "4 / 4" },
        { label: "Legalitas", value: "SHM" },
      ],
      featureItems: [
        "Infinity Pool 14m view lembah",
        "Ruang keluarga double-height jati",
        "Dapur pulau marmer & smart home",
        "Keamanan cluster 24 jam",
      ],
      pinCallouts: [
        { label: "Sentra Ubud", timeOrDistance: "7 Menit" },
        { label: "Campuhan Ridge", timeOrDistance: "12 Menit" },
        { label: "Monkey Forest", timeOrDistance: "10 Menit" },
        { label: "Bandara Bali", timeOrDistance: "34 km" },
      ],
      showBrandFooter: true,
      showWhatsappQr: false,
      provenance: "intake",
    };

    it("renders all 9 FLYER_LAYOUT_IDS across 4:5, 1:1, and 9:16 with >= 26px typography and zero slide counters or Swipe hints", () => {
      expect(FLYER_LAYOUT_IDS).toHaveLength(9);
      const formats: FlyerFormatPreset[] = ["4:5", "1:1", "9:16"];
      const themePacks = CarouselThemePackSchema.options;

      for (const format of formats) {
        const dims = FLYER_FORMAT_DIMENSIONS[format];

        for (let idx = 0; idx < FLYER_LAYOUT_IDS.length; idx += 1) {
          const layoutId = FLYER_LAYOUT_IDS[idx];
          const themePack = themePacks[idx % themePacks.length];
          const locale = idx % 2 === 0 ? "id-ID" : "en-US";
          const ctx = createRecordingContext2D(dims.width, dims.height);

          const res = renderFlyerPosterFrame(ctx, {
            flyer: {
              ...baseFlyer,
              layoutId,
              format,
              themePack,
            },
            locale,
            brandKit: createDefaultBrandKit({
              ...SAMPLE_BRAND_KIT,
              showWhatsappQr: false,
            }),
            lookId: idx % 3 === 0 ? "luxury-editorial" : idx % 3 === 1 ? "clean-modern" : "flash-promo",
            propertySpec: SAMPLE_SPEC,
            colorGrade: idx === 0 ? "golden-hour" : "original",
            mediaSource: { width: 1920, height: 1080 },
            secondaryMediaSources: sampleSecondaryPhotos,
          });

          expect(res.layoutId).toBe(layoutId);
          expect(res.width).toBe(dims.width);
          expect(res.height).toBe(dims.height);
          expect(res.mediaDrawRect).not.toBeNull();
          expect(res.qrUrl).toBeUndefined();

          expect(ctx.textCalls.length).toBeGreaterThan(0);
          for (const call of ctx.textCalls) {
            expect(
              call.fontSize,
              `${format}/${layoutId}: "${call.text}" font="${call.font}" below 26px floor`,
            ).toBeGreaterThanOrEqual(26);
            expect(
              parseFontSize(call.font),
              `${format}/${layoutId}: parsed fontSize below 26px`,
            ).toBeGreaterThanOrEqual(26);
            expect(
              call.box.left,
              `${format}/${layoutId}: "${call.text}" left=${call.box.left}`,
            ).toBeGreaterThanOrEqual(-1);
            expect(
              call.box.right,
              `${format}/${layoutId}: "${call.text}" right=${call.box.right}`,
            ).toBeLessThanOrEqual(dims.width + 1);
            expect(
              call.box.top,
              `${format}/${layoutId}: "${call.text}" top=${call.box.top}`,
            ).toBeGreaterThanOrEqual(-1);
            expect(
              call.box.bottom,
              `${format}/${layoutId}: "${call.text}" bottom=${call.box.bottom}`,
            ).toBeLessThanOrEqual(dims.height + 1);

            // Standalone One-Sheet poster: ZERO slide counters and ZERO Swipe/Geser hints
            expect(call.text).not.toMatch(/\b1\s*\/\s*\d/);
            expect(call.text.toLowerCase()).not.toContain("swipe");
            expect(call.text.toLowerCase()).not.toContain("geser");
          }

          if (layoutId === "sky-pedestal-cards") {
            expect(ctx.ops.filter((op) => op.type === "drawImage").length).toBeGreaterThanOrEqual(5);
          }
          if (layoutId === "triptych-stat-bar") {
            expect(ctx.ops.filter((op) => op.type === "drawImage").length).toBeGreaterThanOrEqual(3);
          }
          if (idx === 0) {
            const drawOps = ctx.ops.filter((op) => op.type === "drawImage");
            expect(drawOps.length).toBeGreaterThan(0);
            if (drawOps[0].type === "drawImage") {
              expect(drawOps[0].filter).toBe(COLOR_GRADE_CONFIGS["golden-hour"].cssFilter);
            }
            expect(ctx.filter).toBe("none");
          }
        }
      }
    });

    it("applies custom color overrides, frosted-contain fitMode, and optional WhatsApp QR cleanly", () => {
      const ctx = createRecordingContext2D(1080, 1350);
      const res = renderFlyerPosterFrame(ctx, {
        flyer: {
          ...baseFlyer,
          layoutId: "minimal-corner-overlap",
          format: "4:5",
          customPaperColor: "#18181B",
          customBlockColor: "#11423B",
          customAccentColor: "#5FA827",
          fitMode: "frosted-contain",
          showWhatsappQr: true,
        },
        locale: "id-ID",
        brandKit: createDefaultBrandKit({
          ...SAMPLE_BRAND_KIT,
          showWhatsappQr: false,
        }),
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
        mediaSource: { width: 1600, height: 1200 },
      });

      expect(res.qrUrl).toContain("https://wa.me/6281234567890");
      expect(ctx.ops.some((op) => op.type === "fillRect" && op.fillStyle === "#18181B")).toBe(true);
      expect(ctx.ops.some((op) => op.type === "fillPath" && op.fillStyle === "#11423B")).toBe(true);
      expect(
        ctx.ops.some((op) => op.type === "fillRect" && op.fillStyle === "#5FA827") ||
          ctx.textCalls.some((c) => c.fillStyle === "#5FA827"),
      ).toBe(true);
      // Contrast-adaptive light ink on dark custom paper
      expect(ctx.textCalls.some((c) => c.fillStyle === "#FAF8F4")).toBe(true);
      // frosted-contain draws blurred cover backdrop + uncropped sharp foreground
      const drawOps = ctx.ops.filter((op) => op.type === "drawImage");
      expect(drawOps).toHaveLength(2);
      if (drawOps[0].type === "drawImage") {
        expect(drawOps[0].filter).toContain("blur(");
      }
      for (const call of ctx.textCalls) {
        expect(call.fontSize).toBeGreaterThanOrEqual(26);
        expect(call.text).not.toMatch(/\b1\s*\/\s*\d/);
        expect(call.text.toLowerCase()).not.toContain("swipe");
      }
    });

    it("renders arch-edge-pills with 1 specPair + 1 featureItem across all formats without undefined labels", () => {
      const minimalSpec = createDefaultPropertySpec({
        title: "Villa Teduh Ubud",
        location: "Ubud, Bali",
        priceDisplay: "Rp 4,2 M",
      });
      const minimalFlyer: FlyerConfig = {
        ...baseFlyer,
        layoutId: "arch-edge-pills",
        specPairs: [{ label: "LT", value: "120m²" }],
        featureItems: ["Kolam Renang"],
      };

      for (const format of ["1:1", "4:5", "9:16"] as FlyerFormatPreset[]) {
        const dims = FLYER_FORMAT_DIMENSIONS[format];
        const ctx = createRecordingContext2D(dims.width, dims.height);
        expect(() =>
          renderFlyerPosterFrame(ctx, {
            width: dims.width,
            height: dims.height,
            flyer: { ...minimalFlyer, format },
            locale: "id-ID",
            brandKit: SAMPLE_BRAND_KIT,
            lookId: "luxury-editorial",
            propertySpec: minimalSpec,
            mediaSource: { width: 1200, height: 1500 },
          }),
        ).not.toThrow();

        expect(ctx.textCalls.length).toBeGreaterThan(0);
        for (const call of ctx.textCalls) {
          expect(typeof call.text).toBe("string");
          expect(call.text.trim().length).toBeGreaterThan(0);
          expect(call.text).not.toContain("undefined");
          expect(call.fontSize).toBeGreaterThanOrEqual(26);
        }
      }
    });

    it("skips blank checkmark rows in vertical-ribbon-footer and glass-feature-sidebar when specs + features < 4", () => {
      for (const layoutId of ["vertical-ribbon-footer", "glass-feature-sidebar"] as const) {
        const ctx = createRecordingContext2D(1080, 1350);
        renderFlyerPosterFrame(ctx, {
          width: 1080,
          height: 1350,
          flyer: {
            ...baseFlyer,
            layoutId,
            format: "4:5",
            specPairs: [{ label: "LT", value: "120m²" }],
            featureItems: ["Smart Lock"],
          },
          locale: "id-ID",
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "clean-modern",
          propertySpec: createDefaultPropertySpec({
            title: "Maison Atelier",
            location: "Kemang",
            priceDisplay: "Rp 5,1 M",
          }),
        });
        expect(ctx.textCalls.some((c) => c.text.trim().length === 0)).toBe(false);
        expect(ctx.textCalls.some((c) => c.text.includes("Smart Lock"))).toBe(true);
      }
    });

    it("enforces GraphicTextScale floor (>=26px), strict monotonic scaling, upgraded hierarchy, and zero carousel markers across all 9 flyer layouts x 3 formats x 3 scales", () => {
      const formats: FlyerFormatPreset[] = ["4:5", "1:1", "9:16"];
      const conciseFlyer: FlyerConfig = {
        ...baseFlyer,
        headlineText: "Villa Lumina Ubud",
        subheadlineText: "Infinity pool & lembah hijau",
        priceText: "Rp 6,8 M",
      };

      for (const format of formats) {
        const dims = FLYER_FORMAT_DIMENSIONS[format];

        for (const layoutId of FLYER_LAYOUT_IDS) {
          const avgByScale = {} as Record<GraphicTextScale, number>;
          const maxByScale = {} as Record<GraphicTextScale, number>;

          for (const textScale of GRAPHIC_TEXT_SCALES) {
            const ctx = createRecordingContext2D(dims.width, dims.height);
            renderFlyerPosterFrame(ctx, {
              width: dims.width,
              height: dims.height,
              flyer: {
                ...conciseFlyer,
                layoutId,
                format,
                textScale,
              },
              locale: "id-ID",
              brandKit: SAMPLE_BRAND_KIT,
              lookId: "luxury-editorial",
              propertySpec: SAMPLE_SPEC,
              mediaSource: { width: 1920, height: 1080 },
              secondaryMediaSources: sampleSecondaryPhotos,
            });

            expect(ctx.textCalls.length).toBeGreaterThan(0);
            let sum = 0;
            let maxFont = 0;

            for (const call of ctx.textCalls) {
              expect(
                call.fontSize,
                `${format}/${layoutId}/${textScale}: "${call.text}" < 26px`,
              ).toBeGreaterThanOrEqual(26);
              expect(
                parseFontSize(call.font),
                `${format}/${layoutId}/${textScale}: parsed font < 26px`,
              ).toBeGreaterThanOrEqual(26);
              expect(call.box.left).toBeGreaterThanOrEqual(-1);
              expect(call.box.right).toBeLessThanOrEqual(dims.width + 1);
              expect(call.box.top).toBeGreaterThanOrEqual(-1);
              expect(call.box.bottom).toBeLessThanOrEqual(dims.height + 1);
              expect(call.text).not.toMatch(/\b1\s*\/\s*\d/);
              expect(call.text.toLowerCase()).not.toContain("swipe");
              expect(call.text.toLowerCase()).not.toContain("geser");

              sum += call.fontSize;
              if (call.fontSize > maxFont) maxFont = call.fontSize;
            }

            avgByScale[textScale] = sum / ctx.textCalls.length;
            maxByScale[textScale] = maxFont;

            if (textScale === "standard") {
              expect(
                maxFont,
                `${format}/${layoutId}/standard headline maxFont=${maxFont} should be >= 60px`,
              ).toBeGreaterThanOrEqual(60);
            }
          }

          expect(
            avgByScale.compact,
            `${format}/${layoutId}: compact avg (${avgByScale.compact}) not < standard (${avgByScale.standard})`,
          ).toBeLessThan(avgByScale.standard);
          expect(
            avgByScale.standard,
            `${format}/${layoutId}: standard avg (${avgByScale.standard}) not < bold (${avgByScale.bold})`,
          ).toBeLessThan(avgByScale.bold);
          expect(maxByScale.compact).toBeLessThanOrEqual(maxByScale.standard);
          expect(maxByScale.standard).toBeLessThanOrEqual(maxByScale.bold);
        }
      }

      // flyer.textScale takes precedence over input.textScale; input.textScale applies when omitted
      const ctxFromFlyer = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxFromFlyer, {
        flyer: { ...conciseFlyer, layoutId: "weekend-icon-trio", format: "4:5", textScale: "bold" },
        textScale: "compact",
        locale: "id-ID",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "flash-promo",
        propertySpec: SAMPLE_SPEC,
        mediaSource: { width: 1920, height: 1080 },
      });
      const ctxFromInput = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxFromInput, {
        flyer: { ...conciseFlyer, layoutId: "weekend-icon-trio", format: "4:5" },
        textScale: "compact",
        locale: "id-ID",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "flash-promo",
        propertySpec: SAMPLE_SPEC,
        mediaSource: { width: 1920, height: 1080 },
      });
      const maxFlyer = Math.max(...ctxFromFlyer.textCalls.map((c) => c.fontSize));
      const maxInput = Math.max(...ctxFromInput.textCalls.map((c) => c.fontSize));
      expect(maxFlyer).toBeGreaterThan(maxInput);
    });

    it("prevents mid-word wrapping on arch-edge-pills (e.g. Beds/Baths 4 / 4) at textScale 'bold' and shrinks fitTextLines before hard-breaking", () => {
      const enSpec = createDefaultPropertySpec({
        title: "Oakridge Modern Residence",
        location: "Austin, TX",
        priceDisplay: "$695,000",
        installmentDisplay: "$2,650/mo est.",
        areaSqft: 3340,
        bedrooms: 4,
        bathrooms: 4,
        carports: 2,
        certificate: "Freehold",
      });
      const enArchFlyer: FlyerConfig = {
        ...baseFlyer,
        layoutId: "arch-edge-pills",
        textScale: "bold",
        kickerText: "Austin, TX",
        headlineText: "Oakridge Modern Residence",
        subheadlineText: "Sunlit courtyard living with heated pool",
        priceText: "$695,000",
        installmentText: "$2,650/mo est.",
        badgeText: "Freehold Title",
        ctaText: "Book Private Tour",
        specPairs: [
          { label: "Area", value: "3,340 sqft" },
          { label: "Beds/Baths", value: "4 / 4" },
          { label: "Title", value: "Freehold" },
          { label: "Garage", value: "2 Cars" },
        ],
        featureItems: ["Beds/Baths 4 / 4", "Heated Pool"],
      };

      for (const format of ["4:5", "1:1", "9:16"] as FlyerFormatPreset[]) {
        const dims = FLYER_FORMAT_DIMENSIONS[format];
        const ctx = createRecordingContext2D(dims.width, dims.height);
        renderFlyerPosterFrame(ctx, {
          width: dims.width,
          height: dims.height,
          flyer: { ...enArchFlyer, format },
          locale: "en-US",
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "luxury-editorial",
          propertySpec: enSpec,
          mediaSource: { width: 1920, height: 1080 },
        });

        const renderedTexts = ctx.textCalls.map((c) => c.text);
        expect(renderedTexts.some((t) => t.includes("Beds/Bath") && !t.includes("Beds/Baths"))).toBe(false);
        expect(renderedTexts.some((t) => /^s\s+4/.test(t))).toBe(false);
        expect(renderedTexts.filter((t) => t === "Beds/Baths").length).toBeGreaterThanOrEqual(2);
        expect(renderedTexts.filter((t) => t === "4 / 4").length).toBeGreaterThanOrEqual(2);
        expect(ctx.textCalls.every((c) => c.fontSize >= 26)).toBe(true);
      }

      // Direct fitTextLines guard: shrink fontSize toward minFontSize rather than splitting "Beds/Baths"
      const ctxFit = createRecordingContext2D(1080, 1350);
      const shrunk = fitTextLines(ctxFit, "Beds/Baths 4 / 4", {
        maxWidth: 202,
        maxLines: 2,
        maxFontSize: 37,
        minFontSize: 26,
        fontWeight: 700,
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        lineHeightRatio: 1.1,
      });
      expect(shrunk.lines).toEqual(["Beds/Baths", "4 / 4"]);
      expect(shrunk.fontSize).toBeLessThan(37);
      expect(shrunk.fontSize).toBeGreaterThanOrEqual(26);

      // Even when minFontSize cannot keep the full slash-token on one line, break cleanly after '/'
      const narrowSlash = fitTextLines(ctxFit, "Beds/Baths 4 / 4", {
        maxWidth: 132,
        maxLines: 3,
        maxFontSize: 32,
        minFontSize: 26,
        fontWeight: 700,
        fontFamily: '"Plus Jakarta Sans", sans-serif',
        lineHeightRatio: 1.1,
      });
      expect(narrowSlash.lines[0]).toBe("Beds/");
      expect(narrowSlash.lines.join(" ")).not.toContain("Beds/Bath ");
      expect(narrowSlash.fontSize).toBeGreaterThanOrEqual(26);
    });

    it("renders payment-milestone-pillars right chamber with Freehold under TITLE, dynamic fallback spec.label when certificate absent, and generous center chamber padding", () => {
      const enDemoSpec = createDefaultPropertySpec({
        title: "Oakridge Modern Residence",
        location: "Austin, TX",
        priceDisplay: "$695,000",
        installmentDisplay: "$2,650/mo est.",
        areaSqft: 3340,
        bedrooms: 4,
        bathrooms: 4,
        carports: 2,
        certificate: "Freehold",
      });

      const assertRightChamber = (
        ctx: RecordingContext2D,
        expectedTop: string,
        expectedVal: string,
      ) => {
        const rightChamberLeft = 40 + (1000 / 3) * 2;
        const rightTexts = ctx.textCalls
          .filter((c) => c.worldX >= rightChamberLeft && c.worldY >= 120 && c.worldY <= 480)
          .sort((a, b) => a.worldY - b.worldY);
        const topCall = rightTexts.find((c) => c.text === expectedTop);
        const valCall = rightTexts.find((c) => c.text === expectedVal);
        expect(topCall, `Expected right chamber label "${expectedTop}"`).toBeDefined();
        expect(valCall, `Expected right chamber value "${expectedVal}"`).toBeDefined();
        expect(valCall!.worldY).toBeGreaterThan(topCall!.worldY);
      };

      // Case A: 4 EN demo specs where specs[3] is Garage: "2 Cars" and Title is at specs[2]
      const ctxWithTitleSpec = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxWithTitleSpec, {
        width: 1080,
        height: 1350,
        flyer: {
          ...baseFlyer,
          layoutId: "payment-milestone-pillars",
          format: "4:5",
          headlineText: "Oakridge Modern Residence",
          priceText: "$695,000",
          installmentText: "$2,650/mo est.",
          badgeText: "Zero Closing Credit",
          specPairs: [
            { label: "Area", value: "3,340 sqft" },
            { label: "Beds/Baths", value: "4 / 4" },
            { label: "Title", value: "Freehold" },
            { label: "Garage", value: "2 Cars" },
          ],
        },
        locale: "en-US",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: enDemoSpec,
      });
      assertRightChamber(ctxWithTitleSpec, "TITLE", "Freehold");
      expect(ctxWithTitleSpec.textCalls.some((c) => c.text === "2 Cars")).toBe(false);

      // Case B: EN specs omit Title pair, but propertySpec.certificate provides "Freehold"
      const ctxFromCert = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxFromCert, {
        width: 1080,
        height: 1350,
        flyer: {
          ...baseFlyer,
          layoutId: "payment-milestone-pillars",
          format: "4:5",
          headlineText: "Oakridge Modern Residence",
          priceText: "$695,000",
          installmentText: "$2,650/mo est.",
          badgeText: "Zero Closing Credit",
          specPairs: [
            { label: "Area", value: "3,340 sqft" },
            { label: "Beds/Baths", value: "4 / 4" },
            { label: "Garage", value: "2 Cars" },
          ],
        },
        locale: "en-US",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: enDemoSpec,
      });
      assertRightChamber(ctxFromCert, "TITLE", "Freehold");
      expect(ctxFromCert.textCalls.some((c) => c.text === "2 Cars")).toBe(false);

      // Case C: certificate absent & no Title specPair -> dynamic fallback spec.label ("GARAGE" -> "2 Cars")
      const specNoCert = createDefaultPropertySpec({
        ...enDemoSpec,
        certificate: "",
      });
      const ctxFallbackGarage = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxFallbackGarage, {
        width: 1080,
        height: 1350,
        flyer: {
          ...baseFlyer,
          layoutId: "payment-milestone-pillars",
          format: "4:5",
          headlineText: "Oakridge Modern Residence",
          priceText: "$695,000",
          installmentText: "$2,650/mo est.",
          badgeText: "Zero Closing Credit",
          specPairs: [
            { label: "Area", value: "3,340 sqft" },
            { label: "Beds/Baths", value: "4 / 4" },
            { label: "Garage", value: "2 Cars" },
          ],
        },
        locale: "en-US",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: specNoCert,
      });
      assertRightChamber(ctxFallbackGarage, "GARAGE", "2 Cars");
      expect(ctxFallbackGarage.textCalls.some((c) => c.text === "TITLE")).toBe(false);

      // Case D: Single fallback spec without certificate -> "AREA" -> "3,340 sqft"
      const ctxFallbackArea = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxFallbackArea, {
        width: 1080,
        height: 1350,
        flyer: {
          ...baseFlyer,
          layoutId: "payment-milestone-pillars",
          format: "4:5",
          headlineText: "Oakridge Modern Residence",
          priceText: "$695,000",
          installmentText: "$2,650/mo est.",
          badgeText: "Zero Closing Credit",
          specPairs: [{ label: "Area", value: "3,340 sqft" }],
        },
        locale: "en-US",
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "clean-modern",
        propertySpec: specNoCert,
      });
      assertRightChamber(ctxFallbackArea, "AREA", "3,340 sqft");
      expect(ctxFallbackArea.textCalls.some((c) => c.text === "TITLE")).toBe(false);

      // Case E: Center dark chamber extra inner horizontal padding across compact, standard, and bold
      const chamberW = (1080 - 80) / 3;
      const centerLeft = 40 + chamberW;
      const centerRight = centerLeft + chamberW;
      for (const textScale of GRAPHIC_TEXT_SCALES) {
        const ctxPad = createRecordingContext2D(1080, 1350);
        renderFlyerPosterFrame(ctxPad, {
          width: 1080,
          height: 1350,
          flyer: {
            ...baseFlyer,
            layoutId: "payment-milestone-pillars",
            format: "4:5",
            textScale,
            headlineText: "Oakridge Modern Residence",
            priceText: "$695,000",
            installmentText: "$2,650/mo est.",
            specPairs: [
              { label: "Area", value: "3,340 sqft" },
              { label: "Beds/Baths", value: "4 / 4" },
              { label: "Title", value: "Freehold" },
              { label: "Garage", value: "2 Cars" },
            ],
          },
          locale: "en-US",
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "clean-modern",
          propertySpec: enDemoSpec,
        });
        const monthlyVal = ctxPad.textCalls.find((c) => c.text === "$2,650/mo est.");
        expect(monthlyVal, `Missing center monthly value at ${textScale}`).toBeDefined();
        expect(monthlyVal!.fontSize).toBeGreaterThanOrEqual(26);
        expect(monthlyVal!.box.left).toBeGreaterThanOrEqual(centerLeft + 23.5);
        expect(monthlyVal!.box.right).toBeLessThanOrEqual(centerRight - 23.5);
        expect(monthlyVal!.maxWidth).toBeLessThanOrEqual(chamberW - 47);
      }
    });
  });

  describe("Audit regression guards — QR prefill, isDrawableMediaSource, fitTextLines, 16:9 clearance, safe-zone scaling, CTA QR toggle", () => {
    it("truncates long emoji-heavy WhatsApp QR prefill to <= 160 code points without throwing", () => {
      const longEmoji = "🏠 ".repeat(300);
      const url = buildWhatsappUrl("+62 812-3456-7890", longEmoji);
      const queryIdx = url.indexOf("?text=");
      expect(queryIdx).toBeGreaterThan(0);
      const decoded = decodeURIComponent(url.slice(queryIdx + 6));
      expect(Array.from(decoded).length).toBeLessThanOrEqual(160);

      const matrix = generateWhatsappQrMatrix("+62 812-3456-7890", longEmoji);
      expect(matrix.size).toBeGreaterThanOrEqual(21);
      expect(matrix.modules).toHaveLength(matrix.size);
      expect(matrix.url.startsWith("https://wa.me/6281234567890")).toBe(true);

      // Even 2,000 astral emojis never crashes generateWhatsappQrMatrix
      const extremeMatrix = generateWhatsappQrMatrix("081234567890", "🏡".repeat(2000));
      expect(extremeMatrix.size).toBeGreaterThanOrEqual(21);
    });

    it("validates drawable vs broken/unready media sources via isDrawableMediaSource", () => {
      expect(isDrawableMediaSource(null)).toBe(false);
      expect(isDrawableMediaSource(undefined)).toBe(false);
      // Synthetic Node/Vitest test mocks remain drawable
      expect(isDrawableMediaSource({ width: 1920, height: 1080 })).toBe(true);
      expect(isDrawableMediaSource({})).toBe(true);
      expect(isDrawableMediaSource({ naturalWidth: 1080, naturalHeight: 1920 })).toBe(true);
      // Broken / incomplete images
      expect(
        isDrawableMediaSource({
          complete: true,
          naturalWidth: 0,
          naturalHeight: 0,
        } as unknown as { width: number }),
      ).toBe(false);
      expect(
        isDrawableMediaSource({
          complete: false,
          naturalWidth: 100,
          naturalHeight: 100,
        } as unknown as { width: number }),
      ).toBe(false);
      expect(isDrawableMediaSource({ naturalWidth: 0, naturalHeight: 200 })).toBe(false);
      // Unready / empty videos
      expect(isDrawableMediaSource({ readyState: 0 } as unknown as { width: number })).toBe(false);
      expect(isDrawableMediaSource({ readyState: 1 } as unknown as { width: number })).toBe(false);
      expect(
        isDrawableMediaSource({
          readyState: 2,
          videoWidth: 0,
          videoHeight: 0,
        } as unknown as { width: number }),
      ).toBe(false);
      // Ready detached video (HTML width/height attributes 0, videoWidth/videoHeight > 0)
      expect(
        isDrawableMediaSource({
          readyState: 2,
          videoWidth: 1080,
          videoHeight: 1920,
          width: 0,
          height: 0,
        } as unknown as { width: number }),
      ).toBe(true);

      // renderStudioPreviewFrame skips drawImage on broken image and renders placeholder instead
      const ctx = createRecordingContext2D(1080, 1920);
      renderStudioPreviewFrame(ctx, {
        currentMs: 0,
        brandKit: SAMPLE_BRAND_KIT,
        lookId: "luxury-editorial",
        captionSize: "off",
        mediaSource: {
          complete: true,
          naturalWidth: 0,
          naturalHeight: 0,
        } as unknown as { width: number },
        placeholderTitle: "Villa Harmoni",
      });
      expect(ctx.ops.filter((op) => op.type === "drawImage")).toHaveLength(0);
    });

    it("tries minFontSize in fitTextLines even when maxFontSize - minFontSize is odd", () => {
      const ctx = createRecordingContext2D(1080, 1920);
      const layout = fitTextLines(
        ctx,
        "Ultra Spacious Contemporary Architectural Sanctuary With Private Courtyard",
        {
          maxWidth: 260,
          maxLines: 1,
          maxFontSize: 41,
          minFontSize: 26, // 41 - 26 = 15 (odd)
          fontWeight: 700,
          fontFamily: '"Plus Jakarta Sans", sans-serif',
        },
      );
      expect(layout.fontSize).toBe(26);
    });

    it("keeps 16:9 textZone='lower' blocks clear of 2-line captions for small, medium, and large presets", () => {
      const lowerScene: Scene = {
        id: "scene_lower_16x9",
        index: 0,
        beatRole: "hero-space",
        spokenText: "Hunian arsitektur tropis modern dengan taman luas dan pencahayaan alami.",
        normalizedSpokenText:
          "Hunian arsitektur tropis modern dengan taman luas dan pencahayaan alami.",
        blockType: "headline-stack",
        headlineText: "Villa Tropis Modern",
        subheadlineText: "4 Kamar Tidur · Kolam Pribadi",
        textZone: "lower",
        entranceMotion: "fade-rise",
        provenance: "ai-director",
        durationMs: 4000,
      };
      const twoLineCue: CaptionCue = {
        id: "cue_16x9",
        sceneId: lowerScene.id,
        text: "Hunian arsitektur tropis modern dengan taman luas, kolam renang pribadi, dan pencahayaan alami sepanjang hari di kawasan hijau eksklusif.",
        startMs: 0,
        endMs: 4000,
        timingMode: "measured",
      };

      for (const preset of ["small", "medium", "large"] as const) {
        const ctx = createRecordingContext2D(1920, 1080);
        const result = renderOverlayFrame(ctx, {
          width: 1920,
          height: 1080,
          currentMs: 1200,
          scene: lowerScene,
          sceneStartMs: 0,
          sceneDurationMs: 4000,
          entranceProgress: 1,
          brandKit: SAMPLE_BRAND_KIT,
          lookId: "clean-modern",
          propertySpec: SAMPLE_SPEC,
          activeCaptionCue: twoLineCue,
          captionSize: preset,
          captionStyle: "sentence",
        });

        expect(result.blockResult).not.toBeNull();
        expect(result.captionResult).not.toBeNull();
        expect(result.blockResult!.cardBox.bottom).toBeLessThanOrEqual(
          result.captionResult!.box.top,
        );
      }
    });

    it("scales safe-zone HUD guides cleanly inside 4:5 and 16:9 canvases with >= 26px badge typography", () => {
      for (const [w, h] of [
        [1080, 1350],
        [1920, 1080],
      ] as const) {
        const ctx = createRecordingContext2D(w, h);
        const guides = renderSafeZoneHud(ctx, "instagram-reels", w, h);
        expect(guides).toHaveLength(4);
        for (const g of guides) {
          expect(g.x).toBeGreaterThanOrEqual(0);
          expect(g.y).toBeGreaterThanOrEqual(0);
          expect(g.x + g.width).toBeLessThanOrEqual(w);
          expect(g.y + g.height).toBeLessThanOrEqual(h);
        }
        const rightRail = guides.find((g) => g.kind === "right-actions")!;
        expect(rightRail.x + rightRail.width).toBe(w);
        expect(ctx.textCalls.every((c) => c.fontSize >= 26)).toBe(true);
      }
    });

    it("omits WhatsApp QR on carousel advisor-split-cta when brandKit.showWhatsappQr is false", () => {
      const ctx = createRecordingContext2D(1080, 1350);
      const slide: CarouselSlide = {
        id: "cta_no_qr",
        index: 5,
        role: "cta-card",
        blockType: "agent-end-card",
        textZone: "center",
        slideLayout: "advisor-split-cta",
        headlineText: "Book Your Private Tour",
        subheadlineText: "Direct developer pricing available",
        provenance: "ai-director",
      };
      const res = renderCarouselSlideFrame(ctx, {
        width: 1080,
        height: 1350,
        slide,
        slideIndex: 5,
        totalSlides: 6,
        locale: "en-US",
        brandKit: createDefaultBrandKit({
          ...SAMPLE_BRAND_KIT,
          agentWhatsapp: "+62 812-3456-7890",
          showWhatsappQr: false,
        }),
        lookId: "luxury-editorial",
        propertySpec: SAMPLE_SPEC,
      });
      expect(res.blockResult?.qrUrl).toBeUndefined();
    });
  });

  describe("Zero-ellipsis, zero-squish, HUD clearance, and localized fallback regression sweep", () => {
    const boxesOverlap = (a: BoundingBox, b: BoundingBox, pad = 0): boolean =>
      a.left < b.right + pad &&
      a.right > b.left - pad &&
      a.top < b.bottom + pad &&
      a.bottom > b.top - pad;

    const createProportionalMockCtx = (width: number, height: number): RecordingContext2D => {
      const ctx = createRecordingContext2D(width, height);
      const measureRealistic = (text: string, font: string): number => {
        const size = parseFontSize(font);
        const isMono = /mono|jetbrains/i.test(font);
        const isBold = /\b(600|700|800|900|bold|semibold|extrabold)\b/i.test(font);
        if (isMono) {
          return text.length * size * (isBold ? 0.63 : 0.60);
        }
        return estimateTextWidth(text, font) * 1.07;
      };
      const origFillText = ctx.fillText.bind(ctx);
      ctx.measureText = (text: string) => {
        const fontSize = parseFontSize(ctx.font);
        return {
          width: measureRealistic(text, ctx.font),
          actualBoundingBoxAscent: fontSize * 0.8,
          actualBoundingBoxDescent: fontSize * 0.2,
        };
      };
      ctx.fillText = (text: string, x: number, y: number, maxWidth?: number) => {
        const mw = measureRealistic(text, ctx.font);
        origFillText(text, x, y, maxWidth);
        const last = ctx.textCalls[ctx.textCalls.length - 1];
        if (last) {
          last.measuredWidth = mw;
        }
      };
      return ctx;
    };

    const DEMO_BRAND_KIT = createDefaultBrandKit({
      name: "Lumina Realty Atelier",
      agencyName: "Lumina Realty Atelier",
      primaryColor: "#141821",
      accentColor: "#C88A65",
      headingFont: "Cormorant Variable",
      bodyFont: "Plus Jakarta Sans Variable",
      agentName: "Raka Mahendra",
      agentRole: "Senior Property Advisor",
      agentWhatsapp: "+62 812-3456-7890",
      showWhatsappQr: false,
      watermarkPosition: "top-left",
    });

    const DEMO_SECONDARY = [
      { source: { width: 1080, height: 1920 }, width: 1080, height: 1920, label: "POOL", dominantHex: "#22D3EE" },
      { source: { width: 1080, height: 1920 }, width: 1080, height: 1920, label: "LIVING", dominantHex: "#EAE1D2" },
      { source: { width: 1080, height: 1920 }, width: 1080, height: 1920, label: "KITCHEN", dominantHex: "#F1EFEA" },
      { source: { width: 1080, height: 1920 }, width: 1080, height: 1920, label: "BEDROOM", dominantHex: "#E3D6C3" },
    ];

    const DEMO_SPECS = {
      "id-ID": createDefaultPropertySpec({
        title: "Villa Lumina — Ubud Green Ridge",
        propertyType: "Villa",
        listingMode: "sale",
        location: "Ubud, Bali",
        priceDisplay: "Rp 6,8 M",
        installmentDisplay: "Cicilan mulai Rp 42 Juta/bln",
        landAreaSqm: 420,
        buildingAreaSqm: 310,
        bedrooms: 4,
        bathrooms: 4,
        carports: 2,
        certificate: "SHM",
        highlights: [
          "Infinity Pool 14m view lembah",
          "Ruang keluarga double-height jati",
          "Dapur pulau marmer & smart home",
          "Suite utama panorama kanopi hijau",
        ],
        facilities: ["Infinity Pool 14m", "Private Deck", "Smart Security 24/7"],
        accessPoints: [
          { label: "Sentra Ubud", minutes: 7 },
          { label: "Campuhan Ridge", minutes: 12 },
        ],
        promoText: "Free Biaya AJB & Full Furnished",
        agentName: "Raka Mahendra",
        agentPhoneWhatsapp: "+62 812-3456-7890",
      }),
      "en-US": createDefaultPropertySpec({
        title: "Villa Lumina — Ubud Green Ridge",
        propertyType: "Villa",
        listingMode: "sale",
        location: "Ubud, Bali",
        priceDisplay: "$445,000",
        installmentDisplay: "$2,650/mo est.",
        landAreaSqm: 420,
        buildingAreaSqm: 310,
        areaSqft: 3340,
        bedrooms: 4,
        bathrooms: 4,
        carports: 2,
        certificate: "Freehold",
        highlights: [
          "14m infinity pool with valley views",
          "Double-height teak & glass pavilion",
          "Sculptural marble chef kitchen",
          "Panoramic canopy master suite",
        ],
        facilities: ["14m Infinity Pool", "Sun Terrace", "24/7 Gated Access"],
        accessPoints: [
          { label: "Ubud Center", minutes: 7 },
          { label: "Campuhan Ridge", minutes: 12 },
        ],
        promoText: "Closing Legal Fee + Designer Furnishings Included",
        agentName: "Raka Mahendra",
        agentPhoneWhatsapp: "+62 812-3456-7890",
      }),
    } as const;

    const DEMO_FLYERS: Record<"id-ID" | "en-US", FlyerConfig> = {
      "id-ID": {
        enabled: true,
        layoutId: "arch-edge-pills",
        format: "4:5",
        campaignTag: "hot-promo",
        themePack: "editorial-ivory",
        kickerText: "Ubud, Bali",
        headlineText: "Villa Lumina — Ubud Green Ridge",
        subheadlineText: "Infinity Pool 14m view lembah",
        priceText: "Rp 6,8 M",
        installmentText: "Cicilan mulai Rp 42 Juta/bln",
        badgeText: "Free Biaya AJB & Full Furnished",
        ctaText: "Jadwalkan Survei",
        specPairs: [
          { label: "LT", value: "420 m²" },
          { label: "LB", value: "310 m²" },
          { label: "KT/KM", value: "4 / 4" },
          { label: "Legalitas", value: "SHM" },
        ],
        featureItems: [
          "Infinity Pool 14m view lembah",
          "Ruang keluarga double-height jati",
          "Dapur pulau marmer & smart home",
          "Suite utama panorama kanopi hijau",
        ],
        pinCallouts: [
          { label: "Sentra Ubud", timeOrDistance: "7 Menit" },
          { label: "Campuhan Ridge", timeOrDistance: "12 Menit" },
          { label: "Pusat Kota", timeOrDistance: "15 Menit" },
        ],
        showBrandFooter: true,
        showWhatsappQr: false,
        provenance: "intake",
      },
      "en-US": {
        enabled: true,
        layoutId: "arch-edge-pills",
        format: "4:5",
        campaignTag: "hot-promo",
        themePack: "editorial-ivory",
        kickerText: "Ubud, Bali",
        headlineText: "Villa Lumina — Ubud Green Ridge",
        subheadlineText: "14m infinity pool with valley views",
        priceText: "$445,000",
        installmentText: "$2,650/mo est.",
        badgeText: "Closing Legal Fee + Designer Furnishings Included",
        ctaText: "Book Private Viewing",
        specPairs: [
          { label: "Area", value: "3,340 sqft" },
          { label: "Beds/Baths", value: "4 / 4" },
          { label: "Title", value: "Freehold" },
          { label: "Garage", value: "2 Cars" },
        ],
        featureItems: [
          "14m infinity pool with valley views",
          "Double-height teak & glass pavilion",
          "Sculptural marble chef kitchen",
          "Panoramic canopy master suite",
        ],
        pinCallouts: [
          { label: "Ubud Center", timeOrDistance: "7 Mins" },
          { label: "Campuhan Ridge", timeOrDistance: "12 Mins" },
          { label: "Town Center", timeOrDistance: "15 Mins" },
        ],
        showBrandFooter: true,
        showWhatsappQr: false,
        provenance: "intake",
      },
    };

    const findQrCardBox = (ctx: RecordingContext2D): BoundingBox | null => {
      // QR badge draws a solid white square card (`#FFFFFF`, 90..260px) containing `#111827`/`#18181B` modules
      for (const op of ctx.ops) {
        if (op.type === "fillPath" && op.fillStyle.toUpperCase() === "#FFFFFF" && op.worldBox) {
          const w = op.worldBox.right - op.worldBox.left;
          const h = op.worldBox.bottom - op.worldBox.top;
          if (w >= 92 && w <= 260 && Math.abs(w - h) <= 2) {
            return op.worldBox;
          }
        }
      }
      return null;
    };

    it("shrinks single-line font size cleanly in drawFittedSingleLineText before clamping and enforces minFontSize=26", () => {
      const ctx = createProportionalMockCtx(1080, 1350);
      ctx.font = '700 40px "Plus Jakarta Sans", sans-serif';
      const shrunk = drawFittedSingleLineText(ctx, "BOOK PRIVATE VIEWING", 540, 260, {
        align: "center",
        baseline: "top",
        maxWidth: 340,
        minFontSize: 26,
        centerVerticallyInSlot: true,
        bounds: { left: 40, right: 1040, top: 200, bottom: 500, width: 1000, height: 300 },
      });
      expect(shrunk).toBeLessThan(40);
      expect(shrunk).toBeGreaterThanOrEqual(26);
      const last = ctx.textCalls[ctx.textCalls.length - 1]!;
      expect(last.fontSize).toBe(shrunk);
      expect(last.measuredWidth).toBeLessThanOrEqual(340);

      const floorFit = fitSingleLineFontSize(
        ctx,
        "EXTREMELY LONG AGENCY TITLE THAT EXCEEDS EVEN AT FLOOR",
        120,
        36,
        700,
        '"Plus Jakarta Sans", sans-serif',
        26,
      );
      expect(floorFit.fontSize).toBe(26);
    });

    it("sweeps all 9 Demo Flyer layouts (4:5, 1:1, 9:16 x id-ID & en-US x standard) with 0 ellipsis, 0 squishing (>1.12x), >=26px font, 0 OOB, and 0 QR overlap", () => {
      const formats: FlyerFormatPreset[] = ["4:5", "1:1", "9:16"];
      for (const locale of ["id-ID", "en-US"] as const) {
        for (const layoutId of FLYER_LAYOUT_IDS) {
          for (const format of formats) {
            const dims = FLYER_FORMAT_DIMENSIONS[format];
            for (const showQr of [false, true]) {
              const ctx = createProportionalMockCtx(dims.width, dims.height);
              const res = renderFlyerPosterFrame(ctx, {
                width: dims.width,
                height: dims.height,
                flyer: {
                  ...DEMO_FLYERS[locale],
                  layoutId,
                  format,
                  textScale: "standard",
                  showWhatsappQr: showQr,
                },
                locale,
                brandKit: DEMO_BRAND_KIT,
                lookId: "luxury-editorial",
                propertySpec: DEMO_SPECS[locale],
                mediaSource: { width: 1080, height: 1920 },
                secondaryMediaSources: DEMO_SECONDARY,
              });

              const qrBox = showQr ? findQrCardBox(ctx) : null;
              if (showQr) {
                expect(res.qrUrl).toContain("https://wa.me/6281234567890");
              }

              for (const call of ctx.textCalls) {
                const tag = `${layoutId}/${format}/${locale}/qr=${showQr} "${call.text}"`;
                expect(call.fontSize, `${tag} below 26px`).toBeGreaterThanOrEqual(26);
                expect(call.text.includes("...") || call.text.includes("…"), `${tag} ellipsis`).toBe(false);
                if (call.maxWidth && call.maxWidth > 0) {
                  expect(
                    call.measuredWidth / call.maxWidth,
                    `${tag} squished (${call.measuredWidth.toFixed(1)} / ${call.maxWidth.toFixed(1)})`,
                  ).toBeLessThanOrEqual(1.12);
                }
                expect(call.box.left, `${tag} left OOB`).toBeGreaterThanOrEqual(-1);
                expect(call.box.right, `${tag} right OOB`).toBeLessThanOrEqual(dims.width + 1);
                expect(call.box.top, `${tag} top OOB`).toBeGreaterThanOrEqual(-1);
                expect(call.box.bottom, `${tag} bottom OOB`).toBeLessThanOrEqual(dims.height + 1);
                if (qrBox) {
                  expect(boxesOverlap(call.box, qrBox, -1), `${tag} overlaps QR badge`).toBe(false);
                }
              }

              if (layoutId === "minimal-corner-overlap" && locale === "id-ID") {
                expect(ctx.textCalls.some((c) => /4\s*\/$/.test(c.text.trim()))).toBe(false);
                expect(ctx.textCalls.some((c) => c.text.trim() === "4")).toBe(false);
              }
            }
          }
        }
      }

      // Confirm arch-edge-pills renders intact feature text with 0 ellipsis even across compact & bold
      for (const locale of ["id-ID", "en-US"] as const) {
        for (const format of formats) {
          const dims = FLYER_FORMAT_DIMENSIONS[format];
          for (const textScale of GRAPHIC_TEXT_SCALES) {
            const ctx = createProportionalMockCtx(dims.width, dims.height);
            renderFlyerPosterFrame(ctx, {
              width: dims.width,
              height: dims.height,
              flyer: { ...DEMO_FLYERS[locale], layoutId: "arch-edge-pills", format, textScale, showWhatsappQr: true },
              locale,
              brandKit: DEMO_BRAND_KIT,
              lookId: "luxury-editorial",
              propertySpec: DEMO_SPECS[locale],
              mediaSource: { width: 1080, height: 1920 },
              secondaryMediaSources: DEMO_SECONDARY,
            });
            expect(
              ctx.textCalls.filter((c) => c.text.includes("...") || c.text.includes("…")),
              `arch-edge-pills ${locale} ${format} ${textScale} ellipsis`,
            ).toHaveLength(0);
          }
        }
      }
    });

    it("sweeps all 8 Demo Carousel layouts (4:5, 9:16 x id-ID & en-US x standard) with 0 ellipsis, 0 squishing (>1.12x), >=26px font, 0 OOB, and 0 QR overlap", () => {
      const makeDemoSlides = (locale: "id-ID" | "en-US"): Record<CarouselSlideLayout, CarouselSlide> => {
        const isId = locale === "id-ID";
        const spec = DEMO_SPECS[locale];
        return {
          "hero-editorial-band": {
            id: "d1",
            index: 0,
            role: "hook-cover",
            blockType: "hook-classic",
            textZone: "lower",
            slideLayout: "hero-editorial-band",
            kickerText: spec.location,
            headlineText: spec.title,
            badgeText: spec.priceDisplay,
            provenance: "intake",
          },
          "icon-dock-showcase": {
            id: "d2",
            index: 1,
            role: "hero-space",
            blockType: "headline-stack",
            textZone: "lower",
            slideLayout: "icon-dock-showcase",
            kickerText: isId ? "HUNIAN TROPIS" : "TROPICAL LIVING",
            headlineText: isId ? "Infinity Pool 14m Menghadap Lembah" : "14m Infinity Pool Overlooking Valley",
            provenance: "intake",
          },
          "magazine-split-header": {
            id: "d3",
            index: 2,
            role: "spec-card",
            blockType: "spec-chips",
            textZone: "center",
            slideLayout: "magazine-split-header",
            kickerText: isId ? "SPESIFIKASI UTAMA" : "KEY SPECIFICATIONS",
            headlineText: isId ? "Arsitektur Jati & Marmer" : "Teak & Marble Architecture",
            specPairs: DEMO_FLYERS[locale].specPairs,
            provenance: "intake",
          },
          "polaroid-amenity-grid": {
            id: "d4",
            index: 3,
            role: "signature-room",
            blockType: "checklist",
            textZone: "center",
            slideLayout: "polaroid-amenity-grid",
            kickerText: isId ? "RUANG SIGNATURE" : "SIGNATURE SPACES",
            headlineText: isId ? "Galeri Interior Pilihan" : "Curated Interior Gallery",
            subheadlineText: isId ? "Pencahayaan alami di setiap sudut" : "Natural daylight throughout",
            listItems: isId
              ? ["Dapur pulau marmer & smart home", "Suite utama panorama kanopi hijau", "Private Deck"]
              : ["Sculptural marble chef kitchen", "Panoramic canopy master suite", "Sun Terrace"],
            provenance: "intake",
          },
          "color-block-inset": {
            id: "d5",
            index: 4,
            role: "location-access",
            blockType: "location-pin",
            textZone: "center",
            slideLayout: "color-block-inset",
            kickerText: spec.location,
            headlineText: isId ? "Akses Strategis Ubud" : "Prime Ubud Connectivity",
            listItems: isId
              ? ["7 menit ke Sentra Ubud", "12 menit ke Campuhan Ridge"]
              : ["7 min to Ubud Center", "12 min to Campuhan Ridge"],
            provenance: "intake",
          },
          "angled-bento-card": {
            id: "d6",
            index: 4,
            role: "location-access",
            blockType: "location-pin",
            textZone: "center",
            slideLayout: "angled-bento-card",
            kickerText: spec.location,
            headlineText: isId ? "Akses Strategis Ubud" : "Prime Ubud Connectivity",
            subheadlineText: isId ? "Akses strategis ke pusat aktivitas" : "Strategic neighborhood connectivity",
            listItems: isId
              ? ["7 menit ke Sentra Ubud", "12 menit ke Campuhan Ridge"]
              : ["7 min to Ubud Center", "12 min to Campuhan Ridge"],
            provenance: "intake",
          },
          "blueprint-kpr-sheet": {
            id: "d7",
            index: 5,
            role: "floorplan-kpr",
            blockType: "price-card",
            textZone: "lower",
            slideLayout: "blueprint-kpr-sheet",
            kickerText: isId ? "HARGA & SIMULASI KPR" : "PRICE & FINANCING",
            headlineText: spec.priceDisplay,
            subheadlineText: spec.installmentDisplay,
            badgeText: spec.promoText,
            fitMode: "frosted-contain",
            provenance: "intake",
          },
          "advisor-split-cta": {
            id: "d8",
            index: 6,
            role: "cta-card",
            blockType: "agent-end-card",
            textZone: "center",
            slideLayout: "advisor-split-cta",
            headlineText: isId ? "Jadwalkan Survei Privat" : "Book Your Private Viewing",
            subheadlineText: isId ? "Konsultasi langsung bersama advisor kami" : "Direct private tour with our senior advisor",
            provenance: "intake",
          },
        };
      };

      for (const locale of ["id-ID", "en-US"] as const) {
        const slides = makeDemoSlides(locale);
        for (const layout of CAROUSEL_SLIDE_LAYOUTS) {
          for (const fmt of [
            { label: "4:5", width: 1080, height: 1350 },
            { label: "9:16", width: 1080, height: 1920 },
          ]) {
            const ctx = createProportionalMockCtx(fmt.width, fmt.height);
            const showQr = layout === "advisor-split-cta";
            renderCarouselSlideFrame(ctx, {
              width: fmt.width,
              height: fmt.height,
              slide: slides[layout],
              slideIndex: slides[layout].index,
              totalSlides: 7,
              locale,
              brandKit: {
                ...DEMO_BRAND_KIT,
                agentRole: locale === "id-ID" ? "Konsultan Properti Senior" : "Senior Property Advisor",
                showWhatsappQr: showQr,
              },
              lookId: "luxury-editorial",
              themePack: "editorial-ivory",
              textScale: "standard",
              propertySpec: DEMO_SPECS[locale],
              mediaSource: { width: 1080, height: 1920 },
              secondaryMediaSources: DEMO_SECONDARY,
              isFloorplan: layout === "blueprint-kpr-sheet",
            });

            const qrBox = showQr ? findQrCardBox(ctx) : null;
            for (const call of ctx.textCalls) {
              const tag = `${layout}/${fmt.label}/${locale} "${call.text}"`;
              expect(call.fontSize, `${tag} below 26px`).toBeGreaterThanOrEqual(26);
              expect(call.text.includes("...") || call.text.includes("…"), `${tag} ellipsis`).toBe(false);
              if (call.maxWidth && call.maxWidth > 0) {
                expect(
                  call.measuredWidth / call.maxWidth,
                  `${tag} squished (${call.measuredWidth.toFixed(1)} / ${call.maxWidth.toFixed(1)})`,
                ).toBeLessThanOrEqual(1.12);
              }
              expect(call.box.left, `${tag} left OOB`).toBeGreaterThanOrEqual(-1);
              expect(call.box.right, `${tag} right OOB`).toBeLessThanOrEqual(fmt.width + 1);
              expect(call.box.top, `${tag} top OOB`).toBeGreaterThanOrEqual(-1);
              expect(call.box.bottom, `${tag} bottom OOB`).toBeLessThanOrEqual(fmt.height + 1);
              if (qrBox) {
                expect(boxesOverlap(call.box, qrBox, -1), `${tag} overlaps QR badge`).toBe(false);
              }
            }

            if (layout === "blueprint-kpr-sheet") {
              const kprCall = ctx.textCalls.find((c) => c.text === DEMO_SPECS[locale].installmentDisplay);
              expect(kprCall).toBeDefined();
              const footerH = fmt.height >= 1600 ? 128 : 104;
              const sheetBottom = fmt.height - footerH;
              // Tight vertical rhythm below KPR monthly estimate (no giant blank cream void)
              expect(sheetBottom - kprCall!.box.bottom).toBeLessThanOrEqual(160);
            }
          }
        }
      }
    });

    it("positions Reel Safe-Zone HUD badge clear of both top-left and top-right watermarks on 9:16, 4:5, and 16:9", () => {
      for (const [w, h] of [
        [1080, 1920],
        [1080, 1350],
        [1920, 1080],
      ] as const) {
        for (const watermarkPosition of ["top-left", "top-right"] as const) {
          for (const platform of ["instagram-reels", "tiktok", "youtube-shorts"] as const) {
            const ctx = createProportionalMockCtx(w, h);
            const wmBox = renderWatermark(
              ctx,
              { ...DEMO_BRAND_KIT, watermarkPosition },
              "luxury-editorial",
              undefined,
              w,
              h,
            );
            expect(wmBox).not.toBeNull();
            const countBeforeHud = ctx.textCalls.length;
            renderSafeZoneHud(ctx, platform, w, h);
            const hudCalls = ctx.textCalls.slice(countBeforeHud);
            expect(hudCalls.length).toBeGreaterThan(0);
            for (const hc of hudCalls) {
              expect(hc.fontSize).toBeGreaterThanOrEqual(26);
              expect(hc.box.top).toBeGreaterThanOrEqual(0);
              expect(hc.box.bottom).toBeLessThanOrEqual(h);
              expect(
                boxesOverlap(hc.box, wmBox!, 4),
                `${w}x${h} ${watermarkPosition} ${platform}: HUD badge overlaps watermark`,
              ).toBe(false);
            }
          }
        }
      }
    });

    it("renders TIPE/TYPE instead of KAMAR/ROOMS for blank Carousel S1 dock and localizes English 'House' to 'Rumah' in id-ID", () => {
      const blankSpec = createDefaultPropertySpec({
        propertyType: "House",
        location: "",
        bedrooms: undefined,
        bathrooms: undefined,
      });

      const ctxId = createRecordingContext2D(1080, 1350);
      renderCarouselSlideFrame(ctxId, {
        width: 1080,
        height: 1350,
        slide: {
          id: "blank-id",
          index: 0,
          role: "hook-cover",
          blockType: "hook-classic",
          textZone: "lower",
          slideLayout: "hero-editorial-band",
          headlineText: "Rumah Siap Huni",
          provenance: "intake",
        },
        slideIndex: 0,
        totalSlides: 5,
        locale: "id-ID",
        brandKit: DEMO_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: blankSpec,
      });
      const idTexts = ctxId.textCalls.map((c) => c.text);
      expect(idTexts).toContain("TIPE");
      expect(idTexts).toContain("Rumah");
      expect(idTexts).not.toContain("KAMAR");
      expect(idTexts).not.toContain("House");

      const ctxEn = createRecordingContext2D(1080, 1350);
      renderCarouselSlideFrame(ctxEn, {
        width: 1080,
        height: 1350,
        slide: {
          id: "blank-en",
          index: 0,
          role: "hook-cover",
          blockType: "hook-classic",
          textZone: "lower",
          slideLayout: "hero-editorial-band",
          headlineText: "Move-In Ready Home",
          provenance: "intake",
        },
        slideIndex: 0,
        totalSlides: 5,
        locale: "en-US",
        brandKit: DEMO_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: blankSpec,
      });
      const enTexts = ctxEn.textCalls.map((c) => c.text);
      expect(enTexts).toContain("TYPE");
      expect(enTexts).toContain("House");
      expect(enTexts).not.toContain("ROOMS");

      // Blank id-ID flyer resolveSpecs fallback localizes "House" -> "Rumah"
      const ctxFlyerId = createRecordingContext2D(1080, 1350);
      renderFlyerPosterFrame(ctxFlyerId, {
        width: 1080,
        height: 1350,
        flyer: {
          enabled: true,
          layoutId: "triptych-stat-bar",
          format: "4:5",
          campaignTag: "just-listed",
          themePack: "editorial-ivory",
          headlineText: "Rumah Siap Huni",
          showBrandFooter: true,
          provenance: "intake",
        },
        locale: "id-ID",
        brandKit: DEMO_BRAND_KIT,
        lookId: "luxury-editorial",
        propertySpec: blankSpec,
      });
      const flyerIdTexts = ctxFlyerId.textCalls.map((c) => c.text);
      expect(flyerIdTexts).toContain("Rumah");
      expect(flyerIdTexts).not.toContain("House");
    });
  });
});
