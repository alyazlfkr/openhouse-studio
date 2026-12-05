import { describe, expect, it } from "vitest";
import { createRecordingContext2D } from "@revs/canvas-compositor";
import {
  CANVAS_FPS,
  ExportArtifactSummarySchema,
  ExportOptionsSchema,
  REEL_EXPORT_DIMENSIONS,
  REEL_EXPORT_QUALITIES,
  ReelExportQualitySchema,
  createDefaultProjectState,
  isReelExportQuality,
  resolveAspectRatioDimensions,
  resolveReelExportDimensions,
  type AspectRatioPreset,
  type ReelExportQuality,
  type Scene,
} from "@revs/shared-types";
import {
  DEFAULT_1080P_VIDEO_BITRATE_BPS,
  DEFAULT_720P_VIDEO_BITRATE_BPS,
  REEL_720P_BITRATE_RATIO,
  exportProjectBundleInBrowser,
  muxEncodedChunksToMp4,
  resolveReelExportQuality,
  resolveReelVideoBitrate,
  selectSupportedAvcConfig,
} from "../src/index.ts";

function makeHookScene(headline: string, durationMs = 100): Scene {
  return {
    id: "scene-hook-1",
    index: 0,
    beatRole: "hook",
    spokenText: "Villa tropis modern siap huni di Kemang Selatan.",
    normalizedSpokenText: "Villa tropis modern siap huni di Kemang Selatan.",
    headlineText: headline,
    subheadlineText: "4 KT • 3 KM • SHM",
    kickerText: "EXCLUSIVE LISTING",
    blockType: "hook-classic",
    textZone: "upper",
    entranceMotion: "fade-rise",
    provenance: "ai-director",
    durationMs,
  };
}

function findAsciiBoxOffset(bytes: Uint8Array, boxFourCc: string): number {
  const target = Array.from(boxFourCc).map((c) => c.charCodeAt(0));
  for (let i = 0; i <= bytes.length - 4; i += 1) {
    if (
      bytes[i] === target[0] &&
      bytes[i + 1] === target[1] &&
      bytes[i + 2] === target[2] &&
      bytes[i + 3] === target[3]
    ) {
      return i;
    }
  }
  return -1;
}

