export interface PdfJpegPageInput {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  pageTitle?: string;
}

export interface PdfJpegDimensions {
  width: number;
  height: number;
  components: number;
}

export interface CreateMultiPageJpegPdfOptions {
  title?: string;
  dpi?: number;
}

export interface PdfJpegBlobPageInput {
  blob: Blob;
  widthPx: number;
  heightPx: number;
  pageTitle?: string;
}

/**
 * PDF 1.4 binary header: `%PDF-1.4\n` followed by a binary comment with 4 raw
 * high-bit bytes (`0xE2 0xE3 0xCF 0xD3`) per PDF Reference 1.4 §3.4.1.
 */
const PDF_HEADER_BYTES = new Uint8Array([
  0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // "%PDF-1.4\n"
  0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // "%\xE2\xE3\xCF\xD3\n"
]);

const DEFAULT_PDF_DPI = 144;
const PDF_PRODUCER = "OpenHouse Studio";

class PdfByteBuilder {
  private readonly chunks: Uint8Array[] = [];
  private length = 0;

  get byteLength(): number {
    return this.length;
  }

  pushBytes(bytes: Uint8Array): void {
    if (bytes.byteLength === 0) {
      return;
    }
    this.chunks.push(bytes);
    this.length += bytes.byteLength;
  }

  pushAscii(text: string): void {
    if (text.length === 0) {
      return;
    }
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1) {
      bytes[i] = text.charCodeAt(i) & 0xff;
    }
    this.pushBytes(bytes);
  }

  toUint8Array(): Uint8Array {
    const out = new Uint8Array(this.length);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }
}

/**
 * Safely validates a JPEG bitstream and parses frame dimensions and component
 * count from SOF0 (`0xC0`), SOF1 (`0xC1`), or SOF2 (`0xC2`) markers.
 * Returns `null` if the buffer is invalid, truncated, or lacks a supported SOF.
 */
export function parseJpegDimensions(jpegBytes: Uint8Array): PdfJpegDimensions | null {
  if (jpegBytes.byteLength < 4) {
    return null;
  }
  // Verify SOI marker (0xFF 0xD8)
  if (jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;
  while (offset < jpegBytes.byteLength) {
    // Markers must begin with 0xFF
    if (jpegBytes[offset] !== 0xff) {
      return null;
    }
    // Skip optional 0xFF fill bytes before the marker code
    while (offset < jpegBytes.byteLength && jpegBytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= jpegBytes.byteLength) {
      return null;
    }

    const marker = jpegBytes[offset];
    offset += 1;

    // 0x00 is byte-stuffing (invalid outside entropy-coded scan data)
    if (marker === 0x00) {
      return null;
    }

    // EOI (0xD9) or SOS (0xDA): stop scanning — SOF must precede SOS/EOI
    if (marker === 0xd9 || marker === 0xda) {
      return null;
    }

    // Standalone markers without length payload: TEM (0x01), RST0..RST7 (0xD0..0xD7), SOI (0xD8)
    if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    // Variable-length segment: 2-byte big-endian length (includes the 2 length bytes)
    if (offset + 2 > jpegBytes.byteLength) {
      return null;
    }
    const segmentLength = (jpegBytes[offset] << 8) | jpegBytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > jpegBytes.byteLength) {
      return null;
    }

    // SOF0 (Baseline DCT), SOF1 (Extended Sequential), SOF2 (Progressive DCT)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      // Frame header: 2B length + 1B precision + 2B height + 2B width + 1B components = 8B minimum
      if (segmentLength < 8) {
        return null;
      }
      const height = (jpegBytes[offset + 3] << 8) | jpegBytes[offset + 4];
      const width = (jpegBytes[offset + 5] << 8) | jpegBytes[offset + 6];
      const components = jpegBytes[offset + 7];
      if (width <= 0 || height <= 0 || components <= 0) {
        return null;
      }
      return { width, height, components };
    }

    offset += segmentLength;
  }

  return null;
}

/**
 * Builds a tiny deterministic, syntactically valid JPEG byte buffer containing:
 * SOI (`0xFF 0xD8`), APP0 (`JFIF`), SOF0 (`0xFF 0xC0`) with the requested width,
 * height, and 3 components (RGB), and EOI (`0xFF 0xD9`).
 */
