import { describe, expect, it } from "vitest";
import {
  CreativePlanResultSchema,
  createDefaultBrandKit,
  createDefaultPropertySpec,
  type CreativeArchetype,
  type MediaAsset,
} from "@revs/shared-types";
import {
  applyHookVariantToScenes,
  buildProceduralCreativePlan,
} from "../src/creative-planner.ts";

function makeAsset(id: string, aestheticScore: number, kind: "video" | "photo" = "video"): MediaAsset {
  return {
    id,
    fileName: `${id}.${kind === "video" ? "mp4" : "jpg"}`,
    kind,
    sha256: `sha_${id}`,
    width: 1080,
    height: 1920,
    durationMs: kind === "video" ? 8000 : 0,
    rotationDeg: 0,
    inferredCategory: "facade",
    analysis: {
      sharpnessScore: 88,
      exposureScore: 86,
      stabilityScore: 90,
      aestheticScore,
      colorTemperature: "warm",
      dominantHex: "#C9A87C",
      motionKind: kind === "video" ? "steady-move" : "photo-motion",
      dHashHex: "0f1e2d3c4b5a6978",
      safeZones: {
        top: { busyness: 0.25, luminance: 0.3, recommendedTextTone: "light" },
        upper: { busyness: 0.18, luminance: 0.28, recommendedTextTone: "light" },
        center: { busyness: 0.65, luminance: 0.5, recommendedTextTone: "light" },
        lower: { busyness: 0.22, luminance: 0.25, recommendedTextTone: "light" },
      },
      bestWindowStartMs: 500,
      bestWindowEndMs: 7500,
      focalPoint: { x: 0.5, y: 0.48 },
    },
  };
}

const SAMPLE_SPEC_ID = createDefaultPropertySpec({
  title: "Nara Residence",
  propertyType: "Rumah",
  listingMode: "sale",
  location: "BSD City",
  priceDisplay: "Rp 2,5 M-an",
  priceNumeric: 2_500_000_000,
  installmentDisplay: "Rp 14 jt/bln",
  landAreaSqm: 120,
  buildingAreaSqm: 180,
  bedrooms: 4,
  bathrooms: 3,
  carports: 2,
  certificate: "SHM",
  highlights: ["Double height living room", "Taman belakang privat"],
  facilities: ["Clubhouse", "One gate security"],
  accessPoints: [{ label: "Tol BSD", minutes: 5 }],
  promoText: "Free BPHTB & AJB",
});

const SAMPLE_SPEC_EN = createDefaultPropertySpec({
  title: "Cedar Courtyard House",
  propertyType: "House",
  listingMode: "sale",
  location: "Austin, TX",
  priceDisplay: "$1.25M",
  priceNumeric: 1_250_000,
  installmentDisplay: "$6,400/mo",
  areaSqft: 2400,
  bedrooms: 4,
  bathrooms: 3,
  carports: 2,
  certificate: "Freehold",
  highlights: ["Floor-to-ceiling courtyard glass", "Chef island kitchen"],
  accessPoints: [{ label: "Downtown Austin", minutes: 10 }],
  promoText: "2% closing cost credit",
});