describe("Reel export quality preset schema & dimension resolution", () => {
  it("validates ReelExportQualitySchema and isReelExportQuality and rejects invalid values", () => {
    expect(REEL_EXPORT_QUALITIES).toEqual(["1080p", "720p"]);
    expect(ReelExportQualitySchema.options).toEqual(["1080p", "720p"]);

    expect(ReelExportQualitySchema.parse("1080p")).toBe("1080p");
    expect(ReelExportQualitySchema.parse("720p")).toBe("720p");
    expect(isReelExportQuality("1080p")).toBe(true);
    expect(isReelExportQuality("720p")).toBe(true);

    const invalidValues: unknown[] = [
      "480p",
      "1440p",
      "4k",
      "720P",
      "1080P",
      "",
      720,
      1080,
      null,
      undefined,
      {},
      [],
    ];
    for (const bad of invalidValues) {
      expect(isReelExportQuality(bad)).toBe(false);
      expect(ReelExportQualitySchema.safeParse(bad).success).toBe(false);
    }

    // ExportOptionsSchema and ExportArtifactSummarySchema accept omitted, 1080p, and 720p
    const baseOpts = {
      outputDir: "/tmp/out",
      includeMaster: true,
      includeAbHooks: false,
      includeCleanNoText: false,
      includeSocialCaptionTxt: true,
    };
    expect(ExportOptionsSchema.parse(baseOpts).quality).toBeUndefined();
    expect(ExportOptionsSchema.parse({ ...baseOpts, quality: "1080p" }).quality).toBe("1080p");
    expect(ExportOptionsSchema.parse({ ...baseOpts, quality: "720p" }).quality).toBe("720p");
    expect(ExportOptionsSchema.safeParse({ ...baseOpts, quality: "480p" }).success).toBe(false);

    const baseSummary = {
      encoderUsed: "webcodecs-avc1.64001f+mp4a.40.2",
      durationMs: 1000,
      verified: true,
    };
    expect(ExportArtifactSummarySchema.parse(baseSummary).quality).toBeUndefined();
    expect(ExportArtifactSummarySchema.parse({ ...baseSummary, quality: "720p" }).quality).toBe(
      "720p",
    );
    expect(ExportArtifactSummarySchema.safeParse({ ...baseSummary, quality: "4k" }).success).toBe(
      false,
    );
  });

  it("resolves exact strictly even H.264 dimensions for all 3 aspect ratios across 1080p and 720p", () => {
    const expected: Record<ReelExportQuality, Record<AspectRatioPreset, { width: number; height: number }>> = {
      "1080p": {
        "9:16": { width: 1080, height: 1920 },
        "4:5": { width: 1080, height: 1350 },
        "16:9": { width: 1920, height: 1080 },
      },
      "720p": {
        "9:16": { width: 720, height: 1280 },
        "4:5": { width: 720, height: 900 },
        "16:9": { width: 1280, height: 720 },
      },
    };

    expect(REEL_EXPORT_DIMENSIONS).toEqual(expected);

    const ratios: AspectRatioPreset[] = ["9:16", "4:5", "16:9"];
    for (const ratio of ratios) {
      const dims1080 = resolveReelExportDimensions(ratio, "1080p");
      const dims720 = resolveReelExportDimensions(ratio, "720p");
      const dimsDefault = resolveReelExportDimensions(ratio);
      const legacyDims = resolveAspectRatioDimensions(ratio);

      expect(dims1080).toEqual(expected["1080p"][ratio]);
      expect(dims720).toEqual(expected["720p"][ratio]);
      expect(dimsDefault).toEqual(legacyDims);
      expect(dims1080).toEqual(legacyDims);

      // Strictly even dimensions required by H.264/AVC YUV420p
      expect(dims1080.width % 2).toBe(0);
      expect(dims1080.height % 2).toBe(0);
      expect(dims720.width % 2).toBe(0);
      expect(dims720.height % 2).toBe(0);

      // Exact uniform 2/3 scale ratio preserves aspect ratio and visual proportions
      expect(dims720.width / dims1080.width).toBeCloseTo(2 / 3, 10);
      expect(dims720.height / dims1080.height).toBeCloseTo(2 / 3, 10);
    }

    // Default omitted arguments & corrupt/prototype-key guards
    expect(resolveReelExportDimensions()).toEqual(resolveAspectRatioDimensions());
    expect(resolveReelExportDimensions(undefined, "720p")).toEqual({ width: 720, height: 1280 });
    expect(
      resolveReelExportDimensions("corrupt" as unknown as AspectRatioPreset, "720p"),
    ).toEqual({ width: 720, height: 1280 });
    expect(
      resolveReelExportDimensions("toString" as unknown as AspectRatioPreset, "720p"),
    ).toEqual({ width: 720, height: 1280 });
    expect(
      resolveReelExportDimensions("16:9", "bad-quality" as unknown as ReelExportQuality),
    ).toEqual({ width: 1920, height: 1080 });
  });
});

