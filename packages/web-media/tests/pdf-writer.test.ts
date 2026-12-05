import { describe, expect, it } from "vitest";
import {
  blobsToMultiPageJpegPdfBlob,
  createMinimalValidJpegBytes,
  createMultiPageJpegPdf,
  parseJpegDimensions,
} from "../src/pdf-writer.ts";

/**
 * Decodes raw bytes as Latin-1 (1 byte -> 1 code unit) so byte offsets map
 * 1:1 with string indices when inspecting PDF structural markers.
 */
function bytesToLatin1(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Helper to synthesize a minimal valid JPEG with configurable SOF marker
 * (`0xC0`, `0xC1`, or `0xC2`) and component count (`1`, `3`, or `4`).
 */
function buildSyntheticJpeg(
  width: number,
  height: number,
  components: 1 | 3 | 4,
  sofMarker: 0xc0 | 0xc1 | 0xc2 = 0xc0,
): Uint8Array {
  const sofLength = 8 + components * 3;
  const bytes: number[] = [
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0 JFIF
    0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
    0xff, sofMarker, (sofLength >> 8) & 0xff, sofLength & 0xff,
    0x08, // precision
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    components,
  ];
  for (let c = 1; c <= components; c += 1) {
    bytes.push(c, 0x11, 0x00);
  }
  bytes.push(0xff, 0xd9); // EOI
  return new Uint8Array(bytes);
}

/**
 * Independently verifies the PDF cross-reference table, `startxref`, and that
 * every single `xref` entry points to the exact `<id> 0 obj\n` byte offset.
 */
function assertValidPdfXrefStructure(pdfBytes: Uint8Array, expectedObjectCount: number): void {
  const text = bytesToLatin1(pdfBytes);

  // Tail must end with %%EOF\n
  expect(text.endsWith("%%EOF\n")).toBe(true);

  // Extract startxref offset
  const startXrefMatch = text.match(/startxref\n(\d+)\n%%EOF\n$/);
  expect(startXrefMatch).not.toBeNull();
  const xrefOffset = Number(startXrefMatch![1]);
  expect(Number.isInteger(xrefOffset)).toBe(true);

  // Byte at xrefOffset must literally start with "xref\n"
  expect(text.slice(xrefOffset, xrefOffset + 5)).toBe("xref\n");

  const trailerOffset = text.indexOf("trailer\n", xrefOffset);
  expect(trailerOffset).toBeGreaterThan(xrefOffset);

  const xrefSection = text.slice(xrefOffset, trailerOffset);
  const lines = xrefSection.split("\n");
  expect(lines[0]).toBe("xref");
  expect(lines[1]).toBe(`0 ${expectedObjectCount}`);
  // Trailing newline produces an empty string at the end
  expect(lines[lines.length - 1]).toBe("");

  const entryLines = lines.slice(2, -1);
  expect(entryLines).toHaveLength(expectedObjectCount);

  // Entry 0: free list head (exact 20 bytes including trailing \n)
  expect(`${entryLines[0]}\n`).toBe("0000000000 65535 f \n");
  expect(`${entryLines[0]}\n`.length).toBe(20);

  // Entries 1..N-1: each 10-digit byte offset must land directly on "<id> 0 obj\n"
  for (let id = 1; id < expectedObjectCount; id += 1) {
    const rawEntry = `${entryLines[id]}\n`;
    expect(rawEntry.length).toBe(20);
    expect(rawEntry).toMatch(/^\d{10} 00000 n \n$/);

    const byteOffset = Number(rawEntry.slice(0, 10));
    const expectedHeader = `${id} 0 obj\n`;
    expect(text.slice(byteOffset, byteOffset + expectedHeader.length)).toBe(expectedHeader);
  }
}

describe("pdf-writer.ts — JPEG parser & zero-dependency PDF 1.4 multi-page archive builder", () => {
  it("parses dimensions and components from createMinimalValidJpegBytes(1080, 1350)", () => {
    const jpeg = createMinimalValidJpegBytes(1080, 1350);
    expect(jpeg[0]).toBe(0xff);
    expect(jpeg[1]).toBe(0xd8);
    expect(jpeg[jpeg.byteLength - 2]).toBe(0xff);
    expect(jpeg[jpeg.byteLength - 1]).toBe(0xd9);

    expect(parseJpegDimensions(jpeg)).toEqual({
      width: 1080,
      height: 1350,
      components: 3,
    });

    // Default dimensions (16x16) and determinism
    const defaultA = createMinimalValidJpegBytes();
    const defaultB = createMinimalValidJpegBytes();
    expect(defaultA).toEqual(defaultB);
    expect(parseJpegDimensions(defaultA)).toEqual({
      width: 16,
      height: 16,
      components: 3,
    });
  });

  it("parses SOF1 grayscale, SOF2 progressive CMYK, skips EXIF payloads & fill bytes, and rejects invalid buffers", () => {
    // SOF1 (0xC1) grayscale
    const grayJpeg = buildSyntheticJpeg(640, 480, 1, 0xc1);
    expect(parseJpegDimensions(grayJpeg)).toEqual({
      width: 640,
      height: 480,
      components: 1,
    });

    // SOF2 (0xC2) progressive CMYK
    const cmykJpeg = buildSyntheticJpeg(1920, 1080, 4, 0xc2);
    expect(parseJpegDimensions(cmykJpeg)).toEqual({
      width: 1920,
      height: 1080,
      components: 4,
    });

    // APP1 segment containing decoy 0xFF 0xC0 bytes + multiple 0xFF fill bytes before real SOF0
    const withExifDecoy = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xe1, 0x00, 0x0c, // APP1 length = 12 (10 payload bytes)
      0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x02, 0x01, // fake SOF0 inside APP1
      0xff, 0xff, 0xff, 0xc0, // fill bytes + real SOF0
      0x00, 0x11, 0x08, 0x03, 0x20, 0x04, 0x00, 0x03, // 1024x800, 3 components
      0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
      0xff, 0xd9,
    ]);
    expect(parseJpegDimensions(withExifDecoy)).toEqual({
      width: 1024,
      height: 800,
      components: 3,
    });

    // Invalid / truncated / non-JPEG inputs
    expect(parseJpegDimensions(new Uint8Array(0))).toBeNull();
    expect(parseJpegDimensions(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull(); // PNG header
    expect(parseJpegDimensions(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBeNull(); // SOI + EOI only
    expect(parseJpegDimensions(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]))).toBeNull(); // SOS before SOF
    expect(parseJpegDimensions(new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08]))).toBeNull(); // Truncated SOF
    expect(parseJpegDimensions(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01]))).toBeNull(); // Illegal segLen < 2
  });

  it("builds a valid 3-page 1080x1350 PDF 1.4 with exact xref byte offsets, /DCTDecode streams, and %%EOF tail", () => {
    const slide1 = createMinimalValidJpegBytes(1080, 1350);
    const slide2 = createMinimalValidJpegBytes(1080, 1350);
    const slide3 = createMinimalValidJpegBytes(1080, 1350);

    const pdfBytes = createMultiPageJpegPdf(
      [
        { jpegBytes: slide1, widthPx: 1080, heightPx: 1350, pageTitle: "Cover" },
        { jpegBytes: slide2, widthPx: 1080, heightPx: 1350, pageTitle: "Living Room" },
        { jpegBytes: slide3, widthPx: 1080, heightPx: 1350, pageTitle: "Specs & CTA" },
      ],
      { title: "Villa Tropis Kemang (E-Brochure) \\ 2026" },
    );

    // Header: %PDF-1.4\n + 4 raw high-bit binary comment bytes (0xE2 0xE3 0xCF 0xD3)
    const text = bytesToLatin1(pdfBytes);
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(Array.from(pdfBytes.subarray(9, 15))).toEqual([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);

    // Catalog, Pages count, Kids, MediaBox, DCTDecode, ColorSpace, and Info metadata
    expect(text).toContain("<< /Type /Catalog /Pages 2 0 R >>");
    expect(text).toContain("<< /Type /Pages /Kids [3 0 R 6 0 R 9 0 R] /Count 3 >>");
    expect(text).toContain("/Count 3");
    expect(text).toContain("/Filter /DCTDecode");
    expect(text).toContain("/MediaBox [0 0 540 675]");
    expect(text).toContain("q 540 0 0 675 0 0 cm /Im0 Do Q");
    expect(text).toContain("/ColorSpace /DeviceRGB");
    expect(text).toContain("/Width 1080 /Height 1350");
    expect(text).toContain(`/Length ${slide1.byteLength}`);
    expect(text).toContain("/Title (Villa Tropis Kemang \\(E-Brochure\\) \\\\ 2026)");
    expect(text).toContain("/Producer (OpenHouse Studio)");
    expect(text).toContain("/Root 1 0 R /Info 12 0 R");

    // 3 pages * 3 objects + Catalog (1) + Pages (2) + Info (12) + free entry (0) = 13 entries
    assertValidPdfXrefStructure(pdfBytes, 13);

    // Verify every embedded JPEG payload sits verbatim right after its Image XObject's "stream\n"
    const imageObjIds = [5, 8, 11];
    for (const imgId of imageObjIds) {
      const objPos = text.indexOf(`${imgId} 0 obj\n`);
      expect(objPos).toBeGreaterThan(0);
      const streamMarker = "stream\n";
      const streamStart = text.indexOf(streamMarker, objPos) + streamMarker.length;
      const embeddedBytes = pdfBytes.subarray(streamStart, streamStart + slide1.byteLength);
      expect(embeddedBytes).toEqual(slide1);
    }
  });

  it("auto-detects /DeviceGray and /DeviceCMYK color spaces, supports custom DPI & Unicode titles, and validates empty pages", () => {
    expect(() => createMultiPageJpegPdf([])).toThrow(/at least one page/i);

    const grayJpeg = buildSyntheticJpeg(720, 900, 1, 0xc0);
    const cmykJpeg = buildSyntheticJpeg(1080, 1920, 4, 0xc2);

    const pdfBytes = createMultiPageJpegPdf(
      [
        { jpegBytes: grayJpeg, widthPx: 720, heightPx: 900 },
        { jpegBytes: cmykJpeg, widthPx: 1080, heightPx: 1920 },
      ],
      { title: "Rumah 160m² — BSD City", dpi: 72 },
    );

    const text = bytesToLatin1(pdfBytes);
    expect(text).toContain("/ColorSpace /DeviceGray");
    expect(text).toContain("/ColorSpace /DeviceCMYK");
    expect(text).toContain("/MediaBox [0 0 720 900]");
    expect(text).toContain("/MediaBox [0 0 1080 1920]");
    // Non-ASCII title encoded as PDF 1.4 UTF-16BE text string with FEFF BOM
    expect(text).toMatch(/\/Title <FEFF[0-9A-F]+>/);

    // 2 pages * 3 + Catalog + Pages + Info + free entry = 10 entries
    assertValidPdfXrefStructure(pdfBytes, 10);
  });

  it("blobsToMultiPageJpegPdfBlob produces an application/pdf Blob starting with %PDF-1.4", async () => {
    const jpegA = createMinimalValidJpegBytes(1080, 1350);
    const jpegB = createMinimalValidJpegBytes(1080, 1350);

    const pdfBlob = await blobsToMultiPageJpegPdfBlob(
      [
        { blob: new Blob([jpegA.slice().buffer], { type: "image/jpeg" }), widthPx: 1080, heightPx: 1350 },
        { blob: new Blob([jpegB.slice().buffer], { type: "image/jpeg" }), widthPx: 1080, heightPx: 1350 },
      ],
      { title: "Kemang Penthouse Brochure" },
    );

    expect(pdfBlob.type).toBe("application/pdf");
    expect(pdfBlob.size).toBeGreaterThan(200);

    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer());
    const text = bytesToLatin1(pdfBytes);
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text).toContain("/Count 2");
    expect(text).toContain("/MediaBox [0 0 540 675]");
    assertValidPdfXrefStructure(pdfBytes, 10);
  });

  it("rejects raw PNG bytes and writes parsed JPEG SOF dimensions into Image XObject dict", () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(() =>
      createMultiPageJpegPdf([{ jpegBytes: pngBytes, widthPx: 1080, heightPx: 1350 }]),
    ).toThrow(/valid jpeg/i);

    const emptySoiEoi = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    expect(() =>
      createMultiPageJpegPdf([{ jpegBytes: emptySoiEoi, widthPx: 1080, heightPx: 1350 }]),
    ).toThrow(/valid jpeg/i);

    // JPEG SOF is 640x800 while MediaBox request is 1080x1350 -> Image XObject uses SOF 640x800
    const actualJpeg = createMinimalValidJpegBytes(640, 800);
    const pdfBytes = createMultiPageJpegPdf([
      { jpegBytes: actualJpeg, widthPx: 1080, heightPx: 1350 },
    ]);
    const text = bytesToLatin1(pdfBytes);
    expect(text).toContain("/MediaBox [0 0 540 675]");
    expect(text).toContain("/Width 640 /Height 800");
    assertValidPdfXrefStructure(pdfBytes, 7);
  });
});