describe("creative-planner", () => {
  const archetypes: CreativeArchetype[] = [
    "scroll-stopper-promo",
    "architectural-luxury",
    "lifestyle-commute",
    "investor-spec",
    "photo-to-reel",
  ];

  it("generates valid, distinct, non-cliché plans across all 5 archetypes in id-ID and en-US", () => {
    const brandKit = createDefaultBrandKit();
    const assets = [makeAsset("hero", 88), makeAsset("living", 78)];
    const beatSignatures = new Set<string>();

    for (const archetype of archetypes) {
      for (const locale of ["id-ID", "en-US"] as const) {
        const plan = buildProceduralCreativePlan({
          spec: locale === "id-ID" ? SAMPLE_SPEC_ID : SAMPLE_SPEC_EN,
          assets,
          locale,
          archetype,
          lookId: archetype === "scroll-stopper-promo" ? "flash-promo" : "luxury-editorial",
          brandKit,
        });

        expect(() => CreativePlanResultSchema.parse(plan)).not.toThrow();
        expect(plan.scenes.length).toBeGreaterThanOrEqual(5);
        expect(plan.hookVariants.map((h) => h.id)).toEqual(["A", "B", "C"]);
        expect(plan.hookVariants.map((h) => h.angle)).toEqual(["price", "location", "lifestyle"]);
        expect(plan.voiceStylePrompt.length).toBeGreaterThan(20);
        expect(plan.socialCaptionText.length).toBeGreaterThan(20);
        expect(plan.hashtags.length).toBeGreaterThanOrEqual(4);

        // Anti-cliché check
        for (const scene of plan.scenes) {
          const lower = scene.spokenText.toLowerCase();
          expect(lower).not.toContain("selamat datang di hunian impian");
          expect(lower).not.toContain("welcome to your dream home");
          expect(scene.normalizedSpokenText.length).toBeGreaterThan(0);
        }

        // Inline vocal cues check
        expect(plan.hookVariants.every((h) => /\[[a-z]+\]/.test(h.spokenText) && h.spokenText.includes("<pause>"))).toBe(
          true
        );

        if (locale === "id-ID") {
          beatSignatures.add(plan.scenes.map((s) => `${s.beatRole}:${s.blockType}`).join("|"));
        }
      }
    }

    // All 5 archetypes must produce genuinely distinct beat/block structures
    expect(beatSignatures.size).toBe(5);
  });

  it("includes a cold-open beat for architectural-luxury when a hero clip has aestheticScore >= 82", () => {
    const plan = buildProceduralCreativePlan({
      spec: SAMPLE_SPEC_ID,
      assets: [makeAsset("hero", 86)],
      locale: "id-ID",
      archetype: "architectural-luxury",
      lookId: "luxury-editorial",
      brandKit: createDefaultBrandKit(),
    });
    expect(plan.scenes[0].beatRole).toBe("cold-open");
    expect(plan.scenes[1].beatRole).toBe("hook");
  });

  it("swaps A/B/C hook variants cleanly via applyHookVariantToScenes without mutating original scenes", () => {
    const plan = buildProceduralCreativePlan({
      spec: SAMPLE_SPEC_ID,
      assets: [makeAsset("hero", 86)],
      locale: "id-ID",
      archetype: "architectural-luxury",
      lookId: "luxury-editorial",
      brandKit: createDefaultBrandKit(),
    });

    const originalHookHeadline = plan.scenes.find((s) => s.beatRole === "hook")?.headlineText;
    const swappedToB = applyHookVariantToScenes(plan.scenes, plan.hookVariants, "B");
    const variantB = plan.hookVariants.find((h) => h.id === "B")!;

    expect(swappedToB[0].beatRole).toBe("cold-open");
    const hookSceneB = swappedToB.find((s) => s.beatRole === "hook")!;
    expect(hookSceneB.spokenText).toBe(variantB.spokenText);
    expect(hookSceneB.headlineText).toBe(variantB.headlineText);
    expect(plan.scenes.find((s) => s.beatRole === "hook")?.headlineText).toBe(originalHookHeadline);
  });

  it("varies copy deterministically when angleSeed changes", () => {
    const brandKit = createDefaultBrandKit();
    const assets = [makeAsset("hero", 75)];
    const plan0 = buildProceduralCreativePlan({
      spec: SAMPLE_SPEC_ID,
      assets,
      locale: "id-ID",
      archetype: "scroll-stopper-promo",
      lookId: "flash-promo",
      brandKit,
      angleSeed: 0,
    });
    const plan1 = buildProceduralCreativePlan({
      spec: SAMPLE_SPEC_ID,
      assets,
      locale: "id-ID",
      archetype: "scroll-stopper-promo",
      lookId: "flash-promo",
      brandKit,
      angleSeed: 1,
    });
    expect(plan0.hookVariants[0].spokenText).not.toBe(plan1.hookVariants[0].spokenText);
  });

  it("never leaves scene 0 blank (blockType !== 'no-text') across all 5 archetypes and populates factual Qualification Triad copy", () => {
    const brandKit = createDefaultBrandKit();
    const peakAssets = [makeAsset("hero", 94), makeAsset("living", 88)];

    for (const archetype of archetypes) {
      for (const locale of ["id-ID", "en-US"] as const) {
        const plan = buildProceduralCreativePlan({
          spec: locale === "id-ID" ? SAMPLE_SPEC_ID : SAMPLE_SPEC_EN,
          assets: peakAssets,
          locale,
          archetype,
          lookId: archetype === "scroll-stopper-promo" ? "flash-promo" : "luxury-editorial",
          brandKit,
        });

        expect(plan.scenes[0].blockType).not.toBe("no-text");
        expect(plan.scenes[0].headlineText?.trim().length).toBeGreaterThan(0);
        expect(plan.scenes[0].kickerText?.trim().length).toBeGreaterThan(0);

        const cta = plan.scenes[plan.scenes.length - 1];
        expect(cta.beatRole).toBe("cta-end-card");
        expect(cta.headlineText).toBe(
          locale === "id-ID" ? "Jadwalkan Private Viewing" : "Book a Private Showing"
        );
        expect(cta.subheadlineText).toBe(
          locale === "id-ID" ? "Chat WhatsApp · Link di Bio" : "Chat on WhatsApp · Link in Bio"
        );

        for (const scene of plan.scenes) {
          if (scene.listItems) {
            expect(scene.listItems.length).toBeLessThanOrEqual(3);
          }
        }
      }
    }
  });

  it("contains zero banned marketing cliché kickers in any scene or hook variant across all archetypes", () => {
    const bannedKickers = [
      "nilai terbaik",
      "sewa pilihan",
      "akses unggulan",
      "arsitektur & ruang",
      "ruang & cahaya",
      "penawaran eksklusif",
      "data utama",
      "posisi harga",
      "tur foto kurasi",
      "key highlight",
      "value spotlight",
      "featured lease",
      "prime access",
      "design & flow",
      "volume & light",
      "private offering",
      "key metric",
      "offering terms",
      "curated photo tour",
    ];

    const brandKit = createDefaultBrandKit();
    const assets = [makeAsset("hero", 92), makeAsset("living", 84)];

    for (const archetype of archetypes) {
      for (const locale of ["id-ID", "en-US"] as const) {
        const plan = buildProceduralCreativePlan({
          spec: locale === "id-ID" ? SAMPLE_SPEC_ID : SAMPLE_SPEC_EN,
          assets,
          locale,
          archetype,
          lookId: archetype === "scroll-stopper-promo" ? "flash-promo" : "luxury-editorial",
          brandKit,
        });

        const allKickers = [
          ...plan.scenes.map((s) => s.kickerText ?? ""),
          ...plan.hookVariants.map((h) => h.kickerText ?? ""),
        ];

        for (const kicker of allKickers) {
          const normalized = kicker.toLowerCase();
          for (const banned of bannedKickers) {
            expect(normalized).not.toContain(banned);
          }
        }
      }
    }
  });

  it("delivers distinct non-repeating adjacent headlines and kickers across all 5 archetypes in id-ID and en-US", () => {
    const brandKit = createDefaultBrandKit();
    const peakAssets = [makeAsset("hero", 93), makeAsset("living", 86)];
    const norm = (value?: string) => (value ?? "").trim().toLowerCase();

    for (const archetype of archetypes) {
      for (const locale of ["id-ID", "en-US"] as const) {
        const spec = locale === "id-ID" ? SAMPLE_SPEC_ID : SAMPLE_SPEC_EN;
        const plan = buildProceduralCreativePlan({
          spec,
          assets: peakAssets,
          locale,
          archetype,
          lookId: archetype === "scroll-stopper-promo" ? "flash-promo" : "luxury-editorial",
          brandKit,
        });

        const checkAdjacentDistinct = (scenes: typeof plan.scenes, label: string) => {
          for (let i = 1; i < scenes.length; i += 1) {
            const prev = scenes[i - 1];
            const curr = scenes[i];
            const prevHead = norm(prev.headlineText);
            const currHead = norm(curr.headlineText);
            if (prevHead && currHead) {
              expect(currHead, `${label} S${i}->S${i + 1} headline`).not.toBe(prevHead);
            }
            const prevKicker = norm(prev.kickerText);
            const currKicker = norm(curr.kickerText);
            if (prevKicker && currKicker) {
              expect(currKicker, `${label} S${i}->S${i + 1} kicker`).not.toBe(prevKicker);
            }
          }
        };

        checkAdjacentDistinct(plan.scenes, `${archetype}/${locale}/default`);

        // Also verify adjacent uniqueness under every A/B/C hook variant swap
        for (const hookId of ["A", "B", "C"] as const) {
          const swapped = applyHookVariantToScenes(plan.scenes, plan.hookVariants, hookId);
          checkAdjacentDistinct(swapped, `${archetype}/${locale}/hook-${hookId}`);
        }

        // Architectural-luxury cold-open cover title should not repeat price and hero-space uses highlight #2
        if (archetype === "architectural-luxury") {
          const coldOpen = plan.scenes[0];
          const heroSpace = plan.scenes.find((s) => s.beatRole === "hero-space");
          expect(coldOpen.beatRole).toBe("cold-open");
          expect(norm(coldOpen.headlineText)).not.toContain(norm(spec.priceDisplay));
          expect(norm(coldOpen.subheadlineText)).not.toContain(norm(spec.priceDisplay));
          expect(norm(heroSpace?.headlineText)).toContain(norm(spec.highlights[1]).slice(0, 12));
        }
      }
    }
  });

  it("enforces whole-reel 'One Fact = One Scene' non-redundancy across all 5 archetypes, locales, and A/B/C hook swaps", () => {
    const brandKit = createDefaultBrandKit();
    const peakAssets = [makeAsset("hero", 93), makeAsset("living", 86)];
    const norm = (value?: string) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

    const assertWholeReelBudget = (
      scenes: ReturnType<typeof buildProceduralCreativePlan>["scenes"],
      location: string,
      priceDisplay: string,
      label: string
    ) => {
      const locNorm = norm(location);
      const priceNorm = norm(priceDisplay);

      let locationSceneCount = 0;
      let priceSceneCount = 0;
      const seenHeadlines = new Set<string>();
      const seenKickers = new Set<string>();

      for (const scene of scenes) {
        const superText = norm(
          [scene.kickerText, scene.headlineText, scene.subheadlineText].filter(Boolean).join(" ")
        );
        if (locNorm && superText.includes(locNorm)) {
          locationSceneCount += 1;
        }
        if (priceNorm && superText.includes(priceNorm)) {
          priceSceneCount += 1;
        }

        const head = norm(scene.headlineText);
        if (head) {
          expect(seenHeadlines.has(head), `${label}: duplicate headline "${head}"`).toBe(false);
          seenHeadlines.add(head);
        }

        const kicker = norm(scene.kickerText);
        if (kicker) {
          expect(seenKickers.has(kicker), `${label}: duplicate kicker "${kicker}"`).toBe(false);
          seenKickers.add(kicker);
        }
      }

      expect(locationSceneCount, `${label}: location "${location}" repeated across scenes`).toBeLessThanOrEqual(1);
      expect(priceSceneCount, `${label}: price "${priceDisplay}" repeated across scenes`).toBeLessThanOrEqual(1);
    };

    for (const archetype of archetypes) {
      for (const locale of ["id-ID", "en-US"] as const) {
        const spec = locale === "id-ID" ? SAMPLE_SPEC_ID : SAMPLE_SPEC_EN;
        const plan = buildProceduralCreativePlan({
          spec,
          assets: peakAssets,
          locale,
          archetype,
          lookId: archetype === "scroll-stopper-promo" ? "flash-promo" : "luxury-editorial",
          brandKit,
        });

        assertWholeReelBudget(plan.scenes, spec.location, spec.priceDisplay, `${archetype}/${locale}/default`);

        for (const hookId of ["A", "B", "C"] as const) {
          const swapped = applyHookVariantToScenes(plan.scenes, plan.hookVariants, hookId);
          assertWholeReelBudget(swapped, spec.location, spec.priceDisplay, `${archetype}/${locale}/hook-${hookId}`);
        }
      }
    }

    // Verify location-pin without accessPoints never repeats location in both kicker and headline
    const noAccessSpec = createDefaultPropertySpec({
      ...SAMPLE_SPEC_ID,
      accessPoints: [],
    });
    const noAccessPlan = buildProceduralCreativePlan({
      spec: noAccessSpec,
      assets: peakAssets,
      locale: "id-ID",
      archetype: "scroll-stopper-promo",
      lookId: "flash-promo",
      brandKit,
    });
    const locPinScene = noAccessPlan.scenes.find((s) => s.blockType === "location-pin")!;
    expect(norm(locPinScene.kickerText)).toBe("lokasi & akses");
    expect(norm(locPinScene.headlineText)).toBe("bsd city");
    assertWholeReelBudget(
      noAccessPlan.scenes,
      noAccessSpec.location,
      noAccessSpec.priceDisplay,
      "scroll-stopper-promo/id-ID/no-access-points"
    );
  });
});