describe("Reel export bitrate scaling & AVC level matrix", () => {
  it("scales target video bitrate lower for 720p (~4.2 Mbps) than 1080p (6.0 Mbps)", () => {
    expect(resolveReelExportQuality()).toBe("1080p");
    expect(resolveReelExportQuality("1080p")).toBe("1080p");
    expect(resolveReelExportQuality("720p")).toBe("720p");
    expect(resolveReelExportQuality("invalid" as unknown as ReelExportQuality)).toBe("1080p");

    const bpsDefault = resolveReelVideoBitrate();
    const bps1080 = resolveReelVideoBitrate("1080p");
    const bps720 = resolveReelVideoBitrate("720p");

    expect(bpsDefault).toBe(DEFAULT_1080P_VIDEO_BITRATE_BPS);
    expect(bps1080).toBe(6_000_000);
    expect(bps720).toBe(DEFAULT_720P_VIDEO_BITRATE_BPS);
    expect(bps720).toBe(Math.round(bps1080 * REEL_720P_BITRATE_RATIO));
    expect(bps720).toBeGreaterThanOrEqual(4_200_000);
    expect(bps720).toBeLessThanOrEqual(4_500_000);
    expect(bps720).toBeLessThan(bps1080);

    // Custom base bitrate (e.g. MediaRecorder 5 Mbps) scales proportionally
    expect(resolveReelVideoBitrate("1080p", 5_000_000)).toBe(5_000_000);
    expect(resolveReelVideoBitrate("720p", 5_000_000)).toBe(3_500_000);
    expect(resolveReelVideoBitrate("720p", 5_000_000)).toBeLessThan(
      resolveReelVideoBitrate("1080p", 5_000_000),
    );

    // Guards against NaN / non-positive base bitrate
    expect(resolveReelVideoBitrate("720p", Number.NaN)).toBe(DEFAULT_720P_VIDEO_BITRATE_BPS);
    expect(resolveReelVideoBitrate("720p", 0)).toBe(DEFAULT_720P_VIDEO_BITRATE_BPS);
    expect(resolveReelVideoBitrate("1080p", -100)).toBe(DEFAULT_1080P_VIDEO_BITRATE_BPS);
  });

  it("selects AVC Level 3.1/4.0/4.1/4.2 cleanly for 720x1280, 720x900, and 1280x720 with scaled bitrate", async () => {
    const g = globalThis as Record<string, unknown>;
    const origVE = g.VideoEncoder;

    try {
      const dims720List = [
        { width: 720, height: 1280 },
        { width: 720, height: 900 },
        { width: 1280, height: 720 },
      ];

      for (const dims of dims720List) {
        const tried: string[] = [];
        g.VideoEncoder = {
          isConfigSupported: async (cfg: VideoEncoderConfig) => {
            tried.push(cfg.codec);
            return { supported: cfg.codec === "avc1.64001f" };
          },
        };
        const cfgL31 = await selectSupportedAvcConfig(
          dims.width,
          dims.height,
          CANVAS_FPS,
          "auto",
          "720p",
        );
        expect(cfgL31.codec).toBe("avc1.64001f");
        expect(cfgL31.width).toBe(dims.width);
        expect(cfgL31.height).toBe(dims.height);
        expect(cfgL31.bitrate).toBe(4_200_000);
        expect(tried[0]).toBe("avc1.64001f");

        // Implicit 720p detection when quality arg is omitted
        const implicitCfg = await selectSupportedAvcConfig(dims.width, dims.height, CANVAS_FPS);
        expect(implicitCfg.codec).toBe("avc1.64001f");
        expect(implicitCfg.bitrate).toBe(4_200_000);
      }

      // Falls back smoothly across L4.0, L4.1, and L4.2 when L3.1 is rejected
      for (const accepted of ["avc1.640028", "avc1.640029", "avc1.64002a"]) {
        g.VideoEncoder = {
          isConfigSupported: async (cfg: VideoEncoderConfig) => ({
            supported: cfg.codec === accepted,
          }),
        };
        const cfg720 = await selectSupportedAvcConfig(720, 1280, CANVAS_FPS, "auto", "720p");
        const cfg1080 = await selectSupportedAvcConfig(1080, 1920, CANVAS_FPS, "auto", "1080p");
        expect(cfg720.codec).toBe(accepted);
        expect(cfg1080.codec).toBe(accepted);
        expect(cfg720.bitrate!).toBeLessThan(cfg1080.bitrate!);
      }

      // Never proposes Level 3.1 for 1080p@30fps or 720p@60fps (exceeds H.264 L3.1 MaxFS/MaxMBPS)
      const tried1080: string[] = [];
      g.VideoEncoder = {
        isConfigSupported: async (cfg: VideoEncoderConfig) => {
          tried1080.push(cfg.codec);
          return { supported: cfg.codec === "avc1.64002a" };
        },
      };
      const cfg1080 = await selectSupportedAvcConfig(1080, 1920, 30, "auto", "1080p");
      expect(cfg1080.bitrate).toBe(6_000_000);
      expect(tried1080.some((c) => c.endsWith("1f"))).toBe(false);

      const tried720p60: string[] = [];
      g.VideoEncoder = {
        isConfigSupported: async (cfg: VideoEncoderConfig) => {
          tried720p60.push(cfg.codec);
          return { supported: cfg.codec === "avc1.64002a" };
        },
      };
      const cfg720p60 = await selectSupportedAvcConfig(720, 1280, 60, "auto", "720p");
      expect(cfg720p60.codec).toBe("avc1.64002a");
      expect(cfg720p60.bitrate).toBe(4_200_000);
      expect(tried720p60.some((c) => c.endsWith("1f"))).toBe(false);
    } finally {
      if (origVE === undefined) delete g.VideoEncoder;
      else g.VideoEncoder = origVE;
    }
  });
});

