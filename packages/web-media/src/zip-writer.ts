export interface ZipEntryInput {
  fileName: string;
  data: Uint8Array;
  modifiedAt?: Date;
}

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let bit = 0; bit < 8; bit += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

const UTF8_ENCODER = new TextEncoder();

const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const ZIP_VERSION_20 = 20;
const UTF8_GENERAL_FLAG = 0x0800;
const METHOD_STORE = 0x0000;

/**
 * Computes standard IEEE 802.3 CRC-32 checksum (unsigned 32-bit integer).
 */
export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function encodeDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();

  const dosTime =
    ((hours & 0x1f) << 11) |
    ((minutes & 0x3f) << 5) |
    ((seconds >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    ((month & 0x0f) << 5) |
    (day & 0x1f);

  return { dosTime, dosDate };
}

function sanitizeZipFileName(fileName: string): string {
  return fileName.replace(/\\/g, "/").replace(/^\/+/, "");
}

/**
 * Pure TypeScript PKZIP `STORE` (`0x00`, UTF-8 bit `0x0800`) archive writer.
 * Ideal for already-compressed media bundles (MP4, JPEG) and UTF-8 text/SRT files.
 */
export function createZipArchive(entries: readonly ZipEntryInput[]): Uint8Array {
  const prepared = entries.map((entry) => {
    const cleanName = sanitizeZipFileName(entry.fileName);
    const nameBytes = UTF8_ENCODER.encode(cleanName);
    const crc = computeCrc32(entry.data);
    const { dosTime, dosDate } = encodeDosDateTime(entry.modifiedAt ?? new Date());
    return {
      nameBytes,
      data: entry.data,
      crc,
      dosTime,
      dosDate,
    };
  });

  let localTotalSize = 0;
  let centralTotalSize = 0;
  for (const item of prepared) {
    localTotalSize += 30 + item.nameBytes.byteLength + item.data.byteLength;
    centralTotalSize += 46 + item.nameBytes.byteLength;
  }

  const totalSize = localTotalSize + centralTotalSize + 22;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);

  const localHeaderOffsets: number[] = [];
  let offset = 0;

  // 1. Local file headers + raw STORE payloads
  for (const item of prepared) {
    localHeaderOffsets.push(offset);
    view.setUint32(offset, LOCAL_FILE_HEADER_SIG, true);
    view.setUint16(offset + 4, ZIP_VERSION_20, true);
    view.setUint16(offset + 6, UTF8_GENERAL_FLAG, true);
    view.setUint16(offset + 8, METHOD_STORE, true);
    view.setUint16(offset + 10, item.dosTime, true);
    view.setUint16(offset + 12, item.dosDate, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.data.byteLength, true);
    view.setUint32(offset + 22, item.data.byteLength, true);
    view.setUint16(offset + 26, item.nameBytes.byteLength, true);
    view.setUint16(offset + 28, 0, true);
    offset += 30;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.byteLength;

    output.set(item.data, offset);
    offset += item.data.byteLength;
  }

  // 2. Central directory file headers
  const centralDirOffset = offset;
  for (let i = 0; i < prepared.length; i += 1) {
    const item = prepared[i];
    view.setUint32(offset, CENTRAL_DIR_HEADER_SIG, true);
    view.setUint16(offset + 4, ZIP_VERSION_20, true);
    view.setUint16(offset + 6, ZIP_VERSION_20, true);
    view.setUint16(offset + 8, UTF8_GENERAL_FLAG, true);
    view.setUint16(offset + 10, METHOD_STORE, true);
    view.setUint16(offset + 12, item.dosTime, true);
    view.setUint16(offset + 14, item.dosDate, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.data.byteLength, true);
    view.setUint32(offset + 24, item.data.byteLength, true);
    view.setUint16(offset + 28, item.nameBytes.byteLength, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, localHeaderOffsets[i], true);
    offset += 46;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.byteLength;
  }

  // 3. End of central directory record (EOCD)
  view.setUint32(offset, EOCD_SIG, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralTotalSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  view.setUint16(offset + 20, 0, true);

  return output;
}

/**
 * Bundles exported browser `Blob` files into a single downloadable `application/zip` `Blob`.
 */
export async function bundleExportFilesToZipBlob(
  files: readonly { fileName: string; blob: Blob }[],
): Promise<Blob> {
  const entries: ZipEntryInput[] = [];
  for (const file of files) {
    const buffer = await file.blob.arrayBuffer();
    entries.push({
      fileName: file.fileName,
      data: new Uint8Array(buffer),
    });
  }
  const archiveBytes = createZipArchive(entries);
  return new Blob([new Uint8Array(archiveBytes)], { type: "application/zip" });
}
