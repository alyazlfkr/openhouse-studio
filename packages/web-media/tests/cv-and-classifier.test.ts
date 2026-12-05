import { describe, expect, it } from "vitest";
import {
  CV_FRAME_HEIGHT,
  CV_FRAME_WIDTH,
  analyzeRgbaFrameSequence,
  computeDHashFromGrayFrame,
  detectMediaKind,
  estimateCameraMotion,
  hammingDistanceHex,
  hashBlobSha256,
  inferRoomCategory,
  ingestBrowserFiles,
  isPotentialJumpCut,
  sha256BytesHex,
  sha256StringHex,
  type RgbaFrame,
} from "../src/index.ts";

function createTexturedGrayFrame(width: number, height: number, shiftX = 0, shiftY = 0): Uint8Array {
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sx = x - shiftX;
      const sy = y - shiftY;
      const wave =
        Math.sin(sx * 0.28) * 60 +
        Math.cos(sy * 0.24) * 55 +
        Math.sin((sx + sy) * 0.16) * 40;
      gray[y * width + x] = Math.max(0, Math.min(255, Math.round(128 + wave)));
    }
  }
  return gray;
}

function createSolidRgbaFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
): RgbaFrame {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  return { rgba, width, height };
}

function createCheckerRgbaFrame(
  width: number,
  height: number,
  rTint = 1,
  gTint = 1,
  bTint = 1,
): RgbaFrame {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const high = ((x >> 2) + (y >> 2)) % 2 === 0;
      const base = high ? 210 : 45;
      const o = (y * width + x) * 4;
      rgba[o] = Math.min(255, Math.round(base * rTint));
      rgba[o + 1] = Math.min(255, Math.round(base * gTint));
      rgba[o + 2] = Math.min(255, Math.round(base * bTint));
      rgba[o + 3] = 255;
    }
  }
  return { rgba, width, height };
}