export function createMinimalValidJpegBytes(width = 16, height = 16): Uint8Array {
  const safeWidth = Math.round(width);
  const safeHeight = Math.round(height);
  if (
    !Number.isFinite(safeWidth) ||
    !Number.isFinite(safeHeight) ||
    safeWidth < 1 ||
    safeWidth > 0xffff ||
    safeHeight < 1 ||
    safeHeight > 0xffff
  ) {
    throw new RangeError(
      `Invalid JPEG dimensions (${width}x${height}); width and height must be between 1 and 65535.`,
    );
  }

  return new Uint8Array([
    // SOI
    0xff, 0xd8,

    // APP0 (JFIF 1.01, 72x72 DPI, no thumbnail; length = 16)
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01, // version 1.01
    0x01, // units: dots per inch
    0x00, 0x48, // Xdensity = 72
    0x00, 0x48, // Ydensity = 72
    0x00, 0x00, // Xthumbnail = 0, Ythumbnail = 0

    // SOF0 (Baseline DCT, 8-bit precision, 3 components RGB; length = 17)
    0xff, 0xc0, 0x00, 0x11,
    0x08, // 8-bit precision
    (safeHeight >> 8) & 0xff, safeHeight & 0xff, // height
    (safeWidth >> 8) & 0xff, safeWidth & 0xff, // width
    0x03, // 3 components (RGB / YCbCr)
    0x01, 0x11, 0x00, // Component 1 (Y): 1x1 sampling, quant table 0
    0x02, 0x11, 0x01, // Component 2 (Cb): 1x1 sampling, quant table 1
    0x03, 0x11, 0x01, // Component 3 (Cr): 1x1 sampling, quant table 1

    // EOI
    0xff, 0xd9,
  ]);
}

function resolvePdfColorSpace(components: number): "/DeviceGray" | "/DeviceRGB" | "/DeviceCMYK" {
  if (components === 1) {
    return "/DeviceGray";
  }
  if (components === 4) {
    return "/DeviceCMYK";
  }
  return "/DeviceRGB";
}

function encodePdfTextString(value: string): string {
  let hasNonAscii = false;
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x7f) {
      hasNonAscii = true;
      break;
    }
  }

  if (!hasNonAscii) {
    const escaped = value
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)")
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n")
      .replace(/\t/g, "\\t");
    return `(${escaped})`;
  }

  // PDF 1.4 §3.8.1 UTF-16BE text string with BOM (0xFEFF)
  let hex = "FEFF";
  for (let i = 0; i < value.length; i += 1) {
    hex += value.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
  }
  return `<${hex}>`;
}

function toPdfPoints(pixels: number, dpi: number): number {
  return Math.round((pixels / dpi) * 72 * 100) / 100;
}

/**
 * Pure, zero-dependency PDF 1.4 multi-page JPEG archive builder.
 * Each input page is embedded losslessly as a `/DCTDecode` Image XObject filling
 * its PDF MediaBox (`widthPx / dpi * 72` by `heightPx / dpi * 72` points).
 */