describe("End-to-end 720p proportional scaling & WebCodecs/MediaRecorder export", () => {
  it("renders 720p frames at exact 2/3 proportional scale onto a 720p canvas while keeping Cover-Poster.jpg at 1080p", async () => {
    const g = globalThis as Record<string, unknown>;
    const origVE = g.VideoEncoder;
    const origVF = g.VideoFrame;
    const origAE = g.AudioEncoder;
    const origAD = g.AudioData;
    const origOC = g.OffscreenCanvas;
    const origEVC = g.EncodedVideoChunk;

    const createdCanvases: Array<{
      width: number;
      height: number;
      ctx: ReturnType<typeof createRecordingContext2D>;
    }> = [];
    const configuredVideoConfigs: VideoEncoderConfig[] = [];

    class MockEncodedVideoChunk {
      type: "key" | "delta";
      timestamp: number;
      duration: number;
      byteLength: number;
      private readonly raw: Uint8Array;
      constructor(init: {
        type: "key" | "delta";
        timestamp: number;
        duration: number;
        data: Uint8Array;
      }) {
        this.type = init.type;
        this.timestamp = init.timestamp;
        this.duration = init.duration;
        this.raw = init.data;
        this.byteLength = init.data.byteLength;
      }
      copyTo(dest: ArrayBufferView | ArrayBuffer) {
        if (dest instanceof ArrayBuffer) {
          new Uint8Array(dest).set(this.raw);
        } else {
          new Uint8Array(dest.buffer, dest.byteOffset, dest.byteLength).set(this.raw);
        }
      }
    }

    class MockOffscreenCanvas {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        const ctx = createRecordingContext2D(this.width, this.height);
        createdCanvases.push({ width: this.width, height: this.height, ctx });
        return ctx;
      }
      async convertToBlob(opts?: { type?: string }) {
        return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], {
          type: opts?.type ?? "image/jpeg",
        });
      }
    }

    class MockVideoFrame {
      close() {
        // noop
      }
    }

    class MockAudioData {
      close() {
        // noop
      }
    }

    class MockAudioEncoder {
      state: CodecState = "unconfigured";
      encodeQueueSize = 0;
      static async isConfigSupported() {
        return { supported: false };
      }
      configure() {
        this.state = "configured";
      }
      encode() {
        // noop
      }
      async flush() {
        // noop
      }
      close() {
        this.state = "closed";
      }
    }

    class MockVideoEncoder {
      state: CodecState = "unconfigured";
      encodeQueueSize = 0;
      private readonly init: {
        output: (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => void;
        error: (err: Error) => void;
      };
      private activeCfg!: VideoEncoderConfig;
      private emitted = 0;

      constructor(init: {
        output: (chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) => void;
        error: (err: Error) => void;
      }) {
        this.init = init;
      }

      static async isConfigSupported(cfg: VideoEncoderConfig) {
        return { supported: cfg.codec === "avc1.64001f" || cfg.codec === "avc1.64002a" };
      }

      configure(cfg: VideoEncoderConfig) {
        this.activeCfg = cfg;
        configuredVideoConfigs.push(cfg);
        this.state = "configured";
      }

      encode() {
        const isFirst = this.emitted === 0;
        const levelByte = this.activeCfg.codec === "avc1.64001f" ? 0x1f : 0x2a;
        const chunk = new MockEncodedVideoChunk({
          type: isFirst ? "key" : "delta",
          timestamp: this.emitted * 33_333,
          duration: 33_333,
          data: new Uint8Array([0x00, 0x00, 0x00, 0x02, isFirst ? 0x65 : 0x41, 0x88]),
        }) as unknown as EncodedVideoChunk;
        const meta = isFirst
          ? ({
              decoderConfig: {
                codec: this.activeCfg.codec,
                codedWidth: this.activeCfg.width,
                codedHeight: this.activeCfg.height,
                description: new Uint8Array([
                  0x01, 0x64, 0x00, levelByte, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, levelByte,
                  0x01, 0x00, 0x04, 0x68, 0xee, 0x3c, 0x80,
                ]),
              },
            } as EncodedVideoChunkMetadata)
          : undefined;
        this.emitted += 1;
        this.init.output(chunk, meta);
      }

      async flush() {
        // noop
      }

      close() {
        this.state = "closed";
      }
    }

    g.EncodedVideoChunk = MockEncodedVideoChunk;
    g.OffscreenCanvas = MockOffscreenCanvas;
    g.VideoFrame = MockVideoFrame;
    g.AudioData = MockAudioData;
    g.AudioEncoder = MockAudioEncoder;
    g.VideoEncoder = MockVideoEncoder;

    try {
      const ratios: AspectRatioPreset[] = ["9:16", "4:5", "16:9"];
      for (const ratio of ratios) {
        const project = createDefaultProjectState({
          name: `Villa ${ratio}`,
          aspectRatio: ratio,
          scenes: [makeHookScene("Villa Tropis Kemang", 100)],
        });

        // Export default (1080p)
        createdCanvases.length = 0;
        configuredVideoConfigs.length = 0;
        const bundle1080 = await exportProjectBundleInBrowser({
          project,
          options: {
            includeMaster: true,
            includeAbHooks: false,
            includeCleanNoText: false,
            includeSocialCaptionTxt: false,
          },
        });
        const expected1080 = resolveReelExportDimensions(ratio, "1080p");
        expect(bundle1080.summary.quality).toBe("1080p");
        expect(bundle1080.summary.verified).toBe(true);
        expect(createdCanvases[0].width).toBe(expected1080.width);
        expect(createdCanvases[0].height).toBe(expected1080.height);
        expect(configuredVideoConfigs[0].width).toBe(expected1080.width);
        expect(configuredVideoConfigs[0].height).toBe(expected1080.height);
        expect(configuredVideoConfigs[0].bitrate).toBe(6_000_000);
        const headline1080 = createdCanvases[0].ctx.textCalls.find((c) =>
          c.text.toLowerCase().includes("tropis"),
        );
        expect(headline1080).toBeDefined();

        // Export 720p Fast Reel (+ Cover-Poster.jpg on 9:16 to confirm poster stays crisp 1080p)
        createdCanvases.length = 0;
        configuredVideoConfigs.length = 0;
        const progressMessages: string[] = [];
        const includeCoverPoster = ratio === "9:16";
        const bundle720 = await exportProjectBundleInBrowser({
          project,
          options: {
            includeMaster: true,
            includeAbHooks: false,
            includeCleanNoText: false,
            includeSocialCaptionTxt: false,
            includeCoverPoster,
            quality: "720p",
          },
          onProgress: (ev) => progressMessages.push(ev.message),
        });
        const expected720 = resolveReelExportDimensions(ratio, "720p");
        expect(bundle720.summary.quality).toBe("720p");
        expect(bundle720.summary.verified).toBe(true);
        expect(bundle720.encoderUsed).toBe("webcodecs-avc1.64001f");
        expect(createdCanvases[0].width).toBe(expected720.width);
        expect(createdCanvases[0].height).toBe(expected720.height);
        expect(configuredVideoConfigs[0].codec).toBe("avc1.64001f");
        expect(configuredVideoConfigs[0].width).toBe(expected720.width);
        expect(configuredVideoConfigs[0].height).toBe(expected720.height);
        expect(configuredVideoConfigs[0].bitrate).toBe(4_200_000);
        expect(
          progressMessages.some((m) =>
            m.includes(`${expected720.width}x${expected720.height} @ ${CANVAS_FPS}fps`),
          ),
        ).toBe(true);

        // Background fillRect covers exact 720p bounds under 2/3 scale transform
        const bgFill = createdCanvases[0].ctx.ops.find((op) => op.type === "fillRect");
        expect(bgFill?.type).toBe("fillRect");
        if (bgFill?.type === "fillRect") {
          expect(bgFill.worldBox.left).toBeCloseTo(0, 4);
          expect(bgFill.worldBox.top).toBeCloseTo(0, 4);
          expect(bgFill.worldBox.right).toBeCloseTo(expected720.width, 4);
          expect(bgFill.worldBox.bottom).toBeCloseTo(expected720.height, 4);
        }

        // Headline text world position & bounding box are scaled identically by 2/3 inside 720p frame
        const headline720 = createdCanvases[0].ctx.textCalls.find((c) =>
          c.text.toLowerCase().includes("tropis"),
        );
        expect(headline720).toBeDefined();
        expect(headline720!.worldX).toBeCloseTo(headline1080!.worldX * (2 / 3), 3);
        expect(headline720!.worldY).toBeCloseTo(headline1080!.worldY * (2 / 3), 3);
        expect(headline720!.box.left).toBeGreaterThanOrEqual(0);
        expect(headline720!.box.right).toBeLessThanOrEqual(expected720.width);
        expect(headline720!.box.top).toBeGreaterThanOrEqual(0);
        expect(headline720!.box.bottom).toBeLessThanOrEqual(expected720.height);

        // Verify valid +faststart MP4 container emitted for 720p
        const mp4Bytes = new Uint8Array(await bundle720.masterMp4!.blob.arrayBuffer());
        const ftyp = findAsciiBoxOffset(mp4Bytes, "ftyp");
        const moov = findAsciiBoxOffset(mp4Bytes, "moov");
        const mdat = findAsciiBoxOffset(mp4Bytes, "mdat");
        expect(ftyp).toBe(4);
        expect(moov).toBeGreaterThan(ftyp);
        expect(mdat).toBeGreaterThan(moov);

        // Cover-Poster.jpg remains native 1080x1920 crisp thumbnail
        if (includeCoverPoster) {
          expect(createdCanvases).toHaveLength(2);
          expect(createdCanvases[1].width).toBe(1080);
          expect(createdCanvases[1].height).toBe(1920);
          expect(bundle720.coverPosterJpg?.fileName).toBe("Cover-Poster.jpg");
        }
      }

      // Direct muxEncodedChunksToMp4 also accepts 720x1280 cleanly
      const directMp4 = muxEncodedChunksToMp4(
        [
          {
            data: new Uint8Array([0x00, 0x00, 0x00, 0x05, 0x65, 0x88, 0x84, 0x21, 0xa0]),
            type: "key",
            timestampUs: 0,
            durationUs: 33_333,
          },
        ],
        [],
        { width: 720, height: 1280, fps: CANVAS_FPS },
      );
      expect(findAsciiBoxOffset(directMp4, "moov")).toBeGreaterThan(
        findAsciiBoxOffset(directMp4, "ftyp"),
      );
    } finally {
      const restore = (k: string, v: unknown) => {
        if (v === undefined) delete g[k];
        else g[k] = v;
      };
      restore("VideoEncoder", origVE);
      restore("VideoFrame", origVF);
      restore("AudioEncoder", origAE);
      restore("AudioData", origAD);
      restore("OffscreenCanvas", origOC);
      restore("EncodedVideoChunk", origEVC);
    }
  });

  it("uses 720p dimensions, L3.1 mime preference, and lower bitrate in MediaRecorder fallback", async () => {
    const g = globalThis as Record<string, unknown>;
    const origVE = g.VideoEncoder;
    const origMR = g.MediaRecorder;
    const origDoc = g.document;

    let canvasDims = { width: 0, height: 0 };
    let recordedOpts: { mimeType?: string; videoBitsPerSecond?: number } | undefined;

    g.VideoEncoder = undefined;
    g.document = {
      createElement: (tag: string) => {
        if (tag !== "canvas") return {};
        const el = {
          width: 0,
          height: 0,
          getContext: () => {
            canvasDims = { width: el.width, height: el.height };
            return createRecordingContext2D(el.width, el.height);
          },
          captureStream: () => ({
            getTracks: () => [{ stop: () => undefined }],
            addTrack: () => undefined,
          }),
        };
        return el;
      },
    };

    class MockMediaRecorder {
      state: "inactive" | "recording" = "inactive";
      ondataavailable: ((ev: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: ((ev: unknown) => void) | null = null;

      static isTypeSupported(mime: string) {
        return mime === "video/mp4;codecs=avc1.64001f,mp4a.40.2";
      }

      constructor(_stream: unknown, opts?: { mimeType?: string; videoBitsPerSecond?: number }) {
        recordedOpts = opts;
      }

      start() {
        this.state = "recording";
        queueMicrotask(() => {
          this.ondataavailable?.({
            data: new Blob([new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70])], {
              type: "video/mp4",
            }),
          });
        });
      }

      stop() {
        this.state = "inactive";
        queueMicrotask(() => {
          this.onstop?.();
        });
      }
    }

    g.MediaRecorder = MockMediaRecorder;
    try {
      const project = createDefaultProjectState({
        name: "MR 720p Test",
        aspectRatio: "4:5",
        scenes: [makeHookScene("Villa Kemang", 500)],
        shots: [
          {
            id: "sh-1",
            sceneId: "scene-hook-1",
            assetId: "",
            kind: "photo",
            timelineStartMs: 0,
            timelineEndMs: 500,
            sourceStartMs: 0,
            sourceEndMs: 500,
            punchIn: 1,
            transitionIn: "cut",
            pinned: false,
          },
        ],
      });

      const bundle = await exportProjectBundleInBrowser({
        project,
        options: {
          includeMaster: true,
          includeAbHooks: false,
          includeCleanNoText: false,
          includeSocialCaptionTxt: false,
          quality: "720p",
        },
      });

      expect(canvasDims).toEqual({ width: 720, height: 900 });
      expect(recordedOpts).toEqual({
        mimeType: "video/mp4;codecs=avc1.64001f,mp4a.40.2",
        videoBitsPerSecond: 3_500_000,
      });
      expect(bundle.summary.quality).toBe("720p");
      expect(bundle.summary.verified).toBe(true);
      expect(bundle.masterMp4?.fileName).toBe("Master-Ad.mp4");
    } finally {
      const restore = (k: string, v: unknown) => {
        if (v === undefined) delete g[k];
        else g[k] = v;
      };
      restore("VideoEncoder", origVE);
      restore("MediaRecorder", origMR);
      restore("document", origDoc);
    }
  });
});