describe("sha256.ts — Pure-TS & Web Crypto SHA-256", () => {
  it("matches standard NIST SHA-256 test vectors for strings, bytes, and Blobs", async () => {
    expect(sha256StringHex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(sha256StringHex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(sha256BytesHex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    const blobHash = await hashBlobSha256(new Blob(["abc"]));
    expect(blobHash).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("dhash.ts — 64-bit perceptual dHash & jump-cut detection", () => {
  it("detects identical/near-identical frames as jump cuts and separates distinct scenes", () => {
    const gradLeftToRight = new Uint8Array(96 * 96);
    const gradRightToLeft = new Uint8Array(96 * 96);
    for (let y = 0; y < 96; y += 1) {
      for (let x = 0; x < 96; x += 1) {
        gradLeftToRight[y * 96 + x] = Math.round((x / 95) * 255);
        gradRightToLeft[y * 96 + x] = Math.round(((95 - x) / 95) * 255);
      }
    }

    const hashA = computeDHashFromGrayFrame(gradLeftToRight, 96, 96);
    const hashB = computeDHashFromGrayFrame(gradRightToLeft, 96, 96);

    expect(hashA).toMatch(/^[0-9a-f]{16}$/);
    expect(hammingDistanceHex(hashA, hashA)).toBe(0);
    expect(isPotentialJumpCut(hashA, hashA)).toBe(true);
    expect(hammingDistanceHex(hashA, hashB)).toBe(64);
    expect(isPotentialJumpCut(hashA, hashB)).toBe(false);
  });
});

describe("optical-flow.ts — Pyramidal Lucas-Kanade camera motion", () => {
  it("classifies static holds, smooth pans, and shaky handheld jitter", () => {
    const holdFrames = [0, 0, 0, 0].map(() => createTexturedGrayFrame(96, 96, 0, 0));
    const holdEst = estimateCameraMotion(holdFrames, 96, 96);
    expect(holdEst.motionKind).toBe("steady-hold");
    expect(holdEst.stabilityScore).toBeGreaterThanOrEqual(95);

    const smoothFrames = [0, 2, 4, 6, 8].map((dx) => createTexturedGrayFrame(96, 96, dx, 0));
    const smoothEst = estimateCameraMotion(smoothFrames, 96, 96);
    expect(smoothEst.motionKind).toBe("steady-move");
    expect(smoothEst.stabilityScore).toBeGreaterThanOrEqual(75);
    expect(smoothEst.directionConsistency).toBeGreaterThan(0.85);

    const shakyShifts = [0, 5, -4, 6, -5, 5];
    const shakyFrames = shakyShifts.map((dx, i) =>
      createTexturedGrayFrame(96, 96, dx, i % 2 === 0 ? 4 : -4),
    );
    const shakyEst = estimateCameraMotion(shakyFrames, 96, 96);
    expect(shakyEst.motionKind).toBe("shaky");
    expect(shakyEst.stabilityScore).toBeLessThan(60);
  });
});

describe("room-classifier.ts — Bilingual EN+ID room inference & media detection", () => {
  it("classifies Indonesian, English, camelCase, and parent folder cues accurately", () => {
    expect(inferRoomCategory("kamar_mandi_utama.mp4")).toBe("bathroom");
    expect(inferRoomCategory("kamar-tidur-anak.jpg")).toBe("bedroom");
    expect(inferRoomCategory("kolam_renang_belakang.mov")).toBe("pool");
    expect(inferRoomCategory("tampak-depan-rumah.mp4")).toBe("facade");
    expect(inferRoomCategory("livingRoomTour.webm")).toBe("living");
    expect(inferRoomCategory("dapur_bersih_marble.jpg")).toBe("kitchen");
    expect(inferRoomCategory("denah_lantai_1.png")).toBe("floorplan");
    expect(inferRoomCategory("balkon_atas/IMG_9912.JPG")).toBe("outdoor");
    expect(inferRoomCategory("clubhouse/clip_004.mp4")).toBe("facility");
    expect(inferRoomCategory("IMG_20261205_001.jpg")).toBe("other");
  });

  it("detects supported browser video & photo kinds by extension and MIME type", () => {
    expect(detectMediaKind("clip.mp4")).toBe("video");
    expect(detectMediaKind("clip.mov")).toBe("video");
    expect(detectMediaKind("clip.webm")).toBe("video");
    expect(detectMediaKind("photo.jpg")).toBe("photo");
    expect(detectMediaKind("photo.webp")).toBe("photo");
    expect(detectMediaKind("blob-upload", "video/mp4")).toBe("video");
    expect(detectMediaKind("blob-upload", "image/png")).toBe("photo");
    expect(detectMediaKind("brochure.pdf")).toBeNull();
  });
});

describe("pixel-cv.ts — Pure-TS RGBA frame analyzer & browser file ingester", () => {
  it("scores sharpness, color temperature, 4-band safe zones, and focal point accurately", () => {
    const flatGray = createSolidRgbaFrame(CV_FRAME_WIDTH, CV_FRAME_HEIGHT, 128, 128, 128);
    const sharpWarm = createCheckerRgbaFrame(CV_FRAME_WIDTH, CV_FRAME_HEIGHT, 1.0, 0.78, 0.55);
    const sharpCool = createCheckerRgbaFrame(CV_FRAME_WIDTH, CV_FRAME_HEIGHT, 0.55, 0.78, 1.0);

    const flatAnalysis = analyzeRgbaFrameSequence([flatGray], 0, "photo");
    const warmAnalysis = analyzeRgbaFrameSequence([sharpWarm], 0, "photo");
    const coolAnalysis = analyzeRgbaFrameSequence([sharpCool], 0, "photo");

    expect(warmAnalysis.sharpnessScore).toBeGreaterThan(flatAnalysis.sharpnessScore + 40);
    expect(warmAnalysis.colorTemperature).toBe("warm");
    expect(coolAnalysis.colorTemperature).toBe("cool");
    expect(warmAnalysis.dominantHex).toMatch(/^#[0-9A-F]{6}$/);
    expect(warmAnalysis.motionKind).toBe("photo-motion");
    expect(warmAnalysis.stabilityScore).toBe(100);
    expect(warmAnalysis.bestWindowStartMs).toBe(0);
    expect(warmAnalysis.bestWindowEndMs).toBe(0);

    // Build a frame with dark clean top band and bright busy lower band
    const zonedRgba = new Uint8ClampedArray(CV_FRAME_WIDTH * CV_FRAME_HEIGHT * 4);
    for (let y = 0; y < CV_FRAME_HEIGHT; y += 1) {
      for (let x = 0; x < CV_FRAME_WIDTH; x += 1) {
        const o = (y * CV_FRAME_WIDTH + x) * 4;
        if (y < CV_FRAME_HEIGHT * 0.45) {
          // Dark clean sky/ceiling
          zonedRgba[o] = 24;
          zonedRgba[o + 1] = 28;
          zonedRgba[o + 2] = 36;
          zonedRgba[o + 3] = 255;
        } else {
          // Bright detailed interior with architectural edges
          const high = ((x >> 2) + (y >> 2)) % 2 === 0;
          const v = high ? 245 : 150;
          zonedRgba[o] = v;
          zonedRgba[o + 1] = v;
          zonedRgba[o + 2] = v;
          zonedRgba[o + 3] = 255;
        }
      }
    }

    const zonedAnalysis = analyzeRgbaFrameSequence(
      [{ rgba: zonedRgba, width: CV_FRAME_WIDTH, height: CV_FRAME_HEIGHT }],
      0,
      "photo",
    );
    expect(zonedAnalysis.safeZones.top.recommendedTextTone).toBe("light");
    expect(zonedAnalysis.safeZones.lower.recommendedTextTone).toBe("dark");
    expect(zonedAnalysis.safeZones.lower.busyness).toBeGreaterThan(
      zonedAnalysis.safeZones.top.busyness,
    );
    expect(zonedAnalysis.focalPoint.y).toBeGreaterThan(0.55);
  });

  it("analyzes multi-frame video sequences with temporal best window selection", () => {
    const frames: RgbaFrame[] = [0, 1, 2, 3, 4, 5].map((i) => ({
      ...createCheckerRgbaFrame(CV_FRAME_WIDTH, CV_FRAME_HEIGHT, 0.95, 0.9, 0.85),
      timestampMs: i * 1000,
    }));

    const analysis = analyzeRgbaFrameSequence(frames, 5000, "video");
    expect(analysis.motionKind).toBe("steady-hold");
    expect(analysis.bestWindowEndMs).toBeGreaterThan(analysis.bestWindowStartMs);
    expect(analysis.bestWindowEndMs).toBeLessThanOrEqual(5000);
    expect(analysis.dHashHex).toMatch(/^[0-9a-f]{16}$/);
  });

  it("ingests browser File objects purely in memory and filters unsupported files", async () => {
    const photoFile = new File([new Uint8Array([1, 2, 3, 4])], "tampak_depan.jpg", {
      type: "image/jpeg",
    });
    const videoFile = new File([new Uint8Array([5, 6, 7, 8])], "kolam_renang.mp4", {
      type: "video/mp4",
    });
    const ignoredFile = new File([new Uint8Array([9])], "notes.txt", {
      type: "text/plain",
    });

    const assets = await ingestBrowserFiles([photoFile, videoFile, ignoredFile]);
    expect(assets).toHaveLength(2);
    expect(assets[0].kind).toBe("photo");
    expect(assets[0].inferredCategory).toBe("facade");
    expect(assets[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(assets[0].analysis?.motionKind).toBe("photo-motion");

    expect(assets[1].kind).toBe("video");
    expect(assets[1].inferredCategory).toBe("pool");
    expect(assets[1].sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