export function createMultiPageJpegPdf(
  pages: readonly PdfJpegPageInput[],
  options?: CreateMultiPageJpegPdfOptions,
): Uint8Array {
  if (pages.length === 0) {
    throw new Error("createMultiPageJpegPdf requires at least one page.");
  }

  const dpi = options?.dpi ?? DEFAULT_PDF_DPI;
  if (!Number.isFinite(dpi) || dpi <= 0) {
    throw new RangeError(`Invalid PDF DPI (${dpi}); expected a positive finite number.`);
  }

  const parsedPages: PdfJpegDimensions[] = [];
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    if (page.jpegBytes.byteLength === 0) {
      throw new Error(`Page ${i + 1} has empty jpegBytes.`);
    }
    if (
      !Number.isFinite(page.widthPx) ||
      page.widthPx <= 0 ||
      !Number.isFinite(page.heightPx) ||
      page.heightPx <= 0
    ) {
      throw new RangeError(
        `Page ${i + 1} has invalid dimensions (${page.widthPx}x${page.heightPx}).`,
      );
    }
    const parsed = parseJpegDimensions(page.jpegBytes);
    if (!parsed) {
      throw new Error(
        `Page ${i + 1} does not contain valid JPEG bytes (invalid SOI or missing SOF0/SOF1/SOF2 frame header).`,
      );
    }
    parsedPages.push(parsed);
  }

  const builder = new PdfByteBuilder();
  const objectOffsets: number[] = [];

  const beginObject = (objectId: number): void => {
    objectOffsets[objectId] = builder.byteLength;
    builder.pushAscii(`${objectId} 0 obj\n`);
  };

  // Header
  builder.pushBytes(PDF_HEADER_BYTES);

  // 1 0 obj: Catalog
  beginObject(1);
  builder.pushAscii("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // 2 0 obj: Pages tree root
  const kidRefs: string[] = [];
  for (let i = 0; i < pages.length; i += 1) {
    const pageObjId = 3 + i * 3;
    kidRefs.push(`${pageObjId} 0 R`);
  }
  beginObject(2);
  builder.pushAscii(
    `<< /Type /Pages /Kids [${kidRefs.join(" ")}] /Count ${pages.length} >>\nendobj\n`,
  );

  // Per-page objects: Page dict, Content stream, Image XObject stream
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    const pageObjId = 3 + i * 3;
    const contentObjId = 4 + i * 3;
    const imageObjId = 5 + i * 3;

    const pageW = toPdfPoints(page.widthPx, dpi);
    const pageH = toPdfPoints(page.heightPx, dpi);
    const parsed = parsedPages[i];
    const imgWidth = parsed.width;
    const imgHeight = parsed.height;
    const colorSpace = resolvePdfColorSpace(parsed.components);

    // Page dictionary
    beginObject(pageObjId);
    builder.pushAscii(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`,
    );

    // Content stream drawing /Im0 across the full MediaBox
    const contentOps = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
    beginObject(contentObjId);
    builder.pushAscii(`<< /Length ${contentOps.length} >>\nstream\n${contentOps}\nendstream\nendobj\n`);

    // Image XObject stream embedding raw JPEG bytes with /DCTDecode
    beginObject(imageObjId);
    builder.pushAscii(
      `<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.byteLength} >>\nstream\n`,
    );
    builder.pushBytes(page.jpegBytes);
    builder.pushAscii("\nendstream\nendobj\n");
  }

  // Document Info dictionary
  const infoObjId = 3 + pages.length * 3;
  beginObject(infoObjId);
  const titlePart =
    options?.title !== undefined && options.title.length > 0
      ? `/Title ${encodePdfTextString(options.title)} `
      : "";
  builder.pushAscii(`<< ${titlePart}/Producer ${encodePdfTextString(PDF_PRODUCER)} >>\nendobj\n`);

  // Cross-reference table (exact 20-byte entries)
  const totalObjects = infoObjId + 1;
  const xrefOffset = builder.byteLength;
  builder.pushAscii(`xref\n0 ${totalObjects}\n`);
  builder.pushAscii("0000000000 65535 f \n");
  for (let id = 1; id <= infoObjId; id += 1) {
    const paddedOffset = String(objectOffsets[id]).padStart(10, "0");
    builder.pushAscii(`${paddedOffset} 00000 n \n`);
  }

  // Trailer & EOF
  builder.pushAscii(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R /Info ${infoObjId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return builder.toUint8Array();
}

/**
 * Converts an array of JPEG `Blob` pages into a downloadable `application/pdf` `Blob`.
 */
export async function blobsToMultiPageJpegPdfBlob(
  pages: readonly PdfJpegBlobPageInput[],
  options?: CreateMultiPageJpegPdfOptions,
): Promise<Blob> {
  const bytePages: PdfJpegPageInput[] = [];
  for (const page of pages) {
    const jpegBytes = new Uint8Array(await page.blob.arrayBuffer());
    bytePages.push({
      jpegBytes,
      widthPx: page.widthPx,
      heightPx: page.heightPx,
      pageTitle: page.pageTitle,
    });
  }
  const pdfBytes = createMultiPageJpegPdf(bytePages, options);
  return new Blob([pdfBytes.slice().buffer], { type: "application/pdf" });
}
